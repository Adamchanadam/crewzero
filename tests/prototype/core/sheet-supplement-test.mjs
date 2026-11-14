import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const [protoArg, outArg] = process.argv.slice(2);
const proto=path.resolve(protoArg), out=path.resolve(outArg);
fs.mkdirSync(out,{recursive:true});
const build=await import(pathToFileURL(path.join(proto,'sheet-build.mjs')));
const ledger=await import(pathToFileURL(path.join(proto,'ledger-ops.mjs')));
const schema=createRequire(import.meta.url)(path.join(proto,'schema.js'));
const names=createRequire(import.meta.url)(path.join(proto,'names.js'));
const DIR={data:out,inbox:path.join(out,'inbox'),asks:path.join(out,'asks'),answers:path.join(out,'answers'),work:path.join(out,'work')};
for(const dir of Object.values(DIR)) fs.mkdirSync(dir,{recursive:true});
const copy=structuredClone, runs=[], source=fs.readFileSync(path.join(proto,'run.mjs'),'utf8');
const section=(a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i);assert(i>=0&&j>i);return source.slice(i,j);};
const when='2026-11-13T12:00:00+00:00';
let state={inputs:[{id:'in-original',file:'original.md',eventDate:'2026-11-12',status:'awaitingFounder',packId:'p1',files:[],effects:[],askedEventItemIds:['item']}],milestones:[{id:'m1',state:'active'}],tasks:[],company:{assumptions:[]}};
fs.writeFileSync(path.join(out,'original.md'),'標題\n\n原始內容'+ '甲'.repeat(4100)+'原文尾端');
const initial={id:'p1',type:'changeList',sheet:{inputId:'in-original'},questions:[{id:'r1',kind:'row',value:'accept',factKey:'x',row:{op:'add'}},{id:'r2',kind:'row',value:'accept',row:{op:'add'}}]};
const writeJSON=(file,value)=>fs.writeFileSync(file,JSON.stringify(value));
writeJSON(path.join(DIR.asks,'p1.json'),initial);
let sequence=0, aiFail=false, sent='', sentRows=[], checkedFiles=[];
const ctx={fs,path,DIR,ROOT:proto,NAMES:names,U:names.ui,loadState:()=>copy(state),saveState:s=>{state=copy(s);},
  parseReply:raw=>({machine:JSON.parse(raw)}), validDay:s=>/^\d{4}-\d{2}-\d{2}$/.test(s),localIso:()=>when,todayIso:()=>when.slice(0,10),
  sheetsOn:()=>true,loadPack:(_d,id)=>{const f=path.join(DIR.asks,id+'.json');return fs.existsSync(f)?JSON.parse(fs.readFileSync(f,'utf8')):null;},
  loadAnswers:()=>({answers:{}}),syncLedger:()=>{},writeJSON,registerInput:ledger.registerInput,recordReading:ledger.recordReading,
  newSandbox:()=>{const d=path.join(out,'sandbox'+(++sequence));fs.mkdirSync(path.join(d,'out'),{recursive:true});return d;},
  minuteDataPath:f=>path.join(out,f),
  attachmentRows:i=>(i.files||[]).map(f=>({name:path.basename(f),abs:path.join(out,f)})),
  eventTask:(_sb,_s,ev)=>{sent=ev.text;sentRows=ev.rows;},runAIStep:async(run,sb,label)=>{if(aiFail){ctx.finish(run,'failed','error');return;} await ctx.finishEvent(run,sb,label,[]);},
  checkEvent:(_out,input)=>(checkedFiles=input.files,{ok:true,ev:{summary:'已整理',actors:[]},items:[{kind:'followUp',itemId:'item',action:'跟進',date:'2026-11-25'}],followUpClues:[],unreadable:[],read:[],reason:'',minute:{entries:[],text:''},contrasts:[]}),
  recordOverviewNotes:()=>{},guardMinuteItems:items=>items,gateEventItems:(_s,_i,items)=>({items,notes:[],removedIds:[]}),rematchNewActorItems:(_s,items)=>items,
  factMergeItems:()=>{throw Error('不應與舊單去重');},writeFactSources:()=>{},rowsFromItems:build.rowsFromItems,rowsFromNotes:build.rowsFromNotes,markElsewhere:build.markElsewhere,buildSheet:build.buildSheet,autoConfirmable:build.autoConfirmable,
  mergeAcrossSheets:build.mergeAcrossSheets,
  openSheets:()=>[ctx.loadPack(DIR,state.inputs[0].packId)], newestEventDate:()=>undefined,stamp:()=>String(sequence),dayText:x=>x,
  placeTyped:packs=>packs.map(p=>{writeJSON(path.join(DIR.asks,p.id+'.json'),p);return {id:p.id,count:p.questions.length};}),
  closeFactReplacements:()=>{},step:()=>{},finish:(run,status,error)=>{run.state=status;run.error=error;runs.push(copy(run));},
  pushEvent:()=>{},clip:(x,n)=>String(x).slice(0,n),log:()=>{},recordOverviewNotes:()=>{},
  isMinutesFileName:()=>false,attachName:x=>x,rememberPreviousMinute:()=>{},handleSheetConfirm:()=>{},
};
vm.createContext(ctx);
vm.runInContext(section('async function handleEvent(', '// 附件檔名清單')+section('async function finishEvent(', '// 你確認真實事件')+'\nthis.handleEvent=handleEvent; this.finishEvent=finishEvent;',ctx);
let count=0;function check(label,fn){try{fn();count++;console.log('PASS '+label);}catch(e){process.exitCode=1;console.error('FAIL '+label+' '+e.stack);}}
async function submit(id,pack,text){state.inputs[0].corrections ||= []; state.inputs[0].corrections.push({at:when,how:'supplement',status:'running',runId:id});const run={id,ref:id,noteType:'event',replyFiles:['note.md'],steps:[],supplementInputId:'in-original'};await ctx.handleEvent(run,JSON.stringify({supplementOf:pack}),text,out);return run;}
fs.writeFileSync(path.join(DIR.inbox,'run1-note-event-file-1-proof.txt'),'附件內容');
const first=await submit('run1','p1','第一次補充');
const p1=ctx.loadPack(DIR,'p1'),p2=ctx.loadPack(DIR,state.inputs[0].packId);
check('成功刷新及原文補充',()=>{assert.equal(first.state,'done');assert(p1.questions.every(q=>q.closed===true&&q.revisedBy===p2.id));assert.equal(p2.sheet.revisionOf,'p1');assert.equal(p2.sheet.inputId,'in-original');assert.equal(state.inputs.length,1);assert.equal(state.inputs[0].corrections[0].status,'done');assert(sent.includes('原始內容')&&sent.includes('原文尾端')&&sent.includes('第一次補充'));assert.equal(sentRows.length,1);assert(checkedFiles.some(f=>f.endsWith('proof.txt')));});
const saved=copy(p2), status=state.inputs[0].status;aiFail=true;const fail=await submit('run-fail',p2.id,'失敗補充');aiFail=false;
check('失敗維持原單及輸入狀態',()=>{assert.deepEqual(ctx.loadPack(DIR,p2.id),saved);assert.equal(fail.state,'failed');assert(runs.some(r=>r.id==='run-fail'&&r.state==='failed'));assert.equal(state.inputs[0].corrections.find(c=>c.runId==='run-fail').status,'failed');assert.equal(state.inputs[0].status,status);});
await submit('run2',p2.id,'第二次補充');const p2closed=ctx.loadPack(DIR,p2.id),p3=ctx.loadPack(DIR,state.inputs[0].packId);
check('兩次補充版本相接及排除收起區',()=>{assert.equal(p3.sheet.revisionOf,p2.id);assert(p2closed.questions.every(q=>q.closed&&q.revisedBy===p3.id));assert(p1.questions.every(q=>q.revisedBy===p2.id));assert.equal([p1,p2closed].flatMap(p=>p.questions.filter(q=>q.closed&&!q.revisedBy)).length,0);assert(sent.includes('第一次補充')&&sent.includes('第二次補充')&&!sent.includes('失敗補充'));});
check('待決數字只計最新一張',()=>assert.equal(schema.countPending([p1,p2closed,p3],{}),1));
console.log(`${count}/4 passed`);

