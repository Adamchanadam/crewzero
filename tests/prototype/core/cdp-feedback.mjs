// 真實瀏覽器驗收「給意見」：真伺服器、真狀態資料、真 localStorage。
// 絕不打開表單或支持頁：只讀 href；模擬送出時先在 document 攔截點擊。
// node cdp-feedback.mjs <chrome> <輸出> <原型> <假 adapter> <port>
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { openChrome, sleep } from '../lib/cdp-lib.mjs';
import { certifyDirect, seedCompany, usePass } from '../lib/testkit.mjs';
const [CHROME, OUT, PROTO, ADAPTER, PORT_ARG] = process.argv.slice(2);
const PORT = Number(PORT_ARG), results = [];
const N = createRequire(import.meta.url)(path.join(PROTO, 'names.js')), f = N.feedback;
const ok = (name, pass, info) => { results.push({ name, pass: !!pass, info }); return !!pass; };
const write = (file, value) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value)); };
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
async function waitFor(fn, ms = 15000) { const until = Date.now() + ms; while (Date.now() < until) { const v = await fn(); if (v) return v; await sleep(150); } return null; }

fs.mkdirSync(OUT, { recursive: true });
const RUN = fs.mkdtempSync(path.join(OUT, 'feedback-')), DATA = path.join(RUN, 'data'), BASE = `http://127.0.0.1:${PORT}`;
fs.mkdirSync(DATA, { recursive: true });
await certifyDirect(DATA, PROTO, ADAPTER);
seedCompany(DATA, PROTO);
const COMPANY = read(path.join(DATA, 'company', 'page.json')).company;
const confirm = days => write(path.join(DATA, 'ledger', 'confirmed.json'), { confirmedAt: new Date(Date.now() - days * 86400000).toISOString() });
const state = extra => write(path.join(DATA, 'ledger', 'state.json'), { schemaVersion: 1, tasks: [], events: [], company: { name: '', initials: '', rhythm: { runCadence: 'weekly', runTime: '21:00', interviewWeekday: 1, runCapMinutes: 30 } }, interviews: { nextOn: '2099-01-05', applied: {} }, ...extra });
confirm(0); state({});
const server = spawn(process.execPath, [path.join(PROTO, 'server.mjs'), '--port', String(PORT)], { cwd: PROTO, env: { ...process.env, SOS_DATA: DATA, SOS_ADAPTER: ADAPTER, SOS_NO_OPEN: '1' }, stdio: 'ignore', windowsHide: true });
let chrome;
const prompt = () => chrome.ev(`document.querySelector('#feedback-prompt')?.getAttribute('data-prompt')||null`);
const homeReady = () => waitFor(() => chrome.ev(`!!document.querySelector('#open-feedback')`));
async function home(clear) {
  if (clear) await chrome.ev(`Object.keys(localStorage).filter(k=>k.startsWith('crewzero-feedback-')).forEach(k=>localStorage.removeItem(k))`);
  await chrome.send('Page.reload'); await sleep(1200);
  await homeReady(); await sleep(400);
}
try {
  await waitFor(async () => { try { return (await fetch(BASE + '/api/status')).status > 0; } catch { return false; } });
  chrome = await openChrome(CHROME, path.join(RUN, 'profile'), PORT + 1);
  await usePass(BASE, chrome);
  await chrome.go(BASE + '/#/', 1440);
  await homeReady(); await sleep(400);

  ok('意見表階段名稱與核准字樣一致', f.stages.join('|') === '尚未開始|已告訴 Zero|公司概覽已確認|示範資料', f.stages);
  ok('公司概覽確認後，待決事項頁顯示第一個提示', await waitFor(prompt) === 'overview', await chrome.ev(`document.body.innerText.slice(0,400)`));
  await chrome.shot(path.join(OUT, 'fb-prompt.png'), '#feedback-prompt');

  await chrome.ev(`document.querySelector('#tool-more').open=true`); await sleep(200);
  const support = await chrome.ev(`(()=>{const a=document.querySelector('#open-support');return a&&{href:a.href,target:a.target,rel:a.rel,text:a.textContent}})()`);
  ok('更多選單有給意見及支持連結，支持連結在新分頁打開且不帶來源', support?.href === f.support && support.target === '_blank' && /noopener/.test(support.rel) && /noreferrer/.test(support.rel), support);
  await chrome.shot(path.join(OUT, 'fb-menu.png'));
  await chrome.ev(`document.querySelector('#tool-more').open=false`);

  // 由提示卡打開；按「給意見」亦算處理過
  await chrome.ev(`[...document.querySelectorAll('#feedback-prompt button')].find(b=>b.textContent===${JSON.stringify(f.open)}).click()`);
  await waitFor(() => chrome.ev(`!!document.querySelector('#feedback-modal')`));
  await sleep(500);
  ok('未填內容不可送出，並說明要填甚麼', await chrome.ev(`(()=>{const a=document.querySelector('#feedback-send');return !a.hasAttribute('href')&&a.getAttribute('aria-disabled')==='true'})()`) && (await chrome.ev(`document.querySelector('#feedback-required').textContent`)) === f.required);
  await chrome.shot(path.join(OUT, 'fb-empty.png'));

  await chrome.ev(`[...document.querySelectorAll('#feedback-modal button')].find(b=>b.textContent===${JSON.stringify(f.ratings[0])}).click()`);
  await sleep(150);
  const href1 = await chrome.ev(`document.querySelector('#feedback-send').href`), u1 = new URL(href1);
  ok('揀評分後即可送出，參數及表單選項逐字正確', u1.origin + u1.pathname === f.response && u1.searchParams.get(f.fields.rating) === f.ratings[0] && u1.searchParams.get('submit') === 'Submit' && !u1.searchParams.has(f.fields.text) && !u1.searchParams.has(f.fields.quote) && !u1.searchParams.has(f.fields.email), href1);
  const usage = u1.searchParams.get(f.fields.usage) || '';
  ok('使用情況來自真實狀態：三段、顯示公司概覽已確認及正式版本號', /^階段：公司概覽已確認；版本：[0-9]+\.[0-9]+\.[0-9]+；工具：.+$/.test(usage), usage);
  const secrets = [COMPANY.name, COMPANY.oneLiner, DATA, RUN, 'proofread-chain'].filter(Boolean);
  ok('連結及預覽沒有公司名、生意描述、路徑或內部版本名稱', !secrets.some(s => decodeURIComponent(href1).includes(s)) && !secrets.some(s => usage.includes(s)), { usage, secrets });

  await chrome.type('#feedback-text', '等候時不知道要等多久 + 想看預計時間');
  await chrome.type('#feedback-email', 'founder@example.test');
  await chrome.ev(`document.querySelector('#feedback-quote').click()`);
  await sleep(150);
  const u2 = new URL(await chrome.ev(`document.querySelector('#feedback-send').href`)), preview = await chrome.ev(`document.querySelector('#feedback-preview').innerText`);
  ok('文字、電郵及引用正確放入連結，符號不會變形', u2.searchParams.get(f.fields.text) === '等候時不知道要等多久 + 想看預計時間' && u2.searchParams.get(f.fields.email) === 'founder@example.test' && u2.searchParams.get(f.fields.quote) === f.quoteYes, [...u2.searchParams]);
  ok('預覽列出連結內所有內容', [...u2.searchParams].filter(([k]) => k !== 'submit').every(([, v]) => preview.includes(v)), preview);
  await chrome.ev(`document.querySelector('#feedback-quote').click()`); await sleep(100);
  ok('取消勾選後引用改為不可以', new URL(await chrome.ev(`document.querySelector('#feedback-send').href`)).searchParams.get(f.fields.quote) === f.quoteNo);
  await chrome.shot(path.join(OUT, 'fb-filled.png'));

  await chrome.ev(`[...document.querySelectorAll('#feedback-modal button')].find(b=>b.textContent===${JSON.stringify(f.close)}).click()`); await sleep(150);
  // 手機闊度：對話框不可超出畫面，送出掣要碰得到
  await chrome.go(BASE + '/#/', 390); await homeReady(); await sleep(300);
  await chrome.ev(`window.SOS_DESK.feedbackDialog()`); await sleep(500);
  const phone = await chrome.ev(`(()=>{const m=document.querySelector('#feedback-modal'),c=m.querySelector('section'),r=c.getBoundingClientRect(),s=document.querySelector('#feedback-send');s.scrollIntoView({block:'center'});const b=s.getBoundingClientRect();return {left:r.left,right:r.right,vw:innerWidth,vh:innerHeight,top:b.top,bottom:b.bottom,overflow:getComputedStyle(m).overflowY,card:getComputedStyle(c).overflowY}})()`);
  ok('手機闊度：對話框在畫面內，送出掣可捲到', phone.left >= 0 && phone.right <= phone.vw && phone.top >= 0 && phone.bottom <= phone.vh, phone);
  await chrome.shot(path.join(OUT, 'fb-phone.png'));
  await chrome.ev(`document.querySelector('#feedback-modal').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`); await sleep(150);
  ok('Escape 可以關閉對話框', await chrome.ev(`!document.querySelector('#feedback-modal')`));

  // 送出：攔截新分頁，只驗畫面轉為完成
  await chrome.go(BASE + '/#/', 1440); await homeReady(); await sleep(300);
  await chrome.ev(`document.addEventListener('click',e=>{if(e.target.closest&&e.target.closest('#feedback-send'))e.preventDefault()},true)`);
  await chrome.ev(`window.SOS_DESK.feedbackDialog()`); await sleep(500);
  await chrome.ev(`[...document.querySelectorAll('#feedback-modal button')].find(b=>b.textContent===${JSON.stringify(f.ratings[1])}).click()`);
  await chrome.ev(`document.querySelector('#feedback-send').click()`); await sleep(200);
  ok('按送出後顯示已送出及關閉', (await chrome.ev(`document.querySelector('#feedback-modal').innerText`)).includes(f.sent));
  await chrome.shot(path.join(OUT, 'fb-sent.png'));
  await chrome.ev(`[...document.querySelectorAll('#feedback-modal button')].find(b=>b.textContent===${JSON.stringify(f.close)}).click()`); await sleep(150);
  ok('關閉後對話框消失', await chrome.ev(`!document.querySelector('#feedback-modal')`));

  // 提示只出現一次，重新載入仍然記得
  await home(false);
  ok('按過給意見的提示，重新載入後不再出現', (await prompt()) === null);
  await home(true);
  ok('清除紀錄後提示再出現', (await waitFor(prompt)) === 'overview');
  await chrome.ev(`[...document.querySelectorAll('#feedback-prompt button')].find(b=>b.textContent===${JSON.stringify(f.dismiss)}).click()`); await sleep(150);
  ok('按不用了後提示即時消失', (await prompt()) === null);
  await home(false);
  ok('按不用了後重新載入不再出現', (await prompt()) === null);

  // 滿兩星期：只顯示較新的提示，較舊的一併當處理過
  confirm(15); await home(true);
  ok('確認滿 14 天只顯示用了兩星期', (await waitFor(prompt)) === 'fortnight');
  ok('較舊的提示同時標記為已處理', (await chrome.ev(`localStorage.getItem('crewzero-feedback-overview')`)) === '1');

  // 重新確認概覽不會令兩星期重新計算
  write(path.join(DATA, 'ledger', 'confirmed.json'), { confirmedAt: new Date().toISOString(), firstConfirmedAt: new Date(Date.now() - 15 * 86400000).toISOString() });
  await home(true);
  ok('再次確認仍以首次確認時間計算', (await waitFor(prompt)) === 'fortnight');

  // 有要立即處理的問題：不搶注意力
  write(path.join(DATA, 'asks', 'ask-fb-urgent.json'), { id: 'ask-fb-urgent', title: '要立即決定', askedBy: 'AI', askedAt: new Date().toISOString(), questions: [{ id: 'x', ask: '現在要決定嗎？', kind: 'text', effect: 'now' }] });
  await home(true);
  ok('有 effect: now 問題時不顯示提示', (await prompt()) === null, await chrome.ev(`document.body.innerText.slice(0,300)`));
  fs.rmSync(path.join(DATA, 'asks', 'ask-fb-urgent.json'), { force: true });

  // 示範資料：不提示，但仍可主動給意見
  state({ demo: true });
  await home(true);
  ok('示範資料不顯示提示', (await prompt()) === null);
  ok('示範資料仍有給意見入口', await chrome.ev(`!!document.querySelector('#open-feedback')`));
  await chrome.ev(`window.SOS_DESK.feedbackDialog()`); await sleep(500);
  await chrome.ev(`[...document.querySelectorAll('#feedback-modal button')].find(b=>b.textContent===${JSON.stringify(f.ratings[0])}).click()`); await sleep(100);
  const demoUsage = new URL(await chrome.ev(`document.querySelector('#feedback-send').href`)).searchParams.get(f.fields.usage);
  ok('示範資料的階段如實寫示範資料', /^階段：示範資料；/.test(demoUsage), demoUsage);

  // 正式安裝的認證紀錄以工具代號記錄：要顯示工具名稱，不顯示代號或路徑。測試實例只認假工具，所以在頁面模擬正式狀態資料
  state({});
  await home(true);
  await chrome.ev(`(()=>{const f=window.fetch;window.fetch=(u,o)=>f(u,o).then(r=>String(u).includes('/api/status')?r.clone().json().then(j=>{j.cert={host:'claude',label:'Claude Code'};j.ai={...j.ai,ready:true};return new Response(JSON.stringify(j),{headers:{'Content-Type':'application/json'}})}):r)})()`);
  await chrome.ev(`window.SOS_DESK.feedbackDialog()`); await sleep(500);
  await chrome.ev(`[...document.querySelectorAll('#feedback-modal button')].find(b=>b.textContent===${JSON.stringify(f.ratings[0])}).click()`); await sleep(100);
  const realUsage = new URL(await chrome.ev(`document.querySelector('#feedback-send').href`)).searchParams.get(f.fields.usage);
  ok('已認證工具顯示名稱', realUsage.endsWith('工具：Claude Code'), realUsage);
  const mail = await chrome.ev(`(()=>{const s=getComputedStyle(document.querySelector('#feedback-email'));return {bg:s.backgroundColor,color:s.color}})()`);
  ok('電郵欄跟隨深色介面', !/255, 255, 255/.test(mail.bg) && !/239, 239, 239/.test(mail.bg), mail);

  // 營運監察台共用同一選單
  await chrome.go(BASE + '/dashboard', 1440); await waitFor(() => chrome.ev(`!!document.querySelector('#open-feedback')`));
  await chrome.ev(`document.querySelector('#open-feedback').click()`); await sleep(500);
  ok('營運監察台也可以打開給意見', await chrome.ev(`!!document.querySelector('#feedback-modal')&&!!document.querySelector('#feedback-preview')`));
  await chrome.shot(path.join(OUT, 'fb-dashboard.png'));
  // R28：模擬輸入 API，覆核兩種回饋狀態及舊紀錄。
  await chrome.go('about:blank');
  await chrome.go(BASE + '/#/', 1440); await homeReady();
  const r28Issue = { file:'包材發票-11月.jpg', files:['烘豆收據.jpg','送貨單.pdf'] };
  const r28Input = { id:'r28-issue', via:'event', title:'月月鮮烘的收據', receivedAt:'2026-11-13T10:00:00Z', files:[], unreadable:[], effects:[], __local:true, moneyIssues:[r28Issue], status:{code:'updated',steps:['received'],open:0,total:0,answered:0} };
  await chrome.ev(`(()=>{const original=window.fetch;window.__r28input=${JSON.stringify(r28Input)};window.fetch=(u,o)=>String(u).startsWith('/api/input?id=r28-')?Promise.resolve(new Response(JSON.stringify({input:window.__r28input}),{headers:{'Content-Type':'application/json'}})):original(u,o)})()`);
  async function r28Show(id, why, legacy) {
    await chrome.ev(`(()=>{window.__r28input.id=${JSON.stringify(id)};window.__r28input.status.steps=${JSON.stringify(why ? ['received','why'] : ['received'])};window.__r28input.moneyNotRecorded=${JSON.stringify(legacy)};window.__r28input.moneyIssues=${JSON.stringify(legacy ? [] : [r28Issue])};location.hash=${JSON.stringify('#/feedback/' + id)}})()`);
    return waitFor(() => chrome.ev(`document.querySelector('#fb-card')?.getAttribute('data-input')===${JSON.stringify(id)}`));
  }
  for (const why of [false, true]) {
    const ready = await r28Show(why ? 'r28-issue-why' : 'r28-issue', why, false);
    const got = ready && await chrome.ev(`(()=>{const n=window.SOS_NAMES,step=document.querySelector('[data-step="'+n.ui.fbMoneyTitle+'"]'),a=step?.querySelector('a[href="/dashboard/money?add=1"]');return !!step&&step.textContent.includes(n.t('sheetMoneyIssue',{file:'包材發票-11月.jpg',files:'烘豆收據.jpg、送貨單.pdf'}))&&a?.textContent===n.ui.mnyTab&&!step.textContent.includes(n.ui.mnyNotRecorded)&&!!step.querySelector('#fb-go-money')})()`);
    ok('R28 附件提示及按鈕（'+(why ? '有原因步驟' : '沒有原因步驟')+'）', got);
  }
  // R35：兩種回饋狀態都核對附件不符、通用原因及原文沒有金額數字。
  const r35Cases = [
    {name:'附件不符',issue:{file:'月月鮮烘收據.jpg',files:['工房報價.pdf'],fileOk:false},key:'sheetMoneyIssue'},
    {name:'款項待核對',issue:{file:'咖啡豆收據.txt',files:['咖啡豆收據.txt'],fileOk:true,amountText:'800'},key:'r35MoneyCheck'},
    {name:'金額數字未找到',issue:{file:'咖啡豆收據.txt',files:['咖啡豆收據.txt'],fileOk:true,reasonKey:'amountNotInQuote'},key:'r35MoneyAmount'},
    {name:'舊資料附件相符',issue:{file:'咖啡豆收據.txt',files:['咖啡豆收據.txt']},key:'r35MoneyCheck'},
    {name:'已確認附件',issue:{fileOk:true},key:'r35MoneyCheck'}
  ];
  for (const why of [false, true]) for (const [i,c] of r35Cases.entries()) {
    const id='r28-r35-'+(why?'why-':'plain-')+i;
    await chrome.ev(`(()=>{window.__r28input.id=${JSON.stringify(id)};window.__r28input.status.steps=${JSON.stringify(why?['received','why']:['received'])};window.__r28input.moneyNotRecorded=false;window.__r28input.moneyIssues=[${JSON.stringify(c.issue)}];location.hash=${JSON.stringify('#/feedback/'+id)}})()`);
    const ready=await waitFor(()=>chrome.ev(`document.querySelector('#fb-card')?.getAttribute('data-input')===${JSON.stringify(id)}`));
    const got=ready && await chrome.ev(`(()=>{const c=${JSON.stringify(c)},n=window.SOS_NAMES,step=document.querySelector('[data-step="'+n.ui.fbMoneyTitle+'"]'),a=step?.querySelector('a[href="/dashboard/money?add=1"]'),p=a?.parentElement,expected=c.key==='sheetMoneyIssue'?n.t(c.key,{file:c.issue.file,files:c.issue.files.join('、')}):n.ui[c.key];return p?.textContent===expected&&a.textContent===n.ui.mnyTab&&(c.key==='sheetMoneyIssue'||!p.textContent.includes('附件')&&!p.textContent.includes('不是這次交來的附件'))&&!!step.querySelector('#fb-go-money')})()`);
    ok('R35 回饋卡：'+c.name+'（'+(why?'有原因步驟':'沒有原因步驟')+'）',got);
  }
  for (const why of [false, true]) {
    const ready = await r28Show(why ? 'r28-legacy-why' : 'r28-legacy', why, true);
    ok('R28 舊款項提示維持不變（'+(why ? '有原因步驟' : '沒有原因步驟')+'）', ready && await chrome.ev(`document.querySelector('#fb-money')?.textContent===window.SOS_NAMES.ui.mnyNotRecorded&&!!document.querySelector('#fb-go-money')`));
  }
  // R37：用模擬輸入檢查撤回、還原和確認答案。
  const r37Base = { id:'r37-withdrawn', via:'event', title:'月月鮮烘的輸入', receivedAt:'2026-11-13T10:00:00Z', files:[], unreadable:[], qa:[], effects:[], status:{code:'withdrawn',tag:'inStWithdrawn',button:'feedback',steps:['received','read','withdrawn'],open:0,total:0,answered:0} };
  await chrome.ev(`(()=>{const original=window.fetch;window.__r37count=0;window.__r37input=${JSON.stringify(r37Base)};window.fetch=(u,o)=>{if(String(u).startsWith('/api/input?id=r37-')){window.__r37count++;return Promise.resolve(new Response(JSON.stringify({input:window.__r37input}),{headers:{'Content-Type':'application/json'}}))}return original(u,o)}})()`);
  async function r37Show(id, changes) {
    await chrome.ev(`(()=>{window.__r37input={...${JSON.stringify(r37Base)},...${JSON.stringify(changes)},id:${JSON.stringify(id)}};location.hash=${JSON.stringify('#/feedback/'+id)}})()`);
    return waitFor(()=>chrome.ev(`document.querySelector('#fb-card')?.getAttribute('data-input')===${JSON.stringify(id)}`));
  }
  const r37Effects=[{text:'月月鮮烘原有安排',targetKind:'task',reverted:true},{text:'月月鮮烘試飲安排',targetKind:'task',fixPending:true}];
  let r37Ready=await r37Show('r37-withdrawn',{effects:r37Effects});
  ok('R37 撤回標籤及撤回步驟',r37Ready && await chrome.ev(`(()=>{const n=window.SOS_NAMES.ui,c=document.querySelector('#fb-card');return c.dataset.state==='withdrawn'&&document.querySelector('#fb-meta').textContent.includes(n.inStWithdrawn)&&!!document.querySelector('[data-step="'+n.r37StepWithdrawn+'"]')})()`));
  ok('R37 撤回列出兩項且不顯示標記或變淡',await chrome.ev(`(()=>{const n=window.SOS_NAMES,s=document.querySelector('[data-step="'+n.ui.r37StepWithdrawn+'"]'),r=[...s.querySelectorAll('#fb-changes li')];return r.length===2&&r[0].textContent.includes('月月鮮烘原有安排')&&r[1].textContent.includes('月月鮮烘試飲安排')&&r.every(x=>!x.classList.contains('reverted')&&!x.style.opacity&&!x.textContent.includes(n.ui.r37Reverted)&&!x.textContent.includes(n.ui.r61KeptTag))&&!s.textContent.includes(n.t('r37NotReverted',{n:1}))})()`));
  ok('R37 撤回不顯示處理中、更正按鈕或已寫入',await chrome.ev(`(()=>{const n=window.SOS_NAMES.ui,t=document.querySelector('#fb-card').textContent;return !t.includes(n.fbWaitRead)&&!t.includes(n.inStWorking)&&!t.includes(n.fbRecorded)&&!document.querySelector('#f03-open')})()`));
  const r37Count=await chrome.ev('window.__r37count'); await sleep(4000);
  ok('R37 撤回四秒後不輪詢輸入',await chrome.ev('window.__r37count')===r37Count);
  r37Ready=await r37Show('r37-empty',{effects:[]});
  ok('R37 撤回沒有改動時顯示空項說明',r37Ready && await chrome.ev(`(()=>{const n=window.SOS_NAMES.ui;return document.querySelector('[data-step="'+n.r37StepWithdrawn+'"]')?.textContent.includes(n.r37WithdrawnNone)})()`));
  const r37Updated={code:'updated',tag:'inStUpdated',button:'feedback',steps:['received','changed'],open:0,total:0,answered:0};
  const r37Follow=[{text:'月月鮮烘舊跟進',targetKind:'followUp',targetId:'old',dueAt:'2026-11-20',reverted:true},{text:'月月鮮烘新跟進',targetKind:'followUp',targetId:'new',dueAt:'2026-11-21'}];
  r37Ready=await r37Show('r37-updated',{status:r37Updated,effects:r37Follow});
  ok('R37 已更新無標記，並保留未還原跟進連結',r37Ready && await chrome.ev(`(()=>{const n=window.SOS_NAMES.ui,r=[...document.querySelectorAll('#fb-changes li')];return r.length===2&&r.every(x=>!x.classList.contains('reverted')&&!x.style.opacity&&!x.textContent.includes(n.r37Reverted)&&!x.textContent.includes(n.r61KeptTag))&&!r[0].querySelector('a[href^="#/change/task/"]')&&!!r[1].querySelector('a[href="#/change/task/new"]')&&document.querySelector('#fb-card').textContent.includes(n.fbRecorded)})()`));
  r37Ready=await r37Show('r37-no-recorded',{status:r37Updated,effects:[r37Follow[0],{text:'月月鮮烘當日說法',targetKind:'dated'}]});
  ok('R37 只有已還原合資格項不顯示已寫入',r37Ready && await chrome.ev(`!document.querySelector('#fb-card').textContent.includes(window.SOS_NAMES.ui.fbRecorded)`));
  r37Ready=await r37Show('r37-all-reverted',{status:r37Updated,effects:r37Follow.map(e=>({...e,reverted:true}))});
  ok('R39 效果全部帶還原旗標時無標記及已寫入',r37Ready && await chrome.ev(`(()=>{const n=window.SOS_NAMES.ui,r=[...document.querySelectorAll('#fb-changes li')];return r.length===2&&r.every(x=>!x.classList.contains('reverted')&&!x.style.opacity&&!x.textContent.includes(n.r37Reverted)&&!x.textContent.includes(n.r61KeptTag))&&!document.querySelector('#fb-card').textContent.includes(n.fbRecorded)})()`));
  // R61／R65／R65c：撤回或改類型後不顯示還原、保留或未能核對的聲稱。
  const r61Restored={text:'月月鮮烘原有安排',targetKind:'task',how:'update',reverted:true};
  const r61Kept={text:'月月鮮烘多一個來源',targetKind:'assumption',how:'reinforce'};
  const r61Unknown={text:'月月鮮烘待核對安排',targetKind:'task',how:'update',fixPending:true};
  r37Ready=await r37Show('r37-r61-kept',{effects:[r61Restored,r61Kept]});
  ok('R61 撤回不顯示還原或保留標記和說明',r37Ready && await chrome.ev(`(()=>{const n=window.SOS_NAMES,s=document.querySelector('[data-step="'+n.ui.r37StepWithdrawn+'"]'),r=[...s.querySelectorAll('#fb-changes li')];return r.length===2&&r.every(x=>!x.textContent.includes(n.ui.r37Reverted)&&!x.textContent.includes(n.ui.r61KeptTag))&&!s.textContent.includes(n.t('r61KeptNote',{n:1}))&&!s.textContent.includes(n.t('r37NotReverted',{n:1}))})()`));
  r37Ready=await r37Show('r37-r61-mixed',{effects:[r61Restored,r61Kept,r61Unknown]});
  ok('R65 撤回不顯示還原、保留或未能核對',r37Ready && await chrome.ev(`(()=>{const n=window.SOS_NAMES,s=document.querySelector('[data-step="'+n.ui.r37StepWithdrawn+'"]'),r=[...s.querySelectorAll('#fb-changes li')];return r.length===3&&r.every(x=>!x.textContent.includes(n.ui.r37Reverted)&&!x.textContent.includes(n.ui.r61KeptTag))&&!s.textContent.includes(n.t('r61KeptNote',{n:1}))&&!s.textContent.includes('未能自動核對')})()`));
  r37Ready=await r37Show('r37-r61-type',{status:r37Updated,corrections:[{how:'type'}],effects:[r61Restored,r61Kept,r61Unknown]});
  ok('R65 改類型後不顯示還原、保留或未能核對',r37Ready && await chrome.ev(`(()=>{const n=window.SOS_NAMES,s=document.querySelector('[data-step="'+n.ui.fbS4+'"]'),r=[...s.querySelectorAll('#fb-changes li')];return r.length===3&&r.every(x=>!x.textContent.includes(n.ui.r37Reverted)&&!x.textContent.includes(n.ui.r61KeptTag))&&!s.textContent.includes(n.t('r61KeptNote',{n:1}))&&!s.textContent.includes('未能自動核對')})()`));
  r37Ready=await r37Show('r37-r61-restored',{status:r37Updated,corrections:[{how:'type'}],effects:[{...r61Kept,reverted:true}]});
  ok('R65b 改類型後來源不顯示標記及保留說明',r37Ready && await chrome.ev(`(()=>{const n=window.SOS_NAMES,s=document.querySelector('[data-step="'+n.ui.fbS4+'"]'),r=s.querySelector('#fb-changes li');return !!r&&!r.textContent.includes(n.ui.r37Reverted)&&!r.textContent.includes(n.ui.r61KeptTag)&&!s.textContent.includes(n.t('r61KeptNote',{n:1}))&&!s.textContent.includes(n.t('r37NotReverted',{n:1}))})()`));
  r37Ready=await r37Show('r37-r61-normal',{status:r37Updated,effects:[r61Kept,r61Unknown]});
  ok('R61 一般已更新不顯示新標記或新說明',r37Ready && await chrome.ev(`(()=>{const n=window.SOS_NAMES,s=document.querySelector('[data-step="'+n.ui.fbS4+'"]');return !s.textContent.includes(n.ui.r61KeptTag)&&!s.textContent.includes(n.t('r61KeptNote',{n:1}))&&!s.textContent.includes(n.t('r37NotReverted',{n:1}))})()`));
  // R65c：同一目標的來源、標題及歷史日期均帶還原旗標。
  const r65bEffects=[{text:'月月鮮烘補記來源',targetKind:'task',targetId:'r65b-task',how:'reinforce',reverted:true},{text:'月月鮮烘修改標題',targetKind:'task',targetId:'r65b-task',how:'update',reverted:true},{text:'月月鮮烘歷史日期',targetKind:'task',targetId:'r65b-task',how:'timeline',reverted:true}];
  for (const type of [false,true]) {
    r37Ready=await r37Show(type?'r37-r65b-type':'r37-r65b-withdrawn',type?{status:r37Updated,corrections:[{how:'type'}],effects:r65bEffects}:{effects:r65bEffects});
    ok('R65c '+(type?'改類型':'撤回')+'：三種效果無還原或保留聲稱及變淡',r37Ready && await chrome.ev(`(()=>{const n=window.SOS_NAMES,s=document.querySelector('[data-step="'+n.ui.${type?'fbS4':'r37StepWithdrawn'}+'"]'),r=[...s.querySelectorAll('#fb-changes li')];return r.length===3&&['月月鮮烘補記來源','月月鮮烘修改標題','月月鮮烘歷史日期'].every((t,i)=>r[i].textContent.includes(t))&&r.every(x=>!x.textContent.includes(n.ui.r37Reverted)&&!x.textContent.includes(n.ui.r61KeptTag)&&!x.classList.contains('reverted')&&!x.style.opacity&&getComputedStyle(x).opacity==='1')&&!s.textContent.includes(n.t('r61KeptNote',{n:1}))&&( ${type} || (document.querySelectorAll('.fb-steps > li').length===3&&s.textContent.includes(n.ui.r37StepWithdrawn)))})()`));
  }
  r37Ready=await r37Show('r37-r65b-normal',{status:r37Updated,effects:r65bEffects});
  ok('R65b 一般已更新不顯示標記或保留說明',r37Ready && await chrome.ev(`(()=>{const n=window.SOS_NAMES,s=document.querySelector('[data-step="'+n.ui.fbS4+'"]'),r=[...s.querySelectorAll('#fb-changes li')];return r.length===3&&r.every(x=>!x.textContent.includes(n.ui.r37Reverted)&&!x.textContent.includes(n.ui.r61KeptTag)&&!x.classList.contains('reverted')&&!x.style.opacity)&&!s.textContent.includes(n.t('r61KeptNote',{n:1}))})()`));
  // R64／R65：有否待核對標記均不顯示未能核對的說明。
  const r64Normal={text:'月月鮮烘新試飲安排',targetKind:'task',how:'update'};
  r37Ready=await r37Show('r37-r64-unmarked',{effects:[r64Normal]});
  ok('R65 撤回一般效果不顯示未能核對或保留說明',r37Ready && await chrome.ev(`(()=>{const n=window.SOS_NAMES,s=document.querySelector('[data-step="'+n.ui.r37StepWithdrawn+'"]'),r=s.querySelector('#fb-changes li');return !!r&&!r.textContent.includes(n.ui.r37Reverted)&&!r.textContent.includes(n.ui.r61KeptTag)&&!s.textContent.includes('未能自動核對')&&!s.textContent.includes(n.t('r61KeptNote',{n:1}))})()`));
  r37Ready=await r37Show('r37-r64-pending',{effects:[{...r64Normal,fixPending:true},{...r64Normal,reverted:true,fixPending:true},{...r64Normal,fixPending:false}]});
  ok('R65 撤回待核對效果不顯示未能核對',r37Ready && await chrome.ev(`(()=>{const n=window.SOS_NAMES,s=document.querySelector('[data-step="'+n.ui.r37StepWithdrawn+'"]');return s.querySelectorAll('#fb-changes li').length===3&&!s.textContent.includes('未能自動核對')})()`));
  r37Ready=await r37Show('r37-r64-type',{status:r37Updated,corrections:[{how:'type'}],effects:[r64Normal,r61Kept]});
  ok('R64 改類型後不顯示還原、保留或未能核對',r37Ready && await chrome.ev(`(()=>{const n=window.SOS_NAMES,s=document.querySelector('[data-step="'+n.ui.fbS4+'"]'),r=[...s.querySelectorAll('#fb-changes li')];return r.length===2&&r.every(x=>!x.textContent.includes(n.ui.r61KeptTag)&&!x.textContent.includes(n.ui.r37Reverted))&&!s.textContent.includes(n.t('r61KeptNote',{n:1}))&&!s.textContent.includes(n.t('r37NotReverted',{n:1}))})()`));
  const r37Qa=['accept','skip','retarget','edit','nike','iphone','later','constructor','月月鮮烘下週試飲','2026-11-21','123','月月鮮烘、試飲'].map((answer,i)=>({ask:'月月鮮烘問題 '+(i+1),answer}));
  r37Ready=await r37Show('r37-answers',{status:{code:'updated',tag:'inStUpdated',steps:['received','confirm'],open:0,total:r37Qa.length,answered:r37Qa.length},qa:r37Qa});
  ok('R39 已知答案代號轉文字，其餘答案原樣',r37Ready && await chrome.ev(`(()=>{const n=window.SOS_NAMES.ui,r=[...document.querySelectorAll('#fb-qa li')],expected=[n.r37AnsAccept,n.r37AnsSkip,n.r37AnsRetarget,n.r39AnsEdit,'nike','iphone','later','constructor','月月鮮烘下週試飲','2026-11-21','123','月月鮮烘、試飲'];return r.length===expected.length&&r.every((x,i)=>x.textContent.includes(expected[i]))&&!document.querySelector('#fb-card').textContent.includes('accept')})()`));
} catch (error) { ok('驗收中斷', false, String(error.stack || error)); }
ok('瀏覽器沒有程式錯誤', !!chrome && !chrome.errors.length, chrome?.errors);
chrome?.close();
server.kill();
fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2));
for (const r of results) console.log((r.pass ? 'PASS ' : 'FAIL ') + r.name + (r.pass ? '' : '\n' + JSON.stringify(r.info ?? null)));
console.log(`${results.filter(r => r.pass).length}/${results.length} passed`);
process.exitCode = results.every(r => r.pass) ? 0 : 1;
