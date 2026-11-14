// F03 畫面模擬測試；供主線執行。用法：node cdp-f03.mjs <chrome> <輸出資料夾> <原型資料夾> <假 adapter> <port>
import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { freshTestOut } from '../lib/out-guard.mjs';

const [chrome, out, proto, , portArg] = process.argv.slice(2);
const port = Number(portArg), debug = port + 1;
if (!chrome || !out || !proto || !/^\d+$/.test(portArg || '') || debug > 65535) throw new Error('需要 chrome、out、proto、fake、port');
async function free(p) { const s=net.createServer(); await new Promise((yes,no)=>{s.once('error',no);s.listen(p,'127.0.0.1',yes);}); await new Promise((yes,no)=>s.close(e=>e?no(e):yes())); }
await free(port); await free(debug);
freshTestOut(out); fs.mkdirSync(out,{recursive:true});
const here=path.dirname(fileURLToPath(import.meta.url));
const pack=JSON.parse(fs.readFileSync(path.join(here,'..','fixtures','changelist','sample-pack.json'),'utf8'));
pack.sheet.inputId='in-f03';
const answers=Object.fromEntries(pack.questions.map(q=>[q.id,{value:'accept'}]));
const refs={actors:{'pr-a1':{name:'綠野咖啡店'}},milestones:{m2:{name:'訂戶試訂'}}};
const input={id:'in-f03',title:'測試輸入',said:'工房丙已提供試飲裝報價，請跟進包材及加供安排。綠野咖啡店希望先試飲，再確認訂購數量。',via:'event',source:'web',receivedAt:'2026-11-13T10:00:00',date:'2026-11-12',files:[],qa:[],effects:[],unreadable:[],linkErrors:[],status:{code:'updated',steps:['received'],open:0,total:0}};
const restoreOp={op:'setNext',target:'nextAction',value:{text:'致電工房丙確認加供報價'}};
const affected=[{kind:'nextAction',title:'下一個動作',why:'changed',before:'致電工房丙確認加供報價',wrote:'致電工房丙確認試飲裝報價',now:'致電工房丙確認包材報價',restoreOp}];
affected.push(
  {kind:'assumption',id:'voice-kept',title:'對方的說法',why:'manual',detailKey:'f03VoiceKept',detail:'不應顯示的舊說明'},
  {kind:'actor',id:'alias-kept',title:'月月鮮烘對象',why:'manual',detail:'',detailKey:'f03AliasKept',detailVars:{alias:'林小姐',actor:'林美玲'}},
  {kind:'term',id:'r32-term-kept',title:'月月鮮烘掛耳包',why:'manual',detail:'',detailKey:'f03TermKept',detailVars:{title:'月月鮮烘掛耳包'}},
  {kind:'term',id:'r32-term-alias-kept',title:'掛耳咖啡包',why:'manual',detail:'',detailKey:'f03AliasKept',detailVars:{alias:'掛耳咖啡包',actor:'月月鮮烘掛耳包'}},
  {kind:'actor',id:'alias-missing',title:'月月鮮烘未完整的別名',why:'manual',detail:'',detailKey:'f03AliasKept'},
  {kind:'task',id:'newer-closed',title:'月月鮮烘首月訂閱價',why:'manual',detail:'',detailKey:'f03NewerClosed',detailVars:{title:'月月鮮烘首月訂閱價'}},
  {kind:'task',id:'legacy-detail',title:'試飲裝包材',detail:'比較包材供應商的報價'},
  {kind:'task',id:'missing-detail',title:'首月訂閱價格',detailKey:'missingR12Detail',detail:'確認首月優惠價格'},
  {kind:'task',id:'non-string-detail',title:'試飲活動安排',detailKey:'toString',detail:'確認週末試飲場地'}
);
const restored=[{kind:'task',id:'r1',title:'確認工房加供報價',action:'restore'},{kind:'task',id:'c1',title:'安排試飲裝寄送',action:'cancel'},{kind:'money',id:'v1',title:'包材訂金',action:'void'}];
let posts=[], mode='queued', completed=false, resultSource='run', resultRestored=restored;
let typeBlocked=false, r37bWithdrawn=false, inputRequests=0;
const r37bInput={...input,title:'月月鮮烘試飲安排',said:'月月鮮烘下週安排試飲。',status:{code:'withdrawn',tag:'inStWithdrawn',button:'feedback',steps:['received','read','withdrawn'],open:0,total:0}};
let r59Scenario='', r59CompletedReads=0, r62Scenario=false;
const r62Affected=[{kind:'nextAction',title:'月月鮮烘試飲安排',why:'changed',before:'月月鮮烘原安排',wrote:'月月鮮烘試飲',now:'月月鮮烘新安排',restoreOp:{op:'setNext',target:'nextAction',value:{text:'月月鮮烘原安排'}}}];
const r59Initial={...structuredClone(input),title:'月月鮮烘試飲（11 月 14 日）',date:'2026-11-14',status:{code:'updated',tag:'inStUpdated',steps:['received','read','confirm','changed'],open:0,total:1},qa:[{ask:'月月鮮烘安排試飲',answer:'accept'}],effects:[{text:'月月鮮烘試飲安排',targetKind:'task'}]};
const r59Date={...structuredClone(r59Initial),title:'月月鮮烘試飲（11 月 9 日）',date:'2026-11-09',status:{...r59Initial.status,code:'noeffect',tag:'inStNoEffect',steps:['received','read','confirm','why']}};
const r62Initial={...structuredClone(r59Initial),said:'月月鮮烘下週安排試飲。'};
const r62Date={...structuredClone(r59Date),said:r62Initial.said};
const r59Type={...structuredClone(r59Initial),effects:[{text:'月月鮮烘試飲安排',targetKind:'task',reverted:true}]};
const r59Working={...structuredClone(r59Initial),status:{code:'working',tag:'inStWorking',steps:['received','read'],open:0,total:0}};
const r59Withdrawn={...structuredClone(r59Initial),status:{code:'withdrawn',tag:'inStWithdrawn',steps:['received','read','withdrawn'],open:0,total:0},effects:[{text:'月月鮮烘試飲安排',targetKind:'task',reverted:true}]};
let r39Sheet=false;
const r39Pack={...pack,id:'r39-sheet',title:'月月鮮烘確認單',sheet:{...pack.sheet,actorIds:[],parent:''},questions:[{id:'r39-row',kind:'row',ask:'月月鮮烘安排試飲',value:'accept',row:{op:'add',kind:'followUp',to:{action:'安排試飲'}}}]};
const r39Answers={'r39-row':{value:'accept'}};
const blockedAffected=[{kind:'todo',id:'blocked-todo',title:'確認首月訂閱價格',why:'changed'},{kind:'task',id:'blocked-task',title:'寄出資料',why:'changed',restoreOp}];
const server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1');
  const json=(v,status=200)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(v));};
  if(url.pathname==='/api/status' && typeBlocked) return json({ok:true,company:{ready:true,confirmed:true},today:'2026-11-13',features:{changeList:true},runs:completed?[{result:{opId:'op-f03',affected:blockedAffected,blocked:'typeNeedsReview'}}]:[]});
  if(url.pathname==='/api/status') return json({ok:true,company:{ready:true,confirmed:true},today:'2026-11-13',features:{changeList:true},runs:completed&&resultSource==='run'?[{result:{opId:'op-f03',affected:r62Scenario?r62Affected:affected,restored:r62Scenario?[]:resultRestored}}]:[]});
  if(url.pathname==='/api/input') {
    inputRequests++;
    if(r62Scenario) return json({ok:true,input:completed?r62Date:r62Initial});
    if(r59Scenario) {
      if(completed && r59Scenario==='failure') return json({ok:false},500);
      if(completed && (r59Scenario==='type-poll' || r59Scenario==='type-limit')) {
        r59CompletedReads++;
        return json({ok:true,input:r59Scenario==='type-limit' || r59CompletedReads<3?r59Working:r59Type});
      }
      const latest={date:r59Date,type:r59Type,withdraw:r59Withdrawn}[r59Scenario];
      return json({ok:true,input:completed&&latest?latest:r59Initial});
    }
    return json({ok:true,input:r37bWithdrawn?r37bInput:r39Sheet?{...r37bInput,status:input.status}:completed&&posts.at(-1)?.value?.how==='withdraw'?r37bInput:input});
  }
  if(url.pathname==='/api/ask') return json({ok:true,pack:r39Sheet?r39Pack:pack,answers:r39Sheet?r39Answers:answers,sheetResult:{changed:[],invalid:[]},refs:r39Sheet?{}:refs,choices:{},hash:'fixture'});
  if(url.pathname==='/api/asks') return json({ok:true,packs:[]});
  if(url.pathname==='/api/dashboard') return json({ok:true,events:completed&&resultSource==='event'?[{opId:'other',restored:[{kind:'task',id:'wrong',title:'不應顯示',action:'cancel'}]},{opId:'op-f03',restored:resultRestored}]:[]});
  if(url.pathname==='/api/founder-op') {let body='';req.on('data',c=>body+=c);req.on('end',()=>{const op=JSON.parse(body);posts.push(op);if(mode==='conflict'&&op.op==='inputFix') return json({ok:false,error:'conflict',message:'已有更正正在處理。'},409);if(mode==='stale'&&op.op==='inputFix') return json({ok:false,error:'stale',message:'這次輸入已有一項更正正在處理，請稍後再看。'},409);if(mode==='missing'&&op.op==='inputFix') return json({ok:true,queued:true});if(mode==='invalid'&&op.op==='inputFix') { r37bWithdrawn=true; return json({ok:false,error:'invalid',message:'這項操作已不適用，請重新讀取頁面。'},400); }json(op.op==='inputFix'?{ok:true,op:{id:'op-f03'},queued:true}:{ok:true});});return;}
  if(url.pathname.startsWith('/api/')) return json({ok:true});
  const target=path.resolve(proto,'.'+decodeURIComponent(url.pathname));
  if(!target.startsWith(path.resolve(proto)+path.sep)||!fs.existsSync(target)||!fs.statSync(target).isFile()){res.writeHead(404);return res.end();}
  res.setHeader('Content-Type',target.endsWith('.js')?'text/javascript':target.endsWith('.html')?'text/html; charset=utf-8':'application/octet-stream');fs.createReadStream(target).pipe(res);
});
await new Promise((yes,no)=>{server.once('error',no);server.listen(port,'127.0.0.1',yes);});
const browser=spawn(chrome,['--headless=new','--disable-gpu','--no-first-run',`--remote-debugging-port=${debug}`,`--user-data-dir=${path.join(out,'profile')}`,'about:blank'],{stdio:'ignore'});
const pause=ms=>new Promise(r=>setTimeout(r,ms)); let socket, send; const errors=[];
try {
  let pages; for(let i=0;i<80;i++){try{pages=await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json();if(pages.length)break;}catch{}await pause(250);}
  const page=(pages||[]).find(p=>p.type==='page');if(!page)throw new Error('Chrome 未就緒');
  socket=new WebSocket(page.webSocketDebuggerUrl);await new Promise((yes,no)=>{socket.onopen=yes;socket.onerror=no;});
  let seq=0;const pending=new Map();socket.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pending.has(m.id)){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(new Error(m.error.message)):p.resolve(m.result);}if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text);};
  send=(method,params={})=>new Promise((yes,no)=>{const id=++seq;pending.set(id,{resolve:yes,reject:no});socket.send(JSON.stringify({id,method,params}));});
  const ev=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.text);return r.result.value;};
  const shotWidth = process.env.CZ_SHOT_DIR && [390, 1440].includes(Number(process.env.CZ_SHOT_W)) ? Number(process.env.CZ_SHOT_W) : undefined;
  async function maybeShot(name, full = true) {
    if (!process.env.CZ_SHOT_DIR) return;
    let timer, cancelled = false;
    try {
      await Promise.race([(async () => {
        await pause(400);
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

  const check=(name,ok)=>{console.log((ok?'PASS ':'FAIL ')+name);if(!ok)process.exitCode=1;};
  async function wait(expr){for(let i=0;i<80;i++){if(await ev(expr))return true;await pause(150);}return false;}
  async function waitPost(after,match){for(let i=0;i<50;i++){if(posts.length>after&&match(posts.at(-1)))return;await pause(100);}if(posts.length>after&&match(posts.at(-1)))return;throw new Error('等候請求逾時');}
  async function go(hash,selector){await send('Page.navigate',{url:'about:blank'});await send('Page.navigate',{url:`http://127.0.0.1:${port}/ask.html${hash}`});if(!await wait(`!!document.querySelector(${JSON.stringify(selector)})`))throw new Error('頁面未載入 '+selector);}
  const click=selector=>ev(`document.querySelector(${JSON.stringify(selector)}).click()`);
  await send('Page.enable');await send('Runtime.enable');await send('Emulation.setDeviceMetricsOverride',{width:shotWidth||390,height:shotWidth===1440?900:844,deviceScaleFactor:1,mobile:shotWidth!==1440});
  async function feedback(){await go('#/feedback/in-f03','#f03-open');await click('#f03-open');}
  await feedback();
  // R30：兩種款項未記入欄位、狀態及一般已更新反例。
  check('款項未記入的標籤及摘要依狀態顯示',await ev(`(()=>{
    const d=window.SOS_DESK,u=window.SOS_NAMES.ui,effects=[{text:'更新項目'}];
    return ['updated','noeffect'].every(code=>{
      const v={status:{code,tag:'inStMoneyNotRecorded',moneyNotRecorded:true},effects,files:[]},tag=d.inputTag(v);
      return tag.textContent===u.inStMoneyNotRecorded&&!tag.classList.contains('mint')&&tag.dataset.state===code&&d.inputLine(v)===u.mnyNotRecorded;
    });
  })()`));
  check('頂層款項未記入保留附件前綴，其他狀態沿用原摘要',await ev(`(()=>{
    const d=window.SOS_DESK,n=window.SOS_NAMES,u=n.ui,effects=[{text:'更新項目'}];
    const v={moneyNotRecorded:true,status:{code:'updated',tag:'inStMoneyNotRecorded'},effects,files:[{}]};
    const working={moneyNotRecorded:true,status:{code:'working',tag:'inStWorking'},effects,files:[]};
    return !d.inputTag(v).classList.contains('mint')&&d.inputLine(v)===n.t('inFilesN',{n:1})+' · '+u.mnyNotRecorded&&d.inputLine(working)===u.inLineWorking;
  })()`));
  check('一般已更新保留綠色標籤及改動摘要',await ev(`(()=>{
    const d=window.SOS_DESK,u=window.SOS_NAMES.ui,v={status:{code:'updated',tag:'inStUpdated'},effects:[{text:'更新項目'}],files:[]},tag=d.inputTag(v);
    return tag.textContent===u.inStUpdated&&tag.classList.contains('mint')&&tag.dataset.state==='updated'&&d.inputLine(v)==='更新項目';
  })()`));
  // R37：真實進展的撤回標籤與還原後摘要。
  check('R37 撤回標籤、狀態及摘要',await ev(`(()=>{const d=window.SOS_DESK,n=window.SOS_NAMES,u=n.ui,v={status:{code:'withdrawn',tag:'inStWithdrawn'},effects:[],files:[]},t=d.inputTag(v);return t.textContent===u.inStWithdrawn&&t.dataset.state==='withdrawn'&&!t.classList.contains('mint')&&d.inputLine(v)===u.r37LineWithdrawn})()`));
  check('R37 已更新摘要過濾效果後使用中性紀錄字句',await ev(`(()=>{const d=window.SOS_DESK,n=window.SOS_NAMES,u=n.ui,v={status:{code:'updated',tag:'inStUpdated'},effects:[{text:'月月鮮烘舊安排',reverted:true},{text:'月月鮮烘新安排'}],files:[]};const mixed=d.inputLine(v)==='月月鮮烘新安排';v.effects[1].reverted=true;const all=d.inputLine(v)===u.inStUpdated&&!d.inputLine(v).includes(u.r37LineAllReverted);v.files=[{}];return mixed&&all&&d.inputLine(v)===n.t('inFilesN',{n:1})+' · '+u.inStUpdated})()`));
  // R1b：以手機尺寸量度選單及日期面板，之後還原原有測試尺寸。
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await feedback();
  check('手機選單內容不溢出及相鄰方框不相交',await ev(`(()=>{const b=[...document.querySelectorAll('[data-f03-action]')];return b.length===3&&b.every(x=>x.scrollHeight<=x.clientHeight+1)&&b.slice(1).every((x,i)=>{const a=b[i].getBoundingClientRect(),r=x.getBoundingClientRect();return a.bottom<=r.top+0.01||r.bottom<=a.top+0.01||a.right<=r.left+0.01||r.right<=a.left+0.01})})()`));
  await click('[data-f03-action="date"]');
  check('未選日期時確認鈕以改為開首',await ev(`document.querySelector('#f03-submit-date').textContent.startsWith('改為')`));
  check('改日期面板沒有 ISO 日期',await ev(String.raw`!(/\b\d{4}-\d{2}-\d{2}\b/.test(document.querySelector('#f03-detail').innerText))`));
  await ev(`(()=>{const x=document.querySelector('#f03-date');x.value='2026-11-11';x.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  check('選擇日期後確認鈕顯示改為及中文日期',await ev(`document.querySelector('#f03-submit-date').textContent==='改為 11 月 11 日'`));
  await send('Emulation.setDeviceMetricsOverride',{width:shotWidth||390,height:shotWidth===1440?900:844,deviceScaleFactor:1,mobile:shotWidth!==1440});
  await feedback();
  check('選單三項及原文保留',await ev(`document.querySelectorAll('[data-f03-action]').length===3 && document.body.innerText.includes(${JSON.stringify(input.said)})`));
  await maybeShot('07-f03-correct-input-menu');
  await click('[data-f03-action="date"]');
  check('日期不預設及提供今日和記不起',await ev(`!document.querySelector('#f03-date').value && document.querySelector('#f03-detail').innerText.includes('今日') && document.querySelector('#f03-detail').innerText.includes('記不起確實日子')`));
  if (process.env.CZ_SHOT_DIR) {
    await ev(`(()=>{const x=document.querySelector('#f03-date');x.value='2026-11-11';x.dispatchEvent(new Event('input',{bubbles:true}))})()`);
    await maybeShot('07-f03-correct-input-date');
    await ev(`(()=>{const x=document.querySelector('#f03-date');x.value='';x.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  }
  await ev(`document.querySelector('#f03-date').value='2026-11-11'`);await click('#f03-submit-date');await wait(`document.querySelector('#f03-result').innerText.includes('已交給 Zero')`);
  check('改日期送出及排隊文字',posts.at(-1)?.target==='in-f03'&&posts.at(-1)?.value?.how==='date'&&posts.at(-1)?.value?.eventDate==='2026-11-11'&&await ev(`!document.querySelector('#f03-result').innerText.includes('已收到')`));
  await feedback();await click('[data-f03-action="date"]');await click('#f03-date-unknown');
  check('記不起日期有選取狀態',await ev(`document.querySelector('#f03-date-unknown').getAttribute('aria-pressed')==='true' && !document.querySelector('#f03-date').value`));
  await click('#f03-submit-date');await wait(`document.querySelector('#f03-result').innerText.includes('已交給 Zero')`);
  check('記不起日期送出 dateAssumed 且沒有 eventDate',posts.at(-1)?.target==='in-f03'&&JSON.stringify(posts.at(-1)?.value)===JSON.stringify({how:'date',dateAssumed:true}));
  await feedback();await click('[data-f03-action="type"]');await click('[data-f03-type="minutes"]');await wait(`document.querySelector('#f03-result').innerText.includes('已交給 Zero')`);
  check('改類型送出',posts.at(-1)?.value?.how==='type'&&posts.at(-1)?.value?.formType==='minutes');
  // R62：只用月月鮮烘的回饋資料，完成後還原模擬狀態。
  r62Scenario=true;r59Scenario='date';completed=false;await feedback();await click('[data-f03-action="date"]');
  await ev(`document.querySelector('#f03-date').value='2026-11-09'`);
  await ev(`(()=>{const b=document.querySelector('#f03-submit-date');b.click();window.r62DateDisabled=b.disabled})()`);
  check('R62 送出時日期確認掣即時停用',await ev(`window.r62DateDisabled`));
  check('R62 排隊時入口及選單停用並只顯示一次提示',await wait(`(()=>{const b=document.querySelector('#f03-feedback'),u=window.SOS_NAMES.ui;return b.querySelector('#f03-result').innerText.includes(u.f03Queued)&&b.querySelector('#f03-open').disabled&&[...b.querySelectorAll('[data-f03-action]')].length===3&&[...b.querySelectorAll('[data-f03-action]')].every(x=>x.disabled)&&[...b.querySelectorAll('[role=status]')].filter(x=>x.textContent===u.r62Busy).length===1})()`));
  const r62Posts=posts.length;await click('#f03-open');await click('[data-f03-action="type"]');
  check('R62 停用期間不能再送出',posts.length===r62Posts&&await ev(`!document.querySelector('[data-f03-type]')`));
  completed=true;
  check('R62 結果及重畫後日期入口恢復、提示消失',await wait(`(()=>{const b=document.querySelector('#f03-feedback'),u=window.SOS_NAMES.ui;return document.querySelector('#fb-card h2').textContent.includes('11 月 9 日')&&b.querySelector('#f03-result').innerText.includes(u.f03Done)&&!b.querySelector('#f03-open').disabled&&[...b.querySelectorAll('[data-f03-action]')].every(x=>!x.disabled)&&![...b.querySelectorAll('[role=status]')].some(x=>x.textContent===u.r62Busy)})()`));
  completed=false;await click('#f03-open');await click('[data-f03-action="type"]');
  await ev(`(()=>{const types=[...document.querySelectorAll('[data-f03-type]')],affected=[...document.querySelectorAll('[data-f03-affected] button')];types[0].click();window.r62OtherDisabled=types.length>1&&types.every(x=>x.disabled)&&affected.length>0&&affected.every(x=>x.disabled)})()`);
  check('R62 送出時全部類型及受影響清單動作停用',await ev(`window.r62OtherDisabled`));
  check('R62 類型排隊時只顯示一次提示',await wait(`(()=>{const b=document.querySelector('#f03-feedback'),u=window.SOS_NAMES.ui;return b.querySelector('#f03-result').innerText.includes(u.f03Queued)&&[...b.querySelectorAll('[role=status]')].filter(x=>x.textContent===u.r62Busy).length===1})()`));
  completed=true;
  check('R62 類型結果後入口恢復',await wait(`(()=>{const b=document.querySelector('#f03-feedback'),u=window.SOS_NAMES.ui;return b.querySelector('#f03-result').innerText.includes(u.f03Done)&&!b.querySelector('#f03-open').disabled&&![...b.querySelectorAll('[role=status]')].some(x=>x.textContent===u.r62Busy)})()`));
  mode='conflict';completed=false;await feedback();await click('[data-f03-action="date"]');await ev(`document.querySelector('#f03-date').value='2026-11-09'`);await click('#f03-submit-date');
  check('R62 送出回錯後入口恢復及提示消失',await wait(`(()=>{const b=document.querySelector('#f03-feedback'),u=window.SOS_NAMES.ui;return b.querySelector('#f03-detail').innerText.includes('已有更正正在處理')&&!b.querySelector('#f03-open').disabled&&!b.querySelector('#f03-submit-date').disabled&&[...b.querySelectorAll('[data-f03-action]')].every(x=>!x.disabled)&&![...b.querySelectorAll('[role=status]')].some(x=>x.textContent===u.r62Busy)})()`));
  mode='missing';await click('#f03-submit-date');
  check('R62 排隊回應缺少編號後入口恢復',await wait(`(()=>{const b=document.querySelector('#f03-feedback'),u=window.SOS_NAMES.ui;return b.querySelector('#f03-detail').innerText.includes(u.f03Timeout)&&!b.querySelector('#f03-open').disabled&&!b.querySelector('#f03-submit-date').disabled&&![...b.querySelectorAll('[role=status]')].some(x=>x.textContent===u.r62Busy)})()`));
  mode='queued';completed=false;await feedback();await click('[data-f03-action="date"]');await ev(`document.querySelector('#f03-date').value='2026-11-09'`);
  await ev(`(()=>{window.r62Timer=window.setTimeout;window.setTimeout=(fn,ms,...args)=>window.r62Timer(fn,ms===2000||ms===5000?30:ms,...args)})()`);
  try {
    await click('#f03-submit-date');
    check('R62 結果逾時後入口恢復及提示消失',await wait(`(()=>{const b=document.querySelector('#f03-feedback'),u=window.SOS_NAMES.ui;return b.querySelector('#f03-result').innerText.includes(u.f03Timeout)&&!b.querySelector('#f03-open').disabled&&[...b.querySelectorAll('[data-f03-action]')].every(x=>!x.disabled)&&![...b.querySelectorAll('[role=status]')].some(x=>x.textContent===u.r62Busy)})()`));
  } finally { await ev(`window.setTimeout=window.r62Timer`); }
  r62Scenario=false;r59Scenario='';completed=false;mode='queued';
  // R59：處理完成後，原頁重讀輸入，保留同一個結果區。
  async function r59Start(scenario,how) {
    r59Scenario=scenario;r59CompletedReads=0;completed=false;await feedback();
    await ev(`window.r59Result=document.querySelector('#f03-result');window.r59Card=document.querySelector('#fb-card');window.r59Meta=document.querySelector('#fb-meta').innerText;window.r59Steps=document.querySelector('.fb-steps').innerText`);
    await click('[data-f03-action="'+how+'"]');
    if(how==='date') {await ev(`document.querySelector('#f03-date').value='2026-11-09'`);await click('#f03-submit-date');}
    else if(how==='type') await click('[data-f03-type="minutes"]');
    else await click('#f03-submit-withdraw');
    if(!await wait(`document.querySelector('#f03-result').innerText.includes(window.SOS_NAMES.ui.f03Queued)`)) throw new Error('R59 未顯示排隊文字');
    completed=true;
  }
  await r59Start('date','date');
  check('R59 改日期後原頁更新標題和狀態並保留結果及入口',await wait(`(()=>{const c=document.querySelector('#fb-card'),r=document.querySelector('#f03-result'),t=c.querySelector('h2').textContent;return c===window.r59Card&&r===window.r59Result&&t.includes('11 月 9 日')&&!t.includes('11 月 14 日')&&c.querySelector('#fb-meta').innerText.includes(window.SOS_NAMES.ui.inStNoEffect)&&r.innerText.includes(window.SOS_NAMES.ui.f03Done)&&!!document.querySelector('#f03-open')&&document.querySelectorAll('#f03-result').length===1&&r.getAttribute('aria-live')==='polite'})()`));
  await click('#f03-open');await click('[data-f03-action="date"]');
  check('R59 再次更正時顯示最新日期',await ev(`document.querySelector('#f03-detail').innerText.includes('11 月 9 日')&&!document.querySelector('#f03-detail').innerText.includes('11 月 14 日')`));
  await r59Start('type','type');
  check('R59 改類型後原頁無還原標記並保留結果及入口',await wait(`(()=>{const c=document.querySelector('#fb-card'),r=document.querySelector('#f03-result'),item=c.querySelector('#fb-changes li');return c===window.r59Card&&r===window.r59Result&&!!item&&!item.classList.contains('reverted')&&!item.style.opacity&&!item.textContent.includes(window.SOS_NAMES.ui.r37Reverted)&&r.innerText.includes(window.SOS_NAMES.ui.f03Done)&&!!document.querySelector('#f03-open')&&document.querySelectorAll('#f03-result').length===1})()`));
  // R59c：改類型後先顯示處理中，之後在原頁讀到已更新。
  await r59Start('type-poll','type');
  check('R59c 先顯示處理中並保留結果',await wait(`(()=>{const c=document.querySelector('#fb-card'),r=document.querySelector('#f03-result'),u=window.SOS_NAMES.ui;return c.dataset.state==='working'&&c.querySelector('#fb-meta').innerText.includes(u.inStWorking)&&c.querySelector('.fb-steps').innerText.includes(u.fbWaitRead)&&c.querySelectorAll('.fb-steps > li').length===2&&r===window.r59Result&&r.innerText.includes(u.f03Done)})()`));
  check('R59c 原頁再次讀回已更新及步驟，無還原標記',await wait(`(()=>{const c=document.querySelector('#fb-card'),r=document.querySelector('#f03-result'),u=window.SOS_NAMES.ui,item=c.querySelector('#fb-changes li');return c===window.r59Card&&c.dataset.state==='updated'&&c.querySelector('#fb-meta').innerText.includes(u.inStUpdated)&&c.querySelectorAll('.fb-steps > li').length===4&&!!c.querySelector('#fb-qa')&&!!item&&!item.classList.contains('reverted')&&!item.style.opacity&&!item.textContent.includes(u.r37Reverted)&&r===window.r59Result&&r.innerText.includes(u.f03Done)&&document.querySelectorAll('#f03-result').length===1})()` )&&r59CompletedReads===3);
  // 首次重畫後加快後續計時，追蹤餘下重畫及計時，不改其他情景。
  await r59Start('type-limit','type');
  if(!await wait(`document.querySelector('#fb-card').dataset.state==='working'`)) throw new Error('R59c 未顯示處理中');
  await ev(`(()=>{window.r59cTimer=window.setTimeout;window.r59cScheduled=0;window.r59cPending=0;window.r59cDraws=0;window.r59cObserver=new MutationObserver(ms=>{for(const m of ms)for(const n of m.addedNodes)if(n.id==='fb-meta')window.r59cDraws++});window.r59cObserver.observe(document.querySelector('#fb-card'),{childList:true,subtree:true});window.setTimeout=function(fn,ms,...args){if(ms===2000){window.r59cScheduled++;window.r59cPending++;return window.r59cTimer(()=>{window.r59cPending--;fn(...args)},40)}return window.r59cTimer(fn,ms,...args)}})()`);
  try {
    check('R59c 持續處理中在 30 次重試後停止並保留結果',await wait(`(()=>{const r=document.querySelector('#f03-result');return window.r59cDraws===30&&window.r59cScheduled===29&&window.r59cPending===0&&document.querySelector('#fb-card').dataset.state==='working'&&r===window.r59Result&&r.innerText.includes(window.SOS_NAMES.ui.f03Done)&&document.querySelectorAll('#f03-result').length===1})()` )&&r59CompletedReads===31);
  } finally {
    await ev(`window.setTimeout=window.r59cTimer;window.r59cObserver.disconnect()`);
  }
  await r59Start('withdraw','withdraw');
  check('R59 撤回後原頁顯示終態，無還原標記並保留結果',await wait(`(()=>{const c=document.querySelector('#fb-card'),r=document.querySelector('#f03-result'),steps=c.querySelectorAll('.fb-steps > li');return c===window.r59Card&&r===window.r59Result&&c.querySelector('#fb-meta').innerText.includes(window.SOS_NAMES.ui.inStWithdrawn)&&!document.querySelector('#f03-open')&&steps.length===3&&steps[2].innerText.includes(window.SOS_NAMES.ui.r37StepWithdrawn)&&!steps[2].innerText.includes(window.SOS_NAMES.ui.r37Reverted)&&r.innerText.includes(window.SOS_NAMES.ui.f03Done)&&document.querySelectorAll('#f03-result').length===1})()`));
  check('R62 撤回後入口收起且處理提示消失',await ev(`!document.querySelector('#f03-open')&&![...document.querySelectorAll('#f03-feedback [role=status]')].some(x=>x.textContent===window.SOS_NAMES.ui.r62Busy)`));
  await r59Start('failure','date');
  const r59Reads=inputRequests;
  check('R59 讀回失敗前已顯示處理完成',await wait(`document.querySelector('#f03-result').innerText.includes(window.SOS_NAMES.ui.f03Done)`));
  await pause(300);
  check('R59 讀回 500 時保留原卡及結果',inputRequests>r59Reads&&await ev(`(()=>{const c=document.querySelector('#fb-card'),r=document.querySelector('#f03-result');return c===window.r59Card&&r===window.r59Result&&c.querySelector('h2').textContent.includes('11 月 14 日')&&c.querySelector('#fb-meta').innerText===window.r59Meta&&c.querySelector('.fb-steps').innerText===window.r59Steps&&!!document.querySelector('#f03-open')&&r.innerText.includes(window.SOS_NAMES.ui.f03Done)&&document.querySelectorAll('#f03-result').length===1})()`));
  r59Scenario='';completed=false;
  // R14：改類型被擋時保留原回饋卡及可用選單。
  typeBlocked=true;completed=false;await feedback();
  const beforeBlocked=await ev(`({meta:document.querySelector('#fb-meta').innerText,title:document.querySelector('#f03-feedback').closest('section').querySelector('h2')?.innerText})`);
  const blockedPosts=posts.length;await click('[data-f03-action="type"]');await click('[data-f03-type="minutes"]');
  await waitPost(blockedPosts,post=>post?.value?.how==='type');
  check('被擋個案已送出改類型',posts.at(-1)?.value?.how==='type'&&posts.at(-1)?.value?.formType==='minutes');
  await wait(`document.querySelector('#f03-result').innerText.includes(window.SOS_NAMES.ui.f03Queued)`);completed=true;
  check('改類型被擋時顯示完整提示及受影響項目',await wait(`(()=>{const r=document.querySelector('#f03-result');return r.innerText.includes(window.SOS_NAMES.ui.inputFixTypeBlocked)&&r.querySelector('#amend-affected')?.innerText.includes('確認首月訂閱價格')})()`));
  check('被擋清單只列項目及連結，沒有撤回選項或決定提示',await ev(`(()=>{const e=document.querySelector('#amend-affected');return e.firstElementChild.textContent===window.SOS_NAMES.ui.r15TypeBlockedList&&!e.innerText.includes('請在這裏決定')&&!e.querySelector('button')&&e.querySelector('a[href="/dashboard/path"]')?.textContent==='確認首月訂閱價格'&&[...e.querySelectorAll('a[href="/dashboard/path"]')].some(a=>a.textContent==='寄出資料')})()`));
  check('被擋時沒有完成或撤回標記且回饋卡維持原狀',await ev(`(()=>{const r=document.querySelector('#f03-result'),m=document.querySelector('#fb-meta');return !r.innerText.includes('已完成')&&!r.innerText.includes('✓ 已撤回')&&!r.innerText.includes('改類型完成')&&!m.innerText.includes('已撤回')&&!m.querySelector('[data-f03-withdrawn]')&&m.innerText===${JSON.stringify(beforeBlocked.meta)}&&document.querySelector('#f03-feedback').closest('section').querySelector('h2')?.innerText===${JSON.stringify(beforeBlocked.title)}})()`));
  check('R62 被擋結果後入口恢復且提示消失',await ev(`(()=>{const b=document.querySelector('#f03-feedback'),u=window.SOS_NAMES.ui;return !b.querySelector('#f03-open').disabled&&[...b.querySelectorAll('[data-f03-action]')].every(x=>!x.disabled)&&![...b.querySelectorAll('[role=status]')].some(x=>x.textContent===u.r62Busy)})()`));
  await maybeShot('07-f03-correct-input-type-blocked');
  await click('#f03-open');
  check('被擋後更正選單仍可開啟及選擇撤回',await ev(`!document.querySelector('#f03-menu').hidden&&!!document.querySelector('[data-f03-action="withdraw"]')`));
  await click('[data-f03-action="withdraw"]');
  check('被擋後可開啟撤回確認',await ev(`!!document.querySelector('#f03-submit-withdraw')`));
  typeBlocked=false;completed=false;
  mode='conflict';await feedback();await click('[data-f03-action="withdraw"]');await maybeShot('07-f03-correct-input-withdraw');await click('#f03-submit-withdraw');
  check('409 顯示錯誤',await wait(`document.querySelector('#f03-detail').innerText.includes('已有更正正在處理')`));
  mode='queued';await click('#f03-submit-withdraw');await wait(`document.querySelector('#f03-result').innerText.includes('已交給 Zero')`);
  check('撤回送出',posts.at(-1)?.value?.how==='withdraw'&&posts.at(-1)?.target==='in-f03');
  completed=true;check('結果載入',await wait(`!!document.querySelector('[data-f03-affected]')`));
  check('受影響清單顯示名稱表說明及生意大腦連結',await ev(`(()=>{const rows=[...document.querySelectorAll('#amend-affected > ul > li')],r=rows.find(x=>x.textContent.includes('對方的說法'));return !!r&&r.textContent.includes('這次輸入只記錄了對方的說法，已保留作紀錄；如需更正，可在生意大腦該假設更正級別。')&&!r.textContent.includes('不應顯示的舊說明')&&!r.textContent.includes(window.SOS_NAMES.ui.affectedManual)&&r.querySelector('a')?.getAttribute('href')==='/dashboard/brain'})()`));
  check('R26 別名填入姓名，缺欄位不顯示佔位符',await ev(`(()=>{const t=document.querySelector('#amend-affected').textContent;return t.includes('「林小姐」已記為「林美玲」的別名，撤回不會移除這個別名。')&&!t.includes('{alias}')&&!t.includes('{actor}')&&!t.includes('f03AliasKept')})()`));
  check('R32 名稱及名稱別名填入完整字句，不顯示佔位符或鍵名',await ev(`(()=>{const t=document.querySelector('#amend-affected').textContent;return t.includes('「月月鮮烘掛耳包」已加入常用名稱表，撤回不會移除；如不需要，可在名稱表刪除。')&&t.includes('「掛耳咖啡包」已記為「月月鮮烘掛耳包」的別名，撤回不會移除這個別名。')&&!t.includes('{title}')&&!t.includes('{alias}')&&!t.includes('{actor}')&&!t.includes('f03TermKept')&&!t.includes('f03AliasKept')})()`));
  check('R27 被取代的說法沒有恢復，填入標題且不顯示佔位符或鍵名',await ev(`(()=>{const t=document.querySelector('#amend-affected').textContent;return t.includes('原本被這次輸入取代的「月月鮮烘首月訂閱價」沒有恢復；如原本的說法仍然正確，請在頁頂「交給 Zero」再交一次。')&&!t.includes('{title}')&&!t.includes('f03NewerClosed')})()`));
  check('R26 未填完整時使用後備說明',await ev(`(()=>{const e=window.SOS_DESK.renderAffected([{kind:'actor',title:'月月鮮烘',why:'manual',detailKey:'f03AliasKept',detailVars:{alias:'林小姐'},detail:'請自行檢查'}],false);return e.textContent.includes('請自行檢查')&&!e.textContent.includes('{actor}')})()`));
  check('下一個對外動作連到首頁動作卡，未知字句鍵保留原因',await ev(`(()=>{const e=window.SOS_DESK.renderAffected([{kind:'nextAction',title:'聯絡工房',why:'manual'},{kind:'task',title:'工作',why:'manual',detailKey:'missingR20'}],false);return e.querySelector('a')?.getAttribute('href')==='/#next-action'&&[...e.querySelectorAll('li')].every(r=>r.textContent.includes(window.SOS_NAMES.ui.affectedManual))})()`));
  check('無名稱鍵或名稱不可用時沿用原有說明且不顯示鍵名',await ev(`(()=>{const t=document.querySelector('#amend-affected').innerText;return ['比較包材供應商的報價','確認首月優惠價格','確認週末試飲場地'].every(x=>t.includes(x))&&!document.body.innerText.includes('f03VoiceKept')&&!t.includes('missingR12Detail')})()`));
  check('撤回兩框數字與清單一致及回饋卡已撤回',await ev(`(()=>{const a=document.querySelector('[data-f03-restored]'),b=document.querySelector('#amend-affected'),tag=document.querySelector('[data-f03-withdrawn]');return !!a&&!!b&&a.querySelector('h3').textContent==='✓ 已撤回，'+a.querySelectorAll('li').length+' 項已還原'&&b.firstElementChild.textContent===b.querySelectorAll(':scope > ul > li').length+' 項未有自動還原，請你決定'&&tag?.textContent==='已撤回'})()`));
  check('已還原每項一行，列出名稱及處理結果',await ev(`(()=>{const r=document.querySelector('[data-f03-restored]'),n=window.SOS_NAMES.ui,items=[...r.querySelectorAll('li')];return r.querySelectorAll('h3').length===1&&items.length===3&&[['f03RestoredBefore','確認工房加供報價'],['f03RestoredCancelled','安排試飲裝寄送'],['f03RestoredVoided','包材訂金']].every(([k,title])=>items.some(x=>x.textContent.includes(n[k])&&x.textContent.includes(title)))})()`));
  check('撤回原因及改動行劃線',await ev(`(()=>{const a=document.querySelector('#amend-affected'),r=a.querySelector('[data-f03-affected]');return a.firstElementChild.tagName==='H3'&&r.textContent.includes(window.SOS_NAMES.ui.r15WithdrawChanged)&&r.querySelector('s')?.textContent.includes('這次輸入改為：致電工房丙確認試飲裝報價')})()`));
  check('已還原及三行兩選',await ev(`(()=>{const r=document.querySelector('[data-f03-affected]');return document.querySelector('#f03-result').innerText.includes('確認工房加供報價')&&['這次輸入之前','這次輸入改為','現在','保留現在的值','還原到這次輸入之前'].every(x=>r.innerText.includes(x))})()`));
  await maybeShot('07-f03-correct-input-affected');
  let n=posts.length;await ev(`[...document.querySelectorAll('[data-f03-affected] button')].find(x=>x.textContent==='保留現在的值').click()`);
  check('保留只收起不寫入',posts.length===n&&await ev(`!document.querySelector('[data-f03-affected]')`));
  completed=false;await feedback();await click('[data-f03-action="withdraw"]');await click('#f03-submit-withdraw');await wait(`document.querySelector('#f03-result').innerText.includes('已交給 Zero')`);completed=true;await wait(`!!document.querySelector('[data-f03-affected]')`);
  const restorePosts=posts.length;await ev(`[...document.querySelectorAll('[data-f03-affected] button')].find(x=>x.textContent==='還原到這次輸入之前').click()`);await waitPost(restorePosts,post=>JSON.stringify(post)===JSON.stringify(restoreOp));
  check('還原送出 F02 操作',JSON.stringify(posts.at(-1))===JSON.stringify(restoreOp));
  completed=false;resultSource='event';resultRestored=[restored[0]];await feedback();await click('[data-f03-action="withdraw"]');await click('#f03-submit-withdraw');await wait(`document.querySelector('#f03-result').innerText.includes('已交給 Zero')`);completed=true;
  check('時間線以 opId 後備讀取及不顯示空組',await wait(`(()=>{const r=document.querySelector('#f03-result'),n=window.SOS_NAMES.ui,t=r.innerText;return t.includes(n.f03RestoredBefore)&&t.includes('確認工房加供報價')&&!t.includes(n.f03RestoredCancelled)&&!t.includes(n.f03RestoredVoided)&&!t.includes('不應顯示')})()`));
  completed=false;resultRestored=[];await feedback();await click('[data-f03-action="withdraw"]');await click('#f03-submit-withdraw');await wait(`document.querySelector('#f03-result').innerText.includes('已交給 Zero')`);completed=true;
  check('零項結果不顯示兩個框',await wait(`document.querySelector('#f03-result').innerText.includes(window.SOS_NAMES.ui.f03Done)&&!document.querySelector('[data-f03-restored]')&&!document.querySelector('#amend-affected')`));
  completed=false;resultSource='run';resultRestored=restored;
  await go('#/ask/'+pack.id,'#f03-open-sheet');
  check('已確認單不提供補充或修改提示',await ev(`!document.querySelector('#supp-open')&&!document.querySelector('#supp-box')&&document.querySelector('#u02-grasp .eyebrow')?.textContent==='Zero 的理解'`));
  check('已確認單摘要按資料列出總行數',await ev(`document.querySelector('[data-r1b-sheet-summary]')?.textContent==='${pack.questions.length} 行。確認後要改其中一行，請撤回，再補充或改好後重新交給 Zero。'`));
  check('已確認單顯示關於誰及所屬名稱',await ev(`(()=>{const t=document.querySelector('#u02-grasp').textContent;return t.includes('綠野咖啡店')&&t.includes('訂戶試訂')&&!t.includes('未有名稱的項目')})()`));
  await click('#f03-open-sheet');await maybeShot('07-f03-correct-input-sheet');await click('#f03-submit-withdraw');await wait(`document.querySelector('#f03-result').innerText.includes('已交給 Zero')`);
  check('已確認確認單撤回對應輸入',posts.at(-1)?.target==='in-f03'&&posts.at(-1)?.value?.how==='withdraw');
  await feedback();await click('[data-f03-action="withdraw"]');
  check('390 闊按鈕高度及沒有橫向捲動',await ev(`document.documentElement.scrollWidth<=innerWidth && [...document.querySelectorAll('#f03-feedback button')].filter(b=>b.getClientRects().length).every(b=>Math.round(b.getBoundingClientRect().height)>=44)`));
  // R37b：一般拒絕可重試；已撤回則提示後重讀最新紀錄。
  mode='stale';await feedback();await click('[data-f03-action="withdraw"]');
  const staleReads=inputRequests;await click('#f03-submit-withdraw');
  check('R37b stale 顯示原句並恢復按鈕',await wait(`document.querySelector('#f03-detail [role="status"]')?.textContent===window.SOS_NAMES.ui.f03zQueued&&!document.querySelector('#f03-submit-withdraw').disabled`));
  await pause(1600);
  check('R37b stale 不重畫',inputRequests===staleReads&&await ev(`!!document.querySelector('#f03-submit-withdraw')&&!document.querySelector('#f03-submit-withdraw').disabled`));
  mode='invalid';await click('#f03-submit-withdraw');
  check('R37b invalid 即時顯示提示並停用按鈕',await wait(`document.querySelector('#f03-detail [role="status"]')?.textContent===window.SOS_NAMES.ui.r37bFixGone&&document.querySelector('#f03-submit-withdraw').disabled`));
  const invalidPosts=posts.length;await click('#f03-submit-withdraw');
  check('R37b 停用按鈕避免重複送出',posts.length===invalidPosts);
  check('R37b 重畫最新撤回紀錄',await wait(`(()=>{const u=window.SOS_NAMES.ui;return document.body.innerText.includes(u.r37StepWithdrawn)&&!document.querySelector('#f03-open')&&document.querySelector('#fb-meta')?.innerText.includes(u.inStWithdrawn)})()`));
  check('R37b 重畫時重新讀取輸入',inputRequests>staleReads);
  // R39：確認單直接讀到撤回，以及舊狀態撤回被拒後重讀。
  r39Sheet=true; await go('#/ask/'+r39Pack.id,'#u02-rows');
  check('R39 確認單已撤回時顯示終態及隱藏更正',await wait(`(()=>{const u=window.SOS_NAMES.ui,r=document.querySelector('#u02-rows');return r?.textContent.includes(u.r37StepWithdrawn)&&!r.textContent.includes(u.a3Confirmed)&&!document.querySelector('#f03-open,#f03-open-sheet')})()`));
  r37bWithdrawn=false; mode='invalid';
  await go('#/ask/'+r39Pack.id,'#f03-open-sheet');
  check('R39 已更新的確認單顯示已確認及更正入口',await ev(`document.querySelector('#u02-rows').textContent.includes(window.SOS_NAMES.ui.a3Confirmed)&&!!document.querySelector('#f03-open-sheet')`));
  await click('#f03-open-sheet'); await click('#f03-submit-withdraw');
  check('R39 確認單撤回被拒時顯示將重讀提示並停用按鈕',await wait(`(()=>{const u=window.SOS_NAMES.ui;return u.r37bFixGone==='這次輸入的狀態已經改變（例如已撤回），這項更正未能進行；頁面將重新讀取最新紀錄。'&&document.querySelector('#f03-detail [role="status"]')?.textContent===u.r37bFixGone&&document.querySelector('#f03-submit-withdraw')?.disabled})()`));
  check('R39 確認單重讀後顯示撤回終態及隱藏更正',await wait(`(()=>{const u=window.SOS_NAMES.ui,r=document.querySelector('#u02-rows');return r?.textContent.includes(u.r37StepWithdrawn)&&!r.textContent.includes(u.a3Confirmed)&&!document.querySelector('#f03-open,#f03-open-sheet')})()`));
  check('沒有頁面例外',errors.length===0);
} catch(e){console.log('FAIL 測試執行 '+String(e.stack||e));process.exitCode=1;}
finally {try{if(send)await send('Browser.close');}catch{}if(socket)socket.close();browser.kill();await new Promise(r=>server.close(r));}
