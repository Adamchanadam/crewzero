// V5：模擬伺服器回應；瀏覽器測試交主線執行。
// 用法：node cdp-auto-handled.mjs <chrome> <輸出資料夾> <原型資料夾> <假 adapter（不使用）> <port>
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { freshTestOut } from '../lib/out-guard.mjs';
import { openChrome, sleep } from '../lib/cdp-lib.mjs';

const [CHROME, OUT, PROTO, , portArg] = process.argv.slice(2);
const port = Number(portArg), base = `http://127.0.0.1:${port}`;
freshTestOut(OUT); fs.mkdirSync(OUT, { recursive: true });
const items = [
  { inputId: 'in-one', packId: 'pack-one', title: '工房送貨紀錄', at: '2026-11-12T23:30:00.000Z' },
  { inputId: 'in-two', packId: 'pack-two', title: '試飲回覆', at: '2026-11-11T09:00:00Z' }
];
const todo = [
  { id:'q-quote', kind:'ask', type:'decision', text:'工房丙的報價是否已收到？' },
  { id:'q-packaging', kind:'ask', type:'decision', text:'試飲裝包材是否需要更換？' },
  { id:'q-price', kind:'ask', type:'decision', text:'首月訂閱價格是否已確認？' }
];
const packs = todo.map(t => ({ id:t.id, title:t.text, open:1, total:1, counted:true, requiredLeft:1, optionalIds:[] }));
let mode = 'two';
const server = http.createServer((req, res) => {
  const url = new URL(req.url, base);
  const json = value => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(value)); };
  if (url.pathname === '/api/status') return json({ company: { ready: true, confirmed: true }, pendingCount: 3, runs: [], pending: [], helpInFlight: [], cert: true });
  if (url.pathname === '/api/asks') return json({ company: { ready: true, confirmed: true }, packs, todo, snoozed: [], ...(mode === 'missing' ? {} : { autoHandled: mode === 'empty' ? [] : items }) });
  if (url.pathname === '/api/ask') { const item = todo.find(t => t.id === url.searchParams.get('id')); return json({ pack: item && { id:item.id, title:item.text, questions:[{ id:'q1', ask:item.text, kind:'choice', effect:'now', value:'已確認', options:[{text:'已確認'},{text:'尚待確認'}] }] }, answers:{}, hash:'sample-hash' }); }
  if (url.pathname === '/api/home') return json({ inputs: [], nextAction: { text: '約工房簽約' } });
  if (url.pathname === '/api/minutes') return json({ items: [] });
  if (url.pathname === '/api/practice') return json({ actions: [] });
  if (url.pathname.startsWith('/api/')) return json({});
  const root = path.resolve(PROTO), relative = decodeURIComponent(url.pathname === '/' ? '/ask.html' : url.pathname).replace(/^\/+/, ''), file = path.resolve(root, relative);
  if (!file.startsWith(root + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => { if (err) { res.writeHead(404); return res.end(); } if (file.endsWith('ask.html')) { const html = data.toString('utf8'), anchor = '  route();\r\n})();'; if (html.split(anchor).length !== 2) { res.writeHead(500); return res.end(); } data = html.replace(anchor, '  window.__v6TestFmtDay = fmtDay; window.__v6TestIsoDay = isoDay;\r\n' + anchor); } res.writeHead(200, { 'Content-Type': file.endsWith('.js') ? 'text/javascript' : file.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); res.end(data); });
});
await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve); });
let chrome; const results = [];
const check = (name, pass, detail = '') => results.push({ name, pass: !!pass, detail });
try {
  chrome = await openChrome(CHROME, path.join(OUT, 'profile'), port + 1);
  const ev = expression => chrome.ev(expression);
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
        const size = await ev('({width:innerWidth,height:document.documentElement.scrollHeight})');
        if (cancelled) return;
        const opts = { format:'png', ...(full ? {captureBeyondViewport:true, clip:{x:0,y:0,width:size.width,height:size.height,scale:1}} : {}) };
        const image = await chrome.send('Page.captureScreenshot', opts);
        if (cancelled) return;
        fs.mkdirSync(process.env.CZ_SHOT_DIR, {recursive:true});
        fs.writeFileSync(path.join(process.env.CZ_SHOT_DIR, name+'-'+size.width+'.png'), Buffer.from(image.data,'base64'));
      })(), new Promise((_, reject) => { timer=setTimeout(() => reject(new Error('timeout')), 20000); })]);
    } catch { cancelled = true; console.log('SHOT FAILED '+name); } finally { clearTimeout(timer); }
  }
  async function go() {
    await chrome.go('about:blank', shotWidth || 390);
    await chrome.go(base + '/ask.html#/', shotWidth || 390);
    for (let i = 0; i < 80; i++) { if (await ev("!!document.querySelector('#next-action')")) return; await sleep(100); }
    throw new Error('待決事項頁未載入');
  }
  await go();
  check('兩項顯示數量，位於下一個對外動作之下，待決數字保持伺服器數字', await ev(`(()=>{const a=document.querySelector('#v5-auto');return a && a.previousElementSibling.id==='next-action' && a.textContent.includes('Zero 已自動處理 2 件') && document.querySelector('.u04-number').textContent==='3' && a.querySelector('button').textContent==='查看' && a.querySelector('button').getAttribute('aria-expanded')==='false' && a.querySelector('ul').hidden})()`));
  check('待決清單與數字一致並列出三項示範事項', await ev(`document.querySelectorAll('#next-list [data-todo]').length===3 && [...document.querySelectorAll('#next-list [data-todo]')].every(e=>e.textContent.trim()) && document.querySelector('.u04-number').textContent==='3'`));
  await maybeShot('06-u04-pending-main-auto');
  await chrome.click('#v5-auto button');
  check('展開後兩個標題、完整日期及回饋卡連結正確', await ev(`(()=>{const a=[...document.querySelectorAll('#v5-auto-list a')],l=document.querySelector('#v5-auto-list');return !l.hidden && a.length===2 && a[0].textContent==='工房送貨紀錄' && a[0].getAttribute('href')==='#/feedback/in-one' && a[1].textContent==='試飲回覆' && a[1].getAttribute('href')==='#/feedback/in-two' && l.textContent.includes(window.__v6TestFmtDay(window.__v6TestIsoDay(new Date('2026-11-12T23:30:00.000Z')), true)) && l.textContent.includes(window.__v6TestFmtDay(window.__v6TestIsoDay(new Date('2026-11-11T09:00:00Z')), true)) && document.querySelector('#v5-auto button').getAttribute('aria-expanded')==='true'})()`));
  check('UTC 接近午夜的日期符合本機時間', await ev(`(()=>{const d=new Date('2026-11-12T23:30:00.000Z'), expected=window.__v6TestFmtDay(window.__v6TestIsoDay(d), true);return document.querySelector('#v5-auto-list li').textContent.includes(expected)})()`));
  check('390 闊按鈕四捨五入不低於 44px，頁面沒有橫向捲動', await ev(`Math.round(document.querySelector('#v5-auto button').getBoundingClientRect().height)>=44 && document.documentElement.scrollWidth<=document.documentElement.clientWidth`));
  await chrome.click('#v5-auto button');
  check('再按收起', await ev(`document.querySelector('#v5-auto-list').hidden && document.querySelector('#v5-auto button').textContent==='查看' && document.querySelector('#v5-auto button').getAttribute('aria-expanded')==='false'`));
  await chrome.send('Emulation.setTimezoneOverride', { timezoneId: 'Europe/London' });
  items[0].at = '2026-07-12T23:30:00.000Z'; await go(); await chrome.click('#v5-auto button');
  check('英國夏令時跨午夜按本機日期顯示', await ev(`(()=>{const d=new Date('2026-07-12T23:30:00.000Z'), expected=window.__v6TestFmtDay(window.__v6TestIsoDay(d), true);return d.getDate()===13 && document.querySelector('#v5-auto-list li').textContent.includes(expected)})()`));
  await chrome.send('Emulation.setTimezoneOverride', { timezoneId: '' });
  mode = 'missing'; await go(); check('沒有 autoHandled 欄位時不顯示', await ev(`!document.querySelector('#v5-auto') && document.querySelector('.u04-number').textContent==='3'`));
  mode = 'empty'; await go(); check('空陣列時不顯示', await ev(`!document.querySelector('#v5-auto') && document.querySelector('.u04-number').textContent==='3'`));
  check('頁面沒有未處理錯誤', chrome.errors.length === 0, chrome.errors);
} catch (e) { check('測試中斷', false, String(e && e.stack || e)); }
finally { if (chrome) chrome.close(); await new Promise(resolve => server.close(resolve)); }
for (const r of results) console.log((r.pass ? 'PASS ' : 'FAIL ') + r.name + (r.pass ? '' : ' ' + JSON.stringify(r.detail)));
console.log(`${results.filter(r => r.pass).length}/${results.length} passed`);
if (results.some(r => !r.pass)) process.exitCode = 1;
