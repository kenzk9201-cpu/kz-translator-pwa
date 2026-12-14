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
   * 單筆 Google 免費翻譯請求
   */
  async function fetchGoogleTranslate(text, targetLang, sourceLang = 'auto') {
    const tl = toGoogleLangCode(targetLang);
    const sl = sourceLang === 'auto' ? 'auto' : toGoogleLangCode(sourceLang);
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&dt=t&dt=bd&dt=ex&dt=rm&q=${encodeURIComponent(text)}`;
    const res = await fetchWithTimeout(url, {}, 5000);
    if (!res.ok) throw new Error(`Google 翻譯連線失敗 (${res.status})`);
    return await res.json();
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
    const cacheKey = `${settings.engine}:${settings.userLang}:${settings.learningLang}:${cleanWord.toLowerCase()}`;
    if (lookupCache.has(cacheKey)) {
      return lookupCache.get(cacheKey);
    }

    let result = null;
    if (settings.engine === 'gemini' && settings.geminiApiKey.trim()) {
      result = await lookupWithGemini(cleanWord, isWord, settings);
    } else if (settings.engine === 'openai' && (settings.openaiApiKey.trim() || !settings.openaiBaseUrl.includes('api.openai.com'))) {
      result = await lookupWithOpenAI(cleanWord, isWord, settings);
    } else {
      result = await lookupWithGoogleFree(cleanWord, isWord, settings);
    }

    lookupCache.set(cacheKey, result);
    return result;
  }

  /**
   * 模式 A：Google 免費端點 + Free Dictionary API + 本機詞素引擎
   */
  async function lookupWithGoogleFree(text, isWord, settings) {
    const curated = isWord ? window.KZMorphemeEngine.CURATED_LEXICON[text.toLowerCase()] : null;
    let translation = curated?.zh || '';
    let pos = curated?.pos || '';
    let phonetic = curated?.phonetic || '';
    const extraPosMeanings = [];
    const sourceExamples = [];
    let detectedLang = isWord ? 'en' : 'auto';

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
      // 離線或網路異常時，若命中本機精選詞典仍可離線完整顯示
      if (!curated) {
        if (!isWord) throw err;
        translation = '（離線模式：已套用本機字首字根字尾拆解）';
      }
    }

    // 查詢 Free Dictionary API 補齊音標、詞性與真實英文例句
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
      const translatedExamples = await translateBatchGoogle(sourceExamples.slice(0, 2), settings.userLang);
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
      engineUsed: 'Google 免費端點'
    };
  }

  /**
   * 批次 Google 翻譯（供文章段落雙語對照與例句翻譯使用）
   */
  async function translateBatchGoogle(texts, targetLang) {
    if (!texts || texts.length === 0) return [];
    const delimiter = '\n\n||||\n\n';
    try {
      if (texts.length === 1) {
        const d = await fetchGoogleTranslate(texts[0], targetLang);
        return [Array.isArray(d?.[0]) ? d[0].map((s) => s?.[0] || '').join('').trim() : ''];
      }
      const d = await fetchGoogleTranslate(texts.join(delimiter), targetLang);
      const merged = Array.isArray(d?.[0]) ? d[0].map((s) => s?.[0] || '').join('') : '';
      const parts = merged.split(/\s*\|{3,4}\s*/);
      if (parts.length === texts.length) {
        return parts.map((p) => p.trim());
      }
    } catch (_) {}

    const out = [];
    for (const t of texts) {
      try {
        const d = await fetchGoogleTranslate(t, targetLang);
        out.push(Array.isArray(d?.[0]) ? d[0].map((s) => s?.[0] || '').join('').trim() : '');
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
    if (settings.engine === 'gemini' && settings.geminiApiKey.trim()) {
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
        try {
          const arr = JSON.parse(raw.replace(/^```(?:json)?|```$/gi, '').trim());
          if (Array.isArray(arr) && arr.length === paragraphs.length) return arr;
        } catch (_) {}
      }
    }
    return await translateBatchGoogle(paragraphs, settings.userLang);
  }

  // Google Docs 單字卡同步用 Apps Script 範本（與桌面版／Chrome 擴充功能完全一致）
  const GOOGLE_DOCS_GAS_CODE = `function doPost(e) {
  var lock = LockService.getUserLock();
  lock.waitLock(20000);
  try {
    var payload = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var docName = String(payload.docName || payload.subject || '單字卡').trim() || '單字卡';
    var card = payload.card || {};
    var props = PropertiesService.getUserProperties();
    var docIdKey = 'KZ_GDOC_ID_' + docName;
    var countKey = 'KZ_GDOC_COUNT_' + docName;
    var doc = null;
    var createdNew = false;
    var cachedId = props.getProperty(docIdKey);
    if (cachedId) {
      try {
        var cachedFile = DriveApp.getFileById(cachedId);
        if (cachedFile && !cachedFile.isTrashed() && String(cachedFile.getName()).trim() === docName) {
          doc = DocumentApp.openById(cachedId);
        }
      } catch (_) { doc = null; }
    }
    if (!doc) {
      var files = DriveApp.getFilesByName(docName);
      while (files.hasNext()) {
        var f = files.next();
        if (!f.isTrashed() && f.getMimeType() === MimeType.GOOGLE_DOCS) {
          doc = DocumentApp.openById(f.getId());
          break;
        }
      }
    }
    if (!doc) {
      doc = DocumentApp.create(docName);
      createdNew = true;
    }
    props.setProperty(docIdKey, doc.getId());
    var body = doc.getBody();
    var prevCount = createdNew ? 0 : (parseInt(props.getProperty(countKey) || '0', 10) || 0);
    var totalCount = prevCount + 1;
    props.setProperty(countKey, String(totalCount));
    var HEADER_MARKER = 'KZ翻譯 - 單字卡收藏';
    var firstText = body.getNumChildren() > 0 && body.getChild(0).getType() === DocumentApp.ElementType.PARAGRAPH
      ? body.getChild(0).asParagraph().getText() : '';
    if (firstText.indexOf(HEADER_MARKER) !== 0) {
      var titlePara = body.insertParagraph(0, HEADER_MARKER + '（' + docName + '）');
      titlePara.setHeading(DocumentApp.ParagraphHeading.HEADING1);
      titlePara.setSpacingAfter(4);
      titlePara.editAsText().setForegroundColor('#1E293B');
      var subPara = body.insertParagraph(1, '累計收藏 ' + totalCount + ' 張單字卡 · 最新單字顯示於最上方');
      subPara.setSpacingAfter(10);
      var sTxt = subPara.editAsText();
      sTxt.setFontSize(9.5);
      sTxt.setForegroundColor('#64748B');
    } else if (body.getNumChildren() > 1 && body.getChild(1).getType() === DocumentApp.ElementType.PARAGRAPH) {
      var existingSub = body.getChild(1).asParagraph();
      existingSub.setText('累計收藏 ' + totalCount + ' 張單字卡 · 最新單字顯示於最上方');
      var esTxt = existingSub.editAsText();
      esTxt.setFontSize(9.5);
      esTxt.setForegroundColor('#64748B');
    }
    var insertIdx = Math.min(2, body.getNumChildren());
    var spacer = body.insertParagraph(insertIdx, '');
    spacer.setSpacingBefore(0);
    spacer.setSpacingAfter(6);
    spacer.editAsText().setFontSize(4);
    var table = body.insertTable(insertIdx, [['']]);
    table.setBorderColor('#D6D3CD');
    table.setBorderWidth(1);
    var cell = table.getCell(0, 0);
    cell.setBackgroundColor('#FFFFFF');
    cell.setPaddingTop(8);
    cell.setPaddingBottom(8);
    cell.setPaddingLeft(12);
    cell.setPaddingRight(12);
    var headPara = cell.getChild(0).asParagraph();
    headPara.setSpacingBefore(0);
    headPara.setSpacingAfter(4);
    var rootPalette = ['#069EDF', '#D67208', '#7E3F98', '#0E5A8A'];
    var rootOrder = 0;
    var segments = (card.displayMode === 'english_morpheme' && card.morpheme && Array.isArray(card.morpheme.segments) && card.morpheme.segments.length > 0)
      ? card.morpheme.segments : null;
    if (segments) {
      for (var sIdx = 0; sIdx < segments.length; sIdx++) {
        var seg = segments[sIdx];
        var segText = String(seg.text || '');
        if (!segText) continue;
        var bg = seg.role === 'prefix' ? '#C8151B' : (seg.role === 'suffix' ? '#2CA637' : rootPalette[(rootOrder++) % rootPalette.length]);
        var tSeg = headPara.appendText(' ' + segText + ' ');
        tSeg.setBold(true);
        tSeg.setFontSize(12.5);
        tSeg.setForegroundColor('#FFFFFF');
        tSeg.setBackgroundColor(bg);
      }
    } else {
      var tWord = headPara.appendText(String(card.word || ''));
      tWord.setBold(true);
      tWord.setFontSize(13);
      tWord.setForegroundColor('#0F172A');
      tWord.setBackgroundColor(null);
    }
    if (card.phonetic) {
      var tPh = headPara.appendText('  ' + String(card.phonetic));
      tPh.setBold(false); tPh.setFontSize(10); tPh.setForegroundColor('#475569'); tPh.setBackgroundColor(null);
    }
    if (card.pos) {
      var tPos = headPara.appendText('  ' + String(card.pos));
      tPos.setBold(false); tPos.setItalic(true); tPos.setFontSize(10); tPos.setForegroundColor('#64748B'); tPos.setBackgroundColor(null);
    }
    if (card.translation) {
      var tTr = headPara.appendText('   ' + String(card.translation));
      tTr.setBold(true); tTr.setItalic(false); tTr.setFontSize(11); tTr.setForegroundColor('#0F172A'); tTr.setBackgroundColor(null);
    }
    if (card.morpheme && card.morpheme.tipBody) {
      var tipPara = cell.appendParagraph('');
      tipPara.setSpacingBefore(2); tipPara.setSpacingAfter(4);
      var tBadge = tipPara.appendText(' 記憶技巧 ');
      tBadge.setBold(true); tBadge.setFontSize(9); tBadge.setForegroundColor('#FFFFFF'); tBadge.setBackgroundColor('#A59789');
      var tipHighlight = card.morpheme.tipHighlight && card.morpheme.tipHighlight.text ? String(card.morpheme.tipHighlight.text) : '';
      if (tipHighlight) {
        var tHl = tipPara.appendText('  ' + tipHighlight);
        tHl.setBold(true); tHl.setFontSize(10); tHl.setForegroundColor('#0F172A'); tHl.setBackgroundColor(null);
      }
      var tBody = tipPara.appendText((tipHighlight ? '' : '  ') + String(card.morpheme.tipBody));
      tBody.setBold(false); tBody.setFontSize(10); tBody.setForegroundColor('#334155'); tBody.setBackgroundColor(null);
    }
    var examples = Array.isArray(card.examples) ? card.examples : [];
    for (var i = 0; i < examples.length; i++) {
      var ex = examples[i] || {};
      if (!ex.en && !ex.zh) continue;
      var exPara = cell.appendParagraph('');
      exPara.setSpacingBefore(2); exPara.setSpacingAfter(2);
      if (ex.en) {
        var tEn = exPara.appendText((i + 1) + '. ' + String(ex.en));
        tEn.setFontSize(10); tEn.setForegroundColor('#0F172A'); tEn.setBackgroundColor(null);
      }
      if (ex.zh) {
        var tZh = exPara.appendText((ex.en ? '\\n    ' : '') + String(ex.zh));
        tZh.setFontSize(9.5); tZh.setForegroundColor('#64748B'); tZh.setBackgroundColor(null);
      }
    }
    var savedAt = String(card.savedAt || Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy/MM/dd HH:mm:ss'));
    var timePara = cell.appendParagraph(savedAt);
    timePara.setSpacingBefore(3); timePara.setSpacingAfter(0);
    var tTime = timePara.editAsText();
    tTime.setFontSize(8.5); tTime.setForegroundColor('#94A3B8');
    doc.saveAndClose();
    return ContentService.createTextOutput(JSON.stringify({
      success: true, status: createdNew ? 'created' : 'appended', docName: docName, docId: doc.getId(), docUrl: doc.getUrl(), totalCount: totalCount
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ success: false, error: String(err) })).setMimeType(ContentService.MimeType.JSON);
  } finally {
    lock.releaseLock();
  }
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
    const morphemes = Array.isArray(card?.morphemes) && card.morphemes.length > 0
      ? card.morphemes
      : (rawSegments
          ? rawSegments.map((s) => ({
              type: s.role === 'prefix' ? 'prefix' : s.role === 'suffix' ? 'suffix' : 'root',
              label: s.role === 'prefix' ? '字首' : s.role === 'suffix' ? '字尾' : '字根',
              part: String(s.text || '').trim(),
              meaning: String(s.meaning || '核心字幹').trim()
            }))
          : (word ? [{ type: 'root', label: '字根', part: word, meaning: '核心字幹' }] : []));
    const tipHighlight = card?.morpheme?.tipHighlight?.text ? String(card.morpheme.tipHighlight.text) : '';
    const tipBody = card?.morpheme?.tipBody ? String(card.morpheme.tipBody) : '';
    const memoryTip = String(card?.memoryTip || `${tipHighlight}${tipBody}`).trim();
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
