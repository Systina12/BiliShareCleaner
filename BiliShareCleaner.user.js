// ==UserScript==
// @name         B站分享链接清理
// @namespace    https://github.com/Systina12/BiliShareCleaner
// @version      2.1.0
// @description  清除复制链接中的追踪参数
// @author       Systina12
// @homepageURL  https://github.com/Systina12/BiliShareCleaner
// @match        https://www.bilibili.com/video/*
// @match        https://www.bilibili.com/list/*
// @grant        GM_setClipboard
// @grant        GM.setClipboard
// @run-at       document-start
// @updateURL    https://github.com/Systina12/BiliShareCleaner/releases/latest/download/BiliShareCleaner.user.js
// @downloadURL  https://github.com/Systina12/BiliShareCleaner/releases/latest/download/BiliShareCleaner.user.js
// ==/UserScript==

(function() {
    'use strict';

    const SHARE_BUTTON_SELECTOR = '.copy-link, [id^="share-btn-"]';
    const PLAYER_MENU_ITEM_SELECTOR = '.bpx-player-contextmenu-item';
    const VIDEO_TITLE_SELECTORS = ['h1.video-title', '.video-title'];
    const VIDEO_PLAYER_SELECTORS = [
        '.bpx-player-video-wrap video',
        '.bpx-player-video-wrap bwp-video',
        'video',
        'bwp-video'
    ];
    const TIMESTAMP_CHECKBOX_SELECTOR = [
        '.video-share-popover input[type="checkbox"]:checked',
        '.share-popover input[type="checkbox"]:checked',
        '.bili-share-panel input[type="checkbox"]:checked',
        '.video-share-wrap input[type="checkbox"]:checked'
    ].join(', ');
    const POSITIVE_INT_RE = /^[1-9]\d*$/;
    const NON_NEGATIVE_NUM_RE = /^\d+(?:\.\d+)?$/;
    const BVID_RE = /^BV[0-9A-Za-z]+$/;
    const TITLE_SUFFIX_RE = /_哔哩哔哩_?bilibili$/i;
    const TOAST_ID = 'bili-share-cleaner-toast';
    const TOAST_DURATION_MS = 2000;

    const cleanURL = (href, options = {}) => {
        const parsed = new URL(href);
        const params = new URLSearchParams();

        if (parsed.pathname.startsWith('/list/')) {
            const bvid = parsed.searchParams.get('bvid');
            if (bvid && BVID_RE.test(bvid)) {
                params.set('bvid', bvid);
            }
        }

        const part = parsed.searchParams.get('p');
        if (part && POSITIVE_INT_RE.test(part)) {
            params.set('p', part);
        }

        const currentTime = options.currentTimeSeconds;
        if (typeof currentTime === 'number' && Number.isFinite(currentTime) && currentTime >= 0) {
            const floored = Math.floor(currentTime);
            if (floored > 0) {
                params.set('t', String(floored));
            }
        } else if (!options.stripUrlTimestamp) {
            const urlTime = parsed.searchParams.get('t');
            if (urlTime && NON_NEGATIVE_NUM_RE.test(urlTime)) {
                params.set('t', urlTime);
            }
        }

        const query = params.toString();
        return `${parsed.origin}${parsed.pathname}${query ? `?${query}` : ''}`;
    };

    const extractTitle = (doc) => {
        if (typeof doc.querySelector === 'function') {
            for (const selector of VIDEO_TITLE_SELECTORS) {
                const heading = doc.querySelector(selector);
                const headingText = heading && typeof heading.textContent === 'string'
                    ? heading.textContent.trim()
                    : '';
                if (headingText) {
                    return headingText;
                }
            }
        }
        return typeof doc.title === 'string'
            ? doc.title.replace(TITLE_SUFFIX_RE, '').trim()
            : '';
    };

    const formatShareText = (title, cleanedUrl) =>
        [title, cleanedUrl].filter(Boolean).join(' ');

    const matchContextMenuItem = (element) => {
        const text = typeof element.textContent === 'string' ? element.textContent.trim() : '';
        if (!text.includes('复制视频地址')) {
            return null;
        }
        return {
            element,
            mode: text.includes('精准空降') ? 'contextmenu-timestamp' : 'contextmenu-url'
        };
    };

    const findShareTarget = (event) => {
        if (!event) {
            return null;
        }

        if (typeof event.composedPath === 'function') {
            const path = event.composedPath();
            if (Array.isArray(path) && path.length > 0) {
                for (const node of path) {
                    if (!node || typeof node.matches !== 'function') {
                        continue;
                    }
                    if (node.matches(SHARE_BUTTON_SELECTOR)) {
                        return { element: node, mode: 'share' };
                    }
                    if (node.matches(PLAYER_MENU_ITEM_SELECTOR)) {
                        const menuMatch = matchContextMenuItem(node);
                        if (menuMatch) {
                            return menuMatch;
                        }
                    }
                }
                return null;
            }
        }

        const target = event.target;
        const element = target && typeof target.closest === 'function'
            ? target
            : target && target.parentElement && typeof target.parentElement.closest === 'function'
                ? target.parentElement
                : null;
        if (!element) {
            return null;
        }

        const shareBtn = element.closest(SHARE_BUTTON_SELECTOR);
        if (shareBtn) {
            return { element: shareBtn, mode: 'share' };
        }

        const menuItem = element.closest(PLAYER_MENU_ITEM_SELECTOR);
        return menuItem ? matchContextMenuItem(menuItem) : null;
    };

    const isTimestampShareEnabled = (doc) =>
        typeof doc.querySelector === 'function' && Boolean(doc.querySelector(TIMESTAMP_CHECKBOX_SELECTOR));

    const getPlayerCurrentTime = (doc) => {
        if (typeof doc.querySelector !== 'function') {
            return null;
        }
        for (const selector of VIDEO_PLAYER_SELECTORS) {
            const player = doc.querySelector(selector);
            if (player && typeof player.currentTime === 'number' && Number.isFinite(player.currentTime)) {
                const seconds = Math.floor(player.currentTime);
                return seconds >= 0 ? seconds : null;
            }
        }
        return null;
    };

    const copyToClipboard = (text, env = {}) => {
        if (typeof env.gmSetClipboard === 'function') {
            try {
                env.gmSetClipboard(text, 'text');
                return { ok: true, async: false };
            } catch {
                // Fall through to async clipboard APIs.
            }
        }

        if (env.gmApi && typeof env.gmApi.setClipboard === 'function') {
            try {
                let promise = Promise.resolve(env.gmApi.setClipboard(text, 'text'));
                if (env.navigatorClipboard && typeof env.navigatorClipboard.writeText === 'function') {
                    promise = promise.catch(() => env.navigatorClipboard.writeText(text));
                }
                return {
                    ok: true,
                    async: true,
                    promise
                };
            } catch {
                // Fall through to navigator.clipboard.
            }
        }

        if (env.navigatorClipboard && typeof env.navigatorClipboard.writeText === 'function') {
            try {
                return {
                    ok: true,
                    async: true,
                    promise: Promise.resolve(env.navigatorClipboard.writeText(text))
                };
            } catch {
                return { ok: false, async: false };
            }
        }

        return { ok: false, async: false };
    };

    const dismissContextMenu = (doc) => {
        const body = doc && doc.body;
        if (!body) {
            return;
        }
        try {
            if (typeof MouseEvent === 'function' && typeof body.dispatchEvent === 'function') {
                body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
                body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            } else if (typeof body.click === 'function') {
                body.click();
            }
        } catch {
            // Ignore synthetic dismissal errors in restricted environments.
        }
    };

    const showToast = (doc, message, isError = false, scheduleTimeout = setTimeout) => {
        const container = doc.fullscreenElement || doc.body || doc.documentElement;
        if (!container || typeof doc.createElement !== 'function') {
            return;
        }

        const existing = typeof doc.getElementById === 'function' ? doc.getElementById(TOAST_ID) : null;
        if (existing) {
            existing.remove();
        }

        const toast = doc.createElement('div');
        toast.id = TOAST_ID;
        toast.textContent = message;
        Object.assign(toast.style, {
            position: 'fixed',
            top: '24px',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: '2147483647',
            padding: '10px 18px',
            borderRadius: '8px',
            backgroundColor: isError ? 'rgba(220, 38, 38, 0.92)' : 'rgba(24, 25, 28, 0.92)',
            color: '#ffffff',
            fontSize: '14px',
            lineHeight: '1.4',
            boxShadow: '0 4px 16px rgba(0, 0, 0, 0.2)',
            pointerEvents: 'none'
        });

        container.appendChild(toast);
        scheduleTimeout(() => {
            toast.remove();
        }, TOAST_DURATION_MS);
    };

    const createShareClickHandler = (deps) => (event) => {
        if (!event || !event.isTrusted) {
            return;
        }

        const match = findShareTarget(event);
        if (!match) {
            return;
        }

        let cleanText;
        try {
            const useCurrentTime =
                match.mode === 'contextmenu-timestamp' ||
                (match.mode === 'share' && isTimestampShareEnabled(deps.doc));
            const currentTimeSeconds = useCurrentTime ? getPlayerCurrentTime(deps.doc) : null;
            const cleanedUrl = cleanURL(deps.getHref(), {
                currentTimeSeconds,
                stripUrlTimestamp: match.mode === 'contextmenu-url'
            });
            cleanText = formatShareText(extractTitle(deps.doc), cleanedUrl);
        } catch {
            return;
        }

        const copyResult = copyToClipboard(cleanText, deps.clipboardEnv);
        if (!copyResult.ok) {
            return;
        }

        event.stopImmediatePropagation();
        event.preventDefault();

        if (match.mode !== 'share') {
            dismissContextMenu(deps.doc);
        }

        if (copyResult.async) {
            copyResult.promise
                .then(() => deps.notify(deps.doc, '已复制干净链接', false))
                .catch(() => deps.notify(deps.doc, '复制失败，请重试', true));
        } else {
            deps.notify(deps.doc, '已复制干净链接', false);
        }
    };

    const getDefaultClipboardEnv = () => ({
        gmSetClipboard: typeof GM_setClipboard === 'function' ? GM_setClipboard : null,
        gmApi: typeof GM !== 'undefined' ? GM : null,
        navigatorClipboard:
            typeof navigator !== 'undefined' && navigator.clipboard ? navigator.clipboard : null
    });

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = {
            cleanURL,
            extractTitle,
            formatShareText,
            findShareTarget,
            isTimestampShareEnabled,
            getPlayerCurrentTime,
            copyToClipboard,
            showToast,
            createShareClickHandler
        };
        return;
    }

    if (typeof document !== 'undefined' && typeof location !== 'undefined') {
        const handleShareClick = createShareClickHandler({
            doc: document,
            getHref: () => location.href,
            clipboardEnv: getDefaultClipboardEnv(),
            notify: showToast
        });
        document.addEventListener('click', handleShareClick, true);
    }
})();
