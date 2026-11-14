import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { oldInstall } from '../fixtures/old-install.mjs';
import { usePass, forgetPass, certifyDirect } from '../lib/testkit.mjs';

const [protoArg, outArg, portArg, fakeArg] = process.argv.slice(2);
if (!protoArg || !outArg || !fakeArg || !/^\d+$/.test(portArg || '')) throw Error('需要原型、輸出、埠及假 AI 路徑');
const proto = path.resolve(protoArg), out = path.resolve(outArg), fake = path.resolve(fakeArg), port = Number(portArg);
if (port < 1025 || port > 64999 || fs.existsSync(out)) throw Error('埠超出範圍或輸出已存在');
const net = spawnSync('netstat', ['-ano', '-p', 'tcp'], { encoding: 'utf8', windowsHide: true });
if (net.status !== 0 || net.error) throw Error('未能查核埠');
if (net.stdout.split(/\r?\n/).some(line => new RegExp(':' + port + '\\s+').test(line) && /LISTENING/i.test(line))) throw Error('埠已有程序監聽');
fs.mkdirSync(out, { recursive: true });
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
async function event(items, eventDate=plus(-3)) {
  fs.writeFileSync(path.join(data,'fake-mode.txt'),'event:event-ok\n');
  fs.writeFileSync(path.join(data,'replay-event.json'),JSON.stringify({summary:'Meeting update.',grade:'said',read:{summary:'Read the input.',highlights:[]},...(items.length?{}:{reason:'No changes.'}),contrasts:[],items}));
  const before=await seen(), res=await post('/api/intake',{kind:'note',type:'event',text:'Meeting update test '+(++serial),date:eventDate});
  if(res.status!==202) throw Error('事件收件 '+JSON.stringify(res));
  const run=await finished(before,r=>r.kind==='note'&&r.noteType==='event');
  if(run.state!=='done') throw Error('事件執行 '+JSON.stringify(run));
  const input=state().inputs.find(i=>i.id==='in-'+res.body.id);
  return {input, pack:input?.packId?pack(input.packId):null};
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
  const initial=state();
  const milestone=initial.milestones.find(m=>m.status==='active') || initial.milestones[0];
  if (!milestone) throw Error('夾具缺里程碑');
  milestone.status='active';
  fs.writeFileSync(stateFile,JSON.stringify(initial,null,2));
  const item=(action,date=plus(-1),station=milestone.id)=>({kind:'followUp',target:'new',action,date,station,why:'Follow up.'});
  const done=await event([item('Contact workshop')]);
  const q=done.pack?.questions[0], list=await get('/api/asks'), summary=list.packs.find(p=>p.id===done.pack?.id);
  ok('新題轉換並計數',q?.overdueFollowUp?.date===plus(-1) && JSON.stringify(q.options.map(o=>o.apply.op))===JSON.stringify(['followUpDone','followUpMove','followUpDrop']) && summary?.counted===true && summary.requiredLeft>0,{q,summary});
  const beforeDone=state().events.length, answered=await answer(done.pack,'followUpDone',{result:'agreed',note:'Confirmed'}), s1=state(), id='fu-'+done.input.id+'-'+q.id, t1=s1.tasks.find(t=>t.id===id);
  const stored=read(path.join(data,'ledger','answers',done.pack.id+'.json')).answers[q.id];
  ok('完成、結果、時間線及回饋',t1?.status==='done' && t1.outcome?.result==='agreed' && t1.outcome?.note==='Confirmed' && s1.events.filter(e=>e.relatedIds?.includes(id) && e.type==='input').length===1 && s1.events.length>=beforeDone+1 && !answered.run.result.summary.includes('維持不變') && stored.result==='agreed' && stored.note==='Confirmed',{t1,summary:answered.run.result.summary,stored});
  const duplicate=await post('/api/submit',answered.body); await sleep(1500);
  ok('重送不重複建立',state().tasks.filter(t=>t.id===id).length===1 && state().events.filter(e=>e.relatedIds?.includes(id)&&e.type==='input').length===1,{status:duplicate.status});
  const move=await event([item('Send quotation')]), mq=move.pack.questions[0]; await answer(move.pack,'followUpMove',{date:plus(3)});
  const mt=state().tasks.find(t=>t.id==='fu-'+move.input.id+'-'+mq.id);
  ok('改期建立工作',mt?.status==='planned' && mt.dueAt===plus(3),mt);
  const drop=await event([item('Call customer')]), dq=drop.pack.questions[0]; await answer(drop.pack,'followUpDrop');
  const ds=state(), dt=ds.tasks.find(t=>t.id==='fu-'+drop.input.id+'-'+dq.id), di=ds.inputs.find(i=>i.id===drop.input.id);
  ok('不做了會取消並記效果',dt?.status==='cancelled' && di.effects?.some(e=>e.targetId===dt.id && e.change),{dt,effects:di.effects});
  // 交易對象來自未完成的工作；不活躍交易及無效引用不得令題目轉換。
  const actorsState=state();
  actorsState.company.actors=actorsState.company.actors || [];
  actorsState.company.actors.push({id:'f09-active-actor',name:'Active actor'}, {id:'f09-other-actor',name:'Other actor'}, {id:'f09-merged-actor',name:'Merged actor',mergedInto:'f09-active-actor'}, {id:'row:f09-existing',name:'Row reference'});
  actorsState.tasks.push({id:'f09-active-deal',title:'Active deal',status:'planned',owner:'founder',actorIds:['f09-active-actor']});
  fs.writeFileSync(stateFile,JSON.stringify(actorsState,null,2));
  const active=await event([{...item('Actor active follow up',plus(-1),''),actors:['f09-active-actor','row:f09-existing','f09-missing','f09-merged-actor']}]);
  const aq=active.pack?.questions[0], activeList=await get('/api/asks'), activeSummary=activeList.packs.find(p=>p.id===active.pack?.id);
  ok('交易對象過期題轉換並計數及過濾無效引用',aq?.overdueFollowUp && JSON.stringify(aq.overdueFollowUp.actorIds)===JSON.stringify(['f09-active-actor']) && JSON.stringify(aq.options.map(o=>o.apply.op))===JSON.stringify(['followUpDone','followUpMove','followUpDrop']) && activeSummary?.counted===true && activeSummary.requiredLeft>0,{q:aq,summary:activeSummary});
  const other=await event([{...item('Actor unrelated follow up',plus(-1),''),actors:['f09-other-actor']}]);
  const oq=other.pack?.questions[0];
  ok('非交易對象過期題維持舊問法',oq && !oq.overdueFollowUp && JSON.stringify(oq.options.find(o=>o.apply?.op==='addFollowUp')?.apply.actorIds)===JSON.stringify(['f09-other-actor']),oq);
  const invalid=await event([{...item('Invalid actor follow up',plus(-1),''),actors:['row:f09-existing','f09-missing','f09-merged-actor']}]);
  const iq=invalid.pack?.questions[0];
  ok('無效及已合併對象被略去',iq && !iq.overdueFollowUp && iq.options.some(o=>o.apply?.op==='addFollowUp' && !('actorIds' in o.apply)),iq);
  const unrelated=await event([item('Unrelated follow up',plus(-1),'')]);
  const uq=unrelated.pack?.questions[0];
  ok('無關過期題維持舊問法',uq && !uq.overdueFollowUp && uq.options.some(o=>o.apply?.op==='addFollowUp'),uq);
  const later=await event([item('Future contact',plus(1))]);
  const original=later.pack.questions[0]; ok('放出時尚未過期',!original.overdueFollowUp && original.options.some(o=>o.apply?.op==='addFollowUp'),original);
  fs.writeFileSync(path.join(data,'founder','desk','sim-clock.json'),JSON.stringify({offsetMs:2*86400000}));
  await sleep(700); await event([],day);
  const scanned=pack(later.pack.id), sq=scanned.questions[0];
  ok('掃描轉換已放出題',!!sq.overdueFollowUp && sq.options.length===3 && lib.packHash(scanned)!==lib.packHash(later.pack),sq);
  await answer(scanned,'followUpDone',{result:'agreed'});
  const st=state().tasks.find(t=>t.id==='fu-'+later.input.id+'-'+sq.id);
  ok('掃描轉換後可完成',st?.status==='done' && st.outcome?.result==='agreed',st);
} catch (e) { results.push({name:'流程',pass:false,detail:String(e.stack||e)}); }
finally {
  if (server.exitCode === null && server.signalCode === null) { server.kill(); await new Promise(resolve=>server.once('exit',resolve)); }
  fs.writeFileSync(path.join(out,'server.log'),log);
}
// 另一個獨立資料夾與伺服器：確認單開啟時仍沿用原有跟進問法。
let sheetServer;
try {
  forgetPass(base);
  const checkPort = spawnSync('netstat', ['-ano', '-p', 'tcp'], { encoding: 'utf8', windowsHide: true });
  if (checkPort.status !== 0 || checkPort.error || checkPort.stdout.split(/\r?\n/).some(line => new RegExp(':' + port + '\\s+').test(line) && /LISTENING/i.test(line))) throw Error('確認單伺服器埠未能使用');
  const sheetData = path.join(out, 'sheet-data');
  fs.mkdirSync(sheetData, { recursive: true }); oldInstall(sheetData, proto); await certifyDirect(sheetData, proto, fake);
  sheetServer = spawn(process.execPath, [path.join(proto, 'server.mjs'), '--port', String(port)], { cwd: proto, env: { ...process.env, SOS_DATA: sheetData, SOS_ADAPTER: fake, SOS_SHEETS: '1', SOS_SIM: '1', SOS_NO_OPEN: '1', CZ_NO_WELCOME: '1' }, stdio: ['ignore','pipe','pipe'], windowsHide: true });
  let sheetLog=''; sheetServer.stdout.on('data',b=>{sheetLog+=b;}); sheetServer.stderr.on('data',b=>{sheetLog+=b;});
  await usePass(base);
  const sheetStateFile=path.join(sheetData,'ledger','state.json');
  const submitEvent=async (items)=>{
    fs.writeFileSync(path.join(sheetData,'fake-mode.txt'),'event:event-ok\n');
    fs.writeFileSync(path.join(sheetData,'replay-event.json'),JSON.stringify({summary:'Meeting update.',grade:'said',read:{summary:'Read the input.',highlights:[]},...(items.length?{}:{reason:'No changes.'}),contrasts:[],items}));
    const before=await seen(), res=await post('/api/intake',{kind:'note',type:'event',text:'Meeting update '+(++serial),date:plus(-3)});
    if(res.status!==202) throw Error('確認單事件收件 '+JSON.stringify(res));
    const run=await finished(before,r=>r.kind==='note'&&r.noteType==='event');
    if(run.state!=='done') throw Error('確認單事件失敗 '+JSON.stringify(run));
    const input=read(sheetStateFile).inputs.find(i=>i.id==='in-'+res.body.id);
    return {input,pack:input?.packId?read(path.join(sheetData,'asks',input.packId+'.json')):null};
  };
  await submitEvent([]);
  const ss=read(sheetStateFile), sm=ss.milestones.find(m=>m.status==='active') || ss.milestones[0];
  if(!sm) throw Error('確認單夾具缺里程碑'); sm.status='active'; fs.writeFileSync(sheetStateFile,JSON.stringify(ss,null,2));
  const made=await submitEvent([{kind:'followUp',target:'new',action:'Sheet follow up',date:plus(-1),station:sm.id,why:'Follow up.'}]);
  const sq=made.pack?.questions.find(q=>q.row?.kind==='followUp' || q.row?.op==='addFollowUp') || made.pack?.questions[0];
  ok('確認單跟進維持舊問法',made.pack?.type==='changeList' && sq?.ask==='Sheet follow up' && sq.row?.kind==='followUp' && sq.row?.op==='add' && !sq.overdueFollowUp,{pack:made.pack});
  const view=await get('/api/ask?id='+encodeURIComponent(made.pack.id));
  const answers=made.pack.questions.map(q=>({id:q.id,value:q.value,choice:'accept'}));
  const machine={format:'startup-os.ask-reply/0.1',pack:made.pack.id,confirmedAt:lib.localIso(),batch:answers.map(a=>a.id),answers,sheet:{basisDate:plus(-3),basisAssumed:false}};
  const head=['kind: ask-answer','ref: '+made.pack.id,'option: confirm','rev: 1','hash: '+view.hash,'batch: false','shownAt: '+lib.localIso()];
  const before=await seen(), reply=await post('/api/submit',{kind:'ask-answer',ref:made.pack.id,text:head.join('\n')+'\n\n```json\n'+JSON.stringify(machine)+'\n```\n'});
  if(reply.status!==200) throw Error('確認單作答 '+JSON.stringify(reply));
  const done=await finished(before,r=>r.kind==='ask'&&r.ref===made.pack.id);
  const task=read(sheetStateFile).tasks.find(t=>t.title==='Sheet follow up' || t.action==='Sheet follow up');
  ok('確認單確認後建立原期限工作',done.state==='done' && task?.dueAt===plus(-1),task);
} catch(e) { results.push({name:'確認單流程',pass:false,detail:String(e.stack||e)}); }
finally {
  if (sheetServer && sheetServer.exitCode === null && sheetServer.signalCode === null) { const exited=new Promise(resolve=>sheetServer.once('exit',resolve)); sheetServer.kill(); await exited; }
}
// 以獨立資料及明確關閉的開關驗證新事件出題。
let offServer;
try {
  forgetPass(base);
  const checkPort = spawnSync('netstat', ['-ano', '-p', 'tcp'], { encoding: 'utf8', windowsHide: true });
  if (checkPort.status !== 0 || checkPort.error || checkPort.stdout.split(/\r?\n/).some(line => new RegExp(':' + port + '\\s+').test(line) && /LISTENING/i.test(line))) throw Error('關閉開關的伺服器埠未能使用');
  const offData = path.join(out, 'off-data'); fs.mkdirSync(offData, { recursive: true }); oldInstall(offData, proto); await certifyDirect(offData, proto, fake);
  offServer = spawn(process.execPath, [path.join(proto, 'server.mjs'), '--port', String(port)], { cwd: proto, env: { ...process.env, SOS_DATA: offData, SOS_ADAPTER: fake, SOS_SHEETS: '0', SOS_FOLLOWUP_CONVERT: '0', SOS_SIM: '1', SOS_NO_OPEN: '1', CZ_NO_WELCOME: '1' }, stdio: ['ignore','pipe','pipe'], windowsHide: true });
  offServer.stdout.on('data', () => {}); offServer.stderr.on('data', () => {}); await usePass(base);
  const offStateFile = path.join(offData, 'ledger', 'state.json');
  const submitOff = async items => {
    fs.writeFileSync(path.join(offData, 'fake-mode.txt'), 'event:event-ok\n');
    fs.writeFileSync(path.join(offData, 'replay-event.json'), JSON.stringify({summary:'Meeting update.',grade:'said',read:{summary:'Read the input.',highlights:[]},...(items.length?{}:{reason:'No changes.'}),contrasts:[],items}));
    const before = await seen(), res = await post('/api/intake', {kind:'note',type:'event',text:'Switch off event '+(++serial),date:plus(-3)});
    if (res.status !== 202) throw Error('關閉開關事件收件失敗');
    const run = await finished(before, r => r.kind === 'note' && r.noteType === 'event');
    if (run.state !== 'done') throw Error('關閉開關事件處理失敗');
    const input = read(offStateFile).inputs.find(i => i.id === 'in-' + res.body.id);
    return input?.packId ? read(path.join(offData, 'asks', input.packId + '.json')) : null;
  };
  await submitOff([]);
  const stateOff = read(offStateFile), milestoneOff = stateOff.milestones.find(m => m.status === 'active') || stateOff.milestones[0];
  if (!milestoneOff) throw Error('關閉開關夾具缺里程碑'); milestoneOff.status = 'active'; fs.writeFileSync(offStateFile, JSON.stringify(stateOff));
  const result = await submitOff([{kind:'followUp',target:'new',action:'Switch off follow up',date:plus(-1),station:milestoneOff.id,why:'Follow up.'}]);
  const q = result?.questions[0];
  ok('F09 關閉時過期相關跟進維持舊問法', !!q && !q.overdueFollowUp && q.ask.includes('Switch off follow up') && q.ask.includes('是否加入日程') && q.options.some(o => o.apply?.op === 'addFollowUp'), q);
} catch (e) { results.push({name:'F09 關閉開關流程',pass:false,detail:String(e.stack||e)}); }
finally { if (offServer && offServer.exitCode === null && offServer.signalCode === null) { const exited = new Promise(resolve => offServer.once('exit', resolve)); offServer.kill(); await exited; } }
for (const r of results) console.log((r.pass?'PASS ':'FAIL ')+r.name+(r.pass?'':' '+JSON.stringify(r.detail)));
console.log(`${results.filter(r=>r.pass).length}/${results.length} passed`);
if(results.some(r=>!r.pass)) process.exitCode=1;
