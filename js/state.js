/**
 * state.js — Global application state and localStorage persistence.
 *
 * Single source of truth. All modules import `state` and `persist*` helpers.
 * No module modifies localStorage directly — they call the helpers here.
 */

const STORAGE_KEYS = {
    SOURCES:  'fm_sources',
    SETTINGS: 'fm_settings',
};

const DEFAULT_SETTINGS = {
    rssHubUrl:        'http://localhost:1200',
    twitterAuthToken: '',   // auth_token cookie value from x.com
    twitterCt0:       '',   // ct0 cookie value from x.com
    igCookie:         '',
    refreshInterval:  5 // minutes; '0' = manual
};

/** @type {AppState} */
export const state = {
    /** @type {Source[]} */
    sources: _load(STORAGE_KEYS.SOURCES, []),

    /** @type {Settings} */
    settings: _load(STORAGE_KEYS.SETTINGS, DEFAULT_SETTINGS),

    /** @type {Post[]} All fetched posts, globally sorted newest-first */
    posts: [],

    /** True while any fetch is in-flight */
    isFetching: false,

    /** setInterval handle for auto-refresh (or null) */
    refreshTimer: null,

    /** Current sort criterion: 'latest' | 'likes' | 'views' */
    currentSort: 'latest',
};

// ── Persistence helpers ──────────────────────────────────────

/** Merge DEFAULT_SETTINGS so new keys survive old stored objects */
state.settings = { ...DEFAULT_SETTINGS, ...state.settings };

/** Migration: Ensure existing sources have a platform (default to twitter) */
state.sources = state.sources.map(s => ({
    platform: 'twitter', // Default for legacy data
    ...s
}));

export function persistSources() {
    localStorage.setItem(STORAGE_KEYS.SOURCES, JSON.stringify(state.sources));
}

export function persistSettings() {
    localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(state.settings));
}

// ── Internal ─────────────────────────────────────────────────

function _load(key, fallback) {
    try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
    } catch {
        return fallback;
    }
}

/**
 * @typedef {Object} Source
 * @property {string} id
 * @property {string} query    — e.g. "@nasa" or "#webdev"
 * @property {'twitter'|'instagram'} platform
 * @property {string|null} error
 */

/**
 * @typedef {Object} Settings
 * @property {string} twitterToken
 * @property {string} corsProxy
 * @property {string} rssHubUrl
 * @property {string} refreshInterval
 */

/**
 * @typedef {Object} Post
 * @property {string} id
 * @property {string} sourceId
 * @property {'twitter'|'instagram'} platform
 * @property {string} author
 * @property {string} content
 * @property {string} timestamp   — ISO 8601
 * @property {string} link
 * @property {number|null} likes
 * @property {number|null} reposts
 * @property {string|null} image
 */
