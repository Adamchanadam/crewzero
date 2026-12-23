// CrewZero Founder Desk：將 AI 產出嘅 Markdown 排好版顯示（標題、粗體、清單、表格、引言、分隔線、程式碼）。
// 一律用 DOM 建立、只放文字，唔用 innerHTML，AI 寫咩都唔會變成網頁程式；唔載外部程式。
// 「要確認／未確認／未答應／暫定／已答」呢類狀態字會自動變成有顏色嘅標記（標題除外），一眼睇到邊啲未定。
// 手機上（窄過 560px）表格每行變一張小卡：第一欄做標題，其餘逐行「欄名：內容」，唔使左右掃。
(function () {
  var MARK = /(要確認|未確認|未答應|創辦人已答|你已答|已答|暫定)/;
  var TONE = { '要確認': 'warn', '未確認': 'warn', '未答應': 'warn', '暫定': 'wait', '創辦人已答': 'ok', '你已答': 'ok', '已答': 'ok' };
  var CSS = [
    '.md{font:13.5px/1.7 var(--ui);color:var(--text);overflow-wrap:anywhere}',
    '.md>:first-child{margin-top:4px}',
    '.md p{margin:8px 0}',
    '.md .md-h1{font-size:17px;font-weight:700;margin:14px 0 6px;color:var(--text)}',
    '.md .md-h2{font-size:15px;font-weight:700;margin:18px 0 6px;padding-bottom:5px;border-bottom:1px solid var(--line);color:var(--amber)}',
    '.md .md-h3{font-size:14px;font-weight:700;margin:14px 0 4px;color:var(--mint)}',
    '.md .md-h4{font-size:13.5px;font-weight:700;margin:10px 0 4px;color:var(--text)}',
    '.md strong{color:#161616;font-weight:700}',
    '.md code{font:12px var(--mono);padding:1px 5px;border-radius:4px;background:rgba(64,42,24,0.06)}',
    '.md ul,.md ol{margin:6px 0;padding-left:22px}',
    '.md li{margin:4px 0}',
    '.md li::marker{color:var(--amber)}',
    '.md hr{border:0;border-top:1px solid var(--line);margin:16px 0}',
    '.md blockquote{margin:8px 0;padding:6px 12px;border-left:3px solid var(--amber);background:rgba(219,113,23,0.095);border-radius:0 6px 6px 0}',
    '.md .md-table{overflow-x:auto;margin:10px 0;border:1px solid var(--line);border-radius:8px}',
    '.md table{border-collapse:collapse;width:100%;min-width:520px;font-size:13px;line-height:1.55}',
    '.md th{background:rgba(64,42,24,0.051);color:var(--muted);font-weight:600;text-align:left;padding:8px 10px;white-space:nowrap}',
    '.md td{padding:8px 10px;border-top:1px solid var(--line);vertical-align:top}',
    '.md tbody tr:nth-child(even) td{background:rgba(64,42,24,0.019)}',
    '.md td:first-child{color:var(--text);font-weight:600;white-space:nowrap}',
    '.md .md-mark{display:inline-block;white-space:nowrap;font-size:11.5px;line-height:1.35;padding:1px 6px;border-radius:5px;margin:0 2px;font-weight:600;vertical-align:1px}',
    '.md .md-mark.warn{background:rgba(219,113,23,0.243);color:var(--amber)}',
    '.md .md-mark.wait{background:rgba(197,128,64,0.176);color:var(--wait)}',
    '.md .md-mark.ok{background:rgba(88,164,133,0.203);color:var(--mint)}',
    '.md .md-ref{font-size:.78em;color:var(--muted);font-weight:400;white-space:nowrap}',
    '@media (max-width:560px){.md table{min-width:0}.md thead{display:none}.md tr{display:block;padding:6px 0;border-top:1px solid var(--line)}.md tbody tr:first-child{border-top:0}.md td{display:block;border:0;padding:2px 12px}.md td::before{content:attr(data-label) "：";color:var(--muted);font-weight:400}.md td:first-child{white-space:normal;padding-top:4px}.md td:first-child::before{content:none}.md tbody tr:nth-child(even) td{background:none}.md tbody tr:nth-child(even){background:rgba(64,42,24,0.019)}}',
    '.md pre.md-code{font:12px/1.5 var(--mono);white-space:pre-wrap;background:rgba(64,42,24,0.165);border:1px solid var(--line);border-radius:7px;padding:10px;margin:8px 0}'
  ].join('\n');

  CSS += '\n' + [
    'details.art.md-paper{--paper:#eee5d3;--letter:#f9f5ec;--ink:#2a231d;--text:#2a231d;--muted:#5f5346;--line:rgba(60,42,25,.22);--amber:#8f4513;--mint:#2f6b4b;--wait:#6e5216;--red:#8e2f22;--stamp:#7b5d40;--blank:#f5d6b6;--paper-serif:"Noto Serif TC","Noto Serif HK","Source Han Serif TC","Songti TC",var(--ui);container:paper / inline-size;background:var(--paper);color:var(--ink);border:0;border-radius:6px;box-shadow:0 5px 20px rgba(0,0,0,.22);margin:12px 0;overflow:visible}',
    'details.art.md-paper:not([open]){max-width:56em}',
    'details.art.md-paper>summary{display:flex;align-items:center;flex-wrap:wrap;gap:8px 12px;cursor:pointer;padding:18px 22px;list-style:none;color:var(--ink)}',
    'details.art.md-paper>summary::-webkit-details-marker{display:none}',
    'details.art.md-paper .md-paper-title{font:700 22px/1.4 var(--paper-serif);color:var(--ink)}',
    'details.art.md-paper .md-paper-stamp{font:700 13px/1.3 var(--ui);color:var(--stamp);border:1px solid var(--stamp);border-radius:3px;padding:3px 7px}',
    'details.art.md-paper .md-paper-draft{border:3px double var(--stamp)}',
    'details.art.md-paper .md-paper-first{flex-basis:100%;font:13px/1.6 var(--ui);color:var(--muted)}',
    'details.art.md-paper .md-paper-must{color:var(--amber);font-weight:700}',
    'details.art.md-paper .md-paper-toggle{flex-basis:100%;font:13px/1.4 var(--ui);color:var(--muted)}',
    'details.art.md-paper:not([open]) [data-when=open],details.art.md-paper[open] [data-when=closed]{display:none}',
    'details.art.md-paper .md{padding:0 22px 22px;font:16px/1.75 var(--ui);color:var(--ink)}',
    'details.art.md-paper .md-cover{font:13px/1.75 var(--ui);color:var(--muted);margin-bottom:12px}',
    'details.art.md-paper .md-h1-note{font-size:13px;color:var(--muted)}',
    'details.art.md-paper .md .md-h2{font:700 13px/1.5 var(--ui);color:var(--muted);border:0;margin:0 0 8px;padding:0}',
    'details.art.md-paper .md .md-h3,details.art.md-paper .md .md-h4{font-size:16px;font-weight:700}',
    'details.art.md-paper .md .md-h3{font-size:19px;margin:26px 0 8px;padding-bottom:4px;border-bottom:1px solid var(--line)}',
    'details.art.md-paper .md-sec{margin:0 0 14px}',
    'details.art.md-paper .md-sec[data-kind=body]{background:var(--letter);border-radius:4px;padding:20px 26px;font:16px/1.9 var(--paper-serif);max-width:40em;min-width:0}',
    'details.art.md-paper .md-sec-head{position:sticky;top:0;background:var(--letter);display:flex;align-items:center;justify-content:space-between;gap:12px;padding:4px 0 8px;z-index:1}',
    'details.art.md-paper .md-sec-head .md-h2{margin:0}',
    'details.art.md-paper .md-copybar{display:inline-flex;align-items:center;gap:8px;font:13px/1.4 var(--ui);color:var(--muted)}',
    'details.art.md-paper .md-copy{font:13px var(--ui);color:var(--ink);background:transparent;border:1px solid var(--stamp);border-radius:4px;padding:6px 10px;cursor:pointer}',
    'details.art.md-paper .md-blank{background:var(--blank);color:var(--ink);border-radius:3px;padding:1px 2px}',
    'details.art.md-paper .md-aside{background:rgba(60,42,25,.07);padding:16px;border-radius:4px;align-self:start}',
    'details.art.md-paper .md-aside .md-sec:last-child{margin-bottom:0}',
    'details.art.md-paper .md-more{border-top:1px solid var(--line);padding:12px 0;color:var(--muted)}',
    'details.art.md-paper .md-more>summary{cursor:pointer;font:13px/1.5 var(--ui)}',
    'details.art.md-paper .md strong{color:var(--ink)}',
    'details.art.md-paper .md code,details.art.md-paper .md th{background:rgba(60,42,25,.07)}',
    'details.art.md-paper .md tbody tr:nth-child(even) td{background:rgba(60,42,25,.035)}',
    'details.art.md-paper .md .md-mark.warn{background:rgba(60,42,25,.12)}',
    'details.art.md-paper .md .md-mark.wait{background:rgba(60,42,25,.09)}',
    'details.art.md-paper .md .md-mark.ok{background:rgba(60,42,25,.08)}',
    'details.art.md-paper .md pre.md-code{background:rgba(60,42,25,.07)}',
    'details.art.md-paper :focus-visible{outline:2px solid #2a231d;outline-offset:2px}',
    '@container paper (min-width:880px){details.art.md-paper .md.md-grid{display:grid;grid-template-columns:minmax(0,calc(40em + 58px)) minmax(240px,1fr);gap:0 32px}details.art.md-paper .md-cover,details.art.md-paper .md-more{grid-column:1/-1}details.art.md-paper .md-aside{grid-column:2;grid-row:2;position:sticky;top:0}details.art.md-paper .md-sec[data-kind=body]{grid-column:1;grid-row:2}details.art.md-paper .md-grid>.md-sec:not([data-kind=body]){grid-column:1/-1}}',
    '.md-copy-temp{position:fixed;left:-9999px;top:0;opacity:0}',
    '.result>p:empty{display:none}.result h4.result-out-h,.result>.tr-sub{font-size:13px;color:var(--muted)}.result h4.result-next-h{font-size:13px;color:var(--amber)}.result ul.result-next{font-size:15px}.result ul.result-next li::marker{color:var(--amber)}',
    '#zero-delivery{margin:20px 0}#zero-delivery .zd-head{display:flex;align-items:center;min-height:88px;gap:14px}#zero-delivery .zd-head>div{display:flex;flex-direction:column;gap:4px}#zero-delivery .zd-art{width:40px;height:40px;object-fit:contain}#zero-delivery[data-kind=letter] .zd-art,#zero-delivery[data-kind=list] .zd-art,#zero-delivery[data-kind=research] .zd-art{width:88px;height:88px}#zero-delivery .zd-src{font-size:13px;color:var(--muted)}#zero-delivery #run-last-more>summary{cursor:pointer}#zero-delivery #run-last-more{margin-top:-55px}#zero-delivery #run-last-more>summary{margin-left:auto;width:max-content;max-width:55%;min-height:55px;display:flex;align-items:center}#zero-delivery #run-last-result{padding-top:10px}',
    '@media(max-width:600px){#zero-delivery .md-paper{margin-inline:-16px}details.art.md-paper>summary{padding:16px}details.art.md-paper .md-paper-title{font-size:19px}details.art.md-paper .md{padding:0 16px 16px}details.art.md-paper .md-sec[data-kind=body]{padding:16px}details.art.md-paper .md-copy{height:40px}#zero-delivery .zd-head{min-height:72px}#zero-delivery .zd-art{width:36px;height:36px}#zero-delivery[data-kind=letter] .zd-art,#zero-delivery[data-kind=list] .zd-art,#zero-delivery[data-kind=research] .zd-art{width:48px;height:72px}#zero-delivery #run-last-more{margin-top:0}#zero-delivery #run-last-more>summary{max-width:none;min-height:0}details.art.md-paper .md tbody tr:nth-child(even) td{background:none}details.art.md-paper .md tbody tr:nth-child(even){background:rgba(60,42,25,.035)}}'
  ].join('\n');

  function el(tag, cls) { var e = document.createElement(tag); if (cls) e.className = cls; return e; }
  // 今日一頁的引用編號（例如［紀4］［網12、算2］，與 run.mjs 拆編號同一寫法）排成淡色小字（2026-12-09 創辦人試用回饋一）；
  // 用 el（不加 data-paper-ui），複製全文時編號照留
  var REF = /(［[A-Za-z一-鿿]{1,2}\d{1,3}(?:[、，][A-Za-z一-鿿]{1,2}\d{1,3})*］)/;
  function refs(parent, text) {
    text.split(REF).forEach(function (part, i) {
      if (!part) return;
      if (i % 2) { var s = el('span', 'md-ref'); s.textContent = part; parent.appendChild(s); }
      else marks(parent, part);
    });
  }
  function marks(parent, text) {
    text.split(MARK).forEach(function (part, i) {
      if (!part) return;
      if (i % 2) { var s = el('span', 'md-mark ' + TONE[part]); s.textContent = part; parent.appendChild(s); }
      else parent.appendChild(document.createTextNode(part));
    });
  }
  // 行內：**粗體**、`字`；plain＝唔加狀態標記（標題用）
  function inline(parent, text, plain) {
    var put = plain ? function (p, s) { p.appendChild(document.createTextNode(s)); } : refs;
    var re = /\*\*([^*]+)\*\*|`([^`]+)`/g, last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) put(parent, text.slice(last, m.index));
      var x = el(m[1] != null ? 'strong' : 'code');
      if (m[1] != null) put(x, m[1]); else x.textContent = m[2];
      parent.appendChild(x);
      last = re.lastIndex;
    }
    if (last < text.length) put(parent, text.slice(last));
    return parent;
  }
  function cells(line) { return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(function (c) { return c.trim(); }); }
  function isSep(line) { return /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line || ''); }
  var LIST = /^\s*([-*]|\d+[.)])\s+(.*)$/;

  function render(src) {
    var root = el('div', 'md'), lines = String(src || '').replace(/\r/g, '').split('\n'), i = 0, para = null, m;
    while (i < lines.length) {
      var t = lines[i].trim();
      if (!t) { para = null; i++; continue; }
      if (/^```/.test(t)) {
        para = null; var buf = []; i++;
        while (i < lines.length && !/^```/.test(lines[i].trim())) buf.push(lines[i++]);
        var pre = el('pre', 'md-code'); pre.textContent = buf.join('\n'); root.appendChild(pre); i++; continue;
      }
      if ((m = /^(#{1,4})\s+(.*)$/.exec(t))) { para = null; root.appendChild(inline(el('h' + (m[1].length + 2), 'md-h' + m[1].length), m[2], true)); i++; continue; }
      if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)) { para = null; root.appendChild(el('hr')); i++; continue; }
      if (t.charAt(0) === '|' && isSep(lines[i + 1])) {
        para = null;
        var wrap = el('div', 'md-table'), table = el('table'), head = el('tr'), body = el('tbody'), labels = cells(t);
        labels.forEach(function (c) { head.appendChild(inline(el('th'), c, true)); });
        var thead = el('thead'); thead.appendChild(head); table.appendChild(thead);
        i += 2;
        while (i < lines.length && lines[i].trim().charAt(0) === '|') {
          var tr = el('tr'); cells(lines[i]).forEach(function (c, k) { var td = inline(el('td'), c); td.setAttribute('data-label', (labels[k] || '').replace(/\*\*/g, '')); tr.appendChild(td); }); body.appendChild(tr); i++;
        }
        table.appendChild(body); wrap.appendChild(table); root.appendChild(wrap); continue;
      }
      if ((m = LIST.exec(t))) {
        para = null;
        var ordered = /\d/.test(m[1]), list = el(ordered ? 'ol' : 'ul');
        while (i < lines.length && (m = LIST.exec(lines[i])) && /\d/.test(m[1]) === ordered) { list.appendChild(inline(el('li'), m[2])); i++; }
        root.appendChild(list); continue;
      }
      if (t.charAt(0) === '>') { para = null; root.appendChild(inline(el('blockquote'), t.replace(/^>\s?/, ''))); i++; continue; }
      if (!para) { para = el('p'); root.appendChild(para); } else para.appendChild(el('br'));
      inline(para, t); i++;
    }
    return root;
  }

  var MEM = Object.create(null);
  function names() { return typeof window !== 'undefined' ? window.SOS_NAMES : globalThis.SOS_NAMES; }
  function remember(d, key, value) {
    d.open = key && key in MEM ? MEM[key] : !!value;
    if (key) d.addEventListener('toggle', function () { MEM[key] = d.open; });
  }
  function nows(s) { return String(s || '').replace(/\s+/g, ''); }
  var PACK_MARKER = '要點及事實：成品請用你慣用的 AI 工具做（未發送）。';
  function markerLine(src) {
    var re = /[^\r\n]*(?:\r?\n|$)/g, m;
    while ((m = re.exec(src))) { if (!m[0]) break; if (m[0].trim() === PACK_MARKER) return { start: m.index, end: re.lastIndex }; }
    return null;
  }
  render.packText = function (src) {
    src = String(src || ''); var marker = markerLine(src);
    return marker ? src.slice(marker.end).replace(/^(?:[^\S\r\n]*\r?\n)*/, '').replace(/^[^\S\r\n]+$/, '') : '';
  };
  render.REF = REF;
  render.paperType = function (t) {
    return /信件|查詢信|邀請信|信函|信草稿|書信|電郵/.test(t) ? 'letter' : /清單|核對表|檢查表/.test(t) ? 'list' : /研究|分析|比較|調查|報告/.test(t) ? 'research' : /單張|文案|帖文|簡介|文字稿|講稿/.test(t) ? 'copy' : /計劃|流程|方案|時間表/.test(t) ? 'plan' : 'doc';
  };
  render.sectionKind = function (s) {
    return /正文|信件內容|訊息內容|全文|講稿/.test(s) ? 'body' : /填寫|發出前|寄出前|要你確認|請你確認|待你/.test(s) ? 'fill' : /用途|目的|背景/.test(s) ? 'purpose' : /依據|來源|參考資料/.test(s) ? 'basis' : /發出後|跟進/.test(s) ? 'after' : 'other';
  };
  render.tally = function (md) {
    var body = md.querySelector('section.md-sec[data-kind="body"]'), blanks = [], confirms = [];
    if (body) body.querySelectorAll('mark.md-blank').forEach(function (n) { blanks.push({ kind: 'blank', node: n, text: n.textContent, source: null }); });
    md.querySelectorAll('section.md-sec[data-kind="fill"] .md-mark.warn').forEach(function (n) { confirms.push({ kind: 'confirm', node: n, text: n.textContent, source: null }); });
    function textOnly(n) { if (n.nodeType === 3) return n.nodeValue; if (n.nodeType !== 1 || n.hasAttribute('data-paper-ui') || body && n.matches('h4.md-h2')) return ''; return Array.prototype.map.call(n.childNodes, textOnly).join(''); }
    var chars = nows(textOnly(body || md)).length;
    return { blanks: blanks, confirms: confirms, chars: chars, hasBody: !!body };
  };
  render.firstLine = function (t, type) {
    var N = names(), must = t.blanks.length ? N.t('paperFill', { n: t.blanks.length }) : '';
    if (t.confirms.length) must += must ? N.t('paperConfirmAlso', { n: t.confirms.length }) : N.t('paperConfirmFirst', { n: t.confirms.length });
    if (must && type === 'letter') must += N.ui.paperSendSelf;
    return { must: must || N.ui.paperNothing, time: N.t('paperMinutes', { m: Math.max(1, Math.ceil(t.chars / 400 + t.blanks.length * 0.5)) }) };
  };
  function hasClass(n, c) { return n.nodeType === 1 && (' ' + (n.getAttribute('class') || '') + ' ').indexOf(' ' + c + ' ') >= 0; }
  function findNode(node, pred) {
    if (pred(node)) return node;
    for (var i = 0; i < (node.childNodes || []).length; i++) { var found = findNode(node.childNodes[i], pred); if (found) return found; }
    return null;
  }
  function source(art) {
    var md = findNode(art, function (n) { return hasClass(n, 'md'); }) || art;
    var body = findNode(md, function (n) { return hasClass(n, 'md-sec') && n.getAttribute('data-kind') === 'body'; });
    return { node: body || md, full: !body };
  }
  function inlineText(n) {
    var s = '';
    Array.prototype.forEach.call(n.childNodes || [], function (c) {
      if (c.nodeType === 3) s += c.nodeValue;
      else if (c.nodeType === 1 && c.tagName === 'BR') s += '\n';
      else if (c.nodeType === 1 && c.tagName !== 'BUTTON' && !c.hasAttribute('data-paper-ui')) s += inlineText(c);
    }); return s;
  }
  function blocks(node, full, out) {
    Array.prototype.forEach.call(node.childNodes || [], function (c) {
      if (c.nodeType === 3) { var t = c.nodeValue.trim(); if (t) out.push(t); return; }
      if (c.nodeType !== 1 || c.tagName === 'SUMMARY' || c.tagName === 'BUTTON' || c.hasAttribute('data-paper-ui') || hasClass(c, 'md-sec-head') || hasClass(c, 'md-copybar')) return;
      var tag = c.tagName, s;
      if (/^H[1-6]$/.test(tag)) { if (full && (s = inlineText(c).trim())) out.push(s); return; }
      if (tag === 'P' || tag === 'BLOCKQUOTE') { if ((s = inlineText(c).trim())) out.push(s); return; }
      if (tag === 'OL' || tag === 'UL') {
        var lines = [], i = 0, start = tag === 'OL' && +c.getAttribute('start') || 1;
        Array.prototype.forEach.call(c.childNodes, function (li) { if (li.nodeType === 1 && li.tagName === 'LI') { lines.push((tag === 'OL' ? (start + i) + '. ' : '・') + inlineText(li).trim()); i++; } });
        if (lines.length) out.push(lines.join('\n')); return;
      }
      if (tag === 'PRE') { out.push(inlineText(c).replace(/\s+$/, '')); return; }
      if (tag === 'HR') return;
      if (tag === 'TABLE') {
        var rows = [];
        (function walk(n) { Array.prototype.forEach.call(n.childNodes || [], function (r) { if (r.nodeType !== 1) return; if (r.tagName === 'TR') { var cells = []; Array.prototype.forEach.call(r.childNodes, function (td) { if (td.nodeType === 1 && /^T[HD]$/.test(td.tagName)) cells.push(inlineText(td).trim()); }); rows.push(cells.join('\t')); } else walk(r); }); })(c);
        if (rows.length) out.push(rows.join('\n')); return;
      }
      blocks(c, full, out);
    }); return out;
  }
  render.copyText = function (art) { var s = source(art); return blocks(s.node, s.full, []).join('\n\n'); };
  function newText(tag, cls, text) { var n = el(tag, cls); n.textContent = text; n.setAttribute('data-paper-ui', ''); return n; }
  function copy(art, note, pack, md, customText) {
    var N = names(), text = customText != null ? customText : pack || render.copyText(art), src = source(art).node;
    function ok() { note.textContent = N.t('paperCopied', { n: nows(text).length }); }
    function bad() { try { if (customText != null) { var old = note.parentNode.querySelector('.md-copy-fallback'); if (old) old.remove(); var field = el('textarea', 'md-copy-fallback'); field.value = text; field.setAttribute('readonly', ''); field.setAttribute('aria-label', N.ui.paperCopyAll); note.parentNode.appendChild(field); field.select(); } else { var r = document.createRange(); if (pack) { var marker = Array.prototype.find.call(md.children, function (n) { return n.tagName === 'P' && n.textContent.trim().indexOf(PACK_MARKER) >= 0; }); if (marker && marker.nextSibling) { r.setStartBefore(marker.nextSibling); r.setEndAfter(md.lastChild); } } else r.selectNodeContents(src); var s = window.getSelection(); s.removeAllRanges(); s.addRange(r); } } catch (e) {} note.textContent = pack ? N.ui.paperCopyPackFail : N.ui.paperCopyFail; }
    function legacy() { var ta = el('textarea', 'md-copy-temp'), done = false; ta.value = text; ta.setAttribute('readonly', ''); document.body.appendChild(ta); try { ta.select(); done = document.execCommand('copy'); } catch (e) {} ta.remove(); return done; }
    if (window.isSecureContext && navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, function () { if (legacy()) ok(); else bad(); });
    else if (legacy()) ok(); else bad();
  }
  function arrange(md, title, art, key, text) {
    var N = names(), h1 = md.querySelector(':scope > .md-h1');
    if (h1 && title && nows(h1.textContent).indexOf(nows(title)) === 0) h1.classList.add('md-h1-note');
    var pack = render.packText(text);
    if (pack) {
      var packBar = el('span', 'md-copybar'), packBtn = newText('button', 'md-copy', N.ui.paperCopyPack), packNote = newText('span', 'md-copy-note', '');
      packBtn.type = 'button'; packNote.setAttribute('aria-live', 'polite'); packBtn.addEventListener('click', function () { copy(art, packNote, pack, md); }); packBar.append(packBtn, packNote); md.insertBefore(packBar, md.firstChild); return;
    }
    var nodes = Array.prototype.slice.call(md.childNodes), headings = nodes.filter(function (n) { return n.nodeType === 1 && n.matches('h4.md-h2'); });
    var recognized = headings.some(function (n) { return /^(body|fill)$/.test(render.sectionKind(n.textContent)); });
    var cover = el('div', 'md-cover'), secs = [], cur = null, body = null;
    if (recognized) {
      nodes.forEach(function (n) { if (n.nodeType === 1 && n.matches('h4.md-h2')) { cur = el('section', 'md-sec'); cur.setAttribute('data-kind', render.sectionKind(n.textContent)); if (cur.getAttribute('data-kind') === 'body') { if (body) cur.setAttribute('data-kind', 'other'); else body = cur; } secs.push(cur); } (cur || cover).appendChild(n); });
    }
    if (body) {
      var walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT), list = [], t;
      while ((t = walker.nextNode())) if (t.nodeValue.indexOf('【') >= 0 && !(t.parentElement && t.parentElement.closest('h4.md-h2'))) list.push(t);
      list.forEach(function (tn) { var parts = tn.nodeValue.split(/(【[^】]*】)/); if (parts.length < 2) return; var frag = document.createDocumentFragment(); parts.forEach(function (p, i) { if (!p) return; if (i % 2) { var mark = el('mark', 'md-blank'); mark.textContent = p; frag.appendChild(mark); } else frag.appendChild(document.createTextNode(p)); }); tn.parentNode.replaceChild(frag, tn); });
    }
    var bar = el('span', 'md-copybar'), btn = newText('button', 'md-copy', body ? N.ui.paperCopyBody : N.ui.paperCopyAll), note = newText('span', 'md-copy-note', '');
    btn.type = 'button'; note.setAttribute('aria-live', 'polite'); btn.addEventListener('click', function () { copy(art, note); }); bar.append(btn, note);
    if (!recognized) { md.insertBefore(bar, md.firstChild); return; }
    if (body) { var head = el('div', 'md-sec-head'), heading = body.querySelector(':scope > h4.md-h2'); if (heading) head.appendChild(heading); head.appendChild(bar); body.insertBefore(head, body.firstChild); }
    var fills = secs.filter(function (s) { return s.getAttribute('data-kind') === 'fill'; }), aside = null;
    if (fills.length) { aside = el('div', 'md-aside'); fills.forEach(function (s) { aside.appendChild(s); }); }
    var folded = secs.filter(function (s) { return /^(purpose|basis|after)$/.test(s.getAttribute('data-kind')); });
    var other = secs.filter(function (s) { return s !== body && s.getAttribute('data-kind') !== 'fill' && folded.indexOf(s) < 0; }), more = null;
    if (folded.length) { more = el('details', 'md-more'); var label = folded.map(function (s) { return s.querySelector('h4.md-h2').textContent.replace(/（[^）]*）|\([^)]*\)/g, '').trim(); }).join('・'); more.appendChild(newText('summary', '', N.t('paperMore', { n: folded.length, s: label }))); folded.forEach(function (s) { more.appendChild(s); }); remember(more, key ? key + '|more' : '', false); }
    md.replaceChildren.apply(md, [cover.childNodes.length ? cover : null, body ? null : bar, aside, body].concat(other, [more]).filter(Boolean));
    if (body && fills.length) md.classList.add('md-grid');
  }
  render.paper = function (opts) {
    opts = opts || {}; var N = names(), type = render.paperType(opts.title || ''), art = el('details', 'art md-paper'); art.setAttribute('data-type', type);
    var summary = el('summary'), labels = { letter: N.ui.paperTypeLetter, list: N.ui.paperTypeList, research: N.ui.paperTypeResearch, copy: N.ui.paperTypeCopy, plan: N.ui.paperTypePlan, doc: N.ui.paperTypeDoc };
    summary.appendChild(newText('span', 'md-paper-stamp', labels[type])); var title = el('span', 'md-paper-title'); title.textContent = opts.title || ''; summary.appendChild(title);
    if (opts.draft) summary.appendChild(newText('span', 'md-paper-stamp md-paper-draft', N.ui.paperDraft));
    var md, key = opts.key || '', tally, pack = '', marker;
    if (opts.custom) {
      md = el('div', 'md'); var bar = el('span', 'md-copybar'), btn = newText('button', 'md-copy', N.ui.paperCopyAll), note = newText('span', 'md-copy-note', '');
      btn.type = 'button'; note.setAttribute('aria-live', 'polite'); btn.addEventListener('click', function () { copy(art, note, '', md, opts.custom.copyText); });
      bar.append(btn, note); md.append(bar, opts.custom.body); art.append(summary, md);
      tally = { blanks: [], confirms: [], chars: Number(opts.custom.chars) || nows(String(opts.custom.copyText || '')).length };
    } else {
      md = render(opts.text); art.append(summary, md); arrange(md, opts.title, art, key, opts.text);
      tally = render.tally(md); pack = render.packText(opts.text); marker = pack && markerLine(String(opts.text));
    }
    if (marker) tally.chars = nows(String(opts.text).slice(0, marker.start).replace(/^# [^\r\n]*(?:\r?\n|$)/, '')).length;
    var line = render.firstLine(tally, type), first = el('span', 'md-paper-first');
    first.append(newText('span', 'md-paper-must', line.must), newText('span', 'md-paper-time', line.time)); summary.appendChild(first);
    if (pack && Array.isArray(opts.packMissing) && opts.packMissing.length) summary.appendChild(newText('span', 'md-paper-first', N.t('paperPackMissing', { s: opts.packMissing.join('、') })));
    var toggle = el('span', 'md-paper-toggle'), closed = newText('span', '', N.ui.paperOpen), open = newText('span', '', N.ui.paperClose); closed.setAttribute('data-when', 'closed'); open.setAttribute('data-when', 'open'); toggle.append(closed, open); summary.appendChild(toggle);
    remember(art, key, opts.open); return art;
  };

  if (typeof document !== 'undefined') { var style = document.createElement('style'); style.textContent = CSS; (document.head || document.documentElement).appendChild(style); }
  if (typeof window !== 'undefined') window.SOS_MD = render;
  if (typeof module === 'object' && module.exports) module.exports = render;
})();
