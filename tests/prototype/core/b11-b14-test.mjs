import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const [protoArg, outArg] = process.argv.slice(2);
const proto = path.resolve(protoArg), out = path.resolve(outArg);
fs.mkdirSync(out, { recursive: true });
const load = name => import(pathToFileURL(path.join(proto, name)));
const [confirm, build, item, people, terms, ledger, syncOps, money] = await Promise.all(['sheet-confirm.mjs', 'sheet-build.mjs', 'item-ops.mjs', 'people-ops.mjs', 'terms-ops.mjs', 'ledger-ops.mjs', 'sync-ops.mjs', 'money-lib.mjs'].map(load));
const { NEXT_ACTION_CLEAR, NEXT_ACTION_ALWAYS_CLEAR } = await load('next-action-lib.mjs');
const names = createRequire(import.meta.url)(path.join(proto, 'names.js'));
const { withdrawPlan: withdrawPlan48 } = await load('input-fix.mjs');
const SCHEMA = createRequire(import.meta.url)(path.join(proto, 'schema.js')), { RETURN_NAMES } = SCHEMA;
const read = name => JSON.parse(fs.readFileSync(fileURLToPath(new URL('../fixtures/changelist/' + name, import.meta.url)), 'utf8'));
const sample = read('sample-pack.json'), answers = read('sample-answers.json');
const copy = x => structuredClone(x), inputId = sample.sheet.inputId;
const baseline = () => ({ inputs: [{ id: inputId, eventDate: '2026-11-12', title: '會面', status: 'awaitingFounder', effects: [] }], events: [], tasks: [
  { id:'fu-in-2026-11-03-091455-120-q2', title:'跟進綠野咖啡店試飲回覆', dueAt:'2026-11-20', status:'active', basisDate:'2026-11-10' },
  { id:'fu-in-2026-11-05-140210-331-q1', title:'寄報價', dueAt:'2026-11-21', status:'active', basisDate:'2026-11-10' },
  { id:'fu-in-2026-11-08-100030-007-q1', title:'帶樣品豆去綠野咖啡店', status:'active', basisDate:'2026-11-10' }
], milestones:[{id:'m2',short:'第二站',state:'active',pathStatus:'confirmed'}], company:{ assumptions:[{id:'H1',text:'假設一',grade:'said',history:[{at:'x',by:'founder',how:'update',field:'grade',from:'guess',to:'said',actorId:'pr-a1',basisDate:'2026-11-10',basisAssumed:false,source:{kind:'op',id:'old'}}]}, {id:'H2',text:'假設二',grade:'said'}], actors:[{id:'pr-a1',name:'綠野',kind:'customer'}], nextExternalAction:{text:'約綠野咖啡店試飲',basisDate:'2026-11-10'} } });
let state, serial = 0, placed = [], result, lastRun;
const ctx = { NEXT_ACTION_CLEAR, NEXT_ACTION_ALWAYS_CLEAR, path, formatMoney:money.formatMoney, NAMES:names, U:names.ui, RETURN_NAMES, DIR:{ answers:out }, sheetPlan:confirm.sheetPlan, matchActorName: people.matchActorName, applyChange:item.applyChange, applyNewActor:people.applyNewActor, applyPeopleAnswer:people.applyPeopleAnswer, pnorm:people.norm, mixSpace:people.mixSpace, rematchOpenActorQuestions:()=>{}, ADVANCED:false, applyNewTerm:terms.applyNewTerm, nextActorId:people.nextActorId, followUpTaskId:ledger.followUpTaskId, loadPack:()=>null,
  loadState:()=>copy(state), saveState:s=>{state=copy(s);}, todayIso:()=> '2026-11-13', localIso:d=> d ? d.toISOString() : '2026-11-13T12:00:00+00:00', newestEventDate:ledger.newestEventDate,
  makeId:p=>p+'-test-'+(++serial), writeJSON:(f,x)=>fs.writeFileSync(f,JSON.stringify(x)),
  appendEvent:item.appendEvent, log:()=>{}, isSim:()=>false, stamp:()=> 'test', randomUUID:()=>String(++serial), activeMilestones:syncOps.activeMilestones,
  deriveActors:(_p,_m,a)=>a, loadPage:()=>({}), clip:(s,n)=>String(s).slice(0,n),
  eventPack:(_r,_s,i)=>({id:'ask-nad',realEvent:{inputId:i.id,date:i.eventDate},questions:[]}), placeTyped:ps=>{placed.push(...ps); return ps.map(p=>({id:p.id,count:p.questions.length}));},
  finish:(_r,status)=>{result=status;} };
