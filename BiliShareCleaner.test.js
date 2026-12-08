'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const cleaner = require('./BiliShareCleaner.user.js');

const createMockElement = ({
    matchedSelectors = [],
    textContent = '',
    parentElement = null,
    closestMap = {}
} = {}) => ({
    textContent,
    parentElement,
    matches: (selector) =>
        matchedSelectors.some((item) => selector.includes(item)),
    closest: (selector) => {
        for (const [key, value] of Object.entries(closestMap)) {
            if (selector.includes(key)) {
                return value;
            }
        }
        return null;
    }
});

const createMockDocument = ({
    title = '测试视频_哔哩哔哩_bilibili',
    headingText = null,
    secondaryTitleText = null,
    videoCurrentTime = null,
    bwpCurrentTime = null,
    timestampChecked = false,
    fullscreen = false
} = {}) => {
    const appended = [];
    const fullscreenAppended = [];
    const elementsById = new Map();
    let bodyClickCount = 0;

    const makeToastEl = (list) => {
        const el = {
            id: '',
            textContent: '',
            style: {},
            remove() {
                if (elementsById.get(this.id) === this) {
                    elementsById.delete(this.id);
                }
                const idx = list.indexOf(this);
                if (idx >= 0) list.splice(idx, 1);
            }
        };
        return el;
    };

    const fullscreenElement = fullscreen
        ? {
            appendChild(el) {
                if (el.id) elementsById.set(el.id, el);
                fullscreenAppended.push(el);
            }
        }
        : null;

    return {
        title,
        fullscreenElement,
        body: {
            appendChild(el) {
                if (el.id) elementsById.set(el.id, el);
                appended.push(el);
            },
            click() {
                bodyClickCount += 1;
            }
        },
        _appended: appended,
        _fullscreenAppended: fullscreenAppended,
        _getBodyClickCount: () => bodyClickCount,
        getElementById: (id) => elementsById.get(id) || null,
        createElement: () => makeToastEl(fullscreen ? fullscreenAppended : appended),
        querySelector: (selector) => {
            if (selector === 'h1.video-title') {
                return headingText !== null ? { textContent: headingText } : null;
            }
            if (selector === '.video-title') {
                return secondaryTitleText !== null ? { textContent: secondaryTitleText } : null;
            }
            if (selector === '.bpx-player-video-wrap video' || selector === 'video') {
                return videoCurrentTime !== null ? { currentTime: videoCurrentTime } : null;
            }
            if (selector === '.bpx-player-video-wrap bwp-video' || selector === 'bwp-video') {
                return bwpCurrentTime !== null ? { currentTime: bwpCurrentTime } : null;
            }
            if (selector.includes('checkbox')) {
                return timestampChecked ? { checked: true } : null;
            }
            return null;
        }
    };
};

