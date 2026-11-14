// 業績頁面：非示範資料的入帳、結餘、匯入撤銷、作廢及手機頁頂驗收。
// 用法：node cdp-money.mjs <chrome> <輸出資料夾> <原型資料夾> <假 adapter> <port>
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { openChrome, sleep } from '../lib/cdp-lib.mjs';
import { freshTestOut } from '../lib/out-guard.mjs';
import { certifyDirect, seedCompany, usePass } from '../lib/testkit.mjs';

const [CHROME, OUT, PROTO, ADAPTER, PORT_ARG] = process.argv.slice(2);
const PORT = Number(PORT_ARG), BASE = 'http://127.0.0.1:' + PORT;
// 測試樣本按本檔位置找（原型資料夾可由 --proto 指到別處）
const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures');
const results = [], ok = (name, pass, info) => results.push({ name, pass: !!pass, info });
// 輸出資料夾先經守門函數準備（只限系統暫存資料夾內、帶標記）
freshTestOut(OUT);
const run = fs.mkdtempSync(path.join(OUT, 'money-')), DATA = path.join(run, 'data');
const write = (file, value) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(value)); };
const get = async p => { const r = await fetch(BASE + p); let j = null; try { j = await r.json(); } catch {} return { code: r.status, j }; };
async function waitFor(fn, ms = 30000) { const until = Date.now() + ms; while (Date.now() < until) { try { const value = await fn(); if (value) return value; } catch {} await sleep(250); } return null; }

