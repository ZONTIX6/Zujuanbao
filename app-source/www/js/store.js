/* 组卷宝 · 状态、抽题、组卷、判分、错题本、记录与备份 */
(function () {
  'use strict';
  const SC = window.SC;
  const STORAGE_KEY = 'suichou_state_v1'; // 沿用旧存储键，升级后保留已有数据
  const TYPES = ['single', 'multiple', 'fill', 'judge', 'essay'];
  const BUCKETS = ['choice', 'fill', 'judge', 'essay'];
  const BUCKET_OF = { choice: ['single', 'multiple'], fill: ['fill'], judge: ['judge'], essay: ['essay'] };
  const SCOPES = ['all', 'unseen', 'wrong', 'favorite'];

  function str(v) {
    if (v == null) return '';
    if (Array.isArray(v)) return v.map(str).join('\n');
    return String(v).trim();
  }
  function toInt(v, fallback) {
    const n = parseInt(v, 10);
    return isFinite(n) ? n : fallback;
  }
  function qKey(bankId, qid) { return bankId + '::' + qid; }
  function parseKey(key) {
    const s = String(key == null ? '' : key);
    const i = s.indexOf('::');
    if (i <= 0 || i + 2 >= s.length) return null;
    return { bankId: s.slice(0, i), qid: s.slice(i + 2) };
  }
  function bucketOfType(type) {
    for (let i = 0; i < BUCKETS.length; i++) {
      if (BUCKET_OF[BUCKETS[i]].indexOf(type) >= 0) return BUCKETS[i];
    }
    return 'choice';
  }
  function cloneCfg(raw, bankId) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const counts = src.counts && typeof src.counts === 'object' ? src.counts : {};
    const outCounts = {};
    BUCKETS.forEach(function (b) { outCounts[b] = Math.max(0, Math.min(999, toInt(counts[b], 0))); });
    return {
      bankId: bankId,
      modules: Array.isArray(src.modules) ? src.modules.map(String) : [],
      scope: SCOPES.indexOf(src.scope) >= 0 ? src.scope : 'all',
      counts: outCounts
    };
  }

  /* ---------------- 数据清洗 ---------------- */
  function toKeyArray(raw) {
    if (Array.isArray(raw)) {
      return raw.map(function (x) { return String(x).trim().toUpperCase(); }).filter(function (x) { return /^[A-Z]$/.test(x); });
    }
    const s = str(raw).toUpperCase();
    if (/^[A-Z]+$/.test(s)) return s.split('');
    return s.split(/[\s,，、;；\/|]+/).filter(function (x) { return /^[A-Z]$/.test(x); });
  }

  function sanitizeQuestion(q, autoId, usedIds) {
    if (!q || typeof q !== 'object') return null;
    const stem = str(q.stem);
    if (!stem) return null;
    let type = TYPES.indexOf(q.type) >= 0 ? q.type : '';
    let options = [];
    let answer;

    if (type === 'judge') {
      options = ['正确', '错误'];
      const keys = toKeyArray(q.answer).filter(function (k) { return k === 'A' || k === 'B'; });
      if (!keys.length) return null;
      answer = [keys[0]];
    } else if (type === 'fill') {
      options = [];
      const blanks = SC.parseFillAnswer(q.answer);
      if (!blanks.length) return null;
      answer = blanks.map(function (a) { return a.slice(); });
    } else if (type === 'essay') {
      options = [];
      const ref = Array.isArray(q.answer) ? q.answer.map(str).filter(Boolean).join('\n') : str(q.answer);
      if (!ref) return null;
      answer = ref;
    } else if (type === 'single' || type === 'multiple' || type === '') {
      options = Array.isArray(q.options) ? q.options.map(function (o) { return String(o == null ? '' : o).trim(); }).filter(function (o) { return o !== ''; }).slice(0, 8) : [];
      if (options.length < 2) return null;
      const keys = toKeyArray(q.answer).filter(function (k) {
        const i = k.charCodeAt(0) - 65;
        return i >= 0 && i < options.length;
      });
      if (!keys.length) return null;
      answer = SC.sortKeys(keys);
      if (!type) type = answer.length > 1 ? 'multiple' : 'single';
      if (type === 'single' && answer.length > 1) type = 'multiple';
    } else {
      return null;
    }

    let id = q.id ? String(q.id).trim().replace(/::/g, '_').replace(/\s+/g, '_') : '';
    if (!id || usedIds[id]) {
      do { id = 'q' + (autoId.n++); } while (usedIds[id]);
    }
    usedIds[id] = true;

    const out = {
      id: id,
      module: str(q.module) || '未分类',
      source: str(q.source),
      type: type,
      stem: stem,
      options: options,
      answer: answer,
      explanation: str(q.explanation)
    };
    if (q.figure) out.figure = String(q.figure);
    if (q.original) out.original = String(q.original);
    if (q.image) out.image = String(q.image);
    return out;
  }

  function sanitizeQuestions(list) {
    if (!Array.isArray(list)) return [];
    const usedIds = {};
    const autoId = { n: 1 };
    const out = [];
    list.forEach(function (q) {
      const sq = sanitizeQuestion(q, autoId, usedIds);
      if (sq) out.push(sq);
    });
    return out;
  }

  function sanitizeBuiltinBanks(list) {
    const out = [];
    const usedBankIds = {};
    (Array.isArray(list) ? list : []).forEach(function (b) {
      if (!b || typeof b !== 'object') return;
      let id = str(b.id) || SC.uid('builtin');
      if (usedBankIds[id]) id = id + '_' + out.length;
      usedBankIds[id] = true;
      out.push({
        id: id,
        name: str(b.name) || '内置题库',
        description: str(b.description),
        builtin: true,
        createdAt: b.createdAt || '2026-12-16',
        updatedAt: b.updatedAt || Date.now(),
        questions: sanitizeQuestions(b.questions)
      });
    });
    return out;
  }

  function sanitizeCustomBanks(list, reservedIds) {
    const out = [];
    const usedBankIds = {};
    Object.keys(reservedIds || {}).forEach(function (k) { usedBankIds[k] = true; });
    (Array.isArray(list) ? list : []).forEach(function (b) {
      if (!b || typeof b !== 'object') return;
      const questions = sanitizeQuestions(b.questions);
      if (!questions.length) return;
      let id = str(b.id) || SC.uid('bank');
      if (usedBankIds[id]) id = SC.uid('bank');
      while (usedBankIds[id]) id = SC.uid('bank');
      usedBankIds[id] = true;
      out.push({
        id: id,
        name: str(b.name) || '我的题库',
        description: str(b.description),
        builtin: false,
        createdAt: b.createdAt || Date.now(),
        updatedAt: b.updatedAt || Date.now(),
        questions: questions
      });
    });
    return out;
  }

  function sanitizeAnswerRecord(a) {
    const picked = Array.isArray(a.picked) ? a.picked.map(String) : [];
    let correct;
    if (a.correct === true) correct = true;
    else if (a.correct === false) correct = false;
    else if (a.correct === null) correct = null;
    else correct = false;
    const out = { picked: picked, correct: correct, at: Number(a.at) || 0 };
    if (a.wrongAdded) out.wrongAdded = true;
    if (a.wrongRemoved) out.wrongRemoved = true;
    return out;
  }

  function sanitizeMeta(meta) {
    if (!meta || typeof meta !== 'object') return { type: 'draw', poolType: '' };
    const t = meta.type === 'pool' ? 'pool' : (meta.type === 'paper' ? 'paper' : 'draw');
    return { type: t, poolType: str(meta.poolType) };
  }

  function sanitizeDrawConfig(raw) {
    if (!raw || typeof raw !== 'object') return null;
    try { return JSON.parse(JSON.stringify(raw)); } catch (e) { return null; }
  }

  function sanitizeHistory(list, keySet) {
    const out = [];
    (Array.isArray(list) ? list : []).forEach(function (h) {
      if (!h || typeof h !== 'object') return;
      const items = [];
      const seen = {};
      (Array.isArray(h.items) ? h.items : []).forEach(function (k) {
        if (keySet[k] && !seen[k]) { seen[k] = true; items.push(k); }
      });
      if (!items.length) return;
      const answers = {};
      let correctCount = 0;
      let gradedCount = 0;
      let ungradedCount = 0;
      items.forEach(function (k) {
        const a = h.answers && h.answers[k];
        if (!a || typeof a !== 'object') return;
        const rec = sanitizeAnswerRecord(a);
        answers[k] = rec;
        if (rec.correct === true) { correctCount++; gradedCount++; }
        else if (rec.correct === false) { gradedCount++; }
        else ungradedCount++;
      });
      const total = items.length;
      const startedAt = Number(h.startedAt) || Number(h.finishedAt) || Date.now();
      const finishedAt = Number(h.finishedAt) || startedAt;
      out.push({
        id: str(h.id) || SC.uid('h'),
        bankId: h.bankId ? String(h.bankId) : null,
        bankName: str(h.bankName),
        title: str(h.title) || '练习记录',
        startedAt: startedAt,
        finishedAt: finishedAt,
        durationSec: Math.max(0, Math.round(Number(h.durationSec) || 0)),
        items: items,
        answers: answers,
        total: total,
        correctCount: correctCount,
        wrongCount: gradedCount - correctCount,
        gradedCount: gradedCount,
        ungradedCount: ungradedCount,
        meta: sanitizeMeta(h.meta),
        drawConfig: sanitizeDrawConfig(h.drawConfig)
      });
    });
    return out.slice(0, 100);
  }

  function sanitizeSession(s, keySet) {
    if (!s || typeof s !== 'object') return null;
    const items = [];
    const seen = {};
    (Array.isArray(s.items) ? s.items : []).forEach(function (k) {
      if (keySet[k] && !seen[k]) { seen[k] = true; items.push(k); }
    });
    if (!items.length) return null;
    const meta = sanitizeMeta(s.meta);
    const answers = {};
    items.forEach(function (k) {
      const a = s.answers && s.answers[k];
      if (!a || typeof a !== 'object') return;
      answers[k] = sanitizeAnswerRecord(a);
    });
    const drafts = {};
    if (meta.type === 'paper' && s.drafts && typeof s.drafts === 'object') {
      items.forEach(function (k) {
        const d = s.drafts[k];
        if (!d || typeof d !== 'object' || !Array.isArray(d.picked)) return;
        const picked = d.picked.map(String);
        if (!picked.some(function (x) { return String(x).trim() !== ''; })) return;
        drafts[k] = { picked: picked, at: Number(d.at) || 0 };
      });
    }
    const idx = Math.min(items.length - 1, Math.max(0, toInt(s.currentIndex, 0)));
    const now = Date.now();
    return {
      id: str(s.id) || SC.uid('s'),
      bankId: s.bankId ? String(s.bankId) : null,
      title: str(s.title) || '随机练习',
      items: items,
      answers: answers,
      drafts: drafts,
      currentIndex: idx,
      startedAt: Number(s.startedAt) || now,
      lastActiveAt: Number(s.lastActiveAt) || now,
      meta: meta,
      drawConfig: sanitizeDrawConfig(s.drawConfig)
    };
  }

  const BUILTINS = sanitizeBuiltinBanks(window.BUILTIN_BANKS);

  function emptyState() {
    return {
      version: 2,
      activeBankId: BUILTINS.length ? BUILTINS[0].id : '',
      customBanks: [],
      activeSession: null,
      wrong: {},
      favorites: {},
      progress: {},
      history: [],
      daily: {},
      settings: { theme: 'auto', fontScale: 'normal', homeMode: 'paper' },
      lastConfig: null,
      lastPaperConfig: null
    };
  }

  function normalizeState(raw) {
    const base = emptyState();
    if (!raw || typeof raw !== 'object') return base;

    const reserved = {};
    BUILTINS.forEach(function (b) { reserved[b.id] = true; });
    const customBanks = sanitizeCustomBanks(raw.customBanks, reserved);
    const allBanks = BUILTINS.concat(customBanks);
    const bankIds = {};
    const keySet = {};
    allBanks.forEach(function (b) {
      bankIds[b.id] = true;
      b.questions.forEach(function (q) { keySet[qKey(b.id, q.id)] = true; });
    });

    const state = base;
    state.customBanks = customBanks;
    state.activeBankId = (raw.activeBankId && bankIds[raw.activeBankId]) ? raw.activeBankId : (BUILTINS.length ? BUILTINS[0].id : (customBanks.length ? customBanks[0].id : ''));

    // 错题
    if (raw.wrong && typeof raw.wrong === 'object') {
      Object.keys(raw.wrong).forEach(function (k) {
        if (!keySet[k]) return;
        const v = raw.wrong[k];
        state.wrong[k] = { count: Math.max(1, toInt(v && v.count, 1)), lastAt: Number(v && v.lastAt) || 0 };
      });
    }
    // 收藏
    if (raw.favorites && typeof raw.favorites === 'object') {
      Object.keys(raw.favorites).forEach(function (k) {
        if (!keySet[k]) return;
        const v = raw.favorites[k];
        state.favorites[k] = { at: Number(v && v.at) || 0 };
      });
    }
    // 做题进度（attempts/correct 统计自动判分题；ungraded 记录大题完成次数）
    if (raw.progress && typeof raw.progress === 'object') {
      Object.keys(raw.progress).forEach(function (k) {
        if (!keySet[k]) return;
        const v = raw.progress[k];
        state.progress[k] = {
          attempts: Math.max(0, toInt(v && v.attempts, 0)),
          correct: Math.max(0, toInt(v && v.correct, 0)),
          ungraded: Math.max(0, toInt(v && v.ungraded, 0)),
          lastAt: Number(v && v.lastAt) || 0
        };
      });
    }
    // 每日统计
    if (raw.daily && typeof raw.daily === 'object') {
      Object.keys(raw.daily).forEach(function (k) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) return;
        const v = raw.daily[k];
        state.daily[k] = {
          answered: Math.max(0, toInt(v && v.answered, 0)),
          correct: Math.max(0, toInt(v && v.correct, 0)),
          essay: Math.max(0, toInt(v && v.essay, 0))
        };
      });
    }
    state.history = sanitizeHistory(raw.history, keySet);
    state.activeSession = sanitizeSession(raw.activeSession, keySet);

    if (raw.settings && typeof raw.settings === 'object') {
      state.settings.theme = ['light', 'dark', 'auto'].indexOf(raw.settings.theme) >= 0 ? raw.settings.theme : 'auto';
      state.settings.fontScale = ['normal', 'large'].indexOf(raw.settings.fontScale) >= 0 ? raw.settings.fontScale : 'normal';
      state.settings.homeMode = ['paper', 'train'].indexOf(raw.settings.homeMode) >= 0 ? raw.settings.homeMode : 'paper';
    }

    if (raw.lastConfig && typeof raw.lastConfig === 'object' && bankIds[raw.lastConfig.bankId]) {
      state.lastConfig = {
        bankId: raw.lastConfig.bankId,
        modules: Array.isArray(raw.lastConfig.modules) ? raw.lastConfig.modules.map(String) : [],
        types: Array.isArray(raw.lastConfig.types) ? raw.lastConfig.types.filter(function (t) { return TYPES.indexOf(t) >= 0; }) : [],
        scope: SCOPES.indexOf(raw.lastConfig.scope) >= 0 ? raw.lastConfig.scope : 'all',
        count: Math.max(1, toInt(raw.lastConfig.count, 10))
      };
    }
    if (raw.lastPaperConfig && typeof raw.lastPaperConfig === 'object' && bankIds[raw.lastPaperConfig.bankId] && raw.lastPaperConfig.counts && typeof raw.lastPaperConfig.counts === 'object') {
      state.lastPaperConfig = cloneCfg(raw.lastPaperConfig, raw.lastPaperConfig.bankId);
    }
    return state;
  }

  /* ---------------- 读写 ---------------- */
  let state = load();
  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return emptyState();
      return normalizeState(JSON.parse(raw));
    } catch (e) {
      console.error('加载本地数据失败', e);
      return emptyState();
    }
  }
  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (e) {
      console.error('保存本地数据失败', e);
      if (typeof SC.onStorageError === 'function') SC.onStorageError(e);
      return false;
    }
  }

  /* ---------------- 题库访问 ---------------- */
  function getBanks() { return BUILTINS.concat(state.customBanks); }
  function getBank(id) {
    if (!id) return null;
    for (let i = 0; i < BUILTINS.length; i++) if (BUILTINS[i].id === id) return BUILTINS[i];
    for (let i = 0; i < state.customBanks.length; i++) if (state.customBanks[i].id === id) return state.customBanks[i];
    return null;
  }
  function getActiveBank() {
    return getBank(state.activeBankId) || BUILTINS[0] || state.customBanks[0] || null;
  }
  function setActiveBank(id) {
    const b = getBank(id);
    if (!b) return false;
    state.activeBankId = id;
    save();
    return true;
  }
  function findQuestionByKey(key) {
    const p = parseKey(key);
    if (!p) return null;
    const bank = getBank(p.bankId);
    if (!bank) return null;
    for (let i = 0; i < bank.questions.length; i++) {
      if (bank.questions[i].id === p.qid) return { bank: bank, question: bank.questions[i], key: key };
    }
    return null;
  }

  function getBankMeta(bank) {
    const types = { single: 0, multiple: 0, fill: 0, judge: 0, essay: 0 };
    const buckets = { choice: 0, fill: 0, judge: 0, essay: 0 };
    const modules = [];
    const modSeen = {};
    if (bank) {
      bank.questions.forEach(function (q) {
        if (types[q.type] !== undefined) types[q.type]++;
        const b = bucketOfType(q.type);
        if (buckets[b] !== undefined) buckets[b]++;
        if (!modSeen[q.module]) { modSeen[q.module] = true; modules.push(q.module); }
      });
    }
    return { total: bank ? bank.questions.length : 0, types: types, buckets: buckets, modules: modules };
  }

  /* ---------------- 抽题配置（专项训练） ---------------- */
  function isSeen(key) {
    const p = state.progress[key];
    return !!(p && ((p.attempts || 0) > 0 || (p.ungraded || 0) > 0));
  }
  function scopeMatch(scope, key) {
    if (scope === 'unseen') return !isSeen(key);
    if (scope === 'wrong') return !!state.wrong[key];
    if (scope === 'favorite') return !!state.favorites[key];
    return true;
  }

  /** 统计当前模块+题型下，各抽题范围分别有多少题（忽略已选 scope） */
  function computeScopeCounts(bank, cfg) {
    const res = { all: 0, unseen: 0, wrong: 0, favorite: 0 };
    if (!bank) return res;
    const modules = (cfg && cfg.modules) || [];
    const types = (cfg && cfg.types) || [];
    bank.questions.forEach(function (q) {
      if (modules.length && modules.indexOf(q.module) < 0) return;
      if (types.length && types.indexOf(q.type) < 0) return;
      const key = qKey(bank.id, q.id);
      res.all++;
      if (!isSeen(key)) res.unseen++;
      if (state.wrong[key]) res.wrong++;
      if (state.favorites[key]) res.favorite++;
    });
    return res;
  }

  /**
   * 统计当前配置下可抽题量。
   * total/byType：应用 modules + types + scope 后的最终数量；
   * moduleCounts：应用 types + scope、忽略 modules（用于模块 chip 上的数字）；
   * baseTypeCounts：应用 modules + scope、忽略 types（用于校验已选题型是否还有题）。
   */
  function computeCounts(bank, cfg) {
    const out = {
      total: 0,
      byType: { single: 0, multiple: 0, fill: 0, judge: 0, essay: 0 },
      moduleCounts: {},
      baseTypeCounts: { single: 0, multiple: 0, fill: 0, judge: 0, essay: 0 },
      baseTotal: 0
    };
    if (!bank) return out;
    const modules = (cfg && cfg.modules) || [];
    const types = (cfg && cfg.types) || [];
    const scope = (cfg && cfg.scope) || 'all';
    bank.questions.forEach(function (q) {
      const key = qKey(bank.id, q.id);
      if (!scopeMatch(scope, key)) return;
      const moduleOk = !modules.length || modules.indexOf(q.module) >= 0;
      if (moduleOk) {
        if (out.baseTypeCounts[q.type] !== undefined) out.baseTypeCounts[q.type]++;
        out.baseTotal++;
      }
      if (types.length && types.indexOf(q.type) < 0) return;
      out.moduleCounts[q.module] = (out.moduleCounts[q.module] || 0) + 1;
      if (!moduleOk) return;
      out.total++;
      if (out.byType[q.type] !== undefined) out.byType[q.type]++;
    });
    return out;
  }

  /** 把任意题型列表规范成完整的“题型桶”：只要选中了某桶中的一种题型，就补齐该桶（如 单选 → 选择） */
  function normalizeTypeBuckets(rawTypes) {
    const src = Array.isArray(rawTypes) ? rawTypes.map(String) : [];
    const out = [];
    BUCKETS.forEach(function (b) {
      if (BUCKET_OF[b].some(function (t) { return src.indexOf(t) >= 0; })) {
        BUCKET_OF[b].forEach(function (t) { if (out.indexOf(t) < 0) out.push(t); });
      }
    });
    return out;
  }

  /** 清洗配置：去掉不存在的模块/题型；若所选范围为空则回退到全部；若已选模块在新题型下无题则清除模块限制 */
  function resolveConfig(bank, rawCfg) {
    if (!bank) return { bankId: '', modules: [], types: [], scope: 'all', count: 10 };
    const meta = getBankMeta(bank);
    const modSeen = {};
    meta.modules.forEach(function (m) { modSeen[m] = true; });
    let modules = Array.isArray(rawCfg && rawCfg.modules) ? rawCfg.modules.map(String).filter(function (m, i, arr) { return modSeen[m] && arr.indexOf(m) === i; }) : [];
    let types = normalizeTypeBuckets(rawCfg && rawCfg.types).filter(function (t, i, arr) { return TYPES.indexOf(t) >= 0 && arr.indexOf(t) === i; });
    let scope = SCOPES.indexOf(rawCfg && rawCfg.scope) >= 0 ? rawCfg.scope : 'all';
    let count = toInt(rawCfg && rawCfg.count, 10);
    if (!isFinite(count) || count < 1) count = 10;
    count = Math.min(count, 9999);

    const cfg = { bankId: bank.id, modules: modules, types: types, scope: scope, count: count };
    for (let iter = 0; iter < 6; iter++) {
      let changed = false;
      let c = computeCounts(bank, cfg);
      const newTypes = cfg.types.filter(function (t) { return c.baseTypeCounts[t] > 0; });
      if (newTypes.length !== cfg.types.length) { cfg.types = newTypes; changed = true; }

      const sc = computeScopeCounts(bank, cfg);
      if (cfg.scope !== 'all' && sc[cfg.scope] === 0) { cfg.scope = 'all'; changed = true; }

      c = computeCounts(bank, cfg);
      const newMods = cfg.modules.filter(function (m) { return (c.moduleCounts[m] || 0) > 0; });
      if (newMods.length !== cfg.modules.length) { cfg.modules = newMods; changed = true; }
      if (!changed) break;
    }
    return cfg;
  }

  function eligibleQuestions(bank, cfg) {
    return bank.questions.filter(function (q) {
      if (cfg.modules.length && cfg.modules.indexOf(q.module) < 0) return false;
      if (cfg.types.length && cfg.types.indexOf(q.type) < 0) return false;
      return scopeMatch(cfg.scope, qKey(bank.id, q.id));
    });
  }

  function startDrawSession(bankId, rawCfg) {
    const bank = getBank(bankId);
    if (!bank) return { ok: false, error: '题库不存在，可能已被删除。' };
    const cfg = resolveConfig(bank, rawCfg);
    const counts = computeCounts(bank, cfg);
    if (!counts.total) return { ok: false, error: '当前筛选条件下没有可抽的题目，请调整模块、题型或范围。' };
    if (cfg.count > counts.total) {
      return { ok: false, error: '当前筛选范围只有 ' + counts.total + ' 道题，不足 ' + cfg.count + ' 道。', available: counts.total };
    }
    const picked = SC.shuffle(eligibleQuestions(bank, cfg)).slice(0, cfg.count);
    const now = Date.now();
    const session = {
      id: SC.uid('s'),
      bankId: bank.id,
      title: bank.name,
      items: picked.map(function (q) { return qKey(bank.id, q.id); }),
      answers: {},
      drafts: {},
      currentIndex: 0,
      startedAt: now,
      lastActiveAt: now,
      meta: { type: 'draw' },
      drawConfig: cfg
    };
    if (!cfg.types.length) session.title = bank.name + ' · ' + cfg.count + ' 题';
    else session.title = bank.name + ' · ' + typeSetLabel(cfg.types) + ' · ' + cfg.count + ' 题';
    state.activeSession = session;
    state.activeBankId = bank.id;
    state.lastConfig = {
      bankId: bank.id,
      modules: cfg.modules.slice(),
      types: cfg.types.slice(),
      scope: cfg.scope,
      count: cfg.count
    };
    save();
    return { ok: true, session: session, config: cfg };
  }

  function typeSetLabel(types) {
    const labels = [];
    SC.BUCKETS.forEach(function (b) {
      if (b.types.every(function (t) { return types.indexOf(t) >= 0; })) labels.push(b.label);
    });
    return labels.length ? labels.join(' / ') : '混合';
  }

  /* ---------------- 随机组卷配置与生成 ---------------- */
  /**
   * 随机组卷可用题量（按题型桶统计）：
   * total / buckets / byType：应用 modules + scope 后的最终数量；
   * moduleCounts：应用 scope、忽略 modules（模块 chip 数字）；
   * scopeCounts：应用 modules、忽略 scope（范围 chip 数字）。
   */
  function computePaperCounts(bank, cfg) {
    const out = {
      total: 0,
      buckets: { choice: 0, fill: 0, judge: 0, essay: 0 },
      byType: { single: 0, multiple: 0, fill: 0, judge: 0, essay: 0 },
      moduleCounts: {},
      moduleTotal: 0,
      scopeCounts: { all: 0, unseen: 0, wrong: 0, favorite: 0 }
    };
    if (!bank) return out;
    const modules = (cfg && cfg.modules) || [];
    const scope = (cfg && cfg.scope) || 'all';
    bank.questions.forEach(function (q) {
      const key = qKey(bank.id, q.id);
      const b = bucketOfType(q.type);
      const modOk = !modules.length || modules.indexOf(q.module) >= 0;
      const seen = isSeen(key);
      const scopeOk = scope === 'all' ? true : (scope === 'unseen' ? !seen : (scope === 'wrong' ? !!state.wrong[key] : !!state.favorites[key]));
      if (scopeOk) {
        out.moduleCounts[q.module] = (out.moduleCounts[q.module] || 0) + 1;
        out.moduleTotal++;
      }
      if (modOk) {
        out.scopeCounts.all++;
        if (!seen) out.scopeCounts.unseen++;
        if (state.wrong[key]) out.scopeCounts.wrong++;
        if (state.favorites[key]) out.scopeCounts.favorite++;
      }
      if (modOk && scopeOk) {
        out.total++;
        if (out.buckets[b] !== undefined) out.buckets[b]++;
        if (out.byType[q.type] !== undefined) out.byType[q.type]++;
      }
    });
    return out;
  }

  function defaultPaperCounts(bank, modules, scope) {
    const c = computePaperCounts(bank, { modules: modules, scope: scope });
    return {
      choice: Math.min(10, c.buckets.choice),
      fill: Math.min(5, c.buckets.fill),
      judge: Math.min(5, c.buckets.judge),
      essay: Math.min(2, c.buckets.essay)
    };
  }

  function resolvePaperConfig(bank, rawCfg) {
    if (!bank) return { bankId: '', modules: [], scope: 'all', counts: { choice: 0, fill: 0, judge: 0, essay: 0 } };
    const meta = getBankMeta(bank);
    const modSeen = {};
    meta.modules.forEach(function (m) { modSeen[m] = true; });
    let modules = Array.isArray(rawCfg && rawCfg.modules) ? rawCfg.modules.map(String).filter(function (m, i, arr) { return modSeen[m] && arr.indexOf(m) === i; }) : [];
    let scope = SCOPES.indexOf(rawCfg && rawCfg.scope) >= 0 ? rawCfg.scope : 'all';

    const cfg = { bankId: bank.id, modules: modules, scope: scope, counts: { choice: 0, fill: 0, judge: 0, essay: 0 } };
    for (let iter = 0; iter < 6; iter++) {
      let changed = false;
      const c = computePaperCounts(bank, cfg);
      if (cfg.scope !== 'all' && c.scopeCounts[cfg.scope] === 0) { cfg.scope = 'all'; changed = true; }
      const c2 = computePaperCounts(bank, cfg);
      const newMods = cfg.modules.filter(function (m) { return (c2.moduleCounts[m] || 0) > 0; });
      if (newMods.length !== cfg.modules.length) { cfg.modules = newMods; changed = true; }
      if (!changed) break;
    }
    if (rawCfg && rawCfg.counts && typeof rawCfg.counts === 'object') {
      BUCKETS.forEach(function (b) { cfg.counts[b] = Math.max(0, Math.min(999, toInt(rawCfg.counts[b], 0))); });
    } else {
      cfg.counts = defaultPaperCounts(bank, cfg.modules, cfg.scope);
    }
    return cfg;
  }

  function startPaperSession(bankId, rawCfg) {
    const bank = getBank(bankId);
    if (!bank) return { ok: false, error: '题库不存在，可能已被删除。' };
    const cfg = resolvePaperConfig(bank, rawCfg);
    const avail = computePaperCounts(bank, cfg);
    let totalReq = 0;
    const shortages = [];
    BUCKETS.forEach(function (b) {
      const n = cfg.counts[b] || 0;
      totalReq += n;
      if (n > avail.buckets[b]) {
        shortages.push(SC.bucketOf(b).label + '可用 ' + avail.buckets[b] + ' 题、需要 ' + n + ' 题');
      }
    });
    if (!totalReq) return { ok: false, error: '请至少为一种题型设置数量。', available: avail.buckets };
    if (shortages.length) {
      return { ok: false, error: '题量超出可用范围：' + shortages.join('；') + '。', shortages: shortages, available: avail.buckets };
    }
    const pool = bank.questions.filter(function (q) {
      if (cfg.modules.length && cfg.modules.indexOf(q.module) < 0) return false;
      return scopeMatch(cfg.scope, qKey(bank.id, q.id));
    });
    const grouped = { choice: [], fill: [], judge: [], essay: [] };
    pool.forEach(function (q) { grouped[bucketOfType(q.type)].push(q); });
    const picked = [];
    BUCKETS.forEach(function (b) {
      const n = cfg.counts[b] || 0;
      if (n > 0) SC.shuffle(grouped[b]).slice(0, n).forEach(function (q) { picked.push(q); });
    });
    const now = Date.now();
    const drawConfig = {
      bankId: bank.id,
      modules: cfg.modules.slice(),
      scope: cfg.scope,
      counts: { choice: cfg.counts.choice, fill: cfg.counts.fill, judge: cfg.counts.judge, essay: cfg.counts.essay }
    };
    const session = {
      id: SC.uid('s'),
      bankId: bank.id,
      title: bank.name + ' · 随机组卷 ' + picked.length + ' 题',
      items: picked.map(function (q) { return qKey(bank.id, q.id); }),
      answers: {},
      drafts: {},
      currentIndex: 0,
      startedAt: now,
      lastActiveAt: now,
      meta: { type: 'paper' },
      drawConfig: drawConfig
    };
    state.activeSession = session;
    state.activeBankId = bank.id;
    state.lastPaperConfig = cloneCfg(drawConfig, bank.id);
    save();
    return { ok: true, session: session, config: cfg };
  }

  function startPoolSession(opts) {
    opts = opts || {};
    const valid = [];
    const seen = {};
    (Array.isArray(opts.keys) ? opts.keys : []).forEach(function (k) {
      if (!seen[k] && findQuestionByKey(k)) { seen[k] = true; valid.push(k); }
    });
    if (!valid.length) return { ok: false, error: '没有可重练的题目。' };
    let count = toInt(opts.count, valid.length);
    if (!isFinite(count) || count < 1) count = valid.length;
    count = Math.min(count, valid.length);
    const items = SC.shuffle(valid).slice(0, count);
    const now = Date.now();
    const session = {
      id: SC.uid('s'),
      bankId: opts.bankId || null,
      title: (opts.title || '专项重练') + ' · ' + count + ' 题',
      items: items,
      answers: {},
      drafts: {},
      currentIndex: 0,
      startedAt: now,
      lastActiveAt: now,
      meta: { type: 'pool', poolType: opts.poolType || 'pool' },
      drawConfig: null
    };
    state.activeSession = session;
    save();
    return { ok: true, session: session };
  }

  /* ---------------- 答题 ---------------- */
  function getValidSession() {
    const s = state.activeSession;
    if (!s) return null;
    const items = s.items.filter(function (k) { return !!findQuestionByKey(k); });
    if (!items.length) {
      state.activeSession = null;
      save();
      return null;
    }
    if (items.length !== s.items.length) {
      s.items = items;
      if (s.currentIndex >= items.length) s.currentIndex = items.length - 1;
      Object.keys(s.answers).forEach(function (k) {
        if (items.indexOf(k) < 0) delete s.answers[k];
      });
      if (s.drafts) {
        Object.keys(s.drafts).forEach(function (k) {
          if (items.indexOf(k) < 0) delete s.drafts[k];
        });
      }
    }
    if (!s.drafts || typeof s.drafts !== 'object') s.drafts = {};
    return s;
  }

  /** 试卷模式下保存某题的作答草稿（不判分，交卷时统一判分） */
  function setPaperDraft(key, picked) {
    const session = getValidSession();
    if (!session || !session.meta || session.meta.type !== 'paper') return false;
    if (session.items.indexOf(key) < 0) return false;
    const info = findQuestionByKey(key);
    if (!info) return false;
    const q = info.question;
    let arr = Array.isArray(picked) ? picked.map(function (x) { return String(x == null ? '' : x); }) : [];
    if (q.type === 'fill') {
      const n = SC.fillBlanks(q).length;
      while (arr.length < n) arr.push('');
      arr = arr.slice(0, n);
      if (arr.every(function (x) { return x.trim() === ''; })) delete session.drafts[key];
      else session.drafts[key] = { picked: arr, at: Date.now() };
    } else if (q.type === 'essay') {
      const text = arr.length ? arr[0] : '';
      if (!text.trim()) delete session.drafts[key];
      else session.drafts[key] = { picked: [text], at: Date.now() };
    } else {
      const validKeys = q.options.map(function (_, i) { return SC.optionKey(i); });
      arr = SC.sortKeys(arr.map(function (x) { return x.toUpperCase(); }).filter(function (k) { return validKeys.indexOf(k) >= 0; }));
      if (!arr.length) delete session.drafts[key];
      else session.drafts[key] = { picked: arr, at: Date.now() };
    }
    session.lastActiveAt = Date.now();
    save();
    return true;
  }

  /** 已答题数：试卷模式按草稿是否作答计算；训练模式按已提交计算 */
  function paperAnsweredCount(session) {
    if (!session) return 0;
    if (!session.meta || session.meta.type !== 'paper') return Object.keys(session.answers || {}).length;
    let n = 0;
    session.items.forEach(function (k) {
      const d = session.drafts && session.drafts[k];
      if (!d || !Array.isArray(d.picked)) return;
      const info = findQuestionByKey(k);
      if (!info) return;
      const q = info.question;
      if (q.type === 'fill') { if (d.picked.some(function (x) { return String(x).trim() !== ''; })) n++; }
      else if (q.type === 'essay') { if (String(d.picked[0] == null ? '' : d.picked[0]).trim() !== '') n++; }
      else if (d.picked.length) n++;
    });
    return n;
  }

  function recordObjectiveResult(key, correct, now) {
    const keyToday = SC.todayKey();
    const prevWrong = state.wrong[key];
    let wrongAdded = false, wrongRemoved = false;
    if (!correct) {
      state.wrong[key] = { count: (prevWrong ? prevWrong.count : 0) + 1, lastAt: now };
      wrongAdded = !prevWrong;
    } else if (prevWrong) {
      delete state.wrong[key];
      wrongRemoved = true;
    }
    const prevProg = state.progress[key] || { attempts: 0, correct: 0, ungraded: 0, lastAt: 0 };
    state.progress[key] = {
      attempts: (prevProg.attempts || 0) + 1,
      correct: (prevProg.correct || 0) + (correct ? 1 : 0),
      ungraded: prevProg.ungraded || 0,
      lastAt: now
    };
    const day = state.daily[keyToday] || { answered: 0, correct: 0, essay: 0 };
    state.daily[keyToday] = {
      answered: (day.answered || 0) + 1,
      correct: (day.correct || 0) + (correct ? 1 : 0),
      essay: day.essay || 0
    };
    return { wrongAdded: wrongAdded, wrongRemoved: wrongRemoved };
  }

  function recordEssayDone(key, now) {
    const keyToday = SC.todayKey();
    const prevProg = state.progress[key] || { attempts: 0, correct: 0, ungraded: 0, lastAt: 0 };
    state.progress[key] = {
      attempts: prevProg.attempts || 0,
      correct: prevProg.correct || 0,
      ungraded: (prevProg.ungraded || 0) + 1,
      lastAt: now
    };
    const day = state.daily[keyToday] || { answered: 0, correct: 0, essay: 0 };
    state.daily[keyToday] = {
      answered: day.answered || 0,
      correct: day.correct || 0,
      essay: (day.essay || 0) + 1
    };
  }

  function submitAnswer(key, picked, opts) {
    opts = opts || {};
    const session = getValidSession();
    if (!session) return { ok: false, error: '当前没有进行中的练习。' };
    if (session.items.indexOf(key) < 0) return { ok: false, error: '这不是本次练习中的题目。' };
    if (session.answers[key]) {
      const prev = session.answers[key];
      return { ok: true, already: true, correct: prev.correct, picked: prev.picked, wrongAdded: !!prev.wrongAdded, wrongRemoved: !!prev.wrongRemoved };
    }
    const info = findQuestionByKey(key);
    if (!info) return { ok: false, error: '题目已不存在。' };
    const q = info.question;
    const now = Date.now();

    // 大题：不自动判分，记录作答并计入“大题已练”
    if (q.type === 'essay') {
      const text = (Array.isArray(picked) ? String(picked[0] == null ? '' : picked[0]) : String(picked == null ? '' : picked)).trim();
      if (!text && !opts.allowEmpty) return { ok: false, error: '请先写下你的解答。' };
      recordEssayDone(key, now);
      session.answers[key] = { picked: [text], correct: null, at: now };
      session.lastActiveAt = now;
      save();
      return { ok: true, correct: null, ungraded: true, picked: [text] };
    }

    let myPicked;
    let correct;
    if (q.type === 'fill') {
      const blanks = SC.fillBlanks(q);
      myPicked = blanks.map(function (_, i) { return String(Array.isArray(picked) && picked[i] != null ? picked[i] : '').trim(); });
      if (myPicked.every(function (x) { return x === ''; }) && !opts.allowEmpty) return { ok: false, error: '请先填写答案。' };
      correct = SC.gradeFill(q, myPicked).correct;
    } else {
      const validKeys = q.options.map(function (_, i) { return SC.optionKey(i); });
      myPicked = SC.sortKeys((Array.isArray(picked) ? picked : []).map(function (k) { return String(k).trim().toUpperCase(); }).filter(function (k) { return validKeys.indexOf(k) >= 0; }));
      if (!myPicked.length && !opts.allowEmpty) return { ok: false, error: '请先选择答案。' };
      correct = SC.arrayEq(myPicked, q.answer);
    }

    const flags = recordObjectiveResult(key, correct, now);
    session.answers[key] = { picked: myPicked, correct: correct, at: now };
    if (flags.wrongAdded) session.answers[key].wrongAdded = true;
    if (flags.wrongRemoved) session.answers[key].wrongRemoved = true;
    session.lastActiveAt = now;
    save();
    return { ok: true, correct: correct, picked: myPicked, wrongAdded: flags.wrongAdded, wrongRemoved: flags.wrongRemoved };
  }

  /** 试卷交卷：客观题自动判分，大题记录作答并保留参考答案对照 */
  function gradePaperSession(session) {
    const now = Date.now();
    session.items.forEach(function (key) {
      if (session.answers[key]) return;
      const info = findQuestionByKey(key);
      if (!info) return;
      const q = info.question;
      const d = session.drafts && session.drafts[key];
      const rawPicked = d && Array.isArray(d.picked) ? d.picked.map(String) : [];
      if (q.type === 'essay') {
        const text = String(rawPicked[0] == null ? '' : rawPicked[0]).trim();
        recordEssayDone(key, now);
        session.answers[key] = { picked: [text], correct: null, at: now };
      } else if (q.type === 'fill') {
        const blanks = SC.fillBlanks(q);
        const arr = blanks.map(function (_, i) { return String(rawPicked[i] == null ? '' : rawPicked[i]).trim(); });
        const correct = SC.gradeFill(q, arr).correct;
        const flags = recordObjectiveResult(key, correct, now);
        session.answers[key] = { picked: arr, correct: correct, at: now };
        if (flags.wrongAdded) session.answers[key].wrongAdded = true;
        if (flags.wrongRemoved) session.answers[key].wrongRemoved = true;
      } else {
        const validKeys = q.options.map(function (_, i) { return SC.optionKey(i); });
        const arr = SC.sortKeys(rawPicked.map(function (x) { return x.toUpperCase(); }).filter(function (k) { return validKeys.indexOf(k) >= 0; }));
        const correct = SC.arrayEq(arr, q.answer);
        const flags = recordObjectiveResult(key, correct, now);
        session.answers[key] = { picked: arr, correct: correct, at: now };
        if (flags.wrongAdded) session.answers[key].wrongAdded = true;
        if (flags.wrongRemoved) session.answers[key].wrongRemoved = true;
      }
    });
    session.lastActiveAt = now;
  }

  function finishSession() {
    const session = getValidSession();
    if (!session) return null;
    if (session.meta && session.meta.type === 'paper') gradePaperSession(session);
    const now = Date.now();
    const bank = getBank(session.bankId);
    let correctCount = 0;
    let gradedCount = 0;
    let ungradedCount = 0;
    session.items.forEach(function (k) {
      const a = session.answers[k];
      if (!a) return;
      if (a.correct === true) { correctCount++; gradedCount++; }
      else if (a.correct === false) gradedCount++;
      else ungradedCount++;
    });
    const total = session.items.length;
    const entry = {
      id: session.id,
      bankId: session.bankId || null,
      bankName: bank ? bank.name : '',
      title: session.title,
      startedAt: session.startedAt,
      finishedAt: now,
      durationSec: Math.max(1, Math.round((now - session.startedAt) / 1000)),
      items: session.items.slice(),
      answers: JSON.parse(JSON.stringify(session.answers)),
      total: total,
      correctCount: correctCount,
      wrongCount: gradedCount - correctCount,
      gradedCount: gradedCount,
      ungradedCount: ungradedCount,
      meta: session.meta || { type: 'draw' },
      drawConfig: session.drawConfig || null
    };
    state.history.unshift(entry);
    if (state.history.length > 100) state.history.length = 100;
    state.activeSession = null;
    save();
    return entry;
  }

  function discardActiveSession() {
    state.activeSession = null;
    save();
  }

  /* ---------------- 收藏 / 错题 ---------------- */
  function toggleFavorite(key) {
    if (!findQuestionByKey(key)) return false;
    if (state.favorites[key]) {
      delete state.favorites[key];
      save();
      return false;
    }
    state.favorites[key] = { at: Date.now() };
    save();
    return true;
  }
  function removeWrong(key) {
    if (!state.wrong[key]) return false;
    delete state.wrong[key];
    save();
    return true;
  }
  function getWrongList() {
    const list = [];
    Object.keys(state.wrong).forEach(function (k) {
      const info = findQuestionByKey(k);
      if (!info) return;
      list.push({ key: k, count: state.wrong[k].count || 1, lastAt: state.wrong[k].lastAt || 0, bank: info.bank, question: info.question });
    });
    list.sort(function (a, b) { return b.lastAt - a.lastAt; });
    return list;
  }
  function getFavoriteList() {
    const list = [];
    Object.keys(state.favorites).forEach(function (k) {
      const info = findQuestionByKey(k);
      if (!info) return;
      list.push({ key: k, at: state.favorites[k].at || 0, bank: info.bank, question: info.question });
    });
    list.sort(function (a, b) { return b.at - a.at; });
    return list;
  }

  /* ---------------- 题库管理 ---------------- */
  function assignQuestionIds(existing, incoming) {
    const used = {};
    let counter = 1;
    Object.keys(existing || {}).forEach(function (id) { used[id] = true; });
    (existing || []).forEach(function (q) {
      const m = /^q(\d+)$/.exec(q.id || '');
      if (m) counter = Math.max(counter, parseInt(m[1], 10) + 1);
    });
    return incoming.map(function (q) {
      let id = q.id ? String(q.id).trim().replace(/::/g, '_').replace(/\s+/g, '_') : '';
      if (!id || used[id]) {
        do { id = 'q' + counter++; } while (used[id]);
      }
      used[id] = true;
      const copy = {};
      Object.keys(q).forEach(function (k) { if (k !== 'id') copy[k] = q[k]; });
      return Object.assign({ id: id }, copy);
    });
  }

  function addBank(name, questions, description) {
    const qs = sanitizeQuestions(questions);
    if (!qs.length) return { ok: false, error: '没有有效的题目。' };
    let id;
    do { id = 'bank_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); } while (getBank(id));
    const now = Date.now();
    const bank = {
      id: id,
      name: str(name) || '我的题库',
      description: str(description),
      builtin: false,
      createdAt: now,
      updatedAt: now,
      questions: assignQuestionIds([], qs)
    };
    state.customBanks.push(bank);
    if (!save()) {
      state.customBanks.pop();
      return { ok: false, error: '保存失败：本地存储空间不足，请减少图片或删除部分题库后重试。' };
    }
    return { ok: true, bank: bank };
  }

  function appendQuestions(bankId, questions) {
    const bank = getBank(bankId);
    if (!bank || bank.builtin) return { ok: false, error: '只能向自己导入的题库追加题目。' };
    const qs = sanitizeQuestions(questions);
    if (!qs.length) return { ok: false, error: '没有有效的题目。' };
    const assigned = assignQuestionIds(bank.questions, qs);
    const oldLen = bank.questions.length;
    bank.questions = bank.questions.concat(assigned);
    bank.updatedAt = Date.now();
    if (!save()) {
      bank.questions = bank.questions.slice(0, oldLen);
      return { ok: false, error: '保存失败：本地存储空间不足，请减少图片或删除部分题库后重试。' };
    }
    return { ok: true, bank: bank, added: assigned.length };
  }

  function renameBank(bankId, name) {
    const bank = getBank(bankId);
    if (!bank || bank.builtin) return false;
    const n = str(name);
    if (!n) return false;
    bank.name = n;
    bank.updatedAt = Date.now();
    save();
    return true;
  }

  function deleteBank(bankId) {
    const idx = state.customBanks.findIndex(function (b) { return b.id === bankId; });
    if (idx < 0) return false;
    state.customBanks.splice(idx, 1);
    const prefix = bankId + '::';
    [state.wrong, state.favorites, state.progress].forEach(function (map) {
      Object.keys(map).forEach(function (k) { if (k.indexOf(prefix) === 0) delete map[k]; });
    });
    state.history = state.history.filter(function (h) {
      if (h.bankId === bankId) return false;
      return !h.items.some(function (k) { return k.indexOf(prefix) === 0; });
    });
    if (state.activeSession && (state.activeSession.bankId === bankId || state.activeSession.items.some(function (k) { return k.indexOf(prefix) === 0; }))) {
      state.activeSession = null;
    }
    if (state.activeBankId === bankId) state.activeBankId = BUILTINS.length ? BUILTINS[0].id : '';
    if (state.lastConfig && state.lastConfig.bankId === bankId) state.lastConfig = null;
    if (state.lastPaperConfig && state.lastPaperConfig.bankId === bankId) state.lastPaperConfig = null;
    save();
    return true;
  }

  function exportBankJSON(bankId) {
    const bank = getBank(bankId);
    if (!bank) return null;
    const data = {
      app: 'zujuanbao',
      kind: 'bank',
      version: 2,
      name: bank.name,
      description: bank.description,
      questions: bank.questions.map(function (q) {
        const o = {
          type: q.type,
          module: q.module,
          stem: q.stem
        };
        if (q.type === 'single' || q.type === 'multiple') {
          o.options = q.options.slice();
          o.answer = q.answer.slice();
        } else if (q.type === 'judge') {
          o.answer = q.answer[0] === 'A' ? '正确' : '错误';
        } else if (q.type === 'fill') {
          o.answer = q.answer.length === 1 ? q.answer[0].join('|') : q.answer.map(function (a) { return a.join('|'); });
        } else if (q.type === 'essay') {
          o.answer = q.answer;
        }
        o.explanation = q.explanation;
        if (q.source) o.source = q.source;
        if (q.image) o.image = q.image;
        return o;
      })
    };
    return JSON.stringify(data, null, 2);
  }

  /* ---------------- 统计 ---------------- */
  function overallStats() {
    let answered = 0, correct = 0, uniqueDone = 0, essayDone = 0;
    Object.keys(state.progress).forEach(function (k) {
      const p = state.progress[k];
      answered += p.attempts || 0;
      correct += p.correct || 0;
      essayDone += p.ungraded || 0;
      if ((p.attempts || 0) > 0 || (p.ungraded || 0) > 0) uniqueDone++;
    });
    return {
      answered: answered,
      correct: correct,
      accuracy: answered ? Math.round(correct / answered * 100) : 0,
      uniqueDone: uniqueDone,
      essayDone: essayDone,
      wrongCount: Object.keys(state.wrong).length,
      favoriteCount: Object.keys(state.favorites).length
    };
  }

  function bankStats(bank) {
    if (!bank) return { attempts: 0, correct: 0, accuracy: 0, studied: 0, essayDone: 0 };
    let attempts = 0, correct = 0, studied = 0, essayDone = 0;
    bank.questions.forEach(function (q) {
      const p = state.progress[qKey(bank.id, q.id)];
      if (!p) return;
      attempts += p.attempts || 0;
      correct += p.correct || 0;
      essayDone += p.ungraded || 0;
      if ((p.attempts || 0) > 0 || (p.ungraded || 0) > 0) studied++;
    });
    return { attempts: attempts, correct: correct, accuracy: attempts ? Math.round(correct / attempts * 100) : 0, studied: studied, essayDone: essayDone };
  }

  function bankMastery(bank) {
    const meta = getBankMeta(bank);
    const rows = meta.modules.map(function (m) {
      let attempts = 0, correct = 0, studied = 0, total = 0, essayDone = 0;
      bank.questions.forEach(function (q) {
        if (q.module !== m) return;
        total++;
        const p = state.progress[qKey(bank.id, q.id)];
        if (p && ((p.attempts || 0) > 0 || (p.ungraded || 0) > 0)) {
          studied++;
          attempts += p.attempts || 0;
          correct += p.correct || 0;
          essayDone += p.ungraded || 0;
        }
      });
      return { module: m, total: total, studied: studied, attempts: attempts, correct: correct, essayDone: essayDone, accuracy: attempts ? Math.round(correct / attempts * 100) : 0 };
    });
    const st = bankStats(bank);
    return {
      modules: rows,
      studied: st.studied,
      total: bank.questions.length,
      attempts: st.attempts,
      accuracy: st.accuracy,
      essayDone: st.essayDone
    };
  }

  function getWeekSeries() {
    const now = new Date();
    const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
    const todayKey = SC.dateKey(now);
    const arr = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const key = SC.dateKey(d);
      const item = state.daily[key] || { answered: 0, correct: 0, essay: 0 };
      arr.push({
        dateKey: key,
        month: d.getMonth() + 1,
        day: d.getDate(),
        weekday: weekdays[d.getDay()],
        answered: item.answered,
        correct: item.correct,
        essay: item.essay || 0,
        isToday: key === todayKey
      });
    }
    return arr;
  }

  /* ---------------- 备份 / 清空 ---------------- */
  function exportBackupJSON() {
    const data = {
      app: 'zujuanbao',
      kind: 'backup',
      version: 2,
      exportedAt: new Date().toISOString(),
      activeBankId: state.activeBankId,
      customBanks: state.customBanks,
      wrong: state.wrong,
      favorites: state.favorites,
      progress: state.progress,
      history: state.history,
      daily: state.daily,
      settings: state.settings,
      lastConfig: state.lastConfig,
      lastPaperConfig: state.lastPaperConfig
    };
    return JSON.stringify(data);
  }

  function importBackup(data) {
    const prev = state;
    const next = normalizeState(data);
    next.activeSession = null;
    state = next;
    if (!save()) {
      state = prev;
      return false;
    }
    return true;
  }

  function clearRecords() {
    state.wrong = {};
    state.favorites = {};
    state.progress = {};
    state.history = [];
    state.daily = {};
    state.activeSession = null;
    save();
  }

  SC.store = {
    save: save,
    getBanks: getBanks,
    getBank: getBank,
    getActiveBank: getActiveBank,
    setActiveBank: setActiveBank,
    getBankMeta: getBankMeta,
    findQuestionByKey: findQuestionByKey,
    qKey: qKey,
    parseKey: parseKey,
    computeCounts: computeCounts,
    computeScopeCounts: computeScopeCounts,
    resolveConfig: resolveConfig,
    eligibleQuestions: eligibleQuestions,
    computePaperCounts: computePaperCounts,
    resolvePaperConfig: resolvePaperConfig,
    startPaperSession: startPaperSession,
    startDrawSession: startDrawSession,
    startPoolSession: startPoolSession,
    getValidSession: getValidSession,
    setPaperDraft: setPaperDraft,
    paperAnsweredCount: paperAnsweredCount,
    submitAnswer: submitAnswer,
    finishSession: finishSession,
    discardActiveSession: discardActiveSession,
    toggleFavorite: toggleFavorite,
    removeWrong: removeWrong,
    getWrongList: getWrongList,
    getFavoriteList: getFavoriteList,
    addBank: addBank,
    appendQuestions: appendQuestions,
    renameBank: renameBank,
    deleteBank: deleteBank,
    exportBankJSON: exportBankJSON,
    overallStats: overallStats,
    bankStats: bankStats,
    bankMastery: bankMastery,
    getWeekSeries: getWeekSeries,
    exportBackupJSON: exportBackupJSON,
    importBackup: importBackup,
    clearRecords: clearRecords
  };

  Object.defineProperty(SC.store, 'state', {
    get: function () { return state; },
    enumerable: true
  });
  Object.defineProperty(SC.store, 'builtins', {
    get: function () { return BUILTINS; },
    enumerable: true
  });
})();