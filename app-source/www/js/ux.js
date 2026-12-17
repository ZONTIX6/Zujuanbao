/* ============================================================
   组卷宝 · Enterprise UX Layer (v2.6.0)
   界面增强：启动动画、快捷下拉菜单、自定义光标、光标聚光灯、
   磁吸按钮、倾斜卡片、滚动渐显、气泡提示、轮播图、帮助手风琴、
   回到顶部，以及版本更新检查与更新提示。
   不修改任何题库 / 组卷 / 导入业务逻辑。
   ============================================================ */
(function () {
  'use strict';

  const doc = document;
  const html = doc.documentElement;
  const APP_META = window.ZJB_APP || { version: '2.6.0', repo: 'ZONTIX6/Zujuanbao' };
  const reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const fineQuery = window.matchMedia ? window.matchMedia('(hover: hover) and (pointer: fine) and (min-width: 1000px)') : null;
  let fineActive = false;
  let tooltipTarget = null;

  /* ---------- 0. Helpers ---------- */
  function $id(id) { return doc.getElementById(id); }
  function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
  function escHtml(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function createEl(tag, className, attrs) {
    const el = doc.createElement(tag);
    if (className) el.className = className;
    if (attrs) Object.keys(attrs).forEach(function (k) { el.setAttribute(k, attrs[k]); });
    return el;
  }

  const ICON = {
    paper: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4M10 12h5M10 16h5"/></svg>',
    target: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.2"/><circle cx="12" cy="12" r="1" fill="currentColor"/></svg>',
    upload: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4M7.5 8.5 12 4l4.5 4.5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></svg>',
    info: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.2v.2"/></svg>',
    settings: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1.2l1.8-1.4-2-3.4-2.1.9a7 7 0 0 0-2-1.2L14.3 3h-4L9.9 5.7a7 7 0 0 0-2 1.2l-2.1-.9-2 3.4 1.8 1.4a7 7 0 0 0 0 2.4l-1.8 1.4 2 3.4 2.1-.9a7 7 0 0 0 2 1.2l.4 2.7h4l.4-2.7a7 7 0 0 0 2-1.2l2.1.9 2-3.4-1.8-1.4c.06-.4.1-.8.1-1.2Z"/></svg>',
    chevron: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>',
    top: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M6 11l6-6 6 6"/></svg>'
  };

  /* ---------- 1. Launch splash ---------- */
  const bootEl = $id('ux-boot');
  let bootStart = Date.now();
  const SPLASH_MIN = reducedMotion ? 450 : 1750;
  let bootHidden = false;
  let bootGo = false;
  let bootHideRequested = false;
  let bootHideTimer = 0;

  function notifySplashDone() {
    try {
      if (window.AndroidBridge && typeof AndroidBridge.setSplashDone === 'function') AndroidBridge.setSplashDone();
    } catch (e) { /* ignore */ }
  }
  function scheduleBootHide() {
    if (bootHidden || !bootEl) return;
    clearTimeout(bootHideTimer);
    const wait = Math.max(0, SPLASH_MIN - (Date.now() - bootStart));
    bootHideTimer = setTimeout(doBootLeave, reducedMotion ? 0 : wait);
  }
  function doBootLeave() {
    if (bootHidden || !bootEl) return;
    bootHidden = true;
    bootEl.classList.add('ux-leave');
    setTimeout(function () {
      if (bootEl && bootEl.parentNode) bootEl.parentNode.removeChild(bootEl);
      notifySplashDone();
    }, reducedMotion ? 40 : 680);
  }
  function startBootAnimation() {
    if (bootGo || bootHidden || !bootEl) return;
    bootGo = true;
    bootStart = Date.now();
    bootEl.classList.add('ux-splash-go');
    if (bootHideRequested) scheduleBootHide();
  }
  function hideBoot() {
    if (bootHidden || !bootEl) return;
    bootHideRequested = true;
    if (!bootGo) return;
    scheduleBootHide();
  }

  /* ---------- 2. Overlay elements ---------- */
  const spotlight = createEl('div'); spotlight.id = 'ux-spotlight';
  const cursorDot = createEl('div'); cursorDot.id = 'ux-cursor-dot';
  const cursorRing = createEl('div'); cursorRing.id = 'ux-cursor-ring';
  const tooltip = createEl('div'); tooltip.id = 'ux-tooltip'; tooltip.setAttribute('role', 'tooltip');
  const topBtn = createEl('button', '', { id: 'ux-top', type: 'button', 'aria-label': '回到顶部', 'data-ux-tip': '回到顶部' });
  topBtn.innerHTML = ICON.top;
  const menu = createEl('div', '', { id: 'ux-menu', role: 'menu', 'aria-label': '快捷操作' });
  menu.innerHTML =
    '<div class="ux-menu-label">QUICK ACTIONS · 快捷操作</div>' +
    '<button type="button" class="ux-menu-item" role="menuitem" data-ux-menu="paper"><span class="um-ic">' + ICON.paper + '</span><span>随机组卷<small>定量抽题，生成整套试卷</small></span></button>' +
    '<button type="button" class="ux-menu-item" role="menuitem" data-ux-menu="train"><span class="um-ic">' + ICON.target + '</span><span>专项训练<small>纯选择 / 填空 / 判断 / 大题</small></span></button>' +
    '<button type="button" class="ux-menu-item" role="menuitem" data-ux-menu="import"><span class="um-ic">' + ICON.upload + '</span><span>导入题库<small>JSON / CSV / PDF / 文本</small></span></button>' +
    '<button type="button" class="ux-menu-item" role="menuitem" data-ux-menu="help"><span class="um-ic">' + ICON.info + '</span><span>导入格式说明<small>查看分卷与模板示例</small></span></button>' +
    '<div class="ux-menu-sep"></div>' +
    '<button type="button" class="ux-menu-item" role="menuitem" data-ux-menu="settings"><span class="um-ic">' + ICON.settings + '</span><span>完整设置与备份<small>主题、字号、数据备份</small></span></button>';

  const updateBanner = createEl('button', '', { id: 'ux-update-banner', type: 'button', 'aria-label': '发现新版本，点击查看更新内容', 'data-ux-update': 'open' });
  updateBanner.innerHTML =
    '<span class="ux-ub-icon"><img src="assets/logo-192.png" alt=""></span>' +
    '<span class="ux-ub-text"><b id="ux-ub-title">发现新版本</b><small id="ux-ub-sub">点击查看更新内容</small></span>' +
    '<span class="ux-ub-cta">查看更新 ›</span>';
  const updateRoot = createEl('div', '', { id: 'ux-update-root', role: 'dialog', 'aria-modal': 'true', 'aria-label': '版本更新' });

  function mountOverlayNodes() {
    if (!spotlight.parentNode) doc.body.appendChild(spotlight);
    if (!cursorDot.parentNode) doc.body.appendChild(cursorDot);
    if (!cursorRing.parentNode) doc.body.appendChild(cursorRing);
    if (!tooltip.parentNode) doc.body.appendChild(tooltip);
    if (!topBtn.parentNode) doc.body.appendChild(topBtn);
    if (!menu.parentNode) doc.body.appendChild(menu);
    if (!updateBanner.parentNode) doc.body.appendChild(updateBanner);
    if (!updateRoot.parentNode) doc.body.appendChild(updateRoot);
  }
  mountOverlayNodes();

  /* ---------- 3. Screen & scroll tracking ---------- */
  function activeScreen() { return doc.querySelector('#screens .screen.active'); }
  function activeScroller() {
    const s = activeScreen();
    if (!s) return null;
    if (s.id === 'screen-quiz') return s.querySelector('.quiz-scroll') || s;
    return s;
  }
  function scrollTopValue() {
    const sc = activeScroller();
    if (!sc) return 0;
    if (sc.classList.contains('screen')) return sc.scrollTop || 0;
    return sc.scrollTop || 0;
  }
  function updateTopBtn() {
    const show = scrollTopValue() > 260;
    topBtn.classList.toggle('show', show);
    const s = activeScreen();
    topBtn.classList.toggle('ux-top-quiz', !!(s && s.id === 'screen-quiz'));
  }
  doc.addEventListener('scroll', function () {
    if (scrollRaf) return;
    scrollRaf = requestAnimationFrame(function () { scrollRaf = 0; updateTopBtn(); });
  }, true);
  let scrollRaf = 0;

  topBtn.addEventListener('click', function () {
    const sc = activeScroller();
    if (!sc) return;
    try { sc.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' }); }
    catch (e) { sc.scrollTop = 0; }
  });

  /* ---------- 4. Custom cursor + spotlight + tooltip visibility ---------- */
  let mouseX = window.innerWidth / 2, mouseY = window.innerHeight / 2;
  let ringX = mouseX, ringY = mouseY, spotX = mouseX, spotY = mouseY;
  let cursorRaf = 0;
  let pointerDown = false;

  function cursorLoop() {
    ringX += (mouseX - ringX) * 0.22;
    ringY += (mouseY - ringY) * 0.22;
    spotX += (mouseX - spotX) * 0.10;
    spotY += (mouseY - spotY) * 0.10;
    cursorRing.style.transform = 'translate3d(' + ringX.toFixed(1) + 'px,' + ringY.toFixed(1) + 'px,0)';
    spotlight.style.transform = 'translate3d(' + spotX.toFixed(1) + 'px,' + spotY.toFixed(1) + 'px,0)';
    if (Math.abs(mouseX - ringX) > 0.2 || Math.abs(mouseY - ringY) > 0.2 || Math.abs(mouseX - spotX) > 0.4 || Math.abs(mouseY - spotY) > 0.4) {
      cursorRaf = requestAnimationFrame(cursorLoop);
    } else {
      cursorRaf = 0;
    }
  }
  function kickCursorLoop() { if (!cursorRaf) cursorRaf = requestAnimationFrame(cursorLoop); }

  function setFineActive(on) {
    fineActive = !!on;
    html.classList.toggle('ux-cursor-on', fineActive);
    if (fineActive) {
      cursorDot.style.transform = 'translate3d(' + mouseX + 'px,' + mouseY + 'px,0)';
      cursorRing.style.transform = 'translate3d(' + mouseX + 'px,' + mouseY + 'px,0)';
      spotlight.style.transform = 'translate3d(' + mouseX + 'px,' + mouseY + 'px,0)';
      if (topBtn) topBtn.classList.add('ux-magnetic');
      if (doc.readyState !== 'loading') setTimeout(scheduleEnhance, 0);
    } else {
      html.classList.remove('ux-pointer-hover', 'ux-pointer-down', 'ux-pointer-text');
      hideTooltip();
    }
  }
  if (fineQuery) {
    setFineActive(fineQuery.matches);
    const handler = function (e) { setFineActive(e.matches); };
    if (fineQuery.addEventListener) fineQuery.addEventListener('change', handler);
    else if (fineQuery.addListener) fineQuery.addListener(handler);
  }

  function isTextTarget(target) {
    return !!(target && target.closest && target.closest('input, textarea, select, [contenteditable="true"]'));
  }
  function isHoverTarget(target) {
    return !!(target && target.closest && target.closest('button, a, [role="button"], .bank-card, .chip, .mode-tab, .q-item-main, .sheet-bank-item, .history-card, .stat-card, .ux-slide-cta, .ux-menu-item, .ux-acc-head, .nav-item'));
  }

  /* Tilt & magnetic state */
  let tiltEl = null, magEl = null;

  function clearTilt() {
    if (!tiltEl) return;
    tiltEl.style.removeProperty('--ux-rx');
    tiltEl.style.removeProperty('--ux-ry');
    tiltEl.classList.remove('ux-tilting');
    tiltEl = null;
  }
  function clearMag() {
    if (!magEl) return;
    magEl.style.removeProperty('--ux-mx');
    magEl.style.removeProperty('--ux-my');
    magEl.classList.remove('ux-mag-active');
    magEl = null;
  }
  function updateTilt(e) {
    const target = e.target && e.target.closest ? e.target.closest('.ux-tilt') : null;
    if (!target) { clearTilt(); return; }
    if (tiltEl && tiltEl !== target) clearTilt();
    tiltEl = target;
    const r = target.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    const ry = clamp(px * 5.2, -2.6, 2.6);
    const rx = clamp(-py * 4.4, -2.2, 2.2);
    target.classList.add('ux-tilting');
    target.style.setProperty('--ux-rx', rx.toFixed(2) + 'deg');
    target.style.setProperty('--ux-ry', ry.toFixed(2) + 'deg');
  }
  function updateMag(e) {
    const target = e.target && e.target.closest ? e.target.closest('.ux-magnetic') : null;
    if (!target) { clearMag(); return; }
    if (magEl && magEl !== target) clearMag();
    magEl = target;
    const r = target.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const dx = clamp((e.clientX - (r.left + r.width / 2)) * 0.16, -5, 5);
    const dy = clamp((e.clientY - (r.top + r.height / 2)) * 0.22, -4, 4);
    target.classList.add('ux-mag-active');
    target.style.setProperty('--ux-mx', dx.toFixed(2) + 'px');
    target.style.setProperty('--ux-my', dy.toFixed(2) + 'px');
  }

  doc.addEventListener('pointermove', function (e) {
    mouseX = e.clientX; mouseY = e.clientY;
    if (fineActive) {
      cursorDot.style.transform = 'translate3d(' + mouseX + 'px,' + mouseY + 'px,0)';
      spotlight.style.transform = 'translate3d(' + mouseX + 'px,' + mouseY + 'px,0)';
      kickCursorLoop();
      html.classList.toggle('ux-pointer-hover', isHoverTarget(e.target) && !isTextTarget(e.target));
      html.classList.toggle('ux-pointer-text', isTextTarget(e.target));
      updateTilt(e);
      updateMag(e);
    }
  }, { passive: true });

  doc.addEventListener('pointerdown', function (e) {
    if (!fineActive) return;
    pointerDown = true;
    html.classList.add('ux-pointer-down');
    if (!isTextTarget(e.target)) {
      mouseX = e.clientX; mouseY = e.clientY;
      ringX = e.clientX; ringY = e.clientY;
      cursorDot.style.transform = 'translate3d(' + mouseX + 'px,' + mouseY + 'px,0)';
      cursorRing.style.transform = 'translate3d(' + ringX + 'px,' + ringY + 'px,0)';
    }
  }, { passive: true });
  doc.addEventListener('pointerup', function () {
    pointerDown = false;
    html.classList.remove('ux-pointer-down');
  }, { passive: true });
  doc.addEventListener('pointerleave', function () {
    if (!fineActive) return;
    html.classList.remove('ux-pointer-down', 'ux-pointer-hover', 'ux-pointer-text');
    clearTilt(); clearMag();
  });
  doc.addEventListener('pointerenter', function () {
    if (!fineActive) return;
  });

  /* ---------- 5. Tooltip ---------- */
  function showTooltip(target) {
    if (!fineActive || !target) return;
    const text = target.getAttribute('data-ux-tip');
    if (!text) return;
    tooltipTarget = target;
    tooltip.textContent = text;
    tooltip.classList.remove('below');
    tooltip.classList.add('show');
    const r = target.getBoundingClientRect();
    const tr = tooltip.getBoundingClientRect();
    let left = r.left + r.width / 2 - tr.width / 2;
    left = clamp(left, 10, window.innerWidth - tr.width - 10);
    let top = r.top - tr.height - 9;
    if (top < 8) {
      top = r.bottom + 9;
      tooltip.classList.add('below');
    }
    tooltip.style.left = left.toFixed(0) + 'px';
    tooltip.style.top = top.toFixed(0) + 'px';
  }
  function hideTooltip() {
    tooltipTarget = null;
    tooltip.classList.remove('show');
  }
  doc.addEventListener('pointerover', function (e) {
    if (!fineActive) return;
    const t = e.target && e.target.closest ? e.target.closest('[data-ux-tip]') : null;
    if (t) showTooltip(t); else hideTooltip();
  }, { passive: true });
  doc.addEventListener('pointerout', function (e) {
    if (!fineActive || !tooltipTarget) return;
    const related = e.relatedTarget;
    if (related && tooltipTarget.contains && tooltipTarget.contains(related)) return;
    const t = e.target && e.target.closest ? e.target.closest('[data-ux-tip]') : null;
    if (t === tooltipTarget) hideTooltip();
  }, { passive: true });
  doc.addEventListener('focusin', function (e) {
    if (!fineActive) return;
    const t = e.target && e.target.closest ? e.target.closest('[data-ux-tip]') : null;
    if (t) showTooltip(t);
  });
  doc.addEventListener('focusout', function () { if (tooltipTarget) hideTooltip(); });
  window.addEventListener('scroll', hideTooltip, true);

  /* ---------- 6. Settings dropdown quick menu ---------- */
  let menuOpen = false;
  let menuAnchor = null;
  let skipSettingsMenu = false;

  function openMenu(anchor) {
    closeTooltipSafe();
    menuAnchor = anchor;
    menu.style.visibility = 'hidden';
    menu.classList.add('open');
    const r = anchor.getBoundingClientRect();
    const mw = 220;
    const mh = menu.offsetHeight || 300;
    let left = clamp(r.right - mw, 10, window.innerWidth - mw - 10);
    let top = r.bottom + 8;
    if (top + mh > window.innerHeight - 10) top = Math.max(10, r.top - mh - 8);
    menu.style.left = left.toFixed(0) + 'px';
    menu.style.top = top.toFixed(0) + 'px';
    menu.style.visibility = 'visible';
    menuOpen = true;
    if (anchor.setAttribute) anchor.setAttribute('aria-expanded', 'true');
  }
  function closeTooltipSafe() { hideTooltip(); }
  function closeMenu() {
    if (!menuOpen) return;
    menuOpen = false;
    menu.classList.remove('open');
    if (menuAnchor) {
      try { menuAnchor.setAttribute('aria-expanded', 'false'); } catch (e) { /* ignore */ }
    }
    menuAnchor = null;
  }

  function fireAction(action) {
    const b = doc.createElement('button');
    b.type = 'button';
    b.setAttribute('data-action', action);
    b.style.position = 'fixed'; b.style.left = '-9999px'; b.style.top = '-9999px';
    doc.body.appendChild(b);
    b.click();
    setTimeout(function () { if (b.parentNode) b.parentNode.removeChild(b); }, 30);
  }
  function enterHomeMode(mode) {
    const homeActive = doc.querySelector('#screen-home.active');
    if (!homeActive) {
      const navHome = doc.querySelector('#bottom-nav [data-action="nav-tab"][data-tab="home"]');
      if (navHome) navHome.click(); else fireAction('nav-tab');
    }
    setTimeout(function () {
      const btn = doc.querySelector('#screen-home [data-action="home-mode"][data-mode="' + mode + '"]');
      if (btn) btn.click();
    }, homeActive ? 0 : 90);
  }

  doc.addEventListener('click', function (e) {
    const nav = $id('bottom-nav');
    if (!nav || !nav.classList.contains('ux-nav-locked')) return;
    const hit = e.target && e.target.closest ? e.target.closest('#bottom-nav [data-action]') : null;
    if (hit) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);

  doc.addEventListener('click', function (e) {
    const settingsBtn = e.target && e.target.closest ? e.target.closest('[data-action="open-settings"]') : null;
    if (settingsBtn) {
      if (skipSettingsMenu) { skipSettingsMenu = false; return; }
      e.preventDefault();
      e.stopImmediatePropagation();
      if (menuOpen && menuAnchor === settingsBtn) closeMenu();
      else openMenu(settingsBtn);
      return;
    }
    if (menuOpen && !(e.target && e.target.closest && e.target.closest('#ux-menu'))) closeMenu();
  }, true);

  doc.addEventListener('click', function (e) {
    const item = e.target && e.target.closest ? e.target.closest('[data-ux-menu]') : null;
    if (!item) return;
    const act = item.getAttribute('data-ux-menu');
    const anchor = menuAnchor;
    closeMenu();
    if (act === 'paper') enterHomeMode('paper');
    else if (act === 'train') enterHomeMode('train');
    else if (act === 'import') fireAction('go-import');
    else if (act === 'help') fireAction('import-help');
    else if (act === 'settings' && anchor) {
      skipSettingsMenu = true;
      anchor.click();
      setTimeout(function () { skipSettingsMenu = false; }, 60);
    }
  });

  doc.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && menuOpen) { closeMenu(); }
  });
  window.addEventListener('resize', function () { closeMenu(); hideTooltip(); });
  window.addEventListener('scroll', function () { if (menuOpen) closeMenu(); }, true);

  /* ---------- 7. Help sheet accordion ---------- */
  function convertHelpAccordion() {
    const root = $id('sheet-root');
    if (!root) return;
    const blocks = root.querySelectorAll('.help-block:not([data-ux-acc])');
    if (!blocks.length) return;
    blocks.forEach(function (block, idx) {
      const h3 = null;
      let heading = null;
      for (let i = 0; i < block.children.length; i++) {
        if (block.children[i].tagName === 'H3') { heading = block.children[i]; break; }
      }
      if (!heading) return;
      block.setAttribute('data-ux-acc', '1');
      const title = heading.textContent || '';
      const btn = createEl('button', 'ux-acc-head', { type: 'button', 'aria-expanded': 'false' });
      const span = createEl('span'); span.textContent = title;
      const chev = createEl('span', 'ux-acc-chev'); chev.innerHTML = ICON.chevron;
      btn.appendChild(span); btn.appendChild(chev);
      const body = createEl('div', 'ux-acc-body');
      const inner = createEl('div', 'ux-acc-inner');
      const content = createEl('div', 'ux-acc-content');
      const rest = [];
      for (let i = 0; i < block.children.length; i++) {
        const child = block.children[i];
        if (child !== heading) rest.push(child);
      }
      rest.forEach(function (child) { content.appendChild(child); });
      inner.appendChild(content);
      body.appendChild(inner);
      heading.parentNode.removeChild(heading);
      block.insertBefore(btn, block.firstChild);
      block.appendChild(body);
      const open = idx === 0;
      block.classList.toggle('ux-acc-open', open);
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }
  doc.addEventListener('click', function (e) {
    const head = e.target && e.target.closest ? e.target.closest('.ux-acc-head') : null;
    if (!head) return;
    const block = head.closest('.help-block');
    if (!block) return;
    const willOpen = !block.classList.contains('ux-acc-open');
    const parent = block.parentNode;
    if (parent) {
      const siblings = parent.querySelectorAll('.help-block.ux-acc-open');
      for (let i = 0; i < siblings.length; i++) {
        if (siblings[i] === block) continue;
        siblings[i].classList.remove('ux-acc-open');
        const b = siblings[i].querySelector(':scope > .ux-acc-head');
        if (b) b.setAttribute('aria-expanded', 'false');
      }
    }
    block.classList.toggle('ux-acc-open', willOpen);
    head.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
  });

  /* ---------- 8. Carousel ---------- */
  let carouselTimer = null;
  function initCarousel(el) {
    if (!el || el.__uxCarousel) return;
    const track = el.querySelector('[data-ux-carousel-track]');
    const dots = Array.prototype.slice.call(el.querySelectorAll('[data-ux-carousel-dot]'));
    if (!track) return;
    const slides = Array.prototype.slice.call(track.children);
    if (slides.length < 2) return;
    let idx = 0;
    let paused = false;
    let resumeTimer = 0;
    let raf = 0;
    function setDots() {
      dots.forEach(function (d, i) { d.classList.toggle('active', i === idx); });
    }
    function go(i, smooth) {
      const n = slides.length;
      idx = ((i % n) + n) % n;
      const left = idx * track.clientWidth;
      try { track.scrollTo({ left: left, behavior: smooth && !reducedMotion ? 'smooth' : 'auto' }); }
      catch (e) { track.scrollLeft = left; }
      setDots();
    }
    function next() { go(idx + 1, true); }
    function prev() { go(idx - 1, true); }
    function onScroll() {
      if (raf) return;
      raf = requestAnimationFrame(function () {
        raf = 0;
        const w = track.clientWidth || 1;
        const i = Math.round(track.scrollLeft / w);
        idx = clamp(i, 0, slides.length - 1);
        setDots();
      });
    }
    track.addEventListener('scroll', onScroll, { passive: true });
    el.addEventListener('pointerenter', function () { paused = true; });
    el.addEventListener('pointerleave', function () { paused = false; });
    el.addEventListener('focusin', function () { paused = true; });
    el.addEventListener('focusout', function () { paused = false; });
    el.addEventListener('pointerdown', function () {
      paused = true;
      if (resumeTimer) clearTimeout(resumeTimer);
    }, { passive: true });
    el.addEventListener('pointerup', function () {
      if (resumeTimer) clearTimeout(resumeTimer);
      resumeTimer = setTimeout(function () { paused = false; }, 3500);
    }, { passive: true });
    window.addEventListener('resize', function () {
      if (!el.isConnected) return;
      go(idx, false);
    });
    if (carouselTimer) clearInterval(carouselTimer);
    if (!reducedMotion) {
      carouselTimer = setInterval(function () {
        if (!el.isConnected) { clearInterval(carouselTimer); return; }
        if (paused || doc.hidden || !el.offsetParent) return;
        go(idx + 1, true);
      }, 6500);
    }
    el.__uxCarousel = { next: next, prev: prev, go: function (i) { go(i, true); } };
  }

  doc.addEventListener('click', function (e) {
    const prevBtn = e.target && e.target.closest ? e.target.closest('[data-ux-carousel-prev]') : null;
    if (prevBtn) {
      const c = prevBtn.closest('[data-ux-carousel]');
      if (c && c.__uxCarousel) c.__uxCarousel.prev();
      return;
    }
    const nextBtn = e.target && e.target.closest ? e.target.closest('[data-ux-carousel-next]') : null;
    if (nextBtn) {
      const c = nextBtn.closest('[data-ux-carousel]');
      if (c && c.__uxCarousel) c.__uxCarousel.next();
      return;
    }
    const dot = e.target && e.target.closest ? e.target.closest('[data-ux-carousel-dot]') : null;
    if (dot) {
      const c = dot.closest('[data-ux-carousel]');
      const i = parseInt(dot.getAttribute('data-ux-carousel-dot'), 10);
      if (c && c.__uxCarousel && isFinite(i)) c.__uxCarousel.go(i);
    }
  });

  /* ---------- 9. Reveal on scroll ---------- */
  let revealObserver = null;
  const pendingReveal = new Set();
  if (typeof IntersectionObserver !== 'undefined' && !reducedMotion) {
    revealObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('ux-in');
          revealObserver.unobserve(entry.target);
          pendingReveal.delete(entry.target);
        }
      });
    }, { root: null, threshold: 0.04, rootMargin: '0px 0px -12px 0px' });
  }

  const REVEAL_SELECTOR = [
    '.page > .ux-carousel',
    '.page > .mode-tabs',
    '.page > .stat-strip',
    '.page > .resume-card',
    '.page > .setup-card',
    '.page > .import-tip',
    '.page > .active-bank-card',
    '.page > .bank-section',
    '.page > .format-hint-card',
    '.page > .bank-hero',
    '.page > .mastery-card',
    '.page > .bank-tools',
    '.page > .list-count',
    '.page > .q-list',
    '.page > .import-intro',
    '.page > .import-mode-tabs',
    '.page > .split-guide',
    '.page > .split-card',
    '.page > .import-editor-card',
    '.page > #import-parse-btn',
    '.page > .preview-card',
    '.page > .stat-grid',
    '.page > .week-card',
    '.page > .seg-tabs',
    '.page > .review-list',
    '.page > .review-empty',
    '.page > .result-hero',
    '.page > .result-actions',
    '.page > .review-block',
    '.page > .empty-card'
  ].join(', ');

  let revealForScreen = null;
  function decorateReveal(screen) {
    if (!screen || reducedMotion) return;
    const list = screen.querySelectorAll(REVEAL_SELECTOR);
    let i = 0;
    list.forEach(function (el) {
      if (el.classList.contains('ux-reveal')) return;
      const delay = Math.min(i * 45, 225);
      el.style.setProperty('--ux-delay', delay + 'ms');
      el.classList.add('ux-reveal');
      if (revealObserver) {
        pendingReveal.add(el);
        revealObserver.observe(el);
      } else {
        el.classList.add('ux-in');
      }
      i++;
    });
  }

  /* ---------- 10. DOM enhancement pass ---------- */
  let enhanceRaf = 0;
  function scheduleEnhance() {
    if (enhanceRaf) return;
    enhanceRaf = requestAnimationFrame(function () { enhanceRaf = 0; enhanceAll(); });
  }

  function decorateTooltips(root) {
    root = root || doc;
    const list = root.querySelectorAll('.icon-btn[aria-label], .nav-item, .bank-select, .stepper[aria-label], .ux-carousel-btn[aria-label], .text-btn[data-action="import-help"]');
    for (let i = 0; i < list.length; i++) {
      const el = list[i];
      if (el.hasAttribute('data-ux-tip')) continue;
      let tip = '';
      if (el.classList.contains('nav-item')) tip = (el.textContent || '').trim();
      else if (el.classList.contains('bank-select')) tip = '切换当前题库';
      else tip = el.getAttribute('aria-label') || (el.textContent || '').trim();
      if (tip) el.setAttribute('data-ux-tip', tip);
    }
  }

  function decorateInteractive(root) {
    root = root || doc;
    if (fineActive) {
      const tiltables = root.querySelectorAll('.bank-card, .stat-card, .week-card, .mode-tab');
      for (let i = 0; i < tiltables.length; i++) {
        if (!tiltables[i].classList.contains('ux-tilt')) tiltables[i].classList.add('ux-tilt');
      }
      const magnetables = root.querySelectorAll('.primary-cta:not(:disabled), .abc-main, .page-head .btn-primary-small, .home-head .icon-btn, .ux-slide-cta');
      for (let i = 0; i < magnetables.length; i++) {
        if (!magnetables[i].classList.contains('ux-magnetic')) magnetables[i].classList.add('ux-magnetic');
      }
    }
    const carousels = root.querySelectorAll('[data-ux-carousel]');
    for (let i = 0; i < carousels.length; i++) initCarousel(carousels[i]);
  }

  function enhanceAll() {
    const active = activeScreen();
    if (active && revealForScreen !== active) {
      revealForScreen = active;
      decorateReveal(active);
    }
    decorateInteractive(doc);
    decorateTooltips(doc);
    syncUpdateRow();
  }

  function clearPendingReveal() {
    if (!revealObserver) return;
    pendingReveal.forEach(function (el) {
      revealObserver.unobserve(el);
      el.classList.remove('ux-reveal', 'ux-in');
      el.style.removeProperty('--ux-delay');
    });
    pendingReveal.clear();
  }
  function syncActiveScreen() {
    const active = activeScreen();
    const nav = $id('bottom-nav');
    if (nav) nav.classList.toggle('ux-nav-locked', !!(active && active.id === 'screen-quiz'));
    if (active !== lastActive) {
      lastActive = active;
      closeMenu();
      clearTilt(); clearMag();
      hideTooltip();
      clearPendingReveal();
      revealForScreen = null;
      scheduleEnhance();
    }
    updateTopBtn();
  }
  let lastActive = null;

  /* ---------- 11. Version update check & prompt ---------- */
  const LS_LAST_CHECK = 'zjb_update_checked_at';
  const LS_SKIP_VERSION = 'zjb_update_skipped_version';
  const UPDATE_ENDPOINTS = [
    { url: 'https://api.github.com/repos/' + APP_META.repo + '/releases/latest', timeout: 4200, primary: true },
    { url: 'https://fastly.jsdelivr.net/gh/' + APP_META.repo + '@main/update.json', timeout: 4500 },
    { url: 'https://cdn.jsdelivr.net/gh/' + APP_META.repo + '@main/update.json', timeout: 4500 },
    { url: 'https://raw.githubusercontent.com/' + APP_META.repo + '/main/update.json', timeout: 4500 }
  ];
  const UPDATE_CLOSE_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>';
  const UPDATE_DL_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v12M7 11l5 5 5-5M5 20h14"/></svg>';
  let updateCheckBusy = false;
  let latestReleaseInfo = null;
  let updateDialogOpen = false;
  let lastFocusedBeforeUpdate = null;
  let lastCheckState = { state: 'idle', info: null };

  function lsGet(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v == null ? fallback : v;
    } catch (e) { return fallback; }
  }
  function lsSet(key, value) {
    try { localStorage.setItem(key, value); } catch (e) { /* ignore */ }
  }
  function normalizeVersion(v) {
    const s = String(v == null ? '' : v).trim().replace(/^v/i, '');
    const m = s.match(/^\d+(?:\.\d+){0,3}/);
    return m ? m[0] : '';
  }
  function compareVersions(a, b) {
    const pa = String(a || '').split('.').map(function (x) { return parseInt(x, 10) || 0; });
    const pb = String(b || '').split('.').map(function (x) { return parseInt(x, 10) || 0; });
    const len = Math.max(pa.length, pb.length);
    for (let i = 0; i < len; i++) {
      const d = (pa[i] || 0) - (pb[i] || 0);
      if (d !== 0) return d > 0 ? 1 : -1;
    }
    return 0;
  }
  function normalizeRelease(raw, source) {
    if (!raw || typeof raw !== 'object') return null;
    const tag = raw.tag_name || raw.version || raw.name || '';
    const version = normalizeVersion(tag);
    if (!version) return null;
    const assets = [];
    if (Array.isArray(raw.assets)) {
      raw.assets.forEach(function (a) {
        if (!a) return;
        const url = String(a.browser_download_url || a.url || '');
        if (url) assets.push({ name: String(a.name || ''), url: url });
      });
    }
    return {
      version: version,
      tag: String(tag),
      htmlUrl: String(raw.html_url || raw.htmlUrl || ''),
      notes: String(raw.body || raw.notes || ''),
      publishedAt: String(raw.published_at || raw.publishedAt || ''),
      assets: assets,
      source: source
    };
  }
  function fetchJson(url, timeoutMs) {
    return new Promise(function (resolve, reject) {
      let settled = false;
      let ctrl = null;
      const opts = { cache: 'no-store', headers: { Accept: 'application/json' } };
      if (typeof AbortController !== 'undefined') {
        ctrl = new AbortController();
        opts.signal = ctrl.signal;
      }
      const timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        if (ctrl) { try { ctrl.abort(); } catch (e) { /* ignore */ } }
        reject(new Error('timeout'));
      }, timeoutMs);
      fetch(url, opts).then(function (res) {
        if (!res.ok) throw new Error('http_' + res.status);
        return res.json();
      }).then(function (data) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(data);
      }).catch(function (err) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      });
    });
  }
  function fetchLatestRelease() {
    return new Promise(function (resolve) {
      let done = false;
      let pending = UPDATE_ENDPOINTS.length;
      let best = null;
      function finish() {
        if (done) return;
        done = true;
        resolve(best);
      }
      UPDATE_ENDPOINTS.forEach(function (ep) {
        fetchJson(ep.url, ep.timeout).then(function (raw) {
          const info = normalizeRelease(raw, ep.primary ? 'api' : 'fallback');
          if (!info) return;
          if (ep.primary) { best = info; finish(); return; }
          if (!best || compareVersions(info.version, best.version) > 0) best = info;
        }).catch(function () { /* try next source */ }).then(function () {
          pending--;
          if (pending === 0) finish();
        });
      });
      setTimeout(finish, 5000);
    });
  }
  function updatePlatform() {
    if (window.DesktopBridge) return 'windows';
    if (window.AndroidBridge) return 'android';
    const ua = navigator.userAgent || '';
    if (/Android/i.test(ua)) return 'android';
    if (/Windows/i.test(ua)) return 'windows';
    return 'web';
  }
  function pickUpdateAsset(info) {
    const list = (info && info.assets) || [];
    const p = updatePlatform();
    const patterns = p === 'android' ? [/\.apk(\?|$)/i]
      : (p === 'windows' ? [/\.zip(\?|$)/i] : [/\.apk(\?|$)/i, /\.zip(\?|$)/i]);
    for (let i = 0; i < patterns.length; i++) {
      for (let j = 0; j < list.length; j++) {
        if (patterns[i].test(list[j].name) || patterns[i].test(list[j].url)) return list[j].url;
      }
    }
    return '';
  }
  function openExternalUrl(url) {
    if (!url || !/^https?:\/\//i.test(url)) return false;
    try {
      if (window.DesktopBridge && typeof window.DesktopBridge.openExternal === 'function') {
        window.DesktopBridge.openExternal(url);
        return true;
      }
      if (window.AndroidBridge && typeof window.AndroidBridge.openUrl === 'function') {
        window.AndroidBridge.openUrl(url);
        return true;
      }
      const w = window.open(url, '_blank', 'noopener');
      if (!w) window.location.href = url;
      return true;
    } catch (e) { return false; }
  }
  function renderReleaseInline(s) {
    let out = escHtml(s);
    out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
    out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    return out;
  }
  function renderReleaseNotes(text) {
    const src = String(text == null ? '' : text).replace(/\r\n?/g, '\n').trim();
    if (!src) return '<p>新版本已发布，建议下载安装体验最新功能与问题修复。</p>';
    const lines = src.split('\n');
    let out = '';
    let inList = false;
    function closeList() {
      if (inList) { out += '</ul>'; inList = false; }
    }
    lines.forEach(function (line) {
      const t = line.trim();
      if (!t) { closeList(); return; }
      const h = t.match(/^#{1,4}\s+(.+)$/);
      if (h) {
        closeList();
        out += '<div class="un-h">' + renderReleaseInline(h[1]) + '</div>';
        return;
      }
      const li = t.match(/^(?:[-*•]|\d+[.)、])\s+(.+)$/);
      if (li) {
        if (!inList) { out += '<ul>'; inList = true; }
        out += '<li>' + renderReleaseInline(li[1]) + '</li>';
        return;
      }
      closeList();
      out += '<p>' + renderReleaseInline(t) + '</p>';
    });
    closeList();
    return out;
  }
  function formatReleaseDate(s) {
    if (!s) return '';
    const d = new Date(s);
    if (isNaN(d.getTime())) return '';
    function pad(n) { return n < 10 ? '0' + n : '' + n; }
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function updateStatusText() {
    const cur = APP_META.version;
    if (lastCheckState.state === 'checking') return '正在检查最新版本…';
    if (lastCheckState.state === 'latest') return '当前已是最新版本 v' + cur;
    if (lastCheckState.state === 'newer' && lastCheckState.info) return '发现新版本 v' + lastCheckState.info.version + ' · 点击查看';
    if (lastCheckState.state === 'skipped' && lastCheckState.info) return '已跳过 v' + lastCheckState.info.version + ' · 点击可重新检查';
    if (lastCheckState.state === 'error') return '检查失败 · 点击重试';
    return '当前版本 v' + cur + ' · 点击检查 GitHub 最新发布';
  }
  function syncUpdateRow() {
    const btn = $id('ux-check-update-btn');
    if (!btn) return;
    const st = $id('ux-update-status');
    if (st) {
      const txt = updateStatusText();
      if (st.textContent !== txt) st.textContent = txt;
    }
    btn.classList.toggle('is-busy', updateCheckBusy || lastCheckState.state === 'checking');
    btn.classList.toggle('has-update', lastCheckState.state === 'newer');
  }
  function showUpdateBanner(info) {
    if (!info) return;
    const title = $id('ux-ub-title');
    const sub = $id('ux-ub-sub');
    if (title) title.textContent = '发现新版本 v' + info.version;
    if (sub) sub.textContent = '当前 v' + APP_META.version + ' · 点击查看更新内容';
    updateBanner.classList.add('show');
  }
  function hideUpdateBanner() {
    updateBanner.classList.remove('show');
  }
  function openUpdateDialog(info) {
    info = info || latestReleaseInfo;
    if (!info) return;
    const platform = updatePlatform();
    const asset = pickUpdateAsset(info);
    const date = formatReleaseDate(info.publishedAt);
    const primaryLabel = asset
      ? (platform === 'android' ? '下载 APK 安装包' : (platform === 'windows' ? '下载 Windows 便携版' : '前往下载更新'))
      : '前往 GitHub Release 下载';
    const assetChip = asset ? (platform === 'android' ? 'Android APK' : (platform === 'windows' ? 'Windows 便携版' : '安装包')) : '';
    const hint = platform === 'android'
      ? '下载 APK 后直接安装即可覆盖升级，原有题库、错题与练习记录会保留。'
      : (platform === 'windows'
        ? '下载完成后解压 zip，运行其中的「组卷宝.exe」即可使用；原有题库与练习记录会保留。'
        : '将前往 GitHub Release 页面，请选择对应平台的安装包下载。');
    lastFocusedBeforeUpdate = doc.activeElement;
    updateRoot.innerHTML =
      '<div class="ux-update-backdrop" data-ux-update="later"></div>' +
      '<div class="ux-update-card" role="document">' +
        '<div class="ux-update-hero">' +
          '<button type="button" class="ux-update-close" data-ux-update="later" aria-label="关闭">' + UPDATE_CLOSE_SVG + '</button>' +
          '<div class="ux-update-badge"><img src="assets/logo-192.png" alt=""><span>UPDATE · 发现新版本</span></div>' +
          '<h2>组卷宝 <span class="uv">v' + escHtml(info.version) + '</span></h2>' +
          '<p class="ux-update-sub">当前版本 v' + escHtml(APP_META.version) + ' → 最新版本 v' + escHtml(info.version) + '</p>' +
          '<div class="ux-update-meta">' +
            (date ? '<span class="ux-update-chip">发布于 ' + escHtml(date) + '</span>' : '') +
            '<span class="ux-update-chip">GitHub Release</span>' +
            (assetChip ? '<span class="ux-update-chip">' + escHtml(assetChip) + '</span>' : '') +
          '</div>' +
        '</div>' +
        '<div class="ux-update-body">' +
          '<div class="ux-update-section-title">更新内容</div>' +
          '<div class="ux-update-notes">' + renderReleaseNotes(info.notes) + '</div>' +
          '<div class="ux-update-hint">' + ICON.info + '<span>' + escHtml(hint) + '</span></div>' +
        '</div>' +
        '<div class="ux-update-actions">' +
          '<button type="button" class="ux-update-primary" data-ux-update="download">' + escHtml(primaryLabel) + UPDATE_DL_SVG + '</button>' +
          '<button type="button" class="ux-update-secondary" data-ux-update="later">稍后提醒</button>' +
          '<button type="button" class="ux-update-skip" data-ux-update="skip">跳过此版本 v' + escHtml(info.version) + '</button>' +
        '</div>' +
      '</div>';
    hideTooltip();
    closeMenu();
    updateRoot.classList.add('open');
    html.classList.add('ux-update-open');
    updateDialogOpen = true;
    setTimeout(function () {
      const primary = updateRoot.querySelector('.ux-update-primary');
      if (primary) { try { primary.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    }, 90);
  }
  function closeUpdateDialog() {
    if (!updateDialogOpen) return;
    updateDialogOpen = false;
    updateRoot.classList.remove('open');
    html.classList.remove('ux-update-open');
    if (lastFocusedBeforeUpdate && lastFocusedBeforeUpdate.focus) {
      try { lastFocusedBeforeUpdate.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    }
    lastFocusedBeforeUpdate = null;
  }
  function openUpdateDownload() {
    const info = latestReleaseInfo;
    if (!info) return;
    let url = pickUpdateAsset(info);
    let isFallback = false;
    if (!url) { url = info.htmlUrl; isFallback = true; }
    if (!url) {
      try { SC.toast('未找到下载地址，请前往 GitHub Releases 查看', 'error'); } catch (e) { /* ignore */ }
      return;
    }
    if (!openExternalUrl(url)) {
      try { SC.toast('无法打开下载链接，请检查系统浏览器设置', 'error'); } catch (e) { /* ignore */ }
      return;
    }
    hideUpdateBanner();
    closeUpdateDialog();
    try { SC.toast(isFallback ? '已打开 Release 页面，请选择安装包下载' : '已打开下载页面，请在新页面下载安装', 'success'); } catch (e) { /* ignore */ }
  }
  function checkForUpdate(opts) {
    opts = opts || {};
    if (updateCheckBusy) return;
    updateCheckBusy = true;
    lastCheckState = { state: 'checking', info: latestReleaseInfo };
    syncUpdateRow();
    fetchLatestRelease().then(function (info) {
      updateCheckBusy = false;
      if (!info) {
        lastCheckState = { state: 'error', info: null };
        syncUpdateRow();
        if (!opts.silent) {
          try { SC.toast('暂时无法检查更新，请检查网络后重试', 'error'); } catch (e) { /* ignore */ }
        }
        return;
      }
      lsSet(LS_LAST_CHECK, String(Date.now()));
      latestReleaseInfo = info;
      if (compareVersions(info.version, APP_META.version) > 0) {
        const skipped = normalizeVersion(lsGet(LS_SKIP_VERSION, ''));
        if (opts.auto && skipped && compareVersions(info.version, skipped) <= 0) {
          lastCheckState = { state: 'skipped', info: info };
          syncUpdateRow();
          hideUpdateBanner();
          return;
        }
        lastCheckState = { state: 'newer', info: info };
        syncUpdateRow();
        showUpdateBanner(info);
        if (opts.manual) {
          openUpdateDialog(info);
        } else {
          setTimeout(function () {
            if (updateDialogOpen) return;
            const s = activeScreen();
            const id = s ? s.id : '';
            if (id === 'screen-home' || id === 'screen-banks' || id === 'screen-review') openUpdateDialog(info);
          }, 380);
        }
      } else {
        lastCheckState = { state: 'latest', info: info };
        syncUpdateRow();
        hideUpdateBanner();
        if (opts.manual) {
          try { SC.toast('当前已是最新版本 v' + APP_META.version, 'success'); } catch (e) { /* ignore */ }
        }
      }
    }, function () {
      updateCheckBusy = false;
      lastCheckState = { state: 'error', info: null };
      syncUpdateRow();
      if (!opts.silent) {
        try { SC.toast('暂时无法检查更新，请检查网络后重试', 'error'); } catch (e) { /* ignore */ }
      }
    });
  }
  function autoCheckUpdate() {
    if (updateCheckBusy || updateDialogOpen) return;
    checkForUpdate({ silent: true, auto: true });
  }

  doc.addEventListener('click', function (e) {
    const btn = e.target && e.target.closest ? e.target.closest('[data-action="check-update"]') : null;
    if (!btn) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (updateCheckBusy) return;
    checkForUpdate({ silent: false, manual: true });
  }, true);

  doc.addEventListener('click', function (e) {
    const el = e.target && e.target.closest ? e.target.closest('[data-ux-update]') : null;
    if (!el) return;
    const act = el.getAttribute('data-ux-update');
    if (act === 'open') {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (latestReleaseInfo) openUpdateDialog(latestReleaseInfo);
      return;
    }
    if (!updateDialogOpen) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (act === 'later') {
      closeUpdateDialog();
    } else if (act === 'skip') {
      if (latestReleaseInfo) {
        lsSet(LS_SKIP_VERSION, latestReleaseInfo.version);
        lastCheckState = { state: 'skipped', info: latestReleaseInfo };
        syncUpdateRow();
      }
      hideUpdateBanner();
      closeUpdateDialog();
      try { SC.toast('已跳过 v' + (latestReleaseInfo ? latestReleaseInfo.version : '') + '，更高版本发布时会再次提醒'); } catch (err) { /* ignore */ }
    } else if (act === 'download') {
      openUpdateDownload();
    }
  }, true);

  doc.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && updateDialogOpen) {
      e.preventDefault();
      e.stopPropagation();
      closeUpdateDialog();
    }
  }, true);

  doc.addEventListener('visibilitychange', function () {
    if (doc.hidden || updateDialogOpen || updateCheckBusy) return;
    const last = parseInt(lsGet(LS_LAST_CHECK, '0'), 10) || 0;
    if (Date.now() - last > 30 * 60 * 1000) autoCheckUpdate();
  });

  /* ---------- 12. Observe app DOM ---------- */
  function observeRoots() {
    const screens = doc.querySelectorAll('#screens .screen');
    for (let i = 0; i < screens.length; i++) {
      (function (sec) {
        const moClass = new MutationObserver(function () { syncActiveScreen(); });
        moClass.observe(sec, { attributes: true, attributeFilter: ['class'] });
        const moContent = new MutationObserver(function () { scheduleEnhance(); });
        moContent.observe(sec, { childList: true, subtree: true });
      })(screens[i]);
    }
    ['sheet-root', 'modal-root'].forEach(function (id) {
      const root = $id(id);
      if (!root) return;
      const mo = new MutationObserver(function () {
        convertHelpAccordion();
        decorateTooltips(root);
        if (id === 'sheet-root') syncUpdateRow();
      });
      mo.observe(root, { childList: true, subtree: true });
    });
  }

  /* ---------- 13. Init ---------- */
  function init() {
    mountOverlayNodes();
    if (fineActive) {
      if (!topBtn.classList.contains('ux-magnetic')) topBtn.classList.add('ux-magnetic');
      html.classList.add('ux-cursor-on');
    }
    observeRoots();
    syncActiveScreen();
    enhanceAll();
    convertHelpAccordion();
    // fallback in case something delayed the first screen render
    setTimeout(function () { syncActiveScreen(); enhanceAll(); }, 120);
    // 等首帧真正绘制完成后再启动动画计时，避免低速 WebView 首帧前动画已跑完
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(function () { setTimeout(startBootAnimation, 0); });
    } else {
      startBootAnimation();
    }
    setTimeout(hideBoot, 950);
    // silent update check once the splash has cleared
    setTimeout(function () { autoCheckUpdate(); }, SPLASH_MIN + 750);
  }

  if (doc.readyState === 'loading') {
    doc.addEventListener('DOMContentLoaded', init);
    window.addEventListener('load', hideBoot);
  } else {
    init();
  }
})();