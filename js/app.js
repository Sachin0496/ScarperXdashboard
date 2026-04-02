/**
 * app.js — Application bootstrap and event wiring.
 *
 * This is the single entry point imported by index.html.
 * It owns no business logic of its own; it just connects
 * state ↔ fetcher ↔ ui into a working application.
 */

import { state, persistSources, persistSettings } from './state.js';
import { fetchAllSources }                        from './fetcher.js';
import {
    DOM,
    renderSources,
    updateFeedUI,
    renderPosts,
    setRefreshLoading,
    openSettingsDrawer,
    closeSettingsDrawer,
    readSettingsForm,
} from './ui.js';

// ── Init ──────────────────────────────────────────────────────

function init() {
    renderSources();
    _setupEventListeners();
    _startAutoRefresh();

    if (state.sources.length > 0) {
        _refreshFeed();
    } else {
        updateFeedUI();
    }
}

// ── Event Wiring ──────────────────────────────────────────────

function _setupEventListeners() {
    // Add source
    DOM.addSourceBtn.addEventListener('click', () => _handleManualAdd());
    DOM.sourceInput.addEventListener('keydown', e => {
        if (e.key === 'Enter') _handleManualAdd();
    });

    // Remove source (event-delegated on the list)
    DOM.sourceList.addEventListener('click', e => {
        const btn = e.target.closest('.source-item__remove');
        if (btn) _handleRemoveSource(btn.dataset.id);
    });

    // Filter buttons
    DOM.filterBar.addEventListener('click', e => {
        const btn = e.target.closest('.filter-btn');
        if (!btn) return;
        DOM.filterBar.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('is-active'));
        btn.classList.add('is-active');
        renderPosts();
    });

    // Sort selection
    DOM.sortSelector.addEventListener('change', () => {
        state.currentSort = DOM.sortSelector.value;
        renderPosts();
    });

    // Refresh
    DOM.refreshBtn.addEventListener('click', _refreshFeed);

    // Settings drawer
    DOM.openSettingsBtn.addEventListener('click',  openSettingsDrawer);
    DOM.closeSettingsBtn.addEventListener('click', closeSettingsDrawer);
    DOM.settingsOverlay.addEventListener('click',  closeSettingsDrawer);
    DOM.saveSettingsBtn.addEventListener('click',  _handleSaveSettings);
}

// ── Source Handlers ───────────────────────────────────────────

function _handleManualAdd() {
    const platform = DOM.platformSelect.value;
    const input = DOM.sourceInput;
    const raw = input.value.trim();
    if (!raw) return;

    if (!raw.startsWith('@') && !raw.startsWith('#')) {
        _showInputError('Prefix with @ for accounts or # for hashtags', input);
        return;
    }

    const query = raw.toLowerCase();
    if (state.sources.some(s => s.query.toLowerCase() === query && s.platform === platform)) {
        input.value = '';
        return;
    }

    state.sources.push({ 
        id: String(Date.now()), 
        query: raw, 
        platform: platform,
        error: null 
    });
    
    persistSources();
    renderSources();
    input.value = '';
    _refreshFeed();
}

function _handleRemoveSource(id) {
    state.sources = state.sources.filter(s => s.id !== id);
    state.posts   = state.posts.filter(p => p.sourceId !== id);
    persistSources();
    renderSources();
    updateFeedUI();
}

// ── Settings Handler ──────────────────────────────────────────

function _handleSaveSettings() {
    state.settings = readSettingsForm();
    persistSettings();
    closeSettingsDrawer();
    _startAutoRefresh();
    _refreshFeed();
}

// ── Feed Refresh ──────────────────────────────────────────────

async function _refreshFeed() {
    if (state.isFetching || state.sources.length === 0) return;

    state.isFetching = true;
    setRefreshLoading(true);

    try {
        await fetchAllSources();
    } catch (err) {
        console.error('[app] Unexpected fetch error:', err);
    } finally {
        state.isFetching = false;
        setRefreshLoading(false);
        renderSources(); // show per-source errors
        updateFeedUI();
    }
}

// ── Auto-Refresh ──────────────────────────────────────────────

function _startAutoRefresh() {
    if (state.refreshTimer) {
        clearInterval(state.refreshTimer);
        state.refreshTimer = null;
    }

    const mins = parseInt(state.settings.refreshInterval, 10);
    if (mins > 0) {
        state.refreshTimer = setInterval(_refreshFeed, mins * 60_000);
    }
}

// ── UI Helpers ────────────────────────────────────────────────

function _showInputError(msg, targetInput) {
    const input = targetInput || DOM.sourceInput; // Fallback
    input.style.borderColor = 'var(--danger-color)';
    const originalPlaceholder = input.placeholder;
    input.placeholder = msg;
    input.value = '';
    setTimeout(() => {
        input.style.borderColor = '';
        input.placeholder = originalPlaceholder;
    }, 2000);
}

// ── Bootstrap ─────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', init);
