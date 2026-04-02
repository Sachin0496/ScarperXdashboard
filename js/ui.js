/**
 * ui.js — DOM rendering layer.
 *
 * Owns all innerHTML mutations and classList toggling.
 * Imports state (read-only) and utils. Never imports fetcher directly;
 * app.js wires the event handlers.
 */

import { state }   from './state.js';
import { timeAgo } from './utils.js';

// ── Cached DOM references ─────────────────────────────────────

export const DOM = {
    // Sidebar
    platformSelect:   /** @type {HTMLSelectElement} */ (document.getElementById('platformSelect')),
    sourceInput:      /** @type {HTMLInputElement}  */ (document.getElementById('sourceInput')),
    addSourceBtn:     /** @type {HTMLButtonElement} */ (document.getElementById('addSourceBtn')),
    sourceList:       /** @type {HTMLUListElement}  */ (document.getElementById('sourceList')),

    // Feed
    refreshBtn:    /** @type {HTMLButtonElement} */ (document.getElementById('refreshBtn')),
    filterBar:     /** @type {HTMLDivElement}    */ (document.getElementById('filterBar')),
    feedGrid:      /** @type {HTMLDivElement}    */ (document.getElementById('feedGrid')),
    emptyState:    /** @type {HTMLDivElement}    */ (document.getElementById('emptyState')),
    sortSelector:  /** @type {HTMLSelectElement} */ (document.getElementById('sortSelector')),

    // Settings drawer
    openSettingsBtn:  /** @type {HTMLButtonElement} */ (document.getElementById('openSettings')),
    closeSettingsBtn: /** @type {HTMLButtonElement} */ (document.getElementById('closeSettings')),
    settingsOverlay:  /** @type {HTMLDivElement}    */ (document.getElementById('settingsOverlay')),
    settingsDrawer:   /** @type {HTMLDivElement}    */ (document.getElementById('settingsDrawer')),
    saveSettingsBtn:  /** @type {HTMLButtonElement} */ (document.getElementById('saveSettingsBtn')),

    // Setting inputs
    inputRssHubUrl:       /** @type {HTMLInputElement}  */ (document.getElementById('rssHubUrl')),
    inputTwitterAuthToken:/** @type {HTMLInputElement}  */ (document.getElementById('twitterAuthToken')),
    inputTwitterCt0:      /** @type {HTMLInputElement}  */ (document.getElementById('twitterCt0')),
    inputIgCookie:        /** @type {HTMLInputElement}  */ (document.getElementById('igCookie')),
    inputRefreshInterval: /** @type {HTMLSelectElement} */ (document.getElementById('refreshInterval')),
};

// ── Source List ───────────────────────────────────────────────

/**
 * Re-renders the entire source list from state.
 * Returns references to remove-buttons so app.js can attach handlers.
 */
export function renderSources() {
    DOM.sourceList.innerHTML = '';

    state.sources.forEach(source => {
        const li = document.createElement('li');
        li.className = 'source-item' + (source.error ? ' source-item--has-error' : '');
        li.dataset.id = source.id;

        const errorHtml = source.error
            ? `<div class="source-item__error">
                 ${_icon('alert-circle', 12)}
                 <span>${source.error}</span>
               </div>`
            : '';

        const platformIcon = source.platform === 'twitter' 
            ? _icon('twitter', 14) // Assuming twitter icon exists or using emoji
            : _icon('instagram', 14);

        const platformEmoji = source.platform === 'twitter' ? '🐦' : '📷';

        li.innerHTML = `
            <div class="source-item__info">
                <span class="source-item__platform">${platformEmoji}</span>
                <span class="source-item__name u-monospace">${_escape(source.query)}</span>
                ${errorHtml}
            </div>
            <button class="source-item__remove btn-icon"
                    data-id="${source.id}"
                    title="Remove ${_escape(source.query)}">
                ${_icon('x', 16)}
            </button>
        `;

        DOM.sourceList.appendChild(li);
    });
}

// ── Feed / Post Cards ─────────────────────────────────────────

/** Shows empty state or the post grid depending on what's in state. */
export function updateFeedUI() {
    const hasSources = state.sources.length > 0;
    DOM.emptyState.classList.toggle('u-hidden', hasSources);
    if (hasSources) renderPosts();
    else DOM.feedGrid.innerHTML = '';
}

/** Re-renders only the filtered subset of state.posts. */
export function renderPosts() {
    DOM.feedGrid.innerHTML = '';

    const activeFilter = DOM.filterBar.querySelector('.filter-btn.is-active')?.dataset.filter ?? 'all';

    // 1. Sort the entire post collection based on currentSort state
    const sorted = [...state.posts].sort((a, b) => {
        if (state.currentSort === 'likes') {
            return (b.likes || 0) - (a.likes || 0);
        }
        if (state.currentSort === 'views') {
            return (b.views || 0) - (a.views || 0);
        }
        // Default: Latest (descending)
        return new Date(b.timestamp) - new Date(a.timestamp);
    });

    // 2. Filter the sorted collection
    const filtered = activeFilter === 'all'
        ? sorted
        : sorted.filter(p => p.platform === activeFilter);

    if (filtered.length === 0 && state.sources.length > 0) {
        DOM.feedGrid.innerHTML = `
            <p style="text-align:center;padding:48px 0;color:var(--text-muted);font-family:var(--font-serif);font-size:1.1rem;font-style:italic;">
                No posts matched this filter — try refreshing or adding more sources.
            </p>`;
        return;
    }

    filtered.forEach(post => {
        DOM.feedGrid.insertAdjacentHTML('beforeend', _buildCardHTML(post));
    });
}