Object.assign(ctx, { listPacks: () => [] });
ctx.findSheetHolder = build.findSheetHolder;
vm.createContext(ctx);
const source=fs.readFileSync(path.join(proto,'run.mjs'),'utf8'), start=source.indexOf('const eventGradeChange ='), end=source.indexOf('// 你確認真實事件',start);
const section=(a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i);assert(i>=0&&j>i);return source.slice(i,j);};
assert(start>=0&&end>start); vm.runInContext(section('const dayText =', 'const EV_RANK =')+section('function pushEvent(', 'function addEvent(')+section('const EV_RANK =', '// CrewZero 整理的會議紀錄')+section('const INPROG =', 'function secondProblem(')+source.slice(start,end)+'\nthis.handleSheetConfirm=handleSheetConfirm;',ctx);

let passed=0;
const check=(name,fn)=>{try{fn();passed++;console.log('PASS '+name);}catch(e){console.error('FAIL '+name+' '+e.stack);process.exitCode=1;}};
const execute=(p,a)=>ctx.handleSheetConfirm({id:'r-test'},p,a);
const one=row=>({id:'ask-b11',type:'changeList',sheet:{inputId,basisDate:'2026-11-12',basisAssumed:false},questions:[{id:'q1',kind:'row',effect:'tentative',row}]});
const accept={answers:{q1:{choice:'accept',value:'accept'}}};
const opts={now:'2026-11-13T12:00:00Z',side:{actorIds:['pr-a1'],extra:3}};
const change={kind:'todo',id:'t',how:'update',set:{title:'新'},source:{kind:'input',id:'in-side'},by:'founder',basisDate:'2026-11-12',basisAssumed:false};
const taskState=()=>({tasks:[{id:'t',title:'舊',basisDate:'2026-11-10',actorIds:['old']}],company:{}});
let applied=item.applyChange(taskState(),change,opts);
check('主欄 applied 同筆歷史保存旁欄及原值',()=>{const t=applied.state.tasks[0],h=t.history[0];assert.equal(t.title,'新');assert.deepEqual(t.actorIds,['pr-a1']);assert.deepEqual(h.side,{actorIds:['pr-a1'],extra:3});assert.deepEqual(h.sideFrom,{actorIds:['old'],extra:null});assert.equal(t.history.length,1);});
check('staleOnly 不寫旁欄',()=>{const r=item.applyChange(taskState(),{...change,basisDate:'2026-11-01'},opts);assert.equal(r.result,'staleOnly');assert.deepEqual(r.state.tasks[0].actorIds,['old']);});
check('needsFounder 不寫旁欄',()=>{const r=item.applyChange(taskState(),{...change,basisDate:'2026-11-10'},opts);assert.equal(r.result,'needsFounder');assert.deepEqual(r.state.tasks[0].actorIds,['old']);});
check('duplicate 不寫旁欄',()=>{const r=item.applyChange(applied.state,change,{...opts,side:{actorIds:['other']}});assert.equal(r.result,'duplicate');assert.deepEqual(r.state.tasks[0].actorIds,['pr-a1']);});
for(const bad of ['title','id','history']) check('拒絕不合法旁欄 '+bad,()=>assert.throws(()=>item.applyChange(taskState(),change,{...opts,side:{[bad]:1}}),e=>e.code==='CHANGE_INVALID'));
check('新增工作以同一筆歷史記旁欄',()=>{const r=item.applyChange({tasks:[]},{...change,how:'add',record:{id:'t',title:'新'}},{...opts});assert.deepEqual(r.state.tasks[0].history[0].sideFrom,{actorIds:null,extra:null});});
const misc={misc:[{id:'older',text:'一',status:'open',createdAt:'2026-10-28T13:00:00Z'},{id:'old',text:'二',status:'open',createdAt:'2026-10-29'},{id:'edge',text:'三',status:'open',createdAt:'2026-10-30'},{id:'new',text:'四',status:'open',createdAt:'2026-10-31'},{id:'dismissed',text:'五',status:'dismissed',createdAt:'2026-10-20'},{id:'prompted',text:'六',status:'open',createdAt:'2026-10-20',interviewPromptedAt:'2026-11-01'}]};
check('逾期雜項超過 14 日、排除已處理並由舊至新',()=>{assert.deepEqual(item.staleMisc(misc,'2026-11-13').map(x=>[x.id,x.days]),[['older',16],['old',15]]);});
check('雜項 itemList 保留統一狀態及建立日期',()=>{const m=item.itemList(misc,{today:'2026-11-13'}).find(x=>x.id==='old');assert.equal(m.status,'active');assert.equal(m.createdAt,'2026-10-29');});
const msrow={op:'close',kind:'milestone',target:'m2',field:'state',from:'active',to:'done',basisDate:'2026-11-12',basisAssumed:false,actorIds:[],parent:'ops'};
const prepare=()=>{state=baseline();state.company.actors.push({id:'pr-a2',name:'乙',kind:'customer',fromMilestoneIds:['m2']},{id:'pr-merged',mergedInto:'pr-a1'});placed=[];};
for(const [label,rowIds,inputIds,headerIds,expected] of [['行優先',['pr-a1','pr-merged','missing'],['pr-a2'],['pr-a2'],['pr-a1']],['輸入次之',[],['pr-a1'],['pr-a2'],['pr-a1']],['事件對象',[],[],['pr-a1'],['pr-a1']],['概覽後備',[],[],[],['pr-a2']]]) check('確認單完成對象 '+label,()=>{prepare();state.inputs[0].aboutActorIds=inputIds;const p=one({...msrow,actorIds:rowIds});p.sheet.actorIds=headerIds;execute(p,copy(accept));const m=state.milestones[0];assert.deepEqual(m.doneCounterpartIds,expected);assert.equal(m.history[0].side.doneInputId,inputId);assert.deepEqual(m.history[0].side.doneCounterpartIds,expected);});
check('完成對象略過已合併清單後採下一清單',()=>{prepare();state.inputs[0].aboutActorIds=['pr-a1'];const p=one({...msrow,actorIds:['pr-merged']});execute(p,copy(accept));assert.deepEqual(state.milestones[0].doneCounterpartIds,['pr-a1']);});
check('其他包仍有必答題時輸入等待確認',()=>{prepare();const other={id:'other',realEvent:{inputId},questions:[{id:'q',effect:'now'}]};Object.assign(ctx,{listPacks:()=>[{id:'other',open:1}],loadPack:()=>other,loadAnswers:()=>({answers:{}}),requiredLeft:(p,s)=>p.questions.filter(q=>q.effect==='now'&&!s.answers[q.id])});try{execute(one({...msrow}),copy(accept));assert.equal(state.inputs[0].status,'awaitingFounder');}finally{ctx.listPacks=()=>[];ctx.loadPack=()=>null;}});
check('其他確認單未答收支必答題時輸入等待確認',()=>{prepare();const other={id:'other',sheet:{inputId},questions:[{id:'q',kind:'money',row:{op:'add'}}]};Object.assign(ctx,{SCHEMA, listPacks:()=>[{id:'other',open:0}],loadPack:()=>other,loadAnswers:()=>({answers:{q:{}}})});try{execute(one({...msrow}),copy(accept));assert.equal(state.inputs[0].status,'awaitingFounder');}finally{ctx.listPacks=()=>[];ctx.loadPack=()=>null;}});
check('完成里程碑後的下一動作追問令輸入等待確認',()=>{prepare();state.company.nextExternalAction.milestoneId='m2';execute(one({...msrow}),copy(accept));const follow=placed.find(p=>p.questions.some(q=>q.id==='nad'));assert(follow);assert.equal(state.inputs[0].packId,follow.id);assert.equal(state.inputs[0].status,'awaitingFounder');});
check('臨時工作僅單一日期題才寫期限',()=>{const code=section("  if (pack.request?.type === 'adhoc' && pack.taskId === 'a-' + pack.request.noteId) {","  if (pack.help) {");for(const count of [1,2]){const task={},logs=[],questions=Array.from({length:count},(_,i)=>({id:'d'+i,kind:'date'}));const c={pack:{request:{type:'adhoc',noteId:'x'},taskId:'a-x',questions},acceptedAnswers:questions.map(q=>({id:q.id,value:'2026-12-01'})),validDay:SCHEMA.isDay,getTask:()=>task,upsertTask:x=>Object.assign(task,x),log:x=>logs.push(x)};vm.runInNewContext(code,c);assert.equal(task.dueAt,count===1?'2026-12-01':undefined);assert.equal(logs.length,count===2?1:0);}});
check('確認單假設旁欄在同一歷史',()=>{prepare();execute(one({op:'update',kind:'assumption',target:'H2',field:'grade',from:'said',to:'paid',basisDate:'2026-11-12',basisAssumed:false,actorIds:[],parent:'ops'}),copy(accept));const h=state.company.assumptions[1].history.at(-1);assert.equal(h.side.sourceId,inputId);assert.equal(h.side.status,'supported');assert.equal(h.side.changedAt,'2026-11-12');assert.equal(h.side.changedAtAssumed,null);});
check('確認單工作旁欄在同一歷史',()=>{prepare();execute(one({op:'update',kind:'followUp',target:state.tasks[0].id,field:'dueAt',from:'2026-11-20',to:'2026-11-27',basisDate:'2026-11-12',basisAssumed:false,actorIds:['pr-a1'],parent:'ops'}),copy(accept));const t=state.tasks[0];assert.deepEqual(t.actorIds,['pr-a1']);assert.deepEqual(t.history.at(-1).side.actorIds,['pr-a1']);assert.equal(t.history.length,1);});
check('確認單下一動作旁欄在同一歷史',()=>{prepare();state.company.nextExternalAction.pendingUpdate=true;execute(one({op:'update',kind:'nextAction',target:'next-action',field:'text',from:'約綠野咖啡店試飲',to:'新動作',basisDate:'2026-11-12',basisAssumed:false,actorIds:[],parent:'m2'}),copy(accept));const n=state.company.nextExternalAction,h=n.history.at(-1);assert.equal(n.milestoneId,'m2');assert.equal(n.basisFrom,inputId);assert(!('pendingUpdate' in n));assert.equal(h.side.pendingUpdate,null);assert.equal(h.sideFrom.pendingUpdate,true);});
check('換新動作撤回時還原旁欄及來源',()=>{prepare();const old={date:'2026-12-01',actorIds:['pr-a1'],minutesSource:{id:'mt1',line:'原句'},pendingUpdate:true,basisFrom:'old-input',milestoneId:'old-m'};Object.assign(state.company.nextExternalAction,copy(old));execute(one({op:'update',kind:'nextAction',target:'next-action',field:'text',from:'約綠野咖啡店試飲',to:'新動作',basisDate:'2026-11-12',basisAssumed:false,actorIds:[],parent:'m2'}),copy(accept));const n=state.company.nextExternalAction,h=n.history.at(-1);for(const k of ['date','actorIds','minutesSource','pendingUpdate']){assert(!Object.hasOwn(n,k));assert.deepEqual(h.sideFrom[k],old[k]);}assert.equal(n.basisFrom,inputId);assert.equal(h.sideFrom.basisFrom,'old-input');assert.equal(n.milestoneId,'m2');assert.equal(h.sideFrom.milestoneId,'old-m');assert.equal(h.by,'founder');const plan=withdrawPlan48(state,inputId,{opId:'op-62',today:'2026-11-13',now:'2026-11-13T12:00:00Z'});
const c=plan.changes.find(c=>c.kind==='nextAction');assert(c);const restored=item.applyChange(state,c,{now:'2026-11-13T12:00:00Z'}).state;Object.assign(restored.company.nextExternalAction,c.after.set);for(const k of c.after.unset)delete restored.company.nextExternalAction[k];for(const k of Object.keys(old))assert.deepEqual(restored.company.nextExternalAction[k],old[k]);});
check('補強不清日期及來源，只清待更新',()=>{prepare();Object.assign(state.company.nextExternalAction,{date:'2026-12-01',pendingUpdate:true,basisFrom:'old'});execute(one({op:'reinforce',kind:'nextAction',target:'next-action',field:'text',from:'約綠野咖啡店試飲',to:'約綠野咖啡店試飲',basisDate:'2026-11-12',basisAssumed:false,actorIds:[],parent:'ops'}),copy(accept));const n=state.company.nextExternalAction;assert.equal(n.date,'2026-12-01');assert(!Object.hasOwn(n,'pendingUpdate'));assert.equal(n.basisFrom,'old');});
check('重提已取消動作經歷史恢復',()=>{prepare();const cancelledAt='2026-11-11T12:00:00Z';Object.assign(state.company.nextExternalAction,{cancelledAt,basisFrom:'old-input'});execute(one({op:'update',kind:'nextAction',target:'next-action',field:'text',from:'約綠野咖啡店試飲',to:'約綠野咖啡店試飲',basisDate:'2026-11-12',basisAssumed:false,actorIds:[],parent:'ops'}),copy(accept));const n=state.company.nextExternalAction,h=n.history.at(-1);assert(!Object.hasOwn(n,'cancelledAt'));assert.equal(h.field==='cancelledAt'?h.from:h.sideFrom?.cancelledAt,cancelledAt);assert.equal(n.basisFrom,'old-input');});
check('自動補強清理歷史的執行者是 Zero',()=>{prepare();Object.assign(state.company.nextExternalAction,{date:'2026-12-01',pendingUpdate:true,basisFrom:'old'});ctx.handleSheetConfirm({id:'r-zero'},one({op:'reinforce',kind:'nextAction',target:'next-action',field:'text',from:'約綠野咖啡店試飲',to:'約綠野咖啡店試飲',basisDate:'2026-11-12',basisAssumed:false,actorIds:[],parent:'ops'}),copy(accept),{by:'zero'});const n=state.company.nextExternalAction;assert.equal(n.date,'2026-12-01');assert(!Object.hasOwn(n,'pendingUpdate'));assert.equal(n.basisFrom,'old');assert.equal(n.history.at(-1).by,'zero');});
check('同一輸入重處理同一說法不重複',()=>{prepare();const row={op:'reinforce',kind:'assumption',target:'H2',field:'grade',from:'said',to:'said',basisDate:'2026-11-12',basisAssumed:false,actorIds:['pr-a1'],parent:'ops'};const first=one(row);execute(first,copy(accept));const before=state.company.assumptions[1].history.filter(h=>h.voice&&h.source?.id===inputId);assert.equal(before.length,1);const retry=one(row);retry.id='ask-b11-reprocess';execute(retry,copy(accept));const after=state.company.assumptions[1].history.filter(h=>h.voice&&h.source?.id===inputId);assert.equal(after.length,1);assert.equal(after[0].actorId,'pr-a1');assert.equal(after[0].grade,'said');const dup=item.applyChange(state,{kind:'assumption',id:'H2',how:'reinforce',set:{grade:'said'},voiceOnly:true,actorId:'pr-a1',source:{kind:'input',id:inputId},by:'founder',basisDate:'2026-11-12',basisAssumed:false},{now:'2026-11-13T12:00:00Z'});assert.equal(dup.result,'duplicate');});
check('空處理清單的時間線包含輸入編號',()=>{prepare();execute(one({op:'misc',kind:'misc',target:'new',to:{text:'x'},actorIds:[]}),{answers:{q1:{choice:'skip',value:'skip'}}});assert(state.events.some(e=>e.relatedIds.includes(inputId)));});
Object.assign(ctx,{factMergeOn:()=>false,mergeInPlace:ledger.mergeInPlace,addEffect:ledger.addEffect,recordBasis:ledger.recordBasis,compareByDate:ledger.compareByDate,matchActorName:people.matchActorName});
vm.runInContext(section('function founderUpdatedAfter(', 'const EV_RANK ='),ctx);
vm.runInContext(section('function handleEventConfirm(', '/* ---------- 深化站點')+'\nthis.handleEventConfirm=handleEventConfirm;',ctx);
for(const [label,questionIds,inputIds,eventIds,expected] of [['題優先',['pr-a1','pr-merged'],['pr-a2'],['pr-a2'],['pr-a1']],['輸入次之',[],['pr-a1'],['pr-a2'],['pr-a1']],['事件對象',[],[],['pr-a1'],['pr-a1']],['概覽後備',[],[],[],['pr-a2']]]) check('舊路線完成對象 '+label,()=>{prepare();state.inputs[0].aboutActorIds=inputIds;const q={id:'q1',actorIds:questionIds,options:[{text:'yes',apply:{op:'markDone',id:'m2'}}]};ctx.handleEventConfirm({id:'legacy'},{id:'p',realEvent:{inputId,date:'2026-11-12',actors:eventIds},questions:[q]},{answers:{q1:{value:'yes'}}});assert.deepEqual(state.milestones[0].doneCounterpartIds,expected);});
check('舊路線完成對象略過失效候選並回退概覽',()=>{for(const [inputIds,expected] of [[['pr-a1'],['pr-a1']],[[],['pr-a2']]]){prepare();state.inputs[0].aboutActorIds=inputIds;const q={id:'q1',actorIds:['pr-merged','missing'],options:[{text:'yes',apply:{op:'markDone',id:'m2'}}]};ctx.handleEventConfirm({id:'legacy'},{id:'p',realEvent:{inputId,date:'2026-11-12'},questions:[q]},{answers:{q1:{value:'yes'}}});assert.deepEqual(state.milestones[0].doneCounterpartIds,expected);}});
check('舊路線新對象事件有對象編號',()=>{prepare();const candidate={name:'新對象',actorKind:'customer'};const q={id:'q1',kind:'choice',options:[{text:'add',apply:{op:'addActor',mode:'add',item:candidate}}]};ctx.handleEventConfirm({id:'legacy'},{id:'p',realEvent:{inputId,date:'2026-11-12'},questions:[q]},{answers:{q1:{value:'add'}}});const a=state.company.actors.find(x=>x.name==='新對象');assert(a);assert(state.events.some(e=>e.relatedIds.includes(a.id)));});
check('舊路線新名稱事件有名稱編號',()=>{prepare();const q={id:'q1',kind:'choice',options:[{text:'add',apply:{op:'addTerm',mode:'accept',item:{name:'新名稱',termKind:'product'}}}]};ctx.handleEventConfirm({id:'legacy'},{id:'p',realEvent:{inputId,date:'2026-11-12'},questions:[q]},{answers:{q1:{value:'add'}}});const t=state.company.terms.find(x=>x.name==='新名稱');assert(t);assert(state.events.some(e=>e.relatedIds.includes(t.id)));});
check('舊路線下一動作事件有 next-action',()=>{prepare();const q={id:'q1',options:[{text:'yes',apply:{op:'setNextExternalAction',text:'新動作',basisDate:'2026-11-12'}}]};ctx.handleEventConfirm({id:'legacy'},{id:'p',realEvent:{inputId,date:'2026-11-12'},questions:[q]},{answers:{q1:{value:'yes'}}});assert(state.events.some(e=>e.relatedIds.includes('next-action')));});
check('採納新工作關聯 run 及開工日期',()=>{const tasks=[],events=[];const card={id:'c1',status:'擬議',critique:'風險',test:{what:'測試',success:'成功',stop:'停止',by:'2026-12-01',founderAction:'批准',testBy:'approval'}};const c={DIR:{},brainSource:()=>'',matchDir:()=>out,readMatchFile:()=>({cards:[card]}),loadState:()=>({tasks:[],milestones:[]}),ADOPT_OPTS:{adopt:'adopt',test:'test',reject:'reject'},clip:(s,n)=>String(s).slice(0,n),upsertTask:t=>tasks.push(t),writeJSON:()=>{},path,saveMatch:()=>{},addEvent:e=>events.push(e),finish:()=>{},todayIso:()=> '2026-11-13'};vm.createContext(c);vm.runInContext(section('function applyAdoption(', '/* ---------- 顯示用白話版本')+'\nthis.fn=applyAdoption;',c);c.fn({id:'run-1',startedAt:'2026-11-10T22:00:00+00:00'},{id:'m1',topic:{title:'主題'}},{debate:{cards:['c1']},questions:[{id:'c-c1',effect:'now'}]},{answers:{'c-c1':{value:'adopt'}}});assert.equal(tasks.length,2);for(const t of tasks){assert.equal(t.source.kind,'run');assert.equal(t.source.id,'run-1');assert.equal(t.by,'zero');assert.equal(t.basisDate,'2026-11-10');assert.equal(t.basisAssumed,true);assert(events[0].relatedIds.includes(t.id));}assert(events[0].relatedIds.includes('run-1'));});
for (const kind of ['opportunities','checkup']) {
  try {
    const events=[], result = kind === 'checkup' ? {partial:false,weak:[{assumptionId:'H1',title:'弱位'}],unseen:[],notNow:[],industryCheck:[],summary:'完成',updatedAt:'2026-11-13'} : {partial:false,list:[{title:'商機'}],summary:'完成'};
    const c={ BRAIN_JOBS:{[kind]:{task:'task',out:'out.json',check:()=>({ok:true,result})}}, U:names.ui, NAMES:names, ROOT:proto, DIR:{sandbox:out,ledger:out}, path, fs:{mkdirSync(){},writeFileSync(){}}, pausedNow:()=>false, certified:()=>({host:{}}), writeCounterparts(){},writeBizContext(){},writeConfirmedPage(){},brainLedger:()=>({assumptions:[]}),readJSON:(_f,fallback)=>fallback,brainFile:()=>path.join(out,'brain.json'),feedbackFor:()=>[],webAccess:()=>'',rejectedOpportunities:()=>[],writeJSON(){},zeroPerformanceSummary:()=>({extensions:{rows:[]}}),datedTask(){},step(){},runAI:async()=>({ok:true}),rewriteOnce:async()=>{},localIso:()=> '2026-11-13T00:00:00Z',todayIso:()=> '2026-11-13',markBrokenLinks:async x=>x,offerCanvasSuggestion(){},offerOpportunities(){},offerDebate(){},loadState:()=>({company:{assumptions:[]}}),saveState(){},addEvent:e=>events.push(e),clip:(x,n)=>String(x).slice(0,n)};
    vm.createContext(c);vm.runInContext(section('async function brainStep(', '// 生意大腦放上待決事項')+'\nthis.fn=brainStep;',c);
    await c.fn({id:'run-'+kind},kind);
    assert(events.some(e=>e.relatedIds.includes('run-'+kind)));passed++;console.log('PASS '+kind+' 完成事件包含 run 編號');
  } catch(e) {process.exitCode=1;console.error('FAIL '+kind+' 完成事件 '+e.stack);}
}
check('撤回計劃須還原或列出工作對象旁欄',()=>{
  const fix = withdrawPlan48;
  const input='in-withdraw', initial={inputs:[{id:input,status:'processed',effects:[]}],company:{actors:[{id:'a1'}]},tasks:[{id:'t1',title:'跟進',status:'active',owner:'founder',dueAt:'2026-11-20',basisDate:'2026-11-01'}]};
  const change={kind:'todo',id:'t1',how:'update',set:{dueAt:'2026-11-25'},source:{kind:'input',id:input},by:'founder',basisDate:'2026-11-10',basisAssumed:false};
  const changed=item.applyChange(initial,change,{now:'2026-11-13T12:00:00Z',side:{actorIds:['a1']}}).state;
  const plan=fix(changed,input,{opId:'op-1',today:'2026-11-13',now:'2026-11-13T12:00:00Z'});
  assert(plan.affected.some(x=>x.id==='t1') || plan.changes.some(x=>x.id==='t1' && (x.after?.unset?.includes('actorIds') || Object.hasOwn(x.after?.set || {},'actorIds'))),'工作對象既未列入受影響清單，亦沒有還原');
});
console.log(passed+' 項通過');