// 使用實際重試入口，模擬等待及帳本儲存失敗。
DIR.sandbox=path.join(out,'retry-sandboxes');fs.mkdirSync(DIR.sandbox,{recursive:true});
const retryStart=source.indexOf("        if (prev.noteType === 'event' || prev.noteType === 'doc') {",source.indexOf('} else if (retry) {'));
const retryEnd=source.indexOf("        if (!['order', 'adhoc', 'help']",retryStart);
assert(retryStart>0&&retryEnd>retryStart);
vm.runInContext('async function retryEvent21f(run,prev) {'+source.slice(retryStart,retryEnd)+'} this.retryEvent21f=retryEvent21f;',ctx);
const normalAI21f=ctx.runAIStep, normalTask21f=ctx.eventTask, normalSave21f=ctx.saveState;
ctx.eventTask=(sb,s,ev)=>{normalTask21f(sb,s,ev);fs.writeFileSync(path.join(sb,'event.md'),'## 創辦人原話\n'+ev.text);};
let previousSb21f=''; const normalSandbox21f=ctx.newSandbox;ctx.newSandbox=run=>{const sb=normalSandbox21f(run);previousSb21f=sb;return sb;};
ctx.runAIStep=async run=>ctx.finish(run,'waiting');
const waiting21f=await submit('wait21f',p3.id,'等待補充');waiting21f.kind='note';
fs.mkdirSync(path.join(DIR.sandbox,waiting21f.id),{recursive:true});fs.copyFileSync(path.join(previousSb21f,'event.md'),path.join(DIR.sandbox,waiting21f.id,'event.md'));
ctx.runAIStep=normalAI21f;const retry21f={id:'retry21f',steps:[]};await ctx.retryEvent21f(retry21f,waiting21f);
check('等待後重試沿用原輸入及補充',()=>{assert.equal(retry21f.state,'done');assert.equal(state.inputs.length,1);assert.equal(state.inputs[0].corrections.find(c=>c.runId==='wait21f').status,'done');assert(sent.includes('等待補充'));assert.equal(ctx.loadPack(DIR,state.inputs[0].packId).sheet.inputId,'in-original');});
const old21f=state.inputs[0].packId;let injected21f=false;
ctx.saveState=s=>{if(!injected21f&&s.inputs[0].corrections.some(c=>c.runId==='savefail21f'&&c.status==='done')){injected21f=true;throw Error('injected');}normalSave21f(s);};
const failed21f=await submit('savefail21f',old21f,'儲存失敗補充');failed21f.kind='note';
fs.mkdirSync(path.join(DIR.sandbox,failed21f.id),{recursive:true});fs.copyFileSync(path.join(previousSb21f,'event.md'),path.join(DIR.sandbox,failed21f.id,'event.md'));
const packCount21f=fs.readdirSync(DIR.asks).length;ctx.saveState=normalSave21f;
const recovered21f={id:'recovered21f',steps:[]};await ctx.retryEvent21f(recovered21f,failed21f);
check('出單後帳本失敗重試不重覆並收起舊單',()=>{assert(injected21f);assert.equal(failed21f.state,'failed');assert.equal(recovered21f.state,'done');assert.equal(fs.readdirSync(DIR.asks).length,packCount21f);assert(ctx.loadPack(DIR,old21f).questions.every(q=>q.closed));assert.equal(state.inputs[0].corrections.find(c=>c.runId==='savefail21f').status,'done');assert.equal(state.inputs.length,1);});

