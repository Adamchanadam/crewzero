import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { oldInstall } from '../fixtures/old-install.mjs';
import { usePass, certifyDirect } from '../lib/testkit.mjs';

const [protoArg, outArg, portArg, fakeArg] = process.argv.slice(2);
if (!protoArg || !outArg || !fakeArg || !/^\d+$/.test(portArg || '')) throw Error('需要原型、輸出、埠及假 AI 路徑');
const proto = path.resolve(protoArg), out = path.resolve(outArg), fake = path.resolve(fakeArg), port = Number(portArg);
if (port < 1025 || port > 64999 || fs.existsSync(out)) throw Error('埠超出範圍或輸出已存在');
const net = spawnSync('netstat', ['-ano', '-p', 'tcp'], { encoding: 'utf8', windowsHide: true });
if (net.status !== 0 || net.error) throw Error('未能查核埠');
if (net.stdout.split(/\r?\n/).some(line => new RegExp(':' + port + '\\s+').test(line) && /LISTENING/i.test(line))) throw Error('埠已有程序監聽');
const data = path.join(out, 'data');
fs.mkdirSync(path.join(data, 'company'), { recursive: true });
fs.mkdirSync(path.join(data, 'ledger'), { recursive: true });
oldInstall(data, proto);
await certifyDirect(data, proto, fake);
const lib = await import(pathToFileURL(path.join(proto, 'ask-lib.mjs')).href);
const base = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, [path.join(proto, 'server.mjs'), '--port', String(port)], { cwd: proto, env: { ...process.env, SOS_DATA: data, SOS_ADAPTER: fake, SOS_SHEETS: '0', SOS_SIM: '1', SOS_NO_OPEN: '1', CZ_NO_WELCOME: '1' }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
let log = ''; server.stdout.on('data', b => { log += b; }); server.stderr.on('data', b => { log += b; });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ok = (name, value, detail) => { results.push({name, pass: !!value, detail}); if (!value) throw Error(name + ': ' + JSON.stringify(detail)); };
const get = async p => (await fetch(base + p)).json();
const post = async (p, body) => { const r = await fetch(base + p, {method:'POST',headers:{'Content-Type':'application/json', Origin:base},body:JSON.stringify(body)}); return {status:r.status, body:await r.json()}; };
async function until(fn, ms=40000) { const start=Date.now(); while (Date.now()-start<ms) { const x=await fn(); if (x) return x; await sleep(300); } throw Error('等候逾時'); }
const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const stateFile = path.join(data, 'ledger', 'state.json'), state = () => read(stateFile);
const pack = id => read(path.join(data, 'asks', id + '.json'));
const runs = async () => (await get('/api/status')).runs;
const seen = async () => new Set((await runs()).map(r => r.id));
const finished = async (old, pred) => until(async () => (await runs()).find(r => !old.has(r.id) && pred(r) && ['done','failed'].includes(r.state)));
const day = lib.localIso().slice(0,10);
const plus = n => { const d=new Date(day+'T12:00:00Z'); d.setUTCDate(d.getUTCDate()+n); return d.toISOString().slice(0,10); };
let serial=0;
async function event(items, eventDate=plus(-3), clues=[], text="Meeting update", sentinel=false) {
  fs.writeFileSync(path.join(data,'fake-mode.txt'),sentinel ? 'event:event-ok\nevent-repair:event-ok\n' : 'event:event-ok\n');
  fs.writeFileSync(path.join(data,'replay-event.json'),JSON.stringify({summary:'Meeting update.',grade:'said',read:{summary:'Read the input.',highlights:[]},...(items.length?{}:{reason:'No changes.'}),contrasts:[],items,followUpClues:clues}));
  const before=await seen(), res=await post('/api/intake',{kind:'note',type:'event',text:text+' '+(++serial),date:eventDate});
  if(res.status!==202) throw Error('事件收件 '+JSON.stringify(res));
  const run=await finished(before,r=>r.kind==='note'&&r.noteType==='event');
  if(run.state!=='done') throw Error('事件執行 '+JSON.stringify(run));
  const input=state().inputs.find(i=>i.id==='in-'+res.body.id);
  return {input, run, pack:input?.packId?pack(input.packId):null};
}
async function answer(p, op, extras={}) {
  const q=p.questions[0], option=q.options.find(o=>o.apply?.op===op), view=await get('/api/ask?id='+encodeURIComponent(p.id));
  if(!option) throw Error('找不到選項 '+op);
  const answers=[{id:q.id,value:option.text,changed:true,...extras}];
  const machine={format:'startup-os.ask-reply/0.1',pack:p.id,confirmedAt:lib.localIso(),batch:[q.id],answers};
  const head=['kind: ask-answer','ref: '+p.id,'option: confirm','rev: 1','hash: '+view.hash,'batch: false','shownAt: '+lib.localIso()];
  const body={kind:'ask-answer',ref:p.id,text:head.join('\n')+'\n\n```json\n'+JSON.stringify(machine)+'\n```\n'};
  const before=await seen(), res=await post('/api/submit',body);
  if(res.status!==200) throw Error('答案收件 '+JSON.stringify(res));
  const run=await finished(before,r=>r.kind==='ask'&&r.ref===p.id);
  if(run.state!=='done') throw Error('答案執行 '+JSON.stringify(run));
  return {run,body};
}
try {
  await usePass(base);
  await event([]);
  const initial=state(), milestone=initial.milestones.find(m=>m.status==='active') || initial.milestones[0];
  if (!milestone) throw Error('夾具缺里程碑');
  milestone.status='active'; fs.writeFileSync(stateFile,JSON.stringify(initial,null,2));
  const item={kind:'followUp',target:'new',action:'Contact workshop',date:plus(-1),station:milestone.id,why:'Follow up.'};
  const first=await event([item]), q=first.pack?.questions[0];
  ok('已建立過期且相關的未答題',!!q?.overdueFollowUp,q);
  const make=quote=>({qid:q.id,packId:first.pack.id,quote,text:'對方已答應合作。',suggest:{option:'done',result:'agreed'}});
  const valid=await event([],plus(-1),[make('對方已答應合作')],'對方已答應合作');
  const current=pack(first.pack.id); let saved=current.questions.find(x=>x.id===q.id).overdueFollowUp.clue;
  ok('只有線索仍完成並寫入，題目未答且題包開放',valid.run.state==='done' && JSON.stringify(saved)===JSON.stringify({text:'對方已答應合作。',quote:'對方已答應合作',suggest:{option:'done',result:'agreed'},inputId:valid.input.id}) && current.open!==false && !(fs.existsSync(path.join(data,'ledger','answers',first.pack.id+'.json')) && read(path.join(data,'ledger','answers',first.pack.id+'.json')).answers?.[q.id]),{saved});
  const ledger=read(path.join(data,'sandbox',valid.run.id,'ledger.json'));
  ok('事件帳本列出未答題',ledger.openFollowUps?.some(x=>x.packId===first.pack.id&&x.qid===q.id&&x.action===item.action&&x.date===item.date),ledger.openFollowUps);
  const newerClue={qid:q.id,packId:first.pack.id,quote:'對方仍在考慮',text:'對方仍在考慮。',suggest:{option:'done',result:'pending'}};
  const newer=await event([],plus(-1),[newerClue],'對方仍在考慮');
  saved=pack(first.pack.id).questions[0].overdueFollowUp.clue;
  ok('較新事件覆寫原有線索',JSON.stringify(saved)===JSON.stringify({text:newerClue.text,quote:newerClue.quote,suggest:newerClue.suggest,inputId:newer.input.id}),saved);
  const bad=await event([],plus(-1),[make('原文沒有的引句')],'這次沒有結果',true);
  const marker=fs.readFileSync(path.join(data,'fake-mode.txt'),'utf8');
  ok('錯誤引句不覆寫且不再呼叫修正',bad.run.state==='done' && JSON.stringify(pack(first.pack.id).questions[0].overdueFollowUp.clue)===JSON.stringify(saved) && marker.trim()==='event-repair:event-ok' && read(path.join(data,'sandbox',bad.run.id,'job.json')).type==='event',marker);
  await answer(pack(first.pack.id),'followUpDone',{result:'agreed'});
  const afterAnswer=pack(first.pack.id).questions[0].overdueFollowUp.clue;
  const after=await event([],plus(-1),[make('對方已答應合作')],'對方已答應合作');
  const afterLedger=read(path.join(data,'sandbox',after.run.id,'ledger.json'));
  ok('已答題不再列出亦不覆寫線索',!afterLedger.openFollowUps.some(x=>x.packId===first.pack.id&&x.qid===q.id) && JSON.stringify(pack(first.pack.id).questions[0].overdueFollowUp.clue)===JSON.stringify(afterAnswer),afterLedger.openFollowUps);
} catch (e) { results.push({name:'流程',pass:false,detail:String(e.stack||e)}); }
finally {
  if (server.exitCode === null && server.signalCode === null) { server.kill(); await new Promise(resolve=>server.once('exit',resolve)); }
  fs.writeFileSync(path.join(out,'server.log'),log);
}
for (const r of results) console.log((r.pass?'PASS ':'FAIL ')+r.name+(r.pass?'':' '+JSON.stringify(r.detail)));
console.log(`${results.filter(r=>r.pass).length}/${results.length} passed`);
if(results.some(r=>!r.pass)) process.exitCode=1;