// 下一個對外動作的時間線事件。
const actionRow64b = (from, to, parent = 'ops') => ({ op:'update', kind:'nextAction', target:'next-action', field:'text', from, to, basisDate:'2026-11-12', basisAssumed:false, actorIds:[], parent });
check('下一動作改變記錄決定及關聯里程碑，重試不重複',()=>{prepare();const p=one(actionRow64b('約綠野咖啡店試飲','新動作','m2')), a=copy(accept);execute(p,a);let events=state.events.filter(e=>e.type==='decision');assert.equal(events.length,1);assert.equal(events[0].title,'下一個對外動作改為：新動作');assert.deepEqual([...events[0].relatedIds],['next-action',inputId,'m2']);assert.deepEqual([...events[0].moduleIds],['now','paths']);execute(p,a);events=state.events.filter(e=>e.type==='decision');assert.equal(events.length,1);});
check('Zero 執行更新步驟時事件的執行者',()=>{prepare();const original=ctx.sheetPlan;ctx.sheetPlan=(...args)=>{const plan=original(...args);return {...plan,steps:plan.steps.map(step=>({...step,op:'reinforce'}))};};try{ctx.handleSheetConfirm({id:'r-zero'},one(actionRow64b('約綠野咖啡店試飲','自動新動作')),copy(accept),{by:'zero'});const events=state.events.filter(e=>e.type==='decision');assert.equal(events.length,1);assert.equal(events[0].actor,'zero');assert.equal(events[0].title,'下一個對外動作改為：自動新動作');}finally{ctx.sheetPlan=original;}});
check('現有 Zero 入口會擋一般更新',()=>{prepare();ctx.handleSheetConfirm({id:'r-zero'},one(actionRow64b('約綠野咖啡店試飲','自動新動作')),copy(accept),{by:'zero'});assert.equal(state.company.nextExternalAction.text,'約綠野咖啡店試飲');assert.equal(state.events.filter(e=>e.type==='decision').length,0);assert.equal(state.inputs[0].status,'awaitingFounder');});
check('同一下一動作補強不新增決定事件',()=>{prepare();execute(one({...actionRow64b('約綠野咖啡店試飲','約綠野咖啡店試飲'),op:'reinforce'}),copy(accept));assert.equal(state.events.filter(e=>e.type==='decision').length,0);});
check('重提已取消下一動作記錄決定',()=>{prepare();state.company.nextExternalAction.cancelledAt='2026-11-11T12:00:00Z';execute(one(actionRow64b('約綠野咖啡店試飲','約綠野咖啡店試飲')),copy(accept));assert(!Object.hasOwn(state.company.nextExternalAction,'cancelledAt'));const events=state.events.filter(e=>e.type==='decision');assert.equal(events.length,1);assert.equal(events[0].title,'下一個對外動作改為：約綠野咖啡店試飲');});
// 工作票 72：使用真正確認單執行器產生歷史，再驗證撤回與後續修改保護。
check('重提已取消動作後撤回還原取消及待更新',()=>{
  prepare(); const original='2026-11-11T12:00:00Z';
  Object.assign(state.company.nextExternalAction,{cancelledAt:original,pendingUpdate:true,basisFrom:'old-input'});
  execute(one(actionRow64b('約綠野咖啡店試飲','約綠野咖啡店試飲')),copy(accept));
  const n=state.company.nextExternalAction,h=n.history.find(x=>x.field==='pendingUpdate'&&x.source?.id===inputId);
  assert(h); assert.equal(h.sideFrom.cancelledAt,original);
  const p=withdrawPlan48(state,inputId,{opId:'op-72',today:'2026-11-13',now:'2026-11-13T12:00:00Z'});
  const c=p.changes.find(x=>x.kind==='nextAction'); assert(c); assert.equal(c.set.pendingUpdate,true); assert.equal(c.after.set.cancelledAt,original);
  const restored=item.applyChange(state,c,{now:'2026-11-13T12:00:00Z'}).state; Object.assign(restored.company.nextExternalAction,c.after.set); for(const key of c.after.unset) delete restored.company.nextExternalAction[key];
  assert.equal(restored.company.nextExternalAction.pendingUpdate,true); assert.equal(restored.company.nextExternalAction.cancelledAt,original); assert.equal(restored.company.nextExternalAction.text,'約綠野咖啡店試飲');
  const later=item.applyChange(state,{kind:'nextAction',id:'next-action',how:'correct',set:{text:'創辦人新動作'},source:{kind:'op',id:'op-later'},by:'founder',basisDate:'2026-11-13',basisAssumed:false},{now:'2026-11-13T13:00:00Z'}).state;
  const blocked=withdrawPlan48(later,inputId,{opId:'op-72',today:'2026-11-13',now:'2026-11-13T13:00:00Z'}); assert(!blocked.changes.some(x=>x.kind==='nextAction')); assert(blocked.affected.some(x=>x.id==='next-action'&&['changed','manual'].includes(x.why)));
});
check('補記較舊缺項使用補記字句及相同效果',()=>{prepare();state.company.nextExternalAction={};state.inputs.push({id:'newer-input',eventDate:'2026-11-13',status:'processed',via:'event'});execute(one(actionRow64b(null,'舊動作')),copy(accept));const events=state.events.filter(e=>e.type==='decision'), title=names.t('dpMissingDone',{d:'11 月 12 日',t:'舊動作'});assert.equal(events.length,1);assert.equal(events[0].title,title);assert.equal(state.inputs.find(i=>i.id===inputId).effects.find(e=>e.rowId==='q1').change,title);});