const oldClose21f=state.inputs[0].packId, normalWrite21f=ctx.writeJSON;let closeFail21f=false;
ctx.writeJSON=(file,value)=>{if(!closeFail21f&&file===path.join(DIR.asks,oldClose21f+'.json')){closeFail21f=true;throw Error('injected close');}normalWrite21f(file,value);};
const interruptedClose21f=await submit('closefail21f',oldClose21f,'收起失敗補充');interruptedClose21f.kind='note';
fs.mkdirSync(path.join(DIR.sandbox,interruptedClose21f.id),{recursive:true});fs.copyFileSync(path.join(previousSb21f,'event.md'),path.join(DIR.sandbox,interruptedClose21f.id,'event.md'));
const countClose21f=fs.readdirSync(DIR.asks).length;ctx.writeJSON=normalWrite21f;const retryClose21f={id:'retryclose21f',steps:[]};await ctx.retryEvent21f(retryClose21f,interruptedClose21f);
check('收起舊單失敗重試補收而不重覆出單',()=>{assert(closeFail21f);assert.equal(retryClose21f.state,'done');assert.equal(fs.readdirSync(DIR.asks).length,countClose21f);assert(ctx.loadPack(DIR,oldClose21f).questions.every(q=>q.closed));assert.equal(state.inputs[0].corrections.find(c=>c.runId==='closefail21f').status,'done');});

ctx.splitFounderRows=build.splitFounderRows;
ctx.handleSheetConfirm=()=>{};
state.inputs[0].via='debrief';const founderOld21f=state.inputs[0].packId;await submit('founder-supp21f',founderOld21f,'會後補充');
check('會後紀錄補充同樣分流普通行',()=>{const revised=ctx.loadPack(DIR,state.inputs[0].packId);assert.equal(revised.id,'ask-supp-founder-supp21f-fa');assert.equal(revised.sheet.revisionOf,founderOld21f);assert(ctx.loadPack(DIR,founderOld21f).questions.every(q=>q.closed));assert.equal(state.inputs[0].corrections.find(c=>c.runId==='founder-supp21f').status,'done');});
ctx.eventTask=normalTask21f;ctx.newSandbox=normalSandbox21f;


// 預寫後舊單的輸入指向改變時，仍須將原先預寫的一項標為失敗。
writeJSON(path.join(DIR.asks,'invalid-57.json'), {id:'invalid-57',sheet:{inputId:'missing-57'},questions:[]});
const invalid57=await submit('invalid-57-run','invalid-57','核對失敗');
check('核對失敗更新原先預寫項',()=>{assert.equal(invalid57.state,'failed');assert.equal(state.inputs[0].corrections.find(c=>c.runId==='invalid-57-run').status,'failed');});
