// ==UserScript==
// @name               MissAV video download tool
// @name:ar            أداة تنزيل الفيديو Missav
// @name:bg            Инструмент за изтегляне на видео Missav
// @name:cs            Nástroj ke stažení videa Missav
// @name:da            Missav Video Download Tool
// @name:de            Missav Video Download Tool
// @name:el            Εργαλείο λήψης βίντεο Missav Video
// @name:en            MissAV video download tool
// @name:eo            Missav Video Elŝuti ilon
// @name:es            Herramienta de descarga de video de Missav
// @name:fi            Missav Video Lataa työkalu
// @name:fr            Outil de téléchargement vidéo Missav
// @name:fr-CA         Outil de téléchargement vidéo Missav
// @name:he            כלי הורדת וידאו של Missav
// @name:hr            Alat za preuzimanje videozapisa Missav
// @name:hu            Missav videó letöltési eszköz
// @name:id            Alat Unduh Video Missav
// @name:it            Strumento di download video MISSAV
// @name:ja            Missavビデオダウンロードツール
// @name:ka            Missav Video ჩამოტვირთვის ინსტრუმენტი
// @name:ko            Missav 비디오 다운로드 도구
// @name:nb            Missav Video Download Tool
// @name:nl            Missav Video Download Tool
// @name:pl            Narzędzie do pobierania wideo MissAV
// @name:pt-BR         Ferramenta de download de vídeo missav
// @name:ro            Instrument de descărcare video MissAv
// @name:ru            Инструмент загрузки видео Missav
// @name:sk            Nástroj na stiahnutie videa Missav
// @name:sr            Алат за преузимање видео записа Мисав
// @name:sv            Missav video nedladdningsverktyg
// @name:th            เครื่องมือดาวน์โหลดวิดีโอ Missav
// @name:tr            Missav Video İndir Aracı
// @name:ug            Missava video download
// @name:uk            Інструмент завантаження відео Missav
// @name:vi            Công cụ tải xuống video missav
// @name:zh            MissAV视频下载工具
// @name:zh-CN         MissAV视频下载工具
// @name:zh-HK         MissAV視頻下載工具
// @name:zh-SG         MissAV视频下载工具
// @name:zh-TW         MissAV視頻下載工具
// @author             domm671
// @namespace          https://github.com/ChinaGodMan/UserScripts
// @license            MIT
// @match              *://missav.ws/*
// @match              *://missav.live/*
// @match              *://missav.ai/*
// @match              *://missav123.com/*
// @match              *://missav.fans/*
// @match              *://missav.media/*
// @description        Discover available media used by the player and save supported public, unencrypted sources.
// @description:zh-CN  识别播放器使用的视频源并保存受支持的公开无加密媒体。
// @version            2026.12.17.2
// @run-at             document-start
// @grant              none
// @sandbox            raw
// @downloadURL        none
// ==/UserScript==

