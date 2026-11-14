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
const { evidenceMode } = await load('evidence-ops.mjs');
const names = createRequire(import.meta.url)(path.join(proto, 'names.js'));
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
const ctx = { NEXT_ACTION_CLEAR, NEXT_ACTION_ALWAYS_CLEAR, evidenceMode, path, formatMoney:money.formatMoney, NAMES:names, U:names.ui, RETURN_NAMES, DIR:{ answers:out }, sheetPlan:confirm.sheetPlan, matchActorName: people.matchActorName, applyChange:item.applyChange, applyNewActor:people.applyNewActor, applyPeopleAnswer:people.applyPeopleAnswer, pnorm:people.norm, mixSpace:people.mixSpace, rematchOpenActorQuestions:()=>{}, ADVANCED:false, applyNewTerm:terms.applyNewTerm, nextActorId:people.nextActorId, followUpTaskId:ledger.followUpTaskId, loadPack:()=>null,
  loadState:()=>copy(state), saveState:s=>{state=copy(s);}, todayIso:()=> '2026-11-13', localIso:d=> d ? d.toISOString() : '2026-11-13T12:00:00+00:00', newestEventDate:ledger.newestEventDate,
  makeId:p=>p+'-test-'+(++serial), writeJSON:(f,x)=>fs.writeFileSync(f,JSON.stringify(x)),
  appendEvent:item.appendEvent, log:()=>{}, isSim:()=>false, stamp:()=> 'test', randomUUID:()=>String(++serial), activeMilestones:syncOps.activeMilestones,
  deriveActors:(_p,_m,a)=>a, loadPage:()=>({}), clip:(s,n)=>String(s).slice(0,n),
  eventPack:(_r,_s,i)=>({id:'ask-nad',realEvent:{inputId:i.id,date:i.eventDate},questions:[]}), placeTyped:ps=>{placed.push(...ps); return ps.map(p=>({id:p.id,count:p.questions.length}));},
  finish:(_r,status)=>{result=status;} };