fs.mkdirSync(DATA, { recursive: true });
await certifyDirect(DATA, PROTO, ADAPTER);
seedCompany(DATA, PROTO);
const page = JSON.parse(fs.readFileSync(path.join(DATA, 'company', 'page.json'), 'utf8'));
write(path.join(DATA, 'ledger', 'confirmed.json'), { pageId: page.page.id, confirmedAt: '2026-11-11T09:00:00+00:00', values: {}, order: [] });
write(path.join(DATA, 'ledger', 'state.json'), { schemaVersion: 1, intake: { state: 'complete' }, company: { name: '測試公司', initials: '測試', actors: [] }, tasks: [], events: [], inputs: [], milestones: [], interviews: { applied: {} } });
const server = spawn(process.execPath, [path.join(PROTO, 'server.mjs'), '--port', String(PORT)], { cwd: PROTO, env: { ...process.env, SOS_DATA: DATA, SOS_ADAPTER: ADAPTER, SOS_NO_OPEN: '1' }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
// 伺服器輸出只留「出錯／拒收」行作失敗證據
const serverErrors = [];
const keepErrors = chunk => { for (const line of String(chunk).split('\n')) if (/出錯|拒收/.test(line)) serverErrors.push(line.trim().slice(0, 300)); };
server.stdout.on('data', keepErrors); server.stderr.on('data', keepErrors);
let chrome;

try {
  await usePass(BASE);
  chrome = await openChrome(CHROME, path.join(run, 'profile'), PORT + 1);
  const originalGo = chrome.go.bind(chrome);
  chrome.go = async (url, width) => { await originalGo('about:blank', width); return originalGo(url, width); };
  const shotWidth = process.env.CZ_SHOT_DIR && [390, 1440].includes(Number(process.env.CZ_SHOT_W)) ? Number(process.env.CZ_SHOT_W) : undefined;
  async function maybeShot(name, full = true) {
    if (!process.env.CZ_SHOT_DIR) return;
    let timer, cancelled = false;
    try {
      await Promise.race([(async () => {
        await sleep(400);
        for (let i = 0; i < 50 && await chrome.ev(`!!document.querySelector('#toast') && document.querySelector('#toast').checkVisibility()`); i++) await sleep(100);
        if (cancelled) return;
        await chrome.ev(`(()=>{const t=document.querySelector('#toast');if(t && t.checkVisibility()) t.hidden=true})()`);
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

  // 元素存在才按（cdp-lib 的 click 找不到元素會拋錯，令之後各項無法各自報告）
  const tryClick = async selector => { if (!await chrome.ev(`!!document.querySelector(${JSON.stringify(selector)})`)) return false; await chrome.click(selector); return true; };
  const setValue = (selector, value) => chrome.ev(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)return false;e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('input',{bubbles:true}));return true;})()`);
  const toastText = () => chrome.ev(`(()=>{const e=document.querySelector('#toast');return e&&!e.hidden?e.textContent:'';})()`);
  const quickRecord = async () => ((await get('/api/money')).j?.records || []).find(row => row.source === 'quick' && row.payer === '業績測試客戶');
  async function addOnPage() {
    await chrome.go(BASE + '/dashboard/money', shotWidth || 1440);
    await waitFor(() => chrome.ev('!!document.querySelector("#app .mny-page")'));
    // 記下頁面送出的內容，失敗時作證據
    await chrome.ev(`(()=>{if(window.__sent)return true;window.__sent=[];const f=window.fetch;window.fetch=function(u,o){if(o&&o.body&&/\\/api\\/money/.test(String(u)))window.__sent.push(String(o.body).slice(0,400));return f.apply(this,arguments);};return true;})()`);
    await tryClick('#mny-add-open');
    await chrome.type('#mny-amount', '1280.50');
    await chrome.type('#mny-payer', '業績測試客戶');
    await setValue('#mny-date', '2026-11-11');
    await tryClick('#mny-add-submit');
    const toast = await waitFor(toastText, 5000);
    return { record: await waitFor(quickRecord, 10000), toast, sent: await chrome.ev('window.__sent||[]') };
  }

  // 未有任何紀錄（未定主要貨幣）時，第一筆「記一筆」：規劃書第 138、171 行「第一次入帳時設定一種主要貨幣」「幣別（預設主要貨幣）」
  const first = await addOnPage();
  ok('MN-01 未有主要貨幣時，第一筆「記一筆」可以入帳', !!first.record, { toast: first.toast, sent: first.sent, server: serverErrors.slice(-3) });
  if (!first.record) {
    // 第一筆入不到帳時，先以已定主要貨幣的帳本繼續其餘各項（只寫本測試自己的資料夾）
    write(path.join(DATA, 'ledger', 'money.json'), { schema: 1, mainCurrency: 'HKD', records: [], importMaps: [], links: {}, mergedBatches: [], undoneBatches: [], balance: null });
  }
  const added = first.record ? first : await addOnPage();
  ok('MN-02 已有主要貨幣時，頁面「記一筆」可以入帳（只填金額、日期、對方，類別用預設）', !!added.record, { toast: added.toast, sent: added.sent, server: serverErrors.slice(-3) });
  if (!added.record) {
    // 頁面入不到帳時，經端點補上同一筆，令之後的結餘、匯入、撤銷、作廢各項仍可各自核對
    const viaApi = await fetch(BASE + '/api/money', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: BASE }, body: JSON.stringify({ action: 'add', dir: 'in', amount: '1280.50', currency: 'HKD', date: '2026-11-11', payer: '業績測試客戶', counterpartId: '', category: 'sales', what: '', files: [] }) });
    added.record = viaApi.status === 202 ? await waitFor(quickRecord, 10000) : null;
    await chrome.go(BASE + '/dashboard/money', shotWidth || 1440);
  }
  const recorded = added.record ? await waitFor(async () => { const r = await get('/api/money'); return r.j && r.j.cur && r.j.cur.income === 128050 ? r.j : null; }) : null;
  ok('MN-03 入帳後業績頁顯示本月收入', !!recorded && !!await waitFor(() => chrome.ev('(document.querySelector(".mny-kpis")||{}).innerText?.includes("1,280.50")||false'), 10000), { income: recorded?.cur?.income });
  ok('記一筆後頁頂數字更新', !!recorded && await chrome.ev('document.querySelectorAll(".metrics .metric.money").length===3 && document.querySelector(".metrics").innerText.includes("1,280.50")'));
  await chrome.shot(path.join(OUT, 'money-recorded-1440.png'), '#app');

  await tryClick('#mny-balance-open');
  await waitFor(() => chrome.ev('!!document.querySelector("#mny-balance-amount")'), 5000);
  if (await chrome.ev('!!document.querySelector("#mny-balance-amount")')) await chrome.type('#mny-balance-amount', '5000');
  await setValue('#mny-balance-date', '2026-11-11');
  await tryClick('#mny-balance-submit');
  const runway = await waitFor(async () => { const r = (await get('/api/money')).j?.runway; return r && r.state !== 'unset' && r.balanceCents === 500000 ? r : null; }, 10000);
  ok('設定結餘後顯示可撐多久', !!runway && !!await waitFor(() => chrome.ev('document.querySelector(".mny-runway")?.innerText||""')), { runway: runway?.state, toast: await toastText() });

  await tryClick('#mny-import-open');
  await waitFor(() => chrome.ev('!!document.querySelector("#mny-import-file")'), 5000);
  const dom = await chrome.send('DOM.getDocument', { depth: -1 });
  const input = await chrome.send('DOM.querySelector', { nodeId: dom.root.nodeId, selector: '#mny-import-file' });
  if (input.nodeId) await chrome.send('DOM.setFileInputFiles', { nodeId: input.nodeId, files: [path.join(FIXTURES, 'csv', 'bank.csv')] });
  await waitFor(() => chrome.ev('!!document.querySelector("[data-mny-map]")'));
  await tryClick('#mny-import-confirm');
  const imported = await waitFor(async () => { const r = await get('/api/money'); return r.j && (r.j.records || []).some(row => row.source === 'import') ? r.j : null; });
  ok('匯入後數字更新', !!imported, { toast: await toastText(), server: serverErrors.slice(-3) });
  const batch = (imported && imported.batches || []).find(item => item.state === 'confirmed');
  if (batch) { await chrome.go(BASE + '/dashboard/money', shotWidth || 1440); await waitFor(() => chrome.ev(`!!document.querySelector(${JSON.stringify('#mny-import-undo-' + batch.id)})`)); await tryClick('#mny-import-undo-' + batch.id); await waitFor(() => chrome.ev('!!document.querySelector("#mny-undo-confirm")')); await maybeShot('13-f05-money-lifecycle-undo', false); await tryClick('#mny-undo-confirm'); }
  ok('可撤銷這次匯入', !!batch && !!await waitFor(async () => { const r = await get('/api/money'); return r.j && !(r.j.records || []).some(row => row.importBatch === batch.id && row.status === 'confirmed'); }), { batch: batch?.id, toast: await toastText() });

  // C05F05：地基乙未提供 flags／undoPreview，攔截讀取並注入測試資料；寫入拒絕不改帳本。
  await chrome.go(BASE + '/dashboard/money', shotWidth || 1440);
  await waitFor(() => chrome.ev('!!document.querySelector(".mny-table")'));
  await chrome.ev(`(()=>{window.__moneyFetch=window.fetch; window.fetch=async function(u,o){
    const url=String(u); if(url.includes('/api/money/import?id=mock-mixed')) return new Response(JSON.stringify({ok:true,undoPreview:{count:2,months:[{month:'2026-11',incomeCents:200,expenseCents:100}],refundIds:[]}}),{status:200,headers:{'Content-Type':'application/json'}}); if(url.includes('/api/money/import?id=mock-multi')) return new Response(JSON.stringify({ok:true,undoPreview:{count:3,otherCurrencyCount:1,months:[{month:'2026-11',incomeCents:200,expenseCents:0}],refundIds:[]}}),{status:200,headers:{'Content-Type':'application/json'}}); if(url.includes('/api/money/import?id=mock-batch')) return new Response(JSON.stringify({ok:true,undoPreview:{count:2,months:[],refundIds:['r1','r2']}}),{status:200,headers:{'Content-Type':'application/json'}});
    if(url.endsWith('/api/money')&&o&&o.method==='POST'){const body=JSON.parse(o.body); window.__moneyBody=body; if(body.id==='mock-income'||body.id==='mock-revised') return new Response(JSON.stringify({ok:false,error:'invalid',message:'測試拒絕'}),{status:400,headers:{'Content-Type':'application/json'}});}
    const response=await window.__moneyFetch.apply(this,arguments);
    if(url.endsWith('/api/dashboard')){const data=await response.json();data.people.external.push({id:'mock-actor',name:'名單測試名稱'});return new Response(JSON.stringify(data),{status:200,headers:{'Content-Type':'application/json'}});}
    if(url.endsWith('/api/money')&&(!o||!o.method)){const data=await response.json();const base=(data.records||[])[0];if(!base)return new Response(JSON.stringify(data),{status:200});
      const income={...base,id:'mock-income',payer:'測試收入',date:'2026-11-13',confirmedAt:'2026-11-13T09:00:00+01:00',evidence:[],refundOf:'',importBatch:'',refund:false,status:'confirmed'}, refund={...base,id:'mock-refund',payer:'測試退款',date:'2026-11-12',confirmedAt:'2026-11-15T09:00:00Z',evidence:[],refundOf:'',importBatch:'',refund:true,status:'confirmed'}, old={...base,id:'mock-old',payer:'測試舊版',status:'void',voidReason:'測試原因'}, revised={...base,id:'mock-revised',payer:'原對方',date:'2026-11-13',confirmedAt:'2026-11-13T08:30:00Z',evidence:[],refundOf:'',importBatch:'',counterpartId:'mock-actor',replaces:'mock-old',status:'confirmed'};
      data.records=[income,refund,old,revised];data.has=true;data.today='2026-11-13';window.__moneyToday=data.today;data.flags={'mock-income':{canEdit:true,canRefund:true,canVoid:false,refundedCents:100,remainingCents:200},'mock-refund':{canEdit:true,canVoid:true},'mock-old':{superseded:true,canUnvoid:false,unvoidReason:'superseded'},'mock-revised':{canEdit:true,canVoid:true,replaces:'mock-old'}};
      data.batches=[...(data.batches||[]),{id:'mock-batch',state:'confirmed',createdAt:'2026-11-01',summary:{total:2}},{id:'mock-multi',state:'confirmed',createdAt:'2026-11-02',summary:{total:3}},{id:'mock-mixed',state:'confirmed',createdAt:'2026-11-02',summary:{total:2}}];data.openBatches=[{id:'mock-open',createdAt:'2026-11-02',kind:'payment',summary:{total:2,inSum:200}}];return new Response(JSON.stringify(data),{status:200,headers:{'Content-Type':'application/json'}});}
    return response;};return true;})()`);
  await chrome.ev(`window.dispatchEvent(new Event('focus'))`); await sleep(4000); await chrome.ev(`document.querySelector('.mny-chip').click()`);
  const injected = await waitFor(() => chrome.ev('!!document.querySelector("#mny-menu-mock-income")'), 10000);
  // V4：交易日優先，同日按實際寫入時刻；不同時區及較早交易日的較晚寫入均作反例。
  const ordered = `JSON.stringify([...document.querySelectorAll('#mny-records tbody tr.mny-record .c-who')].map(e=>e.textContent.trim()))===JSON.stringify(['原對方','測試收入','測試退款'])`;
  ok('V4 紀錄按交易日期及同日寫入時間由新到舊', !!injected && await chrome.ev(ordered));
  if (injected) await chrome.ev(`([...document.querySelectorAll('#mny-records .mny-chip')].find(e=>e.textContent===window.SOS_NAMES.ui.mnyNoEvidence).click(),true)`);
  ok('V4 篩選後紀錄排序不變', !!injected && await chrome.ev(ordered));
  if (injected) await chrome.ev(`document.querySelector('#mny-records .mny-chip').click()`);
  if (injected) await tryClick('#mny-menu-mock-income');
  ok('R17 處理選單按鈕靠左', !!injected && await chrome.ev(`(()=>{const m=document.querySelector('#mny-menu-mock-income')?.parentElement,bs=m?.querySelectorAll('.mny-actions .btn');return !!m?.open&&!!bs?.length&&[...bs].every(b=>getComputedStyle(b).justifyContent==='flex-start')})()`));
  ok('C05F05 有退款的收入顯示不可按的作廢及原因', !!injected && await chrome.ev(`(()=>{const b=document.querySelector('#mny-void-mock-income');return !!b&&b.disabled&&b.parentElement.innerText.includes('有退款，請先作廢退款');})()`));
  if (injected) { await tryClick('#mny-menu-mock-income'); await tryClick('#mny-menu-mock-refund'); }
  ok('C05F05 退款行依 canEdit 不顯示修改', !!injected && await chrome.ev(`(()=>{const e=document.querySelector('#mny-menu-mock-refund');return !!e&&e.parentElement.open&&!e.parentElement.querySelector('.mny-actions').innerText.includes('修改');})()`));
  if (injected) await chrome.ev(`(()=>{const s=[...document.querySelectorAll('.mny-page section')].find(e=>e.textContent.includes('有一批匯入未確認'));[...s.querySelectorAll('button')].find(b=>b.textContent==='取消這批匯入').click()})()`);
  ok('R17 取消批次標題日期及按鈕間距', !!injected && await chrome.ev(`(()=>{const s=[...document.querySelectorAll('.mny-page section')].find(e=>e.textContent.includes('有一批匯入未確認')),h=s?.querySelector('h3'),bs=s?.querySelector('.mny-actions');return h?.textContent==='取消 11 月 2 日這批未確認的匯入？'&&bs?.children.length===2&&parseFloat(getComputedStyle(bs).columnGap)>0})()`));
  if (injected) await chrome.ev(`(()=>{const s=[...document.querySelectorAll('.mny-page section')].find(e=>e.textContent.includes('有一批匯入未確認'));[...s.querySelectorAll('button')].find(b=>b.textContent==='返回').click()})()`);
  ok('C05F05 未確認批次橫額及已修改紀錄', !!injected && await chrome.ev(`document.querySelector('#app').innerText.includes('有一批匯入未確認')&&document.querySelector('#app').innerText.includes('看修改紀錄')`));
  ok('C05F05 被取代的舊版不在全部內', !!injected && await chrome.ev(`![...document.querySelectorAll('.mny-table tbody > tr')].some(r=>r.children[2]?.textContent.trim()==='測試舊版')`));
  if (injected) await chrome.ev(`(()=>{const e=document.querySelector('#mny-menu-mock-income');const b=[...e.parentElement.querySelectorAll('button')].find(x=>x.textContent==='記退款');if(b)b.click();})()`);
  ok('R2 記退款後選單收起、日期空白且必填', !!injected && await chrome.ev(`(()=>{const m=document.querySelector('#mny-menu-mock-income')?.parentElement,d=document.querySelector('#mny-life-date');return !!m&&!m.open&&!!d&&d.value===''&&d.required&&!d.checkValidity()})()`));
  ok('C05F05 退款預設餘額並限制日期', !!injected && await chrome.ev(`(()=>{const a=document.querySelector('#mny-life-amount'),d=document.querySelector('#mny-life-date');return !!a&&a.value==='2.00'&&!!d&&d.max===window.__moneyToday;})()`));
  await setValue('#mny-life-amount', '0.50');
  await chrome.ev(`(()=>{const e=document.querySelector('#mny-life-amount');e.focus();e.setSelectionRange(1,3);document.querySelector('.mny-chip.on').click()})()`);
  ok('B3b 重畫後保留焦點和游標', await chrome.ev(`(()=>{const e=document.querySelector('#mny-life-amount');return document.activeElement===e&&e.selectionStart===1&&e.selectionEnd===3})()`));
  ok('C05F05 部分退款金額在重畫後不變', !!injected && await chrome.ev(`document.querySelector('#mny-life-amount')?.value === '0.50'`));
  await chrome.ev(`(()=>{const e=document.querySelector('#mny-menu-mock-income');const b=[...e.parentElement.querySelectorAll('button')].find(x=>x.textContent==='修改');if(b)b.click()})()`);
  ok('B3b 更換表格時頁內確認未儲存內容', await chrome.ev(`(()=>{const e=document.querySelector('.mny-form [role=alertdialog]');return !!e&&document.activeElement===e.querySelector('button')&&e.getBoundingClientRect().top<innerHeight&&e.getBoundingClientRect().bottom>0})()`));
  await chrome.ev(`document.querySelector('.mny-form [role=alertdialog] .btn.primary').click()`);
  ok('B3b 繼續填寫保留退款資料', await chrome.ev(`document.querySelector('#mny-life-amount')?.value==='0.50'`));
  await setValue('#mny-life-date', '2026-11-13');
  await tryClick('#mny-life-submit');
  ok('C05F05 拒絕寫入顯示原因並保留退款表格', !!injected && !!await waitFor(async()=> (await toastText()).includes('測試拒絕') && await chrome.ev('!!document.querySelector("#mny-life-amount")'),5000));
  await chrome.ev(`(()=>{document.querySelector('#mny-menu-mock-revised').click();[...document.querySelector('#mny-menu-mock-revised').parentElement.querySelectorAll('button')].find(x=>x.textContent==='修改').click()})()`);
  ok('B3b 切換另一筆時確認放棄', await chrome.ev(`!!document.querySelector('.mny-form [role=alertdialog]')`));
  await chrome.ev(`([...document.querySelectorAll('.mny-form [role=alertdialog] button')].find(x=>x.textContent==='放棄').click(),true)`);
  ok('R2 修改後選單收起', await chrome.ev(`document.querySelector('#mny-menu-mock-revised')?.parentElement.open===false && !!document.querySelector('#mny-life-payer')`));
  ok('B3b 對方提示列出原名單名稱', await chrome.ev(`document.querySelector('.mny-form')?.innerText.includes('改了對方後，這筆不再連到聯絡人中的〈名單測試名稱〉。')`));
  await setValue('#mny-life-payer', '新對方');
  await chrome.ev(`(()=>{const e=document.querySelector('#mny-menu-mock-revised');if(!e.parentElement.open)e.click();document.querySelector('#mny-void-mock-revised').click()})()`);
  ok('B3b 作廢前確認未儲存修改', await chrome.ev(`!!document.querySelector('.mny-form [role=alertdialog]')`));
  await chrome.ev(`document.querySelector('.mny-form [role=alertdialog] .btn.primary').click()`);
  await tryClick('#mny-life-submit');
  ok('B3b 更改對方送出解除原有對應', !!await waitFor(()=>chrome.ev(`window.__moneyBody?.id==='mock-revised'&&window.__moneyBody?.counterpartId===''`),5000));
  await chrome.ev(`([...document.querySelectorAll('.mny-chip')].find(x=>x.textContent==='已作廢').click(),true)`);
  ok('B3b 篩走編輯行後清除表格，舊版提示不重複', await chrome.ev(`!document.querySelector('#mny-life-amount')&&[...document.querySelectorAll('.mny-table tbody > tr')].find(r=>r.children[2]?.textContent.trim()==='測試舊版')?.textContent.split('已被修改後的紀錄取代').length===2&&!document.querySelector('.mny-table tbody')?.textContent.includes('測試原因')`));
  await chrome.ev(`document.querySelector('.mny-chip').click()`);
  await tryClick('#mny-import-undo-mock-multi');
  ok('R17 撤銷匯入標題日期沒有多餘空格', !!await waitFor(()=>chrome.ev(`document.querySelector('#mny-undo-box h3')?.textContent==='撤銷 11 月 2 日的匯入？'`),5000));
  ok('B3b 撤銷預覽分開主要貨幣及其他貨幣筆數', !!await waitFor(()=>chrome.ev(`(()=>{const t=document.querySelector('#mny-undo-box')?.innerText||'';return t.includes('2 筆')&&t.includes('另有 1 筆其他貨幣紀錄也會作廢')})()`),5000));
  ok('R2 只有收入的預覽沒有幣別及支出扣減', await chrome.ev(`(()=>{const t=document.querySelector('#mny-undo-box')?.innerText||'';return !t.includes('幣別')&&t.includes('收入會扣減')&&!t.includes('支出會扣減')})()`));
  await chrome.ev(`([...document.querySelectorAll('#mny-undo-box button')].find(x=>x.textContent==='返回').click(),true)`);
  await tryClick('#mny-import-undo-mock-mixed');
  ok('R2 有支出的預覽顯示支出扣減', !!await waitFor(()=>chrome.ev(`(()=>{const t=document.querySelector('#mny-undo-box')?.innerText||'';return !t.includes('幣別')&&t.includes('收入會扣減')&&t.includes('支出會扣減')})()`),5000));
  await chrome.ev(`([...document.querySelectorAll('#mny-undo-box button')].find(x=>x.textContent==='返回').click(),true)`);
  await tryClick('#mny-import-undo-mock-batch');
  ok('C05F05 預覽有退款時拒絕撤銷', !!injected && !!await waitFor(()=>chrome.ev(`document.querySelector('#app').innerText.includes('這次匯入有 2 筆已記退款')&&!document.querySelector('#mny-undo-confirm')`),5000));
  await chrome.ev('window.fetch=window.__moneyFetch');

  // 390 闊度檢查放在作廢之前：作廢最後一筆有效紀錄後，頁頭正確地轉為「未有紀錄」一格
  await chrome.go(BASE + '/dashboard', 390);
  await waitFor(() => chrome.ev('document.querySelectorAll(".metrics .metric.money").length===3'));
  ok('390 闊度頁頂保留三格業績且沒有橫向捲動', await chrome.ev('document.querySelectorAll(".metrics .metric.money").length===3&&document.documentElement.scrollWidth<=innerWidth'));

  const firstId = added.record?.id;
  // 作廢要填原因（空白原因會被伺服器拒絕）。第五輪 P5 起原因改用頁內輸入欄及「確認」，不再用瀏覽器的輸入框
  if (firstId) {
    await chrome.go(BASE + '/dashboard/money', shotWidth || 1440);
    await waitFor(() => chrome.ev(`!!document.querySelector(${JSON.stringify('#mny-void-' + firstId)})`));
    await tryClick('#mny-menu-' + firstId);
    await tryClick('#mny-void-' + firstId);
    await waitFor(() => chrome.ev(`!!document.querySelector(${JSON.stringify('#mny-void-reason-' + firstId)})`));
    await chrome.ev(`(()=>{const e=document.querySelector(${JSON.stringify('#mny-void-reason-' + firstId)});e.value='測試作廢';e.dispatchEvent(new Event('input',{bubbles:true}));const b=e.closest('.mny-actions').querySelector('.btn.primary');b.click();return true;})()`);
  }
  ok('可作廢一筆紀錄', !!firstId && !!await waitFor(async () => { const r = await get('/api/money'); return r.j && (r.j.records || []).some(row => row.id === firstId && row.status === 'void'); }), { firstId, toast: await toastText() });
  await maybeShot('13-f05-money-lifecycle-voided');

  await chrome.shot(path.join(OUT, 'money-overview-390.png'));
  ok('頁面沒有錯誤', chrome.errors.length === 0, chrome.errors);
  ok('伺服器沒有請求出錯', serverErrors.length === 0, serverErrors.slice(-5));

  // C4、C5（0.43.0 反審）：另開一個全新實例（<port>+2）：沒有 money.json、未有主要貨幣
  const BASE2 = 'http://127.0.0.1:' + (PORT + 2), run2 = fs.mkdtempSync(path.join(OUT, 'money-new-')), DATA2 = path.join(run2, 'data');
  fs.mkdirSync(DATA2, { recursive: true });
  await certifyDirect(DATA2, PROTO, ADAPTER);
  seedCompany(DATA2, PROTO);
  write(path.join(DATA2, 'ledger', 'confirmed.json'), { pageId: page.page.id, confirmedAt: '2026-11-11T09:00:00+00:00', values: {}, order: [] });
  write(path.join(DATA2, 'ledger', 'state.json'), { schemaVersion: 1, intake: { state: 'complete' }, company: { name: '測試公司', initials: '測試', actors: [] }, tasks: [], events: [], inputs: [], milestones: [], interviews: { applied: {} } });
  const server2 = spawn(process.execPath, [path.join(PROTO, 'server.mjs'), '--port', String(PORT + 2)], { cwd: PROTO, env: { ...process.env, SOS_DATA: DATA2, SOS_ADAPTER: ADAPTER, SOS_NO_OPEN: '1' }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  server2.stdout.on('data', keepErrors); server2.stderr.on('data', keepErrors);
  const get2 = async p => { const r = await fetch(BASE2 + p); let j = null; try { j = await r.json(); } catch {} return { code: r.status, j }; };
  try {
    await usePass(BASE2); await usePass(BASE2, chrome);
    const noMoneyFile = !fs.existsSync(path.join(DATA2, 'ledger', 'money.json'));
    await chrome.go(BASE2 + '/dashboard/money', 1440);
    await waitFor(() => chrome.ev('!!document.querySelector("#app .mny-page")'));
    const balanceOpen = await tryClick('#mny-balance-open');
    await waitFor(() => chrome.ev('!!document.querySelector("#mny-balance-amount")'), 5000);
    if (await chrome.ev('!!document.querySelector("#mny-balance-amount")')) await chrome.type('#mny-balance-amount', '5000');
    await setValue('#mny-balance-date', new Date().toLocaleDateString('sv-SE'));
    await tryClick('#mny-balance-submit');
    const opsFile = path.join(DATA2, 'ledger', 'founder-ops.json');
    const balanced = await waitFor(async () => { const r = (await get2('/api/money')).j?.runway; if (r && r.balanceCents === 500000) return 'runway'; try { return /"moneyBalance"/.test(fs.readFileSync(opsFile, 'utf8')) ? 'ops' : null; } catch { return null; } }, 15000);
    ok('C4 沒有 money.json、未有主要貨幣時，頁面直接設定現金結餘成功', noMoneyFile && balanceOpen && !!balanced, { noMoneyFile, balanceOpen, balanced, toast: await toastText(), server: serverErrors.slice(-3) });

    // C5：匯入時選「收款平台」上載 payment.csv，退款那行（第 3 行）是收入方向
    await chrome.go(BASE2 + '/dashboard/money', 1440);
    await waitFor(() => chrome.ev('!!document.querySelector("#app .mny-page")'));
    await tryClick('#mny-import-open');
    await waitFor(() => chrome.ev('!!document.querySelector("#mny-import-file")'), 5000);
    const picked = await chrome.ev(`(()=>{const want='收款平台';const s=[...document.querySelectorAll('select')].find(x=>[...x.options].some(o=>o.textContent.trim()===want));if(s){s.value=[...s.options].find(o=>o.textContent.trim()===want).value;s.dispatchEvent(new Event('change',{bubbles:true}));return 'select:'+s.value;}const e=[...document.querySelectorAll('label,button,[role=radio],input[type=radio]')].find(x=>(x.textContent||'').trim()===want);if(e){e.click();return e.tagName;}return '';})()`);
    await chrome.ev(`(()=>{window.__sent2=[];const f=window.fetch;window.fetch=function(u,o){if(o&&o.body&&/\\/api\\/money/.test(String(u))){try{const b=JSON.parse(String(o.body));window.__sent2.push(JSON.stringify({action:b.action,kind:b.kind,name:b.name}));}catch(e){window.__sent2.push(String(o.body).slice(0,120));}}return f.apply(this,arguments);};return true;})()`);
    const dom2 = await chrome.send('DOM.getDocument', { depth: -1 });
    const input2 = await chrome.send('DOM.querySelector', { nodeId: dom2.root.nodeId, selector: '#mny-import-file' });
    if (input2.nodeId) await chrome.send('DOM.setFileInputFiles', { nodeId: input2.nodeId, files: [path.join(FIXTURES, 'csv', 'payment.csv')] });
    const importsDir = path.join(DATA2, 'ledger', 'money', 'imports');
    const paymentBatch = await waitFor(() => { try { return fs.readdirSync(importsDir).filter(n => n.endsWith('.json')).map(n => JSON.parse(fs.readFileSync(path.join(importsDir, n), 'utf8'))).find(b => b.file?.name === 'payment.csv') || null; } catch { return null; } }, 10000);
    const refundRow = (paymentBatch?.rows || []).find(row => row.line === 3);
    const sent2 = await chrome.ev('window.__sent2||[]');
    ok('C5 匯入選「收款平台」：送出 kind payment，退款那行是收入方向', !!picked && paymentBatch?.kind === 'payment' && refundRow?.draft?.refund === true && refundRow?.draft?.dir === 'in' && sent2.some(body => /"kind":"payment"/.test(body)),
      { picked, kind: paymentBatch?.kind, refund: refundRow?.draft, sent: sent2 });

    // C5：業績報告頁有「把收據交給 Zero」，按下通往首頁「告訴 Zero」入口
    await chrome.go(BASE2 + '/dashboard/money', 1440);
    await waitFor(() => chrome.ev('!!document.querySelector("#app .mny-page")'));
    const giveLabel = '把收據交給 Zero';
    const gave = await chrome.ev(`(()=>{const e=[...document.querySelectorAll('#app a,#app button')].find(x=>x.textContent.trim()===${JSON.stringify(giveLabel)});if(!e)return false;e.setAttribute('data-c5-give','1');return true;})()`);
    if (gave) await chrome.click('[data-c5-give]');
    const landed = gave && await waitFor(() => chrome.ev(`location.pathname==='/'&&!!document.querySelector('#quick-input')&&document.querySelector('#quick-input').innerText.includes('交給 Zero')`), 10000);
    ok('C5 業績報告頁有「把收據交給 Zero」，按下通往「告訴 Zero」入口', gave && landed, { gave, href: await chrome.ev('location.href'), quickInput: await chrome.ev(`(document.querySelector('#quick-input')||{}).innerText?.slice(0,200)||''`) });
    await chrome.shot(path.join(OUT, 'money-c5-tell.png'));
  } finally { server2.kill(); }
} catch (error) {
  ok('業績頁面測試中斷', false, String(error && error.stack || error));
} finally {
  if (chrome) chrome.close();
  server.kill();
}

for (const result of results) console.log((result.pass ? 'PASS ' : 'FAIL ') + result.name + (result.pass ? '' : '\n      ' + String(JSON.stringify(result.info ?? '')).slice(0, 900)));
console.log(`${results.filter(result => result.pass).length}/${results.length} passed`);
process.exitCode = results.every(result => result.pass) ? 0 : 1;
