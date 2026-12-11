// ==UserScript==
// @name         KMU MOOCs Exam Suite (AI Ultimate Edition PRO Clean)
// @namespace    https://github.com/
// @version      1.1.1
// @updateURL    https://raw.githubusercontent.com/potatosserver/kmu-exam-suite/main/kmu-moocs-exam-suite.user.js
// @downloadURL  https://raw.githubusercontent.com/potatosserver/kmu-exam-suite/main/kmu-moocs-exam-suite.user.js
// @description  預設3.5s間隔、精準標記切換(2失敗留存/3成功3秒清除)、真實陣列文字匹配、無縫Diff與全題型支援
// @author       Senior Frontend Engineer
// @match        https://wm.kmu.edu.tw/moocs/*
// @grant        none
// @run-at       document-start
// ==/UserScript==

(() => {
    'use strict';

    // ============================================================
    // 內嵌 SVG Icon 定義
    // ============================================================
    const svgIcon = (paths) => `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px; flex-shrink:0;">${paths}</svg>`;

    const ICONS = {
        shield: svgIcon('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>'),
        key: svgIcon('<path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"/>'),
        cpu: svgIcon('<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M9 1v3M15 1v3M9 20v3M15 20v3M20 9h3M20 14h3M1 9h3M1 14h3"/>'),
        clock: svgIcon('<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>'),
        info: svgIcon('<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>'),
        check: svgIcon('<polyline points="20 6 9 17 4 12"/>'),
        play: svgIcon('<polygon points="5 3 19 12 5 21 5 3"/>'),
        stop: svgIcon('<rect x="6" y="6" width="12" height="12" rx="2"/>'),
        bot: svgIcon('<rect x="3" y="11" width="18" height="10" rx="2"/><circle cx="12" cy="5" r="2"/><path d="M12 7v4M8 16h.01M16 16h.01"/>'),
    };

    // ============================================================
    // 核心資料庫與遙測
    // ============================================================
    const APP_VERSION = '1.1.1';
    const VERSION_CHECK_URL = 'https://raw.githubusercontent.com/potatosserver/kmu-exam-suite/main/version.json';

    const isNewerVersion = (remote, local) => {
        const r = String(remote || '').replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
        const l = String(local || '').replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
        const len = Math.max(r.length, l.length);
        for (let i = 0; i < len; i++) {
            const rv = r[i] || 0, lv = l[i] || 0;
            if (rv > lv) return true;
            if (rv < lv) return false;
        }
        return false;
    };

    const STORE = {
        quizMap: new Map(), // 題庫 Map: String(item_id) => quizItem
    };

    const TELEMETRY = {
        blockedLogs: 0,
        blockedBlur: 0,
        modifiedRequests: 0,
    };

    const CONFIG = {
        window_switch: true,
        fullscreen: true,
        page_flow: true,
        overtime: true,
        limit_submit: true,
        clipboard: true,
        block_leave_log: true,
        time_override: false,
        answer_minutes: 60,
        gemini_api_key: '',
        gemini_model: 'gemini-3.5-flash-lite',
        batch_delay: 3.5
    };

    try {
        const saved = localStorage.getItem('kmu_exam_suite_cfg');
        if (saved) Object.assign(CONFIG, JSON.parse(saved));
    } catch (_) {}

    const saveConfig = () => {
        try { localStorage.setItem('kmu_exam_suite_cfg', JSON.stringify(CONFIG)); } catch (_) {}
    };

    const getTargetSeconds = () => (CONFIG.answer_minutes ? CONFIG.answer_minutes * 60 : 3600);

    const escapeHtml = (str) => String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

    const stripHtml = (str) => String(str ?? '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .trim();

    const log = (msg, data = '') => console.log(`%c[KMU AI]%c ${msg}`, 'color:#00e676;font-weight:bold;', 'color:inherit;', data);
    const warn = (msg, data = '') => console.warn(`%c[KMU AI]%c ${msg}`, 'color:#ffb300;font-weight:bold;', 'color:inherit;', data);
    const err = (msg, data = '') => console.error(`%c[KMU AI]%c ${msg}`, 'color:#ef5350;font-weight:bold;', 'color:inherit;', data);

    // ============================================================
    // 1. 全螢幕偽裝與事件阻斷（支援面板即時動態開關）
    // ============================================================
    const origFsDescriptors = {};
    ['fullscreenElement', 'webkitFullscreenElement', 'mozFullScreenElement', 'msFullscreenElement'].forEach(p => {
        try {
            origFsDescriptors[p] = Object.getOwnPropertyDescriptor(Document.prototype, p);
            Object.defineProperty(Document.prototype, p, {
                get() {
                    if (CONFIG.fullscreen) return document.documentElement;
                    return origFsDescriptors[p]?.get ? origFsDescriptors[p].get.call(this) : null;
                },
                configurable: true
            });
        } catch (_) {}
    });

    try {
        const origFsEnabled = Object.getOwnPropertyDescriptor(Document.prototype, 'fullscreenEnabled');
        Object.defineProperty(Document.prototype, 'fullscreenEnabled', {
            get() {
                if (CONFIG.fullscreen) return true;
                return origFsEnabled?.get ? origFsEnabled.get.call(this) : false;
            },
            configurable: true
        });
    } catch (_) {}

    ['requestFullscreen', 'webkitRequestFullscreen', 'mozRequestFullScreen', 'msRequestFullscreen'].forEach(m => {
        const orig = Element.prototype[m];
        if (orig) {
            Element.prototype[m] = function(...args) {
                if (CONFIG.fullscreen) return Promise.resolve();
                return orig.apply(this, args);
            };
        }
    });

    ['exitFullscreen', 'webkitExitFullscreen', 'mozCancelFullScreen', 'msExitFullscreen'].forEach(m => {
        const orig = Document.prototype[m];
        if (orig) {
            Document.prototype[m] = function(...args) {
                if (CONFIG.fullscreen) return Promise.resolve();
                return orig.apply(this, args);
            };
        }
    });

    ['fullscreenchange', 'webkitfullscreenchange', 'mozfullscreenchange', 'MSFullscreenChange'].forEach(ev => {
        const stopFs = e => { if (CONFIG.fullscreen) e.stopImmediatePropagation(); };
        window.addEventListener(ev, stopFs, true);
        document.addEventListener(ev, stopFs, true);
    });

    try {
        const origHidden = Object.getOwnPropertyDescriptor(Document.prototype, 'hidden');
        const origVisState = Object.getOwnPropertyDescriptor(Document.prototype, 'visibilityState');
        Object.defineProperty(Document.prototype, 'hidden', {
            get() {
                if (CONFIG.window_switch) return false;
                return origHidden?.get ? origHidden.get.call(this) : false;
            },
            configurable: true
        });
        Object.defineProperty(Document.prototype, 'visibilityState', {
            get() {
                if (CONFIG.window_switch) return 'visible';
                return origVisState?.get ? origVisState.get.call(this) : 'visible';
            },
            configurable: true
        });
    } catch (_) {}

    const stopWinSwitch = e => {
        if (!CONFIG.window_switch) return;
        TELEMETRY.blockedBlur++;
        e.stopImmediatePropagation();
    };
    window.addEventListener('blur', stopWinSwitch, true);
    window.addEventListener('focusout', stopWinSwitch, true);
    window.addEventListener('visibilitychange', stopWinSwitch, true);
    document.addEventListener('visibilitychange', stopWinSwitch, true);

    const stopClipboard = e => {
        if (!CONFIG.clipboard) return;
        e.stopImmediatePropagation();
    };
    ['contextmenu', 'copy', 'cut', 'paste', 'selectstart', 'dragstart'].forEach(ev => {
        window.addEventListener(ev, stopClipboard, true);
        document.addEventListener(ev, stopClipboard, true);
    });

    // ============================================================
    // 2. 網路攔截與純淨 Payload 修改
    // ============================================================
    const RAW_STORAGE_KEY = '__kmu_raw_exam_snapshot';
    let rawSnapshot = null;
    try {
        const cachedRaw = sessionStorage.getItem(RAW_STORAGE_KEY);
        if (cachedRaw) rawSnapshot = JSON.parse(cachedRaw);
    } catch (_) {}

    function getExamKey(data) {
        if (!data || typeof data !== 'object') return null;
        return String(data.id ?? data.exam_id ?? data.assignment_id ?? '');
    }

    function saveRawSnapshot(data) {
        if (!data || typeof data !== 'object') return;
        const hasExamConfig = 'window_switch' in data || 'overtime' in data || 'answer_time' in data || 'limit_minutes_submit' in data;
        if (!hasExamConfig) return;
        const incomingKey = getExamKey(data);
        const currentKey = getExamKey(rawSnapshot);
        if (!rawSnapshot || (incomingKey && incomingKey !== currentKey)) {
            rawSnapshot = JSON.parse(JSON.stringify(data));
            try { sessionStorage.setItem(RAW_STORAGE_KEY, JSON.stringify(rawSnapshot)); } catch (_) {}
        }
    }

    function handleMultipleItemsResponse(json) {
        if (!json || !json.data || !Array.isArray(json.data.quiz)) return json;
        json.data.quiz.forEach(item => {
            if (item && item.item_id !== undefined && item.item_id !== null) {
                STORE.quizMap.set(String(item.item_id), item);
            }
        });
        log(`成功快取 ${json.data.quiz.length} 道題目，題庫總量: ${STORE.quizMap.size}`);
        return json;
    }

    function mutateExamInfo(json, triggerUI = true) {
        if (!json || typeof json !== 'object') return json;

        const d = json.data ? json.data : json;
        saveRawSnapshot(d);

        if (CONFIG.window_switch && d.window_switch) {
            d.window_switch.enable = false;
            d.window_switch.times = 0;
            d.window_switch.seconds = 0;
        }
        if (CONFIG.page_flow && d.page_flow !== 'none') d.page_flow = 'none';
        if (CONFIG.overtime && d.overtime !== 'none') d.overtime = 'none';
        if (CONFIG.limit_submit && d.limit_minutes_submit !== 'none') d.limit_minutes_submit = 'none';

        if (CONFIG.time_override) {
            if ('answer_time' in d) d.answer_time = CONFIG.answer_minutes;
            if ('answerable_time' in d) d.answerable_time = getTargetSeconds();
        }

        if (json.extra && json.extra.time_info) {
            if (CONFIG.limit_submit) json.extra.time_info.limit_minutes_submit = 'none';
            if (CONFIG.time_override) {
                json.extra.time_info.answerable_seconds = getTargetSeconds();
                json.extra.time_info.origin_seconds = getTargetSeconds();
            }
        }

        if (triggerUI) {
            syncPageDOM();
            if (window.__kmu_refresh_panel) window.__kmu_refresh_panel();
        }
        return json;
    }

    const extractUrl = (resource) => {
        if (typeof resource === 'string') return resource;
        if (resource && typeof resource.url === 'string') return resource.url;
        return String(resource);
    };

    const rawFetch = window.fetch;
    window.fetch = async function(resource, init) {
        const u = extractUrl(resource);
        if (CONFIG.block_leave_log && u.includes('/click/leave-exam')) {
            TELEMETRY.blockedLogs++;
            return new Response(JSON.stringify({ code: 200, message: 'blocked' }), {
                status: 200,
                headers: { 'Content-Type': 'application/json' }
            });
        }
        const response = await rawFetch.apply(this, arguments);

        if (u.includes('/items/multiple') && !u.includes('/items/multiple/answer')) {
            const rawJsonFn = response.json.bind(response);
            response.json = async function() { return handleMultipleItemsResponse(await rawJsonFn()); };
            const rawTextFn = response.text.bind(response);
            response.text = async function() {
                const text = await rawTextFn();
                try { handleMultipleItemsResponse(JSON.parse(text)); } catch (_) {}
                return text;
            };
            return response;
        }

        if ((u.includes('/api/v1/exam/') || u.includes('/api/v1/assignment/')) && !u.includes('/items/multiple/answer')) {
            TELEMETRY.modifiedRequests++;
            const rawJsonFn = response.json.bind(response);
            response.json = async function() { return mutateExamInfo(await rawJsonFn()); };
            const rawTextFn = response.text.bind(response);
            response.text = async function() {
                const text = await rawTextFn();
                try { return JSON.stringify(mutateExamInfo(JSON.parse(text))); } catch (_) { return text; }
            };
        }
        return response;
    };

    const rawXHROpen = XMLHttpRequest.prototype.open;
    const rawXHRSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function(method, url) {
        this._reqUrl = String(url);
        return rawXHROpen.apply(this, arguments);
    };
    XMLHttpRequest.prototype.send = function(body) {
        const u = this._reqUrl || '';
        if (CONFIG.block_leave_log && u.includes('/click/leave-exam')) {
            TELEMETRY.blockedLogs++;
            const fakeBody = '{"code":200,"message":"blocked"}';
            Object.defineProperty(this, 'status', { value: 200, configurable: true });
            Object.defineProperty(this, 'statusText', { value: 'OK', configurable: true });
            Object.defineProperty(this, 'readyState', { value: 4, configurable: true });
            Object.defineProperty(this, 'responseText', { value: fakeBody, configurable: true });
            Object.defineProperty(this, 'response', {
                value: this.responseType === 'json' ? { code: 200, message: 'blocked' } : fakeBody,
                configurable: true
            });
            this.dispatchEvent(new Event('readystatechange'));
            this.dispatchEvent(new Event('load'));
            this.dispatchEvent(new Event('loadend'));
            return;
        }

        const isItemsMultiple = u.includes('/items/multiple') && !u.includes('/items/multiple/answer');
        const isExamInfo = (u.includes('/api/v1/exam/') || u.includes('/api/v1/assignment/')) && !u.includes('/items/multiple/answer');

        if (isItemsMultiple || isExamInfo) {
            this.addEventListener('readystatechange', () => {
                if (this.readyState !== 4) return;
                try {
                    const isTextType = this.responseType === '' || this.responseType === 'text';
                    const isJsonType = this.responseType === 'json';
                    if (!isTextType && !isJsonType) return;

                    const parsed = isJsonType
                        ? this.response
                        : (this.responseText ? JSON.parse(this.responseText) : null);
                    if (!parsed) return;

                    if (isItemsMultiple) {
                        handleMultipleItemsResponse(parsed);
                    } else if (isExamInfo) {
                        TELEMETRY.modifiedRequests++;
                        const modified = mutateExamInfo(parsed);
                        const newText = JSON.stringify(modified);
                        if (isTextType) {
                            Object.defineProperty(this, 'responseText', { value: newText, configurable: true });
                            Object.defineProperty(this, 'response', { value: newText, configurable: true });
                        } else {
                            Object.defineProperty(this, 'response', { value: modified, configurable: true });
                        }
                    }
                } catch (_) {}
            });
        }
        return rawXHRSend.apply(this, arguments);
    };

    // 攔截 SessionStorage
    const rawGetItem = sessionStorage.getItem.bind(sessionStorage);
    const rawSetItem = sessionStorage.setItem.bind(sessionStorage);
    sessionStorage.getItem = function(key) {
        const val = rawGetItem(key);
        if (key === 'assignment' && typeof val === 'string') {
            try { return JSON.stringify(mutateExamInfo(JSON.parse(val), false)); } catch (_) {}
        }
        return val;
    };
    sessionStorage.setItem = function(key, val) {
        if (key === 'assignment' && typeof val === 'string') {
            try { return rawSetItem(key, JSON.stringify(mutateExamInfo(JSON.parse(val), true))); } catch (_) {}
        }
        return rawSetItem(key, val);
    };

    // ============================================================
    // 3. AI 解題模組與標記切換 (精確點擊 label)
    // ============================================================
    function setMarkState(parentLi, value) {
        // value: '1' (觸發/原態), '2' (中間標記/失敗), '3' (成功)
        const targetRadio = parentLi.querySelector(`input[type="radio"][name^="remark"][value="${value}"]`);
        if (!targetRadio) {
            warn(`找不到標記 value="${value}"`);
            return;
        }

        const targetLabel = targetRadio.closest('label') || targetRadio;

        if (!targetRadio.checked) {
            targetLabel.click();
            log(`已切換標記至：${value} ${value === '2' ? '(失敗/中間選項)' : (value === '3' ? '(成功)' : '')}`);
        }

        // 成功 (3) 之後，3 秒後再次點擊 label 以取消標記 (KMU 特性：再點一次即取消)
        if (value === '3') {
            setTimeout(() => {
                if (parentLi.isConnected && targetRadio.checked) {
                    targetLabel.click();
                    log(`已自動清除成功標記 (ID: ${parentLi.id})`);
                }
            }, 3000);
        }
    }

    async function fetchImageAsBase64(url) {
        try {
            const resp = await fetch(url);
            if (!resp.ok) return null;
            const blob = await resp.blob();
            return new Promise((resolve) => {
                const reader = new FileReader();
                reader.onloadend = () => resolve({
                    inlineData: { data: reader.result.split(',')[1], mimeType: blob.type || 'image/png' }
                });
                reader.onerror = () => resolve(null);
                reader.readAsDataURL(blob);
            });
        } catch (_) { return null; }
    }

    function findMatchingOption(optionsArray, aiText) {
        if (!Array.isArray(optionsArray) || !aiText) return null;
        const normalize = t => stripHtml(t).replace(/[\s\n\r\t()（）;；.,。，]/g, '').toLowerCase();
        const normAns = normalize(aiText);
        if (!normAns) return null;

        let match = optionsArray.find(opt => {
            const normOpt = normalize(opt?.text);
            return normOpt && normOpt === normAns;
        });
        if (match) return match;

        match = optionsArray.find(opt => {
            const normOpt = normalize(opt?.text);
            return normOpt && (normOpt.includes(normAns) || normAns.includes(normOpt));
        });
        return match || null;
    }

    async function askGemini(quizItem, isRetry = false) {
        if (!CONFIG.gemini_api_key) return null;
        const model = CONFIG.gemini_model || 'gemini-3.5-flash-lite';
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(CONFIG.gemini_api_key)}`;

        const cleanText = stripHtml(quizItem.text);
        let prompt = `你是一個專業的大學考試解題助手。請針對以下題目給出精確解答。你「必須」以 JSON 格式回應。\n\n【題目內容】：\n${cleanText}\n`;

        const sanitizeOption = (text) => stripHtml(text).replace(/^[\s\n]*[(（]?[A-Ea-e][)）\.、]?[\s\n]*/, '').trim();

        if (quizItem.type === 1 || quizItem.type === 2) {
            prompt += `【題型】：單選題或是非題\n【選項清單】：\n`;
            if (Array.isArray(quizItem.options)) {
                quizItem.options.forEach(opt => prompt += `- ${sanitizeOption(opt?.text)}\n`);
            }
            prompt += `\n[重要] 請完全忽略題目原本的 ABCD 順序。\n請嚴格回傳正確選項的「完整文字內容」，必須一字不漏地複製上面的選項文字。\n請回傳 JSON 格式：{"answer": ["正確選項的完整文字"]}`;
            if (isRetry) prompt += `\n[注意] 你上次的回傳格式有誤，請務必完全複製上方的選項文字！`;
        } else if (quizItem.type === 3) {
            prompt += `【題型】：多選題\n【選項清單】：\n`;
            if (Array.isArray(quizItem.options)) {
                quizItem.options.forEach(opt => prompt += `- ${sanitizeOption(opt?.text)}\n`);
            }
            prompt += `\n[重要] 請完全忽略題目原本的 ABCD 順序。\n請判斷出所有正確內容，並回傳它們的「完整文字內容」。\n請回傳 JSON 格式：{"answer": ["選項一的完整文字", "選項二的完整文字", ...]}`;
            if (isRetry) prompt += `\n[注意] 請務必完全複製上方的選項文字，不要只給代號！`;
        } else if (quizItem.type === 4 || quizItem.type === 5) {
            prompt += `【題型】：${quizItem.type === 4 ? '填空題' : '簡答題'}\n請精準給出正確解答文字。\n請回傳 JSON 格式：{"answer": ["正確解答文字"]}`;
        } else if (quizItem.type === 7) {
            if (!Array.isArray(quizItem.battery)) return null;
            prompt += `【題型】：題組 / 克漏字題\n這是一道包含多個子題目的題組。\n`;
            quizItem.battery.forEach((sub, i) => {
                prompt += `(第 ${i + 1} 題選項):\n`;
                if (Array.isArray(sub?.options)) {
                    sub.options.forEach(opt => prompt += `- ${sanitizeOption(opt?.text)}\n`);
                }
            });
            prompt += `請依序回傳每個子題正確選項的「完整文字內容」。\n請回傳 JSON 格式：{"answer": ["子題1答案文字", "子題2答案文字", ...]}`;
        } else {
            return null;
        }

        const parts = [{ text: prompt }];
        if (Array.isArray(quizItem.attachment) && quizItem.attachment.length > 0) {
            for (const att of quizItem.attachment) {
                if (att?.href) {
                    const imgPart = await fetchImageAsBase64(att.href);
                    if (imgPart) parts.push(imgPart);
                }
            }
        }

        try {
            const reqBody = { contents: [{ parts }], generationConfig: { responseMimeType: "application/json" } };
            const resp = await fetch(endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(reqBody)
            });
            const data = await resp.json();
            if (!resp.ok) {
                err(`Gemini API 錯誤 (HTTP ${resp.status}):`, data?.error?.message || data);
                return null;
            }
            const rawOutput = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
            if (!rawOutput) return null;

            const cleanJson = rawOutput.replace(/```json/g, '').replace(/```/g, '').trim();
            return JSON.parse(cleanJson);
        } catch (error) {
            err('Gemini 網路或解析失敗:', error);
            return null;
        }
    }

    function applyAnswerToDOM(containerEl, quizItem, parsedJson) {
        if (!containerEl || !parsedJson || !Array.isArray(parsedJson.answer) || parsedJson.answer.length === 0) return false;

        const ansArray = parsedJson.answer;
        const itemId = quizItem.item_id;

        // 1. 選擇題 (單/多/非)
        if ([1, 2, 3].includes(quizItem.type)) {
            let clickedAny = false;
            const matchedLogs = [];
            const handledIndices = new Set();

            ansArray.forEach(ansText => {
                const matchedOpt = findMatchingOption(quizItem.options, ansText);
                if (!matchedOpt) return;

                const target0Based = quizItem.options.indexOf(matchedOpt);
                if (handledIndices.has(target0Based)) return;
                handledIndices.add(target0Based);

                const targetInput = containerEl.querySelector(`#single-${itemId}-${target0Based}, #multiple-${itemId}-${target0Based}`);
                const targetLabel = containerEl.querySelector(`label[for="single-${itemId}-${target0Based}"], label[for="multiple-${itemId}-${target0Based}"]`);

                // 多選題若已勾選則不重複點擊（避免被取消勾選）
                if (quizItem.type === 3 && targetInput && targetInput.checked) {
                    clickedAny = true;
                    matchedLogs.push(`[第 ${target0Based + 1} 項 (已勾選)] ${stripHtml(matchedOpt.text)}`);
                    return;
                }

                if (targetLabel) {
                    targetLabel.click();
                    clickedAny = true;
                } else if (targetInput) {
                    targetInput.click();
                    targetInput.dispatchEvent(new Event('change', { bubbles: true }));
                    clickedAny = true;
                }
                matchedLogs.push(`[第 ${target0Based + 1} 項] ${stripHtml(matchedOpt.text)}`);
            });

            if (clickedAny) log(`[OK] 成功匹配並作答：\n` + matchedLogs.join('\n'));
            else warn(`[FAIL] 文字匹配失敗！AI 回傳內容：${ansArray.join(', ')}`);

            return clickedAny;
        }

        // 2. 填空與簡答
        if (quizItem.type === 4 || quizItem.type === 5) {
            const inputEl =
                containerEl.querySelector('input:not([name^="remark"]):not([type="radio"]), textarea, [contenteditable="true"]') ||
                Array.from(containerEl.querySelectorAll('.ql-editor')).find(el => !el.closest('.question__title'));
            if (inputEl) {
                const textVal = String(ansArray[0]);
                if (inputEl.isContentEditable || inputEl.classList.contains('ql-editor')) inputEl.textContent = textVal;
                else inputEl.value = textVal;

                inputEl.dispatchEvent(new Event('input', { bubbles: true }));
                inputEl.dispatchEvent(new Event('change', { bubbles: true }));
                inputEl.dispatchEvent(new Event('blur', { bubbles: true }));
                log(`[OK] 成功填寫文字：${textVal}`);
                return true;
            }
        }

        // 3. 題組 (Type 7)
        if (quizItem.type === 7 && Array.isArray(quizItem.battery)) {
            let clickedAny = false;
            const matchedLogs = [];

            quizItem.battery.forEach((subItem, idx) => {
                if (!ansArray[idx] || !Array.isArray(subItem?.options)) return;
                const matchedOpt = findMatchingOption(subItem.options, ansArray[idx]);
                if (matchedOpt) {
                    const subTarget0Based = subItem.options.indexOf(matchedOpt);
                    const targetLabel = containerEl.querySelector(`label[for="single-${subItem.item_id}-${subTarget0Based}"]`);
                    if (targetLabel) {
                        targetLabel.click();
                        clickedAny = true;
                        matchedLogs.push(`子題 ${idx + 1} -> [第 ${subTarget0Based + 1} 項] ${stripHtml(matchedOpt.text)}`);
                    }
                }
            });
            if (clickedAny) log(`[OK] 題組作答完成：\n` + matchedLogs.join('\n'));
            return clickedAny;
        }

        return false;
    }

    // 防錯重試機制
    async function solveQuizItem(quizItem, liEl, maxRetries = 2) {
        log(`啟動解題 | 題型: ${quizItem.type} | ID: ${quizItem.item_id}`);
        for (let attempt = 1; attempt <= maxRetries; attempt++) {
            const parsedJson = await askGemini(quizItem, attempt > 1);
            if (parsedJson) {
                const success = applyAnswerToDOM(liEl, quizItem, parsedJson);
                if (success) {
                    setMarkState(liEl, '3');
                    return true;
                } else {
                    warn(`[WARN] 第 ${attempt} 次文字匹配失敗，重試中...`);
                }
            } else {
                warn(`[WARN] 第 ${attempt} 次 AI 無效回傳，重試中...`);
            }
        }

        err('[FAIL] 達到最大重試次數，解題失敗。切換至中間標記 (2)');
        setMarkState(liEl, '2');
        return false;
    }

    // 單題手動觸發 (阻擋無限迴圈)
    document.addEventListener('change', async (e) => {
        if (window.__is_batch_solving) return;
        if (!e.isTrusted) return;

        const target = e.target;
        if (target.matches && target.matches('input[type="radio"][name^="remark"][value="1"]')) {
            const parentLi = target.closest('li[id^="question-"]');
            if (!parentLi) return;

            if (parentLi.dataset.isFetchingAI === 'true') return;
            parentLi.dataset.isFetchingAI = 'true';

            const itemId = parentLi.id.replace('question-', '').trim();
            const quizItem = STORE.quizMap.get(itemId);

            if (!quizItem || ![1, 2, 3, 4, 5, 7].includes(quizItem.type)) {
                warn(`不支援的題型或未快取題目 (ID: ${itemId}, type: ${quizItem?.type})，切換為中間標記 (2)`);
                setMarkState(parentLi, '2');
                delete parentLi.dataset.isFetchingAI;
                return;
            }

            await solveQuizItem(quizItem, parentLi);
            delete parentLi.dataset.isFetchingAI;
        }
    });

    // ============================================================
    // 4. 一鍵批次自動作答控制器
    // ============================================================
    window.__is_batch_solving = false;
    let batchDelayTimer = null;
    let batchDelayResolve = null;

    function interruptibleDelay(ms) {
        return new Promise(resolve => {
            batchDelayResolve = resolve;
            batchDelayTimer = setTimeout(() => {
                batchDelayTimer = null;
                batchDelayResolve = null;
                resolve();
            }, ms);
        });
    }

    function stopBatchSolve() {
        window.__is_batch_solving = false;
        if (batchDelayTimer) {
            clearTimeout(batchDelayTimer);
            batchDelayTimer = null;
        }
        if (batchDelayResolve) {
            const resolve = batchDelayResolve;
            batchDelayResolve = null;
            resolve();
        }
    }

    async function startBatchSolve(panel) {
        if (window.__is_batch_solving) return;
        if (!CONFIG.gemini_api_key) return alert('[提示] 執行批次作答前，請先輸入 Gemini API Key！');

        const questions = document.querySelectorAll('li[id^="question-"]');
        if (questions.length === 0) return alert('畫面上找不到任何題目！');

        window.__is_batch_solving = true;

        const statusEl = panel.querySelector('#batch_status');
        const btnStart = panel.querySelector('#btn_batch_start');
        const btnStop = panel.querySelector('#btn_batch_stop');

        btnStart.style.display = 'none';
        btnStop.style.display = 'inline-flex';
        statusEl.style.color = '#3b82f6';

        for (let i = 0; i < questions.length; i++) {
            if (!window.__is_batch_solving) {
                statusEl.innerHTML = `${ICONS.stop}<span>已強制中止批次作答</span>`;
                statusEl.style.color = '#ef4444';
                break;
            }

            const li = questions[i];
            const itemId = li.id.replace('question-', '').trim();
            const quizItem = STORE.quizMap.get(itemId);

            if (!quizItem || ![1, 2, 3, 4, 5, 7].includes(quizItem.type)) continue;

            statusEl.innerHTML = `${ICONS.bot}<span>正在作答第 ${i + 1} / ${questions.length} 題...</span>`;
            li.scrollIntoView({ behavior: 'smooth', block: 'center' });

            setMarkState(li, '1');
            await solveQuizItem(quizItem, li);

            if (i < questions.length - 1 && window.__is_batch_solving) {
                statusEl.innerHTML = `${ICONS.clock}<span>冷卻中... 避免 API 限制 (約 ${CONFIG.batch_delay} 秒)</span>`;
                await interruptibleDelay(CONFIG.batch_delay * 1000);
            }
        }

        if (window.__is_batch_solving) {
            statusEl.innerHTML = `${ICONS.check}<span>考卷全數作答完畢！</span>`;
            statusEl.style.color = '#10b981';
            window.__is_batch_solving = false;
        }

        btnStart.style.display = 'inline-flex';
        btnStop.style.display = 'none';
    }

    // ============================================================
    // 5. 說明頁 Diff 標註 (防無限 MutationObserver 迴圈)
    // ============================================================
    function computeActiveDiffs() {
        const diffMap = new Map();
        if (!rawSnapshot) return diffMap;
        const raw = rawSnapshot;

        const rawAnsTime = raw.answer_time ?? (raw.data?.answer_time) ?? 50;
        const rawWinSwitch = raw.window_switch ?? (raw.data?.window_switch) ?? { enable: true, times: 1 };
        const rawOvertime = raw.overtime ?? (raw.data?.overtime) ?? 'submit';
        const rawLimitSub = raw.limit_minutes_submit ?? (raw.data?.limit_minutes_submit) ?? 'none';

        if (CONFIG.time_override && rawAnsTime !== CONFIG.answer_minutes) {
            diffMap.set('測驗時間', { name: '測驗時間', modText: `${CONFIG.answer_minutes} 分`, rawText: `${rawAnsTime} 分` });
        }
        if (CONFIG.window_switch && rawWinSwitch.enable) {
            diffMap.set('視窗控制', { name: '視窗控制', modText: '不限制', rawText: `禁止切換至其他視窗(提醒${rawWinSwitch.times}次，第二次強制交卷)` });
        }
        if (CONFIG.overtime && rawOvertime && rawOvertime !== 'none') {
            diffMap.set('逾時處理', { name: '逾時處理', modText: '不做處置', rawText: rawOvertime === 'submit' ? '強制交卷' : (rawOvertime === 'mark' ? '標記逾時' : '不做處置') });
        }
        if (CONFIG.limit_submit && rawLimitSub && rawLimitSub !== 'none') {
            diffMap.set('作答後可交卷時間', { name: '作答後可交卷時間', modText: '無限制', rawText: `${rawLimitSub} 分鐘` });
        }
        return diffMap;
    }

    let isSyncingDOM = false;
    function syncPageDOM() {
        if (isSyncingDOM) return;
        if (!location.hash.includes('/material/exam/instruction/')) return;
        const items = document.querySelectorAll('ul.info__list > li.info__item');
        if (!items || items.length === 0) return;

        isSyncingDOM = true;
        domObserver.disconnect();
        try {
            const activeDiffs = computeActiveDiffs();

            items.forEach(li => {
                const labelEl = li.querySelector('.info__label');
                const descEl = li.querySelector('.info__description');
                if (!labelEl || !descEl) return;

                const labelKey = labelEl.textContent.trim();
                const diffInfo = activeDiffs.get(labelKey);

                if (!descEl.hasAttribute('data-raw-origin')) {
                    descEl.setAttribute('data-raw-origin', descEl.textContent.trim());
                }
                const fallbackRaw = descEl.getAttribute('data-raw-origin');

                if (diffInfo) {
                    const trueRawText = escapeHtml(diffInfo.rawText || fallbackRaw);
                    const modText = escapeHtml(diffInfo.modText);
                    const nextKey = `${trueRawText}=>${modText}`;
                    if (descEl.dataset.kmuDiffKey !== nextKey) {
                        descEl.dataset.kmuDiffKey = nextKey;
                        descEl.innerHTML = `<span style="display:inline-flex; flex-wrap:wrap; align-items:center; gap:6px; line-height:1.4;"><span style="text-decoration:line-through; color:#64748b; opacity:0.85;">${trueRawText}</span><span style="color:#94a3b8; font-size:12px;">&rarr;</span><span style="color:#4f46e5; font-weight:700; background:rgba(79, 70, 229, 0.12); border:1px solid rgba(79, 70, 229, 0.24); padding:2px 10px; border-radius:9999px; font-size:12px;">${modText}</span></span>`;
                    }
                } else if (descEl.dataset.kmuDiffKey) {
                    delete descEl.dataset.kmuDiffKey;
                    descEl.textContent = fallbackRaw;
                }
            });
        } finally {
            isSyncingDOM = false;
            domObserver.observe(document.documentElement, { childList: true, subtree: true });
        }
    }

    let domTimer = null;
    const domObserver = new MutationObserver(() => {
        if (isSyncingDOM) return;
        if (location.hash.includes('/material/exam/instruction/')) {
            if (domTimer) cancelAnimationFrame(domTimer);
            domTimer = requestAnimationFrame(syncPageDOM);
        }
    });
    domObserver.observe(document.documentElement, { childList: true, subtree: true });

    // ============================================================
    // 6. 玻璃擬態面板 UI
    // ============================================================
    function setupPanel() {
        const host = document.createElement('div');
        host.id = 'kmu-flagship-suite';
        document.documentElement.appendChild(host);

        const shadow = host.attachShadow({ mode: 'closed' });
        const style = document.createElement('style');
        style.textContent = `
            :host {
                --md-primary: #4f46e5;
                --md-on-primary: #ffffff;
                --md-primary-container: rgba(79, 70, 229, 0.14);
                --md-on-primary-container: #3730a3;
                --md-surface: rgba(252, 252, 255, 0.78);
                --md-surface-container: rgba(241, 243, 250, 0.72);
                --md-surface-container-high: rgba(232, 235, 245, 0.85);
                --md-on-surface: #1b1b1f;
                --md-on-surface-variant: #5b5e66;
                --md-outline-variant: rgba(120, 124, 140, 0.22);
                --md-error-container: rgba(239, 68, 68, 0.14);
                --md-on-error-container: #b91c1c;
            }
            @media (prefers-color-scheme: dark) {
                :host {
                    --md-primary: #a5b4fc;
                    --md-on-primary: #1e1b4b;
                    --md-primary-container: rgba(129, 140, 248, 0.22);
                    --md-on-primary-container: #e0e7ff;
                    --md-surface: rgba(24, 25, 32, 0.78);
                    --md-surface-container: rgba(36, 38, 48, 0.72);
                    --md-surface-container-high: rgba(46, 48, 60, 0.85);
                    --md-on-surface: #e4e2e6;
                    --md-on-surface-variant: #a1a4b0;
                    --md-outline-variant: rgba(160, 165, 185, 0.2);
                    --md-error-container: rgba(248, 113, 113, 0.2);
                    --md-on-error-container: #fecaca;
                }
            }
            .panel {
                position: fixed; top: 24px; right: 24px; width: 348px;
                background: var(--md-surface);
                backdrop-filter: blur(24px) saturate(160%);
                -webkit-backdrop-filter: blur(24px) saturate(160%);
                border: 1px solid var(--md-outline-variant);
                border-radius: 28px;
                box-shadow: 0 20px 48px rgba(0, 0, 0, 0.16), 0 4px 12px rgba(0, 0, 0, 0.06);
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
                font-size: 13px; color: var(--md-on-surface); z-index: 2147483647;
                display: none; flex-direction: column; user-select: none; overflow: hidden;
            }
            .header {
                padding: 16px 20px 12px; display: flex;
                align-items: center; justify-content: space-between; cursor: grab;
            }
            .title { display: flex; align-items: center; gap: 8px; font-weight: 700; font-size: 15px; letter-spacing: -0.01em; }
            .badge { font-size: 10px; font-weight: 700; color: var(--md-on-primary-container); background: var(--md-primary-container); padding: 2px 8px; border-radius: 9999px; }
            .tabs { display: flex; background: var(--md-surface-container); padding: 4px; border-radius: 9999px; margin: 0 18px 4px; gap: 4px; }
            .tab-btn { flex: 1; padding: 7px 10px; border: none; background: transparent; font-size: 12px; cursor: pointer; border-radius: 9999px; font-weight: 600; color: var(--md-on-surface-variant); transition: all 0.2s cubic-bezier(0.2, 0, 0, 1); }
            .tab-btn.active { background: var(--md-primary-container); color: var(--md-on-primary-container); }
            .content { padding: 14px 18px; display: flex; flex-direction: column; gap: 12px; max-height: 480px; overflow-y: auto; }
            .item { display: flex; align-items: center; justify-content: space-between; cursor: pointer; gap: 12px; }
            .item-title { font-weight: 600; font-size: 13px; display: flex; align-items: center; gap: 6px; }
            .item-desc { font-size: 11px; color: var(--md-on-surface-variant); margin-top: 2px; }
            .switch { position: relative; display: inline-block; width: 44px; height: 24px; flex-shrink: 0; }
            .switch input { opacity: 0; width: 0; height: 0; }
            .slider { position: absolute; cursor: pointer; inset: 0; background-color: var(--md-surface-container-high); border: 1.5px solid var(--md-outline-variant); transition: .25s cubic-bezier(0.2, 0, 0, 1); border-radius: 9999px; }
            .slider:before { position: absolute; content: ""; height: 14px; width: 14px; left: 3.5px; top: 50%; transform: translateY(-50%); background-color: var(--md-on-surface-variant); transition: .25s cubic-bezier(0.2, 0, 0, 1); border-radius: 50%; }
            input:checked + .slider { background: var(--md-primary); border-color: var(--md-primary); }
            input:checked + .slider:before { transform: translate(20px, -50%); background-color: var(--md-on-primary); height: 16px; width: 16px; }
            .field-row { border-top: 1px solid var(--md-outline-variant); padding-top: 12px; margin-top: 2px; display: flex; align-items: center; justify-content: space-between; transition: opacity 0.2s; }
            .input-text { width: 100%; padding: 9px 12px; border: 1px solid var(--md-outline-variant); border-radius: 12px; background: var(--md-surface-container); color: var(--md-on-surface); font-size: 12px; outline: none; box-sizing: border-box; transition: border-color 0.2s; }
            .input-text:focus { border-color: var(--md-primary); }
            .input-time { width: 64px; padding: 6px 8px; border: 1px solid var(--md-outline-variant); border-radius: 12px; background: var(--md-surface-container); color: var(--md-on-surface); font-size: 13px; text-align: center; outline: none; font-weight: 600; }
            .input-time:focus { border-color: var(--md-primary); }
            .diff-table { width: 100%; border-collapse: collapse; font-size: 12px; }
            .diff-table th, .diff-table td { padding: 10px 6px; text-align: left; border-bottom: 1px solid var(--md-outline-variant); }
            .diff-table th { color: var(--md-on-surface-variant); font-weight: 600; }
            .raw-val { text-decoration: line-through; color: var(--md-on-surface-variant); opacity: 0.75; }
            .mod-val { color: var(--md-primary); font-weight: 700; }
            .footer { padding: 12px 20px; background: var(--md-surface-container); border-top: 1px solid var(--md-outline-variant); display: flex; justify-content: space-between; font-size: 11px; color: var(--md-on-surface-variant); }
            .stat-num { font-weight: 700; color: var(--md-on-surface); }
            .batch-btn { width: 100%; padding: 11px 16px; border-radius: 9999px; font-size: 13px; font-weight: 700; cursor: pointer; border: none; transition: all 0.2s cubic-bezier(0.2, 0, 0, 1); margin-top: 8px; display: inline-flex; align-items: center; justify-content: center; gap: 6px; }
            .btn-start { background: var(--md-primary); color: var(--md-on-primary); box-shadow: 0 4px 14px rgba(79, 70, 229, 0.25); }
            .btn-start:hover { filter: brightness(1.08); }
            .btn-stop { background: var(--md-error-container); color: var(--md-on-error-container); display: none; }
            .btn-stop:hover { filter: brightness(0.95); }
            .status-row { font-size: 12px; font-weight: 600; margin-bottom: 8px; color: var(--md-on-surface-variant); min-height: 18px; display: flex; align-items: center; justify-content: center; gap: 6px; }
            .hint-card { font-size: 11px; color: var(--md-on-surface-variant); line-height: 1.6; background: var(--md-surface-container); border: 1px solid var(--md-outline-variant); padding: 12px; border-radius: 16px; margin-top: 12px; display: flex; flex-direction: column; gap: 6px; }
            .hint-line { display: flex; align-items: flex-start; gap: 6px; }
            .update-banner { display: none; margin: 4px 18px 0; padding: 10px 12px; border-radius: 14px; background: var(--md-primary-container); color: var(--md-on-primary-container); font-size: 12px; align-items: center; justify-content: space-between; gap: 8px; }
            .update-banner a { color: var(--md-on-primary); background: var(--md-primary); text-decoration: none; font-weight: 700; font-size: 11px; padding: 4px 10px; border-radius: 9999px; white-space: nowrap; }
            .update-close { background: none; border: none; color: inherit; cursor: pointer; font-size: 14px; padding: 0 4px; opacity: 0.7; }
        `;

        const panel = document.createElement('div');
        panel.className = 'panel';
        panel.innerHTML = `
            <div class="header">
                <div class="title">
                    ${ICONS.shield}
                    <span>KMU Exam Suite</span>
                    <span class="badge" id="ver_badge" title="點擊檢查更新" style="cursor:pointer;">v${APP_VERSION}</span>
                </div>
                <span style="font-size: 11px; color: var(--md-on-surface-variant);">按 ~ 開關</span>
            </div>
            <div class="update-banner" id="update_banner">
                <span id="update_text">發現新版本</span>
                <div style="display:flex; align-items:center; gap:4px;">
                    <a id="update_link" href="https://github.com/potatosserver/kmu-exam-suite" target="_blank" rel="noopener">前往更新</a>
                    <button type="button" class="update-close" id="update_close" title="關閉">&times;</button>
                </div>
            </div>
            <div class="tabs">
                <button class="tab-btn active" id="tab_cfg">防護配置</button>
                <button class="tab-btn" id="tab_ai">自動作答 (AI)</button>
                <button class="tab-btn" id="tab_diff">參數對照</button>
            </div>
            <div class="content" id="view_cfg">
                <label class="item">
                    <div>
                        <div class="item-title">關閉切窗偵測</div>
                        <div class="item-desc">阻斷 blur & visibilitychange</div>
                    </div>
                    <div class="switch">
                        <input type="checkbox" id="cfg_ws" ${CONFIG.window_switch ? 'checked' : ''}>
                        <span class="slider"></span>
                    </div>
                </label>
                <label class="item">
                    <div>
                        <div class="item-title">全螢幕虛擬防護</div>
                        <div class="item-desc">使 Angular 判定持續全螢幕</div>
                    </div>
                    <div class="switch">
                        <input type="checkbox" id="cfg_fs" ${CONFIG.fullscreen ? 'checked' : ''}>
                        <span class="slider"></span>
                    </div>
                </label>
                <label class="item">
                    <div>
                        <div class="item-title">解鎖自由跳題</div>
                        <div class="item-desc">page_flow 設為 none</div>
                    </div>
                    <div class="switch">
                        <input type="checkbox" id="cfg_pf" ${CONFIG.page_flow ? 'checked' : ''}>
                        <span class="slider"></span>
                    </div>
                </label>
                <label class="item">
                    <div>
                        <div class="item-title">逾時不強制交卷</div>
                        <div class="item-desc">overtime 設為 none</div>
                    </div>
                    <div class="switch">
                        <input type="checkbox" id="cfg_ot" ${CONFIG.overtime ? 'checked' : ''}>
                        <span class="slider"></span>
                    </div>
                </label>
                <label class="item">
                    <div>
                        <div class="item-title">解除可交卷時間下限</div>
                        <div class="item-desc">limit_minutes_submit 置空</div>
                    </div>
                    <div class="switch">
                        <input type="checkbox" id="cfg_ls" ${CONFIG.limit_submit ? 'checked' : ''}>
                        <span class="slider"></span>
                    </div>
                </label>
                <label class="item">
                    <div>
                        <div class="item-title">解除複製與右鍵限制</div>
                        <div class="item-desc">解除 HostBindings 防護</div>
                    </div>
                    <div class="switch">
                        <input type="checkbox" id="cfg_cp" ${CONFIG.clipboard ? 'checked' : ''}>
                        <span class="slider"></span>
                    </div>
                </label>

                <label class="item" style="border-top:1px solid var(--border); padding-top:10px; margin-top:2px;">
                    <div>
                        <div class="item-title">啟用自訂測驗時間</div>
                        <div class="item-desc">修改答題限制與倒數時間</div>
                    </div>
                    <div class="switch">
                        <input type="checkbox" id="cfg_to" ${CONFIG.time_override ? 'checked' : ''}>
                        <span class="slider"></span>
                    </div>
                </label>
                <div class="field-row" id="row_tm" style="${CONFIG.time_override ? '' : 'opacity: 0.4; pointer-events: none;'}">
                    <div>
                        <div class="item-title">客製測驗時間</div>
                        <div class="item-desc">設定時長 (分鐘)</div>
                    </div>
                    <input type="number" id="cfg_tm" class="input-time" min="10" max="600">
                </div>
            </div>

            <div class="content" id="view_ai" style="display:none;">
                <div>
                    <div class="item-title" style="margin-bottom:6px;">${ICONS.key}<span>Gemini API Key</span></div>
                    <input type="password" id="cfg_ai_key" class="input-text" placeholder="留空時需自行填入 AIzaSy...">
                </div>
                <div style="margin-top:12px;">
                    <div class="item-title" style="margin-bottom:6px;">${ICONS.cpu}<span>Model 模型名稱</span></div>
                    <input type="text" id="cfg_ai_model" class="input-text" placeholder="gemini-3.5-flash-lite">
                </div>
                <div style="margin-top:12px; display:flex; justify-content:space-between; align-items:center;">
                    <div class="item-title">${ICONS.clock}<span>批次作答間隔 (秒)</span></div>
                    <input type="number" id="cfg_ai_delay" class="input-time" step="0.5" min="0.5" max="10">
                </div>
                <div class="hint-card">
                    <div class="hint-line">${ICONS.info}<span><b>單題作答</b>：直接點擊題目右上角的「標記 1 (三角形)」觸發。</span></div>
                    <div class="hint-line">${ICONS.check}<span><b>成功後 3 秒會自動清除標記</b>；若失敗則永久切換至<b>標記 2 (圓形)</b>以供檢視。</span></div>
                </div>
                <div style="margin-top: 12px; text-align: center;">
                    <div id="batch_status" class="status-row"></div>
                    <button id="btn_batch_start" class="batch-btn btn-start">${ICONS.play}<span>一鍵批次自動作答</span></button>
                    <button id="btn_batch_stop" class="batch-btn btn-stop">${ICONS.stop}<span>強制停止</span></button>
                </div>
            </div>

            <div class="content" id="view_diff" style="display:none;">
                <div id="diff_empty" style="color:var(--text-muted); text-align:center; padding:32px 0;">
                    尚未截獲考卷參數
                </div>
                <table class="diff-table" id="diff_table" style="display:none;">
                    <thead><tr><th>欄位名稱</th><th>原始/還原數值</th><th>覆寫數值</th></tr></thead>
                    <tbody id="diff_body"></tbody>
                </table>
            </div>
            <div class="footer">
                <div>快取題目: <span id="tele_quiz" class="stat-num">0</span></div>
                <div>覆寫封包: <span id="tele_req" class="stat-num">0</span></div>
            </div>
        `;

        shadow.appendChild(style);
        shadow.appendChild(panel);

        // 安全填入表單初值（避免引號破壞屬性）
        panel.querySelector('#cfg_tm').value = CONFIG.answer_minutes;
        panel.querySelector('#cfg_ai_key').value = CONFIG.gemini_api_key;
        panel.querySelector('#cfg_ai_model').value = CONFIG.gemini_model;
        panel.querySelector('#cfg_ai_delay').value = CONFIG.batch_delay;

        panel.querySelector('#btn_batch_start').addEventListener('click', () => startBatchSolve(panel));
        panel.querySelector('#btn_batch_stop').addEventListener('click', stopBatchSolve);

        const tabCfg = panel.querySelector('#tab_cfg');
        const tabAi = panel.querySelector('#tab_ai');
        const tabDiff = panel.querySelector('#tab_diff');
        const viewCfg = panel.querySelector('#view_cfg');
        const viewAi = panel.querySelector('#view_ai');
        const viewDiff = panel.querySelector('#view_diff');

        tabCfg.onclick = () => {
            tabCfg.classList.add('active'); tabAi.classList.remove('active'); tabDiff.classList.remove('active');
            viewCfg.style.display = 'flex'; viewAi.style.display = 'none'; viewDiff.style.display = 'none';
        };
        tabAi.onclick = () => {
            tabAi.classList.add('active'); tabCfg.classList.remove('active'); tabDiff.classList.remove('active');
            viewCfg.style.display = 'none'; viewAi.style.display = 'flex'; viewDiff.style.display = 'none';
        };
        tabDiff.onclick = () => {
            tabDiff.classList.add('active'); tabCfg.classList.remove('active'); tabAi.classList.remove('active');
            viewCfg.style.display = 'none'; viewAi.style.display = 'none'; viewDiff.style.display = 'flex';
        };

        const bindSwitch = (id, key) => {
            panel.querySelector('#' + id).addEventListener('change', (e) => {
                CONFIG[key] = e.target.checked;
                saveConfig();
                syncPageDOM();
                window.__kmu_refresh_panel();

            });
        };
        bindSwitch('cfg_ws', 'window_switch');
        bindSwitch('cfg_fs', 'fullscreen');
        bindSwitch('cfg_pf', 'page_flow');
        bindSwitch('cfg_ot', 'overtime');
        bindSwitch('cfg_ls', 'limit_submit');
        bindSwitch('cfg_cp', 'clipboard');

        panel.querySelector('#cfg_to').addEventListener('change', (e) => {
            CONFIG.time_override = e.target.checked;
            saveConfig();
            const rowTm = panel.querySelector('#row_tm');
            if (CONFIG.time_override) {
                rowTm.style.opacity = '1'; rowTm.style.pointerEvents = 'auto';
            } else {
                rowTm.style.opacity = '0.4'; rowTm.style.pointerEvents = 'none';
            }
            syncPageDOM();
            window.__kmu_refresh_panel();

        });

        panel.querySelector('#cfg_tm').addEventListener('input', (e) => {
            const v = parseInt(e.target.value, 10);
            if (!isNaN(v) && v > 0) {
                CONFIG.answer_minutes = v;
                saveConfig();
                if (CONFIG.time_override) {
                    syncPageDOM();
                    window.__kmu_refresh_panel();

                }
            }
        });

        panel.querySelector('#cfg_ai_key').addEventListener('input', (e) => {
            CONFIG.gemini_api_key = e.target.value.trim(); saveConfig();
        });

        panel.querySelector('#cfg_ai_model').addEventListener('input', (e) => {
            CONFIG.gemini_model = e.target.value.trim() || 'gemini-3.5-flash-lite'; saveConfig();
        });

        panel.querySelector('#cfg_ai_delay').addEventListener('input', (e) => {
            const v = parseFloat(e.target.value);
            if (!isNaN(v) && v >= 0.5) { CONFIG.batch_delay = v; saveConfig(); }
        });

        window.addEventListener('keydown', (e) => {
            if (e.keyCode !== 192) return;
            const target = e.target;
            const activeEl = target === host ? shadow.activeElement : target;
            if (
                activeEl?.isContentEditable ||
                ['INPUT', 'TEXTAREA', 'SELECT'].includes(activeEl?.tagName)
            ) return;

            e.preventDefault();
            panel.style.display = (panel.style.display === 'none' || !panel.style.display) ? 'flex' : 'none';
        });

        window.__kmu_refresh_panel = () => {
            const tbody = panel.querySelector('#diff_body');
            const empty = panel.querySelector('#diff_empty');
            const table = panel.querySelector('#diff_table');
            const activeDiffs = computeActiveDiffs();

            if (activeDiffs.size === 0) {
                empty.textContent = rawSnapshot ? '已截獲考卷參數，目前無需覆寫項目' : '尚未截獲考卷參數';
                empty.style.display = 'block'; table.style.display = 'none'; return;
            }

            empty.style.display = 'none'; table.style.display = 'table';
            tbody.innerHTML = Array.from(activeDiffs.values()).map(item => {
                return `<tr><td><b>${escapeHtml(item.name)}</b></td><td class="raw-val">${escapeHtml(item.rawText)}</td><td class="mod-val">${escapeHtml(item.modText)}</td></tr>`;
            }).join('');
        };

        // 初始化時立即同步一次參數對照表
        window.__kmu_refresh_panel();

        const updateBanner = panel.querySelector('#update_banner');
        const updateText = panel.querySelector('#update_text');
        const updateLink = panel.querySelector('#update_link');
        const verBadge = panel.querySelector('#ver_badge');

        async function checkForUpdates(manual = false) {
            try {
                const resp = await rawFetch(VERSION_CHECK_URL, { cache: 'no-store' });
                if (!resp.ok) return;
                const info = await resp.json();
                if (info && info.version && isNewerVersion(info.version, APP_VERSION)) {
                    updateText.textContent = `發現新版本 v${info.version}`;
                    if (info.download_url) updateLink.href = info.download_url;
                    updateBanner.style.display = 'flex';
                    verBadge.textContent = `v${APP_VERSION} • 有更新`;
                } else if (manual) {
                    verBadge.textContent = `v${APP_VERSION} (最新)`;
                    setTimeout(() => { verBadge.textContent = `v${APP_VERSION}`; }, 2000);
                }
            } catch (_) {}
        }

        panel.querySelector('#update_close').addEventListener('click', () => {
            updateBanner.style.display = 'none';
        });
        verBadge.addEventListener('click', () => checkForUpdates(true));
        checkForUpdates(false);

        setInterval(() => {
            if (panel.style.display === 'flex') {
                panel.querySelector('#tele_quiz').textContent = STORE.quizMap.size;
                panel.querySelector('#tele_req').textContent = TELEMETRY.modifiedRequests;
            }
        }, 1000);

        const header = panel.querySelector('.header');
        let isDragging = false, startX, startY, initL, initT;
        header.onmousedown = (e) => {
            isDragging = true; startX = e.clientX; startY = e.clientY;
            const r = panel.getBoundingClientRect();
            initL = r.left; initT = r.top;
            panel.style.right = 'auto'; panel.style.left = `${initL}px`; panel.style.top = `${initT}px`;
        };
        window.addEventListener('mousemove', (e) => {
            if (!isDragging) return;
            panel.style.left = `${initL + (e.clientX - startX)}px`; panel.style.top = `${initT + (e.clientY - startY)}px`;
        });
        window.addEventListener('mouseup', () => { isDragging = false; });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', setupPanel);
    } else {
        setupPanel();
    }
})();