// 工作票 52：確認單收支行計重複提示，用真比對函數；帳本收支以空清單代替。
Object.assign(ctx, { duplicateHints: money.duplicateHints, duplicateSourceOf: money.duplicateSourceOf, dupPool: () => [] });
Object.assign(ctx, { listPacks: () => [] });
ctx.findSheetHolder = build.findSheetHolder;
vm.createContext(ctx);
const source=fs.readFileSync(path.join(proto,'run.mjs'),'utf8'), start=source.indexOf('const eventGradeChange ='), end=source.indexOf('// 你確認真實事件',start);
const section=(a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i);assert(i>=0&&j>i);return source.slice(i,j);};
assert(start>=0&&end>start); vm.runInContext(section('const dayText =', 'const EV_RANK =')+section('function pushEvent(', 'function addEvent(')+section('const EV_RANK =', '// CrewZero 整理的會議紀錄')+section('const INPROG =', 'function secondProblem(')+source.slice(start,end)+'\nthis.handleSheetConfirm=handleSheetConfirm;',ctx);
let count=0; const check=(name,fn)=>{try{fn();count++;console.log('PASS '+name);}catch(e){console.error('FAIL '+name+' '+e.stack);process.exitCode=1;}};
const execute=(p,a,by='founder')=>{ lastRun={id:'test'}; return ctx.handleSheetConfirm(lastRun,p,a,{by}); };
state=baseline(); let store=copy(answers); execute(sample,store); const sampleSummary=lastRun.result.summary;
check('樣本逐行寫入及略過',()=>{ assert.deepEqual([...store.sheetResult.applied].sort(),['r1','r10','r11','r2','r3','r4','r5','r6','r7','r8','r9'].sort()); assert(store.sheetResult.skipped.includes('r12')); assert.equal(state.inputs[0].status,'processed'); assert.equal(result,'done'); });
check('新對象先寫入及等候對象',()=>{ const id=people.nextActorId(inputId,'r6'), task=state.tasks.find(x=>x.id===ledger.followUpTaskId(inputId,'r7')); assert(state.company.actors.some(x=>x.id===id)); assert(task.actorIds.includes(id)); assert.equal(task.waitFor.actorId,id); assert.equal(task.waitFor.who,'陳小姐'); });
check('歷史、回饋及輸入時間線',()=>{ assert.equal(state.tasks[0].history.filter(h=>h.field!=='actorIds').length,1); assert(state.tasks[0].history.filter(h=>h.field==='actorIds').length<=1); assert.equal(state.inputs[0].effects.length,12); assert(state.inputs[0].effects.every(e=>e.packId===sample.id&&e.rowId&&e.how&&e.targetId)); assert.equal(state.events.filter(e=>e.type==='input' && e.moduleIds?.includes('inputs') && !e.moduleIds?.includes('evidence')).length,1); });
const sampleEffects = copy(state.inputs[0].effects);
check('確認單每行回饋有字句並沿用舊路線',()=>{
  const byRow = id => sampleEffects.find(e=>e.rowId===id).change;
  assert(sampleEffects.every(e=>typeof e.change==='string'&&e.change.trim()));
  assert.equal(byRow('r1'), '已更新日程：11 月 27 日　跟進綠野咖啡店試飲回覆');
  assert.equal(byRow('r2'), '下一個對外動作改為：11 月 22 日前寄報價給綠野咖啡店');
  assert.equal(byRow('r5'), '「假設二」由「'+names.evName('said')+'」改為「'+names.evName('paid')+'」');
  assert.equal(byRow('r6'), names.t('peopleAdded',{n:'陳小姐',k:names.dash.ppl_kind_customer}));
  assert.equal(byRow('r8'),names.t('mnyReceiptDone',{amount:money.formatMoney(50000,'HKD')}));
  assert.equal(byRow('r9'),names.ui.u02Reinforce);
});
const dash = await load('dash-lib.mjs');
const dirs={data:out,ledger:path.join(out,'ledger'),company:path.join(out,'company'),asks:path.join(out,'asks'),answers:path.join(out,'answers'),inbox:path.join(out,'inbox'),replies:path.join(out,'replies'),archive:path.join(out,'archive'),work:path.join(out,'work'),sandbox:path.join(out,'sandbox')};
for(const d of Object.values(dirs)) fs.mkdirSync(d,{recursive:true});
fs.writeFileSync(path.join(dirs.ledger,'state.json'),JSON.stringify(state));
check('監察台最近輸入讀到實際回饋',()=>{const recent=dash.dashboardState(dirs,{now:new Date('2026-11-13T12:00:00Z')}).inputs.recent.find(i=>i.id===inputId);assert(recent);assert.deepEqual(recent.effects,sampleEffects.map(e=>e.change));assert(recent.effects.includes('下一個對外動作改為：11 月 22 日前寄報價給綠野咖啡店'));});
const snapshot=JSON.stringify(state); execute(sample,store);
check('重送不重寫帳本',()=>assert.equal(JSON.stringify(state),snapshot));
state=baseline(); state.tasks[0].dueAt='2026-11-21'; store=copy(answers); execute(sample,store);
check('現值改變只暫停該行',()=>{assert(store.sheetResult.changed.some(x=>x.rowId==='r1'&&x.now==='2026-11-21')); assert(!store.answers.r1); assert(store.sheetResult.applied.includes('r7')); assert.equal(state.inputs[0].status,'awaitingFounder');});
const partial=JSON.stringify(state); execute(sample,store);
check('未重新作答不會自動寫入有變行',()=>{assert.equal(JSON.stringify(state),partial);assert.equal(result,'failed');});
store.answers.r1={choice:'accept',value:'accept',at:'2026-11-13T12:00:01+00:00'}; execute(sample,store);
check('重新確認有變行而不重寫其餘行',()=>{assert.equal(state.tasks[0].dueAt,'2026-11-27');assert.equal(state.inputs[0].status,'processed');const history=state.tasks.find(x=>x.id===ledger.followUpTaskId(inputId,'r7')).history; assert.equal(history.filter(h=>h.field!=='actorIds').length,1); assert.equal(history.filter(h=>h.field==='actorIds').length,0); assert(history.some(h=>JSON.stringify(h.side?.actorIds)===JSON.stringify([people.nextActorId(inputId,'r6')])));});
const one=(row,id='q1')=>({id:'ask-test',type:'changeList',sheet:{inputId,basisDate:'2026-11-12',basisAssumed:false},questions:[{id,kind:'row',effect:'tentative',row}]});
state=baseline(); state.milestones.push({id:'m3',short:'第三站',state:'pending',pathStatus:'confirmed',order:2}); state.company.nextExternalAction.milestoneId='m2'; placed=[];
const mr={op:'close',kind:'milestone',target:'m2',field:'state',from:'active',to:'done',basisDate:'2026-11-12',basisAssumed:false,actorIds:[],parent:'ops'};
store={answers:{q1:{choice:'accept',value:'accept'}}}; execute(one(mr),store);
check('里程碑完成及追問',()=>{assert.equal(state.milestones[0].state,'done'); assert.equal(state.milestones[0].doneInputId,inputId); assert(Array.isArray(state.milestones[0].doneEvidence)); assert(Array.isArray(state.milestones[0].doneCounterpartIds)); assert.equal(state.milestones[1].state,'active'); assert(state.events.some(x=>x.type==='milestone' && x.title==='里程碑完成：第二站（11 月 12 日）')); assert(state.celebrations.entries.length); assert(placed.some(p=>p.questions.some(q=>q.id==='nad')));});
check('未有較新改動時插待更新旗號',()=>assert.equal(state.company.nextExternalAction.pendingUpdate,true));
state=baseline(); state.company.nextExternalAction.milestoneId='m2'; state.company.nextExternalAction.founderUpdatedAt='2026-11-13T12:00:02+00:00'; placed=[];
store={answers:{q1:{choice:'accept',value:'accept',at:'2026-11-13T12:00:00+00:00'}}}; execute(one(mr),store);
check('作答後創辦人更新動作不插旗亦不追問',()=>{assert(!state.company.nextExternalAction.pendingUpdate);assert(!placed.some(p=>p.questions.some(q=>q.id==='nad')));});
state=baseline(); state.company.nextExternalAction.milestoneId='m2'; state.company.nextExternalAction.founderUpdatedAt='2026-11-13T12:00:02+00:00'; placed=[];
store={answers:{q1:{choice:'accept',value:'accept'}}}; execute(one(mr),store);
check('沒有送出時間仍插旗及追問',()=>{assert.equal(state.company.nextExternalAction.pendingUpdate,true);assert(placed.some(p=>p.questions.some(q=>q.id==='nad')));});
state=baseline(); state.company.nextExternalAction.milestoneId='m2'; state.company.nextExternalAction.founderUpdatedAt='2026-11-13T12:00:02+00:00'; placed=[];
store={answers:{q1:{choice:'accept',value:'accept',auto:true,at:'2026-11-13T12:00:00+00:00'}}}; execute(one(mr),store);
check('自動答案的記錄時間不是送出時間',()=>{assert.equal(state.company.nextExternalAction.pendingUpdate,true);assert(placed.some(p=>p.questions.some(q=>q.id==='nad')));});
state=baseline(); state.company.nextExternalAction.cancelledAt='2026-11-10'; const nr={op:'update',kind:'nextAction',target:'next-action',field:'text',from:'約綠野咖啡店試飲',to:'約綠野咖啡店試飲',basisDate:'2026-11-12',basisAssumed:false,actorIds:[],parent:'m2'}; store={answers:{q1:{choice:'accept'}}}; execute(one(nr),store);
check('重新提出動作清除取消',()=>assert(!('cancelledAt' in state.company.nextExternalAction)));
state=baseline(); const rr={op:'reinforce',kind:'assumption',target:'H1',field:'grade',from:'said',to:'said',basisDate:'2026-11-12',basisAssumed:false,actorIds:['pr-a1']}; store={answers:{q1:{choice:'accept',auto:true}}}; execute(one(rr),store,'zero');
check('補強自動確認',()=>{assert.equal(state.inputs[0].status,'processed');assert.equal(state.company.assumptions[0].history.at(-1).by,'zero');});
state=baseline(); store={answers:{q1:{choice:'accept',auto:true}}}; execute(one({...rr,op:'update',to:'paid'}),store,'zero');
check('自動確認拒絕改現值',()=>{assert.equal(state.company.assumptions[0].grade,'said');assert(!store.answers.q1);assert.equal(state.inputs[0].status,'awaitingFounder');});
state=baseline(); store={answers:{q1:{value:'skip',choice:'skip',resent:true}}}; execute(one({op:'misc',kind:'misc',target:'new',to:{text:'測試',reason:'noKind'},actorIds:[]}),store);
check('重新交給 Zero 不寫雜項',()=>{assert.equal(state.inputs[0].effects[0].how,'resent');assert(!state.misc?.length);});
state=baseline(); store={answers:{q1:{choice:'accept'}}}; execute(one({op:'misc',kind:'misc',target:'new',to:{text:'測試',reason:'noKind'},sourceQuote:'原文',actorIds:[],basisDate:'2026-11-12',basisAssumed:false}),store);
check('雜項保留原因及來源',()=>{assert.equal(state.misc[0].reason,'noKind');assert.equal(state.misc[0].sourceQuote,'原文');assert.equal(state.misc[0].history.length,1);});
state=baseline(); store={answers:{q1:{choice:'accept'}}}; execute(one({op:'add',kind:'newTerm',target:'new',to:{name:'新品名稱',kind:'product'},actorIds:[],basisDate:'2026-11-12',basisAssumed:false}),store);
check('常用名稱寫入及結構回饋',()=>{assert.equal(state.company.terms[0].name,'新品名稱');assert.equal(state.inputs[0].effects[0].targetId,state.company.terms[0].id);});
state=baseline(); store={answers:{}}; const beforeMissing=JSON.stringify(state); execute(sample,store);
check('必答缺漏不寫入',()=>{assert.equal(JSON.stringify(state),beforeMissing);assert.equal(result,'failed');});
state=baseline(); state.company.actors.push({id:'pr-a2',name:'綠野二店',kind:'customer'}); const inp={...state.inputs[0],aboutActorIds:['pr-a1']};
const rows=build.rowsFromItems([{kind:'followUp',id:'f1',itemId:'f1',date:'2026-11-25',action:'寄資料',why:'測試'}],state,{input:inp,today:'2026-11-13',now:'2026-11-13T12:00:00+00:00',moneyOptions:[names.ui.mnyConfirm,names.ui.mnyReject]});
const bp=build.buildSheet({input:inp,rows,packId:'ask-about',now:'2026-11-13T12:00:00+00:00',sheet:{actorIds:['pr-a1']}}); store={answers:Object.fromEntries(bp.questions.map(q=>[q.id,{choice:'accept',value:'accept'}]))}; execute(bp,store);
check('帶對象出單及確認',()=>{const t=state.tasks.find(x=>x.fromInput===inputId);assert(t.actorIds.includes('pr-a1'));assert(!t.actorIds.includes('pr-a2'));});
check('關閉開關舊事件仍接原處理器',()=>{const schema=createRequire(import.meta.url)(path.join(proto,'schema.js'));assert.equal(schema.PACK_TYPES.find(x=>x.type==='event').handler,'handleEventConfirm');assert(source.includes('if (sheetsOn()) {'));});
state=baseline(); ctx.factMergeOn=()=>false;
vm.runInContext(section('function handleEventConfirm(', '/* ---------- 深化站點')+'\nthis.handleEventConfirm=handleEventConfirm;',ctx);
ctx.handleEventConfirm({id:'legacy'}, {id:'legacy-pack',realEvent:{inputId,date:'2026-11-12'},questions:[]}, {answers:{}});
check('舊事件處理器維持完成輸入',()=>{assert.equal(state.inputs[0].status,'processed');assert.equal(result,'done');});
Object.assign(ctx, { ...build, sheetsOn:()=>true, openSheets:()=>[], closeFactReplacements:()=>{}, step:()=>{}, loadAnswers:(_d,id)=>JSON.parse(fs.readFileSync(path.join(out,id+'.json'),'utf8')) });
const branchStart=source.indexOf('  if (sheetsOn()) {',source.indexOf('async function finishEvent('));
const branchEnd=source.indexOf('  const first = items.slice(0, 3)',branchStart);
assert(branchStart>0&&branchEnd>branchStart);
vm.runInContext('function finishEventSheet(run,s,input,items) { const chk={ev:{actors:[]}}, gated={notes:[]}, merged={replacements:[]}, asked=new Set(), styleWarnings=[], unread={}, label="test"; '+source.slice(branchStart,branchEnd)+' return "legacy"; } this.finishEventSheet=finishEventSheet;',ctx);
state=baseline(); placed=[]; const eventState=copy(state);
const autoRun={id:'finish-test'}; ctx.finishEventSheet(autoRun,eventState,eventState.inputs[0],[{kind:'assumption',id:'H1',itemId:'a1',grade:'said',actors:['pr-a1']}]);
check('出單後直接自動確認',()=>{assert.equal(state.inputs[0].status,'processed');assert.equal(state.company.assumptions[0].history.at(-1).by,'zero');assert(placed.length===1); assert(!('asks' in autoRun.result));});
state=baseline();placed=[];const switchedState=copy(state),switchedRun={id:'switch-on'};
ctx.finishEventSheet(switchedRun,switchedState,switchedState.inputs[0],[{kind:'nextAction',text:'寄新報價',itemId:'next'}]);
const switchedPack=placed[0];execute(switchedPack,{answers:Object.fromEntries(switchedPack.questions.map(q=>[q.id,{choice:'accept',value:'accept'}]))});
fs.writeFileSync(path.join(dirs.ledger,'state.json'),JSON.stringify(state));
check('開關打開後經確認單處理並顯示監察台回饋',()=>{const effects=state.inputs[0].effects;assert(effects.length&&effects.every(e=>typeof e.change==='string'&&e.change.trim()));assert(effects.some(e=>e.change==='下一個對外動作改為：寄新報價'));const recent=dash.dashboardState(dirs,{now:new Date('2026-11-13T12:00:00Z')}).inputs.recent.find(i=>i.id===inputId);assert(recent.effects.includes('下一個對外動作改為：寄新報價'));});
ctx.sheetsOn=()=>false; const offState=baseline();
check('關閉開關沿舊事件分支',()=>assert.equal(ctx.finishEventSheet({id:'off'},offState,offState.inputs[0],[]),'legacy'));

