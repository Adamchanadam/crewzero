// 今日一頁「手作任務簡報」排版（2026-12-09 J2 乙段頁面改版；計劃 evidence/J2/每日工作-乙段/頁面改版-手作簡報-計劃.md；介面表「今日一頁全文（手作任務簡報）」一列）。
// 輸入：伺服器 /api/run 帶出的 run.dailyPage（run.mjs dailyPageItem 照同一份資料寫的 01-daily-page.json）。全部文字照抄，只以 textContent 放入，不用 innerHTML。
// 不用網址錨點、不用元素 id（頁面以網址轉頁，同頁可有多份同一成果）；字體只用品牌字型（介面表 H64），不用毛筆書法類字體（創辦人 2026-12-09），不載網上字體。
(function () {
  var CSS = [
    '.dp-root{--dp-hand:Inter,"Segoe UI","Microsoft JhengHei",sans-serif;--dp-ink:#2b241d;--dp-muted:#6d5f50;--dp-rust:#b4552a;--dp-mint:#2f6b4b;--dp-paper:#f3ead8;--dp-paper2:#faf5ea;--dp-line:rgba(60,42,25,.18);',
    ' background:radial-gradient(900px 420px at 80% -10%,rgba(227,135,74,.20),transparent 60%),#161a26;border-radius:16px;padding:40px 28px 30px;color:var(--dp-ink);font:15px/1.85 var(--ui);overflow-wrap:anywhere}',
    '.dp-root *{box-sizing:border-box}',
    '.dp-hand,.dp-root h1,.dp-root h2,.dp-root h3,.dp-root h4,.dp-bench>summary{font-family:var(--dp-hand);font-weight:700}',
    '.dp-hero{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,.85fr);gap:26px;margin:0 0 34px;align-items:stretch}',
    '.dp-hero-wrap{position:relative}',
    '.dp-tape{position:absolute;top:-18px;left:38%;width:240px;transform:rotate(-3deg);z-index:2;pointer-events:none}',
    '.dp-paper{position:relative;height:100%;background:var(--dp-paper);padding:40px 32px 34px;border-radius:4px;box-shadow:0 18px 40px rgba(0,0,0,.35);',
    ' -webkit-mask:linear-gradient(#000,#000) top/100% calc(100% - 10px) no-repeat,radial-gradient(10px 8px at 50% 0,#000 98%,transparent) bottom/18px 10px repeat-x;mask:linear-gradient(#000,#000) top/100% calc(100% - 10px) no-repeat,radial-gradient(10px 8px at 50% 0,#000 98%,transparent) bottom/18px 10px repeat-x}',
    '.dp-stamps{display:flex;flex-wrap:wrap;gap:10px;margin-bottom:12px}',
    '.dp-stamp{font:600 13px/1 var(--dp-hand);color:var(--dp-rust);border:2px solid var(--dp-rust);border-radius:6px;padding:6px 10px;transform:rotate(-2deg);background:rgba(180,85,42,.04)}',
    '.dp-stamp.dp-soft{color:var(--dp-mint);border-color:var(--dp-mint);transform:rotate(1.5deg)}',
    '.dp-kicker{font:600 13px/1.4 var(--dp-hand);color:var(--dp-muted);letter-spacing:.1em}',
    '.dp-root h1{font-size:30px;line-height:1.45;margin:6px 0 16px}',
    '.dp-hl{background:linear-gradient(transparent 62%,rgba(244,227,161,.95) 62%,rgba(244,227,161,.95) 92%,transparent 92%);padding:0 2px}',
    '.dp-cal{display:flex;gap:16px;align-items:flex-start}',
    '.dp-stub{width:112px;flex:none;background:var(--dp-paper2);border-radius:6px;text-align:center;overflow:hidden;box-shadow:0 2px 0 rgba(60,42,25,.12)}',
    '.dp-stub b{display:block;background:var(--dp-rust);color:#fff;font:700 12px/1 var(--ui);padding:7px 0;letter-spacing:.1em}',
    '.dp-stub span{display:block;font:700 44px/1 var(--dp-hand);padding:10px 0 2px}.dp-stub small{display:block;font:13px/1.4 var(--ui);color:var(--dp-muted);padding:0 4px 10px}',
    '.dp-meta{font-size:14.5px;line-height:1.75}.dp-meta .dp-hand{font-size:17px}',
    '.dp-over{display:inline-block;background:#fbe1d5;color:#8e2f22;border-radius:999px;padding:3px 10px;font-size:13px;margin-top:8px}',
    '.dp-scene{border-radius:16px;overflow:hidden;position:relative;margin:0;min-height:260px;background:#0d0f16;box-shadow:0 18px 40px rgba(0,0,0,.45)}',
    '.dp-scene img{width:100%;height:100%;object-fit:cover;display:block}',
    '.dp-scene figcaption{position:absolute;left:16px;bottom:12px;color:#f5e8d6;font:600 16px/1.4 var(--dp-hand);text-shadow:0 2px 8px rgba(0,0,0,.6)}',
    '.dp-problem{background:#fbe1d5;color:#8e2f22;border-left:4px solid #b4382a;border-radius:4px;padding:8px 12px;margin:0 0 14px}',
    '.dp-notes{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:22px;margin:0 0 44px}',
    '.dp-note{position:relative;padding:22px 20px 18px;border-radius:3px;box-shadow:0 10px 24px rgba(0,0,0,.35);background:#f4e3a1;transform:rotate(-1.1deg)}',
    '.dp-note:nth-child(2){background:#d7ecdf;transform:rotate(.8deg)}.dp-note:nth-child(3){background:#f5cfb4;transform:rotate(-.4deg)}',
    '.dp-note h2{display:flex;align-items:center;gap:10px;font-size:20px;line-height:1.3;margin:0 0 8px}',
    '.dp-note h2 img{width:52px;height:52px;flex:none;border-radius:50%;object-fit:cover;box-shadow:0 0 0 3px rgba(255,255,255,.6)}',
    '.dp-note p{margin:6px 0}.dp-src{display:block;margin-top:8px;font-size:12px;color:var(--dp-muted)}',
    '.dp-pin{position:absolute;top:-9px;left:50%;width:18px;height:18px;margin-left:-9px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#ffb48a,#b4552a 60%,#7a3417);box-shadow:0 3px 4px rgba(0,0,0,.35)}',
    '.dp-chapter{display:grid;grid-template-columns:190px minmax(0,1fr);gap:26px;margin:0 0 38px}',
    '.dp-polaroid{position:relative;margin:0;align-self:start;background:#fbf7ef;padding:10px 10px 12px;border-radius:3px;box-shadow:0 12px 26px rgba(0,0,0,.4);transform:rotate(-2.5deg)}',
    '.dp-chapter:nth-of-type(odd) .dp-polaroid{transform:rotate(2deg)}',
    '.dp-polaroid>img:not(.dp-clip){width:100%;aspect-ratio:1;object-fit:cover;display:block}',
    '.dp-polaroid figcaption{font:700 18px/1.3 var(--dp-hand);text-align:center;margin-top:8px}',
    '.dp-clip{position:absolute;top:-38px;right:16px;width:34px;transform:rotate(10deg);z-index:2;pointer-events:none}',
    '.dp-sub{color:#d9cbb6;font-size:13.5px;line-height:1.6;margin:14px 4px 0}',
    '.dp-sheet{min-width:0;background:var(--dp-paper2);border-radius:4px;padding:28px 30px 20px;box-shadow:0 18px 40px rgba(0,0,0,.35);background-image:linear-gradient(90deg,transparent 46px,rgba(227,135,74,.28) 46px,rgba(227,135,74,.28) 48px,transparent 48px)}',
    '.dp-section+.dp-section{margin-top:24px;padding-top:20px;border-top:1px dashed var(--dp-line)}',
    '.dp-section h3{display:flex;align-items:center;gap:12px;font-size:23px;line-height:1.3;margin:0 0 8px}',
    '.dp-num{display:inline-grid;place-items:center;width:34px;height:34px;flex:none;border:2px solid var(--dp-rust);color:var(--dp-rust);border-radius:52% 48% 55% 45%/48% 55% 45% 52%;font-size:17px;background:rgba(255,255,255,.5)}',
    '.dp-section>p{margin:8px 0 8px 46px}',
    '.dp-step{position:relative;margin:10px 0 10px 46px;background:#fff;border-radius:8px;padding:12px 14px 12px 50px;box-shadow:0 1px 0 var(--dp-line),0 6px 14px rgba(60,42,25,.08)}',
    '.dp-step::before{content:"";position:absolute;left:15px;top:15px;width:20px;height:20px;border:2px solid var(--dp-ink);border-radius:46% 54% 50% 50%/52% 48% 52% 48%}',
    '.dp-step p{margin:4px 0 0}.dp-step .dp-hand{font-size:17px;margin-right:8px}',
    '.dp-who{display:inline-block;font:700 12px/1.2 var(--ui);padding:4px 8px;border-radius:5px;background:var(--dp-rust);color:#fff}.dp-who.dp-zero{background:#9fd6bd;color:#1e4734}',
    '.dp-card{position:relative;margin:6px 0 14px 46px;background:#fff;border-radius:6px;padding:14px 18px;box-shadow:0 6px 14px rgba(60,42,25,.1);background-image:repeating-linear-gradient(transparent 0 31px,rgba(80,120,170,.16) 31px 32px);background-position:0 46px}',
    '.dp-card h4{margin:0 92px 6px 0;font-size:15.5px;line-height:1.5;color:var(--dp-mint)}.dp-card p{margin:4px 0;font-size:14.5px}',
    '.dp-card>img{position:absolute;right:-18px;top:-26px;width:100px;transform:rotate(14deg);opacity:.92;pointer-events:none}',
    '.dp-peb{display:inline-block;margin:0 2px;padding:0 7px;border:0;border-radius:9px 11px 10px 8px;font:500 11px/1.7 var(--ui);color:#6b4b2e;vertical-align:1px;cursor:pointer;background:linear-gradient(160deg,#efdcc0,#dcc29f);box-shadow:inset 0 -1px 0 rgba(0,0,0,.12),inset 0 1px 0 rgba(255,255,255,.6),0 1px 1px rgba(60,42,25,.2)}',
    '.dp-peb:hover,.dp-peb:focus-visible{background:linear-gradient(160deg,#f6c9a6,#e3874a);color:#fff}',
    '.dp-workbench{display:grid;grid-template-columns:190px minmax(0,1fr);gap:26px;align-items:start;margin-top:46px}',
    '.dp-workbench>img{width:100%;border-radius:12px}',
    '.dp-bench{min-width:0;background:rgba(250,245,234,.06);border:1px solid rgba(250,245,234,.16);border-radius:12px;color:#e9dcc8}',
    '.dp-bench>summary{cursor:pointer;padding:16px 20px;font-size:18px;line-height:1.4}',
    '.dp-bench>summary small{display:block;font:13px/1.5 var(--ui);color:#bfae97}',
    '.dp-table-wrap{overflow-x:auto;background:var(--dp-paper2);color:var(--dp-ink);margin:0 12px 12px;padding:14px 18px;border-radius:8px}',
    '.dp-table-wrap h4{font-size:18px;margin:12px 0 4px}.dp-table-wrap h5{font:700 14px/1.4 var(--ui);margin:10px 0 4px;color:var(--dp-muted)}',
    '.dp-table{border-collapse:collapse;width:100%;min-width:440px;font-size:13.5px}.dp-table td{border-top:1px solid var(--dp-line);padding:7px 8px;vertical-align:top}',
    '.dp-table td:first-child{font-weight:700;white-space:nowrap;color:#6b4b2e}.dp-table td:last-child{color:var(--dp-muted);font-size:12px;width:24%}',
    '.dp-table tr.dp-active td{background:#fff1c7}',
    '.dp-root img{max-width:100%}.dp-root p,.dp-root h1,.dp-table td{white-space:pre-line}',
    '@media(max-width:600px){.dp-root{padding:30px 12px 20px;border-radius:12px}.dp-hero,.dp-notes,.dp-chapter,.dp-workbench{grid-template-columns:minmax(0,1fr)}.dp-paper{padding:34px 18px 28px}.dp-tape{width:180px;left:30%}.dp-root h1{font-size:25px}.dp-polaroid{width:170px;margin:0 auto}.dp-sub{text-align:center}.dp-sheet{padding:22px 16px;background-image:none}.dp-section>p,.dp-step,.dp-card{margin-left:0}.dp-workbench>img{max-width:200px;margin:0 auto}.dp-scene{max-height:300px}}'
  ].join('\n');
  if (typeof document !== 'undefined') { var style = document.createElement('style'); style.textContent = CSS; (document.head || document.documentElement).appendChild(style); }
  var REF = /［([A-Za-z一-鿿]{1,2}\d{1,3}(?:[、，][A-Za-z一-鿿]{1,2}\d{1,3})*)］/g;
  var WEEK = ['日', '一', '二', '三', '四', '五', '六'];
  // 「約幾分鐘」只計 Zero 判斷部分（不計頁底今日資料）
  function chars(dp) { var s = ''; ((dp && dp.parts) || []).forEach(function (p) { ((p && p.items) || []).forEach(function (x) { s += (x && x.text) || ''; }); }); ((dp && dp.other) || []).forEach(function (x) { s += (x && x.text) || ''; }); return s.replace(/\s/g, '').length; }
  // 段首（或段內）「第N步（誰）：」「第N步，」「第N步：」都分卡；沒有（誰）的不出誰做標籤
  var STEP_AT = /第([一二三四五六七八九十0-9]{1,3})步(?:（([^（）\n]{1,40})）)?[：，:]/g;
  function splitSteps(text) { var out = [], m, last = null; STEP_AT.lastIndex = 0; while ((m = STEP_AT.exec(text))) { if (last) last.rest = text.slice(last.end, m.index); else if (m.index > 0) return [{ n: '', who: '', rest: text }]; last = { n: m[1], who: m[2] || '', end: STEP_AT.lastIndex }; out.push(last); } if (last) last.rest = text.slice(last.end); return out.length ? out.map(function (x) { return { n: x.n, who: x.who, rest: x.rest }; }) : [{ n: '', who: '', rest: text }]; }
  function dayLabel(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); if (!m) return ''; var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])); return Number(m[2]) + ' 月 ' + Number(m[3]) + ' 日（星期' + WEEK[d.getUTCDay()] + '）'; }
  function render(dp, opts) {
    dp = dp || {}; var doc = opts.doc, data = Array.isArray(dp.data) ? dp.data : [], known = Object.create(null), rows = Object.create(null), bench = null;
    data.forEach(function (r) { if (r && r.id) known[r.id] = true; });
    function el(tag, cls, text) { var n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = String(text); return n; }
    function add(parent, child) { parent.appendChild(child); return child; }
    function txt(parent, s) { if (s) parent.appendChild(doc.createTextNode(s)); }
    function img(name, cls) { var n = el('img', cls); n.setAttribute('src', '/assets/' + name + '.webp'); n.setAttribute('alt', ''); return n; }
    // 文字照抄；［編號］在今日資料有的變小圓石鍵（不帶括號），沒有的照原字
    function rich(parent, text) {
      text = String(text == null ? '' : text); REF.lastIndex = 0; var last = 0, m;
      while ((m = REF.exec(text))) {
        var idsIn = m[1].split(/[、，]/), seps = m[1].match(/[、，]/g) || [];
        if (!idsIn.some(function (id) { return known[id]; })) continue;
        txt(parent, text.slice(last, m.index));
        idsIn.forEach(function (id, k) {
          if (known[id]) { var b = el('button', 'dp-peb', id); b.setAttribute('type', 'button'); b.setAttribute('data-ref', id); b.setAttribute('title', '看今日資料 ' + id + ' 的原文'); b.onclick = function () { jump(id); }; add(parent, b); }
          else txt(parent, '［' + id + '］');
          if (k < seps.length && !(known[id] && known[idsIn[k + 1]])) txt(parent, seps[k]);
        });
        last = REF.lastIndex;
      }
      txt(parent, text.slice(last)); return parent;
    }
    function jump(id) { var row = rows[id]; if (!row || !bench) return; bench.open = true; if (row.scrollIntoView) row.scrollIntoView({ behavior: 'smooth', block: 'center' }); row.className = 'dp-active'; setTimeout(function () { if (row.className === 'dp-active') row.className = ''; }, 2000); }
    var root = el('div', 'dp-root');
    // ①頁頭
    var hero = add(root, el('section', 'dp-hero')), wrap = add(hero, el('div', 'dp-hero-wrap'));
    add(wrap, img('crew-prop-washi-tape', 'dp-tape'));
    var paper = add(wrap, el('div', 'dp-paper')), stamps = add(paper, el('div', 'dp-stamps'));
    if (dayLabel(dp.today)) add(stamps, el('span', 'dp-stamp', dayLabel(dp.today)));
    (dp.notices || []).forEach(function (s) { if (s) add(stamps, el('span', 'dp-stamp dp-soft', String(s).replace(/。$/, ''))); });
    add(paper, el('div', 'dp-kicker', '今日一件事'));
    // 頁頂寫完整的下一個對外動作（action 欄）；舊資料沒有才用截短的 title
    rich(add(add(paper, el('h1')), el('span', 'dp-hl')), String(dp.action || dp.title || '').replace(/。$/, ''));
    var calc = Array.isArray(dp.calc) ? dp.calc : [], ms = null, over = null;
    // 程式計算列三種寫法（daily-packet.mjs relative）：「尚餘 N 日」「已過 N 日」「就是今日」
    calc.forEach(function (x) { var t = String((x && x.text) || ''), a = /^里程碑目標日期[^；]*；今日[^，]*，(?:(尚餘|已過)\s*(\d+)\s*日|(就是今日))/.exec(t), b = /^下一個對外動作的日期[^；]*；今日[^，]*，已過\s*(\d+)\s*日/.exec(t); if (a && !ms) ms = a[3] ? ['', '就是今日', '0'] : a; if (b && !over) over = b; });
    var standing = Array.isArray(dp.standing) ? dp.standing : [], hm = ((dp.highlights || {}).milestone) || [];
    var msRow = standing.filter(function (x) { return /^所屬里程碑：/.test(String(x && x.text)); })[0], msName = msRow ? String(msRow.text).replace(/^所屬里程碑：(?:第\s*\d+\s*個里程碑：)?/, '').replace(/（下一個對外動作屬於這個里程碑）$/, '') : '';
    if (ms || msName || hm.length || over) {
      var cal = add(paper, el('div', 'dp-cal'));
      if (ms) { var stub = add(cal, el('div', 'dp-stub')); add(stub, el('b', '', '里程碑')); add(stub, el('span', '', ms[2])); add(stub, el('small', '', (ms[1] === '就是今日' ? '今日到期' : ms[1] === '已過' ? '日前已過期' : '日後到期') + (dayLabel(dp.today) ? '（按 ' + dayLabel(dp.today).replace(/（.*$/, '') + ' 計）' : ''))); }
      var meta = add(cal, el('div', 'dp-meta'));
      if (msName) add(meta, el('div', 'dp-hand', msName));
      hm.forEach(function (x) { rich(add(meta, el('div')), String((x && x.text) || '')); });
      if (over) add(meta, el('span', 'dp-over', '● 下一個對外動作的日期已過 ' + over[1] + ' 日'));
    }
    var scene = add(hero, el('figure', 'dp-scene')); add(scene, img('crew-scene-goal', '')); add(scene, el('figcaption', '', 'Zero 小隊為你排好今日的路線'));
    (dp.problems || []).forEach(function (p) { rich(add(root, el('p', 'dp-problem')), '程式核對到：' + p); });
    // ②三張便條
    var hl = dp.highlights || {}, notes = add(root, el('section', 'dp-notes'));
    function note(title, face, values, src) { var n = add(notes, el('div', 'dp-note')); add(n, el('span', 'dp-pin')); var h = add(n, el('h2')); add(h, img(face, '')); txt(h, title); values.forEach(function (v) { rich(add(n, el('p')), v || '（Zero 沒有寫這一部分。）'); }); add(n, el('span', 'dp-src', src)); }
    note('今日做甚麼', 'crew-daily-avatar-todo', [hl.todo], '照抄第 2 部分「建議」第一段');
    note('怎樣算好', 'crew-daily-avatar-goodif', [hl.goodIf], '照抄第 6 部分「怎樣判斷結果」第一段');
    if (hm.length) note('里程碑怎樣才算做到', 'crew-daily-avatar-milestone', hm.map(function (x) { return '［' + x.id + '］' + x.text; }), '紀錄內原定');
    // ③四章
    var parts = Array.isArray(dp.parts) ? dp.parts : [];
    var chapters = [['先看清', 'crew-daily-ch-look', '放大鏡隊員：今日最要緊甚麼、最大的未知', [1]], ['Zero 建議', 'crew-daily-ch-advise', 'Zero：建議做甚麼、代價，以及另一條路', [2, 3, 4]], ['今日去做', 'crew-daily-ch-do', '拿梯的隊員：一步一步，每步寫明由誰做', [5]], ['之後', 'crew-daily-ch-next', '拿地圖的隊員：怎樣判斷結果，之後怎樣走', [6, 7]]];
    chapters.forEach(function (ch) {
      var c = add(root, el('section', 'dp-chapter')), side = add(c, el('div')), fig = add(side, el('figure', 'dp-polaroid'));
      add(fig, img('crew-prop-paperclip', 'dp-clip')); add(fig, img(ch[1], '')); add(fig, el('figcaption', '', ch[0])); add(side, el('p', 'dp-sub', ch[2]));
      var sheet = add(c, el('div', 'dp-sheet'));
      ch[3].forEach(function (num) {
        var p = parts.filter(function (x) { return x && Number(x.n) === num; })[0] || { n: num, name: '', items: [] }, items = Array.isArray(p.items) ? p.items : [];
        var sec = add(sheet, el('div', 'dp-section')), h = add(sec, el('h3')); add(h, el('span', 'dp-num', num)); txt(h, String(p.name || ''));
        if (num === 7 && standing.length) { var card = add(sec, el('div', 'dp-card')); add(card, img('crew-prop-stamp', '')); add(card, el('h4', '', dp.standingNote || '')); standing.forEach(function (x) { rich(add(card, el('p')), '［' + (x.id || '') + '］' + (x.text || '') + (x.label ? '（' + x.label + '）' : '')); }); }
        if (!items.length) add(sec, el('p', '', '（Zero 沒有寫這一部分。）'));
        items.forEach(function (x) {
          x = x || {};
          // 一段內寫了幾步（「…。第二步（誰）：…」）亦逐步成卡；各卡字句照抄，拼回等於原段
          var sts = num === 5 ? splitSteps(String(x.text || '')) : [];
          if (sts.length && sts[0].n) sts.forEach(function (st) { var s = add(sec, el('div', 'dp-step')); add(s, el('span', 'dp-hand', '第' + st.n + '步')); if (st.who) add(s, el('span', 'dp-who' + (/Zero/.test(st.who) ? ' dp-zero' : ''), st.who)); rich(add(s, el('p')), st.rest); });
          else rich(add(sec, el('p')), x.text);
        });
        // 乙段單元 5：Zero 另交的提議由程式照印在「建議」各段之後（字句照結構檔 proposal.line，與頁面全文同一句）
        if (num === 2 && dp.proposal && dp.proposal.line) { var pc = add(sec, el('div', 'dp-card dp-proposal')); add(pc, img('crew-prop-stamp', '')); add(pc, el('h4', '', '程式照印的提議')); add(pc, el('p', '', String(dp.proposal.line).replace(/^程式照印：/, ''))); }
      });
      if (ch[0] === '之後' && (dp.other || []).length) { var o = add(sheet, el('div', 'dp-section')); add(o, el('h3', '', '其他')); dp.other.forEach(function (x) { rich(add(o, el('p')), (x.part ? '（' + x.part + '）' : '') + (x.text || '')); }); }
    });
    // ⑤工作枱
    var work = add(root, el('section', 'dp-workbench')); add(work, img('crew-daily-workbench', ''));
    bench = add(work, el('details', 'dp-bench')); var sm = add(bench, el('summary', '', '打開 Zero 的工作枱：今日資料'));
    add(sm, el('small', '', data.length + ' 列，程式照你的紀錄、方法卡及研究印出；按上面的小圓石編號會跳到該列原文'));
    var inside = add(bench, el('div', 'dp-table-wrap')), prevSec, prevSub, table = null;
    data.forEach(function (r) {
      if (!r) return;
      if (r.section !== prevSec) { if (r.section) add(inside, el('h4', '', r.section)); prevSec = r.section; prevSub = undefined; table = null; }
      if (r.sub !== prevSub) { if (r.sub) add(inside, el('h5', '', r.sub)); prevSub = r.sub; table = null; }
      if (!table) table = add(inside, el('table', 'dp-table'));
      var tr = add(table, el('tr')); tr.setAttribute('data-row', r.id || ''); if (r.id && !rows[r.id]) rows[r.id] = tr;
      add(tr, el('td', '', r.id || '')); add(tr, el('td', '', r.text || '')); add(tr, el('td', '', r.label || ''));
    });
    return root;
  }
  var api = { render: render, chars: chars, splitSteps: splitSteps };
  if (typeof window !== 'undefined') window.SOS_DAILY = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})();
