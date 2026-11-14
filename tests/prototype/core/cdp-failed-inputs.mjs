// C02：模擬首頁資料；瀏覽器測試由主線執行。
// 用法：node cdp-failed-inputs.mjs <chrome> <輸出資料夾> <原型資料夾> <假 adapter> <port>
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { openChrome, sleep } from '../lib/cdp-lib.mjs';
import { freshTestOut } from '../lib/out-guard.mjs';
const [CHROME, OUT, PROTO, , portArg] = process.argv.slice(2);
const port = Number(portArg), base = `http://127.0.0.1:${port}`;
freshTestOut(OUT); fs.mkdirSync(OUT, { recursive: true });
const input = (id, via, title, code = 'done') => ({ id, via, title, source: 'web', receivedAt: '2026-11-13T10:00:00Z', files: [], unreadable: [], effects: [], status: { code, steps: ['received'], open: 0, total: 0, answered: 0 } });
const seven = Array.from({ length: 7 }, (_, i) => input('in-' + (7 - i), 'event', '事件：第 ' + (7 - i) + ' 件', i === 6 ? 'failed' : 'done'));
seven[5].packId = 'ask-about';
const pack = { id: 'ask-about', title: '確認發生了一件事', open: true, total: 1, questions: [{ id: 'q1', ask: '是否確認？', kind: 'choice', options: [{ text: '是' }], value: '是' }] };
let modern = true, requested = [];
const server = http.createServer((req, res) => {
  const u = new URL(req.url, base);
  const json = (v, status = 200) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(v)); };
  if (u.pathname === '/api/status') return json({ company: { ready: true, confirmed: true }, pendingCount: 1, pending: [], runs: [], helpInFlight: [] });
  if (u.pathname === '/api/asks') return json({ company: { ready: true, confirmed: true }, packs: [pack], todo: [{ id: pack.id, kind: 'ask', type: 'question' }], snoozed: [] });
  if (u.pathname === '/api/ask') return json({ pack, answers: {} });
  if (u.pathname === '/api/minutes') return json({ items: [] });
  if (u.pathname === '/api/home') return json(modern ? { inputs: seven.slice(0, 5), inputsFailed: [seven[6]], inputsFailedTotal: 3, inputAbout: { 'ask-about': { inputId: 'in-2', title: '事件：較舊內容', source: 'web' } }, inputLatest: { event: { id: 'in-event-old', receivedAt: '2026-11-01' }, doc: { id: 'in-doc-new', receivedAt: '2026-11-12' } } } : { inputs: [{ ...seven[6], packId: 'ask-about', title: '事件：舊欄內容' }, ...seven.slice(0, 4)] });
  if (u.pathname === '/api/input') { const id = u.searchParams.get('id'); requested.push(id); return json({ input: input(id, 'event', '測試回饋') }); }
  if (u.pathname.startsWith('/api/')) return json({});
  const relative = decodeURIComponent(u.pathname === '/' ? '/ask.html' : u.pathname).replace(/^\/+/, '');
  const root = path.resolve(PROTO), file = path.resolve(root, relative);
  if (!file.startsWith(root + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, bytes) => { if (err) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': file.endsWith('.js') ? 'text/javascript' : file.endsWith('.html') ? 'text/html' : 'application/octet-stream' }); res.end(bytes); });
});
await new Promise(resolve => server.listen(port, '127.0.0.1', resolve));
let chrome;
try {
  chrome = await openChrome(CHROME, path.join(OUT, 'profile'), port + 1);
  const expect = (ok, msg) => { if (!ok) throw new Error(msg); console.log('PASS ' + msg); };
  await chrome.go(base + '/#/');
  expect(await chrome.ev(`!!document.querySelector('[data-failed-input="in-1"]') && document.querySelector('#failed-more').innerText.includes('另有 2 件')`), '第七件失敗輸入及餘數');
  expect(await chrome.ev(`document.querySelector('[data-todo="ask-about"] .row-about').innerText.includes('較舊內容')`), '確認題使用 inputAbout');
  await chrome.go(base + '/#/request/event'); await sleep(500);
  expect(requested.at(-1) === 'in-doc-new', '舊事件網址選事件及文件較新一件');
  modern = false; requested = [];
  await chrome.go(base + '/#/');
  expect(await chrome.ev(`!!document.querySelector('[data-failed-input="in-1"]') && document.querySelector('[data-todo="ask-about"] .row-about').innerText.includes('舊欄內容') && !document.querySelector('#failed-more')`), '缺新欄時由 inputs 找失敗及確認題內容');
  await chrome.go(base + '/#/request/event'); await sleep(500);
  expect(requested.at(-1) === 'in-1', '缺 inputLatest 時沿用 inputs 次序');
  expect(chrome.errors.length === 0, '頁面沒有未處理錯誤：' + JSON.stringify(chrome.errors));
} finally { if (chrome) chrome.close(); await new Promise(resolve => server.close(resolve)); }
