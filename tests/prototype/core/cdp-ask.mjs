// 問題包全鏈驗收（測試用 AI）：命令放 14 條 → 拆兩包 → 首頁 → 答 3 條 → AI 繼續 → 再答 3 條 → AI 用到之前嘅答案
// → 紀錄 → 公司一頁確認後 AI 自己出題 → 答過唔再問 → 手機
// 用法：node cdp-ask.mjs <chrome> <輸出資料夾> <原型資料夾> <假 adapter> <示範 14 條問題包>
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { freshTestOut } from '../lib/out-guard.mjs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { seedCompany, certify, usePass } from '../lib/testkit.mjs';

const [CHROME, OUT, PROTO, ADAPTER, DEMO] = process.argv.slice(2);
const N = createRequire(import.meta.url)(path.join(PROTO, 'names.js'));
freshTestOut(OUT);
fs.mkdirSync(OUT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ok = (name, pass, info) => results.push({ name, pass: !!pass, info });
const DATA = path.join(OUT, 'data');
process.env.SOS_DATA = DATA;
fs.rmSync(DATA, { recursive: true, force: true });

// 一定指定測試埠：沒有 --port 時伺服器會自行揀 438x，曾佔用創辦人的 4381（2026-11-08）
const srv = spawn(process.execPath, [path.join(PROTO, 'server.mjs'), '--port', process.env.CDP_ASK_PORT || '5850'], { cwd: PROTO, env: { ...process.env, SOS_ADAPTER: ADAPTER, SOS_DATA: DATA }, stdio: ['ignore', 'pipe', 'pipe'] });
let srvLog = ''; srv.stdout.on('data', d => { srvLog += d; }); srv.stderr.on('data', d => { srvLog += d; });
let BASE = null;
for (let i = 0; i < 40 && !BASE; i++) {
  await sleep(250);
  const m = /已開：(http:\/\/127\.0\.0\.1:\d+\/)/.exec(srvLog);
  if (m) BASE = m[1];
}
ok('伺服器起到', !!BASE, srvLog.slice(0, 200));
await usePass(BASE);
seedCompany(DATA, PROTO);
await certify(BASE);

// 命令入口：14 條 → 自動拆成 12＋2
const cli = spawnSync(process.execPath, [path.join(PROTO, 'ask.mjs'), DEMO, '--no-open'], { cwd: PROTO, encoding: 'utf8', env: { ...process.env, SOS_DATA: DATA, SOS_PORT: process.env.CDP_ASK_PORT || '5850' } });
ok('命令入口：14 條自動拆成兩包', /（1／2）（共 12 條/.test(cli.stdout) && /（2／2）（共 2 條/.test(cli.stdout), cli.stdout.trim());
ok('命令入口：印出答題網址', /CrewZero：http/.test(cli.stdout));
const bad = path.join(OUT, 'bad.json');
fs.writeFileSync(bad, JSON.stringify({ format: 'startup-os.ask/0.1', title: '壞', questions: [{ id: 'x', ask: '？', kind: 'text', value: '', why: '' }] }));
const cli2 = spawnSync(process.execPath, [path.join(PROTO, 'ask.mjs'), bad, '--no-open'], { cwd: PROTO, encoding: 'utf8', env: { ...process.env, SOS_DATA: DATA, SOS_PORT: process.env.CDP_ASK_PORT || '5850' } });
ok('命令入口：唔合規格就退回並講原因', cli2.status === 1 && /不符合規格/.test(cli2.stdout) && /缺少 Zero 建議答案/.test(cli2.stdout), cli2.stdout.trim());

// Chrome 除錯埠：預設不變；可用 CDP_ASK_CHROME_PORT 指定，或在指定了 CDP_ASK_PORT 時用其下一個埠
const cport = Number(process.env.CDP_ASK_CHROME_PORT) || (process.env.CDP_ASK_PORT ? Number(process.env.CDP_ASK_PORT) + 1 : 9371);
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', `--remote-debugging-port=${cport}`, `--user-data-dir=${path.join(OUT, 'profile')}`, 'about:blank'], { stdio: 'ignore' });
async function json(u) { for (let i = 0; i < 60; i++) { try { const r = await fetch(u); if (r.ok) return await r.json(); } catch { } await sleep(250); } throw new Error('devtools'); }
const pg = (await json(`http://127.0.0.1:${cport}/json/list`)).find(t => t.type === 'page');
const ws = new WebSocket(pg.webSocketDebuggerUrl);
await new Promise(r => { ws.onopen = r; });
let seq = 0; const pend = new Map(); const errors = []; let staleIntercept = false, staleReads = [];
ws.onmessage = m => {
  const d = JSON.parse(m.data);
  if (d.id && pend.has(d.id)) { const p = pend.get(d.id); pend.delete(d.id); d.error ? p.rej(new Error(JSON.stringify(d.error))) : p.res(d.result); return; }
  if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
  if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error' && !(staleIntercept && d.params.entry.text.includes('409'))) errors.push(d.params.entry.text);
  if (d.method === 'Network.requestWillBeSent' && d.params.request.url.includes('/api/ask?id=')) staleReads.push(d.params.request.url);
  if (d.method === 'Fetch.requestPaused') { const body=Buffer.from(JSON.stringify({error:'stale',message:'問題包已經更改，請重新開啟頁面再作答。'})).toString('base64'); send('Fetch.fulfillRequest',{requestId:d.params.requestId,responseCode:409,responseHeaders:[{name:'Content-Type',value:'application/json'}],body}).catch(e=>errors.push(String(e))); }
};
const send = (method, params = {}) => new Promise((res, rej) => { const i = ++seq; pend.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
await usePass(BASE, { send });
await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(expr + ' -> ' + r.exceptionDetails.exception?.description); return r.result.value; };
const shot = async (name, full) => { const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: !!full }); fs.writeFileSync(path.join(OUT, name), Buffer.from(r.data, 'base64')); };
  const shotWidth = process.env.CZ_SHOT_DIR && [390, 1440].includes(Number(process.env.CZ_SHOT_W)) ? Number(process.env.CZ_SHOT_W) : undefined;
  async function maybeShot(name, full = true) {
    if (!process.env.CZ_SHOT_DIR) return;
    let timer, cancelled = false;
    try {
      await Promise.race([(async () => {
        await sleep(400);
        for (let i = 0; i < 50 && await ev(`!!document.querySelector('#toast') && document.querySelector('#toast').checkVisibility()`); i++) await sleep(100);
        if (cancelled) return;
        await ev(`(()=>{const t=document.querySelector('#toast');if(t && t.checkVisibility()) t.hidden=true})()`);
        if (cancelled) return;
        if (full) await ev(`(()=>{const s=document.createElement('style');s.id='s7b-shot-bars';s.textContent='#cbar, .pbar, #jr-journey .jr-bar { position: static !important; }';document.head.append(s)})()`);
        try {
          const size = await ev('({width:innerWidth,height:document.documentElement.scrollHeight})');
          if (cancelled) return;
          const opts = { format:'png', ...(full ? {captureBeyondViewport:true, clip:{x:0,y:0,width:size.width,height:size.height,scale:1}} : {}) };
          const image = await send('Page.captureScreenshot', opts);
          if (cancelled) return;
          fs.mkdirSync(process.env.CZ_SHOT_DIR, {recursive:true});
          fs.writeFileSync(path.join(process.env.CZ_SHOT_DIR, name+'-'+size.width+'.png'), Buffer.from(image.data,'base64'));
        } finally { if (full) await ev(`document.querySelector('#s7b-shot-bars')?.remove()`); }
      })(), new Promise((_, reject) => { timer=setTimeout(() => reject(new Error('timeout')), 20000); })]);
    } catch { cancelled = true; console.log('SHOT FAILED '+name); } finally { clearTimeout(timer); }
  }