// ── Refresh Button State ──────────────────────────────────────

export function setRefreshLoading(loading) {
    DOM.refreshBtn.classList.toggle('is-loading', loading);
}

// ── Settings Drawer ───────────────────────────────────────────

export function openSettingsDrawer() {
    _populateSettingsForm();
    DOM.settingsDrawer.classList.add('is-active');
    DOM.settingsOverlay.classList.add('is-active');
}

export function closeSettingsDrawer() {
    DOM.settingsDrawer.classList.remove('is-active');
    DOM.settingsOverlay.classList.remove('is-active');
}

export function readSettingsForm() {
    return {
        rssHubUrl:        DOM.inputRssHubUrl.value.trim(),
        twitterAuthToken: DOM.inputTwitterAuthToken.value.trim(),
        twitterCt0:       DOM.inputTwitterCt0.value.trim(),
        igCookie:         DOM.inputIgCookie.value.trim(),
        refreshInterval:  parseInt(DOM.inputRefreshInterval.value, 10) || 5
    };
}

function _populateSettingsForm() {
    DOM.inputRssHubUrl.value        = state.settings.rssHubUrl        ?? 'http://localhost:1200';
    DOM.inputTwitterAuthToken.value = state.settings.twitterAuthToken || '';
    DOM.inputTwitterCt0.value       = state.settings.twitterCt0 || '';
    DOM.inputIgCookie.value         = state.settings.igCookie || '';
    DOM.inputRefreshInterval.value  = state.settings.refreshInterval.toString();
}

// ── Private Helpers ───────────────────────────────────────────

/** Builds the full HTML string for a single post card. */
function _buildCardHTML(post) {
    const platformClass = post.platform === 'twitter' ? 'post-card--twitter' : 'post-card--instagram';
    const badgeClass    = post.platform === 'twitter' ? 'platform-badge--twitter' : 'platform-badge--instagram';
    const badgeLabel    = post.platform === 'twitter' ? 'TW' : 'IG';

    const engagementHtml = _buildEngagementHTML(post);
    
    let mediaHtml = '';
    if (post.video) {
        mediaHtml = `<video src="${_escape(post.video)}" class="post-card__image" controls loop muted playsinline poster="${_escape(post.image || '')}"></video>`;
    } else if (post.image) {
        mediaHtml = `<img src="${_escape(post.image)}" alt="Post image" class="post-card__image" loading="lazy">`;
    }

    return `
        <article class="post-card ${platformClass}">
            <div class="post-card__header">
                <div class="post-card__meta">
                    <span class="platform-badge ${badgeClass}">${badgeLabel}</span>
                    <span class="post-card__author">${_escape(post.author)}</span>
                </div>
                <span class="post-card__time u-monospace">${timeAgo(post.timestamp)}</span>
            </div>

            <div class="post-card__content">${_escape(post.content)}</div>
            ${mediaHtml}

            <div class="post-card__footer">
                ${engagementHtml}
                <a href="${_escape(post.link)}"
                   target="_blank"
                   rel="noopener noreferrer"
                   class="view-link">
                    View post
                    ${_icon('arrow-up-right', 14)}
                </a>
            </div>
        </article>
    `;
}

function _buildEngagementHTML(post) {
    if (post.likes == null && post.reposts == null && post.comments == null && post.views == null) {
        return '<span></span>'; // keeps footer flex alignment if all empty
    }
    
    let html = '<div class="engagement-stats">';
    
    if (post.views != null) {
        html += `
            <div class="engagement-stat" title="Views">
                ${_icon('eye', 14)}
                <span>${post.views}</span>
            </div>
        `;
    }
    if (post.likes != null) {
        html += `
            <div class="engagement-stat" title="Likes">
                ${_icon('heart', 14)}
                <span>${post.likes}</span>
            </div>
        `;
    }
    if (post.comments != null) {
        html += `
            <div class="engagement-stat" title="Comments">
                ${_icon('message', 14)}
                <span>${post.comments}</span>
            </div>
        `;
    }
    if (post.reposts != null) {
        html += `
            <div class="engagement-stat" title="Reposts">
                ${_icon('repeat', 14)}
                <span>${post.reposts}</span>
            </div>
        `;
    }
    
    html += '</div>';
    return html;
}

/** Tiny inline SVG icon set — only the icons we actually use. */
function _icon(name, size = 18) {
    const icons = {
        'arrow-up-right': `<polyline points="7 17 17 7"></polyline><polyline points="7 7 17 7 17 17"></polyline>`,
        'heart':          `<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path>`,
        'repeat':         `<polyline points="17 1 21 5 17 9"></polyline><path d="M3 11V9a4 4 0 0 1 4-4h14"></path><polyline points="7 23 3 19 7 15"></polyline><path d="M21 13v2a4 4 0 0 1-4 4H3"></path>`,
        'message':        `<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path>`,
        'eye':            `<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle>`,
        'x':              `<line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line>`,
        'settings':       `<circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>`,
        'refresh':        `<polyline points="23 4 23 10 17 10"></polyline><polyline points="1 20 1 14 7 14"></polyline><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path>`,
        'alert-circle':   `<circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line>`,
    };

    const paths = icons[name] ?? '';
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none"
                  stroke="currentColor" stroke-width="2"
                  stroke-linecap="round" stroke-linejoin="round"
                  aria-hidden="true">${paths}</svg>`;
}

/** Minimal HTML escaping to prevent XSS from fetched content. */
function _escape(str) {
    if (typeof str !== 'string') return '';
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}
