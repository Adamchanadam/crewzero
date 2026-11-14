// C01 看板承諾及入口：真伺服器、示範資料、假 AI；指定分支以暫存回應造狀態。
// 用法：node cdp-c01.mjs <chrome> <輸出資料夾> <原型資料夾> <假 adapter> <port>
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { freshTestOut } from '../lib/out-guard.mjs';
import { certifyDirect, usePass } from '../lib/testkit.mjs';

const [CHROME, OUT, PROTO, ADAPTER, PORT] = process.argv.slice(2);
if (!CHROME || !OUT || !PROTO || !ADAPTER || !/^\d+$/.test(PORT || '')) throw new Error('需要 chrome、out、proto、fake、port');
const port = Number(PORT), cport = port + 1;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const results = [], errors = [];
const ok = (name, pass, info) => results.push({ name, pass: !!pass, ...(!pass ? { info } : {}) });
async function free(p) {
  const server = net.createServer();
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(p, '127.0.0.1', resolve); });
  await new Promise((resolve, reject) => server.close(e => e ? reject(e) : resolve()));
}
await free(port); await free(cport);
freshTestOut(OUT); fs.mkdirSync(OUT, { recursive: true });
const DATA = path.join(OUT, 'data');
const { seedDemo } = await import(pathToFileURL(path.join(PROTO, 'demo-seed.mjs')).href);
seedDemo(DATA, { reset: true });
await certifyDirect(DATA, PROTO, ADAPTER);
const BASE = `http://127.0.0.1:${port}/`;
let srv, chrome, ws, send, scriptId;
try {
  srv = spawn(process.execPath, [path.join(PROTO, 'server.mjs'), '--port', String(port)], { cwd: PROTO, env: { ...process.env, SOS_DATA: DATA, SOS_ADAPTER: ADAPTER }, stdio: 'ignore' });
  await usePass(BASE);
  const json = async u => { for (let i = 0; i < 80; i++) { try { const r = await fetch(u); if (r.ok) return await r.json(); } catch {} await sleep(250); } throw new Error('服務未就緒：' + u); };
  await json(BASE + 'api/status');
  chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', `--remote-debugging-port=${cport}`, `--user-data-dir=${path.join(OUT, 'profile')}`, 'about:blank'], { stdio: 'ignore' });
  const pages = await json(`http://127.0.0.1:${cport}/json/list`);
  const page = pages.find(x => x.type === 'page');
  if (!page) throw new Error('沒有瀏覽器頁面');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let seq = 0; const pending = new Map();
  ws.onmessage = event => {
    const d = JSON.parse(event.data);
    if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.reject(new Error(JSON.stringify(d.error))) : p.resolve(d.result); }
    if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
  };
  send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await usePass(BASE, { send });
  const ev = async expression => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  const waitFor = async (fn, ms = 12000) => { const end = Date.now() + ms; while (Date.now() < end) { try { const v = await fn(); if (v) return v; } catch {} await sleep(200); } return null; };
  const has = sel => ev(`!!document.querySelector(${JSON.stringify(sel)})`);
  const visible = sel => ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return false;const r=e.getBoundingClientRect();return !!(r.width&&r.height)&&getComputedStyle(e).visibility!=='hidden'&&!e.disabled})()`);
  async function click(sel) {
    if (!await waitFor(() => visible(sel))) throw new Error('入口不存在或不可按：' + sel);
    await ev(`document.querySelector(${JSON.stringify(sel)}).scrollIntoView({block:'center'})`); await sleep(200);
    const r = await ev(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...r, button: 'left', buttons: 1, clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...r, button: 'left', buttons: 0, clickCount: 1 });
  }
  // 只改本次頁面讀到的回應；伺服器和示範資料仍為真實程式。
  async function go(url, mode = '') {
    if (scriptId) await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: scriptId });
    const source = `(() => {
      const original = window.fetch, mode = ${JSON.stringify(mode)};
      window.fetch = async function(input, options) {
        const url = new URL(typeof input === 'string' ? input : input.url, location.href);
        if (mode === 'rh-confirmed' && url.pathname === '/api/setup' && options?.method === 'POST') {
          window.__c01Schedule = JSON.parse(options.body);
          return new Response(JSON.stringify({ ok:true, message:'測試已接收' }), { headers:{ 'Content-Type':'application/json' } });
        }
        const response = await original.apply(this, arguments);
        if (!response.ok || !['/api/dashboard','/api/money','/api/status'].includes(url.pathname)) return response;
        const j = await response.clone().json();
        if (url.pathname === '/api/dashboard') {
          if (mode === 'b10-queued') j.inputs.all = [
            { id:'c01-fix', title:'2026-note-inputfix.md', via:'event' },
            { id:'c01-note', title:'2026-note-help.md' },
            { id:'c01-type-fix', title:'other.md', type:'inputfix' },
            { id:'c01-type-help', title:'2027-note-inputfix.md', type:'help' },
            { id:'c01-normal', title:'正常標題' }
          ].map(v => ({ ...v, receivedAt:j.now, files:[], status:{ code:'working', tag:'inWorking' } }));
          if (mode === 'money-empty' && j.money) j.money.has = false;
          if (mode === 'money-waiting' && j.money) { j.money.has = true; j.money.waiting = 2; }
          if (mode === 'brain-empty' && j.brain) j.brain.source = null;
          if (mode === 'brain-start' && j.brain) for (const x of j.brain.items) if (x.id === 'wargame' || x.id === 'scenario') { x.status = 'not_started'; x.detail = {}; delete x.practice; }
          if (mode === 'scenario-cards' && j.brain) {
            const x = j.brain.items.find(v => v.id === 'scenario');
            if (x) { x.status = 'done'; x.practice = [{ id:'c01-old', who:'測試對象', title:'測試會面' }, { id:'c01-new', who:'另一對象', title:'另一會面' }]; x.resultRun = { id:'c01-run', title:'測試演練結果' }; }
            j.brain.feedback = { ...(j.brain.feedback || {}), 'practice-c01-old':{ item:'scenario', verdict:'revise', text:'舊意見', at:j.now }, 'scenario-run':{ item:'scenario', verdict:'revise', text:'舊意見', at:j.now } };
          }
          if (mode === 'people' && j.brain) { const p = j.brain.items.find(x => x.id === 'pipeline'); if (p && p.detail && p.detail.prospects && p.detail.prospects[0]) { p.detail.prospects[0].money = { count: 1, totalCents: 100, currency: 'HKD', needsEvidence: true }; p.detail.prospects[0].nextBy = 'ai'; } }
          if (mode === 'feedback') j.inputs.all = [{ id:'in-c01-test', title:'測試回饋來源', receivedAt:j.now, files:[], status:{ code:'working', tag:'inWorking' } }];
          if (mode === 'skip') j.runs = [{ id:'c01-skip-a', label:'C01', skipReason:'adapterNotCertified', summary:'已存摘要', startedAt:j.now }, { id:'c01-skip-b', label:'C01', skipReason:'adapterVersionChanged', startedAt:j.now }];
          if (mode === 'rh-pending' || mode === 'rh-confirmed') { j.sample = false; j.sim = false; j.localOnly = false; j.rhythm = j.rhythm || { runCadence:'daily', runTime:'21:00', interviewWeekday:1 }; j.rhythmInfo = { scheduler:'os', os:{ missing:true, confirmed:true }, overviewPending: mode === 'rh-pending' }; }
        }
        if (url.pathname === '/api/money' && (mode === 'money-waiting' || mode === 'people')) {
          j.waiting = 2; j.noEvidence = 1;
          const base = (j.records || [])[0];
          if (base) j.records = [{ ...base, id:'c01-no-evidence', what:'C01未有證據', status:'confirmed', refund:false, refundOf:'', importBatch:'', evidence:[] }, { ...base, id:'c01-has-evidence', what:'C01已有證據', status:'confirmed', refund:false, refundOf:'', importBatch:'', evidence:[{store:'money',file:'test.jpg'}] }];
        }
        return new Response(JSON.stringify(j), { status:response.status, statusText:response.statusText, headers:response.headers });
      };
    })();`;
    scriptId = (await send('Page.addScriptToEvaluateOnNewDocument', { source })).identifier;
    await send('Page.navigate', { url: BASE + url });
    await waitFor(() => ev(`document.readyState==='complete'`)); await sleep(1100);
  }
  async function check(name, fn) { try { await fn(); } catch (e) { ok(name, false, String(e.stack || e)); } }
  async function follow(sel, href, destination) {
    const attr = await ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});return e&&e.tagName==='A'&&e.getAttribute('href')})()`);
    if (attr !== href) return { attr, reached: false };
    await click(sel);
    const reached = await waitFor(() => ev(destination));
    return { attr, reached: !!reached };
  }
  const at = (pathname, hash = '') => `location.pathname===${JSON.stringify(pathname)}&&location.hash===${JSON.stringify(hash)}`;
  const validLink = async (label, sel, href, pathname, hash = '') => { const r = await follow(sel, href, at(pathname, hash)); ok(label, r.attr === href && r.reached, r); };
  const form = () => waitFor(() => has('#mny-amount'));

  await check('公司現況記一筆', async () => { await go('dashboard', 'money-waiting'); await click('#ov-mny-add'); ok('公司現況記一筆打開表格', !!await form() && await ev(`location.pathname==='/dashboard/money'`)); });
  await check('頁頭記一筆', async () => { await go('dashboard', 'money-empty'); await click('[data-c01-mny-header="1"]'); ok('頁頭記一筆打開表格', !!await form() && await ev(`location.pathname==='/dashboard/money'`)); });
  await check('公司現況待確認', async () => { await go('dashboard', 'money-waiting'); await validLink('公司現況待確認連到待決事項', '#ov-mny-waiting', '/', '/'); });
  await check('業績待確認', async () => { await go('dashboard/money', 'money-waiting'); await validLink('業績待確認連到待決事項', '#mny-waiting-go', '/', '/'); });
  await check('業績紀錄及證據', async () => {
    await go('dashboard/money', 'money-waiting'); await waitFor(() => has('#mny-records'));
    ok('客戶區使用 mnyUnlisted', await ev(`[...document.querySelectorAll('.mny-page h2')].some(e=>e.textContent===window.SOS_NAMES.ui.mnyUnlisted)`));
    ok('紀錄第二欄是類別', await ev(`document.querySelector('#mny-records th:nth-child(2)')?.textContent===window.SOS_NAMES.ui.mnyFieldCategory`));
    ok('紀錄標題及首個篩選字句', await ev(`document.querySelector('#mny-records h2')?.textContent===window.SOS_NAMES.ui.mnyRecords&&document.querySelector('#mny-records .mny-chip')?.textContent===window.SOS_NAMES.ui.mnyRecordsAll`));
    ok('篩選前兩種紀錄均顯示', await ev(`document.querySelector('#mny-records tbody')?.textContent.includes('C01未有證據')&&document.querySelector('#mny-records tbody')?.textContent.includes('C01已有證據')`));
    await click('#mny-evidence-go');
    ok('未有證據篩選並捲至紀錄', !!await waitFor(() => ev(`(()=>{const e=document.querySelector('#mny-records'), b=e&&e.querySelector('.mny-chip.on'), t=e&&e.querySelector('tbody').textContent;return !!b&&b.textContent===window.SOS_NAMES.ui.mnyNoEvidence&&t.includes('C01未有證據')&&!t.includes('C01已有證據')&&(e.getBoundingClientRect().top<100||(e.getBoundingClientRect().top>=0&&e.getBoundingClientRect().top<innerHeight&&(e.getBoundingClientRect().bottom<=innerHeight||scrollY>=document.documentElement.scrollHeight-innerHeight-2)))})()`)));
  });
  await check('名單', async () => {
    await go('dashboard/brain/pipeline', 'people');
    await waitFor(() => has('[data-c01-evidence="1"]'));
    ok('AI 下一步標待你驗收', await ev(`(()=>{const r=document.querySelector('[data-c01-evidence="1"]')?.closest('.pr');return !!r&&r.querySelector('.next')?.textContent.includes('待你驗收')})()`));
    const r = await follow('[data-c01-evidence="1"]', '/dashboard/money?filter=evidence', `location.pathname==='/dashboard/money'&&!!document.querySelector('#mny-records .mny-chip.on')&&document.querySelector('#mny-records .mny-chip.on').textContent===window.SOS_NAMES.ui.mnyNoEvidence`);
    ok('名單補證據連到業績篩選', r.attr === '/dashboard/money?filter=evidence' && r.reached, r);
  });
  await check('排隊筆記白話顯示', async () => {
    await go('dashboard/inputs', 'b10-queued');
    if (!await waitFor(() => has('[data-input="c01-fix"]'))) throw new Error('測試輸入行未出現');
    const labels = await ev(`['c01-fix','c01-note','c01-type-fix','c01-type-help','c01-normal'].map(id=>document.querySelector('[data-input="'+id+'"] .tt b')?.textContent)`);
    const names = await ev(`({fix:window.SOS_NAMES.ui.b10InputFixPending, note:window.SOS_NAMES.ui.b10NotePending})`);
    ok('原有輸入行顯示白話，類型優先且正常標題不變', JSON.stringify(labels) === JSON.stringify([names.fix, names.note, names.fix, names.note, '正常標題']), labels);
    ok('全頁沒有顯示 .md 檔名', await ev(`!/\\.md\\b/i.test(document.body.innerText)`));
    ok('Zero 未讀沒有額外的排隊筆記清單', await ev(`!document.querySelector('#in-queued-notes')`));
  });
  await check('查看回饋', async () => {
    await go('dashboard/inputs', 'feedback'); await waitFor(() => has('[data-feedback]'));
    const id = await ev(`document.querySelector('[data-feedback]')?.getAttribute('data-feedback')`);
    const r = await follow('[data-feedback]', '/#/feedback/' + id, `location.pathname==='/'&&location.hash===${JSON.stringify('#/feedback/')}+${JSON.stringify(id)}`);
    const source = await ev(`JSON.parse(sessionStorage.getItem('crewzero-feedback-return')||'null')`);
    ok('查看回饋帶來源及紀錄編號', !!id && r.reached && source?.href === '/dashboard/inputs' && source?.id === id, { id, r, source });
  });
  for (const reason of ['adapterNotCertified', 'adapterVersionChanged']) await check('設定入口 ' + reason, async () => { await go('dashboard/inputs', 'skip'); await validLink('設定入口 ' + reason, `[data-skip-setup="${reason}"]`, '/#/setup', '/', '#/setup'); });
  for (const [url, sel, href, hash] of [['dashboard/brain/wargame','#brain-debate-new','/#/debate/new','#/debate/new'], ['dashboard/brain/scenario','#brain-practice-go','/#/practice','#/practice']]) await check(sel, async () => { await go(url, 'brain-start'); await validLink(sel + ' 到正確頁面', sel, href, '/', hash); });
  await check('紅藍對打列表入口', async () => { await go('#/debate'); await validLink('紅藍對打列表可開新一場', '#debate-new', '#/debate/new', '/', '#/debate/new'); });
  await check('生意大腦空白入口', async () => { await go('dashboard/brain', 'brain-empty'); await validLink('空白狀態提交資料', '#brain-empty-go', '/#/intake', '/', '#/intake'); });
  await check('情景演練意見', async () => {
    await go('dashboard/brain/scenario', 'scenario-cards'); await waitFor(() => has('#practice-cards'));
    ok('人物卡及結果卡沒有要修改', await ev(`['practice-c01-old','practice-c01-new','scenario-run'].every(id=>{const b=document.querySelector('[data-card="'+id+'"]');return b&&!b.querySelector('[data-fb="revise"]')})`));
    ok('人物卡及結果卡舊修改意見顯示已記錄', await ev(`['practice-c01-old','scenario-run'].every(id=>{const b=document.querySelector('[data-card="'+id+'"]');return b&&b.textContent.includes(window.SOS_NAMES.dash.fbRecorded)&&!b.textContent.includes(window.SOS_NAMES.dash.revisedFail)})`));
  });
  await check('系統更新方法', async () => { await go('dashboard/system'); ok('系統頁列出三個更新指令', await ev(`(()=>{const s=document.querySelector('#sys-update-how')?.textContent||'';return ['/crewzero:update','$crewzero:update','/update'].every(x=>s.includes(x))})()`)); });
  await check('節奏未確認', async () => { await go('dashboard/system', 'rh-pending'); await waitFor(() => has('#rh-overview')); ok('未確認先去公司概覽', await ev(`document.querySelector('#rh-overview')?.getAttribute('href')==='/proofread.html'&&!document.querySelector('#rh-migrate')&&document.querySelector('#sys-rhythm').textContent.includes(window.SOS_NAMES.ui.rhythmOsMissingOverview)`)); await click('#rh-overview'); ok('公司概覽入口可到達', !!await waitFor(() => ev(`location.pathname==='/proofread.html'`))); });
  await check('節奏已確認', async () => { await go('dashboard/system', 'rh-confirmed'); ok('已確認保留更新設定入口和原句', !!await waitFor(() => ev(`!!document.querySelector('#rh-migrate')&&!document.querySelector('#rh-overview')&&document.querySelector('#sys-rhythm').textContent.includes(window.SOS_NAMES.ui.rhythmOsMissing)`))); await click('#rh-migrate'); ok('更新設定入口送出既有動作', !!await waitFor(() => ev(`window.__c01Schedule?.action==='schedule'&&window.__c01Schedule?.op==='on'`))); });
  await check('團隊改計劃', async () => { await go('dashboard/team'); await click('#tm-change-go'); ok('團隊入口打開交給 Zero 並選想改計劃', !!await waitFor(() => ev(`!!document.querySelector('#tell-form')&&!document.querySelector('#tell-form').hidden&&document.querySelector('#quick-order')?.getAttribute('aria-pressed')==='true'`))); });
  for (const url of ['dashboard', 'dashboard/money', 'dashboard/brain/pipeline', 'dashboard/brain/wargame', 'dashboard/brain/scenario', 'dashboard/inputs', 'dashboard/team', 'dashboard/system', 'proofread.html', '']) await check('禁用字句 ' + url, async () => { await go(url); const found = await ev(`['重新安裝 CrewZero','在 CrewZero 按','「告訴 Zero」頁','『告訴 Zero』頁'].filter(x=>document.body.innerText.includes(x))`); ok('頁面沒有過時字句：' + url, found.length === 0, found); });
} catch (e) {
  ok('測試啟動及執行', false, String(e.stack || e));
} finally {
  ok('沒有未處理的頁面錯誤', errors.length === 0, errors);
  try { if (send) await send('Browser.close'); } catch {}
  if (ws) ws.close(); if (chrome) chrome.kill(); if (srv) srv.kill();
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2));
  for (const r of results) if (!r.pass) console.log(JSON.stringify(r));
  console.log(`PASS ${results.filter(r => r.pass).length} / ${results.length}`);
  process.exitCode = results.every(r => r.pass) ? 0 : 1;
}
