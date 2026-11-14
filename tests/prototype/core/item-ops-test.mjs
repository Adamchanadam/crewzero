// 事項共用函數的純度及契約檢查。
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const [PROTO, OUT] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
fs.mkdtempSync(path.join(OUT, 'item-'));
const file = path.resolve(PROTO, 'item-ops.mjs'), src = fs.readFileSync(file, 'utf8');
const I = await import(pathToFileURL(file).href), results = [];
const ok = (name, pass) => results.push({ name, pass: !!pass });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const freeze = x => { if (x && typeof x === 'object' && !Object.isFrozen(x)) { Object.values(x).forEach(freeze); Object.freeze(x); } return x; };
const imports = [...src.matchAll(/\bimport\s+(?:[^;]*?\s+from\s+)?['"]([^'"]+)['"]/g)].map(m => m[1]);
ok('匯入及純函數範圍', same(imports,['node:module','./ledger-ops.mjs','./evidence-ops.mjs']) && /createRequire\(import\.meta\.url\)\(['"]\.\/schema\.js['"]\)/.test(src) && !/Date\.now|new Date\s*\(|Math\.random|\bfs\./.test(src));
ok('依賴沒有反向匯入', ['ledger-ops.mjs','people-ops.mjs','fact-ops.mjs','schema.js'].every(f => !/\b(?:import|require)\s*(?:\([^)]*|[^;\n]*)["']\.\/item-ops\.mjs["']/.test(fs.readFileSync(path.join(PROTO,f),'utf8'))));
const event = { actor:'founder', type:'note', title:'紀錄' }, state = freeze({ events:[{id:'old'}], other:1 }), before = JSON.stringify(state), original = JSON.stringify(event);
const result = I.appendEvent(state,event,{now:'時間',id:'ev-1'});
ok('加入事件及不改輸入', same(result.events[1],{...event,id:'ev-1',at:'時間',relatedIds:[]}) && result!==state && result.events!==state.events && JSON.stringify(state)===before && JSON.stringify(event)===original);
ok('沿用事件時間及參數編號', I.appendEvent(state,{...event,id:'忽略',at:'原時間'},{now:'時間',id:'ev-2'}).events[1].at==='原時間' && I.appendEvent(state,{...event,id:'忽略'},{now:'時間',id:'ev-2'}).events[1].id==='ev-2');
const invalid = (name, e, opts={now:'時間',id:'new'}, s=state) => { try { I.appendEvent(s,e,opts); ok(name,false); } catch (err) { ok(name,err.code==='EVENT_INVALID' && /[\u4e00-\u9fff]/.test(err.message)); } };
invalid('重複事件編號',event,{now:'時間',id:'old'});
for (const field of ['actor','type','title']) { const e={...event}; delete e[field]; invalid('缺少'+field,e); }
invalid('關聯事項不是字串清單',{...event,relatedIds:['a',1]});
invalid('不存在的依據日期',{...event,basisDate:'2026-02-30'});
invalid('推定日期不是布林值',{...event,basisAssumed:'yes'});
invalid('來源種類不正確',{...event,source:{kind:'other',id:'x'}});
invalid('對象不是字串清單',{...event,actorIds:[1]});
invalid('缺少時間',event,{id:'new'}); invalid('缺少編號',event,{now:'時間'});
for (const kind of ['op','run']) {
  const e={...event,source:{kind,id:'s'}}; let code;
  try { I.appendEvent(state,e,{now:'時間',id:'new'}); } catch (err) { code=err.code; }
  ok(kind+' 需要關聯事項',code==='EVENT_NO_RELATED');
  ok(kind+' 設定類可無關聯',I.appendEvent(state,e,{now:'時間',id:'new',setting:true}).events[1].relatedIds.length===0);
  ok(kind+' 有關聯可加入',I.appendEvent(state,{...e,relatedIds:['x']},{now:'時間',id:'new'}).events[1].relatedIds[0]==='x');
}
for (const [kind,setting] of [['op','false'],['op',1],['op','true'],['run','x']]) {
  let code; try { I.appendEvent(state,{...event,source:{kind,id:'s'},relatedIds:[]},{now:'時間',id:'new',setting}); } catch (err) { code=err.code; }
  ok(kind+' 非布林真值不豁免 '+String(setting),code==='EVENT_NO_RELATED');
}
const optional={...event,basisDate:'2026-02-28',basisAssumed:true,source:{kind:'input',id:'in-1'},actorIds:['ac-1']};
const saved=I.appendEvent(state,optional,{now:'時間',id:'new'}).events[1];
ok('輸入來源可無關聯且保留選填欄',same(saved,{...optional,id:'new',at:'時間',relatedIds:[]}));
const milestones=[{id:'m1',archivedAt:'已歸檔'}];
ok('里程碑存在包括已歸檔',I.parentOf({milestoneId:'m1'},milestones)==='m1');
ok('里程碑預設日常營運',[{milestoneId:'ops'},{milestoneId:''},{},{milestoneId:'missing'},null].every(r=>I.parentOf(r,milestones)==='ops') && I.parentOf({milestoneId:'m1'},null)==='ops');
const functionRecord=Object.assign(()=>{}, {milestoneId:'m1'}), arrayRecord=Object.assign([], {milestoneId:'m1'});
ok('非物件紀錄預設日常營運',[functionRecord,arrayRecord,'m1'].every(r=>I.parentOf(r,milestones)==='ops'));
const actors=[{id:'pr-1'},{id:'pc-1'},{id:'ac-1',mergedInto:'ac-2'},{id:'other'}];
ok('名單存在不看字首及合併', ['pr-1','pc-1','ac-1','other'].every(id=>I.isActorId(id,actors)));
ok('名單不存在及無效輸入', !I.isActorId('missing',actors) && !I.isActorId('',actors) && !I.isActorId(1,actors) && !I.isActorId('pr-1',null));

for (const [name,a,b,expected] of [
  ['空值相同',null,[],true],['空值不同',null,'x',false],['日期相同','2026-11-13','2026-11-13',true],['日期不同','2026-11-13','2026-11-14',false],
  ['文字正規化','回覆 甲公司。','回覆甲公司',true],['文字不同','甲','乙',false],['數字相同',1,1,true],['數字不同',1,2,false],
  ['布林相同',true,true,true],['布林不同',true,false,false],['清單無次序',['a','b'],['b','a'],true],['清單不同',['a'],['b'],false],
  ['物件鍵次序',{a:1,b:{x:2,y:3}},{b:{y:3,x:2},a:1},true],['物件不同',{a:1},{a:2},false],['型別不同',1,'1',false]
]) ok('值比較 '+name,I.sameValue('todo','title',a,b)===expected);
const now='2026-11-13T12:00:00+00:00';
const change = (kind,id,more={}) => ({kind,id,how:'update',source:{kind:'input',id:'in-1'},by:'zero',basisDate:'2026-11-12',...more});
const call = (s,c,options={}) => I.applyChange(freeze(s),c,{now,...options});
const get = (s,k) => k==='todo'?s.tasks[0]:k==='milestone'?s.milestones[0]:k==='misc'?s.misc[0]:k==='nextAction'?s.company.nextExternalAction:s.company[k==='actor'?'actors':'assumptions'][0];
const fresh = () => ({tasks:[],milestones:[],misc:[],company:{assumptions:[],actors:[],nextExternalAction:{}}});
for (const kind of ['todo','milestone','assumption','actor','misc']) {
  const c=change(kind,'x',{how:'add',record:{id:'x'}}), first=call(fresh(),c), replay=call(first.state,c);
  ok(kind+' 加入及重播',first.result==='applied' && replay.result==='duplicate' && get(first.state,kind).createdAt===now);
  let code; try { call(first.state,{...c,source:{kind:'input',id:'other'}}); } catch(e) { code=e.code; } ok(kind+' 編號衝突',code==='ID_TAKEN');
}
let errorCode; try { call(fresh(),change('nextAction','next-action',{how:'add',record:{id:'next-action'}})); } catch(e) { errorCode=e.code; } ok('下一動作不得新增',errorCode==='CHANGE_INVALID');
try { call(fresh(),change('watch','x')); } catch(e) { errorCode=e.code; } ok('不支援種類',errorCode==='KIND_NOT_SUPPORTED');
for (const bad of [{id:''},{how:'split'},{source:{kind:'bad',id:'x'}},{source:{kind:'input',id:1}},{by:'other'},{basisDate:'2026-02-30'},{basisAssumed:'yes'},{set:{}},{how:'add',record:{id:'other'}}]) {
  let code; try { call(fresh(),change('todo','x',{set:{title:'新'},...bad})); } catch(e) { code=e.code; } ok('無效欄位 '+JSON.stringify(bad),code==='CHANGE_INVALID');
}
const fixedState=freeze({tasks:[{id:'t1',title:'一',history:[{field:'title',to:'一'}],createdAt:'原時間'},{id:'t2',title:'二'}]});
const fixedBefore=JSON.stringify(fixedState);
for (const set of [{id:'t2',title:'x'},{history:[]},{createdAt:'x'}]) {
  let code; try { call(fixedState,change('todo','t1',{set})); } catch(e) { code=e.code; }
  ok('固定欄位不可改 '+Object.keys(set)[0],code==='CHANGE_INVALID' && JSON.stringify(fixedState)===fixedBefore);
}
const base = freeze({tasks:[{id:'t',title:'舊',dueAt:'2026-11-20',basisDate:'2026-11-10'}],milestones:[],company:{}}), baseText=JSON.stringify(base);
const update = (s, extra={}, opts={}) => call(s,change('todo','t',{set:{title:'新'},...extra}),opts);
const newer=update(base); ok('較新改動及歷史',newer.result==='applied' && get(newer.state,'todo').title==='新' && same(Object.fromEntries(['field','from','to'].map(k=>[k,get(newer.state,'todo').history[0][k]])),{field:'title',from:'舊',to:'新'}) && get(newer.state,'todo').updatedAt===now && JSON.stringify(base)===baseText);
const replayNew=update(newer.state); ok('已寫入的改動重播不增歷史',replayNew.result==='duplicate' && replayNew.state===newer.state && get(replayNew.state,'todo').history.length===1);
const stale=update(base,{basisDate:'2026-11-09',confirmed:true}); ok('較舊只記歷史，確認不覆寫',stale.result==='staleOnly' && get(stale.state,'todo').title==='舊' && get(stale.state,'todo').history[0].stale===true);
const sameDay=update(base,{basisDate:'2026-11-10'}); ok('同日整筆不寫',sameDay.result==='needsFounder' && sameDay.why==='sameDay' && sameDay.state===base);
ok('假定新日期待確認',update(base,{basisAssumed:true}).why==='assumed');
ok('現值無日期待確認',update({tasks:[{id:'t',title:'舊'}]}).why==='assumed');
ok('缺現值較舊待確認',update({tasks:[{id:'t'}]}, {}, {newestDate:'2026-11-13'}).why==='olderMissing');
ok('確認解除同日衝突',update(base,{basisDate:'2026-11-10',confirmed:true}).result==='applied');
ok('同日創辦人頁面操作',update(base,{basisDate:'2026-11-10',confirmed:true,by:'founder',source:{kind:'op',id:'op1'}}).result==='applied');
for (const how of ['correct','restore']) ok(how+' 舊日期仍寫入',update(base,{how,basisDate:'2026-11-01'}).result==='applied');
const reinforced=update(base,{set:{title:'舊'}}), again=update(reinforced.state,{set:{title:'舊'}});
ok('相同值只記一次來源',reinforced.result==='reinforced' && !('field' in get(reinforced.state,'todo').history[0]) && again.result==='duplicate' && get(again.state,'todo').history.length===1);
const directReinforce=call(base,change('todo','t',{how:'reinforce'})); ok('直接補充來源及重播',directReinforce.result==='reinforced' && call(directReinforce.state,change('todo','t',{how:'reinforce'})).result==='duplicate');
const action=call({company:{nextExternalAction:{}}},change('nextAction','next-action',{set:{text:'聯絡'}})); ok('單一下一動作可更新',action.result==='applied' && action.state.company.nextExternalAction.text==='聯絡');
const mixed=update(base,{set:{title:'新',dueAt:'2026-11-20'}}); ok('多欄各有結果',mixed.result==='applied' && mixed.fields.title==='applied' && mixed.fields.dueAt==='reinforced' && get(mixed.state,'todo').history.length===2);
const blocked=update(base,{basisDate:'2026-11-10',set:{title:'新',dueAt:'2026-11-20'}}); ok('多欄有衝突全部不寫',blocked.result==='needsFounder' && blocked.state===base);
let seq=call({tasks:[{id:'t'}]},change('todo','t',{set:{dueAt:'2026-11-20'},basisDate:'2026-11-10'}));
seq=update(seq.state,{set:{title:'新'},basisDate:'2026-11-12',source:{kind:'input',id:'in-2'}});
seq=update(seq.state,{set:{dueAt:'2026-11-22'},basisDate:'2026-11-11',source:{kind:'input',id:'in-3'}});
ok('依據日期逐欄計算',seq.result==='applied' && get(seq.state,'todo').dueAt==='2026-11-22');
let as=freeze({company:{assumptions:[{id:'a',grade:'guess'}]}});
as=call(as,change('assumption','a',{actorId:'甲',set:{grade:'paid'},against:true})).state;
let second=call(as,change('assumption','a',{actorId:'乙',set:{grade:'stuck'},basisDate:'2026-11-10',source:{kind:'input',id:'in-2'}}));
ok('假設按對象比較並記反證',second.result==='applied' && get(as,'assumption').history[0].against===true && get(second.state,'assumption').history[1].grade==='stuck');
ok('同一對象較舊才過時',call(second.state,change('assumption','a',{actorId:'甲',set:{grade:'stuck'},basisDate:'2026-11-09',source:{kind:'input',id:'in-3'}})).result==='staleOnly');
const grouped=freeze({company:{assumptions:[{id:'grouped',grade:'stuck',history:[
  {field:'grade',to:'paid',basisDate:'2026-11-10'},
  {field:'grade',to:'stuck',actorId:'A',basisDate:'2026-11-12'},
  {field:'grade',to:'stale',basisDate:'2026-11-14',stale:true}
]}]}});
const groupApplied=call(grouped,change('assumption','grouped',{set:{grade:'stuck'},basisDate:'2026-11-13'}));
const groupEntry=get(groupApplied.state,'assumption').history.at(-1);
ok('假設空對象組以本組歷史比較及記錄原值',groupApplied.result==='applied' && groupEntry.from==='paid' && groupEntry.to==='stuck');
const groupReinforced=call(groupApplied.state,change('assumption','grouped',{actorId:'A',set:{grade:'stuck'},basisDate:'2026-11-14',source:{kind:'input',id:'in-A'}}));
ok('假設對象組以本組現值補強',groupReinforced.result==='reinforced');
const groupOlder=call(grouped,change('assumption','grouped',{set:{grade:'stuck'},basisDate:'2026-11-09',source:{kind:'input',id:'in-old'}}));
ok('假設空對象組按本組日期判斷過時',groupOlder.result==='staleOnly' && get(groupOlder.state,'assumption').history.at(-1).from==='paid');
const groupNew=call(grouped,change('assumption','grouped',{actorId:'B',set:{grade:'stuck'},basisDate:'2026-11-13',source:{kind:'input',id:'in-B'}}));
// 工作票 58（M-B）：原本沒有的值記為 null，存檔後仍可分辨「原本沒有」。
ok('假設新對象沒有現值',groupNew.result==='applied' && get(groupNew.state,'assumption').history.at(-1).from===null);
const groupFallback=call({company:{assumptions:[{id:'plain',grade:'paid',changedAt:'2026-11-10'}]}},change('assumption','plain',{set:{grade:'stuck'},basisDate:'2026-11-13'}));
ok('假設空對象組沒有歷史時取紀錄現值',groupFallback.result==='applied' && get(groupFallback.state,'assumption').history.at(-1).from==='paid');
const ms=call({milestones:[{id:'m'}]},change('milestone','m',{set:{short:'新'}})); ok('里程碑不新增 updatedAt',!('updatedAt' in get(ms.state,'milestone')));
const viewState=freeze({milestones:[{id:'m',short:'站',state:'active',targetDate:'2026-12-01'}],targetOverride:{m:'2026-11-01'},tasks:[],company:{assumptions:[],actors:[]}});
const viewRecords={todo:{id:'t',title:'工作',milestoneId:'missing',dueAt:'2026-11-01',actorIds:['a'],prospectId:'a',counterpartId:'b',counterpartIds:['c'],doneCounterpartIds:['d'],waitFor:{actorId:'e'},fromInput:'in-1',history:[{at:'2026-11-10',basisDate:'2026-11-09',source:{kind:'input',id:'in-2'},how:'update'}]},milestone:viewState.milestones[0],assumption:{id:'h',text:'假設',milestoneIds:['missing','m'],grade:'paid',sourceId:'ask-1',history:[{actorId:'a',grade:'paid',against:true,basisDate:'2026-11-10'}]},actor:{id:'a',name:'對象',kind:'customer',org:'公司'},nextAction:{text:'行動',date:'2026-11-01',milestoneId:'ops'},misc:{id:'z',text:'雜項',source:'in-3',reason:'原因'}};
for (const [kind,record] of Object.entries(viewRecords)) {
  const v=I.toItem(kind,freeze(record),viewState,'2026-11-13');
  ok(kind+' 檢視基本欄',v && v.kind===kind && v.title===({todo:'工作',milestone:'站',assumption:'假設',actor:'對象',nextAction:'行動',misc:'雜項'})[kind] && typeof v.status==='string' && Array.isArray(v.flags));
}
const vt=I.toItem('todo',viewRecords.todo,viewState,'2026-11-13');
ok('工作檢視來源對象及旗標',same(vt.actorIds,['a','b','c','d','e']) && vt.parent==='ops' && vt.flags.includes('unassigned') && vt.flags.includes('overdue') && vt.dueAt==='2026-11-01' && vt.sources.length===2 && vt.createdAt==='2026-11-10' && vt.updatedAt==='2026-11-10' && vt.basisDate==='2026-11-09');
const vm=I.toItem('milestone',viewRecords.milestone,viewState,'2026-11-13'); ok('里程碑採旁表目標日',vm.targetDate==='2026-11-01' && vm.dueAt===vm.targetDate && vm.flags.includes('overdue') && vm.flags.includes('dateAssumed'));
const va=I.toItem('assumption',viewRecords.assumption,viewState,'2026-11-13'); ok('假設證據及所屬里程碑',va.parent==='m' && va.evidence[0].against===true && va.sources[0].kind==='pack');
ok('下一動作固定編號',I.toItem('nextAction',viewRecords.nextAction,viewState,'2026-11-13').id==='next-action');
ok('非支援或非物件沒有檢視',I.toItem('watch',{},viewState)===null && I.toItem('todo',null,viewState)===null && I.toItem('todo',[],viewState)===null);
const collection=freeze({milestones:[{id:'m',short:'站',state:'done'},{id:'arch',archivedAt:'x'},{id:'pending',pendingReview:true}],tasks:[{id:'t',title:'工作',prospectId:'a'},{id:'ta',milestoneId:'arch'},{id:'tp',milestoneId:'pending'},{id:'old',status:'done',updatedAt:'2026-10-01'},{id:'cancel',status:'cancelled'}],company:{nextExternalAction:{text:'行動'},assumptions:[{id:'h'}],actors:[{id:'a'},{id:'b'},{id:'c',status:'inactive'},{id:'d',mergedInto:'a'}]},misc:[{id:'z'}]});
ok('清單類別次序',same(I.itemList(collection).map(x=>x.kind),['milestone','milestone','milestone','todo','todo','todo','todo','todo','nextAction','assumption','actor','actor','actor','actor','misc']));
const filtered=I.itemList(collection,{today:'2026-11-13',forZero:true}); ok('Zero 排除封存待審及過舊工作，保留已完成里程碑',same(filtered.filter(x=>x.kind==='todo').map(x=>x.id),['t']) && filtered.some(x=>x.id==='m'));
ok('按對象篩選',same(I.itemList(collection,{actorId:'a'}).map(x=>x.id),['t','a']));
ok('交易對象依舊欄及有效狀態',same(I.activeDealActors(freeze({...collection,tasks:[{id:'t',prospectId:'a',counterpartIds:['c','d']},{id:'done',status:'done',prospectId:'b'}]})),['a']));
const againstState=freeze({company:{assumptions:[{id:'against',grade:'did',changedAt:'2026-03-05',status:'active',sourceId:'original',history:[{field:'grade',from:'guess',to:'did',grade:'did',actorId:'A',basisDate:'2026-03-05'}]}],actors:[{id:'A'},{id:'B'}]}});
const againstChange=change('assumption','against',{actorId:'B',set:{grade:'said'},against:true,basisDate:'2026-03-05'});
const againstFirst=call(againstState,againstChange), againstRecord=get(againstFirst.state,'assumption'), againstEntry=againstRecord.history.at(-1);
ok('against preserves current fields and records voice', againstFirst.result==='staleOnly' && againstFirst.fields.grade==='against' && againstRecord.grade==='did' && againstRecord.changedAt==='2026-03-05' && againstRecord.status==='active' && againstRecord.sourceId==='original' && againstRecord.history.length===2 && againstEntry.from==='did' && againstEntry.to==='said' && againstEntry.grade==='said' && againstEntry.actorId==='B' && againstEntry.against===true && !Object.hasOwn(againstEntry,'stale'));
const againstReplay=call(againstFirst.state,againstChange);
ok('against replay is duplicate', againstReplay.result==='duplicate' && againstReplay.fields.grade==='duplicate' && againstReplay.state===againstFirst.state && get(againstReplay.state,'assumption').history.length===2);
const againstOlder=call(againstState,{...againstChange,basisDate:'2026-03-01'});
ok('against older date bypasses comparison', againstOlder.result==='staleOnly' && againstOlder.fields.grade==='against' && !Object.hasOwn(get(againstOlder.state,'assumption').history.at(-1),'stale'));
ok('against replay ignores how', call(againstFirst.state,{...againstChange,how:'correct'}).result==='duplicate');
const priorAgainst=freeze({company:{assumptions:[{id:'against',grade:'did',history:[{field:'grade',grade:'said',against:true,actorId:'B',source:{kind:'input',id:'in-1'}}]}]}});
ok('against replay uses recorded grade', call(priorAgainst,againstChange).result==='duplicate');
for (const bad of [{kind:'todo',set:{grade:'said'}},{set:{grade:'said',text:'other'}},{how:'reinforce',set:undefined},{how:'add',record:{id:'against'},set:undefined},{how:'add',record:{id:'against'},set:{grade:'said'}}]) {
  let code; try { call(againstState,{...againstChange,...bad}); } catch(e) { code=e.code; }
  ok('against invalid shape '+JSON.stringify(bad),code==='CHANGE_INVALID');
}
const mergeState=freeze({company:{actors:[{id:'C',mergedInto:'D'},{id:'D',mergedInto:'E'},{id:'E'}]}});
const staleVoice={id:'v1',grade:'did',history:[{field:'grade',from:'guess',to:'did',grade:'did',actorId:'A',basisDate:'2026-03-05'},{field:'grade',from:'did',to:'guess',grade:'guess',actorId:'A',basisDate:'2026-03-01',stale:true}]};
ok('view skips stale voice', I.toItem('assumption',staleVoice,mergeState).evidence.find(v=>v.actorId==='A').grade==='did');
ok('view retains legacy grade with text history', same(I.toItem('assumption',{id:'v2',grade:'did',history:[{field:'text',from:'a',to:'b'}]},mergeState).evidence,[{actorId:'',grade:'did',against:false,basisDate:''}]));
const mergedRecord={id:'v3',grade:'did',history:[{field:'grade',to:'did',grade:'did',actorId:'C',basisDate:'2026-03-05'}]};
ok('view groups merged actor', same(I.toItem('assumption',mergedRecord,mergeState).evidence,[{actorId:'E',grade:'did',against:false,basisDate:'2026-03-05'}]));
const legacyWritten=call({company:{assumptions:[{id:'legacy',grade:'did',changedAt:'2026-03-01'}]}},change('assumption','legacy',{actorId:'X',set:{grade:'paid'},basisDate:'2026-03-05'}));
const legacyState=structuredClone(legacyWritten.state); delete legacyState.company.assumptions[0].history[0].recordFrom;
ok('named legacy without recordFrom has no empty actor grade', call(legacyState,change('assumption','legacy',{set:{grade:'did'},basisDate:'2026-03-06',source:{kind:'input',id:'in-next'}})).result==='applied');
const mergedState=freeze({company:{...mergeState.company,assumptions:[mergedRecord]}});
ok('merged actor compares prior grade', call(mergedState,change('assumption','v3',{actorId:'E',set:{grade:'did'},basisDate:'2026-03-06'})).result==='reinforced');
ok('merged actor compares prior date', call(mergedState,change('assumption','v3',{actorId:'E',set:{grade:'said'},basisDate:'2026-03-01'})).result==='staleOnly');
ok('against voice is current for its actor', call(againstFirst.state,change('assumption','against',{actorId:'B',set:{grade:'said'},source:{kind:'input',id:'another'}})).result==='reinforced');
const voice36 = s => I.toItem('assumption', get(s,'assumption'), s).evidence.find(v => v.actorId === '')?.grade;
const start36 = () => ({company:{actors:[{id:'X'},{id:'B'}],assumptions:[{id:'case36',grade:'did',changedAt:'2026-03-05'}]}});
const c36 = (src, more) => change('assumption','case36',{source:{kind:'input',id:src},...more});
const x36 = call(start36(),c36('x36',{actorId:'X',set:{grade:'paid'},basisDate:'2026-03-10'}));
const xEntry36 = get(x36.state,'assumption').history.at(-1);
const empty36 = call(x36.state,c36('empty36',{set:{grade:'did'},basisDate:'2026-03-01'}));
ok('recordFrom captures record before named applied write', x36.result==='applied' && xEntry36.from===null && xEntry36.recordFrom==='did');
ok('empty voice and older equal submission agree', voice36(x36.state)==='did' && empty36.result==='reinforced' && get(empty36.state,'assumption').grade==='paid');
const stale36 = call(start36(),c36('stale36',{set:{grade:'said'},basisDate:'2026-03-01'}));
const staleEntry36 = get(stale36.state,'assumption').history.at(-1);
const direct36 = structuredClone(stale36.state); direct36.company.assumptions[0].grade='paid';
const newer36 = call(direct36,c36('newer36',{set:{grade:'said'},basisDate:'2026-03-20'}));
ok('stale recordFrom and unowned direct current agree', stale36.result==='staleOnly' && staleEntry36.recordFrom==='did' && voice36(direct36)==='paid' && newer36.result==='applied' && get(newer36.state,'assumption').grade==='said');
const plain36 = start36(), equal36 = call(plain36,c36('equal36',{set:{grade:'did'},basisDate:'2026-03-01'}));
ok('unowned legacy current agrees with empty voice', voice36(plain36)==='did' && equal36.result==='reinforced');
const against36 = call(start36(),c36('against36',{actorId:'B',against:true,set:{grade:'said'},basisDate:'2026-03-01'}));
const againstEntry36 = get(against36.state,'assumption').history.at(-1);
const view36 = I.toItem('assumption',get(against36.state,'assumption'),against36.state);
ok('against records prior grade without changing view basis', againstEntry36.recordFrom==='did' && view36.basisDate==='2026-03-05' && view36.grade==='did' && voice36(against36.state)==='did');
const namedAfterStale36 = call(stale36.state,c36('named-after-stale36',{actorId:'X',set:{grade:'paid'},basisDate:'2026-03-10'}));
const oldEmpty36 = structuredClone(namedAfterStale36.state); delete oldEmpty36.company.assumptions[0].history[0].recordFrom;
const oldEmptyEqual36 = call(oldEmpty36,c36('old-empty-equal36',{set:{grade:'did'},basisDate:'2026-03-01'}));
ok('legacy empty stale from supplies prior grade', voice36(oldEmpty36)==='did' && oldEmptyEqual36.result==='reinforced');
const emptyAgainst36 = call(start36(),c36('empty-against36',{against:true,set:{grade:'said'},basisDate:'2026-03-01'}));
const afterEmptyAgainst36 = call(emptyAgainst36.state,c36('after-empty-against36',{set:{grade:'did'},basisDate:'2026-03-02'}));
ok('empty against does not replace empty current', voice36(emptyAgainst36.state)==='did' && afterEmptyAgainst36.result==='reinforced');
const s46 = {company:{actors:[{id:'X'},{id:'Y'}], assumptions:[{id:'a46',grade:'said',status:'weakened',sourceId:'old',changedAt:'2026-11-01',history:[]}]}};
const v46 = {kind:'assumption',id:'a46',how:'reinforce',set:{grade:'did'},voiceOnly:true,actorId:'Y',by:'founder',source:{kind:'input',id:'in-46'},basisDate:'2026-11-12'};
const vr46=I.applyChange(s46,v46,{now:'now'}), ar46=vr46.state.company.assumptions[0];
ok('補強只寫對象說法並去重',vr46.result==='reinforced' && ar46.grade==='said' && ar46.status==='weakened' && ar46.sourceId==='old' && ar46.changedAt==='2026-11-01' && ar46.history[0].voice===true && ar46.history[0].from===null && ar46.history[0].recordFrom==='said' && I.toItem('assumption',ar46,vr46.state).evidence.some(v=>v.actorId==='Y' && v.grade==='did') && I.applyChange(vr46.state,v46,{now:'now'}).result==='duplicate');
for (const bad of [{kind:'todo'},{kind:'unknown'},{set:{grade:'did',status:'x'}},{actorId:7},{against:true},{against:false}]) { let code; try { I.applyChange(s46,{...v46,...bad},{now:'now'}); } catch(e) { code=e.code; } ok('補強無效參數被拒 '+JSON.stringify(bad),code==='CHANGE_INVALID'); }
const dated46={id:'a46',grade:'said',history:[{field:'grade',to:'said',basisDate:'2026-11-01'},{field:'grade',to:'did',basisDate:'',basisAssumed:true},{field:'grade',to:'paid',voice:true,basisDate:'2026-11-13'}]};
const view46=I.toItem('assumption',dated46,s46); ok('依據日期使用最後值歷史並略過說法',view46.basisDate==='' && view46.basisAssumed===true);

const before58={company:{actors:[{id:'X'}],assumptions:[{id:'a46',grade:'said',history:[{field:'grade',grade:'guess',to:'guess',actorId:'X',against:true,basisDate:'2026-11-13',basisAssumed:false}]}]}};
const older58=I.applyChange(before58,{...v46,actorId:'X',set:{grade:'said'},basisDate:'2026-11-10'},{now:'now'});
ok('舊說法標為過時，最新拒絕不變',older58.result==='staleOnly' && older58.state.company.assumptions[0].history.at(-1).stale===true && I.toItem('assumption',older58.state.company.assumptions[0],older58.state).evidence.find(v=>v.actorId==='X').against===true);
const date58={text:'甲',history:[{field:'text',how:'update',basisDate:'2026-11-10'},{field:'milestoneId',how:'correct',basisDate:'2026-11-01'}]};
ok('改所屬旗標不改依據日期',I.toItem('nextAction',date58,{}).basisDate==='2026-11-10');
// 工作票 F2：無對象說法獨立記錄、按日期比較及去重。
const f2state = {company:{actors:[{id:'X'}],assumptions:[{id:'f2',grade:'paid',history:[{field:'grade',to:'paid',grade:'paid',actorId:'X',basisDate:'2026-11-13',source:{kind:'input',id:'paid'}}]}]}};
const f2change = {kind:'assumption',id:'f2',how:'reinforce',set:{grade:'said'},voiceOnly:true,actorId:'',by:'zero',source:{kind:'input',id:'f2-new'},basisDate:'2026-11-13'};
const f2new = I.applyChange(f2state,f2change,{now}), f2record = f2new.state.company.assumptions[0];
ok('F2 無對象說法記入歷史並保持整體',f2new.result==='reinforced' && f2record.grade==='paid' && f2record.history.at(-1).voice===true && f2record.history.at(-1).actorId==='' && f2record.history.at(-1).grade==='said');
ok('F2 無對象說法重播去重',I.applyChange(f2new.state,f2change,{now}).result==='duplicate');
const f2old = I.applyChange(f2new.state,{...f2change,basisDate:'2026-11-10',source:{kind:'input',id:'f2-old'}},{now});
ok('F2 無對象較舊說法標記過時',f2old.result==='staleOnly' && f2old.state.company.assumptions[0].history.at(-1).stale===true && f2old.state.company.assumptions[0].grade==='paid');
for (const actorId of [null, 1, {}, undefined]) { let code; try { I.applyChange(f2state,{...f2change,actorId},{now}); } catch(e) { code=e.code; } ok('F2 非字串對象被拒 '+String(actorId),code==='CHANGE_INVALID'); }
for (const r of results) console.log((r.pass?'PASS ':'FAIL ')+r.name);
const pass=results.filter(r=>r.pass).length; console.log(`${pass}/${results.length} passed`); process.exit(pass===results.length?0:1);
