import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { oldInstall } from '../fixtures/old-install.mjs';
import { pinInterviewDay } from '../lib/interview-pin.mjs';
import { usePass } from '../lib/testkit.mjs';

const [protoArg, outArg, port, adapterArg] = process.argv.slice(2);
const proto = path.resolve(protoArg), out = path.resolve(outArg), adapter = path.resolve(adapterArg);
// 埠由呼叫者分配（run-all 每組 20 個埠）；只核對是有效埠號。
if (!Number.isInteger(Number(port)) || Number(port) < 1025 || Number(port) > 64999 || fs.existsSync(out)) throw Error('invalid port or occupied output');
fs.mkdirSync(out, { recursive: true });
const N = createRequire(import.meta.url)(path.join(proto, 'names.js'));
const lib = await import(pathToFileURL(path.join(proto, 'ask-lib.mjs')));
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const results = [];
const ok = (name, pass, detail) => results.push({ name, pass: !!pass, detail });
const day = lib.localIso().slice(0, 10);
const plus = n => { const d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0,10); };

async function suite(enabled, ordinal) {
  const listenPort = Number(port) + (enabled ? 0 : 1);
  if (listenPort < 1025 || listenPort > 64999) throw Error('invalid secondary port');
  const data = path.join(out, enabled ? 'on' : 'off');
  for (const d of ['company','ledger']) fs.mkdirSync(path.join(data,d),{recursive:true});
  oldInstall(data, proto);
  const childEnv = { ...process.env, SOS_DATA:data, SOS_ADAPTER:adapter };
  // 關閉組驗證舊路線。
  if (enabled) childEnv.SOS_SHEETS = '1'; else childEnv.SOS_SHEETS = '0';
  const srv = spawn(process.execPath,[path.join(proto,'server.mjs'),'--port',String(listenPort)],{cwd:proto,env:childEnv,stdio:['ignore','pipe','pipe']});
  let log=''; srv.stdout.on('data', d => { log += d; }); srv.stderr.on('data', d => { log += d; });
  const base=`http://127.0.0.1:${listenPort}`;
  const get=async p => (await fetch(base+p)).json();
  const post=async (p, body) => { const r=await fetch(base+p,{method:'POST',headers:{'Content-Type':'application/json',Origin:base},body:JSON.stringify(body)}); return {status:r.status,body:await r.json()}; };
  async function until(fn, ms=40000) { const start=Date.now(); while(Date.now()-start<ms) { try { const v=await fn(); if(v) return v; } catch {} await wait(300); } throw Error('timeout'); }
  const stateFile=path.join(data,'ledger','state.json'), state=()=>JSON.parse(fs.readFileSync(stateFile,'utf8'));
  const writeState=x=>fs.writeFileSync(stateFile,JSON.stringify(x,null,2));
  const pack=id=>JSON.parse(fs.readFileSync(path.join(data,'asks',id+'.json'),'utf8'));
  const runs=async()=> (await get('/api/status')).runs;
  const complete=async (seen,pred)=>until(async()=> (await runs()).find(r=>!seen.has(r.id)&&pred(r)&&['done','failed'].includes(r.state)));
  const seen=async()=>new Set((await runs()).map(r=>r.id));
  let eventSerial = 0;
  async function event(items,text='Alice Alpha Bob Beta met today.',aboutActorIds=[]) {
    text += ' ' + (++eventSerial);
    fs.writeFileSync(path.join(data,'fake-mode.txt'),'event:event-ok\n');
    fs.writeFileSync(path.join(data,'replay-event.json'),JSON.stringify({summary:'Meeting update.',grade:'said',read:{summary:'Read the input.',highlights:[]},...(items.length ? {} : {reason:'No changes.'}),contrasts:[],items}));
    const before=await seen(), submitted=await post('/api/intake',{kind:'note',type:'event',text,date:day,...(aboutActorIds.length ? {aboutActorIds} : {})});
    if(submitted.status!==202) throw Error('submit '+JSON.stringify(submitted));
    const run=await complete(before,r=>r.kind==='note'&&r.noteType==='event');
    if(run.state!=='done') throw Error('event failed '+JSON.stringify(run));
    const input=state().inputs.find(i=>i.id==='in-'+submitted.body.id);
    return {run,input,pack:input.packId?pack(input.packId):null};
  }
  async function answer(p) {
    const before=await seen();
    const view=await get('/api/ask?id='+encodeURIComponent(p.id));
    const answers=p.questions.map(q=>({id:q.id,value:q.value,choice:'accept'}));
    const machine={format:'startup-os.ask-reply/0.1',pack:p.id,confirmedAt:lib.localIso(),batch:p.questions.map(q=>q.id),answers};
    const head=['kind: ask-answer','ref: '+p.id,'option: confirm','rev: 1','hash: '+view.hash,'batch: false','shownAt: '+lib.localIso()];
    const reply=await post('/api/submit',{kind:'ask-answer',ref:p.id,text:head.join('\n')+'\n\n```json\n'+JSON.stringify(machine)+'\n```\n'});
    if(reply.status!==200) throw Error('answer '+JSON.stringify(reply));
    const result=await complete(before,r=>r.kind==='ask'&&r.ref===p.id);
    if(result.state!=='done') throw Error('answer failed '+JSON.stringify(result));
  }
  try {
    await until(async()=>{try{return (await fetch(base+'/')).ok;}catch{return false;}},15000);
    await usePass(base);
    await post('/api/setup',{action:'certify',host:'test'});
    const cert=await until(async()=>{const s=await get('/api/setup');return s.certify&&s.certify.state!=='running'?s.certify:null;});
    if(cert.state!=='passed') throw Error('certification '+cert.state);
    await event([]);
    const initial=state();
    // 每週訪問日視乎開跑當日是星期幾，可能在第一次事件時已放出訪問包；同一假設說法會併入訪問題，令確認單沒有該行。
    // 固定訪問日，並逐一刪除本測試世界內已放出的訪問包及同名答案檔。
    pinInterviewDay(initial, data);
    initial.tasks.push({id:'t-b19',title:'Pending call',status:'active',owner:'founder',dueAt:plus(5),basisDate:plus(-3),actorIds:[]});
    initial.company.actors.push({id:'a-b19',name:'Existing Actor',kind:'customer',role:'Old Role',roleBasisDate:plus(-3),email:'private@example.test',phone:'12345678'});
    writeState(initial);
    const assumption=state().company.assumptions[0];
    const list=[{kind:'assumption',target:assumption.id,grade:'did',why:'Evidence.'},{kind:'followUp',target:'missing',action:'Call',date:plus(2),why:'Next.'},{kind:'unknown',text:'Unknown'},{kind:'taskDone',target:'t-b19',why:'Complete.'},{kind:'happened',target:'new',title:'Distinct event',date:day,why:'Occurred.'}];
    // 開關關閉時舊路線照 0.44.0：未知種類會叫 AI 修正一次（另見真實事件測試），故關閉組不放未知種類。
    if(!enabled) list.splice(list.findIndex(x=>x.kind==='unknown'),1);
    const first=await event(list);
    const ledger=JSON.parse(fs.readFileSync(path.join(data,'sandbox',first.run.id,'ledger.json'),'utf8'));
    const actor=ledger.items.find(x=>x.id==='a-b19');
    ok('ledger '+ordinal, ['milestones','assumptions','nextExternalAction','actors','terms','items'].every(k=>Object.hasOwn(ledger,k)) && actor && !('email' in actor) && !('phone' in actor),ledger);
    const missingLegacy=await event([{kind:'followUp',sameAsTask:'missing',action:'Missing legacy',date:plus(2),why:'Next.'}]);
    const validTarget=await event([{kind:'followUp',target:'t-b19',action:'Pending call',date:plus(3),why:'Next.'}]);
    const missingTarget=await event([{kind:'followUp',target:'missing',action:'Missing target',date:plus(2),why:'Next.'}]);
    const explicitNew=await event([{kind:'followUp',target:'new',sameAsTask:'t-b19',action:'Explicit new',date:plus(2),why:'Next.',sourceQuote:'Unverified quote'}]);
    const isNew = e => enabled ? e.pack?.questions.some(q=>q.row.kind==='followUp' && q.row.op==='add') : e.pack?.questions.some(q=>q.options?.some(o=>o.apply?.op==='addFollowUp'));
    const isMatched = e => enabled ? e.pack?.questions.some(q=>q.row.kind==='followUp' && q.row.target==='t-b19') : e.pack?.questions.some(q=>q.options?.some(o=>JSON.stringify(o.apply||{}).includes('t-b19')));
    ok('follow-up targets '+ordinal, isNew(missingLegacy) && isNew(missingTarget) && isNew(explicitNew) && isMatched(validTarget),{missingLegacy,missingTarget,explicitNew,validTarget});
    if(enabled) {
      ok('unverified quote omitted',explicitNew.pack?.questions.some(q=>q.row.kind==='followUp' && !q.row.sourceQuote),explicitNew.pack);
      const q=first.pack?.questions || [], kinds=q.map(x=>x.row.kind), reasons=q.filter(x=>x.row.kind==='misc').map(x=>x.row.to.reason).sort();
      const job=JSON.parse(fs.readFileSync(path.join(data,'sandbox',first.run.id,'job.json'),'utf8'));
      ok('item checks and no retry', ['assumption','taskDone','happened'].every(k=>kinds.includes(k)) && JSON.stringify(reasons)===JSON.stringify(['noKind']) && kinds.includes('followUp') && job.type==='event', {kinds,reasons,job});
      const rejectedName=await event([{kind:'newActor',target:'new',name:'Absent Person',actorKind:'customer',why:'Missing.'}]);
      ok('rejected actor name retained',rejectedName.pack?.questions.some(q=>q.row.kind==='misc' && q.row.to.text==='Absent Person'),rejectedName.pack);
      const badMoney=await event([{kind:'money',target:'a-b19',what:'Purchase'}]);
      ok('rejected money recorded',badMoney.input.moneyNotRecorded===1 && badMoney.pack?.questions.some(q=>q.row.kind==='misc' && q.row.to.text==='Purchase'),badMoney);
      const noWhy=await event([{kind:'misc',text:'No reason'},{kind:'happened',title:'No reason event'}]);
      ok('new kinds require why',noWhy.pack?.questions.filter(q=>q.row.kind==='misc' && q.row.to.reason==='badShape').length===2,noWhy.pack);
      const inactive=state(); inactive.company.actors.push({id:'a-inactive',name:'Inactive',status:'inactive',role:'Old'}); writeState(inactive);
      const inactiveResult=await event([{kind:'actorUpdate',target:'a-inactive',role:'New',why:'Update.'},{kind:'followUp',target:'new',action:'Inactive follow',date:plus(2),actors:['a-inactive'],why:'Follow.'}]);
      ok('inactive actor rejected and link dropped',inactiveResult.pack?.questions.some(q=>q.row.kind==='misc' && q.row.to.reason==='unknownRef') && inactiveResult.input.droppedLinks?.some(x=>x.ref==='a-inactive'),inactiveResult);
      const sameAssumption=state().company.assumptions[1];
      const reinforced=await event([{kind:'assumption',target:sameAssumption.id,grade:sameAssumption.grade||'guess',why:'Same evidence.'}]);
      ok('assumption reinforce', reinforced.pack?.questions.some(q=>q.row.kind==='assumption'&&q.row.op==='reinforce'),reinforced.pack);
      const multiple=await event([{kind:'newActor',target:'new',name:'Alice Alpha',actorKind:'customer',why:'Met Alice.'},{kind:'newActor',target:'new',name:'Bob Beta',actorKind:'partner',why:'Met Bob.'},{kind:'followUp',target:'new',action:'Send details',date:plus(2),actors:['row:r2'],why:'Send details.'}]);
      const qs=multiple.pack?.questions||[], actors=qs.filter(q=>q.row.kind==='newActor'), bob=actors.find(q=>q.row.to.name==='Bob Beta'), follow=qs.find(q=>q.row.kind==='followUp');
      const linked=actors.length===2 && bob && follow?.row.actorIds.includes('row:'+bob.id);
      if(linked) await answer(multiple.pack);
      const after=state(), found=after.company.actors.find(a=>a.name==='Bob Beta'), task=after.tasks.find(t=>t.fromInput===multiple.input.id);
      ok('two actors and row mapping',linked && found && task?.actorIds.includes(found.id),{qs,found,task});
      const update=await event([{kind:'actorUpdate',target:'a-b19',role:'New Role',why:'Role changed.'}]);
      const updateRow=update.pack?.questions.find(q=>q.row.kind==='actorUpdate');
      if(updateRow) await answer(update.pack);
      const updated=state().company.actors.find(a=>a.id==='a-b19');
      ok('actor update',updateRow?.row.op==='update' && updated.role==='New Role' && updated.history?.length, {updateRow,updated});
      const reinforce=await event([{kind:'actorUpdate',target:'a-b19',role:'New Role',why:'Same role.'}]);
      ok('actor reinforce',reinforce.pack?.questions.some(q=>q.row.kind==='actorUpdate'&&q.row.op==='reinforce'),reinforce.pack);
      const badLinks=await event([{kind:'newActor',target:'new',name:'Absent Person',actorKind:'customer',why:'Missing.'},{kind:'followUp',target:'new',action:'Send details',date:plus(3),actors:['row:r1','absent'],why:'Follow up.'}], 'Alice Alpha Bob Beta met today.', ['a-b19']);
      const dl=state().inputs.find(i=>i.id===badLinks.input.id)?.droppedLinks||[];
      ok('rejected actor and invalid link',badLinks.pack?.questions.some(q=>q.row.kind==='misc'&&q.row.to.reason==='badShape') && dl.some(x=>x.index===1&&x.ref==='row:r1') && dl.some(x=>x.index===1&&x.ref==='absent'),{pack:badLinks.pack,dl});
      fs.writeFileSync(path.join(data,'replay-event.json'),JSON.stringify({summary:'Supplement.',read:{summary:'Read the input.',highlights:[]},reason:'No changes.',items:[]}));
      const beforeSupplement=await seen(), supplement=await post('/api/intake',{kind:'note',type:'event',text:'Supplement details.',supplementOf:badLinks.pack.id});
      if(supplement.status!==202) throw Error('supplement '+JSON.stringify(supplement));
      const supplementRun=await complete(beforeSupplement,r=>r.kind==='note'&&r.noteType==='event');
      const supplementText=fs.readFileSync(path.join(data,'sandbox',supplementRun.id,'event.md'),'utf8');
      ok('supplement retains explicit actor',supplementRun.state==='done' && supplementText.includes('Existing Actor（a-b19）'),supplementRun);

      const expanded=state();
      for(let i=0;i<155;i++) expanded.tasks.push({id:'extra-'+i,title:i===154?'Focus Task':'Task '+i,status:'active',owner:'founder',dueAt:plus(180),actorIds:[]});
      writeState(expanded);
      const limited=await event([],'Focus Task and Existing Actor.', ['a-b19']);
      const limitedDir=path.join(data,'sandbox',limited.run.id), limitedLedger=JSON.parse(fs.readFileSync(path.join(limitedDir,'ledger.json'),'utf8'));
      const eventText=fs.readFileSync(path.join(limitedDir,'event.md'),'utf8');
      ok('事件背景有有效產生時間', typeof limitedLedger.asOf?.generatedAt === 'string' && Number.isFinite(Date.parse(limitedLedger.asOf.generatedAt)));
      ok('cap priority and explicit actor',limitedLedger.items.length===150 && limitedLedger.itemsOmitted>0 && limitedLedger.items.some(x=>x.id==='extra-154') && limitedLedger.items.some(x=>x.id==='a-b19') && eventText.includes('- 這次輸入關於：Existing Actor（a-b19）；這次交回的 `actors` 用這個編號，不要以名稱另找。'),{count:limitedLedger.items.length,omitted:limitedLedger.itemsOmitted});

    } else {
      const ignored=await event([{kind:'happened',target:'new',title:'Ignored',why:'Occurred.'}]);
      // 0.44.0 舊路線：未知種類照舊叫 AI 修正一次（工作票 35c），由真實事件測試覆蓋；這裏只驗新種類靜默略過。
      ok('switch off ignored items need no reason',ignored.run.state==='done' && JSON.parse(fs.readFileSync(path.join(data,'sandbox',ignored.run.id,'job.json'),'utf8')).type==='event',{ignored});
      const q=first.pack?.questions||[];
      ok('switch off legacy',first.run.state==='done' && first.pack?.realEvent && q.length>0 && q.every(x=>!['taskDone','happened','misc','actorUpdate'].includes(x.row?.kind)), first.pack);
    }
  } catch(e) { ok('suite '+ordinal,false,String(e.stack||e)); }
  finally { if (srv.exitCode === null) { srv.kill(); await new Promise(resolve=>srv.once('exit',resolve)); } fs.writeFileSync(path.join(out,`server-${ordinal}.log`),log); }
}
await suite(true,'on');
await suite(false,'off');
for(const r of results) console.log((r.pass?'PASS ':'FAIL ')+r.name+(r.pass?'':' '+JSON.stringify(r.detail).slice(0,1500)));
console.log(`${results.filter(r=>r.pass).length}/${results.length} passed`);
if(results.some(r=>!r.pass)) process.exitCode=1;
