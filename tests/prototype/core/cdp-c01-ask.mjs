// C01c：模擬回應；由主線執行瀏覽器測試。
// 用法：node cdp-c01-ask.mjs <chrome> <輸出資料夾> <原型資料夾> <假 adapter> <port>
// 優先使用傳入的 port；未傳入時在 9800–9899 搜尋空埠。
import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { openChrome, sleep } from '../lib/cdp-lib.mjs';
import { freshTestOut } from '../lib/out-guard.mjs';
const [CHROME, OUT, PROTO, , PORT] = process.argv.slice(2);
const N = createRequire(import.meta.url)(path.join(PROTO, 'names.js'));
freshTestOut(OUT); fs.mkdirSync(OUT, { recursive: true });
const free = port => new Promise(resolve => { const s = net.createServer(); s.once('error', () => resolve(false)); s.listen({ port, host: '127.0.0.1', exclusive: true }, () => s.close(() => resolve(true))); });
let port = PORT === undefined ? 0 : Number(PORT);
if (PORT !== undefined && (!Number.isInteger(port) || port < 1 || port > 65534)) throw new Error('測試埠無效');
if (PORT === undefined) for (let p = 9800; p < 9899; p += 2) if (await free(p) && await free(p + 1)) { port = p; break; }
if (!port) throw new Error('沒有可用測試埠');
const base = `http://127.0.0.1:${port}`;
let journey = false, sent = null;
const state = { v: 2, state: 'choose', step: 'goal', goal: 'open', model: { pick: 0, goal: { suggest: 'open' }, options: [{ name: '測試模式', firstTest: { text: '詢問三位客戶' } }] }, test: { text: '', watch: '回應', counts: '三位' } };
const server = http.createServer((req, res) => {
  const u = new URL(req.url, base);
  const json = value => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(value)); };
  if (u.pathname === '/api/status') return json({ company: { ready: !journey, confirmed: !journey, actors: [] }, cert: { label: 'Codex' }, pendingCount: 0, pending: [], runs: [], helpInFlight: [] });
  if (u.pathname === '/api/asks') return json({ company: { ready: true, confirmed: true, actors: [] }, packs: [], todo: [], snoozed: [] });
  if (u.pathname === '/api/home') return json({ nextAction: { text: '聯絡客戶' }, inputs: [], inputsFailed: [] });
  if (u.pathname === '/api/minutes') return json({ items: [] });
  if (u.pathname === '/api/input') return json({ input: { id: u.searchParams.get('id'), via: 'event', title: '測試回饋', receivedAt: '2026-11-13T10:00:00Z', files: [], unreadable: [], effects: [], status: { code: 'failed', steps: ['received', 'read'], runId: 'run-1', open: 0, total: 0, answered: 0 } } });
  if (u.pathname === '/api/intake' && req.method === 'GET') return json({ ideate: state, questions: [] });
  if (u.pathname === '/api/intake' && req.method === 'POST') { let data = ''; req.on('data', c => data += c); req.on('end', () => { sent = JSON.parse(data); json({ ok: true, id: 'test' }); }); return; }
  if (u.pathname.startsWith('/api/')) return json({ ok: true });
  if (u.pathname === '/dashboard/inputs') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('<!doctype html><title>測試返回位置</title>'); }
  const relative = decodeURIComponent(u.pathname === '/' ? '/ask.html' : u.pathname).replace(/^\/+/, '');
  const root = path.resolve(PROTO), file = path.resolve(root, relative);
  if (!file.startsWith(root + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, bytes) => { if (err) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': file.endsWith('.js') ? 'text/javascript' : file.endsWith('.html') ? 'text/html' : 'application/octet-stream' }); res.end(bytes); });
});
await new Promise((resolve, reject) => { server.once('error', reject); server.listen({ port, host: '127.0.0.1', exclusive: true }, resolve); });
let chrome;
try {
  if (!await free(port + 1)) throw new Error('瀏覽器埠已被佔用，停止測試');
  chrome = await openChrome(CHROME, path.join(OUT, 'profile'), port + 1);
  const ev = chrome.ev;
  const expect = (value, msg) => { if (!value) throw new Error(msg); console.log('PASS ' + msg); };
  await chrome.go(base + '/#/');
  await ev(`(()=>{const t=document.querySelector('#quick-text');t.value='月月鮮烘：下週試飲名單草稿';t.dispatchEvent(new Event('input',{bubbles:true}));const dt=new DataTransfer();dt.items.add(new File(['abc'],'tasting.txt',{type:'text/plain'}));const f=document.querySelector('#quick-files');f.files=dt.files;f.dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('#quick-order').click();return true})()`);
  await chrome.click('#next-done');
  expect(await ev(`document.querySelector('#quick-text').value === '月月鮮烘：下週試飲名單草稿' && document.querySelector('#tell-file-list').textContent.includes('tasting.txt') && document.querySelector('#quick-order').getAttribute('aria-pressed') === 'true'`), '已完成保留草稿、附件和類型');
  expect(await ev(`document.querySelector('#quick-note').textContent === ${JSON.stringify(N.t('r33DoneKept', { t: '聯絡客戶' }))} && !document.body.textContent.includes(${JSON.stringify(N.t('nextDoneHint', { t: '聯絡客戶' }))})`), '草稿衝突顯示保留提示，不顯示補結果提示');
  await chrome.click('#quick-cancel');
  await chrome.click('#next-done');
  expect(await ev(`document.querySelector('#quick-text').value === '聯絡客戶' && document.querySelector('#quick-note').textContent.includes('請補一句結果') && document.activeElement.id === 'quick-text'`), '已完成顯示補結果提示、預填及聚焦');
  await chrome.click('#next-done');
  expect(await ev(`document.querySelector('#quick-text').value === '聯絡客戶' && document.querySelector('#quick-note').textContent.includes('請補一句結果') && !document.querySelector('#quick-note').textContent.includes(${JSON.stringify(N.t('r33DoneKept', { t: '聯絡客戶' }))})`), '重按已完成保留正常預填提示');
  await ev(`sessionStorage.setItem('crewzero-feedback-return', JSON.stringify({href:'/dashboard/inputs',id:'in-1'}))`);
  await chrome.go(base + '/#/feedback/in-1');
  expect(await ev(`document.querySelector('#fb-back').getAttribute('href') === '/dashboard/inputs' && document.querySelector('#fb-back').textContent === ${JSON.stringify(N.t('fbBackTo', { p: N.dash.inputs }))}`), '相同回饋的來源回到真實進展');
  expect(await ev(`!!document.querySelector('#fb-card a[data-fail-setup][href="/#/setup"]')`), '失敗原因缺失時有系統設定連結');
  await chrome.click('#fb-back');
  expect(await ev(`location.pathname === '/dashboard/inputs'`), '按返回實際到達來源頁');
  await chrome.go(base + '/#/feedback/in-2');
  expect(await ev(`document.querySelector('#fb-back').getAttribute('href') === '#/'`), '不同回饋不沿用舊來源');
  await ev(`sessionStorage.removeItem('crewzero-feedback-return')`);
  await chrome.go(base + '/#/feedback/in-1');
  expect(await ev(`document.querySelector('#fb-back').getAttribute('href') === '#/' && document.querySelector('#fb-back').textContent === ${JSON.stringify(N.ui.fbBack)}`), '沒有來源返回待決事項');
  await chrome.click('#fb-back');
  expect(await ev(`location.hash === '#/' && !!document.querySelector('#next-action')`), '沒有來源時按返回到待決事項');
  await ev(`(()=>{document.querySelector('#quick-cancel').click();const t=document.querySelector('#quick-text');t.value='月月鮮烘：下週試飲名單草稿';t.dispatchEvent(new Event('input',{bubbles:true}));const dt=new DataTransfer();dt.items.add(new File(['abc'],'tasting.txt',{type:'text/plain'}));const f=document.querySelector('#quick-files');f.files=dt.files;f.dispatchEvent(new Event('change',{bubbles:true}));location.hash='#/request/order';return true})()`);
  for (let i = 0; i < 50 && !await ev(`location.hash === '#/' && !!document.querySelector('#next-action')`); i++) await sleep(100);
  expect(await ev(`location.hash === '#/' && document.querySelector('#quick-text').value === '月月鮮烘：下週試飲名單草稿' && document.querySelector('#tell-file-list').textContent.includes('tasting.txt') && document.querySelector('#quick-order').getAttribute('aria-pressed') === 'true'`), '舊網址無最近一件時保留草稿及附件並選類型');
  await ev(`(()=>{document.querySelector('#quick-cancel').click(); const t=document.querySelector('#quick-text');t.value='原有草稿';t.dispatchEvent(new Event('input',{bubbles:true}));const dt=new DataTransfer();dt.items.add(new File(['abc'],'draft.txt',{type:'text/plain'}));const f=document.querySelector('#quick-files');f.files=dt.files;f.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);
  expect(await ev(`window.SOS_DESK.openGive('order') && document.querySelector('#quick-text').value === '原有草稿' && document.querySelector('#tell-file-list').textContent.includes('draft.txt') && document.querySelector('#quick-order').getAttribute('aria-pressed') === 'true'`), '切換想改計劃保留文字和附件');
  await chrome.click('#quick-send');
  for (let i = 0; i < 50 && !sent; i++) await sleep(100);
  expect(sent && sent.type === 'order' && sent.text === '原有草稿' && sent.files?.some(f => f.name === 'draft.txt' && f.data === 'YWJj'), '送出的模擬資料仍包含附件');
  journey = true;
  await chrome.go(base + '/#/intake');
  await chrome.click('#jr-test-adopt');
  expect(await ev(`(()=>{const b=document.querySelector('#jr-test-adopt');return b.disabled && b.getAttribute('aria-pressed')==='true' && b.textContent===${JSON.stringify(N.ui.jrTestAdopted)} && document.querySelector('.jr-panel textarea').parentElement.hidden})()`), '採用後顯示已採用並收起修改');
  await ev(`[...document.querySelectorAll('.jr-panel button')].find(b=>b.textContent===${JSON.stringify(N.ui.jrEditTest)}).click()`);
  expect(await ev(`!document.querySelector('#jr-test-adopt').disabled && document.querySelector('#jr-test-adopt').getAttribute('aria-pressed') === 'false' && !document.querySelector('.jr-panel textarea').parentElement.hidden`), '我想改後恢復可採用');
  expect(chrome.errors.length === 0, '頁面沒有未處理錯誤：' + JSON.stringify(chrome.errors));
} finally { if (chrome) chrome.close(); await new Promise(resolve => server.close(resolve)); }