(() => {
    'use strict';

    const MAX_MANIFEST = 2 * 1024 * 1024;
    const MAX_DOWNLOAD = 512 * 1024 * 1024;
    const DISK_THRESHOLD = 32 * 1024 * 1024;
    const MAX_PART_BUFFER = 64 * 1024 * 1024;
    const STAGED_FILE_RETENTION = 24 * 60 * 60 * 1000;
    const STAGING_DIRECTORY = 'missav-download-tool-staging';
    const MEDIA_TYPES = { ts: 'video/mp2t', mp4: 'video/mp4', m4a: 'audio/mp4' };
    const MAX_PARTS = 8000;
    const MAX_SOURCES = 40;
    const PARALLEL = 4;
    const doc = document;
    const originalFetch = window.fetch.bind(window);
    const sources = new Map();
    const views = new Map();
    const blockedVariants = new Set();
    let route = location.origin + location.pathname + location.search;
    let routeVersion = 0;
    let since = 0;
    let protectedPage = false;
    let blobSeen = false;
    let mediaSourceSeen = false;
    let crossFrameSeen = false;
    let hasPlayer = false;
    let active = null;
    let panel;
    let scanTimer;
    let renderTimer;

    class DownloadError extends Error {
        constructor(message, retry = false, delay = 0) {
            super(message);
            this.retry = retry;
            this.delay = delay;
        }
    }

    class PartBufferError extends DownloadError {}

    function absolute(value, base, allowBlob = false) {
        if (typeof value !== 'string' || !value.trim() || value.length > 8192) return null;
        try {
            const url = new URL(value.trim(), base);
            if (url.protocol === 'blob:' && allowBlob && url.origin === location.origin) return url;
            if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
            url.hash = '';
            return url;
        } catch {
            return null;
        }
    }

    function mediaKind(url, mime = '') {
        const path = url.pathname.toLowerCase();
        const type = mime.split(';', 1)[0].trim().toLowerCase();
        if (/\.(?:m3u8|m3u)$/.test(path) || /^(?:application|audio)\/(?:vnd\.apple\.mpegurl|x-mpegurl|mpegurl)$/.test(type)) return 'HLS';
        if (/\.mpd$/.test(path) || type === 'application/dash+xml') return 'DASH';
        if (/\.(?:m4s|cmfv|cmfa|ts|vtt|aac|m4a)$/.test(path) ||
            /(?:^|\/)(?:init|segment|chunk|frag)[-_.\d]/.test(path)) return '';
        if (/\.(?:mp4|m4v|webm|ogv|mov)$/.test(path) ||
            /^video\/(?:mp4|webm|ogg|quicktime|x-m4v)$/.test(type)) return '直链';
        return '';
    }

    function refreshRoute() {
        const next = location.origin + location.pathname + location.search;
        if (next === route) return;
        route = next;
        routeVersion++;
        since = performance.now();
        views.forEach(view => { view.since = view.performance.now(); });
        active?.abort();
        sources.clear();
        blockedVariants.clear();
        protectedPage = false;
        hasPlayer = blobSeen = mediaSourceSeen = crossFrameSeen = false;
        const input = panel?.root.querySelector('input');
        if (input) {
            input.hidden = true;
            input.value = '';
        }
        message('');
        requestScan();
        requestRender();
    }

    function addSource(value, base, mime, via, explicitKind) {
        refreshRoute();
        const url = absolute(value, base, true);
        if (!url) return;
        const kind = explicitKind || (url.protocol === 'blob:' ? 'Blob' : mediaKind(url, mime));
        if (!kind) return;
        const existing = sources.get(url.href);
        if (existing) {
            if (existing.kind === '直链' && (kind === 'DASH' || kind === 'HLS')) {
                existing.kind = kind;
                existing.checked = null;
                requestRender();
            }
            return;
        }
        if (sources.size >= MAX_SOURCES) {
            const low = [...sources.values()].find(item => !item.checked && item.via === '资源记录');
            if (!low || via === '资源记录') return;
            sources.delete(low.url);
        }
        sources.set(url.href, { url: url.href, kind, via, checked: null });
        requestRender();
    }

    function markProtected() {
        refreshRoute();
        protectedPage = true;
        active?.abort();
        message('播放器报告了受保护媒体，已停止复制和下载。');
        requestRender();
    }

    function textKind(prefix) {
        const start = prefix.trimStart();
        if (/^#EXTM3U(?:\r?\n|$)/.test(start)) return 'HLS';
        if (/^(?:<\?xml[^>]*\?>\s*)?(?:<!--[\s\S]*?-->\s*)*<(?:[\w.-]+:)?MPD(?:\s|>)/.test(start)) return 'DASH';
        return '';
    }

    function observeWindow(view, childDoc, state) {
        // Firefox userscript worlds may expose native APIs through Xray wrappers.
        const page = view.wrappedJSObject || view;
        const blobTypes = new Map();
        state.blobTypes = blobTypes;
        const eligible = () => childDoc === doc || (state.frame?.isConnected && state.frame.contentDocument === childDoc);
        const report = (url, mime, via, kind) => {
            if (eligible()) addSource(url, childDoc.baseURI, mime, via, kind);
        };

        function patch(object, key, create) {
            try {
                if (typeof object?.[key] !== 'function') return;
                const wrapper = create(object[key]);
                object[key] = page !== view && typeof exportFunction === 'function'
                    ? exportFunction(wrapper, page)
                    : wrapper;
            } catch {
                // DOM and Resource Timing still work if the manager isolates page APIs.
            }
        }

        patch(page, 'fetch', native => function (input, init) {
            const result = Reflect.apply(native, this, arguments);
            try {
                refreshRoute();
                const startedRoute = routeVersion;
                if (String(init?.method || input?.method || 'GET').toUpperCase() !== 'GET') return result;
                const original = typeof input === 'string' ? input : input?.url || input?.href;
                result.then(response => {
                    refreshRoute();
                    if (routeVersion !== startedRoute || !response.ok || !response.url) return;
                    const mime = response.headers.get('content-type') || '';
                    const url = absolute(response.url, childDoc.baseURI);
                    const requested = absolute(original, childDoc.baseURI);
                    if (!url) return;
                    const kind = mediaKind(url, mime) || (requested && mediaKind(requested));
                    if (kind && (kind !== '直链' || response.status === 200 || mime.startsWith('video/'))) {
                        report(url.href, mime, 'Fetch', kind);
                    } else if (!kind && /^(?:text\/plain|application\/xml|text\/xml|application\/octet-stream)(?:;|$)/i.test(mime)) {
                        const length = Number(response.headers.get('content-length'));
                        if (length > 0 && length <= MAX_MANIFEST && response.body) {
                            const reader = response.clone().body.getReader();
                            reader.read().then(({ value }) => {
                                const detected = value && textKind(new TextDecoder().decode(value.subarray(0, 4096)));
                                refreshRoute();
                                if (detected && routeVersion === startedRoute) report(url.href, '', 'Fetch 内容', detected);
                            }).finally(() => { reader.cancel().catch(() => {}); }).catch(() => {});
                        }
                    }
                }).catch(() => {});
            } catch {
                // Observation must leave the player's fetch result and rejection intact.
            }
            return result;
        });

        const xhr = page.XMLHttpRequest?.prototype;
        const getRequests = new WeakSet();
        patch(xhr, 'open', native => function (method) {
            const result = Reflect.apply(native, this, arguments);
            getRequests.delete(this);
            if (typeof method === 'string' && method.toUpperCase() === 'GET') getRequests.add(this);
            return result;
        });
        patch(xhr, 'send', native => function () {
            if (!getRequests.has(this)) return Reflect.apply(native, this, arguments);
            refreshRoute();
            const startedRoute = routeVersion;
            const onEnd = () => {
                try {
                    refreshRoute();
                    if (routeVersion !== startedRoute || this.status < 200 || this.status >= 300 || !this.responseURL) return;
                    const mime = this.getResponseHeader('Content-Type') || '';
                    const url = absolute(this.responseURL, childDoc.baseURI);
                    if (!url) return;
                    const kind = mediaKind(url, mime) || (
                        (!this.responseType || this.responseType === 'text') &&
                        /^(?:text\/plain|application\/xml|text\/xml|application\/octet-stream)(?:;|$)/i.test(mime)
                        ? textKind(this.responseText.slice(0, 4096)) : '');
                    if (kind) report(url.href, mime, 'XHR', kind);
                } catch {
                    // The player still owns the response.
                }
            };
            this.addEventListener('loadend', onEnd, { once: true });
            try {
                return Reflect.apply(native, this, arguments);
            } catch (error) {
                this.removeEventListener('loadend', onEnd);
                throw error;
            }
        });

        patch(page.URL, 'createObjectURL', native => function (object) {
            const url = Reflect.apply(native, this, arguments);
            try {
                const kind = page.MediaSource && object instanceof page.MediaSource ? 'MSE' : 'Blob';
                if (blobTypes.size >= 128) blobTypes.delete(blobTypes.keys().next().value);
                blobTypes.set(url, kind);
            } catch {
                // Older or isolated worlds can still identify blob: from the video element.
            }
            return url;
        });
        patch(page.HTMLMediaElement?.prototype, 'setMediaKeys', native => function (keys) {
            const result = Reflect.apply(native, this, arguments);
            if (keys && eligible()) markProtected();
            return result;
        });
    }

    function harvest(entries, childDoc, state) {
        refreshRoute();
        for (const entry of entries) {
            if (entry.startTime >= state.since && (!entry.responseStatus || entry.responseStatus < 400)) {
                addSource(entry.name, childDoc.baseURI, '', '资源记录');
            }
        }
    }

    function watchDocument(childDoc, view, frame) {
        if (views.has(childDoc)) return views.get(childDoc);
        const state = { frame, since: childDoc === doc ? since : 0, performance: view.performance, blobTypes: new Map(),
            configs: new WeakMap() };
        views.set(childDoc, state);
        try { observeWindow(view, childDoc, state); } catch { /* inaccessible window */ }
        try {
            state.resources = new view.PerformanceObserver(list => {
                if (views.has(childDoc)) harvest(list.getEntries(), childDoc, state);
            });
            state.resources.observe({ type: 'resource', buffered: true });
        } catch {
            harvest(view.performance.getEntriesByType('resource'), childDoc, state);
        }
        const relevant = 'video, source, iframe, frame, script:not([src]), meta, [data-config], [data-hls], [data-mpd], [data-video-src]';
        const affected = node => node.nodeType === 1 && (node.matches(relevant) || node.querySelector(relevant));
        state.changes = new MutationObserver(records => {
            if (records.some(record => record.type === 'attributes' || record.target.closest?.(relevant) ||
                (record.type === 'characterData' && record.target.parentElement?.matches(relevant)) ||
                [...record.addedNodes, ...record.removedNodes].some(affected)) ||
                (childDoc === doc && panel && !panel.host.isConnected)) requestScan();
        });
        state.changes.observe(childDoc, {
            childList: true, subtree: true, characterData: true, attributes: true,
            attributeFilter: ['src', 'srcdoc', 'type', 'content', 'data-src', 'data-hls', 'data-mpd', 'data-video-src', 'data-config']
        });
        state.listener = event => {
            if (event.type === 'encrypted' && event.target?.localName === 'video') markProtected();
            else if (['video', 'iframe', 'frame'].includes(event.target?.localName)) requestScan();
        };
        for (const event of ['load', 'loadedmetadata', 'emptied', 'play', 'encrypted']) {
            childDoc.addEventListener(event, state.listener, true);
        }
        return state;
    }

    function scanConfig(text, base) {
        if (!text || text.length > 262144) return;
        const region = text.replace(/\\(?:\/|u002[fF])/g, '/')
            .replace(/\\u0026|&amp;|&#38;/gi, '&').replace(/\\u003[dD]/g, '=');
        const literal = /["']((?:(?:https?:)?\/\/|\.{1,2}\/|\/)?[^"'<>\\\s{}]{1,4096}?\.(?:m3u8|m3u|mpd|mp4|m4v|webm|ogv|mov)(?:[?#][^"'<>\\\s{}]*)?)["']/gi;
        for (const match of region.matchAll(literal)) addSource(match[1], base, '', '播放器配置');
    }

    function scanDocument(childDoc, view, frame, visited, depth = 0) {
        if (depth > 5 || visited.size >= 16 || visited.has(childDoc)) return;
        visited.add(childDoc);
        const state = watchDocument(childDoc, view, frame);
        if (!state.resources) harvest(state.performance.getEntriesByType('resource'), childDoc, state);
        for (const video of childDoc.querySelectorAll('video')) {
            hasPlayer = true;
            if (video.mediaKeys) markProtected();
            if (video.srcObject) mediaSourceSeen = true;
            const values = [video.currentSrc, video.getAttribute('src'), video.getAttribute('data-src'),
                video.getAttribute('data-video-src'), video.getAttribute('data-hls'), video.getAttribute('data-mpd')];
            for (const value of values) {
                if (!value) continue;
                if (value.startsWith('blob:')) {
                    blobSeen = true;
                    if (state.blobTypes.get(value) === 'MSE') {
                        mediaSourceSeen = true;
                        continue;
                    }
                }
                const kind = value === video.getAttribute('data-hls') ? 'HLS'
                    : value === video.getAttribute('data-mpd') ? 'DASH'
                    : value.startsWith('blob:') ? 'Blob' : '';
                const url = absolute(value, childDoc.baseURI, true);
                if (url) addSource(value, childDoc.baseURI, '', '视频元素', kind || mediaKind(url) || '直链');
            }
            for (const source of video.querySelectorAll('source[src], source[data-src]')) {
                const value = source.getAttribute('src') || source.getAttribute('data-src');
                const mime = source.getAttribute('type') || '';
                const url = absolute(value, childDoc.baseURI, true);
                if (!url || state.blobTypes.get(url.href) === 'MSE') continue;
                addSource(value, childDoc.baseURI, mime, 'source', url.protocol === 'blob:' ? 'Blob' : mediaKind(url, mime) || '直链');
            }
        }
        const meta = 'meta[property="og:video:url"], meta[property="og:video:secure_url"], meta[property="og:video"], meta[itemprop="contentUrl"]';
        for (const element of childDoc.querySelectorAll(meta)) {
            addSource(element.content, childDoc.baseURI, '', '页面元数据');
        }
        for (const element of childDoc.querySelectorAll('script:not([src]), [data-config], [data-hls], [data-mpd], [data-video-src]')) {
            const config = element.getAttribute('data-config') ?? (element.localName === 'script' ? element.textContent : '');
            const previous = state.configs.get(element);
            if (config && (previous?.text !== config || previous.base !== childDoc.baseURI)) {
                scanConfig(config, childDoc.baseURI);
                state.configs.set(element, { text: config, base: childDoc.baseURI });
            }
            for (const [attr, kind] of [['data-hls', 'HLS'], ['data-mpd', 'DASH'], ['data-video-src', '']]) {
                addSource(element.getAttribute(attr), childDoc.baseURI, '', '播放器属性', kind);
            }
        }
        for (const child of childDoc.querySelectorAll('iframe, frame')) {
            try {
                if (child.contentDocument && child.contentWindow) {
                    scanDocument(child.contentDocument, child.contentWindow, child, visited, depth + 1);
                } else if (child.src || child.hasAttribute('sandbox')) {
                    crossFrameSeen = true;
                }
            } catch {
                crossFrameSeen = true;
            }
        }
    }

    function requestScan() {
        if (scanTimer) return;
        scanTimer = setTimeout(() => {
            scanTimer = null;
            refreshRoute();
            const visited = new Set();
            scanDocument(doc, window, null, visited);
            for (const [watched, state] of views) {
                if (visited.has(watched)) continue;
                state.changes.disconnect();
                state.resources?.disconnect();
                for (const event of ['load', 'loadedmetadata', 'emptied', 'play', 'encrypted']) {
                    watched.removeEventListener(event, state.listener, true);
                }
                views.delete(watched);
            }
            if (doc.body && (hasPlayer || sources.size || crossFrameSeen || doc.querySelector('.order-first h1'))) mount();
            requestRender();
        }, 100);
    }

    async function readBytes(response, limit, budget, limitError) {
        if (!response.body) throw new DownloadError('服务器没有返回可读取的内容。');
        const checkSize = (size, nextChunk) => {
            if (size > limit) throw limitError;
            if (budget && nextChunk > budget.left) throw new DownloadError(budget.message);
        };
        const declared = Number(response.headers.get('content-length'));
        checkSize(declared, declared);
        const reader = response.body.getReader();
        const chunks = [];
        let size = 0;
        let reserved = 0;
        try {
            for (;;) {
                const { done, value } = await reader.read();
                if (done) break;
                size += value.byteLength;
                checkSize(size, value.byteLength);
                if (budget) {
                    budget.left -= value.byteLength;
                    reserved += value.byteLength;
                }
                chunks.push(value);
            }
        } catch (error) {
            if (budget) budget.left += reserved;
            reader.cancel().catch(() => {});
            throw error;
        } finally {
            reader.releaseLock();
        }
        if (!size) throw new DownloadError('服务器返回了空文件。');
        return new Blob(chunks);
    }

    function throwIfCancelled(signal) {
        if (signal.aborted) throw new DownloadError('下载或检查已取消。');
    }

    function delay(ms, signal) {
        return new Promise(resolve => {
            const finish = () => {
                clearTimeout(timer);
                signal.removeEventListener('abort', finish);
                resolve();
            };
            const timer = setTimeout(finish, ms);
            signal.addEventListener('abort', finish, { once: true });
            if (signal.aborted) finish();
        });
    }

    async function request(url, signal, stage, { range, manifest = false, budget, part = false } = {}) {
        const headers = range ? { Range: 'bytes=' + range.start + '-' + range.end } : undefined;
        for (let attempt = 0; ; attempt++) {
            throwIfCancelled(signal);
            const child = new AbortController();
            const abort = () => child.abort();
            signal.addEventListener('abort', abort, { once: true });
            const timer = setTimeout(abort, manifest ? 20000 : 60000);
            let response;
            let failure;
            try {
                response = await originalFetch(url, {
                    signal: child.signal, credentials: 'omit', cache: manifest ? 'no-store' : 'default', headers
                });
                if (!response.ok) {
                    const status = response.status;
                    const retryAfter = response.headers.get('retry-after');
                    const wait = retryAfter ? (/^\d+$/.test(retryAfter)
                        ? Number(retryAfter) * 1000 : Math.max(0, Date.parse(retryAfter) - Date.now())) : 0;
                    const retry = (status === 408 || status === 429 || status >= 500) && !(wait > 6000);
                    const detail = status === 401 || status === 403 ? '，服务器拒绝访问'
                        : status === 404 || status === 410 ? '，地址可能已失效' : '';
                    throw new DownloadError('HTTP ' + status + detail + '。', retry, wait || 0);
                }
                const type = (response.headers.get('content-type') || '').split(';')[0].toLowerCase();
                if (type === 'text/html' || type === 'application/json' || type.endsWith('+json')) {
                    throw new DownloadError('服务器返回页面或错误数据。');
                }
                if (range) {
                    const contentRange = response.headers.get('content-range');
                    const match = /^bytes (\d+)-(\d+)\/(\d+|\*)$/i.exec(contentRange || '');
                    if (response.status !== 206 || !match || Number(match[1]) !== range.start ||
                        Number(match[2]) !== range.end || (match[3] !== '*' && Number(match[3]) <= range.end)) {
                        throw new DownloadError('服务器未返回请求的字节范围，跨域时还需公开 Content-Range。');
                    }
                } else if (response.status !== 200) {
                    throw new DownloadError('服务器未返回完整内容（HTTP ' + response.status + '）。');
                }
                const expected = range ? range.end - range.start + 1 : null;
                const limit = manifest ? MAX_MANIFEST : part === 'parallel' ? MAX_PART_BUFFER : MAX_DOWNLOAD;
                const limitError = expected !== null && expected <= limit
                    ? new DownloadError('响应字节数超过清单指定的范围。')
                    : part === 'parallel' ? new PartBufferError('分片需要单独读取。')
                    : new DownloadError(manifest ? '清单超过 2 MiB。'
                        : part ? '单个分片超过 512 MiB。' : '文件超过 512 MiB 内存上限。');
                const body = await readBytes(response, Math.min(limit, expected ?? limit), budget,
                    limitError);
                if (expected !== null && body.size !== expected) throw new DownloadError('字节范围长度与响应不符。');
                throwIfCancelled(signal);
                return { body, base: response.url || url };
            } catch (error) {
                if (response?.body && !response.body.locked) response.body.cancel().catch(() => {});
                throwIfCancelled(signal);
                failure = error instanceof DownloadError ? error : new DownloadError(child.signal.aborted
                    ? '请求超时。' : '浏览器无法读取资源（网络、CORS 或页面安全策略）。', true);
            } finally {
                clearTimeout(timer);
                signal.removeEventListener('abort', abort);
            }
            if (failure instanceof PartBufferError) throw failure;
            if (!failure.retry || attempt >= 2) throw new DownloadError(stage + ' · ' + failure.message);
            await delay(Math.max(failure.delay, 500 * 2 ** attempt), signal);
        }
    }

    function mediaUri(value, base) {
        const url = absolute(value, base);
        if (!url || value.includes('{$')) throw new DownloadError('清单包含无法解析的媒体地址或变量。');
        return url.href;
    }

    function attributes(line) {
        const attrs = Object.create(null);
        for (const match of line.slice(line.indexOf(':') + 1).matchAll(/(?:^|,)\s*([A-Z0-9-]+)=("[^"]*"|[^,]*)/g)) {
            attrs[match[1]] = match[2].replace(/^"|"$/g, '').trim();
        }
        return attrs;
    }

    function byteRange(start, end) {
        if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start) {
            throw new DownloadError('清单包含无效的字节范围。');
        }
        return { start, end };
    }

    function hlsPart(value, range, base, previous) {
        const url = mediaUri(value, base);
        if (!range) return { url };
        const match = /^(\d+)(?:@(\d+))?$/.exec(range);
        if (!match || Number(match[1]) === 0) throw new DownloadError('HLS 字节范围无效。');
        const start = match[2] !== undefined ? Number(match[2])
            : previous?.url === url && previous.range ? previous.range.end + 1 : NaN;
        return { url, range: byteRange(start, start + Number(match[1]) - 1) };
    }

    function parseHls(content, base) {
        if (textKind(content) !== 'HLS') throw new DownloadError('响应不是有效的 M3U8 清单。');
        const lines = content.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
        if (lines.some(line => /^#EXT-X-(?:KEY|SESSION-KEY):/.test(line) && attributes(line).METHOD !== 'NONE')) {
            throw new DownloadError('HLS 清单指定了加密，已停止处理。');
        }
        if (lines.some(line => /^#EXT-X-(?:I-FRAMES-ONLY|SKIP|DEFINE|PART|PRELOAD-HINT)(?:[:]|$)/.test(line))) {
            throw new DownloadError('当前 HLS 清单使用了暂不支持的 I 帧、低延迟、增量或变量模式。');
        }
        const separate = new Set();
        for (const line of lines) {
            if (!line.startsWith('#EXT-X-MEDIA:')) continue;
            const attrs = attributes(line);
            if (['AUDIO', 'VIDEO'].includes(attrs.TYPE) && attrs.URI && attrs['GROUP-ID']) {
                separate.add(attrs.TYPE + ':' + attrs['GROUP-ID']);
            }
        }
        const variants = [];
        const parts = [];
        let stream;
        let duration = false;
        let pendingRange;
        let init;
        for (const line of lines) {
            if (line.startsWith('#EXT-X-STREAM-INF:')) {
                if (stream) throw new DownloadError('HLS 主清单缺少变体地址。');
                stream = attributes(line);
            } else if (line.startsWith('#EXT-X-MAP:')) {
                const attrs = attributes(line);
                const next = hlsPart(attrs.URI, attrs.BYTERANGE, base, init);
                const same = init && next.url === init.url &&
                    next.range?.start === init.range?.start && next.range?.end === init.range?.end;
                if ((init && !same) || (!init && parts.length)) {
                    throw new DownloadError('HLS 在分片间切换初始化段，当前无法安全合并。');
                }
                init = next;
            } else if (line.startsWith('#EXT-X-BYTERANGE:')) {
                pendingRange = line.slice('#EXT-X-BYTERANGE:'.length);
                if (!pendingRange) throw new DownloadError('HLS 字节范围为空。');
            } else if (line.startsWith('#EXTINF:')) {
                duration = true;
            } else if (!line.startsWith('#')) {
                if (stream) {
                    const label = stream.RESOLUTION || (Number(stream.BANDWIDTH) > 0
                        ? Math.round(Number(stream.BANDWIDTH) / 1000) + ' kbps' : '变体 ' + (variants.length + 1));
                    variants.push({ url: mediaUri(line, base), label, blocked: separate.has('AUDIO:' + stream.AUDIO) ||
                        separate.has('VIDEO:' + stream.VIDEO) });
                    stream = null;
                } else {
                    if (!duration) throw new DownloadError('HLS 分片缺少 EXTINF。');
                    parts.push(hlsPart(line, pendingRange, base, parts.at(-1)));
                    duration = false;
                    pendingRange = null;
                }
            }
        }
        if (stream || duration || pendingRange || (variants.length && parts.length)) throw new DownloadError('HLS 清单结构不完整。');
        if (variants.length) return { variants };
        if (!lines.includes('#EXT-X-ENDLIST')) throw new DownloadError('HLS 直播或未结束的清单暂不支持下载。');
        if (lines.includes('#EXT-X-DISCONTINUITY')) throw new DownloadError('HLS 包含媒体不连续点，当前无法安全合并。');
        if (!parts.length || parts.length + Number(Boolean(init)) > MAX_PARTS) {
            throw new DownloadError('HLS 分片数量为空或超过上限。');
        }
        return { plan: { init, parts, ext: init ? 'mp4' : 'ts' } };
    }

    function children(node, name) {
        return [...node.children].filter(child => child.localName === name);
    }

    function child(node, name) {
        return children(node, name)[0];
    }

    function xmlRange(value) {
        if (value === null || value === undefined) return undefined;
        const match = /^(\d+)-(\d+)$/.exec(value);
        if (!match) throw new DownloadError('DASH 字节范围无效。');
        return byteRange(Number(match[1]), Number(match[2]));
    }

    function seconds(value) {
        const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(value || '');
        if (!match) return NaN;
        return Number(match[1] || 0) * 86400 + Number(match[2] || 0) * 3600 +
            Number(match[3] || 0) * 60 + Number(match[4] || 0);
    }

    function dashTemplate(pattern, values, base) {
        if (!pattern) throw new DownloadError('DASH 缺少分片模板。');
        const value = pattern.replace(/\$\$|\$(RepresentationID|Number|Bandwidth|Time)(?:%0(\d{1,2})d)?\$|\$/g,
            (token, key, width) => {
                if (token === '$$') return '$';
                if (!key || values[key] === null || values[key] === undefined || Number(width) > 20) {
                    throw new DownloadError('DASH 分片模板含有无法展开的参数。');
                }
                return String(values[key]).padStart(Number(width) || 0, '0');
            });
        return mediaUri(value, base);
    }

    function dashPlan(nodes, base, duration, ext) {
        const representation = nodes.at(-1);
        const address = nodes.map(node => [...node.children].find(item => /^Segment(?:Template|List|Base)$/.test(item.localName)))
            .filter(Boolean);
        const method = address.at(-1)?.localName;
        if (!method) return { direct: base, ext };
        const inherited = address.filter(node => node.localName === method);
        if (method === 'SegmentBase') {
            // A public full representation is fetched as a file and checked as ISO BMFF.
            return { direct: base, ext };
        }
        const parts = [];
        const latestChild = name => inherited.map(node => child(node, name)).filter(Boolean).at(-1);
        let init;
        if (method === 'SegmentList') {
            const initialization = latestChild('Initialization');
            if (initialization) init = { url: mediaUri(initialization.getAttribute('sourceURL') || base, base),
                range: xmlRange(initialization.getAttribute('range')) };
            const list = inherited.map(node => children(node, 'SegmentURL')).filter(items => items.length).at(-1) || [];
            for (const segment of list) {
                parts.push({ url: mediaUri(segment.getAttribute('media') || base, base),
                    range: xmlRange(segment.getAttribute('mediaRange')) });
            }
        } else {
            const attrs = Object.assign({}, ...inherited.map(node => Object.fromEntries(
                [...node.attributes].map(attr => [attr.name, attr.value]))));
            const values = { RepresentationID: representation.getAttribute('id'), Bandwidth: representation.getAttribute('bandwidth') };
            init = { url: dashTemplate(attrs.initialization, values, base) };
            const scale = Number(attrs.timescale ?? 1);
            const offset = Number(attrs.presentationTimeOffset ?? 0);
            let number = Number(attrs.startNumber ?? 1);
            if (![scale, offset, number].every(Number.isSafeInteger) || scale <= 0 || offset < 0 || number < 0) {
                throw new DownloadError('DASH 时间刻度或起始编号无效。');
            }
            const add = time => {
                if (parts.length >= MAX_PARTS - 1 || !Number.isSafeInteger(number) || !Number.isSafeInteger(time) || time < 0) {
                    throw new DownloadError('DASH 分片数量或时间值超出范围。');
                }
                parts.push({ url: dashTemplate(attrs.media, { ...values, Number: number++, Time: time }, base) });
            };
            const timeline = latestChild('SegmentTimeline');
            if (timeline) {
                let time = 0;
                const runs = children(timeline, 'S');
                for (let index = 0; index < runs.length; index++) {
                    const run = runs[index];
                    const step = Number(run.getAttribute('d'));
                    time = Number(run.getAttribute('t') ?? time);
                    let repeat = Number(run.getAttribute('r') ?? 0);
                    if (repeat === -1) {
                        const next = runs[index + 1]?.getAttribute('t');
                        const end = next != null ? Number(next) : duration * scale + offset;
                        repeat = Math.ceil((end - time) / step) - 1;
                    }
                    if (![step, time, repeat].every(Number.isSafeInteger) || step <= 0 || repeat < 0 ||
                        parts.length + repeat + 1 >= MAX_PARTS) throw new DownloadError('DASH 时间线无效或分片过多。');
                    for (let index = 0; index <= repeat; index++, time += step) add(time);
                }
            } else {
                const step = Number(attrs.duration);
                const count = Math.ceil(duration * scale / step);
                if (!Number.isSafeInteger(step) || step <= 0 || !Number.isSafeInteger(count) || count < 1 || count >= MAX_PARTS) {
                    throw new DownloadError('DASH 固定时长模板缺少有效的分片或节目时长。');
                }
                for (let index = 0; index < count; index++) add(index * step + offset);
            }
        }
        if (!init || !parts.length || parts.length + 1 > MAX_PARTS) {
            throw new DownloadError('DASH 缺少初始化段，或分片数量超限。');
        }
        return { init, parts, ext };
    }

    function parseDash(content, base) {
        if (/<!DOCTYPE/i.test(content)) throw new DownloadError('DASH XML 包含不支持的文档类型声明。');
        const xml = new DOMParser().parseFromString(content, 'application/xml');
        const root = xml.documentElement;
        if (root.localName !== 'MPD' || xml.getElementsByTagName('parsererror').length) {
            throw new DownloadError('响应不是有效的 DASH MPD 清单。');
        }
        if (xml.getElementsByTagNameNS('*', 'ContentProtection').length) {
            throw new DownloadError('DASH 清单标记了内容保护，已停止处理。');
        }
        if (root.getAttribute('type') === 'dynamic') throw new DownloadError('DASH 直播清单暂不支持。');
        if ([root, ...root.querySelectorAll('*')].some(node => node.hasAttributeNS('http://www.w3.org/1999/xlink', 'href'))) {
            throw new DownloadError('DASH 清单引用了外部 XML，当前无法检查。');
        }
        const periods = children(root, 'Period');
        if (periods.length !== 1) throw new DownloadError('当前只支持单 Period 的 DASH 点播。');
        const period = periods[0];
        const duration = seconds(period.getAttribute('duration') || root.getAttribute('mediaPresentationDuration'));
        const tracks = [];
        for (const adaptation of children(period, 'AdaptationSet')) {
            for (const representation of children(adaptation, 'Representation')) {
                const mime = representation.getAttribute('mimeType') || adaptation.getAttribute('mimeType') || '';
                if (!/^(?:video|audio)\/mp4$/i.test(mime)) continue;
                const ext = mime.toLowerCase() === 'audio/mp4' ? 'm4a' : 'mp4';
                const nodes = [root, period, adaptation, representation];
                let mediaBase = base;
                for (const node of nodes) {
                    const value = child(node, 'BaseURL')?.textContent.trim();
                    if (value) mediaBase = mediaUri(value, mediaBase);
                }
                const height = Number(representation.getAttribute('height') || adaptation.getAttribute('height'));
                const bitrate = Math.round(Number(representation.getAttribute('bandwidth')) / 1000);
                const id = representation.getAttribute('id');
                const label = (ext === 'm4a' ? '音频' : height ? height + 'p 视频' : '视频') +
                    (bitrate > 0 ? ' · ' + bitrate + ' kbps' : '') + (id && bitrate <= 0 ? ' · ' + id.slice(0, 45) : '');
                tracks.push({ nodes, mediaBase, duration, label, ext, base });
            }
        }
        if (!tracks.length) throw new DownloadError('DASH 清单中没有受支持的 MP4 音视频轨道。');
        return { tracks: tracks.slice(0, 30) };
    }

    async function isoBoxes(blob) {
        const boxes = new Map();
        for (let offset = 0, count = 0; offset < blob.size; count++) {
            const bytes = await blob.slice(offset, offset + 16).arrayBuffer();
            if (bytes.byteLength < 8 || count >= MAX_PARTS * 6) return null;
            const header = new DataView(bytes);
            const type = String.fromCharCode(...new Uint8Array(bytes, 4, 4));
            let size = header.getUint32(0);
            let minimum = 8;
            if (size === 1) {
                if (bytes.byteLength < 16) return null;
                size = Number(header.getBigUint64(8));
                minimum = 16;
            } else if (size === 0) {
                size = blob.size - offset;
            }
            if (!Number.isSafeInteger(size) || size < minimum || offset + size > blob.size || !/^[\x20-\x7e]{4}$/.test(type)) return null;
            if (!boxes.has(type)) boxes.set(type, { offset, size });
            offset += size;
        }
        return boxes;
    }

    async function checkIsoProtection(blob, boxes) {
        const moov = boxes.get('moov');
        if (boxes.has('pssh')) throw new DownloadError('MP4 包含内容保护信息。');
        if (!moov) return;
        if (moov.size > 16 * 1024 * 1024) throw new DownloadError('MP4 元数据过大，无法检查。');
        const metadata = new Uint8Array(await blob.slice(moov.offset, moov.offset + moov.size).arrayBuffer());
        const markers = new TextDecoder('latin1').decode(metadata);
        for (const match of markers.matchAll(/pssh|enca|encv|tenc/g)) {
            if (match.index < 4) continue;
            const size = new DataView(metadata.buffer, match.index - 4, 4).getUint32(0);
            if (size >= 8 && match.index - 4 + size <= metadata.length) {
                throw new DownloadError('MP4 轨道包含内容保护信息。');
            }
        }
    }

    async function directFormat(blob, isoOnly = false) {
        const start = new Uint8Array(await blob.slice(0, 512).arrayBuffer());
        const ascii = new TextDecoder('latin1').decode(start);
        if (!isoOnly && start[0] === 0x1a && start[1] === 0x45 && start[2] === 0xdf && start[3] === 0xa3 && ascii.includes('webm')) {
            return ['webm', 'video/webm'];
        }
        if (!isoOnly && ascii.startsWith('OggS') && ascii.includes('theora')) return ['ogv', 'video/ogg'];
        if (!/^(?:ftyp|moov|mdat|free|wide|skip|styp)$/.test(ascii.slice(4, 8))) {
            throw new DownloadError('收到的字节不是受支持的视频文件。');
        }
        const boxes = await isoBoxes(blob);
        if (!boxes?.has('moov') || !boxes.has('mdat')) {
            throw new DownloadError('收到的是独立分片或不完整的 MP4 文件。');
        }
        await checkIsoProtection(blob, boxes);
        return ascii.slice(8, 12) === 'qt  ' ? ['mov', 'video/quicktime'] : ['mp4', 'video/mp4'];
    }

    async function checkPart(blob, ext, isInit) {
        if (ext === 'ts') {
            const bytes = new Uint8Array(await blob.slice(0, 377).arrayBuffer());
            if (blob.size % 188 || bytes[0] !== 0x47 || (bytes.length > 188 && bytes[188] !== 0x47) ||
                (bytes.length > 376 && bytes[376] !== 0x47)) throw new DownloadError('分片不是可合并的 MPEG-TS。');
            return;
        }
        const boxes = await isoBoxes(blob);
        if (!boxes || (isInit ? !boxes.has('moov') : !boxes.has('moof') || !boxes.has('mdat'))) {
            throw new DownloadError(isInit ? '初始化段无效。' : '分片不是可合并的 fMP4。');
        }
        await checkIsoProtection(blob, boxes);
    }

    async function clearOldDiskStages(directory) {
        const cutoff = Date.now() - STAGED_FILE_RETENTION;
        const result = { removed: 0, failed: false };
        for await (const [name, entry] of directory.entries()) {
            if (entry.kind !== 'file' ||
                !/^media-[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.(?:ts|mp4|m4a)$/.test(name)) continue;
            try {
                const file = await entry.getFile();
                // Legacy tabs may still be handing recently written files to the browser.
                if (!file.size || file.lastModified > cutoff) continue;
                await directory.removeEntry(name);
                result.removed++;
            } catch (error) {
                if (error?.name !== 'NotFoundError') result.failed = true;
            }
        }
        return result;
    }

    async function openDiskStage(ext) {
        const root = await navigator.storage.getDirectory();
        const directory = await root.getDirectoryHandle(STAGING_DIRECTORY, { create: true });
        await clearOldDiskStages(directory);
        const name = 'media-' + crypto.randomUUID() + '.' + ext;
        const handle = await directory.getFileHandle(name, { create: true });
        try {
            return { directory, name, handle, writer: await handle.createWritable() };
        } catch (error) {
            await directory.removeEntry(name).catch(() => {});
            throw error;
        }
    }

    function diskError(error, destination = false) {
        if (destination) {
            return new DownloadError(error?.name === 'QuotaExceededError'
                ? '所选磁盘的可用空间不足。'
                : '无法写入所选文件，请检查磁盘空间、文件权限和占用情况。');
        }
        return new DownloadError(error?.name === 'QuotaExceededError'
            ? '浏览器磁盘暂存空间或站点存储配额不足。'
            : '浏览器无法完成磁盘暂存，请检查磁盘空间和站点数据设置。');
    }

    function canPickSaveTarget() {
        if (!window.isSecureContext || typeof window.showSaveFilePicker !== 'function') return false;
        try {
            return window.top.location.origin === window.location.origin;
        } catch {
            return false;
        }
    }

    async function pickSaveTarget(ext, label) {
        try {
            return await window.showSaveFilePicker({
                suggestedName: fileName(ext, label),
                types: [{ description: '媒体文件', accept: { [MEDIA_TYPES[ext]]: ['.' + ext] } }]
            });
        } catch (error) {
            if (error?.name === 'AbortError') throw new DownloadError('已取消选择保存位置。');
            throw new DownloadError('无法打开保存窗口，请在 HTTPS 顶层播放器页面重试。');
        }
    }

    async function savePlan(plan, label, signal, target = null) {
        const output = [];
        let tryDisk = !target && typeof navigator.storage?.getDirectory === 'function' && typeof crypto.randomUUID === 'function';
        let stage;
        let targetWriter;
        let committed = false;
        let handedOff = false;
        let bytes = 0;
        const memoryBudget = () => !target && !tryDisk && !stage ? {
            left: MAX_DOWNLOAD - bytes,
            message: '整部视频超过 512 MiB，当前页面无法使用磁盘暂存。可在支持站点存储的新版浏览器中，从 HTTPS 顶层播放器页重试。'
        } : undefined;

        const write = async body => {
            throwIfCancelled(signal);
            try {
                await (targetWriter || stage.writer).write(body);
            } catch (error) {
                throw diskError(error, Boolean(targetWriter));
            }
        };

        const finishTarget = async () => {
            refreshRoute();
            throwIfCancelled(signal);
            try {
                await targetWriter.close();
            } catch (error) {
                throw diskError(error, true);
            }
            committed = true;
            let cleanup = '';
            if (typeof navigator.storage?.getDirectory === 'function') {
                try {
                    const root = await navigator.storage.getDirectory();
                    const directory = await root.getDirectoryHandle(STAGING_DIRECTORY);
                    const { removed, failed } = await clearOldDiskStages(directory);
                    if (removed) cleanup += ' · 已清理 ' + removed + ' 个旧暂存文件';
                    if (failed) cleanup += ' · 部分旧暂存清理失败';
                } catch (error) {
                    if (error?.name !== 'NotFoundError') cleanup += ' · 旧暂存清理失败';
                }
            }
            message('已保存 · ' + target.name + cleanup);
        };

        const append = async body => {
            throwIfCancelled(signal);
            if (tryDisk && bytes + body.size > DISK_THRESHOLD) {
                tryDisk = false;
                try {
                    stage = await openDiskStage(plan.ext);
                } catch {
                    message('磁盘暂存不可用，已切换到内存保存（最多 512 MiB）。');
                }
                if (stage) {
                    for (const chunk of output.splice(0)) await write(chunk);
                }
            }
            if (stage || targetWriter) {
                await write(body);
            } else {
                output.push(body);
            }
            bytes += body.size;
        };

        const readPart = async (part, index, readSignal, budget, mode) => {
            const segment = '分片 ' + (index + 1);
            const { body } = await request(part.url, readSignal, segment, { range: part.range, budget, part: mode });
            try {
                await checkPart(body, plan.ext, false);
            } catch (error) {
                throw new DownloadError(segment + ' · ' + error.message);
            }
            return body;
        };

        try {
            if (target) {
                refreshRoute();
                throwIfCancelled(signal);
                try {
                    targetWriter = await target.createWritable({ mode: 'exclusive' });
                } catch (error) {
                    throw diskError(error, true);
                }
            }
            if (plan.direct) {
                const { body } = await request(plan.direct, signal, 'DASH 轨道');
                await directFormat(body, true);
                if (targetWriter) {
                    await write(body);
                    await finishTarget();
                } else {
                    save(body, plan.ext, label, signal);
                }
                return;
            }
            if (plan.init) {
                const { body } = await request(plan.init.url, signal, '初始化段',
                    { range: plan.init.range, part: 'single', budget: memoryBudget() });
                await checkPart(body, plan.ext, true);
                await append(body);
            }
            for (let start = 0; start < plan.parts.length; start += PARALLEL) {
                throwIfCancelled(signal);
                const budget = memoryBudget();
                const batch = plan.parts.slice(start, start + PARALLEL);
                const batchController = new AbortController();
                const abort = () => batchController.abort();
                signal.addEventListener('abort', abort, { once: true });
                const reads = batch.map((part, index) => readPart(part, start + index, batchController.signal, budget, 'parallel'));
                let bodies;
                try {
                    bodies = await Promise.all(reads);
                } catch (error) {
                    abort();
                    await Promise.allSettled(reads);
                    if (!(error instanceof PartBufferError)) throw error;
                } finally {
                    signal.removeEventListener('abort', abort);
                }
                if (bodies) {
                    for (const body of bodies) await append(body);
                } else {
                    for (const [index, part] of batch.entries()) {
                        await append(await readPart(part, start + index, signal, memoryBudget(), 'single'));
                    }
                }
                const completed = start + batch.length;
                message((targetWriter ? '已写入目标文件 ' : stage ? '已写入磁盘 ' : '已读取 ') + completed + ' / ' + plan.parts.length +
                    ' 个分片 · ' + (bytes / (1024 * 1024)).toFixed(1) + ' MiB');
            }

            if (targetWriter) {
                await finishTarget();
            } else if (stage) {
                refreshRoute();
                throwIfCancelled(signal);
                let file;
                try {
                    await stage.writer.close();
                    file = await stage.handle.getFile();
                } catch (error) {
                    throw diskError(error);
                }
                if (file.size !== bytes) throw new DownloadError('磁盘暂存文件长度不符，已停止保存。');
                save(file.slice(0, file.size, MEDIA_TYPES[plan.ext]), plan.ext, label, signal);
                handedOff = true;
            } else {
                save(new Blob(output, { type: MEDIA_TYPES[plan.ext] }), plan.ext, label, signal);
            }
        } finally {
            if (targetWriter && !committed) await targetWriter.abort().catch(() => {});
            if (stage && !handedOff) {
                await stage.writer.abort().catch(() => {});
                await stage.directory.removeEntry(stage.name).catch(() => {});
            }
        }
    }

    function fileName(ext, label) {
        const title = doc.querySelector('.order-first h1, h1')?.textContent.trim() || doc.title.trim() || 'video';
        let name = (label ? title + ' - ' + label : title).replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ')
            .replace(/\s+/g, ' ').slice(0, 100).replace(/^[. ]+|[. ]+$/g, '') || 'video';
        if (/^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(name)) name = '_' + name;
        return name + '.' + ext;
    }

    function save(blob, ext, label, signal) {
        refreshRoute();
        throwIfCancelled(signal);
        if (protectedPage) throw new DownloadError('播放器报告了受保护媒体，已停止下载。');
        const objectUrl = URL.createObjectURL(blob);
        const anchor = doc.createElement('a');
        anchor.href = objectUrl;
        anchor.download = fileName(ext, label);
        anchor.hidden = true;
        doc.body.append(anchor);
        try {
            anchor.click();
        } finally {
            anchor.remove();
            setTimeout(() => URL.revokeObjectURL(objectUrl), 30000);
        }
        message('已提交浏览器保存 · ' + anchor.download);
    }

    async function getHls(url, signal) {
        const { body, base } = await request(url, signal, 'HLS 清单', { manifest: true });
        const result = parseHls(await body.text(), base);
        for (const variant of result.variants || []) {
            if (variant.blocked) blockedVariants.add(variant.url);
        }
        return result;
    }

    async function inspect(source, signal) {
        source.checked = null;
        if (source.kind === 'HLS') {
            source.checked = await getHls(source.url, signal);
        } else {
            const { body, base } = await request(source.url, signal, 'DASH 清单', { manifest: true });
            source.checked = parseDash(await body.text(), base);
        }
        message(source.checked.plan ? '清单检查通过，可以下载或复制地址。' : '清单检查通过，请选择变体或轨道。');
    }

    async function downloadHls(url, label, signal, checkedExt) {
        if (blockedVariants.has(url)) throw new DownloadError('此 HLS 变体使用独立的音频或视频清单，当前无法在浏览器内合并。');
        let target = null;
        if (canPickSaveTarget()) {
            if (!checkedExt) throw new DownloadError('请选择并检查具体的 HLS 变体。');
            target = await pickSaveTarget(checkedExt, label);
        }
        const manifest = await getHls(url, signal);
        if (!manifest.plan) throw new DownloadError('该地址是另一层主清单，请检查后选择媒体清单。');
        if (checkedExt && manifest.plan.ext !== checkedExt) throw new DownloadError('HLS 文件格式已变化，请重新检查清单。');
        await savePlan(manifest.plan, label, signal, target);
    }

    async function downloadDash(source, track, signal) {
        const target = canPickSaveTarget() ? await pickSaveTarget(track.ext, track.label) : null;
        const { body, base } = await request(source.url, signal, 'DASH 清单', { manifest: true });
        const refreshed = parseDash(await body.text(), base).tracks;
        const current = refreshed[source.checked.tracks.indexOf(track)];
        if (!current || current.ext !== track.ext || current.label !== track.label || current.mediaBase !== track.mediaBase ||
            !current.nodes.at(-1).isEqualNode(track.nodes.at(-1))) {
            throw new DownloadError('DASH 清单已变化，请重新检查后再选轨道。');
        }
        const plan = dashPlan(current.nodes, current.mediaBase, current.duration, current.ext);
        await savePlan(plan, current.label, signal, target);
    }

    async function downloadDirect(source, signal) {
        let blob;
        try {
            const result = await request(source.url, signal, source.kind === 'Blob' ? 'Blob' : '视频文件');
            blob = result.body;
        } catch (error) {
            if (source.kind === 'Blob' && !signal.aborted && /浏览器无法读取/.test(error.message)) {
                throw new DownloadError('这个 Blob 已失效或来自 MediaSource。请播放视频，查找实际清单或直链。');
            }
            throw error;
        }
        const [ext, mime] = await directFormat(blob);
        save(blob.slice(0, blob.size, mime), ext, '', signal);
    }

    async function checkVariant({ url, label }, signal) {
        const result = await getHls(url, signal);
        addSource(url, url, '', 'HLS 变体', 'HLS');
        const source = sources.get(url);
        if (!source) throw new DownloadError('来源列表已满，请刷新播放器页面。');
        source.checked = result;
        source.label = label;
        message(result.plan ? '变体检查通过，请在媒体清单条目中下载或复制地址。' : '已展开下一层 HLS 主清单。');
    }

    async function copyUrl(url) {
        refreshRoute();
        if (protectedPage || active || blockedVariants.has(url) || !sources.has(url)) return;
        try {
            await navigator.clipboard.writeText(url);
            message('已复制地址。');
        } catch {
            const input = panel.root.querySelector('input');
            input.hidden = false;
            input.value = url;
            input.focus();
            input.select();
            message('浏览器拒绝自动复制，请手动复制选中的地址。');
        }
    }

    function confirmLeaveDuringDownload(event) {
        event.preventDefault();
        event.returnValue = true;
    }

    async function run(task, { download = false } = {}) {
        refreshRoute();
        if (active || protectedPage) return;
        const controller = new AbortController();
        const startedRoute = routeVersion;
        active = controller;
        if (download) window.addEventListener('beforeunload', confirmLeaveDuringDownload, { signal: controller.signal });
        message(download ? '正在准备下载…' : '正在检查媒体…');
        requestRender();
        try {
            await task(controller.signal);
        } catch (error) {
            if (routeVersion === startedRoute && !protectedPage) {
                message(controller.signal.aborted ? '已取消。' : error instanceof DownloadError
                    ? error.message : '媒体处理失败。请重新扫描，或检查浏览器的网络请求。');
            }
        } finally {
            if (download) window.removeEventListener('beforeunload', confirmLeaveDuringDownload);
            active = null;
            requestRender();
        }
    }

    function create(parent, tag, text = '') {
        const element = doc.createElement(tag);
        if (text) element.textContent = text;
        parent.append(element);
        return element;
    }

    function button(parent, name, action, disabled = false) {
        const target = create(parent, 'button', name);
        target.type = 'button';
        target.disabled = disabled;
        target.addEventListener('click', event => {
            if (event.isTrusted) action();
        });
        return target;
    }

    function mount() {
        if (panel?.host.isConnected) return;
        const host = doc.createElement('div');
        host.dataset.mediaDownloadTool = '';
        const root = host.attachShadow({ mode: 'open' });
        create(root, 'style', [
            ':host{all:initial;position:fixed;right:12px;bottom:12px;z-index:2147483000;color:#eef3f8;font:14px/1.5 system-ui,sans-serif}',
            'details{background:#15212a;border:1px solid #64758a;border-radius:9px;padding:8px 10px;max-width:min(400px,calc(100vw - 46px));max-height:65vh;overflow:auto;box-shadow:0 8px 28px #0005}',
            'summary{cursor:pointer;font-weight:650}section{padding:8px 0;border-bottom:1px solid #495769}small{display:block;color:#bfccda;overflow-wrap:anywhere}',
            'button{cursor:pointer;border:1px solid #8294a8;background:#253848;color:#fff;border-radius:5px;padding:3px 7px;margin:4px 6px 0 0;font:inherit}',
            'button:disabled{opacity:.5;cursor:default}p{margin:6px 0;color:#daebf4}input{width:95%}'
        ].join('\n'));
        const details = create(root, 'details');
        const title = create(details, 'summary', '视频下载');
        button(details, '重新扫描', () => {
            requestScan();
            if (!active && !protectedPage) message('已请求重新扫描。');
        });
        const cancel = button(details, '取消', () => active?.abort(), true);
        const status = create(details, 'p');
        status.setAttribute('role', 'status');
        const diagnostic = create(details, 'small');
        const list = create(details, 'div');
        const input = create(details, 'input');
        input.setAttribute('aria-label', '待复制地址');
        input.readOnly = true;
        input.hidden = true;
        input.addEventListener('blur', () => { input.hidden = true; input.value = ''; });
        doc.body.append(host);
        panel = { host, root, title, list, status, diagnostic, cancel };
    }

    function message(value) {
        if (panel) panel.status.textContent = value;
    }

    function requestRender() {
        if (renderTimer) return;
        renderTimer = setTimeout(() => {
            renderTimer = null;
            if (!panel) return;
            panel.title.textContent = '视频下载 · ' + sources.size;
            panel.cancel.disabled = !active;
            const allowed = !active && !protectedPage;
            const useFilePicker = canPickSaveTarget();
            const notes = [];
            if (!sources.size) notes.push('暂无可用来源。请开始播放，再重新扫描。');
            if (mediaSourceSeen || blobSeen) notes.push('检测到 Blob / MediaSource，优先使用实际播放清单或直链。');
            if (crossFrameSeen) notes.push('检测到浏览器隔离的 iframe，可在其允许脚本运行的页面内查看。');
            if (protectedPage) notes.push('播放器报告受保护媒体。');
            panel.diagnostic.textContent = notes.join(' ');
            panel.list.replaceChildren();
            const order = { HLS: 0, DASH: 1, '直链': 2, Blob: 3 };
            for (const source of [...sources.values()].sort((a, b) => order[a.kind] - order[b.kind])) {
                const row = create(panel.list, 'section');
                const url = new URL(source.url);
                const name = (url.protocol === 'blob:' ? '当前页面' : url.hostname + url.pathname).slice(0, 145);
                create(row, 'strong', source.kind + ' · ' + source.via);
                create(row, 'small', name);
                if (source.kind === 'Blob' || source.kind === '直链') {
                    button(row, '下载', () => run(signal => downloadDirect(source, signal), { download: true }), !allowed);
                    if (source.kind === '直链') button(row, '复制地址', () => copyUrl(source.url), !allowed);
                    continue;
                }
                button(row, '检查清单', () => run(signal => inspect(source, signal)), !allowed);
                if (!source.checked) continue;
                if (source.checked.plan) {
                    if (blockedVariants.has(source.url)) {
                        create(row, 'small', '此变体使用独立音轨或视频清单。');
                        continue;
                    }
                    button(row, useFilePicker ? '选择路径并下载' : '下载',
                        () => run(signal => downloadHls(source.url, source.label || '', signal, source.checked.plan.ext),
                            { download: true }), !allowed);
                    button(row, '复制地址', () => copyUrl(source.url), !allowed);
                }
                for (const variant of source.checked.variants || []) {
                    const item = create(row, 'div');
                    create(item, 'small', variant.label + (variant.blocked ? ' · 使用独立音轨或视频清单' : ''));
                    if (variant.blocked) continue;
                    if (!useFilePicker) {
                        button(item, '下载', () => run(signal => downloadHls(variant.url, variant.label, signal),
                            { download: true }), !allowed);
                    }
                    button(item, '检查变体', () => run(signal => checkVariant(variant, signal)), !allowed);
                }
                for (const track of source.checked.tracks || []) {
                    const item = create(row, 'div');
                    create(item, 'small', track.label);
                    button(item, useFilePicker ? '选择路径并下载轨道' : '下载轨道',
                        () => run(signal => downloadDash(source, track, signal), { download: true }), !allowed);
                }
                if (source.checked.tracks) button(row, '复制 MPD 地址', () => copyUrl(source.url), !allowed);
            }
        }, 40);
    }

    watchDocument(doc, window, null);
    requestScan();
    window.addEventListener('popstate', refreshRoute);
    setInterval(refreshRoute, 800);
})();
