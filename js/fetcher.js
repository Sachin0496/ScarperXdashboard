/**
 * fetcher.js — Data fetching layer.
 *
 * Exports a single entry-point `fetchAllSources()` that iterates over
 * all sources in state, hits Twitter and Instagram APIs/Feeds, merges
 * results, and updates state.posts.
 */

import { state }                         from './state.js';
import { extractImageFromHTML, stripHTML,
         deduplicatePosts, buildProxiedUrl } from './utils.js';

// ── Public API ────────────────────────────────────────────────

export async function fetchAllSources() {
    state.sources.forEach(s => { s.error = null; });

    const results = await Promise.allSettled(
        state.sources.map(source => _fetchSource(source))
    );

    let allPosts = [];

    results.forEach((result, idx) => {
        if (result.status === 'fulfilled') {
            allPosts = allPosts.concat(result.value);
        } else {
            console.error('[fetcher] Source failed:', result.reason);
            state.sources[idx].error = result.reason?.message || 'Network error';
        }
    });

    state.posts = deduplicatePosts(allPosts);
    // Note: sorting is now handled at render time in ui.js based on state.currentSort

    return state.posts;
}

// ── Internal helpers ──────────────────────────────────────────

async function _fetchSource(source) {
    const isHashtag  = source.query.startsWith('#');
    const cleanQuery = source.query.slice(1).trim();

    let posts = [];
    let error = null;

    try {
        if (source.platform === 'twitter') {
            posts = await _fetchTwitter(source);
        } else if (source.platform === 'instagram') {
            posts = await _fetchInstagram(source);
        }
    } catch (e) {
        error = e.message || `${source.platform} error`;
    }

    if (posts.length === 0 && error) {
        source.error = error;
    } else if (posts.length === 0) {
        source.error = 'No recent posts found';
    }

    return posts;
}

// ── Twitter (Local Scraper) ───────────────────────────────────

async function _fetchTwitter(source) {
    const { twitterAuthToken, twitterCt0 } = state.settings;
    if (!twitterAuthToken || !twitterCt0) {
        throw new Error('Please configure Twitter cookies (auth_token and ct0) in settings');
    }

    const cleanQuery = source.query.replace(/^@/, '');
    const apiUrl = `http://localhost:5005/api/twitter/${cleanQuery}`;
    
    const res = await fetch(apiUrl, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'X-Twitter-Auth-Token': twitterAuthToken,
            'X-Twitter-Ct0': twitterCt0
        }
    }).catch(e => {
        throw new Error(`Twitter Scraper unreachable: ${e.message}`);
    });

    if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(`Twitter API Res ${res.status}: ${errText.slice(0, 50)}`);
    }

    const data = await res.json();
    
    // Dynamic JSON array finder (Recursively find the largest array of objects that look like Tweets)
    function findTweetArray(obj) {
        let candidates = [];
        function recurse(curr) {
            if (!curr || typeof curr !== 'object') return;
            if (Array.isArray(curr)) {
                if (curr.length > 0 && typeof curr[0] === 'object') {
                    const sample = JSON.stringify(curr[0]);
                    // Twitter specific markers
                    const isTweetLike = ["rest_id", "tweet_results", "full_text", "legacy", "core"].some(key => sample.includes(`"${key}"`));
                    if (isTweetLike) {
                        candidates.push(curr);
                    }
                }
                curr.forEach(recurse);
            } else {
                Object.values(curr).forEach(recurse);
            }
        }
        recurse(data);
        return candidates.sort((a, b) => b.length - a.length)[0] || [];
    }

    const rawItems = findTweetArray(data);
    if (!rawItems || rawItems.length === 0) {
        throw new Error('No tweets found in scraper response. Verify cookies or username.');
    }

    return rawItems.map(item => {
        // Twitter hides the tweet deep in 'content.itemContent.tweet_results.result'
        let tweet = item;
        if (item.content?.itemContent?.tweet_results?.result) {
            tweet = item.content.itemContent.tweet_results.result;
        } else if (item.tweet_results?.result) {
            tweet = item.tweet_results.result;
        }

        // Handle possible 'TweetWithVisibilityResults' wrapper
        if (tweet.tweet) tweet = tweet.tweet;

        const legacy = tweet.legacy || {};
        const userLegacy = tweet.core?.user_results?.result?.legacy || {};
        
        const text = legacy.full_text || "";
        const id = tweet.rest_id || legacy.id_str;
        const screenName = userLegacy.screen_name || cleanQuery;

        // Stats
        const likes = legacy.favorite_count || 0;
        const reposts = legacy.retweet_count || 0;
        const comments = legacy.reply_count || 0;
        const views = tweet.views?.count ? parseInt(tweet.views.count, 10) : null;

        // Media
        let image = null;
        if (legacy.entities?.media?.[0]?.media_url_https) {
            image = legacy.entities.media[0].media_url_https;
        }

        return {
            id:        `tw_${id}`,
            sourceId:  source.id,
            platform:  'twitter',
            author:    `@${screenName}`,
            content:   text,
            timestamp: new Date(legacy.created_at || Date.now()).toISOString(),
            link:      `https://x.com/${screenName}/status/${id}`,
            likes,
            reposts,
            comments,
            views,
            image,
        };
    }).filter(t => t.id && t.content);
}

