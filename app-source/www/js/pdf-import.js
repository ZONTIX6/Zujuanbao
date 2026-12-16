/* ============================================================
   组卷宝 · PDF 题库文字提取
   依赖本地 vendor/pdfjs/pdf.min.js（PDF.js 3.11.174，离线打包）。
   只负责把文字型 PDF 提取成可读文本行；题目结构化仍交给 parsers.js
   的纯文本模板解析器（parsePlainBank），因此 PDF 的排版建议与
   TXT 模板一致，识别最稳。
   ============================================================ */
(function () {
  'use strict';
  const SC = (window.SC = window.SC || {});

  let workerConfigured = false;
  let vendorBaseCache = null;
  // 从本脚本的 <script src> 推算 vendor/pdfjs 的绝对地址，确保放在任意页面路径下都能找到 worker / cmaps
  function getVendorBase() {
    if (vendorBaseCache) return vendorBaseCache;
    let base = 'vendor/pdfjs/';
    try {
      const ss = document.getElementsByTagName('script');
      for (let i = 0; i < ss.length; i++) {
        const src = ss[i].src || '';
        const idx = src.indexOf('js/pdf-import.js');
        if (idx >= 0) { base = src.slice(0, idx) + 'vendor/pdfjs/'; break; }
      }
    } catch (e) { /* ignore */ }
    vendorBaseCache = base;
    return base;
  }

  function setupPdfJs() {
    const lib = window.pdfjsLib;
    if (!lib) return null;
    if (!workerConfigured) {
      try {
        lib.GlobalWorkerOptions.workerSrc = getVendorBase() + 'pdf.worker.min.js';
      } catch (e) { /* ignore */ }
      workerConfigured = true;
    }
    return lib;
  }

  function isCjk(ch) {
    if (!ch) return false;
    const c = ch.charCodeAt(0);
    return (c >= 0x4e00 && c <= 0x9fff) || (c >= 0x3400 && c <= 0x4dbf) ||
      (c >= 0xf900 && c <= 0xfaff) || (c >= 0x3040 && c <= 0x30ff);
  }

  function cleanPdfLine(raw) {
    let s = String(raw == null ? '' : raw);
    if (!s) return '';
    s = s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
      .replace(/\u00a0/g, ' ')
      .replace(/[\u200b-\u200d\ufeff]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!s) return '';
    // 去掉中文字符之间被 PDF 拆出来的多余空格（保留中英文/数字之间的空格）
    for (let pass = 0; pass < 3; pass++) {
      const prev = s;
      s = s.replace(/([\u4e00-\u9fff\u3400-\u4dbf])\s+(?=[\u4e00-\u9fff\u3400-\u4dbf])/g, '$1');
      s = s.replace(/([\u4e00-\u9fff\u3400-\u4dbf])\s+([，。；：、？！（）【】《》〈〉“”‘’·—…])/g, '$1$2');
      s = s.replace(/([，。；：、？！（）【】《》〈〉“”‘’·—…])\s+(?=[\u4e00-\u9fff\u3400-\u4dbf])/g, '$1');
      if (s === prev) break;
    }
    return s.trim();
  }

  function looksLikePageNoise(s) {
    return /^(?:第\s*\d+\s*页(?:\s*[\/／]?\s*共\s*\d+\s*页)?|\d+\s*[\/／]\s*\d+|page\s+\d+(?:\s+of\s+\d+)?)$/i.test(s);
  }

  /**
   * 把 PDF.js 一页的 textContent.items 还原成按阅读顺序排列的文本行。
   * 思路：按基线 y 把文本块聚类成行（容忍上下标的小幅偏移），行内按 x 排序；
   * 根据相邻文本块间距决定是否补空格。
   */
  function buildLinesFromItems(items) {
    const entries = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it || typeof it.str !== 'string') continue;
      if (it.str === '') continue;
      const tr = it.transform || [1, 0, 0, 1, 0, 0];
      const h = Math.max(Math.abs(tr[3] || 0), it.height || 0, 1);
      entries.push({
        str: it.str,
        x: tr[4] || 0,
        y: tr[5] || 0,
        w: it.width || 0,
        h: h
      });
    }
    if (!entries.length) return [];

    entries.sort(function (a, b) {
      if (Math.abs(a.y - b.y) > 0.6) return b.y - a.y;
      return a.x - b.x;
    });

    const clusters = [];
    for (let i = 0; i < entries.length; i++) {
      const it = entries[i];
      let target = null;
      for (let k = clusters.length - 1; k >= Math.max(0, clusters.length - 3); k--) {
        const c = clusters[k];
        const tol = Math.max(2.4, Math.min(c.h, it.h) * 0.62);
        if (Math.abs(c.y - it.y) <= tol) { target = c; break; }
      }
      if (!target) {
        target = { y: it.y, h: it.h, items: [] };
        clusters.push(target);
      } else if (it.h > target.h) {
        target.h = it.h;
      }
      target.items.push(it);
    }

    const lines = [];
    for (let ci = 0; ci < clusters.length; ci++) {
      const cl = clusters[ci];
      cl.items.sort(function (a, b) { return a.x - b.x; });
      let line = '';
      let prev = null;
      for (let j = 0; j < cl.items.length; j++) {
        const it = cl.items[j];
        if (prev) {
          const gap = it.x - (prev.x + prev.w);
          const ref = Math.min(prev.h || 10, it.h || 10);
          const threshold = Math.max(1.1, ref * 0.16);
          const startsWithSpace = /^\s/.test(it.str);
          const endsWithSpace = /\s$/.test(line);
          if (prev.w > 0 && gap > threshold && !startsWithSpace && !endsWithSpace) {
            line += ' ';
          }
        }
        line += it.str;
        prev = it;
      }
      const cleaned = cleanPdfLine(line);
      if (!cleaned) continue;

      // 同一视觉行里并排出现的选项（如 “A. 6 m/s    B. 8 m/s”）拆成多行，交给模板解析器
      if (/^[A-Ha-h]\s*[\.．、:：\)）]/.test(cleaned)) {
        const parts = cleaned.split(/\s+(?=[A-Ha-h]\s*[\.．、:：\)）])/);
        for (let pi = 0; pi < parts.length; pi++) {
          const p = parts[pi].trim();
          if (p) lines.push(p);
        }
      } else {
        lines.push(cleaned);
      }
    }
    return lines;
  }

  function normalizePdfPlainText(lines) {
    // 合并跨行断开的题头/字段标签（PDF 抽取时偶尔把 "[单选]" 拆行，或把“答案：”单独成行）
    const out = [];
    for (let i = 0; i < lines.length; i++) {
      let line = lines[i];
      if (looksLikePageNoise(line)) continue;
      // 丢弃常见浏览器打印页眉页脚：日期时间 / URL 独占一行
      if (/^(?:\d{4}[\/\-年]\d{1,2}[\/\-月]\d{1,2}日?.*|https?:\/\/\S+|\S+\.html?)$/i.test(line) && line.length <= 80) {
        // 仅当整行明显不是题目/选项/答案时过滤
        if (!/[：:]/.test(line) && !/^[\[【]/.test(line)) continue;
      }
      out.push(line);
    }
    return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  function friendlyPdfError(e) {
    const name = (e && (e.name || e.code)) || '';
    const msg = String((e && e.message) || '');
    if (/Password/i.test(name) || /password/i.test(msg)) {
      return '这份 PDF 设置了打开密码，请先解除密码后再导入。';
    }
    if (/InvalidPDF/i.test(name) || /Invalid PDF/i.test(msg)) {
      return 'PDF 文件已损坏或格式不受支持，请重新导出后再试。';
    }
    if (/worker/i.test(msg) || /Worker/i.test(name)) {
      return 'PDF 解析组件初始化失败，请退出应用重新打开后再试。';
    }
    return 'PDF 读取失败：' + (msg || name || '未知错误');
  }

  /**
   * 从 PDF 字节中提取纯文字。
   * @param {Uint8Array|ArrayBuffer} data
   * @returns {Promise<{ok:boolean,text?:string,pages?:number,error?:string}>}
   */
  SC.extractPdfText = async function (data) {
    const lib = setupPdfJs();
    if (!lib || typeof lib.getDocument !== 'function') {
      return { ok: false, error: 'PDF 解析组件未加载，请重新打开组卷宝后再试。' };
    }
    let bytes;
    try {
      bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
    } catch (e) {
      return { ok: false, error: 'PDF 文件读取失败。' };
    }
    if (!bytes || bytes.length < 8) return { ok: false, error: 'PDF 文件内容为空或损坏。' };
    let head = '';
    for (let i = 0; i < Math.min(bytes.length, 1024); i++) head += String.fromCharCode(bytes[i]);
    if (head.indexOf('%PDF-') < 0) {
      return { ok: false, error: '这不是有效的 PDF 文件（缺少 %PDF 文件头）。' };
    }
    if (bytes.length > 8 * 1024 * 1024) {
      return { ok: false, error: 'PDF 文件超过 8 MB，请拆分后再导入。' };
    }

    let doc = null;
    try {
      const task = lib.getDocument({
        data: bytes,
        cMapUrl: getVendorBase() + 'cmaps/',
        cMapPacked: true,
        standardFontDataUrl: getVendorBase() + 'standard_fonts/',
        useSystemFonts: true,
        disableFontFace: true,
        isEvalSupported: false,
        verbosity: 0
      });
      doc = await task.promise;
      const pageCount = doc.numPages || 0;
      if (!pageCount) return { ok: false, error: '这份 PDF 没有页面内容。' };
      if (pageCount > 120) {
        try { doc.destroy(); } catch (e) { /* ignore */ }
        return { ok: false, error: 'PDF 超过 120 页，无法一次导入。请按章节拆分后再试。' };
      }
      const allLines = [];
      for (let p = 1; p <= pageCount; p++) {
        const page = await doc.getPage(p);
        const tc = await page.getTextContent({ normalizeWhitespace: false, disableCombineTextItems: false });
        const lines = buildLinesFromItems(tc.items || []);
        if (p > 1 && lines.length && allLines.length && allLines[allLines.length - 1] !== '') allLines.push('');
        for (let i = 0; i < lines.length; i++) allLines.push(lines[i]);
        try { page.cleanup(); } catch (e) { /* ignore */ }
      }
      const text = normalizePdfPlainText(allLines);
      const compact = text.replace(/\s+/g, '');
      if (compact.length < 2) {
        return {
          ok: false,
          error: '未从这份 PDF 中提取到文字（可能是扫描图片或纯图片排版）。请用 OCR 转成文字后粘贴导入，或改用 JSON / CSV / TXT 模板。'
        };
      }
      return { ok: true, text: text, pages: pageCount };
    } catch (e) {
      return { ok: false, error: friendlyPdfError(e) };
    } finally {
      if (doc) { try { doc.destroy(); } catch (e) { /* ignore */ } }
    }
  };

  /** base64 → Uint8Array（供 Android 原生桥传递 PDF 字节） */
  SC.base64ToBytes = function (b64) {
    const bin = atob(String(b64 || '').replace(/\s+/g, ''));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  };
})();