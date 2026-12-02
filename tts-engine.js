/**
 * tts-engine.js - KZ翻譯 PWA 語音發音引擎
 * 嚴格遵守規範：僅使用瀏覽器／系統內建 Google 地端自然語音 (window.speechSynthesis + Google + localService)，
 * 絕不呼叫雲端或非官方機械式 TTS MP3 網址。
 */

(() => {
  let cachedVoices = [];
  let onVoicesUpdatedCallbacks = [];

  /**
   * 判斷是否為應排除之舊版機械語音
   */
  function isMechanicalVoice(voice) {
    const name = String(voice?.name || '').toLowerCase();
    return (
      name.includes('microsoft david') ||
      name.includes('microsoft zira') ||
      name.includes('microsoft mark') ||
      name.includes('espeak')
    );
  }

  /**
   * 計算語音品質權重：
   * 1. Google + localService 地端語音最高分（第一順位預設選中）
   * 2. 其他 Google 內建語音次之
   * 3. Natural / Neural / Enhanced 高品質語音
   * 4. 舊版機械音大幅扣分排至末尾
   */
  function scoreVoice(voice, targetLang = 'en-US') {
    const name = String(voice?.name || '').toLowerCase();
    const uri = String(voice?.voiceURI || '').toLowerCase();
    const vLang = String(voice?.lang || '').replace('_', '-').toLowerCase();
    const tFull = String(targetLang || 'en-US').replace('_', '-').toLowerCase();
    const tPrefix = tFull.split('-')[0];

    let score = 0;

    // 語言匹配分數
    if (vLang === tFull) {
      score += 500;
    } else if (vLang.startsWith(tPrefix)) {
      score += 280;
    } else {
      score -= 1000;
    }

    const isGoogle = name.includes('google') || uri.includes('google') || uri.includes('com.google.android.tts');
    const isLocal = Boolean(voice?.localService);

    // 強制將 Google + localService 地端語音排第一順位
    if (isGoogle && isLocal) {
      score += 2000;
    } else if (isGoogle) {
      score += 1300;
    } else if (isLocal) {
      score += 300;
    }

    if (name.includes('natural') || name.includes('neural') || name.includes('enhanced') || name.includes('premium')) {
      score += 450;
    }

    if (isMechanicalVoice(voice)) {
      score -= 1200;
    }

    return score;
  }

  /**
   * 載入並快取瀏覽器所有語音清單
   */
  function refreshVoices() {
    if (!('speechSynthesis' in window)) return [];
    const list = window.speechSynthesis.getVoices() || [];
    if (list.length > 0) {
      cachedVoices = list;
      onVoicesUpdatedCallbacks.forEach((cb) => {
        try { cb(cachedVoices); } catch (_) {}
      });
    }
    return cachedVoices;
  }

  /**
   * 初始化語音事件監聽
   */
  function init(callback) {
    if (typeof callback === 'function') {
      onVoicesUpdatedCallbacks.push(callback);
    }
    if (!('speechSynthesis' in window)) return;
    refreshVoices();
    window.speechSynthesis.onvoiceschanged = () => {
      refreshVoices();
    };
  }

  /**
   * 取得依品質排序後的語音清單（符合目標語言之 Google 地端語音排最前）
   */
  function getSortedVoices(targetLang = 'en-US') {
    const all = cachedVoices.length > 0 ? cachedVoices : refreshVoices();
    return [...all]
      .filter((v) => !isMechanicalVoice(v) || all.length <= 2)
      .sort((a, b) => scoreVoice(b, targetLang) - scoreVoice(a, targetLang));
  }

  /**
   * 偵測文字最適合的語系代碼（供多語言朗讀與口音對應）
   */
  function detectSpeechLang(text, preferredLang = 'en-US') {
    const s = String(text || '');
    if (/[\u3040-\u30ff]/.test(s)) return 'ja-JP';
    if (/[\uac00-\ud7af]/.test(s)) return 'ko-KR';
    if (/[\u4e00-\u9fff]/.test(s)) return 'zh-TW';
    return preferredLang || 'en-US';
  }

  /**
   * 挑選指定語言的最佳 Google 地端語音
   */
  function pickBestVoice(targetLang = 'en-US', selectedVoiceURI = '') {
    const all = cachedVoices.length > 0 ? cachedVoices : refreshVoices();
    if (all.length === 0) return null;

    const tPrefix = String(targetLang || 'en-US').replace('_', '-').toLowerCase().split('-')[0];
    if (selectedVoiceURI) {
      const explicit = all.find((v) => v.voiceURI === selectedVoiceURI || v.name === selectedVoiceURI);
      if (explicit) {
        const ePrefix = String(explicit.lang || '').replace('_', '-').toLowerCase().split('-')[0];
        if (ePrefix === tPrefix) return explicit;
      }
    }

    const sorted = getSortedVoices(targetLang);
    return sorted[0] || all[0];
  }

  /**
   * 停止目前播放中的語音
   */
  function stop() {
    if ('speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch (_) {}
    }
  }

  /**
   * 使用 Google 地端語音朗讀指定文字
   * @param {string} text 朗讀內容
   * @param {object} options { lang, rate, isSlow, selectedVoiceURI }
   * @returns {Promise<{ok: boolean, voiceName?: string, lang?: string, error?: string}>}
   */
  function speak(text, options = {}) {
    return new Promise((resolve) => {
      const clean = String(text || '').trim();
      if (!clean) {
        resolve({ ok: false, error: '無朗讀內容' });
        return;
      }
      if (!('speechSynthesis' in window)) {
        resolve({ ok: false, error: '此瀏覽器不支援 Web Speech 地端語音引擎' });
        return;
      }

      stop();

      const lang = detectSpeechLang(clean, options.lang || 'en-US');
      const voice = pickBestVoice(lang, options.selectedVoiceURI || '');
      const baseRate = Number(options.rate || 0.95);
      const finalRate = options.isSlow ? Math.max(0.55, Math.min(0.72, baseRate * 0.72)) : baseRate;

      const utter = new SpeechSynthesisUtterance(clean);
      utter.lang = voice?.lang || lang;
      utter.rate = finalRate;
      if (voice) {
        utter.voice = voice;
      }

      let done = false;
      const finish = (res) => {
        if (!done) {
          done = true;
          resolve(res);
        }
      };

      utter.onend = () => finish({ ok: true, voiceName: voice?.name || '系統預設語音', lang: utter.lang });
      utter.onerror = (e) => finish({ ok: false, error: e?.error || '語音播放中斷', voiceName: voice?.name || '' });

      window.speechSynthesis.speak(utter);
      // 防止部分瀏覽器未觸發 onend 造成 Promise 懸掛
      setTimeout(() => finish({ ok: true, voiceName: voice?.name || '系統預設語音', lang: utter.lang }), Math.max(5000, clean.length * 180));
    });
  }

  /**
   * 依序使用多種英文口音朗讀同一文字（例如先美式 en-US 再英式 en-GB）
   */
  async function speakMultiAccent(text, accents = ['en-US'], options = {}) {
    const list = Array.isArray(accents) && accents.length > 0 ? accents : ['en-US'];
    let lastResult = { ok: false };
    for (const accent of list) {
      lastResult = await speak(text, { ...options, lang: accent, selectedVoiceURI: '' });
    }
    return lastResult;
  }

  window.KZTtsEngine = {
    init,
    refreshVoices,
    getSortedVoices,
    pickBestVoice,
    speak,
    speakMultiAccent,
    stop
  };
})();