check('完成字句依樣本區分親選三行及照建議九行',()=>assert.equal(sampleSummary,names.t('u02Finished',{n:3,m:9})));
const nextRow = (parent,to='新對外動作') => ({op:'update',kind:'nextAction',target:'next-action',field:'text',from:'約綠野咖啡店試飲',to,basisDate:'2026-11-12',basisAssumed:false,actorIds:[],parent});
state=baseline(); state.company.nextExternalAction.milestoneId='m1'; state.company.nextExternalAction.pendingUpdate=true; store={answers:{q1:{choice:'accept'}}}; execute(one(nextRow('m2')),store);
check('對外動作使用 Zero 所屬並清除待更新',()=>{assert.equal(state.company.nextExternalAction.milestoneId,'m2');assert(!('pendingUpdate' in state.company.nextExternalAction));});
state=baseline(); state.company.nextExternalAction.milestoneId='m1'; store={answers:{q1:{choice:'accept'}}}; execute(one(nextRow('ops')),store);
check('對外動作換新文字而沒有新所屬時清除舊所屬',()=>{const n=state.company.nextExternalAction;assert(!Object.hasOwn(n,'milestoneId'));assert.equal(n.history.at(-1).sideFrom.milestoneId,'m1');});
const itemRows=build.rowsFromItems([{kind:'nextAction',text:'新對外動作',milestoneId:'m2'}],baseline(),{input:{...baseline().inputs[0],parent:'m1'},today:'2026-11-13',now:'2026-11-13T12:00:00+00:00',moneyOptions:[names.ui.mnyConfirm,names.ui.mnyReject]});
check('Zero 所屬經出單保留',()=>assert.equal(itemRows[0].row.parent,'m2'));
state=baseline(); store={answers:{q1:{choice:'accept'}}}; let saves=0; const save=ctx.saveState; ctx.saveState=s=>{if (!saves++) throw Error('injected');save(s);};
try { execute(one(nextRow('m2')),store); } catch(e) { assert.equal(e.message,'injected'); }
check('帳本寫入失敗不標完成及不產生結果',()=>{assert.equal(state.inputs[0].status,'awaitingFounder');assert(!store.sheetResult);});
execute(one(nextRow('m2')),store); ctx.saveState=save;
check('帳本失敗後重試完整寫入',()=>{assert.equal(state.company.nextExternalAction.text,'新對外動作');assert.deepEqual([...state.inputs[0].sheetApplied['ask-test']],['q1']);assert.equal(state.inputs[0].status,'processed');});
state=baseline(); state.tasks[0].dueAt='2026-11-21'; store=copy(answers); const oldAnswer=copy(store.answers.r1); execute(sample,store); const changedBefore=state.tasks[0].dueAt;
store.answers.r1={...oldAnswer,at:'2026-11-13T12:00:05+00:00'}; execute(sample,store);
check('舊答案重送後不寫入並回到待決',()=>{assert.equal(state.tasks[0].dueAt,changedBefore);assert(!store.answers.r1);assert(!JSON.parse(fs.readFileSync(path.join(out,sample.id+'.json'),'utf8')).answers.r1);assert(SCHEMA.packPending(sample,{[sample.id]:store}).counted);});
store.answers.r1={...oldAnswer,reply:'2026-11-13-120001-ask-answer.md',at:'2026-11-13T12:00:05+00:00'}; execute(sample,store);
check('較新答案才可覆核並寫入',()=>assert.equal(state.tasks[0].dueAt,'2026-11-27'));
state=baseline(); ctx.ADVANCED=false; store={answers:{q1:{choice:'accept'}}}; execute(one({...rr,op:'update',to:'did'}),store);
check('假設改級標記進展並記錄證據時間線',()=>{assert(ctx.ADVANCED);assert(state.events.some(e=>e.moduleIds?.includes('evidence') && e.title==='證據級更新：「假設一」由「'+names.evName('said')+'」改為「'+names.evName('did')+'」'));});
state=baseline(); ctx.ADVANCED=false; store={answers:{q1:{choice:'accept'}}}; execute(one(mr),store);
check('里程碑完成標記進展',()=>assert(ctx.ADVANCED));
state=baseline(); const actorRow={op:'add',kind:'newActor',target:'new',to:{name:'測試對象',kind:'customer'},actorIds:[]};
for(const id of ['skip1','skip2']) { const p=one(actorRow);p.id=id;store={answers:{q1:{choice:'skip'}}};execute(p,store); }
check('同名新對象略過兩次後不再建議',()=>{assert.equal(state.peopleSync.declined[people.norm('測試對象')],2); assert.equal(people.checkNewActorItem({name:'測試對象',actorKind:'customer'},{actors:[],texts:['測試對象'],declined:state.peopleSync.declined}).reason,'declined');});
state=baseline(); const headerRow={op:'add',kind:'followUp',target:'new',to:{action:'寄資料',date:'2026-12-01'},actorIds:[],parent:'ops',basisDate:'2026-11-12',basisAssumed:false};
store={sheet:{parent:'m2',actorIds:['pr-a1']},answers:{q1:{choice:'accept'}}}; execute(one(headerRow),store);
check('單頂所屬及對象用於新跟進並記錄單頂',()=>{const task=state.tasks.find(t=>t.id===ledger.followUpTaskId(inputId,'q1'));assert.equal(task.milestoneId,'m2');assert.deepEqual([...task.actorIds],['pr-a1']);assert.equal(state.inputs[0].sheetHeader.parent,'m2');assert.deepEqual([...state.inputs[0].sheetHeader.actorIds],['pr-a1']);});
state=baseline(); store={sheet:{parent:'m2'},answers:{q1:{choice:'accept'}}}; execute(one({...headerRow,to:{...headerRow.to,station:'ops'}}),store);
check('行內明選日常營運不繼承單頂所屬',()=>assert(!state.tasks.find(t=>t.id===ledger.followUpTaskId(inputId,'q1')).milestoneId));
state=baseline(); const noOverride=one(headerRow); noOverride.sheet.actorIds=['pr-a1']; store={answers:{q1:{choice:'accept'}}}; execute(noOverride,store);
check('單頂對象未經修改不填入行',()=>assert.deepEqual([...state.tasks.find(t=>t.id===ledger.followUpTaskId(inputId,'q1')).actorIds],[]));
state=baseline();state.company.actors[0].name='  綠野  ';store={sheet:{actorIds:['pr-a1']},answers:{q1:{choice:'accept'}}};execute(one({...headerRow,to:{...headerRow.to,by:'other'}}),store);
check('繼承對象名稱去除空白',()=>assert.equal(state.tasks.find(t=>t.id===ledger.followUpTaskId(inputId,'q1')).waitFor.who,'綠野'));
state=baseline();state.company.nextExternalAction.milestoneId='m2';placed=[];store={answers:{q1:{choice:'accept'}}};let failedOnce=false;ctx.saveState=s=>{if(!failedOnce){failedOnce=true;throw Error('injected-follow');}save(s);};
try{execute(one(mr),store);}catch(e){assert.equal(e.message,'injected-follow');}assert.equal(placed.length,0);execute(one(mr),store);ctx.saveState=save;
check('帳本失敗重試只出一張追問',()=>assert.equal(placed.length,1));
state=baseline();const mp=copy(sample);mp.questions=mp.questions.filter(q=>q.kind==='money');store={answers:{r8:{value:names.ui.mnyReject}}};execute(mp,store);
check('收支不入帳算親自選擇',()=>assert.equal(lastRun.result.summary,names.t('u02Finished',{n:1,m:0})));
check('value-only selections',()=>{state=baseline();const p=copy(sample);p.questions=p.questions.filter(q=>q.id==='r8'||q.id==='r12');const a={answers:{r8:{value:names.ui.mnyReject},r12:{value:'skip'}}};execute(p,a);assert.equal(lastRun.result.summary,names.t('u02Finished',{n:2,m:0}));});
check('重組未答事件題保留五類及別名',()=>{
  const actor={id:'pr-match',name:'何志明',kind:'customer'}, item={name:'何志明校長',actorKind:'customer',why:'原有理由'};
  const original={id:'q1',priority:1,why:item.why,options:[{text:'add',apply:{op:'addActor',mode:'add',item}}]};
  let written;const pack={id:'other',questions:[original]};
  const c={NAMES:names,U:names.ui,pnorm:people.norm,nameKeys:people.nameKeys,mixSpace:people.mixSpace,clip:(x,n)=>String(x).slice(0,n),matchActorName:people.matchActorName,listPacks:()=>[{id:'other',open:true}],loadPack:()=>copy(pack),loadAnswers:()=>({answers:{}}),factMergeOn:()=>false,DIR:{asks:out},path,writeJSON:(_f,data)=>{written=data;}};
  vm.createContext(c);vm.runInContext(section('function newActorQuestion(', '// 新名稱確認題')+'\nthis.rematch=rematchOpenActorQuestions;',c);
  c.rematch({company:{actors:[actor]}},actor.id,'current');const q=written.questions[0];
  assert.equal(q.options.length,7);assert.equal(q.options[0].apply.aliasOf,actor.id);assert.equal(q.options[0].rec,true);
  for(const k of ['customer','partner','investor','advisor','team'])assert(q.options.some(o=>o.text===names.t('newActorOther',{k:names.dash['ppl_kind_'+k]})&&o.apply.item?.actorKind===k));
  assert.equal(q.options.at(-1).text,names.ui.newActorNo);
});
state=baseline(); Object.assign(ctx,{ mergeInPlace:(target,next)=>{for(const k of Object.keys(target))delete target[k];Object.assign(target,next);},matchActorName:people.matchActorName });
const candidate={name:'陳經理',actorKind:'customer'};
const legacyPack={id:'legacy-category',realEvent:{inputId,date:'2026-11-12'},questions:[{id:'q1',kind:'choice',about:'陳經理',options:[{text:'customer',apply:{op:'addActor',mode:'add',item:candidate}},{text:'team',apply:{op:'addActor',mode:'add',item:{...candidate,actorKind:'team'}}}]}]};
ctx.handleEventConfirm({id:'legacy-choice'},legacyPack,{answers:{q1:{value:'team',role:'營運',teamType:'fulltime'}}});
check('舊事件題按創辦人選擇寫入團隊類別',()=>{const a=state.company.actors.find(x=>x.name==='陳經理');assert.equal(a.kind,'team');assert.equal(a.team.type,'fulltime');});
check('舊事件不加入只記一筆回饋',()=>{state=baseline();const p={id:'legacy-skip',realEvent:{inputId,date:'2026-11-12'},questions:[{id:'q1',kind:'choice',options:[{text:'add',apply:{op:'addActor',mode:'add',item:candidate}},{text:names.ui.newActorNo,apply:{op:'keep'}}]}]};const a={answers:{q1:{value:names.ui.newActorNo}}};ctx.handleEventConfirm({id:'legacy-skip'},p,a);ctx.handleEventConfirm({id:'legacy-skip'},p,a);assert.equal(state.inputs[0].effects.filter(e=>e.change===names.t('peopleSkipped',{n:candidate.name})).length,1);});
vm.runInContext(section('function customAnswered(', '// 你回答整理名單的題')+'\nthis.customAnswered=customAnswered;',ctx);
check('舊事件自訂答案只記一筆沒有加入',()=>{state=baseline();const p={id:'legacy-custom',realEvent:{inputId,date:'2026-11-12'},questions:[{id:'q1',kind:'choice',options:[{text:'add',apply:{op:'addActor',mode:'add',item:candidate}},{text:names.ui.newActorNo,apply:{op:'keep'}}]}]};const a={answers:{q1:{value:'稍後處理'}}};ctx.handleEventConfirm({id:'legacy-custom'},p,a);ctx.handleEventConfirm({id:'legacy-custom'},p,a);assert.equal(state.inputs[0].effects.filter(e=>e.change===names.t('peopleSkipped',{n:candidate.name})).length,1);});