// 工作票 72：以真正的逐題處理及確認單執行器核對答案、紀錄和帳本。
try {
  prepare();
  const sheet72={id:'ask-72',type:'changeList',title:'測試確認單',sheet:{inputId,basisDate:'2026-11-12',basisAssumed:false},questions:state.tasks.map((t,i)=>({id:'r'+(i+1),kind:'row',ask:t.title,value:'accept',effect:'tentative',row:{op:'update',kind:'followUp',target:t.id,field:'dueAt',from:t.dueAt||null,to:'2026-12-0'+(i+1),basisDate:'2026-11-12',basisAssumed:false,actorIds:[],parent:'ops'}}))};
  sheet72.questions[1].closed={status:'superseded',reasonKey:'newerSheet',by:{packId:'newer',qId:'r2'}};
  const reply72={ok:true,head:{kind:'ask-answer',ref:sheet72.id,hash:'hash'},machine:{answers:sheet72.questions.map(q=>({id:q.id,value:'accept',choice:'accept'}))}};
  const decisions72=path.join(out,'decisions-72.jsonl'); fs.writeFileSync(path.join(out,'reply-72.md'),'');
  Object.assign(ctx,{fs,DIR:{...ctx.DIR,replies:out,ledger:out},parseFounderReply:()=>reply72,replyVia:()=>'',loadPack:()=>sheet72,loadAnswers:()=>({answers:{}}),validateAskReply:()=>({ok:true}),packHash:()=> 'hash',readJSON:()=>({}),validDay:SCHEMA.isDay,requiresFounderAnswer:()=>false,hasAnswer:()=>true,showAns:(_q,v)=>v,archive:()=>{},appendLog:(_d,entries)=>fs.writeFileSync(decisions72,entries.map(e=>JSON.stringify(e)).join('\n')+'\n'),markUnknowns:()=>{},requiredLeft:()=>[],PACK_TYPES:SCHEMA.PACK_TYPES,packTypeOf:SCHEMA.packTypeOf,PACK_HANDLERS:{handleSheetConfirm:ctx.handleSheetConfirm},step:()=>{}});
  vm.runInContext(section('async function handleAsk(', '// 你嘅現實行動')+'\nthis.handleAsk72=handleAsk;',ctx);
  await ctx.handleAsk72({id:'run-72'},'reply-72.md');
  const stored72=JSON.parse(fs.readFileSync(path.join(out,'ask-72.json'),'utf8'));
  const logged72=fs.readFileSync(decisions72,'utf8').trim().split('\n').map(JSON.parse);
  assert.deepEqual(Object.keys(stored72.answers).sort(),['r1','r3']); assert.deepEqual(logged72.map(x=>x.qid).sort(),['r1','r3']);
  assert.equal(state.tasks[0].dueAt,'2026-12-01'); assert.equal(state.tasks[1].dueAt,'2026-11-21'); assert.equal(state.tasks[2].dueAt,'2026-12-03');
  passed++; console.log('PASS 已收起行不記答案及決定，其餘兩行照常寫入帳本');
} catch(e) { process.exitCode=1; console.error('FAIL 已收起行接線 '+e.stack); }
