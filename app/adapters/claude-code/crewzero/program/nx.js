// CrewZero 一套：九頁的房間、公仔、色塊、左右滑動。只讀頁上已有的資料，不改資料、不加請求；頁面重畫後自動補回。
(function () {
  var pg = function () { return document.documentElement.dataset.page; }, $ = function (s, r) { return (r || document).querySelector(s); }, $$ = function (s, r) { return [].slice.call((r || document).querySelectorAll(s)); };
  var tx = function (s) { var e = typeof s === 'string' ? $(s) : s; return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; };
  var el = function (t, c, h) { var e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; }, press = function (s) { return function () { var e = $(s); if (e) e.click(); }; };
  var set = function (e, v) { if (e && e.textContent !== v) e.textContent = v; };
  var num = function (s) { var m = /\d+/.exec(s || ''); return m ? +m[0] : 0; };
  // 每頁頂部：大字、一句（取自頁上真資料）、主按鈕（按的是頁上原有那一粒）
  var NAME = { checkup: '生意體檢', wargame: '紅藍對打', opportunities: '商機掃描', routes: '路線推演', pipeline: '聯絡人' }, FACEOF = { checkup: 0, wargame: 1, opportunities: 3, routes: 4, pipeline: 5 };
  var HERO = {
    pending: function () {
      var rows = $$('#next-list [data-todo]'); if (!rows.length) return null;
      var a = $('.primary,.btn', rows[0]), t = /約 \d+ 分鐘/.exec(tx('#next-list .u04-state'));
      return { b: [rows.length + ' 件事', '等你決定'], p: (t ? t[0] + '。' : '') + '先答最急的一件：' + tx($('.t', rows[0])).replace(/^[^\u4e00-\u9fffA-Za-z0-9]+/, '').split('：')[0] + '。', go: a ? tx(a) : '', t: a, act: function () { if (a) a.click(); }, s: (/已逾期 \d+ 日/.exec(tx(rows[0])) || [''])[0], sign: tx('#co-mark,.mark').slice(0, 4) };
    },
    company: function () { var h = tx('#co-card h2'); return { b: ['公司概覽'], p: h, go: tx('#co-card .btn.pc-only'), t: '#co-card .btn.pc-only', act: function () { press('#co-card .btn.pc-only')(); setTimeout(function () { var e = $('#co-card .confirmed-editor'); if (e) e.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 80); }, s: (/確認於 ?\d+ 月 \d+ 日/.exec(tx('#co-card')) || [''])[0], sign: board() }; },
    brain: function () { if (innerId()) return innerSay(); if (!$('.btiles')) return null; var li = $$('#wait-strip li'); return { b: ['生意大腦'], p: li.length ? li.length + ' 項等你處理：' + li.map(function (e) { return NAME[e.dataset.item] || ''; }).filter(Boolean).join('、') : 'Zero 對生意有甚麼分析？', go: $('#wait-strip .btn') ? '到待決事項作答' : '', t: '#wait-strip .btn', act: press('#wait-strip .btn') }; },
    path: function () { return { b: ['業務路徑'], p: pathSay(), go: tx('#tell-go').replace(' →', ''), t: '#tell-go', act: press('#tell-go') }; },
    money: function () { var has = MON && MON.records && MON.records.length; return { b: ['業績報告'], p: !MON ? '' : has ? mon(MON.month) + ' 1 日至今日' : '記下第一筆收入或支出，這裏便會印出本月業績。', go: tx('#mny-add-open') || '', t: '#mny-add-open', act: press('#mny-add-open') }; },
    team: function () { var T = DATA && DATA.people && DATA.people.team || [], n = T.filter(function (m) { return !m.team || m.team.state !== 'left'; }).length, me = DATA && DATA.tasks ? openOf(function (t) { return !t.assigneeId; }).length : 0; return { b: ['團隊'], p: !DATA ? '' : (n ? '你、' + n + ' 位成員和 Zero。' : '現在只有你和 Zero。') + (me ? '你手上有 ' + me + ' 件事。' : ''), go: tx('#team-add-open'), t: '#team-add-open', act: press('#team-add-open') }; },
    log: function () { var e = DATA && (DATA.events || [])[0]; return { b: ['紀錄'], p: e ? '最近一件：' + e.title : '', go: tx('#tell-go').replace(' →', ''), t: '#tell-go', act: press('#tell-go') }; },
    system: function () { var s = '#sys-rhythm .btn'; return { b: ['系統'], p: sysSay(), go: tx(s), t: s, act: press(s) }; }
  };
  // 手機收起規則只在 desk.js 一處（html.on-phone :is(…)，display:none）；nx 照它判斷自造按鈕要不要加 pc-only，不另抄清單（批 5 第 10 項）
  var PHS = ''; function phoneHide(e) { if (!e || e.nodeType !== 1) return false; if (!PHS) [].some.call(document.styleSheets, function (s) { var rs; try { rs = s.cssRules; } catch (x) { return false; } return [].some.call(rs || [], function (r) { if (r.selectorText && /^html\.on-phone :is\(/.test(r.selectorText) && /display:\s*none/.test(r.cssText)) { PHS = r.selectorText.replace(/^html\.on-phone :is\(/, '').replace(/\)$/, ''); return true; } }); }); try { return e.classList.contains('pc-only') || (!!PHS && e.matches(PHS)); } catch (x) { return false; } }
  // 頁頂文字被房間裁走的一段：內裏的按鈕不可聚焦，看得見時還原（批 5 第 11 項）
  function uncut(r) { var rr = r.getBoundingClientRect(); $$('button,a[href]', r).forEach(function (x) { var q = x.getBoundingClientRect(), cut = q.width > 0 && (q.bottom > rr.bottom + 1 || q.top < rr.top - 1 || q.right > rr.right + 1 || q.left < rr.left - 1); if (cut) { if (x.getAttribute('tabindex') !== '-1') x.setAttribute('tabindex', '-1'); } else if (x.getAttribute('tabindex') === '-1') x.removeAttribute('tabindex'); }); }
  // 店面招牌：公司名（去掉括號補充）；太長就用頁頭那個簡稱
  function board() { var n = tx('.ident h1').replace(/（.*$|\(.*$/, '').trim(); return n && n.length <= 8 ? n : tx('#co-mark,.mark').slice(0, 4); }
  function hero() {
    var f = HERO[pg()], d = f && f(), head = $('#desk-head'), r = $('.nx-room'); if (!head) return; if (!d) { if (r) r.remove(); return; }
    if (!r) { r = el('div', 'nx-room', '<span class="nx-sign"></span><div class="nx-rin"><div class="nx-say"><b></b><p></p><div class="go"><button type="button"></button><span></span></div></div></div>'); r.addEventListener('click', function (e) { if (e.target.closest('button') && r._act) r._act(); }); head.prepend(r); }
    r._act = d.act; var b = $('.nx-say b', r), key = d.b.join('|'); if (b.dataset.k !== key) { b.dataset.k = key; b.textContent = ''; d.b.forEach(function (x, i) { if (i) b.append(el('br')); b.append(x); }); }
    set($('.nx-say p', r), d.p); var p2 = $('.nx-say p.nx-p2', r); if (d.p2) { if (!p2) { p2 = el('p', 'nx-p2'); $('.nx-say p', r).after(p2); } set(p2, d.p2); } else if (p2) p2.remove(); var bt = $('button', r); set(bt, d.go || ''); var tg = typeof d.t === 'string' ? $(d.t) : d.t; if (bt.classList.contains('pc-only') !== phoneHide(tg)) bt.classList.toggle('pc-only'); if (typeof d.t === 'string') { if (bt.dataset.nxFor !== d.t) bt.dataset.nxFor = d.t; } else if (bt.dataset.nxFor) delete bt.dataset.nxFor; uncut(r); var dis = d.go ? '' : 'none'; if (bt.style.display !== dis) bt.style.display = dis; set($('.go span', r), d.s || ''); set($('.nx-sign', r), d.sign || '');
  }
  // 公仔：0 聽診 1 旗 2 面具 3 放大鏡 4 地圖 5 梯 6 敬禮 7 拿紙
  function who(box, n) { if (!box || $('.nx-who', box)) return; var w = el('span', 'nx-who'); w.setAttribute('aria-hidden', 'true'); w.style.setProperty('--c', n % 4); w.style.setProperty('--r', n > 3 ? 1 : 0); box.prepend(w); }
  function prop(n) { return '<span class="nx-prop" aria-hidden="true" style="--c:' + n % 4 + ';--r:' + Math.floor(n / 4) + '"></span>'; }
  var block = function (s) { var e = $(s); if (e && !e.classList.contains('nx-block')) e.classList.add('nx-block'); return e; };
  // 左右滑動及 Zero 游標
  var cur, X = 0, Y = 0, x = 0, y = 0, run = 0, tilt = 0;
  function cursor() { if (cur) return; cur = el('div', 'nx-zc', '<div class="nx-zi"><span class="zh"></span><svg viewBox="0 0 260 84"><rect x="52" y="18" width="156" height="48" fill="#2a190e"/><path class="la" d="M74 0 L0 42 L74 84 Z" fill="#2a190e" stroke="#2a190e" stroke-width="8" stroke-linejoin="round"/><path class="ra" d="M186 0 L260 42 L186 84 Z" fill="#2a190e" stroke="#2a190e" stroke-width="8" stroke-linejoin="round"/><text x="130" y="52" text-anchor="middle" font-size="29" font-weight="900" fill="#fffaf0" letter-spacing="3">拖拉</text></svg></div>'); cur.setAttribute('aria-hidden', 'true'); document.body.append(cur); }
  function tick() { x += (X - x) * .28; y += (Y - y) * .28; tilt += (Math.max(-16, Math.min(16, (X - x) * .35)) - tilt) * .3; cur.style.transform = 'translate(' + x + 'px,' + y + 'px)'; cur.style.setProperty('--rot', tilt.toFixed(1) + 'deg'); if (cur.classList.contains('show') || Math.abs(X - x) > .5) requestAnimationFrame(tick); else run = 0; }
  var MEMO = {};
  // 開合記在這裏，不記在元素上：產品每幾秒重畫會換走元素，補畫時照這裏再套一次。同一組只開一張（OPEN[組] = 現正打開那張的選擇器；沒有 = 全收起）
  var OPEN = {};
  function fold(g, k, box, btn) { var on = OPEN[g] === k, s = String(on); if (box.classList.contains('nx-off') === on) box.classList.toggle('nx-off'); if (btn && btn.getAttribute('aria-expanded') !== s) btn.setAttribute('aria-expanded', s); }
  function flip(g, k, redo, blk, inner) { OPEN[g] = OPEN[g] === k ? null : k; redo(); var e = OPEN[g] && $(k), d = e && $(inner); if (d && d.tagName === 'DETAILS') d.open = true; if (e) e.scrollIntoView({ block: blk, behavior: 'smooth' }); }
  // 滑動欄的視窗大小監聽：全頁一個，只處理仍在頁上的欄（批 1c）
  var RAILS = []; addEventListener('resize', function () { RAILS = RAILS.filter(function (fn) { return fn() !== false; }); });
  function rail(r, start, key) {
    if (r._nx) return; r._nx = 1; r.classList.add('nx-rail'); var S = function () { return [].filter.call(r.children, function (e) { return e.offsetWidth; }); }, bar = el('div', 'nx-bar', '<button type="button" aria-label="上一件">‹</button><span></span><button type="button" aria-label="下一件">›</button>'), n = 0, down = null; r.after(bar);
    var off = function (e) { return start ? e.offsetLeft - S()[0].offsetLeft : e.offsetLeft + e.offsetWidth / 2 - r.clientWidth / 2; }, can = function () { return r.scrollWidth > r.clientWidth + 8; };
    var fix = 0, mark = function () { var s = S(); if (!s.length || fix) return; n = s.reduce(function (k, e, i) { return Math.abs(off(e) - r.scrollLeft) < Math.abs(off(s[k]) - r.scrollLeft) ? i : k; }, 0); if (r.scrollLeft > 4 && r.scrollLeft >= r.scrollWidth - r.clientWidth - 2) n = s.length - 1; s.forEach(function (e, i) { e.classList.toggle('on', i === n); }); if (r._on) r._on(n); if (key && r._ready) MEMO[key] = n; set($('span', bar), (n + 1) + ' / ' + s.length); bar.style.display = can() ? '' : 'none'; r.classList.toggle('s0', r.scrollLeft < 4); r.classList.toggle('e0', r.scrollLeft >= r.scrollWidth - r.clientWidth - 4); };
    var go = function (i) { var s = S(); r.scrollTo({ left: off(s[(i + s.length) % s.length]), behavior: 'smooth' }); }, last = function () { return S().length - 1; }; bar.children[0].onclick = function () { go(n - 1); }; bar.children[2].onclick = function () { go(n + 1); };
    r._go = go; r._mark = mark; if (key && MEMO[key] && S()[MEMO[key]]) r.scrollLeft = off(S()[MEMO[key]]); r._ready = 1; r.addEventListener('scroll', mark, { passive: true }); RAILS.push(function () { if (!r.isConnected) return false; clearTimeout(fix); fix = setTimeout(function () { fix = 0; var e = S()[n]; if (e) r.scrollTo({ left: off(e), behavior: 'instant' }); mark(); }, 160); return true; }); mark(); cursor(); if (matchMedia('(hover:hover) and (pointer:fine)').matches && can()) r.classList.add('can');
    var hot = function (t) { var f = t.closest('textarea,input,select,label,.confirmed-editor,.dq,.cv-inline-editor'); if (f) return f; var b = t.closest('button,a'); return b && b.parentNode !== r ? b : null; }, swallow = 0; r.addEventListener('dragstart', function (e) { e.preventDefault(); }); r.addEventListener('click', function (e) { if (swallow) { swallow = 0; e.preventDefault(); e.stopPropagation(); } }, true);
    r.addEventListener('pointermove', function (e) { if (e.pointerType !== 'mouse' || !can()) return; X = e.clientX; Y = e.clientY; if (!run) { run = 1; x = X; y = Y; requestAnimationFrame(tick); } cur.classList.toggle('show', !!down || !hot(e.target)); if (down) { var dx = e.clientX - down.x; if (!down.cap) { if (Math.abs(dx) < 6) return; down.cap = 1; swallow = 1; r.setPointerCapture(e.pointerId); r.classList.add('drag'); cur.classList.add('down'); } r.scrollLeft = down.s - dx; cur.classList.toggle('goL', dx < -12); cur.classList.toggle('goR', dx > 12); } });
    r.addEventListener('pointerleave', function () { if (!down) cur.classList.remove('show'); });
    r.addEventListener('pointerdown', function (e) { if (e.pointerType !== 'mouse' || e.button || hot(e.target) || !can()) return; swallow = 0; down = { x: e.clientX, s: r.scrollLeft, n: n }; if (!e.target.closest('a,button')) e.preventDefault(); });
    var up = function (e) { if (!down) return; var dx = e.clientX - down.x, f = down.n, moved = down.cap; down = null; if (!moved) return; setTimeout(function () { swallow = 0; }, 60); r.classList.remove('drag'); cur.classList.remove('down', 'goL', 'goR'); go(Math.abs(dx) > 70 ? Math.max(0, Math.min(last(), f + (dx < 0 ? 1 : -1))) : f); }; r.addEventListener('pointerup', up); r.addEventListener('pointercancel', up);
    r.tabIndex = 0; r.addEventListener('keydown', function (e) { if (e.target !== r) return; if (e.key === 'ArrowRight') go(Math.min(last(), n + 1)); else if (e.key === 'ArrowLeft') go(Math.max(0, n - 1)); else return; e.preventDefault(); });
  }
  // 待決事項：下一個對外動作（第一張是今日準備的一站，其後每個其他站一張，全部取自頁上原卡；只有一個站就只得一張）、三格、收尾。原有區塊收起，按格打開，不刪。
  function slide(icon, k, h, p, btns) { var a = el('article', 'nx-slide', icon + '<div class="tx"><span class="k"></span><h3></h3><p></p><div class="bt"></div></div>'); $('.k', a).textContent = k; $('h3', a).textContent = h; $('p', a).textContent = p; btns.forEach(function (v) { var b = el('button'); b.type = 'button'; b.textContent = v[0]; if (v[1]) b.onclick = v[1]; if (v[2] && phoneHide(v[2])) b.classList.add('pc-only'); if (v[2] && v[2].disabled) b.disabled = true; $('.bt', a).append(b); }); return a; }
  function recentSay() { var s = tx('#recent-list b').replace(/^請 Zero 做一件事：(請 Zero )?/, '').split('：')[0].slice(0, 14); return s ? s + '等。' : ''; }
  function pending() {
    var list = $('#next-list'); if (!list || !$('[data-todo]', list)) return;
    $$('.row', list).forEach(function (r) { var t = tx(r); who(r, /紅藍對打/.test(t) ? 1 : /訪問/.test(t) ? 6 : /驗收/.test(t) ? 7 : /矛盾/.test(t) ? 0 : /生意大腦/.test(t) ? 3 : 4); });
    var na = $('#next-action'), low = $('.nx-low'); if (!low) { low = el('div', 'nx-low'); list.after(low); }
    // 「待你定」（data-state=waiting：已取消可還原、Zero 建議、自己填下一個動作）有還原掣、建議原文及輸入欄，滑動卡放不下：不收起，留產品原卡
    var others = $$('.next-other'), st = na && na.dataset.station, open = !!na && na.dataset.state === 'waiting'; others.forEach(function (e) { e.classList.toggle('nx-off', !open); });
    if (open) { na.classList.remove('nx-off'); var old = $('.nx-out', low); if (old) low.removeChild(old); }
    else if (na && !$('.nx-out', low)) {
      var foot = $$('.foot button,.foot a', na).filter(function (f) { return f.offsetWidth; }), o = el('div', 'nx-out'), r = el('div'), lab = function (f) { return tx(f).replace(/（還原）|（可還原）/, '').replace(/^已完成（(.*)）$/, '已完成，$1').replace('取消此動作', '取消'); };
      // 剛取消的一個（另一站已補上來）要有還原掣；「現在為這一站準備」、連結及還原按了不用展開原卡
      var undo = $('#next-restore', na); if (undo) foot.splice(1, 0, undo);
      var main = slide('<i></i>', st ? tx($('.eyebrow', na)) : '下一個對外動作', tx($('h2', na)), tx($(':scope>p:not([role])', na)), foot.map(function (f) { return [f === undo ? tx(undo.parentNode).replace(/ · (?=[^·]*$)/, '，') : lab(f), function () { if (!/^next-(prepare|prev|restore)$/.test(f.id)) na.classList.remove('nx-off'); f.click(); }, f]; }));
      // 有站的卡：線及站一段照原卡帶連結（按下跳到業務路徑該站）
      var line = function (s, e) { var a = $('p a[href*="/path#"]', e); if (a) { $('p', s).textContent = ''; [].forEach.call(a.parentNode.childNodes, function (x) { $('p', s).append(x.cloneNode(true)); }); } return s; };
      if (st) line(main, na);
      $$('.next-note', na).forEach(function (x) { var y = el('p', 'nt' + (phoneHide(x) ? ' pc-only' : '')); y.textContent = tx(x); $('.tx', main).append(y); }); r.append(main);
      others.forEach(function (e, i) { var n = [4, 6, 5, 7][i % 4]; r.append(line(slide('<i class="nx-prop" style="--c:' + n % 4 + ';--r:' + Math.floor(n / 4) + '"></i>', tx($('.eyebrow', e)), tx($('h2', e)), tx($('p', e)), $$('button', e).map(function (f) { return [tx(f), function () { f.click(); }, f]; })), e)); });
      o.append(r); low.append(o); rail(r, false, st ? 'next-' + st : ''); na.classList.add('nx-off');
    }
    if (!$('.nx-bins', low)) {
      var g = el('div', 'nx-bins'); [['#u04-optional', '題', '可再補充', '不答也可以，想補充時隨時答。', 0], ['#fact-closed', '題', '已收起', '不用再問的題，需要可以取回。', 11], ['#recent-inputs', '件', '最近交給 Zero', '', 3]].forEach(function (v) {
        var d = $(v[0]); if (!d) return; var b = el('button', '', '<span><b>' + num(tx($('summary', d))) + '<small>' + v[1] + '</small></b><strong>' + v[2] + '</strong><em>' + v[3] + '</em></span>' + prop(v[4])); b.type = 'button'; b.dataset.src = v[0];
        b.onclick = function () { flip('bin', v[0], pending, 'nearest', v[0]); }; g.append(b);
      }); low.append(g);
    }
    if (OPEN.bin && !$(OPEN.bin)) OPEN.bin = null;
    $$('.nx-bins [data-src]', low).forEach(function (b) { var d = $(b.dataset.src); if (d) fold('bin', b.dataset.src, d, b); });
    var reb = $('.nx-bins [data-src="#recent-inputs"] em', low); if (reb) set(reb, recentSay());
    var rs = $('#run-strip'); if (rs && !$('.nx-end')) {
      var m = /Zero 今日工作 ?(\d+)/.exec(tx($('.tele', rs))), e = el('section', 'nx-end', '<div class="tx"><h3>Zero 下次<br>開工做甚麼？</h3><p></p><div class="bt"><button type="button">看開工內容</button><a href="/dashboard/log">決定紀錄</a></div><div class="ft"></div></div><div class="nx-crew" role="img" aria-label="Zero 和一班成員在做事"></div>');
      $('p', e).append(el('span', 'nx-w'), el('br'), el('span', 'nx-n')); $('button', e).onclick = function () { flip('run', '#run-strip', pending, 'center', '#run-later'); }; $('#app').append(e);
    }
    var ne = $('.nx-end'); if (rs && ne) { fold('run', '#run-strip', rs, $('.bt button', ne)); var wm = /Zero 今日工作 ?(\d+)/.exec(tx($('.tele', rs))), cdt = tx($('.tele .cd', rs)), note = tx($('#run-now-note', rs)), U = (window.SOS_NAMES || {}).ui || {}; set($('.nx-w', ne), '今日已工作 ' + (wm ? wm[1] : 0) + ' 次。'); set($('.nx-n', ne), /\d/.test(cdt) ? '下次開工：' + cdt + '。' : note && [U.runNowNote, U.runNowQueuedNote, U.runNowBusy, U.runNowBusyQueue].indexOf(note) < 0 ? note : '每日自動開工未開啟。'); }
  }
  function foot() { var h = $('#run-strip .hb [data-hb]'), ft = $('.nx-end .ft'); if (h && ft) { if (!ft.hasAttribute('data-hb')) ft.setAttribute('data-hb', '1'); set(ft, tx(h)); } }
  // 業務路徑
  // 業務路徑：路線圖（可分岔、並行、會合）及時間線。由 build9.mjs 放入 nx.js 的 #PATH# 位置。
  // 資料＝頁面自己讀回的 /api/dashboard（旁聽同一份回覆，不另發請求）。換入產品時直接用 V.data。
  var DATA = null, pickMs = null, dayKey = null, pview = 'map', DAY = 864e5;
  var MONK = ''; window.nxFeed = function (k, j, chg) { if (k === 'money' && j && j.records) { var mk = JSON.stringify(j); MON = j; if (mk !== MONK) { MONK = mk; later(); } } if (k === 'dash' && j && j.milestones) { var first = !DATA; DATA = j; if (first || chg !== false) later(); } };
  // /api/debate：只給紅藍對打的建議題目（題目類型、席位、路線）用；場次及最新一場讀頁面交來的 DATA（批 2a 照 Sol 反審改）。同時只發一個，失敗後 30 秒內不再試
  var DEB = null, DEBP = 0, DEBT = 0; function nxDebate() { if (DEB || DEBP || Date.now() - DEBT < 30000) return DEB; DEBP = 1; fetch('/api/debate', { credentials: 'same-origin' }).then(function (r) { if (!r.ok) throw new Error('debate ' + r.status); return r.json(); }).then(function (j) { DEB = j; DEBP = 0; later(); }, function (e) { DEBP = 0; DEBT = Date.now(); console.error('nx', 'debate', e); }); return null; }
  // 紅藍對打進行中（最新一場未判完，或剛交了開場）：不畫新擂台，留產品原有舞台（批 4 第 20 項）
  function wgBusy() { return /^(preparing|blue|red|rebuttal|judge)$/.test(wgDetail().phase || '') || !!(DEB && DEB.starting > 0); }
  function wgDetail() { var w = DATA && DATA.brain && (DATA.brain.items || []).filter(function (x) { return x.id === 'wargame'; })[0]; return (w && w.detail) || {}; }
  function dateOf(t, past) { var m = /(\d+) 月 (\d+) 日/.exec(t || ''); if (!m) return null; var n = new Date(), z = new Date(n.getFullYear(), n.getMonth(), n.getDate()), d = new Date(n.getFullYear(), m[1] - 1, +m[2]); if (!past && z - d > 120 * DAY) d.setFullYear(d.getFullYear() + 1); return { d: d, left: Math.round((d - z) / DAY) }; }
  function iso(t) { var m = /^(\d{4})-(\d\d)-(\d\d)/.exec(t || ''); return m ? new Date(+m[1], m[2] - 1, +m[3]) : null; }
  function cmd(t) { var d = t instanceof Date ? t : iso(t); return d ? (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日' : ''; }
  function gap(a, b) { return Math.round((b - a) / DAY); }
  function today0() { return iso(DATA && DATA.today) || new Date(new Date().toDateString()); }
  function name(m) { return m.short || m.title || ''; }
  var STATE = { done: '已完成', active: '進行中', waiting: '等待', blocked: '受阻', not_started: '未開始' };

  // 誰要等誰：有路線資料（DATA.routeInfo）只用帳本算好的每站 route.on（乙2 單元 9 甲；不再自行穿過已停做或未確認的站）；
  // 沒有路線資料（舊資料）照舊：有記錄就照記錄；未有記錄的，照次序一站等一站，但同時進行的站不用互等。改先後預覽由產品頁交 window.SOS_ROUTE_DRAFT。
  function plan() {
    var unconf = (DATA.orderUnconfirmed || []).length > 0, R = !!DATA.routeInfo, DR = R && window.SOS_ROUTE_DRAFT || null;
    var ms = DATA.milestones.filter(function (m) { return !m.archivedAt && (m.pathStatus === 'confirmed' || unconf && m.pathStatus === 'proposed' && !m.branchFrom); }).sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
    var by = {}, deps = {}, par = R ? [] : (DATA.parallel && DATA.parallel.ids || []).filter(function (id) { return ms.some(function (m) { return m.id === id; }); });
    ms.forEach(function (m) { by[m.id] = m; });
    var every = {}; DATA.milestones.forEach(function (m) { every[m.id] = m; });
    function through(ids, been) { var o = []; ids.forEach(function (d) { if (been.indexOf(d) >= 0) return; (by[d] ? [d] : every[d] ? through(every[d].dependsOn || [], been.concat(d)) : []).forEach(function (z) { if (o.indexOf(z) < 0 && been.indexOf(z) < 0) o.push(z); }); }); return o; }
    ms.forEach(function (m, i) {
      if (DR && DR.id === m.id) { deps[m.id] = DR.on.filter(function (d) { return by[d]; }); return; }
      if (R) { deps[m.id] = ((m.route || {}).on || []).map(function (o) { return o.id; }).filter(function (d) { return by[d] && d !== m.id; }); return; }
      if (Array.isArray(m.dependsOn)) { deps[m.id] = through(m.dependsOn, [m.id]); return; }
      if (par.indexOf(m.id) > 0) { deps[m.id] = (deps[par[0]] || []).slice(); return; }
      var p = ms[i - 1]; deps[m.id] = !p ? [] : par.length > 1 && par.indexOf(p.id) >= 0 ? par.filter(function (d) { return ms.indexOf(by[d]) < i; }) : [p.id];
    });
    var depth = {}, seen = {};
    function dp(id) { if (depth[id] != null) return depth[id]; if (seen[id]) return 0; seen[id] = 1; var v = deps[id].reduce(function (k, d) { return Math.max(k, dp(d) + 1); }, 0); seen[id] = 0; return depth[id] = v; }
    ms.forEach(function (m) { dp(m.id); });
    // 已由別的站間接要等的，不重複畫線；互相要等的壞資料一律當後者等前者
    function reach(a, b) { return deps[a].some(function (d) { return depth[d] < depth[a] && (d === b || reach(d, b)); }); }
    ms.forEach(function (m) { deps[m.id] = deps[m.id].filter(function (d) { return depth[d] < depth[m.id]; }); });
    // 任一完成即開的站：每條所等的線都要畫（間接已等亦不刪），否則看不出可走哪幾條
    var any = {}; ms.forEach(function (m) { any[m.id] = DR && DR.id === m.id ? !!DR.any : !!(R && m.route && m.route.waits === 'any'); });
    ms.forEach(function (m) { if (any[m.id]) return; deps[m.id] = deps[m.id].filter(function (d) { return !deps[m.id].some(function (o) { return o !== d && reach(o, d); }); }); });
    return { ms: ms, by: by, deps: deps, depth: depth, par: par, unconf: unconf, any: any, R: R };
  }
  // 排位：每站一欄（要等幾多步）、一行；跨欄的路軌在中間各欄佔一個空位，不會穿過別的站
  function place(g) {
    var cols = [], at = {}, links = [], n = g.ms.reduce(function (k, m) { return Math.max(k, g.depth[m.id] + 1); }, 0); for (var i = 0; i < n; i++) cols.push([]);
    g.ms.forEach(function (m, i) { at[m.id] = { id: m.id, c: g.depth[m.id], from: [], k: i }; cols[g.depth[m.id]].push(at[m.id]); });
    var via = function (a, c1, key) { var chain = [a]; for (var c = a.c + 1; c < c1; c++) { var v = { c: c, from: [chain[chain.length - 1]], k: key, v: 1 }; cols[c].push(v); chain.push(v); } return chain; };
    g.ms.forEach(function (m, i) { g.deps[m.id].forEach(function (d) { var ch = via(at[d], g.depth[m.id], i); at[m.id].from.push(ch[ch.length - 1]); ch.push(at[m.id]); links.push({ a: d, b: m.id, ch: ch }); }); });
    var used = {}; links.forEach(function (l) { used[l.a] = 1; }); var ends = g.ms.filter(function (m) { return !used[m.id]; }).map(function (m) { return { a: m.id, ch: via(at[m.id], n, 99) }; });
    cols.forEach(function (col, c) {
      col.forEach(function (o) { o.w = o.from.length ? o.from.reduce(function (s, f) { return s + f.y; }, 0) / o.from.length : 0; });
      col.sort(function (a, b) { return a.w - b.w || a.k - b.k; });
      var mean = c ? col.reduce(function (s, o) { return s + o.w; }, 0) / col.length : 0, y = -1e9; col.forEach(function (o) { y = o.y = Math.max(y + 1, c ? o.w : y < -1e8 ? 0 : y + 1); });
      var sh = col.reduce(function (s, o) { return s + o.y; }, 0) / col.length - mean; col.forEach(function (o) { o.y -= sh; });
    });
    if (n === 1 && g.ms.length > 1) { var per = Math.min(4, g.ms.length); g.ms.forEach(function (m, i) { at[m.id].c = i % per; at[m.id].y = Math.floor(i / per); }); return { cols: per, rows: Math.ceil(g.ms.length / per) - 1, at: at, links: [] }; }
    var lo = 1e9, hi = -1e9; cols.forEach(function (col) { col.forEach(function (o) { lo = Math.min(lo, o.y); hi = Math.max(hi, o.y); }); }); cols.forEach(function (col) { col.forEach(function (o) { o.y -= lo; }); });
    return { cols: n, rows: hi - lo, at: at, links: links, ends: ends, roots: g.ms.filter(function (m) { return !g.deps[m.id].length; }).map(function (m) { return at[m.id]; }) };
  }
  // 頁頂一句：哪幾站同時進行、完成後去哪一站
  function pathSay() {
    if (!DATA) return '里程碑走到哪裏、未來有甚麼日程？'; var g = plan(); if (!g.ms.length) return '里程碑走到哪裏、未來有甚麼日程？'; var q = function (m) { return '「' + name(m) + '」'; }, go = g.ms.filter(function (m) { return m.state !== 'not_started' && m.state !== 'done'; }), open = g.ms.filter(function (m) { return m.state !== 'done'; });
    // 有路線資料：同時進行照外殼交的 parallel.ids（dash-lib 不計每月重複站），頁面不另計；沒有路線資料照舊
    if (g.R) { var PI = DATA.parallel && DATA.parallel.ids; go = PI ? PI.map(function (id) { return g.by[id]; }).filter(Boolean) : go.filter(function (m) { return !rp(m); }); var one = g.ms.filter(function (m) { return !rp(m); }); open = one.filter(function (m) { return m.state !== 'done'; }); if (!open.length) return one.length + ' 個一次性的站全部完成' + (one.length < g.ms.length ? '；每月重複的站照常進行。' : '。'); if (go.length > 1) return go.length + ' 個站同時進行：' + go.map(q).join('、') + '。'; }
    if (!open.length) return g.ms.length + ' 個站全部完成。'; if (!go.length) return '下一站是' + q(open[0]) + '，未開始。'; var ids = go.map(function (m) { return m.id; }), nx = open.filter(function (m) { return ids.indexOf(m.id) < 0 && g.deps[m.id].some(function (d) { return ids.indexOf(d) >= 0; }); })[0];
    return go.length > 1 ? go.length + ' 條線同時進行：' + go.map(q).join('、') + '。' : '現在走到' + q(go[0]) + '。' + (nx ? '之後到' + q(nx) + '。' : '');
  }
  // 路線圖＝流程圖：每站一格，箭嘴＝要等誰；橙線＝正在走的一段，粗線＝幾站會合時最遲完成的一站
  var ICON = { done: '已完成', active: '進行中', waiting: '等待', blocked: '受阻', not_started: '未開始' };
  function left1(m) { if (m.state === 'done') return ''; var d = iso(m.targetDate); if (!d) return '未定日子'; var n = gap(today0(), d); return n < 0 ? '逾期 ' + -n + ' 日' : n ? '還有 ' + n + ' 日' : '今日到期'; }
  // 乙2 單元 9 甲（需求 C08）：小旗按每站自己的下一個對外動作（有路線資料讀 route.next）；未歸屬的動作不掛到第一個未完成的站
  function flagOf(m) { if (DATA.routeInfo) return m.route && m.route.next && m.route.next.text ? m.route.next : null; var a = DATA.nextAction; return a && a.text && a.milestoneId && a.milestoneId === m.id ? a : null; }
  // 每月重複的站（帳本 route.periods）及一句期數；未有首期日寫明要先定
  function rp(m) { return m.route && m.route.periods || null; }
  function rpSay(m) { var p = rp(m); return !p ? '' : !p.due ? '未定首期日' : '每月 ' + p.repeatDay + ' 日 · 已做 ' + (p.count || 0) + ' 期'; }
  function onSay(m) { return ((m.route || {}).on || []).filter(function (o) { return o.need; }).map(function (o) { return '「' + o.short + '」做滿 ' + o.need + ' 期（已 ' + (o.have || 0) + '）'; }).join('、'); }
  // 目標日早過要等的站：兩個日子對不上，照實標出
  function clash(g, m) { var d = iso(m.targetDate); if (!d || m.state === 'done') return ''; var w = g.deps[m.id].map(function (x) { return g.by[x]; }).filter(function (x) { var e = iso(x.targetDate); return x.state !== 'done' && e && e > d; })[0]; return w ? '目標日早過「' + name(w) + '」（' + cmd(w.targetDate) + '）' : ''; }
  function last(g, id) { var w = g.deps[id].filter(function (d) { return g.by[d].state !== 'done' && iso(g.by[d].targetDate); }); if (g.deps[id].length < 2 || !w.length) return null; return w.reduce(function (k, d) { return iso(g.by[d].targetDate) > iso(g.by[k].targetDate) ? d : k; }); }
  function kin(g, id) { var set1 = {}, up = function (x) { g.deps[x].forEach(function (d) { if (!set1[d]) { set1[d] = 1; up(d); } }); }, dn = function (x) { g.ms.forEach(function (m) { if (g.deps[m.id].indexOf(x) >= 0 && !set1[m.id]) { set1[m.id] = 1; dn(m.id); } }); }; if (id && g.by[id]) { up(id); dn(id); set1[id] = 1; } return set1; }
  function pick(id, scroll) { pickMs = pickMs === id && !scroll ? null : id; path(); var b = $('.grp.nx-main .cards'), c = document.getElementById(id); if (b && b._go && c) b._go([].indexOf.call(b.children, c)); if (scroll && c) { var r = c.getBoundingClientRect(); if (r.top > innerHeight - 160) window.scrollBy({ top: r.top - innerHeight + 300, behavior: 'smooth' }); } }
  function net(P, g) {
    var box = (CVL && P !== CVL && CVL._box) || $('.nx-net', P), W; if (!box) { box = el('div', 'nx-net'); $('.nx-views', P).append(box); cvInit(box, !!box.closest('.cv-layer')); }
    W = box.clientWidth; var mine = function (m) { return (DATA.tasks || []).filter(function (t) { return t.owner === 'founder' && !t.recentlyCancelled && t.milestoneId === m.id && t.column !== 'done'; }).length; };
    var key = JSON.stringify([W, g.ms.map(function (m) { return [m.id, name(m), m.state, m.targetDate, !!m.targetDateTentative, m.depth, m.ownerName, mine(m), (m.watchItems || [])[0], m.event || '', m.deliveryCondition || '', m.route || '']; }), g.deps, g.any, DATA.pathTouched, DATA.nextAction && [DATA.nextAction.text, DATA.nextAction.milestoneId, DATA.nextAction.pendingUpdate], DATA.today]);
    if (box.dataset.key !== key) {
      box.dataset.key = key; box._port.textContent = ''; var L = place(g), GX = L.links.length > L.cols * 2 ? 74 : 62, PX = 26, PY = 46, NW = Math.max(204, Math.min(292, (W - 2 * PX - GX * (L.cols - 1)) / L.cols)), NH = 138, RH = NH + 34, used = 2 * PX + NW * L.cols + GX * (L.cols - 1), lead = Math.max(0, (W - used) / 2), full = Math.max(W, used), H = PY + L.rows * RH + NH + 26;
      var X = function (o) { return lead + PX + o.c * (NW + GX); }, Y = function (o) { return PY + o.y * RH; }, inn = el('div', 'nx-netin'), dr = ''; inn.style.width = full + 'px'; inn.style.height = H + 'px';
      // 直角線：在兩欄之間轉彎，轉角收圓
      var LANE = {}; (function () { var by = {}; L.links.forEach(function (l) { l.ch.slice(0, -1).forEach(function (o, i) { var q = l.ch[i + 1]; (by[o.c] = by[o.c] || []).push({ a: l.a, f: Y(o), t: Y(q), to: q.v ? l.a + '>' + l.b : q.id }); }); }); Object.keys(by).forEach(function (c) { var E = by[c], grp = []; E.forEach(function (e) { var hit = grp.filter(function (p) { return p.some(function (z) { return z.a === e.a || z.to === e.to; }); }), one = [e]; hit.forEach(function (p) { one = one.concat(p); grp.splice(grp.indexOf(p), 1); }); grp.push(one); }); var name1 = [], sure = function (k, e) { if (e.f !== e.t && name1.indexOf(k) < 0) name1.push(k); e.k = k; }; grp.forEach(function (p, i) { var A = p.map(function (z) { return z.a; }), Z = p.map(function (z) { return z.to; }), single = A.every(function (v) { return v === A[0]; }) || Z.every(function (v) { return v === Z[0]; }); p.forEach(function (e) { sure(single ? 'g' + i : 'a' + e.a, e); }); }); E.forEach(function (e) { LANE[c + '|' + e.a + '|' + e.to] = (name1.indexOf(e.k) + 1) / (name1.length + 1); }); }); })();
      var elbow = function (x1, y1, x2, y2, at1) { if (Math.abs(y1 - y2) < 1) return 'H' + x2; var xm = x1 + 8 + (GX - 26) * at1, r = Math.min(9, Math.abs(y2 - y1) / 2), s = y2 > y1 ? 1 : -1; return 'H' + (xm - r) + 'Q' + xm + ' ' + y1 + ' ' + xm + ' ' + (y1 + s * r) + 'V' + (y2 - s * r) + 'Q' + xm + ' ' + y2 + ' ' + (xm + r) + ' ' + y2 + 'H' + x2; };
      L.links.forEach(function (l) { var d = '', px = 0, py = 0, late = last(g, l.b) === l.a; l.ch.forEach(function (o, i) { var y = Y(o) + NH / 2; if (!i) { px = X(o) + NW; py = y; d = 'M' + px + ' ' + py; return; } var x2 = X(o) - (o.v ? 0 : 9); d += elbow(px, py, x2, y, LANE[l.ch[i - 1].c + '|' + l.a + '|' + (o.v ? l.a + '>' + l.b : o.id)] || .5); if (o.v) { px = X(o) + NW; d += 'H' + px; } py = y; }); var c = g.by[l.a].state === 'done' ? 'ok' : g.by[l.a].state !== 'not_started' ? 'go' : ''; dr += '<path class="' + c + (late ? ' late' : '') + (g.any[l.b] ? ' any' : '') + '" data-a="' + l.a + '" data-b="' + l.b + '" d="' + d + '" marker-end="url(#nxa' + (c || 'n') + ')"/>'; });
      var mk = function (id, col) { return '<marker id="nxa' + id + '" viewBox="0 0 10 10" refX="1" refY="5" markerWidth="10" markerHeight="10" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L10 5L0 10z" style="fill:' + col + ';stroke:none"/></marker>'; };
      inn.innerHTML = '<svg width="' + full + '" height="' + H + '" aria-hidden="true"><defs>' + mk('n', '#a08d76') + mk('go', '#d9732f') + mk('ok', '#5d8f4c') + '</defs>' + dr + '</svg>'; 
      g.ms.forEach(function (m, i) {
        var o = L.at[m.id], b = el('button', 'nx-node ' + m.state, '<span class="top"><u></u><em></em></span><b></b><span class="when"></span><span class="more"></span>'), dt = iso(m.targetDate), w = g.deps[m.id].map(function (d) { return name(g.by[d]); }), bad = clash(g, m), wi = (m.watchItems || []).filter(function (q) { return q && q.label && q.target != null && q.target !== ''; })[0], n = mine(m), ft = [];
        b.type = 'button'; b.dataset.id = m.id; b.style.cssText = 'left:' + X(o) + 'px;top:' + Y(o) + 'px;width:' + NW + 'px;height:' + NH + 'px'; $('u', b).textContent = i + 1; $('em', b).textContent = ICON[m.state] + (m.route && m.route.line ? ' · ' + m.route.line : '') + (m.depth === 'shallow' && m.state !== 'done' ? ' · 待深化' : '') + (dt && m.targetDateTentative && m.state !== 'done' ? ' · 暫定日子' : ''); $('b', b).textContent = name(m);
        var wh = $('.when', b); wh.textContent = dt ? cmd(dt) : ''; if (rp(m)) { var q0 = el('i'); q0.textContent = rpSay(m); wh.append(q0); } else if (left1(m)) { var q1 = el('i'); q1.textContent = left1(m); wh.append(q1); } if (dt && dt < today0() && m.state !== 'done') b.classList.add('over');
        if (g.any[m.id] && g.deps[m.id].length > 1) ft.push('任一完成即開'); if (onSay(m)) ft.push(onSay(m));
        if (bad) ft.push('⚠ 早過前一站'); else { if (n) ft.push('你要做 ' + n + ' 件'); if (wi && !(n && NW < 250)) ft.push(wi.label + ' ' + (wi.value == null || wi.value === '' ? '—' : wi.value) + '／' + wi.target); if (!ft.length && m.ownerName) ft.push(m.ownerName); } $('.more', b).textContent = ft.join(' · '); b.classList.toggle('bad', !!bad);
        if ((DATA.pathTouched || []).indexOf(m.id) >= 0) b.classList.add('touch'); b.title = (m.title || '') + (m.event ? '\n' + m.event : '') + (m.deliveryCondition ? '\n完成標準：' + m.deliveryCondition : '') + (w.length ? '\n要等：' + w.join('、') + (g.any[m.id] && w.length > 1 ? '（任一完成即開）' : '') : '') + (rp(m) ? '\n' + rpSay(m) : '') + (onSay(m) ? '\n' + onSay(m) : '') + (bad ? '\n' + bad : '');
        b.setAttribute('aria-label', (i + 1) + '：' + name(m) + '（' + ICON[m.state] + '）' + (w.length ? '，要等' + w.join('、') : '')); b.onclick = function () { if (CVL && CVL.contains(b)) { cvShut(); var c0 = document.getElementById(m.id); if (c0) c0.scrollIntoView({ block: 'center' }); return; } pick(m.id, true); }; inn.append(b);
        var fo = flagOf(m); if (fo) { var f = el('p', 'nx-flag', '<i></i><span></span>'); $('span', f).textContent = '下一步：' + fo.text + (fo.pendingUpdate ? ' · 待更新' : ''); f.title = '下一個對外動作：' + fo.text; f.style.left = X(o) + 'px'; f.style.top = Y(o) - 34 + 'px'; f.style.maxWidth = Math.min(NW + (g.ms.length > 1 ? 30 : 160), full - X(o)) + 'px';   /* 畫布貼邊時（手機滿版層）小旗不超出畫布 */ inn.append(f); }
      });
      box._port.append(inn); box.classList.toggle('nx-wide', full > W + 4); cvSize(box, full, H);
    }
    var k = kin(g, pickMs), any = !!(pickMs && g.by[pickMs]); box.classList.toggle('nx-trace', any); $$('.nx-node', box).forEach(function (b) { var on = b.dataset.id === pickMs; b.classList.toggle('on', on); b.classList.toggle('kin', !!k[b.dataset.id]); b.setAttribute('aria-pressed', String(on)); }); $$('svg>path', box).forEach(function (p) { p.classList.toggle('kin', !!(k[p.dataset.a] && k[p.dataset.b])); });
  }
  // 改先後已改由產品頁站卡送出（乙2 單元 9 甲；dashboard.html rtOrderBox），這裏不再有只預覽、不存檔的控件
  // 路線圖畫布（計劃-定稿-第七稿第 7 節）：取代舊的單軸橫捲及隱藏游標。放大、縮小、整張放入畫面、全畫面（手機為滿版一層）；按住拖動（滑鼠、單指）、雙指縮放；
  // 畫布有焦點時鍵盤加減號縮放、方向鍵移動（按住 Ctrl／Cmd／Alt 不攔，滾輪不攔）。只改顯示：縮放 s 及位移 x、y 記在框上（box._v），資料變動重畫後照套回
  var CVT = function (k) { return ((window.SOS_NAMES || {}).ui || {})[k] || ''; }, CVL = null, CVV = { s: 1, x: 0, y: 0, cw: 0, ch: 0 };   // CVV：頁上那張圖的縮放及位移（產品整段重畫、框換了新的也照套回）
  function cvInit(box, layer) {
    var tools = el('div', 'cv-tools'), port = el('div', 'cv-port'), pts = {}, st = null; tools.setAttribute('role', 'toolbar'); tools.setAttribute('aria-label', CVT('cvBar'));
    tools.innerHTML = (layer ? '<button type="button" data-cv="close"><b aria-hidden="true">✕</b><span></span></button>' : '<span class="cv-tip"></span>') + '<button type="button" data-cv="out"><b aria-hidden="true">－</b><span></span></button><span class="cv-pct"></span><button type="button" data-cv="in"><b aria-hidden="true">＋</b><span></span></button><button type="button" data-cv="fit"><span></span></button>' + (layer ? '' : '<button type="button" data-cv="full"><span></span></button>');
    [['close', 'cvClose'], ['out', 'cvOut'], ['in', 'cvIn'], ['fit', 'cvFit'], ['full', 'cvFull']].forEach(function (q) { var b = $('[data-cv=' + q[0] + '] span', tools); if (b) b.textContent = CVT(q[1]); }); if ($('.cv-tip', tools)) $('.cv-tip', tools).textContent = CVT('cvTip');
    port.tabIndex = 0; port.setAttribute('role', 'group'); port.setAttribute('aria-label', CVT('cvTip')); box._port = port; box._tools = tools; box._v = layer ? { s: 1, x: 0, y: 0, cw: 0, ch: 0 } : CVV; box.append(tools, port);
    tools.addEventListener('click', function (e) { var b = e.target.closest('[data-cv]'), k = b && b.dataset.cv; if (k === 'in' || k === 'out') cvZoom(box, k === 'in' ? 1.25 : .8); else if (k === 'fit') { box._v.s = cvFitS(box); cvPut(box); if (!cvBig(box)) box.scrollIntoView({ block: 'nearest', behavior: 'instant' }); } else if (k === 'full') cvFull(box); else if (k === 'close') cvShut(); });
    box.addEventListener('click', function (e) { if (box._skip) { box._skip = 0; e.preventDefault(); e.stopPropagation(); } }, true);
    box.addEventListener('keydown', function (e) { if (e.ctrlKey || e.metaKey || e.altKey) return; var k = e.key, v = box._v, m = { ArrowLeft: [80, 0], ArrowRight: [-80, 0], ArrowUp: [0, 80], ArrowDown: [0, -80] }[k];
      if (k === '+' || k === '=' || k === 'Add') cvZoom(box, 1.25); else if (k === '-' || k === '_' || k === 'Subtract') cvZoom(box, .8); else if (m) { v.x += m[0]; v.y += m[1]; cvPut(box); } else if (k === 'Escape' && cvBig(box)) cvShut(); else return; e.preventDefault(); });
    // 鍵盤 Tab 到畫面外的站：瀏覽器會捲框；改為移位，保持同一種位移
    port.addEventListener('scroll', function () { if (port.scrollLeft || port.scrollTop) { box._v.x -= port.scrollLeft; box._v.y -= port.scrollTop; port.scrollLeft = port.scrollTop = 0; cvPut(box); } });
    var grab = function () { var ids = Object.keys(pts), v = box._v, r = port.getBoundingClientRect(), mv = !!(st && st.mv); if (!ids.length) { st = null; return; } var a = pts[ids[0]], b = pts[ids[1]]; st = b ? { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, s: v.s, x: v.x, y: v.y, mx: (a[0] + b[0]) / 2 - r.left, my: (a[1] + b[1]) / 2 - r.top, mv: mv } : { cx: a[0], cy: a[1], x: v.x, y: v.y, mv: mv }; };
    port.addEventListener('dragstart', function (e) { e.preventDefault(); });
    port.addEventListener('pointerdown', function (e) { if (e.button) return; pts[e.pointerId] = [e.clientX, e.clientY]; grab(); });
    port.addEventListener('pointermove', function (e) {
      if (!pts[e.pointerId] || !st) return; pts[e.pointerId] = [e.clientX, e.clientY]; var ids = Object.keys(pts), v = box._v, r = port.getBoundingClientRect();
      if (ids.length > 1 && st.d) { var a = pts[ids[0]], b = pts[ids[1]], s = cvS(box, st.s * (Math.hypot(a[0] - b[0], a[1] - b[1]) || 1) / st.d); v.x = (a[0] + b[0]) / 2 - r.left - (st.mx - st.x) * s / st.s; v.y = (a[1] + b[1]) / 2 - r.top - (st.my - st.y) * s / st.s; v.s = s; st.mv = 1; cvPut(box); return; }
      if (st.d) return; var dx = e.clientX - st.cx, dy = e.clientY - st.cy; if (!st.mv) { if (Math.hypot(dx, dy) < 6) return; st.mv = 1; } if (!box.classList.contains('cv-drag')) { box.classList.add('cv-drag'); try { port.setPointerCapture(e.pointerId); } catch (x) { } } v.x = st.x + dx; v.y = st.y + dy; cvPut(box);
    });
    var up = function (e) { if (!pts[e.pointerId]) return; delete pts[e.pointerId]; if (st && st.mv && !Object.keys(pts).length) { box._skip = 1; setTimeout(function () { box._skip = 0; }, 60); box.classList.remove('cv-drag'); } grab(); };
    port.addEventListener('pointerup', up); port.addEventListener('pointercancel', up);
  }
  // 框高：畫布不高過上限（視窗 72%，最少 420）就與畫布同高（同改前）；全畫面及滿版層由樣式填滿
  function cvSize(box, cw, ch) { var v = box._v; v.cw = cw; v.ch = ch; box._port.style.height = cvBig(box) ? '' : Math.min(ch, Math.max(420, Math.round(innerHeight * .72))) + 'px'; cvPut(box); }
  function cvBig(box) { return !!box.closest('.cv-layer'); }
  function cvFitS(box) { var v = box._v, p = box._port; return v.cw && v.ch ? Math.min(1, p.clientWidth / v.cw, p.clientHeight / v.ch) : 1; }
  function cvS(box, s) { return Math.max(Math.min(.5, cvFitS(box)), Math.min(2.5, s)); }
  // 套用並收限：畫布比框細就置中；比框大就不可拖到露出邊外
  function cvPut(box) {
    var v = box._v, p = box._port, pw = p.clientWidth, ph = p.clientHeight, w = v.cw * v.s, h = v.ch * v.s, inn = $('.nx-netin', p), t = $('.cv-pct', box._tools);
    v.x = Math.round(w <= pw ? (pw - w) / 2 : Math.min(0, Math.max(pw - w, v.x))); v.y = Math.round(h <= ph ? (ph - h) / 2 : Math.min(0, Math.max(ph - h, v.y)));
    if (inn) inn.style.transform = 'translate(' + v.x + 'px,' + v.y + 'px) scale(' + v.s + ')'; if (t) set(t, Math.round(v.s * 100) + '%');
  }
  function cvZoom(box, f) { var v = box._v, p = box._port, cx = p.clientWidth / 2, cy = p.clientHeight / 2, s = cvS(box, v.s * f); v.x = cx - (cx - v.x) * s / v.s; v.y = cy - (cy - v.y) * s / v.s; v.s = s; cvPut(box); }
  // 全畫面（電腦）：把同一個框搬入固定滿版一層（同手機），再請瀏覽器全畫面；瀏覽器不准（例如無頭）時仍是滿版一層。退出（按鈕、Esc、瀏覽器退出全畫面）即搬回原位
  function cvFull(box) {
    if (CVL) return cvShut(); cvLayer(box); box.classList.add('cv-full');
    if (CVL.requestFullscreen) CVL.requestFullscreen().then(function () { if (CVL) CVL._fs = 1; }, function () { });
  }
  function cvMode(box) { var b = $('[data-cv=full] span', box._tools); if (b) set(b, CVT(cvBig(box) ? 'cvFullExit' : 'cvFull')); cvSize(box, box._v.cw, box._v.ch); }
  document.addEventListener('fullscreenchange', function () { if (!document.fullscreenElement && CVL && CVL._fs) cvShut(); });
  // 手機（≤760，產品不出路線圖面板）：站卡之上一粒「看路線圖」，打開固定滿版一層（高過頁頭），內有同一張路線圖及控制、關閉按鈕
  function cvPhone(g) {
    var grp = $$('.grp').filter(function (x) { return $('.mcard', x); })[0]; if (!grp) return; var o = $('.cv-mopen');
    if (!o) { o = el('button', 'cv-mopen'); o.type = 'button'; o.dataset.cv = 'open'; o.onclick = cvOpen; } if (o.nextElementSibling !== grp) grp.before(o); set(o, CVT('cvOpen'));
    if (CVL) net(CVL, g);
  }
  function cvLayer(box) { CVL = el('div', 'cv-layer', '<div class="nx-views"></div>'); CVL.setAttribute('role', 'dialog'); CVL.setAttribute('aria-modal', 'true'); CVL.setAttribute('aria-label', CVT(box ? 'cvFull' : 'cvOpen')); CVL._back = document.activeElement; if (box) { CVL._home = box.parentNode; CVL._box = box; CVL.firstChild.append(box); } document.body.append(CVL); document.documentElement.classList.add('cv-lock'); if (box) { cvMode(box); later(); box._port.focus(); } }
  function cvOpen() { if (CVL) return; cvLayer(null); path(); var b = $('.nx-net', CVL); if (b) b._port.focus(); }
  function cvShut() { if (!CVL) return; var L = CVL, back = L._back, box = L._box; CVL = null; if (document.fullscreenElement === L) document.exitFullscreen().catch(function () { }); var home = $('.nx-map-panel .nx-views') || L._home; if (box && home) { home.append(box); box.classList.remove('cv-full'); cvMode(box); later(); } L.remove(); document.documentElement.classList.remove('cv-lock'); if (back && back.focus && back.isConnected) back.focus(); }

  // 時間線：每站一行；條＝由開始到目標日，空心條＝要等前面的站完成才開始；細線＝等哪一站
  function lines(P, g) {
    var box = $('.nx-time', P), W; if (!box) { box = el('div', 'nx-time'); $('.nx-views', P).append(box); } W = box.clientWidth - 56;
    var t0 = today0(), mine = function (m) { return (DATA.tasks || []).filter(function (t) { return t.owner === 'founder' && t.dueAt && !t.recentlyCancelled && t.milestoneId === m.id && t.column !== 'done'; }); }, due = function (m) { return (DATA.todo || []).filter(function (t) { return t.milestoneId === m.id && t.due; }); };
    var old = DATA.milestones.filter(function (m) { return m.archivedAt || m.pathStatus === 'retired'; }), iv = iso(DATA.interviews && DATA.interviews.nextOn), key = JSON.stringify([W, DATA.today, g.deps, iv, g.any, g.ms.concat(old).map(function (m) { return [m.id, name(m), m.state, m.startedAt, m.targetDate, m.route || '', !!m.targetDateTentative, mine(m).map(function (t) { return t.title + t.dueAt; }), due(m).map(function (t) { return t.text + t.due; })]; })]);
    if (box.dataset.key !== key) {
      box.dataset.key = key; box.textContent = ''; var all = [t0], LX = 214, RH = 58, TOP = 92;
      g.ms.forEach(function (m) { [m.startedAt, m.targetDate].concat(mine(m).map(function (t) { return t.dueAt; }), due(m).map(function (t) { return t.due; })).forEach(function (z) { var d = iso(z); if (d) all.push(d); }); });
      var lo = new Date(Math.min.apply(null, all)), hi = new Date(Math.max.apply(null, all)); lo = new Date(lo.getFullYear(), lo.getMonth(), lo.getDate() - 2); hi = new Date(hi.getFullYear(), hi.getMonth(), hi.getDate() + 3); var span = Math.max(14, gap(lo, hi)), px = function (d) { return LX + gap(lo, d) / span * (W - LX - 130); };
      var inn = el('div', 'nx-tin'), rows = g.ms.length + (iv ? 1 : 0), H = TOP + rows * RH + (old.length ? 14 : 0), put = function (c, x, y, w, tt, txt) { var e = el('span', c); e.style.left = x + 'px'; e.style.top = y + 'px'; if (w != null) e.style.width = Math.max(10, w) + 'px'; if (tt) e.title = tt; if (txt) e.textContent = txt; inn.append(e); return e; }; inn.style.height = H + 'px';
      var st = span <= 100 ? 7 : span <= 210 ? 14 : 30; for (var k = 0; k <= span; k += st) { var dk = new Date(lo.getFullYear(), lo.getMonth(), lo.getDate() + k); put('tk', px(dk), 0, null, '', (dk.getMonth() + 1) + '/' + dk.getDate()); }
      var row = {}, end = {}, beg = {}, svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('width', W); svg.setAttribute('height', H); inn.append(svg);
      g.ms.forEach(function (m, i) { row[m.id] = TOP + i * RH; }); var fin = function (id) { if (end[id]) return end[id]; var m = g.by[id], d = iso(m.targetDate), b = g.deps[id].reduce(function (k, z) { var e = fin(z); return e > k ? e : k; }, t0); return end[id] = d || b; };
      g.ms.forEach(function (m, i) {
        var y = row[m.id], s = iso(m.startedAt), d = iso(m.targetDate), w = g.deps[m.id], go = m.state !== 'not_started', a = go ? s || t0 : w.reduce(function (k, z) { var e = fin(z); return e > k ? e : k; }, t0), b = el('button', 'nm' + (m.id === pickMs ? ' on' : ''), '<u></u><span></span>'); beg[m.id] = a; b.type = 'button'; b.dataset.id = m.id; b.style.top = y + 'px'; $('u', b).textContent = i + 1; $('span', b).textContent = name(m); b.title = m.title || ''; b.onclick = function () { pick(m.id, true); }; inn.append(b);
        put('ln', 0, y + RH - 2, W); if (!d) { put('un', px(a) + 6, y + 12, null, '', rp(m) ? rpSay(m) : '未定日子'); } else {
          if (d < a) a = d; put('bar ' + (m.state === 'done' ? 'done' : go ? 'go' : 'wait'), px(a), y + 14, px(d) - px(a), go ? '進行期間 ' + cmd(a) + ' 至 ' + cmd(d) : (w.length ? '要等「' + w.map(function (z) { return name(g.by[z]); }).join('」「') + '」' + (g.any[m.id] && w.length > 1 ? '任一' : '') + '完成才開始' : '未開始，不用等別的站') + '，目標 ' + cmd(d)); if (d < t0 && m.state !== 'done') put('bar late', px(d), y + 14, px(t0) - px(d), '已過目標日 ' + gap(d, t0) + ' 日');
          put('dia' + (m.targetDateTentative ? ' tent' : '') + (m.state === 'done' ? ' done' : ''), px(d), y + 27, null, '目標日 ' + cmd(d)); put('tip', px(d) + 16, y + 14, null, '', cmd(d) + (m.targetDateTentative ? '（暫定）' : '') + (rp(m) ? '（' + rpSay(m) + '）' : ''));
        }
        mine(m).forEach(function (t) { put('you', px(iso(t.dueAt)), y + 37, null, '你的行動：' + t.title + '　' + cmd(t.dueAt)); }); due(m).forEach(function (t) { put('dl' + (iso(t.due) < t0 ? ' od' : ''), px(iso(t.due)), y + 5, null, '決定期限 ' + cmd(t.due) + '：' + t.text); });
      });
      var dr = ''; g.ms.forEach(function (m) { g.deps[m.id].forEach(function (d) { var x1 = px(fin(d)), y1 = row[d] + 40, x2 = px(beg[m.id]), y2 = row[m.id] + 12; if (g.by[d].targetDate) dr += 'M' + x1 + ' ' + y1 + 'V' + (y2 - 9) + (Math.abs(x1 - x2) > 2 ? 'H' + x2 : '') + 'V' + y2; }); }); svg.innerHTML = '<path d="' + dr + '" fill="none" stroke="#a08d76" stroke-width="1.6" stroke-linejoin="round" opacity=".7"/>';
      if (iv) { var yi = TOP + g.ms.length * RH, n2 = el('span', 'nm iv', '訪問日'); n2.style.top = yi + 'px'; inn.append(n2); for (var q = -6; q < 40; q++) { var di = new Date(iv.getFullYear(), iv.getMonth(), iv.getDate() + q * 7); if (di >= lo && di <= hi) put('visit', px(di), yi + 16, null, '訪問 ' + cmd(di)); } }
      var td = put('now', px(t0), 34, null, '今日 ' + cmd(t0)); td.style.height = H - 34 + 'px'; td.innerHTML = '<i></i><b>今日 ' + cmd(t0) + '</b>'; box.append(inn);
      box.append(el('p', 'nx-tkey', '<span><i class="bar go"></i>進行期間</span><span><i class="bar wait"></i>等前面完成才開始</span><span><i class="dia"></i>目標日</span><span><i class="dia tent"></i>暫定目標日</span><span><i class="you"></i>你的行動</span><span><i class="dl"></i>決定期限</span>' + (iv ? '<span><i class="visit"></i>訪問日</span>' : '')));
    }
    $$('button.nm', box).forEach(function (b) { b.classList.toggle('on', b.dataset.id === pickMs); });
  }
  function path() {
    var P = $('#pmap,#timeline') && $('#pmap,#timeline').closest('.panel'), g = $('.grp'), cards = g ? $$('.mcard', g) : [];
    if (P && cards.length && DATA) {
      var G0 = plan(); if (!G0.ms.length) return; P.classList.add('nx-map-panel'); g.classList.add('nx-main');
      if (!$('.nx-views', P)) {
        var s = el('div', 'nx-seg', '<button type="button" data-v="map">路線圖</button><button type="button" data-v="time">時間線</button>'); s.setAttribute('role', 'group'); s.setAttribute('aria-label', '顯示方式'); $$('button', s).forEach(function (b) { b.onclick = function () { pview = b.dataset.v; path(); }; }); P.append(s);
        P.append(el('div', 'nx-facts')); P.append(el('div', 'nx-views')); P.append(el('div', 'nx-gone'));
      }
      $$('.nx-seg button', P).forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.v === pview)); }); P.dataset.v = pview; set($('.ph h2', P), pview === 'map' ? '業務路徑圖' : '時間線');
      // 乙2 單元 9 甲：兩站上限已取消（需求 F13），拿走「並行 n／2」及超限、第二站未確認三句
      var F = $('.nx-facts', P), na = DATA.nextAction, RI = DATA.routeInfo, U = (window.SOS_NAMES || {}).ui || {}, fk = G0.unconf + '|' + (na && [na.text, na.milestoneId]) + '|' + (RI && RI.noPrepare); if (F.dataset.k !== fk) { F.dataset.k = fk; F.textContent = ''; if (na && na.text) { var p2 = el('span'); p2.textContent = '⚑ 下一個對外動作：' + na.text + (na.milestoneId ? '' : U.rtUnassigned || '（未歸屬）'); F.append(p2); } if (RI && RI.noPrepare) { var p3 = el('span', 'warn'); p3.textContent = RI.noPrepare; F.append(p3); } if (G0.unconf) { var a1 = el('a'); a1.href = '/proofread.html'; a1.textContent = '次序未確認，按此確認或調整'; F.append(a1); } }
      var gone = DATA.milestones.filter(function (m) { return m.archivedAt || m.pathStatus === 'retired'; }), Q = $('.nx-gone', P), qk = 'k' + gone.map(function (m) { return m.id + !!m.archivedAt; }).join(); if (Q.dataset.k !== qk) { Q.dataset.k = qk; Q.textContent = ''; Q.append(el('p', 'nx-mkey', '<span><u class="go"></u>正在進行</span><span><u class="wt"></u>等待</span><span><u class="no"></u>受阻</span><span><u class="ok"></u>已完成</span><span><u></u>未開始</span><span><u class="li"></u>會合時最遲完成的一站</span>')); gone.forEach(function (m) { var b = el('button', '', '<i>×</i><s></s><small></small>'); b.type = 'button'; $('s', b).textContent = name(m); $('small', b).textContent = m.archivedAt ? '已停做' : '已撤'; b.title = m.retiredReason || ''; b.onclick = function () { var c = document.getElementById(m.id), v = c && $$('button', c).filter(function (x) { return tx(x) === '查看'; })[0], z = $('#n3-stopped'); if (v) v.click(); else if (z) z.scrollIntoView({ block: 'center', behavior: 'smooth' }); }; Q.append(b); }); }
      var big = innerWidth > 760; if (big) { (pview === 'map' ? net : lines)(P, G0); } else cvPhone(G0);
      var box = $('.cards', g), many = cards.length > 3; if (many && !box._nx) { box.classList.add('nx-cards'); rail(box, true, 'ms'); }
      cards.forEach(function (c) { var i = G0.ms.findIndex(function (m) { return m.id === c.id; }), m = G0.ms[i]; if (!m) return; c.dataset.n = i + 1; c.classList.toggle('nx-now', m.state !== 'not_started' && m.state !== 'done'); c.classList.toggle('nx-pick', c.id === pickMs); var dl = $('dl', c), w = G0.deps[c.id].map(function (d) { return name(G0.by[d]); }), t = w.length ? w.join('、') : '不用等，可以先做'; if (dl && m.state !== 'done' && !m.route) { var e = $('.nx-wait', dl); if (!e) { dl.append(el('dt', 'nx-wait', '要等'), el('dd', 'nx-waitv')); } var v = $('.nx-waitv', dl); if (!$('span', v)) v.innerHTML = '<span></span>'; set($('span', v), t); } });
    } else if (!P && cards.length && DATA && innerWidth <= 760) { var G1 = plan(); if (G1.ms.length) cvPhone(G1); }
    sched();
  }

  // 業績報告：收據頂圖、本月四格、每月收支圖、現金可撐多久、待處理、三張小結、紀錄表。由 build9.mjs 放入 nx.js 的 #MONEY#。
  // 金額全部用 /api/money 已算好的數（退款、作廢、注資、外幣由產品處理），這裏只排版，不另計。
  var MON = null, mMonth = null, mHover = null, mMore = 20, formOn = 0;
  function cash(c, cur) { var n = Number(c || 0), a = Math.abs(Math.trunc(n)), d = a % 100; return (n < 0 ? '−' : '') + ({ HKD: 'HK$', USD: 'US$', TWD: 'NT$', CNY: 'RMB ' }[cur || MON && MON.mainCurrency || 'HKD'] || (cur || '') + ' ') + Math.floor(a / 100).toLocaleString('en-US') + (d ? '.' + ('0' + d).slice(-2) : ''); }
  function mon(s) { return s ? +s.slice(5, 7) + ' 月' : ''; }
  function moneyOn() { return !!(MON && MON.cur && MON.trend && MON.records && MON.records.length && $('.mny-kpis')); }
  // 頂部收據
  function slip() {
    var say = $('.nx-room .nx-say'); if (!say) return; var s = $('.nx-slip', say), on = !!(MON && MON.cur && MON.records && MON.records.length), key = on ? [MON.month, MON.today, MON.cur.income, MON.cur.expense, MON.cur.net].join('|') : 'none';
    if (!s) { s = el('div', 'nx-slip'); $('p', say).after(s); } if (s.dataset.k !== key) { s.dataset.k = key; s.innerHTML = on ? '<div><span>本月收入</span><i></i><b></b></div><div><span>本月支出</span><i></i><b></b></div><div class="sum"><span>本月淨額</span><i></i><b></b></div>' : ''; if (on) [MON.cur.income, MON.cur.expense, MON.cur.net].forEach(function (v, i) { $$('b', s)[i].textContent = cash(v); }); }
    var g = $('#mny-give-receipt'), go = $('.go', say), a = $('.nx-give', go); if (g && !a) { a = el('button', 'nx-give'); a.type = 'button'; a.onclick = function (e) { e.stopPropagation(); var z = $('#mny-give-receipt'); if (z) z.click(); }; go.append(a); } if (a) { set(a, g ? tx(g) : ''); a.style.display = g ? '' : 'none'; }
  }
  // 未有紀錄：三個開始方法。按鈕都是頁上原有那幾粒
  function begin(P) {
    if ($('.nx-start', P) || $('#mny-unreadable', P)) return; var s = el('div', 'nx-start', '<h2>由哪一樣開始？</h2><div class="three"><section>' + prop(1) + '<h3>自己記一筆</h3><p>填金額、日期和對方，按「入帳」即計入本月。</p><button type="button">記一筆</button></section><section>' + prop(2) + '<h3>把收據交給 Zero</h3><p>影一張相或放入檔案。Zero 讀出金額，你確認後才入帳。</p><button type="button">把收據交給 Zero</button></section><section class="run">' + prop(5) + '</section></div>'); var b = $$('button', s); b[0].onclick = press('#mny-add-open'); if (phoneHide($('#mny-add-open'))) b[0].classList.add('pc-only'); b[1].onclick = press('#mny-give-receipt'); if (phoneHide($('#mny-give-receipt'))) b[1].classList.add('pc-only'); var r = $('.mny-runway', P); if (r) $('.run', s).append(r); else $('.run', s).style.display = 'none'; var w = $('#mny-waiting-go', P); P.append(s); if (w) { var q = el('p', 'wait'); q.append(w); $('h2', s).after(q); }
  }
  function chart(box) {
    var T = MON.trend, sel = mMonth || MON.month, W = box.clientWidth, key = JSON.stringify([T, W, MON.month]); var c = $('.nx-bars', box);
    if (!c || c.dataset.key !== key) {
      if (c) c.remove(); c = el('div', 'nx-bars'); c.dataset.key = key; var max = Math.max.apply(null, T.map(function (t) { return Math.max(t.income, t.expense); }).concat([100])), raw = max / 100 / 4, p = Math.pow(10, Math.floor(Math.log10(raw))), st = [1, 2, 2.5, 5, 10].map(function (k) { return k * p; }).filter(function (k) { return k >= raw; })[0], top = Math.ceil(max / 100 / st) * st, H = 216, h = '';
      for (var y = 0; y <= top + 1e-9; y += st) h += '<span class="ax" style="bottom:' + (y / top * H + 34) + 'px"><i>' + Math.round(y).toLocaleString('en-US') + '</i></span>'; c.innerHTML = h + '<div class="cols"></div>'; c.style.height = H + 60 + 'px';
      T.forEach(function (t) { var b = el('button', '', '<span class="pair"><i class="in"></i><i class="out"></i></span><small></small>'), px = function (v) { return Math.max(v > 0 ? 3 : 0, v / 100 / top * H) + 'px'; }; b.type = 'button'; b.dataset.m = t.month; $('.in', b).style.height = px(t.income); $('.out', b).style.height = px(t.expense); $('small', b).textContent = mon(t.month) + (t.month === MON.month ? '（至今）' : ''); b.setAttribute('aria-label', mon(t.month) + '：收入 ' + cash(t.income) + '，支出 ' + cash(t.expense) + '，淨額 ' + cash(t.net)); b.onclick = function () { mMonth = t.month; mMore = 20; money(); }; b.onpointerenter = function (e) { if (e.pointerType === 'mouse') { mHover = t.month; money(); } }; b.onpointerleave = function () { mHover = null; money(); }; $('.cols', c).append(b); });
      $('.nx-mread', box).before(c);
    }
    $$('.cols button', c).forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.m === sel)); });
    var t = T.filter(function (x) { return x.month === (mHover || sel); })[0] || T[T.length - 1], R = $('.nx-mread', box); $$('b', R).forEach(function (b, i) { set(b, [mon(t.month) + (t.month === MON.month ? '至今' : ''), cash(t.income), cash(t.expense), cash(t.net), String(t.payers)][i]); });
  }
  function money() {
    slip(); var P = $('.mny-page'), fm = $('#app>.mny-form,#app .panel.mny-form,#app .panel .mny-form'), top = fm && !fm.closest('tr') ? fm.closest('.panel') || fm : null; if (top && !formOn) { formOn = 1; setTimeout(function () { var r = top.getBoundingClientRect(); if (r.top > innerHeight * .45 || r.top < 100) window.scrollBy({ top: r.top - 130, behavior: 'smooth' }); }, 60); } if (!top) formOn = 0; if (!P) return; var empty = $('.mny-empty', P); P.classList.toggle('nx-none', !!empty); if (empty) { begin(P); return; } if (!moneyOn()) return;
    var A = $('.mny-kpis', P).closest('.panel'); A.classList.add('nx-mtop'); P.classList.add('nx-mon'); set($('.mny-head h2', A), mon(MON.month)); set($('.mny-head p', A), '1 日至今日，與上月同一段日子比較');
    var two = $('.nx-two', A); if (!two) {
      two = el('div', 'nx-two', '<section class="nx-chart"><header><h3>每月收支</h3><p class="key"><span><i class="in"></i>收入</span><span><i class="out"></i>支出</span></p></header><dl class="nx-mread"><div><dt>月份</dt><dd><b></b></dd></div><div><dt>收入</dt><dd><b></b></dd></div><div><dt>支出</dt><dd><b></b></dd></div><div><dt>淨額</dt><dd><b></b></dd></div><div><dt>付款客戶</dt><dd><b></b></dd></div></dl></section><div class="nx-side"></div>'); $('.mny-kpis', A).after(two);
      var side = $('.nx-side', two), run1 = $('.mny-runway', A), todo = $$('.panel', P).filter(function (x) { return $('#mny-evidence-go,#mny-waiting-go,#mny-unreadable', x) && x !== A; })[0]; if (run1) side.append(run1); if (todo) { todo.classList.add('nx-mtodo'); side.append(todo); } else { var ok = el('section', 'nx-mtodo', '<h2>待處理</h2><p>沒有要處理的紀錄。</p>'); side.append(ok); }
      $$('.mny-kpi', A).forEach(function (k, i) { k.classList.add('k' + i); });
      $$(':scope>.panel', P).forEach(function (x) { if (x !== A && x.id !== 'mny-records' && !tx($('.mny-list', x) || x).length) x.classList.add('nx-off'); });
    }
    chart($('.nx-chart', two));
    // 支出類別：加比例條。次序與 MON.categories 相同
    var G = $('.mny-grid', P); if (G) { var C = G.children[1], sum = (MON.categories || []).reduce(function (s, c) { return s + Math.max(0, c.totalCents); }, 0); G.classList.add('nx-mgrid'); G.children[0].classList.add('cust'); C.classList.add('cat'); $$('.mny-item', C).forEach(function (r, i) { var c = MON.categories[i]; if (c && sum) r.style.setProperty('--w', Math.round(Math.max(0, c.totalCents) / sum * 100) + '%'); }); [].forEach.call(G.children, function (x) { var l = $('.mny-list', x); if (l && !l.children.length) l.append(el('p', 'nx-nil', x === C ? '本月未有支出。' : '付款的客戶都已在聯絡人內。')); }); var pl = $$(':scope>.panel', P).filter(function (x) { var t = $('h2', x); return t && /計劃與實際/.test(tx(t)); })[0]; if (pl && pl.parentNode !== G) G.append(pl); }
    records($('#mny-records'));
  }
  // 紀錄表：按月份看；一次最多列 20 筆，按一下再看。產品原有五個篩選照用
  function records(R) {
    if (!R) return; var chip = $('.mny-chip.on', R), kind = chip ? $$('.mny-chip', R).indexOf(chip) : 0, month = kind === 0 || kind === 4 ? mMonth : null, bar = $('.nx-months', R), ms = MON.trend.slice().reverse(), by = {}; MON.records.forEach(function (r) { by[r.id] = r; });
    if (!bar) { bar = el('div', 'nx-months'); bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', '按月份看紀錄'); [null].concat(ms.map(function (t) { return t.month; })).forEach(function (m) { var b = el('button'); b.type = 'button'; b.dataset.m = m || ''; b.textContent = m ? mon(m) : '全部月份'; b.onclick = function () { mMonth = m; mMore = 20; money(); }; bar.append(b); }); $('.mny-table', R).before(bar); }
    var off = !(kind === 0 || kind === 4); bar.classList.toggle('off', off); $$('button', bar).forEach(function (b) { b.disabled = off; b.setAttribute('aria-pressed', String((b.dataset.m || null) === (month || null))); });
    var rows = $$('tr.mny-record', R), n = 0; rows.forEach(function (tr) { var s = $('summary', tr), r = s && by[s.id.replace('mny-menu-', '')], m = r ? r.date.slice(0, 7) : null, show = !month || (m ? m === month : parseInt(tx($('.c-date', tr)), 10) === +month.slice(5, 7)); if (show) n++; var hide = !show || n > mMore; tr.classList.toggle('nx-hide', hide); tr.classList.toggle('in', !!r && r.dir === 'in' && !r.refund); if (r && r.category === 'funding') tr.classList.add('fund'); var nx = tr.nextElementSibling; if (nx && !nx.classList.contains('mny-record')) nx.classList.toggle('nx-hide', hide); });
    var f = $('.nx-more', R); if (!f) { f = el('div', 'nx-more', '<span></span><button type="button">再看 20 筆</button>'); $('button', f).onclick = function () { mMore += 20; money(); }; R.append(f); } set($('span', f), n ? '列出 ' + Math.min(n, mMore) + ' 筆，共 ' + n + ' 筆' : '這一段沒有紀錄。'); $('button', f).style.display = n > mMore ? '' : 'none';
  }

  // 團隊：一張「誰做甚麼」（你、每位成員、Zero 各一格，人和事合在一起）及工作看板。由 build9.mjs 放入 nx.js 的 #TEAM#。
  // 資料＝/api/dashboard 的 tasks、milestones、people、parallel；成員卡、更正選單、新增及看板都是頁上原有那幾件。
  var tOpen = {}, kOpen = {};
  function openOf(f) { return (DATA.tasks || []).filter(function (t) { return t.owner === 'founder' && !t.recentlyCancelled && t.column !== 'done' && f(t); }).sort(function (a, b) { return String(a.dueAt || '9999').localeCompare(String(b.dueAt || '9999')); }); }
  function jobs(box, list, id) {
    var key = JSON.stringify([list.map(function (t) { return [t.title, t.dueAt, t.ownerLeft, t.milestoneId]; }), !!tOpen[id], DATA.today]), w = $('.nx-jobs', box); if (w && w.dataset.k === key) return; if (!w) { w = el('div', 'nx-jobs'); var f = $('.foot', box); if (f) f.before(w); else box.append(w); } w.dataset.k = key; w.textContent = '';
    if (!list.length) { w.append(el('p', 'nil', '沒有未完成的工作')); return; } var ul = el('ul'), t0 = today0(), max = tOpen[id] ? 99 : 4;
    list.slice(0, max).forEach(function (t) { var d = iso(t.dueAt), n = d ? gap(t0, d) : null, li = el('li', n != null && n < 0 ? 'late' : '', '<time></time><span></span>'); $('time', li).textContent = !d ? '未定日子' : n < 0 ? '逾期 ' + -n + ' 日' : n === 0 ? '今日' : cmd(d); $('span', li).textContent = t.title; if (d) li.title = cmd(d); if (t.ownerLeft) { var s = el('small'); s.textContent = '原由' + (t.formerOwner || '已離開的成員') + '負責'; li.append(s); } ul.append(li); }); w.append(ul);
    if (list.length > 4) { var b = el('button', 'nx-all'); b.type = 'button'; b.textContent = tOpen[id] ? '收起' : '另有 ' + (list.length - 4) + ' 項'; b.onclick = function () { tOpen[id] = !tOpen[id]; team(); }; w.append(b); }
  }
  function team() {
    var A = $('#team-members'); if (!A || !DATA || !DATA.tasks) return; A.classList.add('nx-who-band'); var h = $('h2', A); if (!$('.nx-h', h)) { $$('.kind-tag', h).forEach(function (x) { x.classList.add('nx-off2'); }); [].slice.call(h.childNodes).forEach(function (n) { if (n.nodeType === 3) n.data = ''; }); h.append(el('span', 'nx-h', '誰做甚麼')); }
    var G = $('.mem-grid', A); if (!G) { G = el('div', 'mem-grid nx-made'); var em = $('p.empty', A); if (em) em.before(G); else A.append(G); }
    // 你
    var me = $('.nx-me', G); if (!me) { me = el('div', 'mem nx-me', '<h4>你<span class="tag">創辦人</span></h4><div class="role">沒有交給別人的事，都在你這裏</div>'); G.prepend(me); } jobs(me, openOf(function (t) { return !t.assigneeId; }), 'me');
    // 成員：在原有卡上加工作清單
    $$('.mem[data-actor]', G).forEach(function (m) { jobs(m, openOf(function (t) { return t.assigneeId === m.dataset.actor; }), m.dataset.actor); var dt = $$('dt', m)[1]; if (dt) { dt.classList.add('nx-off2'); dt.nextElementSibling.classList.add('nx-off2'); } });
    // Zero
    var z = $('.nx-zero', G), ai = (DATA.tasks || []).filter(function (t) { return t.owner !== 'founder' && !t.recentlyCancelled; }), n = function (c) { return ai.filter(function (t) { return t.column === c; }).length; }, zk = ['doing', 'waiting', 'blocked', 'review', 'todo'].map(n).join(), R = $('#team-roles');
    if (!z) { z = el('div', 'mem nx-zero', '<h4><i></i>Zero<span class="tag">AI，不是真人</span></h4><div class="role"></div><dl class="nx-cnt"></dl>'); G.append(z); } var say = R ? $$('p', R).map(tx).filter(Boolean).join('') : ''; set($('.role', z), say.replace(/^全部由 Zero 做，不是真人。/, '').replace(/每日工作由 Zero 直接做。$/, '每日工作由 Zero 直接做。'));
    if (z.dataset.k !== zk) { z.dataset.k = zk; $('.nx-cnt', z).innerHTML = [['doing', '進行中'], ['review', '待你驗收'], ['waiting', '待你回覆'], ['blocked', '受阻'], ['todo', '未開始']].map(function (p) { return '<div class="nx-c-' + p[0] + (n(p[0]) ? '' : ' nx-c-0') + '"><dt>' + p[1] + '</dt><dd>' + n(p[0]) + '</dd></div>'; }).join(''); }
    // 未有成員：留一格講怎樣加人
    var em2 = $(':scope>p.empty', A), add = $('#team-add-open', A); if (em2 && !$('.nx-hire', G)) { var c = el('div', 'mem nx-hire', '<h4>還未有團隊成員</h4><p></p>'); $('p', c).textContent = tx(em2).replace(/^聯絡人還沒有團隊成員。/, ''); if (add) { var b = el('button'); b.type = 'button'; b.textContent = tx(add); b.onclick = press('#team-add-open'); if (phoneHide(add)) b.classList.add('pc-only'); c.append(b); } me.after(c); em2.classList.add('nx-off2'); }
    // 沒有人接手的里程碑照樣要見到；其餘兩段內容已在各格內
    var own = $('#team-ownership'), no = own ? $$('tr', own).filter(function (r) { return $('td.no', r); }).map(function (r) { return tx(r.children[1]); }) : [], W = $('.nx-noone', A); if (no.length) { if (!W) { W = el('p', 'nx-noone'); G.before(W); } set(W, '⚠ 目前沒有人接手：' + no.join('、')); } else if (W) W.remove(); ['#team-ownership', '#team-work', '#team-roles'].forEach(function (s) { var e = $(s); if (e) e.classList.add('nx-off2'); });
    var ed = $('#team-add,#scope-dlg'); if (ed && !ed._nx) { ed._nx = 1; setTimeout(function () { var r = ed.getBoundingClientRect(); if (r.top < 100 || r.top > innerHeight * .6) window.scrollBy({ top: r.top - 130, behavior: 'smooth' }); }, 60); }
    board2();
  }
  // 看板：沒有工作的欄收窄；每欄先列 4 件；負責人用按鈕揀
  function board2() {
    var K = $('#kanban'); if (!K) { var pe = $$('#app>.panel').filter(function (x) { return /工作看板/.test(tx($('h2', x) || el('i'))); })[0]; if (pe) pe.classList.add('nx-board'); return; } var P = K.closest('.panel'); P.classList.add('nx-board');
    var sel = $('#kb-owner', P); if (sel && !$('.nx-own', P)) { var w = el('div', 'nx-own'); w.setAttribute('role', 'group'); w.setAttribute('aria-label', '看誰的工作'); [].forEach.call(sel.options, function (o) { var b = el('button'); b.type = 'button'; b.textContent = o.textContent; b.setAttribute('aria-pressed', String(o.value === sel.value)); b.onclick = function () { var s = $('#kb-owner'); s.value = o.value; s.dispatchEvent(new Event('change')); }; w.append(b); }); sel.closest('label').classList.add('nx-off2'); $('.ph', P).append(w); var l2 = $('#kb-ms', P); if (l2) w.after(l2.closest('label')); }
    $$('.kcol', K).forEach(function (c) {
      var id = c.dataset.col, cards = $$('.kcard', c), b = $('.nx-all', c); c.classList.toggle('nx-thin', !cards.length); cards.forEach(function (k, i) { k.classList.toggle('nx-hide2', !kOpen[id] && i > 3); $$('small', k).forEach(function (s) { if (tx(s) === '完成需你確認') s.classList.add('nx-off2'); }); });
      if (cards.length > 4) { if (!b) { b = el('button', 'nx-all'); b.type = 'button'; b.onclick = function () { kOpen[id] = !kOpen[id]; team(); }; cards[cards.length - 1].after(b); } set(b, kOpen[id] ? '收起' : '另有 ' + (cards.length - 4) + ' 件'); }
    });
    if (!K._nx && innerWidth > 760 && K.scrollWidth > K.clientWidth + 8) { K.classList.add('nx-cards'); rail(K, true, 'kb'); }
  }

  // 紀錄：四個清單（輸入清單、決定、全部事件、全部工作）同一個外形。由 build9.mjs 放入 nx.js 的 #LOG#。
  // 全部事件、全部工作：用 /api/dashboard 已有的資料按日重排（原有搜尋、類型照留，加「誰做」、搜尋不分大小寫、一次 30 件）；輸入清單、決定：原有元素改排法。
  var LF = { q: '', who: '', type: '', n: 30, list: '' }, LNAME = { inputs: '輸入清單', meetings: '會議紀錄', decisions: '決定', events: '全部事件', work: '全部工作' }, LSAY = { inputs: '你交給 Zero 的每一件事，去到哪一步。', meetings: '你在 AI 工具用「轉會議紀錄」交給 Zero 的會議。靠會議紀錄檔頂部的標示行辨認；認不出的仍在「輸入清單」。', decisions: '每次確認都會記下：Zero 原本建議、你的答案，以及 Zero 隨後的工作。', events: '公司發生過的事，由新到舊。', work: '每件工作最後一次更新，由新到舊。' };
  function dayName(d) { var n = gap(d, today0()); return n === 0 ? '今日' : n === 1 ? '昨日' : cmd(d); }
  function log() {
    var bar = $('#log-filters'), app = $('#app'); if (!bar || !app) return; var old1 = bar.closest('.panel'); if (old1) old1.before(bar); var on = $('[aria-current]', bar), cur1 = on ? on.dataset.logf : 'events'; if (LF.list !== cur1) LF = { q: '', who: '', type: '', n: 30, list: cur1 };
    var top = $('.nx-logtop', app); if (!top || !top.contains(bar)) { if (top) top.remove(); top = el('section', 'nx-logtop', '<h2></h2><p></p><div class="nx-ltools"></div>'); bar.before(top); $('p', top).after(bar); bar.classList.add('nx-ltabs'); }
    set($('h2', top), LNAME[cur1]); set($('p', top), LSAY[cur1]); app.dataset.list = cur1;
    if (cur1 === 'events' || cur1 === 'work') feed(top, cur1); else if (cur1 === 'inputs' || cur1 === 'meetings') inputs(cur1); else decisions(top);
  }
  function searchBox(T, say) { var i = $('input', T); if (!i) { i = el('input'); i.type = 'search'; i.placeholder = say; i.setAttribute('aria-label', say); i.value = LF.q; i.oninput = function () { LF.q = i.value; LF.n = 30; log(); }; T.prepend(i); } return i; }
  function feed(top, list) {
    if (!DATA) return; var T = $('.nx-ltools', top), old = $('#app>.panel'), sel = old && $('.toolrow select', old), names = {}; if (old) old.classList.add('nx-off2'); if (sel) [].forEach.call(sel.options, function (o) { names[o.value] = o.textContent; });
    var rows = list === 'events' ? (DATA.events || []).map(function (e) { return { at: e.at, who: e.actor === 'zero' || e.actor === 'ai' ? 'Zero' : e.actor === 'founder' ? '你' : e.actor === 'shell' ? '系統' : '', type: e.type, text: e.title }; }) : (DATA.tasks || []).map(function (t) { return { at: t.updatedAt, who: t.owner === 'founder' ? '你' : 'Zero', type: t.recentlyCancelled ? 'cancelled' : t.column, text: t.title, side: t.milestone || (t.adhoc ? '里程碑以外' : '') }; }).sort(function (a, b) { return String(b.at || '').localeCompare(String(a.at || '')); });
    searchBox(T, '搜尋' + LNAME[list]);
    var W = $('.nx-lwho', T), ws = ['', '你', 'Zero', '系統'].filter(function (w) { return !w || rows.some(function (r) { return r.who === w; }); }); if (!W) { W = el('div', 'nx-lwho'); W.setAttribute('role', 'group'); W.setAttribute('aria-label', '看誰做的'); T.append(W); } if (W.dataset.k !== ws.join()) { W.dataset.k = ws.join(); W.textContent = ''; ws.forEach(function (w) { var b = el('button'); b.type = 'button'; b.dataset.w = w; b.textContent = w || '全部'; b.onclick = function () { LF.who = w; LF.n = 30; log(); }; W.append(b); }); } $$('button', W).forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.w === LF.who)); });
    var S = $('select', T), ty = rows.map(function (r) { return r.type; }).filter(function (t, i, a) { return a.indexOf(t) === i; }), nm = function (t) { return names[t] || (t === 'cancelled' ? '已取消' : '其他'); }; if (!S) { S = el('select'); S.setAttribute('aria-label', '類型'); S.onchange = function () { LF.type = S.value; LF.n = 30; log(); }; T.append(S); } if (S.dataset.k !== ty.join()) { S.dataset.k = ty.join(); S.textContent = ''; [''].concat(ty).forEach(function (t) { var o = el('option'); o.value = t; o.textContent = t ? nm(t) : list === 'events' ? '所有類型' : '所有狀態'; S.append(o); }); S.value = LF.type; }
    var q = LF.q.trim().toLowerCase(), hit = rows.filter(function (r) { return (!LF.who || r.who === LF.who) && (!LF.type || r.type === LF.type) && (!q || (r.text + ' ' + (r.side || '')).toLowerCase().indexOf(q) >= 0); }), F = $('.nx-feed'), key = JSON.stringify([LF, DATA.today, hit.length, hit.slice(0, LF.n)]); if (!F) { F = el('section', 'nx-feed'); top.after(F); } if (F.dataset.k === key) return; F.dataset.k = key; F.textContent = '';
    var day = null, box = null, shown = hit.slice(0, LF.n), count = {}; var when1 = function (t) { return /^\d{4}-\d\d-\d\d$/.test(t || '') ? iso(t) : new Date(t); }; hit.forEach(function (r) { var d = when1(r.at), k = isNaN(d) ? '' : d.toDateString(); count[k] = (count[k] || 0) + 1; });
    shown.forEach(function (r) {
      var d = when1(r.at), k = isNaN(d) ? '' : d.toDateString(); if (k !== day) { day = k; var g = el('div', 'nx-lday', '<header><b></b><small></small></header><ul></ul>'), z = k ? new Date(d.getFullYear(), d.getMonth(), d.getDate()) : null; $('b', g).textContent = z ? dayName(z) : '未有日期'; $('small', g).textContent = (z ? (gap(z, today0()) < 2 ? cmd(z) + ' ' : '') + '星期' + '日一二三四五六'.charAt(z.getDay()) + ' · ' : '') + count[k] + ' 件'; box = $('ul', g); F.append(g); }
      var li = el('li', '', '<time></time><i></i><span class="t"></span><em></em>'); li.dataset.who = r.who; li.dataset.t = r.type; $('time', li).textContent = k && !/^\d{4}-\d\d-\d\d$/.test(r.at) ? ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2) : ''; $('i', li).textContent = r.who; $('.t', li).textContent = r.text; if (r.side) { var s = el('small'); s.textContent = r.side; $('.t', li).append(s); } $('em', li).textContent = nm(r.type); box.append(li);
    });
    // N-085：伺服器只交最近 400 件事件。列到最後一件（或篩選後沒有結果）都寫明另有較早的紀錄；選了類型、誰做或搜尋時一樣寫，免得以為較早的不存在（照產品原有規則，dashboard.html pageLog()）
    var older = list === 'events' ? Math.max(0, (DATA.eventsTotal || 0) - (DATA.events || []).length) : 0, oldSay = older ? '另有 ' + older + ' 件較早的紀錄未有在這裏列出，紀錄照舊保存' : '';
    if (!hit.length) { var nil = el('p', 'nx-lnil'); nil.textContent = (q || LF.who || LF.type ? '沒有符合的紀錄。' : '未有紀錄。') + (oldSay ? oldSay + '。' : ''); if (oldSay) nil.id = 'log-older'; F.append(nil); }
    var f = el('div', 'nx-more', '<span></span><button type="button">再看 30 件</button>'); if (hit.length) { var all = shown.length === hit.length, sp = $('span', f); sp.textContent = '列出 ' + shown.length + ' 件，共 ' + hit.length + ' 件' + (oldSay && all ? '；' + oldSay : ''); if (oldSay && all) sp.id = 'log-older'; if (all) $('button', f).remove(); else $('button', f).onclick = function () { LF.n += 30; log(); }; F.append(f); }
  }
  function inputs(list) { var P = $('#in-inbox'); if (!P) return; P.classList.add('nx-linbox'); var h = $('.ph', P); if (h) h.classList.add('nx-off2'); $$(':scope>p.small', P).forEach(function (p) { p.classList.add('nx-off2'); }); var T = $('.nx-ltools'); searchBox(T, list === 'meetings' ? '搜尋會議' : '搜尋交給 Zero 的事'); var q = LF.q.trim().toLowerCase(), n = 0; $$('li[data-input]', P).forEach(function (l) { var ok = !q || tx(l).toLowerCase().indexOf(q) >= 0; l.classList.toggle('nx-hide2', !ok); if (ok) n++; if (ok && q) { var d = l.closest('details'); if (d && !d.open) d.open = true; } }); var z = $('.nx-lnil', P); if (!n && q) { if (!z) P.append(el('p', 'nx-lnil', '沒有符合的紀錄。')); } else if (z) z.remove(); }
  function decisions(top) {
    var app = $('#app'), T = $('.nx-ltools', top), g = $(':scope>p.guide', app), tabs = $(':scope>.tabs.logf', app); if (g) g.classList.add('nx-off2'); if (tabs && tabs.parentNode !== T) { $$('.tabs', T).forEach(function (x) { x.remove(); }); T.append(tabs); } searchBox(T, '搜尋決定');
    // 每日一組：日子在左，當日的作答在右
    var cur2 = null; [].slice.call(app.children).forEach(function (e) { if (e.classList.contains('log-day')) { cur2 = el('div', 'nx-lday nx-dday', '<header></header><div></div>'); e.before(cur2); $('header', cur2).append(e); } else if (e.classList.contains('log-item') && cur2) cur2.lastElementChild.append(e); else if (!e.classList.contains('nx-dday')) cur2 = null; });
    var q = LF.q.trim().toLowerCase(), any = 0; $$('.nx-dday', app).forEach(function (g2) { var n2 = 0; $$('.log-item', g2).forEach(function (e) { var ok = !q || tx(e).toLowerCase().indexOf(q) >= 0; e.classList.toggle('nx-hide2', !ok); if (ok) n2++; }); any += n2; g2.classList.toggle('nx-hide2', !n2); }); var z = $(':scope>.nx-lnil', app); if (!any && q) { if (!z) app.append(el('p', 'nx-lnil', '沒有符合的決定。')); } else if (z) z.remove();
  }

  // 系統：分三段——Zero 幾時開工及做多少、這部電腦的設定、最近 Zero 工作。由 build9.mjs 放入 nx.js 的 #SYSTEM#。
  // 只搬動頁上原有元素（按鈕、表單、提示照舊運作），不另存資料。
  var sConf = 0, sRun = {};
  function sysSay() { var n = $('#sys-next'), s = $('#sys-rhythm .rh-sub'), t = $('#sys-rhythm .rh-top'); return n ? '自動開工已開啟。' + tx(n) : s ? (/未開啟/.test(tx(t)) ? '自動開工未開啟。' : '') + tx(s) : ''; }
  function system() {
    var G = $('#app .grid2'); if (!G) return; var cf = $('#rh-confirm,#rh-editor,.rh-edit'); if (cf && !sConf) { sConf = 1; setTimeout(function () { var r = cf.getBoundingClientRect(); if (r.top > innerHeight * .7 || r.top < 110) window.scrollBy({ top: r.top - 300, behavior: 'smooth' }); }, 60); } if (!cf) sConf = 0;
    if (!$('.nx-sband', G)) {
      var L = $(':scope>.panel', G), R = $('.sys-right', G); if (!L || !R) return; G.classList.add('nx-sys');
      // 左欄按小標題拆開
      var parts = [], now = null; [].slice.call(L.children).forEach(function (e) { if (e.tagName === 'H4') { now = { h: e, n: [] }; parts.push(now); } else if (now) now.n.push(e); }); var take = function (re) { return parts.filter(function (p) { return re.test(tx(p.h)); })[0]; };
      var band = el('section', 'nx-sband', '<header><h2>Zero 幾時開工、做多少</h2><div class="nx-snow"></div></header><div class="nx-sgrid"></div>'), grid = $('.nx-sgrid', band), st = take(/現況/); if (st) { $('.nx-snow', band).append('Zero 現況'); st.n.forEach(function (e) { $('.nx-snow', band).append(e); }); st.h.remove(); }
      ['#sys-rhythm', '#sys-usage', '#sys-pace'].forEach(function (s) { var e = $(s, R); if (e) grid.append(e); });
      var set1 = el('section', 'nx-sset', '<h2>這部電腦的設定</h2><div class="nx-scards"></div>'), C = $('.nx-scards', set1), card = function (title, list, id) { var p = el('section', 'panel', '<h3></h3>'); if (id) p.id = id; $('h3', p).textContent = title; list.forEach(function (e) { if (e) p.append(e); }); C.append(p); return p; };
      L.classList.add('nx-sai'); C.append(L); var dv = take(/配對/), br = take(/生意大腦/), he = take(/健康/), note1 = $('#sys-data-location'); if (dv) { card(tx(dv.h), dv.n.filter(function (e) { return e !== note1; }).concat([note1]), 'nx-sdev').classList.add('pc-only'); dv.h.remove(); } else if (note1) L.append(note1);
      if (he) { card(tx(he.h), he.n, 'nx-shealth'); he.h.remove(); } var RN = $('#sys-runs', R), fr = RN && $(':scope>h4', RN), kv = RN && $(':scope>dl.kv', RN); if (fr) { var c4 = card('連線及版本', [kv], 'nx-sconn'); if (br) { var dt = el('dt'), dd = el('dd'); dt.textContent = tx(br.h) + '資料'; br.n.forEach(function (e) { dd.append(e); }); kv.append(dt, dd); br.h.remove(); } fr.remove(); }
      G.prepend(band); band.after(set1); if (RN) { RN.classList.add('nx-sruns'); set1.after(RN); } R.classList.add('nx-off2');
    }
    // 今日用量：大字
    var U1 = $('#sys-usage'), ln = U1 && $('#usage-line', U1), m = ln && /(\d+)\s*[／\/]\s*(\d+)/.exec(tx(ln)); if (m) { var b = $('.nx-sbig', U1); if (!b) { b = el('p', 'nx-sbig', '<b></b><span></span>'); ln.before(b); } set($('b', b), m[1]); var x2 = /（(.*)）/.exec(tx(ln)); set($('span', b), '／' + m[2] + ' 次' + (x2 ? '　' + x2[1] : '')); }
    // 最近工作：內容長的先收起兩行，按一下看全文
    $$('.nx-sruns .row-item').forEach(function (r) { var s = $('.small.muted', r); if (!s || r._nx) return; r._nx = 1; var k = tx($('time', r)) + tx($('b', r)); s.classList.add('nx-sclip'); if (sRun[k]) s.classList.add('open'); if (s.scrollHeight > s.clientHeight + 4 || sRun[k]) { var b = el('button', 'nx-all'); b.type = 'button'; b.textContent = sRun[k] ? '收起' : '看全文'; b.onclick = function () { sRun[k] = !sRun[k]; s.classList.toggle('open', sRun[k]); b.textContent = sRun[k] ? '收起' : '看全文'; }; s.after(b); } });
  }

  // 生意大腦五個內頁共用：矮頂圖（該成員的特寫）、五頁切換列、該成員的顏色；各頁內容另排。由 build9.mjs 放入 nx.js 的 #INNER#。
  var INNER = { checkup: 1 };
  function innerId() { var s = $('.item-page.bsec'); return s ? s.id.replace(/^b-/, '') : ''; }
  // 聯絡人頁頂另顯示第二句說明（你可按「更正」自己改；創辦人 2026-12-20）；其餘內頁只用第一句
  function innerSay() { var s = $('.item-page.bsec'), h2 = s && $('.bhead h2', s), sub = s && $('.bhead .sub', s), sub2 = s && innerId() === 'pipeline' ? $$('.bhead .sub', s)[1] : null; return { b: [h2 ? [].slice.call(h2.childNodes).filter(function (n) { return n.nodeType === 3; }).map(function (n) { return n.data; }).join('').trim() : '生意大腦'], p: sub ? tx(sub).replace(/^更新：[^·]*·\s*/, '') : '', p2: sub2 ? tx(sub2) : '', go: '', act: function () { } }; }
  function inner() {
    var id = innerId(), root = document.documentElement; if (root.dataset.sub !== id) root.dataset.sub = id; if (!id) return; var S = $('#b-' + id); S.classList.add('nx-in');
    // 切換列：每個成員配自己的公仔頭
    $$('.bnav .bchip[data-item]', S).forEach(function (a) { if (!$('.nx-who', a)) who(a, FACEOF[a.dataset.item] == null ? 2 : FACEOF[a.dataset.item]); });
    relay(S, id);
    if (id === 'checkup') checkup(S);
    if (id === 'wargame') live(S);
    if (id === 'opportunities') opp(S);
    if (id === 'routes') routes(S);
    if (id === 'pipeline') pipe(S);
  }
  function checkup(S) {
    var R = $('.report', S); if (!R || R._nx) return; R._nx = 1; var weak = $('.weaklist', R), side = R.children[1], ind = R.nextElementSibling;
    var band = el('section', 'nx-iband', '<h2>最薄弱的三個環節</h2><p>每一環：弱點在哪、最便宜怎樣試、試到甚麼程度就停。</p>'); R.before(band); band.append(weak); var h3 = $('.h3s', R); if (h3) h3.classList.add('nx-off2');
    $$('.weak', weak).forEach(function (w) { var g = $('.gauge', w); if (g) { var lv = $$('span', g)[2], b = $('.bar b', g), n = b ? Math.round(parseFloat(b.style.width) / 20) : 0; g.classList.add('nx-steps'); var st = el('span', 'nx-st5'); for (var i = 1; i <= 5; i++) st.append(el('i', i <= n ? 'on' : '')); $('.bar', g).replaceWith(st); } });
    var low = el('section', 'nx-ilow'); band.after(low); if (side) [].slice.call(side.children).forEach(function (c) { low.append(c); }); if (ind && ind.classList.contains('sidecard')) low.append(ind); R.classList.add('nx-off2');
  }
  // 商機掃描：時間窗軸及商機卡放入金褐色帶；每張卡頂改為「位次方塊＋時間窗」，兩星期內的時間窗加標記；內容、連結及意見列原樣
  function opp(S) {
    var ax = $('#opp-axis', S), ops = $('.opps', S); if (!ax || !ops || ops._nx) return; ops._nx = 1;
    var h3 = ax.previousElementSibling; if (h3 && h3.classList.contains('h3s')) h3.classList.add('nx-off2');
    var band = el('section', 'nx-iband nx-oband', '<h2>時間窗由近至遠</h2><p>最快要把握的排最前；兩星期內的已標出。每張：為何是機會、第一步怎樣試、涉及誰、出處。</p>'); ax.before(band); band.append(ax, ops);
    $$('span', ax).forEach(function (s) { if (/兩星期內/.test(s.textContent)) s.classList.add('nx-soon'); });
    $$('.opp', ops).forEach(function (o) { var p = $('.pos', o); if (!p || p._nx) return; p._nx = 1; var m = /^(\d+)\s*·\s*(.*)$/.exec(p.textContent.trim()); if (!m) return; p.innerHTML = '<b class="nx-orank">' + m[1] + '</b><span class="nx-owin' + (/兩星期內/.test(m[2]) ? ' soon' : '') + '">' + m[2].replace(/</g, '&lt;') + '</span>'; });
  }
  // 路線推演：比較表放入藍紫色帶的米白大卡；★ 那一欄整欄淺底；說明句及表下一句原樣搬入色帶
  function routes(S) {
    var T = $('#routes-table', S); if (!T || T._nx) return; T._nx = 1; var wrap = T.parentElement, intro = wrap.previousElementSibling, after = wrap.nextElementSibling;
    var band = el('section', 'nx-iband nx-rband', '<h2>路線並排比較</h2>'); wrap.before(band); if (intro && intro.tagName === 'P') { intro.classList.add('nx-rintro'); band.append(intro); }
    var card = el('div', 'nx-rcard'); band.append(card); card.append(wrap); if (after && after.tagName === 'P') { after.classList.add('nx-rafter'); band.append(after); }
    var ths = $$('thead th', T), rec = ths.findIndex(function (th) { return th.classList.contains('rec'); });
    if (rec > 0) $$('tbody tr', T).forEach(function (tr) { var c = tr.children[rec]; if (c) c.setAttribute('data-nx-rec', ''); });
  }
  // 聯絡人：篩選、五格統計及每類名單放入陶土色帶；五格統計變五格大數字；每人一張米白卡；團隊成員、常用名稱表、已不再接觸留在帶下作淺色卡。內容、按鈕及更正原樣
  function pipe(S) {
    var P = $('#pipeline', S), chips = $('.chips', S), head = $('.pipehead', S); if (!P || P._nx) return; P._nx = 1;
    var band = el('section', 'nx-iband nx-pband', '<h2>誰推進到哪一步</h2>'); (chips || head || P).before(band);
    if (head) { var note = head.firstElementChild; if (note) { var p = el('p'); p.append(note); band.append(p); } }
    if (chips) band.append(chips); if (head) { head.classList.add('nx-pstat'); band.append(head); } band.append(P);
  }
  // 接力條（2026-12-18 創辦人揀 A：五個內頁是同一間大腦房的五個工作位、一條接力鏈）：顯示這一頁從哪裏接棒、交棒給誰；只讀現有資料，不加請求以外的東西
  function nextCounts(s) { var d = window.SOS_NAMES.dash; return d.nextFix + ' ' + s.fix + ' 點、' + d.nextPatch + ' ' + s.patch + ' 點、' + d.nextGo + ' ' + s.go + ' 點'; }
  var RELN = { checkup: '生意體檢', wargame: '紅藍對打', opportunities: '商機掃描', routes: '路線推演', pipeline: '聯絡人' };
    function relayRows(id) {
    var B = DATA && DATA.brain; if (!B || (B.source && B.source.kind === 'missing')) return null;
    var R = { dash: DATA, deb: { matches: wgDetail().matches || [] } }, it = function (k) { return (((R.dash.brain || {}).items || []).filter(function (x) { return x.id === k; })[0] || {}).detail || {}; };
    var weak = it('checkup').weak || [], ms = (R.deb.matches || []).slice().sort(function (a, b) { return (b.n || 0) - (a.n || 0); }), m = ms[0], routes = it('routes').routes || [], opps = it('opportunities').list || [], oppLay = ((((R.dash.brain || {}).items || []).filter(function (x) { return x.id === 'opportunities'; })[0] || {}).layout) || {}, pros = it('pipeline').prospects || [], as = ((R.dash.assumptions || {}).list || []);
    var hit = function (w) { return ms.filter(function (x) { return x.topic && x.topic.targetId && x.topic.targetId === w.assumptionId; })[0]; }, withC = opps.filter(function (o) { return o.counterpartId; }).length, cut = function (s, n) { s = String(s || ''); return s.length > n ? s.slice(0, n) + '…' : s; };
    var fromWeak = m && m.topic && weak.some(function (w) { return w.assumptionId && w.assumptionId === m.topic.targetId; });
    return ({
      checkup: [{ n: '公司概覽', href: '/proofread.html', t: '讀你公司紀錄的 ' + as.length + ' 條假設' }, { t: weak.length ? '找出最弱的 ' + weak.length + ' 環' : '未有結果' }, weak[0] ? { k: 'wargame', t: '最弱一環「' + cut(weak[0].title, 26) + '」' + (hit(weak[0]) ? '：已在第 ' + hit(weak[0]).n + ' 場辯論' : '：可拿去辯論') } : { k: 'wargame', t: '最弱一環可拿去辯論' }],
      wargame: [fromWeak ? { k: 'checkup', t: '題目來自最弱一環' } : { n: '你', t: m ? '你自己定的題目' : '你定題目' }, { t: m ? '第 ' + m.n + ' 場' + (m.score ? '：' + (m.score.nextStep ? nextCounts(m.score.nextStep) : m.score.fallen + ' 點被推翻、' + m.score.wounded + ' 點被找到弱點') : '') : '未有場次' }, { k: 'routes', t: routes.length ? '得出 ' + routes.length + ' 條路線' : '完場後得出路線' }],
      opportunities: [{ n: '公司紀錄及公開網頁', t: '照你現在這一站找機會' }, { t: (oppLay.band || []).length || (oppLay.waiting || []).length ? '這一站 ' + (oppLay.band || []).length + ' 個機會' + ((oppLay.waiting || []).length ? ' · 仍等你決定 ' + oppLay.waiting.length + ' 個' : '') : '未有機會' }, withC ? { k: 'pipeline', t: withC + ' 個機會涉及你的聯絡人' } : { n: '你', t: '第一步測試由你決定做不做' }],
      routes: [{ k: 'wargame', t: m ? '第 ' + m.n + ' 場辯論得出' : '紅藍對打完場後得出' }, { t: routes.length ? routes.length + ' 條路線並排比較' : '未有路線' }, { n: '業務路徑', href: '/dashboard/path', t: '你選定後交「想改計劃」，你確認才改業務路徑' }],
      pipeline: [withC ? { k: 'opportunities', t: withC + ' 個機會涉及這裏的人' } : { n: '你記下的事', t: '由你記下的事及會議紀錄整理' }, { t: pros.length + ' 位聯絡人，' + pros.filter(function (p) { return p.stage >= 2; }).length + ' 位已有實際行動或以上' }, { n: 'Zero', t: '有新進展按「記下新進展」，Zero 整理後放確認單' }]
    })[id];
  }
  function relay(S, id) {
    if (!RELN[id]) return; var rows = relayRows(id), nav = $('.bnav', S), old = $('.nx-relay', S), key = rows && JSON.stringify(rows); if (!rows || !nav || (old && old.getAttribute('data-k') === key)) return;
    var node = function (r, cls, lab) { var k = r.k || (cls === 'cur' ? id : ''), name = k ? RELN[k] : r.n, href = r.href || (k && k !== id ? '/dashboard/brain/' + k : ''), face = k ? '<i class="nx-who" style="--c:' + FACEOF[k] % 4 + ';--r:' + (FACEOF[k] > 3 ? 1 : 0) + '"></i>' : '<i class="nx-rdot"></i>';
      return '<' + (href ? 'a href="' + href + '"' : 'div') + ' class="nx-rn ' + cls + '"' + (k ? ' data-m="' + k + '"' : '') + '>' + face + '<span><small>' + lab + '</small><b>' + name + '</b><em>' + r.t.replace(/</g, '&lt;') + '</em></span></' + (href ? 'a' : 'div') + '>'; };
    var box = el('div', 'nx-relay', node(rows[0], 'from', '從這裏接棒') + '<span class="nx-rarr" aria-hidden="true">→</span>' + node(rows[1], 'cur', '這一頁') + '<span class="nx-rarr" aria-hidden="true">→</span>' + node(rows[2], 'to', '交棒給'));
    box.setAttribute('aria-label', '接力：這一頁從哪裏來、交給誰'); box.setAttribute('data-k', key); if (old) old.replaceWith(box); else nav.after(box);
  }


  // 擂台動畫（2026-12-22）：進行中的競技場（dashboard.html arena）及完場擂台（下面 live）共用這一處；動作、特效及大字只由真實欄位決定（嚴重程度、第幾擊、反駁立場、判決、成立與否），不作假。
  // 每個動作一條 6 格圖 assets/crew-nx-act-<名>.webp（一格 450×360）；時間、位移及樣式在 nx.css「擂台動畫」一段。大字用網頁字，不畫進圖；字句只在 names.js arena_*Fx。
  var ARENA = window.SOS_ARENA = (function () {
    var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
    var REDM = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    // 每種情況：b 藍方、r 紅方、z 裁判 ＝ [動作, 第幾秒開始, 1＝完了停在最後一格]；t＝打中的一刻（大字、碎片、震動由這一刻起）；at＝打中哪一方
    var ACT = {
      open: { z: ['z-bell', 0], b: ['b-claim', .5], r: ['r-win', .9], t: .2 },
      blue: { b: ['b-claim', .05], t: .4 },
      heavy: { r: ['r-heavy', .05], b: ['b-hit', .83], t: .83, at: 'b' },
      mid: { r: ['r-jab', .1], b: ['b-hit', .55], t: .55, at: 'b' },
      light: { r: ['r-jab', .1], t: .5 },
      push: { b: ['b-push', .1], r: ['r-hurt', .75], t: .75, at: 'r' },
      reply: { b: ['b-claim', .05], t: .4 },
      block: { r: ['r-jab', .11], b: ['b-block', 0], t: .56, at: 's' },
      own: { b: ['b-own', .1, 1], t: .6 },
      foil: { r: ['r-ko', .05, 1], b: ['b-block', 0], t: .56, at: 's' },
      stand: { z: ['z-stamp', 0], b: ['b-cheer', .8], r: ['r-ko', 0, 1], t: .5 },
      hurt: { z: ['z-stamp', 0], b: ['b-patch', .7, 1], t: .5 },
      fall: { z: ['z-stamp', 0], b: ['b-fall', .65, 1], r: ['r-win', 1.1], t: .5 },
      end: { z: ['z-bell', 0], t: .2 }
    };
    var TONE = { open: 'gold', blue: 'blue', heavy: 'red', mid: 'red', light: 'soft', push: 'blue', reply: 'soft', foil: 'blue', block: 'gold', own: 'gold', stand: 'blue', hurt: 'gold', fall: 'red', end: 'gold' };
    var VK = { fix: 'fall', patch: 'hurt', go: 'stand' }, VO = { '企得住': 'stand', '受傷': 'hurt', '倒下': 'fall' }, SK = { '推翻': 'push', '部分': 'block', '認低威': 'own' }, TK = { '致命': 'heavy', '可以接受': 'mid', '錦上添花': 'light' }, JK = { '成立': 'reply', '部分': 'block', '不成立': 'push' };
    // 裁判判了就照裁判：一擊多重照分層，反駁擋不擋得住照該擊成立與否；未判（進行中，或舊場次沒有逐擊判定）照紅方自報的嚴重程度及藍方立場演，並標「裁判未判」
    // 一件事（kind：open／blue／red／rebuttal／judge／end；row＝該論點；a＝該一擊；j＝該論點第幾擊，由 0 起；i＝第幾個論點，由 0 起）→ 演法及大字
    function spec(kind, row, a, j, i) {
      var N = window.SOS_NAMES, D = N.dash, s = { act: kind, word: '', tags: [], cheer: 0 };
      if (kind === 'open') s.word = D.arena_openFx;
      if (kind === 'end') s.word = D.arena_end;
      if (kind === 'blue') s.word = D.arena_claimFx.replace('{n}', i + 1);
      if (kind === 'red') {
        s.act = TK[a.tier] || (a.severity === '高' ? 'heavy' : a.severity === '低' ? 'light' : 'mid');
        s.hits = (row.attacks || []).slice(0, j + 1).filter(function (x) { return x.landed !== '不成立'; }).length;   // 攻不入的不算連擊
        if (a.landed === '不成立') { s.act = 'foil'; s.word = D.arena_foilFx; s.tags.push(['b', D.arena_guardFx]); s.cheer = 1; s.hits = 0; }
        else if (s.hits >= 3 && s.act !== 'light') { s.word = D.arena_comboFx + s.hits; if (s.act === 'heavy') s.tags.push(['r', D.arena_heavyFx]); }
        else s.word = { heavy: D.arena_heavyFx, light: D.arena_lightFx, mid: D.arena_attackFx }[s.act];
      }
      if (kind === 'rebuttal') {
        s.act = SK[a.rebuttal.stance] || 'wait'; if (s.act === 'push' || s.act === 'block') s.act = JK[a.landed] || s.act;
        s.word = { push: D.arena_counterFx, block: D.arena_halfFx, reply: D.arena_replyFx, own: D.arena_concedeFx }[s.act];
        if (s.act === 'own') s.tags.push(['b', D.arena_followFx]); if (s.act === 'reply') s.tags.push(['r', D.arena_stillFx]); if (s.act === 'push' && a.landed) s.cheer = 1;
      }
      if ((kind === 'red' || kind === 'rebuttal') && s.word && !a.landed) s.tags.unshift(['r', D.arena_openHitFx]);
      if (kind === 'judge') {
        var v = row.verdict || {}, n = 0, m = 0, f = 0; s.act = VK[v.nextStep] || VO[v.verdict] || 'wait'; s.word = row.verdict ? N.claimLabel(v) : '';
        (row.attacks || []).forEach(function (x) { if (x.landed === '成立') n++; if (x.landed === '部分') m++; if (x.landed === '不成立') f++; });
        if (n || m) s.tags.push(['r', [n && D.arena_hitFx.replace('{n}', n), m && D.arena_partFx.replace('{n}', m)].filter(Boolean).join(' · ')]); if (s.act === 'stand') s.cheer = 2;
        if (f || (s.cheer && !n && !m)) s.tags.push(['b', [!n && !m && D.arena_guardFx, f && D.arena_foilsFx.replace('{n}', f)].filter(Boolean).join(' · ')]);
      }
      return s;
    }
    // 大字三層：米白外框、深色粗邊、漸變填色（圓角描邊，網頁字）
    var gid = 0; // 每個漸變用自己的編號：撞名時瀏覽器會取頁面上第一個，若那個在隱藏的一段內便沒有填色
    function big(t, c) {
      var g = 'lvg' + (++gid), n = 0, at = '<text x="50%" y=".95em"'; Array.from(t).forEach(function (x) { n += x.charCodeAt(0) > 11903 ? 1 : .62; }); t = esc(t);
      return '<svg class="' + c + '" aria-hidden="true" style="width:' + n.toFixed(2) + 'em"><defs><linearGradient id="' + g + '" x1="0" y1="0" x2="0" y2="1"><stop class="g0" offset=".18"/><stop class="g1" offset=".8"/></linearGradient></defs>' + at + ' class="o">' + t + '</text>' + at + ' class="d">' + t + '</text>' + at + ' fill="url(#' + g + ')">' + t + '</text></svg>';
    }
    // o：k 版面類別；who、blue、judge 三方名牌；face 紅方頭像 html；label 朗讀；still 不動（減少動態、暫停、逐幕看）；rest 沒有新事時的待機；pass 進行中誰在寫（blue／red／rebuttal／judge）；ago 這件事已播了幾毫秒（重畫時接着播，不由頭再播）；dim 紅方未出場；extra 其他標籤 html
    function ring(s, o) {
      var A = ACT[s.act] || {}, one = !o.rest && A.t != null, still = o.still || REDM, ago = (o.ago || 0) / 1000, busy = { blue: 'b', rebuttal: 'b', red: 'r', judge: 'z' }[o.pass];
      var man = function (k, cls, base, name) {
        var a = one && A[k];
        return '<div class="f-' + cls + (o.dim && k === 'r' ? ' dim' : '') + '"><span class="sps' + (a ? ' on a-' + a[0] + (a[2] ? ' hold' : '') : '') + '" data-k="' + k + '"' + (a ? ' style="--w:' + (a[1] - ago).toFixed(2) + 's"' : '') + '><i class="sp l-' + base + '"></i>' + (a ? '<i class="sp act"></i>' : '') + (busy === k ? '<i class="lv-think"><u></u><u></u><u></u></i>' : '') + '</span><b>' + name + '</b></div>';
      };
      var bits = '', conf = '', fans = '', c = one ? s.cheer : 0, i;
      if (one && A.at) { for (i = 0; i < 10; i++) bits += '<i style="--a:' + (i * 36 + 10) + 'deg;--l:' + (80 + i * 37 % 70) + 'px"></i>'; bits = '<span class="lv-boom at-' + A.at + '"><u></u><u></u>' + bits + '</span>'; }
      // 歡呼（s.cheer：1＝這一擊攻不入；2＝判「照做」）：觀眾由圍繩後面站起、燈光照向藍方、彩紙；圍繩及地板那一層（crew-nx-lv-front.webp）蓋在觀眾前面
      if (c) {
        for (i = 0; i < (c > 1 ? 15 : 7); i++) fans += '<i' + (c > 1 && i < 8 ? ' class="bk"' : '') + ' style="--c:' + (i * 5 + 1) % 6 + ';--x:' + (c > 1 && i < 8 ? 3 + i * 13.4 : (c > 1 ? i - 8 : i) * 15 + 5) + '%;--q:' + i * 71 % 330 + 'ms"></i>';
        fans = '<span class="lv-fans">' + fans + '</span><span class="lv-front"></span><span class="lv-beam"></span><span class="lv-beam b2"></span>';
        for (i = 0; i < (c > 1 ? 60 : 20); i++) conf += '<i style="--x:' + (i * 61 % 100) + '%;--y:' + (12 + i * 37 % 78) / 100 + ';--u:' + (1.7 + i * 7 % 10 / 8) + 's;--q:' + i * 97 % 1100 + 'ms;--r:' + i * 83 % 360 + 'deg"></i>';
        conf = '<span class="lv-conf">' + conf + '</span>' + window.SOS_NAMES.dash.arena_cheerFx.split('|').map(function (x, i) { return '<span class="lv-yell y' + i + '" aria-hidden="true">' + esc(x) + '</span>'; }).join('');
      }
      var word = s.word ? '<strong class="lv-word w-' + (TONE[s.act] || 'gold') + (o.rest ? ' rest' : '') + '">' + (s.act === 'fall' ? big(s.word, 'c1') + big(s.word, 'c2') : big(s.word, '')) + '</strong>' : '';
      var tags = one ? ['b', 'r'].map(function (k) { var L = s.tags.filter(function (x) { return x[0] === k; }).map(function (x) { return x[1]; }); return L.length ? '<em class="lv-tag t-' + k + '">' + esc(L.join(' · ')) + '</em>' : ''; }).join('') : '';
      return '<div class="lv-ring s-' + s.act + (one ? ' go' : ' rest') + (still ? ' lv-snap' : '') + ' ' + (o.k || '') + '" style="--t:' + ((A.t || 0) - ago).toFixed(2) + 's;--k:-' + Date.now() % 3600 + 'ms" role="img" aria-label="' + esc(o.label + (s.word ? '：' + s.word : '')) + '"><div class="lv-cam">' + fans
        + man('z', 'zero', 'z-idle', esc(o.judge)) + man('b', 'blue', busy === 'b' ? 'b-write' : 'b-idle', esc(o.blue)) + man('r', 'red', 'r-idle', (o.face || '') + esc(o.who)) + bits + conf + '</div>' + word + tags + (o.extra || '') + '</div>';
    }
    // 待機時每隔幾秒由藍方或紅方做一個小動作（原地，沒有大字，不代表判定），令完場畫面及等候時不會靜止
    var turn = 0;
    setInterval(function () {
      if (document.hidden || REDM) return; var k, p, name, R = [].filter.call(document.querySelectorAll('.lv-ring.rest:not(.lv-snap)'), function (x) { var b = x.getBoundingClientRect(); return b.height && b.bottom > 0 && b.top < innerHeight; })[0]; if (!R) return;
      k = turn++ % 2 ? 'r' : 'b'; p = R.querySelector('.sps[data-k="' + k + '"]'); if (!p || p.classList.contains('on') || p.querySelector('.l-b-write')) return;
      name = k === 'r' ? 'r-jab' : 'b-claim'; p.classList.add('on', 'amb', 'a-' + name); p.style.setProperty('--w', '0s'); var e = document.createElement('i'); e.className = 'sp act'; p.append(e);
      setTimeout(function () { e.remove(); p.classList.remove('on', 'amb', 'a-' + name); }, 1500);
    }, 3600);
    // 先載入全部動作圖，第一次播不會空一格
    var got = 0; function warm() { if (got) return; got = 1; ['r-idle', 'r-jab', 'r-heavy', 'r-hurt', 'r-win', 'r-ko', 'b-idle', 'b-write', 'b-claim', 'b-hit', 'b-push', 'b-block', 'b-own', 'b-fall', 'b-cheer', 'b-patch', 'z-idle', 'z-bell', 'z-stamp', 'crowd'].forEach(function (n) { new Image().src = '/assets/crew-nx-act-' + n + '.webp'; }); new Image().src = '/assets/crew-nx-lv-front.webp'; }
    return { spec: spec, ring: ring, warm: warm };
  })();

  // 紅藍對打「直播樣板」（2026-12-17）。由 build9.mjs 放入 nx.js 的 #LIVE#。
  // 只讀 /api/debate、/api/debate/match、/api/dashboard；不寫資料、不開場、不叫 AI。直播是「模擬到達」：用已完場一場的真資料，照實測時間（藍方先想 42 秒、15 秒內交齊；紅方每 2 秒一擊）逐項放出，未量的段落用假設秒數並在畫面寫明。
  // 整段放入獨立範圍：內部函數名（tick、last 等）不可蓋掉同一閉包內其他頁的同名函數（2026-12-18 曾令業務路徑路線圖畫不出）
  var live = (function () {
  var LV = null, LVFAIL = 0, REDM = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function VN(v) { var n = window.SOS_NAMES, map = { fix: ['fall', '✕'], patch: ['hurt', '△'], go: ['stand', '✓'] }, old = { '企得住': ['stand', '✓'], '受傷': ['hurt', '△'], '倒下': ['fall', '✕'] }, a = map[v.nextStep] || old[v.verdict]; return a ? [a[0], a[1], n.claimLabel(v)] : null; }
  var LN = { '成立': ['hit', '●', '成立'], '部分': ['half', '◐', '部分成立'], '不成立': ['miss', '⊘', '不成立'] };
  var SN = { '推翻': ['push', '正面反駁'], '部分': ['block', '擋下一半'], '認低威': ['own', '承認，記下要跟進'] };
  var EVN = ['假設', '口頭表示', '實際行動', '付出成本', '形成依賴'], KMN = { '一擊倒下': '一擊倒下', '最傷': '最傷', '盲點': '盲點', '反轉': '反轉', '漏咗嘅路': '遺漏的新路線' };
  var TPN = { business: '整體生意', strategy: '策略或路線', pricing: '收費或資助', partner: '伙伴提案', pitch: '簡報', milestone: '里程碑' };
  var PFACE = { '付款者': 7, '投資者': 3, '競爭者': 2, '買家或使用者': 6, '伙伴或渠道': 4, '採購或審批者': 0 };
  // 播放秒數（1 倍）及排隊加速：照計劃 pacing；未播 5–8 項加快 1.35 倍、9 項起 1.75 倍、已全部到達加快至少 1.8 倍
  var BASE = { open: 3, blue: 3, red: 3.5, reb: 3.5, judge: 4.5, end: 4 };
  // 到達時間（秒）：藍方、紅方間隔照實測；其餘未實測，照假設並在畫面寫明
  var SIM = { blueThink: 42, blueSpan: 15, redThink: 20, redGap: 2, rebThink: 45, rebSpan: 8, judgeThink: 45, judgeSpan: 8, endGap: 4 };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var clip = function (s, n) { s = String(s || ''); return s.length > n ? s.slice(0, n) + '…' : s; };
  var getj = function (u) { return fetch(u, { credentials: 'same-origin' }).then(function (r) { return r.json(); }); };
  function pface(p) { if (PFACE[p] != null) return PFACE[p]; var h = 0; for (var i = 0; i < p.length; i++) h = (h * 31 + p.charCodeAt(i)) % 997; return [5, 1, 0, 4][h % 4]; }
  function face(i, cls) { return '<i class="' + (cls || 'lv-face') + '" style="background-position:' + (i % 4) * 33.333 + '% ' + Math.floor(i / 4) * 100 + '%"></i>'; }
  function scenes(d, order) {
    var rows = d.rows || [], S = [{ k: 'open' }];
    function blue(i) { S.push({ k: 'blue', i: i }); }
    function red(i) { (rows[i].attacks || []).forEach(function (a, j) { S.push({ k: 'red', i: i, j: j }); }); }
    function reb(i) { (rows[i].attacks || []).forEach(function (a, j) { if (a.rebuttal) S.push({ k: 'reb', i: i, j: j }); }); }
    function judge(i) { if (rows[i].verdict) S.push({ k: 'judge', i: i }); }
    if (order === 'live') { rows.forEach(function (r, i) { blue(i); }); rows.forEach(function (r, i) { red(i); }); rows.forEach(function (r, i) { reb(i); }); rows.forEach(function (r, i) { judge(i); }); }
    else rows.forEach(function (r, i) { blue(i); red(i); reb(i); judge(i); });
    if (d.score) S.push({ k: 'end' });
    // 到達時間：照段落（藍→紅→反駁→裁判）計，只用於直播模擬
    var t = 0, by = function (k) { return S.filter(function (s) { return s.k === k; }); };
    S[0].t = 0;
    var b = by('blue'); b.forEach(function (s, x) { s.t = SIM.blueThink + SIM.blueSpan * (x + 1) / b.length; }); t = SIM.blueThink + SIM.blueSpan;
    var r = by('red'); r.forEach(function (s, x) { s.t = t + SIM.redThink + SIM.redGap * x; }); if (r.length) t = r[r.length - 1].t;
    var e = by('reb'); e.forEach(function (s, x) { s.t = t + SIM.rebThink + SIM.rebSpan * (x + 1) / e.length; }); if (e.length) t = e[e.length - 1].t;
    var j = by('judge'); j.forEach(function (s, x) { s.t = t + SIM.judgeThink + SIM.judgeSpan * (x + 1) / j.length; }); if (j.length) t = j[j.length - 1].t;
    S.forEach(function (s, x) { if (s.k === 'end') s.t = t + SIM.endGap; s.n = x; });
    return S;
  }
  function pass(s) { return s ? ({ open: '開場', blue: '藍方', red: '紅方', reb: '藍方反駁', judge: '裁判', end: '完場' })[s.k] : ''; }
  function hit(s) { var r = LV.d.rows[s.i]; return ARENA.spec('red', r, r.attacks[s.j], s.j, s.i); }   // 這一擊的演法（只由 ARENA 定），長度及旁述照它
  function dur(s) {
    var h = s.k === 'red' ? hit(s) : null;
    return h && (h.act === 'heavy' || h.act === 'foil' || h.hits >= 3) ? 4 : BASE[s.k];
  }
  function ladder(q, all) { var f = q >= 9 ? 1.75 : q >= 5 ? 1.35 : 1; return all && q >= 1 ? Math.max(f, 1.8) : f; }
  function km(i) { var id = LV.d.rows[i].claim.id; return (LV.d.keyMoments || []).filter(function (k) { return k.ref === id; }); }
  // —— 播放控制 ——
  function startLive(speed) { LV.mode = 'live'; LV.order = LV.live; LV.cur = -1; LV.view = null; LV.t0 = Date.now(); LV.sim = speed; LV.paused = false; LV.end = 0; LV.stopAt = null; draw(true); }
  function startReplay(list) { LV.mode = 'replay'; LV.order = LV.round; LV.view = null; LV.paused = REDM; LV.end = 0; LV.keys = list || null; LV.cur = !list ? -1 : REDM ? last(list[0]) : first(list[0]) - 1; LV.stopAt = list ? last(list[0]) : null; draw(true); }
  function first(i) { return LV.round.findIndex(function (s) { return s.k === 'blue' && s.i === i; }); }
  function last(i) { var x = -1; LV.round.forEach(function (s, n) { if (s.i === i && s.k !== 'open' && s.k !== 'end') x = n; }); return x; }
  function arrived() { if (LV.mode !== 'live') return LV.order.length; var sim = (Date.now() - LV.t0) / 1000 * LV.sim, polled = Math.floor(sim / 2) * 2; return LV.order.filter(function (s) { return s.t <= polled; }).length; }
  function limit() { return LV.mode === 'live' ? arrived() : LV.stopAt != null ? LV.stopAt + 1 : LV.order.length; }
  function skip() { LV.view = null; LV.keys = null; LV.cur = limit() - 1; LV.end = 0; draw(false); if (LV.cur >= LV.order.length - 1) { var t = $('.wgb-three'); if (t) t.scrollIntoView({ behavior: REDM ? 'auto' : 'smooth', block: 'center' }); } }
  function tick() {
    if (!LV || !$('#nx-live')) return; var now = Date.now(), lim = limit();
    if (LV.mode === 'idle') return;
    if (REDM && LV.mode === 'live') { if (LV.cur !== lim - 1) { LV.cur = lim - 1; draw(false); } return wait(); }
    if (LV.paused || LV.view != null || now < LV.end) return wait();
    if (LV.cur + 1 < lim) {
      var q = lim - 1 - LV.cur; LV.cur++;
      var f = LV.mode === 'live' ? ladder(q, lim === LV.order.length) : LV.uspeed / 0.8;
      LV.end = now + dur(LV.order[LV.cur]) / f * 1000; draw(true); return;
    }
    if (LV.mode === 'replay' && LV.keys && LV.keys.length > 1 && LV.cur === LV.stopAt) { LV.keys.shift(); LV.cur = first(LV.keys[0]) - 1; LV.stopAt = last(LV.keys[0]); return; }
    wait();
  }
  function wait() {
    var c = $('#nx-live .lv-st'); if (!c) return; var lim = limit(), q = Math.max(0, lim - 1 - LV.cur), all = LV.mode !== 'live' || lim === LV.order.length, txt;
    if (LV.mode === 'idle') txt = '完場紀錄 · 可重播全場、按回合或只播關鍵時刻';
    else if (LV.mode === 'replay') txt = (LV.paused ? '已暫停' : '重播中') + ' · 第 ' + (LV.cur + 1) + ' / ' + LV.order.length + ' 幕';
    else if (LV.view != null) txt = '回看中 · 直播仍在進行' + (q ? ' · 尚有 ' + q + ' 項未播' : '');
    else if (all && !q && Date.now() >= LV.end) txt = '完場';
    else if (!q && Date.now() >= LV.end) { var nx = LV.order[lim], sim = (Date.now() - LV.t0) / 1000 * LV.sim, prev = LV.order[lim - 1], since = Math.max(0, Math.round(sim - (prev ? prev.t : 0))); txt = '● 直播中 · ' + pass(nx) + '正在寫 · 已等 ' + since + ' 秒' + (LV.sim !== 1 ? '（模擬時鐘）' : '') + (nx && nx.k === 'blue' ? '（實測約 42 秒）' : '（此段秒數未實測，樣板用假設）'); }
    else txt = '● 直播中' + (q >= 2 ? ' · 尚有 ' + q + ' 項未播' : '') + (LV.paused ? ' · 已暫停' : '');
    if (c.textContent !== txt) c.textContent = txt; var ar = lim + '/' + LV.order.length, R = $('#nx-live'); if (R.dataset.arr !== ar) R.dataset.arr = ar;
  }
  // —— 畫面 ——
  function frame() {
    return '<header class="lv-head"><div><h2>完場擂台</h2><span class="lv-st"></span></div><span class="lv-ctl"></span></header><div class="lv-box"><div class="lv-hud"></div><div class="lv-ring"></div><p class="lv-cap" aria-live="polite"></p><div class="lv-say"><div class="lv-b lv-blue"></div><div class="lv-b lv-red"></div></div><div class="lv-foot"></div></div><div class="lv-time"></div>';
  }
  function draw(anim) {
    var R = $('#nx-live'); if (!R || !LV) return; var d = LV.d, rows = d.rows || [], O = LV.order, ci = LV.view != null ? LV.view : LV.cur, s = O[ci] || null, unchecked = LV.mode === 'live' && limit() < O.length;
    var seenC = {}, seenA = {}, judged = {}; for (var i = 0; i <= ci; i++) { var o = O[i]; if (o.k === 'blue') seenC[o.i] = 1; if (o.k === 'red') seenA[o.i + ':' + o.j] = 1; if (o.k === 'judge') judged[o.i] = 1; }
    if (LV.mode === 'idle') rows.forEach(function (r, i) { seenC[i] = judged[i] = 1; (r.attacks || []).forEach(function (a, j) { seenA[i + ':' + j] = 1; }); });
    // 頂部計數條：論點按判決、攻擊按成立與否；未判的空心
    var cs = '', as = '', nc = 0, na = 0; rows.forEach(function (r, i) { if (!seenC[i]) return; nc++; var v = judged[i] && r.verdict && VN(r.verdict); cs += '<i class="' + (v ? v[0] : 'on') + '" title="第 ' + (i + 1) + ' 點' + (v ? '：' + v[2] : '') + '">' + (v ? v[1] : '') + '</i>'; (r.attacks || []).forEach(function (a, j) { if (!seenA[i + ':' + j]) return; na++; var l = judged[i] && LN[a.landed]; as += '<i class="' + (l ? l[0] : 'on') + '" title="' + esc(a.persona) + (l ? '：' + l[2] : '') + '">' + (l ? l[1] : '') + '</i>'; }); });
    var lab = !s ? (LV.mode === 'live' ? '等候開場' : '') : s.k === 'open' ? '開場' : s.k === 'blue' ? '藍方出論點 · 第 ' + (s.i + 1) + ' 點' : s.k === 'red' ? '第 ' + (s.i + 1) + ' 點 · 紅方第 ' + (s.j + 1) + ' 擊' : s.k === 'reb' ? '藍方反駁 · 第 ' + (s.i + 1) + ' 點' : s.k === 'judge' ? '裁判判決 · 第 ' + (s.i + 1) + ' 點' : '完場';
    if (LV.mode === 'idle') lab = '完場';
    $('.lv-hud', R).innerHTML = '<div class="lv-hb"><span>藍方 · 論點 ' + nc + '</span><span class="lv-segs">' + cs + '</span></div><b>' + esc(lab) + '</b><div class="lv-hr"><span>紅方 · 攻擊 ' + na + '</span><span class="lv-segs">' + as + '</span></div>';
    // 對話泡
    var un = unchecked ? '<small class="lv-un">未經核對</small>' : '', r = s && s.i != null ? rows[s.i] : null, a = r && s.j != null ? r.attacks[s.j] : null, B = '', Rd = '';
    var head = function (r, i) { var ev = +r.claim.evidence || 0; return '<b class="lv-h">第 ' + (i + 1) + ' 點 · ' + esc(r.claim.topic || '') + '</b>'; };
    var evs = function (r) { var ev = Math.max(0, Math.min(4, +r.claim.evidence || 0)), bars = ''; for (var k = 0; k < 5; k++) bars += '<i' + (k <= ev ? ' class="on"' : '') + '></i>'; return '<span class="lv-ev">對方做到哪一步<span class="nx-st5">' + bars + '</span><b>' + EVN[ev] + '</b></span>'; };
    if (LV.mode === 'idle' || (s && s.k === 'end')) { var sc = d.score || {}; B = '<b class="lv-h">裁判總評</b>' + esc(sc.overall || (d.synthesis || {}).overall || ''); Rd = '<b class="lv-h">全場</b>' + (sc.nextStep ? nextCounts(sc.nextStep) : (sc.standing || 0) + ' 點站得住腳 · ' + (sc.wounded || 0) + ' 點被找到弱點 · ' + (sc.fallen || 0) + ' 點被推翻') + '<br>紅方 ' + rows.reduce(function (n, r) { return n + (r.attacks || []).length; }, 0) + ' 擊'; }
    else if (!s) { B = '<span class="lv-mute">藍方準備論點中……</span>'; Rd = '<span class="lv-mute">紅方等候中……</span>'; }
    else if (s.k === 'open') { B = '<b class="lv-h">藍方主張</b>' + esc(d.thesis || ''); var ps = []; rows.forEach(function (r) { (r.attacks || []).forEach(function (a) { if (ps.indexOf(a.persona) < 0) ps.push(a.persona); }); }); Rd = '<b class="lv-h">紅方今場的身份</b><span class="lv-ps">' + ps.map(function (p) { return '<span>' + face(pface(p)) + esc(p) + '</span>'; }).join('') + '</span>'; }
    else if (s.k === 'blue') { B = un + head(r, s.i) + esc(r.claim.claim) + evs(r); Rd = '<span class="lv-mute">紅方讀緊這一點……</span>'; }
    else if (s.k === 'red') { B = head(r, s.i) + esc(clip(r.claim.claim, 90)) + evs(r); Rd = un + '<b class="lv-h">' + face(pface(a.persona)) + esc(a.persona) + ' · <em class="sev sev' + esc(a.severity) + '">' + esc(a.severity) + '</em></b>' + esc(a.attack) + (a.failureScenario ? '<span class="lv-if"><b>若成真：</b>' + esc(a.failureScenario) + '</span>' : '') + (a.refuteBy ? '<span class="lv-if"><b>要推翻：</b>' + esc(a.refuteBy) + '</span>' : ''); }
    else if (s.k === 'reb') { var st = SN[a.rebuttal.stance] || ['push', a.rebuttal.stance]; B = un + head(r, s.i) + '<em class="lv-stance ' + st[0] + '">' + esc(st[1]) + '</em>' + esc(a.rebuttal.text); Rd = '<b class="lv-h">' + face(pface(a.persona)) + esc(a.persona) + ' 這一擊</b>' + esc(clip(a.attack, 110)); }
    else if (s.k === 'judge') { B = head(r, s.i) + esc(clip(r.claim.claim, 90)) + evs(r); Rd = un + '<b class="lv-h">每一擊成立與否</b>' + (r.attacks || []).map(function (a) { var l = LN[a.landed] || ['on', '？', a.landed || '未判']; return '<span class="lv-land ' + l[0] + '"><i>' + l[1] + '</i>' + esc(a.persona) + '：' + l[2] + (a.landedNote ? '<small>' + esc(clip(a.landedNote, 70)) + '</small>' : '') + '</span>'; }).join(''); }
    $('.lv-blue', R).innerHTML = B; $('.lv-red', R).innerHTML = Rd;
    // 擂台：演法及大字全由資料決定，做法只在上面 ARENA；停下看某一幕時不動，角色停在最說明事情的一格
    var AN = window.SOS_NAMES.dash, km1 = s && s.k === 'judge' ? km(s.i).map(function (k, x) { return '<span class="lv-km" style="top:' + (62 + x * 34) + 'px">★ ' + esc(KMN[k.kind] || k.kind) + '</span>'; }).join('') : '', idle = LV.mode === 'idle' || !s || (s.k === 'end' && !anim);
    var sp = s ? ARENA.spec(LV.mode === 'idle' ? 'end' : s.k === 'reb' ? 'rebuttal' : s.k, r, a, s.j, s.i) : { act: 'wait', word: '', tags: [] }, rp = a ? a.persona : AN.arena_red;
    $('.lv-ring', R).outerHTML = ARENA.ring(sp, { k: 'k-' + (s ? s.k : 'wait'), rest: idle, still: !idle && !anim, dim: !idle && s.k === 'blue', label: AN.arena_ringLabel + lab, blue: AN.arena_blue, judge: AN.arena_judge + ' Zero', who: rp, face: a ? face(pface(rp), 'lv-face') : '', extra: km1 });
    // 旁述：只用欄位砌句
    var cap = '';
    if (LV.mode === 'idle') cap = '這場已完場。可重播全場，或按回合、只播關鍵時刻重看。';
    else if (!s) cap = '藍方先寫齊全部論點才開打。';
    else if (s.k === 'open') cap = '第 ' + d.n + ' 場開打：' + clip((d.topic || {}).title || '', 60);
    else if (s.k === 'blue') cap = '藍方亮出第 ' + (s.i + 1) + ' 點（' + (r.claim.topic || '') + '）：證據停在「' + EVN[Math.max(0, Math.min(4, +r.claim.evidence || 0))] + '」。';
    else if (s.k === 'red') cap = '紅方以「' + a.persona + '」質疑第 ' + (s.i + 1) + ' 點' + (hit(s).act === 'heavy' ? '，重擊' : '') + (hit(s).hits >= 3 ? '，連擊第 ' + hit(s).hits + ' 下' : '') + (a.landed === '不成立' ? '，裁判判這一擊不成立' : '') + '。';
    else if (s.k === 'reb') cap = '藍方對「' + a.persona + '」' + ((SN[a.rebuttal.stance] || [0, a.rebuttal.stance])[1]) + '。';
    else if (s.k === 'judge') { var c3 = { hit: 0, half: 0, miss: 0 }; (r.attacks || []).forEach(function (a) { var l = LN[a.landed]; if (l) c3[l[0]]++; }); cap = '裁判判第 ' + (s.i + 1) + ' 點「' + (VN(r.verdict) || [0, 0, r.verdict.verdict])[2] + '」：' + c3.hit + ' 擊成立、' + c3.half + ' 擊部分成立、' + c3.miss + ' 擊不成立。'; }
    else cap = '完場：' + (d.score && d.score.nextStep ? nextCounts(d.score.nextStep) : ((d.score || {}).standing || 0) + ' 點站得住腳、' + ((d.score || {}).wounded || 0) + ' 點被找到弱點、' + ((d.score || {}).fallen || 0) + ' 點被推翻') + '。';
    $('.lv-cap', R).textContent = cap;
    // 底部結論：判決、弱在哪、證據另列
    $('.lv-foot', R).innerHTML = s && s.k === 'judge' ? '<span class="lv-seal sm ' + (VN(r.verdict) || ['stand'])[0] + '"><i>' + (VN(r.verdict) || [0, '？'])[1] + '</i>' + esc((VN(r.verdict) || [0, 0, r.verdict.verdict])[2]) + '</span><span><b>弱在哪：</b>' + esc(r.verdict.reason || '') + '</span><small>辯論結果不是證據</small>' : '<small>辯論結果不是證據 · 攻守動作及大字只照真實判定播</small>';
    // 時間軸：每一幕一格，關鍵時刻插旗；按格跳到該幕
    var pins = {}; (d.keyMoments || []).forEach(function (k) { rows.forEach(function (r, i) { if (r.claim.id === k.ref) pins[i] = (pins[i] || []).concat(KMN[k.kind] || k.kind); }); });
    var lim = limit();
    $('.lv-time', R).innerHTML = '<div class="lv-tl">' + O.map(function (o, n) { var pin = o.k === 'judge' && pins[o.i]; return '<button type="button" class="t-' + o.k + (n <= LV.cur || LV.mode === 'idle' ? ' done' : '') + (n === ci && LV.mode !== 'idle' ? ' cur' : '') + (n >= lim ? ' later' : '') + '" data-n="' + n + '" title="' + esc(pass(o) + (o.i != null ? ' · 第 ' + (o.i + 1) + ' 點' : '') + (pin ? ' · ★ ' + pin.join('、') : '')) + '">' + (pin ? '<em>★</em>' : '') + '</button>'; }).join('') + '</div><div class="lv-rounds"><span>按回合重播</span>' + rows.map(function (r, i) { var v = r.verdict && VN(r.verdict); return '<button type="button" class="' + (v ? v[0] : '') + '" data-r="' + i + '">' + (v ? v[1] + ' ' : '') + (i + 1) + '</button>'; }).join('') + '</div>';
    $$('.lv-tl button', R).forEach(function (b) { b.onclick = function () { var n = +b.dataset.n; if (LV.mode === 'idle') { LV.mode = 'replay'; LV.order = LV.live; LV.cur = n; LV.paused = true; } else if (n > lim - 1) return; else if (LV.mode === 'live') LV.view = n; else { LV.cur = n; LV.paused = true; } draw(false); }; });
    $$('.lv-rounds button', R).forEach(function (b) { b.onclick = function () { startReplay([+b.dataset.r]); }; });
    ctl(); wait();
  }
  function ctl() {
    var c = $('#nx-live .lv-ctl'); if (!c) return; var B = function (id, t, on) { return '<button type="button" class="btn small' + (on ? ' primary' : '') + '" data-a="' + id + '">' + t + '</button>'; };
    var h = B('all', '▶ 重播全場', LV.mode === 'idle') + (LV.d.keyMoments && LV.d.keyMoments.length ? B('keys', '只播關鍵時刻') : '');
    if (LV.mode !== 'idle') h += B('pause', LV.paused ? '繼續' : '暫停') + (LV.mode === 'replay' ? B('prev', '上一幕') + B('next', '下一幕') + '<select class="lv-speed" aria-label="重播速度">' + [0.75, 1, 1.5, 2].map(function (v) { return '<option value="' + v + '"' + (v === LV.uspeed ? ' selected' : '') + '>' + v + ' 倍</option>'; }).join('') + '</select>' : '') + (LV.view != null ? B('back', '回到直播最新', 1) : '') + B('skip', limit() >= LV.order.length ? '跳到結果' : '跳到最新');
    if (c.dataset.h !== h) { c.innerHTML = h; c.dataset.h = h; }
    $$('button', c).forEach(function (b) { b.onclick = function () { var a = b.dataset.a; if (a === 'live1') startLive(1); else if (a === 'live4') startLive(4); else if (a === 'all') startReplay(); else if (a === 'keys') { var ks = []; LV.d.keyMoments.forEach(function (k) { LV.d.rows.forEach(function (r, i) { if (r.claim.id === k.ref && ks.indexOf(i) < 0) ks.push(i); }); }); if (ks.length) startReplay(ks); } else if (a === 'pause') { LV.paused = !LV.paused; LV.end = 0; if (LV.paused) draw(false); else { ctl(); wait(); } } else if (a === 'prev') { LV.paused = true; LV.cur = Math.max(0, LV.cur - 1); draw(false); } else if (a === 'next') { LV.paused = true; LV.cur = Math.min(LV.order.length - 1, LV.cur + 1); draw(true); } else if (a === 'back') { LV.view = null; draw(false); } else if (a === 'skip') skip(); }; });
    var se = $('.lv-speed', c); if (se) se.onchange = function () { LV.uspeed = +se.value; };
  }
  // 完場的三件事只由新排法（dashboard.html belowDone，讀 debate-lib briefOf）出一組；擂台不再自算（第四稿 F 批，Sol F04）
  // 開場建議題目：全由程式從現有資料砌，不叫 AI；一按只顯示會怎樣開場（樣板不會真的開場）
  function topics() {
    var D = DEB || {}, H = DATA || {}, out = [], used = {}, tg = {}, M = (wgDetail().matches || []);
    M.forEach(function (m) { var t = m.topic || {}; if (t.targetId) tg[t.targetId] = m.n; if (t.title) tg['t:' + t.title] = m.n; });
    var seats = function (type) { var T = (D.types || []).filter(function (t) { return t.id === type; })[0], s = T ? T.seats.slice() : []; if (type === 'business' && D.suggestedSeat && s.length < 6 && s.indexOf(D.suggestedSeat.name) < 0) s.push(D.suggestedSeat.name); return s; };
    var money = /收費|價錢|定價|月費|付款|資助|預付/;
    var add = function (src, type, title, why, target) { if (!title) return; var n = (used[src] = (used[src] || 0) + 1); if (n > 2) return; var hit = (target && tg[target]) || tg['t:' + title]; out.push({ src: src, type: type, title: clip(title, 120), why: why, seats: seats(type), done: hit || 0, target: target || '' }); };
    var ck = ((H.brain || {}).items || []).filter(function (x) { return x.id === 'checkup'; })[0], weak = ck && ck.detail && ck.detail.weak || [];
    weak.forEach(function (w) { add('weak', money.test(w.title) ? 'pricing' : 'business', w.title, '生意體檢列為最弱環節；最便宜的試法已列明，打完即知值不值得試。', w.assumptionId); });
    var d = LV.d; if (d) { var hurt = (d.keyMoments || []).filter(function (k) { return k.kind === '最傷'; })[0]; var s0 = d.synthesis || {}, n0 = (s0.riskNow || [])[0], r0 = n0 && (s0.topRisks || []).filter(function (r) { return Number(r.rank) === n0.rank; })[0]; if (hurt || r0) add('last', 'business', r0 ? r0.risk : hurt.text, '上一場（第 ' + d.n + ' 場）判為「最傷」的一點；改了做法後值得再打一次。'); if (d.missedStrategy) add('last', 'strategy', d.missedStrategy.name + '：' + d.missedStrategy.summary, '上一場紅方補充的新路線，未經辯論。'); }
    (((H.assumptions || {}).list) || []).filter(function (a) { return a.status === 'open'; }).forEach(function (a) { add('as', money.test(a.text) ? 'pricing' : 'business', a.text, '證據仍停在「假設」，投入前值得先讓紅方拆一次。', a.id); });
    (H.milestones || []).filter(function (m) { return m.state === 'active'; }).forEach(function (m) { add('ms', 'milestone', m.title, '進行中的里程碑' + (m.targetDate ? '（目標 ' + m.targetDate + '）' : '') + '：預演最可能卡關的一步。', m.id); });
    (D.routes || []).forEach(function (r) { add('route', 'strategy', r.name, '業務路徑上的一條路線，未單獨打過。', r.id); });
    out.sort(function (a, b) { return (a.done ? 1 : 0) - (b.done ? 1 : 0); });
    return out.slice(0, 4);
  }
  function topicBox() {
    var L = topics(); if (!L.length) return null; var box = el('section', 'lv-topics');
    box.innerHTML = '<div class="lv-th"><h3>下一場打哪一題？</h3><p>Zero 從你的紀錄挑出這幾題；按一下即填好題目、類型及紅方身份，亦可自己寫。</p></div><div class="lv-tc">' + L.map(function (t, i) { return '<button type="button" class="lv-card" data-t="' + i + '"><span class="lv-rank">' + (i + 1) + '</span><em>' + TPN[t.type] + '</em><b>' + esc(clip(t.title, 64)) + '</b><dl><dt>為甚麼值得打</dt><dd>' + esc(t.why) + '</dd><dt>紅方身份</dt><dd>' + esc(t.seats.join('、')) + '</dd></dl>' + (t.done ? '<i class="lv-done">第 ' + t.done + ' 場打過 · 可重測</i>' : '') + '</button>'; }).join('') + '</div><div class="lv-pick" hidden></div>';
    $$('.lv-card', box).forEach(function (b) { b.onclick = function () { var t = L[+b.dataset.t], p = $('.lv-pick', box); $$('.lv-card', box).forEach(function (x) { x.classList.toggle('on', x === b); }); p.hidden = false; p.innerHTML = '<b>會這樣開場</b><dl><dt>題目</dt><dd>' + esc(t.title) + '</dd><dt>類型</dt><dd>' + TPN[t.type] + '</dd><dt>紅方身份</dt><dd>' + esc(t.seats.join('、')) + '（可加減）</dd><dt>力度</dt><dd>一般</dd></dl><a class="btn primary" href="/#/debate/new/' + t.type + '">到開場頁（已代填）</a><small>題目、類型及紅方身份會代填；你在開場頁按「開場」才真的開場。</small>'; $('a', p).onclick = function () { try { sessionStorage.setItem('cz-debate-prefill', JSON.stringify({ type: t.type, title: t.title, seats: t.seats })); } catch (e) { } }; }; });
    return box;
  }
  function live(S) {
    if (wgBusy()) { if (LV && LV.timer) clearInterval(LV.timer); LV = null; delete document.documentElement.dataset.lv; ['#nx-live', '.lv-topics'].forEach(function (s) { var e = $(s); if (e) e.remove(); }); return; }
    var arena = $('#arena', S); if (!arena) return;
    var want = new URLSearchParams(location.search).get('match');
    if (!LV) { if (!DATA || Date.now() - LVFAIL < 30000) return; var wd = wgDetail(), ms = (wd.matches || []).slice().sort(function (a, b) { return (b.n || 0) - (a.n || 0); }), id = want || (ms[0] && ms[0].id); if (!id) return; LV = { busy: 1 }; (wd.id === id && wd.rows ? Promise.resolve(wd) : getj('/api/debate/match?id=' + encodeURIComponent(id)).then(function (j) { if (!j || !j.match) throw new Error('match ' + id); return j.match; })).then(function (m) { LV = { id: id, d: m, mode: 'idle', uspeed: 1, cur: 0, view: null, end: 0 }; LV.live = scenes(LV.d, 'live'); LV.round = scenes(LV.d, 'round'); LV.order = LV.live; LV.cur = LV.order.length - 1; LV.timer = setInterval(tick, 200); later(); }).catch(function (e) { LV = null; LVFAIL = Date.now(); console.error('nx-live', e); }); return; }
    if (LV.busy) return;
    if (want && want !== LV.id) { clearInterval(LV.timer); LV = null; return; }
    document.documentElement.dataset.lv = '1';
    if (!$('#nx-live', S)) { var R = el('section', 'lv', frame()); R.id = 'nx-live'; R.setAttribute('aria-label', '紅藍對打完場重播'); arena.before(R); ARENA.warm(); draw(false); }
    // 「下一場打哪一題？」：最新一場未做完（要回應、轉強中、等採用、未完成）時放頁尾，做完才放頁頂，免蓋過眼前這一場要做的事
    if (nxDebate()) { var tb = $('.lv-topics', S), nav = $('.nx-relay', S) || $('.bnav', S), undone = ['zero', 'respond', 'adopt', 'failed'].indexOf((wgDetail().turn || {}).act) >= 0; if (!tb) tb = topicBox(); if (tb && nav && (undone ? S.lastElementChild !== tb : nav.nextElementSibling !== tb)) { if (undone) S.append(tb); else nav.after(tb); } }
  }
    return live;
  })();

  function sched() {
    var S = $('#schedule'); if (!S) return; var G = [], cur0 = null; [].forEach.call(S.children, function (l) { if (l.classList.contains('dh')) { var t = tx(l), over = /逾期/.test(t), d = over ? null : dateOf(t); cur0 = { k: over ? 'over' : d ? String(d.left) : t, t: t, d: d, n: [] }; G.push(cur0); } else if (!$('.k', l)) l.classList.add('nx-note'); else if (cur0) cur0.n.push(l); });
    if (!G.length) return; if (!G.some(function (x) { return x.k === dayKey; })) dayKey = G[0].k; S.classList.add('nx-day');
    G.forEach(function (x) { x.n.forEach(function (l) { l.classList.toggle('nx-on', x.k === dayKey); }); });
    var bar = $('.nx-days'), key = G.map(function (x) { return x.k + ':' + x.n.length; }).join('|') + new Date().toDateString(); if (!bar || bar.dataset.key !== key) {
      if (bar) bar.remove(); bar = el('div', 'nx-days'); bar.dataset.key = key; bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', '未來兩星期，按一日看當日的事'); var by = {}; G.forEach(function (x) { by[x.k] = x; });
      var add = function (k, s, b, x, cls) { var e = el('button', cls, '<small></small><b></b><i></i>'); e.type = 'button'; e.dataset.k = k; $('small', e).textContent = s; $('b', e).textContent = b; $('i', e).textContent = x ? x.n.length + ' 件' : ''; if (x) { e.classList.add('has'); e.onclick = function () { dayKey = k; sched(); }; } else e.disabled = true; bar.append(e); };
      if (by.over) add('over', '已逾期', String(by.over.n.length), by.over, 'over'); var z = new Date(); for (var i = 0; i < 14; i++) { var q2 = new Date(z.getFullYear(), z.getMonth(), z.getDate() + i), wd = q2.getDay(); add(String(i), i ? '日一二三四五六'.charAt(wd) : '今日', q2.getDate() === 1 || !i ? (q2.getMonth() + 1) + '/' + q2.getDate() : String(q2.getDate()), by[i], wd % 6 ? '' : 'we'); }
      G.forEach(function (x) { if (x.k !== 'over' && !(+x.k >= 0 && +x.k < 14)) add(x.k, x.t.slice(0, 6), '…', x, ''); }); bar.classList.toggle('x', bar.children.length !== 15); S.before(bar);
    }
    [].forEach.call(bar.children, function (b) { b.setAttribute('aria-pressed', String(b.dataset.k === dayKey)); });
  }
  // 生意大腦（總覽）。HOT：頂部圖內各成員的中線（佔闊度百分比）
  var HOT = [['checkup', 19.3], ['wargame', 30.7], ['opportunities', 57.2], ['routes', 68.3], ['pipeline', 80.3]], five = null, wide = false;
  function brain() {
    var T = $('.btiles'); if (!T) return; var tiles = $$('.btile', T), idx = function (k) { return tiles.map(function (t) { return t.dataset.item; }).indexOf(k); };
    tiles.forEach(function (t) { who(t, FACEOF[t.dataset.item] == null ? 2 : FACEOF[t.dataset.item]); });
    var go = function (k) { var L = $('.btiles'), i = L ? $$('.btile', L).map(function (t) { return t.dataset.item; }).indexOf(k) : -1; if (i >= 0 && L._go) L._go(i); };
    var ws = $('#wait-strip'), ul = ws && $('ul', ws); if (ul && !ul._nx) { $$('li', ul).forEach(function (l) { l.classList.add('nx-ws'); who(l, FACEOF[l.dataset.item] == null ? 2 : FACEOF[l.dataset.item]); var b = $('.tx b', l), n = NAME[l.dataset.item]; if (b && n && !$('.tx i', l)) { var i = el('i'); i.textContent = n; b.before(i); while (b.textContent.indexOf(n) === 0) b.textContent = b.textContent.replace(new RegExp('^' + n + '(回應)?：'), '').replace(new RegExp('^' + n + '$'), '') || n + ' '; } }); var o = el('div', 'nx-out'); ul.before(o); o.append(ul); rail(ul, false, 'ws'); }
    var bar = $('.nx-five'); if (!bar) { bar = el('div', 'nx-five'); bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', '五項分析'); tiles.forEach(function (t) { var b = el('button', '', '<span><b></b><small></small></span>'); b.type = 'button'; $('b', b).textContent = NAME[t.dataset.item] || tx($('h3', t)); who(b, FACEOF[t.dataset.item] == null ? 2 : FACEOF[t.dataset.item]); b.onclick = function () { go(t.dataset.item); }; bar.append(b); }); T.before(bar); }
    [].forEach.call(bar.children, function (b, i) { var t = tiles[i]; if (!t) return; set($('small', b), tx($('.bt .tag', t))); b.classList.toggle('wait', t.dataset.s === 'waiting'); });
    if (!T._nx) { T._on = function (n) { [].forEach.call(bar.children, function (b, i) { if (i === n) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); }); }; rail(T, false, 'five'); if (five == null) { five = 1; var w = tiles.map(function (t) { return t.dataset.s; }).indexOf('waiting'); if (w > 0) { var mid = function () { T.scrollTo({ left: tiles[w].offsetLeft + tiles[w].offsetWidth / 2 - T.clientWidth / 2, behavior: 'instant' }); T._mark(); }; mid(); requestAnimationFrame(mid); setTimeout(mid, 260); } } }
    var rm = $('.nx-room'); if (rm) { var h = $('.nx-hot', rm); if (!h) { h = el('div', 'nx-hot'); HOT.forEach(function (v) { var b = el('button', '', '<span></span>'); b.type = 'button'; b.dataset.k = v[0]; b.style.left = v[1] + '%'; $('span', b).textContent = NAME[v[0]]; b.onclick = function (e) { e.stopPropagation(); go(v[0]); var f = $('.nx-five'); if (f) window.scrollBy({ top: f.getBoundingClientRect().top - 180, behavior: 'smooth' }); }; h.append(b); }); rm.append(h); } $$('button', h).forEach(function (b) { var t = tiles[idx(b.dataset.k)]; b.classList.toggle('wait', !!t && t.dataset.s === 'waiting'); }); }
    var A = $('#f02-assumptions'), L = A && $('ul.f02-assumptions', A); if (!L) return;
    if (!wide) { var more = $$(':scope>p .btn', A).filter(function (b) { return /全部查看/.test(tx(b)); })[0]; if (more) { wide = true; more.click(); later(); return; } }
    var G = ['假設', '口頭表示', '實際行動', '付出成本', '形成依賴'], items = $$(':scope>li', L), of = function (l) { return G.indexOf(tx($('.f02-grade', l))); }, st = $('.nx-stair', A);
    if (!st) { st = el('div', 'nx-stair'); st.setAttribute('role', 'group'); st.setAttribute('aria-label', '各級有幾多條假設'); G.forEach(function (g, i) { var b = el('button', '', '<b></b><small>' + g + '</small>'); b.type = 'button'; b.style.setProperty('--i', i); b.onclick = function () { var l = $('ul.f02-assumptions', A), k = $$(':scope>li', l).map(of).indexOf(i); if (k >= 0 && l._go) l._go(k); }; st.append(b); }); A.append(st); }
    [].forEach.call(st.children, function (b, i) { var c = items.filter(function (l) { return of(l) === i; }).length; set($('b', b), String(c)); b.classList.toggle('has', c > 0); });
    if (!L._nx && items.length > 1) { L.classList.add('nx-cards'); rail(L, true, 'as'); }
  }
  var many = function (c) { if (c && !c._nx && [].filter.call(c.children, function (e) { return e.offsetHeight; }).length > 3) { c.classList.add('nx-cards'); rail(c, true); } };
  // 公司概覽：用真欄位做成可滑的卡（修改照舊在原位展開）；生意模式圖加小地圖，可轉回整張
  var whole = false, FACE = { '生意類型': [2, 2], '收錢': [1, 0], '形態': [3, 0], '想做成': [0, 2] };
  function company() {
    $$('#co-faces .cv-face').forEach(function (f) { var k = FACE[tx($('small', f))]; if (k) { f.style.setProperty('--c', k[0]); f.style.setProperty('--r', k[1]); } });
    var g = $('#goal-block'), rows = g ? $$('.confirmed-row', g) : [];
    if (rows.length) { rows.forEach(function (r) { r.classList.toggle('nx-long', tx($('p', r)).length > 60); }); if (!rows[0].closest('.nx-rail')) { var o = el('div', 'nx-out'), r = el('div'); rows[0].before(o); o.append(r); rows.forEach(function (x) { r.append(x); }); rail(r, false, 'goal'); } }
    var cv = $('#canvas-confirmed'), grid = cv && $('.cv-grid', cv); if (!grid) return;
    var cells = $$('.cv-cell', grid), head = $('.cv-full-head', cv), map = $('.nx-map', cv), AREA = ['pa', 'ac', 're', 'va', 'cr', 'ch', 'cu', 'co', 'rv'];
    if (head && !$('.nx-view', head)) { var v = el('div', 'nx-view', '<button type="button" data-w="0">逐格細看</button><button type="button" data-w="1">看整張圖</button>'); v.onclick = function (e) { var b = e.target.closest('button'); if (b) { whole = b.dataset.w === '1'; company(); } }; head.append(v); }
    $$('.nx-view button', cv).forEach(function (b) { b.setAttribute('aria-pressed', String((b.dataset.w === '1') === whole)); });
    if (!map) { map = el('div', 'nx-map'); map.setAttribute('role', 'group'); map.setAttribute('aria-label', '生意模式圖九格，按一格跳到該格'); cells.forEach(function (c, i) { var k = AREA.filter(function (x) { return c.classList.contains('cv-' + x); })[0], b = el('button'); b.type = 'button'; b.style.gridArea = k || 'auto'; b.className = c.classList.contains('cv-zero') ? 'zero' : c.classList.contains('cv-open') ? 'open' : ''; b.textContent = tx($('h4>span', c)); b.onclick = function () { if (grid._go) grid._go(i); }; map.append(b); }); grid.before(map); }
    var bar = grid.nextElementSibling; map.style.display = whole ? 'none' : ''; grid.classList.toggle('nx-cards', !whole);
    if (!whole && !grid._nx) { grid._on = function (n) { [].forEach.call(map.children, function (b, i) { if (i === n) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); }); }; rail(grid, true, 'cv'); bar = grid.nextElementSibling; }
    if (grid._nx) { grid.classList.toggle('nx-rail', !whole); grid.classList.toggle('can', !whole && matchMedia('(hover:hover) and (pointer:fine)').matches); if (whole) { if (bar && bar.classList.contains('nx-bar')) bar.style.display = 'none'; } else if (grid._w) grid._mark(); grid._w = whole; }
  }
  // 公司現況：分件盤（揀一盤展開）
  var tray;
  function trays() {
    var c = $('#crates'), L = c ? [].slice.call(c.children) : []; if (!L.length) return;
    var cnt = function (d) { return num(tx($('h3 b', d))); }, key = function (d) { return d.dataset.crate; };
    if (!tray || !L.some(function (d) { return key(d) === tray; })) { var first = ['review', 'waiting', 'blocked', 'doing', 'todo'].map(function (k) { return L.filter(function (d) { return key(d) === k; })[0]; }).filter(function (d) { return d && cnt(d); })[0]; tray = key(first || L[0]); }
    L.forEach(function (d) {
      var on = key(d) === tray, h = $('h3', d); d.classList.toggle('nx-sel', on); d.classList.toggle('nx-zero', !cnt(d)); h.setAttribute('role', 'button'); h.tabIndex = 0; h.setAttribute('aria-expanded', String(on));
      if (!d._nx) { d._nx = 1; var pick = function () { tray = key(d); trays(); }; d.addEventListener('click', function (e) { if (!e.target.closest('button')) pick(); }); h.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } }); }
    });
    var o = $('#orbit-head'); if (o && !$('.nx-leg', o) && $('.legend', o)) { var b = el('button', 'nx-leg'); b.type = 'button'; var say = function () { set(b, o.classList.contains('nx-open') ? '收起說明' : '光和玻璃珠代表甚麼？'); b.setAttribute('aria-expanded', String(o.classList.contains('nx-open'))); }; b.onclick = function () { o.classList.toggle('nx-open'); say(); }; say(); o.append(b); }
  }
  // 同一個游標（定稿那個）給路軌用
  function follow(e, on) { cursor(); X = e.clientX; Y = e.clientY; if (!run) { run = 1; x = X; y = Y; requestAnimationFrame(tick); } cur.classList.toggle('show', on); }
  // 公司現況：路軌。車停在正在查看的站旁（查看全部時停在目前位置）；整段都可以拖，放手＝按最近那一站。
  // 拖動狀態放在頁面層，頁面中途重畫（定時讀回）也不會斷
  var cartX = null, pull = null;
  function trk() { var row = $('#strip .strip-row'), st = $$('#strip .stages .st-stage'), c = row && $('.nx-cart', row); return row && st.length ? { row: row, st: st, c: c } : null; }
  function here(st) { return st.filter(function (b) { return b.classList.contains('on'); })[0] || st.filter(function (b) { return b.classList.contains('now'); })[0] || st[0]; }
  function stop(b, t) { var r = b.getBoundingClientRect(), many = t.st.length > 3, half = many ? Math.min(75, r.width * .31) : 98; return Math.max(8, r.left - t.row.getBoundingClientRect().left + r.width * (many ? .58 : .41) - half - t.c.offsetWidth + (many ? 30 : 16)); }
  function putCart(t, v) { cartX = v; t.c.style.transform = 'translateX(' + Math.round(v) + 'px)'; }
  function nearest(t) { return t.st.reduce(function (k, b) { return Math.abs(stop(b, t) - cartX) < Math.abs(stop(k, t) - cartX) ? b : k; }, t.st[0]); }
  // 每站卡上「第 n 站」「達成 x／y」（電腦版路軌及手機站卡共用）
  function stn(st) { st.forEach(function (b, i) { var x = $('.tx', b); if (!x) return; if (x.dataset.n !== String(i + 1)) x.dataset.n = i + 1; var m = /達成 \d+／\d+/.exec(b.title || ''); if (m && x.dataset.m !== m[0]) x.dataset.m = m[0]; }); }
  function track() {
    var t = trk(); if (!t) return; var st = t.st;
    if (pg() === 'overview') stn(st); st[0].parentNode.classList.toggle('nx-many', st.length > 3);
    if (!t.c) {
      var c = t.c = el('div', 'nx-cart drag'); c.tabIndex = 0; c.setAttribute('role', 'slider'); c.setAttribute('aria-label', '拖 Zero 的車去另一個里程碑'); c.setAttribute('aria-valuemin', '1'); c.setAttribute('aria-valuemax', String(st.length)); c.setAttribute('aria-valuenow', String(st.indexOf(here(st)) + 1)); t.row.append(c);
      putCart(t, cartX == null ? stop(here(st), t) : cartX); c.getBoundingClientRect(); if (!pull) c.classList.remove('drag');
      c.addEventListener('keydown', function (e) { var i = st.indexOf(here(st)), n = e.key === 'ArrowRight' ? st[i + 1] : e.key === 'ArrowLeft' ? st[i - 1] : null; if (n) { e.preventDefault(); n.click(); setTimeout(function () { var k = $('.nx-cart'); if (k) k.focus(); }, 60); } });
      t.row.addEventListener('pointerdown', function (e) { if (e.button || e.target.closest('button,a')) return; var k = trk(); pull = { x: e.clientX, s: cartX }; k.c.classList.add('drag'); if (cur) cur.classList.add('down'); if (e.pointerType !== 'mouse') { try { t.row.setPointerCapture(e.pointerId); } catch (x) { } } e.preventDefault(); });
    }
    if (!pull) putCart(t, stop(here(st), t));
  }
  addEventListener('pointermove', function (e) {
    if (pg() !== 'overview') return; var t = trk(), on = pull || (t && e.target.closest && t.row.contains(e.target) && !e.target.closest('button,a'));
    if (e.pointerType === 'mouse' && t) { if (on) follow(e, !(pull && Math.abs(e.clientX - pull.x) > 5)); else if (cur && cur._trk) cur.classList.remove('show'); if (cur) cur._trk = !!on; }
    if (!pull || !t || !t.c) return; var dx = e.clientX - pull.x; putCart(t, Math.max(8, Math.min(t.row.clientWidth - t.c.offsetWidth - 8, pull.s + dx))); var n = nearest(t); t.st.forEach(function (b) { b.classList.toggle('nx-near', b === n); }); if (cur) { cur.classList.toggle('goL', dx < -12); cur.classList.toggle('goR', dx > 12); }
  });
  function drop(e) { if (!pull) return; var mv = Math.abs(e.clientX - pull.x) > 5, t = trk(); pull = null; if (cur) cur.classList.remove('down', 'goL', 'goR'); if (!t || !t.c) return; t.c.classList.remove('drag'); t.st.forEach(function (b) { b.classList.remove('nx-near'); }); var n = nearest(t); if (mv && n !== here(t.st)) { putCart(t, stop(n, t)); n.click(); } else putCart(t, stop(here(t.st), t)); }
  addEventListener('pointerup', drop); addEventListener('pointercancel', drop);
  addEventListener('resize', function () { if (pg() === 'overview' && innerWidth > 760) track(); else if (pg() === 'path') path(); });
  // 公司現況：其他資料三段放同一個位置
  var tab = 'deliveries', TABS = { deliveries: 7, brain: 3, index: 4 };
  function tabs() {
    var f = $$('#ov .ov-fold'); if (f.length < 2) return; var box = f[0].parentNode, bar = $('.nx-tabs', box); box.classList.add('nx-tabbed'); if (!f.some(function (x) { return x.dataset.fold === tab; })) tab = f[0].dataset.fold;
    if (!bar) { bar = el('div', 'nx-tabs'); bar.setAttribute('role', 'tablist'); f[0].before(bar); f.slice().sort(function (a, b) { return (a.dataset.fold === 'index') - (b.dataset.fold === 'index'); }).forEach(function (x) { var b = el('button', '', '<span><b></b><small></small></span><em></em>'); b.type = 'button'; b.dataset.t = x.dataset.fold; b.setAttribute('role', 'tab'); who(b, TABS[x.dataset.fold] || 0); b.onclick = function () { tab = b.dataset.t; tabs(); }; bar.append(b); }); }
    $$('button', bar).forEach(function (b) { var x = f.filter(function (y) { return y.dataset.fold === b.dataset.t; })[0]; if (!x) return; var sm = tx($('.ov-s', x)), w = /(等你|等待回覆) ?(\d+)/.exec(sm); set($('b', b), tx($('.ov-t', x))); set($('em', b), String(num(sm))); set($('small', b), w ? (w[1] === '等你' ? '等你 ' : '等待回覆 ') + w[2] : ''); b.setAttribute('aria-selected', String(b.dataset.t === tab)); });
    f.forEach(function (x) { var on = x.dataset.fold === tab; x.classList.toggle('nx-cur', on); if (on) { var h = $('.ov-fold-head', x); if (h && h.getAttribute('aria-expanded') === 'false') { h.click(); later(); } } });
    var r = { deliveries: '#dv-recent', brain: '#brain-cells' }[tab], e = r && $(r); if (e && e.offsetWidth) { if (!e._nx) { e.classList.add('nx-cards'); rail(e, true, tab); } }
  }
  var BODY = {
    pending: function () { pending(); foot(); },
    company: company,
    brain: function () { if (innerId()) inner(); else { document.documentElement.dataset.sub = ''; brain(); } },
    path: path,
    money: money,
    team: team,
    log: log,
    system: system,
    overview: function () {
      // 待辦組首行是「阻塞」時加記號，手機版把該組排在運作環之前（批 5 第 7 項）
      var tgp = $('#ov .ov-group[data-group="todo"]'), f1 = $('#ov-mrows .ov-mrow .ov-mrow-tag span'), BT = ((window.SOS_NAMES || {}).dash || {}).ovMTagBlock; if (tgp) { var blk = !!(f1 && BT && tx(f1) === BT); if (tgp.classList.contains('nx-blocked') !== blk) tgp.classList.toggle('nx-blocked'); }
      // 手機：斷線條（產品插在工具列區內，即運作環之下）移到最外層，排在運作環之前；產品照 id 拿走，不受影響
      var sbar = $('#stopped'), dhd = $('#desk-head'); if (sbar && dhd && matchMedia('(max-width:760px)').matches && sbar.parentElement !== dhd.parentElement) dhd.parentElement.prepend(sbar);
      var g = function (t) { return /紅藍對打/.test(t) ? 1 : /訪問/.test(t) ? 6 : /驗收/.test(t) ? 7 : /矛盾|體檢/.test(t) ? 0 : /里程碑|路線/.test(t) ? 4 : /商機/.test(t) ? 3 : /聯絡/.test(t) ? 5 : 2; };
      $$('#needs .needtop,#needs .chain a:not(.all)').forEach(function (e) { who(e, g(tx($('.t,b', e)))); }); $$('#brain-cells .bmini').forEach(function (e) { who(e, g(tx($('.nm', e)))); });
      qih();
      if (innerWidth > 760) { trays(); track(); tabs(); } else if (innerWidth <= 600) { trays(); stn($$('#strip .stages .st-stage')); tabs(); var pu = $('#ov-pulse'); if (pu && !pu._nx) { pu._nx = 1; pu.addEventListener('click', function () { setTimeout(function () { var h = $('#orbit-head'); if (h && innerWidth <= 600) h.scrollIntoView({ block: 'start', behavior: 'instant' }); }, 30); }); } } // 手機（產品精簡首頁的闊度）：同一套分件盤、站卡、三頁；不用路軌及車
    }
  };
  // 產品整頁重畫時，房間等會短暫不見而令捲動位置跳走：補回後還原。產品自己要求捲動（scrollTo）的不還原。換入產品時房間直接由頁頭畫，這段不用搬
  // 產品整頁重畫時，房間等會短暫不見而令捲動位置跳走：補回後還原。產品自己要求捲動（scrollTo）的不還原（第三害照顧問裁定 A 保留已批准版做法）
  var lastY = 0, seen = false, st0 = window.scrollTo; window.scrollTo = function () { lastY = null; return st0.apply(window, arguments); }; var si0 = Element.prototype.scrollIntoView, siEl = null, siArg = null; Element.prototype.scrollIntoView = function () { lastY = null; siEl = this; siArg = arguments; return si0.apply(this, arguments); }; addEventListener('scroll', function () { lastY = window.scrollY; }, { passive: true });
  var ERRS = {}; function guard(k, f) { var sel = '[data-nx-err="' + k + '"]'; try { f(); if (ERRS[k]) { ERRS[k] = 0; var o = $(sel); if (o) o.remove(); } } catch (e) { if (!ERRS[k]) console.error('nx', k, e); ERRS[k] = 1; var host = document.getElementById('app') || document.body; if (host && !$(sel)) { var p = el('p', 'nx-err'); p.textContent = window.SOS_NAMES ? window.SOS_NAMES.t('nxDrawFail') : ''; p.setAttribute('data-nx-err', k); p.setAttribute('role', 'status'); host.insertBefore(p, host.firstChild); } } }
  var q = 0; function all() { q = 0; var redrawn = seen && !$('.nx-room'), y = lastY; guard('hero', hero); guard('body', BODY[pg()] || function () { }); if (MO) MO.takeRecords(); if ($('.nx-room')) { if (redrawn && y != null && Math.abs(window.scrollY - y) > 2) st0.call(window, { top: y, behavior: 'instant' }); else if (redrawn && siEl && siEl.isConnected) si0.apply(siEl, siArg); seen = true; } siEl = null; if (lastY == null) lastY = window.scrollY; }
  function later() { if (!q) { q = 1; requestAnimationFrame(all); } }
  var burst = 0; function now() { if (burst > 12) return later(); if (!burst) requestAnimationFrame(function () { burst = 0; }); burst++; all(); }
  function qih() { var i = $('#quick-input'); if (!i) return; var h = i.offsetHeight + 'px', st = document.documentElement.style; if (st.getPropertyValue('--qih') !== h) st.setProperty('--qih', h); if (!i._nxRo && window.ResizeObserver) { i._nxRo = new ResizeObserver(qih); i._nxRo.observe(i); } }
  var TICK = '[data-hb],[data-cd],[data-since],[data-live-mirror],.ov-live,#desk-foot', isNx = function (n) { return n && n.nodeType === 1 && /(^|\s)nx-/.test(typeof n.className === 'string' ? n.className : ''); };
  function tickRec(r) { var t = r.target.nodeType === 1 ? r.target : r.target.parentElement; return !!(t && t.closest && t.closest(TICK)); }
  // 監察只濾心跳類；nx 自己在一次重畫內寫的變動，all() 完結時以 MO.takeRecords() 丟棄。重畫內按產品按鈕（.click()）之後必須 later()，否則產品因按鈕而起的同步改動會一併丟掉。
  var MO = null; function changed(rs) { for (var k = 0; k < rs.length; k++) if (!tickRec(rs[k])) return now(); }
  // 樣式次序（批 2b，照 Sol 反審收窄）：nx.css 排在頁內全部 <style> 之後。排在它之後的 <style> 移到它之前（只移位，不改內容；照文件次序，產品樣式之間的次序不變）；產品樣式檔 <link> 不搬（免重載）；之後只監察頁頭
  function keepLast(list) { var L = $('link[rel="stylesheet"][href$="nx.css"]'); if (!L) return; (list || $$('style')).forEach(function (e) { if (e.tagName === 'STYLE' && e.isConnected && (L.compareDocumentPosition(e) & 4)) L.parentNode.insertBefore(e, L); }); }
  function start() { keepLast(); addEventListener('resize', later); new MutationObserver(function (rs) { var add = []; rs.forEach(function (r) { [].forEach.call(r.addedNodes, function (n) { if (n.nodeType === 1 && n.tagName === 'STYLE') add.push(n); }); }); if (add.length) keepLast(add); }).observe(document.head, { childList: true });
    MO = new MutationObserver(changed); MO.observe(document.body, { childList: true, subtree: true, characterData: true }); later(); }
  if (document.body) start(); else addEventListener('DOMContentLoaded', start);
})();
