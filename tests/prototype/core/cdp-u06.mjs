// U06 頁面：模擬確認單及事項來源；只供主線執行。
// 用法：node cdp-u06.mjs <chrome> <輸出資料夾> <原型資料夾> <假 adapter> <port>
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { freshTestOut } from '../lib/out-guard.mjs';
import { certifyDirect, usePass } from '../lib/testkit.mjs';

const [chromePath, out, proto, adapter, portArg] = process.argv.slice(2);
if (!chromePath || !out || !proto || !adapter || !/^\d+$/.test(portArg || '')) throw new Error('需要 chrome、out、proto、fake、port');
const port = Number(portArg), debugPort = port + 1;
if (port < 1 || debugPort > 65535) throw new Error('埠號不合法');
async function free(p) {
  const s = net.createServer();
  await new Promise((resolve, reject) => { s.once('error', reject); s.listen(p, '127.0.0.1', resolve); });
  await new Promise((resolve, reject) => s.close(e => e ? reject(e) : resolve()));
}
await free(port); await free(debugPort);
freshTestOut(out); fs.mkdirSync(out, { recursive: true });
const data = path.join(out, 'data');
const { seedDemo } = await import(pathToFileURL(path.join(proto, 'demo-seed.mjs')).href);
seedDemo(data, { reset: true });
await certifyDirect(data, proto, adapter);
const here = path.dirname(fileURLToPath(import.meta.url));
const sample = JSON.parse(fs.readFileSync(path.join(here, '..', 'fixtures', 'changelist', 'sample-pack.json'), 'utf8'));
const question = { ...sample.questions[0], id:'u06-row', ask:'客戶是否願意試用', mustDecide:true,
  row:{ op:'update', kind:'assumption', target:'u06-assumption', field:'grade', from:'guess', to:'said' } };
