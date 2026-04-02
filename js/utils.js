/**
 * utils.js — Pure, stateless helper functions.
 * No DOM access, no state imports.
 */

/**
 * Returns a human-friendly "X ago" string from an ISO date string.
 * @param {string} dateString
 * @returns {string}
 */
export function timeAgo(dateString) {
    const date = new Date(dateString);
    const diffMs   = Date.now() - date.getTime();
    const diffMins = Math.round(diffMs / 60_000);

    if (isNaN(diffMins) || diffMins < 0) return '';
    if (diffMins < 1)   return 'just now';
    if (diffMins < 60)  return `${diffMins} min ago`;

    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return `${diffHours} hr${diffHours > 1 ? 's' : ''} ago`;

    const diffDays = Math.floor(diffHours / 24);
    if (diffDays < 30)  return `${diffDays} day${diffDays > 1 ? 's' : ''} ago`;

    // Fall back to a locale date string for older posts
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

/**
 * Extracts the first <img src="…"> from an HTML string.
 * @param {string} html
 * @returns {string|null}
 */
export function extractImageFromHTML(html) {
    if (!html) return null;
    const m = html.match(/<img[^>]+src="([^">]+)"/);
    return m ? m[1] : null;
}

/**
 * Strips all HTML tags and returns plain text.
 * @param {string} html
 * @returns {string}
 */
export function stripHTML(html) {
    if (!html) return '';
    const div = document.createElement('div');
    div.innerHTML = html;
    return (div.textContent || div.innerText || '').trim();
}

/**
 * Removes duplicate posts by `id`, preserving first occurrence.
 * @param {import('./state.js').Post[]} posts
 * @returns {import('./state.js').Post[]}
 */
export function deduplicatePosts(posts) {
    const seen = new Set();
    return posts.filter(post => {
        if (seen.has(post.id)) return false;
        seen.add(post.id);
        return true;
    });
}

/**
 * Builds the correct fetch URL for a CORS proxy + target.
 * Supports both append-style and corsproxy.io / encoded-param style.
 * @param {string} proxy   — proxy base URL (may be empty)
 * @param {string} target  — the real API endpoint URL
 * @returns {string}
 */
export function buildProxiedUrl(proxy, target) {
    if (!proxy) return target;
    // corsproxy.io expects: https://corsproxy.io/?<encoded-url>
    // cors-anywhere expects: https://cors-anywhere.herokuapp.com/<raw-url>
    if (proxy.includes('herokuapp') || proxy.endsWith('/')) {
        return proxy + target;
    }
    return proxy + encodeURIComponent(target);
}

/**
 * Clamps a string at `maxLength` characters, appending "…" if truncated.
 * @param {string} str
 * @param {number} maxLength
 * @returns {string}
 */
export function truncate(str, maxLength = 280) {
    if (!str || str.length <= maxLength) return str;
    return str.slice(0, maxLength).trimEnd() + '…';
}
