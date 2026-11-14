import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
const [PROTO, OUT] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
const C = await import(pathToFileURL(path.resolve(PROTO, 'sheet-confirm.mjs')));
const B = await import(pathToFileURL(path.resolve(PROTO, 'sheet-build.mjs')));
const P = await import(pathToFileURL(path.resolve(PROTO, 'people-ops.mjs')));
const I = await import(pathToFileURL(path.resolve(PROTO, 'item-ops.mjs')));
const read = file => JSON.parse(fs.readFileSync(fileURLToPath(new URL('../fixtures/changelist/' + file, import.meta.url)), 'utf8'));
const freeze = x => { if (x && typeof x === 'object' && !Object.isFrozen(x)) { Object.freeze(x); Object.values(x).forEach(freeze); } return x; };
const copy = x => structuredClone(x);
const pack = freeze(read('sample-pack.json')), answers = freeze(read('sample-answers.json'));
const state = freeze({ tasks: [
  { id:'fu-in-2026-11-03-091455-120-q2', title:'跟進綠野咖啡店試飲回覆', dueAt:'2026-11-20', status:'active', basisDate:'2026-11-10' },
  { id:'fu-in-2026-11-05-140210-331-q1', title:'寄報價', dueAt:'2026-11-21', status:'active', basisDate:'2026-11-10' },
  { id:'fu-in-2026-11-08-100030-007-q1', title:'帶樣品豆去綠野咖啡店', status:'active', basisDate:'2026-11-10' }
], milestones:[{id:'m2',state:'active'}], company:{ assumptions:[{id:'H1',grade:'said',history:[{at:'x',by:'founder',how:'update',field:'grade',from:'guess',to:'said',grade:'said',actorId:'pr-a1',basisDate:'2026-11-10',basisAssumed:false,source:{kind:'op',id:'old'}}]}, {id:'H2',grade:'said'}], actors:[{id:'pr-a1'}], nextExternalAction:{text:'約綠野咖啡店試飲',basisDate:'2026-11-10'} } });
const opts = freeze({today:'2026-11-13',now:'2026-11-13T12:00:00+00:00',newestDate:'2026-11-12',moneyOptions:['確認入帳','不入帳']});
const results = [], ok = (name, pass) => results.push({name,pass:!!pass});
const src = fs.readFileSync(path.resolve(PROTO, 'sheet-confirm.mjs'),'utf8');
const imports = [...src.matchAll(/\bfrom\s+['"]([^'"]+)['"]|createRequire\([^)]*\)\s*\(\s*['"]([^'"]+)['"]/g)].map(m => m[1] || m[2]);
ok('匯入及純函數限制', imports.every(x => ['node:module','./item-ops.mjs','./sheet-build.mjs','./people-ops.mjs','./ledger-ops.mjs','./schema.js'].includes(x)) && !/Date\.now|new\s+Date\s*\(|Math\.random|\bfs\.|\bimport\s*\(/.test(src));
const before=JSON.stringify({pack,answers,state,opts}), plan=C.sheetPlan(pack,answers,state,opts);
const step = (p,id) => p.steps.find(x => x.rowId===id);
ok('單頂覆蓋及日期',plan.header.basisDate==='2026-11-12' && plan.header.basisAssumed===false && step(plan,'r1')?.basisDate==='2026-11-12');
ok('跳過及修改',plan.skipped.includes('r12') && step(plan,'r2')?.to===answers.answers.r2.to && step(plan,'r2').founderEdited);
ok('改配對重新試算',step(plan,'r3')?.op==='update' && step(plan,'r3').field==='dueAt' && step(plan,'r3').to==='2026-11-20' && step(plan,'r3').change?.id===step(plan,'r3').target && step(plan,'r3').change?.set?.dueAt==='2026-11-20' && step(plan,'r3').founderEdited && !plan.changed.some(x=>x.rowId==='r3'));
const actor=P.nextActorId(pack.sheet.inputId,'r6');
ok('新對象先行及引用',plan.steps[0].rowId==='r6' && step(plan,'r6').target===actor && step(plan,'r7').actorIds[0]===actor);
ok('新工作及收支',step(plan,'r7').change?.record?.id===step(plan,'r7').target && step(plan,'r7').change.record.milestoneId==='m2' && step(plan,'r8').money.amountCents===50000 && !('change' in step(plan,'r8')));
ok('補強及不需決定',step(plan,'r9')?.change?.how==='reinforce' && step(plan,'r10')?.change===null && step(plan,'r11')?.change===null);
ok('改動不阻止確認',C.sheetConfirmable(plan));
const noAnswers=freeze({answers:{}}), missing=C.sheetPlan(pack,noAnswers,state,opts);
ok('必答及非必答預設',['r2','r3','r8'].every(id=>missing.missingRequired.includes(id)) && !!step(missing,'r1') && !C.sheetConfirmable(missing));
const bad=copy(answers); bad.answers.r1={choice:'edit',to:'2026-02-30'}; bad.answers.r5={choice:'edit',to:'x'}; bad.answers.r3={choice:'retarget',target:'不存在'};
const invalid=C.sheetPlan(pack,freeze(bad),state,opts);
ok('錯誤日期等級及配對', ['r1','r5','r3'].every(id=>invalid.invalid.some(x=>x.rowId===id)) && !C.sheetConfirmable(invalid));
const changedState=copy(state); changedState.tasks[0].dueAt='2026-11-21';
const from=C.sheetPlan(pack,answers,freeze(changedState),opts);
ok('現值改變',from.changed.some(x=>x.rowId==='r1' && x.reason==='from' && x.now.from==='2026-11-21') && !step(from,'r1'));
const opPack=copy(pack); opPack.questions[8].row.op='update';
const op=C.sheetPlan(freeze(opPack),answers,state,opts);
ok('處理種類改變',op.changed.some(x=>x.rowId==='r9' && x.reason==='op' && x.now.op==='reinforce') && !step(op,'r9'));
const skip=copy(answers); skip.answers.r6={choice:'skip'};
const dropped=C.sheetPlan(pack,freeze(skip),state,opts);
ok('略去新對象後引用行照常套用並記下連結',dropped.skipped.includes('r6') && !!step(dropped,'r7') && dropped.droppedLinks.some(x=>x.rowId==='r7' && x.ref==='row:r6') && !dropped.changed.some(x=>x.rowId==='r7'));
const money=copy(answers); money.answers.r8={value:'不入帳'};
ok('收支不入帳',C.sheetPlan(pack,freeze(money),state,opts).skipped.includes('r8'));
const edited=copy(answers); edited.answers.r7={choice:'edit',to:{action:'新行動',date:'2026-02-30'}};
ok('新事物件逐欄核對',C.sheetPlan(pack,freeze(edited),state,opts).invalid.some(x=>x.rowId==='r7'));
const header=copy(answers); header.sheet={basisDate:'2026-11-12',basisAssumed:true,inputId:'改錯',parent:'ops'};
const h=C.sheetPlan(pack,freeze(header),state,opts).header;
ok('只覆蓋允許欄位及確實日期',h.inputId===pack.sheet.inputId && h.parent==='ops' && h.basisAssumed===false);
const retargetNew=copy(answers); retargetNew.answers.r1={choice:'retarget',target:'new'};
const added=step(C.sheetPlan(pack,freeze(retargetNew),state,opts),'r1');
ok('現有跟進改為新增',added?.change?.record?.title===pack.questions[0].row.action && added.change.record.dueAt==='2026-11-27');
const cannotAdd=copy(answers); cannotAdd.answers.r5={choice:'retarget',target:'new'};
ok('不能製造缺少紀錄的新事項',C.sheetPlan(pack,freeze(cannotAdd),state,opts).invalid.some(x=>x.rowId==='r5'));
const matching = (p, st) => p.steps.every(s => {
  const needsChange=['followUp','taskDone','assumption','milestone','nextAction'].includes(s.kind) && (['add','update','close','reinforce'].includes(s.op) || s.op==='timeline' && s.target && s.target!=='new');
  if (!s.change) return !needsChange;
  try { const result=I.applyChange(st,s.change,{now:opts.now,newestDate:opts.newestDate}).result;
    // 工作票 58（H-A、H-B）：voiceOnly 只記說法，較新得 reinforced，較舊得 staleOnly，兩者都不改現值。
    return (s.op==='reinforce' && (['reinforced','duplicate'].includes(result) || s.change.voiceOnly && result==='staleOnly')) || (s.op==='timeline' && (result==='staleOnly' || s.change.voiceOnly && ['reinforced','duplicate'].includes(result))) || (['update','close','add'].includes(s.op) && result==='applied');
  } catch { return false; }
});
ok('樣本各步處理種類與寫入結果一致',matching(plan,state));
ok('凍結輸入不變',before===JSON.stringify({pack,answers,state,opts}));
// 出單後的核對與創辦人修改分開驗證。
const run = (id, answer, p=pack, st=state, o=opts) => { const a=copy(answers); a.answers[id]=answer; return C.sheetPlan(p,freeze(a),st,o); };
const has = (p,id,field) => p[field].some(x => typeof x==='string' ? x===id : x.rowId===id);
const target2=state.tasks[1].id;
const ret=run('r1',{choice:'retarget',target:target2});
ok('改配對現有工作取新現值',step(ret,'r1')?.from==='2026-11-21' && step(ret,'r1')?.op==='update' && step(ret,'r1').change?.id===target2 && step(ret,'r1').change?.set?.dueAt==='2026-11-27' && !has(ret,'r1','changed'));
const older=copy(answers); older.sheet={basisDate:'2026-11-09',basisAssumed:false};
const tl=C.sheetPlan(pack,freeze(older),state,opts);
ok('單頂較早日期寫入時間線',step(tl,'r1')?.op==='timeline' && step(tl,'r1').change?.how==='update' && !has(tl,'r1','changed'));
const reinforce=run('r1',{choice:'edit',to:'2026-11-20'});
ok('改回現值補強',step(reinforce,'r1')?.how==='reinforce' && !('set' in step(reinforce,'r1').change) && !has(reinforce,'r1','changed'));
const cancelled=copy(state); cancelled.tasks[0].status='cancelled';
const gone=C.sheetPlan(pack,answers,freeze(cancelled),opts);
ok('取消的目標列為 gone',gone.changed.some(x=>x.rowId==='r1' && x.reason==='gone' && x.now.op==='' && x.now.from===null));
const correctPack=copy(pack); correctPack.questions[8].row.corrects=true;
const cp=C.sheetPlan(freeze(correctPack),answers,state,opts), cs=step(cp,'r9');
// 工作票 58（H-A）：帶對象的同值假設行改以 voiceOnly 記說法，只帶級別一欄；其他補強仍不設 set。
ok('更正標記的補強不設 set',cs?.how==='reinforce' && cs.change?.how==='reinforce' && (cs.change.voiceOnly ? Object.keys(cs.change.set||{}).join()==='grade' : !('set' in cs.change)));
const noFieldPack=copy(pack); noFieldPack.questions[0].row.field=''; noFieldPack.questions[0].row.corrects=true;
ok('更新欠欄位',C.sheetPlan(freeze(noFieldPack),answers,state,opts).invalid.some(x=>x.rowId==='r1' && x.reason==='noField'));
ok('完成行不接受 edit',has(run('r4',{choice:'edit',to:{}}),'r4','invalid'));
ok('新對象 edit 必須有合格資料',[{}, {name:123,kind:'alien'}].every(to=>has(run('r6',{choice:'edit',to}),'r6','invalid')));
ok('空白文字不接受',has(run('r2',{choice:'edit',to:'   '}),'r2','invalid'));
ok('單欄不接受物件',has(run('r9',{choice:'edit',to:{grade:'paid'}}),'r9','invalid'));
const grade=run('r9',{choice:'edit',to:'paid'});
ok('補強行改值後重算',step(grade,'r9')?.op==='update' && step(grade,'r9').change?.set?.grade==='paid');
const closedPack=copy(pack), closedAnswers=copy(answers); closedPack.questions[0].closed={status:'superseded'}; closedPack.questions[1].closed={status:'superseded'}; delete closedAnswers.answers.r1; delete closedAnswers.answers.r2;
const closed=C.sheetPlan(freeze(closedPack),freeze(closedAnswers),state,opts);
ok('收起的行不出步驟亦不必答',!step(closed,'r1') && !has(closed,'r2','missingRequired'));
ok('只有 value 的 skip 生效',has(run('r1',{value:'skip'}),'r1','skipped'));
const elsewherePack=copy(pack), elsewhereAnswers=copy(answers); elsewherePack.questions[2].row.op='elsewhere'; delete elsewhereAnswers.answers.r3;
const elsewhere=C.sheetPlan(freeze(elsewherePack),freeze(elsewhereAnswers),state,opts);
ok('elsewhere 不是必答',!has(elsewhere,'r3','missingRequired'));
const elsewhereActor=copy(pack); elsewhereActor.questions[5].row.op='elsewhere';
const ep=C.sheetPlan(freeze(elsewhereActor),answers,state,opts);
ok('elsewhere 對象不配號並丟棄連結',step(ep,'r6')?.target==='new' && !step(ep,'r7').actorIds.includes(actor) && ep.droppedLinks.some(x=>x.rowId==='r7' && x.ref==='row:r6'));
let appliedState=copy(state); for (const id of ['r1','r2','r4','r5']) appliedState=I.applyChange(appliedState,step(plan,id).change,{now:opts.now,newestDate:opts.newestDate}).state;
const ap=C.sheetPlan(pack,answers,freeze(appliedState),{...opts,applied:['r1','r2','r4','r5','r6']});
ok('已寫入行不重算並保留對象引用',['r1','r2','r4','r5','r6'].every(id=>!step(ap,id) && !has(ap,id,'changed') && !has(ap,id,'missingRequired')) && step(ap,'r7').actorIds.includes(actor));
const rec=step(plan,'r7').change.record;
ok('新跟進對象及等候資料',rec.actorIds.includes(actor) && rec.waitFor?.kind==='external' && rec.waitFor.who==='陳小姐' && rec.waitFor.actorId===actor);
const longPack=copy(pack); longPack.questions[6].row.parent='m-missing';
const long=run('r7',{choice:'edit',to:{action:'甲'.repeat(100),date:'2026-11-25'}},freeze(longPack));
ok('新跟進標題及不存在的里程碑',step(long,'r7').change.record.title.length===40 && !('milestoneId' in step(long,'r7').change.record));
const namedNew=run('r1',{choice:'retarget',target:'new',to:{action:' 新動作 ',date:'2026-11-29'}});
ok('改配對新事用答案動作及日期',step(namedNew,'r1')?.change?.record?.title==='新動作' && step(namedNew,'r1').change.record.dueAt==='2026-11-29');
let throwsMoney=false, throwsType=false; try { const o={...opts}; delete o.moneyOptions; C.sheetPlan(pack,answers,state,o); } catch { throwsMoney=true; }
try { C.sheetPlan({...pack,type:'adhoc'},answers,state,opts); } catch { throwsType=true; }
ok('單類型及收支選項前提',throwsMoney && throwsType);
const badHeader=copy(answers); badHeader.sheet={actorIds:'pr-a1',parent:5,basisDate:'2026-02-30'};
const bh=C.sheetPlan(pack,freeze(badHeader),state,opts);
ok('單頂型別不合不採用',bh.invalid.filter(x=>x.rowId==='sheet').length===3 && Array.isArray(bh.header.actorIds) && bh.header.parent===pack.sheet.parent && bh.header.basisDate===pack.sheet.basisDate);
const emptyHeader=copy(answers); emptyHeader.sheet={basisDate:'',basisAssumed:true};
const eh=C.sheetPlan(pack,freeze(emptyHeader),state,opts);
ok('明示記不起時行日期變為假定',eh.header.basisDate==='' && eh.header.basisAssumed===true && step(eh,'r1').basisDate==='' && step(eh,'r1').basisAssumed===true);
const zero=C.sheetPlan(pack,answers,state,{...opts,by:'zero'});
ok('自動確認不帶 confirmed',step(zero,'r1').change.by==='zero' && !('confirmed' in step(zero,'r1').change));
const itemDate=copy(pack); itemDate.questions[0].row.dateFrom='item'; itemDate.questions[0].row.basisDate='2026-11-11'; itemDate.questions[0].row.basisAssumed=false;
ok('項目明示日期不被單頂覆蓋',step(C.sheetPlan(freeze(itemDate),answers,state,opts),'r1')?.basisDate==='2026-11-11');
const badNew=run('r1',{choice:'retarget',target:'new',to:{action:null}});
ok('改配對新事的指定動作必須合格',has(badNew,'r1','invalid'));
const correctionPack=copy(pack); correctionPack.questions[0].row.corrects=true; correctionPack.questions[0].row.basisDate='2026-11-09'; correctionPack.questions[0].row.basisAssumed=false; correctionPack.questions[0].row.dateFrom='item';
const correction=C.sheetPlan(freeze(correctionPack),answers,state,opts);
ok('更正不因較舊日期變時間線',step(correction,'r1')?.op==='update' && step(correction,'r1').change?.how==='correct' && !has(correction,'r1','changed'));
const happenedPack=copy(pack); happenedPack.questions[9].row.target='';
ok('沒有現有目標的時間線不產生 change',step(C.sheetPlan(freeze(happenedPack),answers,state,opts),'r10')?.change===null);

// 第二輪反例：對照實際寫入結果，而非只驗證有回傳值。
const input={id:'in-2026-11-12-090000-001',eventDate:'2026-11-12',dateAssumed:false};
const buildOpts={input,today:opts.today,now:opts.now,newestDate:opts.newestDate,moneyOptions:opts.moneyOptions};
const sheetOf=rows=>B.buildSheet({input,rows,packId:'p',now:opts.now,fromRun:'r',title:'t',context:'c',afterConfirm:'a'});
const one=(item,st,answer={choice:'accept'},options=opts)=>{
  const rows=B.rowsFromItems([item],st,buildOpts), pk=sheetOf(rows);
  return {rows,plan:C.sheetPlan(pk,{answers:{r1:answer}},st,options)};
};
const hist=(field,from,to,extra={})=>({at:'x',by:'founder',how:'update',field,from,to,basisDate:'2026-11-12',basisAssumed:false,source:{kind:'op',id:'old'},...extra});
const milestoneState={...state,milestones:[{id:'m2',state:'active',history:[hist('state','planned','active')]}]};
const ms=one({kind:'milestone',id:'m2',asOf:'2026-11-10',corrects:true,sourceQuote:'11 月 10 日完成'},milestoneState,undefined,{...opts,by:'zero'});
const msStep=step(ms.plan,'r1'), msWrite=I.applyChange(milestoneState,msStep.change,{now:opts.now,newestDate:opts.newestDate});
ok('里程碑較舊更正自動確認只寫時間線',ms.rows[0].row.op==='timeline' && msStep.how==='status' && msWrite.result==='staleOnly' && msWrite.state.milestones[0].state==='active' && matching(ms.plan,milestoneState));
const taskState={...state,tasks:[{id:'t1',title:'跟進',status:'active',history:[hist('status','planned','active')]}]};
const taskRow={op:'timeline',kind:'taskDone',target:'t1',field:'status',from:'active',to:'done',actorIds:[],basisDate:'2026-11-10',basisAssumed:false,dateFrom:'item',parent:'ops',corrects:true};
const taskPack=sheetOf([{id:'r1',kind:'row',row:taskRow}]);
const taskPlan=C.sheetPlan(taskPack,{answers:{}},taskState,{...opts,by:'zero'}), taskStep=step(taskPlan,'r1');
let taskWrite; try { taskWrite=I.applyChange(taskState,taskStep?.change,{now:opts.now,newestDate:opts.newestDate}); } catch {}
ok('工作完成較舊更正只寫時間線',taskStep?.how==='status' && taskWrite?.result==='staleOnly' && taskWrite.state.tasks[0].status==='active' && matching(taskPlan,taskState));
for (const next of [undefined,{text:'原動作',basisDate:'2026-11-10',cancelledAt:'2026-11-11'}]) {
  const st={...state,company:{...state.company,nextExternalAction:next}}, x=one({kind:'nextAction',text:'新動作'},st);
  ok('未設定或取消的對外動作可確認',x.rows[0].row.op==='update' && !has(x.plan,'r1','changed') && !!step(x.plan,'r1') && matching(x.plan,st));
}
const assumptionState={...state,company:{...state.company,assumptions:[{id:'H1',grade:'said',history:[hist('grade','guess','paid',{actorId:'a',basisDate:'2026-11-05'}),hist('grade','paid','said',{actorId:'b',basisDate:'2026-11-08'})]}]}};
const ass=one({kind:'assumption',id:'H1',grade:'paid',actors:['a']},assumptionState);
const assStep=step(ass.plan,'r1'), assWrite=I.applyChange(assumptionState,assStep.change,{now:opts.now,newestDate:opts.newestDate});
ok('假設依同一對象分組補強',ass.rows[0].row.op==='reinforce' && assStep.change.actorId==='a' && assWrite.result==='reinforced' && matching(ass.plan,assumptionState));
const assumedItem=one({kind:'followUp',sameAsTask:state.tasks[0].id,action:'跟進',date:'2026-11-27',basisAssumedWhy:'沒有日期'},state);
ok('未更改單頂保留逐項假定',step(assumedItem.plan,'r1').basisAssumed===true && matching(assumedItem.plan,state));
const remember=C.sheetPlan(sheetOf(assumedItem.rows),{sheet:{basisAssumed:true},answers:{r1:{choice:'accept'}}},state,opts);
ok('記不起日期套用到輸入日期行',step(remember,'r1').basisDate==='' && step(remember,'r1').basisAssumed===true && matching(remember,state));
const withM3={...state,milestones:[...state.milestones,{id:'m3',state:'active'}]};
const station=run('r7',{choice:'edit',to:{action:'新行動',date:'2026-11-25',station:'m3'}},pack,withM3);
ok('修改所屬以新站為準',step(station,'r7').parent==='m3' && step(station,'r7').change.record.milestoneId==='m3' && matching(station,withM3));
const malformed=one({kind:'followUp',date:'2026-11-27'},state);
ok('欠動作的雜項不令確認拋錯',malformed.rows[0].row.to.reason==='badShape' && !!step(malformed.plan,'r1') && matching(malformed.plan,state));
const broken=copy(malformed.rows); broken[0].row={...broken[0].row,op:'add',kind:'followUp',to:{date:'2026-11-27'}};
ok('確認防守不完整的新跟進',has(C.sheetPlan(sheetOf(broken),{answers:{r1:{choice:'accept'}}},state,opts),'r1','invalid'));
const term=one({kind:'newTerm',name:'星塵慢烘禮盒',termKind:'product'},state,{choice:'edit',to:{name:'星塵慢烘禮盒',aliases:['星塵禮盒'],kind:'product'}});
ok('常用名稱允許合格修改',!!step(term.plan,'r1') && !has(term.plan,'r1','invalid') && matching(term.plan,state));
ok('第一收支選項產生步驟',!!step(plan,'r8'));
ok('收支不可編輯',has(run('r8',{choice:'edit',value:'確認入帳',to:{amountCents:1}}),'r8','invalid'));
let threeMoney=false; try { C.sheetPlan(pack,answers,state,{...opts,moneyOptions:['一','二','三']}); } catch { threeMoney=true; }
ok('三個收支選項直接丟錯',threeMoney);
const sameTarget=run('r1',{choice:'retarget',target:state.tasks[0].id},pack,freeze(changedState));
ok('改配對同一目標照核對變動',sameTarget.changed.some(x=>x.rowId==='r1' && x.reason==='from'));
const nameSpace=run('r6',{choice:'edit',to:{name:' 陳小姐 ',kind:'customer'}});
ok('等候對象名稱去空白',step(nameSpace,'r7').change.record.waitFor.who==='陳小姐' && matching(nameSpace,state));
const spacedState={...state,company:{...state.company,actors:[{id:'a',name:'  甲  '}]}};
const spaced=one({kind:'followUp',action:'等回覆',date:'2026-11-27',actors:['a'],by:'other'},spacedState);
ok('帳本對象名稱亦去空白',step(spaced.plan,'r1').change.record.waitFor.who==='甲' && matching(spaced.plan,spacedState));
const sameUnchanged=run('r1',{choice:'retarget',target:state.tasks[0].id});
ok('原目標改配對視作接受',step(sameUnchanged,'r1')?.founderEdited===false && matching(sameUnchanged,state));
const grouped=one({kind:'assumption',id:'H1',grade:'paid',actors:['row:r6','a']},assumptionState);
ok('假設略過同單引用取現有對象',step(grouped.plan,'r1').change.actorId==='a' && matching(grouped.plan,assumptionState));
ok('其他確認情況的處理種類與寫入一致',[ret,tl,reinforce,grade,closed,elsewhere,ep,ap,long,namedNew,correction,{...zero,steps:zero.steps.filter(s=>s.rowId!=='r5')}].every(p=>matching(p,state)));
const legacyNoActorPack=copy(pack); legacyNoActorPack.questions[4].actorIds=[]; legacyNoActorPack.questions[4].row.actorIds=[];
const legacyNoActorPlan=C.sheetPlan(legacyNoActorPack,answers,state,{...opts,by:'zero'});
ok('舊帳本缺依據日期的不同值不能自動寫入',!B.autoConfirmable(legacyNoActorPack) && I.applyChange(state,step(legacyNoActorPlan,'r5').change,{now:opts.now,newestDate:opts.newestDate}).result==='needsFounder');
const legacyNamedWrite=I.applyChange(state,step(zero,'r5').change,{now:opts.now,newestDate:opts.newestDate});
ok('legacy missing date with actor',step(zero,'r5').change.actorId==='pr-a1' && legacyNamedWrite.result==='applied' && legacyNamedWrite.state.company.assumptions[1].grade==='paid');

// 第三輪：舊帳本、單頂、收支和出單後里程碑變動。
const legacy={...state,company:{...state.company,assumptions:[{id:'H1',grade:'said'},{id:'H2',grade:'paid',changedAt:'2026-11-11'}]}};
const legacySame=one({kind:'assumption',id:'H1',grade:'said'},legacy,undefined,{...opts,by:'zero'});
const legacySameStep=step(legacySame.plan,'r1');
let legacySameWrite; try { legacySameWrite=I.applyChange(legacy,legacySameStep.change,{now:opts.now,newestDate:opts.newestDate}); } catch {}
ok('舊帳本同值按整體補強並可自動確認',legacySame.rows[0].row.op==='reinforce' && B.autoConfirmable(sheetOf(legacySame.rows)) && C.sheetConfirmable(legacySame.plan) && !legacySameStep?.change?.actorId && legacySameWrite?.result==='reinforced' && matching(legacySame.plan,legacy));
const legacyOld=one({kind:'assumption',id:'H2',grade:'said',asOf:'2026-11-09'},legacy,undefined,{...opts,by:'zero'});
const legacyOldStep=step(legacyOld.plan,'r1');
let legacyOldWrite; try { legacyOldWrite=I.applyChange(legacy,legacyOldStep.change,{now:opts.now,newestDate:opts.newestDate}); } catch {}
ok('舊帳本較舊只入時間線並保留現值',legacyOld.rows[0].row.op==='timeline' && !legacyOldStep?.change?.actorId && legacyOldWrite?.result==='staleOnly' && legacyOldWrite?.state.company.assumptions[1].grade==='paid' && matching(legacyOld.plan,legacy));
const legacySameNamed=one({kind:'assumption',id:'H1',grade:'said',actors:['pr-a1']},legacy,undefined,{...opts,by:'zero'});
const sameNamedWrite=I.applyChange(legacy,step(legacySameNamed.plan,'r1').change,{now:opts.now,newestDate:opts.newestDate});
ok('legacy same grade with actor',legacySameNamed.rows[0].row.op==='reinforce' && B.autoConfirmable(sheetOf(legacySameNamed.rows)) && step(legacySameNamed.plan,'r1').change.actorId==='pr-a1' && step(legacySameNamed.plan,'r1').change.how==='reinforce' && step(legacySameNamed.plan,'r1').change.voiceOnly===true && !Object.hasOwn(step(legacySameNamed.plan,'r1').change,'confirmed') && sameNamedWrite.result==='reinforced' && sameNamedWrite.state.company.assumptions[0].grade==='said' && sameNamedWrite.state.company.assumptions[0].history.some(h=>h.actorId==='pr-a1' && h.field==='grade'));
const legacyOldNamed=one({kind:'assumption',id:'H2',grade:'said',actors:['pr-a1'],asOf:'2026-11-09'},legacy,undefined,{...opts,by:'zero'});
const oldNamedWrite=I.applyChange(legacy,step(legacyOldNamed.plan,'r1').change,{now:opts.now,newestDate:opts.newestDate});
ok('legacy older grade with actor',legacyOldNamed.rows[0].row.op==='update' && !B.autoConfirmable(sheetOf(legacyOldNamed.rows)) && step(legacyOldNamed.plan,'r1').change.actorId==='pr-a1' && oldNamedWrite.result==='needsFounder' && oldNamedWrite.why==='olderMissing' && oldNamedWrite.state.company.assumptions[1].grade==='paid');
const noDate=copy(answers); noDate.sheet={basisDate:'',basisAssumed:false};
const noDatePlan=C.sheetPlan(pack,freeze(noDate),state,opts);
ok('空日期及非假定保持出單單頂',noDatePlan.header.basisDate===pack.sheet.basisDate && noDatePlan.header.basisAssumed===pack.sheet.basisAssumed);
const trueDate=copy(answers); trueDate.sheet={basisDate:'2026-11-12',basisAssumed:true};
const trueDatePlan=C.sheetPlan(pack,freeze(trueDate),state,opts);
ok('真實日期優先於假定標記',trueDatePlan.header.basisDate==='2026-11-12' && trueDatePlan.header.basisAssumed===false);
ok('收支不可改配對',has(run('r8',{choice:'retarget',value:'確認入帳',target:'x'}),'r8','invalid'));
ok('收支選擇與入帳值須一致',has(run('r8',{choice:'skip',value:'確認入帳'}),'r8','invalid') && has(run('r8',{choice:'accept',value:'不入帳'}),'r8','invalid'));
const archivedPack=sheetOf(B.rowsFromItems([{kind:'milestone',id:'m2'}],state,buildOpts));
for (const [label,patch] of [['歸檔',{archivedAt:'2026-11-13'}],['停用',{pathStatus:'retired'}]]) {
  const st={...state,milestones:[{...state.milestones[0],...patch}]};
  const p=C.sheetPlan(archivedPack,{answers:{r1:{choice:'accept'}}},st,opts);
  ok('出單後里程碑'+label+'為 gone',p.changed.some(x=>x.rowId==='r1' && x.reason==='gone') && !step(p,'r1'));
}
const cancelledAgain={...state,company:{...state.company,nextExternalAction:{text:'原動作',basisDate:'2026-11-10',cancelledAt:'2026-11-11'}}};
const repeatAction=one({kind:'nextAction',text:'原動作'},cancelledAgain);
ok('已取消動作相同文字重提需確認',repeatAction.rows[0].row.op==='update' && !B.autoConfirmable(sheetOf(repeatAction.rows)) && !!step(repeatAction.plan,'r1'));

const revisionRows21=B.rowsFromItems([{kind:'followUp',revisionOfTaskId:state.tasks[0].id,action:'修改後標題',date:'2026-11-29'}],state,buildOpts);
const revisionPack21=sheetOf(revisionRows21), revisionPlan21=C.sheetPlan(revisionPack21,{answers:{}},state,opts);
let revisionState21=copy(state); for (const part of revisionPlan21.steps) if(part.change) revisionState21=I.applyChange(revisionState21,part.change,{now:opts.now,newestDate:opts.newestDate}).state;
ok('確認修改版更新原工作且沒有新增', revisionRows21.length===2 && revisionState21.tasks.length===state.tasks.length && revisionState21.tasks[0].dueAt==='2026-11-29' && revisionState21.tasks[0].title==='修改後標題');
const titlePack21=sheetOf([revisionRows21.find(q=>q.row.field==='title')]);
const titleId21=titlePack21.questions[0].id;
ok('標題修改核對', !has(C.sheetPlan(titlePack21,{answers:{[titleId21]:{choice:'edit',to:' 新名稱 '}}},state,opts),titleId21,'invalid') && has(C.sheetPlan(titlePack21,{answers:{[titleId21]:{choice:'edit',to:' '}}},state,opts),titleId21,'invalid'));
const stationState21={...state,tasks:state.tasks.map((t,i)=>i===0?{...t,milestoneId:'m2'}:t),milestones:[...state.milestones,{id:'m3',state:'active'},{id:'m4',state:'active',archivedAt:'2026-11-01'}]};
const stationRows21=B.rowsFromItems([{kind:'followUp',revisionOfTaskId:state.tasks[0].id,action:state.tasks[0].title,date:'2026-11-29',station:'m3'}],stationState21,buildOpts);
const stationPack21=sheetOf([stationRows21.find(q=>q.row.field==='milestoneId')]), stationId21=stationPack21.questions[0].id;
const stationPlan21=value=>C.sheetPlan(stationPack21,{answers:{[stationId21]:{choice:'edit',to:value}}},stationState21,opts);
ok('所屬修改只接受未歸檔里程碑或 ops',['m3','ops'].every(v=>!has(stationPlan21(v),stationId21,'invalid')) && ['m4','missing'].every(v=>has(stationPlan21(v),stationId21,'invalid')));
const minutesRows21=B.rowsFromItems([{kind:'followUp',action:'會議工作',date:'2026-12-12',sourceLine:'會議原句'}],state,{...buildOpts,input:{...input,minutes:{id:'min-1'}}});
const minutesPlan21=C.sheetPlan(sheetOf(minutesRows21),{answers:{}},state,opts);
ok('新工作計劃保留會議來源',step(minutesPlan21,'r1')?.change?.record?.minutesSource?.line==='會議原句' && step(minutesPlan21,'r1')?.change?.record?.minutesSource?.id==='min-1');
const minutesEdited21=C.sheetPlan(sheetOf(minutesRows21),{answers:{r1:{choice:'edit',to:{action:'改過的會議工作',date:'2026-12-13'}}}},state,opts);
ok('修改新工作後保留會議來源',step(minutesEdited21,'r1')?.change?.record?.minutesSource?.id==='min-1');
const b19State=copy(state); b19State.company.actors[0].name='A'; b19State.company.actors[0].role='Old'; b19State.company.actors[0].roleBasisDate='2026-11-01';
const b19Rows=B.rowsFromItems([{kind:'misc',text:'x'}],b19State,{input:{id:'in-b19',eventDate:'2026-11-12'},now:opts.now});
const actorRow={...b19Rows[0],id:'r1',row:{...b19Rows[0].row,kind:'actorUpdate',op:'update',target:'pr-a1',field:'role',from:'Old',to:'New'}};
const happenedRow={...b19Rows[0],id:'r2',row:{...b19Rows[0].row,kind:'happened',op:'timeline',target:'new',field:'',from:null,to:{title:'Event'}}};
const b19Plan=C.sheetPlan({type:'changeList',sheet:{inputId:'in-b19'},questions:[actorRow,happenedRow]},{answers:{}},b19State,opts);
ok('actor update change',b19Plan.steps[0]?.change?.kind==='actor' && b19Plan.steps[0].change.set.role==='New' && b19Plan.steps[0].change.confirmed===true);
ok('happened has no change',b19Plan.steps[1]?.kind==='happened' && b19Plan.steps[1].change===null);
const matchedTimeline={...happenedRow,sameThing:true,row:{...happenedRow.row,kind:'taskDone',op:'timeline',target:'fu-in-2026-11-03-091455-120-q2',field:'status',from:'active',to:'done',basisDate:'2026-11-01'}};
const matchPlan=C.sheetPlan({type:'changeList',sheet:{inputId:'in-b19'},questions:[matchedTimeline]},{answers:{}},b19State,opts);
ok('matched happened requires answer',matchPlan.missingRequired.includes('r2'));
// 核對出單與試算的處理種類，並保留反面紀錄。
const driftState={...state,company:{...state.company,assumptions:[{id:'H1',grade:'said',basisDate:'2026-11-13'}]}};
const driftRow={op:'timeline',kind:'assumption',target:'H1',field:'grade',from:'said',to:'said',actorIds:[],basisDate:'2026-11-11',basisAssumed:false,dateFrom:'item'};
const driftPlan=(row,st=driftState)=>C.sheetPlan(sheetOf([{id:'r1',kind:'row',row}]),{answers:{r1:{choice:'accept'}}},st,opts);
const driftForward=driftPlan(driftRow), driftForwardStep=step(driftForward,'r1');
let driftForwardWrite; try { driftForwardWrite=I.applyChange(driftState,driftForwardStep.change,{now:opts.now,newestDate:opts.newestDate}); } catch {}
ok('時間線轉補強保留原處理及現值',B.trialRow(driftState,driftRow,{inputId:input.id,now:opts.now,newestDate:opts.newestDate}).op==='reinforce' && !has(driftForward,'r1','changed') && driftForwardStep?.op==='timeline' && driftForwardWrite?.state.company.assumptions[0].grade==='said');
const driftReverseRow={...driftRow,op:'reinforce',to:'paid'};
// 反方向要有較新的確實依據（歷史），試算才會判為只入時間線；只放記錄欄的 basisDate 會判為日期不明。
const driftHistState={...driftState,company:{...driftState.company,assumptions:[{id:'H1',grade:'said',history:[{at:'2026-11-13T09:00:00Z',by:'founder',how:'update',field:'grade',from:'guess',to:'said',grade:'said',recordFrom:'guess',basisDate:'2026-11-13',basisAssumed:false,source:{kind:'input',id:'in-drift-newer'}}]}]}};
const driftReverse=driftPlan(driftReverseRow,driftHistState);
ok('補強轉時間線保留原處理',B.trialRow(driftHistState,driftReverseRow,{inputId:input.id,now:opts.now,newestDate:opts.newestDate}).op==='timeline' && !has(driftReverse,'r1','changed') && step(driftReverse,'r1')?.op==='reinforce');
const driftUpdate=driftPlan({...driftRow,op:'update'});
ok('更新轉補強仍列處理種類改變',driftUpdate.changed.some(x=>x.rowId==='r1' && x.reason==='op' && x.now.op==='reinforce'));
const driftFrom=driftPlan({...driftRow,from:'guess'});
ok('現值不同仍優先列現值改變',driftFrom.changed.some(x=>x.rowId==='r1' && x.reason==='from' && x.now.from==='said'));
const driftAgainstRow={...driftRow,against:true,to:'paid'};
const driftAgainst=driftPlan(driftAgainstRow), driftAgainstStep=step(driftAgainst,'r1');
let driftAgainstWrite; try { driftAgainstWrite=I.applyChange(driftState,driftAgainstStep.change,{now:opts.now,newestDate:opts.newestDate}); } catch {}
ok('反面紀錄繼續寫入而不改現值',driftAgainstStep?.change?.against===true && driftAgainstWrite?.result==='staleOnly' && driftAgainstWrite.state.company.assumptions[0].grade==='said' && driftAgainstWrite.state.company.assumptions[0].history.some(h=>h.against===true));

// 工作票 63：別名目標、同單連結及出單後名單變化。
const st63={...copy(state),company:{...copy(state.company),actors:[{id:'p1',name:'何志明',status:'active'},{id:'old',name:'舊名',mergedInto:'p1'},{id:'inactive',name:'停用',status:'inactive'}]}};
const bo63={input:{id:'in-63',eventDate:'2026-11-12'},today:opts.today,now:opts.now};
const qr63=B.rowsFromItems([{kind:'newActor',name:'何志明校長',actorKind:'customer'},{kind:'followUp',action:'再聯絡',date:'2026-12-12',actors:['row:r1']}],st63,bo63);
const pk63={type:'changeList',sheet:{inputId:'in-63'},questions:qr63};
const plan63=(a,st=st63,extra={})=>C.sheetPlan(pk63,{answers:a},st,{...opts,...extra});
const alias63=plan63({r1:{choice:'retarget',target:'p1'}});
ok('別名步驟及同單連結',step(alias63,'r1')?.op==='alias' && step(alias63,'r1').target==='p1' && step(alias63,'r2')?.actorIds[0]==='p1' && !alias63.droppedLinks.length);
const merged63=plan63({r1:{choice:'retarget',target:'old'}});
ok('已合併目標解析至最終對象',step(merged63,'r1')?.target==='p1' && step(merged63,'r2')?.actorIds[0]==='p1');
ok('無效目標拒收',['inactive','missing','new'].every(target=>plan63({r1:{choice:'retarget',target}}).invalid.some(x=>x.rowId==='r1')));
const partial63=plan63({r1:{choice:'retarget',target:'old'}},st63,{applied:['r1']});
ok('已套用別名行的同單連結',step(partial63,'r2')?.actorIds[0]==='p1' && !partial63.droppedLinks.length);
const missing63=plan63({});
ok('近似對象必須作答',missing63.missingRequired.includes('r1') && !step(missing63,'r1'));
const old63=structuredClone(pk63); delete old63.questions[0].sameThing; for(const k of ['similarTo','similarHow','candidate','candidateTitle']) delete old63.questions[0].row[k];
const late63=C.sheetPlan(old63,{answers:{r1:{choice:'accept'}}},st63,opts);
ok('出單後出現近似需重新決定',late63.changed.some(x=>x.rowId==='r1' && x.reason==='similar' && x.now.op==='similar' && x.now.similarTo==='p1' && x.now.similarName==='何志明') && !step(late63,'r1'));
ok('已知近似仍可選另一對象',step(plan63({r1:{choice:'accept'}}),'r1')?.op==='add');
// 工作票 71：修改成員資料及名稱改配對。
const teamState71={...state,company:{...state.company,terms:[{id:'tn-1',name:'星塵咖啡'}]}};
const make71=(item,answer)=>{const qs=B.rowsFromItems([item],teamState71,{input:{id:'in-71'},now:opts.now});return C.sheetPlan({id:'p71',type:'changeList',sheet:{inputId:'in-71'},questions:qs},{answers:{r1:answer}},teamState71,opts);};
const actor71={kind:'newActor',name:'成員甲',actorKind:'customer'};
ok('無效成員工作類型拒收',make71(actor71,{choice:'edit',to:{name:'成員甲',kind:'team',teamType:'wrong'}}).invalid.some(x=>x.rowId==='r1'));
ok('改為成員欠工作類型拒收',make71(actor71,{choice:'edit',to:{name:'成員甲',kind:'team'}}).invalid.some(x=>x.rowId==='r1'));
ok('有效成員工作類型可修改',step(make71(actor71,{choice:'edit',to:{name:'成員甲',kind:'team',teamType:'fulltime'}}),'r1')?.to.teamType==='fulltime');
const newTerm71={kind:'newTerm',name:'星塵咖啡豆',termKind:'product',similarTo:'tn-1'};
const alias71=make71(newTerm71,{choice:'retarget',target:'tn-1'});
ok('新名稱可改為現有名稱別名',step(alias71,'r1')?.op==='alias' && step(alias71,'r1')?.target==='tn-1');
ok('名稱目標不存在拒收',['missing','new'].every(target=>make71(newTerm71,{choice:'retarget',target}).invalid.some(x=>x.rowId==='r1')));
// 工作票 74：有衝突的說法必須作答，確認後仍能記錄。
const voiceState74={...state,company:{...state.company,assumptions:[{id:'H1',grade:'said',history:[{field:'grade',to:'said',against:true,actorId:'pr-a1',basisDate:'2026-11-13',basisAssumed:false}]}]}};
const voiceRows74=B.rowsFromItems([{kind:'assumption',id:'H1',grade:'said',actors:['pr-a1']}],voiceState74,{input:{id:'in-voice74',dateAssumed:true},now:opts.now});
const voicePack74={type:'changeList',sheet:{inputId:'in-voice74'},questions:voiceRows74};
const missingVoice74=C.sheetPlan(voicePack74,{answers:{}},voiceState74,opts);
const acceptedVoice74=C.sheetPlan(voicePack74,{answers:{r1:{choice:'accept'}}},voiceState74,opts);
const writeVoice74=step(acceptedVoice74,'r1')?.change && I.applyChange(voiceState74,step(acceptedVoice74,'r1').change,{now:opts.now,newestDate:opts.newestDate});
ok('衝突說法必答且接受後正常寫入',missingVoice74.missingRequired.includes('r1') && !step(missingVoice74,'r1') && !acceptedVoice74.changed.length && writeVoice74?.state.company.assumptions[0].history.at(-1).actorId==='pr-a1');
// 工作票 74：先暫緩引用相似新對象的行，改配對後再解析。
const both74={r1:{choice:'accept'},r2:{choice:'accept'}};
const late74=C.sheetPlan(old63,{answers:both74},st63,opts);
ok('新對象及引用行均退回且不執行跟進',late74.changed.some(x=>x.rowId==='r1' && x.reason==='similar') && late74.changed.some(x=>x.rowId==='r2' && x.reason==='linkedSimilar' && x.now.op==='similar' && x.now.ofRow==='r1') && !step(late74,'r2') && !late74.droppedLinks.length);
const resolved74=C.sheetPlan(old63,{answers:{...both74,r1:{choice:'retarget',target:'p1'}}},st63,opts);
ok('改配對後跟進連至現有對象',step(resolved74,'r2')?.actorIds[0]==='p1' && !resolved74.droppedLinks.length);
const reverse74={...old63,questions:[old63.questions[1],old63.questions[0]]};
const reversePlan74=C.sheetPlan(reverse74,{answers:both74},st63,opts);
ok('引用行在前仍須暫緩',reversePlan74.changed.some(x=>x.rowId==='r2' && x.reason==='linkedSimilar') && !step(reversePlan74,'r2'));
// 工作票 77：無效的新對象及多層依賴均須暫緩。
const n77=(id,name,refs=[])=>({id,kind:'row',value:'accept',row:{op:'add',kind:'newActor',target:'new',to:{name,kind:'customer'},actorIds:refs,basisDate:'2026-11-13',basisAssumed:false}});
const f77=(id,ref)=>({id,kind:'row',value:'accept',row:{op:'add',kind:'followUp',target:'new',to:{action:'回覆',date:'2026-12-10'},action:'回覆',actorIds:[ref],basisDate:'2026-11-13',basisAssumed:false,parent:'ops'}});
const p77=qs=>({type:'changeList',sheet:{inputId:'in-77'},questions:qs});
const s77={tasks:[],milestones:[],company:{actors:[{id:'pc-old',name:'舊對象',status:'inactive'},{id:'pc-ho',name:'何志明',kind:'customer'}],assumptions:[]}};
const invalid77=C.sheetPlan(p77([n77('r1','何校長'),f77('r2','row:r1')]),{answers:{r1:{choice:'retarget',target:'pc-old'},r2:{choice:'accept'}}},s77,opts);
ok('無效新對象的引用行暫緩',invalid77.invalid.some(x=>x.rowId==='r1') && invalid77.changed.some(x=>x.rowId==='r2' && x.reason==='linkedSimilar' && x.now.ofRow==='r1') && !step(invalid77,'r2'));
const chain77=C.sheetPlan(p77([f77('r3','row:r2'),n77('r2','張助理',['row:r1']),n77('r1','何志明校長')]),{answers:{r1:{choice:'accept'},r2:{choice:'accept'},r3:{choice:'accept'}}},s77,opts);
ok('多層依賴逐層暫緩且沒有未建立的編號',chain77.changed.some(x=>x.rowId==='r1' && x.reason==='similar') && chain77.changed.some(x=>x.rowId==='r2' && x.reason==='linkedSimilar' && x.now.ofRow==='r1') && chain77.changed.some(x=>x.rowId==='r3' && x.reason==='linkedSimilar' && x.now.ofRow==='r2') && !step(chain77,'r2') && !step(chain77,'r3') && !chain77.steps.some(x=>(x.actorIds||[]).includes('pc-77-r2')));
// 工作票 79：略過及已收起的新對象不應退回引用行。
const p79={...p77([n77('r1','新對象'),f77('r2','row:r1')]),id:'pack-79'};
const follows79=p=>!!step(p,'r2') && p.droppedLinks.some(x=>x.rowId==='r2' && x.ref==='row:r1') && !p.changed.some(x=>x.rowId==='r2');
const skip79=C.sheetPlan(p79,{answers:{r1:{choice:'skip'},r2:{choice:'accept'}}},s77,opts);
ok('略過新對象後跟進照常套用及記下斷開連結',skip79.skipped.includes('r1') && follows79(skip79));
const closed79={...p79,questions:[{...p79.questions[0],closed:{reason:'closed'}},p79.questions[1]]};
ok('已收起且未重開的新對象不會退回跟進',follows79(C.sheetPlan(closed79,{answers:{r2:{choice:'accept'}}},s77,opts)));
ok('已收起的新對象保留略過答案',follows79(C.sheetPlan(closed79,{answers:{r1:{value:'skip'},r2:{choice:'accept'}}},s77,opts)));
const reopened79={...p79,questions:[{...p79.questions[0],closed:{reason:'closed'},reopened:{at:'x'}},p79.questions[1]]};
const reopenedInvalid79=C.sheetPlan(reopened79,{answers:{r1:{choice:'retarget',target:'pc-old'},r2:{choice:'accept'}}},s77,opts);
ok('重開後出錯的新對象仍暫緩跟進',reopenedInvalid79.invalid.some(x=>x.rowId==='r1') && reopenedInvalid79.changed.some(x=>x.rowId==='r2' && x.reason==='linkedSimilar') && !step(reopenedInvalid79,'r2'));
const oldSkipped79={...s77,inputs:[{id:'in-77',sheetSkipped:{'pack-79':['r1']}}]};
const invalidAnswers79={answers:{r1:{choice:'retarget',target:'pc-old'},r2:{choice:'accept'}}};
ok('本單已有略過紀錄不會退回跟進',follows79(C.sheetPlan(p79,invalidAnswers79,oldSkipped79,opts)));
const otherSkipped79={...s77,inputs:[{id:'in-77',sheetSkipped:{'other-pack':['r1']}}]};
const otherPlan79=C.sheetPlan(p79,invalidAnswers79,otherSkipped79,opts);
ok('其他確認單的略過紀錄不影響本單',otherPlan79.changed.some(x=>x.rowId==='r2' && x.reason==='linkedSimilar') && !step(otherPlan79,'r2'));
// 持有行消失後先交創辦人重看，再按原有覆核格式寫入。
const goneElsePack=copy(pack); goneElsePack.questions[0].row.op='elsewhere';
const goneElsePlan=C.sheetPlan(goneElsePack,answers,state,{...opts,elsewhereGone:new Set(['r1'])});
const goneElseChange=goneElsePlan.changed.find(x=>x.rowId==='r1');
ok('持有行消失列入 changed',goneElseChange?.reason==='op' && goneElseChange.now.from===state.tasks[0].dueAt && !!goneElseChange.now.op && !step(goneElsePlan,'r1'));
const reviewedElsePack=copy(goneElsePack); Object.assign(reviewedElsePack.questions[0].row,{from:goneElseChange?.now.from,op:goneElseChange?.now.op});
const reviewedElsePlan=C.sheetPlan(reviewedElsePack,answers,state,{...opts,elsewhereGone:new Set(['r1'])});
ok('持有行消失覆核後成為寫入步驟',!!step(reviewedElsePlan,'r1')?.change && !reviewedElsePlan.changed.some(x=>x.rowId==='r1'));
const missingElseState=copy(state); missingElseState.tasks.shift();
ok('持有行消失且目標不存在列為 gone',C.sheetPlan(goneElsePack,answers,missingElseState,{...opts,elsewhereGone:new Set(['r1'])}).changed.some(x=>x.rowId==='r1' && x.reason==='gone'));
for (const id of ['r5','r6']) {
  const added=copy(pack); const q=added.questions.find(x=>x.id===id); q.row.op='elsewhere'; q.row.target='new';
  const result=C.sheetPlan(added,answers,state,{...opts,elsewhereGone:new Set([id])}).changed.find(x=>x.rowId===id);
  ok('新增行 '+id+' 的持有行消失後重新建議加入',result?.reason==='op' && result.now.op==='add' && result.now.from===null);
}
for (const r of results) console.log((r.pass?'PASS ':'FAIL ')+r.name);
const pass=results.filter(r=>r.pass).length; console.log(`${pass}/${results.length} passed`); process.exit(pass===results.length?0:1);
