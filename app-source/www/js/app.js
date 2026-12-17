/* 组卷宝 · 界面与交互 */
(function () {
  'use strict';
  const SC = window.SC;
  const S = SC.store;
  const APP_VERSION = (window.ZJB_APP && window.ZJB_APP.version) || '2.6.0';

  const HOME = 'home', BANKS = 'banks', REVIEW = 'review', BANK_DETAIL = 'bank-detail', IMPORT = 'import', QUIZ = 'quiz', RESULT = 'result';
  const SCREEN_IDS = {
    home: 'screen-home', banks: 'screen-banks', review: 'screen-review',
    'bank-detail': 'screen-bank-detail', import: 'screen-import', quiz: 'screen-quiz', result: 'screen-result'
  };
  const TAB_SCREENS = { home: true, banks: true, review: true };
  const SCOPES = [
    { id: 'all', label: '全部' },
    { id: 'unseen', label: '未做过' },
    { id: 'wrong', label: '错题' },
    { id: 'favorite', label: '收藏' }
  ];
  const TYPES = SC.TYPES;
  const BUCKETS = SC.BUCKETS;
  const FORMAT_NAMES = { json: 'JSON', csv: 'CSV / TSV', text: '纯文本', pdf: 'PDF', split: '题目 + 答案分卷' };

  const ui = {
    screen: '',
    stack: [],
    sheetOpen: false,
    modalOpen: false,
    modalCb: null,
    lightboxOpen: false,
    quizDraft: [],
    quizTimerId: null,
    bankView: { bankId: null, search: '', module: 'all', type: 'all', expandedKey: null },
    import: { text: '', filename: '', parsed: null, error: null, mode: 'new', name: '', previewExpanded: false, pdfBusy: false },
    pickerMode: 'import',
    result: null,
    reviewTab: 'wrong',
    reviewExpanded: null,
    poolDraw: null
  };

  /* ============================================================
     通用工具
     ============================================================ */
  function $(id) { return document.getElementById(id); }
  function screenEl(name) { return $(SCREEN_IDS[name]); }
  function firstChar(s) { s = String(s || '题').trim(); return s ? s.charAt(0) : '题'; }
  function typeLabel(type) { return SC.typeLabel(type); }

  function preserveScroll(el, fn) {
    const top = el ? el.scrollTop : 0;
    fn();
    if (el) {
      el.scrollTop = top;
      requestAnimationFrame(function () { if (el) el.scrollTop = top; });
    }
  }

  function applyTheme() {
    const pref = S.state.settings.theme || 'auto';
    let resolved = pref;
    if (pref === 'auto') {
      const mq = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)');
      resolved = mq && mq.matches ? 'dark' : 'light';
    }
    document.documentElement.dataset.theme = resolved;
    document.documentElement.dataset.themeSetting = pref;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', resolved === 'dark' ? '#050A13' : '#F3F6FB');
    if (window.AndroidBridge && typeof AndroidBridge.setTheme === 'function') {
      try { AndroidBridge.setTheme(resolved); } catch (e) { /* 忽略：非安卓环境 */ }
    }
  }
  function applyFont() {
    document.documentElement.dataset.font = S.state.settings.fontScale === 'large' ? 'large' : 'normal';
  }

  function copyText(text, okMsg) {
    if (window.DesktopBridge && typeof DesktopBridge.copyText === 'function') {
      try {
        Promise.resolve(DesktopBridge.copyText(String(text))).then(function () {
          SC.toast(okMsg || '已复制到剪贴板', 'success');
        }).catch(function () { fallbackCopy(text, okMsg); });
        return;
      } catch (e) { /* 回退到浏览器方式 */ }
    }
    if (window.AndroidBridge && typeof AndroidBridge.copyText === 'function') {
      try {
        AndroidBridge.copyText(String(text));
        SC.toast(okMsg || '已复制到剪贴板', 'success');
      } catch (e) {
        SC.toast('复制失败', 'error');
      }
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(String(text)).then(function () {
        SC.toast(okMsg || '已复制到剪贴板', 'success');
      }).catch(function () { fallbackCopy(text, okMsg); });
      return;
    }
    fallbackCopy(text, okMsg);
  }
  function fallbackCopy(text, okMsg) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      SC.toast(okMsg || '已复制到剪贴板', 'success');
    } catch (e) {
      SC.toast('复制失败', 'error');
    }
    ta.remove();
  }

  function sanitizeFilename(name) {
    const s = String(name || '文件').replace(/[\\/:*?"<>|\r\n]+/g, '_').trim().slice(0, 70);
    return s || '文件';
  }

  function saveTextFile(filename, content, mime) {
    const fname = sanitizeFilename(filename);
    if (window.DesktopBridge && typeof DesktopBridge.saveFile === 'function') {
      try {
        Promise.resolve(DesktopBridge.saveFile(fname, mime || 'text/plain', String(content))).then(function (res) {
          if (res && res.ok) SC.toast('已导出：' + fname, 'success');
          else if (res && res.canceled) { /* 用户取消了另存为 */ }
          else SC.toast('导出失败：' + ((res && res.error) || '未知错误'), 'error');
        }).catch(function (e) {
          SC.toast('导出失败：' + (e && e.message ? e.message : '未知错误'), 'error');
        });
        return true;
      } catch (e) {
        SC.toast('导出失败：' + (e && e.message ? e.message : '未知错误'), 'error');
        return false;
      }
    }
    if (window.AndroidBridge && typeof AndroidBridge.saveFile === 'function') {
      try {
        const msg = AndroidBridge.saveFile(fname, mime || 'text/plain', String(content));
        if (msg && (String(msg).indexOf('保存失败') === 0 || String(msg).indexOf('操作失败') === 0)) {
          SC.toast(String(msg), 'error');
          return false;
        }
        SC.toast(msg || ('已保存到 下载/组卷宝/' + fname), 'success');
        return true;
      } catch (e) {
        SC.toast('保存失败：' + (e && e.message ? e.message : '未知错误'), 'error');
        return false;
      }
    }
    try {
      const blob = new Blob([String(content)], { type: (mime || 'text/plain') + ';charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fname;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1200);
      SC.toast('已导出：' + fname, 'success');
      return true;
    } catch (e) {
      SC.toast('导出失败：' + (e && e.message ? e.message : '未知错误'), 'error');
      return false;
    }
  }

  function pickFile(mode) {
    ui.pickerMode = mode || 'import';
    if (window.AndroidBridge && typeof AndroidBridge.pickFile === 'function') {
      try {
        AndroidBridge.pickFile(ui.pickerMode);
      } catch (e) {
        SC.toast('无法打开文件选择器', 'error');
      }
    } else {
      const input = $('file-picker');
      if (input) {
        input.value = '';
        input.click();
      }
    }
  }

  /* ============================================================
     导航 / 底部栏
     ============================================================ */
  function renderNav() {
    const nav = $('bottom-nav');
    if (!nav) return;
    const items = [
      { id: HOME, label: '组卷', icon: 'paper' },
      { id: BANKS, label: '题库', icon: 'library' },
      { id: REVIEW, label: '复习', icon: 'review' }
    ];
    nav.innerHTML = items.map(function (it) {
      return '<button class="nav-item ' + (ui.screen === it.id ? 'active' : '') + '" data-action="nav-tab" data-tab="' + it.id + '">' +
        SC.icon(it.icon) + '<span>' + it.label + '</span></button>';
    }).join('');
  }

  function showScreen(name, opts) {
    opts = opts || {};
    const prev = ui.screen;
    if (prev === QUIZ && name !== QUIZ) stopQuizTimer();
    if (document.activeElement && typeof document.activeElement.blur === 'function' && !opts.keepFocus) {
      try { document.activeElement.blur(); } catch (e) { /* ignore */ }
    }
    ui.screen = name;
    const all = document.querySelectorAll('#screens .screen');
    for (let i = 0; i < all.length; i++) {
      all[i].classList.toggle('active', all[i].id === SCREEN_IDS[name]);
    }
    const nav = $('bottom-nav');
    if (TAB_SCREENS[name]) {
      nav.classList.remove('hidden');
      renderNav();
    } else {
      nav.classList.add('hidden');
    }
    const el = screenEl(name);
    if (el && !opts.keepScroll) el.scrollTop = 0;
  }

  function renderTab(tab) {
    if (tab === HOME) renderHome();
    else if (tab === BANKS) renderBanks();
    else if (tab === REVIEW) renderReview();
  }

  function navigateToTab(tab) {
    if (!TAB_SCREENS[tab]) tab = HOME;
    ui.stack = [];
    closeSheet();
    showScreen(tab);
    renderTab(tab);
  }

  /** 返回某个标签页并清空栈 */
  function returnTo(target) {
    if (!TAB_SCREENS[target]) target = HOME;
    ui.stack = [];
    closeSheet();
    showScreen(target);
    renderTab(target);
  }

  function handleBack() {
    if (ui.lightboxOpen) { closeLightbox(); return true; }
    if (ui.modalOpen) { closeModal(); return true; }
    if (ui.sheetOpen) { closeSheet(); return true; }
    if (ui.screen === QUIZ) { openQuizExitSheet(); return true; }
    if (ui.screen === RESULT) {
      const target = ui.stack.length ? ui.stack.pop() : (ui.result && ui.result.mode === 'history' ? REVIEW : HOME);
      returnTo(target);
      return true;
    }
    if (ui.screen && !TAB_SCREENS[ui.screen]) {
      const target = ui.stack.length ? ui.stack.pop() : HOME;
      returnTo(target);
      return true;
    }
    if (ui.screen !== HOME) {
      navigateToTab(HOME);
      return true;
    }
    return false;
  }

  /* ============================================================
     通用弹层：Sheet / Modal / Lightbox
     ============================================================ */
  function mountSheet(html) {
    const root = $('sheet-root');
    root.innerHTML = '<div class="sheet-backdrop" data-action="close-sheet"></div><div class="sheet" role="dialog" aria-modal="true">' + html + '</div>';
    void root.offsetWidth;
    root.classList.add('open');
    ui.sheetOpen = true;
    const sheet = root.querySelector('.sheet');
    if (sheet) sheet.scrollTop = 0;
  }
  function closeSheet() {
    const root = $('sheet-root');
    if (!ui.sheetOpen && !root.classList.contains('open')) { root.innerHTML = ''; return; }
    root.classList.remove('open');
    ui.sheetOpen = false;
    setTimeout(function () {
      if (!root.classList.contains('open')) root.innerHTML = '';
    }, 300);
  }

  function mountModal(html) {
    const root = $('modal-root');
    root.innerHTML = '<div class="modal-backdrop" data-action="modal-cancel"></div><div class="modal" role="dialog" aria-modal="true">' + html + '</div>';
    void root.offsetWidth;
    root.classList.add('open');
    ui.modalOpen = true;
  }
  function closeModal() {
    const root = $('modal-root');
    root.classList.remove('open');
    ui.modalOpen = false;
    ui.modalCb = null;
    setTimeout(function () {
      if (!root.classList.contains('open')) root.innerHTML = '';
    }, 260);
  }
  function openConfirm(opts) {
    opts = opts || {};
    ui.modalCb = typeof opts.onConfirm === 'function' ? opts.onConfirm : null;
    mountModal(
      '<h2>' + SC.esc(opts.title || '确认操作') + '</h2>' +
      '<p>' + (opts.message ? SC.esc(opts.message).replace(/\n/g, '<br>') : '') + '</p>' +
      '<div class="modal-actions">' +
        '<button type="button" class="btn-cancel" data-action="modal-cancel">' + SC.esc(opts.cancelText || '取消') + '</button>' +
        '<button type="button" class="btn-ok ' + (opts.danger ? 'danger' : '') + '" data-action="modal-ok">' + SC.esc(opts.confirmText || '确定') + '</button>' +
      '</div>'
    );
  }
  function openAlert(opts) {
    opts = opts || {};
    ui.modalCb = typeof opts.onConfirm === 'function' ? opts.onConfirm : null;
    mountModal(
      '<h2>' + SC.esc(opts.title || '提示') + '</h2>' +
      '<p>' + (opts.message ? SC.esc(opts.message).replace(/\n/g, '<br>') : '') + '</p>' +
      '<div class="modal-actions">' +
        '<button type="button" class="btn-ok" style="flex:1" data-action="modal-ok">' + SC.esc(opts.confirmText || '知道了') + '</button>' +
      '</div>'
    );
  }
  function openPromptModal(opts) {
    opts = opts || {};
    mountModal(
      '<h2>' + SC.esc(opts.title || '输入内容') + '</h2>' +
      (opts.message ? '<p>' + SC.esc(opts.message) + '</p>' : '') +
      '<input type="text" class="modal-input" id="modal-input" maxlength="' + (opts.maxlength || 40) + '" placeholder="' + SC.esc(opts.placeholder || '') + '" value="' + SC.esc(opts.value || '') + '" autocomplete="off">' +
      '<div class="modal-actions">' +
        '<button type="button" class="btn-cancel" data-action="modal-cancel">取消</button>' +
        '<button type="button" class="btn-ok" data-action="modal-ok">' + SC.esc(opts.confirmText || '保存') + '</button>' +
      '</div>'
    );
    ui.modalCb = function () {
      const input = $('modal-input');
      const v = input ? input.value.trim() : '';
      if (!v) {
        SC.toast(opts.emptyText || '请输入内容', 'error');
        if (input) input.focus();
        return false;
      }
      if (typeof opts.onConfirm === 'function') opts.onConfirm(v);
      return true;
    };
    setTimeout(function () {
      const input = $('modal-input');
      if (input) { try { input.focus(); input.select(); } catch (e) { /* ignore */ } }
    }, 120);
  }

  function openLightbox(src, title) {
    if (!src) return;
    const root = $('lightbox-root');
    root.innerHTML =
      '<div class="lightbox" role="dialog" aria-modal="true">' +
        '<div class="lightbox-top">' +
          '<span class="lightbox-title">' + SC.esc(title || '查看图片') + '</span>' +
          '<button type="button" class="lightbox-btn" data-action="lightbox-zoom">' + SC.icon('zoom', 'ic-sm') + ' <span id="lb-zoom-text">放大</span></button>' +
          '<button type="button" class="lightbox-btn icon" data-action="close-lightbox" aria-label="关闭">' + SC.icon('close') + '</button>' +
        '</div>' +
        '<div class="lightbox-stage" id="lightbox-stage"><img id="lightbox-img" src="' + SC.esc(src) + '" alt="' + SC.esc(title || '题目图片') + '"></div>' +
        '<div class="lightbox-hint">点“放大”可查看细节 · 放大后可上下左右拖动浏览</div>' +
      '</div>';
    void root.offsetWidth;
    root.classList.add('open');
    ui.lightboxOpen = true;
  }
  function closeLightbox() {
    const root = $('lightbox-root');
    root.classList.remove('open');
    ui.lightboxOpen = false;
    setTimeout(function () {
      if (!root.classList.contains('open')) root.innerHTML = '';
    }, 220);
  }

  /* ============================================================
     HOME
     ============================================================ */
  function currentHomeMode() { return S.state.settings.homeMode === 'train' ? 'train' : 'paper'; }
  function sameTypeSet(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return b.every(function (t) { return a.indexOf(t) >= 0; });
  }

  function getHomeConfig(bank) {
    if (!bank) return { bankId: '', modules: [], types: [], scope: 'all', count: 10 };
    const ld = S.state.lastConfig;
    const raw = (ld && ld.bankId === bank.id) ? ld : { bankId: bank.id, modules: [], types: [], scope: 'all', count: Math.min(10, bank.questions.length || 10) };
    return S.resolveConfig(bank, raw);
  }
  function setHomeConfig(bank, cfg) {
    const clean = S.resolveConfig(bank, cfg);
    S.state.lastConfig = clean;
    S.save();
    return clean;
  }
  function clampTrainCount(bank, cfg) {
    const total = S.computeCounts(bank, cfg).total;
    if (total > 0 && cfg.count > total) cfg.count = total;
    return cfg;
  }
  function getPaperConfig(bank) {
    if (!bank) return S.resolvePaperConfig(null, null);
    const ld = S.state.lastPaperConfig;
    const raw = (ld && ld.bankId === bank.id) ? ld : null;
    return S.resolvePaperConfig(bank, raw);
  }
  function setPaperConfig(bank, cfg) {
    const clean = S.resolvePaperConfig(bank, cfg);
    S.state.lastPaperConfig = {
      bankId: clean.bankId,
      modules: clean.modules.slice(),
      scope: clean.scope,
      counts: { choice: clean.counts.choice, fill: clean.counts.fill, judge: clean.counts.judge, essay: clean.counts.essay }
    };
    S.save();
    return clean;
  }

  function renderHomeQuick(cfg, available) {
    if (!available) return '';
    const cands = [];
    [5, 10, 20].forEach(function (n) { if (n < available) cands.push(n); });
    cands.push(available);
    return cands.map(function (n) {
      return '<button type="button" class="quick-chip ' + (cfg.count === n ? 'active' : '') + '" data-action="count-set" data-n="' + n + '">' + (n === available ? '全部 ' + n : n + ' 道') + '</button>';
    }).join('');
  }
  function renderHomeCountHint(cfg, available) {
    if (!available) {
      return '<div class="inline-warn">' + SC.icon('alert', 'ic-sm') + '<span>当前筛选条件下没有题目，请调整模块、题型或范围。</span></div>';
    }
    if (cfg.count > available) {
      return '<div class="inline-warn">' + SC.icon('alert', 'ic-sm') + '<span>当前范围只有 ' + available + ' 道题，你设置了 ' + cfg.count + ' 道。请减少数量，或放宽模块 / 题型 / 范围筛选。</span></div>';
    }
    const mins = Math.max(1, Math.ceil(cfg.count * 1.2));
    const hasEssay = cfg.types.indexOf('essay') >= 0;
    return '<div class="inline-ok">' + SC.icon('sparkle', 'ic-sm') + '<span>将随机抽取 ' + cfg.count + ' 道题 · 约 ' + mins + ' 分钟完成 · 答完立刻看解析' + (hasEssay ? ' · 大题对照参考答案自评' : '') + '</span></div>';
  }
  function renderHomeCTA(cfg, available) {
    let can = available > 0 && cfg.count <= available;
    let label;
    if (!available) label = '当前范围没有题目';
    else if (!can) label = '题量不足 · 最多可抽 ' + available + ' 道';
    else label = '开始训练 · ' + cfg.count + ' 道';
    return '<button type="button" class="primary-cta" data-action="start-quiz" ' + (can ? '' : 'disabled') + '>' +
      '<span class="cta-main">' + SC.esc(label) + '</span>' +
      '<span class="cta-arrow">' + SC.icon('arrowRight') + '</span></button>';
  }
  function updateHomeCountUI(bank, cfg, available, skipInput) {
    const hint = $('home-count-hint');
    if (hint) hint.innerHTML = renderHomeCountHint(cfg, available);
    const cta = $('home-cta-wrap');
    if (cta) cta.innerHTML = renderHomeCTA(cfg, available);
    const quick = $('home-quick');
    if (quick) quick.innerHTML = renderHomeQuick(cfg, available);
    const input = $('count-input');
    if (input && !skipInput) input.value = cfg.count;
    const slider = $('count-slider');
    if (slider) {
      slider.max = String(Math.max(1, available));
      slider.value = String(Math.min(Math.max(1, cfg.count), Math.max(1, available)));
    }
  }

  /* ---------- 随机组卷首页辅助 ---------- */
  function paperCheck(bank, cfg) {
    const avail = S.computePaperCounts(bank, cfg);
    let totalReq = 0;
    const shortages = [];
    BUCKETS.forEach(function (b) {
      const n = cfg.counts[b.id] || 0;
      totalReq += n;
      if (n > avail.buckets[b.id]) shortages.push({ id: b.id, label: b.label, want: n, have: avail.buckets[b.id] });
    });
    return { avail: avail, totalReq: totalReq, shortages: shortages };
  }
  function paperMinutes(counts) {
    return Math.max(1, Math.ceil((counts.choice || 0) * 1.2 + (counts.fill || 0) * 1.5 + (counts.judge || 0) * 0.9 + (counts.essay || 0) * 6));
  }
  function renderPaperCountRows(bank, cfg, avail) {
    return BUCKETS.map(function (b) {
      const n = cfg.counts[b.id] || 0;
      const av = avail.buckets[b.id] || 0;
      const over = n > av;
      const sub = b.id === 'choice' ? (function () {
        const parts = [];
        if (avail.byType.single) parts.push('单选 ' + avail.byType.single);
        if (avail.byType.multiple) parts.push('多选 ' + avail.byType.multiple);
        return parts.length ? '<span class="pc-sub">' + parts.join(' · ') + '</span>' : '';
      })() : '';
      return '<div class="paper-count-row ' + (over ? 'over' : '') + '" data-pcrow="' + b.id + '">' +
        '<div class="pc-info"><div class="pc-name">' + b.label + '</div><div class="pc-avail">可用 <b>' + av + '</b> 题 ' + sub + '</div></div>' +
        '<div class="pc-ctl">' +
          '<button type="button" class="stepper small" data-action="paper-step" data-kind="' + b.id + '" data-delta="-1" aria-label="减少' + b.label + '">−</button>' +
          '<input class="paper-count-input" id="paper-count-' + b.id + '" data-kind="' + b.id + '" type="number" inputmode="numeric" pattern="[0-9]*" min="0" max="999" value="' + n + '" aria-label="' + b.label + '数量" autocomplete="off">' +
          '<button type="button" class="stepper small" data-action="paper-step" data-kind="' + b.id + '" data-delta="1" aria-label="增加' + b.label + '">＋</button>' +
        '</div>' +
      '</div>';
    }).join('');
  }
  function renderPaperHint(bank, cfg) {
    const chk = paperCheck(bank, cfg);
    if (!chk.totalReq) {
      return '<div class="inline-warn">' + SC.icon('alert', 'ic-sm') + '<span>请至少为一种题型设置数量，例如选择题 10 道、填空题 5 道。</span></div>';
    }
    if (chk.shortages.length) {
      const text = chk.shortages.map(function (s) { return s.label + '可用 ' + s.have + ' 题、需要 ' + s.want + ' 题'; }).join('；');
      return '<div class="inline-warn">' + SC.icon('alert', 'ic-sm') + '<span>题量超出可用范围：' + SC.esc(text) + '。请减少数量或调整模块 / 出题范围。</span></div>';
    }
    const parts = BUCKETS.filter(function (b) { return (cfg.counts[b.id] || 0) > 0; }).map(function (b) { return b.label + ' ' + cfg.counts[b.id]; });
    const mins = paperMinutes(cfg.counts);
    return '<div class="inline-ok">' + SC.icon('sparkle', 'ic-sm') + '<span>将随机生成 ' + chk.totalReq + ' 题试卷（' + parts.join(' · ') + '）· 约 ' + mins + ' 分钟 · 按选择 → 填空 → 判断 → 大题排版，交卷后客观题自动判分，大题对照参考答案自评</span></div>';
  }
  function renderPaperCTA(bank, cfg) {
    const chk = paperCheck(bank, cfg);
    let can = chk.totalReq > 0 && !chk.shortages.length;
    let label;
    if (!chk.totalReq) label = '请设置各题型数量';
    else if (chk.shortages.length) label = '题量超出可用范围，请调整';
    else label = '生成试卷 · 共 ' + chk.totalReq + ' 题';
    return '<button type="button" class="primary-cta" data-action="start-paper" ' + (can ? '' : 'disabled') + '>' +
      '<span class="cta-main">' + SC.esc(label) + '</span>' +
      '<span class="cta-arrow">' + SC.icon('paper') + '</span></button>';
  }
  function updatePaperFeedbackUI(bank, cfg) {
    const hint = $('paper-hint');
    if (hint) hint.innerHTML = renderPaperHint(bank, cfg);
    const cta = $('paper-cta-wrap');
    if (cta) cta.innerHTML = renderPaperCTA(bank, cfg);
    const chk = paperCheck(bank, cfg);
    document.querySelectorAll('#home-paper-rows [data-pcrow]').forEach(function (row) {
      const k = row.getAttribute('data-pcrow');
      row.classList.toggle('over', (cfg.counts[k] || 0) > chk.avail.buckets[k]);
    });
  }

  function renderPaperSetup(bank, meta) {
    const cfg = getPaperConfig(bank);
    const chk = paperCheck(bank, cfg);
    const avail = chk.avail;
    const moduleChips = '<button type="button" class="chip ' + (cfg.modules.length === 0 ? 'active' : '') + '" data-action="paper-module" data-module="__all">全部 <span class="chip-count">' + avail.moduleTotal + '</span></button>' +
      meta.modules.map(function (m) {
        const n = avail.moduleCounts[m] || 0;
        const on = cfg.modules.indexOf(m) >= 0;
        return '<button type="button" class="chip ' + (on ? 'active' : '') + '" data-action="paper-module" data-module="' + SC.esc(m) + '" ' + (!n && !on ? 'disabled' : '') + '>' +
          SC.esc(m) + ' <span class="chip-count">' + n + '</span></button>';
      }).join('');
    const scopeChips = SCOPES.map(function (s) {
      const n = avail.scopeCounts[s.id] || 0;
      const on = cfg.scope === s.id;
      return '<button type="button" class="chip ' + (on ? 'active' : '') + '" data-action="paper-scope" data-scope="' + s.id + '" ' + (!n && !on ? 'disabled' : '') + '>' +
        s.label + ' <span class="chip-count">' + n + '</span></button>';
    }).join('');
    return '<div class="setup-block">' +
        '<div class="block-head"><div class="row-label"><span class="step-no">02</span> 各题型数量</div>' +
          '<button type="button" class="text-btn" data-action="paper-clear">清空数量</button>' +
        '</div>' +
        '<div class="paper-count-list" id="home-paper-rows">' + renderPaperCountRows(bank, cfg, avail) + '</div>' +
        '<div id="paper-hint" style="margin-top:12px">' + renderPaperHint(bank, cfg) + '</div>' +
      '</div>' +
      '<div class="setup-block">' +
        '<div class="block-head"><div class="row-label"><span class="step-no">03</span> 组卷范围</div>' +
          '<button type="button" class="text-btn" data-action="paper-module" data-module="__all">' + (cfg.modules.length ? '全选模块' : '全部模块') + '</button>' +
        '</div>' +
        '<div class="chips" style="margin-bottom:12px">' + moduleChips + '</div>' +
        '<div class="block-head" style="margin-bottom:9px"><span class="row-label" style="font-weight:600;color:var(--ink-2)">出题范围</span><span class="hint">与模块、各题型数量叠加</span></div>' +
        '<div class="chips scope-chips">' + scopeChips + '</div>' +
      '</div>' +
      '<div id="paper-cta-wrap">' + renderPaperCTA(bank, cfg) + '</div>';
  }

  function renderTrainSetup(bank, meta) {
    const cfg = getHomeConfig(bank);
    const counts = S.computeCounts(bank, cfg);
    const scopeCounts = S.computeScopeCounts(bank, cfg);
    const available = counts.total;
    const moduleTotal = Object.keys(counts.moduleCounts).reduce(function (s, k) { return s + counts.moduleCounts[k]; }, 0);

    const moduleChips = '<button type="button" class="chip ' + (cfg.modules.length === 0 ? 'active' : '') + '" data-action="home-module" data-module="__all">全部 <span class="chip-count">' + moduleTotal + '</span></button>' +
      meta.modules.map(function (m) {
        const n = counts.moduleCounts[m] || 0;
        const on = cfg.modules.indexOf(m) >= 0;
        return '<button type="button" class="chip ' + (on ? 'active' : '') + '" data-action="home-module" data-module="' + SC.esc(m) + '" ' + (!n && !on ? 'disabled' : '') + '>' +
          SC.esc(m) + ' <span class="chip-count">' + n + '</span></button>';
      }).join('');

    const typeChips = '<button type="button" class="chip ' + (cfg.types.length === 0 ? 'active' : '') + '" data-action="home-type" data-type="__all">混合 <span class="chip-count">' + counts.baseTotal + '</span></button>' +
      BUCKETS.map(function (b) {
        const n = b.types.reduce(function (s, t) { return s + (counts.baseTypeCounts[t] || 0); }, 0);
        const on = cfg.types.length > 0 && b.types.some(function (t) { return cfg.types.indexOf(t) >= 0; });
        return '<button type="button" class="chip ' + (on ? 'active' : '') + '" data-action="home-type" data-type="' + b.id + '" ' + (!n && !on ? 'disabled' : '') + '>' +
          b.short + ' <span class="chip-count">' + n + '</span></button>';
      }).join('');

    const scopeChips = SCOPES.map(function (s) {
      const n = scopeCounts[s.id] || 0;
      const on = cfg.scope === s.id;
      return '<button type="button" class="chip ' + (on ? 'active' : '') + '" data-action="home-scope" data-scope="' + s.id + '" ' + (!n && !on ? 'disabled' : '') + '>' +
        s.label + ' <span class="chip-count">' + n + '</span></button>';
    }).join('');

    const maxAvail = Math.max(1, available);
    const sliderVal = Math.min(Math.max(1, cfg.count), maxAvail);
    const pureHint = '<div class="train-pure-tip">纯题型训练：选择 / 填空 / 判断 / 大题可单独练；选“混合”则从全部题型中随机抽题。</div>';

    return '<div class="setup-block">' +
        '<div class="block-head"><div class="row-label"><span class="step-no">02</span> 训练题型</div><span class="hint">可纯题型，也可混合</span></div>' +
        '<div class="chips">' + typeChips + '</div>' +
        pureHint +
      '</div>' +
      '<div class="setup-block">' +
        '<div class="block-head"><div class="row-label"><span class="step-no">03</span> 知识模块</div>' +
          '<button type="button" class="text-btn" data-action="home-module" data-module="__all">' + (cfg.modules.length ? '全选' : '已全选') + '</button>' +
        '</div>' +
        '<div class="chips">' + moduleChips + '</div>' +
      '</div>' +
      '<div class="setup-block">' +
        '<div class="row-label" style="margin-bottom:10px"><span class="step-no">04</span> 抽题范围</div>' +
        '<div class="chips scope-chips">' + scopeChips + '</div>' +
      '</div>' +
      '<div class="count-panel">' +
        '<div class="count-top">' +
          '<div class="count-label">抽题数量</div>' +
          '<div class="count-available">当前范围可用 <b>' + available + '</b> 题</div>' +
        '</div>' +
        '<div class="count-control">' +
          '<button type="button" class="stepper" data-action="count-dec" aria-label="减少一题">−</button>' +
          '<input id="count-input" class="count-input" type="number" inputmode="numeric" pattern="[0-9]*" min="1" max="9999" value="' + cfg.count + '" aria-label="抽题数量">' +
          '<button type="button" class="stepper" data-action="count-inc" aria-label="增加一题">＋</button>' +
        '</div>' +
        '<input id="count-slider" class="range" type="range" min="1" max="' + maxAvail + '" step="1" value="' + sliderVal + '" ' + (available <= 0 ? 'disabled' : '') + ' aria-label="抽题数量滑块">' +
        '<div class="quick-counts" id="home-quick">' + renderHomeQuick(cfg, available) + '</div>' +
        '<div id="home-count-hint">' + renderHomeCountHint(cfg, available) + '</div>' +
      '</div>' +
      '<div id="home-cta-wrap">' + renderHomeCTA(cfg, available) + '</div>';
  }

  function renderHome() {
    const bank = S.getActiveBank();
    const el = screenEl(HOME);
    if (!bank) {
      el.innerHTML = '<div class="page"><div class="empty-card"><h3>还没有题库</h3><p>请先导入题库。</p></div></div>';
      return;
    }
    const mode = currentHomeMode();
    const meta = S.getBankMeta(bank);
    const today = S.state.daily[SC.todayKey()] || { answered: 0, correct: 0, essay: 0 };
    const todayTotal = (today.answered || 0) + (today.essay || 0);
    const stats = S.overallStats();
    const bankCount = S.getBanks().length;
    const session = S.getValidSession();
    const sessionCard = session ? (function () {
      const isPaper = session.meta && session.meta.type === 'paper';
      const answered = S.paperAnsweredCount(session);
      return '<div class="resume-card">' +
        '<div class="resume-info"><span class="pulse-dot"></span><div style="min-width:0">' +
          '<b>' + (isPaper ? '上次组卷还没交卷' : '上次练习还没做完') + '</b>' +
          '<span>' + SC.esc(session.title) + ' · 已答 ' + answered + ' / ' + session.items.length + ' 题</span>' +
        '</div></div>' +
        '<div class="resume-actions">' +
          '<button type="button" class="btn-small dark" data-action="resume-session">继续</button>' +
          '<button type="button" class="icon-btn" data-action="discard-session" aria-label="放弃上次进度">' + SC.icon('close', 'ic-sm') + '</button>' +
        '</div></div>';
    })() : '';

    const isPaper = mode === 'paper';
    const title = isPaper ? '今天，组一套<span class="accent-dot">？</span>' : '今天，练哪类<span class="accent-dot">？</span>';
    const sub = isPaper ? '设定选择题、填空题、判断题、大题各几道，随机生成一套试卷。' : '纯选择 / 纯填空 / 纯判断 / 大题专项，答完立刻看解析。';
    const modeTabs =
      '<div class="mode-tabs" role="tablist">' +
        '<button type="button" role="tab" class="mode-tab ' + (isPaper ? 'active' : '') + '" data-action="home-mode" data-mode="paper">' +
          '<span class="mt-ic">' + SC.icon('paper') + '</span><span class="mt-main"><b>随机组卷</b><small>定量抽题 · 生成试卷</small></span>' +
        '</button>' +
        '<button type="button" role="tab" class="mode-tab ' + (!isPaper ? 'active' : '') + '" data-action="home-mode" data-mode="train">' +
          '<span class="mt-ic">' + SC.icon('target') + '</span><span class="mt-main"><b>专项训练</b><small>纯选择 / 填空 / 判断 / 大题</small></span>' +
        '</button>' +
      '</div>';

    el.innerHTML =
      '<div class="page">' +
        '<header class="home-head">' +
          '<div>' +
            '<div class="eyebrow">组卷宝 <span class="eyebrow-dot"></span> PAPER & PRACTICE</div>' +
            '<h1 class="display-title">' + title + '</h1>' +
            '<p class="sub">' + sub + '</p>' +
          '</div>' +
          '<button type="button" class="icon-btn" data-action="open-settings" aria-label="设置">' + SC.icon('settings') + '</button>' +
        '</header>' +
        modeTabs +
        '<div class="stat-strip">' +
          '<div class="stat-mini"><b>' + bankCount + '</b><span>题库数量</span></div>' +
          '<div class="stat-mini"><b>' + todayTotal + '</b><span>今日已答</span></div>' +
          '<div class="stat-mini"><b>' + (stats.answered ? stats.accuracy + '%' : '—') + '</b><span>累计正确率</span></div>' +
        '</div>' +
        sessionCard +
        '<section class="setup-card">' +
          '<div class="setup-row">' +
            '<div class="row-label"><span class="step-no">01</span> 题库</div>' +
            '<button type="button" class="bank-select" data-action="pick-bank">' +
              '<b>' + SC.esc(bank.name) + '</b>' + SC.icon('chevronDown') +
            '</button>' +
          '</div>' +
          (isPaper ? renderPaperSetup(bank, meta) : renderTrainSetup(bank, meta)) +
        '</section>' +
        '<button type="button" class="import-tip" data-action="go-import">' +
          '<span class="import-tip-icon">' + SC.icon('upload', 'ic-sm') + '</span>' +
          '<div><b>导入自己的题库</b><span>支持选择 / 填空 / 判断 / 大题，JSON / CSV / PDF / 文本均可自助导入</span></div>' +
          SC.icon('chevronRight') +
        '</button>' +
      '</div>';
  }

  function renderHomeKeepScroll() {
    preserveScroll(screenEl(HOME), renderHome);
  }

  function openBankPickerSheet() {
    const activeId = S.state.activeBankId;
    const list = S.getBanks();
    const html =
      '<div class="sheet-head"><h2>选择题库</h2><button type="button" class="icon-btn" data-action="close-sheet" aria-label="关闭">' + SC.icon('close') + '</button></div>' +
      '<p class="sheet-sub">选一个题库作为当前组卷与训练的范围。内置题库和自助导入的题库都可以直接使用。</p>' +
      '<div class="sheet-list">' +
        list.map(function (b) {
          const on = b.id === activeId;
          return '<button type="button" class="sheet-bank-item ' + (on ? 'active' : '') + '" data-action="pick-bank-item" data-id="' + SC.esc(b.id) + '">' +
            '<span class="bank-glyph">' + SC.esc(firstChar(b.name)) + '</span>' +
            '<span class="sbi-main"><b>' + SC.esc(b.name) + '</b><span>' + b.questions.length + ' 题' + (b.builtin ? ' · 内置题库' : ' · 我的题库') + '</span></span>' +
            (on ? SC.icon('check') : '') +
          '</button>';
        }).join('') +
      '</div>' +
      '<div class="sheet-actions" style="margin-top:14px">' +
        '<button type="button" class="btn-ghost" style="width:100%;min-height:46px;border-radius:15px" data-action="manage-banks">' + SC.icon('library', 'ic-sm') + ' 管理题库</button>' +
      '</div>';
    mountSheet(html);
  }

  /* ============================================================
     BANKS
     ============================================================ */
  function renderBankCard(b, activeId) {
    const meta = S.getBankMeta(b);
    const on = b.id === activeId;
    const typeBits = TYPES.filter(function (t) { return meta.types[t] > 0; }).map(function (t) {
      return SC.typeLabel(t) + meta.types[t];
    }).join(' · ');
    return '<button type="button" class="bank-card ' + (b.builtin ? '' : 'custom') + ' ' + (on ? 'active-bank' : '') + '" data-action="open-bank" data-id="' + SC.esc(b.id) + '" data-from="banks">' +
      '<span class="bank-glyph">' + SC.esc(firstChar(b.name)) + '</span>' +
      '<span class="bc-main">' +
        '<span class="bc-title"><b>' + SC.esc(b.name) + '</b>' + (b.builtin ? '<span class="badge neutral">内置</span>' : '<span class="badge gold">我的</span>') + '</span>' +
        '<span class="bc-desc">' + SC.esc(b.description || (b.builtin ? '内置题库' : '自助导入题库')) + '</span>' +
        '<span class="bc-meta"><span class="meta-pill">' + meta.total + ' 题</span><span class="meta-pill">' + meta.modules.length + ' 模块</span>' + (typeBits ? '<span class="meta-pill">' + SC.esc(typeBits) + '</span>' : '') + '</span>' +
      '</span>' +
      '<span class="bc-side"><span class="bc-count">' + meta.total + '<small>题</small></span><span class="bc-use ' + (on ? 'on' : '') + '">' + (on ? '使用中' : '查看') + '</span></span>' +
    '</button>';
  }

  function renderBanks() {
    const active = S.getActiveBank();
    const el = screenEl(BANKS);
    const custom = S.state.customBanks;
    let activeCard = '';
    if (active) {
      const meta = S.getBankMeta(active);
      const st = S.bankStats(active);
      activeCard =
        '<section class="active-bank-card">' +
          '<div class="abc-label">CURRENT BANK · 当前题库</div>' +
          '<h2>' + SC.esc(active.name) + '</h2>' +
          '<p>' + SC.esc(active.description || '从当前题库中随机组卷，或按纯题型抽题训练。') + '</p>' +
          '<div class="abc-stats">' +
            '<div><b>' + meta.total + '</b><span>题目</span></div>' +
            '<div><b>' + meta.modules.length + '</b><span>模块</span></div>' +
            '<div><b>' + st.studied + ' / ' + meta.total + '</b><span>已练</span></div>' +
            '<div><b>' + (st.attempts ? st.accuracy + '%' : '—') + '</b><span>正确率</span></div>' +
          '</div>' +
          '<div class="abc-actions">' +
            '<button type="button" class="abc-main" data-action="use-bank" data-id="' + SC.esc(active.id) + '">去组卷 / 训练 ' + SC.icon('arrowRight', 'ic-sm') + '</button>' +
            '<button type="button" class="abc-ghost" data-action="open-bank" data-id="' + SC.esc(active.id) + '" data-from="banks">查看题目</button>' +
          '</div>' +
        '</section>';
    }
    const builtinCards = S.builtins.map(function (b) { return renderBankCard(b, active ? active.id : ''); }).join('');
    const customCards = custom.length ? custom.map(function (b) { return renderBankCard(b, active ? active.id : ''); }).join('') :
      '<div class="empty-card">' +
        '<div class="empty-ic">' + SC.icon('upload', 'ic-lg') + '</div>' +
        '<h3>还没有自己的题库</h3>' +
        '<p>把老师发的题库、平时整理的错题做成 JSON、CSV、PDF 或文本，支持选择、填空、判断、大题，导入后就能随机组卷或按题型抽题训练。</p>' +
        '<div class="empty-actions">' +
          '<button type="button" class="btn-primary-small" data-action="go-import">导入题库</button>' +
          '<button type="button" class="btn-ghost small" data-action="import-help">查看格式说明</button>' +
        '</div>' +
      '</div>';

    el.innerHTML =
      '<div class="page">' +
        '<header class="page-head">' +
          '<div><div class="eyebrow">LIBRARY</div><h1 class="display-title">题库</h1></div>' +
          '<button type="button" class="btn-primary-small" data-action="go-import">' + SC.icon('upload', 'ic-sm') + ' 导入题库</button>' +
        '</header>' +
        activeCard +
        '<section class="bank-section">' +
          '<div class="section-head"><h2>内置题库</h2><span>打开即可组卷 / 训练</span></div>' +
          builtinCards +
        '</section>' +
        '<section class="bank-section">' +
          '<div class="section-head"><h2>我的题库</h2><span>' + custom.length + ' 个</span></div>' +
          customCards +
        '</section>' +
        '<div class="format-hint-card">' +
          '<div class="fh-head">' + SC.icon('info', 'ic-sm') + '<b>自助导入格式</b></div>' +
          '<p>不用写程序：按模板准备好题目，导入前会先预览并提示问题；确认后即可随机组卷或按题型抽题训练，也支持追加到已有题库。</p>' +
          '<div class="fh-tags"><span>JSON · 推荐</span><span>CSV / TSV 表格</span><span>PDF 文档</span><span>TXT 文本模板</span><span>选择 / 填空 / 判断 / 大题</span></div>' +
          '<div class="empty-actions" style="justify-content:flex-start">' +
            '<button type="button" class="btn-ghost small" data-action="import-help">格式说明与示例</button>' +
            '<button type="button" class="btn-ghost small" data-action="go-import">去导入</button>' +
          '</div>' +
        '</div>' +
      '</div>';
  }

  /* ============================================================
     BANK DETAIL
     ============================================================ */
  function openBankDetail(bankId, from) {
    const bank = S.getBank(bankId);
    if (!bank) { SC.toast('题库不存在', 'error'); return; }
    ui.bankView = { bankId: bankId, search: '', module: 'all', type: 'all', expandedKey: null };
    ui.stack = [from && TAB_SCREENS[from] ? from : BANKS];
    showScreen(BANK_DETAIL);
    renderBankDetail();
  }

  function getFilteredBankQuestions(bank) {
    const v = ui.bankView;
    const kw = (v.search || '').trim().toLowerCase();
    return bank.questions.filter(function (q) {
      if (v.module !== 'all' && q.module !== v.module) return false;
      if (v.type !== 'all' && q.type !== v.type) return false;
      if (kw) {
        const hay = SC.questionSearchText(q).toLowerCase();
        if (hay.indexOf(kw) < 0) return false;
      }
      return true;
    });
  }

  function renderBankDetail() {
    const v = ui.bankView;
    const bank = S.getBank(v.bankId);
    if (!bank) { returnTo(BANKS); return; }
    const meta = S.getBankMeta(bank);
    const st = S.bankStats(bank);
    const mastery = S.bankMastery(bank);

    let masteryHtml = '';
    if (mastery.attempts > 0 || mastery.essayDone > 0) {
      masteryHtml = '<div class="mastery-card">' +
        '<div class="mastery-head"><b>模块掌握度</b><span>已练 ' + mastery.studied + ' / ' + mastery.total + ' 题' + (mastery.attempts > 0 ? ' · 正确率 ' + mastery.accuracy + '%' : '') + (mastery.essayDone > 0 ? ' · 大题 ' + mastery.essayDone + ' 道' : '') + '</span></div>' +
        mastery.modules.map(function (m) {
          const low = m.attempts > 0 && m.accuracy < 60;
          const w = m.attempts > 0 ? Math.min(100, m.accuracy) : 0;
          let val;
          if (m.attempts > 0) val = '正确率 ' + m.accuracy + '% · 已练 ' + m.studied + '/' + m.total + (m.essayDone > 0 ? ' · 大题 ' + m.essayDone + ' 道' : '');
          else if (m.essayDone > 0) val = '大题已练 ' + m.essayDone + ' 道 · 已练 ' + m.studied + '/' + m.total;
          else val = '尚未练习';
          return '<div class="mastery-row">' +
            '<span class="m-name">' + SC.esc(m.module) + '</span>' +
            '<span class="m-val">' + val + '</span>' +
            '<div class="mastery-bar"><i class="' + (low ? 'low' : '') + '" style="width:' + w + '%"></i></div>' +
          '</div>';
        }).join('') +
      '</div>';
    }

    const moduleChips = '<button type="button" class="chip ' + (v.module === 'all' ? 'active' : '') + '" data-action="bank-module" data-module="all">全部 <span class="chip-count">' + meta.total + '</span></button>' +
      meta.modules.map(function (m) {
        const n = bank.questions.filter(function (q) { return q.module === m; }).length;
        return '<button type="button" class="chip ' + (v.module === m ? 'active' : '') + '" data-action="bank-module" data-module="' + SC.esc(m) + '">' + SC.esc(m) + ' <span class="chip-count">' + n + '</span></button>';
      }).join('');
    const typeChips = '<button type="button" class="chip ' + (v.type === 'all' ? 'active' : '') + '" data-action="bank-type" data-type="all">全部题型</button>' +
      TYPES.filter(function (t) { return meta.types[t] > 0; }).map(function (t) {
        return '<button type="button" class="chip ' + (v.type === t ? 'active' : '') + '" data-action="bank-type" data-type="' + t + '">' + SC.typeLabel(t) + ' <span class="chip-count">' + meta.types[t] + '</span></button>';
      }).join('');

    const typeBits = TYPES.filter(function (t) { return meta.types[t] > 0; }).map(function (t) { return SC.typeLabel(t) + ' ' + meta.types[t]; }).join(' · ');

    screenEl(BANK_DETAIL).innerHTML =
      '<div class="page sub-page">' +
        '<div class="sub-topbar">' +
          '<button type="button" class="icon-btn bordered" data-action="back" aria-label="返回">' + SC.icon('arrowLeft') + '</button>' +
          '<span class="sub-title">题库详情</span>' +
          '<div class="topbar-right">' + (!bank.builtin ? '<button type="button" class="icon-btn" data-action="bank-menu" data-id="' + SC.esc(bank.id) + '" aria-label="题库操作">' + SC.icon('settings', 'ic-sm') + '</button>' : '') + '</div>' +
        '</div>' +
        '<section class="bank-hero">' +
          '<div class="eyebrow">' + (bank.builtin ? 'BUILT-IN BANK' : 'MY BANK') + '</div>' +
          '<h1>' + SC.esc(bank.name) + '</h1>' +
          '<p>' + SC.esc(bank.description || (bank.builtin ? '内置题库，可直接用于随机组卷与专项训练。' : '自助导入题库，可随时追加、导出或删除。')) + '</p>' +
          '<div class="bank-hero-stats">' +
            '<div><b>' + meta.total + '</b><span>道题</span></div>' +
            '<div><b>' + meta.modules.length + '</b><span>个模块</span></div>' +
            (typeBits ? '<div><span>' + SC.esc(typeBits) + '</span></div>' : '') +
            '<div><span>已练 ' + st.studied + ' 题' + (st.essayDone ? ' · 大题 ' + st.essayDone + ' 道' : '') + (st.attempts ? ' · 正确率 ' + st.accuracy + '%' : '') + '</span></div>' +
          '</div>' +
          '<div class="bank-hero-actions">' +
            '<button type="button" class="btn-primary" data-action="use-bank" data-id="' + SC.esc(bank.id) + '">' + (bank.id === S.state.activeBankId ? '已在使用 · 去组卷 / 训练' : '设为当前题库 · 去组卷 / 训练') + '</button>' +
            (bank.builtin ? '' : '<button type="button" class="btn-ghost" data-action="bank-menu" data-id="' + SC.esc(bank.id) + '">题库操作</button>') +
          '</div>' +
        '</section>' +
        masteryHtml +
        '<div class="bank-tools">' +
          '<div class="search-box">' + SC.icon('search') + '<input id="bank-search" type="search" placeholder="搜索题干、选项、答案或解析" value="' + SC.esc(v.search) + '" autocomplete="off"></div>' +
          '<div class="filter-scroll">' + moduleChips + '</div>' +
          '<div class="filter-scroll">' + typeChips + '</div>' +
        '</div>' +
        '<div id="bank-list-root">' + renderBankQuestionListHtml(bank) + '</div>' +
      '</div>';
  }

  function renderBankQuestionListHtml(bank) {
    const v = ui.bankView;
    const list = getFilteredBankQuestions(bank);
    const html = '<div class="list-count"><span>共 ' + list.length + ' 题</span><span>点击题目查看答案与解析</span></div>';
    if (!list.length) {
      return html + '<div class="empty-card"><div class="empty-ic">' + SC.icon('search', 'ic-lg') + '</div><h3>没有找到题目</h3><p>换个关键词，或清除模块、题型筛选后再试。</p><div class="empty-actions"><button type="button" class="btn-ghost small" data-action="bank-clear-filter">清除筛选</button></div></div>';
    }
    return html + '<div class="q-list">' + list.map(function (q) {
      const idx = bank.questions.indexOf(q) + 1;
      const key = S.qKey(bank.id, q.id);
      const fav = !!S.state.favorites[key];
      const expanded = v.expandedKey === q.id;
      return '<div class="q-item ' + (expanded ? 'expanded' : '') + '" data-qcard="' + SC.esc(q.id) + '">' +
        '<div class="q-item-head">' +
          '<div class="q-index">' + idx + '</div>' +
          '<div class="q-item-main" data-action="toggle-bank-q" data-qid="' + SC.esc(q.id) + '" role="button" tabindex="0">' +
            '<div class="q-item-meta"><span class="meta-module">' + SC.esc(q.module) + '</span>' + (q.source ? '<span class="meta-source">' + SC.esc(q.source) + '</span>' : '') +
              '<span class="badge ' + q.type + '">' + SC.typeLabel(q.type) + '</span></div>' +
            '<div class="q-item-stem ' + (expanded ? '' : 'clamp2') + '">' + SC.formatText(q.stem) + '</div>' +
          '</div>' +
          '<button type="button" class="icon-btn q-star ' + (fav ? 'active' : '') + '" data-action="toggle-bank-fav" data-key="' + SC.esc(key) + '" aria-label="收藏">' + SC.icon(fav ? 'starFill' : 'star', 'ic-sm') + '</button>' +
        '</div>' +
        (expanded ? '<div class="q-detail"><div class="q-detail-inner">' + renderQuestionDetail({ bank: bank, question: q, key: key }, { showPicked: false }) + '</div></div>' : '') +
      '</div>';
    }).join('') + '</div>';
  }

  function renderBankQuestionList() {
    const bank = S.getBank(ui.bankView.bankId);
    const root = $('bank-list-root');
    if (!bank || !root) return;
    root.innerHTML = renderBankQuestionListHtml(bank);
  }

  function renderBankDetailKeepScroll() {
    preserveScroll(screenEl(BANK_DETAIL), renderBankDetail);
  }

  function scrollToCard(containerId, attr, value) {
    setTimeout(function () {
      const root = $(containerId);
      if (!root) return;
      const cards = root.querySelectorAll('[' + attr + ']');
      for (let i = 0; i < cards.length; i++) {
        if (cards[i].getAttribute(attr) === value) {
          try { cards[i].scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) { /* ignore */ }
          break;
        }
      }
    }, 50);
  }

  function openBankMenuSheet(bankId) {
    const bank = S.getBank(bankId);
    if (!bank || bank.builtin) return;
    const html =
      '<div class="sheet-head"><h2>' + SC.esc(bank.name) + '</h2><button type="button" class="icon-btn" data-action="close-sheet" aria-label="关闭">' + SC.icon('close') + '</button></div>' +
      '<p class="sheet-sub">' + bank.questions.length + ' 道题 · 这些操作只影响这个自定义题库。</p>' +
      '<div class="sheet-actions">' +
        '<button type="button" class="sheet-action-row" data-action="rename-bank" data-id="' + SC.esc(bank.id) + '">' + SC.icon('edit') + '<span class="sar-main">重命名题库<span class="sar-sub">修改显示名称</span></span>' + SC.icon('chevronRight', 'ic-sm') + '</button>' +
        '<button type="button" class="sheet-action-row" data-action="export-bank" data-id="' + SC.esc(bank.id) + '">' + SC.icon('download') + '<span class="sar-main">导出题库<span class="sar-sub">下载为 JSON，可再次导入或分享</span></span>' + SC.icon('chevronRight', 'ic-sm') + '</button>' +
        '<button type="button" class="sheet-action-row danger" data-action="delete-bank" data-id="' + SC.esc(bank.id) + '">' + SC.icon('trash') + '<span class="sar-main">删除题库<span class="sar-sub">同时清除相关错题、收藏与记录</span></span>' + SC.icon('chevronRight', 'ic-sm') + '</button>' +
      '</div>';
    mountSheet(html);
  }

  /* ============================================================
     题目详情（题库 / 错题本 / 收藏 / 结果共用）
     ============================================================ */
  function questionImage(q) { return q.figure || q.image || ''; }

  function renderQuestionDetail(info, opts) {
    opts = opts || {};
    const q = info.question;
    const picked = Array.isArray(opts.picked) ? opts.picked : null;
    const src = questionImage(q);
    const title = q.module + (q.source ? ' · ' + q.source : '');
    let html = '';

    if (src) {
      html += '<figure class="figure-card" data-action="open-lightbox" data-src="' + SC.esc(src) + '" data-title="' + SC.esc(title) + '">' +
        '<img src="' + SC.esc(src) + '" alt="题目配图" loading="lazy" onerror="this.parentElement.style.display=\'none\'">' +
        '<figcaption>' + SC.icon('zoom') + ' 点击放大</figcaption></figure>';
    }

    if (q.type === 'fill') {
      const blanks = SC.fillBlanks(q);
      const detail = (picked && picked.length) ? SC.gradeFill(q, picked) : null;
      html += '<div class="qd-fill-answer">';
      blanks.forEach(function (alts, i) {
        const ok = detail ? !!detail.marks[i] : null;
        const userVal = picked ? String(picked[i] == null ? '' : picked[i]).trim() : '';
        html += '<div class="qd-fill-row ' + (ok === null ? '' : (ok ? 'ok' : 'bad')) + '">' +
          '<span class="fill-no">第 ' + (i + 1) + ' 空</span>' +
          '<b>' + SC.esc(fillBlankRef(q, i)) + '</b>' +
          (detail ? '<span class="qd-user ' + (ok ? 'green' : 'red') + '">你的答案：' + SC.esc(userVal || '未填') + ' ' + SC.icon(ok ? 'check' : 'x', 'ic-sm') + '</span>' : '') +
        '</div>';
      });
      html += '</div>';
    } else if (q.type === 'essay') {
      if (picked) {
        const userText = String(picked[0] == null ? '' : picked[0]).trim();
        html += '<div class="qd-essay-user"><div class="qd-explain-label">你的作答</div>' +
          '<div class="essay-user-text">' + (userText ? SC.formatText(userText) : '<span class="muted">（未作答）</span>') + '</div></div>';
      }
      html += '<div class="qd-essay-answer"><div class="qd-explain-label">参考答案</div>' +
        '<div class="essay-ref-text">' + (q.answer ? SC.formatText(q.answer) : '这道题暂时没有参考答案。') + '</div></div>';
      html += '<div class="qd-answer-line qd-essay-note"><span>题型 <b class="violet">大题</b></span><span>不自动判分，不进错题本，请对照参考答案自评</span></div>';
    } else {
      html += '<div class="qd-options">' + q.options.map(function (text, i) {
        const k = SC.optionKey(i);
        const isCorrect = q.answer.indexOf(k) >= 0;
        const isPicked = picked ? picked.indexOf(k) >= 0 : false;
        let cls = '';
        if (isPicked && !isCorrect) cls = ' wrong-pick';
        else if (isCorrect) cls = ' correct';
        const keyDisp = q.type === 'judge' ? (k === 'A' ? '✓' : '✕') : k;
        return '<div class="qd-option' + cls + '"><span class="qd-key">' + keyDisp + '</span><span>' + SC.formatText(text) + '</span></div>';
      }).join('') + '</div>';
      html += '<div class="qd-answer-line"><span>正确答案 <b>' + SC.esc(SC.answerDisplay(q.answer, q)) + '</b></span>';
      if (picked) {
        const ok = SC.arrayEq(picked, q.answer);
        html += '<span>你的答案 <b class="' + (ok ? 'green' : 'red') + '">' + SC.esc(SC.answerDisplay(picked, q)) + '</b></span>';
      }
      html += '</div>';
    }

    html += '<div class="qd-explain"><div class="qd-explain-label">' + SC.icon('sparkle', 'ic-sm') + (q.type === 'essay' ? ' 评分要点 / 解析' : ' 解析') + '</div>' +
      '<div class="qd-explain-text">' + (q.explanation ? SC.formatText(q.explanation) : '这道题暂时没有解析。') + '</div></div>';

    if (q.original) {
      html += '<div class="qd-tools"><button type="button" class="btn-ghost small" data-action="open-lightbox" data-src="' + SC.esc(q.original) + '" data-title="' + SC.esc('原题截图 · ' + title) + '">' + SC.icon('image', 'ic-sm') + ' 查看原题截图</button></div>';
    }
    return html;
  }

  /* ============================================================
     IMPORT
     ============================================================ */
  function freshImportState(extra) {
    const st = {
      splitMode: true,
      text: '',
      filename: '',
      qText: '',
      qFilename: '',
      aText: '',
      aFilename: '',
      parsed: null,
      error: null,
      mode: 'new',
      name: '',
      previewExpanded: false,
      pdfBusy: false,
      pdfSlot: ''
    };
    if (extra) Object.keys(extra).forEach(function (k) { st[k] = extra[k]; });
    return st;
  }

  function ensureImportState() {
    if (!ui.import) ui.import = freshImportState();
    else {
      const def = freshImportState();
      Object.keys(def).forEach(function (k) { if (ui.import[k] === undefined) ui.import[k] = def[k]; });
    }
    return ui.import;
  }

  function syncImportDom() {
    const im = ui.import;
    if (!im) return;
    const t = $('import-text');
    if (t) im.text = t.value;
    const q = $('import-q-text');
    if (q) im.qText = q.value;
    const a = $('import-a-text');
    if (a) im.aText = a.value;
    const n = $('import-name');
    if (n) im.name = n.value;
  }

  function openImport() {
    ui.import = freshImportState();
    const from = ui.screen && TAB_SCREENS[ui.screen] ? ui.screen : BANKS;
    ui.stack = [from];
    showScreen(IMPORT);
    renderImport();
  }

  function renderImportFeedback() {
    const im = ensureImportState();
    if (im.pdfBusy) {
      const what = im.pdfSlot === 'a' ? '答案 PDF' : (im.pdfSlot === 'q' ? '题目 PDF' : ' PDF');
      return '<div class="busy-banner">' + SC.icon('file', 'ic-sm') + '<span>正在离线提取' + what + '文字，请稍候…（页数较多时可能需要几秒）</span></div>';
    }
    return im.error ? '<div class="error-banner">' + SC.icon('alert', 'ic-sm') + '<span>' + SC.esc(im.error) + '</span></div>' : '';
  }

  function importCanParse(im) {
    if (!im || im.pdfBusy) return false;
    return im.splitMode ? !!(im.qText.trim() && im.aText.trim()) : !!im.text.trim();
  }

  function splitSlotHtml(im, slot) {
    const isQ = slot === 'q';
    const text = isQ ? im.qText : im.aText;
    const filename = isQ ? im.qFilename : im.aFilename;
    const busy = !!im.pdfBusy;
    const ph = isQ
      ? '把题目部分粘贴到这里，或点上方“选择题目文件”。\n\n推荐写法（纯文本 / TXT / PDF）：\n一、单项选择题\n1. 题干……\nA. ……  B. ……  C. ……  D. ……\n\n也可以用 [单选] / [多选] / [填空] / [判断] / [大题] 分块，或 JSON / CSV（题号,题型,模块,题干,选项A…）。题目部分可以先不写答案。'
      : '把答案部分粘贴到这里，或点上方“选择答案文件”。\n\n推荐写法：\n1. B\n2. A、B、C\n3. 8|8.0；10\n4. 错误\n5. （1）……（2）……\n解析：……\n\n按题号与题目自动匹配；也支持“1-5 BCADA”、“1.B 2.A 3.C”、CSV（题号,答案,解析）或 JSON（{"1":"B","2":"A"}）。';
    const label = isQ ? '题目' : '答案';
    return '<div class="import-editor-card split-card ' + (isQ ? 'split-q' : 'split-a') + '">' +
      '<div class="editor-head split-head">' +
        '<span class="split-title"><span class="split-no">' + (isQ ? '①' : '②') + '</span>' + label + '<span class="split-sub">' + (isQ ? '题干与选项，可先不写答案' : '按题号写答案，可附解析') + '</span></span>' +
        '<button type="button" class="text-btn" data-action="fill-split-template" data-slot="' + slot + '"' + (busy ? ' disabled' : '') + '>填入示例</button>' +
      '</div>' +
      '<div class="split-actions">' +
        '<button type="button" class="split-pick-btn" data-action="pick-import-slot" data-slot="' + slot + '"' + (busy ? ' disabled' : '') + '>' + SC.icon('file', 'ic-sm') + ' 选择' + label + '文件</button>' +
        '<button type="button" class="split-pick-btn" data-action="paste-clipboard" data-slot="' + slot + '"' + (busy ? ' disabled' : '') + '>' + SC.icon('clipboard', 'ic-sm') + ' 粘贴' + label + '</button>' +
      '</div>' +
      (filename ? '<div class="file-chip split-file-chip">' + SC.icon('file', 'ic-sm') + '<span>' + SC.esc(filename) + (busy && im.pdfSlot === slot ? ' · 读取中…' : '') + '</span>' + (busy ? '' : '<button type="button" data-action="clear-import-slot" data-slot="' + slot + '" aria-label="移除' + label + '文件">' + SC.icon('close', 'ic-sm') + '</button>') + '</div>' : '') +
      '<textarea id="import-' + slot + '-text" class="split-textarea" spellcheck="false" placeholder="' + SC.esc(ph).replace(/\n/g, '&#10;') + '"' + (busy ? ' readonly' : '') + '>' + SC.esc(text) + '</textarea>' +
      '<div class="editor-foot"><span id="import-' + slot + '-count">' + text.length + ' 字符</span><button type="button" class="text-btn" data-action="clear-import-slot" data-slot="' + slot + '"' + (busy ? ' disabled' : '') + '>清空</button></div>' +
    '</div>';
  }

  function singleEditorHtml(im) {
    const busy = !!im.pdfBusy;
    const ph = '在这里粘贴题库内容，或点上方“选择文件 / 填入模板”。\n\n支持选择题、填空题、判断题、大题四类题型，四种格式：\n· JSON：{"name":"题库名","questions":[...]}，type 可写 single/multiple/fill/judge/essay\n· CSV：第一行表头 type,module,stem,optionA,optionB,optionC,optionD,answer,explanation,...\n· 文本模板：[单选]/[多选]/[填空]/[判断]/[大题] 题干 + 答案：…（填空题多个空用；分隔，同一空多个写法用 | 分隔）\n· PDF：在“选择文件”里选 .pdf，按上面的文本模板排版即可（扫描图片 PDF 无法提取文字）';
    return '<div class="import-source-grid">' +
        '<button type="button" class="source-card primary-soft" data-action="pick-import-file" ' + (busy ? 'disabled' : '') + '><span class="source-icon">' + SC.icon('file') + '</span><b>选择文件</b><span>.json / .csv / .tsv / .txt / .pdf</span></button>' +
        '<button type="button" class="source-card" data-action="paste-clipboard" ' + (busy ? 'disabled' : '') + '><span class="source-icon">' + SC.icon('clipboard') + '</span><b>粘贴内容</b><span>从剪贴板读取文字</span></button>' +
      '</div>' +
      (im.filename ? '<div class="file-chip">' + SC.icon('file', 'ic-sm') + '<span>' + SC.esc(im.filename) + (busy ? ' · 读取中…' : '') + '</span>' + (busy ? '' : '<button type="button" data-action="clear-import" aria-label="移除文件">' + SC.icon('close', 'ic-sm') + '</button>') + '</div>' : '') +
      '<div class="import-editor-card">' +
        '<div class="editor-head"><span>题库内容</span><span class="template-links">填入模板：<button type="button" data-action="fill-template" data-kind="json">JSON</button><button type="button" data-action="fill-template" data-kind="csv">CSV</button><button type="button" data-action="fill-template" data-kind="text">文本 / PDF</button></span></div>' +
        '<textarea id="import-text" spellcheck="false" placeholder="' + SC.esc(busy ? '正在读取 PDF 并提取文字，请稍候…' : ph).replace(/\n/g, '&#10;') + '"' + (busy ? ' readonly' : '') + '>' + SC.esc(im.text) + '</textarea>' +
        '<div class="editor-foot"><span id="import-count">' + im.text.length + ' 字符</span><button type="button" class="text-btn" data-action="clear-import"' + (busy ? ' disabled' : '') + '>清空</button></div>' +
      '</div>';
  }

  function renderImportPreview() {
    const im = ui.import;
    const p = im.parsed;
    if (!p) return '';
    const tc = { single: 0, multiple: 0, fill: 0, judge: 0, essay: 0 };
    const modules = [];
    p.questions.forEach(function (q) {
      if (tc[q.type] !== undefined) tc[q.type]++;
      if (modules.indexOf(q.module) < 0) modules.push(q.module);
    });
    const activeBank = S.getActiveBank();
    const appendTarget = activeBank && !activeBank.builtin ? activeBank : null;
    const warnings = p.warnings || [];
    const samples = im.previewExpanded ? p.questions : p.questions.slice(0, 3);
    const tcBits = [];
    if (tc.single) tcBits.push('<span>单选 ' + tc.single + '</span>');
    if (tc.multiple) tcBits.push('<span>多选 ' + tc.multiple + '</span>');
    if (tc.fill) tcBits.push('<span>填空 ' + tc.fill + '</span>');
    if (tc.judge) tcBits.push('<span>判断 ' + tc.judge + '</span>');
    if (tc.essay) tcBits.push('<span>大题 ' + tc.essay + '</span>');
    const sampleHtml = samples.map(function (q, i) {
      let ansLine;
      if (q.type === 'fill') {
        ansLine = '参考答案：' + SC.truncate(SC.fillRefDisplay(q.answer), 90) + ' · 共 ' + SC.fillBlanks(q).length + ' 空';
      } else if (q.type === 'essay') {
        ansLine = '参考答案：' + SC.truncate(String(q.answer || '').replace(/\s+/g, ' '), 90) + ' · 大题（不自动判分）';
      } else {
        ansLine = '答案：' + SC.answerDisplay(q.answer, q) + ' · ' + q.options.length + ' 个选项';
      }
      return '<div class="sample-item">' +
        '<div class="sm-meta"><span class="badge ' + q.type + '">' + SC.typeFullLabel(q.type) + '</span><span class="badge neutral">' + SC.esc(q.module) + '</span>' + (q.source ? '<span class="hint">' + SC.esc(q.source) + '</span>' : '') + '</div>' +
        '<div class="sm-stem">' + SC.formatText(SC.truncate(q.stem, 140)) + '</div>' +
        '<div class="sm-ans">' + SC.esc(ansLine) + '</div>' +
      '</div>';
    }).join('');

    return '<div class="preview-card">' +
      '<div class="preview-head"><span class="ok-dot">' + SC.icon('check', 'ic-sm') + '</span><h2>解析成功 · 识别 ' + p.questions.length + ' 道题</h2></div>' +
      '<div class="preview-stats">' +
        '<span>格式：' + (FORMAT_NAMES[p.format] || '文本') + '</span>' +
        tcBits.join('') +
        '<span>' + modules.length + ' 个模块</span>' +
        (p.skipped ? '<span style="color:var(--red)">跳过 ' + p.skipped + ' 题</span>' : '') +
      '</div>' +
      (p.split ? '<div class="split-match-bar">' +
        SC.icon('check', 'ic-sm') + '<span>题目与答案自动匹配：成功 ' + p.questions.length + ' 题' +
        (p.answerStats ? ' · 使用答案 ' + p.answerStats.used + ' / ' + p.answerStats.total + ' 条' : '') +
        (p.answerStats && p.answerStats.unmatched ? ' · 未使用 ' + p.answerStats.unmatched + ' 条' : '') +
        (p.missingAnswers ? ' · 缺答案 ' + p.missingAnswers + ' 题（已跳过）' : '') + '</span></div>' : '') +
      (warnings.length ? '<details class="warn-details"><summary>' + warnings.length + ' 条提示（点击展开）</summary><ul>' + warnings.map(function (w) { return '<li>' + SC.esc(w) + '</li>'; }).join('') + '</ul></details>' : '') +
      '<label class="field-label" for="import-name">题库名称</label>' +
      '<input id="import-name" class="text-input" type="text" maxlength="30" placeholder="输入题库名称" value="' + SC.esc(im.name || p.name || '') + '" autocomplete="off">' +
      '<div class="mode-choice">' +
        '<label class="radio-card ' + (im.mode === 'new' ? 'active' : '') + '"><input type="radio" name="import-mode" value="new" ' + (im.mode === 'new' ? 'checked' : '') + '>新建题库 <span>导入后设为当前题库</span></label>' +
        (appendTarget ? '<label class="radio-card ' + (im.mode === 'append' ? 'active' : '') + '"><input type="radio" name="import-mode" value="append" ' + (im.mode === 'append' ? 'checked' : '') + '>追加到「' + SC.esc(appendTarget.name) + '」 <span>保留原题，合并到末尾</span></label>' : '') +
      '</div>' +
      '<div class="preview-sample">' +
        '<div class="sample-head"><span>题目预览</span>' + (p.questions.length > 3 ? '<button type="button" class="text-btn" data-action="toggle-preview-list">' + (im.previewExpanded ? '收起' : '展开全部 ' + p.questions.length + ' 题') + '</button>' : '<span class="hint">共 ' + p.questions.length + ' 题</span>') + '</div>' +
        '<div class="sample-list ' + (im.previewExpanded ? 'expanded' : '') + '">' + sampleHtml + '</div>' +
      '</div>' +
      '<button type="button" class="primary-cta compact" data-action="confirm-import"><span>确认导入 · ' + p.questions.length + ' 道题</span><span class="cta-arrow">' + SC.icon('check') + '</span></button>' +
    '</div>';
  }

  function renderImport() {
    const im = ensureImportState();
    const busy = !!im.pdfBusy;
    const canParse = importCanParse(im);
    const splitBody =
      '<div class="split-guide">' +
        '<span class="split-guide-text">' + SC.icon('sparkle', 'ic-sm') + ' 题目、答案各一份，按题号自动匹配；两份都支持 TXT / PDF / JSON / CSV，也可直接粘贴。</span>' +
        '<button type="button" class="text-btn" data-action="fill-split-both"' + (busy ? ' disabled' : '') + '>填入整套示例</button>' +
      '</div>' +
      splitSlotHtml(im, 'q') +
      splitSlotHtml(im, 'a');
    screenEl(IMPORT).innerHTML =
      '<div class="page sub-page">' +
        '<div class="sub-topbar">' +
          '<button type="button" class="icon-btn bordered" data-action="back" aria-label="返回">' + SC.icon('arrowLeft') + '</button>' +
          '<span class="sub-title">导入题库</span>' +
          '<div class="topbar-right"><button type="button" class="text-btn" data-action="import-help">格式说明</button></div>' +
        '</div>' +
        '<div class="import-intro">' +
          '<h1>把题库装进来</h1>' +
          '<p>自己导入题库时，把题目和答案分成两份分别填入：一份题目（题干、选项），一份答案（按题号）。系统解析后按题号自动匹配，也保留单份合并题库导入方式。</p>' +
        '</div>' +
        '<div class="import-mode-tabs" role="tablist">' +
          '<button type="button" class="import-mode-tab ' + (im.splitMode ? 'active' : '') + '" data-action="switch-import-split" data-split="1">题目 / 答案分开</button>' +
          '<button type="button" class="import-mode-tab ' + (!im.splitMode ? 'active' : '') + '" data-action="switch-import-split" data-split="0">单份合并导入</button>' +
        '</div>' +
        (im.splitMode ? splitBody : singleEditorHtml(im)) +
        '<button type="button" class="primary-cta compact" id="import-parse-btn" data-action="parse-import" ' + (canParse ? '' : 'disabled') + '><span>' + (im.splitMode ? '解析题目与答案' : '解析题库') + '</span><span class="cta-arrow">' + SC.icon('arrowRight') + '</span></button>' +
        '<div id="import-feedback">' + renderImportFeedback() + '</div>' +
        '<div id="import-preview-root">' + renderImportPreview() + '</div>' +
      '</div>';
  }

  function runParseImport(auto) {
    const im = ensureImportState();
    if (im.pdfBusy) return false;
    syncImportDom();
    let res;
    if (im.splitMode) {
      if (!im.qText.trim()) {
        im.parsed = null;
        im.error = '题目内容为空，请先选择题目文件、粘贴题目或填入示例。';
        updateImportAfterParse();
        return false;
      }
      if (!im.aText.trim()) {
        im.parsed = null;
        im.error = '答案内容为空，请先选择答案文件、粘贴答案或填入示例。';
        updateImportAfterParse();
        return false;
      }
      res = SC.parseSplitImport(im.qText, im.qFilename, im.aText, im.aFilename);
    } else {
      if (!im.text.trim()) {
        im.parsed = null;
        im.error = '内容为空，请先选择文件、粘贴内容或填入模板。';
        updateImportAfterParse();
        return false;
      }
      res = SC.parseImportText(im.text, im.filename);
    }
    if (!res.ok) {
      im.parsed = null;
      im.error = res.error || '解析失败，请检查格式。';
      updateImportAfterParse();
      return false;
    }
    im.parsed = res;
    im.error = null;
    im.mode = 'new';
    im.name = res.name || '导入题库';
    im.previewExpanded = false;
    updateImportAfterParse();
    if (auto) SC.toast(im.splitMode ? ('已匹配并解析 ' + res.questions.length + ' 道题') : ('已读取并解析 ' + res.questions.length + ' 道题'), 'success');
    return true;
  }

  function updateImportAfterParse(scrollToPreview) {
    const im = ui.import;
    const fb = $('import-feedback');
    if (fb) fb.innerHTML = renderImportFeedback();
    const pv = $('import-preview-root');
    if (pv) pv.innerHTML = renderImportPreview();
    const btn = $('import-parse-btn');
    if (btn) btn.disabled = im ? !importCanParse(im) : true;
    if (scrollToPreview) {
      setTimeout(function () {
        const el = $('import-preview-root');
        if (el && el.firstElementChild) {
          try { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { /* ignore */ }
        }
      }, 60);
    }
  }

  function updateImportEditorUI() {
    const im = ui.import;
    if (!im) return;
    const cnt = $('import-count');
    if (cnt) cnt.textContent = im.text.length + ' 字符';
    const qc = $('import-q-count');
    if (qc) qc.textContent = im.qText.length + ' 字符';
    const ac = $('import-a-count');
    if (ac) ac.textContent = im.aText.length + ' 字符';
    const btn = $('import-parse-btn');
    if (btn) btn.disabled = !importCanParse(im);
    const fb = $('import-feedback');
    if (fb) fb.innerHTML = '';
    const pv = $('import-preview-root');
    if (pv) pv.innerHTML = '';
  }

  async function pasteFromClipboard(slot) {
    try {
      let text = '';
      if (window.DesktopBridge && typeof DesktopBridge.readClipboard === 'function') {
        text = (await DesktopBridge.readClipboard()) || '';
      } else if (window.AndroidBridge && typeof AndroidBridge.readClipboard === 'function') {
        text = AndroidBridge.readClipboard() || '';
      } else if (navigator.clipboard && navigator.clipboard.readText) {
        text = await navigator.clipboard.readText();
      } else {
        throw new Error('not supported');
      }
      if (!text || !text.trim()) { SC.toast('剪贴板里没有文字'); return; }
      const im = ensureImportState();
      if (im.splitMode || slot === 'q' || slot === 'a') {
        const s = slot === 'a' ? 'a' : (slot === 'q' ? 'q' : 'q');
        im.splitMode = true;
        if (s === 'a') { im.aText = text; im.aFilename = ''; }
        else { im.qText = text; im.qFilename = ''; }
        im.parsed = null;
        im.error = null;
        im.pdfBusy = false;
        im.pdfSlot = '';
        renderImport();
        SC.toast('已粘贴到' + (s === 'a' ? '答案' : '题目') + '，' + (im.qText.trim() && im.aText.trim() ? '点“解析题目与答案”继续' : '请继续填入另一部分'));
        return;
      }
      im.text = text;
      im.filename = '';
      im.parsed = null;
      im.error = null;
      im.pdfBusy = false;
      renderImport();
      SC.toast('已从剪贴板粘贴内容，点“解析题库”继续');
    } catch (e) {
      SC.toast('读取剪贴板失败，请长按输入框手动粘贴', 'error');
    }
  }

  function confirmImport() {
    const im = ui.import;
    const p = im.parsed;
    if (!p) { SC.toast('请先解析题库', 'error'); return; }
    const nameInput = $('import-name');
    const name = ((nameInput ? nameInput.value : im.name) || '').trim();
    if (!name) {
      SC.toast('请填写题库名称', 'error');
      if (nameInput) nameInput.focus();
      return;
    }
    const target = S.getActiveBank();
    const wantAppend = im.mode === 'append' && target && !target.builtin;
    if (wantAppend) {
      const res = S.appendQuestions(target.id, p.questions);
      if (!res.ok) { SC.toast(res.error || '追加失败', 'error'); return; }
      SC.toast('已追加 ' + res.added + ' 道题到「' + target.name + '」', 'success');
      ui.bankView = { bankId: target.id, search: '', module: 'all', type: 'all', expandedKey: null };
      ui.stack = [BANKS];
      showScreen(BANK_DETAIL);
      renderBankDetail();
      return;
    }
    const res = S.addBank(name, p.questions, p.description || ('自助导入 · ' + p.questions.length + ' 题'));
    if (!res.ok) { SC.toast(res.error || '导入失败', 'error'); return; }
    S.setActiveBank(res.bank.id);
    S.state.lastConfig = null;
    S.save();
    SC.toast('已导入 ' + p.questions.length + ' 道题，已设为当前题库', 'success');
    navigateToTab(HOME);
  }

  function openImportHelpSheet() {
    const t = SC.TEMPLATES;
    const st = SC.SPLIT_TEMPLATES || { question: '', answer: '' };
    const html =
      '<div class="sheet-head"><h2>导入格式说明</h2><button type="button" class="icon-btn" data-action="close-sheet" aria-label="关闭">' + SC.icon('close') + '</button></div>' +
      '<p class="sheet-sub">默认是「题目 / 答案分开」导入：题目一份、答案一份，按题号自动匹配；也可以切到「单份合并导入」，在一份内容里同时写题干和答案。两种方式都支持 JSON、CSV/TSV、纯文本和 PDF，题型覆盖选择（单选/多选）、填空、判断、大题。每次导入都会先解析预览，确认后才写入题库；可新建题库，也可追加到当前的自定义题库。</p>' +
      '<div class="help-block">' +
        '<h3>题目 + 答案分开导入（默认）</h3>' +
        '<p><b>题目部分</b>：写题号、题干和选项，可以先不写答案。按题型分块时，用卷头（如 <b>一、单项选择题</b>、<b>二、填空题</b>）或 <b>[单选] / [多选] / [填空] / [判断] / [大题]</b> 标注；题干后逐行写 <b>A. … B. …</b> 选项。<br>' +
        '<b>答案部分</b>：每条写成 <b>题号. 答案</b>，例如 <b>1. B</b>、<b>2. A、B、C</b>、<b>3. 8|8.0；10</b>、<b>4. 错误</b>、<b>5. 参考答案（可多行）</b>；需要解析时另起一行写 <b>解析：……</b>。<br>' +
        '· 按题号自动匹配；两份都支持连续编号、每个题型部分重新从 1 编号，或按“第 1 章 / 第 2 章…”分章且各章题号从 1 重新开始（按“章节 + 题号”匹配）；无题型标记、无选项、无填空下划线的题目自动按大题处理；答案没写题号时按顺序一一对应。<br>' +
        '· 答案还支持简写：<b>1-5 BCADA</b>（连续题号串写）、<b>1.B 2.A 3.C</b>（一行多题）；也支持答案 CSV（<b>题号,答案,解析</b>）和 JSON（<b>{"1":"B","2":"A、C"}</b> 或 <b>[{"题号":1,"答案":"B"}]</b>）。<br>' +
        '· 题目部分支持 JSON / CSV（题号,题型,模块,题干,选项A…，可不含答案列）/ TXT / PDF；答案部分支持 TXT / PDF / CSV / JSON。文件都在本机离线解析。</p>' +
        '<div class="help-code">' + SC.esc('【题目示例】\n' + st.question) + '</div>' +
        '<div class="help-code">' + SC.esc('【答案示例】\n' + st.answer) + '</div>' +
        '<div class="help-copy-row"><button type="button" class="btn-ghost small" data-action="copy-template" data-kind="split-q">' + SC.icon('copy', 'ic-sm') + ' 复制题目示例</button><button type="button" class="btn-ghost small" data-action="copy-template" data-kind="split-a">' + SC.icon('copy', 'ic-sm') + ' 复制答案示例</button></div>' +
      '</div>' +
      '<div class="help-block">' +
        '<h3>① JSON（推荐）</h3>' +
        '<p>顶层包含 <b>name</b>（题库名）和 <b>questions</b>（题目数组）。也可以只提供一个题目数组。题目支持 <b>type、module、stem、options、answer、explanation、image、source</b> 字段。</p>' +
        '<div class="help-code">' + SC.esc(t.json) + '</div>' +
        '<div class="help-copy-row"><button type="button" class="btn-ghost small" data-action="copy-template" data-kind="json">' + SC.icon('copy', 'ic-sm') + ' 复制 JSON 示例</button></div>' +
      '</div>' +
      '<div class="help-block">' +
        '<h3>② CSV / TSV 表格</h3>' +
        '<p>第一行是表头：<b>type,module,stem,optionA,optionB,optionC,optionD,answer,explanation,image,source</b>。支持中文表头：题型、模块、题干、选项A…H、答案、解析、图片、来源。逗号、Tab、分号分隔均可，含逗号或换行的单元格请用英文双引号包住。</p>' +
        '<div class="help-code">' + SC.esc(t.csv) + '</div>' +
        '<div class="help-copy-row"><button type="button" class="btn-ghost small" data-action="copy-template" data-kind="csv">' + SC.icon('copy', 'ic-sm') + ' 复制 CSV 示例</button></div>' +
      '</div>' +
      '<div class="help-block">' +
        '<h3>③ 纯文本模板</h3>' +
        '<p>每题以 <b>[单选]</b>、<b>[多选]</b>、<b>[填空]</b>、<b>[判断]</b> 或 <b>[大题]</b>（也识别 [解答题] [简答题] [计算题] 等）开头，题干后写 <b>答案：</b> 与 <b>解析：</b>；选择题逐行写 <b>A. …</b> 选项；题与题之间用 <b>---</b> 或空行 + 新题头分隔；填空题、大题的参考答案可跨多行，可用 <b>---</b> 分隔下一题。也可以直接在题目前写“模块：xxx / 来源：xxx”。</p>' +
        '<div class="help-code">' + SC.esc(t.text) + '</div>' +
        '<div class="help-copy-row"><button type="button" class="btn-ghost small" data-action="copy-template" data-kind="text">' + SC.icon('copy', 'ic-sm') + ' 复制文本示例</button></div>' +
      '</div>' +
      '<div class="help-block">' +
        '<h3>④ PDF 文档</h3>' +
        '<p>点“选择文件”直接选 <b>.pdf</b>（文字型 PDF，非扫描图片）。App 会先在本地离线提取 PDF 文字，再按上面“纯文本模板”的规则识别题目：<br>' +
        '· 建议按模板排版：题库名称 → <b>[单选]</b> / <b>[多选]</b> / <b>[填空]</b> / <b>[判断]</b> / <b>[大题]</b> 题头 → <b>模块：</b> → 题干 → <b>A. / B. / C. / D.</b> 选项 → <b>答案：</b> → <b>解析：</b> → <b>来源：</b>，全部按行书写，单栏排版识别最稳。<br>' +
        '· 题库模板目录里的 <b>示例题库.pdf</b> 就是可直接导入的 PDF 范例；在 Word / WPS 中按同样版式排版后“导出为 PDF”即可。<br>' +
        '· 扫描版或纯图片 PDF 没有可提取的文字，无法直接识别，请先用 OCR 转成可复制文字再粘贴导入，或改用 JSON / CSV / TXT。<br>' +
        '· PDF 文件上限 <b>8 MB / 120 页</b>；加密 PDF 需先解除密码。导入后预览里的文字可继续手动修改后再确认。</p>' +
        '<div class="help-copy-row"><button type="button" class="btn-ghost small" data-action="copy-template" data-kind="text">' + SC.icon('copy', 'ic-sm') + ' 复制 PDF 同款文本模板</button></div>' +
      '</div>' +
      '<div class="help-block">' +
        '<h3>各题型字段约定</h3>' +
        '<p>· <b>type</b>：single/单选、multiple/多选、fill/填空、judge/判断、essay/大题（解答题、简答题、计算题、主观题均可识别）；不填且有选项时按答案数量推断单选/多选。<br>' +
        '· <b>选择题 answer</b>：单选可写 C 或 [C]；多选可写 [A,D]、[A][D]、A、D 或 AD。<br>' +
        '· <b>选择题 options</b>：至少 2 个、最多 8 个选项；判断题可省略，系统固定为“正确 / 错误”，答案可写 对/错、正确/错误、√/×、true/false、T/F。<br>' +
        '· <b>填空题 answer</b>：按“空”给出答案。JSON 中可写字符串 “8|8.0；10”，或数组 [“8|8.0”, “10”]，或二维数组 [[“8”,“8.0”],[“10”]]；多个空用分号 <b>；</b>（或 ;）分隔，同一空的备选写法用竖线 <b>|</b>（或 ｜）分隔。判分时忽略大小写、空格与末尾标点，所有空都答对才算正确。<br>' +
        '· <b>大题 answer</b>：填写参考答案（可多行）；<b>explanation</b> 可写评分要点或解析。大题不自动判分，提交/交卷后显示参考答案供自评，不计入正确率与错题本。<br>' +
        '· <b>image</b>：可填 https:// 图片直链或 data:image/…;base64。建议优先使用图片链接，避免本地存储占用过大。<br>' +
        '· <b>module</b> 不填时归入“未分类”；<b>explanation</b>、<b>source</b> 可省略。<br>' +
        '· 缺少题干、选择题选项不足 2 个、填空题无有效答案或大题缺少参考答案的题目会被跳过，并在解析预览里逐条提示。<br>' +
        '· 学习记录保存在本机浏览器内核的本地存储中（约 5 MB 上限），重要题库请及时导出备份。</p>' +
      '</div>';
    mountSheet(html);
  }

  /* ============================================================
     QUIZ
     ============================================================ */
  function startQuizTimer() {
    stopQuizTimer();
    const tick = function () {
      const session = S.state.activeSession;
      const el = $('quiz-timer');
      if (!session || !el) return;
      el.textContent = SC.formatDuration((Date.now() - session.startedAt) / 1000);
    };
    tick();
    ui.quizTimerId = setInterval(tick, 1000);
  }
  function stopQuizTimer() {
    if (ui.quizTimerId) {
      clearInterval(ui.quizTimerId);
      ui.quizTimerId = null;
    }
  }

  function resetQuizUi() {
    ui.quizDraft = {};
    ui.quizSelected = null;
    ui.quizFeedback = null;
    ui.quizFeedbackFill = null;
    ui.quizFeedbackShowRef = false;
    if (ui.sessionSaveTimer) { clearTimeout(ui.sessionSaveTimer); ui.sessionSaveTimer = null; }
  }

  function confirmReplaceSession(confirmText, onConfirm) {
    const existing = S.getValidSession();
    if (!existing) { onConfirm(); return; }
    const left = existing.items.length - S.paperAnsweredCount(existing);
    openConfirm({
      title: '替换未完成的练习？',
      message: '上次「' + existing.title + '」还有 ' + left + ' 道题没做完。开始新练习后，上次未完成的进度会被替换（已答记录、错题本不会丢失）。',
      confirmText: confirmText || '开始新练习',
      cancelText: '取消',
      onConfirm: onConfirm
    });
  }

  function beginDrawQuiz(bankId, cfg) {
    confirmReplaceSession('开始抽题', function () {
      const res = S.startDrawSession(bankId, cfg);
      if (!res.ok) {
        SC.toast(res.error || '抽题失败', 'error');
        if (ui.screen === HOME) renderHomeKeepScroll();
        return;
      }
      ui.stack = [HOME];
      resetQuizUi();
      ui.quizSessionKey = res.session.id;
      showScreen(QUIZ);
      renderQuiz();
      startQuizTimer();
    });
  }

  function beginPaperQuiz(bankId, cfg) {
    confirmReplaceSession('生成试卷', function () {
      const res = S.startPaperSession(bankId, cfg);
      if (!res.ok) {
        SC.toast(res.error || '组卷失败', 'error');
        if (ui.screen === HOME) renderHomeKeepScroll();
        return;
      }
      ui.stack = [HOME];
      resetQuizUi();
      ui.quizSessionKey = res.session.id;
      showScreen(QUIZ);
      renderQuiz();
      startQuizTimer();
    });
  }

  function startQuizFromHome() {
    const bank = S.getActiveBank();
    if (!bank) return;
    if (currentHomeMode() === 'paper') {
      const cfg = setPaperConfig(bank, getPaperConfig(bank));
      const chk = paperCheck(bank, cfg);
      if (!chk.totalReq) { SC.toast('请至少为一种题型设置数量', 'warn'); return; }
      if (chk.shortages.length) {
        SC.toast('题量超出可用范围：' + chk.shortages.map(function (s) { return s.label + '最多 ' + s.have + ' 题'; }).join('，'), 'warn');
        return;
      }
      beginPaperQuiz(bank.id, cfg);
    } else {
      const cfg = getHomeConfig(bank);
      const counts = S.computeCounts(bank, cfg);
      if (!counts.total) { SC.toast('当前筛选条件下没有题目', 'warn'); return; }
      if (cfg.count > counts.total) { SC.toast('当前范围只有 ' + counts.total + ' 道题，请减少抽题数量', 'warn'); return; }
      setHomeConfig(bank, cfg);
      beginDrawQuiz(bank.id, cfg);
    }
  }

  function resumeSession() {
    const session = S.getValidSession();
    if (!session) { SC.toast('没有可继续的练习'); renderHome(); return; }
    ui.stack = [HOME];
    resetQuizUi();
    ui.quizSessionKey = session.id;
    if (session.meta && session.meta.type === 'paper') {
      // 预填当前题的作答草稿
      const idx = Math.min(session.currentIndex, session.items.length - 1);
      const key = session.items[idx];
      const d = session.drafts && session.drafts[key];
      if (d) ui.quizDraft = d.picked.slice();
    }
    showScreen(QUIZ);
    renderQuiz();
    startQuizTimer();
  }

  function currentQuizInfo() {
    const session = S.getValidSession();
    if (!session) return null;
    const idx = Math.min(session.currentIndex, session.items.length - 1);
    const key = session.items[idx];
    const info = S.findQuestionByKey(key);
    if (!info) return null;
    return { session: session, idx: idx, key: key, bank: info.bank, q: info.question };
  }

  function renderQuizOptions(q, picked, submitted) {
    return q.options.map(function (text, i) {
      const k = SC.optionKey(i);
      const isCorrect = q.answer.indexOf(k) >= 0;
      const isPicked = picked.indexOf(k) >= 0;
      let cls = 'option';
      let mark = '';
      let tag = '';
      if (submitted) {
        cls += ' locked';
        if (isCorrect) {
          cls += ' correct';
          mark = '<span class="opt-mark">' + SC.icon('check', 'ic-sm') + '</span>';
          if (isPicked) tag = '<span class="q-mark-tag">你的选择</span>';
        } else if (isPicked) {
          cls += ' wrong';
          mark = '<span class="opt-mark">' + SC.icon('x', 'ic-sm') + '</span>';
          tag = '<span class="q-mark-tag">你的选择</span>';
        } else {
          cls += ' dimmed';
        }
      } else if (isPicked) {
        cls += ' selected';
      }
      const keyDisp = q.type === 'judge' ? (k === 'A' ? '✓' : '✕') : k;
      return '<button type="button" class="' + cls + '" data-action="choose-option" data-key="' + k + '" ' + (submitted ? 'disabled' : '') + '>' +
        tag +
        '<span class="opt-key">' + keyDisp + '</span>' +
        '<span class="opt-text">' + SC.formatText(text) + '</span>' +
        mark +
      '</button>';
    }).join('');
  }

  function isPaperSession(session) {
    return !!(session && session.meta && session.meta.type === 'paper');
  }

  function fillBlankRef(q, i) {
    const a = q.answer && q.answer[i];
    return Array.isArray(a) ? a.join(' 或 ') : '';
  }

  function renderFillArea(q, picked, submitted) {
    const blanks = SC.fillBlanks(q);
    const detail = submitted ? SC.gradeFill(q, picked) : null;
    return '<div class="fill-options" id="quiz-options">' + blanks.map(function (_, i) {
      const val = String(picked[i] == null ? '' : picked[i]);
      const ok = detail ? !!detail.marks[i] : false;
      let cls = 'fill-blank-row';
      let mark = '';
      let correctAns = '';
      if (detail) {
        cls += ok ? ' fill-ok' : ' fill-bad';
        mark = '<span class="fill-mark">' + SC.icon(ok ? 'check' : 'x', 'ic-sm') + '</span>';
        if (!ok) correctAns = '<div class="fill-correct-ans">参考答案：<b>' + SC.esc(fillBlankRef(q, i)) + '</b></div>';
      }
      return '<div class="' + cls + '">' +
        '<div class="fill-input-wrap">' +
          '<span class="fill-no">第 ' + (i + 1) + ' 空</span>' +
          '<input class="fill-input" id="fill-input-' + i + '" data-fill-index="' + i + '" type="text" value="' + SC.esc(val) + '" placeholder="填写第 ' + (i + 1) + ' 空答案" autocomplete="off" autocapitalize="off" spellcheck="false" ' + (submitted ? 'disabled' : '') + ' aria-label="第 ' + (i + 1) + ' 空">' +
          mark +
        '</div>' + correctAns +
      '</div>';
    }).join('') + '</div>';
  }

  function renderEssayReference(q) {
    return '<div class="explain-block ref">' +
      '<div class="explain-label">参考答案</div>' +
      '<div class="essay-ref-text">' + (q.answer ? SC.formatText(q.answer) : '这道题暂时没有参考答案。') + '</div>' +
    '</div>' + (q.explanation ? '<div class="explain-block">' +
      '<div class="explain-label">评分要点 / 解析</div>' +
      '<div class="explain-text">' + SC.formatText(q.explanation) + '</div>' +
    '</div>' : '');
  }

  function renderEssayArea(q, picked, submitted, isPaper) {
    const text = String(picked[0] == null ? '' : picked[0]);
    if (!submitted) {
      return '<div class="essay-area" id="quiz-options">' +
        '<textarea class="essay-input" id="essay-input" rows="7" placeholder="在这里写下你的解答过程、公式推导或要点…" autocomplete="off" autocorrect="off" spellcheck="false" aria-label="大题作答">' + SC.esc(text) + '</textarea>' +
        '<div class="essay-input-hint">' + (isPaper ? '答题内容会随试卷草稿自动保存，交卷后可对照参考答案自评。' : '提交后会显示你的作答与参考答案，不自动判分。') + '</div>' +
      '</div>';
    }
    return '<div class="essay-answer-wrap" id="quiz-options">' +
      '<div class="essay-answer-block">' +
        '<div class="explain-label">你的作答</div>' +
        '<div class="essay-user-text">' + (text.trim() ? SC.formatText(text) : '<span class="muted">（未作答）</span>') + '</div>' +
      '</div>' +
      renderEssayReference(q) +
    '</div>';
  }

  function renderQuizFeedback(q, ans, isPaper) {
    const picked = ans.picked || [];
    if (q.type === 'essay') {
      return '<div class="feedback-card neutral" id="quiz-feedback-card">' +
        '<div class="feedback-head">' +
          '<div class="feedback-icon">' + SC.icon('pen') + '</div>' +
          '<div class="feedback-head-main"><b>本题不自动判分</b>' +
            '<span>已记录你的作答并计入“大题已练”，不进错题本；请对照上方参考答案自评。</span></div>' +
        '</div>' +
      '</div>';
    }
    const correct = !!ans.correct;
    let note = '';
    if (ans.wrongRemoved) note = '<span class="feedback-note">已移出错题本</span>';
    else if (ans.wrongAdded) note = '<span class="feedback-note">已加入错题本</span>';
    else if (!correct) note = '<span class="feedback-note">已在错题本</span>';
    let answerLine;
    if (q.type === 'fill') {
      answerLine = '你的答案：' + SC.esc(SC.fillUserDisplay(picked)) + ' · 正确答案：' + SC.esc(SC.fillRefDisplay(q.answer));
    } else if (q.type === 'judge') {
      answerLine = '你选：' + SC.esc(SC.answerDisplay(picked, q)) + ' · 答案：' + SC.esc(SC.answerDisplay(q.answer, q));
    } else {
      answerLine = '你的答案：' + SC.esc(SC.answerDisplay(picked, q)) + ' · 正确答案：' + SC.esc(SC.answerDisplay(q.answer, q));
    }
    return '<div class="feedback-card ' + (correct ? 'ok' : 'bad') + '" id="quiz-feedback-card">' +
      '<div class="feedback-head">' +
        '<div class="feedback-icon">' + SC.icon(correct ? 'check' : 'x') + '</div>' +
        '<div class="feedback-head-main"><b>' + (correct ? '回答正确' : '答错了') + '</b>' +
          '<span>' + answerLine + '</span></div>' +
        note +
      '</div>' +
      '<div class="explain-block">' +
        '<div class="explain-label">解析</div>' +
        '<div class="explain-text">' + (q.explanation ? SC.formatText(q.explanation) : '这道题暂时没有解析。') + '</div>' +
      '</div>' +
    '</div>';
  }

  function hasDraftAnswer(q, arr) {
    if (!Array.isArray(arr) || !arr.length) return false;
    if (q.type === 'fill') return arr.some(function (x) { return String(x == null ? '' : x).trim() !== ''; });
    if (q.type === 'essay') return String(arr[0] == null ? '' : arr[0]).trim() !== '';
    return arr.length > 0;
  }

  function renderQuizActions(q, picked, submitted, isLast, isPaper, session, idx) {
    if (isPaper) {
      return '<div class="paper-nav-actions">' +
        '<button type="button" class="ghost-btn paper-prev" data-action="paper-prev" ' + (idx <= 0 ? 'disabled' : '') + '>' + SC.icon('arrowLeft', 'ic-sm') + ' 上一题</button>' +
        '<button type="button" class="primary-cta compact paper-next" data-action="paper-next">' +
          '<span>' + (isLast ? '交卷' : '下一题') + '</span><span class="cta-arrow">' + SC.icon(isLast ? 'check' : 'arrowRight') + '</span>' +
        '</button>' +
      '</div>';
    }
    if (!submitted) {
      let can = false;
      let label = '提交答案';
      if (q.type === 'fill') { can = hasDraftAnswer(q, picked); label = '提交答案'; }
      else if (q.type === 'essay') { can = hasDraftAnswer(q, picked); label = '提交并对照参考答案'; }
      else if (q.type === 'multiple') { can = picked.length > 0; label = picked.length ? '确认答案 · 已选 ' + picked.length + ' 项' : '请选择答案'; }
      else { can = picked.length > 0; label = '提交答案'; }
      const revealLabel = q.type === 'essay' ? '不会，看参考答案' : '不会，看答案';
      return '<button type="button" class="ghost-btn" data-action="reveal-answer">' + revealLabel + '</button>' +
        '<button type="button" class="primary-cta compact" data-action="submit-answer" ' + (can ? '' : 'disabled') + '>' +
          '<span>' + SC.esc(label) + '</span><span class="cta-arrow">' + SC.icon('arrowRight') + '</span>' +
        '</button>';
    }
    return '<button type="button" class="primary-cta compact full" data-action="quiz-next">' +
      '<span>' + (isLast ? '查看结果' : '下一题') + '</span>' +
      '<span class="cta-arrow">' + SC.icon(isLast ? 'check' : 'arrowRight') + '</span>' +
    '</button>';
  }

  function renderQuiz() {
    const ctx = currentQuizInfo();
    const el = screenEl(QUIZ);
    if (!ctx) { navigateToTab(HOME); return; }
    const session = ctx.session, idx = ctx.idx, key = ctx.key, q = ctx.q, bank = ctx.bank;
    const total = session.items.length;
    const isPaper = isPaperSession(session);
    const ans = session.answers[key];
    const submitted = !!ans;
    let picked;
    if (submitted) picked = ans.picked.slice();
    else if (isPaper) {
      const d = session.drafts && session.drafts[key];
      picked = d && Array.isArray(d.picked) ? d.picked.slice() : [];
      ui.quizDraft = picked.slice();
    } else {
      picked = Array.isArray(ui.quizDraft) ? ui.quizDraft.slice() : [];
    }
    const isLast = idx === total - 1;
    const fav = !!S.state.favorites[key];
    const pct = Math.round((idx + 1) / total * 100);
    const img = questionImage(q);
    const title = q.module + (q.source ? ' · ' + q.source : '');
    const answeredCount = isPaper ? S.paperAnsweredCount(session) : 0;
    const blanks = q.type === 'fill' ? SC.fillBlanks(q) : [];

    let typeNote = '';
    if (q.type === 'multiple') typeNote = '<div class="type-note">多选题 · 选出所有正确选项，少选、多选、错选均不得分</div>';
    else if (q.type === 'judge') typeNote = '<div class="type-note">判断题 · 判断下列说法是否正确</div>';
    else if (q.type === 'fill') typeNote = '<div class="type-note">填空题 · 共 ' + blanks.length + ' 空' + (isPaper ? '，按空填写，交卷后自动判分' : '，每空都答对才算正确（忽略大小写与首尾空格）') + '</div>';
    else if (q.type === 'essay') typeNote = '<div class="type-note">大题 · 写出解答过程或要点；不自动判分，' + (isPaper ? '交卷后对照参考答案自评' : '提交后对照参考答案自评') + '</div>';

    let answerHtml;
    if (q.type === 'fill') answerHtml = renderFillArea(q, picked, submitted);
    else if (q.type === 'essay') answerHtml = renderEssayArea(q, picked, submitted, isPaper);
    else answerHtml = '<div class="options ' + q.type + '" id="quiz-options">' + renderQuizOptions(q, picked, submitted) + '</div>';

    el.innerHTML =
      '<div class="quiz-scroll" id="quiz-scroll">' +
        '<div class="quiz-top">' +
          '<button type="button" class="icon-btn" data-action="quiz-exit" aria-label="退出练习">' + SC.icon('arrowLeft') + '</button>' +
          '<div class="quiz-top-center"><b>第 ' + (idx + 1) + ' / ' + total + ' 题</b><span class="quiz-timer" id="quiz-timer">' + SC.formatDuration((Date.now() - session.startedAt) / 1000) + '</span></div>' +
          '<div class="quiz-top-right">' +
            (isPaper ? '<button type="button" class="mini-pill" data-action="open-card-sheet">答题卡 ' + answeredCount + '/' + total + '</button>' : '') +
            '<button type="button" class="icon-btn star ' + (fav ? 'active' : '') + '" id="quiz-fav-btn" data-action="quiz-fav" data-key="' + SC.esc(key) + '" aria-label="收藏本题">' + SC.icon(fav ? 'starFill' : 'star') + '</button>' +
          '</div>' +
        '</div>' +
        '<div class="quiz-progress"><i style="width:' + pct + '%"></i></div>' +
        '<div class="quiz-body" id="quiz-body">' +
          '<div class="q-meta">' +
            '<span class="module-badge">' + SC.esc(q.module) + '</span>' +
            (q.source ? '<span class="source">' + SC.esc(q.source) + '</span>' : '') +
            '<span class="badge ' + q.type + '">' + SC.icon(SC.typeIcon(q.type), 'ic-sm') + ' ' + SC.typeFullLabel(q.type) + '</span>' +
            (isPaper ? '<span class="paper-flag">试卷模式</span>' : '') +
          '</div>' +
          typeNote +
          '<h1 class="q-stem">' + SC.formatText(q.stem) + '</h1>' +
          (img ? '<figure class="figure-card quiz-figure" data-action="open-lightbox" data-src="' + SC.esc(img) + '" data-title="' + SC.esc(title) + '">' +
            '<img src="' + SC.esc(img) + '" alt="题目配图" onerror="this.parentElement.style.display=\'none\'">' +
            '<figcaption>' + SC.icon('zoom') + ' 点击放大</figcaption></figure>' : '') +
          (q.original ? '<button type="button" class="link-btn" data-action="open-lightbox" data-src="' + SC.esc(q.original) + '" data-title="' + SC.esc('原题截图 · ' + title) + '">' + SC.icon('image', 'ic-sm') + ' 查看原题截图</button>' : '') +
          answerHtml +
          '<div id="quiz-feedback">' + (submitted ? renderQuizFeedback(q, ans, isPaper) : '') + '</div>' +
        '</div>' +
      '</div>' +
      '<div class="quiz-bottom" id="quiz-actions">' + renderQuizActions(q, picked, submitted, isLast, isPaper, session, idx) + '</div>';
  }

  function updateQuizSelectionUI() {
    const ctx = currentQuizInfo();
    if (!ctx) return;
    const q = ctx.q;
    const opts = $('quiz-options');
    const actions = $('quiz-actions');
    if (opts && (q.type === 'single' || q.type === 'multiple' || q.type === 'judge')) opts.innerHTML = renderQuizOptions(q, ui.quizDraft, false);
    if (actions) actions.innerHTML = renderQuizActions(q, ui.quizDraft, false, ctx.idx === ctx.session.items.length - 1, isPaperSession(ctx.session), ctx.session, ctx.idx);
  }

  function updateQuizActionsUI() {
    const ctx = currentQuizInfo();
    if (!ctx) return;
    const actions = $('quiz-actions');
    if (!actions) return;
    const submitted = !!ctx.session.answers[ctx.key];
    const picked = Array.isArray(ui.quizDraft) ? ui.quizDraft : [];
    actions.innerHTML = renderQuizActions(ctx.q, picked, submitted, ctx.idx === ctx.session.items.length - 1, isPaperSession(ctx.session), ctx.session, ctx.idx);
  }

  /* ---------- 试卷草稿与导航 ---------- */
  function collectCurrentAnswer() {
    const ctx = currentQuizInfo();
    if (!ctx) return [];
    const q = ctx.q;
    if (q.type === 'fill') {
      const blanks = SC.fillBlanks(q);
      return blanks.map(function (_, i) {
        const inp = $('fill-input-' + i);
        return inp ? inp.value : String(ui.quizDraft[i] == null ? '' : ui.quizDraft[i]);
      });
    }
    if (q.type === 'essay') {
      const ta = $('essay-input');
      return [ta ? ta.value : String(ui.quizDraft[0] == null ? '' : ui.quizDraft[0])];
    }
    return Array.isArray(ui.quizDraft) ? ui.quizDraft.slice() : [];
  }

  function syncDraftFromDom() {
    const ctx = currentQuizInfo();
    if (!ctx || ctx.session.answers[ctx.key]) return;
    ui.quizDraft = collectCurrentAnswer();
  }

  function persistPaperDraftNow() {
    const ctx = currentQuizInfo();
    if (!ctx || !isPaperSession(ctx.session)) return;
    const picked = collectCurrentAnswer();
    ui.quizDraft = picked.slice();
    S.setPaperDraft(ctx.key, picked);
    const pill = document.querySelector('.quiz-top .mini-pill');
    if (pill) pill.textContent = '答题卡 ' + S.paperAnsweredCount(ctx.session) + '/' + ctx.session.items.length;
  }

  function schedulePaperDraftSave() {
    if (ui.sessionSaveTimer) clearTimeout(ui.sessionSaveTimer);
    ui.sessionSaveTimer = setTimeout(function () {
      ui.sessionSaveTimer = null;
      persistPaperDraftNow();
    }, 260);
  }

  function flushPaperDraft() {
    if (ui.sessionSaveTimer) { clearTimeout(ui.sessionSaveTimer); ui.sessionSaveTimer = null; }
    persistPaperDraftNow();
  }

  function loadDraftFromSession(session) {
    ui.quizDraft = [];
    if (!session) return;
    const idx = Math.min(session.currentIndex, session.items.length - 1);
    const key = session.items[idx];
    const info = S.findQuestionByKey(key);
    if (!info) return;
    const q = info.question;
    const d = session.drafts && session.drafts[key];
    if (!d || !Array.isArray(d.picked)) return;
    if (q.type === 'fill') {
      const arr = d.picked.slice();
      while (arr.length < SC.fillBlanks(q).length) arr.push('');
      ui.quizDraft = arr.slice(0, SC.fillBlanks(q).length);
    } else {
      ui.quizDraft = d.picked.slice();
    }
  }

  function gotoQuizIndex(targetIdx) {
    const ctx = currentQuizInfo();
    if (!ctx) return;
    const session = ctx.session;
    const paper = isPaperSession(session);
    if (paper) flushPaperDraft();
    const idx = Math.max(0, Math.min(session.items.length - 1, targetIdx));
    session.currentIndex = idx;
    S.save();
    if (paper) loadDraftFromSession(session);
    else ui.quizDraft = [];
    renderQuiz();
    const sc = $('quiz-scroll');
    if (sc) sc.scrollTop = 0;
  }

  function openQuizCardSheet() {
    const ctx = currentQuizInfo();
    if (!ctx) return;
    const session = ctx.session;
    const paper = isPaperSession(session);
    if (paper) flushPaperDraft();
    const total = session.items.length;
    const cells = session.items.map(function (key, i) {
      const info = S.findQuestionByKey(key);
      const q = info ? info.question : null;
      let done;
      if (paper) {
        const d = session.drafts && session.drafts[key];
        done = q ? hasDraftAnswer(q, d && d.picked) : false;
      } else {
        done = !!session.answers[key];
      }
      const cur = i === ctx.idx;
      const label = q ? SC.bucketOf(SC.typeBucket(q.type)).label : '';
      return '<button type="button" class="card-cell ' + (done ? 'done ' : '') + (cur ? 'current' : '') + '" data-action="card-jump" data-index="' + i + '">' +
        '<b>' + (i + 1) + '</b><span>' + label + '</span></button>';
    }).join('');
    const doneCount = paper ? S.paperAnsweredCount(session) : Object.keys(session.answers).length;
    let footer;
    if (paper) {
      footer = '<div class="card-sheet-legend"><span><i class="lg-done"></i>已作答</span><span><i class="lg-todo"></i>未作答</span><span><i class="lg-cur"></i>当前题</span></div>' +
        '<div class="paper-nav-actions">' +
          '<button type="button" class="ghost-btn paper-prev" data-action="card-prev" ' + (ctx.idx <= 0 ? 'disabled' : '') + '>' + SC.icon('arrowLeft', 'ic-sm') + ' 上一题</button>' +
          '<button type="button" class="primary-cta compact paper-next" data-action="card-next">' +
            '<span>' + (ctx.idx >= total - 1 ? '交卷' : '下一题') + '</span><span class="cta-arrow">' + SC.icon(ctx.idx >= total - 1 ? 'check' : 'arrowRight') + '</span>' +
          '</button>' +
        '</div>' +
        '<button type="button" class="btn-ghost full-width paper-submit-early" data-action="paper-submit">' + SC.icon('check', 'ic-sm') + ' 交卷并查看结果（已答 ' + doneCount + '/' + total + '）</button>';
    } else {
      footer = '<div class="card-sheet-legend"><span><i class="lg-done"></i>已答</span><span><i class="lg-todo"></i>未答</span><span><i class="lg-cur"></i>当前题</span></div>';
    }
    mountSheet(
      '<div class="sheet-head"><h2>' + (paper ? '答题卡' : '题目导航') + '</h2><button type="button" class="icon-btn" data-action="close-sheet" aria-label="关闭">' + SC.icon('close') + '</button></div>' +
      '<p class="sheet-sub">' + (paper ? '已答 ' + doneCount + ' / ' + total + ' 题 · 点击题号可跳转，交卷前可随时修改答案' : '已答 ' + doneCount + ' / ' + total + ' 题 · 点击题号返回查看') + '</p>' +
      '<div class="card-grid">' + cells + '</div>' +
      footer
    );
  }

  function openSubmitPaperConfirm() {
    const session = S.getValidSession();
    if (!session) return;
    flushPaperDraft();
    const total = session.items.length;
    const answered = S.paperAnsweredCount(session);
    const left = total - answered;
    const msg = '已答 ' + answered + ' / ' + total + ' 题' + (left > 0 ? '，还有 ' + left + ' 道未作答。未作答的客观题按答错处理，大题记为未作答。' : '，所有题目都已作答。') + '\n\n交卷后客观题自动判分并生成练习记录，大题不自动判分，可在结果页对照参考答案自评。';
    openConfirm({
      title: '确认交卷？',
      message: msg,
      confirmText: '确认交卷',
      cancelText: '再检查一下',
      onConfirm: function () { doSubmitPaper(); }
    });
  }

  function doSubmitPaper() {
    flushPaperDraft();
    const entry = S.finishSession();
    if (!entry) { SC.toast('交卷失败，请重试', 'error'); return; }
    stopQuizTimer();
    resetQuizUi();
    ui.result = { entry: entry, mode: 'session', expanded: {} };
    showScreen(RESULT);
    renderResult();
  }

  function paperStep(delta) {
    const ctx = currentQuizInfo();
    if (!ctx) return;
    if (delta > 0) {
      if (ctx.idx >= ctx.session.items.length - 1) openSubmitPaperConfirm();
      else gotoQuizIndex(ctx.idx + 1);
    } else if (ctx.idx > 0) {
      gotoQuizIndex(ctx.idx - 1);
    }
  }

  function scrollToQuizFeedback() {
    setTimeout(function () {
      const card = $('quiz-feedback-card') || $('quiz-feedback');
      if (card && card.firstElementChild) {
        try { (card.firstElementChild).scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { /* ignore */ }
      }
    }, 60);
  }

  function openQuizExitSheet() {
    const session = S.getValidSession();
    if (!session) { returnTo(HOME); return; }
    const paper = isPaperSession(session);
    if (paper) flushPaperDraft();
    const answered = paper ? S.paperAnsweredCount(session) : Object.keys(session.answers).length;
    mountSheet(
      '<div class="sheet-head"><h2>暂时离开？</h2><button type="button" class="icon-btn" data-action="close-sheet" aria-label="关闭">' + SC.icon('close') + '</button></div>' +
      '<p class="sheet-sub">' + (paper ? '本次试卷共 ' : '本次共 ') + session.items.length + ' 题，已答 ' + answered + ' 题。选择“保存并退出”后进度会保留，可在首页的“' + (paper ? '上次组卷还没交卷' : '上次练习还没做完') + '”继续；' + (paper ? '试卷作答草稿已保存，交卷前不会判分。' : '已提交的记录和错题本已实时保存。') + '</p>' +
      '<div class="leave-actions">' +
        '<button type="button" class="primary-cta compact" data-action="quiz-continue"><span>继续答题</span></button>' +
        '<button type="button" class="btn-ghost" data-action="quiz-save-exit">保存并退出</button>' +
        '<button type="button" class="text-btn danger" data-action="quiz-discard">放弃本次' + (paper ? '试卷' : '练习') + '</button>' +
      '</div>'
    );
  }

  /* ============================================================
     RESULT
     ============================================================ */
  function encouragementFor(rate) {
    if (rate >= 90) return { title: '稳了，这一组几乎全对', sub: '手感正热，可以再抽一组保持状态，或者去其他模块挑战一下。' };
    if (rate >= 75) return { title: '掌握得不错，再巩固一下', sub: '大部分题目都答对了，把错题和解析过一遍，下次会更稳。' };
    if (rate >= 60) return { title: '基础在线，错题值得再看一遍', sub: '先把错题背后的知识点弄明白，然后把这组错题重练一遍。' };
    return { title: '别急，每道错题都是提分点', sub: '对照解析逐题弄懂，再重练错题，正确率会明显提上来。' };
  }

  function renderResultReviewItems(entry) {
    return entry.items.map(function (key, i) {
      const info = S.findQuestionByKey(key);
      if (!info) return '';
      const q = info.question;
      const ans = entry.answers[key];
      const isNeutral = !!(ans && ans.correct === null);
      const ok = !!(ans && ans.correct === true);
      const picked = ans ? ans.picked : [];
      const expanded = !!(ui.result && ui.result.expanded[key]);
      const statusCls = isNeutral ? 'neutral' : (ok ? 'ok' : 'bad');
      const statusIcon = isNeutral ? 'pen' : (ok ? 'check' : 'x');
      let answersHtml;
      if (q.type === 'essay') {
        const txt = picked && picked[0] ? String(picked[0]).trim() : '';
        answersHtml = '<span>你的作答 <b class="violet">' + (txt ? SC.esc(SC.truncate(txt, 46)) : '未作答') + '</b></span>' +
          '<span>参考答案 <b class="violet">点击展开对照</b></span>';
      } else if (q.type === 'fill') {
        answersHtml = '<span>你的答案 <b class="' + (ok ? 'green' : 'red') + '">' + SC.esc(SC.fillUserDisplay(picked)) + '</b></span>' +
          '<span>正确答案 <b class="green">' + SC.esc(SC.fillRefDisplay(q.answer)) + '</b></span>';
      } else {
        answersHtml = '<span>你的答案 <b class="' + (ok ? 'green' : 'red') + '">' + SC.esc(SC.answerDisplay(picked, q)) + '</b></span>' +
              '<span>正确答案 <b class="green">' + SC.esc(SC.answerDisplay(q.answer, q)) + '</b></span>';
      }
      return '<div class="review-item ' + (expanded ? 'expanded' : '') + '" data-rkey="' + SC.esc(key) + '">' +
        '<button type="button" class="review-summary" data-action="toggle-result-q" data-key="' + SC.esc(key) + '">' +
          '<span class="review-status ' + statusCls + '">' + SC.icon(statusIcon, 'ic-sm') + '</span>' +
          '<span class="review-summary-main">' +
            '<span class="review-meta"><span>第 ' + (i + 1) + ' 题</span><span>' + SC.esc(q.module) + '</span><span>' + SC.typeLabel(q.type) + '</span>' + (isNeutral ? '<span class="meta-neutral">自评</span>' : '') + '</span>' +
            '<span class="review-stem clamp2">' + SC.formatText(q.stem) + '</span>' +
            '<span class="review-answers">' + answersHtml + '</span>' +
          '</span>' +
          '<span class="chev">' + SC.icon('chevronDown', 'ic-sm') + '</span>' +
        '</button>' +
        (expanded ? '<div class="review-detail">' + renderQuestionDetail(info, { picked: picked, showPicked: true }) + '</div>' : '') +
      '</div>';
    }).join('');
  }

  function essayEncouragement() {
    return { title: '大题部分，请对照参考答案自评', sub: '大题不自动判分，请逐题展开对照参考答案与评分要点，检查自己的思路与关键步骤。' };
  }

  function renderResult() {
    const r = ui.result;
    if (!r) { returnTo(HOME); return; }
    const e = r.entry;
    const total = e.total || e.items.length;
    const correct = e.correctCount || 0;
    const s = e.answers || {};
    let graded = typeof e.gradedCount === 'number' ? e.gradedCount : 0;
    let ungraded = typeof e.ungradedCount === 'number' ? e.ungradedCount : 0;
    if (typeof e.gradedCount !== 'number' || typeof e.ungradedCount !== 'number') {
      graded = 0; ungraded = 0;
      (e.items || []).forEach(function (k) {
        const a = s[k];
        if (!a) return;
        if (a.correct === null) ungraded++; else graded++;
      });
    }
    const wrong = Math.max(0, graded - correct);
    const rate = graded ? Math.round(correct / graded * 100) : 0;
    const bankName = e.bankName || (e.bankId && S.getBank(e.bankId) ? S.getBank(e.bankId).name : '') || (e.meta && e.meta.type === 'pool' ? '专项练习' : '题库练习');
    let bankLine = bankName;
    if (e.title && e.title !== bankName) {
      bankLine = e.title.indexOf(bankName) === 0 ? e.title : bankName + ' · ' + e.title;
    }
    const enc = graded ? encouragementFor(rate) : essayEncouragement();
    if (graded && ungraded > 0) enc.sub += ' 本卷另有大题 ' + ungraded + ' 道，不自动判分，请对照参考答案自评。';
    const wrongKeys = e.items.filter(function (k) { const a = s[k]; return a && a.correct === false; });
    const isPaper = e.meta && e.meta.type === 'paper';
    const canRedraw = r.mode === 'session' && e.drawConfig && (!e.meta || e.meta.type === 'draw' || e.meta.type === 'paper');
    const redrawLabel = isPaper ? '再组一套' : '再抽一组';
    let mainBtn = '';
    if (wrong > 0) {
      mainBtn = '<button type="button" class="primary-cta" data-action="result-retrain"><span>客观错题重练 · ' + wrong + ' 道</span><span class="cta-arrow">' + SC.icon('refresh') + '</span></button>';
    } else if (canRedraw) {
      mainBtn = '<button type="button" class="primary-cta" data-action="result-redraw"><span>' + (graded ? '全部答对，' : '') + redrawLabel + '</span><span class="cta-arrow">' + SC.icon('shuffle') + '</span></button>';
    }
    const secondBtn = (canRedraw && wrong > 0)
      ? '<button type="button" class="btn-ghost" data-action="result-redraw">' + SC.icon('shuffle', 'ic-sm') + ' ' + redrawLabel + '</button>'
      : '';
    const backBtn = r.mode === 'history'
      ? '<button type="button" class="btn-ghost" data-action="result-back">返回记录</button>'
      : '<button type="button" class="btn-ghost" data-action="result-home">返回首页</button>';
    const scoreRing = graded
      ? '<div class="score-ring" style="--p:' + rate + '"><div class="score-inner"><b>' + rate + '<small>%</small></b><span>客观题正确率</span></div></div>'
      : '<div class="score-ring" style="--p:0"><div class="score-inner"><b>—</b><span>仅大题自评</span></div></div>';
    const thirdStat = ungraded > 0
      ? '<div><span>大题</span><b class="violet">' + ungraded + '</b></div>'
      : '<div><span>题量</span><b>' + total + '</b></div>';
    const gradedLine = '共 ' + total + ' 题 · 客观题 ' + graded + ' 道自动判分' + (ungraded > 0 ? ' · 含大题 ' + ungraded + ' 道（对照参考答案自评）' : '');

    screenEl(RESULT).innerHTML =
      '<div class="page result-page">' +
        '<div class="result-top">' +
          '<button type="button" class="icon-btn bordered" data-action="result-back" aria-label="返回">' + SC.icon('arrowLeft') + '</button>' +
          '<span class="result-top-title">' + (r.mode === 'history' ? '历史练习记录' : (isPaper ? '组卷报告' : '练习报告')) + '</span>' +
        '</div>' +
        '<section class="result-hero">' +
          '<div class="result-kicker">' + (r.mode === 'history' ? 'HISTORY' : (isPaper ? 'PAPER REPORT' : 'REPORT')) + ' · ' + SC.formatDateTime(e.finishedAt) + '</div>' +
          '<h1>' + SC.esc(enc.title) + '</h1>' +
          '<p>' + SC.esc(enc.sub) + '</p>' +
          '<div class="result-main">' +
            scoreRing +
            '<div class="result-stats">' +
              '<div><span>答对</span><b class="green">' + correct + '</b></div>' +
              '<div><span>答错</span><b class="red">' + wrong + '</b></div>' +
              thirdStat +
              '<div><span>用时</span><b class="time-val">' + SC.formatDurationCN(e.durationSec) + '</b></div>' +
            '</div>' +
          '</div>' +
          '<div class="result-bank-line">' + SC.esc(bankLine) + '</div>' +
          '<div class="result-graded-line">' + SC.esc(gradedLine) + '</div>' +
        '</section>' +
        (ungraded > 0 ? '<div class="result-essay-tip">' + SC.icon('pen', 'ic-sm') + '<span>大题不自动判分，也不计入正确率与错题本；请展开逐题对照参考答案自评。</span></div>' : '') +
        '<div class="result-actions">' +
          mainBtn +
          (secondBtn || backBtn ? '<div class="secondary-row">' + secondBtn + backBtn + '</div>' : '') +
        '</div>' +
        '<div class="review-block">' +
          '<div class="section-head"><h2>逐题回顾</h2><span class="hint">点击题目查看解析' + (ungraded > 0 ? '与参考答案' : '') + '</span></div>' +
          '<div id="result-review-root">' + renderResultReviewItems(e) + '</div>' +
        '</div>' +
      '</div>';
  }

  function renderResultKeepScroll() {
    preserveScroll(screenEl(RESULT), renderResult);
  }

  function openPoolDrawSheet(opts) {
    const valid = [];
    const seen = {};
    (opts.keys || []).forEach(function (k) {
      if (!seen[k] && S.findQuestionByKey(k)) { seen[k] = true; valid.push(k); }
    });
    if (!valid.length) { SC.toast('没有可重练的题目'); return; }
    ui.poolDraw = { keys: valid, count: valid.length, title: opts.title || '专项重练', poolType: opts.poolType || 'pool', bankId: opts.bankId || null };
    const total = valid.length;
    const cands = [];
    [5, 10, 20].forEach(function (n) { if (n < total) cands.push(n); });
    cands.push(total);
    const kindName = opts.kindName || '题';
    mountSheet(
      '<div class="sheet-head"><h2>' + SC.esc(opts.title || '专项重练') + '</h2><button type="button" class="icon-btn" data-action="close-sheet" aria-label="关闭">' + SC.icon('close') + '</button></div>' +
      '<p class="sheet-sub">共 ' + total + ' 道' + kindName + '可重练，本次想练几道？每次会重新随机排列。</p>' +
      '<div class="chips" style="justify-content:center">' +
        cands.map(function (n) {
          return '<button type="button" class="chip ' + (n === total ? 'active' : '') + '" data-action="pool-count" data-n="' + n + '">' + (n === total ? '全部 ' + n + ' 道' : n + ' 道') + '</button>';
        }).join('') +
      '</div>' +
      '<div class="pool-sheet-count">' +
        '<button type="button" class="stepper" data-action="pool-dec" aria-label="减少一题">−</button>' +
        '<div><span class="count-num" id="pool-count-val">' + total + '</span><span class="count-suffix"> 道</span></div>' +
        '<button type="button" class="stepper" data-action="pool-inc" aria-label="增加一题">＋</button>' +
      '</div>' +
      '<button type="button" class="primary-cta compact" data-action="pool-start"><span>开始重练 · <span id="pool-start-n">' + total + '</span> 道</span><span class="cta-arrow">' + SC.icon('arrowRight') + '</span></button>'
    );
  }

  function updatePoolSheetUI() {
    const pd = ui.poolDraw;
    if (!pd) return;
    const total = pd.keys.length;
    pd.count = SC.clamp(pd.count, 1, total);
    const val = $('pool-count-val');
    if (val) val.textContent = pd.count;
    const sn = $('pool-start-n');
    if (sn) sn.textContent = pd.count;
    const chips = document.querySelectorAll('#sheet-root [data-action="pool-count"]');
    for (let i = 0; i < chips.length; i++) {
      chips[i].classList.toggle('active', parseInt(chips[i].dataset.n, 10) === pd.count);
    }
  }

  function startPoolFromSheet() {
    const pd = ui.poolDraw;
    if (!pd) return;
    const startNow = function () {
      const res = S.startPoolSession({ keys: pd.keys, count: pd.count, title: pd.title, poolType: pd.poolType, bankId: pd.bankId });
      if (!res.ok) { SC.toast(res.error || '无法开始练习', 'error'); return; }
      closeSheet();
      ui.poolDraw = null;
      if (TAB_SCREENS[ui.screen]) ui.stack = [ui.screen];
      resetQuizUi();
      ui.quizSessionKey = res.session.id;
      showScreen(QUIZ);
      renderQuiz();
      startQuizTimer();
    };
    confirmReplaceSession('开始重练', startNow);
  }

  /* ============================================================
     REVIEW
     ============================================================ */
  function renderReviewItem(item, kind) {
    const q = item.question;
    const key = item.key;
    const expanded = ui.reviewExpanded === key;
    const fav = !!S.state.favorites[key];
    return '<div class="review-item ' + (expanded ? 'expanded' : '') + '" data-vkey="' + SC.esc(key) + '">' +
      '<button type="button" class="review-summary" data-action="toggle-review-q" data-key="' + SC.esc(key) + '">' +
        '<span class="review-status ' + (kind === 'wrong' ? 'bad' : 'skip') + '">' + SC.icon(kind === 'wrong' ? 'x' : 'starFill', 'ic-sm') + '</span>' +
        '<span class="review-summary-main">' +
          '<span class="review-meta"><span class="bank-tag">' + SC.esc(item.bank.name) + '</span><span>' + SC.esc(q.module) + '</span><span>' + SC.typeLabel(q.type) + '</span>' +
            (kind === 'wrong' ? '<span class="meta-wrong">错 ' + item.count + ' 次</span>' : '') + '</span>' +
          '<span class="review-stem clamp2">' + SC.formatText(q.stem) + '</span>' +
        '</span>' +
        '<span class="chev">' + SC.icon('chevronDown', 'ic-sm') + '</span>' +
      '</button>' +
      (expanded ? '<div class="review-detail">' +
        renderQuestionDetail({ bank: item.bank, question: q, key: key }, { showPicked: false }) +
        '<div class="review-detail-actions">' +
          '<button type="button" class="btn-ghost small" data-action="review-toggle-fav" data-key="' + SC.esc(key) + '" data-kind="' + kind + '">' + SC.icon(fav ? 'starFill' : 'star', 'ic-sm') + ' ' + (fav ? '取消收藏' : '收藏') + '</button>' +
          (kind === 'wrong' ? '<button type="button" class="btn-ghost small" data-action="review-remove-wrong" data-key="' + SC.esc(key) + '">' + SC.icon('check', 'ic-sm') + ' 移出错题本</button>' : '') +
        '</div>' +
      '</div>' : '') +
    '</div>';
  }

  function renderReviewContentHtml() {
    if (ui.reviewTab === 'wrong' || ui.reviewTab === 'favorite') {
      const kind = ui.reviewTab;
      const list = kind === 'wrong' ? S.getWrongList() : S.getFavoriteList();
      if (!list.length) {
        if (kind === 'wrong') {
          return '<div class="review-empty"><div class="re-ic">' + SC.icon('check', 'ic-lg') + '</div><h3>错题本是空的</h3><p>自动判分的题目答错后会自动收进错题本；在错题重练中答对后会自动移出。大题不自动判分，不进错题本。</p><button type="button" class="btn-primary-small" data-action="go-home">去组卷 / 训练</button></div>';
        }
        return '<div class="review-empty"><div class="re-ic" style="background:var(--gold-soft);color:var(--gold)">' + SC.icon('star', 'ic-lg') + '</div><h3>还没有收藏题目</h3><p>答题时点右上角的星标，或在题库详情里收藏值得回看的题，之后可以在这里集中重练。</p><button type="button" class="btn-primary-small" data-action="go-home">去组卷 / 训练</button></div>';
      }
      const label = kind === 'wrong' ? '道错题' : '道收藏题';
      const sub = kind === 'wrong' ? '答对一次后会自动移出错题本，点击题目查看解析' : '点击题目查看答案与解析，也可以随机重练';
      return '<div class="list-toolbar"><div><b>' + list.length + ' ' + label + '</b><span>' + sub + '</span></div>' +
        '<button type="button" class="btn-small dark" data-action="pool-draw" data-pool="' + kind + '">' + SC.icon('shuffle', 'ic-sm') + ' 随机重练</button></div>' +
        '<div class="review-list">' + list.map(function (it) { return renderReviewItem(it, kind); }).join('') + '</div>';
    }
    // history
    const hist = S.state.history || [];
    if (!hist.length) {
      return '<div class="review-empty"><div class="re-ic" style="background:var(--blue-soft);color:var(--blue)">' + SC.icon('history', 'ic-lg') + '</div><h3>还没有练习记录</h3><p>完成一组组卷或抽题训练后，这里会保存每组的结果与逐题回顾，最多保留最近 100 次。</p><button type="button" class="btn-primary-small" data-action="go-home">去组卷 / 训练</button></div>';
    }
    function histCounts(h) {
      if (typeof h.gradedCount === 'number' && typeof h.ungradedCount === 'number') return { graded: h.gradedCount, ungraded: h.ungradedCount };
      let graded = 0, ungraded = 0;
      h.items.forEach(function (k) {
        const a = h.answers && h.answers[k];
        if (!a) return;
        if (a.correct === null) ungraded++; else graded++;
      });
      return { graded: graded, ungraded: ungraded };
    }
    return '<div class="review-list">' + hist.map(function (h) {
      const hc = histCounts(h);
      const rate = hc.graded ? Math.round((h.correctCount || 0) / hc.graded * 100) : 0;
      const cls = !hc.graded ? 'neutral' : (rate >= 80 ? 'good' : (rate >= 60 ? 'mid' : 'low'));
      const title = h.bankName || h.title || '练习记录';
      let extra = '';
      if (h.bankName && h.title && h.title.indexOf(h.bankName) !== 0) extra = ' · ' + h.title;
      const tag = h.meta && h.meta.type === 'paper' ? '随机组卷' : (h.meta && h.meta.type === 'pool' ? '专项重练' : '抽题训练');
      const scoreMain = hc.graded ? ((h.correctCount || 0) + '/' + hc.graded) : ('大题 ' + hc.ungraded);
      const scoreSub = hc.graded ? (rate + '%') : '自评';
      const essayPart = (hc.ungraded > 0 && hc.graded > 0) ? ' · 含大题 ' + hc.ungraded + ' 道' : (hc.ungraded > 0 ? ' · 大题不自动判分' : '');
      return '<button type="button" class="history-card" data-action="open-history" data-id="' + SC.esc(h.id) + '">' +
        '<span class="history-score ' + cls + '"><b>' + scoreMain + '</b><span>' + scoreSub + '</span></span>' +
        '<span class="history-main"><b>' + SC.esc(title) + '</b><span>' + SC.formatDateTime(h.finishedAt) + ' · 用时 ' + SC.formatDurationCN(h.durationSec) + ' · ' + tag + SC.esc(extra) + SC.esc(essayPart) + '</span></span>' +
        SC.icon('chevronRight') +
      '</button>';
    }).join('') + '</div>';
  }

  function renderReview() {
    const stats = S.overallStats();
    const week = S.getWeekSeries();
    const maxAns = Math.max.apply(null, week.map(function (w) { return w.answered + (w.essay || 0); }).concat([1]));
    let weekAnswered = 0, weekCorrect = 0, weekEssay = 0;
    week.forEach(function (w) { weekAnswered += w.answered; weekCorrect += w.correct; weekEssay += (w.essay || 0); });
    const bars = week.map(function (w) {
      const total = w.answered + (w.essay || 0);
      const h = total ? Math.max(8, Math.round(total / maxAns * 100)) : 0;
      return '<div class="bar-col ' + (total ? 'has-data ' : '') + (w.isToday ? 'today' : '') + '">' +
        '<span class="bar-val">' + (total || '') + '</span>' +
        '<div class="bar-track"><div class="bar-fill" style="height:' + h + '%"></div></div>' +
        '<span class="bar-day">' + (w.isToday ? '今天' : '周' + w.weekday) + '</span>' +
      '</div>';
    }).join('');
    const wrongCount = Object.keys(S.state.wrong).length;
    const favCount = Object.keys(S.state.favorites).length;
    const histCount = (S.state.history || []).length;
    const tabBtn = function (id, label, count) {
      return '<button type="button" class="' + (ui.reviewTab === id ? 'active' : '') + '" data-action="review-tab" data-tab="' + id + '">' + label + ' <i>' + count + '</i></button>';
    };

    const activeBank = S.getActiveBank();
    let reviewCarousel = '';
    if (activeBank) {
      const abMeta = S.getBankMeta(activeBank);
      const abSt = S.bankStats(activeBank);
      const coverPct = abMeta.total ? Math.round(abSt.studied / abMeta.total * 100) : 0;
      const weekTotal = weekAnswered + weekEssay;
      const dayAvgNum = weekTotal / 7;
      const dayAvg = Math.abs(dayAvgNum - Math.round(dayAvgNum)) < 0.05 ? String(Math.round(dayAvgNum)) : dayAvgNum.toFixed(1);
      reviewCarousel =
        '<section class="ux-carousel" data-ux-carousel aria-label="学习数据速览">' +
          '<div class="ux-carousel-track" data-ux-carousel-track>' +
            '<article class="ux-slide theme-blue">' +
              '<div class="ux-slide-copy">' +
                '<span class="ux-slide-tag">STUDY PULSE</span>' +
                '<h2>学习状态一览</h2>' +
                '<p>累计答题 ' + stats.answered + ' 题 · 错题待复习 ' + stats.wrongCount + ' 道 · 收藏 ' + favCount + ' 题</p>' +
              '</div>' +
              '<div class="ux-slide-metric"><b' + (stats.answered ? '' : ' class="is-empty"') + '>' + (stats.answered ? stats.accuracy + '<small>%</small>' : '—') + '</b><span>累计正确率</span></div>' +
            '</article>' +
            '<article class="ux-slide theme-teal">' +
              '<div class="ux-slide-copy">' +
                '<span class="ux-slide-tag">7-DAY RHYTHM</span>' +
                '<h2>近 7 天练习节奏</h2>' +
                '<p>日均 ' + dayAvg + ' 题 · 自动判分 ' + weekAnswered + ' 题 · 答对 ' + weekCorrect + ' 题' + (weekEssay > 0 ? ' · 大题 ' + weekEssay + ' 道' : '') + '</p>' +
              '</div>' +
              '<div class="ux-slide-metric"><b>' + weekTotal + '</b><span>近 7 天完成</span></div>' +
            '</article>' +
            '<article class="ux-slide theme-indigo">' +
              '<div class="ux-slide-copy">' +
                '<span class="ux-slide-tag">ACTIVE BANK</span>' +
                '<h2>' + SC.esc(activeBank.name) + '</h2>' +
                '<p>已练 ' + abSt.studied + ' / ' + abMeta.total + ' 题 · ' + abMeta.modules.length + ' 个模块 · 当前题库</p>' +
                '<button type="button" class="ux-slide-cta" data-action="use-bank" data-id="' + SC.esc(activeBank.id) + '">去组卷 / 训练 ' + SC.icon('arrowRight', 'ic-sm') + '</button>' +
              '</div>' +
              '<div class="ux-slide-metric"><b>' + coverPct + '<small>%</small></b><span>题库已练覆盖</span></div>' +
            '</article>' +
          '</div>' +
          '<div class="ux-carousel-ctrl">' +
            '<div class="ux-carousel-dots" data-ux-carousel-dots>' +
              '<button type="button" class="ux-carousel-dot active" data-ux-carousel-dot="0" aria-label="第 1 张"></button>' +
              '<button type="button" class="ux-carousel-dot" data-ux-carousel-dot="1" aria-label="第 2 张"></button>' +
              '<button type="button" class="ux-carousel-dot" data-ux-carousel-dot="2" aria-label="第 3 张"></button>' +
            '</div>' +
            '<button type="button" class="ux-carousel-btn" data-ux-carousel-prev aria-label="上一张">' + SC.icon('arrowLeft', 'ic-sm') + '</button>' +
            '<button type="button" class="ux-carousel-btn" data-ux-carousel-next aria-label="下一张">' + SC.icon('arrowRight', 'ic-sm') + '</button>' +
          '</div>' +
        '</section>';
    }

    screenEl(REVIEW).innerHTML =
      '<div class="page">' +
        '<header class="page-head">' +
          '<div><div class="eyebrow">REVIEW & STATS</div><h1 class="display-title">复习与记录</h1></div>' +
          '<button type="button" class="icon-btn" data-action="open-settings" aria-label="设置" style="margin-top:8px">' + SC.icon('settings') + '</button>' +
        '</header>' +
        reviewCarousel +
        '<div class="stat-grid">' +
          '<div class="stat-card"><span>累计答题</span><b>' + stats.answered + '<small>次</small></b>' + (stats.essayDone > 0 ? '<span class="stat-extra">大题已练 ' + stats.essayDone + ' 道</span>' : '') + '</div>' +
          '<div class="stat-card accent"><span>累计正确率</span><b>' + (stats.answered ? stats.accuracy + '<small>%</small>' : '—') + '</b>' + (stats.answered ? '' : '<span class="stat-extra">仅统计自动判分题</span>') + '</div>' +
          '<div class="stat-card"><span>错题待复习</span><b>' + stats.wrongCount + '<small>道</small></b></div>' +
        '</div>' +
        '<section class="week-card">' +
          '<div class="week-head"><div><b>近 7 天练习</b><span>自动判分 ' + weekAnswered + ' 题 · 答对 ' + weekCorrect + (weekEssay > 0 ? ' · 大题 ' + weekEssay + ' 道' : '') + '</span></div><span class="week-total">' + (weekAnswered + weekEssay) + ' 题</span></div>' +
          '<div class="bars">' + bars + '</div>' +
        '</section>' +
        '<div class="seg-tabs" role="tablist">' +
          tabBtn('wrong', '错题本', wrongCount) +
          tabBtn('favorite', '收藏', favCount) +
          tabBtn('history', '历史', histCount) +
        '</div>' +
        '<div id="review-content">' + renderReviewContentHtml() + '</div>' +
      '</div>';
  }

  function renderReviewContentOnly() {
    const root = $('review-content');
    if (root) root.innerHTML = renderReviewContentHtml();
  }

  function renderReviewKeepScroll() {
    preserveScroll(screenEl(REVIEW), renderReview);
  }

  /* ============================================================
     SETTINGS
     ============================================================ */
  function openSettingsSheet() {
    const s = S.state.settings;
    const html =
      '<div class="sheet-head"><h2>设置</h2><button type="button" class="icon-btn" data-action="close-sheet" aria-label="关闭">' + SC.icon('close') + '</button></div>' +
      '<div class="settings-group">' +
        '<div class="setting-title">外观主题</div>' +
        '<div class="seg-control">' +
          '<button type="button" class="' + (s.theme === 'light' ? 'active' : '') + '" data-action="set-theme" data-v="light">浅色</button>' +
          '<button type="button" class="' + (s.theme === 'dark' ? 'active' : '') + '" data-action="set-theme" data-v="dark">深色</button>' +
          '<button type="button" class="' + (s.theme === 'auto' ? 'active' : '') + '" data-action="set-theme" data-v="auto">跟随系统</button>' +
        '</div>' +
      '</div>' +
      '<div class="settings-group">' +
        '<div class="setting-title">题目字号</div>' +
        '<div class="seg-control">' +
          '<button type="button" class="' + (s.fontScale === 'normal' ? 'active' : '') + '" data-action="set-font" data-v="normal">标准</button>' +
          '<button type="button" class="' + (s.fontScale === 'large' ? 'active' : '') + '" data-action="set-font" data-v="large">大号</button>' +
        '</div>' +
      '</div>' +
      '<div class="settings-group">' +
        '<div class="setting-title">数据与备份</div>' +
        '<button type="button" class="setting-row" data-action="export-backup">' + SC.icon('download') + '<span class="sr-main"><b>导出全部数据备份</b><span>保存为 JSON：自定义题库、错题、收藏、进度与历史</span></span>' + SC.icon('chevronRight', 'ic-sm') + '</button>' +
        '<button type="button" class="setting-row" data-action="restore-backup">' + SC.icon('upload') + '<span class="sr-main"><b>从备份恢复</b><span>选择之前导出的 .json 备份文件</span></span>' + SC.icon('chevronRight', 'ic-sm') + '</button>' +
        '<button type="button" class="setting-row danger" data-action="clear-records">' + SC.icon('trash') + '<span class="sr-main"><b>清空练习记录</b><span>清除错题本、收藏、进度、统计与历史，保留题库</span></span>' + SC.icon('chevronRight', 'ic-sm') + '</button>' +
      '</div>' +
      '<div class="settings-group">' +
        '<div class="setting-title">版本与更新</div>' +
        '<button type="button" class="setting-row" id="ux-check-update-btn" data-action="check-update">' +
          '<span class="ux-set-ic">' + SC.icon('refresh') + '</span>' +
          '<span class="sr-main"><b>检查更新</b><span id="ux-update-status">当前版本 v' + APP_VERSION + ' · 点击检查 GitHub 最新发布</span></span>' +
          SC.icon('chevronRight', 'ic-sm') +
        '</button>' +
      '</div>' +
      '<div class="about-card"><b>组卷宝 · v' + APP_VERSION + '</b>离线运行的随机组卷与专项刷题工具。支持选择、填空、判断、大题四种题型；自己导入题库时，可把题目与答案分成两份分别导入（按题号自动匹配），也支持单份合并导入，格式覆盖 JSON / CSV / PDF / 文本；分章 PDF（第 1 章、第 2 章…）按“章节 + 题号”匹配答案，未标题型且无选项的题目自动按大题处理。内置「大学物理选择题」69 道（全部为单选题），以及「概率统计练习题（第3版）」178 道解答题（覆盖第 1—8 章，均附参考答案）；答案与解析已逐题对照原题复核；如仍有疑问，请以教材和任课老师讲解为准。发现新版本时会在应用内提示，并可一键打开 GitHub 下载页。所有练习数据仅保存在本机，不会上传。</div>' +
      '<div class="settings-foot">组卷宝 · 可离线使用</div>';
    mountSheet(html);
  }

  function syncSettingsSegs() {
    const root = $('sheet-root');
    if (!root) return;
    const themeBtns = root.querySelectorAll('[data-action="set-theme"]');
    for (let i = 0; i < themeBtns.length; i++) themeBtns[i].classList.toggle('active', themeBtns[i].dataset.v === S.state.settings.theme);
    const fontBtns = root.querySelectorAll('[data-action="set-font"]');
    for (let i = 0; i < fontBtns.length; i++) fontBtns[i].classList.toggle('active', fontBtns[i].dataset.v === S.state.settings.fontScale);
  }

  function handleBackupFile(name, text) {
    closeSheet();
    const v = SC.validateBackup(text);
    if (!v.ok) {
      openAlert({ title: '无法恢复备份', message: v.error || '备份文件格式无效。', confirmText: '知道了' });
      return;
    }
    const d = v.data;
    let expText = '未知时间';
    if (d.exportedAt) {
      const t = new Date(d.exportedAt).getTime();
      if (isFinite(t)) expText = SC.formatDateTime(t);
    }
    const nBanks = (d.customBanks || []).length;
    openConfirm({
      title: '恢复备份？',
      message: '备份文件「' + (name || '未命名') + '」包含 ' + nBanks + ' 个自定义题库，导出于 ' + expText + '。\n\n恢复后会覆盖当前的自定义题库、错题本、收藏、进度、统计与历史记录，内置题库和外观设置不受影响（外观将按备份中的设置恢复）。',
      confirmText: '恢复备份',
      cancelText: '取消',
      onConfirm: function () {
        const ok = S.importBackup(d);
        if (!ok) { SC.toast('恢复失败：本地存储写入失败', 'error'); return; }
        applyTheme();
        applyFont();
        ui.reviewExpanded = null;
        ui.reviewTab = 'wrong';
        closeSheet();
        const tab = TAB_SCREENS[ui.screen] ? ui.screen : HOME;
        navigateToTab(tab);
        SC.toast('备份已恢复', 'success');
      }
    });
  }

  /* ============================================================
     原生回调 & 文件选择
     ============================================================ */
  async function importPdfBytes(name, bytes, slot) {
    name = String(name || '题库.pdf');
    slot = slot === 'a' ? 'a' : (slot === 'q' ? 'q' : '');
    const im = ensureImportState();
    if (ui.screen !== IMPORT) {
      ui.stack = [HOME];
      showScreen(IMPORT);
    }
    if (slot) im.splitMode = true;
    im.pdfBusy = true;
    im.pdfSlot = slot;
    im.error = null;
    im.parsed = null;
    im.previewExpanded = false;
    renderImport();
    let res;
    try {
      res = await SC.extractPdfText(bytes);
    } catch (e) {
      res = { ok: false, error: 'PDF 读取失败：' + (e && e.message ? e.message : '未知错误') };
    }
    im.pdfBusy = false;
    im.pdfSlot = '';
    if (!res || !res.ok) {
      im.error = (res && res.error) || 'PDF 读取失败';
      im.parsed = null;
      if (ui.screen === IMPORT) renderImport();
      SC.toast(im.error, 'error');
      return;
    }
    if (slot === 'a') { im.aText = res.text || ''; im.aFilename = name; }
    else if (slot === 'q') { im.qText = res.text || ''; im.qFilename = name; }
    else { im.text = res.text || ''; im.filename = name; im.splitMode = false; }
    im.parsed = null;
    im.error = null;
    im.previewExpanded = false;
    if (slot) {
      if (ui.screen === IMPORT) renderImport();
      if (im.qText.trim() && im.aText.trim()) {
        const ok = runParseImport(false);
        if (ui.screen === IMPORT) renderImport();
        if (ok && im.parsed) {
          SC.toast('已从 PDF 提取 ' + res.pages + ' 页并匹配 ' + im.parsed.questions.length + ' 道题', 'success');
          setTimeout(function () {
            const el = $('import-preview-root');
            if (el && el.firstElementChild) {
              try { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { /* ignore */ }
            }
          }, 90);
        } else {
          SC.toast(im.error || '已提取 PDF 文字，但未能匹配题目，可检查下方文字并修改后重试', 'error');
        }
      } else {
        SC.toast('已从 PDF 提取 ' + res.pages + ' 页并填入' + (slot === 'a' ? '答案' : '题目') + '，请继续选择或粘贴' + (slot === 'a' ? '题目' : '答案'), 'success');
      }
      return;
    }
    // 先重绘，让 textarea 拿到提取出的文字，再走统一的解析流程（单份合并模式）
    if (ui.screen === IMPORT) renderImport();
    const ok = runParseImport(false);
    if (ui.screen === IMPORT) renderImport();
    if (ok && ui.import.parsed) {
      SC.toast('已从 PDF 提取 ' + res.pages + ' 页并解析 ' + ui.import.parsed.questions.length + ' 道题', 'success');
      setTimeout(function () {
        const el = $('import-preview-root');
        if (el && el.firstElementChild) {
          try { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { /* ignore */ }
        }
      }, 90);
    } else {
      SC.toast(ui.import.error || '已提取 PDF 文字，但未能识别出题目，可检查下方文字并修改后重试', 'error');
    }
  }

  window.__onPdfPicked = function (mode, name, b64) {
    mode = String(mode || 'import');
    if (mode === 'backup') {
      SC.toast('备份文件不是 PDF，请选择 .json 备份文件', 'error');
      return;
    }
    let bytes;
    try {
      if (!SC.base64ToBytes) throw new Error('PDF 组件未加载');
      bytes = SC.base64ToBytes(b64);
    } catch (e) {
      const im = ensureImportState();
      if (ui.screen !== IMPORT) { ui.stack = [HOME]; showScreen(IMPORT); }
      im.splitMode = mode === 'import-a' || mode === 'import-q';
      im.error = 'PDF 文件解码失败，请重试。';
      im.parsed = null;
      im.pdfBusy = false;
      im.pdfSlot = '';
      renderImport();
      SC.toast('PDF 文件解码失败，请重试', 'error');
      return;
    }
    const slot = mode === 'import-a' ? 'a' : (mode === 'import-q' ? 'q' : '');
    importPdfBytes(name, bytes, slot);
  };

  window.__onFilePicked = function (mode, name, text) {
    mode = String(mode || 'import');
    name = String(name || '');
    text = String(text == null ? '' : text);
    if (mode === 'backup') {
      handleBackupFile(name, text);
      return;
    }
    const im = ensureImportState();
    if (mode === 'import-q' || mode === 'import-a') {
      const slot = mode === 'import-a' ? 'a' : 'q';
      im.splitMode = true;
      if (slot === 'q') { im.qText = text; im.qFilename = name; }
      else { im.aText = text; im.aFilename = name; }
      im.parsed = null;
      im.error = null;
      im.pdfBusy = false;
      im.pdfSlot = '';
      im.previewExpanded = false;
      if (ui.screen !== IMPORT) {
        ui.stack = [HOME];
        showScreen(IMPORT);
      }
      if (!text.trim()) {
        im.error = '文件内容为空，请检查文件或改用粘贴内容。';
        renderImport();
        return;
      }
      renderImport();
      if (im.qText.trim() && im.aText.trim()) {
        const ok = runParseImport(false);
        if (ui.screen === IMPORT) renderImport();
        if (ok && im.parsed) {
          SC.toast('已读取题目与答案并匹配 ' + im.parsed.questions.length + ' 道题', 'success');
          setTimeout(function () {
            const el = $('import-preview-root');
            if (el && el.firstElementChild) {
              try { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { /* ignore */ }
            }
          }, 80);
        } else {
          SC.toast(im.error || '已读取文件，但未能解析，请检查下方内容', 'error');
        }
      } else {
        SC.toast('已载入' + (slot === 'q' ? '题目' : '答案') + '文件，请继续选择或粘贴' + (slot === 'q' ? '答案' : '题目'), 'success');
      }
      return;
    }
    // 单份合并导入
    im.splitMode = false;
    im.filename = name;
    im.text = text;
    im.parsed = null;
    im.error = null;
    im.pdfBusy = false;
    im.pdfSlot = '';
    im.previewExpanded = false;
    if (ui.screen !== IMPORT) {
      ui.stack = [HOME];
      showScreen(IMPORT);
    }
    // 关键：若导入页已打开，先把新内容同步进现有 textarea，
    // 否则 runParseImport 读到的是旧输入框内容，会把刚选中的文件内容覆盖为空。
    const ta = $('import-text');
    if (ta) ta.value = text;
    if (!text.trim()) {
      im.error = '文件内容为空，请检查文件或改用粘贴内容。';
      renderImport();
      return;
    }
    const ok = runParseImport(true);
    renderImport();
    if (ok && im.parsed) {
      setTimeout(function () {
        const el = $('import-preview-root');
        if (el && el.firstElementChild) {
          try { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { /* ignore */ }
        }
      }, 80);
    }
  };

  window.__androidBack = function () {
    try { return handleBack(); } catch (e) { console.error(e); return false; }
  };

  // 原生读取文件失败（超过大小限制、权限或编码异常）时回调
  window.__onFilePickError = function (mode, message) {
    const msg = String(message || '读取文件失败，请重试');
    mode = String(mode || 'import');
    if (mode === 'backup') { SC.toast(msg, 'error'); return; }
    const im = ensureImportState();
    if (ui.screen !== IMPORT) {
      ui.stack = [HOME];
      showScreen(IMPORT);
    }
    im.error = msg;
    im.parsed = null;
    im.pdfBusy = false;
    im.pdfSlot = '';
    if (ui.screen === IMPORT) updateImportAfterParse();
    SC.toast(msg, 'error');
  };

  /* ============================================================
     交互事件
     ============================================================ */
  function onChooseOption(key) {
    const ctx = currentQuizInfo();
    if (!ctx) return;
    if (ctx.session.answers[ctx.key]) return;
    const q = ctx.q;
    if (q.type !== 'single' && q.type !== 'multiple' && q.type !== 'judge') return;
    const k = String(key || '').toUpperCase();
    if (q.options.map(function (_, i) { return SC.optionKey(i); }).indexOf(k) < 0) return;
    const base = Array.isArray(ui.quizDraft) ? ui.quizDraft.slice() : [];
    if (q.type === 'multiple') {
      const pos = base.indexOf(k);
      if (pos >= 0) base.splice(pos, 1); else base.push(k);
      ui.quizDraft = SC.sortKeys(base);
    } else {
      ui.quizDraft = base[0] === k ? [] : [k];
    }
    if (isPaperSession(ctx.session)) {
      S.setPaperDraft(ctx.key, ui.quizDraft);
      const pill = document.querySelector('.quiz-top .mini-pill');
      if (pill) pill.textContent = '答题卡 ' + S.paperAnsweredCount(ctx.session) + '/' + ctx.session.items.length;
    }
    updateQuizSelectionUI();
  }

  function submitCurrentQuiz(picked, opts) {
    const ctx = currentQuizInfo();
    if (!ctx || ctx.session.answers[ctx.key]) return;
    if (isPaperSession(ctx.session)) {
      SC.toast('试卷模式请继续作答，全部完成后点“交卷”统一判分');
      return;
    }
    const res = S.submitAnswer(ctx.key, picked, opts);
    if (!res.ok) { SC.toast(res.error || '提交失败', 'error'); return; }
    ui.quizDraft = [];
    renderQuiz();
    scrollToQuizFeedback();
  }

  function nextQuizQuestion() {
    const ctx = currentQuizInfo();
    if (!ctx) return;
    const session = ctx.session;
    if (isPaperSession(session)) {
      paperStep(1);
      return;
    }
    if (ctx.idx >= session.items.length - 1) {
      const entry = S.finishSession();
      if (!entry) { SC.toast('结算失败，请重试', 'error'); return; }
      stopQuizTimer();
      resetQuizUi();
      ui.result = { entry: entry, mode: 'session', expanded: {} };
      showScreen(RESULT);
      renderResult();
    } else {
      session.currentIndex = ctx.idx + 1;
      S.save();
      ui.quizDraft = [];
      renderQuiz();
      startQuizTimer();
      const sc = $('quiz-scroll');
      if (sc) sc.scrollTop = 0;
    }
  }

  function handleAction(action, el, e) {
    switch (action) {
      /* ---------- nav ---------- */
      case 'nav-tab': {
        const tab = el.dataset.tab;
        if (TAB_SCREENS[tab]) navigateToTab(tab);
        break;
      }
      case 'back':
        handleBack();
        break;
      case 'go-home':
        navigateToTab(HOME);
        break;
      case 'go-import':
        openImport();
        break;
      case 'open-settings':
        openSettingsSheet();
        break;
      case 'close-sheet':
        closeSheet();
        break;
      case 'modal-cancel':
        closeModal();
        break;
      case 'modal-ok': {
        const cb = ui.modalCb;
        ui.modalCb = null;
        let ret;
        if (cb) {
          try { ret = cb(); } catch (err) { console.error(err); ret = true; }
        }
        if (ret !== false) closeModal();
        else ui.modalCb = cb;
        break;
      }
      case 'close-lightbox':
        closeLightbox();
        break;
      case 'lightbox-zoom': {
        const stage = $('lightbox-stage');
        if (stage) {
          const zoomed = stage.classList.toggle('zoomed');
          const txt = $('lb-zoom-text');
          if (txt) txt.textContent = zoomed ? '适应屏幕' : '放大';
        }
        break;
      }
      case 'open-lightbox':
        openLightbox(el.dataset.src || '', el.dataset.title || '查看图片');
        break;

      /* ---------- home ---------- */
      case 'home-mode': {
        const m = el.dataset.mode === 'train' ? 'train' : 'paper';
        if (S.state.settings.homeMode === m) break;
        S.state.settings.homeMode = m;
        S.save();
        renderHome();
        break;
      }
      case 'pick-bank':
        openBankPickerSheet();
        break;
      case 'pick-bank-item': {
        const id = el.dataset.id;
        const bank = S.getBank(id);
        if (!bank) break;
        S.setActiveBank(id);
        if (!S.state.lastConfig || S.state.lastConfig.bankId !== id) { S.state.lastConfig = null; S.save(); }
        closeSheet();
        showScreen(HOME);
        renderHome();
        SC.toast('已切换到「' + bank.name + '」');
        break;
      }
      case 'manage-banks':
        closeSheet();
        navigateToTab(BANKS);
        break;
      case 'home-module': {
        const bank = S.getActiveBank();
        if (!bank) break;
        let cfg = getHomeConfig(bank);
        const m = el.dataset.module || '__all';
        if (m === '__all') cfg.modules = [];
        else if (cfg.modules.length === 0) cfg.modules = [m];
        else {
          const pos = cfg.modules.indexOf(m);
          if (pos >= 0) cfg.modules.splice(pos, 1); else cfg.modules.push(m);
        }
        clampTrainCount(bank, cfg);
        setHomeConfig(bank, cfg);
        renderHomeKeepScroll();
        break;
      }
      case 'home-type': {
        const bank = S.getActiveBank();
        if (!bank) break;
        let cfg = getHomeConfig(bank);
        const raw = el.dataset.type || '__all';
        if (raw === '__all') {
          cfg.types = [];
        } else {
          const b = SC.bucketOf(raw);
          if (!b || !b.types.length) break;
          const active = cfg.types.length > 0 && b.types.some(function (t) { return cfg.types.indexOf(t) >= 0; });
          if (active) cfg.types = [];
          else cfg.types = b.types.slice();
        }
        clampTrainCount(bank, cfg);
        setHomeConfig(bank, cfg);
        renderHomeKeepScroll();
        break;
      }
      case 'home-scope': {
        const bank = S.getActiveBank();
        if (!bank) break;
        let cfg = getHomeConfig(bank);
        cfg.scope = el.dataset.scope || 'all';
        clampTrainCount(bank, cfg);
        setHomeConfig(bank, cfg);
        renderHomeKeepScroll();
        break;
      }
      case 'paper-module': {
        const bank = S.getActiveBank();
        if (!bank) break;
        let cfg = getPaperConfig(bank);
        const m = el.dataset.module || '__all';
        if (m === '__all') cfg.modules = [];
        else if (cfg.modules.length === 0) cfg.modules = [m];
        else {
          const pos = cfg.modules.indexOf(m);
          if (pos >= 0) cfg.modules.splice(pos, 1); else cfg.modules.push(m);
        }
        setPaperConfig(bank, cfg);
        renderHomeKeepScroll();
        break;
      }
      case 'paper-scope': {
        const bank = S.getActiveBank();
        if (!bank) break;
        let cfg = getPaperConfig(bank);
        cfg.scope = el.dataset.scope || 'all';
        setPaperConfig(bank, cfg);
        renderHomeKeepScroll();
        break;
      }
      case 'paper-step': {
        const bank = S.getActiveBank();
        if (!bank) break;
        const kind = el.dataset.kind;
        if (BUCKETS.every(function (b) { return b.id !== kind; })) break;
        const delta = parseInt(el.dataset.delta, 10) || 0;
        let cfg = getPaperConfig(bank);
        cfg.counts[kind] = SC.clamp((cfg.counts[kind] || 0) + delta, 0, 999);
        cfg = setPaperConfig(bank, cfg);
        const inp = $('paper-count-' + kind);
        if (inp) inp.value = String(cfg.counts[kind]);
        updatePaperFeedbackUI(bank, cfg);
        break;
      }
      case 'paper-clear': {
        const bank = S.getActiveBank();
        if (!bank) break;
        let cfg = getPaperConfig(bank);
        cfg.counts = { choice: 0, fill: 0, judge: 0, essay: 0 };
        setPaperConfig(bank, cfg);
        renderHomeKeepScroll();
        break;
      }
      case 'start-paper':
        startQuizFromHome();
        break;
      case 'count-dec':
      case 'count-inc': {
        const bank = S.getActiveBank();
        if (!bank) break;
        let cfg = getHomeConfig(bank);
        const delta = action === 'count-inc' ? 1 : -1;
        cfg.count = SC.clamp(cfg.count + delta, 1, 9999);
        cfg = setHomeConfig(bank, cfg);
        const available = S.computeCounts(bank, cfg).total;
        updateHomeCountUI(bank, cfg, available, false);
        break;
      }
      case 'count-set': {
        const bank = S.getActiveBank();
        if (!bank) break;
        let cfg = getHomeConfig(bank);
        const n = parseInt(el.dataset.n, 10);
        if (!isFinite(n) || n < 1) break;
        cfg.count = n;
        cfg = setHomeConfig(bank, cfg);
        const available = S.computeCounts(bank, cfg).total;
        updateHomeCountUI(bank, cfg, available, false);
        break;
      }
      case 'start-quiz':
        startQuizFromHome();
        break;
      case 'resume-session':
        resumeSession();
        break;
      case 'discard-session': {
        const session = S.getValidSession();
        if (!session) { renderHome(); break; }
        openConfirm({
          title: '放弃上次练习？',
          message: '「' + session.title + '」中尚未完成的进度将被清除。已经提交的答题统计、错题本与收藏不会撤销。',
          confirmText: '放弃练习',
          danger: true,
          onConfirm: function () {
            S.discardActiveSession();
            renderHomeKeepScroll();
            SC.toast('已放弃上次练习');
          }
        });
        break;
      }

      /* ---------- banks ---------- */
      case 'open-bank': {
        const id = el.dataset.id;
        const from = el.dataset.from || (TAB_SCREENS[ui.screen] ? ui.screen : BANKS);
        openBankDetail(id, from);
        break;
      }
      case 'use-bank': {
        const id = el.dataset.id;
        const bank = S.getBank(id);
        if (!bank) break;
        if (S.state.activeBankId === id) {
          navigateToTab(HOME);
          break;
        }
        S.setActiveBank(id);
        S.state.lastConfig = null;
        S.save();
        SC.toast('已切换到「' + bank.name + '」');
        navigateToTab(HOME);
        break;
      }
      case 'bank-menu':
        openBankMenuSheet(el.dataset.id);
        break;
      case 'rename-bank': {
        const bank = S.getBank(el.dataset.id);
        closeSheet();
        if (!bank) break;
        openPromptModal({
          title: '重命名题库',
          message: '给这个题库起一个好记的名字（最多 30 个字）。',
          value: bank.name,
          placeholder: '题库名称',
          maxlength: 30,
          confirmText: '保存',
          emptyText: '题库名称不能为空',
          onConfirm: function (v) {
            if (S.renameBank(bank.id, v)) {
              SC.toast('已重命名为「' + v + '」');
              if (ui.screen === BANK_DETAIL) renderBankDetail();
              else if (ui.screen === BANKS) renderBanks();
            } else {
              SC.toast('重命名失败', 'error');
            }
          }
        });
        break;
      }
      case 'export-bank': {
        const bank = S.getBank(el.dataset.id);
        closeSheet();
        if (!bank) break;
        const json = S.exportBankJSON(bank.id);
        if (!json) { SC.toast('导出失败', 'error'); break; }
        saveTextFile(sanitizeFilename(bank.name) + '.json', json, 'application/json');
        break;
      }
      case 'delete-bank': {
        const bank = S.getBank(el.dataset.id);
        closeSheet();
        if (!bank) break;
        openConfirm({
          title: '删除题库？',
          message: '删除「' + bank.name + '」后，其中 ' + bank.questions.length + ' 道题以及相关的错题、收藏、练习进度和记录都会被清除，且无法恢复。',
          confirmText: '删除题库',
          danger: true,
          onConfirm: function () {
            if (S.deleteBank(bank.id)) {
              navigateToTab(BANKS);
              SC.toast('题库已删除');
            } else {
              SC.toast('删除失败', 'error');
            }
          }
        });
        break;
      }
      case 'bank-module': {
        ui.bankView.module = el.dataset.module || 'all';
        ui.bankView.expandedKey = null;
        renderBankDetailKeepScroll();
        break;
      }
      case 'bank-type': {
        ui.bankView.type = el.dataset.type || 'all';
        ui.bankView.expandedKey = null;
        renderBankDetailKeepScroll();
        break;
      }
      case 'bank-clear-filter': {
        ui.bankView.search = '';
        ui.bankView.module = 'all';
        ui.bankView.type = 'all';
        ui.bankView.expandedKey = null;
        renderBankDetailKeepScroll();
        break;
      }
      case 'toggle-bank-q': {
        const qid = el.dataset.qid;
        const now = ui.bankView.expandedKey === qid ? null : qid;
        ui.bankView.expandedKey = now;
        renderBankDetailKeepScroll();
        if (now) scrollToCard('bank-list-root', 'data-qcard', now);
        break;
      }
      case 'toggle-bank-fav': {
        const key = el.dataset.key;
        const on = S.toggleFavorite(key);
        SC.toast(on ? '已收藏本题' : '已取消收藏');
        renderBankQuestionList();
        break;
      }

      /* ---------- import ---------- */
      case 'pick-import-file':
        ensureImportState();
        if (ui.import.pdfBusy) break;
        pickFile('import');
        break;
      case 'pick-import-slot': {
        ensureImportState();
        if (ui.import.pdfBusy) break;
        const slot = el.dataset.slot === 'a' ? 'a' : 'q';
        pickFile(slot === 'a' ? 'import-a' : 'import-q');
        break;
      }
      case 'paste-clipboard':
        ensureImportState();
        if (ui.import.pdfBusy) break;
        pasteFromClipboard(el.dataset.slot || '');
        break;
      case 'switch-import-split': {
        ensureImportState();
        if (ui.import.pdfBusy) break;
        syncImportDom();
        ui.import.splitMode = el.dataset.split === '1';
        ui.import.parsed = null;
        ui.import.error = null;
        ui.import.previewExpanded = false;
        renderImport();
        break;
      }
      case 'fill-template': {
        ensureImportState();
        const kind = el.dataset.kind || 'json';
        const tpl = SC.TEMPLATES[kind];
        if (!tpl) break;
        ui.import.splitMode = false;
        ui.import.text = tpl;
        ui.import.filename = '';
        ui.import.parsed = null;
        ui.import.error = null;
        ui.import.pdfBusy = false;
        ui.import.mode = 'new';
        ui.import.name = '';
        ui.import.previewExpanded = false;
        renderImport();
        SC.toast(kind === 'text' ? '已填入示例模板（PDF 导入也按这套排版），可直接解析或修改后导入' : '已填入示例模板，可直接解析或修改后导入');
        break;
      }
      case 'fill-split-template': {
        ensureImportState();
        if (ui.import.pdfBusy) break;
        const slot = el.dataset.slot === 'a' ? 'a' : 'q';
        const tpl = SC.SPLIT_TEMPLATES && SC.SPLIT_TEMPLATES[slot === 'a' ? 'answer' : 'question'];
        if (!tpl) break;
        ui.import.splitMode = true;
        if (slot === 'a') { ui.import.aText = tpl; ui.import.aFilename = ''; }
        else { ui.import.qText = tpl; ui.import.qFilename = ''; }
        ui.import.parsed = null;
        ui.import.error = null;
        ui.import.pdfBusy = false;
        ui.import.mode = 'new';
        ui.import.previewExpanded = false;
        renderImport();
        SC.toast('已填入' + (slot === 'a' ? '答案' : '题目') + '示例，' + (ui.import.qText.trim() && ui.import.aText.trim() ? '可直接点“解析题目与答案”' : '请继续填入另一部分'));
        break;
      }
      case 'fill-split-both': {
        ensureImportState();
        if (ui.import.pdfBusy) break;
        if (!SC.SPLIT_TEMPLATES) break;
        ui.import.splitMode = true;
        ui.import.qText = SC.SPLIT_TEMPLATES.question;
        ui.import.qFilename = '';
        ui.import.aText = SC.SPLIT_TEMPLATES.answer;
        ui.import.aFilename = '';
        ui.import.parsed = null;
        ui.import.error = null;
        ui.import.pdfBusy = false;
        ui.import.mode = 'new';
        ui.import.name = '';
        ui.import.previewExpanded = false;
        renderImport();
        SC.toast('已填入分卷示例（题目 + 答案），可直接点“解析题目与答案”');
        break;
      }
      case 'clear-import': {
        ensureImportState();
        if (ui.import.pdfBusy) break;
        ui.import = freshImportState({ splitMode: !!ui.import.splitMode });
        renderImport();
        break;
      }
      case 'clear-import-slot': {
        ensureImportState();
        if (ui.import.pdfBusy) break;
        const slot = el.dataset.slot === 'a' ? 'a' : 'q';
        if (slot === 'a') { ui.import.aText = ''; ui.import.aFilename = ''; }
        else { ui.import.qText = ''; ui.import.qFilename = ''; }
        ui.import.parsed = null;
        ui.import.error = null;
        ui.import.previewExpanded = false;
        renderImport();
        break;
      }
      case 'parse-import': {
        if (ui.import.pdfBusy) break;
        const ok = runParseImport(false);
        if (ok) {
          updateImportAfterParse(false);
          const pv = $('import-preview-root');
          if (pv && pv.firstElementChild) {
            setTimeout(function () { try { pv.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (err) { /* ignore */ } }, 60);
          }
          SC.toast('解析成功，请确认后导入', 'success');
        } else {
          updateImportAfterParse(false);
          SC.toast(ui.import.error || '解析失败', 'error');
        }
        break;
      }
      case 'toggle-preview-list': {
        ui.import.previewExpanded = !ui.import.previewExpanded;
        const pv = $('import-preview-root');
        if (pv) pv.innerHTML = renderImportPreview();
        break;
      }
      case 'confirm-import':
        confirmImport();
        break;
      case 'import-help':
        openImportHelpSheet();
        break;
      case 'copy-template': {
        const kind = el.dataset.kind || 'json';
        let tpl = SC.TEMPLATES[kind];
        if (!tpl && SC.SPLIT_TEMPLATES) {
          if (kind === 'split-q') tpl = SC.SPLIT_TEMPLATES.question;
          else if (kind === 'split-a') tpl = SC.SPLIT_TEMPLATES.answer;
        }
        if (tpl) copyText(tpl, '已复制示例，可粘贴到对应输入框或文本文件');
        break;
      }

      /* ---------- quiz ---------- */
      case 'quiz-exit':
        openQuizExitSheet();
        break;
      case 'quiz-continue':
        closeSheet();
        break;
      case 'quiz-save-exit': {
        const curSession = S.getValidSession();
        if (curSession && isPaperSession(curSession)) flushPaperDraft();
        const target = ui.stack.length ? ui.stack.pop() : HOME;
        closeSheet();
        returnTo(target);
        break;
      }
      case 'quiz-discard': {
        const target = ui.stack.length ? ui.stack.pop() : HOME;
        openConfirm({
          title: '放弃本次' + (S.getValidSession() && isPaperSession(S.getValidSession()) ? '试卷' : '练习') + '？',
          message: '本次尚未结束，放弃后不会生成练习记录，未完成的题目和试卷草稿会清除（' + (S.getValidSession() && isPaperSession(S.getValidSession()) ? '交卷时才会统一判分，草稿不会进入错题本' : '已提交的错题、收藏和统计不会撤销') + '）。',
          confirmText: '放弃本次',
          danger: true,
          onConfirm: function () {
            S.discardActiveSession();
            resetQuizUi();
            closeSheet();
            returnTo(target);
            SC.toast('已放弃本次练习');
          }
        });
        break;
      }
      case 'quiz-fav': {
        const key = el.dataset.key;
        const on = S.toggleFavorite(key);
        const btn = $('quiz-fav-btn');
        if (btn) {
          btn.classList.toggle('active', on);
          btn.innerHTML = SC.icon(on ? 'starFill' : 'star');
        }
        SC.toast(on ? '已收藏本题' : '已取消收藏');
        break;
      }
      case 'choose-option':
        onChooseOption(el.dataset.key);
        break;
      case 'submit-answer': {
        const picked = collectCurrentAnswer();
        const ctx = currentQuizInfo();
        if (!ctx) break;
        if (!hasDraftAnswer(ctx.q, picked)) { SC.toast(ctx.q.type === 'fill' ? '请至少填写一个空' : (ctx.q.type === 'essay' ? '请先写下你的解答' : '请先选择答案'), 'warn'); break; }
        submitCurrentQuiz(picked);
        break;
      }
      case 'reveal-answer':
        submitCurrentQuiz([], { allowEmpty: true });
        break;
      case 'quiz-next':
        nextQuizQuestion();
        break;
      case 'paper-prev':
        paperStep(-1);
        break;
      case 'paper-next':
        paperStep(1);
        break;
      case 'open-card-sheet':
        openQuizCardSheet();
        break;
      case 'card-jump': {
        const i = parseInt(el.dataset.index, 10);
        if (!isFinite(i)) break;
        closeSheet();
        gotoQuizIndex(i);
        break;
      }
      case 'card-prev':
        closeSheet();
        paperStep(-1);
        break;
      case 'card-next':
        closeSheet();
        paperStep(1);
        break;
      case 'paper-submit':
        closeSheet();
        openSubmitPaperConfirm();
        break;

      /* ---------- result ---------- */
      case 'open-history': {
        const hid = el.dataset.id;
        const hEntry = (S.state.history || []).find(function (x) { return x.id === hid; });
        if (!hEntry) { SC.toast('这条练习记录已不存在', 'error'); break; }
        ui.stack = [REVIEW];
        ui.result = { entry: hEntry, mode: 'history', expanded: {} };
        showScreen(RESULT);
        renderResult();
        break;
      }
      case 'result-home':
        returnTo(HOME);
        break;
      case 'result-back': {
        const target = ui.stack.length ? ui.stack.pop() : (ui.result && ui.result.mode === 'history' ? REVIEW : HOME);
        returnTo(target);
        break;
      }
      case 'result-retrain': {
        const r = ui.result;
        if (!r) break;
        const s = r.entry.answers || {};
        const keys = r.entry.items.filter(function (k) { const a = s[k]; return a && a.correct === false; });
        if (!keys.length) { SC.toast('本次没有客观错题'); break; }
        openPoolDrawSheet({ keys: keys, title: '错题重练', poolType: 'resultWrong', bankId: r.entry.bankId, kindName: '客观错题' });
        break;
      }
      case 'result-redraw': {
        const r = ui.result;
        if (!r) break;
        const cfg = r.entry.drawConfig;
        const bank = r.entry.bankId ? S.getBank(r.entry.bankId) : null;
        if (!cfg || !bank) { SC.toast('原题库或抽题配置已不可用，请返回首页重新组卷', 'error'); break; }
        if (r.entry.meta && r.entry.meta.type === 'paper') beginPaperQuiz(bank.id, cfg);
        else if (r.entry.meta && r.entry.meta.type === 'draw') beginDrawQuiz(bank.id, cfg);
        else { SC.toast('当前记录不支持重新组卷，请返回首页操作', 'warn'); }
        break;
      }
      case 'toggle-result-q': {
        if (!ui.result) break;
        const key = el.dataset.key;
        const was = !!ui.result.expanded[key];
        const next = {};
        if (!was) next[key] = true;
        ui.result.expanded = next;
        renderResultKeepScroll();
        if (!was) scrollToCard('result-review-root', 'data-rkey', key);
        break;
      }

      /* ---------- review ---------- */
      case 'review-tab':
        ui.reviewTab = el.dataset.tab || 'wrong';
        ui.reviewExpanded = null;
        renderReviewKeepScroll();
        break;
      case 'toggle-review-q': {
        const key = el.dataset.key;
        const now = ui.reviewExpanded === key ? null : key;
        ui.reviewExpanded = now;
        renderReviewKeepScroll();
        if (now) scrollToCard('review-content', 'data-vkey', now);
        break;
      }
      case 'review-toggle-fav': {
        const key = el.dataset.key;
        const on = S.toggleFavorite(key);
        SC.toast(on ? '已收藏本题' : '已取消收藏');
        if (ui.reviewTab === 'favorite' && !on) ui.reviewExpanded = null;
        renderReviewKeepScroll();
        break;
      }
      case 'review-remove-wrong': {
        const key = el.dataset.key;
        S.removeWrong(key);
        if (ui.reviewExpanded === key) ui.reviewExpanded = null;
        SC.toast('已移出错题本');
        renderReviewKeepScroll();
        break;
      }
      case 'pool-draw': {
        const pool = el.dataset.pool === 'favorite' ? 'favorite' : 'wrong';
        const list = pool === 'wrong' ? S.getWrongList() : S.getFavoriteList();
        if (!list.length) { SC.toast(pool === 'wrong' ? '错题本是空的' : '还没有收藏题目'); break; }
        openPoolDrawSheet({
          keys: list.map(function (it) { return it.key; }),
          title: pool === 'wrong' ? '错题重练' : '收藏重练',
          poolType: pool,
          bankId: null,
          kindName: pool === 'wrong' ? '错题' : '收藏题'
        });
        break;
      }
      case 'pool-count': {
        if (!ui.poolDraw) break;
        const n = parseInt(el.dataset.n, 10);
        if (!isFinite(n)) break;
        ui.poolDraw.count = n;
        updatePoolSheetUI();
        break;
      }
      case 'pool-dec':
      case 'pool-inc': {
        if (!ui.poolDraw) break;
        ui.poolDraw.count += (action === 'pool-inc' ? 1 : -1);
        updatePoolSheetUI();
        break;
      }
      case 'pool-start':
        startPoolFromSheet();
        break;

      /* ---------- settings ---------- */
      case 'set-theme': {
        S.state.settings.theme = ['light', 'dark', 'auto'].indexOf(el.dataset.v) >= 0 ? el.dataset.v : 'auto';
        S.save();
        applyTheme();
        syncSettingsSegs();
        break;
      }
      case 'set-font': {
        S.state.settings.fontScale = el.dataset.v === 'large' ? 'large' : 'normal';
        S.save();
        applyFont();
        syncSettingsSegs();
        break;
      }
      case 'export-backup': {
        const json = S.exportBackupJSON();
        saveTextFile('组卷宝-备份-' + SC.fileStamp() + '.json', json, 'application/json');
        break;
      }
      case 'restore-backup':
        pickFile('backup');
        break;
      case 'clear-records': {
        openConfirm({
          title: '清空练习记录？',
          message: '将清空错题本、收藏、答题进度、练习历史与每日统计，但会保留所有题库、外观设置与抽题偏好。此操作不可撤销，建议先导出备份。',
          confirmText: '清空记录',
          danger: true,
          onConfirm: function () {
            S.clearRecords();
            ui.reviewExpanded = null;
            ui.reviewTab = 'wrong';
            closeSheet();
            if (ui.screen === REVIEW) renderReview();
            else if (ui.screen === HOME) renderHome();
            SC.toast('练习记录已清空');
          }
        });
        break;
      }
      default:
        break;
    }
  }

  document.addEventListener('click', function (e) {
    const target = e.target;
    if (!target || typeof target.closest !== 'function') return;
    const el = target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action;
    if (!action) return;
    // 已提交的选项被 disabled，不会触发 click；其余交给统一分发
    handleAction(action, el, e);
  });

  document.addEventListener('input', function (e) {
    const t = e.target;
    if (!t) return;
    if (ui.screen === QUIZ && (t.id === 'essay-input' || (t.classList && t.classList.contains('fill-input')))) {
      const ctx = currentQuizInfo();
      if (!ctx || ctx.session.answers[ctx.key]) return;
      if (ctx.q.type === 'fill') {
        const i = parseInt(t.dataset.fillIndex, 10);
        const n = SC.fillBlanks(ctx.q).length;
        const arr = Array.isArray(ui.quizDraft) ? ui.quizDraft.slice() : [];
        while (arr.length < n) arr.push('');
        if (isFinite(i) && i >= 0 && i < n) arr[i] = t.value;
        ui.quizDraft = arr.slice(0, n);
      } else if (ctx.q.type === 'essay') {
        ui.quizDraft = [t.value];
      }
      if (isPaperSession(ctx.session)) schedulePaperDraftSave();
      else updateQuizActionsUI();
      return;
    }
    if (!t.id) return;
    if (t.id === 'count-input' && ui.screen === HOME) {
      const n = parseInt(t.value, 10);
      if (isFinite(n) && n >= 1) {
        const bank = S.getActiveBank();
        if (!bank) return;
        let cfg = getHomeConfig(bank);
        cfg.count = Math.min(n, 9999);
        cfg = setHomeConfig(bank, cfg);
        const available = S.computeCounts(bank, cfg).total;
        updateHomeCountUI(bank, cfg, available, true);
      }
    } else if (t.id === 'count-slider' && ui.screen === HOME) {
      const bank = S.getActiveBank();
      if (!bank) return;
      const n = parseInt(t.value, 10);
      if (!isFinite(n)) return;
      let cfg = getHomeConfig(bank);
      cfg.count = n;
      cfg = setHomeConfig(bank, cfg);
      const available = S.computeCounts(bank, cfg).total;
      updateHomeCountUI(bank, cfg, available, false);
    } else if (t.id === 'bank-search' && ui.screen === BANK_DETAIL) {
      ui.bankView.search = t.value;
      renderBankQuestionList();
    } else if ((t.id === 'import-text' || t.id === 'import-q-text' || t.id === 'import-a-text') && ui.screen === IMPORT) {
      const im = ensureImportState();
      if (t.id === 'import-text') im.text = t.value;
      else if (t.id === 'import-q-text') im.qText = t.value;
      else im.aText = t.value;
      im.parsed = null;
      im.error = null;
      updateImportEditorUI();
    } else if (t.id === 'import-name' && ui.screen === IMPORT) {
      ui.import.name = t.value;
    } else if (ui.screen === HOME && t.classList && t.classList.contains('paper-count-input')) {
      const bank = S.getActiveBank();
      if (!bank) return;
      const kind = t.dataset.kind;
      if (BUCKETS.every(function (b) { return b.id !== kind; })) return;
      let cfg = getPaperConfig(bank);
      let n = parseInt(t.value, 10);
      if (!isFinite(n) || n < 0) n = 0;
      cfg.counts[kind] = Math.min(n, 999);
      cfg = setPaperConfig(bank, cfg);
      updatePaperFeedbackUI(bank, cfg);
    }
  });

  document.addEventListener('change', function (e) {
    const t = e.target;
    if (!t) return;
    if (ui.screen === QUIZ && (t.id === 'essay-input' || (t.classList && t.classList.contains('fill-input')))) {
      const ctx = currentQuizInfo();
      if (!ctx || ctx.session.answers[ctx.key]) return;
      syncDraftFromDom();
      if (isPaperSession(ctx.session)) persistPaperDraftNow();
      else updateQuizActionsUI();
      return;
    }
    if (ui.screen === HOME && t.classList && t.classList.contains('paper-count-input')) {
      const bank = S.getActiveBank();
      if (!bank) return;
      const kind = t.dataset.kind;
      if (BUCKETS.every(function (b) { return b.id !== kind; })) return;
      let cfg = getPaperConfig(bank);
      let n = parseInt(t.value, 10);
      if (!isFinite(n) || n < 0) n = 0;
      cfg.counts[kind] = Math.min(n, 999);
      setPaperConfig(bank, cfg);
      renderHomeKeepScroll();
      return;
    }
    if (t.id === 'count-input' || t.id === 'count-slider') {
      if (ui.screen !== HOME) return;
      const bank = S.getActiveBank();
      if (!bank) return;
      let cfg = getHomeConfig(bank);
      let n = parseInt(t.value, 10);
      if (!isFinite(n) || n < 1) n = 1;
      cfg.count = Math.min(n, 9999);
      setHomeConfig(bank, cfg);
      renderHomeKeepScroll();
    } else if (t.name === 'import-mode' && ui.screen === IMPORT) {
      ui.import.mode = t.value === 'append' ? 'append' : 'new';
      const labels = document.querySelectorAll('#import-preview-root .radio-card');
      for (let i = 0; i < labels.length; i++) {
        const input = labels[i].querySelector('input[type="radio"]');
        labels[i].classList.toggle('active', !!input && input.checked);
      }
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target && e.target.id === 'modal-input') {
      e.preventDefault();
      const okBtn = document.querySelector('#modal-root [data-action="modal-ok"]');
      if (okBtn) okBtn.click();
    }
    if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.getAttribute && e.target.getAttribute('data-action') === 'toggle-bank-q') {
      e.preventDefault();
      handleAction('toggle-bank-q', e.target, e);
    }
  });

  document.addEventListener('focusin', function (e) {
    const t = e.target;
    if (t && t.id === 'import-text' && window.AndroidBridge && typeof AndroidBridge.onInputFocus === 'function') {
      // 可选：原生端无需额外处理，保留钩子
    }
  });

  const fileInput = $('file-picker');
  if (fileInput) {
    fileInput.addEventListener('change', function (e) {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const mode = ui.pickerMode;
      const isPdf = /\.pdf$/i.test(f.name || '') || f.type === 'application/pdf';
      const slot = mode === 'import-a' ? 'a' : (mode === 'import-q' ? 'q' : '');
      const reader = new FileReader();
      if (isPdf && (mode === 'import' || slot)) {
        // PDF 以二进制读取后交给 pdf.js 提取文字
        reader.onload = function () {
          importPdfBytes(f.name, new Uint8Array(reader.result), slot);
        };
        reader.onerror = function () { SC.toast('读取 PDF 文件失败', 'error'); };
        try { reader.readAsArrayBuffer(f); } catch (err) { SC.toast('读取 PDF 文件失败', 'error'); }
      } else {
        reader.onload = function () {
          window.__onFilePicked(mode, f.name, SC.decodeTextBytes(reader.result));
        };
        reader.onerror = function () { SC.toast('读取文件失败', 'error'); };
        try { reader.readAsArrayBuffer(f); } catch (err) { SC.toast('读取文件失败', 'error'); }
      }
      e.target.value = '';
    });
  }

  /* ============================================================
     初始化
     ============================================================ */
  let storageWarnAt = 0;
  SC.onStorageError = function () {
    const now = Date.now();
    if (now - storageWarnAt < 6000) return;
    storageWarnAt = now;
    SC.toast('本地存储空间不足，部分更改可能未保存。请删除不用的题库或减少图片后重试。', 'error');
  };

  function init() {
    if (window.DesktopBridge) document.documentElement.dataset.platform = 'windows';
    applyTheme();
    applyFont();
    if (window.matchMedia) {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      const onChange = function () { if (S.state.settings.theme === 'auto') applyTheme(); };
      if (mq.addEventListener) mq.addEventListener('change', onChange);
      else if (mq.addListener) mq.addListener(onChange);
    }
    showScreen(HOME);
    renderHome();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();