const pack = { ...sample, id:'u06-sheet', questions:[question], sheet:{ ...sample.sheet, actorIds:[], parent:'ops', basisDate:'2026-11-13', basisAssumed:false } };
const voices = [
  { actorId:'u06-actor-a', actorName:'甲店', grade:'said', basisDate:'2026-11-10', against:false },
  { actorId:'u06-actor-b', actorName:'乙店', grade:'did', basisDate:'2026-11-11', against:true }
];
const base = `http://127.0.0.1:${port}/`, pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const results = [], errors = [];
const check = (name, pass) => { results.push({ name, pass:!!pass }); console.log((pass ? 'PASS ' : 'FAIL ') + name); };
let server, browser, socket, send, scriptId;
try {
  server = spawn(process.execPath, [path.join(proto, 'server.mjs'), '--port', String(port)], { cwd:proto, env:{ ...process.env, SOS_DATA:data, SOS_ADAPTER:adapter }, stdio:'ignore' });
  await usePass(base);
  browser = spawn(chromePath, ['--headless=new', '--disable-gpu', '--no-first-run', `--remote-debugging-port=${debugPort}`, `--user-data-dir=${path.join(out, 'profile')}`, 'about:blank'], { stdio:'ignore' });
  let pages;
  for (let i=0; i<80; i++) { try { pages = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json(); if (pages.length) break; } catch {} await pause(250); }
  const page = (pages || []).find(x => x.type === 'page'); if (!page) throw new Error('Chrome 未就緒');
  socket = new WebSocket(page.webSocketDebuggerUrl); await new Promise((resolve,reject) => { socket.onopen=resolve; socket.onerror=reject; });
  let seq=0; const pending=new Map();
  socket.onmessage = event => { const m=JSON.parse(event.data); if (m.id && pending.has(m.id)) { const p=pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); } if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text); };
  send = (method, params={}) => new Promise((resolve,reject) => { const id=++seq; pending.set(id,{resolve,reject}); socket.send(JSON.stringify({id,method,params})); });
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width:1440, height:900, deviceScaleFactor:1, mobile:false });
  await usePass(base, { send });
  const ev = async expression => { const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true}); if (r.exceptionDetails) throw new Error(r.exceptionDetails.text); return r.result.value; };
  async function go(url, mode, selector) {
    if (scriptId) await send('Page.removeScriptToEvaluateOnNewDocument', { identifier:scriptId });
    const source = `(() => {
      const original=window.fetch, mode=${JSON.stringify(mode)}, pack=${JSON.stringify(pack)}, voices=${JSON.stringify(voices)};
      window.fetch=async function(input, options) {
        const url=new URL(typeof input==='string' ? input : input.url, location.href);
        if (url.pathname==='/api/ask') return new Response(JSON.stringify({ok:true,pack,answers:{},hash:'u06-fixture',dateGate:false,
          refs:{actors:{'u06-actor-a':{name:'甲店'},'u06-actor-b':{name:'乙店'}},milestones:{},sheets:{},items:{'u06-assumption':{kind:'assumption',title:'客戶是否願意試用',...(mode==='voices' ? {voices} : mode==='empty-voices' ? {voices:[]} : {})}}},
          choices:{actors:[],milestones:[],items:[]}}),{headers:{'Content-Type':'application/json'}});
        if (url.pathname==='/api/input') return new Response(JSON.stringify({ok:true,input:{title:'試用紀錄',said:'完整原文',files:[]}}),{headers:{'Content-Type':'application/json'}});
        const response=await original.apply(this,arguments);
        if (url.pathname!=='/api/dashboard' || !response.ok) return response;
        const j=await response.clone().json();
        j.assumptions={list:[{id:'u06-assumption',text:'客戶願意試用',grade:'said',status:'open'},{id:'u06-empty',text:'客戶需要協助',grade:'guess',status:'open'}],guess:1,acted:0};
        j.items=[{id:'u06-assumption',kind:'assumption',sources:[{id:'source-a'},{id:'source-b'}]},{id:'u06-empty',kind:'assumption',sources:[]}];
        return new Response(JSON.stringify(j),{status:response.status,headers:response.headers});
      };
    })();`;
    scriptId=(await send('Page.addScriptToEvaluateOnNewDocument',{source})).identifier;
    await send('Page.navigate',{url:'about:blank'});
    await send('Page.navigate',{url:base+url});
    for (let i=0;i<80;i++) { if (await ev(`!!document.querySelector(${JSON.stringify(selector)})`)) return; await pause(200); }
    throw new Error('頁面未載入：'+selector);
  }
  async function shot(name) { const r=await send('Page.captureScreenshot',{format:'png'}); fs.writeFileSync(path.join(out,name),Buffer.from(r.data,'base64')); }
  await go('#/ask/u06-sheet','voices','#q-u06-row [data-u06-voices]');
  check('兩位對象的正反說法、五級名稱及完整日期', await ev(`(()=>{const e=document.querySelector('#q-u06-row [data-u06-voices]'), lines=[...e.querySelectorAll('div')].map(x=>x.textContent); return lines.length===2 && lines[0].includes('甲店') && lines[0].includes(window.SOS_NAMES.evName('said')) && lines[0].includes('2026 年 11 月 10 日') && !lines[0].includes('反面紀錄') && lines[1].includes('乙店') && lines[1].includes(window.SOS_NAMES.evName('did')) && lines[1].includes('2026 年 11 月 11 日') && lines[1].includes('反面紀錄')})()`));
  check('說法區沒有英文代碼或編號', await ev(`!/(u06-|said|did|actor|assumption)/i.test(document.querySelector('#q-u06-row [data-u06-voices]').textContent)`));
  await shot('u06-voices.png');
  await go('#/ask/u06-sheet','no-voices','#q-u06-row');
  check('沒有 voices 時不顯示說法區', await ev(`!document.querySelector('#q-u06-row [data-u06-voices]')`));
  await go('#/ask/u06-sheet','empty-voices','#q-u06-row');
  check('voices 空清單時不顯示說法區', await ev(`!document.querySelector('#q-u06-row [data-u06-voices]')`));
  await go('dashboard/brain','dashboard','#f02-assumptions [data-u06-sources]');
  check('事項有兩份紀錄', await ev(`document.querySelector('[data-f02-assumption="u06-assumption"] [data-u06-sources]')?.textContent==='來自 2 份紀錄'`));
  check('來源空清單顯示此前沒有紀錄', await ev(`document.querySelector('[data-f02-assumption="u06-empty"] [data-u06-sources]')?.textContent==='此前的改動未有紀錄'`));
  check('來源文字沒有英文代碼或編號', await ev(`![...document.querySelectorAll('[data-u06-sources]')].some(e=>/(u06-|source-|assumption|todo)/i.test(e.textContent))`));
  await ev(`document.querySelector('#f02-assumptions').scrollIntoView()`); await shot('u06-sources.png');
} catch (error) { check('測試啟動及執行', false); console.log(String(error.stack || error)); }
finally {
  check('沒有未處理的頁面錯誤', errors.length===0);
  if (errors.length) console.log(JSON.stringify(errors));
  try { if (send) await send('Browser.close'); } catch {}
  if (socket) socket.close(); if (browser) browser.kill(); if (server) server.kill();
  fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(results,null,2));
  console.log(`PASS ${results.filter(r=>r.pass).length} / ${results.length}`);
  process.exitCode=results.every(r=>r.pass) ? 0 : 1;
}