state=baseline(); state.company.nextExternalAction.pendingUpdate=true; state.company.nextExternalAction.milestoneId='m1'; store={answers:{q1:{choice:'accept'}}}; execute(one({...nextRow('m2','約綠野咖啡店試飲'),op:'reinforce'}),store);
check('補強對外動作亦清除待更新及更新所屬',()=>{assert(!('pendingUpdate' in state.company.nextExternalAction));assert.equal(state.company.nextExternalAction.milestoneId,'m2');});
state=baseline(); const doneRow={...sample.questions.find(q=>q.row.kind==='taskDone').row,actorIds:[]}; store={sheet:{actorIds:['pr-a1']},answers:{q1:{choice:'accept'}}}; execute(one(doneRow),store);
check('標完成行沒有對象時取單頂對象',()=>assert.deepEqual([...state.tasks.find(t=>t.id===doneRow.target).actorIds],['pr-a1']));
state=baseline(); for(const id of ['term1','term2']) { const p=one({op:'add',kind:'newTerm',target:'new',to:{name:'新品測試',kind:'product'},actorIds:[]}); p.id=id;store={answers:{q1:{choice:'skip'}}};execute(p,store); }
check('同一新名稱略過兩次後不再建議',()=>assert.equal(state.termSync.declined[people.norm('新品測試')],2));
state=baseline(); ctx.ADVANCED=false; store={answers:{q1:{choice:'accept'}}}; execute(one({...rr,op:'update',to:'did'}),store);
let recorded, counted=false; Object.assign(ctx,{RUN_TRIGGER:'test',RUN_TYPE:'',RUN_SLOT:'',recordRun:r=>{recorded=r;},rhythmOf:()=>({runCapMinutes:30}),countStreak:x=>{counted=x;}});
vm.runInContext(section('function recordInboxRun(', 'async function main()')+'\nthis.recordInboxRun=recordInboxRun;',ctx);
ctx.recordInboxRun({id:'advanced-run',state:'done',result:{artifacts:[],founderNext:[]},steps:[]},true);
check('假設改級正式工作結尾為 advanced 並計算連續狀態',()=>{assert.equal(recorded.ending,'advanced');assert.equal(counted,true);});

