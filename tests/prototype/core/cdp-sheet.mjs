// U02 確認單畫面；只供主線執行。用法：node cdp-sheet.mjs <chrome> <輸出資料夾> <原型資料夾> <埠號>
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { freshTestOut } from '../lib/out-guard.mjs';
const [chromePath, out, proto, portArg] = process.argv.slice(2);
freshTestOut(out);
fs.mkdirSync(out, { recursive: true });
const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = path.join(here, '..', 'fixtures', 'changelist');
const pack = JSON.parse(fs.readFileSync(path.join(fixtures, 'sample-pack.json'), 'utf8'));
const askPack = JSON.parse(fs.readFileSync(path.join(fixtures, 'sample-ask-sheet-pack.json'), 'utf8'));
const refs = { actors: { 'pr-a1': { name: '綠野咖啡店' }, 'pr-pack': { name: '包材店' } }, milestones: { m2: { name: '訂戶試訂' } }, items: { 'fu-in-2026-11-05-140210-331-q1': { kind: 'followUp', title: '寄報價的現有工作' } }, sheets: { 'ask-20261112-174500-cl': { title: '上一次試飲確認單' } } };
const choices = { actors: [{ id: 'pr-a1', name: '綠野咖啡店' }], milestones: [{ id: 'ops', name: '日常營運' }, { id: 'm2', name: '訂戶試訂' }], items: [{ id: 'fu-in-2026-11-05-140210-331-q1', kind: 'followUp', title: '寄報價的現有工作' }] };
for (const q of pack.questions) q.mustDecide = ['r1', 'r2', 'r3', 'r8'].includes(q.id);
const dateAffected = pack.questions.find(q => q.id === 'r4'); dateAffected.row.basisAssumed = true; dateAffected.row.basisDate = '';
askPack.said = '請幫我準備一頁簡介給綠野咖啡店店長，11 月 14 日前要，附每月訂豆價錢。';
askPack.cannot = [{ quote: '更改完成標準', where: 'overview-redraft' }];
let active = pack, submitted = null, result = null, supersededBy = null, cycle = false, answers = {}, connected = true, supplement = null, inputFailed = false, staleSubmit = false, staleCount = 0, askReads = [];
let r4bState = null, r4bBusyResponse = false, r4bPosts = [], r25ChangedOnSubmit = false, r32ChangedOnSubmit = false;
let r48Runs = null, r48StatusFail = false;
let r51Runs = null, r51Intake = false;
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  const json = data => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(data)); };
  if (u.pathname === '/api/ask' && r4bState) { const id=u.searchParams.get('id'); askReads.push(id); return json({ ok:true, pack:active, answers, refs, choices, supplement:{ inputId:'r4b-note', state:r4bState }, hash:'fixture-hash' }); }
  if (u.pathname === '/api/intake' && (r4bState || r4bBusyResponse)) { let body=''; req.on('data', c => body+=c); req.on('end', () => { const payload=JSON.parse(body); r4bPosts.push(payload); if (r4bBusyResponse) { res.statusCode=409; return json({error:'busy'}); } r4bState='running'; return json({ok:true,id:'r4b-new-note',supplementOf:payload.supplementOf}); }); return; }
  if (u.pathname === '/api/intake' && r51Intake && req.method === 'GET') return json({ ok:true, questions:[] });
  if (u.pathname === '/api/status' && r51Intake) return json({ ok:true, company:{ready:false,confirmed:false}, today:'2026-11-13', helpInFlight:[], intake:{state:'failed',runId:'r51-intake'}, runs:r51Runs });
  if (u.pathname === '/api/status' && r48StatusFail) { res.statusCode=503; return json({error:'unavailable'}); }
  if (u.pathname === '/api/status') return json({ ok: true, company: { ready:true, confirmed:true }, today: '2026-11-13', features: { changeList: connected }, helpInFlight: [], runs: r51Runs !== null ? r51Runs : r48Runs !== null ? r48Runs : (r25ChangedOnSubmit || r32ChangedOnSubmit) && submitted ? [{state:'done',replyFiles:['test.md']}] : inputFailed ? [{ ref:'supplement-note', state:'failed' }] : [] });
  if (u.pathname === '/api/ask') { const id = u.searchParams.get('id'); askReads.push(id); const next = cycle ? (id === pack.id ? 'newer-sheet' : pack.id) : supersededBy; return json({ ok: true, pack: cycle && id === 'newer-sheet' ? { ...pack, id: 'newer-sheet' } : active, answers, refs, choices, ...(result ? { sheetResult: result } : {}), ...(next ? { supersededBy: next } : {}), hash: 'fixture-hash' }); }
  if (u.pathname === '/api/input') return json({ ok: true, input: { title: active.title, said: active.said || '綠野咖啡店希望先試飲，再確認首批訂購數量。', receivedAt: '2026-11-13T10:15:00', files: [], ...(inputFailed ? { status:{ code:'failed' } } : {}), ...(active.id.startsWith('r31-') ? { minutes:{ version:2 } } : {}) } });
  if (u.pathname === '/api/intake') { let body=''; req.on('data', c => body += c); req.on('end', () => { supplement=JSON.parse(body); inputFailed=true; json({ ok:true, id:'supplement-note', supplementOf:supplement.supplementOf }); }); return; }
  if (u.pathname === '/api/submit') { let body = ''; req.on('data', c => body += c); req.on('end', () => { if (staleSubmit) { staleCount++; res.statusCode=409; return json({error:'stale',message:'問題包已經更改，請重新開啟頁面再作答。'}); } submitted = JSON.parse(body); if (r25ChangedOnSubmit) { const q=active.questions[0]; q.sameThing=true; Object.assign(q.row,{similarTo:'r25-candidate',similarHow:'contains',candidate:'r25-candidate',candidateTitle:'陳雅文'}); result={at:'2026-11-14T01:10:00',changed:[{rowId:q.id,reason:'similar',now:{op:'similar',similarTo:'r25-candidate',similarName:'陳雅文'}}],invalid:[],droppedLinks:[]}; } if (r32ChangedOnSubmit) result={at:'2026-11-14T01:12:00',changed:[{rowId:'r32-follow',reason:'linkedSimilar',now:{}}],invalid:[],droppedLinks:[]}; json({ ok: true, file: 'test.md', receivedAt: '2026-11-13T11:00:00' }); }); return; }
  if (u.pathname.startsWith('/api/')) return json({ ok: true });
  const target = path.resolve(proto, '.' + decodeURIComponent(u.pathname));
  if (!target.startsWith(path.resolve(proto) + path.sep) || !fs.existsSync(target) || !fs.statSync(target).isFile()) { res.writeHead(404); return res.end(); }
  res.setHeader('Content-Type', target.endsWith('.js') ? 'text/javascript' : target.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream'); fs.createReadStream(target).pipe(res);
});
await new Promise(resolve => server.listen(Number(portArg), '127.0.0.1', resolve));
const port = server.address().port, debugPort = port + 1;
const browser = spawn(chromePath, ['--headless=new', '--disable-gpu', '--no-first-run', '--remote-debugging-port=' + debugPort, '--user-data-dir=' + path.join(out, 'profile'), 'about:blank'], { stdio: 'ignore' });
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
let socket;
try {
  let pages; for (let i = 0; i < 80; i++) { try { pages = await (await fetch('http://127.0.0.1:' + debugPort + '/json/list')).json(); if (pages.length) break; } catch {} await pause(250); }
  if (!pages?.length) throw new Error('Chrome 未就緒');
  socket = new WebSocket(pages[0].webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let seq = 0; const pending = new Map(); socket.onmessage = event => { const m = JSON.parse(event.data), p = pending.get(m.id); if (p) { pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); } };
  const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); });
  const ev = async expression => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.text); return r.result.value; };
  const check = (label, value) => { console.log((value ? 'PASS ' : 'FAIL ') + label); if (!value) process.exitCode = 1; };
  const shotWidth = process.env.CZ_SHOT_DIR && [390, 1440].includes(Number(process.env.CZ_SHOT_W)) ? Number(process.env.CZ_SHOT_W) : undefined;
  async function maybeShot(name, full = true) {
    if (!process.env.CZ_SHOT_DIR) return;
    let timer, cancelled = false;
    try {
      await Promise.race([(async () => {
        await pause(400);
        for (let i = 0; i < 50 && await ev(`!!document.querySelector('#toast') && document.querySelector('#toast').checkVisibility()`); i++) await pause(100);
        if (cancelled) return;
        await ev(`(()=>{const t=document.querySelector('#toast');if(t && t.checkVisibility()) t.hidden=true})()`);
        if (cancelled) return;
        if (full) await ev(`(()=>{const s=document.createElement('style');s.id='cz-shot-static-bars';s.textContent='#cbar,#pbar,#jr-journey .jr-bar{position:static!important}';document.head.appendChild(s)})()`);
        const size = await ev('({width:innerWidth,height:document.documentElement.scrollHeight})');
        if (cancelled) return;
        const opts = { format:'png', ...(full ? {captureBeyondViewport:true, clip:{x:0,y:0,width:size.width,height:size.height,scale:1}} : {}) };
        const image = await send('Page.captureScreenshot', opts);
        if (cancelled) return;
        fs.mkdirSync(process.env.CZ_SHOT_DIR, {recursive:true});
        fs.writeFileSync(path.join(process.env.CZ_SHOT_DIR, name+'-'+size.width+'.png'), Buffer.from(image.data,'base64'));
      })(), new Promise((_, reject) => { timer=setTimeout(() => reject(new Error('timeout')), 20000); })]);
    } catch { cancelled = true; console.log('SHOT FAILED '+name); } finally {
      clearTimeout(timer);
      if (full) { try { await ev(`document.querySelector('#cz-shot-static-bars')?.remove()`); } catch { console.log('SHOT FAILED restoring bars '+name); } }
    }
  }

  await send('Page.enable'); await send('Runtime.enable');
  const go = async (id, unique) => { if (process.env.CZ_SHOT_DIR) await ev(`(()=>{if(location.origin === ${JSON.stringify('http://127.0.0.1:' + port)}) { sessionStorage.removeItem('crewzero-give-draft'); sessionStorage.removeItem('crewzero-give-sent'); }})()`); if (shotWidth) await send('Emulation.setDeviceMetricsOverride', {width:shotWidth,height:shotWidth===390?844:900,deviceScaleFactor:1,mobile:shotWidth===390}); await send('Page.navigate', { url: 'about:blank' }); await send('Page.navigate', { url: 'http://127.0.0.1:' + port + '/ask.html#/ask/' + id }); for (let i = 0; i < 50; i++) { if (await ev(`document.body && document.body.innerText.includes(${JSON.stringify(unique)})`)) return; await pause(200); } throw new Error('確認單未載入：' + unique); };
  const clickText = text => ev(`Array.from(document.querySelectorAll('button')).find(x => x.textContent.trim() === ${JSON.stringify(text)})?.click()`);
  connected = false;
  await go(pack.id, '與綠野咖啡店會面');
  check('未接通時確認旁有說明且不能確認', await ev(`document.querySelector('#go-main').disabled && document.querySelector('#cbar').textContent.includes('暫時未能在此確認')`));
  connected = true;
  await send('Emulation.setDeviceMetricsOverride', {width:390,height:844,deviceScaleFactor:1,mobile:true});
  await go(pack.id, '與綠野咖啡店會面');
  const r4Counts = { decide:pack.questions.filter(q=>q.row && ['update','add','close'].includes(q.row.op) && q.mustDecide).length, calm:pack.questions.filter(q=>q.row && (['reinforce','timeline','elsewhere'].includes(q.row.op) || ['update','add','close'].includes(q.row.op) && !q.mustDecide)).length, misc:pack.questions.filter(q=>q.row?.op==='misc').length };
  check('R4 手機底部列不高於 140px 且只有一個進度列', await ev(`(()=>{const b=document.querySelector('#cbar');return Math.round(b.getBoundingClientRect().height)<=140 && b.querySelectorAll('.r4-progress').length===1 && b.querySelector('#go-main').disabled && b.textContent.includes('必須你決定的');})()`));
  check('R4 標題行數來自夾具且零數省略', await ev(`(()=>{const x=document.querySelector('[data-r4-counts]').textContent;const c=${JSON.stringify(r4Counts)};return x === [c.decide && '要你決定 '+c.decide+' 行',c.calm && '不用決定 '+c.calm+' 行',c.misc && '對不上 '+c.misc+' 句'].filter(Boolean).join(' · ');})()`));
  check('R4 收起符號與標題在同一行', await ev(`(()=>{const s=document.querySelector('#u02-rows details.calm summary');return !!s && Math.abs(s.querySelector('.r4-chevron').getBoundingClientRect().top-s.querySelector('b').getBoundingClientRect().top)<=4;})()`));
  check('R15 改動行有間距且空改前不顯示破折號', await ev(`(()=>{const lines=[...document.querySelectorAll('.sr-chg')].map(e=>e.textContent);return lines.some(t=>t.includes('改前 ')&&t.includes(' → 改後 '))&&!lines.some(t=>t.includes('改前——')||t.includes('改前— →'))})()`));
  check('原文和補充框預設收起', await ev("document.body.innerText.includes('綠野咖啡店希望先試飲，再確認首批訂購數量。') && !!document.querySelector('#supp-open') && document.querySelector('#supp-box.supp-box').hidden"));
  await maybeShot('02-u02-confirm-sheet-start');
  if (process.env.CZ_SHOT_DIR) { try { await ev("document.querySelector('#supp-open').click()"); await maybeShot('02-u02-confirm-sheet-supp'); await ev("[...document.querySelectorAll('#supp-box button')].find(b=>b.textContent.trim()===window.SOS_NAMES.ui.u02Cancel)?.click()"); } catch { console.log('SHOT FAILED preparing optional state'); } }
  await ev(`document.querySelectorAll('#u02-grasp .g-item')[2].querySelector('button').click();document.querySelector('#u02-header-editor select').value='ops';document.querySelector('#u02-header-editor button').click()`);
  await ev(`document.querySelector('#u02-grasp .g-item button')?.click()`);
  check('R4 類型面板有標題、七項可見及一項選中', await ev(`(()=>{const m=document.querySelector('#u02-type-menu');const buttons=[...m.querySelectorAll('button')];return !m.hidden && m.querySelector('b')?.textContent==='改類型' && buttons.length===7 && buttons.every(b=>b.getBoundingClientRect().height>0) && buttons.filter(b=>b.getAttribute('aria-pressed')==='true' && b.classList.contains('on')).length===1;})()`));
  if (shotWidth) await send('Emulation.setDeviceMetricsOverride', {width:shotWidth,height:shotWidth===390?844:900,deviceScaleFactor:1,mobile:shotWidth===390});
  else await send('Emulation.clearDeviceMetricsOverride');
  await maybeShot('03-b20-ask-plan-sheet-type');
  check('類型選單使用 schema 的七個可選名稱', await ev(`(()=>{const m=document.querySelector('#u02-type-menu');const got=[...m.querySelectorAll('button')].map(b=>b.textContent.trim());return got.join('|')===['發生了一件事','會議紀錄或逐字稿','收據或單據','文件','請 Zero 做一件事','想改計劃','其他'].join('|')})()`));
  check('必答行未答時不能確認', await ev("document.querySelector('#go-main')?.disabled === true"));
  check('第一組恰有三個要決定的行', await ev("document.querySelectorAll('#u02-rows > article[id^=q-]').length === 3"));
  check('另有不用決定及雜項', await ev("document.body.innerText.includes('照 Zero 建議 · 不用決定') && document.body.innerText.includes('對不上的句子')"));
  check('草稿提示', await ev("document.body.innerText.includes('已自動儲存在這部裝置')"));
  check('尚未送出答案', submitted === null);
  check('r4 至 r7 屬會改現況且可處理', await ev(`(() => { const d=Array.from(document.querySelectorAll('#u02-rows details')).find(x => x.textContent.includes('會改現況')); return !!d && ['r4','r5','r6','r7'].every(id => { const row=d.querySelector('#q-'+id); const labels=Array.from(row?.querySelectorAll('button') || []).map(b=>b.textContent.trim()); return row && ['照 Zero 建議','不採用'].every(x=>labels.includes(x)) && (id==='r4' ? !labels.includes('改一改…') && labels.includes('其實是另一件事？') : labels.includes('改一改…')); }); })()`));
  check('不用決定區只含紀錄行', await ev(`(() => { const d=Array.from(document.querySelectorAll('#u02-rows details')).find(x => x.textContent.includes('不用決定')); return !!d && ['r9','r10','r11'].every(id => d.querySelector('#q-'+id)) && !d.querySelector('#q-r4'); })()`));
  if (process.env.CZ_SHOT_DIR) {
    let menuWasOpen = false;
    try {
      menuWasOpen = await ev("!document.querySelector('#u02-type-menu').hidden");
      if (menuWasOpen) await ev("document.querySelector('#u02-grasp .g-item button').click()");
      await ev("Array.from(document.querySelectorAll('#u02-rows details')).find(x=>x.textContent.includes('不用決定')).open=true");
      await maybeShot('02-u02-confirm-sheet-calm');
    } catch { console.log('SHOT FAILED preparing optional state'); }
    finally {
      await ev("(()=>{const d=Array.from(document.querySelectorAll('#u02-rows details')).find(x=>x.textContent.includes('不用決定'));if(d)d.open=false})()");
      if (menuWasOpen) await ev("document.querySelector('#u02-grasp .g-item button').click()");
    }
  }
  check('日期未選阻擋確認', await ev(`document.querySelector('#go-main').disabled && document.querySelector('#cbar').textContent.includes('請先選這件事發生在哪一天')`));
  await ev(`Array.from(document.querySelectorAll('.date-ask button')).find(b => b.textContent.trim() === '記不起確實日子')?.click()`);
  check('記不起後顯示日期屬假定及已選狀態', await ev(`document.body.innerText.includes('日期屬假定') && Array.from(document.querySelectorAll('.date-ask button')).some(b=>b.textContent.includes('記不起') && b.classList.contains('on'))`));
  await ev(`document.querySelectorAll('#u02-rows details').forEach(d => { d.open = true; })`);
  check('名稱已解析且不露內部值', await ev(String.raw`!(/pr-a1|row:r6|\bm2\b|\bsaid\b|\bactive\b|\bfounder\b/.test(document.querySelector('#app').textContent + document.querySelector('#cbar').textContent))`));
  check('重新交給 Zero 的說明另起一行', await ev(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='重新交給 Zero');return !!b&&b.nextElementSibling?.tagName==='P'&&b.nextElementSibling.textContent.includes('會把這句')})()`));
  await clickText('重新交給 Zero');
  check('重新交給 Zero 留在原頁並展開預填原句', await ev(`location.hash.includes(${JSON.stringify(pack.id)}) && document.body.innerText.includes('已重新交給 Zero') && !document.querySelector('#tell-form').hidden && document.querySelector('#quick-text').value.includes(${JSON.stringify(pack.questions.find(q => q.id === 'r12').row.sourceQuote)})`));
  await clickText('下一組 →');
  check('記不起後受影響的完成行列入要決定', await ev(`!!document.querySelector('#u02-rows > #q-r4')`));
  if (process.env.CZ_SHOT_DIR) {
    const giveState = await ev(`(()=>{const f=document.querySelector('#tell-form'),b=document.querySelector('.give-bar');if(!f || !b)return null;const state={form:f.hidden,bar:b.hidden};f.hidden=true;b.hidden=false;return state})()`);
    try { await maybeShot('02-u02-confirm-sheet-more'); }
    finally { if (giveState) await ev(`(()=>{document.querySelector('#tell-form').hidden=${giveState.form};document.querySelector('.give-bar').hidden=${giveState.bar}})()`); }
  }
  check('收支行只有兩項可改選', await ev(`(() => { const r=document.querySelector('#q-r8'); return r && r.textContent.includes('確認入帳') && r.textContent.includes('不入帳') && !r.textContent.includes('修改後入帳') && document.querySelectorAll('#q-r8').length === 1; })()`));
  await ev(`document.querySelector('#q-r8 button')?.click()`);
  await ev(`document.querySelector('#q-r8 button:nth-of-type(2)')?.click()`);
  check('收支答案可以更改並儲存', await ev(`document.querySelector('#q-r8 button:nth-of-type(2)')?.getAttribute('aria-pressed') === 'true' && localStorage.getItem('crewzero-ask-draft:' + ${JSON.stringify(pack.id)} + ':fixture-hash').includes('不入帳')`));
  await clickText('修改');
  await ev(`document.querySelector('#q-r2 button')?.click()`);
  await ev(`Array.from(document.querySelectorAll('#q-r3 button')).find(x => x.textContent.includes('當作另一件加入'))?.click()`);
  await clickText('下一組 →');
  staleSubmit=true; await ev(`document.querySelector('#go-main')?.click()`);
  for (let i=0; i<30 && !(await ev(`document.querySelector('#cbar')?.textContent.includes('這份問題已更新')`)); i++) await pause(100);
  check('確認單舊題顯示專用提示及重新載入', await ev(`document.querySelector('#cbar').textContent.includes('這份問題已更新，請重新載入後再答。') && !document.body.innerText.includes('問題包') && [...document.querySelectorAll('#cbar button')].some(b=>b.textContent==='重新載入')`));
  const staleBefore = staleCount; await ev(`document.querySelector('#go-main').click()`);
  for (let i=0; i<30 && staleCount===staleBefore; i++) await pause(100);
  for (let i=0; i<30 && !(await ev(`!document.querySelector('#go-main').disabled`)); i++) await pause(100);
  check('R5 確認單連按兩次舊題提示只有一個', staleCount===staleBefore+1 && await ev(`document.querySelectorAll('#cbar [data-r5-stale]').length===1 && [...document.querySelectorAll('#cbar button')].filter(b=>b.textContent==='重新載入').length===1`));
  const readsBefore=askReads.filter(id=>id===pack.id).length; staleSubmit=false; await ev(`window.__r6OldButton=document.querySelector('#go-main');[...document.querySelectorAll('#cbar button')].find(b=>b.textContent==='重新載入').click()`);
  for (let i=0; i<30 && askReads.filter(id=>id===pack.id).length===readsBefore; i++) await pause(100);
  for (let i=0; i<30 && !(await ev(`!!document.querySelector('#go-main') && document.querySelector('#go-main')!==window.__r6OldButton`)); i++) await pause(100);
  check('確認單重新讀取同一份並保留草稿', askReads.filter(id=>id===pack.id).length>readsBefore && await ev(`localStorage.getItem('crewzero-ask-draft:' + ${JSON.stringify(pack.id)} + ':fixture-hash').includes('不入帳')`));
  for (let i=0; i<10 && await ev(`document.querySelector('#go-main')?.disabled`); i++) { await clickText('下一組 →'); await pause(100); }
  await ev(`document.querySelector('#go-main')?.click()`);
  for (let i = 0; i < 30 && !submitted; i++) await pause(100);
  const match = submitted?.text?.match(/```json\n([\s\S]*?)\n```/);
  const reply = match ? JSON.parse(match[1]) : null;
  check('送出選擇及重新交給 Zero 的略過標記', !!reply && reply.answers.some(x => x.id === 'r12' && x.choice === 'skip' && x.resent === true) && reply.answers.some(x => x.id === 'r8' && x.value === '不入帳'));
  check('日期一按送出及答案欄位', !!reply && reply.sheet?.basisAssumed === true && reply.answers.every(x => x.id && x.value && Object.keys(x).every(k => ['id','value','choice','to','target','resent'].includes(k))));
  check('R43 一般確認單所屬改動隨確認送出', !!reply && reply.sheet?.parent === 'ops');
  result = { changed: [{ rowId: 'r1', reason: 'gone' }], invalid: [], droppedLinks: [] };
  await go(pack.id, '這張單已確認，只餘下面 1 行要再看');
  check('R4 變更紅色提示只出一次且該行標紅', await ev(`(()=>{const n=[...document.querySelectorAll('.changed-top')].filter(x=>x.textContent.includes('確認前 Zero 再核對了一次'));const r=document.querySelector('#q-r1');return n.length===1 && r?.classList.contains('changed') && getComputedStyle(r).borderLeftColor!==getComputedStyle(document.querySelector('#u02-rows')).borderLeftColor;})()`));
  check('結果有變顯示 gone 及單行按鈕', await ev(`document.body.innerText.includes('原有事項已不存在或已取消') && document.body.innerText.includes('確認這一行') && !document.querySelector('#q-r2')`));
  await maybeShot('02-u02-confirm-sheet-changed');
  result = { changed: [], invalid: [{ rowId:'sheet', field:'basisDate' }], droppedLinks: [] };
  answers = Object.fromEntries(pack.questions.map(q => [q.id, { value:'accept' }]));
  await go(pack.id, '這張確認單已確認');
  check('全部已答及單頂資料未採用時不顯示整理中', await ev(`document.body.innerText.includes('這張確認單已確認') && !document.body.innerText.includes('整理中，完成後會在這裏更新') && document.body.innerText.includes('沒有採用')`));
  answers = {};
  result = null;
  cycle = true;
  await send('Page.navigate', { url: 'about:blank' });
  await send('Page.navigate', { url: 'http://127.0.0.1:' + port + '/ask.html#/ask/' + pack.id });
  for (let i = 0; i < 40; i++) { if (await ev(`location.hash === '#/ask/newer-sheet'`)) break; await pause(100); }
  await pause(1000);
  check('舊單轉頁不循環', await ev(`location.hash === '#/ask/newer-sheet'`));
  cycle = false;
  active = askPack; await go(askPack.id, '簡介給誰看');
  check('請 Zero 做一件事沿用範圍題', await ev("document.body.innerText.includes('簡介給誰看') && document.querySelector('#u02-grasp .eyebrow')?.textContent.includes('Zero 的理解')"));
  await maybeShot('03-b20-ask-plan-sheet-ask');
  check('做不到的改動附公司概覽連結', await ev(`document.body.innerText.includes('更改完成標準') && !!document.querySelector('a[href="/proofread.html"]')`));
  await clickText('補充一句或補附件');
  await ev(`(()=>{const t=document.querySelector('textarea[aria-label="補充或更正"]');t.value='工房丙會在本週提供包材報價。';t.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await clickText('送出補充');
  for (let i=0; i<30 && !supplement; i++) await pause(100);
  for (let i=0; i<30 && !(await ev(`document.querySelector('#supp-box .supp-busy')`)); i++) await pause(100);
  check('R4 整理中禁用確認且顯示補充內容', await ev(`document.querySelector('#go-main')?.disabled === true && document.querySelector('#supp-box .supp-busy')?.textContent.includes('工房丙會在本週提供包材報價」') && !document.querySelector('#supp-box .supp-busy')?.textContent.includes('。」') && !!document.querySelector('#supp-box .r4-spin')`));
  check('補充送 supplementOf 而非 packId', !!supplement && supplement.supplementOf === askPack.id && !('packId' in supplement));
  for (let i=0; i<70; i++) { if (await ev(`document.body.innerText.includes('補充未能處理，請重新送出')`)) break; await pause(100); }
  check('原輸入失敗後保留補充文字並可重送', await ev(`document.body.innerText.includes('補充未能處理，請重新送出') && document.querySelector('textarea[aria-label="補充或更正"]')?.value === '工房丙會在本週提供包材報價。'`));
  inputFailed = false;
  r48Runs=[{ref:'supplement-note',state:'waiting'}];
  await ev(`localStorage.setItem('crewzero-ask-draft:' + ${JSON.stringify(askPack.id)} + ':fixture-hash', JSON.stringify({savedAt:Date.now(),sheetBusy:{id:'supplement-note',text:'等候的內容',waiting:true,startedAt:Date.now()-600001}}))`);
  await go(askPack.id, '簡介給誰看');
  check('等候超過十分鐘可取消', await ev(`document.querySelector('#supp-box').textContent.includes('等候處理') && Array.from(document.querySelectorAll('#supp-box button')).some(b=>b.textContent.includes('取消補充'))`));
  if (process.env.CZ_SHOT_DIR) {
    const packKey = 'crewzero-ask-draft:' + pack.id + ':fixture-hash';
    const oldPackDraft = await ev(`localStorage.getItem(${JSON.stringify(packKey)})`);
    const askDraft = await ev(`localStorage.getItem(${JSON.stringify('crewzero-ask-draft:' + askPack.id + ':fixture-hash')})`);
    try {
      await ev(`localStorage.setItem(${JSON.stringify(packKey)}, JSON.stringify({savedAt:Date.now(),sheetBusy:{text:'工房丙會在本週提供包材報價。',startedAt:Date.now()}}))`);
      active = pack; await go(pack.id, '與綠野咖啡店會面');
      if (!await ev(`!!document.querySelector('#supp-box .supp-busy')`)) throw new Error('整理中畫面未出現');
      await maybeShot('02-u02-confirm-sheet-busy');
    } catch { console.log('SHOT FAILED preparing 02-u02-confirm-sheet-busy'); }
    finally {
      await ev(`(()=>{const k=${JSON.stringify(packKey)},v=${JSON.stringify(oldPackDraft)};if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,v);localStorage.setItem(${JSON.stringify('crewzero-ask-draft:' + askPack.id + ':fixture-hash')},${JSON.stringify(askDraft)})})()`);
      active = askPack; await go(askPack.id, '簡介給誰看');
    }
  }
  r48Runs=null;
  await clickText('取消補充');
  check('取消等候後保留文字並如實提示', await ev(`document.querySelector('#supp-box').textContent.includes('已取消等候補充') && document.querySelector('#supp-box textarea').value==='等候的內容'`));
  await ev(`localStorage.setItem('crewzero-ask-draft:' + ${JSON.stringify(askPack.id)} + ':fixture-hash', JSON.stringify({savedAt:Date.now(),sheetBusy:{id:'supplement-note',text:'舊草稿'}}))`);
  await go(askPack.id, '簡介給誰看');
  check('舊草稿缺少開始時間時可正常顯示等待', await ev(`document.querySelector('#supp-box').textContent.includes('舊草稿') && !document.querySelector('#supp-box').textContent.includes('取消補充')`));
  // R4b：伺服器狀態優先，本機無草稿、失敗重試及重複補充。
  const r4bKey = 'crewzero-ask-draft:' + askPack.id + ':fixture-hash';
  const r4bDraft = async expression => {
    await send('Page.navigate', { url:'about:blank' });
    const blank = 'http://127.0.0.1:' + port + '/names.js';
    await send('Page.navigate', { url:blank });
    for (let i=0; i<50; i++) { if (await ev(`location.href === ${JSON.stringify(blank)} && document.readyState === 'complete'`)) { await ev(expression); return; } await pause(100); }
    throw new Error('R4b 同源空白頁未載入');
  };
  await r4bDraft(`localStorage.removeItem(${JSON.stringify(r4bKey)})`);
  r4bState='running'; inputFailed=true;
  await go(askPack.id, '簡介給誰看');
  check('R15 整理中沒有 null 文字', await ev(`!document.querySelector('#supp-box').textContent.includes('null')`));
  check('R4b 無本機草稿時伺服器 running 顯示整理中及停用確認', await ev(`!!document.querySelector('#supp-box .supp-busy') && document.querySelector('#go-main')?.disabled === true && !(JSON.parse(localStorage.getItem(${JSON.stringify(r4bKey)}) || '{}').sheetBusy)`));
  await r4bDraft(`localStorage.setItem(${JSON.stringify(r4bKey)}, JSON.stringify({savedAt:Date.now(),sheetBusy:{id:'supplement-note',text:'仍在整理',startedAt:Date.now()},sheetSuppFailed:true}))`);
  await go(askPack.id, '簡介給誰看');
  check('R4b running 優先於本機及工作狀態的失敗', await ev(`document.querySelector('#supp-box .supp-busy')?.textContent.includes('仍在整理') && !document.querySelector('#supp-retry') && document.querySelector('#go-main')?.disabled`));
  r4bState='failed';
  for (let i=0; i<70 && !(await ev(`!!document.querySelector('#supp-retry')`)); i++) await pause(100);
  check('R4b 整理中轉 failed 即顯示失敗及重試', await ev(`document.querySelector('#supp-box').textContent.includes('補充未能處理，請重新送出') && document.querySelector('#supp-retry')?.textContent === '重試' && !document.querySelector('#supp-box .supp-busy')`));
  await r4bDraft(`localStorage.removeItem(${JSON.stringify(r4bKey)})`);
  await go(askPack.id, '簡介給誰看');
  await ev(`document.querySelector('#supp-retry').click()`);
  check('R4b 無本機文字時重試聚焦補充框', await ev(`!document.querySelector('#supp-box').hidden && document.activeElement === document.querySelector('#supp-box textarea') && !document.activeElement.value`));
  await r4bDraft(`localStorage.setItem(${JSON.stringify(r4bKey)}, JSON.stringify({savedAt:Date.now(),sheetBusy:{id:'r4b-note',text:'保留的重試內容',startedAt:Date.now()}}))`);
  r4bPosts=[]; r4bState='failed';
  await go(askPack.id, '簡介給誰看');
  check('R4b failed 覆蓋本機整理中草稿', await ev(`document.querySelector('#supp-box').textContent.includes('補充未能處理，請重新送出') && document.querySelector('#supp-box textarea')?.value === '保留的重試內容' && !!document.querySelector('#supp-retry')`));
  await ev(`document.querySelector('#supp-retry').click()`);
  for (let i=0; i<30 && !r4bPosts.length; i++) await pause(100);
  check('R4b 有文字時直接重送同內容及同一確認單', r4bPosts.length === 1 && r4bPosts[0].text === '保留的重試內容' && r4bPosts[0].supplementOf === askPack.id);
  await r4bDraft(`localStorage.setItem(${JSON.stringify(r4bKey)}, JSON.stringify({savedAt:Date.now(),sheetSuppText:'草稿中的重試內容'}))`);
  r4bState='failed'; r4bPosts=[];
  await go(askPack.id, '簡介給誰看');
  await ev(`document.querySelector('#supp-retry').click()`);
  for (let i=0; i<30 && !r4bPosts.length; i++) await pause(100);
  check('R4b 補充草稿文字亦可直接重試', r4bPosts.length === 1 && r4bPosts[0].text === '草稿中的重試內容' && r4bPosts[0].supplementOf === askPack.id);
  r4bState=null; r4bBusyResponse=true; r4bPosts=[]; inputFailed=false;
  await r4bDraft(`localStorage.removeItem(${JSON.stringify(r4bKey)})`);
  await go(askPack.id, '簡介給誰看');
  await clickText('補充一句或補附件');
  await ev(`document.querySelector('#supp-box textarea').value='重複補充內容'`);
  await clickText('送出補充');
  for (let i=0; i<30 && !(await ev(`document.querySelector('#supp-box').textContent.includes('上一次補充仍在整理中，請稍後再補充。')`)); i++) await pause(100);
  check('R4b 409 busy 顯示指定字句並保留內容', r4bPosts.length === 1 && await ev(`document.querySelector('#supp-box').textContent.includes('上一次補充仍在整理中，請稍後再補充。') && document.querySelector('#supp-box textarea').value === '重複補充內容'`));
  r4bBusyResponse=false;
  await r4bDraft(`localStorage.removeItem(${JSON.stringify(r4bKey)})`);
  // A8：沿用確認單雜項行；同時覆核預設接受與重新交給 Zero。
  const miscRow = structuredClone(pack.questions.find(q => q.id === 'r12'));
  miscRow.id = 'a8-misc';
  const a8Ask = { ...structuredClone(askPack), id: 'a8-adhoc', said: askPack.said + miscRow.row.sourceQuote + '。', questions: [...structuredClone(askPack.questions), miscRow] };
  active = a8Ask; submitted = null;
  await go(a8Ask.id, '簡介給誰看');
  check('A8 請 Zero 做一件事顯示雜項及重新交給 Zero', await ev(`document.body.innerText.includes('對不上的句子') && document.body.innerText.includes(${JSON.stringify(miscRow.row.sourceQuote)}) && Array.from(document.querySelectorAll('button')).some(b => b.textContent.trim() === '重新交給 Zero') && !document.querySelector('#q-a8-misc')`));
  await ev(`document.querySelector('#go-main')?.click()`);
  await ev(`document.querySelector('#do-confirm')?.click()`);
  for (let i=0; i<30 && !submitted; i++) await pause(100);
  const a8Match = submitted?.text?.match(/```json\n([\s\S]*?)\n```/);
  const a8Reply = a8Match ? JSON.parse(a8Match[1]) : null;
  check('A8 確認後雜項以 accept 行送出', !!a8Reply && a8Reply.batch.includes(miscRow.id) && a8Reply.answers.some(a => a.id === miscRow.id && a.value === 'accept' && a.choice === 'accept'));
  const a8Resent = { ...a8Ask, id: 'a8-adhoc-resent' };
  active = a8Resent; submitted = null;
  await go(a8Resent.id, '簡介給誰看');
  await clickText('重新交給 Zero');
  check('A8 重新交給 Zero 留在本頁並預填原句', await ev(`location.hash.includes('a8-adhoc-resent') && document.body.innerText.includes('已重新交給 Zero') && !document.querySelector('#tell-form').hidden && document.querySelector('#quick-text').value.includes(${JSON.stringify(miscRow.row.sourceQuote)})`));
  await ev(`document.querySelector('#go-main')?.click()`);
  await ev(`document.querySelector('#do-confirm')?.click()`);
  for (let i=0; i<30 && !submitted; i++) await pause(100);
  const a8ResentMatch = submitted?.text?.match(/```json\n([\s\S]*?)\n```/);
  const a8ResentReply = a8ResentMatch ? JSON.parse(a8ResentMatch[1]) : null;
  check('A8 重新交給 Zero 後送出 skip 及 resent', !!a8ResentReply && a8ResentReply.answers.some(a => a.id === miscRow.id && a.value === 'skip' && a.choice === 'skip' && a.resent === true));
  check('U02 及 A8 雜項只送 accept 或 skip，重新交給 Zero 必須是 skip', [reply?.answers.find(a => a.id === 'r12'), a8Reply?.answers.find(a => a.id === miscRow.id), a8ResentReply?.answers.find(a => a.id === miscRow.id)].every(a => !!a && ['accept','skip'].includes(a.value) && (!a.resent || a.value === 'skip' && a.choice === 'skip')));
  // R9：原因字句按每一雜項行顯示；沒有或不認識的鍵不顯示原因。
  const r9Row = (id, quote, reasonKey) => {
    const q = structuredClone(miscRow); q.id = id; q.row.sourceQuote = quote;
    if (reasonKey !== undefined) q.row.reasonKey = reasonKey; else delete q.row.reasonKey;
    return q;
  };
  const r9Rows = [
    r9Row('r9-relative', '下星期三再跟進甲公司', 'sheetMiscRelativeDate'),
    r9Row('r9-none', '工房乙那邊好像有新消息'),
    r9Row('r9-unknown', '試飲裝包材可能要調整', 'sheetMiscUnknown'),
    r9Row('r9-nonstring', '首月訂閱價格有待確認', 'toString'),
    r9Row('r9-followup', '上星期已約好，本月 1 日再跟進工房丙', 'sheetMiscFollowUpBeforeEvent')
  ];
  const r9Pack = { ...structuredClone(askPack), id:'r9-misc-reason', said:askPack.said + r9Rows.map(q => q.row.sourceQuote).join('。') + '。', questions:[...structuredClone(askPack.questions), ...r9Rows] };
  active = r9Pack; submitted = null;
  await go(r9Pack.id, '下星期三再跟進甲公司');
  const r9Quote = quote => `Array.from(document.querySelectorAll('.srow.lite .r4-quote')).find(p => p.textContent.includes(${JSON.stringify(quote)}))`;
  check('R9 相對日子原因顯示在原句下方', await ev(`(()=>{const p=${r9Quote(r9Rows[0].row.sourceQuote)}, n=p?.nextElementSibling;return !!n && n.matches('p.small.muted') && n.textContent === '這句用了「下星期三」一類相對日子，但這次沒有填寫發生日期，Zero 未能換算。可補上日期後再交給 Zero。';})()`));
  check('R9 沒有原因鍵或找不到字句時不留空行', await ev(`(()=>{const quotes=${JSON.stringify(r9Rows.slice(1,4).map(q => q.row.sourceQuote))};return quotes.every(q=>{const p=Array.from(document.querySelectorAll('.srow.lite .r4-quote')).find(x=>x.textContent.includes(q));return p?.nextElementSibling?.tagName === 'BUTTON';});})()`));
  check('R9 跟進日期原因顯示在原句下方', await ev(`(()=>{const p=${r9Quote(r9Rows[4].row.sourceQuote)}, n=p?.nextElementSibling;return !!n && n.matches('p.small.muted') && n.textContent === '這項跟進的日子早於事件發生的日子，Zero 未能確定是否仍要跟進。如仍需要，可補上新日子後再交給 Zero。';})()`));
  check('R9 畫面不顯示原因鍵名', await ev(`!document.body.innerText.includes('sheetMisc')`));
  await maybeShot('18-sheet-misc-reason');
  // R10：只有與現有工作相關的交辦才在單頂顯示工作標題。
  const r10Request = { target:'tk-1', targetTitle:'準備試飲裝寄送清單' };
  const r10Related = { ...structuredClone(askPack), id:'r10-related', request:r10Request };
  active = r10Related; answers = {}; result = null; await go(r10Related.id, '簡介給誰看');
  check('R10 單頂說明下顯示現有工作標題而不顯示編號', await ev(`(()=>{const h=document.querySelector('.sheet-head'), p=[...h.querySelectorAll('p')].find(x=>x.textContent===window.SOS_NAMES.ui.u02AskLead), n=p?.nextElementSibling;return !!n && n.matches('p.small.muted') && n.textContent==='與現有工作「準備試飲裝寄送清單」相關' && !document.body.innerText.includes('tk-1');})()`));
  const r10Buttons = await ev(`[...document.querySelectorAll('button')].map(b=>b.textContent.trim())`);
  await maybeShot('19-adhoc-related-task');
  const r10Cases = [
    { id:'r10-new', request:{ ...r10Request, target:'new' } },
    { id:'r10-no-request' },
    { id:'r10-no-target', request:{ targetTitle:r10Request.targetTitle } },
    { id:'r10-empty-title', request:{ ...r10Request, targetTitle:'   ' } },
    { id:'r10-nonstring-title', request:{ ...r10Request, targetTitle:123 } },
    { id:'r10-order', type:'order', request:r10Request },
    { id:'r10-general', type:pack.type, request:r10Request, general:true }
  ];
  for (const test of r10Cases) {
    const { general, ...fields } = test;
    const item = { ...structuredClone(general ? pack : askPack), ...fields };
    if (!Object.hasOwn(fields, 'request')) delete item.request;
    active = item; await go(item.id, general ? '與綠野咖啡店會面' : '簡介給誰看');
    check('R10 不適用時沒有相關工作字句或空行：' + item.id, await ev(`(()=>{const h=document.querySelector('.sheet-head');return !!h && !h.textContent.includes('與現有工作「') && !h.textContent.includes('tk-1') && ![...h.querySelectorAll('p.small.muted')].some(p=>!p.textContent.trim());})()`));
    if (item.id === 'r10-no-request') check('R10 顯示說明不改變選項', JSON.stringify(await ev(`[...document.querySelectorAll('button')].map(b=>b.textContent.trim())`)) === JSON.stringify(r10Buttons));
  }
  // R20：沒有確認單的交辦問卷亦顯示相關工作。
  const r20Questionnaire = { ...structuredClone(askPack), id:'r20-questionnaire', request:r10Request };
  delete r20Questionnaire.sheet; active=r20Questionnaire; answers={}; result=null; await go(r20Questionnaire.id, '簡介給誰看');
  check('R20 問卷頁頂顯示相關工作，不顯示編號', await ev(`(()=>{const h=document.querySelector('.hero'), p=[...h.querySelectorAll('p.small.muted')].find(x=>x.textContent==='與現有工作「準備試飲裝寄送清單」相關');return !!p && !h.textContent.includes('tk-1')})()`));
  const r20Buttons=await ev(`[...document.querySelectorAll('button')].map(b=>b.textContent.trim())`);
  active={...r20Questionnaire,id:'r20-questionnaire-new',request:{...r10Request,target:'new'}}; await go(active.id, '簡介給誰看');
  check('R20 新工作問卷不顯示相關工作且選項不變', await ev(`!document.querySelector('.hero').textContent.includes('與現有工作「')`) && JSON.stringify(await ev(`[...document.querySelectorAll('button')].map(b=>b.textContent.trim())`))===JSON.stringify(r20Buttons));
  const a8Order = { ...structuredClone(askPack), id: 'a8-order', type: 'order', sheet: { ...askPack.sheet, formType: 'plan' } };
  active = a8Order;
  await go(a8Order.id, '簡介給誰看');
  check('A8 想改計劃沒有雜項時不顯示該組', await ev(`!document.body.innerText.includes('對不上的句子') && !Array.from(document.querySelectorAll('button')).some(b => b.textContent.trim() === '重新交給 Zero')`));
  if (process.env.CZ_SHOT_DIR) {
    try {
      const row = structuredClone(pack.questions.find(q => q.id === 'r1'));
      row.kind = 'choice'; row.options = [{text:'同意改為 11 月 27 日',rec:true},{text:'維持 11 月 20 日'}]; row.value = '同意改為 11 月 27 日';
      const planPack = { ...structuredClone(pack), id:'shot-plan', type:'order', sheet:{...pack.sheet,formType:'plan'}, questions:[row], cannot:structuredClone(askPack.cannot) };
      active = planPack; await go(planPack.id, row.ask);
      if (!await ev(`document.body.innerText.includes('Zero 擬好的改動')`)) throw new Error('畫面缺少「Zero 擬好的改動」');
      await maybeShot('03-b20-ask-plan-sheet-plan');
    } catch (e) { console.log('SHOT FAILED preparing 03-b20-ask-plan-sheet-plan: ' + e.message); }
    finally { active = a8Order; }
  }
  // A17：跟進日期以瀏覽器本機今日計算，跨夏令時間仍按日曆日比較。
  const a17Dates = await ev(`(() => { const d=new Date(), iso=x=>[x.getFullYear(),String(x.getMonth()+1).padStart(2,'0'),String(x.getDate()).padStart(2,'0')].join('-'), shifted=n=>{const x=new Date(d.getFullYear(),d.getMonth(),d.getDate());x.setDate(x.getDate()+n);return iso(x)}; return {past:shifted(-7),today:shifted(0),future:shifted(2)}; })()`);
  const a17Row = (id, date) => { const q=structuredClone(pack.questions.find(x => x.row?.kind === 'followUp' && x.row.op === 'add')); q.id=id; q.mustDecide=false; q.row.to.date=date; return q; };
  const a17Pack = { ...structuredClone(pack), id:'a17-followup-dates', questions:[a17Row('a17-past',a17Dates.past),a17Row('a17-today',a17Dates.today),a17Row('a17-future',a17Dates.future)] };
  active=a17Pack; answers={}; result=null; await go(a17Pack.id, '與綠野咖啡店會面');
  check('R4 零數省略並計入可按建議處理的行', await ev(`document.querySelector('[data-r4-counts]')?.textContent === '不用決定 3 行'`));
  check('A17 過期跟進日期旁顯示日曆日數', await ev(`(() => { const p=document.querySelector('#q-a17-past .sr-chg'), hint=p?.querySelector('.small.muted'); const day=${JSON.stringify(a17Dates.past)}.split('-').map(Number); const today=new Date(); const n=(Date.UTC(today.getFullYear(),today.getMonth(),today.getDate())-Date.UTC(day[0],day[1]-1,day[2]))/86400000; return !!hint && hint.textContent === '已過 '+n+' 日' && hint.previousSibling?.textContent === ' · ' && hint.previousSibling.previousSibling?.textContent.includes(day[1]+' 月 '+day[2]+' 日'); })()`));
  check('A17 今日及未來跟進日期沒有過期提示', await ev(`['a17-today','a17-future'].every(id => { const p=document.querySelector('#q-'+id+' .sr-chg'); return !!p && !p.querySelector('.small.muted') && !p.textContent.includes('已過'); })`));

  // R8：一般個案核對兩種確認單標題和想改計劃的進度。
  const r8Adhoc = { ...a8Ask, id:'r8-adhoc-scope' }; active = r8Adhoc; answers = {}; result = null; await go(r8Adhoc.id, '簡介給誰看');
  check('R8 請 Zero 做一件事保留範圍標題', await ev(`document.querySelector('.cards h3')?.textContent.includes('Zero 先問清範圍') && !document.querySelector('.cards h3')?.textContent.includes('Zero 擬好的改動')`));
  const r8Order = { ...a8Order, id:'r8-order-scope' }; active = r8Order; await go(r8Order.id, '簡介給誰看');
  check('R8 想改計劃顯示原型標題及進度', await ev(`(()=>{const s=document.querySelector('.cards .sec-row'), p=document.querySelector('#cbar .prog-n');return !!s && /^Zero 擬好的改動（[0-9]+ 題）$/.test(s.querySelector('.eyebrow')?.textContent || '') && s.querySelector('.kv-line')?.textContent === window.SOS_NAMES.ui.r8PlanScopeHint && /^Zero 擬好的改動：已答 [0-9]+／[0-9]+$/.test(p?.textContent || '');})()`));
  // R8：同一確認單有相近紀錄及無相近紀錄，檢查顯示、選項與送出格式。
  const r8Money = structuredClone(pack.questions.find(q => q.id === 'r8'));
  r8Money.id='r8-dup'; r8Money.ask='包材店：包材發票 HK$500.00'; r8Money.about='包材店';
  r8Money.row.sourceQuote='月月鮮烘支付包材店發票'; r8Money.row.actorIds=[]; r8Money.actorIds=[]; r8Money.needsDate=false; r8Money.mustDecide=true;
  r8Money.money.payer='包材店'; r8Money.money.what='包材店發票';
  r8Money.dup=[{date:'2026-11-12',payer:'包材店',amountCents:50000,currency:'HKD',where:'ledger',why:'number',no:'INV100',noShown:'INV-100'},{date:'2026-11-11',payer:'包材店',amountCents:50000,currency:'HKD',where:'waiting',why:'payer'}];
  const r8Plain=structuredClone(r8Money); r8Plain.id='r8-plain'; r8Plain.ask='另一筆包材費 HK$500.00'; delete r8Plain.dup;
  const r8Pack={...structuredClone(pack),id:'r8-money-dup',title:'月月鮮烘的包材發票',said:'11 月 12 日已付包材店發票 HK$500。',sheet:{...pack.sheet,actorIds:['pr-pack']},questions:[r8Money,r8Plain]};
  active=r8Pack; submitted=null; await go(r8Pack.id,'包材店：包材發票');
  check('R8 重複提示在選項之前，顯示兩筆日期、對方、金額及原因', await ev(`(()=>{const r=document.querySelector('#q-r8-dup'), l=r?.querySelectorAll('.dup-list li'), acts=r?.querySelector('.sr-acts'); return !!r && !!acts && !!l && l.length===2 && r.textContent.includes('可能重複入帳，以下紀錄與這一筆相近：') && ['2026 年 11 月 12 日','包材店','500.00','單據號碼相同（INV-100）'].every(x=>l[0].textContent.includes(x)) && ['2026 年 11 月 11 日','包材店','500.00','對方及金額相同，日期相近'].every(x=>l[1].textContent.includes(x)) && r.textContent.includes('如屬同一筆，請按「不入帳」；不是的話，照常確認。') && !!(l[0].compareDocumentPosition(acts) & Node.DOCUMENT_POSITION_FOLLOWING);})()`));
  check('R8 有無提示的收支行選項和預設相同', await ev(`['r8-dup','r8-plain'].every(id=>{const r=document.querySelector('#q-'+id),b=[...r.querySelectorAll('.sr-acts button')];return b.length===2 && b.map(x=>x.textContent.trim()).join('|')==='確認入帳|不入帳' && b.every(x=>x.getAttribute('aria-pressed')==='false')}) && !document.querySelector('#q-r8-plain .dup-list')`));
  await maybeShot('17-sheet-money-dup');
  await ev(`document.querySelector('#q-r8-dup .sr-acts button').click()`);
  await ev(`document.querySelector('#q-r8-plain .sr-acts button').click()`);
  await ev(`document.querySelector('#go-main')?.click()`);
  for (let i=0;i<30 && !submitted;i++) await pause(100);
  const r8Match=submitted?.text?.match(/```json\n([\s\S]*?)\n```/), r8Reply=r8Match ? JSON.parse(r8Match[1]) : null;
  const r8Answers=r8Reply?.answers?.filter(a=>['r8-dup','r8-plain'].includes(a.id)) || [];
  check('R8 有無提示送出答案格式相同', r8Answers.length===2 && r8Answers.every(a=>a.value==='確認入帳' && Object.keys(a).sort().join('|')==='id|value'));
  // R20：代號及伺服器已有正常題句兩種形式均顯示收支資料一次。
  const r20Money=structuredClone(r8Money); r20Money.id='r20-money'; r20Money.ask='money'; r20Money.money={date:'2026-11-10',payer:'綠山生豆貿易',amountCents:486000,currency:'HKD',what:'咖啡生豆'}; delete r20Money.row.sourceQuote; delete r20Money.dup;
  const r20Normal=structuredClone(r20Money); r20Normal.id='r20-normal'; r20Normal.ask='綠山生豆貿易：咖啡生豆 HK$4,860.00';
  const r20RowKind=structuredClone(r20Money); r20RowKind.id='r20-row-kind'; r20RowKind.kind='other';
  active={...structuredClone(pack),id:'r20-money-sheet',questions:[r20Money,r20Normal,r20RowKind]}; answers={}; result=null; submitted=null; await go(active.id,'綠山生豆貿易');
  check('R20 收支代號行顯示日期、對方、金額、內容且不顯示代號',await ev(`(()=>{const r=document.querySelector('#q-r20-money');return !!r && ['2026 年 11 月 10 日','綠山生豆貿易','HK$4,860.00','咖啡生豆'].every(x=>r.textContent.includes(x))&&!r.textContent.includes('money')})()`));
  check('R20 正常題句的資料不重複，列出日期',await ev(`(()=>{const r=document.querySelector('#q-r20-normal'),t=r.textContent;return t.includes('2026 年 11 月 10 日')&&['綠山生豆貿易','咖啡生豆','HK$4,860.00'].every(x=>t.split(x).length===2)})()`));
  check('R20 row.kind 為收支時亦顯示資料',await ev(`(()=>{const t=document.querySelector('#q-r20-row-kind')?.textContent||'';return ['2026 年 11 月 10 日','綠山生豆貿易','HK$4,860.00','咖啡生豆'].every(x=>t.includes(x))&&!t.includes('money')})()`));
  // R28：收支類別、退款及附件不相符的說明。
  const r28Expense=structuredClone(r20Money); r28Expense.id='r28-expense'; r28Expense.money={date:'2026-11-10',payer:'包材店',amountCents:50000,currency:'HKD',what:'包裝材料',category:'otherOut'};
  const r28Refund=structuredClone(r28Expense); r28Refund.id='r28-refund'; r28Refund.money.refund=true;
  const r28Unknown=structuredClone(r28Expense); r28Unknown.id='r28-unknown'; r28Unknown.money.category='unknown-category';
  const r28InAsk=structuredClone(r28Expense); r28InAsk.id='r28-in-ask'; r28InAsk.ask='其他支出';
  const r28Issue={file:'包材發票-11月.jpg',files:['烘豆收據.jpg','送貨單.pdf']};
  const r28Misc=structuredClone(miscRow); r28Misc.id='r28-misc'; r28Misc.row.sourceQuote='月月鮮烘的附件'; r28Misc.row.reasonKey='sheetMiscFollowUpBeforeEvent'; r28Misc.row.to={moneyIssue:r28Issue};
  const r28Empty=structuredClone(r28Misc); r28Empty.id='r28-empty'; r28Empty.row.sourceQuote='月月鮮烘的另一附件'; r28Empty.row.to.moneyIssue.files=[];
  active={...structuredClone(pack),id:'r28-money-sheet',title:'月月鮮烘的收支',questions:[r28Expense,r28Refund,r28Unknown,r28Misc,r28Empty]}; answers={}; result=null; submitted=null; await go(active.id,'包裝材料');
  check('R28 類別在內容後金額前，非退款無標示',await ev(`(()=>{const r=document.querySelector('#q-r28-expense'),t=r.textContent,c=window.SOS_NAMES.ui.mnyCat_otherOut;return t.indexOf('包裝材料')<t.indexOf(c)&&t.indexOf(c)<t.indexOf('HK$500.00')&&!r.querySelector('.tag.amber')})()`));
  check('R28 退款標示緊接類別標題',await ev(`(()=>{const r=document.querySelector('#q-r28-refund'),b=r.querySelector('b'),tag=b.nextElementSibling;return tag?.matches('.tag.amber')&&tag.textContent===window.SOS_NAMES.ui.mnyRefundTag})()`));
  check('R28 收支行只有入帳及不入帳',await ev(`['r28-expense','r28-refund'].every(id=>{const b=[...document.querySelectorAll('#q-'+id+' .sr-acts button')].map(x=>x.textContent.trim());return b.join('|')===[window.SOS_NAMES.ui.mnyConfirm,window.SOS_NAMES.ui.mnyReject].join('|')})`));
  check('R28 未知類別不顯示鍵名',await ev(`(()=>{const u=document.querySelector('#q-r28-unknown').textContent,c=window.SOS_NAMES.ui.mnyCat_otherOut;return !u.includes('unknown-category')&&!u.includes('mnyCat_')&&!u.includes(c)})()`));
  check('R28 附件提示全文、連結及原因後次序正確',await ev(`(()=>{const q=[...document.querySelectorAll('.srow.lite .r4-quote')].find(x=>x.textContent.includes('月月鮮烘的附件')),reason=q?.nextElementSibling,p=reason?.nextElementSibling,a=p?.querySelector('a'),n=window.SOS_NAMES;return reason?.textContent===n.ui.sheetMiscFollowUpBeforeEvent&&p?.textContent===n.t('sheetMoneyIssue',{file:'包材發票-11月.jpg',files:'烘豆收據.jpg、送貨單.pdf'})&&a?.textContent===n.ui.mnyTab&&a.getAttribute('href')==='/dashboard/money?add=1'&&!!p.nextElementSibling?.matches('button')})()`));
  check('R28 空附件清單不顯示提示並保留按鈕',await ev(`(()=>{const q=[...document.querySelectorAll('.srow.lite .r4-quote')].find(x=>x.textContent.includes('月月鮮烘的另一附件'));return !q.parentElement.textContent.includes('這次的附件：')&&!!q.parentElement.querySelector('button')})()`));
  active={...structuredClone(pack),id:'r28-in-ask-sheet',title:'月月鮮烘的收支',questions:[r28InAsk]}; answers={}; result=null; submitted=null; await go(active.id,'其他支出');
  check('R28 題目已有類別不重複',await ev(`(()=>{const t=document.querySelector('#q-r28-in-ask').textContent,c=window.SOS_NAMES.ui.mnyCat_otherOut;return t.split(c).length===2})()`));
  // R35：分開確認單，核對附件不符、通用原因及原文沒有金額數字。
  const r35Cases=[
    {quote:'月月鮮烘附件不符',issue:{file:'月月鮮烘收據.jpg',files:['工房報價.pdf'],fileOk:false},key:'sheetMoneyIssue'},
    {quote:'月月鮮烘款項待核對',issue:{file:'咖啡豆收據.txt',files:['咖啡豆收據.txt'],fileOk:true,amountText:'800'},key:'r35MoneyCheck'},
    {quote:'月月鮮烘款項數字未找到',issue:{file:'咖啡豆收據.txt',files:['咖啡豆收據.txt'],fileOk:true,reasonKey:'amountNotInQuote'},key:'r35MoneyAmount'},
    {quote:'月月鮮烘舊款項待核對',issue:{file:'咖啡豆收據.txt',files:['咖啡豆收據.txt']},key:'r35MoneyCheck'},
    {quote:'月月鮮烘已確認附件',issue:{fileOk:true},key:'r35MoneyCheck'}
  ];
  const r35Rows=r35Cases.map((c,i)=>{const q=structuredClone(r28Misc);q.id='r35-'+i;q.row.sourceQuote=c.quote;q.row.to.moneyIssue=c.issue;return q;});
  active={...structuredClone(pack),id:'r35-money-sheet',title:'月月鮮烘的收支',questions:r35Rows}; answers={}; result=null; submitted=null; await go(active.id,r35Cases[0].quote);
  for (const c of r35Cases) {
    check('R35 確認單：'+c.quote,await ev(`(()=>{const c=${JSON.stringify(c)},n=window.SOS_NAMES,q=[...document.querySelectorAll('.srow.lite .r4-quote')].find(x=>x.textContent.includes(c.quote)),p=q?.nextElementSibling?.nextElementSibling,a=p?.querySelector('a'),expected=c.key==='sheetMoneyIssue'?n.t(c.key,{file:c.issue.file,files:c.issue.files.join('、')}):n.ui[c.key];return p?.textContent===expected&&a?.textContent===n.ui.mnyTab&&a.getAttribute('href')==='/dashboard/money?add=1'&&(c.key==='sheetMoneyIssue'||!p.textContent.includes('附件')&&!p.textContent.includes('不是這次交來的附件'))})()`));
  }
  // R25：新對象相似、確認時才出現相似對象，以及既有工作題。
  refs.actors['r25-candidate'] = {name:'陳雅文'}; refs.actors['r25-other'] = {name:'李志明'};
  choices.actors.push({id:'r25-candidate',name:'陳雅文'}, {id:'r25-other',name:'李志明'});
  const r25Actor = structuredClone(pack.questions.find(q => q.row?.kind === 'newActor'));
  Object.assign(r25Actor, {id:'r25-actor', ask:'月月鮮烘：加入陳小姐', sameThing:true, mustDecide:true});
  Object.assign(r25Actor.row, {similarTo:'r25-candidate', similarHow:'contains', candidate:'r25-candidate', candidateTitle:'陳雅文', to:{name:'陳小姐',kind:'customer',org:'月月鮮烘'}});
  const r25Pack = (id, row) => ({...structuredClone(pack), id, title:'月月鮮烘的確認單', questions:[structuredClone(row)]});
  const r25Answer = () => { const m=submitted?.text?.match(/```json\n([\s\S]*?)\n```/); return m ? JSON.parse(m[1]).answers[0] : null; };
  for (const [index, expected] of [[0,{choice:'retarget',target:'r25-candidate'}],[1,{choice:'accept'}],[2,{choice:'skip'}],[3,{choice:'retarget',target:'r25-other'}]]) {
    active=r25Pack('r25-choice-'+index,r25Actor); answers={}; result=null; submitted=null; await go(active.id,'月月鮮烘：加入陳小姐');
    if (index===0) check('R25 新對象說明、三個選項次序及對象入口', await ev(`(()=>{const r=document.querySelector('#q-r25-actor'),b=[...r.querySelectorAll('.sr-acts button.seg')];return r.querySelector('.same-q')?.textContent==='聯絡人中已有「陳雅文」，兩個名稱可能是同一個人。' && b.map(x=>x.textContent.trim()).join('|')==='是「陳雅文」本人，記為別名|另一個對象，加入聯絡人（客戶）|不加入' && r.textContent.includes('其實是聯絡人中已有的人？') && !r.textContent.includes('是不是同一件事？')})()`));
    if (index<3) await ev(`document.querySelectorAll('#q-r25-actor .sr-acts button.seg')[${index}].click()`);
    else {
      await ev(`document.querySelector('#q-r25-actor .sr-acts button.link').click(); const s=document.querySelector('#q-r25-actor .u02-editor select'); s.value='r25-other'; document.querySelector('#q-r25-actor .u02-editor button').click()`);
      check('R25 選另一對象後三個按鈕均未按且顯示所選姓名', await ev(`(()=>{const r=document.querySelector('#q-r25-actor');return [...r.querySelectorAll('.sr-acts button.seg')].every(b=>b.getAttribute('aria-pressed')==='false') && [...r.querySelectorAll('p')].some(p=>p.textContent==='李志明')})()`));
    }
    if (index===0) check('R25 選候選對象後別名按鈕顯示已按', await ev(`document.querySelector('#q-r25-actor .sr-acts button.seg').getAttribute('aria-pressed')==='true'`));
    await ev(`document.querySelector('#go-main').click()`); for(let i=0;i<30&&!submitted;i++) await pause(100);
    const answer=r25Answer(); check('R25 送出選擇 '+index, !!answer && answer.choice===expected.choice && (expected.target ? answer.target===expected.target : !Object.hasOwn(answer,'target')));
  }
  for (const [suffix,kind] of [['missing',undefined],['unknown','unknown']]) {
    const row=structuredClone(r25Actor); if(kind===undefined) delete row.row.to.kind; else row.row.to.kind=kind;
    active=r25Pack('r25-kind-'+suffix,row); result=null; answers={}; await go(active.id,'月月鮮烘：加入陳小姐');
    check('R25 無類別或不認識類別用無括號字句：'+suffix, await ev(`document.querySelectorAll('#q-r25-actor .sr-acts button.seg')[1].textContent==='另一個對象，加入聯絡人'`));
  }
  const r25Initial=structuredClone(r25Actor); delete r25Initial.sameThing; for(const k of ['similarTo','similarHow','candidate','candidateTitle']) delete r25Initial.row[k];
  active=r25Pack('r25-changed',r25Initial); answers={}; result=null; submitted=null; await go(active.id,'月月鮮烘：加入陳小姐');
  r25ChangedOnSubmit=true; await ev(`document.querySelector('#q-r25-actor .sr-acts button.seg').click(); document.querySelector('#go-main').click()`); for(let i=0;i<30&&!submitted;i++) await pause(100);
  check('R25 結果變更前已送出 accept',r25Answer()?.choice==='accept');
  for(let i=0;i<100 && !await ev(`!!document.querySelector('#q-r25-actor .changed-note')`);i++) await pause(100);
  r25ChangedOnSubmit=false;
  check('R25 相似提示、三選未預選且必須重選',await ev(`(()=>{const r=document.querySelector('#q-r25-actor'),n=r.querySelector('.changed-note'),b=[...r.querySelectorAll('.sr-acts button.seg')];return n.textContent==='聯絡人中已有名稱相近的對象「陳雅文」，請重新選擇。' && !n.textContent.includes('未命名') && b.length===3 && b.every(x=>x.getAttribute('aria-pressed')==='false') && document.querySelector('#go-main').disabled})()`));
  await ev(`document.querySelector('#q-r25-actor .sr-acts button.seg').click()`); await go(active.id,'月月鮮烘：加入陳小姐');
  check('R25 同一結果重新載入保留重新選擇',await ev(`document.querySelector('#q-r25-actor .sr-acts button.seg').getAttribute('aria-pressed')==='true' && !document.querySelector('#go-main').disabled`));
  result={...result,at:'2026-11-14T01:11:00',changed:[{rowId:'r25-actor',reason:'similar',now:{op:'similar',similarTo:'r25-candidate'}}]}; await go(active.id,'月月鮮烘：加入陳小姐');
  check('R25 相似名稱缺漏時從對象名單取名',await ev(`document.querySelector('#q-r25-actor .changed-note').textContent==='聯絡人中已有名稱相近的對象「陳雅文」，請重新選擇。'`));
  const r25Work=structuredClone(pack.questions.find(q=>q.sameThing && q.row?.kind==='followUp')); r25Work.id='r25-work'; r25Work.mustDecide=true;
  active=r25Pack('r25-work-pack',r25Work); answers={}; result=null; await go(active.id,r25Work.ask);
  check('R25 工作題保留原本字句、工作名稱及三選',await ev(`(()=>{const r=document.querySelector('#q-r25-work');return r.querySelector('.same-q').textContent.includes('是不是同一件事？') && r.querySelector('.same-q').textContent.includes('寄報價的現有工作') && [...r.querySelectorAll('.sr-acts button')].map(b=>b.textContent.trim()).join('|')==='更新原有一項|當作另一件加入|不加入'})()`));
  // R31：修改版會議紀錄的相似跟進行仍須逐行決定。
  refs.actors['r31-actor']={name:'月月鮮烘'};
  refs.items['r31-candidate']={kind:'followUp',title:'月月鮮烘安排送貨'};
  refs.items['r31-other']={kind:'followUp',title:'月月鮮烘整理訂單'};
  const r31Suggested={id:'r31-suggested',kind:'row',ask:'月月鮮烘：安排送貨',sameThing:true,mustDecide:true,actorIds:['r31-actor'],row:{kind:'followUp',op:'add',to:{action:'安排送貨'},actorIds:['r31-actor'],candidate:'r31-candidate',candidateTitle:'月月鮮烘安排送貨'},suggest:{choice:'retarget',target:'r31-candidate'}};
  const r31Plain={...structuredClone(r31Suggested),id:'r31-plain',ask:'月月鮮烘：整理訂單',row:{kind:'followUp',op:'add',to:{action:'整理訂單'},candidate:'r31-other',candidateTitle:'月月鮮烘整理訂單'}}; delete r31Plain.suggest;
  const r31Pack=(id,questions)=>({...structuredClone(pack),id,title:'月月鮮烘的確認單',context:'月月鮮烘會議紀錄修改版',said:'月月鮮烘會議紀錄修改版：安排送貨及整理訂單。',sheet:{...pack.sheet,actorIds:['r31-actor'],basisDate:'2026-11-13',basisAssumed:false},questions});
  active=r31Pack('r31-two-rows',[r31Suggested,r31Plain]); answers={}; result=null; submitted=null; await go(active.id,r31Suggested.ask);
  check('R31 建議標示在更新按鈕內及三個選項均未預選',await ev(`(()=>{const b=[...document.querySelectorAll('#q-r31-suggested .sr-acts button.seg')],n=window.SOS_NAMES.ui;return b.length===3&&b[0].firstChild.textContent===n.u02SameUpdate&&b[0].querySelector('.badge-ai')?.textContent===n.aiRec&&b.every(x=>x.getAttribute('aria-pressed')==='false')})()`));
  check('R31 沒有建議的行沒有標示及預選',await ev(`(()=>{const r=document.querySelector('#q-r31-plain'),b=[...r.querySelectorAll('.sr-acts button.seg')];return !r.querySelector('.badge-ai')&&b.length===3&&b.every(x=>x.getAttribute('aria-pressed')==='false')})()`));
  check('R31 兩行未答時確認停用及顯示未答數，沒有一鍵代答',await ev(`(()=>{const n=window.SOS_NAMES,p=document.querySelector('[role=progressbar]');return document.querySelector('#go-main').disabled&&document.querySelector('.r4-progress').textContent===n.t('u02Progress',{n:0,t:2,m:2})&&document.querySelector('[data-r4-counts]').textContent===n.t('r4DecideCount',{n:2})&&p?.getAttribute('aria-valuemax')==='2'&&!document.querySelector('#follow-all,#adopt-remaining,#all-same')})()`));
  await ev(`document.querySelector('#q-r31-suggested .sr-acts button.seg').click()`);
  check('R31 只答一行仍不能確認',await ev(`document.querySelector('#go-main').disabled&&document.querySelector('.r4-progress').textContent===window.SOS_NAMES.t('u02Progress',{n:0,t:2,m:1})`));
  await ev(`document.querySelector('#q-r31-plain .sr-acts button.seg').click();document.querySelector('#go-main').click()`); for(let i=0;i<30&&!submitted;i++) await pause(100);
  const r31Match=submitted?.text?.match(/```json\n([\s\S]*?)\n```/), r31Answers=r31Match ? JSON.parse(r31Match[1]).answers : [];
  check('R31 建議行送出建議目標，無建議行送出原候選',r31Answers.some(a=>a.id==='r31-suggested'&&a.choice==='retarget'&&a.target===r31Suggested.suggest.target)&&r31Answers.some(a=>a.id==='r31-plain'&&a.choice==='retarget'&&a.target===r31Plain.row.candidate));
  const r31Different=structuredClone(r31Suggested); r31Different.suggest.target='r31-other';
  active=r31Pack('r31-different-target',[r31Different]); answers={}; result=null; submitted=null; await go(active.id,r31Different.ask);
  await ev(`document.querySelector('#q-r31-suggested .sr-acts button.seg').click();document.querySelector('#go-main').click()`); for(let i=0;i<30&&!submitted;i++) await pause(100);
  check('R31 建議目標不同於原候選時送出建議目標',r25Answer()?.choice==='retarget'&&r25Answer()?.target===r31Different.suggest.target);
  // R32：連到相似新對象的跟進行退回，須重新選擇。
  const r32Follow=structuredClone(r31Plain); r32Follow.id='r32-follow'; r32Follow.ask='月月鮮烘：跟進新對象'; delete r32Follow.sameThing;
  active=r31Pack('r32-linked-similar',[r32Follow]); answers={}; result=null; submitted=null; await go(active.id,r32Follow.ask);
  await ev(`document.querySelector('#q-r32-follow .sr-acts button.seg').click()`);
  check('R32 送出前已選跟進行',await ev(`document.querySelector('#q-r32-follow .sr-acts button.seg').getAttribute('aria-pressed')==='true'&&!document.querySelector('#go-main').disabled`));
  r32ChangedOnSubmit=true; await ev(`document.querySelector('#go-main').click()`); for(let i=0;i<30&&!submitted;i++) await pause(100);
  check('R32 已送出跟進行選擇',r25Answer()?.id==='r32-follow'&&r25Answer()?.choice==='accept');
  for(let i=0;i<100&&!await ev(`!!document.querySelector('#q-r32-follow .changed-note')`);i++) await pause(100);
  r32ChangedOnSubmit=false;
  check('R32 連帶相似提示完整、沒有現況或未命名，且須重新選擇',await ev(`(()=>{const r=document.querySelector('#q-r32-follow'),n=window.SOS_NAMES,t=r.querySelector('.changed-note')?.textContent,b=[...r.querySelectorAll('.sr-acts button.seg[aria-pressed]')];return t==='這一行連到的新對象與聯絡人中已有的人相似，請先在該新對象那一行重新選擇，再選這一行。'&&t===n.ui.r32LinkedSimilar&&!t.includes('未命名')&&!t.includes(n.t('u02Now',{value:n.ui.u02Unnamed}))&&b.length>0&&b.every(x=>x.getAttribute('aria-pressed')==='false')&&document.querySelector('#go-main').disabled})()`));
  // R29：新名稱相似、另選名稱、編號碰撞及沒有相似題。
  refs.terms={'r29-candidate':{name:'月月鮮烘掛耳包',kind:'product'},'r29-other':{name:'秋季試飲活動',kind:'campaign'}};
  choices.terms=[{id:'r29-candidate',name:'月月鮮烘掛耳包',kind:'product'},{id:'r29-other',name:'秋季試飲活動',kind:'campaign'}];
  refs.items['r29-candidate']={kind:'followUp',title:'月月鮮烘安排送貨'}; refs.items['r29-other']={kind:'followUp',title:'月月鮮烘整理訂單'};
  const r29Term=structuredClone(r25Actor);
  Object.assign(r29Term,{id:'r29-term',ask:'月月鮮烘：加入掛耳咖啡包',sameThing:true,mustDecide:true});
  r29Term.row={kind:'newTerm',op:'add',to:{name:'掛耳咖啡包',kind:'product'},similarTo:'r29-candidate',candidate:'r29-candidate',candidateTitle:'月月鮮烘掛耳包'};
  for (const [index,expected] of [[0,{choice:'retarget',target:'r29-candidate'}],[1,{choice:'accept'}],[2,{choice:'skip'}],[3,{choice:'retarget',target:'r29-other'}]]) {
    active=r25Pack('r29-choice-'+index,r29Term); answers={}; result=null; submitted=null; await go(active.id,r29Term.ask);
    if (index===0) check('R29 相似名稱說明、按鈕次序、必答及名稱入口',await ev(`(()=>{const r=document.querySelector('#q-r29-term'),b=[...r.querySelectorAll('.sr-acts button.seg')];return r.querySelector('.same-q')?.textContent==='常用名稱表已有「月月鮮烘掛耳包」，兩個寫法可能指同一個名稱。'&&b.map(x=>x.textContent.trim()).join('|')==='是「月月鮮烘掛耳包」的另一個寫法，記為別名|另一個名稱，加入常用名稱表（產品或服務）|不加入'&&b.every(x=>x.getAttribute('aria-pressed')==='false')&&document.querySelector('#go-main').disabled&&r.textContent.includes('其實是表內已有的名稱？')&&!r.textContent.includes('是不是同一件事？')&&!r.textContent.includes('月月鮮烘安排送貨')})()`));
    if(index<3) await ev(`document.querySelectorAll('#q-r29-term .sr-acts button.seg')[${index}].click()`);
    else {
      await ev(`document.querySelector('#q-r29-term .sr-acts button.link').click()`);
      check('R29 名稱清單列出兩個名稱',await ev(`(()=>{const s=document.querySelector('#q-r29-term .u02-editor select');return [...s.options].map(o=>o.textContent).join('|')==='月月鮮烘掛耳包|秋季試飲活動'})()`));
      await ev(`document.querySelector('#q-r29-term .u02-editor select').value='r29-other';document.querySelector('#q-r29-term .u02-editor button').click()`);
      check('R29 另選名稱後三個按鈕均未按且顯示名稱而非同編號工作',await ev(`(()=>{const r=document.querySelector('#q-r29-term');return [...r.querySelectorAll('.sr-acts button.seg')].every(b=>b.getAttribute('aria-pressed')==='false')&&[...r.querySelectorAll('p')].some(p=>p.textContent==='秋季試飲活動')&&!r.textContent.includes('月月鮮烘整理訂單')})()`));
    }
    if(index===0) check('R29 選候選名稱後別名按鈕顯示已按及名稱',await ev(`(()=>{const r=document.querySelector('#q-r29-term');return r.querySelector('.sr-acts button.seg').getAttribute('aria-pressed')==='true'&&[...r.querySelectorAll('p')].some(p=>p.textContent==='月月鮮烘掛耳包')&&!r.textContent.includes('月月鮮烘安排送貨')})()`));
    await ev(`document.querySelector('#go-main').click()`); for(let i=0;i<30&&!submitted;i++) await pause(100);
    const answer=r25Answer(); check('R29 送出選擇 '+index,!!answer&&answer.choice===expected.choice&&(expected.target?answer.target===expected.target:!Object.hasOwn(answer,'target')));
  }
  for(const [suffix,kind] of [['missing',undefined],['unknown','unknown']]) {
    const row=structuredClone(r29Term); if(kind===undefined) delete row.row.to.kind; else row.row.to.kind=kind;
    active=r25Pack('r29-kind-'+suffix,row); answers={}; result=null; await go(active.id,row.ask);
    check('R29 類別缺漏或不認識時用無括號字句：'+suffix,await ev(`document.querySelectorAll('#q-r29-term .sr-acts button.seg')[1].textContent==='另一個名稱，加入常用名稱表'`));
  }
  const r29Plain=structuredClone(r29Term); delete r29Plain.sameThing; delete r29Plain.row.candidate; delete r29Plain.row.candidateTitle; delete r29Plain.row.similarTo;
  active=r25Pack('r29-plain',r29Plain); answers={}; result=null; submitted=null; await go(active.id,r29Plain.ask);
  await ev(`document.querySelector('#q-r29-term .sr-acts button.link').click()`);
  check('R29 沒有相似題仍可從名稱表選擇',await ev(`(()=>{const r=document.querySelector('#q-r29-term'),s=r.querySelector('.u02-editor select');return r.textContent.includes('其實是表內已有的名稱？')&&[...s.options].map(o=>o.textContent).join('|')==='月月鮮烘掛耳包|秋季試飲活動'})()`));
  await ev(`document.querySelector('#q-r29-term .u02-editor select').value='r29-other';document.querySelector('#q-r29-term .u02-editor button').click();document.querySelector('#go-main').click()`); for(let i=0;i<30&&!submitted;i++) await pause(100);
  check('R29 沒有相似題時選名稱仍送出正確目標',r25Answer()?.choice==='retarget'&&r25Answer()?.target==='r29-other');
  // R26：對象及工作編號碰撞時，名稱仍取自對象。
  refs.actors['t-7']={name:'林小姐'}; refs.items['t-7']={kind:'followUp',title:'訂包材'};
  const collision=structuredClone(r25Actor); collision.id='r26-collision'; collision.ask='月月鮮烘：加入對象'; Object.assign(collision.row,{candidate:'t-7',similarTo:'t-7',candidateTitle:'林小姐'});
  active=r25Pack('r26-collision-pack',collision); answers={}; result=null; await go(active.id,collision.ask);
  check('R26 沒有收起行時不顯示收起小區',await ev(`!document.querySelector('#fact-closed')`));
  check('R26 相同編號仍顯示對象而非工作',await ev(`(()=>{const r=document.querySelector('#q-r26-collision');return r.querySelector('.same-q').textContent.includes('林小姐')&&r.querySelector('.sr-acts button.seg').textContent.includes('林小姐')&&!r.textContent.includes('訂包材')})()`));
  const closedRow=structuredClone(r25Actor); Object.assign(closedRow,{id:'r26-closed',ask:'月月鮮烘舊行',closed:{status:'superseded',reasonKey:'newerSheet',reason:'較新的建議取代未答題',by:{packId:'new sheet/1',qId:'new-row'},at:'2026-11-14T10:00:00Z'}});
  const openRow=structuredClone(r25Actor); Object.assign(openRow,{id:'r26-open',ask:'月月鮮烘待決行'});
  refs.sheets['new sheet/1']={title:'月月鮮烘較新單'};
  active={...r25Pack('r26-partial',openRow),questions:[openRow,closedRow]}; answers={}; result=null; submitted=null; await go(active.id,openRow.ask);
  check('R26 部分收起只計未收起行，附原因連結及不可取回',await ev(`(()=>{const r=document.querySelector('[data-fact-closed="r26-closed"]'),n=window.SOS_NAMES.ui;return !!r&&r.textContent.includes('月月鮮烘舊行')&&r.textContent.includes(n.factWhySuperseded)&&r.querySelector('a')?.getAttribute('href')==='#/ask/new%20sheet%2F1'&&!r.querySelector('button')&&!document.querySelector('#q-r26-closed')&&document.querySelector('[data-r4-counts]').textContent==='要你決定 1 行'&&document.querySelector('[role=progressbar]')?.getAttribute('aria-valuemax')==='1'&&document.querySelector('#go-main').disabled})()`));
  await ev(`document.querySelector('#q-r26-open .sr-acts button.seg').click()`);
  check('R26 答未收起行後可確認',await ev(`!document.querySelector('#go-main').disabled`));
  await ev(`document.querySelector('#go-main').click()`); for(let i=0;i<30&&!submitted;i++) await pause(100);
  const r26Reply=submitted?.text?.match(/```json\n([\s\S]*?)\n```/); const r26Answers=r26Reply ? JSON.parse(r26Reply[1]).answers : [];
  check('R26 只送出未收起行',r26Answers.length===1&&r26Answers[0].id==='r26-open');
  const closedAgain=structuredClone(closedRow); closedAgain.id='r26-closed-2';
  active={...r25Pack('r26-all',closedRow),questions:[closedRow,closedAgain]}; answers={}; result=null; submitted=null; await go(active.id,'這張確認單的項目已由較新的確認單取代');
  check('R26 全收起顯示說明及去重單名，沒有確認或更正面板',await ev(`(()=>{const r=document.querySelector('#u02-rows'),n=window.SOS_NAMES.ui,a=[...r.querySelectorAll('a')];return r.textContent.includes(n.r26AllSuperseded)&&a.length===1&&a[0].textContent==='月月鮮烘較新單'&&a[0].getAttribute('href')==='#/ask/new%20sheet%2F1'&&!r.textContent.includes(n.u02NoChange)&&!r.textContent.includes(n.a3Confirmed)&&!document.querySelector('#f03-open-sheet')&&document.querySelector('#cbar').hidden&&!document.querySelector('[data-r1b-sheet-summary]')&&!r.querySelector('article')})()`));
  const noTarget=structuredClone(closedRow); noTarget.id='r26-no-target'; noTarget.closed.by={};
  const otherClosed=structuredClone(closedRow); otherClosed.id='r26-other'; otherClosed.closed={status:'applied'};
  active={...r25Pack('r26-other-reasons',openRow),questions:[openRow,noTarget,otherClosed]}; answers={}; result=null; await go(active.id,openRow.ask);
  check('R26 缺單號及其他收起原因都沒有連結或取回',await ev(`['r26-no-target','r26-other'].every(id=>{const r=document.querySelector('[data-fact-closed="'+id+'"]');return !!r&&!r.querySelector('a,button')})`));
  const unknown=structuredClone(closedRow); unknown.closed.by.packId='unknown-sheet';
  active=r25Pack('r26-unknown-title',unknown); await go(active.id,'這張確認單的項目已由較新的確認單取代');
  check('R26 找不到單名時使用連結字句',await ev(`document.querySelector('#u02-rows a')?.textContent===window.SOS_NAMES.ui.r26ViewNewer`));
  // R42：想改計劃的即時風險題、一般題對照及確認單反面紀錄。
  const r42Risk = {id:'r42-risk',priority:1,ask:'月月鮮烘要調整試訂次序嗎？',kind:'choice',effect:'now',risk:'月月鮮烘須先以人手處理收款。',options:[{text:'先試訂再寄送',rec:true},{text:'維持原有次序'},{text:'先確認收款安排'}],value:'先試訂再寄送'};
  const r42Safe = {id:'r42-safe',priority:2,ask:'月月鮮烘要記錄試訂嗎？',kind:'choice',effect:'tentative',options:[{text:'記錄試訂',rec:true},{text:'稍後記錄'}],value:'記錄試訂'};
  const r42Plan = {...structuredClone(askPack),id:'r42-plan',title:'月月鮮烘的計劃',said:'月月鮮烘調整試訂次序。',type:'order',sheet:{...askPack.sheet,formType:'plan',actorIds:[]},questions:[r42Risk,r42Safe]};
  active=r42Plan; answers={}; result=null; await go(active.id,r42Risk.ask);
  check('R42 即時風險題收合顯示建議、對不對、風險一次及即時標籤，其他選項隱藏',await ev(`(()=>{const r=document.querySelector('#q-r42-risk'),m=r?.querySelector('.mini-row'),n=window.SOS_NAMES.ui,b=[...m?.querySelectorAll('button')||[]],w=r?.querySelectorAll('.why.risk');return !!m&&m.textContent.includes(n.u03Suggestion)&&m.textContent.includes('先試訂再寄送')&&b.map(x=>x.textContent.trim()).join('|')===[n.u03Yes,n.u03No].join('|')&&w.length===1&&w[0].textContent.includes('月月鮮烘須先以人手處理收款。')&&r.textContent.includes(n.nowAfter)&&!r.textContent.includes('維持原有次序')&&!r.textContent.includes('先確認收款安排')})()`));
  check('R42 非即時無風險的計劃題維持一行',await ev(`!!document.querySelector('#q-r42-safe .mini-row')&&!document.querySelector('#q-r42-safe .opt')`));
  await ev(`document.querySelector('#adopt-remaining').click()`);
  check('R42 一鍵照建議不代答即時風險題',await ev(`(()=>{const d=JSON.parse(localStorage.getItem('crewzero-ask-draft:r42-plan:fixture-hash'));return !!d.ok['r42-safe']&&!d.ok['r42-risk']&&!d.adopted['r42-risk']&&!!document.querySelector('#q-r42-risk:not(.done)')})()`));
  await ev(`document.querySelector('#q-r42-risk .mini-row button:nth-of-type(2)').click()`);
  check('R42 按不對展開全部選項且風險仍只一次',await ev(`(()=>{const r=document.querySelector('#q-r42-risk'),o=[...r.querySelectorAll('.opt')].map(x=>x.textContent);return o.length===3&&['先試訂再寄送','維持原有次序','先確認收款安排'].every(t=>o.some(x=>x.includes(t)))&&r.querySelectorAll('.why.risk').length===1&&r.querySelector('.why.risk').textContent.includes('月月鮮烘須先以人手處理收款。')})()`));
  await ev(`document.querySelector('#q-r42-risk .mini-row button:first-of-type').click()`);
  check('R42 按對記錄建議答案',await ev(`(()=>{const d=JSON.parse(localStorage.getItem('crewzero-ask-draft:r42-plan:fixture-hash'));return d.ok['r42-risk']===true&&d.adopted['r42-risk']===true&&!Object.hasOwn(d.edits,'r42-risk')})()`));
  const r42Ordinary={...structuredClone(r42Plan),id:'r42-ordinary',type:'adhoc',questions:[structuredClone(r42Risk)]}; delete r42Ordinary.sheet;
  active=r42Ordinary; answers={}; result=null; await go(active.id,r42Risk.ask);
  check('R42 一般題目包即時風險題仍列全部選項且沒有一行建議',await ev(`(()=>{const r=document.querySelector('#q-r42-risk'),o=[...r.querySelectorAll('.opt')].map(x=>x.textContent);return !r.querySelector('.mini-row')&&o.length===3&&['先試訂再寄送','維持原有次序','先確認收款安排'].every(t=>o.some(x=>x.includes(t)))&&r.querySelectorAll('.why.risk').length===1})()`));
  refs.actors['r42-shop']={name:'乙店'};
  const r42Against={id:'r42-against',kind:'row',ask:'月月鮮烘的試訂反面紀錄',mustDecide:false,row:{op:'timeline',kind:'assumption',field:'grade',from:'guess',to:'said',against:true,actorIds:['r42-shop']}};
  const r42Normal={id:'r42-normal',kind:'row',ask:'月月鮮烘的一般紀錄',mustDecide:false,row:{op:'timeline',kind:'assumption',field:'grade',from:'guess',to:'said',against:false,actorIds:['r42-shop']}};
  active={...structuredClone(pack),id:'r42-rows',title:'月月鮮烘的紀錄',said:'月月鮮烘記錄乙店回覆。',sheet:{...pack.sheet,actorIds:['r42-shop'],basisDate:'2026-11-13',basisAssumed:false},questions:[r42Against,r42Normal]}; answers={}; result=null; await go(active.id,'月月鮮烘的紀錄');
  await ev(`document.querySelector('#q-r42-against').closest('details').open=true`);
  check('R42 反面行顯示對象與級別，沒有改前改後、箭頭或綠色',await ev(`(()=>{const r=document.querySelector('#q-r42-against'),p=r.querySelector('.sr-chg'),n=window.SOS_NAMES.ui;return r.closest('details').open&&p?.hasAttribute('data-against')&&p.textContent===n.u06Against+'：乙店 · '+window.SOS_NAMES.evName('said')&&!r.textContent.includes('→')&&!r.textContent.includes(n.u02Before)&&!r.textContent.includes(n.u02After)&&!r.querySelector('.r4-now')})()`));
  check('R42 一般時間線行保留改前改後箭頭及綠色',await ev(`(()=>{const r=document.querySelector('#q-r42-normal'),p=r.querySelector('.sr-chg'),n=window.SOS_NAMES.ui;return p.textContent.includes(n.u02Before)&&p.textContent.includes('→')&&p.textContent.includes(n.u02After)&&!!p.querySelector('.r4-now')&&!p.hasAttribute('data-against')})()`));
  // R47：收起的建議項備註，展開後只留在選項旁。
  const r47Risk=structuredClone(r42Risk); r47Risk.options[0].note='這個選項不會改動路線。';
  active={...structuredClone(r42Plan),id:'r47-note',questions:[r47Risk,structuredClone(r42Safe)]}; answers={}; result=null; await go(active.id,r47Risk.ask);
  check('R47 收起時風險及建議備註各一次，沒有備註的題不新增備註行',await ev(`(()=>{const r=document.querySelector('#q-r42-risk'),safe=document.querySelector('#q-r42-safe');return r.querySelectorAll('.why.risk').length===1&&r.querySelectorAll('.o-note').length===1&&r.querySelector('.o-note').textContent==='這個選項不會改動路線。'&&!safe.querySelector('.o-note')})()`));
  await ev(`document.querySelector('#q-r42-risk .mini-row button:nth-of-type(2)').click()`);
  check('R47 展開後備註只在選項旁出現一次',await ev(`(()=>{const r=document.querySelector('#q-r42-risk'),n=r.querySelectorAll('.o-note');return n.length===1&&!!n[0].closest('.opt')&&n[0].textContent==='這個選項不會改動路線。'&&r.querySelectorAll('.why.risk').length===1})()`));
  const r47Fallback=structuredClone(r47Risk); r47Fallback.value='不在選項內的建議';
  active={...structuredClone(r42Plan),id:'r47-fallback',questions:[r47Fallback]}; await go(active.id,r47Fallback.ask);
  check('R47 找不到值時使用 rec 選項備註',await ev(`document.querySelector('#q-r42-risk .o-note')?.textContent==='這個選項不會改動路線。'`));
  // R47b：交辦確認單的收合建議不顯示選項備註，展開後照舊顯示。
  const r47bChoice=structuredClone(r42Safe); r47bChoice.options[0].note='這個選項不會改動路線。';
  active={...structuredClone(r42Plan),id:'r47b-adhoc',type:'adhoc',sheet:{...r42Plan.sheet,formType:'ask'},questions:[r47bChoice]}; answers={}; result=null; await go(active.id,r47bChoice.ask);
  check('R47b 交辦確認單收合建議時沒有備註',await ev(`(()=>{const r=document.querySelector('#q-r42-safe');return !!r?.querySelector('.mini-row')&&!r.querySelector('.o-note')})()`));
  await ev(`document.querySelector('#q-r42-safe .mini-row button:nth-of-type(2)').click()`);
  check('R47b 交辦確認單展開後備註只在選項旁出現一次',await ev(`(()=>{const r=document.querySelector('#q-r42-safe'),n=r.querySelectorAll('.o-note');return n.length===1&&!!n[0].closest('.opt')&&n[0].textContent==='這個選項不會改動路線。'})()`));
  // R43：交辦與計劃的表頭只顯示；一般確認單仍可修改。
  refs.actors['r43-actor']={name:'月月鮮烘'};
  refs.milestones['r43-milestone']={name:'月月鮮烘試訂'};
  choices.actors.push({id:'r43-actor',name:'月月鮮烘'});
  choices.milestones.push({id:'r43-milestone',name:'月月鮮烘試訂'});
  const r43Sheet={...askPack.sheet,actorIds:['r43-actor'],parent:'r43-milestone',basisDate:'2026-11-13',basisAssumed:false,formTypeBy:'zero'};
  const r43Question={id:'r43-question',kind:'choice',ask:'月月鮮烘要準備試訂嗎？',effect:'tentative',options:[{text:'準備試訂',rec:true},{text:'稍後準備'}],value:'準備試訂'};
  for (const [type, formType, typeName] of [['adhoc','ask','請 Zero 做一件事'],['order','plan','想改計劃']]) {
    active={...structuredClone(askPack),id:'r43-'+type,type,title:'月月鮮烘試訂',said:'月月鮮烘準備試訂。',sheet:{...r43Sheet,formType},questions:[r43Question],cannot:[]};
    answers={}; result=null; await go(active.id,r43Question.ask);
    check('R43 '+type+' 四項值保留且沒有改掣或類型選單',await ev(`(()=>{const n=window.SOS_NAMES.ui,g=document.querySelector('#u02-grasp'),a=[...g.querySelectorAll('.g-item')],labels=[n.u02Type,n.u02Who,n.u02Parent,n.u02DeliveryDate],values=[${JSON.stringify(typeName)},'月月鮮烘','月月鮮烘試訂'];return a.length===4&&a.every((x,i)=>x.querySelector('b')?.textContent===labels[i]&&!x.querySelector('button')&&!!x.querySelector('span'))&&values.every((v,i)=>a[i].querySelector('span').textContent===v)&&a[3].querySelector('span').textContent.endsWith('11 月 13 日（五）')&&a[0].textContent.includes(n.u02Judged)&&!g.querySelector('#u02-type-menu')})()`));
    check('R49b '+type+' 表頭沒有 null 或空白文字節點',await ev(`(()=>{const g=document.querySelector('#u02-grasp');if(!g||g.textContent.includes('null'))return false;const w=document.createTreeWalker(g,NodeFilter.SHOW_TEXT);while(w.nextNode())if(!w.currentNode.nodeValue.trim())return false;return true})()`));
  }
  active={...structuredClone(pack),id:'r43-general',title:'月月鮮烘試訂',said:'月月鮮烘記錄試訂。',sheet:{...r43Sheet,formType:'happened'},questions:[{id:'r43-row',kind:'row',ask:'月月鮮烘的一般紀錄',mustDecide:false,row:{op:'timeline',kind:'assumption',field:'grade',from:'guess',to:'said',actorIds:['r43-actor']}}],cannot:[]};
  answers={}; result=null; await go(active.id,'月月鮮烘記錄試訂。');
  check('R43 一般確認單四項均可改',await ev(`(()=>{const a=[...document.querySelectorAll('#u02-grasp .g-item')],n=window.SOS_NAMES.ui;return a.length===4&&a.every(x=>x.querySelector('button')?.textContent===n.u02Edit)})()`));
  await ev(`document.querySelector('#u02-grasp .g-item button').click()`);
  check('R43 一般確認單類型選單及儲存提示可見',await ev(`(()=>{const m=document.querySelector('#u02-type-menu');return !!m&&!m.hidden&&m.textContent.includes(window.SOS_NAMES.ui.r4TypeHint)})()`));
  // R54：無所屬按確認單類型顯示；有值仍沿用里程碑名稱。
  for (const [type,formType,parent,expected] of [['adhoc','ask',null,'里程碑以外'],['order','plan',null,'業務路徑'],['adhoc','ask','ops','日常營運']]) {
    active={...structuredClone(askPack),id:'r54-'+type+'-'+(parent || 'none'),type,title:'月月鮮烘試訂',said:'月月鮮烘準備試訂。',sheet:{inputId:'r54-input',formType,formTypeBy:'founder',...(parent ? {parent} : {})},questions:[structuredClone(r43Question)],cannot:[]};
    answers={}; result=null; await go(active.id,active.said);
    check('R54 '+type+' 所屬 '+(parent || '沒有值'),await ev(`(()=>{const g=document.querySelector('#u02-grasp'),a=[...g.querySelectorAll('.g-item')],n=window.SOS_NAMES.ui,p=a.find(x=>x.querySelector('b')?.textContent===n.u02Parent);return !!p&&p.querySelector('span')?.textContent===${JSON.stringify(expected)}&&!p.textContent.includes('未有名稱的項目')})()`));
  }
  // R44：舊表頭草稿在交辦及計劃單忽略；一般確認單仍沿用。
  const r44Edits={formType:'happened',parent:'ops',actorIds:[],basisDate:'2026-11-01'};
  const r44Reply=() => { const m=submitted?.text?.match(/```json\n([\s\S]*?)\n```/); return m ? JSON.parse(m[1]) : null; };
  for (const [type,formType,typeName] of [['adhoc','ask','請 Zero 做一件事'],['order','plan','想改計劃']]) {
    active={...structuredClone(askPack),id:'r44-'+type,type,title:'月月鮮烘試訂',said:'月月鮮烘準備試訂。',sheet:{...r43Sheet,formType},questions:[structuredClone(r43Question)],cannot:[]};
    answers={}; result=null; submitted=null;
    const draft={sheetEdits:r44Edits,sheetDateChosen:true,edits:{'r43-question':'稍後準備'},ok:{'r43-question':true}};
    await ev(`localStorage.setItem(${JSON.stringify('crewzero-ask-draft:'+active.id+':fixture-hash')},${JSON.stringify(JSON.stringify(draft))})`);
    await go(active.id,active.said);
    check('R44 '+type+' 忽略舊表頭草稿並保留權威值及 Zero 判斷',await ev(`(()=>{const a=[...document.querySelectorAll('#u02-grasp .g-item')],n=window.SOS_NAMES.ui;return a.length===4&&a[0].querySelector('span')?.textContent===${JSON.stringify(typeName)}&&a[1].querySelector('span')?.textContent==='月月鮮烘'&&a[2].querySelector('span')?.textContent==='月月鮮烘試訂'&&a[3].querySelector('span')?.textContent.endsWith('11 月 13 日（五）')&&a[0].textContent.includes(n.u02Judged)})()`));
    check('R44b '+type+' 權威日期沒有你選擇的標記',await ev(`(()=>{const a=document.querySelectorAll('#u02-grasp .g-item'),s=a[3]?.querySelector('span'),n=window.SOS_NAMES.ui;return !!s&&s.textContent.includes('11 月 13 日（五）')&&!s.textContent.includes(n.u02Chosen)})()`));
    check('R44 '+type+' 標題照實及逐題答案草稿保留',await ev(`(()=>{const g=document.querySelector('#u02-grasp'),n=window.SOS_NAMES.ui,q=document.querySelector('.u03-summary .r5-answer');return g.querySelector('.eyebrow')?.textContent===n.r15GraspConfirmed&&!g.querySelector('.eyebrow').textContent.includes('不對可以改')&&q?.textContent.includes('稍後準備')})()`));
    await ev(`document.querySelector('#go-main').click();document.querySelector('#do-confirm').click()`);
    for(let i=0;i<30&&!submitted;i++) await pause(100);
    const reply=r44Reply();
    check('R44 '+type+' 確認保留逐題答案且不送表頭',!!reply&&!Object.hasOwn(reply,'sheet')&&reply.answers.some(a=>a.id==='r43-question'&&a.value==='稍後準備'));
  }
  active={...structuredClone(pack),id:'r44-general',title:'月月鮮烘試訂',said:'月月鮮烘記錄試訂。',sheet:{...r43Sheet,formType:'plan'},questions:[{id:'r44-row',kind:'row',ask:'月月鮮烘的一般紀錄',mustDecide:false,row:{op:'timeline',kind:'assumption',field:'grade',from:'guess',to:'said',actorIds:['r43-actor']}}],cannot:[]};
  answers={}; result=null; submitted=null;
  await ev(`localStorage.setItem(${JSON.stringify('crewzero-ask-draft:'+active.id+':fixture-hash')},${JSON.stringify(JSON.stringify({sheetEdits:r44Edits,sheetDateChosen:true}))})`);
  await go(active.id,active.said);
  check('R44 一般確認單照舊顯示草稿及可改標題',await ev(`(()=>{const g=document.querySelector('#u02-grasp'),a=[...g.querySelectorAll('.g-item')],n=window.SOS_NAMES.ui;return g.querySelector('.eyebrow')?.textContent===n.u02Grasp&&a.length===4&&a[0].querySelector('span')?.textContent==='發生了一件事'&&a[1].querySelector('span')?.textContent===n.u02NoActor&&a[2].querySelector('span')?.textContent==='日常營運'&&a[3].querySelector('span')?.textContent.includes('11 月 1 日（日）')})()`));
  check('R44b 一般確認單保留草稿日期及你選擇的標記',await ev(`(()=>{const s=document.querySelectorAll('#u02-grasp .g-item')[3]?.querySelector('span'),n=window.SOS_NAMES.ui;return !!s&&s.textContent.includes('11 月 1 日（日）')&&s.textContent.includes(n.u02Chosen)})()`));
  await ev(`document.querySelector('#go-main').click()`); for(let i=0;i<30&&!submitted;i++) await pause(100);
  check('R44 一般確認單照舊送出舊表頭草稿',JSON.stringify(r44Reply()?.sheet)===JSON.stringify(r44Edits));
  // R48：舊草稿的補充工作要以伺服器狀態及時間核對。
  const r48DraftKey=id=>'crewzero-ask-draft:'+id+':fixture-hash';
  const r48Open=async (type, mode, age=120000) => {
    const id='r48-'+type+'-'+mode;
    const row={id:'r48-row',kind:'row',ask:'月月鮮烘的一般紀錄',mustDecide:false,row:{op:'timeline',kind:'assumption',field:'grade',from:'guess',to:'said',actorIds:['r43-actor']}};
    active={...structuredClone(type==='changeList'?pack:askPack),id,type,title:'月月鮮烘補充測試',said:'月月鮮烘準備試訂。',sheet:{...r43Sheet,formType:type==='adhoc'?'ask':type==='order'?'plan':'happened'},questions:[type==='changeList'?row:structuredClone(r43Question)],cannot:[]};
    answers={}; result=null; submitted=null;
    const draft={savedAt:Date.now(),sheetBusy:{id:'in-r48',text:'月月鮮烘補充',startedAt:Date.now()-age},edits:{'r43-question':'稍後準備'},ok:{'r43-question':true}};
    await ev(`localStorage.setItem(${JSON.stringify(r48DraftKey(id))},${JSON.stringify(JSON.stringify(draft))})`);
    await go(id,active.said);
    return id;
  };
  for (const type of ['adhoc','order','changeList']) {
    r4bState=type==='order'?'done':null; r48Runs=[];
    const id=await r48Open(type,'stale');
    check('R48 '+type+' 舊草稿清除並不再停用確認',await ev(`(()=>{const d=JSON.parse(localStorage.getItem(${JSON.stringify(r48DraftKey(id))}));return !d.sheetBusy&&!d.sheetSuppFailed&&!document.querySelector('#supp-box .supp-busy')&&document.querySelector('#go-main')?.disabled===false})()`));
    if (type==='adhoc') {
      await ev(`document.querySelector('#go-main').click();document.querySelector('#do-confirm').click()`);
      for(let i=0;i<30&&!submitted;i++) await pause(100);
      const reply=r44Reply(), forbidden=new Set(['sheetBusy','sheetSuppFailed','sheetSuppText','supplement']);
      const noSupplementFields=value=>!value||typeof value!=='object'||Object.entries(value).every(([key,v])=>!forbidden.has(key)&&noSupplementFields(v));
      check('R48 失效清除後確認送出逐題答案而不含補充欄位',!!submitted&&!!reply&&noSupplementFields(submitted)&&noSupplementFields(reply)&&reply.answers?.some(a=>a.id==='r43-question'&&a.value==='稍後準備'));
    }
  }
  r4bState='running'; r48Runs=[]; await r48Open('adhoc','running');
  check('R48 伺服器 running 保留整理中及停用確認',await ev(`!!document.querySelector('#supp-box .supp-busy')&&document.querySelector('#go-main')?.disabled===true`));
  r4bState=null; r48Runs=[]; await r48Open('adhoc','recent',0);
  check('R48 剛送出的草稿不會誤清',await ev(`!!document.querySelector('#supp-box .supp-busy')&&document.querySelector('#go-main')?.disabled===true`));
  r48Runs=[{ref:'in-r48',state:'pending'}]; await r48Open('adhoc','pending');
  check('R48 排隊工作保留整理中',await ev(`!!document.querySelector('#supp-box .supp-busy')&&document.querySelector('#go-main')?.disabled===true`));
  r48Runs=[{ref:'in-r48',state:'failed'}]; await r48Open('adhoc','failed');
  for(let i=0;i<70&&!(await ev(`document.querySelector('#supp-box textarea')?.value==='月月鮮烘補充'`));i++) await pause(100);
  check('R48 工作 failed 保留補充文字及失敗重送區',await ev(`document.querySelector('#supp-box').textContent.includes('補充未能處理')&&document.querySelector('#supp-box textarea')?.value==='月月鮮烘補充'&&!document.querySelector('#supp-box .supp-busy')`));
  r48Runs=[{ref:'in-r48',state:'running'}]; const pollId=await r48Open('adhoc','poll'); r48Runs=[];
  for(let i=0;i<70&&await ev(`!!document.querySelector('#supp-box .supp-busy')`);i++) await pause(100);
  check('R48 輪詢發現失效後清除草稿及重畫',await ev(`!document.querySelector('#supp-box .supp-busy')&&!JSON.parse(localStorage.getItem(${JSON.stringify(r48DraftKey(pollId))})).sheetBusy&&document.querySelector('#go-main')?.disabled===false`));
  r48Runs=[{ref:'in-r48',state:'running'}]; const unknownId=await r48Open('adhoc','status-error'); r48StatusFail=true;
  await pause(5500);
  check('R48 輪詢狀態讀取失敗時不清草稿',await ev(`!!document.querySelector('#supp-box .supp-busy')&&!!JSON.parse(localStorage.getItem(${JSON.stringify(r48DraftKey(unknownId))})).sheetBusy`));
  r48StatusFail=false; r48Runs=null; r4bState=null;
  // R49：即時及風險題必須明確作答；普通建議仍可直接送出。
  const r49Now={...structuredClone(r42Risk),id:'r49-now',ask:'月月鮮烘現在開始試訂嗎？'}; delete r49Now.risk;
  const r49Safe={...structuredClone(r42Safe),id:'r49-safe'};
  const r49Sheet=(id,type,questions)=>({...structuredClone(askPack),id,type,title:'月月鮮烘 R49 測試',said:'月月鮮烘準備試訂。',sheet:{...askPack.sheet,formType:type==='order'?'plan':'ask',actorIds:[]},questions,cannot:[]});
  active=r49Sheet('r49-adhoc','adhoc',[r49Now,r49Safe]); answers={}; result=null; submitted=null; await go(active.id,active.said);
  check('R49 交辦即時題未答停用並以原因連結說明',await ev(`(()=>{const b=document.querySelector('#go-main'),w=document.querySelector('#r49-why');return b.disabled&&b.getAttribute('aria-describedby')==='r49-why'&&w.textContent===window.SOS_NAMES.t('r49NowOne',{q:'月月鮮烘現在開始試訂嗎？'})})()`));
  check('R66 即時題未答時提供前往該題',await ev(`!!document.querySelector('#r49-why')&&document.querySelector('#go-main').disabled&&document.querySelector('#r49-go')?.textContent===window.SOS_NAMES.ui.r66GoTo`));
  await ev(`window.scrollTo(0,document.documentElement.scrollHeight);document.querySelector('#r49-go').click()`); await pause(1000);
  check('R66 即時題定位及聚焦',await ev(`(()=>{const q=document.querySelector('#q-r49-now'),r=q.getBoundingClientRect();return r.top<innerHeight&&r.bottom>0&&(document.activeElement===q||q.contains(document.activeElement))})()`));
  await ev(`document.querySelector('#q-r49-now .opt').click()`);
  check('R66 即時題作答後定位按鈕消失',await ev(`!document.querySelector('#r49-go')`));
  check('R49 答即時題後可確認',await ev(`!document.querySelector('#go-main').disabled&&!document.querySelector('#r49-why')&&!document.querySelector('#go-main').hasAttribute('aria-describedby')`));
  await ev(`document.querySelector('#go-main').click();document.querySelector('#do-confirm').click()`); for(let i=0;i<30&&!submitted;i++) await pause(100);
  let r49Reply=r44Reply(); check('R49 送出即時答案與普通建議',!!r49Reply&&r49Reply.answers.length===2&&r49Reply.answers.some(a=>a.id==='r49-now'&&a.value===r49Now.value)&&r49Reply.answers.some(a=>a.id==='r49-safe'&&a.value===r49Safe.value));
  const r49Quoted={...structuredClone(r42Risk),id:'r49-quoted',ask:'「訂戶試訂」改到「收款寄送」之前？'};
  active=r49Sheet('r49-order-quoted','order',[r49Quoted]); await go(active.id,active.said);
  check('R49b 計劃即時題引號保留且原因不重複引號',await ev(`(()=>{const q=${JSON.stringify(r49Quoted.ask)},w=document.querySelector('#r49-why')?.textContent;return document.querySelector('#go-main').disabled&&w===window.SOS_NAMES.t('r49NowOne',{q:q.length>24?q.slice(0,24)+'…':q})&&!w.includes('「「')&&!w.includes('」」')})()`));
  const r49Risk={...structuredClone(r42Risk),id:'r49-risk',ask:'月月鮮烘調整試訂次序嗎？',effect:'tentative'};
  active=r49Sheet('r49-order-no','order',[r49Risk]); await go(active.id,active.said);
  check('R49 計劃風險題未答時停用並說明',await ev(`document.querySelector('#go-main').disabled&&document.querySelector('#r49-why').textContent===window.SOS_NAMES.t('r49RiskOne',{q:'月月鮮烘調整試訂次序嗎？'})`));
  await ev(`document.querySelector('#q-r49-risk .mini-row button:nth-of-type(2)').click()`);
  check('R49 按不對只展開仍停用',await ev(`document.querySelector('#go-main').disabled&&!!document.querySelector('#q-r49-risk .opt')`));
  await ev(`document.querySelector('#q-r49-risk .opt:nth-of-type(2)').click()`);
  check('R49 展開後選項目才可確認',await ev(`!document.querySelector('#go-main').disabled`));
  active=r49Sheet('r49-order-yes','order',[r49Risk]); await go(active.id,active.said);
  await ev(`document.querySelector('#q-r49-risk .mini-row button:first-of-type').click()`);
  check('R49 按對即已作答及可確認',await ev(`!document.querySelector('#go-main').disabled`));
  const r49Risk2={...structuredClone(r49Risk),id:'r49-risk2',ask:'月月鮮烘安排另一項試訂嗎？'};
  active={...r49Sheet('r49-pack','adhoc',[r49Risk,r49Risk2,r49Safe]),title:'月月鮮烘題目包'}; delete active.sheet; delete active.request; await go(active.id,active.title);
  check('R49 兩項風險題未答顯示數量並不顯示其他必答原因',await ev(`document.querySelector('#go-main').disabled&&document.querySelector('#r49-why').textContent===window.SOS_NAMES.t('r49Many',{n:2})&&document.querySelectorAll('#cbar .prog [role=status]').length===1`));
  check('R66 兩題風險未答時提供前往該題',await ev(`!!document.querySelector('#r49-why')&&document.querySelector('#go-main').disabled&&!!document.querySelector('#r49-go')`));
  await ev(`window.scrollTo(0,document.documentElement.scrollHeight);document.querySelector('#r49-go').click()`); await pause(1000);
  check('R66 兩題時定位及聚焦第一題',await ev(`(()=>{const q=document.querySelector('#q-r49-risk'),r=q.getBoundingClientRect();return r.top<innerHeight&&r.bottom>0&&(document.activeElement===q||q.contains(document.activeElement))&&!document.querySelector('#q-r49-risk2').contains(document.activeElement)})()`));
  await ev(`document.querySelector('#cbar .prog-top button').click()`);
  check('R49 下一題可帶到風險題',await ev(`document.querySelector('#q-r49-risk').classList.contains('flash')`));
  await ev(`document.querySelector('#q-r49-risk .opt').click()`);
  check('R49 答一題後顯示另一項風險',await ev(`document.querySelector('#go-main').disabled&&document.querySelector('#r49-why').textContent===window.SOS_NAMES.t('r49RiskOne',{q:'月月鮮烘安排另一項試訂嗎？'})`));
  await ev(`document.querySelector('#q-r49-risk2 .opt').click()`);
  check('R49 兩題答完普通題未答也可確認',await ev(`!document.querySelector('#go-main').disabled&&!document.querySelector('#r49-why')`));
  check('R66 所有風險題作答後定位按鈕消失',await ev(`!document.querySelector('#r49-go')`));
  submitted=null; await ev(`document.querySelector('#go-main').click();document.querySelector('#do-confirm').click()`); for(let i=0;i<30&&!submitted;i++) await pause(100);
  r49Reply=r44Reply(); check('R49 題目包普通未答題按建議送出',!!r49Reply&&r49Reply.answers.some(a=>a.id==='r49-safe'&&a.value===r49Safe.value));
  for(const [suffix,draft,enabled] of [['ok',{ok:{'r49-now':true}},true],['edit',{edits:{'r49-now':'維持原有次序'}},true],['empty',{},false]]) {
    active=r49Sheet('r49-draft-'+suffix,'adhoc',[r49Now]);
    await ev(`localStorage.setItem(${JSON.stringify(r48DraftKey(active.id))},${JSON.stringify(JSON.stringify(draft))})`);
    await go(active.id,active.said); check('R49 草稿 '+suffix+' 還原後確認狀態',await ev(`document.querySelector('#go-main').disabled===${!enabled}`));
  }
  // R51：模擬月月鮮烘的失敗工作，核對重試及重複失敗後的求助。
  const r51Run=(id,repeat)=>({id,ref:'r51-ref',state:'failed',repeatFailed:repeat,error:'月月鮮烘測試失敗',steps:[{key:'ai',state:'failed',label:'月月鮮烘處理'}],replyFiles:['test.md']});
  const r51Card=()=>ev(`(()=>{const c=document.querySelector('#track .track.bad')||document.querySelector('section#track.bad');return !!c&&!c.textContent.includes('null')&&[...c.querySelectorAll('button')].some(b=>b.textContent.trim()===window.SOS_NAMES.ui.retry)})()`);
  const r51Help=()=>ev(`!!document.querySelector('#track .help-cause')&&document.querySelector('#track .help-cause').textContent.includes(window.SOS_NAMES.ui.helpFindCause)`);
  for(const repeat of [false,true]) {
    r51Runs=null; submitted=null;
    active={...r49Sheet('r51-answer-'+repeat,'adhoc',[r49Now]),title:'月月鮮烘答案測試'}; delete active.sheet; delete active.request;
    await go(active.id,active.title);
    await ev(`document.querySelector('#q-r49-now .opt').click()`);
    r51Runs=[r51Run('r51-answer',repeat)];
    await ev(`document.querySelector('#go-main').click();document.querySelector('#do-confirm').click()`);
    for(let i=0;i<80&&!await ev(`!!document.querySelector('#track .track.bad')`);i++) await pause(100);
    check('R51 答案失敗 repeat='+repeat+' 不含 null 且可重試',await r51Card());
    check('R51 答案失敗 repeat='+repeat+' 求助顯示正確',await r51Help()===repeat);
  }
  for(const repeat of [false,true]) {
    r51Intake=true; r51Runs=[r51Run('r51-intake',repeat)];
    await send('Page.navigate',{url:'about:blank'});
    await send('Page.navigate',{url:'http://127.0.0.1:'+port+'/ask.html#/intake'});
    for(let i=0;i<80&&!await ev(`!!document.querySelector('section#track.bad')`);i++) await pause(100);
    check('R51 開局失敗 repeat='+repeat+' 不含 null 且可重試',await r51Card());
    check('R51 開局失敗 repeat='+repeat+' 求助顯示正確',await r51Help()===repeat);
  }
  check('R51 共用提示略過空值及 false',await ev(`(()=>{const e=window.SOS_DESK.note('tip',['月月鮮烘',null,undefined,false]);return !/null|undefined|false/.test(e.textContent)&&e.textContent.includes('月月鮮烘')})()`));
  r51Intake=false; r51Runs=null;
  const r51Overdue={id:'r51-q',ask:'月月鮮烘跟進有沒有做？',kind:'choice',value:'',effect:'now',options:[{text:'已經做了',hint:'再選擇結果。',apply:{op:'followUpDone'},needs:['result']},{text:'未做，改期',hint:'改期後會在新日子再提醒你。',apply:{op:'followUpMove'},needs:['date']},{text:'不會做了',hint:'這項跟進標為已取消，紀錄保留。',apply:{op:'followUpDrop'}}],overdueFollowUp:{action:'月月鮮烘跟進',date:'2026-11-06',actorIds:[],clue:{text:'月月鮮烘線索',suggest:{option:'done',result:'agreed'}}}};
  active={...r49Sheet('r51-overdue','adhoc',[r51Overdue]),title:'月月鮮烘跟進測試'}; delete active.sheet; delete active.request;
  await ev(`localStorage.setItem(${JSON.stringify(r48DraftKey(active.id))},${JSON.stringify(JSON.stringify({savedAt:Date.now(),overdue:{'r51-q':{accepted:true,choice:'done'}}}))})`);
  await go(active.id,active.title);
  check('R51 跟進草稿缺結果時沒有 null',await ev(`(()=>{const c=document.querySelector('#q-r51-q');return !!c&&!!c.querySelector('[data-f09-confirm]')&&!c.textContent.includes('null')&&!c.querySelector('[data-f09-note]')})()`));
} finally { if (socket) socket.close(); browser.kill(); await new Promise(resolve => server.close(resolve)); }
