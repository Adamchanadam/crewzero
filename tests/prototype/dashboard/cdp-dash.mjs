// 營運監察台瀏覽器測試（假 AI、示範資料）：深連、對話框、時間線、看板篩選、兩個產品互相入口、達成特效、CrewZero 交要求全程、手機闊度
// 用法：node cdp-dash.mjs <chrome> <輸出資料夾> <原型資料夾> <假 adapter> <port>
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { freshTestOut } from '../lib/out-guard.mjs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { usePass } from '../lib/testkit.mjs';
const [CHROME, OUT, PROTO, ADAPTER, PORT] = process.argv.slice(2);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = []; const ok = (n, p, i) => results.push({ name: n, pass: !!p, info: p ? undefined : i });
freshTestOut(OUT); fs.mkdirSync(OUT, { recursive: true });
const DATA = path.join(OUT, 'data');
const { seedDemo } = await import(pathToFileURL(path.join(PROTO, 'demo-seed.mjs')).href);
const kit = await import(new URL('../lib/testkit.mjs', import.meta.url).href);
seedDemo(DATA, { reset: true });
await kit.certifyDirect(DATA, PROTO, ADAPTER);
const BASE = `http://127.0.0.1:${PORT}/`;
const srv = spawn(process.execPath, [path.join(PROTO, 'server.mjs'), '--port', PORT], { cwd: PROTO, env: { ...process.env, SOS_DATA: DATA, SOS_ADAPTER: ADAPTER }, stdio: 'ignore' });
await usePass(BASE);
for (let i = 0; i < 40; i++) { try { if ((await fetch(BASE + 'api/status')).ok) break; } catch { } await sleep(250); }
const cport = 9441;
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', `--remote-debugging-port=${cport}`, `--user-data-dir=${path.join(OUT, 'profile')}`, 'about:blank'], { stdio: 'ignore' });
async function json(u) { for (let i = 0; i < 60; i++) { try { const r = await fetch(u); if (r.ok) return await r.json(); } catch { } await sleep(250); } throw new Error('devtools'); }
const pg = (await json(`http://127.0.0.1:${cport}/json/list`)).find(t => t.type === 'page');
const ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r; });
let seq = 0; const pend = new Map(); const errors = [];
ws.onmessage = m => {
  const d = JSON.parse(m.data);
  if (d.id && pend.has(d.id)) { const p = pend.get(d.id); pend.delete(d.id); d.error ? p.rej(new Error(JSON.stringify(d.error))) : p.res(d.result); }
  if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
};
const send = (method, params = {}) => new Promise((res, rej) => { const i = ++seq; pend.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
await usePass(BASE, { send });
const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(e + ' -> ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text)); return r.result.value; };
const has = sel => ev(`!!document.querySelector(${JSON.stringify(sel)})`);
const text = sel => ev(`(document.querySelector(${JSON.stringify(sel)})||{}).innerText||''`);
async function click(sel) {
  await ev(`document.querySelector(${JSON.stringify(sel)}).scrollIntoView({block:'center'})`); await sleep(150);
  const r = await ev(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', buttons: 1, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(500);
}
async function waitFor(fn, ms = 20000) { const t = Date.now(); while (Date.now() - t < ms) { try { const v = await fn(); if (v) return v; } catch { } await sleep(400); } return null; }
async function go(u, w = 1440, h = 900) { await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 600 }); await send('Page.navigate', { url: BASE + u }); await sleep(1600); }
await send('Page.enable'); await send('Runtime.enable');
try {
  await go('dashboard');
  // 聯絡人頁眉題：保持原字句；手機各段不拆字，桌面保持一行。
  for (const width of [390, 1440]) {
    await go('dashboard/brain/pipeline', width, 900);
    const crumbs = await waitFor(() => ev(`(()=>{const e=document.querySelector('#desk-head .ident .eyebrow'),s=e&&[...e.querySelectorAll('.crumb-seg')],d=window.SOS_NAMES.dash;if(!e||s.length!==4)return null;return {text:e.textContent,parts:s.map(x=>x.textContent),expectedParts:[d.shell,d.navRun,d.brain,d.brain_pipeline],expected:[d.shell,d.navRun,d.brain,d.brain_pipeline].join(' · '),rects:s.map(x=>x.getClientRects().length),tops:s.map(x=>x.getBoundingClientRect().top)}})()`));
    ok('聯絡人頁眉題字句及各段不斷行：' + width, !!crumbs && crumbs.text === crumbs.expected && crumbs.parts.every((s, i) => s === crumbs.expectedParts[i]) && crumbs.rects.every(n => n === 1), crumbs);
    if (width === 1440) ok('聯絡人頁眉題桌面一行', !!crumbs && crumbs.tops.every(y => y === crumbs.tops[0]), crumbs);
  }
  await go('dashboard');
  // 一個殼（決定二十五）：CrewZero 同監察台同一列導航，待決事項分頁就係去 CrewZero 嘅入口
  ok('公司現況：導航有待決事項分頁（CrewZero）', await ev(`document.querySelector('nav.tabs a[data-tab="pending"]').getAttribute('href')==='/'`));
  ok('示範標記顯示', (await text('#sample')).includes('示範資料'));
  // CrewZero 重畫頁頭時示範標記一直喺度：連續 11 秒（跨兩次讀回）頁頭高度不變，整頁唔跳
  await go('');
  const headRows = await ev(`new Promise(res=>{const seen=new Set();const t=setInterval(()=>{const a=document.querySelector('#desk-head');seen.add(a?(document.querySelector('#sample')?'有標記 ':'冇標記 ')+Math.round(a.getBoundingClientRect().height):'冇頁頭')},50);setTimeout(()=>{clearInterval(t);res([...seen].join(' | '))},11000)})`);
  ok('CrewZero 頁頭穩定：示範標記不會消失再出現', /^有標記 \d+$/.test(headRows), headRows);
  // 第三版公司現況：完整路徑圖喺業務路徑頁（方案 B），公司現況係壓縮條
  await go('dashboard/path');
  ok('路徑圖（業務路徑頁）：已確認、試行、AI 建議、已撤都有', await ev(`document.querySelectorAll('#pmap .pnode').length>=7 && !!document.querySelector('#pmap .pbadge') && !!document.querySelector('#pmap .pcap') && !!document.querySelector('#pmap .plab.retired')`));
  await go('dashboard');
  ok('壓縮條：全部、每站一格、其他工作；有下一個對外動作小旗', await ev(`document.querySelector('.st-stage[data-scope="all"]')&&document.querySelector('.st-stage[data-scope="other"]')&&document.querySelectorAll('.stages .st-stage').length>=4&&!!document.querySelector('.strip-cap .flag')`));
  // 新版首頁（設計稿 2026-10-28）：待你處理只列三個數同首項，首項得一個主入口去 CrewZero
  ok('待你處理：三個數、首項一個入口去 CrewZero', await ev(`(()=>{const a=[...document.querySelectorAll('#needs #todo a')];return document.querySelectorAll('#needs .needn').length===3 && a.length===1 && /^\\/#\\/ask\\//.test(a[0].getAttribute('href'))})()`), await text('#needs'));
  ok('監察台沒有題目包作答表格，頁頂交給 Zero 收起', await ev(`!!document.querySelector('#give-open') && !!document.querySelector('#tell-form') && document.querySelector('#tell-form').hidden && !document.querySelector('#app form, #app input[type=radio], #app textarea, #ask-form, #ask-questions')`));
  // 示範今日唯一一項係 21:00 AI 開工；過咗 21:00 會變明日；未來兩星期日程已搬去業務路徑頁
  await go('dashboard/path');
  ok('未來兩星期（業務路徑頁）：有逾期同今日（21:00 後係明日）', (await text('#schedule-panel #schedule')).includes('已逾期') && /今日|明日/.test(await text('#schedule-panel #schedule')));
  await go('dashboard');
  ok('十格模組齊、有工作中', await ev(`document.querySelectorAll('.module').length===10 && !!document.querySelector('.module[data-activity="working"]')`));
  await go('dashboard/path');
  await click('#pmap .pnode[aria-label^="1："]');
  ok('點路徑圖節點：開里程碑詳情', (await text('#modal')).includes('完成標準') && (await text('#modal')).includes('深度五問'));
  await click('#modal-close');
  await click('#pmap .pcap button');
  ok('比較：路線比較八欄', await ev(`document.querySelectorAll('#modal .cmp tbody tr').length===8`) && (await text('#modal')).includes('採用後會'));
  await click('#modal-close');
  await go('dashboard');
  // 分類索引嘅格係掣：先開模組對話框，再撳入面第一份產出
  await click('.module[data-mod="artifacts"]');
  await click('#modal .mb a');
  ok('產出物件：打開 AI 產出（Markdown 排版）', await waitFor(async () => (await text('#modal')).includes('工房合作一頁簡介')));
  await click('#modal-close');
  await click('.stages .st-stage:nth-of-type(2)');
  ok('範圍（壓縮條）：揀一站後只顯示呢站', (await ev('location.hash')).length > 1 && await ev(`document.querySelector('.st-stage[aria-pressed="true"]').getAttribute('data-scope')!=='all'`));
  // 深連 #里程碑 預選範圍
  await go('dashboard#m4');
  await click('.module[data-mod="now"]');
  ok('深連 #m4 預選收款寄送', await ev(`document.querySelector('.st-stage[aria-pressed="true"] b').textContent==='收款寄送'`) && (await text('#modal')).includes('收款寄送'), await text('#modal'));
  await click('#modal-close');
  // 業務路徑：時間線
  await go('dashboard/path');
  ok('業務路徑：只有一個入口「告訴 Zero 一件事」，去首頁的盒', await ev(`[...document.querySelectorAll('#reqbar a')].map(a=>a.getAttribute('href')+'|'+a.textContent.trim()).join()==='/#quick-input|交給 Zero 一件事 →'`), await ev(`[...document.querySelectorAll('#reqbar a')].map(a=>a.getAttribute('href')+'|'+a.textContent.trim()).join()`));
  await click('#view-timeline');
  ok('時間線：有今日線、試行期、目標日、決定期限、訪問日', await ev(`!!document.querySelector('.tl-today') && !!document.querySelector('.tl-bar') && document.querySelectorAll('.tl-dia').length>=4 && !!document.querySelector('.tl-dl.od') && document.querySelectorAll('.tl-iv').length>=4`));
  ok('時間線：冇日子嘅站放「未定日期」', (await text('#undated')).includes('首批續訂'));
  // 團隊：看板
  await go('dashboard/team');
  ok('看板七欄（六個狀態＋里程碑以外）', await ev(`document.querySelectorAll('#kanban .kcol').length===7 && !!document.querySelector('#kanban .kcol[data-col="adhoc"]')`));
  ok('看板唯讀：冇拖拉', await ev(`!document.querySelector('[draggable="true"]')`));
  const allCards = await ev(`document.querySelectorAll('#kanban .kcol:not([data-col="adhoc"]) .kcard').length`);
  await ev(`(()=>{const s=document.querySelector('#kb-ms');s.value='m1';s.dispatchEvent(new Event('change'))})()`); await sleep(500);
  const m1Cards = await ev(`document.querySelectorAll('#kanban .kcol:not([data-col="adhoc"]) .kcard').length`);
  ok('看板按里程碑篩選', m1Cards > 0 && m1Cards < allCards, { allCards, m1Cards });
  ok('里程碑以外唔受篩選影響', await ev(`document.querySelectorAll('#kanban .kcol[data-col="adhoc"] .kcard').length===3`));
  await ev(`(()=>{const s=document.querySelector('#kb-ms');s.value='all';s.dispatchEvent(new Event('change'))})()`); await sleep(500);
  const f1 = await text('.kcard[data-task="f1"]');
  ok('工作卡：你要做、等候中、等候乜、優先原因、完成需你確認', ['你要做', '等候中', '等候：工作「工房丙簽約前資料包」完成', '優先：4 日後到期', '完成需你確認'].every(s => f1.includes(s)), f1);
  ok('外部回覆附預計日期', (await text('.kcard[data-task="t4"]')).includes('工房丙回覆：可否增加供應量（預計'));
  ok('可進行嘅卡有標', (await text('.kcard[data-task="t3"]')).includes('可進行'));
  await ev(`(()=>{const s=document.querySelector('#kb-owner');s.value='founder';s.dispatchEvent(new Event('change'))})()`); await sleep(500);
  ok('篩「你要做」：只剩你嘅現實行動', await ev(`(()=>{const c=[...document.querySelectorAll('#kanban .kcard')];return c.length===8&&c.every(x=>x.classList.contains('mine'))})()`));
  await go('dashboard/path');
  ok('路徑圖（業務路徑頁）：兩站並行有標（經你確認）', (await text('#parallel-band')).includes('並行 2／2') && (await text('#parallel-band')).includes('經你確認'));
  await go('dashboard');
  await click('.module[data-mod="now"]');
  ok('目前工作：顯示你下一個行動', (await text('#modal')).includes('你下一個行動'), await text('#modal'));
  await click('#modal-close');
  await go('dashboard/path');
  ok('日程（業務路徑頁）：你要做嘅行動有日子', (await text('#schedule')).includes('你要做') && (await text('#schedule')).includes('見工房丙簽供貨協議'));
  await go('dashboard/path'); await click('#view-timeline');
  ok('時間線：兩站進行期間重疊、你的行動有標', await ev(`document.querySelectorAll('.tl-act').length===2 && document.querySelectorAll('.tl-you').length>=2`));
  // 紀錄、系統
  await go('dashboard/log');
  ok('紀錄：事件清單（每頁 8 項）同搜尋', await ev(`document.querySelectorAll('#log-rows .row-item').length===8 && !!document.querySelector('input[type=search]')`));
  await go('dashboard/system');
  ok('系統：AI 工具同前往設定', await ev(`document.querySelector('#sys-setup').getAttribute('href')==='/#/setup'`));
  // 達成特效：只由慶祝紀錄觸發；單純讀回差異不播
  await go('dashboard');
  const st = JSON.parse(fs.readFileSync(path.join(DATA, 'ledger', 'state.json'), 'utf8'));
  st.milestones.find(m => m.id === 'm1').state = 'done';
  st.celebrations = { kinds: {}, entries: [{ id: 'cele-dash-1', level: 3, kind: 'milestone', title: '測試站', grade: 'said', gradeName: '口頭表示', nextGradeName: '實際行動', stage: '測試站', nextStage: '', at: '2026-11-05T12:00:00' }] };
  fs.writeFileSync(path.join(DATA, 'ledger', 'state.json'), JSON.stringify(st, null, 2));
  ok('里程碑完成：慶祝紀錄到達時播一次達成特效', await waitFor(() => has('#cz-cele-stage'), 9000));
  await go('dashboard');
  ok('重新載入唔重播', !(await has('#cz-cele-stage')));
  if (await has('#cz-cele-card button')) await ev(`document.querySelector('#cz-cele-card button').click()`);
  // 首頁「告訴 Zero 一件事」：頁頭導航有公司現況分頁；交一件臨時工作全程
  await go(''); await waitFor(() => has('nav.tabs a[data-tab="overview"]')); // 三份測試並行時首頁要多於 1.6 秒才畫好：等導航出現才核對
  ok('首頁同一列導航有公司現況分頁', await ev(`document.querySelector('nav.tabs a[data-tab="overview"]').getAttribute('href')==='/dashboard'`));
  ok('頁頂入口收起，提供兩個可選提示', await has('#quick-adhoc') && await has('#quick-order') && (await ev(`document.querySelector('#tell-form').hidden`)), await text('#tell-intents'));
  await click('#give-open');
  ok('展開後說明完整，Google 連結欄先隱藏', await ev(`document.querySelector('#tell-intro').textContent===window.SOS_NAMES.ui.giveLead && document.querySelector('.give-link-fields').hidden && !!document.getElementById('give-link-open')`));
  await click('#give-link-open');
  ok('按加 Google 連結才顯示輸入欄', await ev(`!document.querySelector('.give-link-fields').hidden && document.activeElement.id==='quick-link'`));
  await click('#quick-adhoc');
  ok('選「請 Zero 做一件事」後顯示選取狀態', await ev(`!document.querySelector('#tell-form').hidden && document.querySelector('#quick-adhoc').getAttribute('aria-pressed')==='true' && document.querySelector('#quick-order').getAttribute('aria-pressed')==='false'`), await text('#tell-form'));
  await ev(`(()=>{const original=window.fetch;window.__giveRequests=[];window.fetch=function(url,opts){if(String(url).includes('/api/intake')&&opts&&opts.body)window.__giveRequests.push(JSON.parse(opts.body));return original.apply(this,arguments)}})()`);
  await ev(`document.querySelector('#quick-text').focus()`); await send('Input.insertText', { text: '幫我擬一張聖誕咖啡禮盒推廣頁，下星期五前要。' });
  await click('#quick-send');
  ok('交咗：顯示已收到，並有「查看回饋」', await waitFor(async () => (await text('.give-receipt')).includes('已收到') && await has('#quick-track'), 20000), await text('#quick-note'));
  ok('選「請 Zero 做一件事」送出 adhoc；沒有選日期時不帶日期', await ev(`window.__giveRequests.length===1 && window.__giveRequests[0].type==='adhoc' && !('date' in window.__giveRequests[0])`), await ev(`window.__giveRequests.map(x=>x.type)`));
  ok('回條保留收起框、本地粗體時間及內容摘要', await ev(`(()=>{const r=document.querySelector('.give-receipt'),b=r&&r.querySelector('b'),s=window.SOS_DESK.giveState.sent,d=s&&new Date(s.at),pad=n=>String(n).padStart(2,'0');return !!r&&!r.hidden&&!!b&&b.textContent===window.SOS_NAMES.t('giveReceivedTime',{t:(d.getMonth()+1)+' 月 '+d.getDate()+' 日 '+pad(d.getHours())+':'+pad(d.getMinutes())})&&r.textContent.includes('幫我擬一張聖誕咖啡禮盒')&&!document.querySelector('.give-bar').hidden})()`));
  const recentInput = await waitFor(() => ev(`(()=>{const d=document.querySelector('#recent-inputs'),li=[...document.querySelectorAll('#recent-list li')].find(x=>x.textContent.includes('聖誕咖啡禮盒推廣頁'));return d&&li?{id:li.dataset.input,details:d.tagName==='DETAILS',open:d.open,rows:d.querySelectorAll('#recent-list li').length,feedback:!!li.querySelector('[data-feedback]'),answer:!!li.querySelector('[data-answer]')}:null})()`), 40000);
  ok('交咗：「最近交給 Zero 的事」收起、最多三行，這一件只有「查看回饋」', recentInput && recentInput.details && !recentInput.open && recentInput.rows <= 3 && recentInput.feedback && !recentInput.answer, recentInput);
  const answerPack = await waitFor(async () => {
    const home = await (await fetch(BASE + 'api/home')).json();
    const input = (home.inputs || []).find(x => x.id === (recentInput || {}).id);
    return input && input.packId ? input.packId : null;
  }, 40000);
  const answerHref = answerPack && await waitFor(() => ev(`(()=>{const r=document.querySelector('[data-todo="${answerPack}"]'),a=r&&r.querySelector('a[href^="#/ask/"]')||Array.from(document.querySelectorAll('#u04-optional a[href^="#/ask/"]')).find(x=>x.getAttribute('href').startsWith('#/ask/${answerPack}/'));if(a&&a.closest('details'))a.closest('details').open=true;return a&&a.getAttribute('href')})()`), 40000);
  ok('AI 擬好問題後，作答入口留在待決清單或可再補充', typeof answerHref === 'string' && answerHref.startsWith('#/ask/'), answerHref);
  await go(answerHref || '#/');
  // 84 之後直接交的『請 Zero 做一件事』整理成確認單，題目由 Zero 擬，不再含固定字眼
  ok('由待決事項的入口可打開確認單並可作答（84 之後交辦整理成確認單）', await waitFor(async () => (await ev('location.hash')).startsWith('#/ask/') && await ev("!!document.querySelector('#u02-grasp') && document.body.innerText.includes('聖誕咖啡禮盒推廣頁') && !!document.querySelector('#go-main') && !document.querySelector('#go-main').disabled")));
  // 監察台即時見到臨時工作
  await go('dashboard/team');
  ok('監察台看板：里程碑以外見到新臨時工作', (await text('#kanban .kcol[data-col="adhoc"]')).includes('測試推廣單張'));
  // 其他頁送出後即使外殼尚未登記，重新載入的回饋仍顯示處理中並重試。
  await go('dashboard'); await click('#give-open'); await click('#quick-adhoc');
  await ev(`window.__crossCalls=[];window.__crossFetch=window.fetch;window.fetch=function(u,o){if(String(u).includes('/api/intake') && o && o.body)window.__crossCalls.push(JSON.parse(o.body));return window.__crossFetch.apply(this,arguments)}`);
  await ev(`document.querySelector('#quick-text').value='跨頁回饋測試';document.querySelector('#quick-text').dispatchEvent(new Event('input',{bubbles:true}))`);
  await click('#give-link-open'); await ev(`document.querySelector('#quick-link').value='https://example.com/bad';document.querySelector('#quick-link').dispatchEvent(new Event('input',{bubbles:true}))`); await click('#quick-send');
  ok('未加入的無效連結阻止送出並顯示原因', await ev(`document.querySelector('#quick-note').textContent===window.SOS_NAMES.ui.tellLinkBad && window.__crossCalls.length===0`));
  await ev(`document.querySelector('#quick-link').value='https://docs.google.com/document/d/test';document.querySelector('#quick-link').dispatchEvent(new Event('input',{bubbles:true}))`); await click('#quick-send');
  const crossHref = await waitFor(() => ev(`document.querySelector('#quick-track')?.getAttribute('href')`), 20000);
  ok('未按加入的有效 Google 連結隨送出記錄', !!crossHref && await ev(`window.__crossCalls.length===1 && window.__crossCalls[0].text.includes('https://docs.google.com/document/d/test') && window.SOS_DESK.giveState.sent.links.includes('https://docs.google.com/document/d/test')`));
  if (crossHref) {
    const intercept = await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{const old=window.fetch;window.__inputReads=0;window.fetch=function(u,o){if(String(u).includes('/api/input?id=')){window.__inputReads++;return Promise.resolve(new Response('{}',{status:404,headers:{'Content-Type':'application/json'}}))}return old.apply(this,arguments)}})()` });
    await click('#quick-track'); await waitFor(() => ev(`location.hash.startsWith('#/feedback/')`));
    await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: intercept.identifier });
    ok('其他頁送出後的回饋在 404 時顯示處理中並重讀', !!(await waitFor(() => ev(`window.__inputReads>=2 && !document.querySelector('#fb-missing') && !!document.querySelector('.fb-card, #feedback, [data-step]')`), 12000)));
    await click('#give-open'); await ev(`window.__oldHead=document.querySelector('#desk-head');window.__focusBox=document.querySelector('#quick-text');window.__focusBox.focus();window.__focusBox.value='焦點測試';window.__focusBox.setSelectionRange(1,3)`);
    await sleep(4000);
    ok('回饋重畫後頁頂文字框保留焦點及選取範圍', await ev(`document.querySelector('#desk-head')!==window.__oldHead && document.activeElement===window.__focusBox && document.querySelector('#quick-text')===window.__focusBox && window.__focusBox.selectionStart===1 && window.__focusBox.selectionEnd===3`));
    await ev(`window.__imeHead=document.querySelector('#desk-head');window.__focusBox.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}))`);
    await sleep(4000);
    ok('輸入法選字時延後回饋重畫', await ev(`document.querySelector('#desk-head')===window.__imeHead && document.activeElement===window.__focusBox`));
    await ev(`window.__focusBox.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true}))`);
    ok('選字完畢後才重畫並保留焦點', !!(await waitFor(() => ev(`document.querySelector('#desk-head')!==window.__imeHead && document.activeElement===window.__focusBox`), 6000)));
    await click('#quick-cancel');
  }
  // U01：每頁共用入口及手機展開狀態
  for (const t of ['dashboard', 'dashboard/path', 'dashboard/team', 'proofread.html', '']) {
    await go(t, 390, 844);
    ok('手機頁頂有交給 Zero：' + t, await has('#give-open') && await ev(`document.querySelector('#tell-form').hidden`));
    await click('#give-open');
    ok('手機展開入口不橫向捲動：' + t, await ev(`!document.querySelector('#tell-form').hidden && document.documentElement.scrollWidth<=innerWidth && !!document.querySelector('#quick-date') && document.querySelectorAll('#tell-intents button').length===2`));
  }
  // 手機闊度
  for (const t of ['dashboard', 'dashboard/path', 'dashboard/team']) {
    await go(t, 390, 844);
    const over = await ev(`(()=>{const o=[];document.querySelectorAll('body *').forEach(e=>{const r=e.getBoundingClientRect();if(r.right>391&&r.width>0&&!e.closest('.pmap,.tl,.kb,.tabs,.bg'))o.push(e.className)});return o.slice(0,3)})()`);
    ok('手機闊度冇橫向溢出：' + t, over.length === 0, over);
  }
  await go('dashboard', 390, 844);
  // 新版：模組格只有編號、標題、狀態（細節喺對話框）；作業網畫布唔畫、改線性清單
  ok('手機闊度：模組只列標題同一句狀態、冇光流', await ev(`!document.querySelector('.module .mb') && [...document.querySelectorAll('.module')].every(m=>m.querySelector('.mt')&&m.querySelector('.st')) && getComputedStyle(document.querySelector('#orbit')).display==='none' && getComputedStyle(document.querySelector('#arena-list')).display!=='none'`));
  await go('dashboard/path', 390, 844);
  ok('手機闊度：路徑圖（業務路徑頁）變直排清單', await has('#plist'));
  ok('冇頁面程式錯誤', errors.length === 0, errors);
} catch (e) {
  ok('測試冇出錯', false, String(e.stack || e));
} finally {
  try { await send('Browser.close'); } catch { }
  chrome.kill(); srv.kill();
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 1));
  for (const r of results) if (!r.pass) console.log(JSON.stringify(r));
  console.log(`PASS ${results.filter(r => r.pass).length} / ${results.length}`);
  process.exit(0);
}
