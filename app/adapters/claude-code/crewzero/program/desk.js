// CrewZero 一個殼（決定二十五）：所有分頁共用嘅版面同頁頭（唯一定義）。
// 頁頭：公司標誌、公司名、一句介紹、三個業務指標（數字滾動）；導航：你要做｜公司運作｜參考，九個分頁全部常駐、冇「更多」選單；
// 工具列右邊：連線徽章、立即讀回、特效開關、暫停動效；背景層（氣氛層，冷色、慢）同字級變數都喺呢度。
// 樣式：顏色、底色、頁頭、導航、卡、按鈕、標記、問題卡、進度、底部列、對話框；頁面只寫自己獨有嘅樣式。
// 名稱全部由 names.js 嚟；呢個檔要喺 names.js 之後載入。
(function (g) {
  var N = g.SOS_NAMES, D = N.dash, U = N.ui;
  // P18-b：現用 AI 工具讀圖的能力（伺服器 /api/status 的 cert.imgs）；未讀到前照 Claude Code（all）
  var IMGS = 'all';
  // 每次讀到 /api/status 都對一次（載入、每 15 秒、頁面讀回、交入檔案時）：換工具或認證後，交入卡及交給 Zero 表單的字句不用重新載入頁面即更新（2026-12-27 根修）
  function applyImgs(s) { if (s && s.tool && g.SOS_NAMES && g.SOS_NAMES.setTool) g.SOS_NAMES.setTool(s.tool); if (!s || !s.cert || !s.cert.imgs || s.cert.imgs === IMGS) return; IMGS = s.cert.imgs; if (g.document) g.document.querySelectorAll('li[data-file] .att-note').forEach(function (n) { var li = n.closest('li[data-file]'); if (li) n.textContent = N.fileJudge(li.getAttribute('data-file'), IMGS); }); }
  function syncImgs() { if (g.fetch && /^https?:$/.test(g.location && g.location.protocol)) g.fetch('/api/status', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(applyImgs).catch(function () { }); }
  syncImgs();
  var CSS = `
.zwait{background:var(--panel);border:1px solid var(--line);border-left:3px solid var(--mint);border-radius:14px;padding:22px;display:grid;grid-template-columns:180px minmax(0,1fr);gap:22px}.zwait:not(:has(.zwait-zero)){display:block}.zwait[data-tone="you"]{border-left-color:var(--amber)}.zwait[data-tone="wait"]{border-left-color:var(--muted)}.zwait-go{display:flex;flex-wrap:wrap;gap:10px;margin:14px 0 0}.zwait-art{position:relative;width:180px;height:180px;border-radius:14px;overflow:hidden;background:rgba(255,255,255,.04)}.zwait-zero{width:100%;height:100%;object-fit:cover;animation:zwait-bob 2.4s ease-in-out infinite}.zwait-dots{position:absolute;right:10px;top:10px;background:#f3ece2;color:#2a221b;border-radius:14px;padding:2px 9px}.zwait-dots span{animation:zwait-dot 1.2s infinite;opacity:.25}.zwait-dots span:nth-child(2){animation-delay:.2s}.zwait-dots span:nth-child(3){animation-delay:.4s}@keyframes zwait-bob{50%{transform:translateY(-4px) rotate(-1deg)}}@keyframes zwait-dot{40%{opacity:1}}@keyframes zwait-cell{50%{opacity:.5}}.zwait-state{font-weight:700;margin:0 0 12px}.zwait-time{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;color:var(--muted)}.zwait-elapsed{font-variant-numeric:tabular-nums}.zwait-bar{height:8px;margin:8px 0 14px;border-radius:99px;background:rgba(255,255,255,.08);overflow:hidden}.zwait-bar i{display:block;height:100%;border-radius:99px;background:var(--amber)}.zwait-long{color:var(--amber)}.zwait-basis,.zwait-next{padding:12px 14px;margin:12px 0 0;border:1px solid var(--line);border-radius:10px}.zwait-basis h3,.zwait-next h3{font-size:var(--fs-sub);margin:0 0 6px}.zwait-basis ul{margin:0;padding-left:18px}.zwait-next p{margin:0}.jr-mini .zwait-cell-now{border:1px dashed var(--amber)!important;animation:zwait-cell 1.6s ease-in-out infinite}@media(max-width:600px){.zwait{grid-template-columns:1fr;padding:16px;gap:14px}.zwait-art{width:100%;height:150px}.zwait-zero{object-fit:contain}}

.give-root{min-width:0;margin:4px 0}.give-bar,.give-receipt{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 14px;border:1px solid var(--line);border-radius:12px;background:var(--panel)}
.give-date{margin-top:12px;border:1px solid var(--line);border-radius:12px;padding:10px 12px;background:rgba(255,255,255,.015)}.give-date label{display:block;font-size:var(--fs-sub);font-weight:600;margin:0 0 8px}.give-date-controls{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.give-date-note{font-size:var(--fs-label);color:var(--muted);margin:8px 0 0}.give-date-note b{color:var(--wait);font-weight:600}@media(max-width:600px){.give-date-controls input[type=date]{flex:1 1 100%;height:44px}.give-date-controls .chip{flex:1 1 40%;text-align:center}}
.give-bar b{color:var(--amber)}.give-input{flex:1 1 240px;min-width:0}.give-open,.give-form{padding:14px 16px;border:1px solid var(--amber);border-radius:14px;background:var(--panel);min-width:0}.give-form[hidden],.give-bar[hidden],.give-receipt[hidden]{display:none}
.give-heading,.give-row,.give-foot,.give-hints{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.give-heading{justify-content:space-between}.give-heading h2{margin:0;font-size:var(--fs-title)}.give-form textarea{width:100%;min-height:120px;resize:vertical}.give-form input,.give-form textarea{max-width:100%;font:inherit}.give-row{margin:10px 0}.give-row input{flex:1 1 220px;min-width:0}.give-foot{border-top:1px solid var(--line);padding-top:12px;margin-top:12px}.give-foot .after-line,.give-receipt-text{flex:1 1 280px}.give-receipt{border-left:3px solid var(--mint)}
.give-receipt b{color:var(--mint)}.give-link-fields[hidden]{display:none}
.give-root .give-bar{border-color:rgba(232,141,79,.38);background:linear-gradient(180deg,rgba(232,141,79,.07),rgba(35,31,28,.9))}
.give-root .give-input,.give-root #quick-text,.give-root #quick-date{box-sizing:border-box;font:var(--fs-body)/1.65 var(--ui);color:var(--text);background:rgba(0,0,0,.28);border:1px solid var(--line);border-radius:9px;padding:8px 12px}
.give-root .give-input{height:34px}.give-root #quick-text{min-height:120px;padding:10px 12px}.give-root #quick-date{height:34px;padding:0 10px;max-width:220px}
.give-root .give-input::placeholder,.give-root #quick-text::placeholder{color:#978e80;opacity:1}.give-root .give-input:focus,.give-root #quick-text:focus,.give-root #quick-date:focus{outline:2px solid var(--mint);outline-offset:1px}
.give-root .give-form{border-color:rgba(232,141,79,.55);background:linear-gradient(180deg,rgba(232,141,79,.09),rgba(35,31,28,.95))}.give-root #tell-intro,.give-root .give-foot .after-line,.give-root #tell-discuss{font-size:var(--fs-sub);color:var(--muted)}.give-root #tell-intro{margin:4px 0 10px}.give-root #tell-discuss b{color:var(--text);font-weight:600}.give-root #tell-discuss code{font-family:var(--mono);color:var(--mint)}
.give-root .give-row>span:first-child{font-size:var(--fs-sub);font-weight:600;color:var(--muted)}.give-root .give-date{border-color:rgba(232,141,79,.55)}.give-root .give-date label span{color:var(--muted);font-weight:400}.give-root #tell-file-list{display:flex;flex-direction:row;align-items:center;flex-wrap:wrap;gap:8px;margin:0}.give-root #tell-file-list:empty{display:none}.give-root #tell-file-list li{display:inline-flex;align-items:center;flex-wrap:wrap;gap:6px}.give-root #tell-file-list .att-note{display:inline;margin:0}
@media(max-width:600px){.give-root .give-input{flex:1 1 100%;width:100%;height:44px}.give-root .give-bar>.btn{flex:1 1 0;min-width:0;min-height:44px}.give-root .give-date-controls #quick-date{flex:1 1 100%;width:100%;max-width:100%;height:44px}}
.min-speakers{margin-top:14px;padding:14px 16px;border:1px solid rgba(242,160,102,.45);border-radius:12px;background:rgba(242,160,102,.06);min-width:0}.min-speakers h3{margin:0 0 6px;font-size:var(--fs-title)}
.min-speaker{display:grid;grid-template-columns:120px minmax(0,1fr) minmax(220px,300px);gap:12px;align-items:start;padding:12px 0;border-top:1px solid var(--line)}.min-speaker:first-of-type{border-top:0}.min-label{font-weight:600}.min-label,.min-samples,.min-pick{min-width:0;overflow-wrap:anywhere}.min-samples{font-size:var(--fs-sub);color:var(--muted);line-height:1.6}.min-pick select,.min-pick input{box-sizing:border-box;width:100%;max-width:100%;min-width:0;min-height:36px}.min-pick input{margin-top:8px}.min-progress{margin:8px 0;color:var(--muted);font-size:var(--fs-sub)}
.give-root .mention-list{list-style:none;margin:4px 0 0;padding:4px;border:1px solid var(--line);border-radius:9px;background:var(--panel);max-height:240px;overflow:auto}.give-root .mention-list li{padding:6px 10px;border-radius:7px;cursor:pointer}.give-root .mention-list li.on,.give-root .mention-list li[role=option]:hover{background:rgba(232,141,79,.18)}.give-root .mention-list[hidden],.give-root .give-about[hidden]{display:none}.give-root .give-about{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:6px 0 0}.give-root .about-x{margin-left:6px;background:none;border:0;color:inherit;cursor:pointer;font:inherit;padding:0 2px}
@media(max-width:600px){.give-form{padding:12px}.give-input{flex-basis:100%}.give-foot .btn{flex:1 1 40%}.min-speaker{grid-template-columns:minmax(0,1fr)}}
.note{--note-color:var(--blue);border-left:3px solid var(--note-color);padding:9px 12px;margin:8px 0;background:rgba(255,255,255,.035);display:flex;gap:8px;align-items:flex-start;min-width:0;overflow-wrap:anywhere}
.note.warn{--note-color:var(--wait)}.note.tip{--note-color:var(--blue)}.note.error{--note-color:var(--red)}.note.done{--note-color:var(--mint)}
.note-mark{color:var(--note-color);flex:none;width:16px;height:16px;line-height:16px}.note-mark svg{display:block;width:16px;height:16px}.note b{color:var(--note-color)}
html[data-marks="emoji"] .note-icon,html:not([data-marks="emoji"]) .note-emoji{display:none}

:root{
  --bg:#f8f2e4; --panel:rgba(255,253,247,0.97); --line:rgba(64,42,24,0.132);
  --text:#231f18; --muted:#544a3e; --amber:#873800; --mint:#006439; --red:#8b2f23;
  --wait:#674e21; --unknown:#62594e; --blue:#3d527a; --cool:#63594a;
  --ui:Inter,"Segoe UI","Microsoft JhengHei",sans-serif;
  --mono:"JetBrains Mono","Cascadia Code",Consolas,monospace;
  --c-checkup:#00626f; --c-wargame:#234f99; --c-wargame2:#8b2f23; --c-scenario:#643b8b; --c-opportunities:#6d4d00; --c-routes:#3b5f00; --c-pipeline:#b36189;
  --fs-h1:30px; --fs-page:25px; --fs-num:32px; --fs-title:18px; --fs-body:15px; --fs-sub:13.5px; --fs-label:12px; --fs-min:11px;
  --amb:16s; --flow:2.6s; --r-card:14px;
  --glass:linear-gradient(180deg,rgba(22,22,22,0.85),rgba(22,22,22,0.85) 40%,rgba(10,11,15,0));
}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;color-scheme:light}
body{margin:0;min-height:100vh;color:var(--text);font:var(--fs-body)/1.6 var(--ui);background:#f8f2e4;overflow-x:hidden}
button{font-family:inherit;font-size:inherit}
a{color:inherit}
h1{font-size:var(--fs-h1);font-weight:650;margin:2px 0;letter-spacing:-.01em;line-height:1.25}
.eyebrow{display:block;font-size:var(--fs-sub);letter-spacing:.14em;text-transform:uppercase;color:var(--amber);font-weight:650;line-height:1.4}
.crumb-seg{white-space:nowrap}
/* 背景層：極光、透視地面、網格、光掃、景深、顆粒（氣氛層：冷色、慢、無方向） */
.bg{position:fixed;inset:0;z-index:-2;pointer-events:none;overflow:hidden;background:radial-gradient(1200px 700px at 50% -14%,rgba(219,113,23,0.101),transparent 62%),radial-gradient(900px 640px at 50% 38%,#f8f2e4 0%,#f8f2e4 72%)}
.bg .aurora{position:absolute;width:60vw;height:60vw;border-radius:50%;filter:blur(90px);opacity:.35;mix-blend-mode:screen}
.bg .a1{left:-14vw;top:-22vw;background:radial-gradient(circle,rgba(106,133,194,0.473),transparent 60%);animation:drift 38s ease-in-out infinite alternate}
.bg .a2{right:-18vw;top:18vh;background:radial-gradient(circle,rgba(219,113,23,0.189),transparent 60%);animation:drift 46s ease-in-out infinite alternate-reverse}
@keyframes drift{to{transform:translate3d(6vw,4vh,0) scale(1.08)}}
.bg .plane{position:absolute;left:-20%;right:-20%;bottom:-6%;height:46%;background-image:linear-gradient(rgba(123,146,193,0.122) 1px,transparent 1px),linear-gradient(90deg,rgba(123,146,193,0.122) 1px,transparent 1px);background-size:64px 64px;transform:perspective(700px) rotateX(64deg);transform-origin:50% 100%;mask-image:linear-gradient(180deg,transparent,#000 40%,#000 75%,transparent);-webkit-mask-image:linear-gradient(180deg,transparent,#000 40%,#000 75%,transparent)}
.bg .grid{position:absolute;inset:-2px;background-image:linear-gradient(rgba(123,146,193,0.061) 1px,transparent 1px),linear-gradient(90deg,rgba(123,146,193,0.061) 1px,transparent 1px);background-size:56px 56px;mask-image:radial-gradient(ellipse 70% 55% at 50% 28%,#000 25%,transparent 80%);-webkit-mask-image:radial-gradient(ellipse 70% 55% at 50% 28%,#000 25%,transparent 80%)}
.bg .sweep{position:absolute;top:-20%;left:-30%;width:40%;height:140%;background:linear-gradient(100deg,transparent 0%,rgba(106,133,194,0.081) 45%,rgba(106,133,194,0.149) 50%,rgba(106,133,194,0.081) 55%,transparent 100%);transform:skewX(-12deg);animation:sweep var(--amb) linear infinite;will-change:transform}
@keyframes sweep{from{transform:translateX(-40vw) skewX(-12deg)}to{transform:translateX(180vw) skewX(-12deg)}}
.bg .depth{position:absolute;inset:0;background:radial-gradient(ellipse at 50% 100%,rgba(64,42,24,0.33),transparent 60%)}
.bg .grain{position:absolute;inset:0;opacity:.05;background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/></filter><rect width='120' height='120' filter='url(%23n)' opacity='.6'/></svg>")}
/* 殼：頁頭、三個指標、上次離開之後、三組導航、工具列 */
.shell{max-width:1776px;margin:0 auto;padding:12px 36px 28px}
.dtop{display:flex;gap:24px;align-items:center;justify-content:space-between;flex-wrap:wrap}
.ident{display:flex;gap:14px;align-items:center;min-width:0}
.ident .one{font-size:var(--fs-sub);opacity:.86;margin:0}
.mark{width:52px;height:52px;flex:none;border:1px solid rgba(199,94,0,0.5);border-radius:14px;display:grid;place-items:center;font:600 var(--fs-title) var(--mono);color:var(--amber);background:linear-gradient(160deg,rgba(219,113,23,0.216),rgba(219,113,23,0.027));box-shadow:0 0 50px rgba(196,108,43,0.04),inset 0 1px 0 rgba(255,253,247,0)}
button.mark{position:relative;padding:0;overflow:visible;cursor:pointer;appearance:none;-webkit-appearance:none}
.mark.has-logo{background:#f4f1ec;padding:5px}
.mark img{width:100%;height:100%;object-fit:contain;display:block;border-radius:8px}
.mark .pen{position:absolute;right:-6px;bottom:-6px;width:18px;height:18px;border:2px solid var(--bg);border-radius:50%;display:grid;place-items:center;font:600 10px/1 system-ui,sans-serif;color:#1a0f07;background:var(--key);opacity:.9}
.mark .pen::before{content:'✎'}
button.mark:hover .pen,button.mark:focus-visible .pen{opacity:1}
.logo-prev{width:96px;height:96px;margin:4px 0 12px;font-size:var(--fs-page);cursor:default}
.logo-in{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}
.metrics{display:flex;gap:22px;margin-left:auto}
.metric{position:relative;display:block;min-width:130px;text-decoration:none;padding:2px 0;color:inherit}
.metric label{display:block;color:var(--muted);font-size:var(--fs-label);white-space:nowrap;cursor:inherit}
.metric strong{display:block;font:500 var(--fs-num)/1.15 var(--mono);letter-spacing:-1px;font-variant-numeric:tabular-nums}
.metric small{display:block;color:var(--muted);font-size:var(--fs-label);white-space:nowrap;max-width:230px;overflow:hidden;text-overflow:ellipsis}
.metric:after{content:"";display:block;height:2px;margin-top:3px;background:linear-gradient(90deg,var(--key),rgba(219,113,23,0.081))}
.metric:nth-child(2):after{background:linear-gradient(90deg,var(--mintbg),rgba(88,164,133,0.081))}
.metric:hover strong{color:#823d00}
.metric.bump:after{animation:ov-bar-run .5s ease-out;background-size:200% 100%}
.metric .plus{position:absolute;left:84px;top:18px;font:700 var(--fs-body) var(--mono);color:var(--mint);text-shadow:0 0 10px rgba(88,149,124,0.3);opacity:0;pointer-events:none}
.metric.plus-on .plus{animation:ov-plus 1.2s ease-out}
.odobox{display:inline-flex;align-items:baseline}
.odo{display:inline-block;height:1.15em;overflow:hidden;line-height:1.15em;vertical-align:top}
.odo .strip{display:block;transition:transform .7s cubic-bezier(.16,.84,.24,1)}
.odo .strip i{display:block;height:1.15em;font-style:normal}
.since{margin:6px 0 0;font-size:var(--fs-sub);color:var(--muted)}
.since b{color:var(--text);font-weight:500}
.banner{margin-top:8px;font-size:var(--fs-label);color:#823d00;border:1px dashed rgba(199,94,0,0.5);border-radius:7px;padding:4px 12px;background:rgba(219,113,23,0.068);display:inline-block}
.first-steps{display:flex;align-items:center;gap:8px;flex:1 1 auto;min-width:0;font-size:var(--fs-sub)}
.first-steps a,.first-steps span{white-space:nowrap;color:var(--muted);text-decoration:none}.first-steps>a,.first-steps>span:not([aria-hidden]){padding:5px 13px;border:1px solid var(--line);border-radius:999px}.first-steps [aria-current="step"]{color:var(--text);font-weight:650;border-color:var(--amber,#c75e00);background:rgba(219,113,23,0.189)}.first-steps .done{color:var(--mint);border-color:rgba(69,145,116,0.5)}.first-steps .done::before{content:'✓ '}
.toolbar{display:flex;align-items:center;gap:10px;margin:8px 0 8px;padding-bottom:6px;border-bottom:1px solid var(--line);flex-wrap:wrap}
.tabs{display:flex;gap:4px;align-items:center;flex-wrap:nowrap;overflow-x:auto;max-width:100%;min-width:0;flex:1 1 auto;scrollbar-width:none}
.tabs::-webkit-scrollbar{display:none}
.tgrp{display:flex;gap:4px;align-items:center;position:relative;padding-top:12px}
.tgrp:before{content:attr(data-name);position:absolute;top:-2px;left:14px;font-size:var(--fs-min);letter-spacing:.12em;color:var(--muted);opacity:.8;white-space:nowrap}
.tabs a{position:relative;display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 14px;border:1px solid transparent;border-radius:9px;font-size:var(--fs-sub);color:var(--muted);text-decoration:none;white-space:nowrap;transition:background .2s,color .2s}
.tabs a:hover{background:rgba(64,42,24,0.034);color:var(--text)}
.tabs a.on{border-color:rgba(199,94,0,0.5);background:linear-gradient(180deg,rgba(219,113,23,0.189),rgba(219,113,23,0.068));color:#823d00;box-shadow:inset 0 1px 0 rgba(255,253,247,0)}
.tabs a.on:after{content:"";position:absolute;left:14px;right:14px;bottom:-9px;height:2px;border-radius:2px;background:var(--key);box-shadow:0 0 10px var(--amber)}
.tgrp.ref a{font-size:var(--fs-label);height:30px;padding:0 10px;color:#5c5345}
.tgrp.ref a.on{color:#823d00}
.nav-all{display:none}
@media (max-width:960px){
.desk-nav{display:block;flex:1 1 100%;width:100%;overflow:visible}
.desk-nav .tgrp,.desk-nav .divider{display:none}
.nav-all{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;min-height:44px;padding:0 14px;border:1px solid rgba(199,94,0,0.5);border-radius:12px;background:linear-gradient(180deg,rgba(219,113,23,0.189),rgba(219,113,23,0.068));color:#823d00;font:inherit;font-size:var(--fs-sub);font-weight:600;text-align:left;cursor:pointer}
.nav-all .na-n{color:var(--muted);font-weight:500;white-space:nowrap}
.nav-all .na-n:after{content:" ▾"}
.desk-nav.open{border:1px solid var(--line);border-radius:12px;padding:0 0 8px;background:rgba(64,42,24,0.013)}
.desk-nav.open .nav-all{border-width:0 0 1px;border-radius:12px 12px 0 0}
.desk-nav.open .nav-all .na-n:after{content:" ▴"}
.desk-nav.open .tgrp{display:flex;flex-direction:column;align-items:stretch;gap:2px;padding:24px 8px 4px}
.desk-nav.open .tgrp:before{top:8px;left:12px}
.desk-nav.open a,.desk-nav.open .tgrp.ref a{display:flex;flex-wrap:wrap;align-items:center;gap:2px 8px;height:auto;min-height:44px;padding:8px 12px;white-space:normal;font-size:var(--fs-sub);color:var(--text)}
.desk-nav.open a::before{content:attr(data-q);order:2;flex:1 1 100%;font-size:var(--fs-label);font-weight:400;color:var(--muted)}
.desk-nav.open a.on{color:#823d00}
.desk-nav.open a.on:after{display:none}
}
.divider{flex:none;width:1px;height:22px;background:var(--line);margin:12px 8px 0}
.cnt{display:inline-grid;place-items:center;min-width:18px;height:18px;padding:0 5px;border-radius:999px;background:var(--key);color:#1b1006;font:700 var(--fs-min)/18px var(--mono)}
.tool-right{margin-left:auto;display:flex;gap:10px;align-items:center}
.live{display:inline-flex;gap:7px;align-items:center;font-size:var(--fs-label);color:var(--mint);white-space:nowrap}
.live i{position:relative;width:7px;height:7px;border-radius:50%;background:var(--mintbg);box-shadow:0 0 8px var(--mint)}
.live i:before{content:"";position:absolute;inset:-4px;border-radius:50%;border:1px solid var(--mint);opacity:0;animation:ov-heartbeat 2.4s ease-out infinite}
.live.live-pulse i:after{content:"";position:absolute;inset:-9px;border-radius:50%;border:1px solid var(--mint);animation:ov-live-read .5s ease-out}
.live.offline{color:var(--red)}.live.offline i{background:var(--redbg);box-shadow:0 0 8px var(--red)}.live.offline i:before{display:none}
.live .mono{font-family:var(--mono);color:var(--muted)}
/* Zero 工作中：頁頭轉橙色膠囊；右下角浮動卡（展開 data-mode=card、收起 data-mode=pill）；需求介面表 H25 */
#conn.live.busy.capped [data-live-text]{display:inline-block!important;max-width:var(--conn-max)!important;white-space:nowrap!important;overflow:hidden;text-overflow:ellipsis;vertical-align:bottom}#conn.live.busy{color:#7a3510!important}#conn.live.busy [data-live-text]{font-variant-numeric:tabular-nums}.live.busy{gap:5px;padding:3px 6px 3px 5px;border-radius:999px;background:#fff1e2;color:#7a3510;font-weight:800;box-shadow:inset 0 0 0 1.5px #f2a463}.live.busy i{background:#e87f3a;box-shadow:none}.live.busy i:before{border-color:#e87f3a;opacity:1;animation:zf-ring 1.3s ease-out infinite}
#zero-float{position:fixed;right:16px;bottom:calc(16px + env(safe-area-inset-bottom));z-index:35;display:flex;align-items:center;gap:10px;max-width:calc(100vw - 32px);box-sizing:border-box;color:#2a190e;background:#fffaf0;border:2px solid #f2a463;box-shadow:0 10px 28px rgba(64,42,24,0.2)}
#zero-float[hidden]{display:none}
#zero-float[data-mode=pill]{padding:5px 16px 5px 5px;border-radius:999px}
#zero-float[data-mode=card]{width:330px;flex-wrap:wrap;align-items:flex-start;padding:14px 16px;border-radius:20px}
#zero-float .zf-zero{position:relative;flex:none;width:30px;height:30px}#zero-float[data-mode=card] .zf-zero{width:42px;height:42px}
#zero-float .zf-zero img{display:block;width:100%;height:100%;border-radius:50%;object-fit:cover;background:#fff7ec;animation:zf-bob 1.4s ease-in-out infinite}
#zero-float .zf-zero:before{content:"";position:absolute;inset:-3px;border-radius:50%;background:conic-gradient(#e87f3a 0 30%,transparent 30% 100%);-webkit-mask:radial-gradient(circle,transparent 62%,#000 64%);mask:radial-gradient(circle,transparent 62%,#000 64%);animation:zf-spin 1.1s linear infinite}
#zero-float .zf-body{flex:1;min-width:0}#zero-float .zf-title{font-weight:800;color:#8a3f10}#zero-float .zf-detail{font-weight:700;color:#6b4a2c}
#zero-float[data-mode=pill] .zf-body{display:flex;gap:6px;font-size:var(--w1);white-space:nowrap;overflow:hidden}#zero-float[data-mode=pill] .zf-detail{overflow:hidden;text-overflow:ellipsis}#zero-float[data-mode=pill] .zf-detail:before{content:"· "}
#zero-float[data-mode=pill] .zf-steps,#zero-float[data-mode=pill] .zf-foot{display:none}
#zero-float[data-mode=card] .zf-body{padding-right:40px}#zero-float[data-mode=card] .zf-title{display:block;font-size:var(--fs-title);line-height:1.3}#zero-float[data-mode=card] .zf-detail{display:block;font-size:var(--w1)}
#zero-float .zf-steps{margin-top:6px;font-size:var(--fs-sub);line-height:1.5;color:#4a3020}#zero-float .zf-steps:empty{display:none}
#zero-float .zf-foot{flex-basis:100%;display:flex;justify-content:space-between;gap:12px;margin-top:10px;padding-top:8px;border-top:1px solid var(--line);font-size:var(--fs-sub);color:var(--muted)}#zero-float .zf-more{font-weight:800;color:#8a3f10}
#zero-float .zf-toggle{position:absolute;border:0;background:none;font:inherit;cursor:pointer}
#zero-float[data-mode=card] .zf-toggle{top:8px;right:8px;padding:4px 8px;font-size:var(--fs-sub);color:var(--muted)}
#zero-float[data-mode=pill] .zf-toggle{inset:0;width:100%;border-radius:999px;color:transparent;font-size:0}
#zero-float .zf-toggle:focus-visible{outline:2px solid #8a3f10;outline-offset:2px}
@keyframes zf-spin{to{transform:rotate(360deg)}}@keyframes zf-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-3px)}}@keyframes zf-ring{0%{transform:scale(1);opacity:.9}100%{transform:scale(2.4);opacity:0}}
/* 生意大腦首次介紹（需求 P09）：一句價值、一張卡（自己的結果／自己的假設／例子）、「怎樣開始」一行、「知道了」「看更多」 */
.intro-back{position:fixed;inset:0;z-index:45;background:rgba(42,25,14,.46);display:flex;align-items:center;justify-content:center;padding:20px}
#intro{position:relative;width:min(640px,100%);max-height:calc(100vh - 40px);overflow:auto;background:#fffaf0;border-radius:24px;box-shadow:0 24px 60px rgba(42,25,14,.35);color:#2a190e}
#intro .intro-hero{display:block;width:100%;max-width:none;margin:0;padding:0;border:0;height:120px;object-fit:cover;object-position:60% 92%;border-radius:24px 24px 0 0}
#intro .intro-body{padding:20px 26px 22px}#intro .intro-eyebrow{margin:0 0 6px;font-size:var(--fs-sub);font-weight:800;color:#00626f}
#intro .intro-value{margin:0 0 16px;font-size:var(--w5);line-height:1.35;font-weight:900}
#intro .intro-card{border:2px solid rgba(0,98,111,.35);border-radius:18px;background:#fff;padding:14px 16px;margin:0 0 14px}
#intro .intro-card .lab{display:inline-block;margin-bottom:8px;padding:2px 10px;border-radius:999px;background:#e3f1f1;color:#00626f;font-size:var(--fs-sub);font-weight:800}
#intro .intro-card .src{margin:-4px 0 10px}#intro .intro-card h3{margin:0 0 10px;font-size:var(--w4);line-height:1.35}#intro .intro-card .q{margin:2px 0 10px;font-size:var(--w4);font-weight:800;line-height:1.45}#intro .intro-card .then{margin:0;font-size:var(--w2);line-height:1.55;color:#4a3020}
#intro .intro-card dl{display:grid;grid-template-columns:auto minmax(0,1fr);gap:6px 12px;margin:0;font-size:var(--w2);line-height:1.5}#intro .intro-card dt{color:#00626f;font-weight:800;white-space:nowrap}#intro .intro-card dd{margin:0}
#intro .intro-auto{margin:0 0 16px;font-size:var(--w2);font-weight:700;color:#4a3020}
#intro .intro-moreBox{margin:0 0 16px;padding:14px 0 0;border-top:1px solid rgba(64,42,24,.15);display:grid;gap:10px}#intro .intro-moreBox b{display:block;color:#00626f;font-size:var(--w1)}#intro .intro-moreBox p{margin:0;font-size:var(--w2);line-height:1.55}
#intro .intro-foot{display:flex;align-items:center;gap:18px;position:sticky;bottom:0;margin:0 -26px -22px;padding:12px 26px 18px;background:#fffaf0;box-shadow:0 -8px 16px rgba(42,25,14,.08)}#intro .intro-ok{min-height:46px;padding:0 30px;border:0;border-radius:999px;background:#00626f;color:#fff;font:inherit;font-size:var(--w3);font-weight:800;cursor:pointer}
#intro .intro-more{border:0;background:none;padding:6px 2px;font:inherit;font-size:var(--w2);font-weight:800;color:#00626f;text-decoration:underline;cursor:pointer}
#intro .intro-ok:focus-visible,#intro .intro-more:focus-visible,.intro-what:focus-visible{outline:2px solid #8a3f10;outline-offset:2px}
.intro-what{min-height:36px;padding:0 14px;border:1.5px solid rgba(0,98,111,.45);border-radius:999px;background:#fffaf0;color:#00626f;font:inherit;font-size:var(--w1);font-weight:800;cursor:pointer}
@media (max-width:600px){#intro .intro-hero{height:96px}#intro .intro-body{padding:16px 16px 0}#intro .intro-value{font-size:var(--w4)}#intro .intro-card dl{grid-template-columns:minmax(0,1fr)}#intro .intro-card dt{margin-top:4px}#intro .intro-foot{position:sticky;bottom:0;margin:0 -16px;padding:12px 16px 16px;background:#fffaf0;box-shadow:0 -8px 16px rgba(42,25,14,.08);justify-content:space-between}#intro .intro-ok{flex:1}}
body.paused #zero-float .zf-zero img,body.fx-off #zero-float .zf-zero img,body.paused #zero-float .zf-zero:before,body.fx-off #zero-float .zf-zero:before,body.paused .live.busy i:before,body.fx-off .live.busy i:before{animation:none}
.tele{display:flex;gap:14px;align-items:center;flex-wrap:wrap;margin-top:10px;padding-top:8px;border-top:1px solid var(--line);font-size:var(--fs-min);color:var(--muted);font-family:var(--mono)}
.tele .hb{display:inline-flex;align-items:center;gap:6px}.tele .hb svg{width:14px;height:14px}
.tele .hb circle.base{fill:none;stroke:rgba(69,145,116,0.5);stroke-width:2}
.tele .hb circle.arc{fill:none;stroke:var(--mint);stroke-width:2;stroke-dasharray:31.4;stroke-dashoffset:31.4;transform:rotate(-90deg);transform-origin:50% 50%;animation:hbarc 5s linear infinite}
@keyframes hbarc{to{stroke-dashoffset:0}}
.tele .cd,.tele b{color:var(--text);font-weight:500}
.spark{height:18px;width:96px;vertical-align:middle}.spark polyline{fill:none;stroke:var(--cool);stroke-width:1.2}.spark .today{stroke:var(--amber);filter:drop-shadow(0 0 3px rgba(196,108,43,0.25))}
.skip{position:absolute;left:-9999px;top:8px;z-index:90;padding:8px 14px;border-radius:9px;background:#fffdf7;border:1px solid var(--mint);color:var(--mint);font-size:var(--fs-sub);text-decoration:none}.skip:focus{left:16px}
.desk-foot{max-width:1776px;margin:6px auto 0;padding:10px 36px 22px;display:flex;gap:20px;flex-wrap:wrap;color:#5f5548;font:var(--fs-min) var(--mono)}.desk-foot b{font-weight:400;color:#463c2c}
/* 紀錄分頁三個篩選：決定（即決定紀錄）／全部事件／全部工作 */
.logf-bar{display:flex;gap:6px;flex-wrap:wrap;margin:4px 0 10px}
.logf-bar a{display:inline-flex;align-items:center;height:30px;padding:0 12px;border:1px solid var(--line);border-radius:9px;font-size:var(--fs-sub);color:var(--muted);text-decoration:none;transition:border-color .2s}
.logf-bar a:hover{border-color:rgba(64,42,24,0.385);color:var(--text)}
.logf-bar a.on{border-color:var(--mint);color:var(--mint);background:rgba(88,164,133,0.095)}
@keyframes ov-bar-run{from{background-position:100% 0;filter:brightness(2)}to{background-position:0 0}}
@keyframes ov-plus{0%{opacity:0;transform:translateY(8px)}20%{opacity:1}100%{opacity:0;transform:translateY(-12px)}}
@keyframes ov-live-read{0%{transform:scale(.5);opacity:.9}100%{transform:scale(1.5);opacity:0}}
@keyframes ov-heartbeat{0%{transform:scale(.6);opacity:.7}30%{transform:scale(1.7);opacity:0}100%{opacity:0}}
/* 按鈕、標記 */
.btn{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:6px;height:32px;padding:0 13px;border-radius:9px;border:1px solid var(--line);color:var(--text);font-size:var(--fs-sub);cursor:pointer;white-space:nowrap;transition:border-color .2s,transform .18s,box-shadow .2s;background:rgba(64,42,24,0.017)}
.btn:hover{border-color:rgba(64,42,24,0.442);transform:translateY(-1px)}
.btn:active{transform:scale(.97)}
.btn.primary{border-color:rgba(199,94,0,0.8);color:#754513;background:linear-gradient(180deg,rgba(219,113,23,0.297),rgba(219,113,23,0.108));box-shadow:0 0 0 1px rgba(196,108,43,0.075) inset,0 6px 18px rgba(196,108,43,0.06)}
.btn.primary:hover{box-shadow:0 0 0 1px rgba(196,108,43,0.15) inset,0 8px 24px rgba(196,108,43,0.11)}
.btn.small{height:28px;font-size:var(--fs-label);padding:0 10px}
.btn.big{height:42px;padding:0 20px;font-size:var(--fs-body);font-weight:600}
.btn.link{border:0;padding:0;height:auto;color:var(--amber);text-decoration:underline;text-underline-offset:3px;background:none;box-shadow:none}
.btn.zero{border-color:rgba(69,145,116,0.5);color:var(--mint)}
.btn[disabled]{opacity:.5;cursor:default;transform:none}
.btn[aria-pressed="true"]{border-color:rgba(69,145,116,0.5)}
.btn:focus-visible,.opt:focus-visible,.chip:focus-visible,.tabs a:focus-visible,.metric:focus-visible{outline:2px solid var(--mint);outline-offset:2px}
.tag{display:inline-flex;align-items:center;gap:4px;font-size:var(--fs-label);line-height:1;padding:3px 7px;border-radius:6px;border:1px solid var(--line);color:var(--muted);white-space:nowrap}
.tag.qdone{background:var(--mintbg);border-color:var(--mint);color:#171512;font-weight:700}
.tag.mine,.tag.mint{border-color:rgba(69,145,116,0.65);color:var(--mint)}
.tag.ok{border-color:rgba(69,145,116,0.65);color:var(--mint)}
.tag.eff,.tag.red{border-color:rgba(187,98,96,0.6);color:var(--red)}
.tag.ai,.tag.amber{border-color:var(--amber);color:var(--amber)}
.tag.wait{border-color:var(--wait);color:var(--wait)}
.tag.qn,.tag.fill{background:var(--key);border-color:var(--amber);color:#1b1006;font-weight:700}
.badge-ai{display:inline-flex;align-items:center;font-size:var(--fs-min);line-height:1;padding:3px 6px;margin-left:6px;border:1px solid var(--amber);color:var(--amber);border-radius:5px;white-space:nowrap;vertical-align:1px}
/* 卡（玻璃層、頂緣高光；外框平時靜止，決定二十六）；進場只喺開頁或轉分頁時播一次 */
.layer,.panel{position:relative;background:var(--panel);background-image:var(--glass);border:1px solid rgba(64,42,24,0.132);border-radius:var(--r-card);box-shadow:0 1px 0 rgba(255,253,247,0) inset,0 18px 40px -24px rgba(64,42,24,0.256);animation:cardin .5s cubic-bezier(.2,.8,.2,1) both;animation-delay:calc(var(--i,0)*35ms)}
.layer{padding:16px 20px;margin-top:12px}
/* 已配對裝置清單（系統設定頁）同未配對指引（全頁）：共用檔只畫一次 */
.dev-list{list-style:none;margin:0 0 8px;padding:0}
.dev-list li{display:flex;flex-wrap:wrap;align-items:center;gap:4px 12px;padding:9px 0;border-top:1px solid var(--line)}
.dev-list li:first-child{border-top:0}
.dev-list li .dev-name{display:inline-flex;align-items:center;gap:8px;font-weight:600}
.dev-list li .dev-meta{flex:1 1 100%;font-size:var(--fs-sub);color:var(--muted)}
.dev-list li .btn{margin-left:auto}
.no-pass{position:fixed;inset:0;z-index:9999;display:grid;place-items:center;padding:24px 16px;background:radial-gradient(900px 640px at 50% 38%,#f8f2e4 0%,#f8f2e4 72%)}
.no-pass .layer{max-width:600px;margin:0;padding:22px 26px}
.no-pass h2{margin:4px 0 10px;font-size:var(--fs-page);line-height:1.3}
.no-pass p{margin:0 0 10px}
.no-pass .cmd{font-family:var(--mono);font-size:var(--fs-sub);color:var(--mint)}
.pair-modal{position:fixed;inset:0;z-index:10000;display:grid;place-items:center;padding:20px;background:rgba(64,42,24,0.374)}
.pair-modal .layer{width:min(520px,100%);margin:0;padding:20px}
.pair-modal h2{margin:3px 0 8px;font-size:var(--fs-page)}
.pair-actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:14px}.pair-qr{display:block;width:220px;height:220px;background:#fff;padding:16px;margin:16px auto;border-radius:4px}
.pair-url{display:block;overflow-wrap:anywhere;text-align:center;font:var(--fs-sub)/1.45 var(--mono);color:var(--muted)}
.phone-bar{margin-top:10px;padding:9px 12px;border:1px solid rgba(199,94,0,0.65);border-radius:8px;background:rgba(219,113,23,0.108);display:flex;align-items:center;gap:10px;flex-wrap:wrap}.phone-bar strong{font-family:var(--mono);font-size:var(--fs-title);letter-spacing:.12em}.phone-bar .btn{margin-left:auto}
.help-modal textarea{width:100%;min-height:94px;resize:vertical;margin-top:6px}.help-modal input[type=email]{width:100%;box-sizing:border-box;font:inherit;color:var(--text);background:rgba(64,42,24,0.154);border:1px solid var(--line);border-radius:7px;padding:8px 10px;margin-top:6px}.help-modal .help-note{min-height:1.6em;margin:10px 0 0;color:var(--muted)}
[hidden]{display:none!important}.help-part{margin:0 0 16px}.help-part p{margin:6px 0 10px}
.tool-more{position:relative}.tool-more>summary{list-style:none;cursor:pointer;display:inline-flex;align-items:center}.tool-more>summary::-webkit-details-marker{display:none}
.tool-menu{position:absolute;right:0;top:calc(100% + 6px);z-index:40;display:flex;flex-direction:column;gap:6px;min-width:128px;padding:8px;background:#fffdf7;border:1px solid var(--line);border-radius:10px}.tool-menu .help-m{display:none}.tool-menu .btn{width:100%;justify-content:center}
.btn.link.q-help{color:var(--muted);text-decoration:none;font-size:var(--fs-label);font-weight:400;margin-left:auto}.dq-foot .q-help-line{margin-left:auto;display:inline-flex;gap:10px;align-items:center;flex-wrap:wrap}.dq-foot .q-help-line .q-help{margin-left:0}.btn.link.q-help:hover:not(:disabled){color:var(--text,#262522);text-decoration:underline}
.tools-label{margin:20px 0 -2px;color:var(--muted);font-size:var(--fs-label);letter-spacing:.08em}
/* 0.40.0 告訴 Zero 一件事、最近交給 Zero 的事、回饋卡、附件、現在開工預覽 */
.intents{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:10px}
.intent{all:unset;box-sizing:border-box;display:flex;flex-direction:column;gap:4px;padding:12px 14px;border:1px solid var(--line);border-radius:12px;cursor:pointer;background:rgba(64,42,24,0.017);min-height:92px}
.intent:hover{border-color:rgba(64,42,24,0.442)}.intent:focus-visible{outline:2px solid var(--mint);outline-offset:2px}
.intent.cur{border-color:var(--amber);background:linear-gradient(180deg,rgba(219,113,23,0.189),rgba(219,113,23,0.054))}
.intent b{font-size:var(--fs-title);font-weight:650}.intent span{font-size:var(--fs-sub);color:var(--muted);line-height:1.5}.intent .after{font-size:var(--fs-label);color:var(--mint)}
.tell-form{margin-top:14px;padding-top:12px;border-top:1px solid var(--line)}#quick-date{max-width:220px}.tell-form label{display:block;font-size:var(--fs-sub);font-weight:600;margin:10px 0 4px}
.tell-form .after-line{font-size:var(--fs-sub);color:var(--muted);margin:10px 0 0}
.tell-links{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.tell-links .in{flex:1 1 260px;width:auto}
.link-hint{font-size:var(--fs-label);color:var(--muted);margin:4px 0 0}
.help-line{margin-top:10px;font-size:var(--fs-sub);color:var(--muted)}
.recent{list-style:none;margin:8px 0 0;padding:0}
.recent li{display:flex;gap:10px;align-items:flex-start;flex-wrap:wrap;padding:10px 0;border-top:1px solid var(--line);font-size:var(--fs-sub)}
.recent li:first-child{border-top:0}.recent li .tt{flex:1 1 320px;min-width:0}.recent li .tt b{display:block;font-weight:600;color:var(--text)}.recent li .tt small{color:var(--muted)}
.recent .acts{display:flex;gap:8px;flex-wrap:wrap}
.recent li .in-dates{display:flex;flex-direction:column;align-items:flex-end;gap:2px;margin-left:auto;font-size:var(--fs-label);color:var(--muted);white-space:nowrap}.recent li .in-dates b{color:var(--text);font-weight:600}
.in-group{font-size:var(--fs-sub);font-weight:600;margin:16px 0 4px}.in-group small{font-weight:400}
@media (max-width:600px){.recent li .in-dates{flex-direction:row;flex-wrap:wrap;gap:2px 12px;margin-left:0;flex-basis:100%}}
.fb-steps{list-style:none;margin:12px 0 0;padding:0;display:flex;flex-direction:column}
.fb-steps>li{position:relative;display:grid;grid-template-columns:26px 1fr;gap:10px;padding:0 0 16px}
.fb-steps>li:before{content:"";position:absolute;left:12px;top:24px;bottom:0;width:1px;background:var(--line)}.fb-steps>li:last-child:before{display:none}
.fb-ic{width:24px;height:24px;border-radius:50%;display:grid;place-items:center;font-size:var(--fs-min);border:1px solid var(--line);color:var(--muted);background:var(--panel)}
.fb-ic.done{background:rgba(88,164,133,0.189);border-color:var(--mint);color:var(--mint)}.fb-ic.now{border-color:var(--amber);color:var(--amber);background:rgba(219,113,23,0.162)}.fb-ic.off{border-style:dashed}.fb-ic.bad{border-color:var(--red);color:var(--red)}
.fb-body{min-width:0}.fb-body h4{margin:2px 0 4px;font-size:var(--fs-body);font-weight:650}.fb-body p{margin:0 0 4px;font-size:var(--fs-sub);color:var(--muted);overflow-wrap:anywhere}.fb-body .q{color:var(--text)}
.fb-body ul{margin:4px 0 0;padding-left:18px;font-size:var(--fs-sub);color:var(--text)}.fb-body ul li{margin:3px 0}
.fb-body .chg{display:flex;gap:6px;align-items:center;flex-wrap:wrap}.fb-body .chg s{color:var(--muted)}.fb-body .chg em{font-style:normal;color:var(--mint);font-weight:600}
.fb-body .link{color:var(--amber);text-decoration:underline;text-underline-offset:3px}
.fb-body .miss{margin-top:8px}.fb-body .miss textarea{margin:6px 0}
.attach-list{list-style:none;margin:6px 0 0;padding:0;display:flex;flex-direction:column;gap:8px}.attach-list li{margin:0}
.flow-next{margin:12px 0 6px;padding:12px 14px;border:1px solid var(--amber);border-radius:12px;background:rgba(219,113,23,0.081)}.flow-next>p{margin:8px 0;font-size:var(--fs-body);color:var(--text)}.flow-next ul{margin:4px 0 8px;padding-left:18px;font-size:var(--fs-sub)}.flow-next .next-step{border-top:0;margin-top:4px;padding-top:0}.flow-next .foot{margin-top:4px}
.flow-strip{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:6px;font-size:var(--fs-sub);color:var(--muted)}.flow-strip li{padding:2px 10px;border:1px solid var(--line);border-radius:999px}.flow-strip li.done{border-color:var(--mint);color:var(--mint)}.flow-strip li.now{border-color:var(--amber);color:var(--text);background:rgba(219,113,23,0.216);font-weight:650}
.sheet-head .flow-strip{margin:8px 0 4px}
.attach{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border:1px solid var(--line);border-radius:999px;font-size:var(--fs-label);color:var(--text);text-decoration:none;overflow-wrap:anywhere}
.attach:before{content:"📎"}.attach.g:before{content:"🔗"}
.att-note{display:block;font-size:var(--fs-label);color:var(--muted);margin:3px 0 0 4px}.att-acts{display:inline-flex;gap:10px;flex-wrap:wrap;margin-left:6px;font-size:var(--fs-label)}
.run-preview{margin-top:10px;padding:10px 12px;border:1px solid rgba(69,145,116,0.5);border-radius:10px;font-size:var(--fs-sub)}.run-preview b{color:var(--mint)}.run-preview ol,.run-preview ul{margin:4px 0 0;padding-left:18px}
.run-preview .foot{margin-top:10px}
.grid-in{display:grid;grid-template-columns:minmax(0,1.7fr) minmax(0,1fr);gap:14px;align-items:start}.grid-in .stack{display:flex;flex-direction:column;gap:14px}.att-err{font-size:var(--fs-label);color:var(--wait);margin:6px 0 0;overflow-wrap:anywhere}@media (max-width:900px){.grid-in{grid-template-columns:minmax(0,1fr)}}
.help-credit{margin-top:14px;border-top:1px solid var(--line);padding-top:10px}.help-credit a{color:var(--amber)}
.mo-month>summary{cursor:pointer;font-weight:600;padding:8px 0}
.tell-form input[type=file]::file-selector-button{font:inherit;padding:0 12px;margin-right:10px;border-radius:9px;border:1px solid var(--line);background:rgba(64,42,24,0.051);color:var(--text);cursor:pointer}
@media (max-width:600px){.tell-form input[type=file]{min-height:44px}.tell-form input[type=file]::file-selector-button{min-height:44px}.mo-month>summary{min-height:44px;display:flex;align-items:center}.intents{grid-template-columns:1fr}.recent li .tt{flex-basis:100%}.recent .acts .btn{flex:1 1 40%}.attach{min-height:44px}.att-acts a{display:inline-flex;align-items:center;min-height:44px}}
.layer:after,.panel:after{content:"";position:absolute;left:14px;right:14px;top:0;height:1px;background:linear-gradient(90deg,transparent,rgba(64,42,24,0.153),transparent);pointer-events:none}
body.settled .layer,body.settled .panel,body.settled .hero{animation:none}
@keyframes cardin{from{transform:translateY(10px) scale(.992)}to{transform:none}}
.layer-title{display:block;font-size:var(--fs-title);font-weight:600;margin:3px 0 0;line-height:1.35}
.hero{position:relative;margin-top:12px;border:1px solid rgba(199,94,0,0.5);border-radius:var(--r-card);padding:18px 22px;background:linear-gradient(135deg,rgba(219,113,23,0.149),rgba(255,253,247,0.93) 60%);box-shadow:0 1px 0 rgba(255,253,247,0) inset,0 24px 60px -30px rgba(196,108,43,0.175);animation:cardin .5s cubic-bezier(.2,.8,.2,1) both}
.hero-t{font-size:var(--fs-page);font-weight:650;margin:4px 0;line-height:1.35}
.hero-p{font-size:var(--fs-sub);color:var(--muted);margin:0 0 14px}
.hero-act{display:flex;gap:16px;align-items:center;flex-wrap:wrap}
.dq{background:var(--panel);background-image:var(--glass);border:1px solid var(--line);border-left:3px solid var(--amber);border-radius:12px;padding:14px 16px;margin-top:10px}
.dq.done{border-left-color:var(--mint)}
.dq:focus{outline:none}
.dq-head{display:flex;gap:10px;align-items:center}
.dq-n{width:22px;height:22px;border-radius:50%;display:grid;place-items:center;font:600 var(--fs-min) var(--mono);background:rgba(64,42,24,0.06);color:var(--muted);flex:none}
.dq-q{font-size:var(--fs-title);font-weight:600;flex:1;line-height:1.45}
.opt{all:unset;box-sizing:border-box;display:flex;gap:9px;align-items:flex-start;width:100%;padding:8px 10px;border:1px solid var(--line);border-radius:7px;margin-top:6px;cursor:pointer;font-size:var(--fs-body);line-height:1.5}
.opt:hover{border-color:var(--text)}
.opt.cur{border-color:rgba(69,145,116,0.6);background:rgba(88,164,133,0.081)}
.opt .dot{width:9px;height:9px;border-radius:50%;border:1px solid var(--muted);margin-top:6px;flex:none}
.opt.cur .dot{background:var(--mintbg);border-color:var(--mint)}
.chip{all:unset;box-sizing:border-box;cursor:pointer;padding:6px 12px;border:1px dashed rgba(64,42,24,0.362);border-radius:999px;font-size:var(--fs-sub);color:var(--text)}
.chip:hover{border-color:var(--text)}
.chip.on{border:1px solid var(--mint);color:var(--mint);background:rgba(88,164,133,0.135);font-weight:600}
.track{margin-top:14px;border:1px solid rgba(69,145,116,0.5);border-left:3px solid var(--mint);border-radius:12px;background:var(--panel);padding:12px 16px;font-size:var(--fs-sub)}
.track.bad{border-color:rgba(187,98,96,0.5);border-left-color:var(--red)}
.track.off{border-color:rgba(177,110,44,0.5);border-left-color:var(--wait)}
.track h3{margin:2px 0 4px;font-size:var(--fs-title)}
.next-step{margin-top:12px;border-top:1px solid var(--line);padding-top:10px}.next-step h4{margin:0 0 4px;font-size:var(--fs-sub)}.next-step p{margin:0 0 8px}.next-step a{text-decoration:none}
.tr-steps{list-style:none;margin:8px 0 0;padding:0;display:flex;flex-direction:column;gap:8px}
.tr-steps li{display:flex;gap:10px;align-items:flex-start}
.tr-ic{width:22px;height:22px;border-radius:50%;flex:none;display:grid;place-items:center;font-size:var(--fs-min);border:1px solid var(--line);color:var(--muted);margin-top:1px}
.tr-ic.done{background:rgba(88,164,133,0.189);border-color:var(--mint);color:var(--mint)}
.tr-ic.running{border-color:var(--amber);color:var(--amber);animation:blink 1.6s infinite}
.tr-ic.failed{border-color:var(--red);color:var(--red)}
.tr-sub{display:block;font-size:var(--fs-label);color:var(--muted)}
.cbar{position:fixed;left:0;right:0;bottom:0;z-index:20;background:rgba(255,253,247,0.95);border-top:1px solid var(--line);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}
.cbar-in{max-width:1776px;margin:0 auto;padding:10px 36px;display:flex;align-items:center;gap:12px;justify-content:space-between}
.prog{flex:1;min-width:0}
.prog-top{display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:var(--fs-sub)}
.prog-bar{height:6px;border-radius:999px;background:rgba(64,42,24,0.068);overflow:hidden;margin-top:7px}
.prog-bar i{display:block;height:100%;background:var(--key);border-radius:999px;transition:width .3s}
.prog-bar.full i{background:var(--mintbg)}
.backdrop{position:fixed;inset:0;z-index:40;background:rgba(255,253,247,0.74);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;padding:20px}
.modal{width:min(620px,100%);max-height:calc(100vh - 40px);display:flex;flex-direction:column;background:#f8f2e4;border:1px solid var(--line);border-radius:17px;box-shadow:0 24px 100px rgba(64,42,24,0.202)}
.m-head{padding:16px 20px 6px}
.m-head h3{margin:3px 0 2px;font-size:var(--fs-title)}
.m-body{overflow:auto;padding:8px 20px 12px}
.m-foot{display:flex;gap:8px;justify-content:flex-end;padding:12px 20px;border-top:1px solid var(--line);flex-wrap:wrap}
.m-sum{margin:0;padding-left:18px;font-size:var(--fs-sub);line-height:1.6}
.m-sum li{margin:6px 0}
pre.file{font:var(--fs-label)/1.5 var(--mono);white-space:pre-wrap;word-break:break-word;max-height:240px;overflow:auto;background:rgba(64,42,24,0.176);border:1px solid var(--line);border-radius:7px;padding:10px;margin:6px 0 0}
.toast{position:fixed;left:50%;transform:translateX(-50%);bottom:88px;z-index:60;max-width:min(560px,calc(100% - 32px));background:#fffdf7;border:1px solid var(--line);border-radius:12px;padding:10px 14px;font-size:var(--fs-sub);box-shadow:0 10px 40px rgba(64,42,24,0.179)}
.flash{outline:2px solid var(--amber);outline-offset:4px;border-radius:12px}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.basis{font-size:var(--fs-label);color:var(--muted);margin-top:6px}
.one{color:var(--text);opacity:.86;margin:0;font-size:var(--fs-sub)}
@keyframes blink{50%{opacity:.35}}
/* 暫停動效、減少動態：一律停 */
body.paused *,body.paused *:before,body.paused *:after{animation-play-state:paused!important}
body.paused .bg *{animation:none!important}
@media (max-width:1200px){.ident .one{display:none}}
@media (max-width:600px){
  .shell{padding:12px 16px}
  h1{font-size:var(--fs-page)}
  .mark{width:44px;height:44px}
  .dtop{gap:10px}
  .metrics{gap:10px;margin-left:0;width:100%}
  .metric{min-width:0;flex:1 1 0}
  .metric small{display:none}
  .metric strong{font-size:var(--fs-page)}
  .tool-right{margin-left:0;width:100%;justify-content:flex-end}
  .tool-right .live{margin-right:auto}
  .layer{padding:14px 14px}
  .btn{height:44px}
  .btn.small{height:36px}
  .btn.big{height:48px}
  .hero{padding:16px 14px}
  .hero-act .btn.primary{display:none}
  .hero-act #adopt-remaining,.hero-act #follow-all{display:inline-flex;min-height:44px}
  .opt{min-height:44px;align-items:center}
  .opt .dot{margin-top:0}
  .chip{padding:10px 14px}
  .dq{padding:14px 12px}
  .prog-top{flex-wrap:nowrap}
  .cbar-in{padding:10px 16px;flex-direction:column;align-items:stretch;gap:6px}
  .backdrop{padding:0;align-items:stretch}
  .modal{width:100%;max-height:none;height:100%;border-radius:0;border:0}
  .toast{bottom:120px}
}
html.on-phone :is(.pc-only,#rh-on,#team-add-open,#open-folder,#open-phone,[data-reread],[data-revoke],.phone-pending .btn,#co-mark .pen,#next-adopt,#next-text,#next-date,#next-set,#next-reschedule,#next-new-date,#next-save-date,#next-cancel,#next-restore,#next-prepare,.next-pick,.next-prepare-note,#run-now,#ask-snooze,[data-q7-open],[data-q7-card],#f03-open,#f03-open-sheet,#supp-cancel,#go-setup,#sys-setup,a[href$="#/setup"],[data-fix-link],#intake-retry,#mny-add-open,#mny-balance-open,#ov-mny-add,.mny-rowmenu,.fixwrap,#term-add,.fb .chipb,button#dm-respond,button#dm-adopt,#dm-reattack,#dm-rerun,#wg-decide-put,a[href*="#/debate/new"],a[href*="#/intake"],[data-q7-undo],.confirmed-row-head .btn,.mny-record .btn,.mny-page .mny-item .btn.small,#confirmed-unsent){display:none!important}html.on-phone #co-mark{pointer-events:none}@media (max-width:600px){.pair-modal{padding:0}.pair-modal .layer{width:100%;min-height:100vh;border:0;border-radius:0;display:flex;flex-direction:column;justify-content:center}.pair-qr{width:220px;height:220px}.btn{min-height:44px}.btn.small{min-height:36px}.phone-bar .btn{width:100%;margin-left:0}}
.help-modal{place-items:stretch end;padding:0;background:rgba(64,42,24,0.165)}.help-modal>.layer{width:min(400px,100%);height:100%;margin:0;border-width:0 0 0 1px;border-radius:0;overflow:auto}
@media (max-width:600px){.help-modal{place-items:end stretch}.help-modal>.layer{display:block;width:100%;height:auto;min-height:0;max-height:85vh;border-width:1px 0 0;border-radius:14px 14px 0 0}}
/* UX-b 資訊類型樣式：②表格 ④時間線 ⑤告示帶 一個琥珀主鍵 */
.form-head,.form-body,.form-list{--form-line:rgba(64,42,24,0.201);--form-calm-line:rgba(64,42,24,0.558);--form-calm-bg:rgba(64,42,24,0.06)}
.form-body,.tline{--tline-line:rgba(64,42,24,0.201);--tline-grey:#a39888}
.notice-band,.form-list,.tline{--notice-bg:rgba(208,117,102,0.135);--notice-line:rgba(188,99,84,0.5);--notice-ink:#82392d}
#app .form-first{display:block;margin:2px 0 8px;font:600 13px/1.5 var(--ui);color:var(--muted)}
#app .form-first .form-must{color:var(--amber)}#app .form-first .form-ok{color:var(--mint)}
#app>section.hero.form-head{margin-bottom:0;background:var(--panel);background-image:none;border:1px solid var(--form-line);border-top:3px solid var(--amber);border-bottom:0;border-radius:14px 14px 0 0;box-shadow:none}
#app .form-head .hero-t{font-size:calc(var(--fs-title) + 4px);line-height:1.4;max-width:34em}
#app .form-head .hero-p{font-size:var(--fs-body);line-height:1.75;color:var(--text);max-width:46em}
#app .form-head .form-first .hero-meta{display:inline;margin:0;font-weight:400;color:var(--muted)}
#app .form-head #r5-progress,#app .form-head>p.small{font-size:calc(var(--fs-sub) - .5px)}
#app>section.cards.form-body{margin-top:0;padding:4px 0 8px;background:var(--panel);border:1px solid var(--form-line);border-top:1px solid var(--line);border-radius:0 0 14px 14px;box-shadow:0 12px 30px rgba(64,42,24,0.109)}
#app .form-body>.dq{position:relative;margin:0;padding:18px 22px 16px 64px;background:none;border:0;border-top:1px solid var(--form-line);border-radius:0}
#app .form-body>.dq:first-of-type{border-top:0}
#app .form-body>.dq::before{content:"";position:absolute;left:31px;top:0;bottom:0;width:2px;background:var(--tline-line)}
#app .form-body .dq-n{position:absolute;left:12px;top:16px;z-index:1;display:inline-flex;align-items:center;justify-content:center;white-space:nowrap;width:auto;min-width:40px;height:24px;padding:0 7px;border-radius:999px;background:var(--panel);border:1.5px solid var(--form-calm-line);color:var(--muted);font:600 12px/21px var(--mono);text-align:center}
#app .form-body .dq-n[data-of]::after{content:"／" attr(data-of);opacity:.75}
#app .form-body>.dq.form-now{background:linear-gradient(90deg,rgba(219,113,23,0.095),transparent 45%)}
#app .form-body>.dq.form-now .dq-n{border-color:var(--amber);color:#823d00}
#app .form-body>.dq.done .dq-n{border-color:var(--mint);color:var(--mint)}#app .form-body>.dq.done .dq-n::before{content:"✓ "}
#app .form-body>.dq:not(.done):not(.form-now) .dq-q{color:var(--muted)}
#app .form-body>.dq:not(.done):not(.form-now):is(:hover,:focus-within) .dq-q{color:var(--text)}
#app .form-body .dq-q{font-size:var(--fs-title);line-height:1.5}
#app .form-body .dq-q .dq-ctx{display:block;margin-bottom:2px;font:400 13px/1.5 var(--ui);color:var(--muted)}
#app .form-body .tag.qn{background:transparent;border-color:var(--line);color:var(--muted);font-weight:600}
#app .form-body>.dq.form-now .tag.qn{border-color:var(--amber);color:var(--amber)}
#app .form-body .tag.qdone{background:transparent;border-color:rgba(71,146,104,0.65);color:var(--mint)}
#app .form-body .dq-body{margin-left:0}
#app .form-body .mini-row{display:grid;grid-template-columns:repeat(2,minmax(112px,168px));gap:10px;justify-content:start;margin-top:10px}
#app .form-body .mini-row>span{grid-column:1/-1;padding:10px 14px;border:1px dashed rgba(64,42,24,0.316);border-radius:10px;background:rgba(64,42,24,0.099);font-size:var(--fs-body);line-height:1.7}
#app .form-body .mini-row>span .sug-label{display:block;font:600 13px/1.4 var(--ui);color:var(--mint)}
#app .form-body .mini-row>.btn.small{height:44px;min-height:44px;border-radius:10px;border-color:var(--form-calm-line);background:var(--form-calm-bg);font-size:var(--fs-body);font-weight:600}
#app .form-body .mini-row>.btn.small.on{border-color:var(--mint);color:var(--mint);background:rgba(89,165,121,0.135)}#app .form-body .mini-row>.btn.small.on::before{content:"✓ "}
#app .form-body .opt{min-height:44px;border-radius:10px}#app .form-body .chip{min-height:40px}
#app .form-body .dq-body>.q-help-line,#app .form-body .dq-body>.q7-card{display:inline-flex;flex-wrap:wrap;align-items:center;gap:6px 10px;vertical-align:middle;margin:12px 18px 0 0}
#app .form-body .q7-card .foot{margin:0;gap:8px}
#app .form-body .btn.link.q-help,#app .form-body .q7-card .btn.link,#app .form-body .q-help-line .btn.link{margin-left:0;font-size:calc(var(--fs-sub) - .5px);color:var(--muted);text-decoration:underline;text-underline-offset:3px}
#app .form-body .q7-card .small,#app .form-body .q-help-line .small{font-size:var(--fs-label);color:var(--tline-grey)}
#app .form-body>.layer{margin:0;padding:14px 22px 14px 64px;border:0;border-top:1px solid var(--form-line);border-radius:0;background:none;box-shadow:none}#app .form-body>.layer::after{display:none}
#app>section.hero.form-head.is-optional{border-top-color:rgba(64,42,24,0.6)}
#app .form-body.is-optional>.dq.form-now{background:linear-gradient(90deg,rgba(64,42,24,0.043),transparent 45%)}
#app .form-body.is-optional>.dq.form-now .dq-n,#app .form-body.is-optional>.dq.form-now .tag.qn{border-color:var(--form-calm-line);color:var(--text)}
#next-list.form-list{background:var(--panel);background-image:none;border:1px solid var(--form-line);border-top:3px solid var(--amber);border-radius:14px;padding:18px 22px}
#next-list.form-list.is-clear{border-top-color:rgba(64,42,24,0.6)}
#next-list.form-list .u04-state h2{font-size:calc(var(--fs-title) + 4px);line-height:1.35}
#next-list.form-list .row[data-todo],#next-list.form-list .row[data-help-reply]{padding:14px 0}
#next-list.form-list .row .t{font-size:var(--fs-title)}
#next-list.form-list .row .t .ic{display:inline-grid;place-items:center;width:26px;height:26px;margin-right:4px;border-radius:7px;background:rgba(219,113,23,0.189);color:#823d00;font-size:calc(var(--fs-sub) - .5px);vertical-align:2px}
#next-list.form-list .row .small{font-size:calc(var(--fs-sub) - .5px)}
#next-list.form-list .row>.foot .btn:not(.link){min-height:44px;padding:0 20px;font-size:var(--fs-body);font-weight:600}
#next-list.form-list .row .btn.link{font-size:calc(var(--fs-sub) - .5px);color:var(--muted)}
#next-list.form-list #brain-row .t{font-size:var(--fs-body);font-weight:600}#next-list.form-list #brain-row .t .ic{background:rgba(64,42,24,0.051);color:var(--muted)}
#next-list.form-list>details.form-note{margin-top:12px;padding-top:8px;border-top:1px dashed rgba(64,42,24,0.155);font-size:calc(var(--fs-sub) - .5px);color:var(--muted)}
#next-list.form-list>details.form-note>summary{list-style:none;cursor:pointer}#next-list.form-list>details.form-note>summary::-webkit-details-marker{display:none}
#next-list.form-list>details.form-note>summary::before{content:"▸ "}#next-list.form-list>details.form-note[open]>summary::before{content:"▾ "}
#next-list.form-list details.form-note .u04-def{margin:6px 0 0;padding:0;border:0;font-size:calc(var(--fs-sub) - .5px)}
#run-strip.tline{background:none;border:0;border-top:1px solid var(--tline-line);border-radius:0;box-shadow:none;animation:none;padding:16px 4px 8px}
#run-strip.tline::after{display:none}
#run-strip.tline>.eyebrow,#run-strip.tline>.tline-first,#run-strip.tline>.foot,#run-strip.tline>.tele{margin-left:92px}
#run-strip.tline #run-last{margin:0;padding:0}
#run-strip.tline .tline-row,#run-strip.tline details.tline-later>#run-preview{position:relative;margin:0;padding:6px 0 10px 92px;font-size:calc(var(--fs-sub) - .5px);line-height:1.65;color:var(--tline-grey);background:linear-gradient(var(--tline-line),var(--tline-line)) 72px 0/1px 100% no-repeat}
#run-strip.tline .tline-time{position:absolute;left:0;top:6px;width:56px;text-align:right;font:500 12px/1.65 var(--mono);color:var(--tline-grey)}
#run-strip.tline .tline-row::after{content:"";position:absolute;left:69px;top:13px;width:7px;height:7px;box-sizing:border-box;border-radius:50%;background:var(--tline-grey);box-shadow:0 0 0 3px var(--bg)}
#run-strip.tline .tline-row b{color:inherit;font-weight:600}
#run-strip.tline .tline-row.tline-now{color:var(--text);font-size:var(--fs-body)}
#run-strip.tline .tline-now .tline-time{color:var(--mint)}
#run-strip.tline .tline-row.tline-now::after{background:var(--mintbg);box-shadow:0 0 0 3px var(--bg),0 0 10px rgba(89,149,114,0.35)}
#run-strip.tline #run-live{color:var(--text);overflow-wrap:anywhere}
#run-strip.tline #run-live b{font-size:var(--fs-title);font-variant-numeric:tabular-nums}
#run-strip.tline #run-live .run-live-detail{font-size:calc(var(--fs-sub) - .5px);margin:4px 0;color:var(--muted)}
#run-strip.tline #run-live .run-live-avatar{display:inline-block;position:relative;width:32px;height:32px;vertical-align:middle;margin-right:8px;border-radius:50%;box-shadow:0 0 0 1.5px var(--mint)}
#run-strip.tline #run-live .run-live-avatar::before{content:"";position:absolute;inset:-4px;border-radius:50%;border:1px solid var(--mint);animation:ov-heartbeat 2.4s ease-out infinite}
#run-strip.tline #run-live .run-live-avatar[hidden]{display:none}
#run-strip.tline #run-live .run-live-avatar img{width:32px;height:32px;border-radius:50%;object-fit:cover}
body.paused #run-strip.tline #run-live .run-live-avatar::before,body.fx-off #run-strip.tline #run-live .run-live-avatar::before{animation:none}
#run-strip.tline details.tline-later{margin:0}
#run-strip.tline details.tline-later>summary{list-style:none;cursor:pointer}#run-strip.tline details.tline-later>summary::-webkit-details-marker{display:none}
#run-strip.tline details.tline-later>summary::after{background:transparent;border:1px dashed var(--tline-grey)}
#run-strip.tline details.tline-later>summary>b::after{content:" ▸"}#run-strip.tline details.tline-later[open]>summary>b::after{content:" ▾"}
#run-strip.tline details.tline-later>#run-preview{padding-top:0;border:0;border-radius:0}
#run-strip.tline .tline-row.tline-bad{color:var(--text);background:linear-gradient(var(--tline-line),var(--tline-line)) 72px 0/1px 100% no-repeat,var(--notice-bg);box-shadow:inset 4px 0 0 var(--red);border-radius:0 8px 8px 0;padding-top:8px;padding-bottom:8px}
#run-strip.tline .tline-row.tline-bad::after{background:var(--redbg)}
#run-strip.tline>.foot .btn{height:auto;padding:0;border-color:transparent;background:none;color:var(--muted);text-decoration:underline;text-underline-offset:3px;font-size:calc(var(--fs-sub) - .5px)}
#app>.notice-band,#app>#track>.notice-band{margin:12px -36px 0;padding:14px 36px;background:var(--notice-bg);background-image:none;border:0;border-top:1px solid var(--notice-line);border-bottom:1px solid var(--notice-line);border-left:4px solid var(--red);border-radius:0;box-shadow:none;animation:none}
#app>.notice-band::after,#app>#track>.notice-band::after{display:none}
#app>.notice-band .row{border:0;padding:4px 0 0}
#app>#ai-block.notice-band .row .t,#app>#stale.notice-band>b,#app>#fail.notice-band>p,#app>#track>.notice-band>h3{font-size:var(--fs-title)}
#app>.notice-band .note.warn,#app>#track>.notice-band .note.warn{background:transparent;border:0;padding:0;margin:4px 0 0;font-size:var(--fs-body)}
#next-list.form-list .row.notice-row{margin:8px -22px;padding:10px 22px;background:var(--notice-bg);border-top:1px solid var(--notice-line);border-bottom:1px solid var(--notice-line);box-shadow:inset 4px 0 0 var(--red)}
#next-list.form-list .row.notice-row .t .ic{background:rgba(208,117,102,0.243);color:var(--notice-ink)}
.btn.primary.subdued{background:rgba(64,42,24,0.06);border-color:rgba(64,42,24,0.558);color:var(--text);box-shadow:none;transition:none}
@media(max-width:600px){
  #app>section.hero.form-head{padding:16px 14px}#app .form-body>.dq{padding:16px 12px 14px 52px}#app .form-body>.dq::before{left:25px}#app .form-body .dq-n{left:6px;top:14px}
  #app .form-body .mini-row{grid-template-columns:1fr 1fr}#app .form-body .mini-row>.btn.small{height:48px;min-height:48px}#app .form-body .f09-card .chip{min-height:44px}#app .form-body>.layer{padding:12px 12px 12px 52px}
  #next-list.form-list{padding:14px}#next-list.form-list .row.notice-row{margin-inline:-14px;padding-inline:14px}
  #run-strip.tline>.eyebrow,#run-strip.tline>.tline-first,#run-strip.tline>.foot,#run-strip.tline>.tele{margin-left:60px}
  #run-strip.tline .tline-row,#run-strip.tline details.tline-later>#run-preview{padding-left:60px;background-position:49px 0}#run-strip.tline .tline-row.tline-bad{background-position:49px 0,0 0}#run-strip.tline .tline-time{width:40px}#run-strip.tline .tline-row::after{left:46px}
  #app>.notice-band,#app>#track>.notice-band{margin:12px -16px 0;padding:12px 16px}#app>.notice-band .btn,#app>#track>.notice-band .btn{width:100%;min-height:48px}
}
.form-head .btn.link{color:var(--muted)}
/* UX-b 完 */
/* UX-c 資訊類型樣式：③泡泡及回饋卡 */
#quick-input,#fb-card,#recent-list{--you-bg:rgba(64,42,24,0.085);--you-line:rgba(64,42,24,0.27);--you-label:#2c2113}
#fb-card{--fb-rail:rgba(40,29,15,0.85);--fb-grey:#63594a;--fb-mint-bg:rgba(89,165,121,0.068);--fb-mint-line:rgba(71,146,104,0.5);--notice-bg:rgba(208,117,102,0.135);--notice-line:rgba(188,99,84,0.5)}
#quick-input .give-bar{border-width:0;gap:10px}
#quick-input .give-bar>b.b{font-size:calc(var(--fs-sub) - .5px);font-weight:650;letter-spacing:.06em;white-space:nowrap}
#quick-input .give-bar>.give-input{height:40px;border-radius:999px;padding:0 18px;background:var(--you-bg);border-color:var(--you-line);font-size:var(--fs-body)}
#quick-input .give-bar>.btn.small{height:36px;padding:0 14px;border-radius:999px}
#quick-input #give-compact{border-radius:999px;border-color:var(--you-line);color:var(--you-label)}
#quick-input #tell-form{border-color:var(--you-line);background:var(--panel);border-radius:16px}
#quick-input .give-heading h2{color:var(--you-label);font-size:var(--fs-title)}
#quick-input #tell-intro{font-size:calc(var(--fs-sub) - .5px);line-height:1.7;max-width:52em}
#quick-input #quick-text{border-radius:14px 14px 4px 14px;border-color:var(--you-line);background:var(--you-bg);font-size:var(--fs-body);line-height:1.75}
#quick-input .btn.link{color:var(--muted)}
#quick-input .give-receipt{margin-left:auto;max-width:min(680px,92%);padding:12px 16px;background:var(--you-bg);border:1px solid var(--you-line);border-radius:16px 16px 4px 16px;box-shadow:none}
#quick-input .give-receipt b{font-size:calc(var(--fs-sub) - .5px)}
#quick-input .give-receipt b::before{content:"✓ "}
#quick-input .give-receipt>.give-recv-art{flex:none;width:48px;height:48px;object-fit:contain}
#quick-input .give-receipt>#quick-track{height:28px;padding:0 12px;font-size:var(--fs-label);background:transparent;box-shadow:none}
#recent-list li .tt>b{display:block;width:fit-content;max-width:min(640px,100%);padding:8px 14px;background:var(--you-bg);border:1px solid var(--you-line);border-radius:14px 14px 4px 14px}
#fb-card.layer.accent{border-left:1px solid var(--line)}
#fb-card.layer.accent[data-state="awaiting"]{border-left:3px solid var(--amber)}
#fb-card.layer.accent[data-state="failed"]{border-left:4px solid var(--red)}
#fb-card>.fb-first{margin:2px 0 6px;font-size:calc(var(--fs-sub) - .5px);color:var(--muted)}
#fb-card .fb-first-ok{color:var(--mint);font-weight:600}
#fb-card .fb-first-must{color:var(--amber);font-weight:600}
#fb-card .fb-first-bad{color:var(--red);font-weight:600}
#fb-card .fb-first-plain{color:var(--text);font-weight:600}
#fb-card ol.fb-steps .fb-body h4{font-size:var(--fs-body);font-weight:600}
#fb-card ol.fb-steps>li:not(.fb-lit) .fb-body h4{color:var(--muted)}
#fb-card ol.fb-steps>li:not(.fb-lit) .fb-body :is(p,ul,li){font-size:calc(var(--fs-sub) - .5px);color:var(--fb-grey)}
#fb-card ol.fb-steps>li.fb-lit .fb-body h4,#fb-card ol.fb-steps>li.fb-lit .fb-body :is(p,ul,li){color:var(--text)}
#fb-card .fb-ic{width:22px;height:22px;font-size:var(--fs-min)}
#fb-card ol.fb-steps>li:not(.fb-lit) .fb-ic.done{background:transparent;border-color:var(--fb-rail);color:var(--fb-grey)}
#fb-card ol.fb-steps>li.fb-lit .fb-ic.done{border-color:var(--mint);color:var(--mint);background:rgba(89,165,121,0.189)}
#fb-card[data-state="working"] ol.fb-steps>li.fb-lit .fb-ic.now{border-color:var(--mint);color:var(--mint);background:rgba(89,165,121,0.189)}
#fb-card ol.fb-steps>li.fb-recv-said>.fb-body{display:flex;flex-direction:column;align-items:flex-start;gap:4px}
#fb-card ol.fb-steps>li.fb-recv-said>.fb-body>h4{order:9}
#fb-card ol.fb-steps>li.fb-recv>.fb-body>h4{display:flex;align-items:center;margin:2px 0 0;font-size:calc(var(--fs-sub) - .5px);color:var(--mint)}
#fb-card ol.fb-steps>li.fb-recv>.fb-body>h4::before{content:"✓ ";margin-right:.3em}
#fb-card ol.fb-steps>li.fb-recv>.fb-body>h4>.fb-recv-art{order:-1;flex:none;width:56px;height:56px;margin-right:8px;object-fit:contain}
#fb-card ol.fb-steps .fb-body>#fb-said{max-width:min(560px,100%);margin:0;padding:10px 16px;background:var(--you-bg);border:1px solid var(--you-line);border-radius:16px 16px 16px 4px;font-size:var(--fs-body);line-height:1.7;color:var(--text)}
#fb-card #flow-next:is([data-stage="4"],[data-stage="-1"]),#fb-card[data-state="working"] #flow-next{background:var(--fb-mint-bg);border:1px solid var(--fb-mint-line)}
#fb-card #flow-next:is([data-stage="4"],[data-stage="-1"]) .flow-strip li.now{border-color:var(--mint);color:var(--mint);background:rgba(89,165,121,0.162)}
#fb-card[data-state="failed"] #flow-next{background:var(--notice-bg);border:0;border-top:1px solid var(--notice-line);border-bottom:1px solid var(--notice-line);border-left:4px solid var(--red);border-radius:0}
#fb-card #flow-next .flow-strip li{font-size:calc(var(--fs-sub) - .5px)}
#fb-card .fb-body .btn.link{color:var(--muted)}
#fb-card #f03-open{min-height:44px}
@media(min-width:601px){#fb-card #f03-open{min-height:36px;height:auto;padding:0;border-color:transparent;background:none;box-shadow:none;color:var(--muted);font-size:calc(var(--fs-sub) - .5px);text-decoration:underline;text-underline-offset:3px}}
@media(max-width:600px){#quick-input .give-bar>.give-input{height:44px}#quick-input .give-receipt{max-width:100%}#quick-input .give-receipt>#quick-track{min-height:44px}#fb-card ol.fb-steps>li.fb-recv>.fb-body>h4>.fb-recv-art{width:48px;height:48px}}
/* UX-c 完 */
/* 介面 A 款顏色層（試樣 evidence/design-2026-11-22/a-trial/A-顏色層.css 及 A-電腦版-注入程式.js；介面表裁定表「介面 A 款」一列）。
   共用樣式放在各頁樣式之前，所以照試樣以 !important 覆蓋各頁同名規則。底色、卡片、灰字轉暖。
   試樣只驗過公司現況：按鈕式主要鍵轉中性色、「已選」狀態及 .flag 字級只用於公司現況（#ov）及頂部導覽，其他頁（例如確認單的「確認」）照舊突出 */
html,body{background:#f8f2e4!important}
.bg{background:radial-gradient(120% 70% at 20% -10%,rgba(182,136,85,0.074),transparent 60%),radial-gradient(90% 60% at 100% 10%,rgba(192,131,70,0.041),transparent 60%),#f8f2e4!important}
.aurora{opacity:.2!important;filter:saturate(.6) sepia(.35)!important}
.panel,section.panel{box-shadow:0 1px 0 rgba(255,253,247,0) inset,0 0 0 1px rgba(255,253,247,0),0 12px 30px rgba(64,42,24,0.109)!important}
.eyebrow,.crumb-seg,.o-eyebrow,.route{color:#493e2e!important}
.tgrp:before{color:#625950!important}
button.mark{background:#fffdf7!important;border-color:rgba(64,42,24,0.224)!important;color:#302517!important}
span.pen{background:#efe6d3!important}
.banner{color:#50463a!important;border-color:rgba(64,42,24,0.224)!important;background:rgba(64,42,24,0.026)!important}
.desk-nav a.on,#ov a.on{color:#1f1911!important;border-color:rgba(64,42,24,0.362)!important;background:rgba(64,42,24,0.077)!important}
.give-bar{border-color:rgba(64,42,24,0.201)!important;background:linear-gradient(180deg,#fffdf7,#fffdf7)!important;box-shadow:0 1px 0 rgba(255,253,247,0) inset,0 12px 26px rgba(64,42,24,0.102)!important}
.give-bar b.b{color:#2c2113!important}
a.sub,a.a,a.btn.small{color:#352a1b!important}
.flag,.fl{color:#2e2415!important}
#ov .flag{font-size:var(--fs-sub)!important;font-weight:700!important}
span.who.ai{color:#3b2f21!important;border-color:rgba(64,42,24,0.293)!important}
img.rc-av{border-color:rgba(64,42,24,0.293)!important}
#ov button.btn.primary{background:rgba(64,42,24,0.06)!important;border-color:rgba(64,42,24,0.316)!important;color:#2b2216!important;box-shadow:none!important}
#ov button.btn.small{background:rgba(64,42,24,0.043)!important;border-color:rgba(64,42,24,0.293)!important;color:#2e2417!important}
.module.ix,a.bmini{border-color:rgba(64,42,24,0.224)!important}
button.st-stage.active{border-color:rgba(154,122,74,0.5)!important}
button.st-stage.now{background:rgba(173,140,92,0.149)!important;border-color:rgba(154,122,74,0.6)!important}
button.st-stage.scope,#ov button.st-stage.scope.on{background:transparent!important;border-color:rgba(64,42,24,0.293)!important;box-shadow:none!important;outline:none!important}
button.st-stage.scope,button.st-stage.scope *{color:#3a3022!important}
button.st-stage .num,button.st-stage small{color:#352a1b!important}
#ov button.st-stage.now{background:rgba(173,140,92,0.23)!important;border:1.5px solid rgba(154,122,74,0.8)!important}
#ov button.st-stage small{font-size:var(--fs-label)!important}
.cx-warn{color:#8b2f23!important}
a.needn.hot{border-color:rgba(64,42,24,0.224)!important}
.row.needtop{background:linear-gradient(180deg,#fffdf7,#fffdf7)!important;border-color:rgba(199,94,0,0.5)!important;box-shadow:inset 3px 0 0 rgba(196,108,43,0.5)!important}
section.block-card{border-color:rgba(64,42,24,0.155)!important}
#evstream .who{width:auto!important;min-width:0!important;padding:1px 10px!important;border-radius:999px!important;background:rgba(64,42,24,0.051)!important;justify-self:start;display:inline-block!important}
/* ---------- 海報版：共用頁殼（介面表「海報版」一列）。奶油色底、極粗大字、留白；每頁一條自己顏色的色帶。色帶顏色只代表頁，不代表狀態 ---------- */
:root{--w1:14px;--w2:15px;--w3:16px;--w4:19px;--w5:22px;--w6:26px;--bg:#f8f2e4;--panel:#fffdf7;--line:rgba(64,42,24,.17);--text:#241a13;--muted:#695a4c;--amber:#9a5200;--mint:#1b6b4a;--red:#a8321f;--cool:#6f6152;--unknown:#74675a;--ink:#241a13;--ink2:#5d4e41;--key:#f7a823;--mintbg:#2f8a67;--redbg:#b03a25;--soft:rgba(64,42,24,.05);--glass:none;
  --band:#1f5c47;--bandink:#fff6e4;--bandsoft:rgba(255,246,228,.13);--bandline:rgba(255,246,228,.32);--bandink2:#d3e6da;--ico:100% 0}
html[data-page="pending"]{--band:#f3a62b;--bandink:#2b1a06;--bandsoft:rgba(255,253,247,.34);--bandline:rgba(43,26,6,.3);--bandink2:#492f0c;--ico:0 0}
html[data-page="company"]{--band:#8bb164;--bandink:#17230b;--bandsoft:rgba(255,253,247,.34);--bandline:rgba(23,35,11,.3);--bandink2:#17230b;--ico:50% 0}
html[data-page="brain"]{--band:#f2a3ad;--bandink:#3a141b;--bandsoft:rgba(255,253,247,.34);--bandline:rgba(58,20,27,.28);--bandink2:#562931;--ico:0 50%}
html[data-page="path"]{--band:#79b8c4;--bandink:#0c272d;--bandsoft:rgba(255,253,247,.34);--bandline:rgba(12,39,45,.28);--bandink2:#17383f;--ico:50% 50%}
html[data-page="money"]{--band:#f6d365;--bandink:#33260a;--bandsoft:rgba(255,253,247,.4);--bandline:rgba(51,38,10,.26);--bandink2:#504018;--ico:100% 50%}
html[data-page="team"]{--band:#eda07a;--bandink:#33140a;--bandsoft:rgba(255,253,247,.34);--bandline:rgba(51,20,10,.28);--bandink2:#4e2617;--ico:0 100%}
html[data-page="log"]{--band:#b9a3d6;--bandink:#251638;--bandsoft:rgba(255,253,247,.34);--bandline:rgba(37,22,56,.28);--bandink2:#3b2b50;--ico:50% 100%}
html[data-page="system"]{--band:#cdc3b1;--bandink:#2a2419;--bandsoft:rgba(255,253,247,.4);--bandline:rgba(42,36,25,.26);--bandink2:#423c30;--ico:100% 100%}
html{background:var(--bg)!important;color-scheme:light}html,body{overflow-x:clip}body{background:transparent!important}
.bg{background:var(--bg)!important}.bg>*{display:none}
.chunk{font-weight:900;-webkit-text-stroke:.026em currentColor;letter-spacing:.02em;line-height:1.15}
.panel,section.panel,.layer,.hero{box-shadow:none!important;background-color:#fffdf7;background-image:none;border-color:transparent;border-radius:18px}.layer::after,.hero::after,.panel::after{display:none}
/* 內頁：大粗區名、較闊留白、白卡無框（公司現況另有自己的排法） */
body:not([data-tab="overview"]) #app :is(.panel,.layer)>h2,body:not([data-tab="overview"]) #app .panel>:is(.ph,.mny-head,.bhead) h2{font-size:28px;font-weight:900;-webkit-text-stroke:.022em currentColor;letter-spacing:.02em;line-height:1.25}
body:not([data-tab="overview"]) #app>:is(.panel,section.panel,.layer,.hero)+:is(.panel,section.panel,.layer,.hero){margin-top:20px}
/* 紙張成果：奶油底上要有邊界 */
.md-paper,.dp-paper,.dp-sheet{outline:1px solid rgba(64,42,24,.16);outline-offset:-1px}
/* 按鈕：主要一粒琥珀黃，其餘線框 */
.btn{background:transparent;border:1px solid rgba(64,42,24,.34);color:var(--text);border-radius:12px;box-shadow:none}
.btn:hover{background:var(--soft)}
.btn.primary{background:var(--key);border-color:var(--key);color:#241a13;font-weight:700;box-shadow:none;min-height:40px;border-radius:12px}
.btn.primary:hover{background:#ffb93f;border-color:#ffb93f;box-shadow:none}.btn.primary:active{transform:translateY(1px)}
.btn.primary:disabled,.btn.primary[aria-disabled="true"]{background:#e3d9c6;border-color:#e3d9c6;color:#6b5e50}
.btn.primary.subdued{background:transparent;border-color:rgba(64,42,24,.34);color:var(--text)}
:focus-visible{outline-color:#1f5c47}
/* 頁頭：奶油色頂條固定，所在頁用該頁顏色的粗線；下面是色帶 */
.pgband{display:flex;align-items:center;justify-content:space-between;gap:18px;color:var(--bandink);min-width:0}
.pgband>div{min-width:0}.pgband b{display:block;font-size:clamp(40px,4.2vw,60px)}.pgband p{margin:8px 0 0;font-size:19px;font-weight:700;color:var(--bandink2)}.pgband i{flex:none;width:132px;height:132px;margin:-18px 8px -14px 0;background:url(/assets/crew-ws-icons.webp) var(--ico)/300% 300%;transform:rotate(4deg)}
.desk-head{position:relative;isolation:isolate;margin-bottom:34px;padding-bottom:30px}
.desk-head::after{content:"";position:absolute;z-index:-1;inset:0 calc(50% - 50vw) -26px;background:var(--band);clip-path:polygon(0 0,100% 0,100% calc(100% - 46px),0 100%)}
.basis{color:var(--bandink2)}
.mark,button.mark{width:64px;height:58px;border:1px solid var(--line);border-radius:16px;background:#fffdf7;box-shadow:none;color:var(--text);font:800 var(--w4)/1 var(--ui)}.mark.has-logo{background:#fffdf7}
.mark img{max-width:50px;max-height:44px;object-fit:contain}span.pen{background:#f7a823!important;color:#241a13!important;border-color:#fffdf7!important}
.ident h1{font-size:var(--w4);font-weight:800;margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;letter-spacing:.03em;color:var(--text)}.ident>div{min-width:0}
.ident .one{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:var(--w1);line-height:1.35;opacity:1;color:var(--muted)}
.live{font-size:var(--w2);font-weight:600;color:var(--muted);white-space:nowrap}.live [data-live-text]{white-space:nowrap!important;max-width:none!important}.live i{width:11px;height:11px;background:#2f9a6c;box-shadow:none}.live.offline{color:#a8321f}.live.offline i{background:#a8321f}
.tool-right .btn.small{font-size:var(--w2);font-weight:600;height:44px;padding:0 17px;border-radius:999px;background:#fffdf7;border-color:var(--line);color:var(--text)!important}
.tool-right{flex:none}.tool-right .tool-more>summary{list-style:none}.tool-menu{background:#fffdf7;border:1px solid var(--line);box-shadow:0 14px 34px rgba(64,42,24,.2);padding:10px;gap:6px;border-radius:16px}.tool-menu .btn.small{height:42px;border-radius:10px;border-color:transparent}.tool-menu .btn.small:hover{background:var(--soft)}
/* 交給 Zero */
#quick-input .give-bar{position:relative;background:#fffdf7!important;border:0!important;border-radius:999px;box-shadow:none!important;padding:8px 12px 8px 26px;margin-top:0;flex-wrap:nowrap}
#quick-input .give-bar b.b{color:var(--text)!important;font-size:var(--w3);font-weight:800;white-space:nowrap}
#quick-input .give-bar>.give-input{height:46px;min-height:46px;background:transparent;border:0;box-shadow:none;color:var(--text);font-size:var(--w3);padding:0 18px}#quick-input .give-bar>.give-input::placeholder{color:#75685b}
#quick-input .give-bar>.btn.small{height:44px;padding:0 20px;border-radius:999px;font-size:var(--w2);font-weight:600}
#quick-input>:is(.give-form,#tell-form){color:var(--text)}
/* 數字：色帶上平面一行 */
.metrics{display:flex;gap:0;margin:0;border-top:1px solid var(--bandline)}
.metric{flex:1 1 0;min-width:0;padding:14px 24px 4px;border-left:1px solid var(--bandline);color:var(--bandink)}.metric:first-of-type{border-left:0;padding-left:2px}.metric:after{display:none}.metric:hover strong{color:inherit;text-decoration:underline;text-decoration-thickness:2px;text-underline-offset:4px}
.metric label,.metric small{font-size:var(--w2);color:var(--bandink2);max-width:none}.metric strong{font-family:var(--ui);font-weight:900;font-size:32px;color:inherit}.metric .plus{color:inherit;text-shadow:none}
.banner{border-radius:999px;font-size:var(--w1);border:1px solid var(--bandline);background:var(--bandsoft);color:var(--bandink)!important;margin:0;justify-self:start}
.desk-foot{font-size:var(--w1);color:var(--muted)}.desk-foot b{color:var(--muted)}
.notice-band,.desk-sim{color:var(--text)}
@media (min-width:961px){
html{scroll-padding-top:112px;--edge:max(36px,calc((100% - 1704px)/2))}
.desk-head{display:grid;grid-template-columns:minmax(0,1fr);row-gap:20px;padding-top:108px;margin-top:-12px}html .pl-top{top:96px}
.desk-head::before,.dtop>.ident,.desk-head>.toolbar{position:fixed!important;z-index:40}
.desk-head::before{content:"";inset:0 0 auto;height:96px;background:var(--bg)}
.desk-head::after{top:84px}
.dtop{display:contents}.dtop>.ident{left:var(--edge);top:12px;height:76px;gap:12px;width:290px}
.desk-head>.toolbar{left:calc(var(--edge) + 308px);right:var(--edge);top:8px;margin:0;padding:0;border:0;flex-wrap:nowrap;min-height:84px}
.desk-head>#quick-input,.desk-head>[data-give-slot]{order:1}.desk-head>.pgband{order:2}.dtop>.metrics{order:3}.desk-head>.basis{order:4;margin:0}.desk-head>.banner{order:5}.desk-head>.since{order:6}
.ident .eyebrow{position:absolute;white-space:nowrap;clip-path:inset(50%);pointer-events:none}
.tabs.desk-nav{justify-content:space-between;gap:2px;overflow:visible}
.desk-nav .tgrp{padding:0;gap:2px;flex:1 1 auto;justify-content:space-around}.desk-nav .tgrp:before{display:none}
.desk-nav a,.desk-nav .tgrp.ref a{flex-direction:column;justify-content:center;gap:0;height:80px;min-width:68px;padding:2px 6px 6px;font-size:var(--w2);font-weight:500;color:var(--text);border:0;border-radius:0}
.desk-nav a::before{content:"";width:42px;height:42px;flex:none;background:url(/assets/crew-ws-icons.webp) 0 0/300% 300%}
.desk-nav a[data-tab="company"]::before{background-position:50% 0}.desk-nav a[data-tab="overview"]::before{background-position:100% 0}.desk-nav a[data-tab="brain"]::before{background-position:0 50%}.desk-nav a[data-tab="path"]::before{background-position:50% 50%}.desk-nav a[data-tab="money"]::before{background-position:100% 50%}.desk-nav a[data-tab="team"]::before{background-position:0 100%}.desk-nav a[data-tab="log"]::before{background-position:50% 100%}.desk-nav a[data-tab="system"]::before{background-position:100% 100%}
.desk-nav a:hover{background:var(--soft)}.desk-nav a.on,.desk-nav .tgrp.ref a.on{background:none!important;color:var(--text)!important;font-weight:800;box-shadow:none}.desk-nav a.on:after{left:4px;right:4px;bottom:-2px;height:6px;border-radius:3px;background:var(--text);box-shadow:none}.desk-nav a.on::before{background-color:transparent}
.desk-nav .cnt{position:absolute;right:calc(50% - 34px);top:2px;min-width:22px;height:22px;line-height:22px;padding:0 5px;border-radius:11px;background:#f7a823;color:#241a13;font:800 var(--w2)/22px var(--ui);text-align:center}
.desk-nav .divider{height:48px;margin:0 4px;background:var(--line);width:1px}
}
@media (min-width:961px) and (max-width:1320px){.dtop>.ident{width:74px}.desk-head>.toolbar{left:calc(var(--edge) + 88px)}.dtop>.ident>div{display:none}.desk-nav a,.desk-nav .tgrp.ref a{min-width:60px;padding-inline:3px}}
@media (min-width:961px) and (max-width:1180px){.desk-nav a,.desk-nav .tgrp.ref a{min-width:50px;font-size:var(--w1);padding-inline:1px}.desk-nav .divider{margin:0 1px}.tool-right{gap:6px}.tool-right .btn.small{padding:0 11px}.live [data-live-text]{max-width:4.2em!important;white-space:normal!important;line-height:1.2}}
@media (prefers-reduced-motion:no-preference){.desk-nav a::before{transition:transform .18s}.desk-nav a:hover::before{transform:translateY(-2px) rotate(-3deg)}}
/* 窄畫面：頂部奶油色，頁名一行放在色帶 */
@media (max-width:960px){
.desk-head{display:flex;flex-direction:column;gap:12px;margin-bottom:26px;padding-bottom:18px}.desk-head::after{top:0;bottom:-16px;clip-path:polygon(0 0,100% 0,100% calc(100% - 20px),0 100%)}
.desk-head>.toolbar{margin:0;padding:0;border:0}.dtop{display:contents}.dtop>.ident{order:0;margin:-12px calc(50% - 50vw) 4px;padding:12px calc(50vw - 50%) 12px;background:var(--bg)}.desk-head>.toolbar{order:1}.desk-head>.pgband{order:2;margin-top:16px}.desk-head>#quick-input,.desk-head>[data-give-slot]{order:4}.dtop>.metrics{order:3;flex-wrap:wrap}.desk-head>.basis{order:5;margin:0}.desk-head>.banner{order:6}
.pgband b{font-size:34px}.pgband p{font-size:var(--w3);margin-top:2px}.pgband i{width:72px;height:72px;margin:-14px 0 -12px}
.nav-all{border:1px solid var(--line);background:#fffdf7;border-radius:14px;color:var(--text);font-size:var(--w3);font-weight:700;min-height:48px}.nav-all .na-n{color:var(--muted)}.desk-nav.open{background:#fffdf7}.desk-nav.open a.on{color:var(--text);font-weight:800}}
@media (max-width:600px){.metric{padding:10px 12px 2px}.metric strong{font-size:var(--w5)}.mark,button.mark{width:50px;height:46px;font-size:var(--w2);border-radius:13px}.mark img{max-width:38px;max-height:34px}#quick-input .give-bar{padding:7px 10px 7px 16px;flex-wrap:wrap;border-radius:22px}.tool-right .btn.small{padding:0 14px}}
/* 變灰的文字：用實色，不用半透明，淺底上才讀得到 */
.ws .w-paper.hot small{color:#7d2c02}.tline-row,.tline-row *,.arena-tile,.mcard,.n3-name{opacity:1!important}.mcard.cancelled,.n3-name{color:var(--muted)}
/* 遮罩：淺啡半透明，不糊開 */
:is(.backdrop,.help-modal,.pair-modal){background:rgba(52,34,18,.46)!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important}
/* 輸入框：白底、看得見的邊 */
:is(.give-form,#tell-form,#app,.layer) :is(textarea,select,input[type="text"],input[type="date"],input[type="number"],input:not([type])){background-color:#fff;border:1px solid rgba(64,42,24,.5);color:var(--text)}
.shell :is(textarea,input)::placeholder{color:#75685b;opacity:1}
@media (max-width:600px){
#desk-head .ident .eyebrow{position:absolute;white-space:nowrap;clip-path:inset(50%)}#desk-head .ident .one{-webkit-line-clamp:1}
body:not([data-tab="overview"]) .desk-head{gap:10px}body:not([data-tab="overview"]) .desk-head>.toolbar{gap:8px}
body:not([data-tab="overview"]) #quick-input .give-bar{flex-wrap:nowrap;gap:6px;padding:4px 6px 4px 10px;border-radius:999px}body:not([data-tab="overview"]) #quick-input .give-bar>b.b{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}body:not([data-tab="overview"]) #quick-input .give-bar>.give-input{flex:1 1 0;min-width:0;padding:0 8px;font-size:var(--w2);text-overflow:ellipsis}body:not([data-tab="overview"]) #quick-input .give-bar>button.btn.small{flex:none;padding:0 12px}
}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}}
`;
  // 共用樣式放喺最前，頁面自己嘅樣式（包括手機版調整）喺後面可以覆蓋
  var style = document.createElement('style');
  style.setAttribute('data-desk', '');
  style.textContent = CSS;
  document.head.insertBefore(style, document.head.firstChild);
  var REDUCED = g.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  function el(tag, attrs) {
    var e = document.createElement(tag);
    for (var k in attrs || {}) {
      var v = attrs[k];
      if (v == null || v === false) continue;
      if (k.slice(0, 2) === 'on' && typeof v === 'function') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k === 'cls' ? 'class' : k, v === true ? '' : v);
    }
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c == null || c === false) continue;
      [].concat(c).forEach(function (x) { if (x != null && x !== false) e.append(x.nodeType ? x : document.createTextNode(String(x))); });
    }
    return e;
  }

  try { var marks = localStorage.getItem('cz-marks'); document.documentElement.setAttribute('data-marks', marks === 'emoji' ? 'emoji' : 'icon'); } catch (e) { document.documentElement.setAttribute('data-marks', 'icon'); }
  function note(type, content, attrs) {
    var labels = { warn: U.noteWarn, tip: U.noteTip, error: U.noteError, done: U.noteDone }, emoji = { warn: '⚠️', tip: '💡', error: '❌', done: '✅' };
    var paths = { warn: '<path d="M8 1.5 15 14H1L8 1.5Z"/><path d="M8 5v4M8 11.5v.1"/>', tip: '<circle cx="8" cy="8" r="6.5"/><path d="M8 7v4M8 4.5v.1"/>', error: '<circle cx="8" cy="8" r="6.5"/><path d="m5.5 5.5 5 5m0-5-5 5"/>', done: '<circle cx="8" cy="8" r="6.5"/><path d="m4.5 8 2.3 2.3 4.7-4.7"/>' };
    var mark = el('span', { cls: 'note-mark', 'aria-hidden': 'true' }), icon = el('span', { cls: 'note-icon' });
    icon.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' + paths[type] + '</svg>';
    mark.append(icon, el('span', { cls: 'note-emoji' }, emoji[type]));
    var a = {}; for (var k in attrs || {}) a[k] = attrs[k]; a.cls = 'note ' + type + (a.cls ? ' ' + a.cls : ''); if (type === 'error') a.role = 'alert';
    var body = el('div', null, el('b', null, labels[type] + '：'));
    // 行內內容之間換行；前後任一項是區塊元素（清單、段落等）時不加，免得多出空行（已批「可能重複入帳」原型）
    var isBlock = function (x) { return !!(x && x.nodeType === 1 && /^(UL|OL|DIV|P|TABLE|DL)$/.test(x.tagName)); };
    var items = Array.isArray(content) ? content : [content];
    items.forEach(function (c, i) { if (i && !isBlock(items[i - 1]) && !isBlock(c)) body.append(document.createElement('br')); if (c != null && c !== false) body.append(c); });
    return el('div', a, mark, body);
  }
  function clip(x, n) { x = String(x || ''); return x.length > n ? x.slice(0, n - 1) + '…' : x; }
  var WD = ['日', '一', '二', '三', '四', '五', '六'];

  /* ---------- 十頁三組（已批第 1 項；J1 單元 19：「真實進展」併入紀錄頁「輸入清單」，舊網址由伺服器轉去） ---------- */
  // R-1 ⑤（2026-12-03）：延伸功能第一版收起（需求 K、F11），導覽十頁改九頁；HREF.ext 留着，舊網址由伺服器轉回公司現況。撤回：把 'ext' 加回 navRun
  var GROUPS = [['navDo', ['pending', 'company']], ['navRun', ['overview', 'brain', 'path', 'money']], ['navRef', ['team', 'log', 'system'], 'ref']];
  // inputs＝紀錄頁輸入清單（頁頭「交給 Zero 的事」數字、各頁「全部記錄」連去這裏）；導覽「紀錄」亦先打開它
  var HREF = N.pageHref;   // 各頁網址只在 names.js 定義（30 秒看懂園區地圖亦讀同一份）
  // 頁頭眉題：CrewZero · 分組名 · 頁名
  function groupName(t) { for (var i = 0; i < GROUPS.length; i++) if (GROUPS[i][1].indexOf(t) >= 0) return D[GROUPS[i][0]]; return ''; }
  function tabName(t) { return t === 'pending' || t === 'company' ? U[t] : t === 'money' ? N.ui.mnyTab : t === 'ext' ? N.ui.extTab : D[t]; }
  // Founder Desk 畫面（ask.html／proofread.html）屬邊個分頁：答題、交要求、交資料、設定、決定紀錄、練習、辯論
  var PAGE = { pending: ['pending'], request: ['pending', U.fbCrumb], company: ['company'], intake: ['company', U.intake], log: ['log', D.logDecisions], setup: ['system', U.setup], practice: ['brain', U.practice], debate: ['brain', U.debate] };

  /* ---------- 狀態：暫停動效、特效開關（同一部電腦記住） ---------- */
  var ST = { paused: !!REDUCED, fx: true, conn: 'live', readAt: Date.now(), data: null, work: null, provider: false, pending: null, title: null, cbs: { pause: [], fx: [], refresh: [] } };
  try { if (localStorage.getItem('sos-dash-paused') === '1') ST.paused = true; if (localStorage.getItem('sos-fx') === '0') ST.fx = false; } catch (e) { }
  function bodyFlags() { if (document.body) { document.body.classList.toggle('paused', !!ST.paused); document.body.classList.toggle('fx-off', !ST.fx); } }

  /* ---------- 數字滾動（每位一條 0–9 直條，由右至左每位延遲 60ms；首次由 0 滾入；同一分頁階段記住上次值，轉分頁唔會重新滾） ---------- */
  var ODO = {};
  try { ODO = JSON.parse(sessionStorage.getItem('sos-odo') || '{}') || {}; } catch (e) { ODO = {}; }
  function odo(key, value) {
    var s = String(value), prev = ODO[key], first = prev === undefined, chars = Array.from(s), pchars = Array.from(prev == null ? '' : prev);
    var box = el('span', { cls: 'odobox', role: 'img', 'aria-label': s, 'data-odo': key });
    chars.forEach(function (ch, j) {
      if (!/\d/.test(ch)) { box.append(el('span', { cls: 'odoc' }, ch)); return; }
      var o = el('span', { cls: 'odo', 'aria-hidden': 'true' }), strip = el('span', { cls: 'strip' });
      for (var d = 0; d < 10; d++) strip.append(el('i', null, String(d)));
      var still = ST.paused || REDUCED, to = Number(ch), from = still ? to : first ? 0 : (/\d/.test(pchars[j] || '') ? Number(pchars[j]) : 0);
      strip.style.transition = 'none'; strip.style.transform = 'translateY(-' + from * 1.15 + 'em)'; o.append(strip); box.append(o);
      if (from !== to) requestAnimationFrame(function () { requestAnimationFrame(function () { strip.style.transition = ''; strip.style.transitionDelay = (chars.length - 1 - j) * 60 + 'ms'; strip.style.transform = 'translateY(-' + to * 1.15 + 'em)'; }); });
    });
    ODO[key] = s;
    try { sessionStorage.setItem('sos-odo', JSON.stringify(ODO)); } catch (e) { }
    return box;
  }
  // 就地更新一個指標：值冇變就唔郁；變咗先滾動，再播底線（同本季目標增加時「+1」上浮）
  function setOdo(key, value) {
    var box = document.querySelector('[data-odo="' + key + '"]'); if (!box) return;
    var s = String(value), prev = ODO[key];
    if (prev === s) return;
    var up = /^\d+/.test(s) && /^\d+/.test(prev || '') && parseInt(s, 10) > parseInt(prev, 10);
    box.replaceWith(odo(key, s));
    var m = document.querySelector('[data-odo="' + key + '"]'); m = m && m.closest('.metric');
    if (m && !ST.paused && !REDUCED) { m.classList.remove('bump'); void m.offsetWidth; m.classList.add('bump'); setTimeout(function () { m.classList.remove('bump'); }, 600); if (key === 'done' && up) { m.classList.remove('plus-on'); void m.offsetWidth; m.classList.add('plus-on'); setTimeout(function () { m.classList.remove('plus-on'); }, 1300); } }
  }

  /* ---------- 頁頭：標誌、公司名、一句話、三個業務指標 ---------- */
  function qText(q) { return q && q.total ? q.done + '／' + q.total : '—'; }
  function pendingMetric(mt) { return ST.pendingCount != null ? ST.pendingCount : mt && mt.pending || 0; }
  function inSmall(mt) { return D.unprocessed + (mt.nextInterview ? ' · ' + D.mNextInterview + ' 週' + WD[new Date(mt.nextInterview.slice(0, 10) + 'T00:00:00').getDay()] : '') + (mt.repliesWaiting ? ' · ' + D.repliesWaiting.replace('{k}', mt.repliesWaiting) : ''); }
  function metricsNav(mt) {
    mt = mt || {}; var q = mt.quarter || {};
    return el('nav', { cls: 'metrics', 'aria-label': D.metricsL },
      el('a', { cls: 'metric', href: HREF.path, 'data-metric': 'quarter' }, el('label', null, D.mQuarter), el('strong', null, odo('done', qText(q))), el('small', { 'data-m': 'quarterText' }, q.text ? clip(q.text, 26) : D.noQuarter), el('span', { cls: 'plus', 'aria-hidden': 'true' }, '+1')),
      el('a', { cls: 'metric', href: HREF.pending, 'data-metric': 'pending' }, el('label', null, D.mPending), el('strong', null, odo('pending', String(pendingMetric(mt)))), el('small', { 'data-m': 'pendingText' }, pendingMetric(mt) ? U.pending : D.noPendingShort)),
      el('a', { cls: 'metric', href: HREF.inputs, 'data-metric': 'inputs' }, el('label', null, D.mInputs), el('strong', null, odo('inbox', String(mt.inbox || 0))), el('small', { 'data-m': 'inputsText' }, inSmall(mt))));
  }
  function tabLink(t, cur, counts) {
    var n = counts[t] || 0, on = t === cur;
    // data-q：每頁一句問題，只在手機「全部頁面」展開時以樣式顯示（不入頁名文字）
    return el('a', { href: HREF[t], cls: on ? 'on' : null, 'aria-current': on ? 'page' : null, 'data-tab': t, 'data-q': D['navQ_' + t] || null }, tabName(t),
      n ? el('span', { cls: 'cnt' + (t === 'pending' ? ' desk-count' : ''), 'data-cnt': t, title: t === 'brain' ? D.bs_waiting : null }, String(n)) : null);
  }
  function navCount() { return GROUPS.reduce(function (s, gp) { return s + gp[1].length; }, 0); }
  // 窄畫面（≤960px，十頁放不下一行）：分頁列收成「全部頁面」按鈕；同一組連結，徽章照舊就地更新；展開狀態保存在 ST，重畫頁頭時保持
  function nav(cur, counts) {
    var parts = [], box;
    var btn = el('button', { type: 'button', cls: 'nav-all', 'aria-expanded': ST.navOpen ? 'true' : 'false', 'aria-controls': 'desk-tabs', onclick: function () {
      ST.navOpen = !ST.navOpen; box.classList.toggle('open', ST.navOpen); btn.setAttribute('aria-expanded', ST.navOpen ? 'true' : 'false');
    } }, el('span', { cls: 'na-cur' }, tabName(cur)), el('span', { cls: 'na-n' }, D.navAll.replace('{n}', navCount())));
    GROUPS.forEach(function (gp, i) {
      if (i) parts.push(el('span', { cls: 'divider', 'aria-hidden': 'true' }));
      parts.push(el('div', { cls: 'tgrp' + (gp[2] ? ' ' + gp[2] : ''), role: 'group', 'data-name': D[gp[0]], 'aria-label': D[gp[0]], 'data-grp': gp[0] }, gp[1].map(function (t) { return tabLink(t, cur, counts || {}); })));
    });
    box = el('nav', { cls: 'tabs desk-nav' + (ST.navOpen ? ' open' : ''), id: 'desk-tabs', 'aria-label': D.shell }, btn, parts);
    return box;
  }
  function liveBadge() {
    var bad = ST.conn !== 'live', w = ST.work || {}, busy = !bad && !!(w.running || w.queued > 0);
    if (busy && g.requestAnimationFrame) g.requestAnimationFrame(refreshZeroFloat);
    return el('span', { cls: 'live' + (bad ? ' offline' : '') + (busy ? ' busy' : ''), id: 'conn', role: 'status', 'aria-live': 'off' }, el('i'), el('span', { 'data-live-text': '1' }, ST.conn === 'live' ? workText() : ST.conn === 'rejected' ? D.rejected : D.offline));
  }
  function firstDay(company, sample, sim) { return !company.confirmed && !sample && !sim; }
  function firstSteps(company) {
    var ready = !!company.ready;
    return el('nav', { cls: 'first-steps', id: 'first-steps', 'aria-label': U.firstSteps },
      el('a', { href: '/#/intake', cls: ready ? 'done' : null, 'aria-current': ready ? null : 'step' }, U.firstTell),
      el('span', { 'aria-hidden': 'true' }, '→'),
      ready ? el('a', { href: '/proofread.html', 'aria-current': 'step' }, U.firstReview) : el('span', null, U.firstReview),
      el('span', { 'aria-hidden': 'true' }, '→'), el('span', null, U.firstStart));
  }
  function openFolder() { setupPost({ action: 'openFolder' }).then(function (j) { toast(j.opened ? U.openFolderDone : U.openFolderNoWin); }, function (e) { toast(why(e)); }); }
  function toolbar(cur, counts, first, company) {
    return el('div', { cls: 'toolbar' }, first ? firstSteps(company) : nav(cur, counts),
      el('div', { cls: 'tool-right' }, liveBadge(),
        el('button', { type: 'button', cls: 'btn small', id: 'open-help', onclick: function () { helpDialog(cur); } }, U.helpOpen),
        toolMore(first, cur)));
  }
  // 輔助工具收入「更多」，頁頭只留主線入口同求助；重畫頁頭時保持開關狀態
  function toolMore(first, cur) {
    var box = el('details', { cls: 'tool-more', id: 'tool-more' }, el('summary', { cls: 'btn small' }, U.toolMore),
      el('div', { cls: 'tool-menu' },
        // 介面 A 款第二次：手機公司現況的「需要幫助」放在「更多」第一項（其他畫面不顯示，見 dashboard.html 手機樣式）
        el('button', { type: 'button', cls: 'btn small help-m', id: 'open-help-m', onclick: function () { helpDialog(cur); } }, U.helpOpen),
        first ? el('a', { cls: 'btn small', href: HREF.system }, D.system) : null,
        el('a', { cls: 'btn small', href: '/welcome' }, U.welcomeLink),
        el('button', { type: 'button', cls: 'btn small', id: 'open-feedback', onclick: feedbackDialog }, N.feedback.open),
        el('a', { cls: 'btn small', id: 'open-support', href: N.feedback.support, target: '_blank', rel: 'noopener noreferrer' }, N.feedback.supportText),
        el('button', { type: 'button', cls: 'btn small', id: 'open-folder', onclick: openFolder }, D.recOpenFolder),
        el('button', { type: 'button', cls: 'btn small phone-open', id: 'open-phone', onclick: phoneDialog }, U.phoneOpen),
        el('button', { type: 'button', cls: 'btn small', id: 'refresh-now', title: D.refreshNow, onclick: refreshNow }, D.refreshNow),
        el('button', { type: 'button', cls: 'btn small', id: 'fx', 'aria-pressed': ST.fx ? 'true' : 'false', onclick: toggleFx }, ST.fx ? D.fxOn : D.fxOff),
        el('button', { type: 'button', cls: 'btn small', id: 'pause', 'aria-pressed': ST.paused ? 'true' : 'false', onclick: togglePause }, ST.paused ? D.resume : D.pause)));
    box.open = !!ST.moreOpen;
    box.addEventListener('toggle', function () { ST.moreOpen = box.open; });
    return box;
  }
  document.addEventListener('click', function (e) {
    var box = document.getElementById('tool-more');
    if (box && box.open && !box.contains(e.target)) box.open = false;
  });
  function feedbackUsage(st) {
    var f = N.feedback, co = st.company || {}, hosts = f.tools;
    var stage = st.sample || st.sim ? f.stages[3] : co.confirmed ? f.stages[2] : (st.intake || co.ready) ? f.stages[1] : f.stages[0];
    var version = String(st.version || '').replace(/^proofread-chain-/, '');
    if (!/^[0-9]+(?:\.[0-9]+){1,3}(?:[-+][A-Za-z0-9.-]+)?$/.test(version)) version = f.unset;
    var host = st.ai && st.ai.ready && st.cert && hosts[st.cert.host] || f.unset;
    return f.stageLabel + '：' + stage + '；' + f.versionLabel + '：' + version + '；' + f.toolLabel + '：' + host;
  }
  function feedbackDialog() {
    var f = N.feedback, opener = document.activeElement, rating = '', status = null, shown = document.getElementById('feedback-modal');
    if (shown) shown.remove();
    var modal = el('div', { cls: 'pair-modal help-modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'feedback-title', id: 'feedback-modal' });
    var card = el('section', { cls: 'layer' });
    var close = function () { modal.remove(); if (opener && opener.isConnected) opener.focus(); };
    var buttons = f.ratings.map(function (r) { return el('button', { type: 'button', cls: 'btn small', 'aria-pressed': 'false', onclick: function () { rating = rating === r ? '' : r; buttons.forEach(function (b, i) { b.setAttribute('aria-pressed', f.ratings[i] === rating ? 'true' : 'false'); }); updateFeedback(); } }, r); });
    var message = el('textarea', { id: 'feedback-text', maxlength: '300', rows: '3' });
    var quote = el('input', { id: 'feedback-quote', type: 'checkbox' });
    var preview = el('ul', { id: 'feedback-preview', 'aria-live': 'polite' });
    var note = el('p', { id: 'feedback-required', cls: 'small muted' });
    // J8（需求 L08、W1-19）：以表單內容（POST）在新分頁送出，意見原文及使用情況不出現在網址或瀏覽紀錄；不收電郵
    var submit = el('button', { id: 'feedback-send', type: 'submit', cls: 'btn primary', disabled: 'disabled' }, f.send), data = el('span', { hidden: 'hidden' });
    // 送出前先開具名分頁：開不到（瀏覽器擋了新分頁）即寫明未送出，不送；開到即切斷該分頁回到本頁的 opener 再送入（伺服器回應已帶 Referrer-Policy: no-referrer）
    var form = el('form', { id: 'feedback-form', method: 'post', action: f.response, target: '_blank', 'accept-charset': 'UTF-8' }, data, submit);
    function updateFeedback() {
      var fields = f.fields, rows = [], text = message.value.trim();
      data.replaceChildren();
      function add(key, label, value) { data.append(el('input', { type: 'hidden', name: key, value: value })); rows.push(el('li', null, label + '：' + value)); }
      if (rating) add(fields.rating, f.question, rating);
      if (text) { add(fields.text, f.text, text); add(fields.quote, f.quote, quote.checked ? f.quoteYes : f.quoteNo); }
      if (status) add(fields.usage, f.usage, feedbackUsage(status));
      data.append(el('input', { type: 'hidden', name: 'submit', value: 'Submit' }));
      preview.replaceChildren.apply(preview, rows);
      var enabled = !!status && !!(rating || text);
      note.textContent = rating || text ? '' : f.required;
      submit.disabled = !enabled;
    }
    [message, quote].forEach(function (x) { x.addEventListener('input', updateFeedback); x.addEventListener('change', updateFeedback); });
    form.addEventListener('submit', function (e) {
      if (submit.disabled) { e.preventDefault(); return; }
      var name = 'crewzero-feedback-' + Date.now(), tab = null;
      try { tab = window.open('', name); } catch (x) { tab = null; }
      if (!tab) { e.preventDefault(); note.textContent = f.blocked; return; }
      try { tab.opener = null; } catch (x) { }
      form.target = name;
      setTimeout(function () { card.replaceChildren(el('p', null, f.sent), el('button', { type: 'button', cls: 'btn', onclick: close }, f.close)); card.querySelector('button').focus(); }, 0); });
    card.append(el('h2', { id: 'feedback-title' }, f.open), el('p', null, f.question), el('div', { cls: 'pair-actions' }, buttons), el('p', null, el('label', { for: 'feedback-text' }, f.text)), message,
      el('p', null, el('label', null, quote, ' ', f.quote)),
      el('h3', null, f.preview), preview, note, el('div', { cls: 'pair-actions' }, form, el('button', { type: 'button', cls: 'btn', onclick: close }, f.close)));
    modal.append(card); modal.addEventListener('click', function (e) { if (e.target === modal) close(); }); modal.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
    document.body.append(modal); buttons[0].focus(); updateFeedback();
    send('/api/status', { cache: 'no-store' }).then(function (s) { status = s; updateFeedback(); });
  }
  function feedbackPrompt(st, asks) {
    var f = N.feedback, c = st.company || {}, prompts = f.prompts;
    if (st.sample || st.sim || !c.confirmed || !(c.firstConfirmedAt || c.confirmedAt) || (asks.packs || []).some(function (p) { return p.open && p.urgent; }) || (asks.todo || []).some(function (t) { return t.effect === 'now' || t.conflict; })) return null;
    var age = Date.now() - Date.parse(c.firstConfirmedAt || c.confirmedAt), picked = null;
    if (!Number.isFinite(age) || age < 0) return null;
    try {
      localStorage.setItem('crewzero-feedback-probe', '1');
      if (localStorage.getItem('crewzero-feedback-probe') !== '1') return null;
      localStorage.removeItem('crewzero-feedback-probe');
      var eligible = prompts.filter(function (p) { return p.key === 'firstFlag' ? !!c.firstFlagSeen : age >= p.days * 86400000; });
      eligible.forEach(function (p) { if (!localStorage.getItem('crewzero-feedback-' + p.key)) picked = p; });
      if (!picked) return null;
      eligible.forEach(function (p) { if (p !== picked) localStorage.setItem('crewzero-feedback-' + p.key, '1'); });
    } catch (e) { return null; }
    var card = el('section', { cls: 'layer', id: 'feedback-prompt', 'data-prompt': picked.key }, el('p', null, picked.text));
    function done(open) { try { localStorage.setItem('crewzero-feedback-' + picked.key, '1'); } catch (e) { } card.remove(); if (open) feedbackDialog(); }
    card.append(el('div', { cls: 'pair-actions' }, el('button', { type: 'button', cls: 'btn small', onclick: function () { done(true); } }, f.open), el('button', { type: 'button', cls: 'btn small', onclick: function () { done(false); } }, f.dismiss)));
    return card;
  }
  // 「需要幫助」第一段：生意大腦內頁讀首次介紹同一組字句（需求 P09），其餘頁照舊 help_<頁>
  function helpAbout(page) { var m = /^\/dashboard\/brain\/([a-z]+)$/.exec(location.pathname), id = m && m[1]; return id && U['intro_' + id + '_value'] ? U['intro_' + id + '_value'] + ' ' + (U['intro_' + id + '_auto'] || '') : (U['help_' + page] || U.help_pending); }
  function helpDialog(page) {
    var opener = document.getElementById('open-help');
    var modal = el('div', { cls: 'pair-modal help-modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'help-title', id: 'help-modal' });
    var close = function () { modal.remove(); if (opener) opener.focus(); };
    var about = el('div', { cls: 'help-part' }, el('h3', { class: 'layer-title' }, U.helpAbout), el('p', { id: 'help-about' }, helpAbout(page)), el('a', { cls: 'btn link', href: '/welcome' }, U.welcomeLink));
    var next = el('div', { cls: 'help-part', id: 'help-next' }, el('h3', { class: 'layer-title' }, U.helpNext));
    var note = el('p', { cls: 'small help-note', id: 'help-note', 'aria-live': 'polite' });
    var input = el('textarea', { id: 'help-text', rows: '4', maxlength: '2000', placeholder: U.helpText, 'aria-label': U.helpAskAI });
    var submit = el('button', { type: 'button', cls: 'btn primary', id: 'help-send', onclick: submitHelp }, U.helpSend);
    function showSent(status, id) {
      input.value = '';
      submit.disabled = false;
      if (status && status.ai && status.ai.ready === false) {
        note.replaceChildren(U.helpSentNoAI, ' ', el('a', { href: '/#/setup' }, U.helpSetup));
      } else if (id) watchHelp(id, note);
      else note.textContent = U.helpSent;
    }
    function submitHelp() {
      var text = input.value.trim();
      if (!text) { note.textContent = U.helpTextRequired; input.focus(); return; }
      submit.disabled = true; note.textContent = U.sending;
      send('/api/intake', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'note', type: 'help', text: text, context: { page: page } }) })
        .then(function (result) { return send('/api/status', { cache: 'no-store' }).catch(function () { return null; }).then(function (status) { return { status: status, id: result.id }; }); })
        .then(function (result) { showSent(result.status, result.id); }, function (e) { submit.disabled = false; note.textContent = why(e); });
    }
    // 輸入欄平時收起：先講要做的一件事，真係卡住先寫
    var askBox = el('div', { cls: 'help-part', id: 'help-ask-box' }, el('h3', { class: 'layer-title' }, U.helpAskAI), input, note, el('div', { cls: 'pair-actions' }, submit));
    askBox.hidden = true;
    var askOpen = el('button', { type: 'button', cls: 'btn link', id: 'help-ask', onclick: function () { askBox.hidden = false; askOpen.hidden = true; input.focus(); } }, U.helpAskOpen);
    var credit = el('p', { cls: 'small muted help-credit', id: 'help-credit' }, U.helpCredit, ' ', U.helpSupportLine, el('a', { href: N.feedback.support, target: '_blank', rel: 'noopener noreferrer' }, N.feedback.supportText));
    modal.append(el('section', { cls: 'layer' }, el('h2', { id: 'help-title' }, U.helpTitle), next, about, askOpen, askBox,
      el('div', { cls: 'pair-actions' }, el('button', { type: 'button', cls: 'btn', onclick: close }, D.close || '關閉')), credit));
    modal.addEventListener('click', function (e) { if (e.target === modal) close(); });
    modal.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
    document.body.append(modal); askOpen.focus();
    send('/api/home', { cache: 'no-store' }).then(function (home) {
      var card = home && home.card, action = home && home.nextAction;
      if (action && action.text && !action.missing && !action.cancelledAt) {
        next.append(el('p', null, action.text));
        next.append(el('a', { cls: 'btn primary', href: '/' }, U.helpViewHome));
        return;
      }
      if (!card) { next.append(el('p', null, U.helpNoStep)); return; }
      next.append(el('p', null, card.today || U.helpNoStep));
      if (card.href) next.append(el('a', { cls: 'btn primary', href: String(card.href).startsWith('#') ? '/' + card.href : card.href }, card.button || U.next));
    }, function () { next.hidden = true; });
  }
  /* ---------- 公司標誌：頁頭標誌係一個掣，按咗可以上載或者移除（伺服器 /api/logo；冇標誌就顯示公司名首兩個字） ---------- */
  function markText(c) { return c.initials || String(c.name || 'CZ').slice(0, 2); }
  function markInner(m, c) {
    m.classList.toggle('has-logo', !!c.logo); m.setAttribute('data-logo', String(c.logo || 0));
    var img = c.logo ? el('img', { src: '/company-logo?v=' + c.logo, alt: '' }) : null;
    if (img) img.addEventListener('error', function () { m.classList.remove('has-logo'); img.replaceWith(markText(c)); });
    m.replaceChildren(img || markText(c));
    return m;
  }
  function markBtn(c) {
    var m = el('button', { type: 'button', cls: 'mark', id: 'co-mark', title: U.logoChange, 'aria-label': U.logoChange, onclick: function () { logoDialog(); } });
    markInner(m, c); m.append(el('span', { cls: 'pen', 'aria-hidden': 'true' }));
    return m;
  }
  // 每次讀回：標誌換咗（例如喺手機換）就就地更新
  function syncMark(c) {
    var m = document.getElementById('co-mark'); if (!m || !c) return;
    if (m.getAttribute('data-logo') === String(c.logo || 0) && (c.logo || m.firstChild.textContent === markText(c))) return;
    var pen = m.querySelector('.pen'); markInner(m, c); if (pen) m.append(pen);
  }
  function logoDialog() {
    var c = (ST.data || {}).company || ST.company || {};
    var modal = el('div', { cls: 'pair-modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'logo-title', id: 'logo-modal' });
    var close = function () { modal.remove(); var m = document.getElementById('co-mark'); if (m) m.focus(); };
    var prev = markInner(el('div', { cls: 'mark logo-prev', 'aria-hidden': 'true' }), c);
    var note = el('p', { cls: 'small muted', id: 'logo-note' }, c.logo ? '' : U.logoNone);
    var input = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', cls: 'logo-in', id: 'logo-file', tabindex: '-1', 'aria-hidden': 'true' });
    var pick = el('button', { type: 'button', cls: 'btn primary', id: 'logo-pick', onclick: function () { input.click(); } }, U.logoPick);
    var rm = c.logo ? el('button', { type: 'button', cls: 'btn', id: 'logo-remove', onclick: function () { send({ action: 'remove' }, U.logoRemoved); } }, U.logoRemove) : null;
    function busy(on) { pick.disabled = on; if (rm) rm.disabled = on; if (on) note.textContent = U.logoSaving; }
    function send(body, done) {
      busy(true);
      fetch('/api/logo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw apiError(r, j); return j; }); })
        .then(function (j) {
          var co = (ST.data || {}).company || ST.company; if (co) co.logo = j.logo || 0;
          syncMark({ name: c.name, initials: c.initials, logo: j.logo || 0 });
          close(); toast(done);
        }, function (e) { busy(false); note.textContent = e && e.status ? why(e) : U.logoFailed; });
    }
    input.addEventListener('change', function () {
      var f = input.files && input.files[0]; input.value = '';
      if (!f) return;
      if (['image/png', 'image/jpeg', 'image/webp'].indexOf(f.type) < 0) { note.textContent = U.logoBad; return; }
      if (f.size > 30 * 1024 * 1024) { note.textContent = U.logoHuge; return; }
      // 自動縮放：長邊最多 512 像素（細圖唔放大），保留比例同透明底；先出 PNG，太大就改 WebP（伺服器只收 1MB 以內）
      busy(true);
      var url = URL.createObjectURL(f), im = new Image();
      im.onload = function () {
        URL.revokeObjectURL(url);
        var k = Math.min(1, 512 / Math.max(im.naturalWidth, im.naturalHeight)), cv = document.createElement('canvas');
        cv.width = Math.max(1, Math.round(im.naturalWidth * k)); cv.height = Math.max(1, Math.round(im.naturalHeight * k));
        var cx = cv.getContext('2d'); cx.imageSmoothingQuality = 'high'; cx.drawImage(im, 0, 0, cv.width, cv.height);
        var data = cv.toDataURL('image/png');
        if (data.length * 0.75 > 900 * 1024) data = cv.toDataURL('image/webp', 0.9);
        send({ action: 'set', data: data.split(',')[1] || '' }, U.logoDone);
      };
      im.onerror = function () { URL.revokeObjectURL(url); busy(false); note.textContent = U.logoUnread; };
      im.src = url;
    });
    modal.addEventListener('click', function (e) { if (e.target === modal) close(); });
    modal.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
    modal.append(el('section', { cls: 'layer' }, el('span', { cls: 'eyebrow' }, U.brand), el('h2', { id: 'logo-title' }, U.logoTitle),
      prev, el('p', null, U.logoHint), note, input,
      el('div', { cls: 'pair-actions' }, pick, rm, el('button', { type: 'button', cls: 'btn', onclick: close }, D.close || '關閉'))));
    document.body.append(modal); pick.focus();
  }
  function toast(t) { var e = document.getElementById('toast'); if (!e) return; e.textContent = t; e.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { e.hidden = true; }, 4000); }
  /* ---------- 出錯提示（三頁共用）：畫面永遠唔顯示 e.message、英文代號或者錯誤原文 ----------
     send(url, opts)：fetch 加 JSON；連唔到 → 錯誤帶 net；伺服器拒絕 → 錯誤帶 code（英文代號，只供程式分辨）、said（伺服器嘅中文原因）、status。
     e.message 只放代號，方便頁面照舊比較（例如 'busy'、'pack-not-here'）；顯示一律用 why(e)。 */
  var ERR_KEY = { invalid: 'err_invalid', busy: 'err_busy', local: 'err_local', 'not found': 'err_notFound', 'pack-not-here': 'err_notFound', ai: 'err_ai',
    'too-large': 'err_tooLarge', large: 'err_tooLarge', 'bad-body': 'err_badBody', cut: 'err_cut', server: 'err_server', origin: 'err_origin', host: 'err_origin', method: 'err_server', type: 'err_badBody', open: 'err_open' };
  function netError() { var e = new Error('net'); e.net = true; return e; }
  function apiError(r, j) {
    var code = j && typeof j.error === 'string' ? j.error : '';
    var e = new Error(code || String(r.status)); e.code = code; e.status = r.status;
    if (j && typeof j.field === 'string') e.field = j.field;   // 哪一欄出錯（例如 aboutActorIds：揀的聯絡人不能用）
    // 伺服器嘅中文原因：只收有中文、冇英文字母開頭嘅句（防止日後有人將錯誤原文放入 message）
    if (j && typeof j.message === 'string' && /[一-鿿]/.test(j.message) && !/^[A-Za-z]/.test(j.message)) e.said = j.message;
    return e;
  }
  function send(url, opts) {
    return fetch(url, opts).catch(function () { throw netError(); })
      .then(function (r) { return r.json().catch(function () { return null; }).then(function (j) { if (!r.ok || !j || j.ok === false) throw apiError(r, j); return j; }); });
  }
  function why(e) {
    if (!e) return U.errGeneric;
    if (e.said) return e.said;
    if (e.net) return U.errNet;
    var k = ERR_KEY[e.code] || (e.status === 404 ? 'err_notFound' : e.status === 413 ? 'err_tooLarge' : '');
    return (k && U[k]) || U.errGeneric;
  }
  function elapsed(iso) {
    var at = Date.parse(String(iso || '')), sec = isNaN(at) ? 0 : Math.max(0, Math.floor((Date.now() - at) / 1000));
    return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
  }
  function elapsedSeconds(iso) { var at = Date.parse(String(iso || '')); return Math.max(0, isNaN(at) ? 0 : Math.floor((Date.now() - at) / 1000)) + ' 秒'; }
  var WAIT_SECONDS = { who: 30, model: 60, canvas: 30, intake: 180, after: 120 };
  var WAIT_KEY = { who: 'Who', model: 'Model', canvas: 'Canvas', intake: 'Intake', after: 'After', debate: 'After' };
  var WAIT_PARTS = ['.zwait-state', '.zwait-long', '.zwait-basis', '.zwait-next', '.zwait-resume', '.zwait-go'];
  function waitTick(card) {
    var since = card.getAttribute('data-wait-since'), typical = Number((card._waitOpts || {}).seconds) || WAIT_SECONDS[card.getAttribute('data-zwait')], at = Date.parse(since || '');
    if (!since || !typical || isNaN(at)) return;
    var seconds = Math.max(0, Math.floor((Date.now() - at) / 1000)), bar = card.querySelector('.zwait-bar > i'), long = card.querySelector('.zwait-long');
    card.querySelector('.zwait-elapsed').textContent = U.usedTime.replace('{time}', elapsed(since));
    if (bar) bar.style.width = Math.min(90, seconds / typical * 100) + '%';
    if (seconds > typical * 1.3 && !long) { var info = card.querySelector('.zwait-info'); info.insertBefore(el('p', { cls: 'zwait-long' }, U.zwaitLong), info.querySelector('.zwait-basis, .zwait-next, .zwait-resume, .zwait-go')); }
    if (seconds <= typical * 1.3 && long) long.remove();
  }
  // 可選：seconds（通常秒數）、usual（「通常約 n」一句）、basisTitle；steady＝沒有工作在跑時照出根據、之後及入口；tone＝you 輪到你／wait 等時間；go＝入口 [{ href 或 on, text }]
  function waitCard(opts) {
    opts = opts || {};
    var kind = WAIT_KEY[opts.kind] ? opts.kind : 'after', run = opts.running, active = !!run, since = active && run.startedAt || '';
    var card = el('section', { cls: 'zwait', 'data-zwait': kind, 'data-wait-since': since, 'data-wait-active': active ? '1' : '0', 'data-tone': opts.tone || null });
    card._waitOpts = opts;
    if (active) card.append(el('div', { cls: 'zwait-art', 'aria-hidden': 'true' }, el('img', { cls: 'zwait-zero', src: '/assets/crew-orbit-lead-working.webp', alt: '' }), el('span', { cls: 'zwait-dots' }, el('span', null, '•'), el('span', null, '•'), el('span', null, '•'))));
    var info = el('div', { cls: 'zwait-info' }, el('p', { cls: 'zwait-state', 'aria-live': 'polite' }, active ? (opts.state || U['zwaitState' + WAIT_KEY[kind]]) : (opts.idleState || U.zwaitQueued)));
    if (active) info.append(el('div', { cls: 'zwait-time' }, el('span', { cls: 'zwait-elapsed', 'data-since': since && !isNaN(Date.parse(since)) ? since : null }), el('span', { cls: 'zwait-usual' }, opts.usual || U['zwaitUsual' + WAIT_KEY[kind]])), el('div', { cls: 'zwait-bar', 'aria-hidden': 'true' }, el('i', { style: 'width:0%' })));
    if (active || opts.steady) {
      var basis = (opts.basis || []).filter(function (x) { return !!x; }), go = (opts.go || []).filter(Boolean);
      if (basis.length) info.append(el('div', { cls: 'zwait-basis' }, el('h3', null, opts.basisTitle || U.zwaitBasis), el('ul', null, basis.map(function (x) { return el('li', null, x); }))));
      if (opts.next) info.append(el('div', { cls: 'zwait-next' }, el('h3', null, U.zwaitNext), el('p', null, opts.next)));
      if (opts.resume) info.append(el('p', { cls: 'zwait-resume' }, opts.resume));
      if (go.length) info.append(el('div', { cls: 'zwait-go' }, go.map(function (x) { var b = x.href ? el('a', { cls: 'btn', href: x.href }, x.text) : el('button', { type: 'button', cls: 'btn' }, x.text); if (x.on) b.addEventListener('click', x.on); return b; })));
    }
    card.append(info); waitTick(card); return card;
  }
  function updateWaitCard(card, opts) {
    var fresh = waitCard(opts), oldInfo = card.querySelector('.zwait-info'), newInfo = fresh.querySelector('.zwait-info');
    WAIT_PARTS.forEach(function (selector, i) {
      if (selector === '.zwait-long') return;   // 只由 waitTick 按時間加減
      var old = oldInfo.querySelector(selector), next = newInfo.querySelector(selector);
      if (old && next && old.outerHTML === next.outerHTML) return;
      if (old && next) old.replaceWith(next); else if (old) old.remove(); else if (next) oldInfo.insertBefore(next, WAIT_PARTS.slice(i + 1).map(function (s) { return oldInfo.querySelector(s); }).filter(Boolean)[0] || null);
    });
    var usual = oldInfo.querySelector('.zwait-usual'), now = newInfo.querySelector('.zwait-usual'); if (usual && now && usual.textContent !== now.textContent) usual.textContent = now.textContent;
    if (opts.tone) card.setAttribute('data-tone', opts.tone); else card.removeAttribute('data-tone');
    card._waitOpts = opts; waitTick(card);
  }
  function workText() {
    var work = ST.work || {}, run = work.running;
    if (!run) return work.queued ? D.workQueuedOnly.replace('{n}', String(work.queued)) : D.live;
    var p = run.progress, text;
    if (p && p.phase === 'item') {
      var last = (p.starts || []).filter(function (x) { return x.item === p.item; }).slice(-1)[0];
      var type = last && last.type, key = type;
      text = U.liveHeaderItem.replace('{n}', String(p.item)).replace('{step}', U['liveStep_' + key] || U.liveStep_rhythm).replace('{time}', elapsed(run.startedAt));
    } else if (p) text = U.liveHeaderPrep.replace('{time}', elapsed(run.startedAt));
    else text = D.workRunning.replace('{time}', elapsed(run.startedAt));
    if (work.queued) text += ' ' + D.workQueued.replace('{n}', String(work.queued));
    return text;
  }
  // 頁頭一句分成「標題」及「細節」兩段（在第一個「 · 」分開；頁頭照舊合併用），浮動卡分兩行用，卡內同一句不出兩次
  function workParts() { var t = workText(), i = t.indexOf(' · '); return i < 0 ? [t, ''] : [t.slice(0, i), t.slice(i + 3)]; }
  // 每日工作「在做甚麼」及「已發生的步驟」兩行：開工卡（ask.html）及浮動卡共用一份（需求介面表第 127 列第②點：只列已發生的，不預告）
  function liveStepLabel(type) { return U['liveStep_' + (type === 'people-sync' || type === 'people-sync-repair' ? 'people' : type)] || ''; }
  function liveLines(p) {
    if (!p || !p.phase) return [];
    var lines = [p.phase === 'item' ? (p.free ? (p.action ? N.t('liveFreeAction', { n: p.item, a: p.action }) : N.t('liveFree', { n: p.item })) : N.t('liveTask', { n: p.item, title: p.taskTitle || '' })) : N.t('livePrep', { name: liveStepLabel(p.phase) })];
    // 步驟照時間先後：先做的準備 → 之前各件 → 這一件；最後發生的一步標 ●
    var starts = (p.starts || []).filter(function (x) { return (x.item === 0 || x.item === p.item) && liveStepLabel(x.type); });
    var prepParts = [], doneParts = [], curParts = [];
    for (var i = 1; i < p.item; i++) doneParts.push('✓ ' + N.t('liveItemDone', { n: i }));
    starts.forEach(function (x, i) { (x.item === 0 ? prepParts : curParts).push((i === starts.length - 1 ? '● ' : '✓ ') + liveStepLabel(x.type)); });
    var parts = prepParts.concat(doneParts, curParts);
    if (parts.length) lines.push(parts.join('　'));
    return lines;
  }
  // Zero 工作中浮動卡（需求介面表 H25；創辦人 2026-12-23 揀 C 款）：工作中或排隊時每一頁右下角都出，頁頭看得見亦出；離線、練習條時不出。
  // 收起與否在整次瀏覽記住（手機預設收起）；展開的卡會蓋住隨頁面流動的操作條（電腦版「交給 Zero」一行）時先縮成膠囊，捲開了才展開；
  // 固定在畫面底部的操作條（手機「交給 Zero」一行、.cbar）之上才放卡。
  var ZF_KEY = 'crewzero-zero-card', zfForce = false, zfCardH = 0, zfMem = null, zfNeedNav = null, zfNeedW = 0, zfNeed = 0;
  function zfPref() { try { return sessionStorage.getItem(ZF_KEY); } catch (e) { return zfMem; } }
  function refreshZeroFloat() {
    if (!document.body) return;
    var pill = document.getElementById('zero-float');
    if (!pill) {
      pill = el('div', { id: 'zero-float', 'data-mode': 'pill', hidden: true },
        el('span', { cls: 'zf-zero', 'aria-hidden': 'true' }, el('img', { alt: '', onerror: function () { this.remove(); } })),
        el('div', { cls: 'zf-body', role: 'status', 'aria-live': 'off' }, el('b', { cls: 'zf-title' }), el('span', { cls: 'zf-detail' }), el('div', { cls: 'zf-steps' })),
        el('div', { cls: 'zf-foot' }, el('span', null, U.zfNote), el('a', { cls: 'zf-more', hidden: true }, U.zfMore)),
        el('button', { type: 'button', cls: 'zf-toggle', onclick: function () { var open = pill.getAttribute('data-mode') !== 'card'; zfMem = open ? 'open' : 'closed'; try { sessionStorage.setItem(ZF_KEY, zfMem); } catch (e) { } zfForce = open; refreshZeroFloat(); } }));
      document.body.appendChild(pill);
    }
    var badge = document.getElementById('conn'), work = ST.work || {}, run = work.running, busy = ST.conn === 'live' && !!(run || work.queued > 0);
    var text = ST.conn === 'live' ? workText() : '', badgeText = badge && badge.querySelector('[data-live-text]');
    if (badgeText && ST.conn === 'live' && badgeText.textContent !== text) badgeText.textContent = text;
    if (badge) badge.classList.toggle('busy', busy);
    // 闊螢幕上導航與這一句同一行（工具列不換行）：導航各格平均分佈，右側變闊會把導航擠到疊在一起。
    // 工作中的長句只用「工具列總闊減去導航各格闊度之和」剩下的位置，放不下的以「…」收尾（完整一句在浮動卡上）；各格闊度固定，不隨擠壓改變
    if (badge) {
      var cap = '', tb = badge.closest('.toolbar'), nav = tb && tb.querySelector('.desk-nav'), tr = badge.closest('.tool-right');
      var nr = nav && nav.getBoundingClientRect(), br = badge.getBoundingClientRect();
      if (busy && badgeText && nav && tr && getComputedStyle(tb).flexWrap === 'nowrap' && nr.width > 0 && nr.bottom > br.top && nr.top < br.bottom) {
        // 導航最少要用的闊度：臨時設成最小內容闊度量一次即還原（同一刻完成，畫面不會閃）；按視窗闊度及導航節點記住，捲動時不重量
        if (zfNeedNav !== nav || zfNeedW !== g.innerWidth) { var keep = nav.style.cssText; nav.style.flex = 'none'; nav.style.width = 'min-content'; zfNeed = nav.getBoundingClientRect().width + (parseFloat(getComputedStyle(tb).columnGap) || 0); nav.style.cssText = keep; zfNeedNav = nav; zfNeedW = g.innerWidth; }
        var need = zfNeed;
        cap = Math.max(60, Math.floor(tb.getBoundingClientRect().width - need - (tr.getBoundingClientRect().width - badgeText.getBoundingClientRect().width))) + 'px';
      }
      if (badge.style.getPropertyValue('--conn-max') !== cap) { if (cap) badge.style.setProperty('--conn-max', cap); else badge.style.removeProperty('--conn-max'); }
      badge.classList.toggle('capped', !!cap);
    }
    pill.hidden = !busy || !badge || !!document.getElementById('pl-top');
    if (pill.hidden) { zfForce = false; return; }
    // 小頭像第一次顯示時才載入（平時不多一個請求）
    var face = pill.querySelector('.zf-zero img'); if (face && !face.getAttribute('src')) face.setAttribute('src', '/assets/crew-orbit-lead-working.webp');
    var parts = workParts(), title = pill.querySelector('.zf-title'), detail = pill.querySelector('.zf-detail');
    if (title.textContent !== parts[0]) title.textContent = parts[0];
    if (detail.textContent !== parts[1]) detail.textContent = parts[1];
    var lines = run && run.progress ? liveLines(run.progress) : [], steps = pill.querySelector('.zf-steps');
    if (steps._lines !== lines.join('\n')) { steps.replaceChildren.apply(steps, lines.map(function (line) { return el('div', null, line); })); steps._lines = lines.join('\n'); }
    // 看詳情：交入去該交入、待決去該題、每日工作（每日、每週訪問、即時）去待決事項頁開工卡；其他沒有目的地不出
    var href = run && run.ref != null && (run.kind === 'note' ? '/#/feedback/in-' + encodeURIComponent(run.ref) : run.kind === 'ask' ? '/#/ask/' + encodeURIComponent(run.ref) : run.kind === 'rhythm' ? '/#/ask' : '');
    var more = pill.querySelector('.zf-more'); more.hidden = !href; if (href) { if (more.getAttribute('href') !== href) more.setAttribute('href', href); } else more.removeAttribute('href');
    // 位置：固定在畫面底部的操作條之上；隨頁面流動的操作條記下，展開的卡會蓋住它就先縮成膠囊
    var H = g.innerHeight, W = document.documentElement.clientWidth || g.innerWidth, lift = 16, blocks = [];
    [].forEach.call(document.querySelectorAll('#quick-input, .cbar'), function (e) {
      var r = e.getBoundingClientRect(); if (!(r.width > 0 && r.height > 0) || r.bottom <= 0 || r.top >= H) return;
      if (getComputedStyle(e).position === 'fixed' && r.bottom >= H - 2) lift = Math.max(lift, Math.round(H - r.top) + 12); else blocks.push(r);
    });
    var mode = (zfPref() || (g.innerWidth <= 600 ? 'closed' : 'open')) === 'open' ? 'card' : 'pill';
    if (mode === 'card' && !zfForce) {
      var cw = Math.min(330, W - 32), ch = zfCardH || 220, box = { left: W - 16 - cw, right: W - 16, top: H - lift - ch, bottom: H - lift };
      if (blocks.some(function (r) { return !(box.right <= r.left || r.right <= box.left || box.bottom <= r.top || r.bottom <= box.top); })) mode = 'pill';
    }
    if (pill.getAttribute('data-mode') !== mode) pill.setAttribute('data-mode', mode);
    var bottom = lift > 16 ? lift + 'px' : ''; if (pill.style.bottom !== bottom) pill.style.bottom = bottom;
    var toggle = pill.querySelector('.zf-toggle'), open = mode === 'card';
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false'); toggle.setAttribute('aria-label', open ? U.zfCloseLabel : U.zfOpen);
    var tt = open ? U.zfClose : U.zfOpen; if (toggle.textContent !== tt) toggle.textContent = tt;
    if (open) zfCardH = pill.offsetHeight;
  }
  // 生意大腦首次介紹（需求 P09）：第一次進入該功能先出；按「知道了」記在瀏覽器（localStorage，寫不入即只記在本頁），之後不再出；「這是甚麼？」隨時重看。
  // 卡上例子由頁面按用戶自己的資料給（introCard）；字句在 names.js intro_<功能>_*。CZ_NO_WELCOME=1（測試）時伺服器在 <html> 加 no-intro，介紹不出。
  var INTRO_KEY = 'crewzero-intro-seen', introMem = {};
  function introSeen(id) { try { return !!JSON.parse(localStorage.getItem(INTRO_KEY) || '{}')[id]; } catch (e) { return !!introMem[id]; } }
  function introMark(id) { introMem[id] = true; try { var o = JSON.parse(localStorage.getItem(INTRO_KEY) || '{}'); o[id] = new Date().toISOString(); localStorage.setItem(INTRO_KEY, JSON.stringify(o)); } catch (e) { } }
  // 卡：label 一行；有 title 及 rows 即結果樣式（出處或「Zero 解讀」標記 tag 在標題下另起一行），有 quote 即照原文引一句（用戶自己的資料），then 是之後一句
  function introCard(label, o) {
    o = o || {};
    return el('div', { cls: 'intro-card' }, el('span', { cls: 'lab' }, label), o.title ? el('h3', null, o.title) : null, o.tag ? el('p', { cls: 'src' }, o.tag) : null, o.quote ? el('p', { cls: 'q' }, '「' + o.quote + '」') : null,
      o.rows && o.rows.length ? el('dl', null, o.rows.filter(function (r) { return r[1]; }).reduce(function (a, r) { return a.concat(el('dt', null, r[0]), el('dd', null, r[1])); }, [])) : null, o.then ? el('p', { cls: 'then' }, o.then) : null);
  }
  // 需求 P14：會議逐字稿教學（沿用首次介紹的視窗，加 nx-mdlg 只改這張卡）；第①步是終端機框，主指令只取 U.minutesClaude，次要指令取 U.discussClaude；按入口只開教學，不開表單、不送出
  function minutesCopy(btn) {
    var say = function (t) { btn.textContent = t; clearTimeout(btn.nxT); btn.nxT = setTimeout(function () { btn.textContent = U.minutesCopy; }, 1800); };
    var pick = function () { try { var r = document.createRange(), s = window.getSelection(); r.selectNodeContents(btn.closest('.nx-mterm').querySelector('.nx-mcmd')); s.removeAllRanges(); s.addRange(r); } catch (e) { } var got = ''; try { got = String(window.getSelection()).trim(); } catch (e) { } var touch = false; try { touch = window.matchMedia('(pointer: coarse)').matches; } catch (e) { } say(got === U.minutesClaude ? (touch ? U.minutesCopyTouch : U.minutesCopyFail) : U.minutesCopyManual); };   // Sol S4 第 03 項：選不到就不叫人按 Ctrl+C
    try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(U.minutesClaude).then(function () { say(U.minutesCopied); }, pick); else pick(); } catch (e) { pick(); }
  }
  function minutesHelpCard() {
    var steps = U.intro_minutes_steps || [], alt = String(U.intro_minutes_alt || '').split('{discuss}');
    var copy = el('button', { type: 'button', cls: 'nx-mcopy', onclick: function () { minutesCopy(copy); } }, U.minutesCopy);
    return el('div', { cls: 'nx-mhelp' },
      el('div', { cls: 'nx-mrun' }, el('p', { cls: 'nx-mlead' }, el('span', { cls: 'nx-mnum' }, '1'), el('span', null, U.intro_minutes_run)),
        el('div', { cls: 'nx-mterm' }, el('div', { cls: 'nx-mbar' }, el('i', { 'aria-hidden': 'true' }), el('span', null, U.intro_minutes_term), copy),
          el('p', { cls: 'nx-mline' }, el('span', { cls: 'nx-mps', 'aria-hidden': 'true' }, '❯'), el('code', { cls: 'nx-mcmd' }, U.minutesClaude))),
        el('p', { cls: 'nx-mfile' }, U.intro_minutes_file)),
      el('ol', { cls: 'nx-msteps', start: '2' }, steps.map(function (s, i) {
        return el('li', { cls: s[0] === 'zero' ? 'zero' : 'you' }, el('span', { cls: 'nx-mnum' }, String(i + 2)), el('b', null, s[1]), el('span', { cls: 'nx-mtx' }, s[2]));
      })),
      el('p', { cls: 'nx-mnote' }, U.intro_minutes_note, el('br'), alt[0], alt.length > 1 ? el('code', null, N.cmd ? N.cmd('discuss') : U.discussClaude) : null, alt.length > 1 ? alt[1] : null));
  }
  function openMinutesHelp() {
    var back = intro('minutes', { eyebrow: U.intro_minutes_eyebrow, hero: '/assets/crew-nx-log.webp', card: minutesHelpCard() }, true), box = back && back.querySelector('#intro');
    if (box) box.classList.add('nx-mdlg');
    return back;
  }
  function minutesHelpBtn() { return el('button', { type: 'button', cls: 'nx-mentry', 'data-minutes-help': '1', onclick: openMinutesHelp }, el('span', { cls: 'nx-mglyph', 'aria-hidden': 'true' }, '>_'), el('span', null, U.minutesHelpBtn)); }
  function intro(id, o, force) {
    o = o || {};
    var open = document.getElementById('intro');
    if (open && !force) return open;
    if (!force && (document.documentElement.classList.contains('no-intro') || introSeen(id) || !U['intro_' + id + '_value'])) return null;
    if (open) open.parentElement.remove();
    var more = U['intro_' + id + '_more'] || [], back;
    var box = el('div', { cls: 'intro-moreBox', hidden: true }, more.map(function (m) { return el('div', null, el('b', null, m[0]), el('p', null, m[1])); }));
    var close = function () { introMark(id); document.removeEventListener('keydown', onKey); if (back) back.remove(); };
    var onKey = function (e) { if (e.key === 'Escape') close(); };
    var moreBtn = el('button', { type: 'button', cls: 'intro-more', onclick: function () { box.hidden = false; moreBtn.hidden = true; } }, U.intro_more);
    var okBtn = el('button', { type: 'button', cls: 'intro-ok', onclick: close }, U.intro_ok);
    back = el('div', { cls: 'intro-back', onclick: function (e) { if (e.target === back) close(); } },
      el('div', { id: 'intro', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'intro-t' },
        o.hero ? el('img', { cls: 'intro-hero', src: o.hero, alt: '', onerror: function () { this.remove(); } }) : null,
        el('div', { cls: 'intro-body' }, o.eyebrow ? el('p', { cls: 'intro-eyebrow' }, o.eyebrow) : null, el('h2', { cls: 'intro-value', id: 'intro-t' }, U['intro_' + id + '_value']),
          o.card || null, el('p', { cls: 'intro-auto' }, U['intro_' + id + '_auto'] || ''), box, el('div', { cls: 'intro-foot' }, okBtn, more.length ? moreBtn : null))));
    document.body.appendChild(back); document.addEventListener('keydown', onKey);
    try { okBtn.focus({ preventScroll: true }); } catch (e) { }
    return back;
  }
  g.addEventListener('scroll', function () { zfForce = false; refreshZeroFloat(); }, { passive: true });
  g.addEventListener('resize', refreshZeroFloat);
  g.addEventListener('hashchange', refreshZeroFloat);
  function refreshLiveText() {
    var b = document.getElementById('conn'), text = b && b.querySelector('[data-live-text]');
    if (text && ST.conn === 'live') { var want = workText(); if (text.textContent !== want) text.textContent = want; }
    refreshZeroFloat();
  }
  var giveReceiptWatch = null, giveReceiptBusy = false;
  function pollGiveReceipt() {
    var watch = giveReceiptWatch;
    if (!watch) return;
    if (!watch.receipt.isConnected || watch.receipt.hidden) { giveReceiptWatch = null; return; }
    if (giveReceiptBusy || ST.conn !== 'live' || !/^https?:$/.test(location.protocol) || Date.now() - watch.lastRequest < 4000) return;
    watch.lastRequest = Date.now(); giveReceiptBusy = true;
    fetch('/api/input?id=' + encodeURIComponent('in-' + watch.ref), { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (data) {
      if (giveReceiptWatch !== watch || !watch.receipt.isConnected || watch.receipt.hidden) return;
      var input = data && data.ok && data.input || {}, status = input.status || {}, code = status.code;
      var label = watch.receipt.querySelector('#quick-track'), text = watch.receipt.querySelector('.give-receipt-text');
      // 寫一句：「已收到（時間）。」保持粗體（與送出時同一樣式）；字句不變時不重寫
      var show = function (key, track) {
        var head = N.t('giveReceivedTime', { t: watch.time });
        var full = /^giveWait/.test(key) ? head + U[key] : key === 'giveReading' ? head + (watch.preview ? N.t('giveReading', { s: watch.preview }) : U.giveReadingEmpty) : N.t(key + (watch.preview ? '' : 'Empty'), { t: watch.time, s: watch.preview });
        if (text.textContent !== full) text.replaceChildren.apply(text, full.indexOf(head) === 0 ? [el('b', null, head), full.slice(head.length)] : [full]);
        if (label.textContent !== track) label.textContent = track;
      };
      var forget = function () {
        giveReceiptWatch = null;
        try { var sent = JSON.parse(sessionStorage.getItem(GIVE_SENT_KEY) || 'null'); if (sent && sent.id === 'in-' + watch.ref) sessionStorage.removeItem(GIVE_SENT_KEY); } catch (e) { }
        if (GIVE_STATE.sent && GIVE_STATE.sent.id === 'in-' + watch.ref) GIVE_STATE.sent = null;
      };
      // 全部由 Zero 自行處理（與回饋卡同一判斷：每行答案都是 Zero 自行記入，或根本沒有要你答的題）
      var qa = Array.isArray(input.qa) ? input.qa : [], byZero = !qa.length || qa.every(function (q) { return q && q.auto; });
      if (code === 'withdrawn' || ((code === 'updated' || code === 'noeffect') && !byZero)) { forget(); watch.receipt.hidden = true; watch.closed(); }
      // Zero 自行處理完：留一句說明做了甚麼，不無聲消失（按「再交一件」或離開本頁才收起）
      else if (code === 'updated' || code === 'noeffect') { forget(); show(code === 'updated' ? 'giveReadAuto' : 'giveReadNoEffect', U.giveTrackDone); }
      else if (code === 'awaiting') show('giveReadDone', U.giveTrackDone);
      // 你確認後 Zero 正在套用（狀態暫回處理中）：提示不跳回「正在讀」
      else if (code === 'working' && (status.applying || status.packGone)) { }
      // J9：未輪到或在等候時照實寫等甚麼，不寫「正在讀」
      else if (code === 'working') show(status.aiWaiting ? 'giveWaitAi' : status.pausedWaiting ? 'giveWaitPaused' : status.queued || status.retryQueued ? 'giveWaitQueued' : 'giveReading', U.giveTrack);
      else if (code === 'failed') show('giveReadFailed', U.giveTrack);
    }).catch(function () {}).then(function () { giveReceiptBusy = false; });
  }
  function watchHelp(noteId, target) {
    if (!noteId || !target) return;
    var born = Date.now(), timer = null;
    target.setAttribute('aria-live', 'polite'); target.setAttribute('aria-busy', 'true');
    function retry(run) {
      return function () {
        send('/api/retry', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ runId: run.id }) }).then(function () {
          born = Date.now(); target.textContent = U.helpStarting; timer = setTimeout(read, 500);
        }, function (e) { target.textContent = why(e); });
      };
    }
    function read() {
      if (!document.documentElement.contains(target)) return;
      send('/api/status', { cache: 'no-store' }).then(function (st) {
        var runs = st.runs || [], run = runs.find(function (r) { return r && r.ref === noteId && r.kind === 'note' && r.noteType === 'help'; }), work = st.work || {};
        if (run && run.state === 'failed') {
          target.removeAttribute('aria-busy'); target.replaceChildren(U.helpFailed.replace('{reason}', run.error || U.failNoReason), ' ', ON_PHONE ? U.j9RetryLocal : el('button', { type: 'button', cls: 'btn link', onclick: retry(run) }, U.retry));
          return;
        }
        var pack = run && run.state === 'done' && run.result && (run.result.asks || [])[0];
        if (pack && pack.id) { target.removeAttribute('aria-busy'); target.replaceChildren(el('a', { cls: 'btn link', href: '/#/ask/' + pack.id }, U.helpReady)); return; }
        var started = run && run.startedAt || work.running && work.running.ref === noteId && work.running.startedAt || '';
        var since = Date.parse(started) || born;
        if (Date.now() - since >= 180000) { target.removeAttribute('aria-busy'); target.textContent = U.helpLong; return; }
        if (work.running && work.running.ref === noteId) target.textContent = U.helpWorking.replace('{time}', elapsedSeconds(work.running.startedAt));
        else target.textContent = work.running ? U.helpQueued : U.helpStarting;
        timer = setTimeout(read, 3000);
      }, function () { target.textContent = U.helpStarting; timer = setTimeout(read, 3000); });
    }
    read();
    return function () { clearTimeout(timer); };
  }
  function setupPost(body) { return send('/api/setup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); }
  function phoneDialog() {
    var modal = el('div', { cls: 'pair-modal', role: 'dialog', 'aria-modal': 'true' });
    // 減險（需求 L05，2026-12-03）：按「開啟」處寫明只在信任 Wi-Fi 用及自動關閉；分鐘數由伺服器給（phoneInfo.idleMinutes）
    var safety = el('p', { cls: 'small', id: 'phone-safety' }, U.phoneTrustWifi);
    var card = el('section', { cls: 'layer' }, el('span', { cls: 'eyebrow' }, U.brand), el('h2', null, U.phoneOpenTitle), el('p', null, U.phoneOpenHint), safety);
    fetch('/api/setup', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) { var n = j && j.phone && j.phone.idleMinutes; if (n) safety.textContent = U.phoneTrustWifi + N.t('phoneIdleClose', { n: n }); }).catch(function () { });
    var close = function () { clearInterval(modal.timer); modal.remove(); };
    var begin = el('button', { type: 'button', cls: 'btn primary big', onclick: function () { begin.disabled = true; setupPost({ action: 'phone-open' }).then(function (v) { showPhoneCode(v); }, function (e) { begin.disabled = false; toast(why(e)); }); } }, U.phoneEnable);
    card.append(el('div', { cls: 'pair-actions' }, begin, el('button', { type: 'button', cls: 'btn', onclick: close }, D.close || '關閉'))); modal.append(card); document.body.append(modal);
    function showPhoneCode(v) {
      clearInterval(modal.timer);
      card.replaceChildren(el('span', { cls: 'eyebrow' }, U.brand), el('h2', null, U.phonePairTitle));
      var qr = el('div', { cls: 'pair-qr-box' });
      try { qr.innerHTML = g.SOS_PAIR.qr(v.pairUrl); } catch (e) { qr.textContent = U.phoneOpenFailed; }
      var bare = String(v.pairUrl || '').split('#')[0], url = el('span', { cls: 'pair-url' }, U.phonePairUrl + '：' + bare), clock = el('p', { cls: 'small muted' });
      var state = el('div', { cls: 'phone-bar', hidden: true });
      var closePhone = el('button', { type: 'button', cls: 'btn', onclick: function () { setupPost({ action: 'phone-close' }).then(close, function (e) { toast(why(e)); }); } }, U.phoneClose);
      card.append(qr, url, clock, state, el('div', { cls: 'pair-actions' }, closePhone, el('button', { type: 'button', cls: 'btn', onclick: close }, D.close || '關閉')));
      var until = new Date(v.expiresAt || 0).getTime(), openedAt = Date.now(), decided = false, mine = '';   // 嚴重缺陷 W1-09：只有本視窗按「接受」的手機才算剛連上；原已配對的手機不算
      function showState() {
        var a = Array.prototype.slice.call(arguments); state.hidden = false; state.replaceChildren.apply(state, a);
      }
      function poll() {
        var left = Math.max(0, Math.ceil((until - Date.now()) / 1000)); clock.textContent = N.t('phonePairExpires', { n: left });
        if (!left) return showState(el('span', null, U.phonePairExpired), el('button', { type: 'button', cls: 'btn primary', id: 'phone-new-code', onclick: function (e) { e.target.disabled = true; setupPost({ action: 'phone-open' }).then(showPhoneCode, function (er) { e.target.disabled = false; toast(why(er)); }); } }, U.phoneNewCode));
        fetch('/api/setup', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
          var phone = j.phone || {}, p = phone.pending && phone.pending[0], paired = mine ? (phone.paired || []).filter(function (z) { return z.id === mine; })[0] : null;
          if (p) return showState(el('span', null, U.phonePending + ' · ' + U.phoneCode + '：'), el('strong', null, p.confirmationCode || ''), el('button', { type: 'button', cls: 'btn primary', onclick: function () { setupPost({ action: 'phone-accept', id: p.id }).then(function () { decided = true; mine = p.id; poll(); }, function (e) { toast(why(e)); }); } }, U.phoneAccept), el('button', { type: 'button', cls: 'btn', onclick: function () { setupPost({ action: 'phone-reject', id: p.id }).then(function () { decided = true; poll(); }, function (e) { toast(why(e)); }); } }, U.phoneReject));
          if (paired) return showState(el('span', null, U.phoneConnected + (paired.name ? N.t('phoneDeviceName', { name: paired.name }) : '')), el('button', { type: 'button', cls: 'btn', onclick: function () { setupPost({ action: 'revoke', id: paired.id }).then(poll, function (e) { toast(why(e)); }); } }, U.deviceRevoke));
          if (decided) return showState(el('span', null, U.phoneGone));
          if (Date.now() - openedAt >= 60000) return showState(el('span', null, U.phonePairHelp));
          state.hidden = true;
        }).catch(function () { showState(el('span', null, U.phoneOffline)); });
      }
      poll(); modal.timer = setInterval(poll, 1000);
    }
  }
  function togglePause() {
    if (REDUCED) { toast(D.reducedNote); return; }
    ST.paused = !ST.paused;
    try { localStorage.setItem('sos-dash-paused', ST.paused ? '1' : '0'); } catch (e) { }
    bodyFlags(); syncButtons();
    ST.cbs.pause.forEach(function (f) { f(ST.paused); });
  }
  function toggleFx() {
    ST.fx = !ST.fx;
    try { localStorage.setItem('sos-fx', ST.fx ? '1' : '0'); } catch (e) { }
    bodyFlags(); syncButtons();
    ST.cbs.fx.forEach(function (f) { f(ST.fx); });
  }
  function syncButtons() {
    var p = document.getElementById('pause'); if (p) { p.textContent = ST.paused ? D.resume : D.pause; p.setAttribute('aria-pressed', ST.paused ? 'true' : 'false'); }
    var f = document.getElementById('fx'); if (f) { f.textContent = ST.fx ? D.fxOn : D.fxOff; f.setAttribute('aria-pressed', ST.fx ? 'true' : 'false'); }
  }
  function refreshNow() {
    if (ST.cbs.refresh.length) ST.cbs.refresh.forEach(function (f) { f(); });
    else poll(true);
  }

  // B17 收貨後改為不帶 type
  var GIVE_DEFAULT_TYPE = 'event';
  var GIVE_STATE = {}, GIVE_NODE = null, GIVE_COMPOSING = false, GIVE_FOCUS = null;
  var GIVE_DRAFT_KEY = 'crewzero-give-draft', GIVE_SENT_KEY = 'crewzero-give-sent';
  try { var savedDraft = JSON.parse(sessionStorage.getItem(GIVE_DRAFT_KEY) || 'null'); if (savedDraft) { GIVE_STATE.quickText = savedDraft.text || ''; GIVE_STATE.quickDate = savedDraft.date || ''; GIVE_STATE.quickUnsure = !!savedDraft.unsure; GIVE_STATE.quickKind = savedDraft.kind || ''; GIVE_STATE.tellLinks = Array.isArray(savedDraft.links) ? savedDraft.links.filter(function (u) { return typeof u === 'string' && /^https:\/\/(?:docs|drive)\.google\.com\/[^\s]+$/i.test(u); }) : []; GIVE_STATE.giveActorIds = Array.isArray(savedDraft.aboutActorIds) ? savedDraft.aboutActorIds : []; GIVE_STATE.giveActorName = savedDraft.actorName || ''; GIVE_STATE.giveActorLabels = savedDraft.actorLabels && typeof savedDraft.actorLabels === 'object' ? savedDraft.actorLabels : {}; if (GIVE_STATE.giveActorIds.length === 1 && savedDraft.actorName && !GIVE_STATE.giveActorLabels[GIVE_STATE.giveActorIds[0]]) GIVE_STATE.giveActorLabels[GIVE_STATE.giveActorIds[0]] = { name: savedDraft.actorName, org: '' }; GIVE_STATE.giveLastPreset = savedDraft.lastPreset || ''; } } catch (e) { }
  try { GIVE_STATE.sent = JSON.parse(sessionStorage.getItem(GIVE_SENT_KEY) || 'null'); } catch (e) { }
  function saveGiveDraft() { try { sessionStorage.setItem(GIVE_DRAFT_KEY, JSON.stringify({ text: GIVE_STATE.quickText || '', date: GIVE_STATE.quickDate || '', unsure: !!GIVE_STATE.quickUnsure, kind: GIVE_STATE.quickKind || '', links: GIVE_STATE.tellLinks || [], aboutActorIds: GIVE_STATE.giveActorIds || [], actorName: GIVE_STATE.giveActorName || '', actorLabels: GIVE_STATE.giveActorLabels || {}, lastPreset: GIVE_STATE.giveLastPreset || '' })); } catch (e) { } }
  function clearGiveDraft() { try { sessionStorage.removeItem(GIVE_DRAFT_KEY); } catch (e) { } }
  function restoreGiveFocus() { var f = GIVE_FOCUS; GIVE_FOCUS = null; if (!f || !f.node.isConnected) return; f.node.focus({ preventScroll: true }); if (f.start != null) try { f.node.setSelectionRange(f.start, f.end, f.direction); } catch (e) { } }
  function mountGiveSlot(container) { var slot = container.querySelector('[data-give-slot]'); if (slot && GIVE_NODE) { var a = document.activeElement; if (GIVE_NODE.contains(a)) GIVE_FOCUS = { node: a, start: a.selectionStart, end: a.selectionEnd, direction: a.selectionDirection }; slot.replaceWith(GIVE_NODE); } }

  var TELL = { adhoc: ['', '', 'quickAdhoc'], order: ['', '', 'quickOrder'] };
  var TELL_SHOWN = ['order'];   // 交給 Zero 可揀的類型；adhoc「請 Zero 做一件事」第一版收起（創辦人 2026-12-01 20:5x 照停止條件揀 A）
  var GOOGLE_LINK = /^https:\/\/(?:docs|drive)\.google\.com\/[^\s]+$/i;
  function discussCmd(st) {
    // 叫法照安裝所用工具（插件裝在哪款就在哪款輸入；需求 P18）；名稱表未設定即照 Claude Code
    return N.cmd ? N.cmd('discuss') : U.discussAll;
  }
  function giveBox(st, c) {
    var h = el, T = N.t, V = GIVE_STATE;
    function pad(n) { return String(n).padStart(2, '0'); }
    function isoDay(x) { return x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate()); }
    function localIso(x) { var off = -x.getTimezoneOffset(), sign = off >= 0 ? '+' : '-', a = Math.abs(off); return isoDay(x) + 'T' + pad(x.getHours()) + ':' + pad(x.getMinutes()) + ':' + pad(x.getSeconds()) + sign + pad(Math.floor(a / 60)) + ':' + pad(a % 60); }
    function get(url) { return fetch(url, { cache: 'no-store' }).catch(function () { throw netError(); }).then(function (r) { if (!r.ok) return r.json().catch(function () { return null; }).then(function (body) { var e = new Error(String(r.status)); e.status = r.status; if (body && typeof body.error === 'string') e.code = body.error; throw e; }); return r.json(); }); }
    function post(url, body) { return send(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(function (j) { if (!j.ok) throw apiError({ status: 200 }, j); return j; }); }
    if (!c.actors) { var initialCompany = c; get('/api/asks').then(function (x) { if (c === initialCompany && x.company && x.company.actors) { c.actors = x.company.actors; if (V.minutesTell && !GIVE_COMPOSING) drawMinutes(); } }).catch(function () {}); }
    function drawDiscuss(line) { var cmd = discussCmd(st), value = T('tellDiscuss', { cmd: cmd }), end = value.indexOf('？'), at = value.indexOf(cmd, end + 1); if (end < 0 || at < 0) { line.textContent = value; return; } line.replaceChildren(h('b', null, value.slice(0, end + 1)), document.createTextNode(value.slice(end + 1, at)), h('code', null, cmd), document.createTextNode(value.slice(at + cmd.length))); }
    if (!st.cert || !st.today) get('/api/status').then(function (x) { st.cert = st.cert || x.cert; st.today = st.today || x.today; var line = document.getElementById('tell-discuss'); if (line) drawDiscuss(line); if (typeof updateDate === 'function' && dateToday) updateDate(); }).catch(function () {});
    if (!c.confirmed) return h('section', { class: 'give-bar', id: 'quick-input', 'data-gate': 'overview' }, h('b', { class: 'b' }, U.giveTitle), h('span', { id: 'tell-gate' }, U.needOverviewAll));
    // 「請 Zero 做一件事」第一版收起（創辦人 2026-12-01 20:5x）：已存草稿是這類型的，打開時當一般交入
    if (TELL_SHOWN.indexOf(V.quickKind) < 0) V.quickKind = '';
    var kind = V.quickKind || '', files = V.tellFiles = V.tellFiles || [], links = V.tellLinks = V.tellLinks || [];
    var intents = h('div', { class: 'give-hints', id: 'tell-intents', role: 'group', 'aria-label': U.giveKind }), form = h('div', { class: 'give-form', id: 'tell-form', hidden: true }), buttons = {};
    var text = h('textarea', { id: 'quick-text', rows: '4', maxlength: '4000', placeholder: U.givePlaceholder, 'aria-label': U.giveContent }), date = h('input', { class: 'in', type: 'date', id: 'quick-date', value: V.quickDate || '', 'aria-label': U.eventDate });
    var label = h('label', { for: 'quick-text', id: 'tell-label' });
    var dateNote = h('p', { class: 'give-date-note', id: 'quick-date-note', 'aria-live': 'polite' });
    function today() { return st.today || isoDay(new Date()); }
    var dateToday = h('button', { type: 'button', class: 'chip', id: 'quick-date-today', onclick: function () { date.value = date.value === today() && !V.quickUnsure ? '' : today(); V.quickDate = date.value; V.quickUnsure = false; updateDate(); saveGiveDraft(); } }, U.dateToday);
    var dateUnsure = h('button', { type: 'button', class: 'chip', id: 'quick-date-unsure', onclick: function () { date.value = ''; V.quickDate = ''; V.quickUnsure = !V.quickUnsure; updateDate(); saveGiveDraft(); } }, U.dateUnsure);
    var dateOptional = U.giveDate.lastIndexOf('（');
    var dateRow = h('div', { class: 'give-date', id: 'quick-event-fields' }, h('label', { for: 'quick-date' }, dateOptional < 0 ? U.giveDate : U.giveDate.slice(0, dateOptional), dateOptional < 0 ? null : h('span', null, U.giveDate.slice(dateOptional))), h('div', { class: 'give-date-controls' }, date, dateToday, dateUnsure), dateNote);
    function updateDate() {
      dateToday.classList.toggle('on', !!date.value && date.value === today());
      dateUnsure.classList.toggle('on', !!V.quickUnsure);
      dateToday.setAttribute('aria-pressed', dateToday.classList.contains('on') ? 'true' : 'false');
      dateUnsure.setAttribute('aria-pressed', V.quickUnsure ? 'true' : 'false');
      // 留空與「記不起確實日子」送出的資料相同，說明亦相同（J1 單元 20，SYN-G3-4）
      dateNote.textContent = date.value ? T('giveDatePicked', { m: +date.value.slice(5, 7), d: +date.value.slice(8, 10) }) : U.giveDateEmpty;
    }
    updateDate();
    var picker = h('input', { type: 'file', id: 'quick-files', multiple: true, 'aria-label': U.tellFiles }), fileList = h('ul', { class: 'attach-list', id: 'tell-file-list' });
    var linkIn = h('input', { class: 'in', type: 'url', id: 'quick-link', placeholder: U.tellLinkPlaceholder, 'aria-label': U.tellLinkLabel, maxlength: '300' }), linkList = h('ul', { class: 'attach-list', id: 'tell-link-list' });
    var note = h('p', { class: 'small muted', id: 'quick-note', 'aria-live': 'polite' }), after = h('p', { class: 'after-line', id: 'tell-after' });
    var minutesSlot = h('div', { id: 'minutes-speakers' });
    var minutesActorNote = h('p', { class: 'small muted', id: 'quick-minutes-actor', 'aria-live': 'polite' });
    var queueNote = h('p', { class: 'small muted', id: 'quick-pending-note', 'aria-live': 'polite' });
    var actorError = h('div', { id: 'quick-actor-error', 'aria-live': 'polite' });
    text.value = V.quickText || ''; linkIn.value = V.tellLinkDraft || '';
    function dirty() {
      V.hubDirty = !!text.value.trim() || files.length > 0 || links.length > 0 || !!linkIn.value.trim();
      if (!V.hubDirty && ((V.giveActorIds || []).length || V.giveActorName || V.giveLastPreset)) { V.giveActorIds = []; V.giveActorName = ''; V.giveLastPreset = ''; saveGiveDraft(); }
      drawAbout();
    }
    function updateMinutesActorNote() { minutesActorNote.textContent = (kind || GIVE_DEFAULT_TYPE) === 'event' && V.minutesTell && V.minutesTell.id && (V.giveActorIds || []).length ? T('t3MinutesUnlinked', { actor: V.giveActorName }) : ''; drawAbout(); }
    linkIn.addEventListener('input', function () { V.tellLinkDraft = linkIn.value; dirty(); updateMinutesActorNote(); });
    text.addEventListener('input', function () { V.quickText = text.value; dirty(); updateMinutesActorNote(); saveGiveDraft(); });
    // J1 F12：按 @（或全形 ＠）揀聯絡人：框內插入名單上的原名（純文字，原文逐字不變），聯絡人編號另存、框下列出可移除；送出時隨 aboutActorIds（每次最多 5 位，與伺服器同一上限）。
    // @ 前一個字是英文字母或數字（電郵地址）不觸發；中文前面不用空格；組字期間不觸發。「請 Zero 做一件事」「想改計劃」這兩類交入不用對象：不列出、不送編號，寫明只用文字
    var ABOUT_MAX = 5, NO_ABOUT = ['adhoc', 'order'];
    var mentionList = h('ul', { class: 'mention-list', id: 'quick-mention', role: 'listbox', 'aria-label': U.giveMentionLabel, hidden: true }), aboutBox = h('div', { class: 'give-about', id: 'quick-about', 'aria-live': 'polite', hidden: true });
    var mention = null, people = null, peopleAt = 0;
    function aboutLabel(id) { var x = (V.giveActorLabels || {})[id]; return x && x.name ? x.name + (x.org ? '（' + x.org + '）' : '') : ''; }
    function drawAbout() {
      if (!aboutBox) return;
      var ids = V.giveActorIds || [];
      aboutBox.replaceChildren(); aboutBox.hidden = !ids.length;
      if (!ids.length) return;
      if (NO_ABOUT.indexOf(kind) >= 0) { aboutBox.append(h('span', { class: 'small muted' }, U.giveAboutText)); return; }
      aboutBox.append(h('span', { class: 'small' }, U.giveAbout));
      ids.forEach(function (id) { var name = aboutLabel(id) || id; aboutBox.append(h('span', { class: 'chip on about-chip', 'data-about': id }, name, h('button', { type: 'button', class: 'about-x', 'aria-label': T('giveAboutRemove', { n: name }), onclick: function () { if (note.textContent === U.giveAboutMax) note.textContent = ''; setAbout((V.giveActorIds || []).filter(function (x) { return x !== id; })); text.focus(); } }, '✕'))); });
    }
    function setAbout(ids) { var labels = V.giveActorLabels || {}; V.giveActorIds = ids; V.giveActorName = ids.map(function (id) { return labels[id] && labels[id].name || ''; }).filter(Boolean).join('、'); saveGiveDraft(); updateMinutesActorNote(); }
    function loadPeople() { if (people && Date.now() - peopleAt < 60000) return Promise.resolve(people); return get('/api/people-pick').then(function (x) { people = Array.isArray(x && x.people) ? x.people : []; peopleAt = Date.now(); return people; }); }
    function normName(s) { return String(s || '').normalize('NFKC').toLowerCase(); }
    function mentionAt() { var pos = text.selectionStart, m = /(^|[^A-Za-z0-9_.])[@＠]([^\s@＠]{0,20})$/.exec(text.value.slice(0, pos)); return m ? { start: pos - m[2].length - 1, end: pos, query: m[2] } : null; }
    function closeMention() { mention = null; mentionList.hidden = true; mentionList.replaceChildren(); text.removeAttribute('aria-activedescendant'); }
    function drawMention() {
      if (!mention) return closeMention();
      var q = normName(mention.query), items = (people || []).filter(function (p) { return !q || [p.name, p.org].concat(p.aliases || []).some(function (x) { return normName(x).indexOf(q) >= 0; }); }).slice(0, 8);
      mention.items = items; if (!(mention.index < items.length)) mention.index = 0;
      mentionList.replaceChildren(); mentionList.hidden = false;
      if (!items.length) { mentionList.append(h('li', { class: 'small muted', role: 'presentation' }, U.giveMentionNone)); text.removeAttribute('aria-activedescendant'); return; }
      items.forEach(function (p, i) { var kindName = D['ppl_kind_' + p.kind] || '', extra = [p.org, kindName].filter(Boolean).join(' · '); mentionList.append(h('li', { role: 'option', id: 'quick-mention-' + i, 'data-id': p.id, 'aria-selected': i === mention.index ? 'true' : 'false', class: i === mention.index ? 'on' : '', onmousedown: function (e) { e.preventDefault(); pickPerson(p); } }, h('b', null, p.name), extra ? h('span', { class: 'small muted' }, ' ' + extra) : null)); });
      text.setAttribute('aria-activedescendant', 'quick-mention-' + mention.index);
    }
    function checkMention() { var m = mentionAt(); if (!m) return closeMention(); mention = { start: m.start, end: m.end, query: m.query, index: mention && mention.query === m.query ? mention.index : 0 }; loadPeople().then(drawMention).catch(function () { closeMention(); note.textContent = U.giveMentionFail; }); }
    function pickPerson(p) {
      if (!mention || !p) return;
      var ids = (V.giveActorIds || []).slice(), have = ids.indexOf(p.id) >= 0;
      if (!have && ids.length >= ABOUT_MAX) { note.textContent = U.giveAboutMax; closeMention(); return; }
      text.value = text.value.slice(0, mention.start) + p.name + text.value.slice(mention.end);
      var caret = mention.start + p.name.length;
      V.giveActorLabels = Object.assign({}, V.giveActorLabels || {}); V.giveActorLabels[p.id] = { name: p.name, org: p.org || '' };
      closeMention(); V.quickText = text.value; note.textContent = ''; dirty();
      setAbout(have ? ids : ids.concat(p.id));
      text.focus(); text.setSelectionRange(caret, caret);
    }
    text.addEventListener('input', function (e) { if (e.isComposing) return; checkMention(); });
    text.addEventListener('compositionend', function () { checkMention(); });
    text.addEventListener('keydown', function (e) {
      if (!mention || mentionList.hidden || e.isComposing || e.keyCode === 229) return;
      var n = (mention.items || []).length;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (!n) return; e.preventDefault(); mention.index = (mention.index + (e.key === 'ArrowDown' ? 1 : n - 1)) % n; drawMention(); }
      else if ((e.key === 'Enter' || e.key === 'Tab') && n) { e.preventDefault(); pickPerson(mention.items[mention.index]); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMention(); }
    });
    text.addEventListener('blur', function () { setTimeout(closeMention, 150); });
    date.addEventListener('input', function () { V.quickDate = date.value; V.quickUnsure = false; updateDate(); saveGiveDraft(); });
    function minutesLabels(list) {
      return (Array.isArray(list) ? list : []).map(function (x) { return typeof x === 'string' ? { label: x, samples: [] } : { label: String(x && x.label || ''), samples: Array.isArray(x && x.samples) ? x.samples : [] }; }).filter(function (x) { return !!x.label; });
    }
    function minutesActors() { return ((c && c.actors) || []).filter(function (x) { return x && x.id && x.name; }); }
    function minuteMapComplete(m) {
      var labels = minutesLabels((m.record && m.record.labels) || m.labels);
      return labels.length > 0 && labels.every(function (x) { var v = (m.map || {})[x.label]; return v && v.kind && String(v.name || '').trim() && (v.kind !== 'actor' || v.actorId); });
    }
    function minuteReadFiles(picked) {
      return Promise.all(picked.map(function (file) { return new Promise(function (ok, no) { var reader = new FileReader(); reader.onload = function () { ok({ name: file.name, data: String(reader.result).replace(/^data:[^,]*,/, '') }); }; reader.onerror = no; reader.readAsDataURL(file); }); }));
    }
    function minuteStopPoll() { clearTimeout(V.giveMinutesTimer); V.giveMinutesTimer = null; }
    function minuteApplySuggestions(m) {
      var items = m.record && m.record.suggest && m.record.suggest.items || {}, actors = minutesActors();
      minutesLabels((m.record && m.record.labels) || m.labels).forEach(function (x) {
        if (m.map[x.label]) return;
        var s = items[x.label]; if (!s || !s.kind || s.kind === 'unknown') return;
        if (s.kind === 'founder') m.map[x.label] = { kind: 'founder', name: '我' };
        else if (s.kind === 'actor' && s.actorId && actors.some(function (a) { return a.id === s.actorId; })) m.map[x.label] = { kind: 'actor', actorId: s.actorId, name: s.name || (actors.filter(function (a) { return a.id === s.actorId; })[0] || {}).name || '' };
        else if (s.kind === 'other' && s.name) m.map[x.label] = { kind: 'other', name: s.name };
      });
    }
    function drawMinutes() {
      minuteStopPoll(); minutesSlot.replaceChildren();
      var m = V.minutesTell; updateMinutesActorNote();
      if (!m || (kind || GIVE_DEFAULT_TYPE) !== 'event') return;
      var labels = minutesLabels((m.record && m.record.labels) || m.labels);
      if (!labels.length) { minutesSlot.append(h('div', { class: 'track', 'aria-live': 'polite' }, h('p', { class: 'min-progress' }, N.t('minSuggesting')))); if (m.id && (m.pending || (m.record && m.record.suggest && m.record.suggest.state === 'running'))) V.giveMinutesTimer = setTimeout(function () { minutePoll(m.id); }, 1800); return; }
      minuteApplySuggestions(m);
      var suggest = m.record && m.record.suggest || {}, box = h('section', { class: 'min-speakers', 'aria-live': 'polite' }, h('h3', null, N.t('minSpeakerTitle')));
      if (suggest.state === 'running' || m.pending) box.append(h('div', { class: 'track' }, h('p', { class: 'min-progress' }, N.t('minSuggesting'))));
      else if (suggest.state === 'failed') box.append(h('p', { class: 'min-progress' }, N.t('minSuggestFailed')));
      else if (suggest.state === 'done') box.append(h('p', { class: 'min-progress' }, N.t('minSuggested')));
      labels.forEach(function (item) {
        var current = m.map[item.label] || {}, select = h('select', { 'aria-label': item.label + N.t('minChooseSpeaker') }), selected = current.kind === 'founder' ? 'founder' : current.kind === 'actor' ? 'actor:' + current.actorId : current.kind === 'other' ? 'other' : '';
        select.append(h('option', { value: '' }, N.t('minChooseSpeaker')), h('option', { value: 'founder' }, N.t('minFounder')));
        minutesActors().forEach(function (actor) { select.append(h('option', { value: 'actor:' + actor.id }, actor.name)); });
        select.append(h('option', { value: 'other' }, N.t('minOther'))); select.value = selected;
        var pick = h('div', { class: 'min-pick' }, select);
        function update() {
          var value = select.value;
          if (value === 'founder') m.map[item.label] = { kind: 'founder', name: '我' };
          else if (value.indexOf('actor:') === 0) { var actor = minutesActors().filter(function (a) { return a.id === value.slice(6); })[0]; m.map[item.label] = actor ? { kind: 'actor', actorId: actor.id, name: actor.name } : {}; }
          else if (value === 'other') m.map[item.label] = { kind: 'other', name: String((m.map[item.label] || {}).name || '') };
          else delete m.map[item.label];
          drawMinutes();
        }
        select.addEventListener('change', update);
        if (current.kind === 'other') { var other = h('input', { class: 'in', maxlength: '100', placeholder: N.t('minOtherName'), 'aria-label': item.label + N.t('minOtherName') }); other.value = current.name || ''; other.addEventListener('input', function () { m.map[item.label] = { kind: 'other', name: other.value }; syncMinuteSend(); }); pick.append(other); }
        box.append(h('div', { class: 'min-speaker' }, h('div', { class: 'min-label' }, item.label), h('div', { class: 'min-samples' }, h('span', { class: 'sr' }, N.t('minSpeakerOriginal')), (item.samples || []).map(function (line) { return h('div', null, '「' + line + '」'); })), pick));
      });
      minutesSlot.append(box); syncMinuteSend();
      if (suggest.state === 'running' || m.pending) V.giveMinutesTimer = setTimeout(function () { minutePoll(m.id); }, 1800);
    }
    function syncMinuteSend() {
      if (typeof submit === 'undefined' || !submit) return;
      var m = V.minutesTell, active = (kind || GIVE_DEFAULT_TYPE) === 'event' && m && m.id;
      submit.disabled = !!V.minutesChecking || !!(active && !minuteMapComplete(m));
      if (active && !minuteMapComplete(m)) note.textContent = N.t('minConfirmFirst');
      else if (note.textContent === N.t('minConfirmFirst')) note.textContent = '';
      submit.textContent = active ? N.t('minMakeDraft') : U.giveSubmit;
    }
    function minutePoll(id) {
      var m = V.minutesTell; if (!m || m.id !== id || !document.documentElement.contains(minutesSlot)) return;
      get('/api/minutes?id=' + encodeURIComponent(id)).then(function (record) { if (!V.minutesTell || V.minutesTell.id !== id) return; V.minutesTell.record = record; V.minutesTell.pending = false; drawMinutes(); }, function (e) { if (!V.minutesTell || V.minutesTell.id !== id) return; if (e.code === 'demo') { V.minutesTell = null; note.textContent = N.ui.minDemo; minutesSlot.replaceChildren(); updateMinutesActorNote(); return; } V.giveMinutesTimer = setTimeout(function () { minutePoll(id); }, 3000); });
    }
    // R-1（2026-12-03，需求 I01 第一版收起）：附檔不再送 /api/minutes 預檢（之前逐字稿即建會議登記並開 AI 建議講者，再轉去已收起的會議紀錄頁）；
    // 逐字稿在送出時由伺服器拒收，寫明在 AI 工具說「轉會議紀錄」（第 3 日第 16 項）。撤回：本檔、ask.html 及 minutes-lib.mjs 的 MINUTES_PAGE_RETIRED 改為 false
    var MINUTES_PAGE_RETIRED = true;
    function minutePreflight() {
      minuteStopPoll(); V.minutesTell = null; V.minutesChecking = false; minutesSlot.replaceChildren(); updateMinutesActorNote();
      if (MINUTES_PAGE_RETIRED) { V.minutesPreflight = (V.minutesPreflight || 0) + 1; syncMinuteSend(); return; }
      var token = V.minutesPreflight = (V.minutesPreflight || 0) + 1;
      if ((kind || GIVE_DEFAULT_TYPE) !== 'event' || !files.length) { syncMinuteSend(); return; }
      V.minutesChecking = true; syncMinuteSend();
      minutesSlot.append(h('div', { class: 'track', 'aria-live': 'polite' }, h('p', { class: 'min-progress' }, N.t('minSuggesting'))));
      minuteReadFiles(files.slice()).then(function (attachments) { return post('/api/minutes', { action: 'preflight', files: attachments }); }).then(function (result) {
        if (token !== V.minutesPreflight) return; V.minutesChecking = false; if (!result.transcript) { minutesSlot.replaceChildren(); syncMinuteSend(); return; }
        V.minutesTell = { id: result.id, labels: minutesLabels(result.labels), map: {}, pending: true, record: null }; drawMinutes(); minutePoll(result.id);
      }).catch(function (e) { if (token !== V.minutesPreflight) return; V.minutesChecking = false; minutesSlot.replaceChildren(); note.textContent = e.code === 'demo' ? N.ui.minDemo : why(e); syncMinuteSend(); });
    }
    function drawFiles() {
      fileList.replaceChildren();
      files.forEach(function (f, k) { fileList.append(h('li', { 'data-file': f.name }, h('span', { class: 'attach' }, f.name), ' ', h('button', { type: 'button', class: 'btn link', onclick: function () { files.splice(k, 1); drawFiles(); dirty(); minutePreflight(); } }, U.tellRemove), h('span', { class: 'att-note' }, N.fileJudge(f.name, IMGS)))); });
      if (files.length) syncImgs();
    }
    function drawLinks() {
      linkList.replaceChildren();
      links.forEach(function (u, k) { linkList.append(h('li', null, h('span', { class: 'attach g' }, clip(u, 60)), ' ', h('button', { type: 'button', class: 'btn link', onclick: function () { links.splice(k, 1); drawLinks(); dirty(); saveGiveDraft(); } }, U.tellRemove))); });
    }
    picker.addEventListener('change', function () { Array.prototype.forEach.call(picker.files || [], function (f) { if (!files.some(function (x) { return x.name === f.name && x.size === f.size; })) files.push(f); }); picker.value = ''; drawFiles(); dirty(); minutePreflight(); });
    function addLink() {
      var u = linkIn.value.trim(); if (!u) return true;
      if (!GOOGLE_LINK.test(u)) { note.textContent = U.tellLinkBad; linkIn.focus(); return false; }
      if (links.indexOf(u) < 0) links.push(u); linkIn.value = ''; V.tellLinkDraft = ''; note.textContent = ''; drawLinks(); dirty(); saveGiveDraft(); return true;
    }
    linkIn.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); addLink(); } });
    function choose(next) {
      kind = next; V.quickKind = next;
      Object.keys(buttons).forEach(function (k) { buttons[k].className = 'chip' + (k === kind ? ' on' : ''); buttons[k].setAttribute('aria-pressed', k === kind ? 'true' : 'false'); });
      after.textContent = kind === 'adhoc' ? U.giveAfterAdhoc : kind === 'order' ? U.giveAfterOrder : U.giveAfter; saveGiveDraft(); drawAbout();
      if ((kind || GIVE_DEFAULT_TYPE) !== 'event' && V.minutesChecking) { V.minutesPreflight = (V.minutesPreflight || 0) + 1; V.minutesChecking = false; }
      if ((kind || GIVE_DEFAULT_TYPE) === 'event' && files.length && !V.minutesTell) minutePreflight(); else drawMinutes();
      syncMinuteSend();
    }
    TELL_SHOWN.forEach(function (k) {
      buttons[k] = h('button', { type: 'button', class: 'chip', id: 'quick-' + k, 'aria-pressed': 'false', onclick: function () { choose(kind === k ? '' : k); } }, U[TELL[k][2]]);
      intents.append(buttons[k]);
    });
    function givePayload(sentKind, value, body, attachments, linkLines, actorIds) {
      var payload = { kind: 'note', text: body, files: attachments };
      if (sentKind) payload.type = sentKind;
      if (date.value) payload.date = date.value;
      if (actorIds.length && NO_ABOUT.indexOf(sentKind) < 0) payload.aboutActorIds = actorIds;
      return payload;
    }
    var submit = h('button', { type: 'button', class: 'btn primary big', id: 'quick-send', onclick: function () {
      if (linkIn.value.trim() && !addLink()) return;
      var value = text.value.trim();
      if (!value && !files.length && !links.length) { toast(U.tellNeedEventText); text.focus(); return; }
      if (kind && kind !== 'event' && !value) { toast(U.tellNeedEventText); text.focus(); return; }
      var minutes = (kind || GIVE_DEFAULT_TYPE) === 'event' && V.minutesTell;
      if (minutes && minutes.id) {
        if (!minuteMapComplete(minutes)) { note.textContent = N.t('minConfirmFirst'); return; }
        V.giveSending = true; submit.disabled = true; note.textContent = U.sending;
        post('/api/minutes', { action: 'speakers', id: minutes.id, map: minutes.map }).then(function () {
          var draft = { action: 'draft', id: minutes.id, title: value }; if (date.value) draft.meetingDate = date.value;
          return post('/api/minutes', draft);
        }).then(function () { resetGive(); V.giveSending = false; applyPendingGive(); location.href = '/#/minutes/' + minutes.id; }, function (e) { V.giveSending = false; submit.disabled = false; syncMinuteSend(); note.textContent = why(e); showPendingFailure(); });
        return;
      }
      V.giveSending = true; submit.disabled = true; note.textContent = U.sending; actorError.replaceChildren(); queueNote.textContent = '';
      // J9-12（2026-12-03 第 3 日；N-045）：30 秒仍未收到回覆，重新開放送出鍵，不再停在「送出中」；伺服器對同一內容十分鐘內再交只記一次（limits.mjs TELL_DUP_WINDOW_MS），前一次仍在處理亦只回同一件
      var timeoutTimer = setTimeout(function () { note.textContent = U.tellTimeout; V.giveSending = false; submit.disabled = false; }, 30000); V.giveTimeoutTimer = timeoutTimer;
      var chosenKind = kind, sentKind = kind || GIVE_DEFAULT_TYPE, picked = files.slice(), actorIds = (V.giveActorIds || []).slice(), body = value, linkLines = links.map(function (u) { return T('tellLinkLine', { u: u }); });
      if (linkLines.length) body = (body ? body + '\n\n' : '') + linkLines.join('\n');
      var sentNames = picked.map(function (f) { return f.name; });   // J3 相片縮圖：縮小的相片檔名改 .jpg，回條照實際送出的名稱
      Promise.all(picked.map(readUpload)).then(function (attachments) {
        sentNames = attachments.map(function (a) { return a.name; });
        return post('/api/intake', givePayload(chosenKind, value, body, attachments, linkLines, actorIds));
      }).then(function (result) {
        clearTimeout(timeoutTimer); if (V.giveTimeoutTimer === timeoutTimer) V.giveTimeoutTimer = null;
        var receivedAt = new Date(), preview = value || sentNames[0] || links[0] || '';
        preview = Array.from(preview.replace(/\s+/g, ' ').trim()).slice(0, 14).join('') + (Array.from(preview.replace(/\s+/g, ' ').trim()).length > 14 ? '……' : '');
        V.sent = { id: 'in-' + result.id, type: sentKind, text: value, files: sentNames.slice(), links: links.slice(), at: localIso(receivedAt) };
        try { sessionStorage.setItem(GIVE_SENT_KEY, JSON.stringify(V.sent)); } catch (e) { }
        resetGive(); V.giveSending = false;
        // 短時間內重複交出同一件事：伺服器回同一件（duplicate），畫面如實說明沒有重複記錄（覆核第 8 項）
        var receivedTime = (receivedAt.getMonth() + 1) + ' 月 ' + receivedAt.getDate() + ' 日 ' + pad(receivedAt.getHours()) + ':' + pad(receivedAt.getMinutes());
        receipt.replaceChildren(h('img', { class: 'give-recv-art', src: '/assets/crew-zero-received-note.webp', alt: '', 'aria-hidden': 'true', width: '48', height: '48', 'data-ux-new': '' }), h('span', { class: 'give-receipt-text' }, result && result.duplicate === true ? U.tellDupSame : h('b', null, T('giveReceivedTime', { t: receivedTime })), result && result.duplicate === true ? '' : (preview ? T('giveReading', { s: preview }) : U.giveReadingEmpty)), h('a', { class: 'btn zero', id: 'quick-track', href: '/#/feedback/' + 'in-' + result.id }, U.giveTrack), h('button', { type: 'button', class: 'btn small', onclick: function () { receipt.hidden = true; giveReceiptWatch = null; bar.hidden = false; open(); } }, U.giveAgain));
        note.textContent = ''; form.hidden = true; bar.hidden = false; receipt.hidden = false;
        giveReceiptWatch = result.duplicate === true ? null : { receipt: receipt, ref: result.id, time: receivedTime, preview: preview, lastRequest: 0, closed: syncCompact };
        if (V.refreshGiveHome) V.refreshGiveHome();
        applyPendingGive();
      }).catch(function (e) {
        clearTimeout(timeoutTimer); if (V.giveTimeoutTimer === timeoutTimer) V.giveTimeoutTimer = null; V.giveSending = false; submit.disabled = false; note.textContent = why(e); showPendingFailure();
        if (e.status === 400 && actorIds.length && e.field === 'aboutActorIds') actorError.replaceChildren(h('span', null, U.t3ActorRejected), ' ', h('button', { type: 'button', class: 'btn link', id: 'quick-remove-actor-retry', onclick: function () { V.giveActorIds = []; V.giveActorName = ''; V.giveLastPreset = ''; saveGiveDraft(); updateMinutesActorNote(); actorError.replaceChildren(); submit.click(); } }, U.t3RemoveActorRetry));
      });
    } }, U.giveSubmit);
    function resetGive() {
      clearTimeout(V.giveTimeoutTimer); V.giveTimeoutTimer = null;
      V.minutesPreflight = (V.minutesPreflight || 0) + 1; V.minutesChecking = false; V.minutesTell = null; minuteStopPoll(); minutesSlot.replaceChildren();
      text.value = ''; V.quickText = ''; V.giveLastPreset = ''; V.giveActorIds = []; V.giveActorName = ''; date.value = ''; V.quickDate = ''; V.quickUnsure = false; updateDate(); note.textContent = ''; linkIn.value = ''; V.tellLinkDraft = ''; linkFields.hidden = true;
      files.length = 0; links.length = 0; drawFiles(); drawLinks(); choose(''); moreOptions.hidden = true; moreButton.setAttribute('aria-expanded', 'false'); submit.disabled = false; submit.textContent = U.giveSubmit; dirty(); clearGiveDraft(); queueNote.textContent = ''; actorError.replaceChildren(); updateMinutesActorNote(); form.hidden = true; bar.hidden = false; receipt.hidden = true; syncCompact();
    }
    var cancel = h('button', { type: 'button', class: 'btn', id: 'quick-cancel', onclick: function () { resetGive(); applyPendingGive(); } }, U.tellCancel);
    var fileButton = h('button', { type: 'button', class: 'btn small', onclick: function () { picker.click(); } }, U.giveFile);
    var linkFields = h('div', { class: 'give-link-fields', hidden: !V.tellLinkDraft }, h('label', { for: 'quick-link' }, U.tellLinkLabel), h('div', { class: 'give-row' }, linkIn, h('button', { type: 'button', class: 'btn', id: 'quick-link-add', onclick: addLink }, U.tellLinkAdd)), h('p', { class: 'small muted', id: 'tell-link-hint' }, U.tellLinkHint));
    var linkButton = h('button', { type: 'button', class: 'btn small', id: 'give-link-open', onclick: function () { linkFields.hidden = false; linkIn.focus(); } }, U.giveGoogleLink);
    var moreOptions = h('div', { id:'give-more-options', hidden:!(kind || links.length || !linkFields.hidden) }, h('div', { class:'give-row' }, h('span', null, U.giveKind), intents, h('span', { class:'small muted' }, U.giveKindHint)), linkButton);
    var moreButton = h('button', { type:'button', class:'btn link small', id:'give-more', 'aria-expanded':String(!moreOptions.hidden), onclick:function () { moreOptions.hidden = !moreOptions.hidden; moreButton.setAttribute('aria-expanded', String(!moreOptions.hidden)); } }, U.giveMore);
    function showMore() { moreOptions.hidden = false; moreButton.setAttribute('aria-expanded', 'true'); }
    picker.hidden = true;
    form.append(h('div', { class: 'give-heading' }, h('div', { class: 'give-title' }, h('img', { class: 'give-zhead', src: '/assets/crew-nx-zhead.webp', alt: '', 'aria-hidden': 'true', width: '40', height: '40' }), h('h2', null, U.giveTitle)), minutesHelpBtn(), h('button', { type: 'button', class: 'btn small', onclick: function () { form.hidden = true; bar.hidden = false; syncCompact(); } }, U.giveClose)),   // 需求 P14：逐字稿入口放標題列「收起」旁，不插入表單中間
      h('p', { id: 'tell-intro' }, U.giveLead), text, mentionList, aboutBox,
      h('div', { class: 'give-row give-files' }, fileList, fileButton, picker, h('span', { class: 'small muted' }, U.giveFileHint + '；' + U.photoShrinkNote)),
      h('p', { class: 'small give-receipt-hint', 'data-receipt-hint': '1' }, h('b', null, U.giveReceiptLead), U.giveReceiptHint), minutesSlot, minutesActorNote, linkFields, linkList,
      dateRow, moreButton, moreOptions,
      h('div', { class: 'give-foot' }, after, cancel, submit), note, queueNote, actorError, h('p', { class: 'small muted', id: 'tell-discuss' }));
    drawDiscuss(form.querySelector('#tell-discuss'));
    choose(kind); drawFiles(); drawLinks(); drawMinutes();
    function open() { giveReceiptWatch = null; bar.hidden = true; compact.hidden = true; receipt.hidden = true; form.hidden = false; text.focus(); }
    var barInput = h('input', { id: 'give-open', class: 'give-input', type: 'text', placeholder: window.innerWidth <= 600 ? U.givePhone : U.givePlaceholder, 'aria-label': U.giveContent, onfocus: open });
    var bar = h('div', { class: 'give-bar' }, h('b', { class: 'b' }, U.giveTitle), barInput,
      h('button', { type: 'button', class: 'btn small', onclick: function () { open(); picker.click(); } }, U.giveFile),
      h('button', { type: 'button', class: 'btn small', onclick: open }, U.giveOpenForm), minutesHelpBtn());   // 需求 P14：逐字稿教學入口；手機闊度由 nx.css 收起（保住輸入框）。收起時框內沒有內容，不用主色；打開後的「送出給 Zero」才是主掣（J1 F10）；這個鍵只會打開表單，所以叫「填寫」不叫「送出」（需求 B01，J1 單元 20 N-001）
    var receipt = h('div', { class: 'give-receipt', hidden: true, 'aria-live': 'polite' });
    var compact = h('button', { type:'button', class:'btn small', id:'give-compact', hidden:true, onclick:open }, U.giveCompact);
    var root = h('section', { id: 'quick-input', class: 'give-root' }, compact, bar, form, receipt);
    function syncCompact() { var draft = !!(V.quickText || V.quickDate || V.quickUnsure || V.quickKind || files.length || links.length || V.tellLinkDraft || V.minutesTell); var smallRoute = window.matchMedia('(max-width: 600px)').matches && /^#\/(ask|feedback)\//.test(location.hash); var show = smallRoute && !draft && form.hidden && receipt.hidden; compact.hidden = !show; if (form.hidden && receipt.hidden) bar.hidden = show; }
    window.addEventListener('resize', syncCompact); window.addEventListener('hashchange', syncCompact);
    root.addEventListener('compositionstart', function () { GIVE_COMPOSING = true; });
    root.addEventListener('compositionend', function () { GIVE_COMPOSING = false; });
    root.giveUpdate = function (nextStatus, nextCompany) { st = nextStatus && nextStatus.today ? nextStatus : Object.assign({}, nextStatus || {}, { today: st.today, cert: (nextStatus && nextStatus.cert) || st.cert }); var changed = JSON.stringify(c.actors || []) !== JSON.stringify((nextCompany && nextCompany.actors) || []); c = nextCompany || {}; updateDate(); if (changed && V.minutesTell && !GIVE_COMPOSING) drawMinutes(); if (!c.actors) { var requested = c; get('/api/asks').then(function (x) { if (c !== requested || !x.company || !x.company.actors) return; c.actors = x.company.actors; if (V.minutesTell && !GIVE_COMPOSING) drawMinutes(); }).catch(function () {}); } };
    function applyPendingGive() { var pending = V.givePending; V.givePending = null; if (pending) root.giveOpen(pending.next, pending.preset); }
    function showPendingFailure() { if (V.givePending) { open(); queueNote.textContent = U.t3QueuedAfterFailure; } }
    root.giveOpen = function (next, preset) {
      if (next) showMore();
      dirty(); updateMinutesActorNote();
      if (preset && preset.append && V.giveSending) { V.givePending = { next: next, preset: preset }; open(); note.textContent = U.t3SendingWait; root.scrollIntoView({ block: 'start' }); return true; }
      if (preset && preset.append && preset.aboutActorIds) {
        var hasActor = V.giveActorIds && V.giveActorIds.length;
        if (hasActor && V.giveActorIds.indexOf(preset.aboutActorIds[0]) >= 0) { open(); root.scrollIntoView({ block: 'start' }); text.setSelectionRange(text.value.length, text.value.length); return true; }
        var hasExtra = (text.value.trim() && (!V.giveLastPreset || text.value.trim() !== V.giveLastPreset)) || files.length || links.length || linkIn.value.trim();
        if (hasExtra) { open(); note.textContent = hasActor ? T('t3DraftConflict', { previous: V.giveActorName, next: preset.actorName }) : T('t3GeneralConflict', { next: preset.actorName }); root.scrollIntoView({ block: 'start' }); text.setSelectionRange(text.value.length, text.value.length); return true; }
      }
      if (!preset && (text.value.trim() || files.length || links.length || linkIn.value.trim())) {
        choose(next === 'event' ? '' : next || ''); open(); root.scrollIntoView({ block: 'start' }); return true;
      }
      if (preset && !preset.append) {
        var presetText = preset.text || '', currentText = text.value.trim();
        var hasUnsent = (currentText && currentText !== presetText && currentText !== V.giveLastPreset) || files.length || links.length || linkIn.value.trim();
        if (hasUnsent) {
          if (!presetText || text.value === presetText || currentText === presetText) choose(next === 'event' ? '' : next || '');
          else { open(); note.textContent = T('r33DoneKept', { t: presetText }); root.scrollIntoView({ block: 'start' }); return true; }
          open(); root.scrollIntoView({ block: 'start' }); return true;
        }
      }
      V.minutesPreflight = (V.minutesPreflight || 0) + 1; V.minutesChecking = false; V.minutesTell = null; minuteStopPoll(); minutesSlot.replaceChildren();
      if (preset && preset.append) {
        var incoming = preset.text || '', lines = text.value.split('\n'), last = lines[lines.length - 1].trim();
        // preset.keep（J1 單元 17「補一句交 Zero」）：上一句未改過亦保留，逐句加在下面；其他帶入照舊以新一句取代未改過的上一句
        var already = !!preset.keep && lines.some(function (x) { return x.trim() === incoming; });
        if (last !== incoming && !already) { if (!preset.keep && V.giveLastPreset && last === V.giveLastPreset) lines[lines.length - 1] = incoming; else if (text.value) lines.push(incoming); else lines = [incoming]; text.value = lines.join('\n'); }
        V.giveLastPreset = incoming; if (preset.aboutActorIds) { V.giveActorIds = preset.aboutActorIds.slice(); V.giveActorName = preset.actorName || ''; V.giveActorLabels = Object.assign({}, V.giveActorLabels || {}); if (preset.aboutActorIds.length === 1 && preset.actorName) V.giveActorLabels[preset.aboutActorIds[0]] = { name: preset.actorName, org: '' }; } if (preset.date && !date.value) { date.value = preset.date; V.quickDate = date.value; V.quickUnsure = false; updateDate(); } note.textContent = ''; V.quickText = text.value; dirty(); saveGiveDraft(); if ((kind || GIVE_DEFAULT_TYPE) === 'event' && files.length) minutePreflight(); else syncMinuteSend();
      } else {
        V.giveLastPreset = ''; V.giveActorIds = []; V.giveActorName = ''; files.length = 0; links.length = 0; drawFiles(); drawLinks(); V.minutesTell = null; minuteStopPoll(); minutesSlot.replaceChildren();
        if (preset) { text.value = preset.text || ''; V.quickText = text.value; date.value = preset.date || ''; V.quickDate = date.value; V.quickUnsure = false; updateDate(); dirty(); saveGiveDraft(); }
        choose(next === 'event' ? '' : next || '');
      }
      open(); if (preset && preset.hint || V.quickHint) note.textContent = (preset && preset.hint) || V.quickHint; V.quickHint = ''; root.scrollIntoView({ block: 'start' });
      if (preset && preset.append) text.setSelectionRange(text.value.length, text.value.length);
      return true;
    };
    root.giveResume = function () { if (!V.minutesTell) return; var nextKind = V.quickKind === 'event' ? '' : V.quickKind || ''; if (root.giveMinutesId !== V.minutesTell.id || kind !== nextKind) { root.giveMinutesId = V.minutesTell.id; choose(nextKind); form.hidden = false; bar.hidden = true; receipt.hidden = true; } else if ((kind || GIVE_DEFAULT_TYPE) === 'event' && !V.giveMinutesTimer && (V.minutesTell.pending || (V.minutesTell.record && V.minutesTell.record.suggest && V.minutesTell.record.suggest.state === 'running'))) { drawMinutes(); } };
    if (V.quickText || V.quickDate || V.quickUnsure || V.quickKind || links.length || V.minutesTell) { bar.hidden = true; form.hidden = false; root.giveMinutesId = V.minutesTell && V.minutesTell.id; }
    syncCompact();
    return root;
  }

  // o: { tab | page, sub, company, metrics, pending, work, brainWaiting, sim, sample, since(節點) }
  // 工作狀態有兩條讀取路（頁面重畫時的 /api/status、頁頭每 5 秒的 /api/shell）：共用這一步記住「剛才在做的工作」，做完提示不會因哪條路先讀到「做完」而漏出
  function noteWork(w) { var before = ST.work && ST.work.running; ST.work = w || null; if (ST.work && ST.work.running) ST.doneWork = null; else if (before && !ST.doneWork) ST.doneWork = before; }
  function setText(node, text) { if (node.textContent !== text) node.textContent = text; }
  var pendingStatusGeneration = 0;
  function shell(o) {
    o = o || {};
    if (o.work !== undefined) { noteWork(o.work); queueMicrotask(refreshLiveText); }
    var pg = o.tab ? [o.tab, o.sub] : (PAGE[o.page] || ['pending']), cur = pg[0], sub = o.sub || pg[1];
    var d = ST.data || {}, c = o.company || d.company || {}, mt = o.metrics || d.metrics;
    var first = firstDay(c, o.sample || d.sample, o.sim || d.sim);
    ST.company = c;
    if (GIVE_NODE && GIVE_NODE.giveUpdate) GIVE_NODE.giveUpdate(o.giveStatus || {}, c);
    if (!GIVE_COMPOSING && GIVE_NODE && GIVE_NODE.contains(document.activeElement)) { var active = document.activeElement; GIVE_FOCUS = { node: active, start: active.selectionStart, end: active.selectionEnd, direction: active.selectionDirection }; queueMicrotask(restoreGiveFocus); }
    if (o.pending != null) ST.pending = o.pending;
    var statusGeneration = ++pendingStatusGeneration;
    if (o.giveStatus) ST.pendingCount = o.giveStatus.pendingCount != null ? o.giveStatus.pendingCount : null;
    else if (/^https?:$/.test(location.protocol)) fetch('/api/status', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (st) {
      if (statusGeneration !== pendingStatusGeneration || !st) return;
      ST.pendingCount = st.pendingCount != null ? st.pendingCount : null;
      var n = pendingMetric((ST.data || {}).metrics || {});
      if (ST.pendingCount != null) { setCount('pending', n); setOdo('pending', String(n)); var label = document.querySelector('[data-m="pendingText"]'); if (label) setText(label, n ? U.pending : D.noPendingShort); updateTitle(); }
    }).catch(function () {});
    var counts = { pending: ST.pendingCount != null ? ST.pendingCount : o.pending != null ? o.pending : (mt ? mt.pending : 0), brain: o.brainWaiting != null ? o.brainWaiting : brainWaiting(d) };
    var simText = o.sim && o.sim.clock ? U.simBadge + ' · ' + U.simClock + ' ' + o.sim.clock : U.simBadge;
    document.documentElement.dataset.page = cur;
    var box = el('div', { cls: 'desk-head', id: 'desk-head' },
      el('a', { cls: 'skip', href: '#app' }, D.skipToContent),
      el('header', { cls: 'dtop' },
        el('div', { cls: 'ident' },
          markBtn(c),
          el('div', null,
            el('span', { cls: 'eyebrow' }, el('span', { cls: 'crumb-seg' }, D.shell), ' · ', el('span', { cls: 'crumb-seg' }, groupName(cur)), ' · ', el('span', { cls: 'crumb-seg' }, tabName(cur)), sub ? [' · ', el('span', { cls: 'crumb-seg' }, sub)] : null),
            el('h1', null, c.name || D.shell),
            c.oneLiner ? el('p', { cls: 'one' }, c.oneLiner) : null)),
        first ? null : metricsNav(mt)),
      o.basis ? el('div', { cls: 'basis' }, o.basis) : null,
      first ? null : el('div', { cls: 'pgband' }, el('div', null, el('b', { cls: 'chunk' }, tabName(cur)), D['navQ_' + cur] ? el('p', null, D['navQ_' + cur]) : null), el('i', { 'aria-hidden': 'true' })),
      // 頁面重畫頁頭時保留示範標記，唔好等下次讀回先補返（整頁會跳）
      o.sample || d.sample ? el('div', { cls: 'banner', id: 'sample' }, D.sample) : null,
      // 模擬實例：每頁都標明唔係生意證據（設計稿第 8 節）
      o.sim ? el('div', { cls: 'banner desk-sim', id: 'sim-badge', role: 'note' }, simText) : null,
      toolbar(cur, counts, first, c),
      first ? null : (GIVE_COMPOSING && GIVE_NODE ? el('span', { 'data-give-slot': '' }) : (GIVE_NODE && GIVE_NODE.giveConfirmed === !!c.confirmed ? GIVE_NODE : (GIVE_NODE = giveBox(o.giveStatus || {}, c), GIVE_NODE.giveConfirmed = !!c.confirmed, GIVE_NODE))),
      o.since || null);
    if (!first && !GIVE_COMPOSING && GIVE_NODE && GIVE_NODE.giveResume) { GIVE_NODE.giveResume(); if (GIVE_STATE.giveOpenPending && GIVE_NODE.giveOpen) { var pendingKind = GIVE_STATE.giveOpenKind || GIVE_STATE.quickKind, pendingPreset = GIVE_STATE.giveOpenPreset || { text: GIVE_STATE.quickText, date: GIVE_STATE.quickDate }; GIVE_STATE.giveOpenPending = false; GIVE_STATE.giveOpenKind = null; GIVE_STATE.giveOpenPreset = null; GIVE_NODE.giveOpen(pendingKind, pendingPreset); } }
    // 直接開檔（file://，例如校對頁測試）唔讀伺服器
    if (!mt && /^https?:$/.test(location.protocol)) poll();
    mountFoot();
    settleSoon();
    return box;
  }
  // 紀錄分頁五個篩選：輸入清單（J1 單元 19，原真實進展頁）在前，會議紀錄（需求 P12）緊隨，其餘三個照舊；決定篩選就係決定紀錄
  function logFilters(cur) {
    var F = [['inputs', D.logInputs, HREF.inputs], ['meetings', D.logMeetings, HREF.meetings], ['decisions', D.logDecisions, '/#/log'], ['events', D.logAll, '/dashboard/log'], ['work', D.logWork, '/dashboard/log?f=work']];
    return el('nav', { cls: 'logf-bar', 'aria-label': D.log, id: 'log-filters' }, F.map(function (f) { var on = f[0] === cur; return el('a', { cls: on ? 'on' : null, href: f[2], 'aria-current': on ? 'page' : null, 'data-logf': f[0] }, f[1]); }));
  }
  function brainWaiting(d) { var b = d.brain || {}; return b.waitCount != null ? b.waitCount : (b.items || []).filter(function (x) { return x.status === 'waiting'; }).length; }
  /* ---------- 即時微動畫一行：讀回心跳、下次 AI 開工倒數、今日 AI 啟動、用時、費用（真數據；每秒用本機時鐘重算倒數） ---------- */
  function hbRing() { var NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 14 14'); s.setAttribute('aria-hidden', 'true'); ['base', 'arc'].forEach(function (k) { var c = document.createElementNS(NS, 'circle'); c.setAttribute('cx', '7'); c.setAttribute('cy', '7'); c.setAttribute('r', '5'); c.setAttribute('class', k); s.append(c); }); return s; }
  function cd(iso) { var t = Date.parse(iso || ''); if (!t) return '—'; var s = Math.max(0, Math.round((t - Date.now()) / 1000)); if (s <= 0) return D.cdSoon; var hh = Math.floor(s / 3600); return (hh ? D.cdHMS.replace('{h}', hh) : D.cdMS).replace('{m}', Math.floor(s / 60) % 60).replace('{s}', s % 60); }   // 待定清單 24.1：寫明單位，不像鐘點
  function teleParts(t) { t = t || {}; return [D.startsTodayL.replace('{a}', t.starts || 0).replace('{b}', t.cap || '—'), D.minutesTodayL.replace('{n}', t.minutes || 0), t.usd != null ? D.costTodayL.replace('{x}', Number(t.usd).toFixed(2)) : null].filter(Boolean).join(' · '); }
  function aiTele() {
    var t = (ST.data || {}).tele;
    return el('div', { cls: 'tele', 'data-tele': 'ai' }, el('span', { cls: 'hb' }, hbRing(), el('span', { 'data-hb': '1' }, D.readAgo.replace('{n}', '0'))), el('span', null, D.nextRunL + ' ', el('b', { cls: 'cd', 'data-cd': t ? t.nextRunAt : '' }, t ? cd(t.nextRunAt) : '—')), el('span', { 'data-tele-parts': '1' }, t ? teleParts(t) : ''));
  }
  // 舊介面（ask.html／proofread.html）：header({ page, company, pending, work, sim, sample, basis, nav })
  function header(o) { return shell({ page: o.page, company: o.company, pending: o.pending, work: o.work, sim: o.sim, sample: o.sample, basis: o.basis, giveStatus: o.giveStatus }); }
  function updateTitle() {
    if (!ST.title) return;
    var pg = PAGE[ST.title.page] || [ST.title.page], mt = (ST.data || {}).metrics || {}, n = Number(ST.pendingCount != null ? ST.pendingCount : mt.pending != null ? mt.pending : ST.pending || 0) || 0;
    document.title = (document.hidden && n ? '(' + n + ') ' : '') + (ST.title.extra ? ST.title.extra + ' · ' : '') + (tabName(pg[0]) || pg[0]) + ' · ' + D.shell;
  }
  function title(page, extra) {
    if (page === 'company') { try { sessionStorage.removeItem('crewzero-overview-ready'); sessionStorage.removeItem('crewzero-overview-watching'); } catch (e) {} }
    else { try { if (sessionStorage.getItem('crewzero-overview-ready')) extra = U.companyReady; } catch (e) {} }
    ST.title = { page: page, extra: extra || '' }; updateTitle();
  }

  // 嚴重缺陷 W1-06：舊介面頁（待決事項、公司概覽）只畫一次頁頭，問卷開着時不經 update()；別處新增待決事項後頁頭仍是舊數。
  // 共用頁頭定時讀伺服器的待決數，只更新數字、文字及分頁標題（不重畫頁面）；與 update() 共用同一代號防先後倒置
  function refreshPendingCount() {
    if (!/^https?:$/.test(location.protocol) || !document.getElementById('desk-head') || document.hidden) return;
    var generation = ++pendingStatusGeneration;
    fetch('/api/status', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (st) {
      applyImgs(st);
      if (!st || generation !== pendingStatusGeneration || st.pendingCount == null) return;
      ST.pendingCount = st.pendingCount; var n = st.pendingCount;
      setCount('pending', n); setOdo('pending', String(n));
      var label = document.querySelector('[data-m="pendingText"]'); if (label) setText(label, n ? U.pending : D.noPendingShort); updateTitle();
    }).catch(function () {});
  }
  setInterval(refreshPendingCount, 15000);

  // 即使創辦人轉往另一個畫面，仍跟進已提交的公司概覽。
  var overviewPollBusy = false;
  setInterval(function () {
    var watching = false; try { watching = !!sessionStorage.getItem('crewzero-overview-watching'); } catch (e) {}
    if (!watching || overviewPollBusy || !/^https?:$/.test(location.protocol)) return;
    overviewPollBusy = true;
    fetch('/api/status', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (st) {
      if (!st || !st.intake || !ST.title || ST.title.page === 'company') return;
      if (st.intake.state === 'done' && st.company && st.company.ready) {
        try { sessionStorage.removeItem('crewzero-overview-watching'); sessionStorage.setItem('crewzero-overview-ready', '1'); } catch (e) {}
        title(ST.title.page, U.companyReady);
      } else if (st.intake.state === 'failed') { try { sessionStorage.removeItem('crewzero-overview-watching'); } catch (e) {} }
    }).catch(function () {}).then(function () { overviewPollBusy = false; });
  }, 2000);

  /* ---------- 就地更新（每次讀回）：指標、分頁徽章、連線徽章；唔重畫頁面 ---------- */
  function update(d) {
    if (!d) return;
    var beforeData = ST.data;
    ST.data = d; noteWork(d.workStatus || d.work || null); ST.conn = 'live'; ST.readAt = Date.now();
    var generation = ++pendingStatusGeneration;
    if (ST.provider && /^https?:$/.test(location.protocol)) fetch('/api/status', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (st) {
      applyImgs(st);
      if (!st || generation !== pendingStatusGeneration) return;
      ST.pendingCount = st.pendingCount != null ? st.pendingCount : null;
      var n = st.pendingCount != null ? st.pendingCount : ((ST.data || {}).metrics || {}).pending || 0; setCount('pending', n); setOdo('pending', String(n));
      var label = document.querySelector('[data-m="pendingText"]'); if (label) setText(label, n ? U.pending : D.noPendingShort); updateTitle();
    }).catch(function () {});
    var mt = d.metrics || beforeData && beforeData.metrics || {}, q = mt.quarter || {};
    setOdo('done', qText(q)); setOdo('pending', String(pendingMetric(mt))); setOdo('inbox', String(mt.inbox || 0));
    var qs = document.querySelector('[data-m="quarterText"]'); if (qs) setText(qs, q.text ? clip(q.text, 26) : D.noQuarter);
    var ps = document.querySelector('[data-m="pendingText"]'); if (ps) setText(ps, pendingMetric(mt) ? U.pending : D.noPendingShort);
    var is = document.querySelector('[data-m="inputsText"]'); if (is) setText(is, inSmall(mt));
    setCount('brain', brainWaiting(d));
    syncMark(d.company);
    if (d.sample && !document.getElementById('sample')) { var top = document.querySelector('.dtop'); if (top) top.after(el('div', { cls: 'banner', id: 'sample' }, D.sample)); }
    if (ST.pending == null) setCount('pending', mt.pending || 0);
    [].forEach.call(document.querySelectorAll('[data-tele]'), function (e) { var c = e.querySelector('[data-cd]'), p = e.querySelector('[data-tele-parts]'), t = d.tele || {}; if (c) c.setAttribute('data-cd', t.nextRunAt || ''); if (p) { var s = teleParts(t); if (p.textContent !== s) p.textContent = s; } });
    footData(d); updateTitle(); bars(d);
    if (!(ST.work && ST.work.running) && ST.doneWork) { var ended = ST.work && ST.work.lastEnded, remembered = ST.doneWork, label = remembered.label || U.brand, message = U.workEndedUnknown; if (ended && ended.id === remembered.id) { if (ended.state === 'failed') message = U.workFailed; else if (ended.kind === 'rhythm') message = ended.outputs ? U.workDailyOutputs : ended.items ? U.workDailyNoOutputs : U.workDailyEmpty; else message = U.workDone; } if (!(remembered.kind === 'debate' && document.querySelector('.zwait[data-zwait="debate"]'))) toast(message.replace('{label}', label).replace('{m}', ended && ended.outputs || 0).replace('{n}', ended && ended.items || 0)); ST.doneWork = null; }
    setConn('live'); livePulse();
  }
  function setCount(t, n) {
    var a = document.querySelector('.tabs a[data-tab="' + t + '"]'); if (!a) return;
    var c = a.querySelector('.cnt');
    if (!n) { if (c) c.remove(); return; }
    if (c) { if (c.textContent !== String(n)) c.textContent = String(n); }
    else a.append(el('span', { cls: 'cnt' + (t === 'pending' ? ' desk-count' : ''), 'data-cnt': t }, String(n)));
  }
  // CrewZero 停咗而頁面仍然開住：連續兩次讀唔到（約 10 秒）先出頁頂提示，講明資料完好同點樣重新開；再連上就自動消失
  var missed = 0;
  function stoppedBar(show) {
    var bar = document.getElementById('stopped');
    if (!show) { if (bar) bar.remove(); return; }
    // 整頁已經講緊連唔到（Founder Desk 讀取失敗頁、監察台首次讀取失敗）就唔重複
    if (bar || !document.body || document.querySelector('#fail[data-kind="net"], #dash-fail')) return;
    bar = el('div', { cls: 'track off', id: 'stopped', role: 'alert' }, /^\/dashboard/.test(location.pathname) ? U.stoppedDashboard : U.stoppedDesk);
    var top = document.querySelector('.dtop');
    if (top) top.after(bar); else document.body.insertBefore(bar, document.body.firstChild);
  }
  // 頁頂提示（J9）：公司紀錄檔讀不到、CrewZero 重新開過。各頁共用這一處，字句及做法一致
  var BARS = {};
  function topBar(id, nodes, key) {
    var bar = BARS[id];
    if (!nodes) { if (bar) { bar.remove(); delete BARS[id]; } return; }
    if (bar && bar.getAttribute('data-key') !== (key || '')) { bar.remove(); bar = null; }
    if (!bar) { bar = BARS[id] = el('div', { cls: 'track off notice-band', id: id, role: 'alert', 'data-key': key || '' }); bar.append.apply(bar, nodes); }
    placeBars();
  }
  // 放在頁面內容第一格（待決事項、公司概覽的 #app）或頁頭下；整頁重畫後由 placeBars 補回
  function placeBars() {
    Object.keys(BARS).forEach(function (id) {
      var bar = BARS[id]; if (bar.isConnected || !document.body) return;
      var app = document.getElementById('app'), top = document.querySelector('.dtop');
      if (app) { app.insertBefore(bar, app.firstChild); oneMain(); } else if (top) top.after(bar); else document.body.insertBefore(bar, document.body.firstChild);
    });
  }
  function barButton(text, id, go) { var b = el('button', { type: 'button', cls: 'btn primary', id: id }, text); b.addEventListener('click', function () { go(b); }); return b; }
  function bars(d) {
    if (d.instance) {
      ST.instance = ST.instance || d.instance;
      if (d.instance !== ST.instance) topBar('stale', [el('b', null, U.staleTitle + '：'), U.staleBody + ' ', barButton(U.reload, 'stale-reload', function () { location.reload(); })]);
    }
    if (!d.ledger) return;
    if (d.ledger.ok) { topBar('ledger-bad', null); return; }
    var at = d.ledger.prevAt ? zhDay(d.ledger.prevAt) + ' ' + hm(d.ledger.prevAt) : '', msg = el('span', { role: 'status' });
    topBar('ledger-bad', [el('b', null, U.j9LedgerTitle + '：'), U.j9LedgerBody + ' '].concat(d.ledger.locked ? [U.j9LedgerLocked] : !d.ledger.canRestore ? [U.j9LedgerNoPrev] : LOCAL_HOST ? [N.t('j9LedgerRestoreNote', { t: at }) + ' ', barButton(U.j9LedgerRestore, 'ledger-restore', function (b) {
      b.disabled = true;
      send('/api/ledger-restore', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).then(function () { topBar('ledger-bad', null); toast(N.t('j9LedgerRestored', { t: at })); setTimeout(function () { location.reload(); }, 2500); }, function (e) { b.disabled = false; msg.textContent = ' ' + why(e); });
    }), msg] : [U.j9LedgerLocal]), (d.ledger.locked ? 'locked' : '') + d.ledger.prevAt);
  }
  // J8（需求 L05）：是不是手機由伺服器在送出頁面時標明（server.mjs pageShell）；只可在電腦上做的按鈕由上面樣式一處收起（.pc-only 或所列元素）
  var ON_PHONE = document.documentElement.classList.contains('on-phone'), LOCAL_HOST = !ON_PHONE;
  // 請 Zero 重試（首頁未能處理的一列、紀錄頁、回饋卡同一個掣）：有工作編號按工作，沒有就按輸入；原始資料不齊的停用
  function retryControl(v, opts) {
    opts = opts || {}; var s = v.status || {};
    if (s.code !== 'failed') return null;
    if (!LOCAL_HOST) return el('span', { cls: 'small', role: 'status' }, U.j9RetryLocal);
    var msg = el('span', { role: 'status', cls: 'small' }), b = el('button', { type: 'button', cls: 'btn primary', 'data-retry-input': v.id }, opts.text || U.u04Retry);
    if (opts.id) b.id = opts.id;
    if (s.sourceGone) { b.disabled = true; return b; }
    b.addEventListener('click', function () {
      b.disabled = true;
      send('/api/retry', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(s.runId && s.error !== U.j9NoTrace ? { runId: s.runId } : { inputId: v.id }) })
        .then(function () { b.replaceWith(el('span', { role: 'status' }, U.inStRetryQueued)); msg.textContent = ''; if (opts.done) opts.done(); }, function (e) { b.disabled = false; msg.textContent = why(e); });
    });
    return el('span', { cls: 'retry-ctl' }, b, msg);
  }
  // 未能處理（及正在重試）的一件：收到及最後嘗試時間
  function inputTimes(v) { var s = v.status || {}, f = function (t) { return zhDay(t) + ' ' + hm(t); }; return !v.receivedAt ? '' : s.triedAt ? N.t('inTimes', { r: f(v.receivedAt), t: f(s.triedAt) }) : N.t('inTimesNever', { r: f(v.receivedAt) }); }
  function setConn(s) {
    ST.conn = s;
    missed = s === 'live' ? 0 : missed + 1;
    stoppedBar(missed >= 2);
    var b = document.getElementById('conn'); if (!b) { refreshZeroFloat(); return; }
    var want = s === 'live' ? workText() : s === 'rejected' ? D.rejected : D.offline;
    b.classList.toggle('offline', s !== 'live');
    var text = b.querySelector('[data-live-text]');
    if (text) { if (text.textContent !== want) text.textContent = want; } else b.append(want);
    refreshZeroFloat();
  }
  function livePulse() { var b = document.getElementById('conn'); if (!b || ST.paused || REDUCED) return; b.classList.remove('live-pulse'); void b.offsetWidth; b.classList.add('live-pulse'); setTimeout(function () { b.classList.remove('live-pulse'); }, 520); }
  // 每秒：「讀回 n 秒前」（本機時鐘，唔打網路）
  setInterval(function () {
    var s = Math.max(0, Math.round((Date.now() - ST.readAt) / 1000));
    [].forEach.call(document.querySelectorAll('[data-hb]'), function (e) { var t = D.readAgo.replace('{n}', s); if (e.textContent !== t) e.textContent = t; });
    [].forEach.call(document.querySelectorAll('[data-cd]'), function (e) { var t = cd(e.getAttribute('data-cd')); if (e.textContent !== t) e.textContent = t; });
    [].forEach.call(document.querySelectorAll('[data-since]'), function (e) { var t = U.usedTime.replace('{time}', elapsed(e.getAttribute('data-since'))); if (e.textContent !== t) e.textContent = t; });
    [].forEach.call(document.querySelectorAll('.zwait[data-wait-active="1"]'), waitTick);
    refreshLiveText();
    placeBars();
    pollGiveReceipt();
    // 介面 A 款第二次：脈搏條等處抄寫連線狀態字（data-live-mirror）
    var lt = document.querySelector('#conn [data-live-text]'), ltx = lt ? lt.textContent : '';
    [].forEach.call(document.querySelectorAll('[data-live-mirror]'), function (e) { if (e.textContent !== ltx) e.textContent = ltx; });
  }, 1000);

  /* ---------- 冇自己讀回嘅頁（Founder Desk 畫面）：每 5 秒讀一次頁頭資料，只更新頁頭 ---------- */
  var pollTimer = null, polling = false;
  function poll(now) {
    if (ST.provider || polling) return;
    clearTimeout(pollTimer);
    var run = function () {
      if (ST.provider) return;
      polling = true;
      fetch('/api/shell', { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
        .then(function (j) { polling = false; if (j && j.ok) update(j); pollTimer = setTimeout(run, document.hidden ? 15000 : 5000); })
        .catch(function () { polling = false; setConn('offline'); pollTimer = setTimeout(run, document.hidden ? 15000 : 5000); });
    };
    if (now || !ST.data) run(); else pollTimer = setTimeout(run, document.hidden ? 15000 : 5000);
  }
  // 頁面自己每 5 秒讀 /api/dashboard（監察台）：由頁面餵資料，殼唔再自己讀
  function provide() { ST.provider = true; clearTimeout(pollTimer); }
  document.addEventListener('visibilitychange', updateTitle);

  /* ---------- 進場只播一次：第一次畫好之後加 body.settled（之後同頁讀回就地更新，唔會成頁彈一下） ---------- */
  var settleTimer = null;
  function settleSoon() { if (settleTimer || !document.body) return; settleTimer = setTimeout(function () { document.body.classList.add('settled'); }, 900); }

  /* ---------- 頁腳一行：版本 · 狀態更新 · 最後讀回（每秒用本機時鐘更新） ---------- */
  function hm(iso) { var m = /T(\d{2}:\d{2})/.exec(String(iso || '')); return m ? m[1] : '—'; }
  function mountFoot() {
    if (document.getElementById('desk-foot') || !document.body) return;
    document.body.append(el('footer', { cls: 'desk-foot', id: 'desk-foot' }, el('span', null, D.footVersion + ' ', el('b', { 'data-foot': 'version' }, '—')), el('span', null, D.footRev + ' ', el('b', { 'data-foot': 'rev' }, '—')), el('span', null, el('b', { 'data-hb': '1' }, D.readAgo.replace('{n}', '0')))));
    if (ST.data) footData(ST.data);
  }
  function footData(d) {
    var v = document.querySelector('[data-foot="version"]'), r = document.querySelector('[data-foot="rev"]'), f = d.freshness || (d.deck && d.deck.freshness) || {};
    if (v && d.version) v.textContent = N.versionText(d.version);
    if (r) r.textContent = hm(f.ledgerAt);
  }
  /* ---------- 背景層（氣氛層）：每頁一份 ---------- */
  function mountBg() {
    if (!document.body || document.querySelector('body > .bg')) return;
    var bg = el('div', { cls: 'bg', 'aria-hidden': 'true' }, ['aurora a1', 'aurora a2', 'plane', 'grid', 'sweep', 'depth', 'grain'].map(function (k) { return el('div', { cls: k }); }));
    document.body.insertBefore(bg, document.body.firstChild);
    bodyFlags();
  }
  if (document.body) mountBg(); else document.addEventListener('DOMContentLoaded', mountBg);

  /* ---------- 裝置通行證（設計 2026-10-31 第 3 節）：三頁共用 ----------
     讀回收到 403 {error:'pass'}（呢個瀏覽器未配對）：攔截 fetch 一次，全頁顯示配對指引；頁面唔使逐個請求自己處理。
     指引只講創辦人要做嘅一步（喺 AI 對話打開頁面）；唔會顯示任何連結或密碼。 */
  var realFetch = g.fetch, noPassShown = false;
  function noPass() {
    if (noPassShown || !document.body) return; noPassShown = true;
    var dash = /^\/dashboard/.test(location.pathname);
    var box = el('div', { cls: 'no-pass', id: 'no-pass', role: 'alertdialog', 'aria-labelledby': 'no-pass-title' },
      el('section', { cls: 'layer' }, el('span', { cls: 'eyebrow' }, U.brand),
        el('h2', { id: 'no-pass-title' }, U.noPassTitle),
        el('p', null, dash ? U.noPassDashboard : U.noPassDesk),
        el('p', { cls: 'small muted' }, U.noPassWhy)));
    document.body.append(box);
    try { document.title = U.noPassTitle + ' · ' + U.brand; } catch (e) { }
  }
  if (typeof realFetch === 'function') g.fetch = function () {
    return realFetch.apply(g, arguments).then(function (r) {
      if (r && r.status === 403) { try { r.clone().json().then(function (j) { if (j && j.error === 'pass') noPass(); }, function () { }); } catch (e) { } }
      return r;
    });
  };
  // J8（需求 L07）：上次重新認證失敗的一句（設定頁、系統頁共用）；沒有失敗即不顯示
  function certFailNote(f) {
    if (!f) return null;
    var r = String(f.reason || '').trim();
    return note(f.valid ? 'tip' : 'warn', N.t(f.valid ? 'certFailKept' : f.stale ? 'certFailStale' : 'certFailUnset', { t: f.at ? zhDay(f.at) + ' ' + hm(f.at) : '—', r: r ? r + (/[。！？]$/.test(r) ? '' : '。') : '' }), { id: 'cert-failure' });
  }
  // 已配對裝置清單：每項有名稱、配對／最後使用／到期日期、「撤銷」（按兩次先真係撤銷，唔彈對話框）；opts.onRevoke(id, button)
  function fullDay(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? (+m[1]) + ' 年 ' + (+m[2]) + ' 月 ' + (+m[3]) + ' 日' : '—'; }
  function shortDay(iso, year) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? (year ? (+m[1]) + ' 年 ' : '') + (+m[2]) + ' 月 ' + (+m[3]) + ' 日' : '—'; }
  function devices(list, opts) {
    list = list || []; opts = opts || {};
    return el('div', { id: 'devices' },
      list.length ? el('ul', { cls: 'dev-list' }, list.map(function (d) {
        if (d.state === 'pending') {
          var accept = el('button', { type: 'button', cls: 'btn primary', onclick: function () { accept.disabled = true; (opts.onAccept || function (id) { return setupPost({ action: 'phone-accept', id: id }); })(d.id).then(function () { if (opts.refresh) opts.refresh(); }, function (e) { accept.disabled = false; toast(why(e)); }); } }, U.phoneAccept);
          var reject = el('button', { type: 'button', cls: 'btn', onclick: function () { reject.disabled = true; (opts.onReject || function (id) { return setupPost({ action: 'phone-reject', id: id }); })(d.id).then(function () { if (opts.refresh) opts.refresh(); }, function (e) { reject.disabled = false; toast(why(e)); }); } }, U.phoneReject);
          return el('li', { 'data-device': d.id, 'data-current': 'false', cls: 'phone-pending' }, el('span', { cls: 'dev-name' }, d.name || U.devicePhone), el('span', { class: 'tag amber' }, U.phonePending), accept, reject, el('span', { cls: 'dev-meta' }, U.phoneCode + '：' + (d.confirmationCode || '—')));
        }
        var btn = el('button', { type: 'button', cls: 'btn small', 'data-revoke': d.id, onclick: function (e) {
          if (btn.getAttribute('data-arm') !== '1') { btn.setAttribute('data-arm', '1'); btn.textContent = U.deviceRevokeConfirm; btn.parentNode.append(note('tip', U.deviceNote)); return; }
          btn.disabled = true; if (opts.onRevoke) opts.onRevoke(d.id, btn);
        } }, U.deviceRevoke);
        return el('li', { 'data-device': d.id, 'data-current': d.current ? 'true' : 'false' },
          el('span', { cls: 'dev-name' }, d.name || (d.kind === 'phone' ? U.devicePhone : U.deviceBrowser), d.current ? el('span', { cls: 'tag mint' }, U.deviceThis) : null),
          btn,
          el('span', { cls: 'dev-meta' }, shortDay(d.createdAt, String(d.createdAt || '').slice(0, 4) !== String(d.expiresAt || '').slice(0, 4)) + U.devicePairedShort + ' · ' + shortDay(d.lastUsedAt, String(d.lastUsedAt || '').slice(0, 4) !== String(d.expiresAt || '').slice(0, 4)) + U.deviceLastUsed + ' · ' + fullDay(d.expiresAt) + U.deviceExpires));
      })) : el('p', { cls: 'muted' }, U.devicesNone),
      null);
  }

  // 送出或完成後的下一步（唯一定義）：有待你處理就指去 Founder Desk 首頁，沒有就回到首頁；數字取自 /api/status 的 openAsks
  function nextStep(n) {
    n = Math.max(0, Number(n) || 0);
    return { n: n, href: '/#/', button: n ? N.t('goPending', { n: n }) : U.backDesk, line: n ? N.t('deskHasPending', { n: n }) : U.deskNoPending };
  }
  // 「你的下一步」區塊：一句真實情況＋一個按鈕（opts.primary：沒有其他主要按鈕的頁面才用主按鈕）
  function nextBlock(n, opts) {
    var s = nextStep(n);
    return el('div', { cls: 'next-step', id: 'next-step' }, el('h4', null, U.yourNext), el('p', { id: 'next-line' }, s.line),
      el('a', { cls: 'btn' + (opts && opts.primary ? ' primary' : ''), id: 'next-desk', href: s.href, 'data-pending': String(s.n) }, s.button));
  }

  // 收起的「之後」內按鈕也可成為主鍵；其他隱藏原因仍然排除。
  function oneMain(prefer) {
    var buttons = Array.prototype.filter.call(document.querySelectorAll('#app .btn.primary, #cbar .btn.primary'), function (b) { return !b.closest('#quick-input'); });
    function candidate(b) {
      if (buttons.indexOf(b) < 0) return false;
      if (b.getClientRects().length > 0) return true;
      var closed = false, node = b;
      while (node && node.nodeType === 1) {
        var style = g.getComputedStyle(node);
        if (node.hidden || style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse' || style.contentVisibility === 'hidden') return false;
        if (node.tagName === 'DETAILS' && !node.open) {
          var summary = Array.prototype.find.call(node.children, function (child) { return child.tagName === 'SUMMARY'; });
          if (!summary || !summary.contains(b)) {
            if (!node.classList.contains('tline-later') || !node.getClientRects().length) return false;
            closed = true;
          }
        }
        node = node.parentElement;
      }
      return closed;
    }
    var notice = document.querySelector('#app>.notice-band, #app>#track>.notice-band');
    var now = notice && buttons.find(function (b) { return notice.contains(b) && candidate(b); });
    if (!now && prefer !== false) {
      var choices = prefer === undefined ? buttons : Array.isArray(prefer) ? prefer : [prefer];
      now = choices.find(candidate);
    }
    now = now || null;
    buttons.forEach(function (b) { b.classList.toggle('subdued', b !== now); });
    return now;
  }

  /* ---------- 交給 Zero 的事：首頁、回饋卡、紀錄頁輸入清單共用的顯示。狀態一律取自伺服器（dash-lib 的 inputStatus），這裏只負責畫 ---------- */
  function zhDay(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? (+m[2]) + ' 月 ' + (+m[3]) + ' 日' : ''; }
  var TAG_CLS = { working: '', failed: 'eff', awaiting: 'ai', updated: 'mint', noeffect: '', withdrawn: '' };
  // 來自討論的一件事：標題前綴「來自與 Zero 的討論：」與旁邊的標籤重複，只留標籤
  function inputTitle(v) {
    var raw = String(v.title || v.file || v.filename || v.name || '');
    if (/\.md$/i.test(raw)) {
      var kinds = [v.type, v.kind, v.op, v.via].filter(function (x) { return typeof x === 'string' && x.trim(); }).map(function (x) { return x.trim().toLowerCase(); });
      var specific = kinds.filter(function (x) { return ['note', 'event', 'doc', 'debrief', 'adhoc', 'order'].indexOf(x) < 0; });
      var isFix = specific.length ? specific.indexOf('inputfix') >= 0 : /-note-inputfix\.md$/i.test(raw);
      return isFix ? U.b10InputFixPending : U.b10NotePending;
    }
    var t = N.fix(raw); return v.source === 'chat' ? t.replace(/^來自與 Zero 的討論[：:]\s*/, '') : t;
  }
  function inputTag(v) { return el('span', { cls: 'tag ' + (TAG_CLS[(v.moneyNotRecorded || (v.status && v.status.moneyNotRecorded)) ? 'noeffect' : v.status.code] || ''), 'data-state': v.status.code }, U[v.status.tag]); }
  // 一行摘要：按狀態寫；附件數放前面
  function inputLine(v) {
    var s = v.status, line;
    if (s.code === 'awaiting') line = s.open < s.total ? N.t('inLineAwaiting', { n: s.total, m: s.open }) : N.t('inLineAwaitingAll', { n: s.total });
    else if (s.code === 'working') line = s.retryQueued ? U.inLineRetryQueued : s.retrying ? U.inLineRetrying : s.queued ? U.inLineQueued : s.applying ? U.inLineApplying : s.packGone ? U.inLinePackGone : s.pausedWaiting ? U.inLinePausedWait : s.aiWaiting ? U.inLineAiWait : U.inLineWorking;
    else if (s.code === 'failed') line = s.sourceGone ? U.inLineSourceGone : s.error ? U.reason + '：' + N.fix(s.error) : U.inLineFailed;
    else if (s.code === 'withdrawn') line = U.r37LineWithdrawn;
    // J6（需求 H03）：只貼收據文字而不齊時，寫明缺哪幾樣（伺服器交回 moneyMissing）及補救方法
    else if ((s.code === 'updated' || s.code === 'noeffect') && (v.moneyNotRecorded || (v.status && v.status.moneyNotRecorded))) line = v.moneyMissing && v.moneyMissing.length ? N.t('mnyNotRecordedMissing', { f: v.moneyMissing.map(function (k) { return U['mnyField' + k]; }).filter(Boolean).join('、') }) : U.mnyNotRecorded;
    else if (s.code === 'noeffect') line = N.fix(v.reason) || U.eventNoChange;
    else line = v.effects.filter(function (e) { return e.how !== 'skip' && (s.code !== 'updated' || !e.reverted); }).map(function (e) { return e.targetKind === 'followUp' && e.dueAt ? N.t('fbFollowUp', { d: zhDay(e.dueAt), t: N.fix(e.text) }) : e.before && e.after ? N.fix(e.text) + '：' + e.before + ' → ' + e.after : N.fix(e.text); }).filter(Boolean).join('；') || (s.code === 'updated' ? U.inStUpdated : U.fbRecorded);
    return (v.files.length ? N.t('inFilesN', { n: v.files.length }) + ' · ' : '') + clip(line, 120);
  }
  var LINK_ERR = { 'not-shared': 'linkErr_notShared', 'not-found': 'linkErr_notFound', 'too-big': 'linkErr_tooBig', timeout: 'linkErr_timeout', 'blocked-redirect': 'linkErr_blocked', network: 'linkErr_network', 'too-many': 'linkErr_tooMany' };
  function fileHref(v, f, text) { return '/api/input-file?id=' + encodeURIComponent(v.id) + '&n=' + f.n + (text ? '&text=1' : ''); }
  // 附件列表：每份「開啟」連結＋類型判定；Google 連結附件顯示「名稱（類型 · 日期讀取）」加「開啟存檔」「原連結」「重新讀取」；讀不到的連結按原因寫固定字句
  function attachList(v, opts) {
    var box = el('div', { id: 'att-' + v.id }), ul = el('ul', { cls: 'attach-list' });
    (v.files || []).forEach(function (f) {
      var li = el('li', { 'data-file': f.name });
      if (f.url) {
        var gk = { 'google-doc': 'gk_doc', 'google-sheet': 'gk_sheet', 'google-slides': 'gk_slides' }[f.gkind] || 'gk_doc';
        li.append(el('span', { cls: 'attach g' }, N.t('attGoogle', { n: f.name.replace(/\.[A-Za-z0-9]+$/, ''), k: U[gk], d: zhDay(f.readOn) })),
          el('span', { cls: 'att-acts' }, f.openable ? el('a', { href: fileHref(v, f), target: '_blank', rel: 'noopener noreferrer' }, U.attOpenSnap) : null,
            el('a', { href: f.url, target: '_blank', rel: 'noopener noreferrer' }, U.attOrigin),
            opts && opts.reread ? el('button', { type: 'button', cls: 'btn link', 'data-reread': f.n, onclick: function (ev) {
              // 真的叫伺服器重新讀取，並照實顯示結果（主線全面審查 2026-11-12：去掉假承諾）
              var b = ev.currentTarget; b.disabled = true;
              send('/api/input-reread', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: v.id, n: f.n }) })
                .then(function (j) { toast((j && j.message) || U.rereadOk); }, function (e) { toast(why(e)); })
                .then(function () { b.disabled = false; });
            } }, U.attReread) : null));
      } else {
        li.append(el('span', { cls: 'attach' }, f.name),
          el('span', { cls: 'att-acts' }, f.openable ? el('a', { href: fileHref(v, f), target: '_blank', rel: 'noopener noreferrer', 'data-open': f.n }, U.attOpen) : null,
            f.hasText ? el('a', { href: fileHref(v, f, true), target: '_blank', rel: 'noopener noreferrer' }, U.attOpenText) : null),
          el('span', { cls: 'att-note' }, N.fileJudge(f.name, IMGS)));
      }
      ul.append(li);
    });
    if (ul.children.length) box.append(ul);
    (v.linkErrors || []).forEach(function (x) { box.append(el('p', { cls: 'att-err', 'data-link-error': x.reason }, clip(x.url, 70) + '　', U[LINK_ERR[x.reason] || 'linkErr_network'])); });
    return box;
  }

  // F02、F04 共用：原因與說明依資料顯示，只有連結按類型選擇。
  function renderAffected(list, f02, opts) {
    if (!Array.isArray(list) || !list.length) return null;
    var paths = { milestone: '/dashboard/path', task: '/dashboard/path', todo: '/dashboard/path', assumption: '/dashboard/brain', actor: '/dashboard/brain/pipeline', nextAction: '/#next-action', money: '/dashboard/money' };
    return el('section', { id: 'amend-affected', style: opts && opts.withdrawal ? 'margin-top:12px;padding:12px 14px;border:1px solid rgba(239,179,127,.5);border-left:3px solid var(--wait);border-radius:12px' : '' }, el(opts && opts.withdrawal ? 'h3' : 'p', null, opts && opts.typeBlocked ? U.r15TypeBlockedList : f02 ? U.f02Affected : U.amAffected), el('ul', null, list.map(function (item) {
      var x = item && typeof item === 'object' && !Array.isArray(item) ? item : {};
      var title = N.fix(typeof x.title === 'string' && x.title.trim() ? x.title : typeof x.name === 'string' && x.name.trim() ? x.name : U.amUnnamed);
      if (opts && opts.withdrawal && x.kind === 'nextAction' && title === '\u4e0b\u4e00\u500b\u52d5\u4f5c') title = U.u02NextAction;
      var reason = x.why === 'manual' ? U.affectedManual : x.why === 'older' ? U.affectedOlder : x.why === 'changed' ? (f02 ? U.f02AffectedChanged : U.amChanged) : x.why === 'missing' ? U.amItemMissing : '';
      var detail = typeof x.detailKey === 'string' && typeof N.ui[x.detailKey] === 'string' ? N.t(x.detailKey, x.detailVars && typeof x.detailVars === 'object' ? x.detailVars : {}) : typeof x.detail === 'string' ? x.detail : '';
      if (typeof x.detailKey === 'string' && typeof N.ui[x.detailKey] === 'string' && /[{}]/.test(detail)) detail = typeof x.detail === 'string' && !/[{}]/.test(x.detail) ? x.detail : '';
      var known = typeof x.kind === 'string' && Object.prototype.hasOwnProperty.call(paths, x.kind);
      if (opts && opts.typeBlocked) return el('li', null, known ? el('a', { href: paths[x.kind] }, title) : title);
      if (opts && opts.withdrawal && x.why === 'changed') reason = U.r15WithdrawChanged;
      else if (opts && opts.withdrawal && !reason && !detail) reason = U.affectedManual;
      if (typeof x.detailKey === 'string' && typeof N.ui[x.detailKey] === 'string') reason = '';
      if (x.kind === 'actor' && x.detailKey === 'f03AliasKept' && typeof (x.detailVars || {}).alias === 'string' && x.detailVars.alias) {   // 沒有別名字句的舊紀錄不出按鈕（移除必定失敗）
        var aliasRow = el('li', { 'data-f03-alias': '' }, el('b', null, title), detail ? el('p', null, N.fix(detail)) : null);
        var aliasMessage = el('p', { role: 'status' });
        var aliasKeep = el('button', { type: 'button', cls: 'btn', onclick: function () { aliasRow.remove(); } }, U.f03AliasKeep);
        var aliasRemove = el('button', { type: 'button', cls: 'btn', onclick: function () {
          aliasKeep.disabled = aliasRemove.disabled = true;
          send('/api/founder-op', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op: 'actorAliasRemove', target: x.id, value: { alias: (x.detailVars || {}).alias } }) }).then(function () { aliasRow.textContent = U.f03AliasRemoved; }, function (e) { aliasKeep.disabled = aliasRemove.disabled = false; aliasMessage.textContent = why(e); });
        } }, U.f03AliasRemove);
        aliasRow.append(el('p', { cls: 'small muted pc-only' }, U.f03AliasRemoveNote), el('div', { cls: 'foot pc-only' }, aliasKeep, aliasRemove), aliasMessage); return aliasRow;
      }
      if (x.kind === 'term' && x.detailKey === 'f03AliasKept') return el('li', null, title, detail ? ' ' + N.fix(detail) : '', el('p', null, U.f03TermAliasNote));
      if (x.restoreOp && typeof x.restoreOp === 'object' && !Array.isArray(x.restoreOp)) {
        var row = el('li', { 'data-f03-affected': '' }, el('b', null, title), reason ? el('p', null, reason) : null, detail ? el('p', null, N.fix(detail)) : null);
        // J5 單元 H：值要白話——假設級別寫名稱；清單逐項列出；物件取其文字，取不到寫「多項資料」，不顯示大括號原文
        function plain(v) { return v == null ? '' : typeof v === 'object' ? String(v.text || v.title || v.name || v.short || v.line || '') : String(v); }
        function value(v) { var g = x.kind === 'assumption' ? ['guess', 'said', 'did', 'paid', 'stuck'].indexOf(v) : -1; if (g >= 0 && N.dash && N.dash['ev_' + g]) return N.dash['ev_' + g]; if (v == null || v === '' || Array.isArray(v) && !v.length) return U.f03Empty; var s = Array.isArray(v) ? v.map(plain).filter(Boolean).join('、') : plain(v); return s ? N.fix(s) : U.f03ObjectValue; }
        [[U.f03Before, x.before], [U.f03Wrote, x.wrote], [U.f03Now, x.now]].forEach(function (pair, i) { row.append(el('div', null, opts && opts.withdrawal && i === 1 ? el('s', null, pair[0] + '：' + value(pair[1])) : [el('b', null, pair[0] + '：'), opts && opts.withdrawal && i === 2 ? el('span', { style: 'color:var(--mint)' }, value(pair[1])) : value(pair[1])])); });
        var message = el('p', { role: 'status' });
        var keep = el('button', { type: 'button', cls: 'btn', style: 'min-height:44px', onclick: function () { row.remove(); } }, U.f03Keep);
        var restore = el('button', { type: 'button', cls: 'btn', style: 'min-height:44px', onclick: function () {
          keep.disabled = restore.disabled = true;
          send('/api/founder-op', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(x.restoreOp) }).then(function () { row.remove(); }, function (e) { keep.disabled = restore.disabled = false; message.textContent = why(e); });
        } }, U.f03Restore);
        row.append(el('div', { cls: 'foot pc-only' }, keep, restore), message); return row;
      }
      return el('li', null, known ? el('a', { href: paths[x.kind] }, title) : title, reason ? '：' + reason : '', detail ? ' ' + N.fix(detail) : '');
    })));
  }

  // J3 相片縮圖（創辦人 2026-12-12「可以，只存縮小版」；計劃 evidence/J3/相片縮圖-計劃.md）：會交給 Zero 的五條送出路徑同用。
  // png、jpg、jpeg 長邊超過 PHOTO_EDGE 或大於 PHOTO_BYTES 的，按 EXIF 方向轉正、縮到長邊最多 PHOTO_EDGE、鋪白底存 JPEG（品質 0.9），檔名改 .jpg；
  // 其餘照原檔。讀不到相片（瀏覽器解碼失敗）照送原檔，伺服器照舊把關類型及大小。回 Promise<{ name, data }>（data 為 base64，不含 data: 開頭）。
  // 2,576 px：Claude 讀圖前本身縮到的長邊（官方 vision 說明，Claude 4.7 起）；5 MB：交給 Zero 的相片上限（run.mjs docCap）。
  var PHOTO_EDGE = 2576, PHOTO_BYTES = 5 * 1024 * 1024;
  function readRaw(file, name) {
    return new Promise(function (ok, no) { var reader = new FileReader(); reader.onload = function () { ok({ name: name || file.name, data: String(reader.result).replace(/^data:[^,]*,/, '') }); }; reader.onerror = no; reader.readAsDataURL(file); });
  }
  function decodePhoto(file) {
    function viaImage() { return new Promise(function (ok, no) { var url = URL.createObjectURL(file), im = new Image(); im.onload = function () { URL.revokeObjectURL(url); ok(im); }; im.onerror = function () { URL.revokeObjectURL(url); no(new Error('decode')); }; im.src = url; }); }
    if (!g.createImageBitmap) return viaImage();
    try { return g.createImageBitmap(file, { imageOrientation: 'from-image' }).catch(viaImage); } catch (e) { return viaImage(); }
  }
  function readUpload(file) {
    if (!/\.(png|jpe?g)$/i.test(String(file && file.name || ''))) return readRaw(file);
    return decodePhoto(file).then(function (img) {
      var w = img.naturalWidth || img.width, ht = img.naturalHeight || img.height, edge = Math.max(w, ht);
      if (!edge || (edge <= PHOTO_EDGE && file.size <= PHOTO_BYTES)) { if (img.close) img.close(); return readRaw(file); }
      var k = Math.min(1, PHOTO_EDGE / edge), cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(ht * k));
      var cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.imageSmoothingQuality = 'high'; cx.drawImage(img, 0, 0, cv.width, cv.height);
      if (img.close) img.close();
      return new Promise(function (ok) { cv.toBlob(ok, 'image/jpeg', 0.9); }).then(function (blob) {
        return blob ? readRaw(blob, String(file.name).replace(/\.(png|jpe?g)$/i, '') + '.jpg') : readRaw(file);
      });
    }).catch(function () { return readRaw(file); });   // 解碼或畫布任何一步出錯都照送原檔
  }

  g.SOS_DESK = {
    readUpload: readUpload,
    waitCard: waitCard, updateWaitCard: updateWaitCard,
    nextStep: nextStep, nextBlock: nextBlock, oneMain: oneMain, inputTag: inputTag, inputTitle: inputTitle, inputLine: inputLine, inputTimes: inputTimes, retryControl: retryControl, attachList: attachList, zhDay: zhDay,
    giveState: GIVE_STATE, giveComposing: function () { return GIVE_COMPOSING; }, mountGiveSlot: mountGiveSlot, restoreGiveFocus: restoreGiveFocus, openGive: function (kind, preset) { return !!(GIVE_NODE && GIVE_NODE.isConnected && GIVE_NODE.giveOpen && GIVE_NODE.giveOpen(kind, preset)); },
    shell: shell, header: header, note: note, devices: devices, certFailNote: certFailNote, onPhone: ON_PHONE, title: title, feedbackDialog: feedbackDialog, feedbackPrompt: feedbackPrompt, nav: function (page, pending) { return toolbar((PAGE[page] || [page])[0], { pending: pending || 0 }); },
    markInner: markInner, liveLines: liveLines, intro: intro, introCard: introCard, logFilters: logFilters, aiTele: aiTele, update: update, setConn: setConn, bars: bars, placeBars: placeBars, livePulse: livePulse, provide: provide, odo: odo, setOdo: setOdo, toast: toast, watchHelp: watchHelp,
    renderAffected: renderAffected, send: send, why: why, netError: netError, apiError: apiError,
    work: function () { return ST.work; },
    paused: function () { return !!ST.paused; }, fx: function () { return !!ST.fx; }, reduced: !!REDUCED,
    onPause: function (f) { ST.cbs.pause.push(f); }, onFx: function (f) { ST.cbs.fx.push(f); }, onRefresh: function (f) { ST.cbs.refresh.push(f); },
    readNow: function () { ST.readAt = Date.now(); }, tabs: GROUPS, href: HREF, tabName: tabName
  };
})(globalThis);