// 創辦人親自作答的確認單分流。
ctx.fs=fs;
ctx.sheetsOn=()=>true;
const schema21f=createRequire(import.meta.url)(path.join(proto,'schema.js'));
const answerMap21f=()=>Object.fromEntries(placed.map(p=>[p.id,fs.existsSync(path.join(out,p.id+'.json')) ? JSON.parse(fs.readFileSync(path.join(out,p.id+'.json'),'utf8')) : {answers:{}}]));
const founderItems21f=[{kind:'assumption',id:'H1',itemId:'a1',grade:'did'},{kind:'assumption',id:'H2',itemId:'a2',grade:'paid'},{kind:'money',itemId:'m1',money:{payer:'甲公司',amountCents:500}}];
state=baseline();state.inputs[0].kind='interview';placed=[];const ivState21f=copy(state),ivRun21f={id:'iv21f'};
ctx.finishEventSheet(ivRun21f,ivState21f,ivState21f.inputs[0],founderItems21f);
check('每週文字答案分單並即時由創辦人寫入',()=>{const decision=placed.find(p=>p.questions.some(q=>q.kind==='money')),auto=placed.find(p=>p!==decision);assert.equal(placed.length,2);assert.equal(decision.questions.length,1);assert.equal(state.inputs[0].packId,decision.id);assert.equal(state.inputs[0].status,'awaitingFounder');assert.equal(state.company.assumptions[0].grade,'did');assert.equal(state.company.assumptions[1].grade,'paid');assert.equal(state.company.assumptions[0].history.at(-1).by,'founder');assert.equal(state.company.assumptions[1].history.at(-1).by,'founder');assert(state.inputs[0].effects.filter(e=>e.packId===auto.id).length===2);assert.equal(schema21f.countPending(placed,answerMap21f()),1);assert(auto.questions.every(q=>answerMap21f()[auto.id].answers[q.id].auto));});
check('混合回饋分別指向已記錄單及待確認單',()=>{const pending=state.inputs[0].effects.find(e=>e.how==='awaitingFounder');const recorded=state.inputs[0].effects.filter(e=>e.packId!==pending?.packId && e.change);assert(pending&&pending.packId===state.inputs[0].packId);assert.equal(recorded.length,2);assert(recorded.every(e=>e.packId!==pending.packId));});
const decision21f=placed.find(p=>p.questions.some(q=>q.kind==='money'));execute(decision21f,{answers:{[decision21f.questions[0].id]:{choice:'skip',value:names.ui.mnyReject}}});
check('確認後移除待確認回饋並保留已記錄回饋',()=>{assert.equal(state.inputs[0].status,'processed');assert(!state.inputs[0].effects.some(e=>e.how==='awaitingFounder'));assert(state.inputs[0].effects.some(e=>e.packId===decision21f.id&&e.how==='skip'));});
state=baseline();state.inputs[0].via='debrief';placed=[];const dbState21f=copy(state),dbRun21f={id:'db21f'};
ctx.finishEventSheet(dbRun21f,dbState21f,dbState21f.inputs[0],founderItems21f.slice(0,2));
check('會後紀錄普通行全部即時記錄',()=>{assert.equal(state.inputs[0].status,'processed');assert.equal(state.company.assumptions[0].grade,'did');assert.equal(state.company.assumptions[1].history.at(-1).by,'founder');assert.equal(schema21f.countPending(placed,answerMap21f()),0);assert(!dbRun21f.result.asks);});
state=baseline();placed=[];const normalState21f=copy(state),normalRun21f={id:'normal21f'};
ctx.finishEventSheet(normalRun21f,normalState21f,normalState21f.inputs[0],founderItems21f);
check('一般事件仍整張待確認',()=>{assert.equal(placed.length,1);assert.equal(placed[0].questions.length,3);assert.equal(state.company.assumptions[0].grade,'said');assert.equal(state.inputs[0].status,'awaitingFounder');});
state=baseline(); state.company.actors[0].role='Old'; state.company.actors[0].roleBasisDate='2026-11-01';
const b19Input=state.inputs[0], b19Rows=build.rowsFromItems([{kind:'misc',text:'x'}],state,{input:b19Input,now:'2026-11-13T12:00:00+00:00'});
const b19Actor={...b19Rows[0],id:'r1',row:{...b19Rows[0].row,kind:'actorUpdate',op:'update',target:'pr-a1',field:'role',from:'Old',to:'New'}};
const b19Happened={...b19Rows[0],id:'r2',row:{...b19Rows[0].row,kind:'happened',op:'timeline',target:'new',field:'',from:null,to:{title:'Event'}}};
const b19Pack={id:'b19-executor',type:'changeList',sheet:{inputId},questions:[b19Actor,b19Happened]};
execute(b19Pack,{answers:{r1:{choice:'accept'},r2:{choice:'accept'}}});
check('actorUpdate applies with history',()=>{assert.equal(state.company.actors[0].role,'New');assert.equal(state.company.actors[0].history.length,1);});
check('happened only on timeline',()=>{assert(state.events.some(e=>e.type==='happened'&&e.title==='Event'));assert.equal(state.tasks.length,3);assert(state.inputs[0].effects.some(e=>e.rowId==='r2'&&e.change));});
const fact64=await load('fact-ops.mjs');
function confirmTwoSheets64(firstDate,firstGrade,secondDate,secondGrade) {
  state=baseline(); state.company.assumptions=[{id:'H1',text:'假設一',grade:'guess',changedAt:'2026-10-01'}];
  state.inputs=[{id:'in-old64',eventDate:firstDate,title:'第一件',effects:[]},{id:'in-new64',eventDate:secondDate,title:'第二件',effects:[]}];
  const make=(input,grade,id)=>build.buildSheet({input,rows:build.rowsFromItems([{kind:'assumption',id:'H1',grade}],state,{input,today:'2026-11-13',now:'2026-11-13T12:00:00Z'}),packId:id,now:'2026-11-13T12:00:00Z',sheet:{actorIds:[]}});
  let first=make(state.inputs[0],firstGrade,'p-old64');
  let second=make(state.inputs[1],secondGrade,'p-new64');
  const merged=build.mergeAcrossSheets(second.questions,[{...first,answers:{answers:{}}}]); second={...second,questions:merged.rows};
  for(const c of merged.closes) first=fact64.closeQuestion(first,c.qId,{status:c.status,reasonKey:c.reasonKey,reason:c.reason,by:{packId:second.id,qId:c.rowId},at:'2026-11-13T12:00:00Z'});
  const oldLoad=ctx.loadPack; ctx.loadPack=(_d,id)=>id===first.id?first:id===second.id?second:null;
  try { for(const pack of [first,second]) execute(pack,{answers:{r1:{choice:'accept',value:'accept'}}}); } finally { ctx.loadPack=oldLoad; }
  return {first,second,grade:state.company.assumptions[0].grade};
}
check('先舊後新依次確認保留較新值',()=>{const x=confirmTwoSheets64('2026-11-01','said','2026-11-05','did');assert.equal(x.first.questions[0].closed?.status,'superseded');assert.equal(x.first.questions[0].closed.by.packId,x.second.id);assert.notEqual(x.second.questions[0].row.op,'elsewhere');assert.equal(x.grade,'did');});
check('先新後舊依次確認保留較新值',()=>{const x=confirmTwoSheets64('2026-11-05','did','2026-11-01','said');assert.equal(x.second.questions[0].row.op,'elsewhere');assert.equal(x.grade,'did');});
// 工作票 71：以真正確認處理器核對寫入及回饋。
state=baseline(); store={answers:{q1:{choice:'accept'}}};
execute(one({op:'add',kind:'newActor',target:'new',field:'',to:{name:'成員甲',kind:'team',role:'設計',teamType:'fulltime'},actorIds:[]}),store);
check('加入成員保留工作類型',()=>assert.equal(state.company.actors.find(a=>a.name==='成員甲').team.type,'fulltime'));
state=baseline(); state.company.terms=[{id:'tn-existing',name:'星塵咖啡',kind:'product',aliases:[]}];
const termRow71={op:'add',kind:'newTerm',target:'new',field:'',to:{name:'星塵咖啡豆',kind:'product'},actorIds:[]};
store={answers:{q1:{choice:'retarget',target:'tn-existing'}}}; execute(one(termRow71),store);
check('名稱別名寫入原名稱並記錄效果',()=>{assert.equal(state.company.terms.length,1);assert.deepEqual(state.company.terms[0].aliases,['星塵咖啡豆']);const e=state.inputs[0].effects[0];assert.equal(e.targetId,'tn-existing');assert.equal(e.how,'alias');assert.equal(e.alias,'星塵咖啡豆');});
state=baseline(); state.company.terms=[{id:'tn-existing',name:'星塵咖啡',kind:'product',aliases:[]},{id:'tn-late',name:'星塵咖啡豆',kind:'product',aliases:[]}];
store={answers:{q1:{choice:'retarget',target:'tn-existing'}}}; execute(one(termRow71),store);
check('名稱已入表回報未能加入',()=>{assert.equal(state.company.terms.length,2);assert.deepEqual(state.company.terms[0].aliases,[]);assert.equal(state.inputs[0].effects[0].change,names.t('termNotApplied',{n:'星塵咖啡豆'}));});
state=baseline(); store={answers:{q1:{choice:'skip'}}};
execute(one({op:'add',kind:'followUp',target:'new',field:'',to:{action:'  寄出   資料  ',date:'2026-12-01'},actorIds:[]}),store);
check('略過跟進顯示沒有加入日程',()=>assert.equal(state.inputs[0].effects[0].change,'「寄出 資料」沒有加入日程'));
// 工作票 73：換文字寫入新來源，舊來源與同一筆歷史保留。
state=baseline(); const previousSource73={id:'m-old',line:'舊來源行'}, source73={id:'m-new',line:'新來源行'};
state.company.nextExternalAction.minutesSource=previousSource73; store={answers:{q1:{choice:'accept'}}};
execute(one({...nextRow('ops'),minutesSource:source73}),store);
check('下一步換文字記新會議來源，同一筆歷史記原來源',()=>{const n=state.company.nextExternalAction,h=n.history.filter(x=>x.field==='text');assert.deepEqual(n.minutesSource,source73);assert.equal(h.length,1);assert.deepEqual(h[0].sideFrom.minutesSource,previousSource73);});
state=baseline(); state.company.nextExternalAction.minutesSource=previousSource73; store={answers:{q1:{choice:'accept'}}}; execute(one(nextRow('ops')),store);
check('下一步換文字沒有會議來源時清除舊來源',()=>{const n=state.company.nextExternalAction;assert(!Object.hasOwn(n,'minutesSource'));assert.deepEqual(n.history.at(-1).sideFrom.minutesSource,previousSource73);});
state=baseline(); state.company.nextExternalAction.minutesSource=previousSource73; store={answers:{q1:{choice:'accept'}}}; execute(one({...nextRow('ops','約綠野咖啡店試飲'),op:'reinforce',minutesSource:source73}),store);
check('補強下一步不換會議來源',()=>assert.deepEqual(state.company.nextExternalAction.minutesSource,previousSource73));
console.log(`${count} 項通過`);