describe('cleanURL', () => {
    it('strips tracking query parameters while keeping valid p and t', () => {
        const result = cleaner.cleanURL(
            'https://www.bilibili.com/video/BV1xx411c7mD/?spm_id_from=333.999.0.0&vd_source=abc123&p=2&t=45.5'
        );
        assert.equal(result, 'https://www.bilibili.com/video/BV1xx411c7mD/?p=2&t=45.5');
    });

    it('drops hash fragments such as comment reply anchors', () => {
        const result = cleaner.cleanURL(
            'https://www.bilibili.com/video/BV1xx411c7mD/?spm_id_from=333.1007#reply123456789'
        );
        assert.equal(result, 'https://www.bilibili.com/video/BV1xx411c7mD/');
    });

    it('rejects invalid, empty, or negative p and t values and deduplicates', () => {
        const result = cleaner.cleanURL(
            'https://www.bilibili.com/video/BV1xx411c7mD/?p=0&p=2&t=abc&t=-5'
        );
        assert.equal(result, 'https://www.bilibili.com/video/BV1xx411c7mD/');
    });

    it('preserves valid bvid on /list/ routes and ignores it on /video/ routes', () => {
        const listResult = cleaner.cleanURL(
            'https://www.bilibili.com/list/watchlater?bvid=BV1xx411c7mD&oid=123&spm_id_from=333.1007&p=3'
        );
        assert.equal(
            listResult,
            'https://www.bilibili.com/list/watchlater?bvid=BV1xx411c7mD&p=3'
        );

        const videoResult = cleaner.cleanURL(
            'https://www.bilibili.com/video/BV1xx411c7mD/?bvid=BV1other1234&vd_source=xyz'
        );
        assert.equal(videoResult, 'https://www.bilibili.com/video/BV1xx411c7mD/');
    });

    it('overrides t with floored currentTimeSeconds when timestamp sharing is active', () => {
        const result = cleaner.cleanURL(
            'https://www.bilibili.com/video/BV1xx411c7mD/?p=2&t=10&vd_source=xyz',
            { currentTimeSeconds: 123.8 }
        );
        assert.equal(result, 'https://www.bilibili.com/video/BV1xx411c7mD/?p=2&t=123');
    });

    it('omits stale URL timestamp when currentTimeSeconds is 0', () => {
        const result = cleaner.cleanURL(
            'https://www.bilibili.com/video/BV1xx411c7mD/?p=2&t=300&vd_source=xyz',
            { currentTimeSeconds: 0 }
        );
        assert.equal(result, 'https://www.bilibili.com/video/BV1xx411c7mD/?p=2');
    });

    it('strips stale URL timestamp when stripUrlTimestamp is true', () => {
        const result = cleaner.cleanURL(
            'https://www.bilibili.com/video/BV1xx411c7mD/?p=2&t=90&vd_source=xyz',
            { stripUrlTimestamp: true }
        );
        assert.equal(result, 'https://www.bilibili.com/video/BV1xx411c7mD/?p=2');
    });
});

describe('extractTitle and formatShareText', () => {
    it('prefers h1.video-title over .video-title and document.title', () => {
        const doc = createMockDocument({
            title: '旧标题_哔哩哔哩_bilibili',
            headingText: '  新视频标题  ',
            secondaryTitleText: '侧边栏推荐标题'
        });
        assert.equal(cleaner.extractTitle(doc), '新视频标题');

        const fallbackDoc = createMockDocument({
            title: '旧标题_哔哩哔哩_bilibili',
            secondaryTitleText: '备选标题'
        });
        assert.equal(cleaner.extractTitle(fallbackDoc), '备选标题');
    });

    it('falls back to cleaned document.title when heading is absent', () => {
        const doc = createMockDocument({ title: '普通视频_哔哩哔哩bilibili' });
        assert.equal(cleaner.extractTitle(doc), '普通视频');
    });

    it('omits leading space when title is empty', () => {
        assert.equal(
            cleaner.formatShareText('', 'https://www.bilibili.com/video/BV1xx411c7mD/'),
            'https://www.bilibili.com/video/BV1xx411c7mD/'
        );
        assert.equal(
            cleaner.formatShareText('视频标题', 'https://www.bilibili.com/video/BV1xx411c7mD/'),
            '视频标题 https://www.bilibili.com/video/BV1xx411c7mD/'
        );
    });
});

