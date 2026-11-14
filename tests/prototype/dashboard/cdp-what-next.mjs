// 0.45.0 N1：公司現況的「接下來？」卡；用假回應檢查提交與拒絕。
// 以假狀態驗證功能開關，提交與拒絕使用假回應。
// 用法：node cdp-what-next.mjs <chrome> <輸出資料夾> <原型資料夾> <假 adapter> <port>
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { freshTestOut } from '../lib/out-guard.mjs';
import { openChrome, sleep } from '../lib/cdp-lib.mjs';
import { certifyDirect, usePass } from '../lib/testkit.mjs';
const [CHROME, OUT, PROTO, ADAPTER, PORT_ARG] = process.argv.slice(2);
const PORT = Number(PORT_ARG), BASE = `http://127.0.0.1:${PORT}`;
const results = [], ok = (name, pass, info) => results.push({ name, pass: !!pass, info });
async function waitFor(fn, ms = 15000) { const end = Date.now() + ms; while (Date.now() < end) { try { const v = await fn(); if (v) return v; } catch {} await sleep(250); } return null; }
freshTestOut(OUT);
const DATA = path.join(OUT, 'data');
const { seedDemo } = await import(pathToFileURL(path.join(PROTO, 'demo-seed.mjs')).href);
seedDemo(DATA, { reset: true });
await certifyDirect(DATA, PROTO, ADAPTER);
const server = spawn(process.execPath, [path.join(PROTO, 'server.mjs'), '--port', String(PORT)], { cwd: PROTO, env: { ...process.env, SOS_DATA: DATA, SOS_ADAPTER: ADAPTER, SOS_NO_OPEN: '1', CZ_NO_WELCOME: '1' }, stdio: 'ignore', windowsHide: true });
let chrome;
try {
  await usePass(BASE);
  chrome = await openChrome(CHROME, path.join(OUT, 'profile'), PORT + 1);
  const originalGo = chrome.go.bind(chrome);
  chrome.go = async (url, width) => { await originalGo('about:blank', width); return originalGo(url, width); };
  const shotWidth = process.env.CZ_SHOT_DIR && [390, 1440].includes(Number(process.env.CZ_SHOT_W)) ? Number(process.env.CZ_SHOT_W) : undefined;
  async function maybeShot(name, full = true) {
    if (!process.env.CZ_SHOT_DIR) return;
    let timer, cancelled = false;
    try {
      await Promise.race([(async () => {
        await sleep(400);
        const size = await chrome.ev('({width:innerWidth,height:document.documentElement.scrollHeight})');
        if (cancelled) return;
        const opts = { format:'png', ...(full ? {captureBeyondViewport:true, clip:{x:0,y:0,width:size.width,height:size.height,scale:1}} : {}) };
        const image = await chrome.send('Page.captureScreenshot', opts);
        if (cancelled) return;
        fs.mkdirSync(process.env.CZ_SHOT_DIR, {recursive:true});
        fs.writeFileSync(path.join(process.env.CZ_SHOT_DIR, name+'-'+size.width+'.png'), Buffer.from(image.data,'base64'));
      })(), new Promise((_, reject) => { timer=setTimeout(() => reject(new Error('timeout')), 20000); })]);
    } catch { cancelled = true; console.log('SHOT FAILED '+name); } finally { clearTimeout(timer); }
  }

  await usePass(BASE, chrome);
  const names = createRequire(import.meta.url)(path.join(PROTO, 'names.js')).ui;
  const localDay = d => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  const today = localDay(new Date());
  const yesterdayDate = new Date(); yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterday = localDay(yesterdayDate);
  const makePack = (reason, allCompleted = false, dueDate = today, oldAsk = false) => ({ id: 'ask-n1-test', type: 'whatNext', title: names.wnTitle, askedBy: 'Zero', askedAt: '2099-01-01T00:00:00+00:00',
    whatNext: { reason, goal: { text: '三十位訂戶連續兩個月付費訂閱', due: dueDate }, milestones: [{ id: 'm1', short: '工房簽約', state: 'done' }, { id: 'm2', short: '首批續訂', state: reason === 'allDone' || allCompleted ? 'done' : 'active' }], undone: reason === 'allDone' || allCompleted ? [] : ['m2'] },
    questions: [{ id: 'next', kind: 'choice', ask: reason === 'allDone' ? names.wnAskDone : (oldAsk ? '目前目標「三十位訂戶連續兩個月付費訂閱」今日到期。2 個里程碑完成了 1 個：' : (dueDate < today ? names.wnAskOverdue : names.wnAskDue).replace('{goal}', '三十位訂戶連續兩個月付費訂閱').replace('{date}', Number(dueDate.slice(5, 7)) + ' 月 ' + Number(dueDate.slice(8, 10)) + ' 日').replace('{total}', '2').replace('{done}', allCompleted ? '2' : '1')), value: '', options: [
      { text: names.wnPlan, note: reason === 'allDone' ? names.wnPlanNote : names.wnPlanNoteDue.replace('{names}', '首批續訂'), apply: { op: 'whatNextPlan' } },
      { text: names.wnOps, note: reason === 'allDone' ? names.wnOpsNote : names.wnOpsNoteDue, apply: { op: 'whatNextOps' } },
      { text: names.wnLater, note: names.wnLaterNote, apply: { op: 'whatNextLater', days: 7 } }
    ] }] });
  const fixture = path.join(DATA, 'asks', 'ask-n1-test.json');
  await chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{
    const old=window.fetch;window.__n1Status=0;window.__n1Dash=0;window.__n1PackReads=0;
    window.fetch=async function(u,o){const url=String(u);if(url.startsWith('/api/ask?'))window.__n1PackReads++;
      if((url==='/api/status'&&sessionStorage.getItem('n1-status-fail')==='1')||(url.startsWith('/api/ask?')&&sessionStorage.getItem('n1-pack-fail')==='1'))throw new Error('test offline');
      const r=await old.apply(this,arguments);
      if(!r.ok)return r;
      if(url==='/api/status'){window.__n1Status++;const j=await r.json();j.features={...(j.features||{}),whatNext:sessionStorage.getItem('n1-disabled')!=='1'};if(sessionStorage.getItem('n1-missing')==='1')delete j.features.whatNext;if(sessionStorage.getItem('n1-pending')==='1')j.pending=[...(j.pending||[]),'test-ask-answer-ask-n1-test.md'];if(sessionStorage.getItem('n1-count')==='1')j.pendingCount=37;return new Response(JSON.stringify(j),{status:200,headers:{'Content-Type':'application/json'}})}
      if(url==='/api/dashboard'){window.__n1Dash++;if(sessionStorage.getItem('n1-count')==='1'||sessionStorage.getItem('n1-snooze')==='1'){const j=await r.json();if(sessionStorage.getItem('n1-count')==='1')j.metrics.pending=37;if(sessionStorage.getItem('n1-snooze')==='1')j.todo=j.todo.filter(t=>t.id!=='ask-n1-test');if(sessionStorage.getItem('n1-empty')==='1')j.todo=[];return new Response(JSON.stringify(j),{status:200,headers:{'Content-Type':'application/json'}})}}
      return r;
    };
  })()` });
  async function go(reason, allCompleted = false, dueDate = today, oldAsk = false) {
    fs.writeFileSync(fixture, JSON.stringify(makePack(reason, allCompleted, dueDate, oldAsk)));
    await chrome.go(BASE + '/dashboard', shotWidth);
    if (!await waitFor(() => chrome.ev(`!!document.querySelector('#what-next-card')`))) throw new Error('未讀到題目包');
  }
  await chrome.go(BASE + '/dashboard', shotWidth);
  await waitFor(() => chrome.ev(`window.__n1Status>0&&window.__n1Dash>0&&!!document.querySelector('#what-next')`));
  await sleep(5500);
  ok('沒有題目包時不顯示卡', await chrome.ev(`window.__n1Status>0&&window.__n1Dash>0&&!document.querySelector('#what-next-card')`));
  fs.writeFileSync(fixture, JSON.stringify(makePack('allDone')));
  await chrome.ev(`sessionStorage.setItem('n1-disabled','1')`);
  await chrome.go(BASE + '/dashboard', shotWidth);
  await waitFor(() => chrome.ev(`window.__n1Status>0&&window.__n1Dash>0&&!!document.querySelector('#what-next')`));
  await sleep(5500);
  ok('停用時不顯示卡亦不讀題目包', await chrome.ev(`window.__n1Status>0&&window.__n1Dash>0&&!document.querySelector('#what-next-card')&&window.__n1PackReads===0`));
  fs.unlinkSync(fixture);
  await chrome.ev(`sessionStorage.removeItem('n1-disabled');sessionStorage.setItem('n1-count','1')`);
  await chrome.go(BASE + '/dashboard', shotWidth);
  ok('待決數字即使與清單長度不同仍讀取指標', !!await waitFor(() => chrome.ev(`document.querySelector('#needs .needn[data-need="decision"] .num')?.textContent==='37' && document.querySelector('#needs h2')?.textContent.includes('（37）') && document.querySelector('[data-odo="pending"]')?.getAttribute('aria-label')==='37'`)));
  await chrome.ev(`sessionStorage.setItem('n1-empty','1')`); await chrome.go(BASE + '/dashboard', shotWidth);
  ok('待決清單空但數字大於零：不顯示沒有待決事項', !!await waitFor(() => chrome.ev(`document.querySelector('#needs')?.textContent.includes('全部 37 項 →')&&!document.querySelector('#needs').textContent.includes('目前沒有待決事項')`)));
  await chrome.ev(`sessionStorage.removeItem('n1-empty')`);
  await chrome.ev(`sessionStorage.setItem('n1-missing','1')`);
  await chrome.go(BASE + '/dashboard', shotWidth);
  await sleep(5500);
  ok('缺少開關欄位時停用', await chrome.ev(`window.__n1Status>0&&window.__n1Dash>0&&!document.querySelector('#what-next-card')&&window.__n1PackReads===0`));
  await chrome.ev(`sessionStorage.removeItem('n1-missing')`);
  fs.writeFileSync(fixture, JSON.stringify(makePack('allDone')));
  await chrome.ev(`sessionStorage.setItem('n1-pending','1')`); await chrome.go(BASE + '/dashboard', shotWidth); await sleep(5500);
  ok('有待處理回覆時不顯示卡', await chrome.ev(`window.__n1Status>0&&window.__n1Dash>0&&!document.querySelector('#what-next-card')`));
  await chrome.ev(`sessionStorage.removeItem('n1-pending');sessionStorage.setItem('n1-snooze','1')`); await chrome.go(BASE + '/dashboard', shotWidth); await sleep(5500);
  ok('暫緩的題目不顯示卡', await chrome.ev(`window.__n1Status>0&&window.__n1Dash>0&&!document.querySelector('#what-next-card')`));
  await chrome.ev(`sessionStorage.removeItem('n1-snooze')`);
  await go('targetDue', true);
  ok('共用受影響清單：未知類型仍顯示名稱、原因及說明，只有已知類型有連結', await chrome.ev(`(()=>{const e=window.SOS_DESK.renderAffected([{kind:'other',title:'其他事項',why:'changed',detail:'詳情'},{kind:'task',title:'工作',why:'missing',detail:'補充'}]);const li=e.querySelectorAll('li');return li.length===2&&li[0].textContent.includes('其他事項')&&li[0].textContent.includes('詳情')&&li[0].textContent.includes(window.SOS_NAMES.ui.amChanged)&&!li[0].querySelector('a')&&!!li[1].querySelector('a')&&li[1].textContent.includes(window.SOS_NAMES.ui.amItemMissing)})()`));
  ok('全部完成而目標到期時沒有空的未完成名稱', await chrome.ev(`!document.querySelector('#what-next-card').textContent.includes('未完成的「」')`));
  await go('allDone');
  await chrome.click('.wn-option');
  await chrome.ev(`sessionStorage.setItem('n1-status-fail','1')`); await sleep(6000);
  ok('狀態讀取失敗保留卡及選擇', await chrome.ev(`!!document.querySelector('#what-next-card')&&document.querySelectorAll('.wn-option[aria-pressed="true"]').length===1`));
  await chrome.ev(`sessionStorage.removeItem('n1-status-fail');sessionStorage.setItem('n1-pack-fail','1')`); await sleep(6000);
  ok('題目讀取失敗保留卡及選擇', await chrome.ev(`!!document.querySelector('#what-next-card')&&document.querySelectorAll('.wn-option[aria-pressed="true"]').length===1`));
  await chrome.ev(`sessionStorage.removeItem('n1-pack-fail')`);
  ok('待決數字連結顯示全部 37 項', await chrome.ev(`document.querySelector('#needs').textContent.includes('全部 37 項 →')`));
  await go('allDone');
  const done = await chrome.ev(`(()=>({text:document.querySelector('#what-next-card').innerText,selected:document.querySelectorAll('.wn-option[aria-pressed="true"]').length,disabled:document.querySelector('#what-next-submit').disabled,stops:[...document.querySelectorAll('.wn-stop')].map(x=>x.textContent)}))()`);
  ok('全部完成：路線、三個選項及不預設選擇', done.text.includes('2 個里程碑全部完成') && done.stops.join('|') === '✓ 工房簽約|✓ 首批續訂' && done.selected === 0 && done.disabled && (await chrome.ev(`document.querySelectorAll('.wn-option').length`)) === 3, done);
  await maybeShot('10-n1-what-next-done');
  await chrome.ev(`(()=>{const old=window.fetch;window.__n1Requests=[];window.fetch=function(u,o){if(String(u)==='/api/submit'){window.__n1Requests.push(JSON.parse(o.body));return new Promise(resolve=>window.__n1Resolve=resolve)}return old.apply(this,arguments)};return true})()`);
  await chrome.click('.wn-option'); await chrome.click('#what-next-submit');
  const sending = await chrome.ev(`({disabled:document.querySelector('#what-next-submit').disabled,count:window.__n1Requests.length})`);
  ok('送出中停用，不能重送', sending.disabled && sending.count === 1, sending);
  const body = await chrome.ev(`window.__n1Requests[0]`);
  const match = /```json\n([\s\S]*?)\n```/.exec(body.text), machine = match && JSON.parse(match[1]);
  ok('提交格式及所選文字與作答頁一致', body.kind === 'ask-answer' && body.ref === 'ask-n1-test' && machine && machine.pack === body.ref && machine.answers[0].value === names.wnPlan && machine.answers[0].id === 'next' && /^hash: [0-9a-f]+$/m.test(body.text), body);
  await chrome.ev(`window.__n1Resolve(new Response(JSON.stringify({ok:true,file:'reply-test'}),{status:202,headers:{'Content-Type':'application/json'}}))`);
  ok('建議成功後顯示已交給 Zero', !!await waitFor(() => chrome.ev(`!document.querySelector('#what-next-card') && document.querySelector('#what-next').textContent.includes('已交給 Zero。')`)));
  await maybeShot('10-n1-what-next-after');
  await go('targetDue');
  const due = await chrome.ev(`(()=>({text:document.querySelector('#what-next-card').innerText,open:document.querySelectorAll('.wn-stop.open').length,checked:document.querySelectorAll('.wn-option[aria-pressed="true"]').length}))()`);
  const dueDateText = Number(today.slice(5, 7)) + ' 月 ' + Number(today.slice(8, 10)) + ' 日';
  ok('目標到期：日期、未完成路線及改目標提示', due.text.includes(dueDateText + '到期') && due.text.includes('想改目標本身') && due.open === 1 && due.checked === 0, due);
  ok('當日到期：卡頂顯示日期，正文顯示今日到期', await chrome.ev(`(()=>{const c=document.querySelector('#what-next-card'),d=${JSON.stringify(dueDateText)},lead=c.querySelector('.lead').textContent;return c.querySelector('.eyebrow').textContent.includes(d+'到期')&&lead==='目前目標「三十位訂戶連續兩個月付費訂閱」今日到期。2 個里程碑完成了 1 個：'})()`));
  await maybeShot('10-n1-what-next-due');
  await go('targetDue', false, yesterday);
  const overdueDateText = Number(yesterday.slice(5, 7)) + ' 月 ' + Number(yesterday.slice(8, 10)) + ' 日';
  ok('逾期：卡頂與正文顯示實際日期', await chrome.ev(`(()=>{const c=document.querySelector('#what-next-card'),d=${JSON.stringify(overdueDateText)};return c.querySelector('.eyebrow').textContent.includes(d+'到期')&&c.querySelector('.lead').textContent==='目前目標「三十位訂戶連續兩個月付費訂閱」已於 '+d+'到期。2 個里程碑完成了 1 個：'})()`));
  await go('targetDue', false, yesterday, true);
  const oldDueText = Number(yesterday.slice(5, 7)) + ' 月 ' + Number(yesterday.slice(8, 10)) + ' 日';
  ok('R17 舊卡今日到期字句按實際日期顯示', await chrome.ev(`(()=>{const c=document.querySelector('#what-next-card'),d=${JSON.stringify(oldDueText)};return c.querySelector('.eyebrow').textContent.includes(d+'到期')&&c.querySelector('.lead').textContent.includes('已於 '+d+'到期')&&!c.querySelector('.lead').textContent.includes('今日到期')})()`));
  await chrome.ev(`(()=>{const old=window.fetch;window.fetch=function(u,o){if(String(u)==='/api/submit')return Promise.resolve(new Response(JSON.stringify({ok:false,error:'invalid',message:'測試拒絕原因'}),{status:400,headers:{'Content-Type':'application/json'}}));return old.apply(this,arguments)};return true})()`);
  await chrome.click('.wn-option'); await chrome.click('#what-next-submit');
  ok('拒絕後顯示伺服器字句並保留卡及選擇', !!await waitFor(() => chrome.ev(`document.querySelector('#what-next-error')?.textContent==='測試拒絕原因' && !document.querySelector('#what-next-submit').disabled && document.querySelectorAll('.wn-option[aria-pressed="true"]').length===1`)));
  await chrome.ev(`document.querySelectorAll('.wn-option')[1].click()`);
  ok('拒絕後可重新選擇', await chrome.ev(`document.querySelectorAll('.wn-option')[1].getAttribute('aria-pressed')==='true'`));
  // R2：狀態與日期按伺服器投影格式注入；操作只改測試回應。
  await chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{const old=window.fetch;window.fetch=async function(u,o){
    const url=String(u); if(sessionStorage.getItem('r2-fixture')==='1'&&url==='/api/founder-op'&&o?.method==='POST'){const b=JSON.parse(o.body);if(b.op==='milestoneArchive'||b.op==='milestoneRestore'){sessionStorage.setItem('r2-stopped',b.op==='milestoneArchive'?'1':'0');return new Response(JSON.stringify({ok:true}),{status:200,headers:{'Content-Type':'application/json'}})}}
    const r=await old.apply(this,arguments);if(sessionStorage.getItem('r2-fixture')!=='1'||url!=='/api/dashboard'||!r.ok)return r;
    const j=await r.json(),stopped=sessionStorage.getItem('r2-stopped')==='1';j.sample=false;j.localOnly=false;j.lines=[{id:'main',name:'主線'}];j.orderUnconfirmed=[];j.milestones=[{id:'r2-ms',short:'測試里程碑',title:'測試里程碑',lineId:'main',order:1,pathStatus:'confirmed',state:'active',...(stopped?{archivedAt:'2026-11-13',archivedBy:'founder'}:{})}];j.options=[{lineId:'main',branchFromMilestoneId:'r2-ms',title:'甲：測試建議',packId:'r2-pack'}];j.tasks=[{id:'r2-task',title:'測試取消工作',status:'cancelled',recentlyCancelled:true,opId:'op-task',sources:[{kind:'op',id:'op-task',at:'2026-11-13T10:00:00+00:00'}]},{id:'r11-task-no-op',title:'測試非創辦人取消工作',status:'cancelled',recentlyCancelled:true}];j.schedule=[];j.assumptions={list:[{id:'r2-assumption',text:'測試歸檔假設。',status:'dropped',grade:'guess',opId:'op-assumption',sources:[{kind:'op',id:'op-assumption',at:'2026-11-12T09:00:00+00:00'}]}],guess:0,acted:0};return new Response(JSON.stringify(j),{status:200,headers:{'Content-Type':'application/json'}});
  }})()` });
  await chrome.ev(`sessionStorage.setItem('r2-fixture','1');sessionStorage.setItem('r2-stopped','0')`);
  await chrome.go(BASE + '/dashboard/path', 390);
  ok('R2 取消工作顯示操作日期', !!await waitFor(() => chrome.ev(`document.querySelector('[data-f02-task="r2-task"]')?.textContent.includes('已取消 · 11 月 13 日')`)));
  ok('R11 有操作編號的取消工作可還原', await chrome.ev(`!![...document.querySelectorAll('[data-f02-task="r2-task"] button')].find(b=>b.textContent===${JSON.stringify(names.f02Undo)})`));
  ok('R11 沒有操作編號的取消工作仍顯示，但沒有還原', await chrome.ev(`(()=>{const row=document.querySelector('[data-f02-task="r11-task-no-op"]');return !!row&&row.textContent.includes('測試非創辦人取消工作')&&![...row.querySelectorAll('button')].some(b=>b.textContent===${JSON.stringify(names.f02Undo)})})()`));
  ok('R2 未停做時顯示建議作正向對照', await chrome.ev(`document.querySelector('#plist')?.textContent.includes('甲：測試建議')`));
  await chrome.ev(`document.querySelector('#plist li button')?.click()`);
  await waitFor(() => chrome.ev(`!!document.querySelector('[data-n3-open]')`));
  await chrome.ev(`document.querySelector('[data-n3-open]')?.click();document.querySelector('[data-op="milestoneArchive"]')?.click()`);
  ok('R2 停做後隱藏建議及採用，還原列不浮動', !!await waitFor(() => chrome.ev(`(()=>{const list=document.querySelector('#plist'),notice=document.querySelector('.n3-notice');return !!list&&!list.textContent.includes('測試建議')&&!list.textContent.includes('採用')&&!!notice&&getComputedStyle(notice).position!=='fixed'&&!!document.querySelector('#n3-stopped')})()`)));
  await chrome.go(BASE + '/dashboard/path', 1440);
  ok('R2 闊畫面已停做建議隱藏', !!await waitFor(() => chrome.ev(`!!document.querySelector('#pmap')&&!document.querySelector('#pmap').textContent.includes('測試建議')&&!document.querySelector('#pmap').textContent.includes('採用')`)));
  await chrome.go(BASE + '/dashboard/brain', 1440);
  ok('R17 假設句號後不重複分隔符', !!await waitFor(() => chrome.ev(`document.querySelector('[data-f02-assumption="r2-assumption"]')?.textContent.includes('測試歸檔假設。 11 月 12 日你歸檔')`)));
  ok('R2 假設歸檔日期來自操作時間', !!await waitFor(() => chrome.ev(`document.querySelector('[data-f02-assumption="r2-assumption"]')?.textContent.includes('11 月 12 日你歸檔')`)));
  ok('頁面沒有腳本錯誤', chrome.errors.length === 0, chrome.errors);
} catch (error) { ok('瀏覽器測試程式出錯', false, String(error && error.stack || error)); }
finally {
  if (chrome) chrome.close();
  server.kill();
  for (const r of results) console.log((r.pass ? 'PASS ' : 'FAIL ') + r.name + (r.pass ? '' : '\n      ' + JSON.stringify(r.info ?? '')));
  const passed = results.filter(r => r.pass).length;
  console.log(`\n${passed}/${results.length} passed`);
  process.exit(passed === results.length ? 0 : 1);
}