// 工作票 85：已確認的依附行須在持有行剔走或改配對時留下說明。
const notice85 = names.t('sheetElsewhereDropped', { d:'11 月 5 日', t:'寄報價' });
function setup85(choice, target, oldStatus='processed', confirmed=true) {
  state=baseline();
  const old={id:'in-old-85',eventDate:'2026-11-05',status:oldStatus,effects:[],sheetApplied:{'ask-old-85':confirmed?['old-row']:[]}};
  state.inputs.push(old);
  const oldPack={id:'ask-old-85',type:'changeList',sheet:{inputId:old.id},questions:[{id:'old-row',factKey:'fact-85',ask:'寄報價',row:{op:'elsewhere',candidate:'ask-test',targetTitle:'寄報價'}}]};
  ctx.listPacks=()=>[{id:oldPack.id}]; ctx.loadPack=(_dir,id)=>id===oldPack.id?copy(oldPack):null;
  const p=one({op:'update',kind:'followUp',target:state.tasks[1].id,targetTitle:'寄報價',field:'dueAt',from:'2026-11-21',to:{action:'寄報價',date:'2026-11-27'},basisDate:'2026-11-12',actorIds:[]});
  p.questions[0].factKey='fact-85';
  const a={answers:{q1:{choice,...(target?{target}:{})}}};
  return {p,a,oldBefore:JSON.stringify(old)};
}
for (const choice of ['skip','retarget']) {
  const x=setup85(choice,choice==='retarget'?'fu-in-2026-11-03-091455-120-q2':undefined); execute(x.p,x.a);
  check('已確認依附行遇 '+choice+' 顯示一次提示',()=>{const notes=state.inputs[0].effects.filter(e=>e.targetKind==='note'&&e.change===notice85);assert.equal(notes.length,1);assert.equal(notes[0].targetId,'');assert(lastRun.result.summary.includes(notice85));assert.equal(JSON.stringify(state.inputs.find(i=>i.id==='in-old-85')),x.oldBefore);});
  execute(x.p,x.a);
  check('重送 '+choice+' 不重複提示',()=>assert.equal(state.inputs[0].effects.filter(e=>e.targetKind==='note'&&e.change===notice85).length,1));
}
for (const [label,choice,target,status,confirmed] of [['相同目標','retarget','fu-in-2026-11-05-140210-331-q1','processed',true],['依附輸入已撤回','skip',null,'withdrawn',true],['依附行未確認','skip',null,'awaitingFounder',false]]) {
  const x=setup85(choice,target,status,confirmed); execute(x.p,x.a);
  check(label+' 不加提示',()=>assert(!state.inputs[0].effects.some(e=>e.targetKind==='note'&&e.change===notice85)));
}
for (const field of ['factKey','candidate']) {
  const x=setup85('skip'), oldPack=ctx.loadPack(null,'ask-old-85');
  if (field==='factKey') oldPack.questions[0].factKey='other-fact'; else oldPack.questions[0].row.candidate='other-pack';
  ctx.loadPack=()=>copy(oldPack); execute(x.p,x.a);
  check(field+' 不相符時不加提示',()=>assert(!state.inputs[0].effects.some(e=>e.targetKind==='note'&&e.change===notice85)));
}
{
  const x=setup85('skip');
  const oldPack=ctx.loadPack(null,'ask-old-85'), otherPack=copy(oldPack);
  otherPack.id='ask-old-85b'; otherPack.sheet.inputId='in-old-85b';
  state.inputs.push({id:'in-old-85b',eventDate:'2026-11-05',status:'processed',effects:[],sheetApplied:{'ask-old-85b':['old-row']}});
  ctx.listPacks=()=>[{id:oldPack.id},{id:otherPack.id}]; ctx.loadPack=(_dir,id)=>copy(id===oldPack.id?oldPack:otherPack);
  execute(x.p,x.a); execute(x.p,x.a);
  check('不同依附行即使提示相同亦各記一次',()=>assert.equal(state.inputs[0].effects.filter(e=>e.targetKind==='note'&&e.change===notice85).length,2));
}
console.log(`工作票 85：${count} 項通過`);