describe('findShareTarget', () => {
    it('matches share buttons including QQ/WeChat/copy-link via composedPath', () => {
        const qqBtn = createMockElement({ matchedSelectors: ['[id^="share-btn-"]'] });
        const svgChild = createMockElement();
        const result = cleaner.findShareTarget({
            target: svgChild,
            composedPath: () => [svgChild, qqBtn]
        });
        assert.deepEqual(result, { element: qqBtn, mode: 'share' });
    });

    it('matches player context menu copy options', () => {
        const urlItem = createMockElement({
            matchedSelectors: ['.bpx-player-contextmenu-item'],
            textContent: '复制视频地址'
        });
        const tsItem = createMockElement({
            matchedSelectors: ['.bpx-player-contextmenu-item'],
            textContent: '复制视频地址(精准空降)'
        });
        const statsItem = createMockElement({
            matchedSelectors: ['.bpx-player-contextmenu-item'],
            textContent: '视频统计信息'
        });

        assert.equal(
            cleaner.findShareTarget({ target: urlItem, composedPath: () => [urlItem] })?.mode,
            'contextmenu-url'
        );
        assert.equal(
            cleaner.findShareTarget({ target: tsItem, composedPath: () => [tsItem] })?.mode,
            'contextmenu-timestamp'
        );
        assert.equal(
            cleaner.findShareTarget({ target: statsItem, composedPath: () => [statsItem] }),
            null
        );
    });

    it('safely handles non-Element targets such as Text nodes or document without throwing', () => {
        const copyBtn = createMockElement({
            closestMap: { '.copy-link': { id: 'copy' } }
        });
        const textNode = { nodeType: 3, parentElement: copyBtn };
        assert.equal(cleaner.findShareTarget({ target: textNode })?.mode, 'share');
        assert.equal(cleaner.findShareTarget({ target: {} }), null);
        assert.equal(cleaner.findShareTarget({ target: null }), null);
    });
});

describe('copyToClipboard', () => {
    it('uses synchronous GM_setClipboard with text type first', () => {
        const calls = [];
        const res = cleaner.copyToClipboard('hello', {
            gmSetClipboard: (text, type) => calls.push([text, type])
        });
        assert.deepEqual(res, { ok: true, async: false });
        assert.deepEqual(calls, [['hello', 'text']]);
    });

    it('falls back to GM.setClipboard when GM_setClipboard throws', async () => {
        const calls = [];
        const res = cleaner.copyToClipboard('hello', {
            gmSetClipboard: () => {
                throw new Error('blocked');
            },
            gmApi: {
                setClipboard: async (text, type) => calls.push([text, type])
            }
        });
        assert.equal(res.ok, true);
        assert.equal(res.async, true);
        await res.promise;
        assert.deepEqual(calls, [['hello', 'text']]);
    });

    it('falls back to navigator.clipboard.writeText when GM.setClipboard rejects asynchronously', async () => {
        let written = '';
        const res = cleaner.copyToClipboard('hello', {
            gmApi: {
                setClipboard: async () => Promise.reject(new Error('gm failed'))
            },
            navigatorClipboard: {
                writeText: async (text) => {
                    written = text;
                }
            }
        });
        assert.equal(res.ok, true);
        assert.equal(res.async, true);
        await res.promise;
        assert.equal(written, 'hello');
    });

    it('falls back to navigator.clipboard.writeText when GM APIs are unavailable', async () => {
        let written = '';
        const res = cleaner.copyToClipboard('hello', {
            navigatorClipboard: {
                writeText: async (text) => {
                    written = text;
                }
            }
        });
        assert.equal(res.ok, true);
        assert.equal(res.async, true);
        await res.promise;
        assert.equal(written, 'hello');
    });

    it('returns ok: false when no clipboard API works', () => {
        const res = cleaner.copyToClipboard('hello', {});
        assert.equal(res.ok, false);
    });
});

