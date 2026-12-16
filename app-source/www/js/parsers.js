/* 组卷宝 · 题库导入解析器（JSON / CSV / TSV / 纯文本）及备份校验 */
(function () {
  'use strict';
  const SC = (window.SC = window.SC || {});

  /* ---------------- 基础规范化 ---------------- */
  function nfkc(s) {
    try { return String(s == null ? '' : s).normalize('NFKC'); }
    catch (e) { return String(s == null ? '' : s); }
  }
  function str(v) {
    if (v == null) return '';
    if (Array.isArray(v)) return v.map(str).join('\n');
    return String(v).trim();
  }
  function normKey(k) {
    return nfkc(k).trim().toLowerCase().replace(/[\s_\-]/g, '');
  }
  function normType(raw) {
    const t = nfkc(raw).trim().toLowerCase().replace(/\s+/g, '');
    if (!t) return '';
    if (['single', 'singlechoice', 'choice', 'radio', '单选', '单选题', '单项选择', '单项选择题', '单选题'].indexOf(t) >= 0) return 'single';
    if (['multiple', 'multiplechoice', 'multi', 'multichoice', 'checkbox', '多选', '多选题', '多项选择', '多项选择题', '不定项', '不定项选择', '不定项选择题'].indexOf(t) >= 0) return 'multiple';
    if (['judge', 'truefalse', 'trueorfalse', 'tf', 'boolean', '判断', '判断题', '对错题', '是非题', '正误题'].indexOf(t) >= 0) return 'judge';
    if (['fill', 'fillblank', 'fillintheblank', 'blanks', 'blank', 'cloze', '填空', '填空题', '完形填空', '填词题'].indexOf(t) >= 0) return 'fill';
    if (['essay', 'subjective', 'shortanswer', 'longanswer', 'calculation', 'calc', 'writing', 'free', 'open', '大题', '大题解答', '解答题', '简答题', '计算题', '论述题', '分析题', '案例分析', '案例分析题', '综合题', '主观题', '问答题', '证明题', '材料题'].indexOf(t) >= 0) return 'essay';
    return '';
  }

  const FIELD_ALIASES = {
    type: ['type', '题型', '类型', '题目类型', '题目种类', 'questiontype'],
    module: ['module', '模块', '章节', '分类', '知识点', '科目', 'category', 'chapter', 'section', 'topic', 'subject'],
    stem: ['stem', '题干', '题目', '问题', '题目内容', '内容', 'question', 'title', 'text'],
    options: ['options', '选项', '选项列表', 'choices'],
    answer: ['answer', 'answers', '答案', '正确答案', '参考答案', 'correct', 'correctanswer', 'key'],
    explanation: ['explanation', 'explain', 'analysis', '解析', '答案解析', '分析', '解答', '说明', 'solution'],
    image: ['image', 'img', 'imageurl', 'picture', '图片', '题图', '图片链接', '配图', '图片地址'],
    source: ['source', '来源', '编号', '题号', '原题号', 'origin', 'ref', 'reference', 'sourceid']
  };

  const KEY_TO_FIELD = {};
  Object.keys(FIELD_ALIASES).forEach(function (field) {
    FIELD_ALIASES[field].forEach(function (a) { KEY_TO_FIELD[normKey(a)] = field; });
  });

  /** 兼容对象里的中英文键名 */
  function canonicalizeObject(obj) {
    const out = {};
    if (!obj || typeof obj !== 'object') return out;
    Object.keys(obj).forEach(function (k) {
      if (k === '_optMap') { out._optMap = obj[k]; return; }
      const nk = normKey(k);
      const field = KEY_TO_FIELD[nk];
      if (field && out[field] === undefined) {
        out[field] = obj[k];
      } else {
        // 兼容 选项A / optionA / A
        const m = nk.match(/^(?:option|choice|选项)?([a-h])$/);
        if (m) {
          if (!out._optMap) out._optMap = {};
          out._optMap[m[1].toUpperCase()] = obj[k];
        }
      }
    });
    return out;
  }

  function fieldOf(obj, field) {
    if (obj[field] !== undefined) return obj[field];
    // 对原始对象再做一次宽松查找
    const aliases = FIELD_ALIASES[field] || [];
    const map = {};
    Object.keys(obj).forEach(function (k) { map[normKey(k)] = obj[k]; });
    for (let i = 0; i < aliases.length; i++) {
      const nk = normKey(aliases[i]);
      if (map[nk] !== undefined) return map[nk];
    }
    return undefined;
  }

  function normImage(v) {
    const s = str(v);
    if (!s) return '';
    if (/^data:image\/[a-z0-9.+-]+;base64,/i.test(s)) return s;
    if (/^https?:\/\/\S+$/i.test(s)) return s;
    return '';
  }

  /* ---------------- 选项解析 ---------------- */
  const OPT_PREFIX_RE = /^\s*([A-Ha-h])\s*[\.．、:：\)）]\s*(.*)$/s;

  function stripOptionPrefix(s) {
    const m = String(s == null ? '' : s).match(OPT_PREFIX_RE);
    if (m) return { key: m[1].toUpperCase(), text: m[2].trim() };
    return { key: null, text: String(s == null ? '' : s).trim() };
  }

  /**
   * @returns {{options: string[], keyMap: Object}} keyMap: 原题选项字母 -> 规范字母(A,B,C...)
   */
  function parseOptionsInfo(raw, warnings, prefix) {
    const result = { options: [], keyMap: {} };
    function push(origKey, rawText) {
      let text = str(rawText);
      if (!text) return;
      const pref = stripOptionPrefix(text);
      if (pref.key !== null) text = pref.text;
      if (!text) return;
      if (result.options.length >= 8) {
        if (warnings) warnings.push(prefix + '选项超过 8 个，多余的已忽略');
        return;
      }
      const canonical = SC.optionKey(result.options.length);
      const key = origKey && /^[A-H]$/.test(origKey) ? origKey : canonical;
      result.options.push(text);
      result.keyMap[key] = canonical;
    }

    if (raw == null || raw === '') return result;

    if (Array.isArray(raw)) {
      raw.forEach(function (item, i) {
        if (item == null) return;
        if (typeof item === 'object') {
          let text = item.text !== undefined ? item.text : (item.label !== undefined ? item.label : (item.content !== undefined ? item.content : (item.value !== undefined ? item.value : item.option)));
          if (text === undefined) {
            const vals = Object.values(item);
            text = vals.length ? vals[0] : '';
          }
          if (text && typeof text === 'object') text = str(text);
          let orig = null;
          const k = item.key !== undefined ? item.key : (item.label_letter !== undefined ? item.label_letter : item.letter);
          if (k != null && /^[A-Ha-h]$/.test(String(k).trim())) orig = String(k).trim().toUpperCase();
          if (!orig) orig = /^[A-H]$/.test(SC.optionKey(i)) ? SC.optionKey(i) : null;
          push(orig, text);
        } else {
          const parsed = stripOptionPrefix(str(item));
          push(parsed.key || SC.optionKey(i), parsed.text);
        }
      });
      return result;
    }

    if (typeof raw === 'object') {
      const keys = Object.keys(raw);
      // 单个选项对象 {text: "..."} 的情况
      const looksSingle = keys.every(function (k) { return ['text', 'label', 'content', 'value', 'option', 'key'].indexOf(String(k).toLowerCase()) >= 0; });
      if (looksSingle) {
        push(null, raw.text !== undefined ? raw.text : (raw.content !== undefined ? raw.content : raw.value));
        return result;
      }
      const letterKeys = keys.filter(function (k) { return /^[A-Ha-h]$/.test(String(k).trim()); });
      (letterKeys.length ? letterKeys : keys.slice().sort()).forEach(function (k, i) {
        const orig = /^[A-Ha-h]$/.test(String(k).trim()) ? String(k).trim().toUpperCase() : SC.optionKey(i);
        push(orig, raw[k]);
      });
      return result;
    }

    // 字符串：可能是 JSON 数组 / 用换行或 | 分隔的选项
    let s = String(raw).trim();
    if (!s) return result;
    if (s[0] === '[' || s[0] === '{') {
      try {
        const parsed = JSON.parse(s);
        if (Array.isArray(parsed) || typeof parsed === 'object') return parseOptionsInfo(parsed, warnings, prefix);
      } catch (e) { /* 继续按纯文本处理 */ }
    }
    let parts = null;
    if (/\n/.test(s)) parts = s.split(/\r?\n/);
    else if (/\|/.test(s)) parts = s.split('|');
    if (parts) {
      parts.forEach(function (p, i) {
        const parsed = stripOptionPrefix(p.trim());
        if (parsed.text) push(parsed.key || SC.optionKey(i), parsed.text);
      });
    } else {
      push(null, s);
    }
    return result;
  }

  /* ---------------- 答案解析 ---------------- */
  function rawAnswerTokens(raw) {
    if (raw == null) return [];
    if (Array.isArray(raw)) {
      let out = [];
      raw.forEach(function (v) { out = out.concat(rawAnswerTokens(v)); });
      return out;
    }
    if (typeof raw === 'number') return [{ num: raw }];
    let s = nfkc(raw).trim().replace(/^(正确)?答案\s*[:：]?\s*/, '');
    if (!s) return [];
    // 先按分隔符切开，再识别整体字母串
    const parts = s.replace(/[和与及]/g, ' ').split(/[\s,，、;；\/|]+/).filter(Boolean);
    const out = [];
    parts.forEach(function (p) {
      p = p.replace(/[。．.]+$/g, '');
      if (!p) return;
      if (/^[A-Ha-h]+$/.test(p)) {
        for (let i = 0; i < p.length; i++) out.push(p[i].toUpperCase());
      } else if (/^\d+$/.test(p)) {
        out.push({ num: parseInt(p, 10) });
      } else if (/^(对|正确|是|真|t|true|√|✓)$/i.test(p) || p === '√') {
        out.push('TRUE');
      } else if (/^(错|错误|否|假|f|false|×|✗|x)$/i.test(p)) {
        out.push('FALSE');
      } else {
        const m = p.match(/^([A-Ha-h])(?:[\.．、:：\)）项]|$)/);
        if (m) out.push(m[1].toUpperCase());
      }
    });
    return out;
  }

  function looksJudgeAnswer(raw) {
    const toks = rawAnswerTokens(raw);
    return toks.length > 0 && toks.every(function (t) { return t === 'TRUE' || t === 'FALSE' || t === 'A' || t === 'B' || t === 'F'; }) && !(toks.every(function (t) { return t === 'A' || t === 'B'; }) && !/[对错是否真假正误]/.test(nfkc(str(raw))));
  }

  function parseJudgeKeys(raw) {
    const toks = rawAnswerTokens(raw);
    const keys = [];
    let bad = false;
    toks.forEach(function (t) {
      if (t === 'TRUE' || t === 'A' || t === 'T') keys.push('A');
      else if (t === 'FALSE' || t === 'B' || t === 'F') keys.push('B');
      else if (t && t.num === 1) keys.push('A');
      else if (t && t.num === 0) keys.push('B');
      else bad = true;
    });
    return { keys: SC.sortKeys(keys), bad: bad };
  }

  /* ---------------- 单题规范化 ---------------- */
  function normalizeQuestion(raw, idx, warnings, opts) {
    opts = opts || {};
    const prefix = opts.prefix || ('第 ' + idx + ' 题：');
    if (!raw || typeof raw !== 'object') {
      warnings.push(prefix + '格式无效，已跳过');
      return null;
    }
    const obj = canonicalizeObject(raw);
    // canonicalizeObject 可能因别名映射遗漏原始字段，这里用 fieldOf 兜底
    const typeRaw = fieldOf(raw, 'type');
    const typeDeclared = normType(typeRaw);
    if (str(typeRaw) && !typeDeclared) {
      warnings.push(prefix + '题型“' + str(typeRaw) + '”无法识别，已按选项与答案推断');
    }
    const stem = str(fieldOf(raw, 'stem'));
    if (!stem) {
      warnings.push(prefix + '缺少题干，已跳过');
      return null;
    }
    const module = str(fieldOf(raw, 'module')) || '未分类';
    const source = str(fieldOf(raw, 'source'));
    const explanation = str(fieldOf(raw, 'explanation'));
    const image = normImage(fieldOf(raw, 'image'));

    const answerRaw = fieldOf(raw, 'answer');
    if (answerRaw == null || str(answerRaw) === '') {
      warnings.push(prefix + '缺少答案，已跳过');
      return null;
    }

    // 题型：填空（支持多个空；每个空可写用 | 分隔的备选答案）
    let type = typeDeclared;
    const rawOpt0 = fieldOf(raw, 'options') || obj._optMap;
    const hasOptions0 = rawOpt0 != null && rawOpt0 !== '' && !(Array.isArray(rawOpt0) && rawOpt0.length === 0);
    if (type === 'fill') {
      const blanks = SC.parseFillAnswer(answerRaw);
      if (!blanks.length) {
        warnings.push(prefix + '填空题答案为空，已跳过（多个空用“；”分隔，同一空的备选答案用“|”分隔）');
        return null;
      }
      const q = {
        module: module,
        source: source,
        type: 'fill',
        stem: stem,
        options: [],
        answer: blanks,
        explanation: explanation
      };
      if (image) q.image = image;
      return q;
    }

    // 题型：未标注题型时自动推断（无选项：答案像对错按判断，否则按大题；有选项：按单选 / 多选）
    if (!typeDeclared) {
      if (!hasOptions0) {
        type = looksJudgeAnswer(answerRaw) ? 'judge' : 'essay';
      }
    }

    // 题型：大题（主观题 / 解答题），answer 为参考答案
    if (type === 'essay') {
      const ref = str(answerRaw);
      if (!ref) {
        warnings.push(prefix + '大题缺少参考答案，已跳过');
        return null;
      }
      const q = {
        module: module,
        source: source,
        type: 'essay',
        stem: stem,
        options: [],
        answer: ref,
        explanation: explanation
      };
      if (image) q.image = image;
      return q;
    }

    if (type === 'judge') {
      const jr = parseJudgeKeys(answerRaw);
      if (!jr.keys.length || jr.bad) {
        warnings.push(prefix + '判断题答案应为 对/错、正确/错误、√/× 或 A/B，已跳过');
        return null;
      }
      const q = {
        module: module,
        source: source,
        type: 'judge',
        stem: stem,
        options: ['正确', '错误'],
        answer: [jr.keys[0]],
        explanation: explanation
      };
      if (image) q.image = image;
      return q;
    }

    // 题型：单选 / 多选
    const rawOptions = fieldOf(raw, 'options') !== undefined ? fieldOf(raw, 'options') : obj._optMap;
    const optInfo = parseOptionsInfo(rawOptions, warnings, prefix);
    const options = optInfo.options;
    if (options.length < 2) {
      warnings.push(prefix + '有效选项少于 2 个（需要至少 A、B 两个选项），已跳过');
      return null;
    }
    const tokens = rawAnswerTokens(answerRaw);
    const keys = [];
    let numericUsed = false;
    let hadTrueFalse = false;
    tokens.forEach(function (t) {
      if (t && typeof t === 'object' && t.num !== undefined) {
        if (t.num >= 1 && t.num <= options.length) {
          keys.push(SC.optionKey(t.num - 1));
          numericUsed = true;
        }
      } else if (t === 'TRUE' || t === 'FALSE') {
        hadTrueFalse = true;
      } else if (typeof t === 'string') {
        const mapped = optInfo.keyMap[t] || (Object.keys(optInfo.keyMap).length === 0 ? t : null);
        if (mapped && mapped.charCodeAt(0) - 65 < options.length) keys.push(mapped);
      }
    });
    if (numericUsed) warnings.push(prefix + '答案使用了数字，已按选项序号（从 1 开始）换算为字母');
    const answer = SC.sortKeys(keys.filter(function (k) {
      const i = k.charCodeAt(0) - 65;
      return i >= 0 && i < options.length;
    }));
    if (!answer.length) {
      warnings.push(prefix + (hadTrueFalse ? '判断题请把题型标为 judge/判断' : '答案无效或超出选项范围') + '，已跳过');
      return null;
    }
    if (!type) type = answer.length > 1 ? 'multiple' : 'single';
    if (type === 'single' && answer.length > 1) {
      warnings.push(prefix + '标注为单选但给出了多个答案，已自动按多选处理');
      type = 'multiple';
    }
    const q = {
      module: module,
      source: source,
      type: type,
      stem: stem,
      options: options,
      answer: answer,
      explanation: explanation
    };
    if (image) q.image = image;
    return q;
  }

  /* ---------------- JSON ---------------- */
  function parseJsonBank(text) {
    let data;
    try { data = JSON.parse(text.replace(/^\uFEFF/, '')); }
    catch (e) { return { ok: false, error: 'JSON 解析失败：' + (e && e.message ? e.message : '格式有误') + '。请检查引号、逗号是否匹配。' }; }
    if (!data || typeof data !== 'object') return { ok: false, error: 'JSON 顶层需要是一个对象或题目数组。' };
    if (Array.isArray(data)) {
      return { ok: true, rawQuestions: data, name: '', description: '', format: 'json' };
    }
    if (data.kind === 'backup' || ((data.app === 'suichou-tiku' || data.app === 'zujuanbao') && !data.questions && !data.items)) {
      return { ok: false, error: '这是组卷宝的备份文件。请到「复习与记录 → 设置 → 恢复备份」中恢复，而不是导入题库。' };
    }
    let qs = data.questions !== undefined ? data.questions : (data.items !== undefined ? data.items : (data.list !== undefined ? data.list : (data.data !== undefined ? data.data : data['题目'])));
    if (qs === undefined) {
      // 兼容 { "题库名称": ..., "题目列表": [...] } 等中文键
      const map = {};
      Object.keys(data).forEach(function (k) { map[normKey(k)] = data[k]; });
      const candidates = ['questions', 'items', 'list', 'data', '题目列表', '试题', '题库', '题目'];
      for (let i = 0; i < candidates.length; i++) {
        const v = map[normKey(candidates[i])];
        if (Array.isArray(v)) { qs = v; break; }
      }
    }
    if (!Array.isArray(qs)) {
      return { ok: false, error: 'JSON 中没有找到题目数组，应包含 "questions": [...]（也兼容 items / list / data）。' };
    }
    let name = str(data.name) || str(data.title) || str(data['题库名称']) || str(data['题库名']);
    if (!name) {
      const map = {};
      Object.keys(data).forEach(function (k) { map[normKey(k)] = data[k]; });
      name = str(map['题库名称']) || str(map['题库名']) || str(map['名称']);
    }
    let description = str(data.description) || str(data.desc) || str(data['描述']) || str(data['简介']);
    return { ok: true, rawQuestions: qs, name: name, description: description, format: 'json' };
  }

  /* ---------------- CSV / TSV ---------------- */
  function detectDelimiter(text) {
    const lines = text.split(/\r?\n/).filter(function (l) { return l.trim(); }).slice(0, 5);
    const cands = ['\t', ',', '，', ';', '|'];
    let best = ',', bestScore = -1;
    cands.forEach(function (d) {
      let score = 0;
      lines.forEach(function (line) {
        let n = 0, inQ = false;
        for (let i = 0; i < line.length; i++) {
          const ch = line[i];
          if (ch === '"') { if (inQ && line[i + 1] === '"') i++; else inQ = !inQ; }
          else if (ch === d && !inQ) n++;
        }
        if (n > 0) score += n + 1;
      });
      if (score > bestScore) { bestScore = score; best = d; }
    });
    return best;
  }

  function parseCSVRows(text, delim) {
    const rows = [];
    let row = [], field = '', inQ = false;
    const s = text.replace(/^\uFEFF/, '');
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (inQ) {
        if (ch === '"') {
          if (s[i + 1] === '"') { field += '"'; i++; }
          else inQ = false;
        } else field += ch;
      } else {
        if (ch === '"' && field === '') inQ = true;
        else if (ch === delim) { row.push(field); field = ''; }
        else if (ch === '\n') {
          row.push(field); field = '';
          if (row.some(function (c) { return String(c).trim() !== ''; })) rows.push(row);
          row = [];
        } else if (ch === '\r') {
          // 忽略，处理 \r\n 与单独 \r
          if (s[i + 1] !== '\n') {
            row.push(field); field = '';
            if (row.some(function (c) { return String(c).trim() !== ''; })) rows.push(row);
            row = [];
          }
        } else field += ch;
      }
    }
    if (field !== '' || row.length) {
      row.push(field);
      if (row.some(function (c) { return String(c).trim() !== ''; })) rows.push(row);
    }
    return rows;
  }

  function headerInfo(cell) {
    const nk = normKey(cell);
    if (!nk) return null;
    if (KEY_TO_FIELD[nk]) return { field: KEY_TO_FIELD[nk] };
    // 忽略列（序号等）
    const m = nk.match(/^(?:option|choice|选项)?([a-h])$/);
    if (m) return { option: m[1].toUpperCase() };
    const m2 = nk.match(/^(?:option|choice|选项)([1-8])$/);
    if (m2) return { option: SC.optionKey(parseInt(m2[1], 10) - 1) };
    return null;
  }

  function parseCsvBank(text, opts) {
    const allowNoAnswer = !!(opts && opts.allowNoAnswer);
    const delim = detectDelimiter(text);
    const rows = parseCSVRows(text, delim);
    if (rows.length < 2) {
      return { ok: false, error: 'CSV 内容太少：至少需要一行表头和一行题目。支持逗号、Tab、分号或竖线分隔。' };
    }
    const header = rows[0];
    const mapping = header.map(headerInfo);
    const hasStemCol = mapping.some(function (m) { return m && m.field === 'stem'; });
    const hasAnswerCol = mapping.some(function (m) { return m && m.field === 'answer'; });
    if (!hasStemCol || (!hasAnswerCol && !allowNoAnswer)) {
      return { ok: false, error: allowNoAnswer
        ? '题目 CSV 的表头需要包含「题干」列（英文表头为 stem），例如：题号,题型,模块,题干,选项A,选项B,选项C,选项D。'
        : 'CSV 表头需要包含「题干」和「答案」两列（英文表头为 stem 和 answer）。可先点“格式说明”查看表头示例。' };
    }
    const rawQuestions = [];
    const rowWarnings = [];
    for (let r = 1; r < rows.length; r++) {
      const cells = rows[r];
      if (!cells.some(function (c) { return String(c).trim() !== ''; })) continue;
      const obj = {};
      const optMap = {};
      mapping.forEach(function (m, ci) {
        if (!m) return;
        const val = cells[ci] !== undefined ? String(cells[ci]).trim() : '';
        if (m.option) {
          if (val !== '') optMap[m.option] = val;
        } else if (m.field === 'options') {
          if (val !== '') obj.options = val;
        } else if (val !== '') {
          obj[m.field] = val;
        }
      });
      if (Object.keys(optMap).length) obj._optMap = optMap;
      obj._row = r + 1;
      rawQuestions.push(obj);
    }
    if (!rawQuestions.length) return { ok: false, error: 'CSV 中没有数据行。' };
    return { ok: true, rawQuestions: rawQuestions, name: '', description: '', format: 'csv', rowNumbers: true };
  }

  /* ---------------- 纯文本模板 ---------------- */
  function parsePlainBank(text) {
    const lines = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
    const blocks = [];
    let cur = null;
    let bankName = '';
    const warnings = [];

    function ensure(typeHint) {
      cur = {
        typeHint: typeHint || '',
        num: '',
        stemLines: [],
        options: {},
        optionOrder: [],
        answerRaw: '',
        explanation: '',
        module: '',
        source: '',
        phase: 'stem'
      };
      blocks.push(cur);
      return cur;
    }
    function matchNumberedLine(line) {
      // 支持 "1. 题干"、"1．题干"、"2、题干"、"3）题干"；避免把 "1.5 米" 误判为编号
      const m = line.match(/^(\d+)\s*(?:[\.．](?=\s|[^\d\s])|、|[\)）])\s*(\S.*)$/);
      return m ? { num: m[1], rest: m[2] } : null;
    }
    function looksNumberedStart(line) {
      return !!matchNumberedLine(line);
    }
    function pushStem(block, line) {
      if (!block.stemLines.length || block.stemLines.every(function (l) { return l === ''; })) {
        const m = matchNumberedLine(line);
        if (m) {
          if (!block.num) block.num = m.num;
          if (!block.source) block.source = '第' + m.num + '题';
          line = m.rest.trim();
        }
      }
      block.stemLines.push(line);
    }

    for (let li = 0; li < lines.length; li++) {
      let line = lines[li].trim();
      if (!line) {
        if (cur) {
          if (cur.phase === 'stem' && cur.stemLines.length && cur.stemLines[cur.stemLines.length - 1] !== '') cur.stemLines.push('');
          else if (cur.phase === 'explanation' && cur.explanation && !/\n$/.test(cur.explanation)) cur.explanation += '\n';
          else if (cur.phase === 'answer' && (cur.typeHint === 'fill' || cur.typeHint === 'essay') && cur.answerRaw && !/\n$/.test(cur.answerRaw)) cur.answerRaw += '\n';
        }
        continue;
      }
      // 分隔线
      if (/^[-=—–_*]{3,}$/.test(line)) { cur = null; continue; }

      let m;

      // 题库名称（只允许出现在开头）
      if (!cur && !blocks.length) {
        m = line.match(/^(?:题库名称|题库名|题库|名称|title)\s*[:：]\s*(.+)$/i);
        if (m) { bankName = m[1].trim(); continue; }
      }

      // [单选] / 【多选】 / [填空] / [大题] 等题头
      m = line.match(/^[\[【]\s*(单选题?|多选题?|不定项选择题?|判断题?|对错题|是非题|填空题?|完形填空|大题|解答题|简答题|计算题|论述题|分析题|综合题|主观题|问答题|证明题|single(?:\s*choice)?|multiple(?:\s*choice)?|multi|judge|true\s*\/\s*false|fill(?:\s*in\s*the\s*blank)?|blank|essay|subjective|short\s*answer|long\s*answer|calculation)\s*[\]】]\s*(.*)$/i);
      if (m) {
        cur = null;
        ensure(normType(m[1]));
        const rest = m[2].trim();
        if (rest) {
          const mm = rest.match(/^(模块|章节|分类|知识点|module)\s*[:：]\s*(.+)$/i);
          if (mm) cur.module = mm[2].trim();
          else pushStem(cur, rest);
        }
        continue;
      }

      // 题型：单选
      m = line.match(/^(题型|类型|题目类型|type)\s*[:：]\s*(.+)$/i);
      if (m) {
        if (!cur || cur.answerRaw) ensure('');
        const nt = normType(m[2]);
        if (nt) cur.typeHint = nt;
        else warnings.push('第 ' + (li + 1) + ' 行：题型“' + m[2].trim() + '”无法识别，将按选项与答案推断');
        continue;
      }
      // 模块
      m = line.match(/^(模块|章节|分类|知识点|module)\s*[:：]\s*(.+)$/i);
      if (m) {
        if (!cur) ensure('');
        cur.module = m[2].trim();
        continue;
      }
      // 来源
      m = line.match(/^(来源|编号|题号|source)\s*[:：]\s*(.+)$/i);
      if (m) {
        if (!cur) ensure('');
        cur.source = m[2].trim();
        continue;
      }
      // 答案
      m = line.match(/^(答案|正确答案|参考答案|answer)\s*[:：]\s*(.*)$/i);
      if (m) {
        if (!cur) ensure('');
        cur.answerRaw = m[2].trim();
        cur.phase = 'answer';
        continue;
      }
      // 解析
      m = line.match(/^(解析|分析|解答|说明|explanation)\s*[:：]\s*(.*)$/i);
      if (m) {
        if (!cur) ensure('');
        cur.explanation = (m[2] || '').trim();
        cur.phase = 'explanation';
        continue;
      }

      // 已出现上一题的答案，遇到编号行视为下一题开头
      // （填空题 / 大题的参考答案可能本身带编号步骤，这类题型只按 --- 或新题头切分）
      if (cur && cur.answerRaw && looksNumberedStart(line) && cur.typeHint !== 'fill' && cur.typeHint !== 'essay') {
        cur = null;
        ensure('');
        pushStem(cur, line);
        continue;
      }

      // 选项行（题干还没出现时不把 "A、B 两点…" 误当成选项；填空题、大题不解析选项）
      const stemHasContent = function (b) { return b.stemLines.some(function (l) { return l.trim() !== ''; }); };
      m = line.match(/^([A-Ha-h])\s*[\.．、:：\)）]\s*(.+)$/s);
      if (m && cur && !cur.answerRaw && cur.typeHint !== 'fill' && cur.typeHint !== 'essay' && (cur.phase === 'stem' || cur.phase === 'options') && (cur.phase === 'options' || stemHasContent(cur))) {
        const key = m[1].toUpperCase();
        if (cur.optionOrder.indexOf(key) < 0) cur.optionOrder.push(key);
        cur.options[key] = m[2].trim();
        cur.phase = 'options';
        continue;
      }

      if (!cur) {
        ensure('');
        pushStem(cur, line);
        continue;
      }
      if (cur.phase === 'explanation') {
        cur.explanation += (cur.explanation ? '\n' : '') + line;
      } else if (cur.phase === 'answer' || cur.answerRaw) {
        if (cur.typeHint === 'fill' || cur.typeHint === 'essay') {
          // 填空 / 大题的参考答案支持多行
          cur.answerRaw = cur.answerRaw ? cur.answerRaw + '\n' + line : line;
          cur.phase = 'answer';
        } else {
          // 答案后没有「解析：」直接跟的文字，归入解析
          cur.explanation += (cur.explanation ? '\n' : '') + line;
          cur.phase = 'explanation';
        }
      } else if (cur.phase === 'options') {
        // 选项的续行
        const keys = cur.optionOrder;
        if (keys.length) {
          const last = keys[keys.length - 1];
          cur.options[last] = (cur.options[last] ? cur.options[last] + '\n' : '') + line;
        } else {
          pushStem(cur, line);
        }
      } else if (cur.answerRaw === '' && cur.stemLines.length && cur.phase === 'stem') {
        pushStem(cur, line);
      } else {
        pushStem(cur, line);
      }
    }

    const rawQuestions = [];
    const blockNos = [];
    blocks.forEach(function (b) {
      const stem = b.stemLines.join('\n').trim();
      const optMap = {};
      b.optionOrder.forEach(function (k) { optMap[k] = b.options[k]; });
      if (!stem && !b.answerRaw && !b.optionOrder.length) return; // 空块忽略
      const raw = {
        type: b.typeHint,
        module: b.module,
        source: b.source,
        stem: stem,
        answer: b.answerRaw.trim(),
        explanation: b.explanation.trim()
      };
      if (b.num) raw._no = b.num;
      if (b.optionOrder.length) raw._optMap = optMap;
      rawQuestions.push(raw);
      blockNos.push(rawQuestions.length);
    });
    return { ok: true, rawQuestions: rawQuestions, name: bankName, description: '', format: 'text', warnings: warnings };
  }

  /* ---------------- 分卷导入：题目 + 答案分开两份 ---------------- */
  const CN_NUM = { '零': 0, '〇': 0, '一': 1, '二': 2, '两': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 };
  function cnToNum(s) {
    s = String(s == null ? '' : s).trim();
    if (!s) return NaN;
    if (/^\d+$/.test(s)) return parseInt(s, 10);
    const units = { '十': 10, '百': 100 };
    let total = 0, n = 0, seen = false;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (CN_NUM[ch] !== undefined) { n = CN_NUM[ch]; seen = true; }
      else if (units[ch]) { if (n === 0) n = 1; total += n * units[ch]; n = 0; seen = true; }
      else return NaN;
    }
    return seen ? total + n : NaN;
  }
  function extractNo(v) {
    if (v == null) return null;
    const s = nfkc(v).trim();
    if (!s) return null;
    if (/^\d+$/.test(s)) { const n = parseInt(s, 10); return n > 0 ? n : null; }
    let m = s.match(/^第\s*([0-9]+|[零〇一二两三四五六七八九十百]+)\s*题/);
    if (m) { const n = cnToNum(m[1]); if (n > 0) return n; }
    m = s.match(/^[\(（\[【]\s*(\d+)\s*[\)）\]】]\s*$/);
    if (m) { const n = parseInt(m[1], 10); return n > 0 ? n : null; }
    m = s.match(/^([0-9]+|[零〇一二两三四五六七八九十百]+)\s*(?:[\.．、:：\)）]|题)(?!\d)/);
    if (m) { const n = cnToNum(m[1]); if (n > 0) return n; }
    return null;
  }
  function hasAnyAnswer(v) {
    if (v == null) return false;
    if (Array.isArray(v)) return v.some(function (x) { return hasAnyAnswer(x); });
    return String(v).trim() !== '';
  }
  function bankNameFromFile(filename) {
    let s = String(filename || '').replace(/\.[^.]+$/, '').replace(/\s*[（(]\s*\d+\s*[）)]\s*$/, '').replace(/[_-]+/g, ' ').trim();
    s = s.replace(/\s*(?:题目卷?|试题卷?|试卷题目|题目部分|试题部分|答案卷?|参考答案|答案与解析|答案部分|答案)$/i, '').trim();
    return s;
  }
  function sectionTypeOfLine(line) {
    let s = nfkc(line).trim();
    if (!s || s.length > 60) return '';
    let body = s.replace(/^[（(【\[]\s*[一二三四五六七八九十\d]+\s*[）)】\]]\s*/, '');
    let m = body.match(/^(?:第\s*[一二三四五六七八九十\d]+\s*(?:部分|大题|卷)|[一二三四五六七八九十]+\s*[、.．:：])\s*(.+)$/);
    let hasMarker = false;
    if (m) { hasMarker = true; body = m[1].trim(); }
    let core = body.replace(/[（(].*$/, '').replace(/[：:].*$/, '').trim();
    const compact = core.replace(/[\s：:、.．]/g, '');
    const known = ['选择题', '单项选择题', '单选题', '多项选择题', '多选题', '不定项选择题', '不定项选择', '判断题', '对错题', '是非题', '填空题', '解答题', '简答题', '计算题', '论述题', '分析题', '综合题', '主观题', '大题', '证明题', '问答题'];
    if (!hasMarker && known.indexOf(compact) < 0) return '';
    const t = normType(compact.replace(/选择题$/, function (w) { return w; }));
    if (t) return t;
    if (/多项选择|多选|不定项/.test(compact)) return 'multiple';
    if (/单项选择|单选/.test(compact)) return 'single';
    if (/选择题/.test(compact)) return 'single';
    if (/判断|对错|是非/.test(compact)) return 'judge';
    if (/填空/.test(compact)) return 'fill';
    if (/简答|解答|计算|论述|分析|综合|主观|大题|证明|问答/.test(compact)) return 'essay';
    return '';
  }
  function chapterHeadingOfLine(line) {
    const s = nfkc(line).trim();
    if (!s || s.length > 80) return null;
    const m = s.match(/^第\s*([0-9]+|[零〇一二两三四五六七八九十百]+)\s*章(?:\s*[：:、.．\-—]\s*(.*))?$/);
    if (!m) return null;
    const n = /^\d+$/.test(m[1]) ? parseInt(m[1], 10) : cnToNum(m[1]);
    if (!(n > 0)) return null;
    const title = (m[2] || '').trim();
    return { id: '第' + n + '章', label: '第' + n + '章' + (title ? ' ' + title : '') };
  }

  function parseQuestionPlainSheet(text) {
    const lines = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
    const blocks = [];
    const warnings = [];
    let bankName = '';
    let sectionType = '';
    let chapter = '';
    let chapterLabel = '';
    let cur = null;
    function startBlock(typeHint) {
      cur = {
        typeHint: typeHint || sectionType || '',
        num: null,
        chapter: chapter,
        chapterModule: chapterLabel,
        stemLines: [],
        options: {},
        optionOrder: [],
        answerRaw: '',
        explanation: '',
        module: '',
        source: '',
        phase: 'stem'
      };
      blocks.push(cur);
      return cur;
    }
    function numberedStart(line) {
      let m = line.match(/^第\s*(\d+)\s*题\s*[.．、:：\)）]?\s*(.*)$/);
      if (m) return { num: parseInt(m[1], 10), rest: m[2].trim() };
      m = line.match(/^(\d+)\s*(?:[\.．](?!\d)|[、\)）])\s*(\S.*)$/);
      if (m) return { num: parseInt(m[1], 10), rest: m[2].trim() };
      return null;
    }
    function pushStem(block, line) {
      if (!block.stemLines.length || block.stemLines.every(function (l) { return l === ''; })) {
        const ns = numberedStart(line);
        if (ns) {
          if (!block.num) block.num = ns.num;
          if (!block.source) block.source = '第' + ns.num + '题';
          line = ns.rest;
        }
      }
      block.stemLines.push(line);
    }
    for (let li = 0; li < lines.length; li++) {
      let line = lines[li].trim();
      if (!line) {
        if (cur && cur.phase === 'stem' && cur.stemLines.length && cur.stemLines[cur.stemLines.length - 1] !== '') cur.stemLines.push('');
        continue;
      }
      if (/^[-=—–_*]{3,}$/.test(line)) { cur = null; continue; }
      const ch = chapterHeadingOfLine(line);
      if (ch) { cur = null; chapter = ch.id; chapterLabel = ch.label; sectionType = ''; continue; }
      if (!cur && !blocks.length) {
        const bm = line.match(/^(?:题库名称|题库名|题库|名称|title)\s*[:：]\s*(.+)$/i);
        if (bm) { bankName = bm[1].trim(); continue; }
        // 跳过 PDF 首页标题 / 练习册名等非题目文字
        if (!numberedStart(line) && !/^[\[【]/.test(line) && /(?:练习题|习题集|试题库|同步练习|参考答案)/.test(line)) continue;
      }
      const sec = sectionTypeOfLine(line);
      if (sec) { sectionType = sec; cur = null; continue; }
      let m = line.match(/^[\[【]\s*(单选题?|多选题?|不定项选择题?|判断题?|对错题|是非题|填空题?|大题|解答题|简答题|计算题|论述题|分析题|综合题|主观题|问答题|证明题|single(?:\s*choice)?|multiple(?:\s*choice)?|multi|judge|true\s*\/\s*false|fill(?:\s*in\s*the\s*blank)?|blank|essay|subjective|short\s*answer|long\s*answer|calculation)\s*[\]】]\s*(.*)$/i);
      if (m) {
        const t = normType(m[1]) || sectionType;
        if (t) sectionType = t;
        cur = startBlock(t);
        const rest = m[2].trim();
        if (rest) {
          const mm = rest.match(/^(模块|章节|分类|知识点|module)\s*[:：]\s*(.+)$/i);
          if (mm) cur.module = mm[2].trim(); else pushStem(cur, rest);
        }
        continue;
      }
      const ns = numberedStart(line);
      if (ns) {
        if (cur && cur.stemLines.some(function (l) { return l.trim() !== ''; })) cur = null;
        if (!cur) cur = startBlock('');
        cur.num = ns.num;
        cur.source = '第' + ns.num + '题';
        line = ns.rest;
        if (!line) continue;
      }
      if (!cur) cur = startBlock('');
      let pm = line.match(/^(模块|章节|分类|知识点|module)\s*[:：]\s*(.+)$/i);
      if (pm) { cur.module = pm[2].trim(); continue; }
      pm = line.match(/^(来源|source)\s*[:：]\s*(.+)$/i);
      if (pm) { cur.source = pm[2].trim(); continue; }
      pm = line.match(/^(题型|类型|题目类型|type)\s*[:：]\s*(.+)$/i);
      if (pm) { const tt = normType(pm[2]); if (tt) cur.typeHint = tt; continue; }
      pm = line.match(/^(答案|正确答案|参考答案|answer)\s*[:：]\s*(.*)$/i);
      if (pm) { cur.answerRaw = pm[2].trim(); cur.phase = 'answer'; continue; }
      if (cur.answerRaw || cur.phase === 'explanation') {
        const em = line.match(/^(解析|分析|说明|explanation)\s*[:：]\s*(.*)$/i);
        if (em) {
          cur.explanation = (cur.explanation ? cur.explanation + '\n' : '') + (em[2] || '').trim();
          cur.phase = 'explanation';
          continue;
        }
      }
      const om = line.match(/^([A-Ha-h])\s*[\.．、:：\)）]\s*(.+)$/s);
      if (om && cur && !cur.answerRaw && cur.typeHint !== 'fill' && cur.typeHint !== 'essay' && (cur.phase === 'stem' || cur.phase === 'options') && (cur.phase === 'options' || cur.stemLines.some(function (l) { return l.trim() !== ''; }))) {
        const key = om[1].toUpperCase();
        if (cur.optionOrder.indexOf(key) < 0) cur.optionOrder.push(key);
        cur.options[key] = om[2].trim();
        cur.phase = 'options';
        continue;
      }
      if (cur.phase === 'explanation') {
        cur.explanation += (cur.explanation ? '\n' : '') + line;
      } else if (cur.phase === 'answer' || cur.answerRaw) {
        if (cur.typeHint === 'fill' || cur.typeHint === 'essay') {
          cur.answerRaw = cur.answerRaw ? cur.answerRaw + '\n' + line : line;
          cur.phase = 'answer';
        } else {
          cur.explanation += (cur.explanation ? '\n' : '') + line;
          cur.phase = 'explanation';
        }
      } else if (cur.phase === 'options' && cur.optionOrder.length) {
        const last = cur.optionOrder[cur.optionOrder.length - 1];
        cur.options[last] = (cur.options[last] ? cur.options[last] + '\n' : '') + line;
      } else {
        cur.stemLines.push(line);
      }
    }
    const rawQuestions = [];
    blocks.forEach(function (b) {
      const stem = b.stemLines.join('\n').trim();
      const optMap = {};
      b.optionOrder.forEach(function (k) { optMap[k] = b.options[k]; });
      if (!stem && !b.optionOrder.length) return;
      let qType = b.typeHint;
      if (!qType && !b.optionOrder.length && !/_{2,}|＿{2,}/.test(stem)) qType = 'essay';
      const raw = {
        type: qType,
        module: b.module || b.chapterModule || '',
        source: b.source,
        stem: stem,
        answer: b.answerRaw.trim(),
        explanation: b.explanation.trim()
      };
      if (b.num != null) raw._no = b.num;
      if (b.chapter) raw._chapter = b.chapter;
      if (b.optionOrder.length) raw._optMap = optMap;
      rawQuestions.push(raw);
    });
    return { ok: true, rawQuestions: rawQuestions, name: bankName, description: '', format: 'text', warnings: warnings };
  }

  function parseQuestionSheet(text, filename) {
    const src = String(text == null ? '' : text).replace(/^\uFEFF/, '');
    if (!src.trim()) return { ok: false, error: '题目内容为空，请先选择或粘贴题目部分。' };
    const fmt = detectFormat(src, filename);
    let parsed;
    if (fmt === 'json') parsed = parseJsonBank(src);
    else if (fmt === 'csv') parsed = parseCsvBank(src, { allowNoAnswer: true });
    else parsed = parseQuestionPlainSheet(src);
    if (!parsed || !parsed.ok) return parsed || { ok: false, error: '题目部分解析失败。' };
    const rawQuestions = parsed.rawQuestions || [];
    if (!rawQuestions.length) return { ok: false, error: '题目部分没有解析到任何题目，请检查格式与编号。' };
    rawQuestions.forEach(function (raw, i) {
      if (!raw || typeof raw !== 'object') return;
      let explicit = null;
      if (raw._no != null && raw._no !== '') explicit = extractNo(raw._no);
      if (explicit == null) {
        const cands = [raw.no, raw.number, raw.num, raw['序号'], raw['题号'], raw['编号'], raw.source];
        for (let k = 0; k < cands.length && explicit == null; k++) explicit = extractNo(cands[k]);
      }
      raw._no = explicit != null ? explicit : (i + 1);
      raw._order = i + 1;
    });
    let name = parsed.name || '';
    if (!name && filename) name = bankNameFromFile(filename);
    if (!name) name = '导入题库';
    return {
      ok: true,
      format: parsed.format,
      name: name,
      description: parsed.description || '',
      rawQuestions: rawQuestions,
      warnings: (parsed.warnings || []).slice()
    };
  }

  function stripAnswerPrefix(s) {
    return String(s == null ? '' : s).replace(/^(?:答案|正确答案|参考答案|answer|key)\s*[:：]\s*/i, '').trim();
  }

  function parseCsvAnswerSheet(text) {
    const delim = detectDelimiter(text);
    const rows = parseCSVRows(text, delim);
    if (rows.length < 2) return { ok: false, error: '答案 CSV 内容太少：至少需要一行表头和一行答案。' };
    const header = rows[0];
    let noCol = -1, ansCol = -1, expCol = -1, typeCol = -1, modCol = -1;
    header.forEach(function (h, ci) {
      const nk = normKey(h);
      const hi = headerInfo(h);
      if (noCol < 0 && (['题号', '编号', '序号', 'no', 'number', 'num', 'id', 'index'].indexOf(nk) >= 0 || (hi && hi.field === 'source'))) noCol = ci;
      if (ansCol < 0 && (['答案', '正确答案', '参考答案', 'answer', 'answers', 'key', 'correct', 'correctanswer'].indexOf(nk) >= 0 || (hi && hi.field === 'answer'))) ansCol = ci;
      if (expCol < 0 && (['解析', '答案解析', '说明', '评分要点', 'explanation', 'analysis', 'explain'].indexOf(nk) >= 0 || (hi && hi.field === 'explanation'))) expCol = ci;
      if (typeCol < 0 && (['题型', '类型', 'type'].indexOf(nk) >= 0 || (hi && hi.field === 'type'))) typeCol = ci;
      if (modCol < 0 && (['模块', '章节', '分类', 'module'].indexOf(nk) >= 0 || (hi && hi.field === 'module'))) modCol = ci;
    });
    if (ansCol < 0) return { ok: false, error: '答案 CSV 的表头需要包含「答案」列，例如：题号,答案,解析。' };
    const entries = [];
    let anyNumbered = false;
    for (let r = 1; r < rows.length; r++) {
      const cells = rows[r];
      if (!cells.some(function (c) { return String(c).trim() !== ''; })) continue;
      const ans = cells[ansCol] !== undefined ? String(cells[ansCol]).trim() : '';
      if (!ans) continue;
      let no = null;
      if (noCol >= 0 && cells[noCol] !== undefined) no = extractNo(cells[noCol]);
      if (no != null) anyNumbered = true;
      entries.push({
        no: no,
        answerRaw: ans,
        explanation: expCol >= 0 && cells[expCol] !== undefined ? String(cells[expCol]).trim() : '',
        typeHint: typeCol >= 0 ? normType(cells[typeCol]) : '',
        module: modCol >= 0 && cells[modCol] !== undefined ? String(cells[modCol]).trim() : '',
        numbered: no != null
      });
    }
    if (!entries.length) return { ok: false, error: '答案 CSV 中没有有效的答案行。' };
    return { ok: true, format: 'csv', entries: entries, numbered: anyNumbered, warnings: [] };
  }

  function parseAnswerJsonSheet(text) {
    let data;
    try { data = JSON.parse(text.replace(/^\uFEFF/, '')); }
    catch (e) { return { ok: false, error: '答案 JSON 解析失败：' + (e && e.message ? e.message : '格式有误') + '。' }; }
    let rawItems = null, rawMap = null;
    if (Array.isArray(data)) rawItems = data;
    else if (data && typeof data === 'object') {
      const map = {};
      Object.keys(data).forEach(function (k) { map[normKey(k)] = data[k]; });
      let container;
      ['answers', '答案', 'answerkey', '答案表', '答案列表', 'answerlist'].some(function (k) { if (map[normKey(k)] !== undefined) { container = map[normKey(k)]; return true; } return false; });
      if (container !== undefined) {
        if (Array.isArray(container)) rawItems = container;
        else if (typeof container === 'object') rawMap = container;
        else rawItems = [{ answer: container }];
      } else if (Array.isArray(data.questions) || Array.isArray(data.items)) {
        rawItems = data.questions || data.items;
      } else if (hasAnyAnswer(fieldOf(data, 'answer'))) {
        rawItems = [data];
      } else {
        rawMap = data;
      }
    }
    const entries = [];
    function pushItem(item, fallbackNo) {
      if (item == null) return;
      if (typeof item !== 'object') {
        if (String(item).trim() !== '') entries.push({ no: fallbackNo, answerRaw: String(item).trim(), explanation: '', typeHint: '', module: '', numbered: false });
        return;
      }
      const ans = fieldOf(item, 'answer');
      if (!hasAnyAnswer(ans)) return;
      let rawNo = null;
      const noKeys = ['no', 'number', 'num', '序号', '题号', '编号', 'id', 'index'];
      for (let i = 0; i < noKeys.length && rawNo == null; i++) {
        if (item[noKeys[i]] !== undefined) rawNo = extractNo(item[noKeys[i]]);
      }
      if (rawNo == null && item.source !== undefined) rawNo = extractNo(item.source);
      let exp = str(fieldOf(item, 'explanation'));
      entries.push({
        no: rawNo,
        answerRaw: ans,
        explanation: exp,
        typeHint: normType(fieldOf(item, 'type')),
        module: str(fieldOf(item, 'module')),
        numbered: rawNo != null
      });
    }
    if (rawItems) {
      rawItems.forEach(function (item, i) { pushItem(item, null); });
    } else if (rawMap) {
      const keys = Object.keys(rawMap);
      keys.sort(function (a, b) {
        const na = extractNo(a), nb = extractNo(b);
        if (na != null && nb != null) return na - nb;
        return 0;
      });
      keys.forEach(function (k) {
        const no = extractNo(k);
        const v = rawMap[k];
        if (v && typeof v === 'object' && !Array.isArray(v)) {
          const ans = fieldOf(v, 'answer');
          if (!hasAnyAnswer(ans)) return;
          entries.push({
            no: no,
            answerRaw: ans,
            explanation: str(fieldOf(v, 'explanation')),
            typeHint: normType(fieldOf(v, 'type')),
            module: str(fieldOf(v, 'module')),
            numbered: no != null
          });
        } else if (v != null && String(v).trim() !== '') {
          entries.push({ no: no, answerRaw: Array.isArray(v) ? v : String(v).trim(), explanation: '', typeHint: '', module: '', numbered: no != null });
        }
      });
    }
    if (!entries.length) return { ok: false, error: '答案 JSON 中没有找到答案条目。支持 {"1":"B","2":"A、C"} 或 [{"题号":1,"答案":"B"}] 等写法。' };
    const anyNumbered = entries.some(function (e) { return e.numbered; });
    return { ok: true, format: 'json', entries: entries, numbered: anyNumbered, warnings: [] };
  }

  function parsePlainAnswerSheet(text) {
    const lines = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
    const entries = [];
    const warnings = [];
    let cur = null;
    let sectionType = '';
    let chapter = '';
    let chapterLabel = '';
    let lastNo = 0;
    let numberedAny = false;
    function finish() {
      if (!cur) return;
      const ansStr = cur.lines.join('\n').trim();
      const expStr = cur.explanation.trim();
      if (ansStr || expStr) {
        entries.push({
          no: cur.no,
          answerRaw: ansStr,
          explanation: expStr,
          typeHint: cur.typeHint,
          module: cur.module,
          chapter: cur.chapter,
          numbered: cur.no != null
        });
      }
      cur = null;
    }
    function startEntry(no, rest) {
      let pre = '';
      if (cur && cur.no == null) {
        pre = cur.lines.join('\n').trim();
        cur = null;
      } else {
        finish();
      }
      cur = { no: no, lines: [], explanation: '', typeHint: sectionType || '', module: chapterLabel || '', chapter: chapter, mode: 'answer' };
      if (no != null) { numberedAny = true; lastNo = no; }
      if (pre) cur.lines.push(pre);
      if (rest) consumeLine(rest);
    }
    function consumeLine(line) {
      if (!cur) startEntry(null, '');
      const sm = line.match(/^(模块|章节|分类|知识点|module)\s*[:：]\s*(.+)$/i);
      if (sm) { cur.module = sm[2].trim(); return; }
      const tm = line.match(/^(题型|类型|type)\s*[:：]\s*(.+)$/i);
      if (tm) { const tt = normType(tm[2]); if (tt) cur.typeHint = tt; return; }
      const em = line.match(/^(解析|分析|说明|评分要点|explanation|analysis)\s*[:：]\s*(.*)$/i);
      if (em) {
        cur.mode = 'explanation';
        const add = (em[2] || '').trim();
        cur.explanation = (cur.explanation ? cur.explanation + '\n' : '') + add;
        return;
      }
      if (cur.mode === 'explanation') {
        cur.explanation = (cur.explanation ? cur.explanation + '\n' : '') + line;
        return;
      }
      if (!cur.lines.length || /^(?:答案|正确答案|参考答案|answer)\s*[:：]/i.test(line)) line = stripAnswerPrefix(line);
      cur.lines.push(line);
    }
    function splitInline(line) {
      const re = /(?:^|[\s,，;；])(\d{1,3})\s*(?:[.．](?!\d)|[、:：\)）])\s*/g;
      const ms = [];
      let m;
      while ((m = re.exec(line))) ms.push({ num: parseInt(m[1], 10), tokenStart: m.index, contentStart: re.lastIndex });
      if (ms.length < 2) return null;
      // 行内题号必须是连续递增的（1. 2. 3.），避免把公式里的 “(k − 1)”“(1,1)” 误当题号拆开
      for (let i = 1; i < ms.length; i++) {
        if (ms[i].num !== ms[i - 1].num + 1) return null;
      }
      const pre = line.slice(0, ms[0].tokenStart).trim();
      if (pre && !/^(?:答案|参考答案|正确答案|answer)\s*[:：]?$/i.test(pre)) return null;
      const out = [];
      for (let i = 0; i < ms.length; i++) {
        const end = i + 1 < ms.length ? ms[i + 1].tokenStart : line.length;
        let val = line.slice(ms[i].contentStart, end).trim().replace(/[\s,，;；、]+$/, '').trim();
        if (!val) return null;
        out.push({ num: ms[i].num, answerRaw: stripAnswerPrefix(val) });
      }
      return out;
    }
    function rangeLine(line) {
      const m = line.match(/^(\d{1,3})\s*[-~—–至到]\s*(\d{1,3})\s*[题]?\s*[：:、.．]?\s*(.+)$/);
      if (!m) return null;
      const a = parseInt(m[1], 10), b = parseInt(m[2], 10);
      if (!(a > 0) || b < a || b - a > 199) return null;
      const count = b - a + 1;
      const rhs = m[3].trim();
      if (!rhs) return null;
      let tokens = rhs.split(/[\s,，;；]+/).filter(Boolean);
      if (tokens.length === 1) {
        const compact = tokens[0].replace(/[、\.]/g, '');
        if (compact.length === count && (/^[A-Ha-h]+$/.test(compact) || /^[√×对错]+$/.test(compact))) tokens = compact.split('');
      }
      if (tokens.length !== count) return null;
      const okToken = function (t) { return /^[A-Ha-h]{1,8}$/.test(t) || /^(?:正确|错误|对|错|√|×|T|F|True|False)$/i.test(t) || /^[√×对错]{1,4}$/.test(t); };
      if (!tokens.every(okToken)) return null;
      const out = [];
      for (let i = 0; i < count; i++) out.push({ num: a + i, answerRaw: tokens[i] });
      return out;
    }
    function numberedStart(line) {
      let m = line.match(/^第\s*(\d+)\s*题\s*[.．、:：\)）]?\s*(.*)$/);
      if (m) return { num: parseInt(m[1], 10), rest: m[2].trim() };
      // 全角点 / 顿号 / 冒号 / 右括号后无论是数字还是文字都当作题号分隔（全角点不表示小数点）
      m = line.match(/^(\d{1,3})\s*[．、:：\)）]\s*(.*)$/);
      if (m) return { num: parseInt(m[1], 10), rest: m[2].trim() };
      // 半角点后不是数字时正常识别为“1. ……”
      m = line.match(/^(\d{1,3})\s*\.(?!\d)\s*(.*)$/);
      if (m) return { num: parseInt(m[1], 10), rest: m[2].trim() };
      // 半角点后紧跟数字（如“18.103”）有歧义：只有题号正好是下一题时才认作新题，避免把小数当成题号
      m = line.match(/^(\d{1,3})\s*\.(\d.*)$/);
      if (m && parseInt(m[1], 10) === lastNo + 1) return { num: parseInt(m[1], 10), rest: m[2].trim() };
      return null;
    }
    for (let li = 0; li < lines.length; li++) {
      let line = lines[li].trim();
      if (!line) {
        if (cur && cur.mode !== 'explanation') cur.lines.push('');
        continue;
      }
      if (/^[-=—–_*]{3,}$/.test(line)) { finish(); continue; }
      const ch = chapterHeadingOfLine(line);
      if (ch) {
        if (cur && cur.no != null) finish();
        else cur = null;
        chapter = ch.id;
        chapterLabel = ch.label;
        sectionType = '';
        lastNo = 0;
        continue;
      }
      const sec = sectionTypeOfLine(line);
      if (sec) { finish(); sectionType = sec; continue; }
      const hm = line.match(/^[\[【]\s*(单选题?|多选题?|不定项选择题?|判断题?|对错题|是非题|填空题?|大题|解答题|简答题|计算题|论述题|分析题|综合题|主观题|问答题|证明题|single(?:\s*choice)?|multiple(?:\s*choice)?|multi|judge|fill|essay)\s*[\]】]\s*(.*)$/i);
      if (hm) {
        finish();
        const tt = normType(hm[1]);
        if (tt) sectionType = tt;
        continue;
      }
      const rg = rangeLine(line);
      if (rg) {
        finish();
        rg.forEach(function (x) {
          entries.push({ no: x.num, answerRaw: x.answerRaw, explanation: '', typeHint: sectionType || '', module: chapterLabel || '', chapter: chapter, numbered: true });
          numberedAny = true;
          lastNo = x.num;
        });
        continue;
      }
      const inl = splitInline(line);
      if (inl) {
        finish();
        inl.forEach(function (x) {
          entries.push({ no: x.num, answerRaw: x.answerRaw, explanation: '', typeHint: sectionType || '', module: chapterLabel || '', chapter: chapter, numbered: true });
          numberedAny = true;
          lastNo = x.num;
        });
        continue;
      }
      const ns = numberedStart(line);
      if (ns) {
        let treatAsContinuation = false;
        if (cur && cur.no != null && ns.num <= cur.no) {
          const curAns = cur.lines.join('\n').trim();
          const complex = cur.typeHint === 'essay' || cur.typeHint === 'fill' || cur.lines.length > 1 || curAns.length > 24;
          if (complex) treatAsContinuation = true;
        }
        if (treatAsContinuation) {
          consumeLine(line);
        } else {
          startEntry(ns.num, ns.rest);
        }
        continue;
      }
      consumeLine(line);
    }
    finish();
    if (entries.length && numberedAny) {
      return { ok: true, format: 'text', entries: entries, numbered: true, warnings: warnings };
    }
    // 没有编号时的兜底：一行一个答案，或一行用空白分隔多个答案
    const nonEmpty = lines.map(function (l) { return l.trim(); }).filter(function (l) { return l; });
    const fb = [];
    if (nonEmpty.length === 1) {
      const toks = nonEmpty[0].split(/\s+/).filter(Boolean);
      if (toks.length >= 2 && toks.every(function (t) { return /^[A-Ha-h]{1,8}$/.test(t) || /^[√×对错]+$/.test(t); })) {
        toks.forEach(function (t) { fb.push({ no: null, answerRaw: t, explanation: '', typeHint: sectionType || '', module: '', numbered: false }); });
      } else {
        fb.push({ no: null, answerRaw: stripAnswerPrefix(nonEmpty[0]), explanation: '', typeHint: sectionType || '', module: '', numbered: false });
      }
    } else if (nonEmpty.length > 1) {
      nonEmpty.forEach(function (l) {
        if (/^[-=—–_*]{3,}$/.test(l)) return;
        const em = l.match(/^(解析|分析|说明|评分要点|explanation|analysis)\s*[:：]\s*(.*)$/i);
        if (em && fb.length) {
          fb[fb.length - 1].explanation = (fb[fb.length - 1].explanation ? fb[fb.length - 1].explanation + '\n' : '') + (em[2] || '').trim();
          return;
        }
        fb.push({ no: null, answerRaw: stripAnswerPrefix(l), explanation: '', typeHint: sectionType || '', module: '', numbered: false });
      });
    }
    if (!fb.length) return { ok: false, error: '答案内容为空，请先选择或粘贴答案部分。' };
    return { ok: true, format: 'text', entries: fb, numbered: false, warnings: ['答案部分未识别到题号，已按顺序与题目一一对应。'] };
  }

  function parseAnswerSheet(text, filename) {
    const src = String(text == null ? '' : text).replace(/^\uFEFF/, '');
    if (!src.trim()) return { ok: false, error: '答案内容为空，请先选择或粘贴答案部分。' };
    const ext = String(filename || '').toLowerCase().match(/\.([a-z0-9]+)$/);
    const e = ext ? ext[1] : '';
    let parsed;
    if (e === 'json') parsed = parseAnswerJsonSheet(src);
    else if (e === 'csv' || e === 'tsv') parsed = parseCsvAnswerSheet(src);
    else if (e === 'pdf' || e === 'txt') {
      const t = src.trim();
      if ((e === 'txt' || e === 'pdf') && (t[0] === '{' || t[0] === '[')) {
        try { JSON.parse(t); parsed = parseAnswerJsonSheet(src); } catch (err) { parsed = parsePlainAnswerSheet(src); }
      } else if (e === 'txt' && /(?:^|\n)\s*[^\n]*[,，\t;；][^\n]*\n/.test(t) && /答案|answer/i.test(t.split(/\r?\n/)[0] || '')) {
        parsed = parseCsvAnswerSheet(src);
      } else {
        parsed = parsePlainAnswerSheet(src);
      }
    } else {
      const t = src.trim();
      if (t[0] === '{' || t[0] === '[') {
        try { JSON.parse(t); parsed = parseAnswerJsonSheet(src); } catch (err) {
          const firstLine = t.split(/\r?\n/)[0] || '';
          if (/答案|answer/i.test(firstLine) && /[,，\t;；]/.test(firstLine)) parsed = parseCsvAnswerSheet(src);
          else parsed = parsePlainAnswerSheet(src);
        }
      } else {
        const firstLine = (t.split(/\r?\n/)[0] || '').trim();
        const cells = firstLine.split(/\t|,|，|;|；/).map(function (c) { return c.trim(); });
        const looksHeader = cells.length >= 2 && cells.some(function (c) { return /^(?:答案|正确答案|参考答案|answer|answers|key)$/i.test(c); });
        parsed = looksHeader ? parseCsvAnswerSheet(src) : parsePlainAnswerSheet(src);
      }
    }
    if (parsed && parsed.ok && parsed.format === 'text' && /\.pdf$/i.test(String(filename || ''))) parsed.format = 'pdf';
    return parsed;
  }

  SC.parseSplitImport = function (questionText, questionFilename, answerText, answerFilename) {
    const qs = parseQuestionSheet(questionText, questionFilename);
    if (!qs || !qs.ok) return { ok: false, part: 'question', error: (qs && qs.error) || '题目部分解析失败。' };
    const as = parseAnswerSheet(answerText, answerFilename);
    if (!as || !as.ok) return { ok: false, part: 'answer', error: (as && as.error) || '答案部分解析失败。' };
    const rawQs = qs.rawQuestions;
    const entries = as.entries;
    const warnings = (qs.warnings || []).concat(as.warnings || []);
    const assign = new Array(rawQs.length).fill(-1);
    const used = new Array(entries.length).fill(false);
    if (as.numbered) {
      const byNo = {};
      const byChNo = {};
      const useChapters = rawQs.some(function (raw) { return !!raw._chapter; }) && entries.some(function (en) { return !!en.chapter; });
      rawQs.forEach(function (raw, i) {
        const k = String(raw._no);
        if (!byNo[k]) byNo[k] = [];
        byNo[k].push(i);
        if (raw._chapter) {
          const ck = raw._chapter + '\u0001' + k;
          if (!byChNo[ck]) byChNo[ck] = [];
          byChNo[ck].push(i);
        }
      });
      entries.forEach(function (en, ei) {
        if (en.no == null) return;
        let cands;
        if (useChapters && en.chapter) cands = byChNo[en.chapter + '\u0001' + String(en.no)];
        else cands = byNo[String(en.no)];
        if (!cands || !cands.length) return;
        let pick;
        for (let ci = 0; ci < cands.length; ci++) {
          const idx = cands[ci];
          if (assign[idx] >= 0) continue;
          if (en.typeHint && rawQs[idx].type && rawQs[idx].type !== en.typeHint) continue;
          pick = idx; break;
        }
        if (pick === undefined) {
          for (let ci = 0; ci < cands.length; ci++) {
            if (assign[cands[ci]] < 0) { pick = cands[ci]; break; }
          }
        }
        if (pick !== undefined) { assign[pick] = ei; used[ei] = true; }
      });
      // 编号答案中未写题号的零散条目，按顺序补到还没匹配的题目上
      const loose = [];
      entries.forEach(function (en, ei) { if (en.no == null && en.answerRaw !== '') loose.push(ei); });
      if (loose.length) {
        const free = [];
        rawQs.forEach(function (raw, i) { if (assign[i] < 0) free.push(i); });
        for (let i = 0; i < loose.length && i < free.length; i++) { assign[free[i]] = loose[i]; used[loose[i]] = true; }
      }
    } else {
      for (let i = 0; i < entries.length && i < rawQs.length; i++) { assign[i] = i; used[i] = true; }
    }
    const questions = [];
    let skipped = 0, missingAnswers = 0;
    rawQs.forEach(function (raw, i) {
      const ei = assign[i];
      const en = ei >= 0 ? entries[ei] : null;
      let answerRaw = null;
      if (en && hasAnyAnswer(en.answerRaw)) answerRaw = en.answerRaw;
      else if (hasAnyAnswer(raw.answer)) answerRaw = raw.answer;
      if (!hasAnyAnswer(answerRaw)) {
        missingAnswers++;
        warnings.push((raw._chapter ? raw._chapter + ' ' : '') + '第 ' + raw._no + ' 题：答案部分没有找到对应答案，已跳过');
        skipped++;
        return;
      }
      const merged = {};
      Object.keys(raw).forEach(function (k) { if (k.charAt(0) !== '_') merged[k] = raw[k]; });
      if (raw._optMap) merged._optMap = raw._optMap;
      merged.answer = answerRaw;
      if (!merged.type && en && en.typeHint) merged.type = en.typeHint;
      const qExp = str(raw.explanation);
      const aExp = en ? str(en.explanation) : '';
      if (aExp && qExp && aExp !== qExp) merged.explanation = aExp + '\n' + qExp;
      else if (aExp) merged.explanation = aExp;
      else merged.explanation = qExp;
      if (!str(raw.module) && en && en.module) merged.module = en.module;
      if (!merged.type) {
        const hasOpts = raw._optMap && Object.keys(raw._optMap).length;
        if (!hasOpts && /_{2,}|＿{2,}/.test(str(raw.stem))) merged.type = 'fill';
      }
      const prefix = (raw._chapter ? raw._chapter + ' ' : '') + '第 ' + raw._no + ' 题：';
      const q = normalizeQuestion(merged, i + 1, warnings, { prefix: prefix });
      if (q) questions.push(q);
      else { missingAnswers++; skipped++; }
    });
    let unmatchedAnswers = 0;
    entries.forEach(function (en, ei) {
      if (!used[ei]) {
        unmatchedAnswers++;
        warnings.push('答案部分' + (en.no != null ? (en.chapter ? en.chapter + ' ' : '') + '第 ' + en.no + ' 题' : '第 ' + (ei + 1) + ' 条') + '没有对应的题目，已忽略');
      }
    });
    if (!questions.length) {
      return { ok: false, part: 'merge', error: '题目与答案没有成功匹配出可用题目。' + (warnings.length ? '（' + warnings[0] + '）' : ''), warnings: warnings };
    }
    let name = qs.name || bankNameFromFile(questionFilename) || '';
    if (!name || name === '导入题库') name = bankNameFromFile(questionFilename) || '导入题库';
    return {
      ok: true,
      format: 'split',
      split: true,
      name: name,
      description: '',
      questions: questions,
      warnings: warnings,
      skipped: skipped,
      missingAnswers: missingAnswers,
      answerStats: { total: entries.length, used: entries.filter(function (x, i) { return used[i]; }).length, unmatched: unmatchedAnswers }
    };
  };

  /* ---------------- 统一入口 ---------------- */
  function detectFormat(text, filename) {
    const ext = String(filename || '').toLowerCase().match(/\.([a-z0-9]+)$/);
    const e = ext ? ext[1] : '';
    const t = text.replace(/^\uFEFF/, '').trim();
    if (e === 'json') return 'json';
    if (e === 'csv' || e === 'tsv') return 'csv';
    // PDF 已在导入前提取成文字，题目结构按“纯文本模板”规则解析
    if (e === 'pdf') return 'text';
    if (e === 'txt') {
      // txt 里如果整体是 JSON 也允许
      if (t[0] === '{' || t[0] === '[') {
        try { JSON.parse(t); return 'json'; } catch (err) { /* 按文本处理 */ }
      }
      return 'text';
    }
    if (t[0] === '{' || t[0] === '[') {
      try { JSON.parse(t); return 'json'; } catch (err) { /* 继续 */ }
    }
    const firstLine = t.split(/\r?\n/)[0] || '';
    if (/\t/.test(firstLine)) {
      const cells = firstLine.split('\t');
      if (cells.some(function (c) { const h = headerInfo(c); return h && (h.field === 'stem' || h.field === 'answer'); })) return 'csv';
    }
    if (/,|，|;|；/.test(firstLine)) {
      const cells = firstLine.split(/[,，;；]/);
      if (cells.some(function (c) { const h = headerInfo(c); return h && (h.field === 'stem' || h.field === 'answer'); })) return 'csv';
    }
    return 'text';
  }

  SC.parseImportText = function (text, filename) {
    const src = String(text == null ? '' : text).replace(/^\uFEFF/, '');
    if (!src.trim()) return { ok: false, error: '内容为空，请先选择文件、粘贴文字或填入示例模板。' };
    const fmt = detectFormat(src, filename);
    let parsed;
    if (fmt === 'json') parsed = parseJsonBank(src);
    else if (fmt === 'csv') parsed = parseCsvBank(src);
    else parsed = parsePlainBank(src);
    if (!parsed.ok) return parsed;
    if (parsed.format === 'text' && /\.pdf$/i.test(String(filename || ''))) parsed.format = 'pdf';

    const warnings = (parsed.warnings || []).slice();
    const questions = [];
    const rawQs = parsed.rawQuestions || [];
    if (!rawQs.length) return { ok: false, error: '没有解析到任何题目，请检查内容格式。' };

    rawQs.forEach(function (raw, i) {
      const rowNo = raw && raw._row ? raw._row : null;
      const prefix = (parsed.format === 'csv' && rowNo ? '第 ' + rowNo + ' 行：' : '第 ' + (i + 1) + ' 题：');
      const q = normalizeQuestion(raw, i + 1, warnings, { prefix: prefix });
      if (q) questions.push(q);
    });
    if (!questions.length) {
      return { ok: false, error: '没有成功识别出题目。' + (warnings.length ? '（' + warnings[0] + '）' : '请检查是否包含题干、选项和答案。'), warnings: warnings };
    }
    let name = parsed.name || '';
    if (!name && filename) name = String(filename).replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
    if (!name) name = '导入题库';
    return {
      ok: true,
      format: parsed.format,
      name: name,
      description: parsed.description || '',
      questions: questions,
      warnings: warnings,
      skipped: rawQs.length - questions.length
    };
  };

  SC.detectImportFormat = detectFormat;

  /* ---------------- 备份校验 ---------------- */
  SC.validateBackup = function (text) {
    let data;
    try { data = JSON.parse(String(text || '').replace(/^\uFEFF/, '')); }
    catch (e) { return { ok: false, error: '备份文件不是有效的 JSON：' + (e && e.message ? e.message : '格式有误') }; }
    if (!data || typeof data !== 'object') return { ok: false, error: '备份文件内容无效。' };
    if (data.kind !== 'backup') {
      if (data.questions || data.items) return { ok: false, error: '这是题库文件，不是备份文件。请到「题库 → 导入题库」中导入。' };
      return { ok: false, error: '这不是组卷宝导出的备份文件。' };
    }
    if (!Array.isArray(data.customBanks)) return { ok: false, error: '备份文件缺少题库数据，无法恢复。' };
    for (let i = 0; i < data.customBanks.length; i++) {
      const b = data.customBanks[i];
      if (!b || typeof b !== 'object' || !b.id || !b.name || !Array.isArray(b.questions)) {
        return { ok: false, error: '备份文件中的自定义题库数据不完整（第 ' + (i + 1) + ' 个题库）。' };
      }
    }
    return { ok: true, data: data };
  };

  /* ---------------- 导入模板 ---------------- */
  const JSON_TEMPLATE = {
    name: '示例题库 · 综合',
    description: '演示单选、多选、填空、判断、大题五种题型，可自行修改',
    questions: [
      {
        type: 'single',
        module: '质点运动学',
        stem: '一质点沿 x 轴做匀加速直线运动，初速度为 2 m/s，加速度为 3 m/s²，2 s 末的速度大小是（  ）',
        options: ['6 m/s', '8 m/s', '10 m/s', '12 m/s'],
        answer: 'B',
        explanation: '由 v = v0 + at，得 v = 2 + 3×2 = 8 m/s。',
        source: '示例-1'
      },
      {
        type: 'multiple',
        module: '牛顿运动定律',
        stem: '关于作用力与反作用力，下列说法正确的是（  ）',
        options: ['大小相等、方向相反', '作用在同一条直线上', '作用在两个不同物体上', '可以相互抵消'],
        answer: ['A', 'B', 'C'],
        explanation: '作用力与反作用力大小相等、方向相反、作用在同一条直线上，分别作用在两个物体上，不能相互抵消，也不能求合力。',
        source: '示例-2'
      },
      {
        type: 'fill',
        module: '匀变速直线运动',
        stem: '一质点做匀加速直线运动，初速度为 2 m/s，加速度为 3 m/s²，则 2 s 末的速度为____ m/s，前 2 s 内的位移为____ m。',
        answer: ['8|8.0', '10'],
        explanation: '由 v = v0 + at 得 v = 2 + 3×2 = 8 m/s；由 x = v0t + ½at² 得 x = 2×2 + ½×3×2² = 10 m。',
        source: '示例-3'
      },
      {
        type: 'judge',
        module: '摩擦力',
        stem: '摩擦力总是阻碍物体的运动。',
        answer: '错误',
        explanation: '摩擦力阻碍的是相对运动或相对运动趋势。静摩擦力有时充当动力，例如人走路时脚受到的静摩擦力。',
        source: '示例-4'
      },
      {
        type: 'essay',
        module: '自由落体运动',
        stem: '一物体从离地高 h 处由静止自由下落，忽略空气阻力，重力加速度为 g。求：\n（1）物体落到地面所用的时间；\n（2）物体落地时的速度大小。',
        answer: '（1）由 h = ½gt² 得 t = √(2h/g)。\n（2）由 v = gt 得 v = √(2gh)，方向竖直向下。',
        explanation: '评分要点：第（1）问列出 h = ½gt² 并解出 t；第（2）问可用 v = gt 或 v² = 2gh 求解，答出大小与方向。',
        source: '示例-5'
      }
    ]
  };

  function csvCell(v) {
    const s = String(v == null ? '' : v);
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  const CSV_HEADER = ['type', 'module', 'stem', 'optionA', 'optionB', 'optionC', 'optionD', 'answer', 'explanation', 'image', 'source'];
  const CSV_ROWS = [
    CSV_HEADER,
    ['single', '质点运动学', '一质点沿 x 轴做匀加速直线运动，初速度为 2 m/s，加速度为 3 m/s²，2 s 末的速度大小是（  ）', '6 m/s', '8 m/s', '10 m/s', '12 m/s', 'B', '由 v = v0 + at，得 v = 2 + 3×2 = 8 m/s。', '', '示例-1'],
    ['multiple', '牛顿运动定律', '关于作用力与反作用力，下列说法正确的是（  ）', '大小相等、方向相反', '作用在同一条直线上', '作用在两个不同物体上', '可以相互抵消', 'A、B、C', '作用力与反作用力大小相等、方向相反，分别作用在两个物体上，不能相互抵消，也不能求合力。', '', '示例-2'],
    ['fill', '匀变速直线运动', '一质点做匀加速直线运动，初速度为 2 m/s，加速度为 3 m/s²，则 2 s 末的速度为____ m/s，前 2 s 内的位移为____ m。', '', '', '', '', '8|8.0；10', '由 v = v0 + at 得 v = 2 + 3×2 = 8 m/s；由 x = v0t + ½at² 得 x = 2×2 + ½×3×2² = 10 m。', '', '示例-3'],
    ['judge', '摩擦力', '摩擦力总是阻碍物体的运动。', '', '', '', '', '错误', '摩擦力阻碍的是相对运动或相对运动趋势。静摩擦力有时充当动力，例如人走路时脚受到的静摩擦力。', '', '示例-4'],
    ['essay', '自由落体运动', '一物体从离地高 h 处由静止自由下落，忽略空气阻力，重力加速度为 g。求：\n（1）物体落到地面所用的时间；\n（2）物体落地时的速度大小。', '', '', '', '', '（1）由 h = ½gt² 得 t = √(2h/g)。\n（2）由 v = gt 得 v = √(2gh)，方向竖直向下。', '评分要点：第（1）问列出 h = ½gt² 并解出 t；第（2）问可用 v = gt 或 v² = 2gh 求解，答出大小与方向。', '', '示例-5']
  ];
  const CSV_TEMPLATE = CSV_ROWS.map(function (row) { return row.map(csvCell).join(','); }).join('\n');

  const TEXT_TEMPLATE = [
    '题库名称：示例题库 · 综合',
    '',
    '[单选]',
    '模块：质点运动学',
    '一质点沿 x 轴做匀加速直线运动，初速度为 2 m/s，加速度为 3 m/s²，2 s 末的速度大小是（  ）',
    'A. 6 m/s',
    'B. 8 m/s',
    'C. 10 m/s',
    'D. 12 m/s',
    '答案：B',
    '解析：由 v = v0 + at，得 v = 2 + 3×2 = 8 m/s。',
    '来源：示例-1',
    '',
    '---',
    '',
    '[多选]',
    '模块：牛顿运动定律',
    '关于作用力与反作用力，下列说法正确的是（  ）',
    'A. 大小相等、方向相反',
    'B. 作用在同一条直线上',
    'C. 作用在两个不同物体上',
    'D. 可以相互抵消',
    '答案：A、B、C',
    '解析：作用力与反作用力大小相等、方向相反，分别作用在两个物体上，不能相互抵消，也不能求合力。',
    '来源：示例-2',
    '',
    '---',
    '',
    '[填空]',
    '模块：匀变速直线运动',
    '一质点做匀加速直线运动，初速度为 2 m/s，加速度为 3 m/s²，则 2 s 末的速度为____ m/s，前 2 s 内的位移为____ m。',
    '答案：8|8.0；10',
    '解析：由 v = v0 + at 得 v = 2 + 3×2 = 8 m/s；由 x = v0t + ½at² 得 x = 2×2 + ½×3×2² = 10 m。',
    '来源：示例-3',
    '',
    '---',
    '',
    '[判断]',
    '模块：摩擦力',
    '摩擦力总是阻碍物体的运动。',
    '答案：错误',
    '解析：摩擦力阻碍的是相对运动或相对运动趋势。静摩擦力有时充当动力，例如人走路时脚受到的静摩擦力。',
    '来源：示例-4',
    '',
    '---',
    '',
    '[大题]',
    '模块：自由落体运动',
    '一物体从离地高 h 处由静止自由下落，忽略空气阻力，重力加速度为 g。求：',
    '（1）物体落到地面所用的时间；',
    '（2）物体落地时的速度大小。',
    '参考答案：',
    '（1）由 h = ½gt² 得 t = √(2h/g)。',
    '（2）由 v = gt 得 v = √(2gh)，方向竖直向下。',
    '解析：评分要点：第（1）问列出 h = ½gt² 并解出 t；第（2）问可用 v = gt 或 v² = 2gh 求解，答出大小与方向。',
    '来源：示例-5',
    ''
  ].join('\n');

  SC.TEMPLATES = {
    json: JSON.stringify(JSON_TEMPLATE, null, 2),
    csv: CSV_TEMPLATE,
    text: TEXT_TEMPLATE
  };

  const SPLIT_QUESTION_TEMPLATE = [
    '题库名称：示例题库 · 分卷',
    '',
    '[单选]',
    '1. 一质点沿 x 轴做匀加速直线运动，初速度为 2 m/s，加速度为 3 m/s²，2 s 末的速度大小是（  ）',
    'A. 6 m/s',
    'B. 8 m/s',
    'C. 10 m/s',
    'D. 12 m/s',
    '',
    '[多选]',
    '2. 关于作用力与反作用力，下列说法正确的是（  ）',
    'A. 大小相等、方向相反',
    'B. 作用在同一条直线上',
    'C. 作用在两个不同物体上',
    'D. 可以相互抵消',
    '',
    '[填空]',
    '3. 一质点做匀加速直线运动，初速度为 2 m/s，加速度为 3 m/s²，则 2 s 末的速度为____ m/s，前 2 s 内的位移为____ m。',
    '',
    '[判断]',
    '4. 摩擦力总是阻碍物体的运动。',
    '',
    '[大题]',
    '5. 一物体从离地高 h 处由静止自由下落，忽略空气阻力，重力加速度为 g。求：',
    '（1）物体落到地面所用的时间；',
    '（2）物体落地时的速度大小。'
  ].join('\n');

  const SPLIT_ANSWER_TEMPLATE = [
    '1. B',
    '解析：由 v = v0 + at，得 v = 2 + 3×2 = 8 m/s。',
    '',
    '2. A、B、C',
    '解析：作用力与反作用力大小相等、方向相反，分别作用在两个物体上，不能相互抵消。',
    '',
    '3. 8|8.0；10',
    '',
    '4. 错误',
    '解析：摩擦力阻碍的是相对运动或相对运动趋势，静摩擦力有时充当动力。',
    '',
    '5. （1）由 h = ½gt² 得 t = √(2h/g)。',
    '（2）由 v = gt 得 v = √(2gh)，方向竖直向下。',
    '解析：评分要点：第（1）问列出 h = ½gt² 并解出 t；第（2）问可用 v = gt 或 v² = 2gh 求解，答出大小与方向。'
  ].join('\n');

  SC.SPLIT_TEMPLATES = {
    question: SPLIT_QUESTION_TEMPLATE,
    answer: SPLIT_ANSWER_TEMPLATE
  };
})();