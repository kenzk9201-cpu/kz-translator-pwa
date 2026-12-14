/**
 * morpheme-engine.js - 英文單字「字首(紅)／字根(藍)／字尾(綠)」詞素拆解與記憶技巧引擎
 * 顏色對應：
 *   - prefix (字首)：紅底白字 (#C8151B)
 *   - root   (字根)：藍底白字 (#069EDF)
 *   - suffix (字尾)：綠底白字 (#2CA637)
 */

(() => {
  // 精選高頻核心單字詞典（優先精準呈現教科書級音標、詞性、釋義與記憶技巧）
  const CURATED_LEXICON = {
    incredible: {
      phonetic: '[ɪnˋkrɛdəb!]',
      pos: 'adj.',
      zh: '不可信的；無法相信的',
      segments: [
        { text: 'in', role: 'prefix', meaning: '否定、不' },
        { text: 'cred', role: 'root', meaning: '相信' },
        { text: 'ible', role: 'suffix', meaning: '可…的（形容詞字尾）' }
      ],
      tipHighlight: { text: 'cred', role: 'root' },
      tipBody: '＝相信，in-cred-ible 表示「不可信的」。'
    },
    indifferent: {
      phonetic: '[ɪnˋdɪfərənt]',
      pos: 'adj.',
      zh: '冷淡的；漠不關心的',
      segments: [
        { text: 'in', role: 'prefix', meaning: '不、無' },
        { text: 'differ', role: 'root', meaning: '不同、差別' },
        { text: 'ent', role: 'suffix', meaning: '形容詞字尾' }
      ],
      tipHighlight: { text: '-ent', role: 'suffix' },
      tipBody: '＝形容詞字尾，different＝不同的，in-differ-ent 表示「對差別無動於衷的、冷淡的」。'
    },
    international: {
      phonetic: '[͵ɪntɚˋnæʃən!]',
      pos: 'adj.',
      zh: '國際的；世界性的',
      segments: [
        { text: 'inter', role: 'prefix', meaning: '在…之間' },
        { text: 'nation', role: 'root', meaning: '國家、民族' },
        { text: 'al', role: 'suffix', meaning: '…的（形容詞字尾）' }
      ],
      tipHighlight: { text: 'inter-', role: 'prefix' },
      tipBody: '＝在…之間，nation＝國家，inter-nation-al 表示「國家之間的、國際的」。'
    },
    unbelievable: {
      phonetic: '[͵ʌnbɪˋlivəb!]',
      pos: 'adj.',
      zh: '難以置信的；驚人的',
      segments: [
        { text: 'un', role: 'prefix', meaning: '否定、不' },
        { text: 'believ', role: 'root', meaning: '相信' },
        { text: 'able', role: 'suffix', meaning: '能夠…的' }
      ],
      tipHighlight: { text: 'un-', role: 'prefix' },
      tipBody: '＝否定，believe＝相信，un-believ-able 表示「無法相信的」。'
    },
    transportation: {
      phonetic: '[͵trænspɚˋteʃən]',
      pos: 'n.',
      zh: '運輸；交通工具',
      segments: [
        { text: 'trans', role: 'prefix', meaning: '跨越、轉移' },
        { text: 'port', role: 'root', meaning: '搬運、攜帶' },
        { text: 'ation', role: 'suffix', meaning: '行為或過程（名詞字尾）' }
      ],
      tipHighlight: { text: 'port', role: 'root' },
      tipBody: '＝搬運，trans-port-ation 表示「跨地搬運的行為、運輸」。'
    },
    predictable: {
      phonetic: '[prɪˋdɪktəb!]',
      pos: 'adj.',
      zh: '可預測的；意料之中的',
      segments: [
        { text: 'pre', role: 'prefix', meaning: '預先、在前' },
        { text: 'dict', role: 'root', meaning: '說、宣告' },
        { text: 'able', role: 'suffix', meaning: '可…的（形容詞字尾）' }
      ],
      tipHighlight: { text: 'dict', role: 'root' },
      tipBody: '＝說，pre-dict-able 表示「能夠預先說出來的、可預測的」。'
    },
    irresponsible: {
      phonetic: '[͵ɪrɪˋspɑnsəb!]',
      pos: 'adj.',
      zh: '不負責任的；無責任感的',
      segments: [
        { text: 'ir', role: 'prefix', meaning: '否定、不（接 r 前由 in- 變形）' },
        { text: 'respons', role: 'root', meaning: '回應、負責' },
        { text: 'ible', role: 'suffix', meaning: '可…的（形容詞字尾）' }
      ],
      tipHighlight: { text: 'ir-', role: 'prefix' },
      tipBody: '＝否定，response＝回應負責，ir-respons-ible 表示「不負責任的」。'
    },
    invisible: {
      phonetic: '[ɪnˋvɪzəb!]',
      pos: 'adj.',
      zh: '看不見的；無形的',
      segments: [
        { text: 'in', role: 'prefix', meaning: '否定、不' },
        { text: 'vis', role: 'root', meaning: '看' },
        { text: 'ible', role: 'suffix', meaning: '可…的（形容詞字尾）' }
      ],
      tipHighlight: { text: 'vis', role: 'root' },
      tipBody: '＝看，in-vis-ible 表示「無法被看見的、隱形的」。'
    },
    impossible: {
      phonetic: '[ɪmˋpɑsəb!]',
      pos: 'adj.',
      zh: '不可能的；辦不到的',
      segments: [
        { text: 'im', role: 'prefix', meaning: '否定、不（接 p/b/m 前由 in- 變形）' },
        { text: 'poss', role: 'root', meaning: '能夠、力量' },
        { text: 'ible', role: 'suffix', meaning: '可…的（形容詞字尾）' }
      ],
      tipHighlight: { text: 'im-', role: 'prefix' },
      tipBody: '＝否定，poss＝能力，im-poss-ible 表示「不可能做到的」。'
    },
    independent: {
      phonetic: '[͵ɪndɪˋpɛndənt]',
      pos: 'adj.',
      zh: '獨立的；自主的',
      segments: [
        { text: 'in', role: 'prefix', meaning: '否定、不' },
        { text: 'de', role: 'prefix', meaning: '向下' },
        { text: 'pend', role: 'root', meaning: '懸掛、依靠' },
        { text: 'ent', role: 'suffix', meaning: '形容詞字尾' }
      ],
      tipHighlight: { text: 'pend', role: 'root' },
      tipBody: '＝懸掛依靠，in-de-pend-ent 表示「不依靠他人的、獨立的」。'
    },
    reconstruction: {
      phonetic: '[͵rikənˋstrʌkʃən]',
      pos: 'n.',
      zh: '重建；修復；重組',
      segments: [
        { text: 're', role: 'prefix', meaning: '再次、重新' },
        { text: 'con', role: 'prefix', meaning: '共同、一起' },
        { text: 'struct', role: 'root', meaning: '建造、結構' },
        { text: 'ion', role: 'suffix', meaning: '行為或結果（名詞字尾）' }
      ],
      tipHighlight: { text: 'struct', role: 'root' },
      tipBody: '＝建造，re-con-struct-ion 表示「再次共同建造、重建」。'
    },
    extraordinary: {
      phonetic: '[ɪkˋstrɔrdn͵ɛrɪ]',
      pos: 'adj.',
      zh: '非凡的；格外的；令人驚奇的',
      segments: [
        { text: 'extra', role: 'prefix', meaning: '超出、在…之外' },
        { text: 'ordin', role: 'root', meaning: '秩序、常規' },
        { text: 'ary', role: 'suffix', meaning: '…的（形容詞字尾）' }
      ],
      tipHighlight: { text: 'extra-', role: 'prefix' },
      tipBody: '＝超出常規，ordinary＝普通的，extra-ordin-ary 表示「超越平凡的、非凡的」。'
    },
    misunderstand: {
      phonetic: '[͵mɪsʌndɚˋstænd]',
      pos: 'v.',
      zh: '誤解；誤會',
      segments: [
        { text: 'mis', role: 'prefix', meaning: '錯誤地' },
        { text: 'under', role: 'prefix', meaning: '在…之下' },
        { text: 'stand', role: 'root', meaning: '站立、理解' }
      ],
      tipHighlight: { text: 'mis-', role: 'prefix' },
      tipBody: '＝錯誤地，understand＝理解，mis-under-stand 表示「錯誤地理解、誤解」。'
    },
    autobiography: {
      phonetic: '[͵ɔtəbaɪˋɑgrəfɪ]',
      pos: 'n.',
      zh: '自傳',
      segments: [
        { text: 'auto', role: 'prefix', meaning: '自己、自動' },
        { text: 'bio', role: 'root', meaning: '生命、生平' },
        { text: 'graphy', role: 'suffix', meaning: '書寫、記錄（名詞字尾）' }
      ],
      tipHighlight: { text: 'bio', role: 'root' },
      tipBody: '＝生命，auto-bio-graphy 表示「自己寫下的人生記錄、自傳」。'
    },
    disagreement: {
      phonetic: '[͵dɪsəˋgrimənt]',
      pos: 'n.',
      zh: '意見不合；爭執；分歧',
      segments: [
        { text: 'dis', role: 'prefix', meaning: '否定、分離' },
        { text: 'agree', role: 'root', meaning: '同意' },
        { text: 'ment', role: 'suffix', meaning: '狀態或結果（名詞字尾）' }
      ],
      tipHighlight: { text: '-ment', role: 'suffix' },
      tipBody: '＝名詞字尾，dis-agree-ment 表示「不同意的狀態、分歧」。'
    },
    beneficial: {
      phonetic: '[͵bɛnəˋfɪʃəl]',
      pos: 'adj.',
      zh: '有益的；有利的',
      segments: [
        { text: 'bene', role: 'prefix', meaning: '好、善' },
        { text: 'fic', role: 'root', meaning: '做、製造' },
        { text: 'ial', role: 'suffix', meaning: '…的（形容詞字尾）' }
      ],
      tipHighlight: { text: 'bene-', role: 'prefix' },
      tipBody: '＝好、善，fic＝製造，bene-fic-ial 表示「帶來好處的、有益的」。'
    },
    contradict: {
      phonetic: '[͵kɑntrəˋdɪkt]',
      pos: 'v.',
      zh: '反駁；與…矛盾',
      segments: [
        { text: 'contra', role: 'prefix', meaning: '相反、對立' },
        { text: 'dict', role: 'root', meaning: '說' }
      ],
      tipHighlight: { text: 'contra-', role: 'prefix' },
      tipBody: '＝相反，dict＝說，contra-dict 表示「說相反的話、反駁或矛盾」。'
    },
    perspective: {
      phonetic: '[pɚˋspɛktɪv]',
      pos: 'n.',
      zh: '觀點；視角；透視法',
      segments: [
        { text: 'per', role: 'prefix', meaning: '貫穿、徹底' },
        { text: 'spect', role: 'root', meaning: '看、觀察' },
        { text: 'ive', role: 'suffix', meaning: '性質（名詞/形容詞字尾）' }
      ],
      tipHighlight: { text: 'spect', role: 'root' },
      tipBody: '＝看，per-spect-ive 表示「看穿事物的角度、觀點」。'
    },
    respectful: {
      phonetic: '[rɪˋspɛktfəl]',
      pos: 'adj.',
      zh: '恭敬的；尊重人的',
      segments: [
        { text: 're', role: 'prefix', meaning: '再三、回頭' },
        { text: 'spect', role: 'root', meaning: '看' },
        { text: 'ful', role: 'suffix', meaning: '充滿…的（形容詞字尾）' }
      ],
      tipHighlight: { text: 'spect', role: 'root' },
      tipBody: '＝看，re-spect-ful 表示「願意再三回頭敬看的、充滿敬意的」。'
    },
    attractive: {
      phonetic: '[əˋtræktɪv]',
      pos: 'adj.',
      zh: '有吸引力的；迷人的',
      segments: [
        { text: 'at', role: 'prefix', meaning: '朝向（接 t 前由 ad- 變形）' },
        { text: 'tract', role: 'root', meaning: '拉、引' },
        { text: 'ive', role: 'suffix', meaning: '具有…性質的（形容詞字尾）' }
      ],
      tipHighlight: { text: 'tract', role: 'root' },
      tipBody: '＝拉引，at-tract-ive 表示「能把人拉過來的、具吸引力的」。'
    },
    uncomfortable: {
      phonetic: '[ʌnˋkʌmfɚtəb!]',
      pos: 'adj.',
      zh: '不舒服的；令人不安的',
      segments: [
        { text: 'un', role: 'prefix', meaning: '否定、不' },
        { text: 'comfort', role: 'root', meaning: '安慰、舒適' },
        { text: 'able', role: 'suffix', meaning: '可…的（形容詞字尾）' }
      ],
      tipHighlight: { text: 'un-', role: 'prefix' },
      tipBody: '＝否定，comfort＝舒適，un-comfort-able 表示「不舒適的」。'
    },
    productive: {
      phonetic: '[prəˋdʌktɪv]',
      pos: 'adj.',
      zh: '多產的；富有成效的',
      segments: [
        { text: 'pro', role: 'prefix', meaning: '向前' },
        { text: 'duct', role: 'root', meaning: '引導、產出' },
        { text: 'ive', role: 'suffix', meaning: '有…能力的（形容詞字尾）' }
      ],
      tipHighlight: { text: 'duct', role: 'root' },
      tipBody: '＝引導產出，pro-duct-ive 表示「能不斷向前產出的、富有成效的」。'
    },
    sustainable: {
      phonetic: '[səˋstenəb!]',
      pos: 'adj.',
      zh: '永續的；可持續維持的',
      segments: [
        { text: 'sus', role: 'prefix', meaning: '在下方支撐（sub- 變形）' },
        { text: 'tain', role: 'root', meaning: '握住、保持' },
        { text: 'able', role: 'suffix', meaning: '可…的（形容詞字尾）' }
      ],
      tipHighlight: { text: 'tain', role: 'root' },
      tipBody: '＝保持握住，sus-tain-able 表示「能從底部長久支撐維持的、永續的」。'
    },
    environment: {
      phonetic: '[ɪnˋvaɪrənmənt]',
      pos: 'n.',
      zh: '環境；周遭狀況',
      segments: [
        { text: 'en', role: 'prefix', meaning: '使處於…之中' },
        { text: 'viron', role: 'root', meaning: '環繞、圓圈' },
        { text: 'ment', role: 'suffix', meaning: '名詞字尾' }
      ],
      tipHighlight: { text: '-ment', role: 'suffix' },
      tipBody: '＝名詞字尾，viron＝環繞四周，en-viron-ment 表示「環繞在周圍的一切、環境」。'
    },
    communication: {
      phonetic: '[kə͵mjunəˋkeʃən]',
      pos: 'n.',
      zh: '溝通；交流；通訊',
      segments: [
        { text: 'com', role: 'prefix', meaning: '共同、一起' },
        { text: 'munic', role: 'root', meaning: '共享、交換' },
        { text: 'ation', role: 'suffix', meaning: '行為或過程（名詞字尾）' }
      ],
      tipHighlight: { text: 'com-', role: 'prefix' },
      tipBody: '＝共同，munic＝分享交換，com-munic-ation 表示「彼此共同交換訊息、溝通」。'
    },
    psychology: {
      phonetic: '[saɪˋkɑlədʒɪ]',
      pos: 'n.',
      zh: '心理學；心理狀態',
      segments: [
        { text: 'psych', role: 'root', meaning: '心靈、精神' },
        { text: 'ology', role: 'suffix', meaning: '…學科（名詞字尾）' }
      ],
      tipHighlight: { text: 'psych', role: 'root' },
      tipBody: '＝心靈，-ology＝學科，psych-ology 表示「研究心靈的學科、心理學」。'
    },
    synchronize: {
      phonetic: '[ˋsɪŋkrə͵naɪz]',
      pos: 'v.',
      zh: '使同步；同時發生',
      segments: [
        { text: 'syn', role: 'prefix', meaning: '共同、相同' },
        { text: 'chron', role: 'root', meaning: '時間' },
        { text: 'ize', role: 'suffix', meaning: '使…化（動詞字尾）' }
      ],
      tipHighlight: { text: 'chron', role: 'root' },
      tipBody: '＝時間，syn-chron-ize 表示「使時間保持一致、同步」。'
    },
    progress: {
      phonetic: '[ˋprɑgrɛs]',
      pos: 'n./v.',
      zh: '進步；進展；前進',
      segments: [
        { text: 'pro', role: 'prefix', meaning: '向前' },
        { text: 'gress', role: 'root', meaning: '行走、邁步' }
      ],
      tipHighlight: { text: 'gress', role: 'root' },
      tipBody: '＝邁步，pro-gress 表示「向前邁步、進步」。'
    },
    submarine: {
      phonetic: '[͵sʌbməˋrin]',
      pos: 'n./adj.',
      zh: '潛水艇；海底的',
      segments: [
        { text: 'sub', role: 'prefix', meaning: '在…之下' },
        { text: 'mar', role: 'root', meaning: '海洋' },
        { text: 'ine', role: 'suffix', meaning: '…的／相關事物' }
      ],
      tipHighlight: { text: 'sub-', role: 'prefix' },
      tipBody: '＝在…之下，mar＝海洋，sub-mar-ine 表示「在海面之下的、潛水艇」。'
    },
    telecommunication: {
      phonetic: '[͵tɛləkə͵mjunəˋkeʃən]',
      pos: 'n.',
      zh: '電信；遠距通訊',
      segments: [
        { text: 'tele', role: 'prefix', meaning: '遠距離' },
        { text: 'com', role: 'prefix', meaning: '共同' },
        { text: 'munic', role: 'root', meaning: '交流、共享' },
        { text: 'ation', role: 'suffix', meaning: '名詞字尾' }
      ],
      tipHighlight: { text: 'tele-', role: 'prefix' },
      tipBody: '＝遠距離，tele-com-munic-ation 表示「遠距離的通訊交流、電信」。'
    },
    plenty: {
      phonetic: '[ˋplɛntɪ]',
      pos: 'n./pron./adv.',
      zh: '豐富；大量；足夠；充分地',
      segments: [
        { text: 'plen', role: 'root', meaning: '滿、充裕' },
        { text: 'ty', role: 'suffix', meaning: '名詞字尾（狀態／性質）' }
      ],
      tipHighlight: { text: 'plen', role: 'root' },
      tipBody: '＝滿、充裕，-ty＝名詞字尾，plen-ty 本義為「充裕、大量 (n.)」，亦延伸作代名詞與副詞「足夠、非常」。'
    }
  };

  // 常見英文「字首」對照表（依字長降序比對，優先匹配最長有效字首）
  const PREFIX_LIST = [
    ['counter', '相反、對抗'], ['contra', '相反、對立'], ['circum', '周圍、環繞'],
    ['extra', '超出、之外'], ['inter', '在…之間'], ['intra', '在…之內'],
    ['intro', '向內'], ['macro', '宏觀、大'], ['micro', '微觀、小'],
    ['multi', '多、複數'], ['super', '超級、上方'], ['trans', '跨越、轉移'],
    ['ultra', '極端、超過'], ['under', '在…之下、不足'], ['anti', '反對、對抗'],
    ['auto', '自己、自動'], ['bene', '好、善'], ['equi', '相等、平衡'],
    ['fore', '在先、預先'], ['hemi', '一半'], ['hyper', '過度、極高'],
    ['hypo', '過低、在下'], ['mono', '單一'], ['omni', '全部、無所不'],
    ['over', '過度、在上方'], ['para', '在旁、輔助'], ['poly', '多、眾多'],
    ['post', '在…之後'], ['pseudo', '偽、假'], ['semi', '半、部分'],
    ['tele', '遠距離'], ['dis', '否定、分離'], ['mis', '錯誤地'],
    ['non', '非、無'], ['out', '超越、向外'], ['pre', '預先、在前'],
    ['pro', '向前、支持'], ['sub', '在…之下、次級'], ['sus', '在下方支撐'],
    ['sym', '共同、一起'], ['syn', '共同、同時'], ['tri', '三'],
    ['uni', '單一、統一'], ['com', '共同、完全'], ['con', '共同、一起'],
    ['col', '共同（con-變形）'], ['cor', '共同（con-變形）'], ['mal', '壞、不良'],
    ['neo', '新'], ['per', '貫穿、徹底'], ['mid', '中間'],
    ['ab', '離開、偏離'], ['ad', '朝向、加強'], ['bi', '雙、二'],
    ['co', '共同、協力'], ['de', '向下、去除'], ['em', '使成為、進入'],
    ['en', '使成為、進入'], ['ex', '向外、前任'], ['il', '否定、不'],
    ['im', '否定、不'], ['in', '否定、不／向內'], ['ir', '否定、不'],
    ['re', '再次、回頭'], ['un', '否定、反轉']
  ];

  // 常見英文「字尾」對照表（含詞性提示與中文意義，依長度降序）
  const SUFFIX_LIST = [
    ['ization', '名詞字尾（…化）', 'n.'], ['isation', '名詞字尾（…化）', 'n.'],
    ['ability', '名詞字尾（…的能力）', 'n.'], ['ibility', '名詞字尾（…的能力）', 'n.'],
    ['ational', '形容詞字尾（與…有關的）', 'adj.'], ['fulness', '名詞字尾（充滿…的狀態）', 'n.'],
    ['lessness', '名詞字尾（缺乏…的狀態）', 'n.'], ['ology', '名詞字尾（…學科）', 'n.'],
    ['graphy', '名詞字尾（書寫／記錄）', 'n.'], ['metry', '名詞字尾（測量法）', 'n.'],
    ['cracy', '名詞字尾（統治／制度）', 'n.'], ['phobia', '名詞字尾（恐懼症）', 'n.'],
    ['ation', '名詞字尾（行為或過程）', 'n.'], ['ition', '名詞字尾（行為或狀態）', 'n.'],
    ['ative', '形容詞字尾（具有…傾向的）', 'adj.'], ['itive', '形容詞字尾（具有…性質的）', 'adj.'],
    ['ingly', '副詞字尾（令人…地）', 'adv.'], ['wards', '副詞字尾（朝…方向）', 'adv.'],
    ['ment', '名詞字尾（行為／結果）', 'n.'], ['ness', '名詞字尾（性質／狀態）', 'n.'],
    ['tion', '名詞字尾（動作／狀態）', 'n.'], ['sion', '名詞字尾（動作／狀態）', 'n.'],
    ['able', '形容詞字尾（可…的）', 'adj.'], ['ible', '形容詞字尾（可…的）', 'adj.'],
    ['ical', '形容詞字尾（…的）', 'adj.'], ['ious', '形容詞字尾（充滿…的）', 'adj.'],
    ['eous', '形容詞字尾（具…性質的）', 'adj.'], ['less', '形容詞字尾（無…的）', 'adj.'],
    ['ship', '名詞字尾（關係／身分）', 'n.'], ['hood', '名詞字尾（時期／狀態）', 'n.'],
    ['ward', '副詞/形容詞字尾（朝向…）', 'adv.'], ['ance', '名詞字尾（性質／狀態）', 'n.'],
    ['ence', '名詞字尾（性質／狀態）', 'n.'], ['ify', '動詞字尾（使…化）', 'v.'],
    ['ize', '動詞字尾（使成為…）', 'v.'], ['ise', '動詞字尾（使成為…）', 'v.'],
    ['ate', '動詞/形容詞字尾（使…／具…的）', 'v./adj.'], ['ful', '形容詞字尾（充滿…的）', 'adj.'],
    ['ous', '形容詞字尾（多…的／具…的）', 'adj.'], ['ive', '形容詞字尾（有…傾向的）', 'adj.'],
    ['ent', '形容詞字尾', 'adj.'], ['ant', '形容詞/名詞字尾', 'adj.'],
    ['ary', '形容詞/名詞字尾（相關的）', 'adj.'], ['ory', '形容詞/名詞字尾（場所／性質）', 'adj.'],
    ['ery', '名詞字尾（場所／行為）', 'n.'], ['ity', '名詞字尾（性質／程度）', 'n.'],
    ['ist', '名詞字尾（專家／主義者）', 'n.'], ['ism', '名詞字尾（主義／學說）', 'n.'],
    ['dom', '名詞字尾（領域／狀態）', 'n.'], ['ial', '形容詞字尾（…的）', 'adj.'],
    ['ion', '名詞字尾（動作／狀態）', 'n.'], ['ish', '形容詞字尾（略帶…的）', 'adj.'],
    ['ine', '形容詞/名詞字尾（…的）', 'adj.'], ['ing', '分詞／動名詞字尾', 'n./adj.'],
    ['al', '形容詞字尾（…的）', 'adj.'], ['ic', '形容詞字尾（…的）', 'adj.'],
    ['ly', '副詞字尾（…地）', 'adv.'], ['er', '名詞字尾（執行者／比較級）', 'n.'],
    ['or', '名詞字尾（執行者／器具）', 'n.'], ['ty', '名詞字尾（狀態／性質）', 'n.'],
    ['ed', '過去分詞／形容詞字尾', 'adj.'], ['en', '動詞/形容詞字尾（使…）', 'v.']
  ];

  // 常見拉丁／希臘核心字根意義對照表
  const ROOT_DICT = {
    cred: '相信', credit: '信用、相信', differ: '不同、差別', fer: '攜帶、傳遞',
    port: '搬運、港口', dict: '說、宣告', spect: '看、觀察', spic: '看',
    vis: '看、視覺', vid: '看見', aud: '聽', struct: '建造、結構',
    tract: '拉、引', duct: '引導、帶領', duc: '引導', mit: '送、派遣',
    miss: '送、派遣', scrib: '書寫', script: '寫下、文字', graph: '寫、畫',
    gram: '文字、記錄', bio: '生命', geo: '地球、土地', chron: '時間',
    phon: '聲音', log: '言語、學說', psych: '心靈、精神', therm: '熱',
    hydr: '水', act: '行動、做', ag: '做、推動', fac: '做、製造',
    fact: '做、事實', fect: '做、影響', fic: '做、製造', cap: '抓取、容納',
    capt: '抓取', cept: '拿取、接受', cip: '拿取', ced: '走、讓步',
    ceed: '前進', cess: '行走', clud: '關閉', clus: '關閉',
    cur: '跑、發生', curs: '流動、跑', fin: '結束、界限', flect: '彎曲',
    flex: '彎曲、靈活', form: '形狀、構成', fort: '強壯、力量', frag: '破碎',
    fract: '斷裂', gen: '產生、種類', grad: '步、等級', gress: '行走、邁步',
    ject: '投擲、拋出', junct: '連接', jur: '法律、發誓', just: '正義、法律',
    lect: '選擇、閱讀', leg: '法律、讀', loc: '地方、位置', luc: '光、明亮',
    lum: '光', man: '手', mar: '海洋', mem: '記憶',
    migr: '遷移', min: '小、少', mob: '移動', mot: '移動、推動',
    mov: '移動', mut: '改變', nat: '出生、天生', nation: '國家、民族',
    nav: '船、航行', nom: '名字、法則', not: '記號、知道', nov: '新',
    oper: '工作、操作', opt: '選擇、最佳', ord: '順序、秩序', ordin: '常規、順序',
    part: '部分、分開', pass: '通過、感受', pat: '承受、情感', ped: '腳、兒童',
    pel: '推動', puls: '驅動', pend: '懸掛、依靠', pens: '秤重、花費',
    plic: '折疊', pon: '放置', pos: '放置、位置', poss: '能夠、力量',
    press: '壓', prim: '第一、首要', prob: '檢驗、證明', punct: '點、刺',
    quer: '尋求、詢問', quir: '詢問', quest: '探索、問題', rupt: '打破、斷裂',
    sci: '知道、知識', sect: '切割', sens: '感覺', sent: '感覺、想法',
    seq: '跟隨', serv: '保持、服務', sign: '記號、標誌', simil: '相似',
    sist: '站立、堅持', sta: '站立、穩定', stat: '站立、狀態', stitut: '建立',
    strict: '拉緊、限制', tact: '接觸', tang: '觸碰', tain: '握住、保持',
    ten: '握住、維持', tend: '伸展、趨向', tens: '拉緊', term: '界限、終點',
    terr: '土地', test: '見證、測試', text: '編織、文本', tort: '扭曲',
    vac: '空', val: '價值、強壯', ven: '來', vent: '來、發生',
    vers: '轉動', vert: '轉向', via: '道路', vict: '征服、勝利',
    vinc: '征服', viv: '活、生命', vit: '生命', voc: '聲音、呼喚',
    volv: '滾動、旋轉', volut: '轉動', believ: '相信', comfort: '舒適、安慰',
    agree: '同意', respons: '回應、負責', stand: '站立', munic: '交流、共享',
    viron: '環繞', friend: '朋友', lead: '引導、領導', happy: '快樂',
    happi: '快樂', care: '關心、細心', help: '幫助', use: '使用',
    power: '力量', peace: '和平', beauty: '美麗', beauti: '美麗',
    wonder: '驚奇', success: '成功', value: '價值', valu: '價值',
    reason: '理性、理由', sustain: '維持', develop: '發展', govern: '治理',
    manage: '管理', achieve: '達成', improve: '改善', require: '要求',
    create: '創造', creat: '創造', effect: '效果', active: '活躍',
    inform: '告知、訊息', organ: '組織、器官', educ: '教育、引導', gener: '產生、世代',
    popul: '人民、大眾', relat: '關聯', aware: '察覺', consci: '意識',
    depend: '依靠', appear: '出現', connect: '連接', estimate: '估計',
    forget: '忘記', regret: '後悔', prefer: '偏好', refer: '提及、參考',
    control: '控制', travel: '旅行', profit: '獲利', limit: '限制',
    benefit: '益處', commit: '承諾、投入', admit: '承認、准許', permit: '允許',
    plen: '滿、充裕'
  };

  // 非名詞字尾 -ty 防誤拆清單（多為形容詞字尾 -y 或數字詞，避免誤標為名詞字尾）
  const NO_TY_NOUN_WORDS = new Set([
    'empty', 'dirty', 'pretty', 'guilty', 'salty', 'tasty', 'mighty', 'nasty',
    'rusty', 'dusty', 'misty', 'frosty', 'thirsty', 'crafty', 'lofty', 'hefty',
    'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety',
    'party', 'fatty', 'witty', 'petty', 'chatty', 'gritty', 'nutty', 'shifty', 'nifty'
  ]);

  // 不適合拆解字首的短單字白名單（避免誤把 inch 拆成 in + ch）
  const NO_PREFIX_WORDS = new Set([
    'inch', 'into', 'index', 'india', 'inner', 'iron', 'item', 'icon', 'idea',
    'red', 'read', 'real', 'rest', 'rent', 'rich', 'ring', 'rise', 'risk', 'road', 'room',
    'unit', 'under', 'until', 'uncle', 'union', 'use', 'user', 'used',
    'pre', 'pro', 'per', 'pen', 'pet', 'part', 'pass', 'past', 'path', 'plan', 'play', 'plus',
    'come', 'code', 'cold', 'cost', 'core', 'copy', 'coin', 'cook', 'cool',
    'desk', 'deal', 'deep', 'dear', 'debt', 'data', 'date', 'dark', 'day',
    'dish', 'disk', 'dirt', 'dive', 'diet', 'door', 'down', 'done',
    'miss', 'mist', 'mind', 'mine', 'milk', 'mile', 'mix',
    'sub', 'sum', 'sun', 'suit', 'sure', 'such', 'super',
    'over', 'open', 'only', 'once', 'onto', 'out', 'our',
    'exit', 'exam', 'eye', 'end', 'enter', 'entry', 'enjoy',
    'auto', 'area', 'able', 'about', 'above', 'after', 'again', 'agree'
  ]);

  /**
   * 判斷字串是否為單一純英文單字（允許連字號，不含空白）
   */
  function isSingleEnglishWord(raw) {
    const clean = String(raw || '').trim().replace(/^[^a-zA-Z]+|[^a-zA-Z]+$/g, '');
    return /^[a-zA-Z]{2,34}$/.test(clean);
  }

  /**
   * 萃取單一乾淨英文單字
   */
  function normalizeEnglishWord(raw) {
    return String(raw || '').trim().replace(/^[^a-zA-Z]+|[^a-zA-Z]+$/g, '');
  }

  /**
   * 在根部字串中嘗試查找已知字根中文意義
   */
  function lookupRootMeaning(stem) {
    const low = stem.toLowerCase();
    if (ROOT_DICT[low]) return ROOT_DICT[low];
    // 嘗試移除末尾單一連結母音（如 a/i/o/e）再比對字根
    if (low.length >= 4 && /[aeiou]$/.test(low)) {
      const trimmed = low.slice(0, -1);
      if (ROOT_DICT[trimmed]) return ROOT_DICT[trimmed];
    }
    // 嘗試補回結尾 e（例如 believ -> believe / valu -> value）
    if (ROOT_DICT[low + 'e']) return ROOT_DICT[low + 'e'];
    // 嘗試去除重複子音（例如 forgett -> forget / regrett -> regret）
    if (low.length >= 4 && /([bcdfghjklmnpqrstvwxyz])\1$/.test(low)) {
      const undoubled = low.slice(0, -1);
      if (ROOT_DICT[undoubled]) return ROOT_DICT[undoubled];
    }
    return '';
  }

  /**
   * 針對任意英文單字進行「字首／字根／字尾」分析
   * @param {string} rawWord
   * @param {object} [externalData] 可選：外部翻譯釋義或 AI 回傳的詞素資訊
   * @returns {object|null}
   */
  function analyzeWord(rawWord, externalData = null) {
    const word = normalizeEnglishWord(rawWord);
    if (!word || !/^[a-zA-Z]{2,34}$/.test(word)) return null;
    const lower = word.toLowerCase();

    // 1. 若 AI 已直接提供合法詞素分段，優先驗證並沿用（確保分段串起來等於原單字）
    if (externalData && Array.isArray(externalData.morphemes) && externalData.morphemes.length > 0) {
      const joined = externalData.morphemes.map((m) => String(m.text || '')).join('').toLowerCase();
      if (joined === lower) {
        const segments = externalData.morphemes.map((m) => ({
          text: String(m.text || ''),
          role: ['prefix', 'root', 'suffix'].includes(m.role) ? m.role : 'root',
          meaning: String(m.meaning || '').trim()
        }));
        const tipInfo = buildMemoryTipFromSegments(word, segments, externalData.zh || externalData.translation || '', externalData.tipHighlight, externalData.tipBody);
        return {
          word,
          lower,
          phonetic: externalData.phonetic || '',
          pos: externalData.pos || '',
          zh: externalData.zh || '',
          segments,
          tipHighlight: tipInfo.tipHighlight,
          tipBody: tipInfo.tipBody,
          source: 'ai'
        };
      }
    }

    // 2. 優先查詢精選教科書核心詞典
    if (CURATED_LEXICON[lower]) {
      const item = CURATED_LEXICON[lower];
      return {
        word: lower,
        lower,
        phonetic: item.phonetic,
        pos: item.pos,
        zh: item.zh,
        segments: item.segments.map((s) => ({ ...s })),
        tipHighlight: { ...item.tipHighlight },
        tipBody: item.tipBody,
        source: 'curated'
      };
    }

    // 3. 演算法自動拆解：依序辨識「字首 (紅)」「字尾 (綠)」「字根 (藍)」
    let remain = lower;
    const prefixes = [];
    const suffixes = [];

    // 3a. 嘗試匹配字首（最多 2 層，例如 re + con + struct）
    if (!NO_PREFIX_WORDS.has(lower) && remain.length >= 5) {
      for (let pass = 0; pass < 2; pass++) {
        let matched = null;
        for (const [pText, pMeaning] of PREFIX_LIST) {
          if (remain.startsWith(pText) && remain.length - pText.length >= 3) {
            // 若為 2 字元字首（如 in/re/de/un），需確認剩餘部分至少 4 字元或命中已知字根，避免過度誤拆
            const rest = remain.slice(pText.length);
            const hasKnownRoot = Boolean(lookupRootMeaning(rest) || ROOT_DICT[rest.slice(0, 4)]);
            if (pText.length <= 2 && rest.length < 4 && !hasKnownRoot) continue;
            // 避免把雙子音字根硬切（如 in + n... 以外的特殊情況）
            matched = { text: pText, role: 'prefix', meaning: pMeaning };
            remain = rest;
            break;
          }
        }
        if (!matched) break;
        prefixes.push(matched);
        if (remain.length < 5) break;
      }
    }

    // 3b. 嘗試匹配字尾（最多 2 層，並結合已知詞性交叉驗證，避免非名詞誤拆 -ty/-er/-or）
    const knownPosRaw = String(externalData?.pos || '').toLowerCase();
    const hasKnownPos = Boolean(knownPosRaw);
    const allowsNoun = !hasKnownPos || /\bn\./.test(knownPosRaw);
    const allowsAdj = !hasKnownPos || /\badj\./.test(knownPosRaw);
    const allowsAdv = !hasKnownPos || /\badv\./.test(knownPosRaw);

    let inferredPos = '';
    if (remain.length >= 4) {
      for (let pass = 0; pass < 2; pass++) {
        let matched = null;
        for (const [sText, sMeaning, sPos] of SUFFIX_LIST) {
          if (remain.endsWith(sText) && remain.length - sText.length >= 3) {
            const stem = remain.slice(0, remain.length - sText.length);
            // 防止形容詞 -y / 數字詞誤拆成名詞字尾 -ty
            if (sText === 'ty' && (NO_TY_NOUN_WORDS.has(lower) || !allowsNoun)) continue;
            // 若外部字典已明確提供詞性，且為 2 字元短字尾但詞性不符（例如副詞／形容詞不誤套名詞字尾），直接略過
            if (sText.length <= 2 && hasKnownPos) {
              if (sPos === 'n.' && !allowsNoun) continue;
              if (sPos === 'adj.' && !allowsAdj) continue;
              if (sPos === 'adv.' && !allowsAdv) continue;
            }
            // 避免短字尾誤拆普通字（如 -al 拆動物名、-er 拆 water）
            if (sText.length <= 2 && stem.length < 4 && !lookupRootMeaning(stem)) continue;
            matched = { text: sText, role: 'suffix', meaning: sMeaning };
            if (!inferredPos && sPos) inferredPos = sPos;
            remain = stem;
            break;
          }
        }
        if (!matched) break;
        suffixes.unshift(matched);
        if (remain.length < 4) break;
      }
    }

    // 3c. 中間保留核心作為字根（藍）
    const rootMeaning = lookupRootMeaning(remain);
    const segments = [
      ...prefixes,
      { text: remain, role: 'root', meaning: rootMeaning || '核心字幹' },
      ...suffixes
    ];

    const zhHint = externalData?.zh || '';
    const tipInfo = buildMemoryTipFromSegments(lower, segments, zhHint);

    return {
      word: lower,
      lower,
      phonetic: externalData?.phonetic || '',
      pos: externalData?.pos || inferredPos,
      zh: zhHint,
      segments,
      tipHighlight: tipInfo.tipHighlight,
      tipBody: tipInfo.tipBody,
      source: 'heuristic'
    };
  }

  /**
   * 依據詞素拆解結果自動組裝「記憶技巧」彩色重點與公式說明
   */
  function buildMemoryTipFromSegments(word, segments, zhMeaning = '', customHighlight = null, customBody = '') {
    if (customHighlight && customBody) {
      return { tipHighlight: customHighlight, tipBody: customBody };
    }

    const rootSeg = segments.find((s) => s.role === 'root');
    const prefixSeg = segments.find((s) => s.role === 'prefix');
    const suffixSeg = segments[segments.length - 1]?.role === 'suffix' ? segments[segments.length - 1] : null;
    const hyphenated = segments.map((s) => s.text).join('-');
    const shortZh = String(zhMeaning || '').split(/[（(；;，,]/)[0].trim();

    // 若字根有明確拉丁/希臘語源意義，優先高亮藍字字根（如同圖中 incredible 的 cred）
    if (rootSeg && rootSeg.meaning && rootSeg.meaning !== '核心字幹') {
      const partsDesc = segments
        .filter((s) => s !== rootSeg && s.meaning)
        .map((s) => `${s.role === 'prefix' ? `${s.text}-` : `-${s.text}`}＝${s.meaning}`)
        .join('，');
      const meaningTail = shortZh ? `，${hyphenated} 表示「${shortZh}」。` : `，組合為 ${hyphenated}。`;
      return {
        tipHighlight: { text: rootSeg.text, role: 'root' },
        tipBody: `＝${rootSeg.meaning}${partsDesc ? `，${partsDesc}` : ''}${meaningTail}`
      };
    }

    // 其次若含有明確字尾，高亮綠字字尾（如同圖中 indifferent 的 -ent）
    if (suffixSeg && suffixSeg.meaning) {
      const prefixNote = prefixSeg ? `${prefixSeg.text}-＝${prefixSeg.meaning}，` : '';
      const meaningTail = shortZh ? `，${hyphenated} 表示「${shortZh}」。` : `，組合為 ${hyphenated}。`;
      return {
        tipHighlight: { text: `-${suffixSeg.text}`, role: 'suffix' },
        tipBody: `＝${suffixSeg.meaning}，${prefixNote}${rootSeg ? `${rootSeg.text} 為核心詞幹` : ''}${meaningTail}`
      };
    }

    // 若含有字首，高亮紅字字首
    if (prefixSeg && prefixSeg.meaning) {
      const meaningTail = shortZh ? `，${hyphenated} 表示「${shortZh}」。` : `，組合為 ${hyphenated}。`;
      return {
        tipHighlight: { text: `${prefixSeg.text}-`, role: 'prefix' },
        tipBody: `＝${prefixSeg.meaning}${meaningTail}`
      };
    }

    // 單純基礎詞根單字
    return {
      tipHighlight: { text: word, role: 'root' },
      tipBody: shortZh ? ` 為基礎核心詞彙，表示「${shortZh}」。` : ' 為獨立基礎詞彙，可直接搭配例句記憶。'
    };
  }

  /**
   * 取得精選推薦詞清單（供介面快捷示範按鈕使用）
   */
  function getSampleWords() {
    return ['incredible', 'indifferent', 'transportation', 'predictable', 'irresponsible', 'international'];
  }

  window.KZMorphemeEngine = {
    analyzeWord,
    isSingleEnglishWord,
    normalizeEnglishWord,
    getSampleWords,
    CURATED_LEXICON
  };
})();
