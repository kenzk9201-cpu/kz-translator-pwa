/**
 * translator-service.js - KZ翻譯 PWA 翻譯、多詞典查詢、AI 詞素拆解與 Gmail 草稿同步服務
 * 支援：
 *   1. Google 免費端點 + Free Dictionary API + Wikipedia/Tatoeba 真實例句
 *   2. Google Gemini API（預設模型 gemini-2.5-flash-lite，支援 4.0 與 3.8-flash-lite 及自訂 ID）
 *   3. OpenAI 相容 API（gpt-4o-mini / gpt-4.1-nano / 自訂 Base URL 與模型 ID）
 *   4. Gmail 草稿單字卡同步（與 KZ翻譯 Chrome 擴充功能使用相同 Apps Script 格式）
 */

(() => {
  const STORAGE_KEY_SETTINGS = 'kz_pwa_settings_v1';
  const STORAGE_KEY_WORDBOOK = 'kz_pwa_wordbook_v1';

  // 嚴格遵守使用者語言固定清單（不含簡體中文）
  const USER_LANGUAGES = [
    { code: 'zh-TW', label: '🇹🇼 繁體中文 (zh-TW)' },
    { code: 'en-US', label: '🇺🇸 English (en-US)' },
    { code: 'en-GB', label: '🇬🇧 English (en-GB)' },
    { code: 'ja-JP', label: '🇯🇵 日本語 (ja-JP)' },
    { code: 'ko-KR', label: '🇰🇷 한국어 (ko-KR)' },
    { code: 'es-ES', label: '🇪🇸 Español (es-ES)' },
    { code: 'fr-FR', label: '🇫🇷 Français (fr-FR)' },
    { code: 'de-DE', label: '🇩🇪 Deutsch (de-DE)' }
  ];

  // 嚴格遵守學習語言固定清單（不含簡體中文）
  const LEARNING_LANGUAGES = [
    { code: 'en-US', label: '🇺🇸 English (en-US)' },
    { code: 'en-GB', label: '🇬🇧 English (en-GB)' },
    { code: 'ja-JP', label: '🇯🇵 日本語 (ja-JP)' },
    { code: 'ko-KR', label: '🇰🇷 한국어 (ko-KR)' },
    { code: 'zh-TW', label: '🇹🇼 繁體中文 (zh-TW)' },
    { code: 'es-ES', label: '🇪🇸 Español (es-ES)' },
    { code: 'fr-FR', label: '🇫🇷 Français (fr-FR)' },
    { code: 'de-DE', label: '🇩🇪 Deutsch (de-DE)' }
  ];

  // 嚴格遵守 AI API 模型選單規範
  const GEMINI_MODELS = [
    { id: 'gemini-2.5-flash-lite', label: 'gemini-2.5-flash-lite（預設免費推薦）' },
    { id: 'gemini-2.5-flash', label: 'gemini-2.5-flash（免費推薦）' },
    { id: 'gemini-4.0-hydrogen', label: 'gemini-4.0-hydrogen（Gemini 4.0）' },
    { id: 'gemini-4.0-flash-lite', label: 'gemini-4.0-flash-lite（Gemini 4.0）' },
    { id: 'gemini-4.0-flash', label: 'gemini-4.0-flash（Gemini 4.0）' },
    { id: 'gemini-3.8-flash-lite', label: 'gemini-3.8-flash-lite（Gemini 3.x Flash-Lite）' },
    { id: '__custom__', label: '手動輸入自訂模型 ID' }
  ];

  const OPENAI_MODELS = [
    { id: 'gpt-4o-mini', label: 'gpt-4o-mini（OpenAI 輕量）' },
    { id: 'gpt-4.1-nano', label: 'gpt-4.1-nano（OpenAI 輕量）' },
    { id: '__custom__', label: '手動輸入自訂模型 ID' }
  ];

  const DEFAULT_SETTINGS = {
    engine: 'google', // 'google' | 'gemini' | 'openai'
    userLang: 'zh-TW',
    learningLang: 'en-US',
    geminiApiKey: '',
    geminiModel: 'gemini-2.5-flash-lite',
    geminiCustomModel: '',
    openaiApiKey: '',
    openaiBaseUrl: 'https://api.openai.com/v1',
    openaiModel: 'gpt-4o-mini',
    openaiCustomModel: '',
    ttsRate: 0.95,
    selectedVoiceURI: '',
    multiEnglishAccents: ['en-US'],
    multiAccentMode: 'buttons',
    googleDocName: '單字卡',
    googleDocsWebAppUrl: '',
    gmailDraftSubject: '查詢',
    gmailWebAppUrl: ''
  };

  // 記憶體查詢快取，避免重複發送請求
  const lookupCache = new Map();

  // AI 額度不足時的短暫冷卻機制（5 分鐘，避免每查一字都卡在 429 逾時）
  const AI_QUOTA_COOLDOWN_MS = 5 * 60 * 1000;
  let geminiQuotaCooldownUntil = 0;
  let openaiQuotaCooldownUntil = 0;

  function isQuotaOrAuthError(err) {
    const msg = String(err?.message || err || '').toLowerCase();
    return /\b(429|402|401|403)\b/.test(msg)
      || msg.includes('quota')
      || msg.includes('resource_exhausted')
      || msg.includes('rate limit');
  }

  function loadSettings() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_SETTINGS);
      if (!raw) return { ...DEFAULT_SETTINGS };
      const parsed = JSON.parse(raw);
      const merged = { ...DEFAULT_SETTINGS, ...parsed };
      if (!merged.googleDocsWebAppUrl && parsed.gmailWebAppUrl) {
        merged.googleDocsWebAppUrl = String(parsed.gmailWebAppUrl).trim();
      }
      if (!merged.googleDocName || !String(merged.googleDocName).trim()) {
        merged.googleDocName = '單字卡';
      }
      return merged;
    } catch (_) {
      return { ...DEFAULT_SETTINGS };
    }
  }

  function saveSettings(next) {
    const merged = { ...DEFAULT_SETTINGS, ...next };
    localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(merged));
    // 使用者更新設定或更換 Key／模型時立即重置 AI 額度冷卻與查詢快取
    geminiQuotaCooldownUntil = 0;
    openaiQuotaCooldownUntil = 0;
    lookupCache.clear();
    return merged;
  }

  function loadWordbook() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_WORDBOOK);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (_) {
      return [];
    }
  }

  function saveWordbook(list) {
    localStorage.setItem(STORAGE_KEY_WORDBOOK, JSON.stringify(list));
  }

  function getEffectiveGeminiModel(settings) {
    if (settings.geminiModel === '__custom__') {
      return (settings.geminiCustomModel || 'gemini-2.5-flash-lite').trim();
    }
    return (settings.geminiModel || 'gemini-2.5-flash-lite').trim();
  }

  function getEffectiveOpenAIModel(settings) {
    if (settings.openaiModel === '__custom__') {
      return (settings.openaiCustomModel || 'gpt-4o-mini').trim();
    }
    return (settings.openaiModel || 'gpt-4o-mini').trim();
  }

  /**
   * 將語系代碼轉為 Google Translate 接受之 tl 代碼
   */
  function toGoogleLangCode(code) {
    const raw = String(code || 'zh-TW');
    if (raw === 'zh-TW') return 'zh-TW';
    return raw.split('-')[0].toLowerCase();
  }

  function getLangLabel(code) {
    const found = [...USER_LANGUAGES, ...LEARNING_LANGUAGES].find((x) => x.code === code);
    return found ? found.label : code;
  }

  /**
   * 附帶逾時保護的 fetch
   */
  async function fetchWithTimeout(url, options = {}, timeoutMs = 4500) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...options, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * 推斷 MyMemory 需要的明確來源語系（MyMemory 不支援 auto）
   */
  function inferSourceLangForMyMemory(text, targetLang, hintLang = '') {
    const cleanHint = hintLang && hintLang !== 'auto' ? toGoogleLangCode(hintLang) : '';
    if (cleanHint) return cleanHint;
    const s = String(text || '');
    const tgt = toGoogleLangCode(targetLang);
    if (/[\u3040-\u30ff]/.test(s)) return 'ja';
    if (/[\uac00-\ud7af]/.test(s)) return 'ko';
    if (/[\u4e00-\u9fff]/.test(s)) return tgt === 'zh-TW' ? 'en' : 'zh-TW';
    if (/[\u0400-\u04ff]/.test(s)) return 'ru';
    if (/[\u0600-\u06ff]/.test(s)) return 'ar';
    if (/[\u0e00-\u0e7f]/.test(s)) return 'th';
    return tgt === 'en' ? 'zh-TW' : 'en';
  }

  /**
   * 解析 translate_a/t 回傳格式（同時支援 sl=auto 二維陣列與 sl=en 一維陣列）
   */
  function parseGoogleTranslateTResponse(data, expectedLen) {
    if (!Array.isArray(data) || data.length === 0) return null;
    const translations = [];
    let detectedLang = '';
    for (const item of data) {
      if (typeof item === 'string') {
        translations.push(item.trim());
      } else if (Array.isArray(item) && typeof item[0] === 'string') {
        translations.push(item[0].trim());
        if (!detectedLang && typeof item[1] === 'string' && item[1]) {
          detectedLang = item[1];
        }
      } else {
        translations.push('');
      }
    }
    if (translations.length !== expectedLen) return null;
    return { translations, detectedLang };
  }

  /**
   * 單筆 Google 免費翻譯請求（輪替 gtx / at / dict-chrome-ex，長文自動改 POST）
   */
  async function fetchGoogleTranslate(text, targetLang, sourceLang = 'auto', lightweight = false) {
    const tl = toGoogleLangCode(targetLang);
    const sl = sourceLang === 'auto' ? 'auto' : toGoogleLangCode(sourceLang);
    const dtParams = lightweight ? 'dt=t' : 'dt=t&dt=bd&dt=ex&dt=rm';
    const cleanText = String(text || '');
    const usePost = cleanText.length > 450;
    const clients = ['gtx', 'at', 'dict-chrome-ex'];
    let lastErr = null;
    for (const client of clients) {
      try {
        let res;
        if (usePost) {
          const postUrl = `https://translate.googleapis.com/translate_a/single?client=${client}&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&${dtParams}`;
          res = await fetchWithTimeout(postUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
            body: `q=${encodeURIComponent(cleanText)}`
          }, 7000);
        } else {
          const url = `https://translate.googleapis.com/translate_a/single?client=${client}&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&${dtParams}&q=${encodeURIComponent(cleanText)}`;
          res = await fetchWithTimeout(url, {}, 7000);
        }
        if (res.ok) return await res.json();
        lastErr = new Error(`Google 翻譯連線失敗 (${res.status})`);
        if (res.status !== 429 && res.status !== 403 && res.status !== 414) break;
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error('Google 翻譯連線失敗');
  }

  /**
   * 備援端點（clients5.google.com/translate_a/t 與 translate.googleapis.com/translate_a/t）
   */
  async function translateViaGoogleTEndpointBatch(texts, targetLang, endpointUrl, sourceLang = 'auto') {
    const tl = toGoogleLangCode(targetLang);
    const sl = sourceLang === 'auto' ? 'auto' : toGoogleLangCode(sourceLang);
    const body = texts.map((t) => `q=${encodeURIComponent(String(t || ''))}`).join('&');
    const url = `${endpointUrl}&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}`;
    const res = await fetchWithTimeout(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body
    }, 7500);
    if (!res.ok) throw new Error(`Google 備援端點失敗 (${res.status})`);
    const data = await res.json();
    const parsed = parseGoogleTranslateTResponse(data, texts.length);
    if (!parsed || parsed.translations.every((x) => !x)) {
      throw new Error('Google 備援端點回傳異常');
    }
    return parsed;
  }

  /**
   * 備援端點 4：MyMemory 獨立非 Google 免費翻譯 API（支援 CORS *）
   */
  async function translateViaMyMemorySingle(text, targetLang, sourceLang = 'auto') {
    const tl = toGoogleLangCode(targetLang);
    const sl = inferSourceLangForMyMemory(text, tl, sourceLang);
    if (sl === tl) return String(text || '').trim();
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(String(text || '').slice(0, 480))}&langpair=${encodeURIComponent(`${sl}|${tl}`)}`;
    const res = await fetchWithTimeout(url, {}, 7000);
    if (!res.ok) throw new Error(`MyMemory 連線失敗 (${res.status})`);
    const data = await res.json();
    const translated = String(data?.responseData?.translatedText || '').trim();
    if (!translated || data?.quotaFinished || /INVALID SOURCE LANGUAGE|MYMEMORY WARNING/i.test(translated)) {
      throw new Error('MyMemory 無法翻譯或配額已滿');
    }
    return translated;
  }

  /**
   * 備援端點 5（可選雲端防線）：透過使用者既有 Google Apps Script 網址執行 LanguageApp.translate
   */
  async function translateViaAppsScriptBatch(texts, targetLang, settings, sourceLang = 'auto') {
    const webAppUrl = String(settings?.googleDocsWebAppUrl || settings?.gmailWebAppUrl || '').trim();
    if (!webAppUrl.startsWith('https://script.google.com/macros/s/')) {
      throw new Error('未設定 Apps Script 網址');
    }
    const tl = toGoogleLangCode(targetLang);
    const sl = sourceLang === 'auto' ? '' : toGoogleLangCode(sourceLang);
    const res = await fetchWithTimeout(webAppUrl, {
      method: 'POST',
      redirect: 'follow',
      credentials: 'omit',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'translate',
        texts,
        sourceLang: sl,
        targetLang: tl
      })
    }, 15000);
    if (!res.ok) throw new Error(`Apps Script 中繼失敗 (${res.status})`);
    const raw = await res.text();
    if (raw.includes('<!DOCTYPE html>') || raw.includes('ServiceLogin')) {
      throw new Error('Apps Script 未公開或未更新翻譯分支');
    }
    const data = JSON.parse(raw);
    if (!data || !(data.ok || data.success) || !Array.isArray(data.translations) || data.translations.length !== texts.length) {
      throw new Error('Apps Script 尚未支援 translate 動作');
    }
    return data.translations.map((s) => String(s || '').trim());
  }

  /**
   * 五層免 Key 批次翻譯備援：clients5 -> translate_a/single -> translate_a/t -> MyMemory -> Apps Script
   */
  async function translateWithFreeFallbackBatch(texts, targetLang, settings = null, sourceLang = 'auto') {
    if (!Array.isArray(texts) || texts.length === 0) return { translations: [], provider: 'none', detectedLang: '' };

    try {
      const c5 = await translateViaGoogleTEndpointBatch(
        texts,
        targetLang,
        'https://clients5.google.com/translate_a/t?client=dict-chrome-ex',
        sourceLang
      );
      return { translations: c5.translations, provider: 'Google 免費備援 (clients5)', detectedLang: c5.detectedLang };
    } catch (_) {}

    try {
      const delimiter = '\n\n||||\n\n';
      if (texts.length === 1) {
        const d = await fetchGoogleTranslate(texts[0], targetLang, sourceLang, true);
        const single = Array.isArray(d?.[0]) ? d[0].map((s) => s?.[0] || '').join('').trim() : '';
        if (single) return { translations: [single], provider: 'Google 免費端點', detectedLang: typeof d?.[2] === 'string' ? d[2] : '' };
      } else {
        const d = await fetchGoogleTranslate(texts.join(delimiter), targetLang, sourceLang, true);
        const merged = Array.isArray(d?.[0]) ? d[0].map((s) => s?.[0] || '').join('') : '';
        const parts = merged.split(/\s*\|{3,4}\s*/).map((p) => p.trim());
        if (parts.length === texts.length && parts.some(Boolean)) {
          return { translations: parts, provider: 'Google 免費端點', detectedLang: typeof d?.[2] === 'string' ? d[2] : '' };
        }
      }
    } catch (_) {}

    try {
      const gt = await translateViaGoogleTEndpointBatch(
        texts,
        targetLang,
        'https://translate.googleapis.com/translate_a/t?client=gtx',
        sourceLang
      );
      return { translations: gt.translations, provider: 'Google 免費備援 (translate_t)', detectedLang: gt.detectedLang };
    } catch (_) {}

    try {
      const mmOut = [];
      for (const t of texts) {
        mmOut.push(await translateViaMyMemorySingle(t, targetLang, sourceLang));
      }
      if (mmOut.some(Boolean)) {
        return { translations: mmOut, provider: 'MyMemory 免費備援', detectedLang: '' };
      }
    } catch (_) {}

    try {
      const gasOut = await translateViaAppsScriptBatch(texts, targetLang, settings, sourceLang);
      return { translations: gasOut, provider: 'Apps Script 雲端免費備援', detectedLang: '' };
    } catch (_) {}

    throw new Error('所有免金鑰翻譯端點均暫時無法連線');
  }

  /**
   * 解析英文詞性縮寫（對應圖片中的斜體 adj. / n. / v. / adv.）
   */
  function formatPosAbbrev(rawPos) {
    const p = String(rawPos || '').toLowerCase().trim();
    const map = {
      adjective: 'adj.',
      noun: 'n.',
      verb: 'v.',
      adverb: 'adv.',
      preposition: 'prep.',
      conjunction: 'conj.',
      pronoun: 'pron.',
      interjection: 'interj.',
      形容詞: 'adj.',
      名詞: 'n.',
      動詞: 'v.',
      副詞: 'adv.',
      介詞: 'prep.',
      介系詞: 'prep.',
      連詞: 'conj.',
      連接詞: 'conj.'
    };
    return map[p] || (p ? (p.endsWith('.') ? p : `${p}.`) : '');
  }

  /**
   * 深度查詢單字／短語／句子（含字首字根字尾彩標拆解 + 音標 + 詞性 + 雙語例句）
   */
  async function lookupText(rawText, settings) {
    const text = String(rawText || '').trim();
    if (!text) throw new Error('請先輸入或選取要翻譯的文字');

    const isWord = window.KZMorphemeEngine.isSingleEnglishWord(text);
    const cleanWord = isWord ? window.KZMorphemeEngine.normalizeEnglishWord(text) : text;
    const activeModel = settings.engine === 'gemini'
      ? getEffectiveGeminiModel(settings)
      : (settings.engine === 'openai' ? `${settings.openaiBaseUrl || ''}|${getEffectiveOpenAIModel(settings)}` : 'free');
    const cacheKey = `${settings.engine}:${activeModel}:${settings.userLang}:${settings.learningLang}:${cleanWord.toLowerCase()}`;
    if (lookupCache.has(cacheKey)) {
      return lookupCache.get(cacheKey);
    }

    let result = null;
    if (settings.engine === 'gemini' && settings.geminiApiKey.trim()) {
      try {
        if (Date.now() < geminiQuotaCooldownUntil) throw new Error('Gemini 額度冷卻中');
        const primaryModel = getEffectiveGeminiModel(settings);
        const candidates = [primaryModel];
        for (const m of ['gemini-2.5-flash-lite', 'gemini-2.5-flash']) {
          if (!candidates.includes(m)) candidates.push(m);
        }
        let lastErr = null;
        for (const m of candidates) {
          try {
            result = await lookupWithGemini(cleanWord, isWord, { ...settings, geminiModel: m });
            break;
          } catch (err) {
            lastErr = err;
            if (!isQuotaOrAuthError(err) && !String(err?.message || '').includes('404')) break;
          }
        }
        if (!result) {
          if (isQuotaOrAuthError(lastErr)) geminiQuotaCooldownUntil = Date.now() + AI_QUOTA_COOLDOWN_MS;
          throw lastErr || new Error('Gemini 查詢失敗');
        }
      } catch (_) {
        result = await lookupWithGoogleFree(cleanWord, isWord, settings, 'Gemini 額度不足已自動切換');
      }
    } else if (settings.engine === 'openai' && (settings.openaiApiKey.trim() || !settings.openaiBaseUrl.includes('api.openai.com'))) {
      try {
        if (Date.now() < openaiQuotaCooldownUntil) throw new Error('OpenAI 額度冷卻中');
        result = await lookupWithOpenAI(cleanWord, isWord, settings);
      } catch (err) {
        if (isQuotaOrAuthError(err)) openaiQuotaCooldownUntil = Date.now() + AI_QUOTA_COOLDOWN_MS;
        result = await lookupWithGoogleFree(cleanWord, isWord, settings, 'OpenAI 不可用已自動切換');
      }
    } else {
      result = await lookupWithGoogleFree(cleanWord, isWord, settings);
    }

    const isFallbackResult = Boolean(result && typeof result.engineUsed === 'string' && result.engineUsed.includes('已自動切換'));
    if (!isFallbackResult) {
      lookupCache.set(cacheKey, result);
    }
    return result;
  }

  /**
   * 模式 A：5 層免金鑰免費翻譯端點 + Free Dictionary / Wiktionary + 本機詞素引擎
   */
  async function lookupWithGoogleFree(text, isWord, settings, fallbackReason = '') {
    const curated = isWord ? window.KZMorphemeEngine.CURATED_LEXICON[text.toLowerCase()] : null;
    let translation = curated?.zh || '';
    let pos = curated?.pos || '';
    let phonetic = curated?.phonetic || '';
    const extraPosMeanings = [];
    const sourceExamples = [];
    let detectedLang = isWord ? 'en' : 'auto';
    let usedProvider = 'Google 免費端點';

    // 判斷是否輸入使用者母語（如繁中），若為母語則翻向學習語言
    const isCjkInput = /[\u4e00-\u9fff]/.test(text);
    const targetLang = (isCjkInput && settings.userLang === 'zh-TW')
      ? settings.learningLang
      : settings.userLang;

    try {
      const queryTerm = (isWord && /^[A-Z][a-z]+$/.test(text)) ? text.toLowerCase() : text;
      const gData = await fetchGoogleTranslate(queryTerm, targetLang, isWord ? 'en' : 'auto');
      if (typeof gData?.[2] === 'string') detectedLang = gData[2];

      if (Array.isArray(gData?.[0])) {
        const gTrans = gData[0].map((seg) => seg?.[0] || '').join('').trim();
        if (gTrans && (!curated || settings.userLang !== 'zh-TW')) {
          translation = gTrans;
        }
        const lastSeg = gData[0][gData[0].length - 1];
        if (!phonetic && lastSeg && typeof lastSeg[3] === 'string' && lastSeg[3].trim()) {
          phonetic = `[${lastSeg[3].trim()}]`;
        }
      }

      // 擷取 Google 詞性字典（gData[1]），保留多詞性（如 n./pron./adv.）避免僅顯示單一詞性造成誤解
      const collectedPosList = [];
      if (Array.isArray(gData?.[1])) {
        for (const entry of gData[1].slice(0, 4)) {
          const entryPos = formatPosAbbrev(entry?.[0] || '');
          const terms = Array.isArray(entry?.[1]) ? entry[1].slice(0, 4).join('；') : '';
          if (entryPos && !collectedPosList.includes(entryPos)) {
            collectedPosList.push(entryPos);
          }
          if (entryPos && terms) {
            extraPosMeanings.push(`${entryPos} ${terms}`);
          }
        }
        if (!curated && collectedPosList.length > 0) {
          pos = collectedPosList.slice(0, 3).join('/');
        }
        if (!curated && extraPosMeanings.length > 0 && isWord) {
          const primaryTerms = Array.isArray(gData[1][0]?.[1]) ? gData[1][0][1].slice(0, 3).join('；') : '';
          if (primaryTerms && (!translation || translation.toLowerCase() === text.toLowerCase())) {
            translation = primaryTerms;
          } else if (primaryTerms && !translation.includes(primaryTerms.split('；')[0])) {
            translation = `${translation}；${primaryTerms}`;
          }
        }
      }

      // 擷取 Google 內建例句
      if (Array.isArray(gData?.[13]?.[0])) {
        for (const exItem of gData[13][0]) {
          const rawEx = String(exItem?.[0] || '').replace(/<\/?b>/gi, '').trim();
          if (rawEx.length > 6 && !sourceExamples.includes(rawEx)) {
            sourceExamples.push(rawEx);
            if (sourceExamples.length >= 2) break;
          }
        }
      }
    } catch (err) {
      // 若 translate_a/single 受限，依序啟用 clients5 -> translate_a/t -> MyMemory -> Apps Script 備援
      try {
        const fb = await translateWithFreeFallbackBatch([text], targetLang, settings, isWord ? 'en' : 'auto');
        if (fb.translations[0] && (!curated || settings.userLang !== 'zh-TW')) {
          translation = fb.translations[0];
        }
        if (fb.detectedLang) detectedLang = fb.detectedLang;
        usedProvider = fb.provider || usedProvider;
      } catch (_) {
        // 離線或全端點異常時，若命中本機精選詞典仍可離線完整顯示
        if (!curated) {
          if (!isWord) throw err;
          translation = '（離線模式：已套用本機字首字根字尾拆解）';
          usedProvider = '本機離線詞素引擎';
        }
      }
    }

    // 查詢 Free Dictionary API（並輔以 Wiktionary REST API）補齊音標、詞性與真實英文例句
    if (isWord) {
      try {
        const dictRes = await fetchWithTimeout(
          `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(text.toLowerCase())}`,
          {},
          2000
        );
        if (dictRes.ok) {
          const dictData = await dictRes.json();
          const entry = dictData?.[0];
          if (!phonetic) {
            const rawPhon = entry?.phonetic || entry?.phonetics?.find((p) => p.text)?.text || '';
            if (rawPhon) {
              phonetic = rawPhon.replace(/^\/|\/$/g, '');
              phonetic = `[${phonetic}]`;
            }
          }
          for (const m of (entry?.meanings || [])) {
            if (!pos && m.partOfSpeech) pos = formatPosAbbrev(m.partOfSpeech);
            for (const d of (m.definitions || [])) {
              if (d?.example && sourceExamples.length < 2) {
                const ex = d.example.trim();
                if (ex && !sourceExamples.includes(ex)) sourceExamples.push(ex);
              }
            }
          }
        }
      } catch (_) {}

      if (!pos || sourceExamples.length < 2) {
        try {
          const wikRes = await fetchWithTimeout(
            `https://en.wiktionary.org/api/rest_v1/page/definition/${encodeURIComponent(text.toLowerCase())}`,
            {},
            2000
          );
          if (wikRes.ok) {
            const wikData = await wikRes.json();
            const enEntries = Array.isArray(wikData?.en) ? wikData.en : [];
            for (const item of enEntries) {
              if (!pos && item?.partOfSpeech) pos = formatPosAbbrev(item.partOfSpeech);
              for (const def of (item?.definitions || [])) {
                for (const rawEx of (def?.examples || [])) {
                  const cleanEx = String(rawEx || '').replace(/<[^>]+>/g, '').trim();
                  if (cleanEx.length > 8 && cleanEx.length <= 160 && !sourceExamples.includes(cleanEx) && sourceExamples.length < 2) {
                    sourceExamples.push(cleanEx);
                  }
                }
              }
            }
          }
        } catch (_) {}
      }
    }

    // 若英文單字仍不足 2 句，補上自然實用英文例句並翻譯
    if (isWord && sourceExamples.length < 2) {
      const defaults = [
        `Many people found the story ${text.toLowerCase()} when they first heard about it.`,
        `Understanding the word ${text.toLowerCase()} helps you read English articles with confidence.`
      ];
      for (const s of defaults) {
        if (sourceExamples.length >= 2) break;
        sourceExamples.push(s);
      }
    }

    // 翻譯例句為使用者語言
    const examples = [];
    if (sourceExamples.length > 0) {
      const translatedExamples = await translateBatchGoogle(sourceExamples.slice(0, 2), settings.userLang, settings);
      sourceExamples.slice(0, 2).forEach((en, idx) => {
        examples.push({ en, zh: translatedExamples[idx] || '' });
      });
    }

    const morpheme = isWord
      ? window.KZMorphemeEngine.analyzeWord(text, { phonetic, pos, zh: translation })
      : null;

    return {
      text,
      isWord,
      phonetic: morpheme?.phonetic || phonetic,
      pos: morpheme?.pos || pos,
      translation: translation || text,
      extraPosMeanings,
      sourceLang: detectedLang || 'en',
      targetLang,
      morpheme,
      examples,
      engineUsed: fallbackReason ? `${usedProvider}（${fallbackReason}）` : usedProvider
    };
  }

  /**
   * 批次免費翻譯（整合 5 層免金鑰備援鏈，供文章段落雙語對照與例句翻譯使用）
   */
  async function translateBatchGoogle(texts, targetLang, settings = null) {
    if (!texts || texts.length === 0) return [];
    try {
      const fb = await translateWithFreeFallbackBatch(texts, targetLang, settings, 'auto');
      if (Array.isArray(fb.translations) && fb.translations.length === texts.length && fb.translations.some(Boolean)) {
        return fb.translations;
      }
    } catch (_) {}

    const out = [];
    for (const t of texts) {
      try {
        const fbSingle = await translateWithFreeFallbackBatch([t], targetLang, settings, 'auto');
        out.push(fbSingle.translations[0] || '');
      } catch (_) {
        out.push('');
      }
    }
    return out;
  }

  /**
   * 建立 AI 查詢提示詞（要求同步回傳字首/字根/字尾與記憶技巧 JSON）
   */
  function buildAiLookupPrompt(text, isWord, settings) {
    const userLangName = getLangLabel(settings.userLang);
    if (isWord) {
      return `請針對英文單字「${text}」，以使用者語言「${userLangName}」提供精準翻譯與字首/字根/字尾結構解析。
嚴格回傳純 JSON（不要 Markdown 標籤）：
{
  "translation": "簡潔自然的多義翻譯（以分號分隔，例如：不可信的；無法相信的）",
  "pos": "詞性縮寫（如 adj. / n. / v. / adv.）",
  "phonetic": "方括號音標（如 [ɪnˋkrɛdəb!] 或 IPA）",
  "morphemes": [
    { "text": "原單字精確切分段落", "role": "prefix 或 root 或 suffix", "meaning": "該詞素簡短中文含義" }
  ],
  "tipHighlight": { "text": "記憶技巧最關鍵詞素（如 cred 或 -ent 或 in-）", "role": "prefix 或 root 或 suffix" },
  "tipBody": "＝核心含義，並用連字號拆解說明整字記憶法（如：＝相信，in-cred-ible 表示「不可信的」。）",
  "examples": [
    { "en": "自然英文例句 1", "zh": "對應 ${userLangName} 翻譯" },
    { "en": "自然英文例句 2", "zh": "對應 ${userLangName} 翻譯" }
  ]
}
注意：morphemes 陣列所有 text 直接串接必須與「${text.toLowerCase()}」完全相同。`;
    }

    return `請將以下內容精準翻譯為「${userLangName}」：
「${text}」
嚴格回傳純 JSON（不要 Markdown 標籤）：
{
  "translation": "流暢準確的翻譯結果",
  "pos": "",
  "phonetic": "",
  "examples": []
}`;
  }

  function parseAiJson(rawText, fallbackText) {
    let cleaned = String(rawText || '').trim();
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    const s = cleaned.indexOf('{');
    const e = cleaned.lastIndexOf('}');
    if (s !== -1 && e !== -1 && e > s) {
      cleaned = cleaned.slice(s, e + 1);
    }
    try {
      return JSON.parse(cleaned);
    } catch (_) {
      return { translation: cleaned || fallbackText, examples: [] };
    }
  }

  /**
   * 模式 B：Google Gemini API 查詢
   */
  async function lookupWithGemini(text, isWord, settings) {
    const apiKey = settings.geminiApiKey.trim();
    const model = getEffectiveGeminiModel(settings);
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const res = await fetchWithTimeout(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: buildAiLookupPrompt(text, isWord, settings) }] }],
        generationConfig: { temperature: 0.2, responseMimeType: 'application/json' }
      })
    }, 15000);

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Gemini API 錯誤 (${res.status})：${errText.slice(0, 140)}`);
    }

    const data = await res.json();
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    const parsed = parseAiJson(raw, text);
    const morpheme = isWord
      ? window.KZMorphemeEngine.analyzeWord(text, {
          morphemes: parsed.morphemes,
          phonetic: parsed.phonetic,
          pos: parsed.pos,
          zh: parsed.translation,
          tipHighlight: parsed.tipHighlight,
          tipBody: parsed.tipBody
        })
      : null;

    return {
      text,
      isWord,
      phonetic: morpheme?.phonetic || parsed.phonetic || '',
      pos: morpheme?.pos || parsed.pos || '',
      translation: parsed.translation || text,
      extraPosMeanings: [],
      sourceLang: 'en',
      targetLang: settings.userLang,
      morpheme,
      examples: Array.isArray(parsed.examples) ? parsed.examples.slice(0, 2) : [],
      engineUsed: `Gemini (${model})`
    };
  }

  /**
   * 模式 C：OpenAI / 相容 API 查詢
   */
  async function lookupWithOpenAI(text, isWord, settings) {
    const apiKey = settings.openaiApiKey.trim();
    const baseUrl = (settings.openaiBaseUrl || 'https://api.openai.com/v1').trim().replace(/\/+$/, '');
    const model = getEffectiveOpenAIModel(settings);

    const headers = { 'Content-Type': 'application/json' };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

    const res = await fetchWithTimeout(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        temperature: 0.2,
        messages: [{ role: 'user', content: buildAiLookupPrompt(text, isWord, settings) }]
      })
    }, 15000);

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`OpenAI API 錯誤 (${res.status})：${errText.slice(0, 140)}`);
    }

    const data = await res.json();
    const raw = data?.choices?.[0]?.message?.content || '{}';
    const parsed = parseAiJson(raw, text);
    const morpheme = isWord
      ? window.KZMorphemeEngine.analyzeWord(text, {
          morphemes: parsed.morphemes,
          phonetic: parsed.phonetic,
          pos: parsed.pos,
          zh: parsed.translation,
          tipHighlight: parsed.tipHighlight,
          tipBody: parsed.tipBody
        })
      : null;

    return {
      text,
      isWord,
      phonetic: morpheme?.phonetic || parsed.phonetic || '',
      pos: morpheme?.pos || parsed.pos || '',
      translation: parsed.translation || text,
      extraPosMeanings: [],
      sourceLang: 'en',
      targetLang: settings.userLang,
      morpheme,
      examples: Array.isArray(parsed.examples) ? parsed.examples.slice(0, 2) : [],
      engineUsed: `OpenAI (${model})`
    };
  }

  /**
   * 批次翻譯文章段落（供「文章閱讀器雙語對照」使用）
   */
  async function translateParagraphs(paragraphs, settings) {
    if (!paragraphs || paragraphs.length === 0) return [];
    if (settings.engine === 'gemini' && settings.geminiApiKey.trim() && Date.now() >= geminiQuotaCooldownUntil) {
      try {
        const model = getEffectiveGeminiModel(settings);
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(settings.geminiApiKey.trim())}`;
        const res = await fetchWithTimeout(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{
              role: 'user',
              parts: [{ text: `請將以下 JSON 字串陣列逐段翻譯為「${getLangLabel(settings.userLang)}」，嚴格回傳等長 JSON 字串陣列：\n${JSON.stringify(paragraphs)}` }]
            }],
            generationConfig: { temperature: 0.2, responseMimeType: 'application/json' }
          })
        }, 20000);
        if (res.ok) {
          const data = await res.json();
          const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || '[]';
          const arr = JSON.parse(raw.replace(/^```(?:json)?|```$/gi, '').trim());
          if (Array.isArray(arr) && arr.length === paragraphs.length) return arr;
        } else if (res.status === 429 || res.status === 403 || res.status === 402) {
          geminiQuotaCooldownUntil = Date.now() + AI_QUOTA_COOLDOWN_MS;
        }
      } catch (_) {}
    }
    return await translateBatchGoogle(paragraphs, settings.userLang, settings);
  }

  // Google Docs 單字卡同步用 Apps Script 範本（與桌面版／Chrome 擴充功能完全一致，並內建 LanguageApp 雲端免費翻譯中繼）
  const GOOGLE_DOCS_GAS_CODE = `var KZ_GAS_VERSION = '2026.12.17-v3';

function doGet() {
  return buildJsonResponse({
    ok: true,
    version: KZ_GAS_VERSION,
    service: 'KZ Translator Google Docs Sync',
    message: 'Web App 運作正常（版本 ' + KZ_GAS_VERSION + '），請於 KZ翻譯 設定頁貼上此網址。'
  });
}

function doPost(e) {
  // 0. 雲端免費翻譯中繼分支（Google 官方 LanguageApp.translate，抗本機 IP 429 且無須鎖定文件）
  try {
    var preRaw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var prePayload = JSON.parse(preRaw);
    if (prePayload && prePayload.action === 'translate') {
      var list = Array.isArray(prePayload.texts) ? prePayload.texts : [String(prePayload.text || '')];
      var src = String(prePayload.sourceLang || '').trim();
      var tgt = String(prePayload.targetLang || 'zh-TW').trim() || 'zh-TW';
      var translations = list.map(function (item) {
        var s = String(item || '').trim();
        return s ? LanguageApp.translate(s, src, tgt) : '';
      });
      return buildJsonResponse({
        ok: true,
        success: true,
        translations: translations
      });
    }
  } catch (trErr) {
    return buildJsonResponse({
      ok: false,
      success: false,
      error: String(trErr)
    });
  }

  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    var rawBody = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var payload = JSON.parse(rawBody);

    var docName = String(payload.docName || payload.subject || '單字卡').trim() || '單字卡';
    var card = payload.card || {};
    var sourceText = String(payload.sourceText || '').trim();
    var savedAt = String(payload.savedAt || Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Taipei', 'yyyy/MM/dd HH:mm'));

    var doc = findOrCreateGoogleDoc(docName);
    var body = doc.getBody();

    var cardTable = body.insertTable(0, [['']]);
    cardTable.setBorderColor('#cbd5e1');
    cardTable.setBorderWidth(1);

    var cell = cardTable.getCell(0, 0);
    cell.setBackgroundColor('#ffffff');
    cell.setPaddingTop(10);
    cell.setPaddingBottom(10);
    cell.setPaddingLeft(12);
    cell.setPaddingRight(12);

    var isWordCard = card.mode === 'word'
      || card.displayMode === 'english_morpheme'
      || (Array.isArray(card.morphemes) && card.morphemes.length > 0)
      || (card.morpheme && Array.isArray(card.morpheme.segments) && card.morpheme.segments.length > 0);

    if (isWordCard) {
      renderWordCardInCell(cell, card, savedAt);
    } else {
      renderSentenceCardInCell(cell, card, sourceText, savedAt);
    }

    var spacer = body.insertParagraph(1, '');
    spacer.setSpacingBefore(0);
    spacer.setSpacingAfter(6);

    doc.saveAndClose();

    return buildJsonResponse({
      ok: true,
      success: true,
      version: KZ_GAS_VERSION,
      docId: doc.getId(),
      docName: doc.getName(),
      docUrl: doc.getUrl(),
      savedAt: savedAt
    });
  } catch (err) {
    return buildJsonResponse({
      ok: false,
      success: false,
      error: (err && err.message) ? err.message : String(err)
    });
  } finally {
    try { lock.releaseLock(); } catch (_) {}
  }
}

function findOrCreateGoogleDoc(docName) {
  var files = DriveApp.getFilesByName(docName);
  while (files.hasNext()) {
    var file = files.next();
    if (!file.isTrashed() && file.getMimeType() === MimeType.GOOGLE_DOCS) {
      return DocumentApp.openById(file.getId());
    }
  }
  return DocumentApp.create(docName);
}

var ROOT_COLOR_PALETTE = ['#069EDF', '#D67208', '#7E3F98', '#0E5A8A'];

/**
 * 計算詞素背景色：優先套用前端傳入之精確色碼；否則字首紅、字尾綠、多字根依序輪替藍／橘／紫／深藍
 */
function getMorphemeColor(type, rootIndex, explicitColor) {
  var custom = String(explicitColor || '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(custom)) return custom;
  var t = String(type || '').toLowerCase().trim();
  if (t === 'prefix' || t === '字首') return '#C8151B';
  if (t === 'suffix' || t === '字尾') return '#2CA637';
  var idx = typeof rootIndex === 'number' && rootIndex >= 0 ? rootIndex : 0;
  return ROOT_COLOR_PALETTE[idx % ROOT_COLOR_PALETTE.length];
}

function normalizeCardMorphemes(card, word) {
  var raw = null;
  if (Array.isArray(card.morphemes) && card.morphemes.length > 0) {
    raw = card.morphemes;
  } else if (card.morpheme && Array.isArray(card.morpheme.segments) && card.morpheme.segments.length > 0) {
    raw = card.morpheme.segments;
  } else {
    raw = [{ type: 'root', label: '字根', part: word, meaning: '核心字幹' }];
  }

  var rootOrder = 0;
  var out = [];
  for (var i = 0; i < raw.length; i++) {
    var item = raw[i] || {};
    var part = String(item.part || item.text || '').trim();
    if (!part) continue;
    var rawType = String(item.type || item.role || 'root').toLowerCase().trim();
    var type = (rawType === 'prefix' || rawType === '字首')
      ? 'prefix'
      : ((rawType === 'suffix' || rawType === '字尾') ? 'suffix' : 'root');
    var label = String(item.label || (type === 'prefix' ? '字首' : (type === 'suffix' ? '字尾' : '字根')));
    var color = type === 'root'
      ? getMorphemeColor(type, rootOrder++, item.color)
      : getMorphemeColor(type, 0, item.color);
    out.push({
      type: type,
      label: label,
      part: part,
      meaning: String(item.meaning || '').trim(),
      color: color
    });
  }
  return out;
}

function appendStyledRun(para, str, style) {
  var s = String(str || '');
  if (!s) return;
  var textEl = para.editAsText ? para.editAsText() : null;
  if (textEl && typeof textEl.getText === 'function' && typeof textEl.appendText === 'function') {
    var start = textEl.getText().length;
    textEl.appendText(s);
    var end = start + s.length - 1;
    if (style.bg !== undefined) textEl.setBackgroundColor(start, end, style.bg);
    if (style.fg) textEl.setForegroundColor(start, end, style.fg);
    if (style.bold !== undefined) textEl.setBold(start, end, style.bold);
    if (style.italic !== undefined) textEl.setItalic(start, end, style.italic);
    if (style.underline !== undefined) textEl.setUnderline(start, end, style.underline);
    if (style.size) textEl.setFontSize(start, end, style.size);
    return;
  }
  var run = para.appendText(s);
  if (style.bg !== undefined) run.setBackgroundColor(style.bg);
  if (style.fg) run.setForegroundColor(style.fg);
  if (style.bold !== undefined) run.setBold(style.bold);
  if (style.italic !== undefined) run.setItalic(style.italic);
  if (style.underline !== undefined) run.setUnderline(style.underline);
  if (style.size) run.setFontSize(style.size);
}

function findExampleHighlightRanges(sentence, targetWord) {
  var clean = String(targetWord || '').replace(/[^a-zA-Z-]/g, '');
  if (clean.length < 2 || !sentence) return [];
  var lower = clean.toLowerCase();
  var candidates = [clean];
  if (lower.slice(-3) === 'ies' && lower.length >= 5) {
    candidates.push(lower.slice(0, -3) + 'y');
  } else if (lower.slice(-1) === 'y' && lower.length >= 4 && !/[aeiou]y$/.test(lower)) {
    candidates.push(lower.slice(0, -1) + 'ies');
    candidates.push(lower.slice(0, -1) + 'ied');
  } else if (lower.slice(-2) === 'es' && lower.length >= 5) {
    candidates.push(lower.slice(0, -2));
  } else if (lower.slice(-1) === 's' && lower.length >= 4 && lower.slice(-2) !== 'ss') {
    candidates.push(lower.slice(0, -1));
  } else if (lower.slice(-2) === 'ed' && lower.length >= 5) {
    candidates.push(lower.slice(0, -2));
  } else if (lower.slice(-3) === 'ing' && lower.length >= 6) {
    candidates.push(lower.slice(0, -3));
  }
  candidates.sort(function (a, b) { return b.length - a.length; });
  var re = new RegExp('\\\\b(?:' + candidates.join('|') + ')[a-zA-Z]*\\\\b', 'gi');
  var ranges = [];
  var m;
  while ((m = re.exec(sentence)) !== null) {
    if (m[0].length > 0) {
      ranges.push({ start: m.index, endInclusive: m.index + m[0].length - 1 });
    }
  }
  return ranges;
}

function appendHighlightedExampleSentence(para, prefix, sentence, targetWord) {
  var normalStyle = { bg: null, fg: '#0f172a', bold: false, italic: false, underline: false, size: 10 };
  var highlightStyle = { bg: null, fg: '#069EDF', bold: true, italic: false, underline: true, size: 10 };
  var ranges = findExampleHighlightRanges(sentence, targetWord);
  if (ranges.length === 0) {
    appendStyledRun(para, prefix + sentence, normalStyle);
    return;
  }
  appendStyledRun(para, prefix, normalStyle);
  var cursor = 0;
  for (var r = 0; r < ranges.length; r++) {
    var start = ranges[r].start;
    var endExcl = ranges[r].endInclusive + 1;
    if (start > cursor) {
      appendStyledRun(para, sentence.slice(cursor, start), normalStyle);
    }
    appendStyledRun(para, sentence.slice(start, endExcl), highlightStyle);
    cursor = endExcl;
  }
  if (cursor < sentence.length) {
    appendStyledRun(para, sentence.slice(cursor), normalStyle);
  }
}

function renderWordCardInCell(cell, card, savedAt) {
  var word = String(card.word || '').trim();
  var phonetic = String(card.phonetic || '').trim();
  var pos = String(card.pos || '').trim();
  var meaning = String(card.meaning || card.translation || '').trim();
  var memoryTip = String(card.memoryTip || '').trim();
  var morphemes = normalizeCardMorphemes(card, word);

  var headPara = cell.getChild(0).asParagraph();
  headPara.setSpacingBefore(0);
  headPara.setSpacingAfter(4);

  for (var i = 0; i < morphemes.length; i++) {
    var m = morphemes[i];
    appendStyledRun(headPara, ' ' + m.part + ' ', { bg: m.color, fg: '#ffffff', bold: true, italic: false, size: 13 });
  }

  if (phonetic) {
    appendStyledRun(headPara, '  ' + phonetic, { bg: null, fg: '#475569', bold: false, italic: false, size: 11 });
  }
  if (pos) {
    appendStyledRun(headPara, ' ' + pos, { bg: null, fg: '#64748b', bold: false, italic: true, size: 11 });
  }
  if (meaning) {
    appendStyledRun(headPara, '  ' + meaning, { bg: null, fg: '#0f172a', bold: true, italic: false, size: 11.5 });
  }

  var tipHl = card.tipHighlight || (card.morpheme && card.morpheme.tipHighlight) || null;
  var tipHlText = tipHl && tipHl.text ? String(tipHl.text).trim() : '';
  var tipBodyOnly = card.tipBody ? String(card.tipBody) : (card.morpheme && card.morpheme.tipBody ? String(card.morpheme.tipBody) : '');

  if (memoryTip || tipBodyOnly) {
    var tipPara = cell.appendParagraph('');
    tipPara.setSpacingBefore(2);
    tipPara.setSpacingAfter(4);
    appendStyledRun(tipPara, ' 記憶技巧 ', { bg: '#A59789', fg: '#ffffff', bold: true, italic: false, size: 9 });

    if (tipHlText && tipBodyOnly) {
      var hlColor = tipHl && tipHl.color ? String(tipHl.color) : '';
      if (!/^#[0-9a-fA-F]{6}$/.test(hlColor)) {
        var normHl = tipHlText.replace(/^-+|-+$/g, '').trim().toLowerCase();
        for (var h = 0; h < morphemes.length; h++) {
          if (morphemes[h].part.toLowerCase() === normHl) {
            hlColor = morphemes[h].color;
            break;
          }
        }
      }
      appendStyledRun(tipPara, '  ' + tipHlText, { bg: null, fg: /^#[0-9a-fA-F]{6}$/.test(hlColor) ? hlColor : '#0f172a', bold: true, italic: false, size: 10 });
      appendStyledRun(tipPara, tipBodyOnly, { bg: null, fg: '#334155', bold: false, italic: false, size: 10 });
    } else {
      appendStyledRun(tipPara, '  ' + (memoryTip || tipBodyOnly), { bg: null, fg: '#334155', bold: false, italic: false, size: 10 });
    }
  }

  var morphPara = cell.appendParagraph('');
  morphPara.setSpacingBefore(2);
  morphPara.setSpacingAfter(6);
  for (var j = 0; j < morphemes.length; j++) {
    var item = morphemes[j];
    appendStyledRun(morphPara, ' ' + item.label + ' ', { bg: item.color, fg: '#ffffff', bold: true, italic: false, size: 9 });
    appendStyledRun(morphPara, ' ' + item.part + ' ', { bg: null, fg: '#0f172a', bold: true, italic: false, size: 10 });
    appendStyledRun(morphPara, item.meaning + (j < morphemes.length - 1 ? '    ' : ''), { bg: null, fg: '#475569', bold: false, italic: false, size: 9.5 });
  }

  var examples = Array.isArray(card.examples) ? card.examples.slice(0, 2) : [];
  if (examples.length > 0) {
    var targetWordForEx = word;
    if (!targetWordForEx) {
      var joined = '';
      for (var mIdx = 0; mIdx < morphemes.length; mIdx++) joined += morphemes[mIdx].part;
      targetWordForEx = joined;
    }
    var exHeader = cell.appendParagraph('實用例句');
    exHeader.setSpacingBefore(3);
    exHeader.setSpacingAfter(2);
    exHeader.editAsText().setForegroundColor('#64748b').setBold(true).setFontSize(9);

    for (var k = 0; k < examples.length; k++) {
      var ex = examples[k] || {};
      if (ex.en) {
        var prefix = (k + 1) + '. ';
        var enClean = String(ex.en).trim();
        var enPara = cell.appendParagraph('');
        enPara.setSpacingBefore(1);
        enPara.setSpacingAfter(1);
        appendHighlightedExampleSentence(enPara, prefix, enClean, targetWordForEx);
      }
      if (ex.zh) {
        var zhPara = cell.appendParagraph('    ' + String(ex.zh).trim());
        zhPara.setSpacingBefore(0);
        zhPara.setSpacingAfter(3);
        zhPara.editAsText().setForegroundColor('#475569').setBold(false).setFontSize(9.5);
      }
    }
  }

  var foot = cell.appendParagraph('儲存時間：' + savedAt);
  foot.setAlignment(DocumentApp.HorizontalAlignment.RIGHT);
  foot.setSpacingBefore(2);
  foot.setSpacingAfter(0);
  foot.editAsText().setForegroundColor('#94a3b8').setFontSize(8.5);
}

function renderSentenceCardInCell(cell, card, sourceText, savedAt) {
  var firstPara = cell.getChild(0).asParagraph();
  firstPara.setSpacingBefore(0);

  var translation = String(card.translation || '').trim() || '（無翻譯內容）';
  if (sourceText) {
    firstPara.setSpacingAfter(4);
    var srcLabel = firstPara.appendText('原文：');
    srcLabel.setForegroundColor('#64748b').setBold(true).setFontSize(9.5);
    var srcBody = firstPara.appendText(sourceText);
    srcBody.setForegroundColor('#475569').setBold(false).setFontSize(9.5);

    var transPara = cell.appendParagraph(translation);
    transPara.setSpacingBefore(2);
    transPara.setSpacingAfter(4);
    transPara.editAsText().setForegroundColor('#0f172a').setBold(false).setFontSize(11);
  } else {
    firstPara.setSpacingAfter(4);
    var onlyTrans = firstPara.appendText(translation);
    onlyTrans.setForegroundColor('#0f172a').setBold(false).setFontSize(11);
  }

  var foot = cell.appendParagraph('儲存時間：' + savedAt);
  foot.setAlignment(DocumentApp.HorizontalAlignment.RIGHT);
  foot.setSpacingBefore(2);
  foot.setSpacingAfter(0);
  foot.editAsText().setForegroundColor('#94a3b8').setFontSize(8.5);
}

function buildJsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}`;

  /**
   * 同步單字卡至 Google Docs（與 Smart Screen OCR / 桌面版共用標準單字卡格式：mode / morphemes / memoryTip / examples / sourceText / savedAt）
   */
  async function syncCardToGoogleDocs(card, settings) {
    const url = String(settings.googleDocsWebAppUrl || settings.gmailWebAppUrl || '').trim();
    const docName = String(settings.googleDocName || '單字卡').trim() || '單字卡';
    if (!url.startsWith('https://script.google.com/macros/s/')) {
      throw new Error('請先於設定中填寫有效的 Google Apps Script Web App URL');
    }
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const savedAt = `${now.getFullYear()}/${pad(now.getMonth() + 1)}/${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
    const word = String(card?.text || card?.word || '').trim();
    const translation = String(card?.translation || card?.meaning || '').trim();
    const examples = Array.isArray(card?.examples)
      ? card.examples.filter((ex) => ex && (ex.en || ex.zh)).slice(0, 2)
      : [];
    const rawSegments = Array.isArray(card?.morpheme?.segments) && card.morpheme.segments.length > 0
      ? card.morpheme.segments
      : null;
    const rootPalette = ['#069EDF', '#D67208', '#7E3F98', '#0E5A8A'];
    let rootOrder = 0;
    const rawMorphList = Array.isArray(card?.morphemes) && card.morphemes.length > 0
      ? card.morphemes
      : (rawSegments || (word ? [{ role: 'root', label: '字根', text: word, meaning: '核心字幹' }] : []));
    const morphemes = rawMorphList.map((s) => {
      const rawRole = String(s?.type || s?.role || 'root').toLowerCase().trim();
      const type = rawRole === 'prefix' || rawRole === '字首' ? 'prefix' : (rawRole === 'suffix' || rawRole === '字尾' ? 'suffix' : 'root');
      const customColor = String(s?.color || '').trim();
      const color = /^#[0-9a-fA-F]{6}$/.test(customColor)
        ? customColor
        : (type === 'prefix' ? '#C8151B' : (type === 'suffix' ? '#2CA637' : rootPalette[(rootOrder++) % rootPalette.length]));
      return {
        type,
        label: String(s?.label || (type === 'prefix' ? '字首' : type === 'suffix' ? '字尾' : '字根')).trim(),
        part: String(s?.part || s?.text || '').trim(),
        meaning: String(s?.meaning || '核心字幹').trim(),
        color
      };
    }).filter((m) => Boolean(m.part));
    const tipHighlightText = card?.morpheme?.tipHighlight?.text ? String(card.morpheme.tipHighlight.text).trim() : '';
    const tipHighlightRole = card?.morpheme?.tipHighlight?.role ? String(card.morpheme.tipHighlight.role).trim() : 'root';
    const tipBody = card?.morpheme?.tipBody ? String(card.morpheme.tipBody) : '';
    const memoryTip = String(card?.memoryTip || `${tipHighlightText}${tipBody}`).trim();
    let tipHighlightColor = '';
    if (tipHighlightText) {
      const normTip = tipHighlightText.replace(/^-+|-+$/g, '').trim().toLowerCase();
      const matchedMorph = morphemes.find((m) => m.part.toLowerCase() === normTip);
      tipHighlightColor = matchedMorph
        ? matchedMorph.color
        : (tipHighlightRole === 'prefix' ? '#C8151B' : (tipHighlightRole === 'suffix' ? '#2CA637' : '#069EDF'));
    }
    const isWordMode = card?.mode === 'word'
      || card?.displayMode === 'english_morpheme'
      || Boolean(rawSegments)
      || (Boolean(word) && word.length <= 48 && !/[\r\n。！？!?]/.test(word) && (Boolean(card?.phonetic) || examples.length > 0));

    const res = await fetchWithTimeout(url, {
      method: 'POST',
      redirect: 'follow',
      credentials: 'omit',
      body: JSON.stringify({
        docName,
        sourceText: word,
        savedAt,
        card: isWordMode
          ? {
              mode: 'word',
              word,
              phonetic: String(card?.phonetic || '').trim(),
              pos: String(card?.pos || '').trim(),
              meaning: translation,
              translation,
              memoryTip,
              tipHighlight: tipHighlightText ? { text: tipHighlightText, role: tipHighlightRole, color: tipHighlightColor } : null,
              tipBody,
              morphemes,
              examples
            }
          : {
              mode: 'sentence',
              word,
              translation,
              examples
            }
      })
    }, 30000);

    const raw = await res.text();
    let data = null;
    try { data = JSON.parse(raw); } catch (_) {}
    // 相容不同版本 Apps Script 回傳格式（{ success: true } 或 { ok: true } 皆視為成功）
    if (!data || !(data.success || data.ok)) {
      throw new Error(data?.error || 'Google Docs 同步失敗，請檢查 Apps Script 部署權限');
    }
    return { ...data, success: true, ok: true, docName: data.docName || docName };
  }

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  window.KZTranslatorService = {
    USER_LANGUAGES,
    LEARNING_LANGUAGES,
    GEMINI_MODELS,
    OPENAI_MODELS,
    DEFAULT_SETTINGS,
    loadSettings,
    saveSettings,
    loadWordbook,
    saveWordbook,
    getEffectiveGeminiModel,
    getEffectiveOpenAIModel,
    lookupText,
    translateParagraphs,
    GOOGLE_DOCS_GAS_CODE,
    syncCardToGoogleDocs,
    syncCardToGmailDraft: syncCardToGoogleDocs,
    escapeHtml
  };
})();