describe('createShareClickHandler', () => {
    it('ignores untrusted synthetic click events', () => {
        const copied = [];
        const doc = createMockDocument();
        const handler = cleaner.createShareClickHandler({
            doc,
            getHref: () => 'https://www.bilibili.com/video/BV1xx411c7mD/?vd_source=abc',
            clipboardEnv: { gmSetClipboard: (text) => copied.push(text) },
            notify: () => {}
        });

        const btn = createMockElement({ matchedSelectors: ['.copy-link'] });
        let prevented = false;
        handler({
            isTrusted: false,
            target: btn,
            composedPath: () => [btn],
            stopImmediatePropagation: () => {
                prevented = true;
            },
            preventDefault: () => {
                prevented = true;
            }
        });

        assert.equal(copied.length, 0);
        assert.equal(prevented, false);
    });

    it('copies cleaned title + URL with currentTime when timestamp checkbox is checked and shows toast', () => {
        const copied = [];
        const toasts = [];
        const doc = createMockDocument({
            headingText: '教程视频',
            videoCurrentTime: 88.9,
            timestampChecked: true
        });
        const handler = cleaner.createShareClickHandler({
            doc,
            getHref: () => 'https://www.bilibili.com/video/BV1xx411c7mD/?spm_id_from=123&p=2#reply1',
            clipboardEnv: { gmSetClipboard: (text) => copied.push(text) },
            notify: (_doc, msg, isErr) => toasts.push([msg, isErr])
        });

        const btn = createMockElement({ matchedSelectors: ['[id^="share-btn-"]'] });
        let stopped = false;
        let prevented = false;
        handler({
            isTrusted: true,
            target: btn,
            composedPath: () => [btn],
            stopImmediatePropagation: () => {
                stopped = true;
            },
            preventDefault: () => {
                prevented = true;
            }
        });

        assert.deepEqual(copied, ['教程视频 https://www.bilibili.com/video/BV1xx411c7mD/?p=2&t=88']);
        assert.equal(stopped, true);
        assert.equal(prevented, true);
        assert.deepEqual(toasts, [['已复制干净链接', false]]);
    });

    it('does not block native handler when all clipboard APIs are unavailable', () => {
        const doc = createMockDocument();
        const handler = cleaner.createShareClickHandler({
            doc,
            getHref: () => 'https://www.bilibili.com/video/BV1xx411c7mD/',
            clipboardEnv: {},
            notify: () => {}
        });

        const btn = createMockElement({ matchedSelectors: ['.copy-link'] });
        let blocked = false;
        handler({
            isTrusted: true,
            target: btn,
            composedPath: () => [btn],
            stopImmediatePropagation: () => {
                blocked = true;
            },
            preventDefault: () => {
                blocked = true;
            }
        });

        assert.equal(blocked, false);
    });

    it('handles async clipboard success and failure with corresponding toast notifications', async () => {
        const toasts = [];
        const doc = createMockDocument({ headingText: '异步测试' });
        const btn = createMockElement({ matchedSelectors: ['.copy-link'] });
        const makeEvent = () => ({
            isTrusted: true,
            target: btn,
            composedPath: () => [btn],
            stopImmediatePropagation: () => {},
            preventDefault: () => {}
        });

        const okHandler = cleaner.createShareClickHandler({
            doc,
            getHref: () => 'https://www.bilibili.com/video/BV1xx411c7mD/',
            clipboardEnv: {
                navigatorClipboard: { writeText: async () => {} }
            },
            notify: (_doc, msg, isErr) => toasts.push([msg, isErr])
        });
        okHandler(makeEvent());

        const failHandler = cleaner.createShareClickHandler({
            doc,
            getHref: () => 'https://www.bilibili.com/video/BV1xx411c7mD/',
            clipboardEnv: {
                navigatorClipboard: { writeText: async () => Promise.reject(new Error('denied')) }
            },
            notify: (_doc, msg, isErr) => toasts.push([msg, isErr])
        });
        failHandler(makeEvent());

        await new Promise((resolve) => setImmediate(resolve));
        assert.deepEqual(toasts, [
            ['已复制干净链接', false],
            ['复制失败，请重试', true]
        ]);
    });

    it('supports context menu URL copy without stale timestamp and ignores invalid URLs safely', () => {
        const copied = [];
        const doc = createMockDocument({ headingText: '右键菜单', videoCurrentTime: 0 });
        const menuItem = createMockElement({
            matchedSelectors: ['.bpx-player-contextmenu-item'],
            textContent: '复制视频地址'
        });

        const handler = cleaner.createShareClickHandler({
            doc,
            getHref: () => 'https://www.bilibili.com/video/BV1xx411c7mD/?t=55&p=2',
            clipboardEnv: { gmSetClipboard: (text) => copied.push(text) },
            notify: () => {}
        });
        handler({
            isTrusted: true,
            target: menuItem,
            composedPath: () => [menuItem],
            stopImmediatePropagation: () => {},
            preventDefault: () => {}
        });
        assert.deepEqual(copied, ['右键菜单 https://www.bilibili.com/video/BV1xx411c7mD/?p=2']);

        let blocked = false;
        const brokenUrlHandler = cleaner.createShareClickHandler({
            doc,
            getHref: () => 'not-a-valid-url',
            clipboardEnv: { gmSetClipboard: (text) => copied.push(text) },
            notify: () => {}
        });
        brokenUrlHandler({
            isTrusted: true,
            target: menuItem,
            composedPath: () => [menuItem],
            stopImmediatePropagation: () => {
                blocked = true;
            },
            preventDefault: () => {
                blocked = true;
            }
        });
        assert.equal(blocked, false);
        assert.equal(cleaner.getPlayerCurrentTime(doc), 0);
        assert.equal(doc._getBodyClickCount(), 1);
    });

    it('supports contextmenu-timestamp with bwp-video player and omits stale t at 0s', () => {
        const copied = [];
        const wasmDoc = createMockDocument({ headingText: 'WASM视频', bwpCurrentTime: 65.4 });
        const tsMenuItem = createMockElement({
            matchedSelectors: ['.bpx-player-contextmenu-item'],
            textContent: '复制视频地址(精准空降)'
        });

        const wasmHandler = cleaner.createShareClickHandler({
            doc: wasmDoc,
            getHref: () => 'https://www.bilibili.com/video/BV1xx411c7mD/?t=999&vd_source=abc',
            clipboardEnv: { gmSetClipboard: (text) => copied.push(text) },
            notify: () => {}
        });
        wasmHandler({
            isTrusted: true,
            target: tsMenuItem,
            composedPath: () => [tsMenuItem],
            stopImmediatePropagation: () => {},
            preventDefault: () => {}
        });
        assert.deepEqual(copied, ['WASM视频 https://www.bilibili.com/video/BV1xx411c7mD/?t=65']);

        const zeroDoc = createMockDocument({ headingText: '开头视频', videoCurrentTime: 0.4 });
        const zeroCopied = [];
        const zeroHandler = cleaner.createShareClickHandler({
            doc: zeroDoc,
            getHref: () => 'https://www.bilibili.com/video/BV1xx411c7mD/?t=300',
            clipboardEnv: { gmSetClipboard: (text) => zeroCopied.push(text) },
            notify: () => {}
        });
        zeroHandler({
            isTrusted: true,
            target: tsMenuItem,
            composedPath: () => [tsMenuItem],
            stopImmediatePropagation: () => {},
            preventDefault: () => {}
        });
        assert.deepEqual(zeroCopied, ['开头视频 https://www.bilibili.com/video/BV1xx411c7mD/']);
    });
});

describe('showToast', () => {
    it('creates a textContent-only toast and replaces any existing toast', () => {
        const doc = createMockDocument();
        const timers = [];
        const fakeSetTimeout = (fn) => {
            timers.push(fn);
            return timers.length;
        };

        cleaner.showToast(doc, '第一次提示', false, fakeSetTimeout);
        assert.equal(doc._appended.length, 1);
        assert.equal(doc._appended[0].textContent, '第一次提示');

        cleaner.showToast(doc, '第二次提示', true, fakeSetTimeout);
        assert.equal(doc._appended.length, 1);
        assert.equal(doc._appended[0].textContent, '第二次提示');

        timers[timers.length - 1]();
        assert.equal(doc._appended.length, 0);
    });

    it('mounts toast inside fullscreenElement when player is fullscreen', () => {
        const doc = createMockDocument({ fullscreen: true });
        cleaner.showToast(doc, '全屏复制成功', false, () => 1);
        assert.equal(doc._fullscreenAppended.length, 1);
        assert.equal(doc._fullscreenAppended[0].textContent, '全屏复制成功');
        assert.equal(doc._appended.length, 0);
    });
});
