// 運作環（剖面工房）：輸送帶由你的門，經 Zero 的工作枱、格架及驗收，再回到你的門。接口與舊運作環相同（mount、pulse、celebrate、setPaused、setFx、flashSession、poseOf、burst、relayout、state、destroy）。
// 真實規則：玻璃珠＝真工作；金光＝等你決定的件數；綠光＝你交來而未讀的事；彗星、光束、敲打只在真有 AI 工作時出現；流星及浮牌只由 pulse()（每次讀回所見的真實轉變）觸發。
//           輸送帶慢移、塵粒、地面光環屬氣氛，離線、暫停或減少動態時停下。
// 底圖、零件是相（assets/crew-ws-*.webp，闊畫面 1870×841、手機 1254×1254 兩套座標）；光在畫布上疊加。慢電腦自動減少光點。
// 畫布資料屬性（供驗收）：data-inbox-flow、data-lit、data-particles、data-two-hop、data-sub、data-moving、data-ai-channels、data-info-flows、data-human-pulse、data-floats、data-last-pulse、data-level、data-beads、data-quality。
(function () {
  'use strict';
  var TAU = Math.PI * 2, N = 900, MAX = 16;
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); }, rnd = function (a, b) { return a + Math.random() * (b - a); };
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function btn(cls, node, fn) { var b = el('button', cls); b.type = 'button'; b.dataset.node = node; if (fn) b.addEventListener('click', fn); return b; }
  function clip(s, n) { var a = Array.from(String(s || '')); return a.length > n ? a.slice(0, n - 1).join('') + '…' : a.join(''); }
  function mmss(x) { x = Math.max(0, Math.round(x)); return String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0'); }
  function fill(t, o) { return String(t).replace(/\{(\w+)\}/g, function (_, k) { return o[k] == null ? '' : o[k]; }); }

  /* ---------- 兩套構圖的座標：PTS＝輸送帶中線（順時針）；hide＝被枱、架、門擋住的程度（1 看得見） ---------- */
  var WIDE = { id: 'wide', W: 1870, H: 841, room: '/assets/crew-ws-room-m.webp', y0: 436, y1: 670, half: 34, ball: 23, k: 1, cx: 940, tagY: 600, reach: 260, floor: [942, 575, 455, 50], door: [330, 470], gate: [300, 455], chest: [62, 470], hand: [868, 318], hit: [935, 345], beam: [948, 330], sun: 760,
    PTS: [[318, 556], [352, 520], [420, 487], [520, 462], [640, 449], [755, 443], [950, 440], [1145, 443], [1275, 450], [1400, 468], [1500, 499], [1566, 540], [1556, 585], [1490, 618], [1380, 644], [1180, 664], [940, 669], [700, 664], [520, 648], [400, 620], [330, 588]],
    hide: function (x, y) { if (y < 500 && x > 735 && x < 1165) return clamp(Math.max(752 - x, x - 1148) / 16, 0, 1); if (x > 1478 && x < 1600 && y < 566) return clamp((y - 548) / 18, 0, 1) + clamp((1494 - x) / 16, 0, 1); if (x < 362 && y < 575) return clamp((x - 340) / 22, 0, 1) + clamp((y - 556) / 18, 0, 1); return 1; },
    SPOT: { you: [310, 500], zero: [862, 330], stamp: [1215, 640], inbox: [120, 500] }, CHIP: { zero: [1165, 372], you: [400, 372], inbox: [260, 372] }, SIGN: { decision: [150, 735], awaiting: [345, 762], inbox: [98, 545] } };
  var PHONE = { id: 'phone', W: 1254, H: 1254, room: '/assets/crew-ws-room-p.webp', y0: 660, y1: 930, half: 38, ball: 34, k: 1.2, cx: 640, tagY: 850, reach: 330, floor: [628, 805, 270, 62], door: [262, 690], gate: [250, 660], chest: [40, 640], hand: [470, 370], hit: [528, 425], beam: [540, 400], sun: 620,
    PTS: [[258, 762], [296, 716], [350, 690], [440, 672], [540, 665], [640, 662], [740, 664], [840, 674], [920, 692], [990, 726], [1034, 772], [1040, 815], [1008, 857], [940, 890], [850, 912], [750, 924], [640, 928], [530, 922], [430, 905], [340, 872], [280, 830], [250, 795]],
    hide: function (x, y) { if (x < 345 && y < 765) return clamp((x - 322) / 18, 0, 1) + clamp((y - 750) / 14, 0, 1); if (x > 915 && y < 800) return clamp((932 - x) / 16, 0, 1) + clamp((y - 782) / 16, 0, 1); return 1; },
    SPOT: { you: [262, 700], zero: [540, 330], stamp: [880, 900], inbox: [70, 640] }, CHIP: { you: [560, 640], zero: [640, 640], inbox: [560, 640] } };
  [WIDE, PHONE].forEach(function (G) {
    var P = G.PTS, n = P.length, raw = [], d = [0], path = [], i, j = 0;
    P.forEach(function (_, i) { var p = [P[(i - 1 + n) % n], P[i], P[(i + 1) % n], P[(i + 2) % n]]; for (var k = 0; k < 40; k++) { var t = k / 40; raw.push([0, 1].map(function (c) { return .5 * (2 * p[1][c] + (p[2][c] - p[0][c]) * t + (2 * p[0][c] - 5 * p[1][c] + 4 * p[2][c] - p[3][c]) * t * t + (3 * p[1][c] - p[0][c] - 3 * p[2][c] + p[3][c]) * t * t * t); })); } });
    // 以地面距離（直向壓扁約 0.36）計長，令遠近速度自然
    for (i = 1; i <= raw.length; i++) d.push(d[i - 1] + Math.hypot(raw[i % raw.length][0] - raw[i - 1][0], (raw[i % raw.length][1] - raw[i - 1][1]) / .36));
    for (i = 0; i < N; i++) { var s = i / N * d[raw.length]; while (d[j + 1] < s) j++; var a = raw[j % raw.length], b = raw[(j + 1) % raw.length], q = (s - d[j]) / (d[j + 1] - d[j] || 1); path.push([a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q]); }
    G.path = path;
  });

  /* ---------- 顏色各只一個意思：琥珀＝要你做、薄荷＝Zero 收到或正在做、紅＝受阻、天藍＝你的決定送往 Zero、珍珠＝未開始；工作中的彩光用玫瑰、紫、薄荷、珍珠 ---------- */
  var C = { amber: [255, 182, 72], mint: [120, 242, 190], sky: [84, 212, 255], rose: [255, 120, 170], pearl: [255, 240, 214], red: [255, 70, 60], violet: [186, 150, 255] };
  var BEAD = { planned: [0, 'pearl'], active: [1, 'mint'], waiting: [2, 'amber'], blocked: [3, 'red'] };
  var DIR = { 'human-to-ai': 'sky', 'ai-to-human': 'amber', 'inbox-to-ai': 'mint', 'ai-to-session': 'mint', 'session-to-task': 'rose', 'ai-to-task': 'rose' };
  var glows = {};
  function glow(k) { if (glows[k]) return glows[k]; var c = document.createElement('canvas'); c.width = c.height = 128; var x = c.getContext('2d'), r = x.createRadialGradient(64, 64, 0, 64, 64, 64), q = C[k].join(); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.12, 'rgba(' + q + ',.95)'); r.addColorStop(.35, 'rgba(' + q + ',.32)'); r.addColorStop(1, 'rgba(' + q + ',0)'); x.fillStyle = r; x.fillRect(0, 0, 128, 128); return glows[k] = c; }
  var marbles = new Image();

  var S = null, G = WIDE, g = null, off = 0, belt = 0, clk = 0;   // off、belt、clk 跨 mount 保留，珠子不會跳位

  function poseOf(d) { var work = ((d.meta && d.meta.workLevel) || 0) > 0; return work ? 'working' : d.counts && d.counts.pending > 0 && d.connected !== false ? 'salute' : d.autoStopped ? 'sitting' : 'standing'; }
  function isStill() { return S.paused || S.reduced || S.data.connected === false || document.hidden; }
  function again(node, cls) { node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls); }
  function at(u) { u = ((u % 1) + 1) % 1 * N; var i = u | 0, t = u - i, a = G.path[i % N], b = G.path[(i + 1) % N]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }
  function near(y) { return clamp((y - G.y0) / (G.y1 - G.y0), 0, 1); }
  function size(y) { return (.6 + .4 * near(y)) * G.k; }
  function pct(node, x, y) { node.style.left = (x / G.W * 100).toFixed(2) + '%'; node.style.top = (y / G.H * 100).toFixed(2) + '%'; }

  function mount(root, data, opts) {
    opts = opts || {};
    if (S && S.root !== root) destroy();
    if (!S) {
      marbles.src = '/assets/crew-ws-marbles.webp'; root.textContent = ''; root.classList.add('ws');
      var room = el('img', 'w-room'), cv = el('canvas', 'o-canvas'), stage = el('div', 'o-stage'), fxa = el('div', 'o-fxa'); room.alt = ''; cv.setAttribute('aria-hidden', 'true'); fxa.setAttribute('role', 'status'); fxa.setAttribute('aria-live', 'polite');
      S = { root: root, room: room, cv: cv, stage: stage, fxa: fxa, zero: el('i', 'w-zero'), door: el('i', 'w-door'), stamp: el('i', 'w-stamp'), beads: [], fly: [], rings: [], sparks: [], dust: [], raf: 0, last: 0, q: 1, slow: 0, mx: 0, my: 0, px: 0, py: 0, frame: '', timers: [], loops: 0, wt: 0, seen: true, geo: '' };
      ['rest', 'work', 'read'].forEach(function (k) { var z = el('i', 'z-' + k); S.zero.append(z); }); root.append(room, el('i', 'w-gear a'), el('i', 'w-gear b'), S.zero, S.door, S.stamp, cv, stage, fxa); g = cv.getContext('2d');
      S.move = function (e) { if (!S) return; var b = root.getBoundingClientRect(); S.mx = (e.clientX - b.left) / b.width - .5; S.my = (e.clientY - b.top) / b.height - .5; }; S.leave = function () { if (S) S.mx = S.my = 0; }; root.addEventListener('pointermove', S.move); root.addEventListener('pointerleave', S.leave);
      S.vis = function () { if (S) run(); }; document.addEventListener('visibilitychange', S.vis);
      S.io = new IntersectionObserver(function (es) { if (S) { S.seen = es[es.length - 1].isIntersecting; run(); } }); S.io.observe(root);
      S.ro = new ResizeObserver(function () { if (S) fit(); }); S.ro.observe(root);
    }
    S.data = data; S.n = data.names || {}; S.paused = !!opts.paused; S.fx = opts.fx !== false; S.reduced = !!opts.reduced;
    build(); fit(true); return api;
  }
  function destroy() { if (!S) return; cancelAnimationFrame(S.raf); S.timers.forEach(clearTimeout); document.removeEventListener('visibilitychange', S.vis); S.root.removeEventListener('pointermove', S.move); S.root.removeEventListener('pointerleave', S.leave); S.io.disconnect(); S.ro.disconnect(); S.root.classList.remove('ws', 'ph', 'still', 'has-work', 'offline'); S.root.textContent = ''; S = null; }
  function fit(force) {
    var w = S.root.clientWidth; if (!w) return; var geo = w < 760 ? PHONE : WIDE;
    if (S.geo !== geo.id) { G = geo; S.geo = geo.id; S.root.classList.toggle('ph', geo === PHONE); S.room.src = geo.room; place(); S.dust = Array.from({ length: 46 }, function () { return { x: rnd(60, G.sun - 60), y: rnd(60, 620), vx: rnd(3, 13), vy: rnd(1, 7), r: rnd(2.5, 7), p: rnd(0, 9) }; }); force = true; }
    var h = S.cv.clientHeight, dpr = Math.min(S.q < .7 ? 1 : 2, devicePixelRatio || 1), cw = Math.round(w * dpr), ch = Math.round(h * dpr);
    if (S.cv.width !== cw || S.cv.height !== ch) { S.cv.width = cw; S.cv.height = ch; force = true; } S.sc = cw / G.W; if (S.W !== w) { S.W = w; place(); } S.H = h; if (force) run();
  }
  function run() { cancelAnimationFrame(S.raf); S.root.classList.toggle('still', isStill()); S.last = performance.now(); if (isStill() || !S.seen) { S.fly.splice(0).forEach(function (f) { if (f.done) f.done(); }); S.rings = []; S.sparks = []; paint(0); if (!marbles.complete) marbles.onload = function () { if (S) paint(0); }; } else S.raf = requestAnimationFrame(tick); }
  function later(fn, ms) { var id = setTimeout(function () { if (S) { S.timers = S.timers.filter(function (x) { return x !== id; }); fn(); } }, ms); S.timers.push(id); }
  function tick(now) {
    if (!S) return; if (!S.root.isConnected) return destroy(); if (isStill() || !S.seen) return run();
    var raw = now - S.last; S.last = now;
    // 慢電腦：持續低過每秒約 30 格就把光點減一級（最多兩級）
    S.slow = raw > 34 && raw < 400 ? S.slow + 1 : Math.max(0, S.slow - .5); if (S.slow > 30 && S.q > .5) { S.q -= .3; S.slow = 0; fit(); cancelAnimationFrame(S.raf); }
    paint(clamp(raw / 1000, 0, .05)); S.raf = requestAnimationFrame(tick);
  }

  /* ---------- 由真實資料砌牌、珠、燈 ---------- */
  function build() {
    var d = S.data, n = S.n, c = d.counts, live = d.connected !== false, lv = live ? (d.meta && d.meta.workLevel) || 0 : 0, ses0 = (d.sessions || []).map(function (z) { return live || z.state !== 'working' ? z : Object.assign({}, z, { state: 'unknown', sub: 0 }); }), st = S.stage; st.textContent = ''; S.level = lv; S.hold = null; c = c || { pending: 0, awaiting: 0, inbox: 0 };
    S.root.dataset.level = String(lv); S.root.dataset.name = n.orbit || '運作環'; S.root.classList.toggle('has-work', lv > 0); S.root.classList.toggle('offline', !live); S.root.classList.toggle('is-sim', !!d.sim);
    var pose = poseOf(d); S.zero.dataset.pose = pose; S.zero.setAttribute('role', 'img'); S.zero.setAttribute('aria-label', n['clayLead_' + pose] || ''); S.zero.title = n['clayLead_' + pose] || ''; S.frame = '';
    // 三塊牌：你決定、等你回覆、交給 Zero 的事
    S.chips = [['decision', n.humanCore || '創辦人決定', c.pending, S.handUntil > performance.now() ? n.humanHandoff || '' : fill(n.pendingGlobal || '全局 {n} 項待決', { n: c.pending })], ['awaiting', n.awaiting || '等你回覆', c.awaiting, c.awaiting + ' 件'], ['inbox', n.inbox || '交給 Zero 的事', c.inbox, c.processing ? (n.processingL || '處理中') + ' ' + mmss(c.elapsed || 0) : c.inbox + ' 件', n.unprocessed || '未處理']].map(function (x) {
      var b = btn('w-paper o-chip' + (x[2] > 0 && live ? ' hot' : '') + (x[0] === 'inbox' && c.processing ? ' processing' : ''), x[0] === 'decision' ? 'human' : 'need:' + x[0], function () { if (S.data.onNeed) S.data.onNeed(x[0]); });
      b.dataset.need = x[0]; b.dataset.count = String(x[2]); var sm = el('small', null, x[3]); if (x[0] === 'inbox' && c.processing) sm.setAttribute('data-inbox-timer', '1'); if (x[4] && !c.processing) sm.prepend(el('span', 'pre', x[4] + ' ')); b.append(el('b', null, x[1]), sm); b.title = x[1] + ' ' + x[2]; st.append(b); return { el: b, kind: x[0] };
    });
    // 玻璃珠：每粒一件真工作；多過 16 件只畫 16 粒，其餘寫明件數
    var tasks = d.tasks || [], show = tasks.slice(0, MAX), linked = {}; ses0.forEach(function (z) { if (z.state === 'working') (z.taskIds || []).forEach(function (id) { linked[id] = 1; }); });
    S.beads = show.map(function (t, i) {
      var k = BEAD[t.status] || BEAD.active, b = btn('o-task ' + t.status + (linked[t.id] ? ' target' : ''), 'task:' + t.id, function () { if (S.data.onTask) S.data.onTask(t); }); b.dataset.state = t.status || ''; b.title = t.title; b.setAttribute('aria-label', stateOf(t) + '：' + t.title);
      b.onmouseenter = b.onfocus = function () { S.hold = t.id; }; b.onmouseleave = b.onblur = function () { S.hold = null; }; st.append(b);
      return { id: t.id, t: t, el: b, u: i / show.length, cell: k[0], col: k[1], work: !!linked[t.id] && lv > 0, x: 0, y: 0, v: 0 };
    });
    S.ride = el('div', 'o-ride'); S.rideId = null; st.append(S.ride);
    st.append(el('span', 'w-dial', !live ? (n.act_unknown || '待核實') : d.zeroIdle ? (n.act_stopped || '已停止') : lv ? (n.act_working || '工作中') : (n.act_idle || '閒置')));
    if (d.events24) { var sm = el('span', 'w-sum'); sm.append(el('b', null, String(d.events24[0])), el('span', null, d.events24[1])); st.append(sm); }
    if (d.scope && d.scope.criteria) {
      var cr = d.scope.criteria, met = cr.filter(function (x) { return x.met; }).length, ms = el('div', 'o-ms'), mb = btn('w-link', 'scope', function () { if (S.data.onScopeTasks) S.data.onScopeTasks(); }), ul = el('ul');
      cr.forEach(function (x) { var li = el('li', x.met ? 'met' : ''); li.append(el('span', 'mark', x.met ? '✓' : '○'), document.createTextNode(x.text)); ul.append(li); }); mb.append(el('b', null, d.scope.name)); ms.append(mb, el('em', null, ' ' + (n.metL || '達成') + ' ' + met + '/' + cr.length), ul); st.append(ms);
    }
    // 底部儀錶：每盞燈是一個 AI 對話（亮＝真在工作），旁邊寫現在做甚麼
    var foot = el('div', 'o-foot'), ses = ses0.slice(0, 4), over = ses0.length - ses.length;
    S.working = ses0.filter(function (z) { return z.state === 'working'; }); S.sub = S.working.reduce(function (a, z) { return a + (z.sub || 0); }, 0);
    ses.forEach(function (z) { var b = btn('o-node ' + z.state, 'session:' + z.key, function () { if (S.data.onSession) S.data.onSession(z); }); b.dataset.state = z.state; b.dataset.sub = String(z.state === 'working' ? z.sub || 0 : 0); b.title = z.name + (z.title ? ' · ' + z.title : '') + ' · ' + (z.reason || n['act_' + z.state] || z.state); b.setAttribute('aria-label', b.title); foot.append(b); });
    if (over > 0) foot.append(el('small', 'more', '+' + over));
    var w1 = S.working[0], id1 = S.working.map(function (z) { return (z.taskIds || [])[0]; }).filter(Boolean)[0], tt = id1 && (tasks.filter(function (t) { return t.id === id1; })[0] || {}).title, ext = S.working.filter(function (z) { return !z.isRun && !(z.taskIds || []).length; });
    foot.append(el('span', 'focus', !live ? (n.offlineFocus || '連線中斷 · 保留最後紀錄') : lv ? (n.act_working || '工作中') + ' · ' + clip(tt || (id1 ? (n.tasksL || '任務') : ext.length ? ext.length + ' ' + (n.unlinkedFocus || '個 AI 對話在做未登記的工作') : (w1 && w1.title) || n.aiCore || 'Zero'), 24) : d.zeroIdle ? (d.idleWhy || n.act_stopped || '已停止') : (n.idleFocus || '目前沒有 Zero 在工作')));
    var lvl = el('span', 'lvl'); lvl.title = (n.workLevelL || '工作強度') + ' ' + lv + ' / 3'; for (var i = 0; i < 3; i++) lvl.append(el('i', i < lv ? 'on' : '')); foot.append(lvl);
    if (S.sub) foot.append(el('small', 'subs', (n.subagentsL || '助手') + ' ' + S.sub));
    if (d.sim) foot.append(el('small', 'sim', n.simBadgeShort || '示意 · 非真實狀態'));
    st.append(foot); if (S.geo) place();
  }
  // 木牌照座標放，再按實際闊度收回界內
  function place() { var W = S.root.clientWidth; if (G === PHONE) { S.chips.forEach(function (c) { c.el.style.left = c.el.style.top = ''; }); return; } S.chips.forEach(function (c) { pct(c.el, G.SIGN[c.kind][0], G.SIGN[c.kind][1]); var h = c.el.offsetWidth / 2 + 6, x = c.el.offsetLeft; if (W && h > 6) c.el.style.left = clamp(x, h, W - h) + 'px'; }); }

  /* ---------- 每格畫面 ---------- */
  function spr(k, x, y, r, a) { if (a <= .01) return; g.globalAlpha = Math.min(1, a); g.drawImage(glow(k), x - r, y - r, r * 2, r * 2); }
  function bez(a, b, lift, t) { var cx = (a[0] + b[0]) / 2, cy = Math.min(a[1], b[1]) - lift, q = 1 - t; return [q * q * a[0] + 2 * q * t * cx + t * t * b[0], q * q * a[1] + 2 * q * t * cy + t * t * b[1]]; }
  function tail(u0, n, gap, col, r, al) { n = Math.round(n * S.q); gap /= S.q; for (var i = 0; i < n; i++) { var p = at(u0 - i * gap), v = Math.min(1, G.hide(p[0], p[1])), f = 1 - i / n; spr(col, p[0], p[1] + 4, r * size(p[1]) * (.35 + .65 * f), al * f * f * v); } }
  function strand(a, b, lift, col, al, n, v, ph) {
    var t = clk, q = S.q, h = lift + 7 * Math.sin(t * 1.3 + ph), m = Math.round(54 * q), l = Math.round(15 * q), i, j, p;
    for (i = 0; i < m; i++) { p = bez(a, b, h, (i + .5) / m); var tw = Math.pow(Math.sin(i * 12.9 + t * 2.3 + ph), 2); spr(col, p[0] + 5 * Math.sin(i * 4.7 + t * .9), p[1] + 5 * Math.cos(i * 3.1 + t * 1.1), (3 + 5 * tw) * G.k, al * .55 * tw); }
    for (i = 0; i < n; i++) { var u = (t * v + i / n + ph * .13) % 1; for (j = 0; j < l; j++) { var z = clamp(u - j * .012 / q, 0, 1); p = bez(a, b, h, z); spr(col, p[0], p[1], (25 - j * 1.4 / q) * G.k, al * (1 - j / l) * Math.sin(Math.PI * z) * 1.7); } }
    return n;
  }
  // 徘徊的光點：一件事一點，停在門口或收件箱旁等着
  function hover(c, n, col, R, still) { for (var i = 0; i < n; i++) { var a = (still ? 0 : clk * .7) + i / n * TAU, w = .78 + .22 * Math.sin((still ? 0 : clk * 1.1) + i * 2.4); for (var j = 6; j >= 0; j--) { var b = a - j * .09; spr(col, c[0] + Math.cos(b) * R * w, c[1] + Math.sin(b) * R * .62 * w, (17 - j * 1.6) * G.k, .95 * (1 - j / 7)); } } }
  function paint(dt) {
    if (!S.sc) return;
    var d = S.data, t = (clk += dt), still = isStill(), live = d.connected !== false, lv = still ? 0 : S.level, work = lv > 0, idle = !!d.zeroIdle, speed = idle || S.hold ? 0 : [.012, .026, .036, .05][lv], parts = 0, hops = 0, i, j, k, p;
    off += dt * speed; belt += dt * speed; S.wt += dt;
    S.px += (S.mx - S.px) * .06; S.py += (S.my - S.py) * .06; S.root.style.setProperty('--px', S.px.toFixed(3)); S.root.style.setProperty('--py', S.py.toFixed(3));
    g.setTransform(S.sc, 0, 0, S.sc, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.clearRect(0, 0, G.W, G.H);
    // 1 輸送帶橫紋
    g.lineWidth = 2.4;
    for (i = 0; i < 132; i++) { var u = (i / 132 + belt) % 1; p = at(u); var v = G.hide(p[0], p[1]); if (v <= 0) continue; var z = at(u + .002), tx = z[0] - p[0], ty = (z[1] - p[1]) / .36, L = Math.hypot(tx, ty) || 1, w = G.half * (1 + near(p[1])), nx = -ty / L * w, ny = tx / L * w * .36; g.globalAlpha = (.12 + .16 * near(p[1])) * Math.min(1, v); g.strokeStyle = '#5a2c0c'; g.beginPath(); g.moveTo(p[0] - nx, p[1] - ny); g.lineTo(p[0] + nx, p[1] + ny); g.stroke(); g.strokeStyle = '#fff0cf'; g.globalAlpha *= .7; g.beginPath(); g.moveTo(p[0] - nx + 3, p[1] - ny); g.lineTo(p[0] + nx + 3, p[1] + ny); g.stroke(); }
    g.globalCompositeOperation = 'lighter';
    // 2 地面光環（氣氛）
    if (!still) { var F = G.floor; for (k = 0; k < 3; k++) for (i = 0, j = Math.round((46 - k * 12) * S.q); i < j; i++) { var a = i / j * TAU + t * (k % 2 ? -1 : 1) * (work ? .5 : .16) + k, o = (1 - k * .24) * (1 + .05 * Math.sin(i * 7.3 + t)); spr(work ? ['rose', 'pearl', 'mint'][i % 3] : 'pearl', F[0] + F[2] * o * Math.cos(a), F[1] + F[3] * o * Math.sin(a), (i % 5 ? 5 : 12) * G.k, (work ? .55 : .3) * (.45 + .55 * Math.pow(Math.sin(i * 2.1 + t * 1.7), 2))); } spr(work ? 'rose' : 'pearl', F[0], F[1], F[2] * .8 + 34 * Math.sin(t * 2.2), work ? .26 : .07); }
    // 3 彗星：只在真有 AI 工作時；每次讀回一道薄荷色心跳
    if (work) for (i = 0; i < lv + 2; i++, parts++) tail(off * 3.4 + i / (lv + 2), 46, .0032, ['mint', 'rose', 'violet', 'pearl', 'mint'][i], 46, .8);
    if (S.beat != null && S.beat < 1.06) { S.beat += dt / 2.6; tail(S.beat - .04, work ? 64 : 34, .003, 'mint', work ? 40 : 24, work ? .85 : .5); }
    // 4 光絲、徘徊的光點、繞着 Zero 的助手
    var ct = d.counts || {}, pend = live ? Math.min(8, ct.pending || 0) : 0, mail = live ? Math.min(8, ct.inbox || 0) : 0, flow = live && !idle && (mail > 0 || ct.processing) ? 1 : 0, subs = work ? Math.min(6, S.sub) : 0;
    hover(G.gate, pend, 'amber', 92 * G.k, still || idle); hover(G.chest, mail, 'mint', 44 * G.k, still || idle);
    if (work && pend) parts += strand(G.hand, G.door, 92 * G.k, 'amber', .62, 3, .13, 0);
    if (flow && !still) strand(G.chest, G.hand, 190 * G.k, 'mint', .42, 1, .12, 3);
    for (i = 0; i < subs; i++, parts++) { var sa = t * 1.6 + i / subs * TAU; for (j = 0; j < 8; j++) spr('mint', G.hit[0] + Math.cos(sa - j * .08) * 118 * G.k, G.hit[1] - 60 * G.k + Math.sin(sa - j * .08) * 42 * G.k, (13 - j) * G.k, .9 * (1 - j / 8)); }
    // 5 玻璃珠
    var front = null, fd = 1e9;
    S.beads.forEach(function (b) { p = at(b.u + off); b.x = p[0]; b.y = p[1]; b.v = clamp(G.hide(p[0], p[1]), 0, 1); if (b.work && work) hops++; });
    S.beads.slice().sort(function (a, b) { return a.y - b.y; }).forEach(function (b) {
      var v = b.v, s = size(b.y), r = G.ball * s, act = b.work && work, bob = act ? Math.abs(Math.sin(t * 5 + b.u * 20)) * 5 * s : 0;
      b.el.style.transform = 'translate(' + (b.x / G.W * S.W).toFixed(1) + 'px,' + ((b.y - r * .55) / G.H * S.H).toFixed(1) + 'px)'; var on = v > .3 || document.activeElement === b.el; if (b.on !== on) { b.on = on; b.el.tabIndex = on ? 0 : -1; b.el.style.pointerEvents = on ? '' : 'none'; b.el.setAttribute('aria-hidden', on ? 'false' : 'true'); } if (v <= 0) return;
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = .42 * v; g.fillStyle = '#3a1604'; g.beginPath(); g.ellipse(b.x + 5, b.y + 5, r * .95, r * .34, 0, 0, TAU); g.fill();
      g.globalCompositeOperation = 'lighter'; spr(b.col, b.x, b.y + 2, r * (act ? 4.6 : 3), v * (act ? .95 : .62 + .1 * Math.sin(t * 2 + b.u * 30)));
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = v; if (marbles.naturalWidth) { var w = marbles.naturalWidth / 4; g.drawImage(marbles, b.cell * w, 0, w, marbles.naturalHeight, b.x - r, b.y - r * 1.55 - bob, r * 2, r * 2); }
      g.globalCompositeOperation = 'lighter'; if (act) { parts += strand(G.beam, [b.x, b.y - r], 70, b.col, .75 * v, 3, .5, b.u * 9); }
      var dd = Math.abs(b.x - G.cx); if (S.hold ? S.hold === b.id : b.y > G.tagY && dd < fd) { fd = S.hold ? 0 : dd; front = b; }
    });
    ride(front, fd);
    // 6 流星、漣漪、火花
    S.fly = S.fly.filter(function (f) { f.t += dt / f.d; var e = clamp(f.t < .5 ? 2 * f.t * f.t : 1 - Math.pow(-2 * f.t + 2, 2) / 2, 0, 1); var fb = f.bead && beadOf(f.bead); if (fb) f.b = [fb.x, fb.y - 20]; for (var j = 0; j < 30; j++) { var z = e - j * .011; if (z < 0) break; var p = bez(f.a, f.b, 150, z); spr(j < 3 ? 'pearl' : f.col, p[0], p[1], (42 - j * 1.2) * G.k, .85 * (1 - j / 30)); } if (f.t >= 1) { land(f); return false; } return true; });
    S.rings = S.rings.filter(function (r) { r.t += dt / 1.15; if (r.t < 0) return true; if (r.t > 1) return false; var R = (14 + 92 * (1 - Math.pow(1 - r.t, 3))) * G.k; for (var i = 0; i < 26; i++) { var a = i / 26 * TAU + i * i, w = .82 + .18 * Math.sin(i * 5.1); spr(i % 4 ? r.col : 'pearl', r.p[0] + Math.cos(a) * R * w, r.p[1] + Math.sin(a) * R * .55 * w, (9 - r.t * 5) * G.k, (1 - r.t) * .9); } return true; });
    S.sparks = S.sparks.filter(function (s) { s.t += dt / s.d; if (s.t > 1) return false; s.vy += 260 * dt; s.x += s.vx * dt; s.y += s.vy * dt; spr(s.col, s.x, s.y, s.r * (1 - s.t * .6), 1 - s.t); return true; });
    // 7 陽光塵粒
    if (!still) S.dust.forEach(function (m) { m.x += m.vx * dt; m.y += m.vy * dt + Math.sin(t + m.p) * .12; if (m.x > G.sun || m.y > 800) { m.x = rnd(60, 220); m.y = rnd(60, 420); } spr('pearl', m.x, m.y, m.r, (.28 + .24 * Math.sin(t * 1.4 + m.p)) * clamp((G.sun - m.x) / 300, 0, 1)); });
    g.globalAlpha = 1;
    // 8 Zero 定格動畫：真有工作才敲打
    var read = work && S.loops % 6 === 5, fps = work ? (read ? 3 : 8) : idle || still ? 0 : 2.4, fr = Math.floor(S.wt * fps) % 6, sheet = work ? read ? 'read' : 'work' : 'rest';
    if (sheet + fr !== S.frame) { S.frame = sheet + fr; if (fr === 0) S.loops++; S.zero.dataset.sheet = sheet; S.zero.querySelector('.z-' + sheet).style.backgroundPosition = fr % 3 * 50 + '% ' + Math.floor(fr / 3) * 100 + '%'; if (work && !read && fr === 2) spark(G.hit, 12, 'rose', 150); }
    var ds = S.cv.dataset, lit = live && S.level > 0 ? S.working.length : 0, vals = { level: S.level, lit: lit, particles: still ? 0 : parts, twoHop: hops, sub: subs, moving: still ? 0 : S.fly.length + hops, aiChannels: lit, infoFlows: pend + mail, inboxFlow: flow, humanPulse: S.fly.some(function (f) { return f.col === 'amber' || f.col === 'sky'; }), floats: S.fxa.querySelectorAll('.o-float').length, beads: S.beads.length, quality: S.q.toFixed(1) };
    for (var kk in vals) if (ds[kk] !== String(vals[kk])) ds[kk] = String(vals[kk]);
    if (!ds.lastPulse) ds.lastPulse = 'none';
  }
  function stateOf(t) { return S.n['col_' + (t.status === 'blocked' ? 'blocked' : t.status === 'active' ? 'doing' : t.column)] || S.n['ms_' + t.status] || ''; }
  function ride(b, dist) { var r = S.ride; if (!b || dist > G.reach) { r.style.opacity = 0; return; } if (S.rideId !== b.id) { S.rideId = b.id; r.replaceChildren(el('b', null, clip(b.t.title, 34)), el('em', b.t.status, stateOf(b.t)), b.t.ms ? el('small', null, clip(b.t.ms, 20)) : ''); } r.style.opacity = clamp((G.reach - dist) / 70, 0, 1); r.style.left = clamp(b.x / G.W * 100, 14, 86) + '%'; }
  function spark(p, n, col, v) { for (var i = 0; i < n * S.q; i++) S.sparks.push({ x: p[0] + rnd(-14, 14), y: p[1], vx: rnd(-v, v), vy: rnd(-v * 1.5, -v * .4), t: 0, d: rnd(.35, .9), col: i % 2 ? col : 'pearl', r: rnd(4, 10) }); }
  function land(f) { S.rings.push({ p: f.b, t: 0, col: f.col }, { p: f.b, t: -.15, col: f.col }); spark(f.b, 24, f.col, 170); if (f.to === 'human' || f.to === 'need:decision') again(S.door, 'on'); if (f.done) f.done(); }

  /* ---------- 脈衝（只由真實轉變呼叫） ---------- */
  function beadOf(id) { return S.beads.filter(function (b) { return b.id === id; })[0] || null; }
  function spot(id) { return id === 'human' || id === 'need:decision' || id === 'need:awaiting' ? G.SPOT.you : id === 'inbox' || id === 'need:inbox' ? G.SPOT.inbox : G.SPOT.zero; }
  // 你答了一題：「創辦人決定」牌短暫寫「已收到你的決定」
  function handed() {
    var sm = S.stage.querySelector('[data-node="human"] small'); if (!sm || !S.n.humanHandoff) return; S.handUntil = performance.now() + 2600; sm.textContent = S.n.humanHandoff;
    later(function () { var e = S.stage.querySelector('[data-node="human"] small'); if (e && performance.now() >= S.handUntil - 50) e.textContent = fill(S.n.pendingGlobal || '全局 {n} 項待決', { n: (S.data.counts || {}).pending || 0 }); place(); }, 2600); place();
  }
  function pulse(s) {
    if (!S || !s || !s.from || !s.to) return; S.cv.dataset.lastPulse = s.direction || 'unknown';
    if (isStill() || !S.seen) { if (s.direction === 'human-to-ai') handed(); if (s.onArrive) s.onArrive(); return; }
    var col = DIR[s.direction] || 'pearl', bead = s.to.indexOf('task:') === 0 ? beadOf(s.to.slice(5)) : null, a = spot(s.from), b = bead ? [bead.x, bead.y] : s.to.indexOf('session:') === 0 ? G.hit : spot(s.to);
    while (S.fly.length > 7) { var old = S.fly.shift(); if (old.done) old.done(); } S.fly.push({ a: a, b: b, bead: bead && bead.id, t: 0, d: 1.5, col: col, to: s.to, done: s.onArrive }); S.rings.push({ p: a, t: 0, col: col }, { p: a, t: -.18, col: col }); if (s.from === 'human') again(S.door, 'on'); if (s.direction === 'human-to-ai') handed();
    if (!s.title || !S.fx) return;
    var all = S.fxa.querySelectorAll('.o-float'); if (all.length >= 4) all[0].remove();
    var f = el('div', 'o-float', clip(s.title, G === PHONE ? 14 : 18)), c = s.from === 'human' ? G.CHIP.you : s.from.indexOf('inbox') >= 0 ? G.CHIP.inbox : G.CHIP.zero; pct(f, c[0], c[1] - 60 - 62 * Math.min(3, all.length)); S.fxa.append(f); later(function () { f.remove(); }, 3600);
  }

  /* ---------- 慶祝三級（頁面層的橫幅、數字與事件行由頁面負責） ---------- */
  function banner(sec, parts, level) { var b = el('div', 'o-bn o-bn' + level); b.style.setProperty('--bn', sec + 's'); parts.forEach(function (x) { b.append(x); }); S.fxa.append(b); later(function () { b.remove(); }, sec * 1000); }
  function celebrate(level, info, freezeAt) {
    if (!S || !S.fx || isStill() || !(level >= 1 && level <= 3)) return; S.fxa.querySelectorAll('.o-bn').forEach(function (x) { x.remove(); }); var i = info || {}, n = S.n, p = G.SPOT.stamp;
    again(S.stamp, 'hit'); S.rings.push({ p: p, t: -.3, col: 'mint' }, { p: p, t: -.45, col: 'pearl' }); spark(p, 20 * level, 'mint', 130 + 60 * level);
    if (level === 2) banner(2.4, [el('span', null, n.objectiveDone || '條件達成'), el('span', 'k', i.text || ''), el('span', null, (n.metL || '達成') + ' ' + (i.k || 1) + ' / ' + (i.m || 1))], 2);
    if (level === 3) { var fl = el('img'); fl.src = '/assets/crew-fx-flag.webp'; fl.alt = ''; fl.onerror = function () { fl.remove(); }; banner(3.2, [fl, el('span', null, n.stageClearEyebrow || '里程碑已達成'), el('span', 'k', i.stageName || n.stageClear || ''), el('span', null, i.nextName ? (n.nextStage || '進入下一個里程碑') + '：' + i.nextName : '')], 3); S.beat = 0; }
    if (level >= 2 && freezeAt == null) burst(level);
  }
  function burst(level) {
    if (document.body.classList.contains('paused') || (S && S.reduced)) return;
    var cv = document.createElement('canvas'), x = cv.getContext('2d'), W = cv.width = innerWidth, H = cv.height = Math.min(innerHeight, 420), ps = [], t0 = performance.now(); cv.className = 'burst'; document.body.append(cv);
    for (var i = 0; i < (level >= 3 ? 80 : 40); i++) ps.push({ x: W / 2, y: 70, vx: (Math.random() - .5) * 9, vy: -Math.random() * 7 - 2, c: Math.random() < .5 ? '232,141,79' : '153,215,188', r: 1.5 + Math.random() * 2 });
    (function f(now) { var t = (now - t0) / 1600; x.clearRect(0, 0, W, H); if (t >= 1) { cv.remove(); return; } ps.forEach(function (p) { p.x += p.vx; p.y += p.vy; p.vy += .22; x.beginPath(); x.arc(p.x, p.y, p.r, 0, TAU); x.fillStyle = 'rgba(' + p.c + ',' + (1 - t) + ')'; x.fill(); }); requestAnimationFrame(f); })(t0);
  }

  var api = {
    mount: mount, destroy: destroy, poseOf: poseOf, burst: burst, pulse: pulse, celebrate: celebrate,
    readback: function () { if (S && !isStill()) S.beat = 0; },
    flashSession: function (key) { if (!S || isStill()) return; S.rings.push({ p: G.hit, t: 0, col: 'mint' }); var l = Array.from(S.stage.querySelectorAll('.o-node')).filter(function (x) { return x.dataset.node === 'session:' + key; })[0]; if (l) again(l, 'recent'); },
    setPaused: function (p) { if (S) { S.paused = !!p; run(); } }, setFx: function (on) { if (S) { S.fx = !!on; if (!on) S.fxa.textContent = ''; } }, relayout: function () { if (S) fit(true); },
    state: function () { if (!S) return null; var d = S.cv.dataset; return { level: d.level, lit: d.lit, particles: d.particles, twoHop: d.twoHop, sub: d.sub, moving: d.moving, floats: d.floats, lastPulse: d.lastPulse, sessions: (S.data.sessions || []).length, working: S.working.length, tasks: S.beads.length, chips: S.chips.length, geo: S.geo, quality: d.quality }; }
  };
  window.ORBIT = api;
})();