async function click(sel) {
  const ok1 = await ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return false; e.scrollIntoView({block:'center'}); return true;})()`);
  if (!ok1) throw new Error('搵唔到 ' + sel);
  await sleep(120);
  const r = await ev(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', buttons: 1, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(300);
}
const text = sel => ev(`document.querySelector(${JSON.stringify(sel)})?.innerText||''`);
async function waitFor(fn, ms = 30000) { const until = Date.now() + ms; while (Date.now() < until) { if (await fn()) return true; await sleep(700); } return false; }
async function go(u) { await send('Page.navigate', { url: u }); await sleep(1200); }

try {
  await send('Emulation.setDeviceMetricsOverride', { width: shotWidth || 1280, height: shotWidth === 390 ? 844 : 900, deviceScaleFactor: 1, mobile: shotWidth === 390 });
  // 首頁
  // 待決事項數字在分頁上，第一天不顯示分頁：只有這項檢查用概覽確認後的畫面
  const confirmedFile = path.join(DATA, 'ledger', 'confirmed.json');
  fs.mkdirSync(path.dirname(confirmedFile), { recursive: true }); fs.writeFileSync(confirmedFile, JSON.stringify({ confirmedAt: new Date().toISOString() }));
  await go(BASE);
  ok('首頁：導航顯示伺服器待決數字', (await text('.desk-count')) === String(await ev(`fetch('/api/status').then(r=>r.json()).then(s=>s.pendingCount ?? s.openAsks)`)), await text('.desk-count'));
  await send('Page.navigate',{url:'about:blank'}); await go(BASE);
  await ev(`(()=>{const a=document.createElement('a');a.id='r6-next-link';a.href='/#next-action';document.body.append(a);a.click()})()`); await sleep(1200);
  ok('下一個對外動作連結開啟後捲到卡片', await ev(`(()=>{const e=document.querySelector('#next-action');if(!e)return false;const expected=Math.min(e.getBoundingClientRect().top+scrollY,document.documentElement.scrollHeight-innerHeight);return Math.abs(scrollY-expected)<8})()`));
  await send('Page.navigate',{url:'about:blank'}); await go(BASE);
  fs.rmSync(confirmedFile, { force: true });
  await shot('h1-hub.png');
  // 同一頁逐組作答，採用可採用的建議，再處理必須親答或不可自動採用的題。
  await click('#next-list a[href^="#/ask/"]');
  await sleep(800);
  ok('答題頁先出三張卡及下一組提示', (await ev(`document.querySelectorAll('.dq').length`)) === 3 && (await text('.u03-next')).includes('第 4–6 題'));
  ok('即時生效題排在第一組', await ev(`[...document.querySelectorAll('.dq')].some(c=>c.innerText.includes('確認後即時生效'))`));
  await click('.prog-top button');
  ok('下一題跳到未答題', await ev(`!!document.querySelector('.dq.flash')`));
  ok('即時生效題未答時停用確認並顯示原因', await ev(`document.querySelector('#go-main').disabled && !document.querySelector('.modal') && !!document.querySelector('#r49-why')`));
  await shot('h2-pack.png');
  await maybeShot('05-u03-one-sitting-g1');
  await maybeShot('05-u03-one-sitting-g1-viewport', false);
  if (process.env.CZ_SHOT_DIR) {
    const draft = await ev(`JSON.stringify(Object.entries(localStorage))`);
    try {
      const opened = await ev(`(()=>{const b=[...document.querySelectorAll('.dq .mini-row button')].find(x=>x.textContent.trim()===window.SOS_NAMES.ui.u03No);if(b)b.click();return !!b})()`);
      if (opened) await maybeShot('05-u03-one-sitting-notright'); else console.log('SHOT SKIPPED 05-u03-one-sitting-notright: no suggestion');
      for (let i=0;i<6;i++) { const progressed=await ev(`(()=>{if(document.querySelector('.u03-summary'))return false;const c=document.querySelector('.dq:not(.done)');const b=c&&(c.querySelector('.mini-row button:first-of-type')||c.querySelector('.opt')||c.querySelector('.chip'));if(b){b.click();return true}return false})()`); if(!progressed) break; }
      if (await ev(`!!document.querySelector('.u03-summary')`)) await maybeShot('05-u03-one-sitting-g2'); else console.log('SHOT SKIPPED 05-u03-one-sitting-g2: group unavailable');
    } catch { console.log('SHOT FAILED 05-u03-one-sitting-notright/g2'); }
    finally { await ev(`(()=>{localStorage.clear();for(const [k,v] of JSON.parse(${JSON.stringify(draft)}))localStorage.setItem(k,v)})()`); await send('Page.reload'); await sleep(1200); }
  }
  const firstIds = await ev(`[...document.querySelectorAll('.dq')].map(c=>c.id).join(',')`);
  const firstQid = firstIds.split(',')[0].replace(/^q-/, '');
  const firstPack = fs.readdirSync(path.join(DATA, 'asks')).map(f => { try { return JSON.parse(fs.readFileSync(path.join(DATA, 'asks', f), 'utf8')); } catch { return null; } }).find(p => p && (p.questions || []).some(q => String(q.id) === firstQid));
  const firstQ = firstPack && firstPack.questions.find(q => String(q.id) === firstQid);
  const pickedText = firstQ ? String(typeof firstQ.options[1] === 'object' ? firstQ.options[1].text : firstQ.options[1]) : '';
  // R1b：用有建議題的問卷量度手機頁頂按鈕，再還原原有測試尺寸。
  await send('Emulation.setDeviceMetricsOverride', { width:390, height:844, deviceScaleFactor:1, mobile:true });
  await send('Page.navigate', { url:'about:blank' });
  await go(BASE + '#/ask/' + encodeURIComponent(firstPack.id));
  ok('手機其餘照 Zero 建議可見且至少 44px', await ev(`(()=>{const b=document.querySelector('#adopt-remaining');return !!b&&b.offsetParent!==null&&Math.round(b.getBoundingClientRect().height)>=44})()`));
  ok('R5 問卷進度按夾具計算', await ev(`document.querySelector('#r5-progress')?.textContent === ${JSON.stringify(N.t('r5Progress', {a:0,m:firstPack.questions.filter(q=>!q.closed).length}))}`));
  ok('R5 手機對和不對同一行且至少 44px', await ev(`(()=>{const b=[...document.querySelectorAll('.mini-row')].map(r=>[...r.querySelectorAll('button')]).find(x=>x.length===2);if(!b)return false;const a=b[0].getBoundingClientRect(),c=b[1].getBoundingClientRect();return Math.abs(a.top-c.top)<=4&&Math.round(a.height)>=44&&Math.round(c.height)>=44})()`));
  await ev(`document.querySelector('.mini-row button:nth-of-type(2)').click()`);
  ok('R5 不對有選中標記', await ev(`document.querySelector('.mini-row button:nth-of-type(2)')?.getAttribute('aria-pressed')==='true' && document.querySelector('.mini-row button:nth-of-type(2)')?.classList.contains('on')`));
  await ev(`document.querySelector('.mini-row button:first-of-type').click()`);
  ok('R5 改選對後不對取消選中', await ev(`document.querySelector('.mini-row button:first-of-type')?.getAttribute('aria-pressed')==='true' && document.querySelector('.mini-row button:nth-of-type(2)')?.getAttribute('aria-pressed')==='false'`));
  await ev(`document.querySelector('.mini-row button:nth-of-type(2)').click()`);
  ok('R5 改選不對後對取消選中', await ev(`document.querySelector('.mini-row button:first-of-type')?.getAttribute('aria-pressed')==='false' && document.querySelector('.mini-row button:nth-of-type(2)')?.getAttribute('aria-pressed')==='true'`));
  await send('Emulation.setDeviceMetricsOverride', { width:shotWidth||1280, height:shotWidth===390?844:900, deviceScaleFactor:1, mobile:shotWidth===390 });
  await go(BASE + '#/ask/' + encodeURIComponent(firstPack.id) + '/who-pitch');
  await click('#q-who-pitch .mini-row button:first-of-type');
  ok('深連結答題後該組持續解鎖', await ev(`!!document.querySelector('#q-who-pitch') && document.querySelector('#q-who-pitch').classList.contains('done')`));
  await ev(`Object.keys(localStorage).filter(k=>k.startsWith('crewzero-ask-draft:' + ${JSON.stringify(firstPack.id)} + ':')).forEach(k=>localStorage.removeItem(k))`);
  await go(BASE + '#/ask/' + encodeURIComponent(firstPack.id));
  await send('Page.reload', { ignoreCache: true }); await sleep(1200);
  await click('.dq:nth-of-type(1) .opt:nth-of-type(2)');
  ok('選項即記為已答', (await text('.prog-n')).includes('已答 1／'));
  await send('Page.reload'); await sleep(1200);
  ok('重新開啟後還原草稿及顯示接續提示', (await text('.prog-n')).includes('已答 1／') && (await text('.u03-resume')).includes('歡迎回來'));
  ok('R5 歡迎回來指出下一題', (await text('.u03-resume')).includes('現在由第 2 題繼續'));
  await maybeShot('05-u03-one-sitting-resume');
  await click('#adopt-remaining');
  for (let i = 0; i < 20 && await ev(`!!document.querySelector('.prog [role=status]')`); i++) {
    const acted = await ev(`(()=>{const cards=[...document.querySelectorAll('.dq:not(.done)')];for(const card of cards){const b=card.querySelector('.mini-row button')||card.querySelector('.opt')||card.querySelector('.chip');if(b){b.click();return true;}}return false})()`);
    if (!acted) break;
    await sleep(150);
  }
  ok('完成各組後顯示摘要並可交出', await ev(`!!document.querySelector('.u03-summary')`));
  ok('R5 摘要答案綠色及標出 Zero 建議', await ev(`(()=>{const a=[...document.querySelectorAll('.u03-summary .r5-answer')],s=a.find(e=>e.textContent.includes(${JSON.stringify(N.ui.r5Suggested)}));if(!a.length||!s)return false;const probe=document.createElement('span');probe.style.color='var(--mint)';document.body.append(probe);const match=getComputedStyle(s).color===getComputedStyle(probe).color;probe.remove();return match})()`));
  await click('#go-main');
  const modalText = await text('.modal');
  ok('預覽即時生效題獨立列出', modalText.includes(N.ui.nowItems));
  ok('預覽含所選答案，不含物件字樣', !!pickedText && !modalText.includes('[object Object]') && modalText.includes(pickedText), { pickedText, modal: modalText.slice(0, 600) });
  await send('Network.enable'); staleIntercept=true; await send('Fetch.enable',{patterns:[{urlPattern:'*/api/submit',requestStage:'Request'}]});
  await click('#do-confirm');
  ok('問卷舊題顯示專用提示及重新載入', await waitFor(() => ev(`document.querySelector('.modal')?.innerText.includes('這份問題已更新，請重新載入後再答。') && !document.body.innerText.includes('問題包') && [...document.querySelectorAll('.modal button')].some(b=>b.textContent==='重新載入')`),5000));
  ok('R5 舊題後重新送出不可按', await ev(`document.querySelector('#do-confirm')?.disabled === true`));
  const beforeReload=staleReads.filter(u=>new URL(u).searchParams.get('id')===firstPack.id).length;
  await ev(`[...document.querySelectorAll('.modal button')].find(b=>b.textContent==='重新載入').click()`);
  ok('問卷重新讀取同一份並保留答案草稿', await waitFor(async()=>staleReads.filter(u=>new URL(u).searchParams.get('id')===firstPack.id).length>beforeReload && await ev(`!!document.querySelector('.u03-summary')`),5000));
  await send('Fetch.disable'); staleIntercept=false; await click('#go-main');
  await ev(`(()=>{window.__submitted=[];const f=window.fetch;window.fetch=function(u,o){if(String(u).includes('/api/submit')&&o&&o.body)window.__submitted.push(String(o.body));return f.apply(this,arguments)};return true})()`);
  await shot('h3-modal.png');
  await click('#do-confirm');
  ok('送出後即見進度', !!(await waitFor(() => ev(`!!document.querySelector('#track .track')`), 5000)));
  const sentBodies = await ev('window.__submitted||[]');
  const sentText = sentBodies.map(b => { try { return JSON.parse(b).text || ''; } catch { return ''; } }).join('\n');
  ok('一次送出答案不含物件字樣且包含所選答案', !!sentText && !sentText.includes('[object Object]') && sentText.includes(pickedText) && !sentText.includes('\"allSame\"'), sentText.slice(0, 800));
  ok('送出後顯示完成', await waitFor(async () => (await text('.u03-finished')).includes(N.ui.u03Done), 5000));
  ok('Zero 跟進完成', await waitFor(async () => (await text('#track')).includes('✓ 完成'), 30000), await text('#track'));
  ok('完成追蹤卡使用問卷白話', await ev(`(()=>{const t=document.querySelector('#track')?.innerText||'';return t.includes('這份問卷已全部作答')&&!t.includes('問題包')&&!document.body.innerText.includes('這份問題')})()`));
  ok('交出後可以查看 AI 做了甚麼', await ev(`!!document.querySelector('#track details.art')`));
  await shot('h4-done.png');
  if (process.env.CZ_SHOT_DIR) {
    let wasOpen;
    try {
      wasOpen = await ev(`(()=>{const d=document.querySelector('#track details.art');if(!d)throw new Error('找不到 Zero 產出');const open=d.open;d.open=false;return open})()`);
      await ev(`(()=>{const p=[...document.querySelectorAll('#track .result > p')].find(x=>x.textContent.trim()==='測試 AI：已按你的答案更新草稿。');if(!p)throw new Error('找不到測試摘要');window.__czShotSummary={element:p,hidden:p.hidden};p.hidden=true})()`);
      await maybeShot('05-u03-one-sitting-done');
    } catch { console.log('SHOT FAILED 05-u03-one-sitting-done: output unavailable'); }
    finally { await ev(`(()=>{const s=window.__czShotSummary;if(s){s.element.hidden=s.hidden;delete window.__czShotSummary}})()`); if (wasOpen !== undefined) await ev(`(()=>{const d=document.querySelector('#track details.art');if(d)d.open=${JSON.stringify(wasOpen)}})()`); }
  }
  // 紀錄
  await go(BASE + '#/log');
  ok('紀錄：整份問卷一次回覆', (await ev(`document.querySelectorAll('.log-item').length`)) === 1);
  ok('紀錄：記低你改咗嗰條（AI 原建議）', (await text('#app')).includes(N.ui.aiOrig));
  await click('.log-item .foot .btn');
  ok('紀錄：撳得出 AI 跟住做咗乜', await waitFor(async () => (await ev(`document.querySelectorAll('.log-item details.art').length`)) >= 1, 5000));
  await click('.tabs .btn:nth-of-type(2)');
  ok('紀錄：淨係你改咗嘅得 1 條', (await ev(`document.querySelectorAll('.qa li').length`)) === 1);
  await shot('h5-log.png', true);
  // 公司一頁確認 → AI 自己出題 → 首頁出現
  await go(BASE + 'proofread.html');
  await ev('localStorage.clear()');
  await go(BASE + 'proofread.html');
  await click('#go-main');
  await click('#do-confirm');
  ok('公司一頁：AI 跟進完出咗新問題包', await waitFor(async () => (await text('#track')).includes(N.ui.aiFollowAsk), 30000), await text('#track'));
  await go(BASE);
  // 另加：深化問題包、生意體檢之後嘅「建議開辯論」（規劃書 4.6）
  ok('首頁：待決數為 1（即時生效題計算；餘下選填及深化問題不計）', (await text('.desk-count')) === '1', await text('.desk-count'));
  // 答過唔再問：再放一個包，有一條同之前一樣
  const dup = path.join(OUT, 'dup.json');
  fs.writeFileSync(dup, JSON.stringify({ format: 'startup-os.ask/0.1', title: '重複測試', questions: [
    { id: 'a', ask: '先推廣哪類餐廳？', options: [{ text: '甲', rec: true }, { text: '乙' }], value: '甲', why: '測試' },
    { id: 'b', ask: '全新問題？', options: [{ text: '甲', rec: true }, { text: '乙' }], value: '甲', why: '測試' }] }));
  const cli3 = spawnSync(process.execPath, [path.join(PROTO, 'ask.mjs'), dup, '--no-open'], { cwd: PROTO, encoding: 'utf8', env: { ...process.env, SOS_DATA: DATA, SOS_PORT: process.env.CDP_ASK_PORT || '5850' } });
  ok('答過嘅題目自動拎走', /有 1 條題目先前已回答/.test(cli3.stdout) && /重複測試（共 1 條/.test(cli3.stdout), cli3.stdout.trim());
  // 手機
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await go(BASE);
  ok('手機首頁：冇橫向捲動', await ev(`document.documentElement.scrollWidth <= innerWidth`));
  await shot('m1-hub.png');
  await click('#next-list a[href^="#/ask/"]');
  await sleep(800);
  ok('手機答題：冇橫向捲動', await ev(`document.documentElement.scrollWidth <= innerWidth`));
  ok('手機答題：底部大掣夠高', (await ev(`document.querySelector('.cbar .btn.primary').getBoundingClientRect().height`)) >= 44);
  await shot('m2-pack.png');
  ok('頁面冇「null／undefined」程式字', !/null|undefined|\[object/.test(await ev(`document.body.innerText`)));
  ok('冇頁面錯誤', errors.length === 0, errors.slice(0, 5));
} catch (e) {
  ok('測試中斷', false, String(e && e.stack || e));
} finally {
  try { await send('Browser.close'); } catch { }
  setTimeout(() => { chrome.kill(); srv.kill(); }, 300);
}
fs.writeFileSync(path.join(OUT, 'server-log.txt'), srvLog);
console.log(JSON.stringify(results, null, 1));
console.log('PASS ' + results.filter(r => r.pass).length + ' / ' + results.length);
setTimeout(() => process.exit(0), 900);
