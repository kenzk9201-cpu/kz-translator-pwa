/**
 * app.js - KZ翻譯 PWA 主控制器
 * 負責介面切換、字首(紅)/字根(藍)/字尾(綠)單字卡渲染、文章點擊與框選翻譯、
 * 單字本管理、設定抽屜與 PWA Service Worker 註冊。
 */

(() => {
  const Svc = window.KZTranslatorService;
  const Morph = window.KZMorphemeEngine;
  const Tts = window.KZTtsEngine;

  let settings = Svc.loadSettings();
  let wordbook = Svc.loadWordbook();
  let deferredInstallPrompt = null;
  let currentReaderParagraphs = [];
  let isReaderBilingualOn = false;
  let activeFloatText = '';
  let toastTimer = null;

  const SAMPLE_ARTICLE = [
    'Modern international transportation has made incredible progress over the past century. What once seemed impossible is now predictable and accessible to everyday travelers.',
    'However, we cannot remain indifferent to environmental challenges. Building a sustainable and respectful society requires responsible leadership, clear communication, and independent thinking.'
  ].join('\n\n');

  // DOM 參照集中管理
  const el = {
    navTabs: document.querySelectorAll('.nav-tab'),
    tabPanels: document.querySelectorAll('.tab-panel'),
    wordbookCount: document.getElementById('wordbookCount'),
    activeEngineBadge: document.getElementById('activeEngineBadge'),
    installPwaBtn: document.getElementById('installPwaBtn'),
    lookupInput: document.getElementById('lookupInput'),
    pasteLookupBtn: document.getElementById('pasteLookupBtn'),
    runLookupBtn: document.getElementById('runLookupBtn'),
    sampleChipsWrap: document.getElementById('sampleChipsWrap'),
    lookupResultContainer: document.getElementById('lookupResultContainer'),
    inlineWordCardContainer: document.getElementById('inlineWordCardContainer'),
    readerInput: document.getElementById('readerInput'),
    renderReaderBtn: document.getElementById('renderReaderBtn'),
    toggleBilingualBtn: document.getElementById('toggleBilingualBtn'),
    loadSampleArticleBtn: document.getElementById('loadSampleArticleBtn'),
    importTextFileInput: document.getElementById('importTextFileInput'),
    toggleEditorBtn: document.getElementById('toggleEditorBtn'),
    readerCanvas: document.getElementById('readerCanvas'),
    readerCardContainer: document.getElementById('readerCardContainer'),
    wordbookSearch: document.getElementById('wordbookSearch'),
    wordbookContainer: document.getElementById('wordbookContainer'),
    exportCsvBtn: document.getElementById('exportCsvBtn'),
    exportJsonBtn: document.getElementById('exportJsonBtn'),
    selectionFloatBar: document.getElementById('selectionFloatBar'),
    floatTranslateBtn: document.getElementById('floatTranslateBtn'),
    floatSpeakBtn: document.getElementById('floatSpeakBtn'),
    settingsDrawer: document.getElementById('settingsDrawer'),
    openSettingsBtn: document.getElementById('openSettingsBtn'),
    closeSettingsBtn: document.getElementById('closeSettingsBtn'),
    cancelSettingsBtn: document.getElementById('cancelSettingsBtn'),
    saveSettingsBtn: document.getElementById('saveSettingsBtn'),
    cfgUserLang: document.getElementById('cfgUserLang'),
    cfgLearningLang: document.getElementById('cfgLearningLang'),
    cfgEngine: document.getElementById('cfgEngine'),
    cfgGeminiModel: document.getElementById('cfgGeminiModel'),
    cfgGeminiCustomWrap: document.getElementById('cfgGeminiCustomWrap'),
    cfgGeminiCustomModel: document.getElementById('cfgGeminiCustomModel'),
    cfgGeminiApiKey: document.getElementById('cfgGeminiApiKey'),
    cfgOpenaiModel: document.getElementById('cfgOpenaiModel'),
    cfgOpenaiCustomWrap: document.getElementById('cfgOpenaiCustomWrap'),
    cfgOpenaiCustomModel: document.getElementById('cfgOpenaiCustomModel'),
    cfgOpenaiBaseUrl: document.getElementById('cfgOpenaiBaseUrl'),
    cfgOpenaiApiKey: document.getElementById('cfgOpenaiApiKey'),
    cfgVoiceURI: document.getElementById('cfgVoiceURI'),
    voiceStatusHint: document.getElementById('voiceStatusHint'),
    cfgTtsRate: document.getElementById('cfgTtsRate'),
    testVoiceBtn: document.getElementById('testVoiceBtn'),
    cfgGoogleDocName: document.getElementById('cfgGoogleDocName'),
    cfgGoogleDocsUrl: document.getElementById('cfgGoogleDocsUrl'),
    testGoogleDocsBtn: document.getElementById('testGoogleDocsBtn'),
    copyGasCodeBtn: document.getElementById('copyGasCodeBtn'),
    toastMsg: document.getElementById('toastMsg')
  };

  function showToast(message) {
    el.toastMsg.textContent = message;
    el.toastMsg.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toastMsg.classList.remove('is-visible'), 2600);
  }

  /**
   * 計算各詞素對應色票後綴；多字根單字依序輪替 root / root-2 / root-3 / root-4 以不同顏色區分
   */
  function buildSegmentStyleKeys(segments) {
    let rootOrder = 0;
    return segments.map((seg) => {
      if (seg.role === 'prefix') return 'prefix';
      if (seg.role === 'suffix') return 'suffix';
      const variant = rootOrder % 4;
      rootOrder += 1;
      return variant === 0 ? 'root' : `root-${variant + 1}`;
    });
  }

  /**
   * 依據記憶技巧高亮詞素比對對應色票，使提示字顏色與單字色塊一致
   */
  function resolveTipStyleKey(tipHighlight, segments, styleKeys) {
    const role = tipHighlight?.role || 'root';
    if (role === 'prefix') return 'prefix';
    if (role === 'suffix') return 'suffix';
    const normTip = String(tipHighlight?.text || '').replace(/^-+|-+$/g, '').trim().toLowerCase();
    if (normTip) {
      const idx = segments.findIndex(
        (seg) => seg.role === 'root' && String(seg.text || '').trim().toLowerCase() === normTip
      );
      if (idx >= 0 && styleKeys[idx]) return styleKeys[idx];
    }
    return 'root';
  }

  /**
   * 產生精準還原參考圖樣式之「字首(紅)／字根(多色區分)／字尾(綠)」HTML 區塊
   */
  function renderMorphemeEntryHtml(card) {
    const morph = card.morpheme;
    const segments = morph?.segments || [{ text: card.text, role: 'root', meaning: '' }];
    const styleKeys = buildSegmentStyleKeys(segments);
    const badgeHtml = segments.map((seg, idx) => {
      const roleClass = `morph-seg--${styleKeys[idx]}`;
      const title = seg.role === 'prefix' ? `字首：${seg.meaning || seg.text}`
        : seg.role === 'suffix' ? `字尾：${seg.meaning || seg.text}`
        : `字根：${seg.meaning || seg.text}`;
      return `<span class="morph-seg ${roleClass}" title="${Svc.escapeHtml(title)}">${Svc.escapeHtml(seg.text)}</span>`;
    }).join('');

    const phoneticHtml = card.phonetic
      ? `<span class="morph-phonetic">${Svc.escapeHtml(card.phonetic)}</span>`
      : '';
    const posHtml = card.pos
      ? `<span class="morph-pos">${Svc.escapeHtml(card.pos)}</span>`
      : '';
    const meaningHtml = `<span class="morph-meaning">${Svc.escapeHtml(card.translation || '')}</span>`;

    let tipHtml = '';
    if (morph?.tipHighlight || morph?.tipBody) {
      const keyStyle = resolveTipStyleKey(morph.tipHighlight, segments, styleKeys);
      tipHtml = `<div class="morph-entry-tip">` +
        `<span class="morph-tip-pill">記憶技巧</span>` +
        `<span><span class="morph-tip-key morph-tip-key--${keyStyle}">${Svc.escapeHtml(morph.tipHighlight?.text || '')}</span>${Svc.escapeHtml(morph.tipBody || '')}</span>` +
        `</div>`;
    }

    return `
      <div class="morph-entry">
        <div class="morph-word-badge" aria-label="${Svc.escapeHtml(card.text)}">${badgeHtml}</div>
        <div class="morph-entry-meta">
          <div class="morph-entry-head">${phoneticHtml}${posHtml}${meaningHtml}</div>
          ${tipHtml}
        </div>
      </div>
    `;
  }

  /**
   * 標亮例句中的目標查詢英文單字
   */
  function highlightWordInSentence(sentence, word) {
    const safe = Svc.escapeHtml(sentence);
    const clean = Morph.normalizeEnglishWord(word);
    if (!clean) return safe;
    const esc = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return safe.replace(new RegExp(`(\\b${esc}[a-zA-Z]*\\b)`, 'gi'), '<mark>$1</mark>');
  }

  /**
   * 渲染完整單字卡（含圖中樣式主體、語音按鈕、詞素明細、例句、收藏與 Gmail 同步）
   */
  function renderFullWordCard(container, card) {
    const isSaved = wordbook.some((w) => w.text.toLowerCase() === card.text.toLowerCase());
    const segments = card.morpheme?.segments || [];
    const styleKeys = buildSegmentStyleKeys(segments);
    const breakdownHtml = segments.length > 0
      ? `<div class="morph-breakdown-row">${segments.map((s, idx) => {
          const roleText = s.role === 'prefix' ? '字首' : s.role === 'suffix' ? '字尾' : '字根';
          const roleCls = `morph-detail-role--${styleKeys[idx]}`;
          return `<span class="morph-detail-chip"><span class="morph-detail-role ${roleCls}">${roleText}</span><strong>${Svc.escapeHtml(s.text)}</strong><span>${Svc.escapeHtml(s.meaning || '詞幹')}</span></span>`;
        }).join('')}</div>`
      : '';

    const examplesHtml = Array.isArray(card.examples) && card.examples.length > 0
      ? `<div class="examples-section">
          <h3 class="section-label">雙語實用例句（點擊朗讀使用 Google 地端語音）</h3>
          <div class="example-list">
            ${card.examples.map((ex, idx) => `
              <div class="example-row">
                <div>
                  <div class="example-en">${idx + 1}. ${highlightWordInSentence(ex.en, card.text)}</div>
                  <div class="example-zh">${Svc.escapeHtml(ex.zh || '')}</div>
                </div>
                <button type="button" class="btn btn-sm js-speak-example" data-text="${Svc.escapeHtml(ex.en)}" title="朗讀例句">朗讀</button>
              </div>
            `).join('')}
          </div>
        </div>`
      : '';

    const accentButtonsHtml = (settings.multiEnglishAccents || ['en-US']).length > 1
      ? `<button type="button" class="btn btn-sm js-speak-multi">多口音依序讀</button>`
      : '';

    container.innerHTML = `
      <article class="morpheme-card-shell" data-word="${Svc.escapeHtml(card.text)}">
        ${renderMorphemeEntryHtml(card)}
        ${breakdownHtml}
        <div class="card-toolbar">
          <div class="toolbar-group">
            <button type="button" class="btn btn-sm js-speak-normal">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path></svg>
              地端發音
            </button>
            <button type="button" class="btn btn-sm js-speak-slow">慢速 0.7x</button>
            ${accentButtonsHtml}
          </div>
          <div class="toolbar-group">
            <button type="button" class="btn btn-sm js-copy-card">複製單字卡</button>
            <button type="button" class="btn btn-sm ${isSaved ? '' : 'btn-primary'} js-save-wordbook">${isSaved ? '已收藏於單字本' : '收藏單字本'}</button>
            <button type="button" class="btn btn-sm js-sync-gdocs">存入 Google Docs</button>
          </div>
        </div>
        ${examplesHtml}
      </article>
    `;

    // 綁定卡片內按鈕事件
    container.querySelector('.js-speak-normal')?.addEventListener('click', () => speakText(card.text, false));
    container.querySelector('.js-speak-slow')?.addEventListener('click', () => speakText(card.text, true));
    container.querySelector('.js-speak-multi')?.addEventListener('click', async () => {
      await Tts.speakMultiAccent(card.text, settings.multiEnglishAccents, { rate: settings.ttsRate });
    });

    container.querySelectorAll('.js-speak-example').forEach((btn) => {
      btn.addEventListener('click', () => speakText(btn.dataset.text || '', false));
    });

    container.querySelector('.js-copy-card')?.addEventListener('click', async () => {
      const tipLine = card.morpheme ? `記憶技巧：${card.morpheme.tipHighlight?.text || ''}${card.morpheme.tipBody || ''}` : '';
      const plain = `${card.text} ${card.phonetic || ''} ${card.pos || ''} ${card.translation || ''}\n${tipLine}`.trim();
      await copyText(plain);
      showToast('已複製單字與記憶技巧');
    });

    container.querySelector('.js-save-wordbook')?.addEventListener('click', (evt) => {
      toggleSaveToWordbook(card);
      const savedNow = wordbook.some((w) => w.text.toLowerCase() === card.text.toLowerCase());
      evt.currentTarget.textContent = savedNow ? '已收藏於單字本' : '收藏單字本';
      evt.currentTarget.classList.toggle('btn-primary', !savedNow);
    });

    container.querySelector('.js-sync-gdocs')?.addEventListener('click', async (evt) => {
      const btn = evt.currentTarget;
      btn.disabled = true;
      btn.textContent = '存入中...';
      try {
        const res = await Svc.syncCardToGoogleDocs(card, settings);
        showToast(`已存入 Google Docs「${res.docName || settings.googleDocName || '單字卡'}」`);
      } catch (err) {
        showToast(err.message || 'Google Docs 同步失敗');
      } finally {
        btn.disabled = false;
        btn.textContent = '存入 Google Docs';
      }
    });
  }

  /**
   * 將英文文字切分為可點擊單字節點，方便在句子或文章中「一鍵點字拆解」
   */
  function tokeniseInteractiveText(text) {
    return Svc.escapeHtml(text).replace(/\b([a-zA-Z]{2,34})\b/g, '<span class="clickable-word" data-word="$1">$1</span>');
  }

  /**
   * 渲染多字句／段落翻譯結果，並支援直接點擊或框選原文英文單字拆解
   */
  function renderParagraphResult(container, card) {
    container.innerHTML = `
      <article class="morpheme-card-shell">
        <div class="paragraph-result">
          <div class="paragraph-col">
            <h3>原文（點擊或選取任意英文單字可顯示紅／藍／綠詞素拆解）</h3>
            <div class="selectable-text-box js-interactive-source">${tokeniseInteractiveText(card.text)}</div>
          </div>
          <div class="paragraph-col">
            <h3>翻譯結果（${Svc.escapeHtml(card.engineUsed || '')}）</h3>
            <div class="selectable-text-box">${Svc.escapeHtml(card.translation || '')}</div>
          </div>
        </div>
        <div class="card-toolbar">
          <div class="toolbar-group">
            <button type="button" class="btn btn-sm js-speak-para">地端朗讀原文</button>
            <button type="button" class="btn btn-sm js-speak-para-slow">慢速朗讀</button>
          </div>
          <div class="toolbar-group">
            <button type="button" class="btn btn-sm js-copy-para">複製雙語譯文</button>
          </div>
        </div>
      </article>
    `;

    container.querySelector('.js-speak-para')?.addEventListener('click', () => speakText(card.text, false));
    container.querySelector('.js-speak-para-slow')?.addEventListener('click', () => speakText(card.text, true));
    container.querySelector('.js-copy-para')?.addEventListener('click', async () => {
      await copyText(`${card.text}\n\n${card.translation}`);
      showToast('已複製原文與翻譯');
    });

    container.querySelector('.js-interactive-source')?.addEventListener('click', (e) => {
      const wordEl = e.target.closest('.clickable-word');
      if (!wordEl) return;
      container.querySelectorAll('.clickable-word.is-selected').forEach((n) => n.classList.remove('is-selected'));
      wordEl.classList.add('is-selected');
      lookupSingleWordInto(wordEl.dataset.word, el.inlineWordCardContainer);
    });
  }

  /**
   * 執行翻譯主流程（分頁 1）
   */
  async function executeLookup(rawInput) {
    const text = String(rawInput ?? el.lookupInput.value).trim();
    if (!text) {
      showToast('請先輸入或貼上英文單字／文字');
      return;
    }
    el.lookupInput.value = text;
    el.inlineWordCardContainer.innerHTML = '';
    el.lookupResultContainer.innerHTML = '<div class="morpheme-card-shell"><div class="empty-state">正在翻譯並分析字首・字根・字尾...</div></div>';

    try {
      const card = await Svc.lookupText(text, settings);
      if (card.isWord) {
        renderFullWordCard(el.lookupResultContainer, card);
      } else {
        renderParagraphResult(el.lookupResultContainer, card);
      }
    } catch (err) {
      el.lookupResultContainer.innerHTML = `<div class="morpheme-card-shell"><div class="empty-state">${Svc.escapeHtml(err.message || '翻譯過程發生錯誤')}</div></div>`;
    }
  }

  /**
   * 針對單一英文單字進行拆解並渲染至指定容器（供段落點字與文章閱讀器共用）
   */
  async function lookupSingleWordInto(word, targetContainer) {
    const clean = Morph.normalizeEnglishWord(word);
    if (!clean) return;
    targetContainer.innerHTML = `<div class="morpheme-card-shell"><div class="empty-state">正在拆解「${Svc.escapeHtml(clean)}」的字首・字根・字尾...</div></div>`;
    try {
      const card = await Svc.lookupText(clean, settings);
      renderFullWordCard(targetContainer, card);
    } catch (err) {
      targetContainer.innerHTML = `<div class="morpheme-card-shell"><div class="empty-state">${Svc.escapeHtml(err.message || '查詢失敗')}</div></div>`;
    }
  }

  /**
   * 渲染文章閱讀器內容（支援點擊單字或反白選字）
   */
  function renderReaderFromText(rawText) {
    const clean = String(rawText || '').trim();
    currentReaderParagraphs = clean
      ? clean.split(/\n{2,}|\r\n\r\n/).map((p) => p.trim()).filter(Boolean)
      : [];
    isReaderBilingualOn = false;
    el.toggleBilingualBtn.textContent = '整篇雙語對照翻譯';

    if (currentReaderParagraphs.length === 0) {
      el.readerCanvas.innerHTML = '<div class="empty-state">請於上方輸入或匯入英文文章，再點擊「套用文章至閱讀區」。</div>';
      return;
    }

    el.readerCanvas.innerHTML = currentReaderParagraphs.map((para, idx) => `
      <div class="reader-para" data-idx="${idx}">
        <div class="reader-para-src">${tokeniseInteractiveText(para)}</div>
        <div class="reader-para-zh is-hidden" id="reader-zh-${idx}"></div>
      </div>
    `).join('');
  }

  /**
   * 切換文章閱讀器整篇雙語對照翻譯
   */
  async function toggleReaderBilingual() {
    if (currentReaderParagraphs.length === 0) {
      showToast('閱讀區尚無文章內容');
      return;
    }
    if (isReaderBilingualOn) {
      isReaderBilingualOn = false;
      el.toggleBilingualBtn.textContent = '整篇雙語對照翻譯';
      el.readerCanvas.querySelectorAll('.reader-para-zh').forEach((n) => n.classList.add('is-hidden'));
      return;
    }

    el.toggleBilingualBtn.disabled = true;
    el.toggleBilingualBtn.textContent = '翻譯中...';
    try {
      const translations = await Svc.translateParagraphs(currentReaderParagraphs, settings);
      translations.forEach((zh, idx) => {
        const box = document.getElementById(`reader-zh-${idx}`);
        if (box) {
          box.textContent = zh;
          box.classList.remove('is-hidden');
        }
      });
      isReaderBilingualOn = true;
      el.toggleBilingualBtn.textContent = '隱藏中文雙語譯文';
    } catch (err) {
      showToast(err.message || '整篇翻譯失敗');
      el.toggleBilingualBtn.textContent = '整篇雙語對照翻譯';
    } finally {
      el.toggleBilingualBtn.disabled = false;
    }
  }

  /**
   * 收藏／取消收藏至本機單字本
   */
  function toggleSaveToWordbook(card) {
    const idx = wordbook.findIndex((w) => w.text.toLowerCase() === card.text.toLowerCase());
    if (idx >= 0) {
      wordbook.splice(idx, 1);
      showToast(`已從單字本移除「${card.text}」`);
    } else {
      wordbook.unshift({
        text: card.text,
        phonetic: card.phonetic || '',
        pos: card.pos || '',
        translation: card.translation || '',
        morpheme: card.morpheme || null,
        examples: card.examples || [],
        savedAt: new Date().toISOString()
      });
      showToast(`已將「${card.text}」收藏至單字本`);
    }
    Svc.saveWordbook(wordbook);
    renderWordbook();
  }

  /**
   * 渲染單字本分頁（仿參考圖左右雙欄單字表）
   */
  function renderWordbook() {
    el.wordbookCount.textContent = String(wordbook.length);
    const keyword = (el.wordbookSearch.value || '').trim().toLowerCase();
    const filtered = keyword
      ? wordbook.filter((w) =>
          w.text.toLowerCase().includes(keyword) ||
          (w.translation || '').toLowerCase().includes(keyword) ||
          (w.morpheme?.tipBody || '').toLowerCase().includes(keyword)
        )
      : wordbook;

    if (filtered.length === 0) {
      el.wordbookContainer.innerHTML = '<div class="panel-surface"><div class="empty-state">目前尚無符合條件的收藏單字。查詢單字後點擊「收藏單字本」即可建立個人彩色詞素單字冊。</div></div>';
      return;
    }

    el.wordbookContainer.innerHTML = `
      <div class="wordbook-sheet">
        ${filtered.map((item) => `
          <div class="wordbook-item" data-word="${Svc.escapeHtml(item.text)}">
            ${renderMorphemeEntryHtml(item)}
            <div class="wordbook-item-actions">
              <button type="button" class="btn btn-sm js-wb-speak">朗讀</button>
              <button type="button" class="btn btn-sm js-wb-open">查看例句</button>
              <button type="button" class="btn btn-sm js-wb-del">移除</button>
            </div>
          </div>
        `).join('')}
      </div>
    `;

    el.wordbookContainer.querySelectorAll('.wordbook-item').forEach((row) => {
      const word = row.dataset.word;
      row.querySelector('.js-wb-speak')?.addEventListener('click', () => speakText(word, false));
      row.querySelector('.js-wb-open')?.addEventListener('click', () => {
        switchTab('lookup');
        executeLookup(word);
      });
      row.querySelector('.js-wb-del')?.addEventListener('click', () => {
        wordbook = wordbook.filter((w) => w.text.toLowerCase() !== word.toLowerCase());
        Svc.saveWordbook(wordbook);
        renderWordbook();
        showToast(`已移除「${word}」`);
      });
    });
  }

  /**
   * 語音發音封裝（強制透過 Google 地端語音引擎）
   */
  async function speakText(text, isSlow = false) {
    const res = await Tts.speak(text, {
      lang: settings.learningLang || 'en-US',
      rate: settings.ttsRate || 0.95,
      isSlow,
      selectedVoiceURI: settings.selectedVoiceURI || ''
    });
    if (!res.ok && res.error) {
      showToast(res.error);
    }
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) {}
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    return true;
  }

  /**
   * 分頁切換
   */
  function switchTab(tabName) {
    el.navTabs.forEach((btn) => btn.classList.toggle('is-active', btn.dataset.tab === tabName));
    el.tabPanels.forEach((panel) => panel.classList.toggle('is-active', panel.id === `tab-${tabName}`));
    hideSelectionFloatBar();
  }

  /**
   * 浮動反白選字工具列（讓文章閱讀器與頁面內任何英文反白都能即指即譯）
   */
  function hideSelectionFloatBar() {
    el.selectionFloatBar.classList.remove('is-visible');
    activeFloatText = '';
  }

  function handleGlobalSelectionUp(evt) {
    if (evt.target.closest('#selectionFloatBar') || evt.target.closest('#settingsDrawer')) return;
    const sel = window.getSelection ? window.getSelection() : null;
    const selected = sel ? String(sel.toString() || '').trim() : '';
    if (!selected || selected.length > 260) {
      hideSelectionFloatBar();
      return;
    }
    // 僅在反白內容位於閱讀區或譯文區時顯示浮動 [譯][讀] 條
    const anchorNode = sel.anchorNode?.nodeType === 1 ? sel.anchorNode : sel.anchorNode?.parentElement;
    if (!anchorNode?.closest?.('#readerCanvas, .selectable-text-box')) {
      hideSelectionFloatBar();
      return;
    }

    const range = sel.rangeCount > 0 ? sel.getRangeAt(0) : null;
    if (!range) return;
    const rect = range.getBoundingClientRect();
    activeFloatText = selected;
    const left = Math.min(window.innerWidth - 110, Math.max(10, rect.left + rect.width / 2 - 42));
    const top = Math.max(10, rect.top - 42);
    el.selectionFloatBar.style.left = `${left}px`;
    el.selectionFloatBar.style.top = `${top}px`;
    el.selectionFloatBar.classList.add('is-visible');
  }

  /**
   * 初始化設定抽屜下拉選單（嚴格遵守規則 2、3、4）
   */
  function populateSettingsOptions() {
    el.cfgUserLang.innerHTML = Svc.USER_LANGUAGES
      .map((l) => `<option value="${l.code}">${Svc.escapeHtml(l.label)}</option>`)
      .join('');
    el.cfgLearningLang.innerHTML = Svc.LEARNING_LANGUAGES
      .map((l) => `<option value="${l.code}">${Svc.escapeHtml(l.label)}</option>`)
      .join('');
    el.cfgGeminiModel.innerHTML = Svc.GEMINI_MODELS
      .map((m) => `<option value="${m.id}">${Svc.escapeHtml(m.label)}</option>`)
      .join('');
    el.cfgOpenaiModel.innerHTML = Svc.OPENAI_MODELS
      .map((m) => `<option value="${m.id}">${Svc.escapeHtml(m.label)}</option>`)
      .join('');
  }

  /**
   * 填入 Google 地端語音清單（將 Google + localService 排第一順位預設選中）
   */
  function populateVoiceSelect() {
    const targetLang = el.cfgLearningLang.value || settings.learningLang || 'en-US';
    const voices = Tts.getSortedVoices(targetLang);
    if (voices.length === 0) {
      el.cfgVoiceURI.innerHTML = '<option value="">自動選擇系統 Google 地端語音</option>';
      el.voiceStatusHint.textContent = '目前瀏覽器尚未回傳語音清單，播放時將自動採用系統地端語音。';
      return;
    }

    el.cfgVoiceURI.innerHTML = voices.map((v, idx) => {
      const isGoogleLocal = v.name.toLowerCase().includes('google') && v.localService;
      const tag = isGoogleLocal ? ' [Google 地端推薦]' : v.localService ? ' [地端]' : '';
      return `<option value="${Svc.escapeHtml(v.voiceURI)}">${Svc.escapeHtml(v.name)} (${Svc.escapeHtml(v.lang)})${tag}</option>`;
    }).join('');

    if (settings.selectedVoiceURI && voices.some((v) => v.voiceURI === settings.selectedVoiceURI)) {
      el.cfgVoiceURI.value = settings.selectedVoiceURI;
    } else {
      el.cfgVoiceURI.selectedIndex = 0;
    }
    const topVoice = voices[0];
    el.voiceStatusHint.textContent = `已偵測 ${voices.length} 組可用語音，第一順位預設：${topVoice.name} (${topVoice.lang})`;
  }

  function openSettingsDrawer() {
    el.cfgUserLang.value = settings.userLang;
    el.cfgLearningLang.value = settings.learningLang;
    el.cfgEngine.value = settings.engine;
    el.cfgGeminiModel.value = settings.geminiModel;
    el.cfgGeminiCustomModel.value = settings.geminiCustomModel || '';
    el.cfgGeminiApiKey.value = settings.geminiApiKey || '';
    el.cfgOpenaiModel.value = settings.openaiModel;
    el.cfgOpenaiCustomModel.value = settings.openaiCustomModel || '';
    el.cfgOpenaiBaseUrl.value = settings.openaiBaseUrl || 'https://api.openai.com/v1';
    el.cfgOpenaiApiKey.value = settings.openaiApiKey || '';
    el.cfgTtsRate.value = String(settings.ttsRate || 0.95);
    el.cfgGoogleDocName.value = settings.googleDocName || '單字卡';
    el.cfgGoogleDocsUrl.value = settings.googleDocsWebAppUrl || settings.gmailWebAppUrl || '';

    document.querySelectorAll('.cfg-accent-chk').forEach((chk) => {
      chk.checked = (settings.multiEnglishAccents || ['en-US']).includes(chk.value);
    });

    el.cfgGeminiCustomWrap.classList.toggle('is-hidden', el.cfgGeminiModel.value !== '__custom__');
    el.cfgOpenaiCustomWrap.classList.toggle('is-hidden', el.cfgOpenaiModel.value !== '__custom__');
    populateVoiceSelect();
    el.settingsDrawer.classList.add('is-open');
  }

  function closeSettingsDrawer() {
    el.settingsDrawer.classList.remove('is-open');
  }

  function updateEngineBadge() {
    if (settings.engine === 'gemini') {
      el.activeEngineBadge.textContent = `Gemini · ${Svc.getEffectiveGeminiModel(settings)}`;
    } else if (settings.engine === 'openai') {
      el.activeEngineBadge.textContent = `OpenAI · ${Svc.getEffectiveOpenAIModel(settings)}`;
    } else {
      el.activeEngineBadge.textContent = 'Google 免費端點';
    }
  }

  /**
   * 匯出單字本為 CSV 或 JSON
   */
  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  /**
   * 註冊 PWA Service Worker（不攔截 beforeinstallprompt，避免干擾 Chrome 網址列原生「安裝」按鈕）
   */
  function initPwaLifecycle() {
    if ('serviceWorker' in navigator && (location.protocol === 'http:' || location.protocol === 'https:')) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(() => {});
      });
    }

    // 隱藏冗餘頁內安裝鈕，統一由瀏覽器網址列原生「安裝」按鈕觸發，確保跨版 Chrome 穩定彈出安裝視窗
    if (el.installPwaBtn) {
      el.installPwaBtn.classList.add('is-hidden');
    }

    window.addEventListener('appinstalled', () => {
      showToast('已成功安裝 KZ翻譯 PWA！');
    });
  }

  /**
   * 預設預覽兩張經典參考單字卡（首次開啟即呈現與參考圖一致的視覺效果）
   */
  function seedInitialWordbookIfEmpty() {
    if (wordbook.length > 0) return;
    ['incredible', 'indifferent'].forEach((w) => {
      const m = Morph.analyzeWord(w);
      if (m) {
        wordbook.push({
          text: m.word,
          phonetic: m.phonetic,
          pos: m.pos,
          translation: m.zh,
          morpheme: m,
          examples: [],
          savedAt: new Date().toISOString()
        });
      }
    });
    Svc.saveWordbook(wordbook);
  }

  /**
   * 應用程式啟動初始化
   */
  function init() {
    populateSettingsOptions();
    Tts.init(() => populateVoiceSelect());
    seedInitialWordbookIfEmpty();
    updateEngineBadge();
    renderWordbook();

    // 渲染快捷範例詞按鈕
    el.sampleChipsWrap.innerHTML = Morph.getSampleWords()
      .map((w) => `<button type="button" class="sample-chip" data-word="${w}">${w}</button>`)
      .join('');
    el.sampleChipsWrap.addEventListener('click', (e) => {
      const chip = e.target.closest('.sample-chip');
      if (!chip) return;
      executeLookup(chip.dataset.word);
    });

    // 導覽分頁事件
    el.navTabs.forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    // 查詢輸入事件（支援 Enter 快速翻譯、Shift+Enter 換行）
    el.runLookupBtn.addEventListener('click', () => executeLookup());
    el.lookupInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        executeLookup();
      }
    });
    el.pasteLookupBtn.addEventListener('click', async () => {
      try {
        const clip = await navigator.clipboard.readText();
        if (clip && clip.trim()) {
          executeLookup(clip.trim());
        } else {
          showToast('剪貼簿目前沒有文字');
        }
      } catch (_) {
        showToast('請直接在輸入框按 Ctrl+V 貼上文字');
        el.lookupInput.focus();
      }
    });

    // 文章閱讀器事件
    el.readerInput.value = SAMPLE_ARTICLE;
    renderReaderFromText(SAMPLE_ARTICLE);
    el.renderReaderBtn.addEventListener('click', () => renderReaderFromText(el.readerInput.value));
    el.toggleBilingualBtn.addEventListener('click', toggleReaderBilingual);
    el.loadSampleArticleBtn.addEventListener('click', () => {
      el.readerInput.value = SAMPLE_ARTICLE;
      renderReaderFromText(SAMPLE_ARTICLE);
      showToast('已載入範例文章');
    });
    el.toggleEditorBtn.addEventListener('click', () => {
      const hidden = el.readerInput.classList.toggle('is-hidden');
      el.toggleEditorBtn.textContent = hidden ? '展開輸入框' : '收合輸入框';
    });
    el.importTextFileInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const content = await file.text();
      el.readerInput.value = content;
      renderReaderFromText(content);
      showToast(`已匯入「${file.name}」`);
      e.target.value = '';
    });

    // 閱讀器點擊任意英文單字立即顯示紅/藍/綠單字卡
    el.readerCanvas.addEventListener('click', (e) => {
      const wordEl = e.target.closest('.clickable-word');
      if (!wordEl) return;
      el.readerCanvas.querySelectorAll('.clickable-word.is-selected').forEach((n) => n.classList.remove('is-selected'));
      wordEl.classList.add('is-selected');
      lookupSingleWordInto(wordEl.dataset.word, el.readerCardContainer);
    });

    // 浮動選取快捷條事件
    document.addEventListener('mouseup', handleGlobalSelectionUp);
    el.floatTranslateBtn.addEventListener('click', () => {
      const picked = activeFloatText;
      hideSelectionFloatBar();
      if (!picked) return;
      const inReader = document.getElementById('tab-reader').classList.contains('is-active');
      if (inReader) {
        if (Morph.isSingleEnglishWord(picked)) {
          lookupSingleWordInto(picked, el.readerCardContainer);
        } else {
          Svc.lookupText(picked, settings)
            .then((card) => renderParagraphResult(el.readerCardContainer, card))
            .catch((err) => showToast(err.message || '翻譯失敗'));
        }
      } else {
        executeLookup(picked);
      }
    });
    el.floatSpeakBtn.addEventListener('click', () => {
      const picked = activeFloatText;
      hideSelectionFloatBar();
      if (picked) speakText(picked, false);
    });

    // 單字本搜尋與匯出
    el.wordbookSearch.addEventListener('input', renderWordbook);
    el.exportJsonBtn.addEventListener('click', () => {
      downloadFile('kz-wordbook.json', JSON.stringify(wordbook, null, 2), 'application/json;charset=utf-8');
    });
    el.exportCsvBtn.addEventListener('click', () => {
      const header = 'Word,Phonetic,POS,Translation,Morphemes,MemoryTip\n';
      const rows = wordbook.map((w) => {
        const segStr = (w.morpheme?.segments || []).map((s) => `${s.text}(${s.role})`).join('-');
        const tip = `${w.morpheme?.tipHighlight?.text || ''}${w.morpheme?.tipBody || ''}`;
        return [w.text, w.phonetic, w.pos, w.translation, segStr, tip]
          .map((v) => `"${String(v || '').replace(/"/g, '""')}"`)
          .join(',');
      }).join('\n');
      downloadFile('kz-wordbook.csv', '\uFEFF' + header + rows, 'text/csv;charset=utf-8');
    });

    // 設定抽屜事件
    el.openSettingsBtn.addEventListener('click', openSettingsDrawer);
    el.closeSettingsBtn.addEventListener('click', closeSettingsDrawer);
    el.cancelSettingsBtn.addEventListener('click', closeSettingsDrawer);
    el.settingsDrawer.addEventListener('click', (e) => {
      if (e.target === el.settingsDrawer) closeSettingsDrawer();
    });
    el.cfgGeminiModel.addEventListener('change', () => {
      el.cfgGeminiCustomWrap.classList.toggle('is-hidden', el.cfgGeminiModel.value !== '__custom__');
    });
    el.cfgOpenaiModel.addEventListener('change', () => {
      el.cfgOpenaiCustomWrap.classList.toggle('is-hidden', el.cfgOpenaiModel.value !== '__custom__');
    });
    el.cfgLearningLang.addEventListener('change', populateVoiceSelect);
    el.testVoiceBtn.addEventListener('click', () => {
      Tts.speak('incredible, indifferent', {
        lang: el.cfgLearningLang.value || 'en-US',
        rate: Number(el.cfgTtsRate.value || 0.95),
        selectedVoiceURI: el.cfgVoiceURI.value || ''
      });
    });
    el.saveSettingsBtn.addEventListener('click', () => {
      const checkedAccents = Array.from(document.querySelectorAll('.cfg-accent-chk:checked')).map((c) => c.value);
      settings = Svc.saveSettings({
        userLang: el.cfgUserLang.value,
        learningLang: el.cfgLearningLang.value,
        engine: el.cfgEngine.value,
        geminiModel: el.cfgGeminiModel.value,
        geminiCustomModel: el.cfgGeminiCustomModel.value.trim(),
        geminiApiKey: el.cfgGeminiApiKey.value.trim(),
        openaiModel: el.cfgOpenaiModel.value,
        openaiCustomModel: el.cfgOpenaiCustomModel.value.trim(),
        openaiBaseUrl: el.cfgOpenaiBaseUrl.value.trim() || 'https://api.openai.com/v1',
        openaiApiKey: el.cfgOpenaiApiKey.value.trim(),
        ttsRate: Number(el.cfgTtsRate.value || 0.95),
        selectedVoiceURI: el.cfgVoiceURI.value,
        multiEnglishAccents: checkedAccents.length > 0 ? checkedAccents : ['en-US'],
        googleDocName: el.cfgGoogleDocName.value.trim() || '單字卡',
        googleDocsWebAppUrl: el.cfgGoogleDocsUrl.value.trim(),
        gmailWebAppUrl: el.cfgGoogleDocsUrl.value.trim()
      });
      updateEngineBadge();
      closeSettingsDrawer();
      showToast('設定已儲存於本機');
    });

    el.testGoogleDocsBtn?.addEventListener('click', async () => {
      el.testGoogleDocsBtn.disabled = true;
      el.testGoogleDocsBtn.textContent = '寫入測試中...';
      try {
        const docName = el.cfgGoogleDocName.value.trim() || '單字卡';
        const res = await Svc.syncCardToGoogleDocs(
          {
            text: 'incredible',
            displayMode: 'english_morpheme',
            phonetic: '[ɪnˋkrɛdəb!]',
            pos: 'adj.',
            translation: '不可信的；無法相信的（KZ翻譯 PWA 連線測試）',
            morpheme: {
              segments: [
                { text: 'in', role: 'prefix' },
                { text: 'cred', role: 'root' },
                { text: 'ible', role: 'suffix' }
              ],
              tipHighlight: { text: 'cred', role: 'root' },
              tipBody: ' = 相信（credit 信用）'
            },
            examples: [{ en: 'This app is incredible.', zh: '這個應用非常出色。' }]
          },
          {
            googleDocName: docName,
            googleDocsWebAppUrl: el.cfgGoogleDocsUrl.value.trim()
          }
        );
        showToast(`測試寫入 Google Docs「${res.docName || docName}」成功！`);
      } catch (err) {
        showToast(`測試失敗：${err.message || err}`);
      } finally {
        el.testGoogleDocsBtn.disabled = false;
        el.testGoogleDocsBtn.textContent = '測試寫入 Google Docs';
      }
    });

    el.copyGasCodeBtn?.addEventListener('click', async () => {
      await copyText(Svc.GOOGLE_DOCS_GAS_CODE);
      showToast('已複製 Google Docs Apps Script 程式碼！');
    });

    // 支援 PWA Share Target 網址參數 (?q=incredible)
    const params = new URLSearchParams(location.search);
    const sharedQuery = params.get('q') || params.get('share_title') || '';
    if (sharedQuery.trim()) {
      executeLookup(sharedQuery.trim());
    } else {
      // 首次載入即以「incredible」呈現參考圖風格之彩色詞素單字卡
      executeLookup('incredible');
    }

    initPwaLifecycle();
  }

  init();
})();
