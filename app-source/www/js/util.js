/* 组卷宝 · 基础工具与图标 */
(function () {
  'use strict';
  const SC = (window.SC = window.SC || {});

  const ICONS = {
    home: '<path d="M3.5 10.5 12 3.5l8.5 7"/><path d="M5.5 9.5V20h13V9.5"/><path d="M9.5 20v-5.5h5V20"/>',
    library: '<path d="M4.5 5.5c2.6-.8 5-.6 7.5.8 2.5-1.4 4.9-1.6 7.5-.8v13c-2.6-.8-5-.6-7.5.8-2.5-1.4-4.9-1.6-7.5-.8z"/><path d="M12 6.3v13"/>',
    review: '<path d="M4 19.5V15"/><path d="M10 19.5V10"/><path d="M16 19.5V5.5"/><path d="M20.5 19.5h-17"/>',
    settings: '<circle cx="12" cy="12" r="3.2"/><path d="M19.4 13.5a7.7 7.7 0 0 0 0-3l1.7-1.3-1.9-3.3-2 .8a7.8 7.8 0 0 0-2.6-1.5L14.2 3h-4.4l-.4 2.2a7.8 7.8 0 0 0-2.6 1.5l-2-.8-1.9 3.3 1.7 1.3a7.7 7.7 0 0 0 0 3l-1.7 1.3 1.9 3.3 2-.8a7.8 7.8 0 0 0 2.6 1.5l.4 2.2h4.4l.4-2.2a7.8 7.8 0 0 0 2.6-1.5l2 .8 1.9-3.3z"/>',
    arrowRight: '<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>',
    arrowLeft: '<path d="M19 12H5"/><path d="m11 18-6-6 6-6"/>',
    arrowUpRight: '<path d="M7 17 17 7"/><path d="M8 7h9v9"/>',
    chevronRight: '<path d="m9 5 7 7-7 7"/>',
    chevronDown: '<path d="m5 9 7 7 7-7"/>',
    close: '<path d="M6 6l12 12"/><path d="M18 6 6 18"/>',
    check: '<path d="m4.5 12.5 5 5 10-11"/>',
    x: '<path d="M6.5 6.5l11 11"/><path d="M17.5 6.5l-11 11"/>',
    star: '<path d="m12 3.6 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
    starFill: '<path d="m12 3.6 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" fill="currentColor"/>',
    upload: '<path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M4.5 15.5V19a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-3.5"/>',
    download: '<path d="M12 4v12"/><path d="m7 11 5 5 5-5"/><path d="M4.5 19.5h15"/>',
    file: '<path d="M6.5 3.5h7l4.5 4.5v11.5a1 1 0 0 1-1 1h-10a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1z"/><path d="M13.5 3.5V8H18"/>',
    clipboard: '<rect x="5" y="4.5" width="14" height="16" rx="2.2"/><path d="M9 4.5V3.2h6v1.3"/><path d="M8.8 10h6.4"/><path d="M8.8 13.5h6.4"/><path d="M8.8 17h4"/>',
    trash: '<path d="M4.5 7h15"/><path d="M9.5 7V4.5h5V7"/><path d="M6.5 7l.8 12.5h9.4L17.5 7"/><path d="M10 11v5"/><path d="M14 11v5"/>',
    edit: '<path d="M4.5 19.5h4l10-10-4-4-10 10z"/><path d="m12.5 7.5 4 4"/>',
    copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/>',
    image: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><circle cx="8.5" cy="10" r="1.5"/><path d="m4.5 17 4.5-4.5 3.2 3.2 2.3-2.3 4.5 4.5"/>',
    zoom: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15.2 15.2 4.8 4.8"/><path d="M10.5 8v5"/><path d="M8 10.5h5"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    search: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15.2 15.2 4.8 4.8"/>',
    sparkle: '<path d="M11 3.5 12.8 8.7 18 10.5l-5.2 1.8L11 17.5l-1.8-5.2L4 10.5l5.2-1.8z"/><path d="m18.5 15 .8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/>',
    alert: '<path d="M12 4 2.8 19.5h18.4z"/><path d="M12 10v4.5"/><path d="M12 17.2v.2"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5"/><path d="M12 7.6v.2"/>',
    refresh: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4.2h-4.2"/>',
    history: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4.5 4.5v4.2h4.2"/><path d="M12 8v4.5l3 1.8"/>',
    eye: '<path d="M2.8 12s3.3-6.2 9.2-6.2S21.2 12 21.2 12s-3.3 6.2-9.2 6.2S2.8 12 2.8 12z"/><circle cx="12" cy="12" r="2.8"/>',
    book: '<path d="M5 4.5h9.5a2 2 0 0 1 2 2V20H7a2 2 0 0 1-2-2z"/><path d="M5 17.5h11.5"/><path d="M9 8.5h4"/>',
    layers: '<path d="m12 3.5 8.5 4.5-8.5 4.5L3.5 8z"/><path d="m4.5 12.5 7.5 4 7.5-4"/><path d="m4.5 16.5 7.5 4 7.5-4"/>',
    target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
    shuffle: '<path d="M4 7h3.2c2 0 3.2.9 4.3 2.7l2 3.6c1 1.8 2.3 2.7 4.3 2.7H20"/><path d="M4 17h3.2c1.3 0 2.3-.4 3.1-1.1"/><path d="M14.5 8.1c.8-.7 1.8-1.1 3.1-1.1H20"/><path d="m17.5 4.5 2.5 2.5-2.5 2.5"/><path d="m17.5 14.5 2.5 2.5-2.5 2.5"/>',
    inbox: '<path d="M4 5.5h16l1.2 9.5H15l-1.2 2.8H10L8.8 15H2.8z"/><path d="M4.5 19.5h15"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.8v2"/><path d="M12 19.2v2"/><path d="m4.5 4.5 1.4 1.4"/><path d="m18.1 18.1 1.4 1.4"/><path d="M2.8 12h2"/><path d="M19.2 12h2"/><path d="m4.5 19.5 1.4-1.4"/><path d="m18.1 5.9 1.4-1.4"/>',
    moon: '<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8.2 8.2 0 1 0 10 10z"/>',
    paper: '<path d="M6.5 3.5h8l4 4v13h-12z"/><path d="M14.5 3.5V8h4"/><path d="M9 12h6"/><path d="M9 15.5h6"/><path d="M9 19h4"/>',
    grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6"/>',
    pen: '<path d="M4.5 19.5h4l10-10-4-4-10 10z"/><path d="m12.5 7.5 4 4"/><path d="M14.5 17.5h5"/>',
    list: '<path d="M8.5 6.5h11"/><path d="M8.5 12h11"/><path d="M8.5 17.5h11"/><path d="M4.5 6.5h.2"/><path d="M4.5 12h.2"/><path d="M4.5 17.5h.2"/>'
  };

  SC.icon = function (name, cls) {
    const body = ICONS[name] || ICONS.info;
    return '<svg class="ic ' + (cls || '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + '</svg>';
  };

  SC.esc = function (s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  };
  SC.escapeHtml = SC.esc;
  SC.escapeAttr = SC.esc;

  /** 转义并保留换行 */
  SC.formatText = function (s) {
    return SC.esc(s == null ? '' : s).replace(/\r\n?/g, '\n').replace(/\n/g, '<br>');
  };

  SC.optionKey = function (i) {
    return String.fromCharCode(65 + i);
  };

  SC.TYPES = ['single', 'multiple', 'fill', 'judge', 'essay'];
  SC.BUCKETS = [
    { id: 'choice', label: '选择题', short: '选择', types: ['single', 'multiple'] },
    { id: 'fill', label: '填空题', short: '填空', types: ['fill'] },
    { id: 'judge', label: '判断题', short: '判断', types: ['judge'] },
    { id: 'essay', label: '大题', short: '大题', types: ['essay'] }
  ];

  SC.typeLabel = function (type) {
    if (type === 'multiple') return '多选';
    if (type === 'fill') return '填空';
    if (type === 'judge') return '判断';
    if (type === 'essay') return '大题';
    return '单选';
  };
  SC.typeFullLabel = function (type) {
    if (type === 'multiple') return '多选题';
    if (type === 'fill') return '填空题';
    if (type === 'judge') return '判断题';
    if (type === 'essay') return '大题';
    return '单选题';
  };
  SC.typeIcon = function (type) {
    if (type === 'multiple') return 'layers';
    if (type === 'fill') return 'pen';
    if (type === 'judge') return 'check';
    if (type === 'essay') return 'book';
    return 'target';
  };
  SC.typeBucket = function (type) {
    for (let i = 0; i < SC.BUCKETS.length; i++) {
      if (SC.BUCKETS[i].types.indexOf(type) >= 0) return SC.BUCKETS[i].id;
    }
    return 'choice';
  };
  SC.bucketOf = function (bucketId) {
    for (let i = 0; i < SC.BUCKETS.length; i++) if (SC.BUCKETS[i].id === bucketId) return SC.BUCKETS[i];
    return SC.BUCKETS[0];
  };
  SC.isObjectiveType = function (type) { return type !== 'essay'; };
  SC.isChoiceType = function (type) { return type === 'single' || type === 'multiple' || type === 'judge'; };

  /** 答案解析：填空的 answer 规范为“每空一组可接受答案”的二维数组 [[alt...], ...] */
  SC.parseFillAnswer = function (raw) {
    function alts(x) {
      if (Array.isArray(x)) {
        return x.map(function (s) { return String(s == null ? '' : s).trim(); }).filter(Boolean);
      }
      return String(x == null ? '' : x).split(/[|｜]/).map(function (s) { return s.trim(); }).filter(Boolean);
    }
    let blanks = [];
    if (Array.isArray(raw)) {
      blanks = raw.map(alts);
    } else if (raw != null) {
      blanks = String(raw).split(/[;；]/).map(alts);
    }
    blanks = blanks.filter(function (a) { return a.length > 0; });
    return blanks;
  };
  SC.fillBlanks = function (q) {
    return q && Array.isArray(q.answer) ? q.answer : [];
  };
  SC.fillRefDisplay = function (answer) {
    const blanks = SC.parseFillAnswer(answer);
    if (!blanks.length) return '未设置答案';
    if (blanks.length === 1) return blanks[0].join(' 或 ');
    return blanks.map(function (alts, i) { return '第 ' + (i + 1) + ' 空：' + alts.join(' 或 '); }).join('；');
  };
  SC.normalizeFillInput = function (s) {
    let v = String(s == null ? '' : s);
    try { v = v.normalize('NFKC'); } catch (e) { /* ignore */ }
    v = v.toLowerCase()
      .replace(/[\s]+/g, '')
      .replace(/\^/g, '')
      .replace(/×/g, '*')
      .replace(/÷/g, '/')
      .replace(/[−–—]/g, '-')
      .replace(/[。．.；;，,、]+$/g, '');
    return v;
  };
  SC.fillUserDisplay = function (picked) {
    const arr = Array.isArray(picked) ? picked : [];
    if (!arr.length) return '未作答';
    const vals = arr.map(function (v) { return String(v == null ? '' : v).trim(); });
    if (vals.length === 1) return vals[0] || '未作答';
    return vals.map(function (v, i) { return (i + 1) + '空：' + (v || '空'); }).join('；');
  };
  /** 判断填空题每个空是否正确：返回 { correct, marks:[bool...] } */
  SC.gradeFill = function (question, picked) {
    const blanks = SC.fillBlanks(question);
    const vals = Array.isArray(picked) ? picked : [];
    const marks = blanks.map(function (alts, i) {
      const u = SC.normalizeFillInput(vals[i]);
      if (!u) return false;
      return alts.some(function (a) { return SC.normalizeFillInput(a) === u; });
    });
    return { correct: blanks.length > 0 && marks.every(Boolean), marks: marks };
  };
  SC.truncate = function (s, n) {
    s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    return s.length > n ? s.slice(0, n).trim() + '…' : s;
  };
  /** 题目的可搜索文本（包括填空题参考答案、大题参考答案） */
  SC.questionSearchText = function (q) {
    if (!q) return '';
    let ans = '';
    if (q.type === 'fill') ans = SC.fillRefDisplay(q.answer);
    else if (q.type === 'essay') ans = String(q.answer || '');
    else ans = Array.isArray(q.answer) ? q.answer.join(' ') : '';
    return [q.stem, q.module, q.source || '', (q.options || []).join('\n'), ans, q.explanation || ''].join('\n');
  };

  /** 答案的可读文本：多选 A、D；判断 正确/错误；填空 参考答案；大题 参考答案 */
  SC.answerDisplay = function (keys, question) {
    if (question && question.type === 'fill') {
      return SC.fillRefDisplay(Array.isArray(keys) ? keys : question.answer);
    }
    if (question && question.type === 'essay') {
      return keys == null ? '' : String(keys);
    }
    const arr = Array.isArray(keys) ? keys.slice() : (keys ? [keys] : []);
    if (question && question.type === 'judge') {
      const words = arr.map(function (k) {
        if (k === 'A') return '正确';
        if (k === 'B') return '错误';
        return k;
      });
      return words.join(' / ') || '未作答';
    }
    return arr.length ? arr.join('、') : '未作答';
  };

  SC.sortKeys = function (keys) {
    const seen = {};
    return (keys || []).filter(function (k) {
      if (seen[k]) return false;
      seen[k] = true;
      return true;
    }).sort();
  };
  SC.arrayEq = function (a, b) {
    const x = SC.sortKeys(a);
    const y = SC.sortKeys(b);
    if (x.length !== y.length) return false;
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
    return true;
  };

  SC.shuffle = function (arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  };

  SC.clamp = function (v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  };

  SC.pad2 = function (n) {
    return (n < 10 ? '0' : '') + n;
  };

  SC.formatDuration = function (sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return SC.pad2(m) + ':' + SC.pad2(s);
  };
  SC.formatDurationCN = function (sec) {
    sec = Math.max(0, Math.round(sec || 0));
    if (sec < 60) return sec + ' 秒';
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    if (h > 0) return h + '小时' + m + '分';
    return m + '分' + s + '秒';
  };

  SC.dateKey = function (d) {
    d = d || new Date();
    return d.getFullYear() + '-' + SC.pad2(d.getMonth() + 1) + '-' + SC.pad2(d.getDate());
  };
  SC.todayKey = function () { return SC.dateKey(new Date()); };

  SC.formatDateTime = function (ts) {
    const d = new Date(ts);
    const now = new Date();
    const sameYear = d.getFullYear() === now.getFullYear();
    return (sameYear ? '' : d.getFullYear() + '年') + (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + SC.pad2(d.getHours()) + ':' + SC.pad2(d.getMinutes());
  };
  SC.formatClock = function (ts) {
    const d = new Date(ts);
    return SC.pad2(d.getHours()) + ':' + SC.pad2(d.getMinutes());
  };
  SC.fileStamp = function (ts) {
    const d = new Date(ts || Date.now());
    return d.getFullYear() + SC.pad2(d.getMonth() + 1) + SC.pad2(d.getDate()) + '-' + SC.pad2(d.getHours()) + SC.pad2(d.getMinutes());
  };

  SC.uid = function (prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  };

  SC.hash = function (str) {
    let h = 0;
    for (let i = 0; i < String(str).length; i++) {
      h = ((h << 5) - h + String(str).charCodeAt(i)) | 0;
    }
    return Math.abs(h).toString(36);
  };

  SC.debounce = function (fn, ms) {
    let t = null;
    return function () {
      const ctx = this, args = arguments;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(ctx, args); }, ms);
    };
  };

  /* 文本字节解码：优先 UTF-8（严格校验），失败时按 GB18030 解码（兼容 Windows 记事本 ANSI 文件） */
  SC.decodeTextBytes = function (buffer) {
    try {
      const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
      if (bytes.length >= 2 && bytes[0] === 0xFF && bytes[1] === 0xFE) {
        return new TextDecoder('utf-16le').decode(bytes.subarray(2));
      }
      if (bytes.length >= 2 && bytes[0] === 0xFE && bytes[1] === 0xFF) {
        return new TextDecoder('utf-16be').decode(bytes.subarray(2));
      }
      if (bytes.length >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) {
        return new TextDecoder('utf-8').decode(bytes.subarray(3));
      }
      try {
        return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      } catch (utf8Err) {
        try { return new TextDecoder('gb18030').decode(bytes); }
        catch (gbErr) { return new TextDecoder('utf-8').decode(bytes); }
      }
    } catch (e) {
      return '';
    }
  };

  /* Toast */
  let toastTimer = null;
  SC.toast = function (msg, type) {
    const root = document.getElementById('toast-root');
    if (!root) return;
    let el = root.querySelector('.toast');
    if (!el) {
      el = document.createElement('div');
      el.className = 'toast';
      root.appendChild(el);
    }
    el.className = 'toast' + (type ? ' ' + type : '');
    el.textContent = msg;
    // restart animation
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove('show');
      setTimeout(function () { if (el && !el.classList.contains('show')) el.remove(); }, 260);
    }, 2300);
  };
})();