// ── Instagram via Python Backend ──────────────────────────────

async function _fetchInstagram(source) {
    const { igCookie } = state.settings;
    if (!igCookie) {
        throw new Error('Please configure Instagram Cookies in settings (or login via backend)');
    }

    const cleanQuery = source.query.replace(/^@/, '');
    const apiUrl = `http://localhost:5005/api/instagram/${cleanQuery}`;
    
    // Natively hit the python backend
    const res = await fetch(apiUrl, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'X-Instagram-Cookie': igCookie
        }
    }).catch(e => {
        throw new Error(`Local Scraper API unreachable: ${e.message}`);
    });

    if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(`Scraper API Res ${res.status}: ${errText.slice(0, 50)}`);
    }

    const data = await res.json();
    
    // Dynamic JSON array finder (Recursively find the largest array of objects that look like posts)
    function findLargestObjectArray(obj) {
        let candidates = [];
        function recurse(curr) {
            if (!curr || typeof curr !== 'object') return;
            if (Array.isArray(curr)) {
                if (curr.length > 0 && typeof curr[0] === 'object') {
                    // Check if at least some items in this array look like Instagram posts
                    const sample = JSON.stringify(curr[0]);
                    const isPostLike = ["taken_at", "display_url", "shortcode", "media_type", "pk", "id"].some(key => sample.includes(`"${key}"`));
                    if (isPostLike) {
                        candidates.push(curr);
                    }
                }
                curr.forEach(recurse);
            } else {
                Object.values(curr).forEach(recurse);
            }
        }
        recurse(data);
        return candidates.sort((a, b) => b.length - a.length)[0] || [];
    }

    const items = findLargestObjectArray(data);
    if (!items || items.length === 0) {
        console.error("Payload dump for debugging:", data);
        throw new Error('No post items found in scraper response. Try scrolling manually or verifying cookies.');
    }

    return items.slice(0, 15).map(item => {
        // Handle layered nesting (e.g., node.media or just node or flat)
        let post = item;
        if (item.node) {
            post = item.node.media || item.node;
        } else if (item.media) {
            post = item.media;
        }
        
        // Dynamically guess caption 
        let caption = post.caption?.text 
                   || post.text 
                   || post.edge_media_to_caption?.edges?.[0]?.node?.text 
                   || post.title 
                   || "";
        if (typeof caption !== 'string') caption = "";

        // Dynamically guess image and video
        const image = post.thumbnail_url 
                   || post.display_url 
                   || post.image_versions2?.candidates?.[0]?.url 
                   || (post.carousel_media && post.carousel_media[0]?.image_versions2?.candidates?.[0]?.url)
                   || null;

        const video = post.video_versions?.[0]?.url 
                   || (post.carousel_media && post.carousel_media[0]?.video_versions?.[0]?.url)
                   || null;

        // Dynamically guess ID
        const postId = post.id || post.shortcode || post.code || post.pk || `${Date.now()}_${Math.random().toString(36).slice(2)}`;
        
        // Try to guess timestamp
        let ts = post.taken_at || post.taken_at_timestamp || post.created_at;
        let tsDate = new Date();
        if (ts) {
            if (ts.toString().length === 10) tsDate = new Date(ts * 1000); // Unix timestamp
            else tsDate = new Date(ts);
        }

        const shortcode = post.shortcode || post.code;

        return {
            id:        `ig_${postId}`,
            sourceId:  source.id,
            platform:  'instagram',
            author:    `@${cleanQuery}`,
            content:   caption,
            timestamp: tsDate.toISOString(),
            link:      shortcode ? `https://instagram.com/p/${shortcode}` : `https://instagram.com/${cleanQuery}`,
            likes:     post.like_count || post.edge_media_preview_like?.count || null,
            comments:  post.comment_count || post.edge_media_to_comment?.count || null,
            views:     post.view_count || post.play_count || null,
            image:     image,
            video:     video,
        };
    });
}