// 工作票 85＋86：確認事件沿用單頂對象，並只記成功建立的有效對象。
const confirmEvent8586 = (packIds, answerIds, skipActor = false) => {
  state = baseline(); state.company.actors.push({id:'pr-a2',name:'另一人',kind:'customer'}, {id:'pr-old',name:'已合併',mergedInto:'pr-a1'});
  const p = copy(sample), a = copy(answers); p.sheet.actorIds = packIds;
  if (answerIds !== undefined) a.sheet.actorIds = answerIds;
  if (skipActor) a.answers.r6 = {choice:'skip',value:'skip'};
  execute(p,a);
  const event = state.events.find(e => e.type === 'input' && e.source?.id === inputId && e.moduleIds?.includes('inputs') && !e.moduleIds?.includes('evidence'));
  assert(event); return event;
};
check('確認事件沿用包層對象及去重',()=>assert.deepEqual(confirmEvent8586(['pr-a1','pr-a1']).actorIds,['pr-a1']));
check('確認事件優先採用答案檔對象',()=>assert.deepEqual(confirmEvent8586(['pr-a1'],['pr-a2']).actorIds,['pr-a2']));
check('確認事件轉換成功建立的新對象',()=>assert.deepEqual(confirmEvent8586(['row:r6','pr-a1','row:r6']).actorIds,[people.nextActorId(inputId,'r6'),'pr-a1']));
check('略過的新對象不進入確認事件',()=>assert.deepEqual(confirmEvent8586(['row:r6','pr-a1'],undefined,true).actorIds,['pr-a1']));
check('無有效對象時確認事件沒有欄位',()=>assert(!Object.hasOwn(confirmEvent8586(['row:r6','row:r99','pr-old','missing'],undefined,true),'actorIds')));
check('答案檔空對象清單覆蓋包層',()=>assert(!Object.hasOwn(confirmEvent8586(['pr-a1'],[]),'actorIds')));
check('建立失敗的新對象不進入確認事件',()=>{ const original=ctx.applyNewActor; try {ctx.applyNewActor=s=>s; assert.deepEqual(confirmEvent8586(['row:r6','pr-a1']).actorIds,['pr-a1']);} finally {ctx.applyNewActor=original;} });
