import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const [PROTO, OUT] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
const S = createRequire(import.meta.url)(path.resolve(PROTO, 'schema.js'));
const B = await import(pathToFileURL(path.resolve(PROTO, 'sheet-build.mjs')));
const C = await import(pathToFileURL(path.resolve(PROTO, 'sheet-confirm.mjs')));
const I = await import(pathToFileURL(path.resolve(PROTO, 'item-ops.mjs')));
const { formatMoney } = await import(pathToFileURL(path.resolve(PROTO, 'money-lib.mjs')));
const results = [], ok = (name, pass) => results.push({ name, pass: !!pass });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const freeze = x => { if (x && typeof x === 'object' && !Object.isFrozen(x)) { Object.freeze(x); Object.values(x).forEach(freeze); } return x; };
const src = fs.readFileSync(path.resolve(PROTO, 'sheet-build.mjs'), 'utf8');
const imports = [...src.matchAll(/\bfrom\s+['"]([^'"]+)['"]|\bcreateRequire\s*\([^)]*\)\s*\(\s*['"]([^'"]+)['"]\s*\)/g)].map(m => m[1] || m[2]);
ok('匯入及純函數限制', imports.length===7 && imports.every(x => ['node:module','./schema.js','./item-ops.mjs','./fact-ops.mjs','./ledger-ops.mjs','./money-lib.mjs','./people-ops.mjs'].includes(x)) && !/Date\.now|new\s+Date\s*\(|Math\.random|\bfs\./.test(src) && !/\bimport\s*\(/.test(src));
const input = freeze({ id:'in-1', eventDate:'2026-11-12', dateAssumed:false, parent:'m1' });
const state = freeze({ tasks:[{ id:'t1',title:'跟進甲',dueAt:'2026-11-20',status:'active',actorIds:['a'],milestoneId:'m1',basisDate:'2026-11-10' }], milestones:[{ id:'m1',short:'第一站',state:'active' }], company:{ assumptions:[{ id:'h1',text:'假設一',grade:'said',changedAt:'2026-11-10' }],nextExternalAction:{ text:'原動作',basisDate:'2026-11-10' },actors:[] } });
const opts = { input, today:'2026-11-13', now:'2026-11-13T12:00:00+00:00', newestDate:'2026-11-12', moneyOptions:['確認入帳','不入帳'] };
const items = freeze([
  {kind:'followUp',sameAsTask:'t1',action:'跟進甲',date:'2026-11-27',station:'m1',actors:['a'],sourceQuote:'原句'},
  {kind:'followUp',action:'新事',date:'2026-12-10',station:'m1'},
  {kind:'assumption',id:'h1',grade:'paid'}, {kind:'milestone',id:'m1',done:true},
  {kind:'nextAction',text:'新動作'}, {kind:'newActor',name:'陳小姐',org:'甲公司',actorKind:'customer',kindExtra:'丟棄',role:'採購'},
  {kind:'newTerm',name:'術語',aliases:['別名'],termKind:'product'}, {kind:'money',money:{payer:'甲公司',amountCents:500},why:'有收據'}
]);
const before = JSON.stringify({ input, state, items });
const rows = freeze(B.rowsFromItems(items, state, opts));
ok('行數編號及次序', rows.length===8 && rows.every((q,i)=>q.id==='r'+(i+1) && q.priority===i+1));
const expected = [
  ['update','followUp','t1','跟進甲','dueAt','2026-11-20','2026-11-27','task:t1'],
  ['add','followUp','new','','',null,{action:'新事',date:'2026-12-10',owner:'founder',station:'m1'},'followUp:2026-12-10:新事'],
  ['update','assumption','h1','假設一','grade','said','paid','assumption:h1'],
  ['close','milestone','m1','第一站','state','active','done','milestone:m1'],
  ['update','nextAction','next-action','原動作','text','原動作','新動作','nextAction'],
  ['add','newActor','new','','',null,{name:'陳小姐',org:'甲公司',role:'採購',kind:'customer'},'actorName:陳小姐'],
  ['add','newTerm','new','','',null,{name:'術語',aliases:['別名'],kind:'product'},''],
  ['add','money','new','','',null,null,'']
];
for (let i=0;i<rows.length;i++) {
  const q=rows[i], r=q.row, [op,kind,target,title,field,from,to,key]=expected[i];
  const common = {op,kind,target,targetTitle:title,field,from,to,...(kind==='followUp'?{action:items[i].action}:{}),sourceQuote:items[i].sourceQuote||'',actorIds:items[i].actors||[],basisDate:'2026-11-12',basisAssumed:false,dateFrom:'input',parent:items[i].kind==='followUp' ? (items[i].station||'ops') : 'm1',corrects:false};
  ok('逐欄核對 '+kind+(i===0?' 改期':''), same(r,common) && q.factKey===key && same(q.actorIds,r.actorIds) && q.effect==='tentative' && q.ask===(kind==='money'?`${items[i].money.payer}：${items[i].money.what} ${formatMoney(items[i].money.amountCents,items[i].money.currency)}`:(title||to?.action||to?.name||to?.text||kind)) && q.kind===(kind==='money'?'money':'row') && q.value===(kind==='money'?'確認入帳':'accept'));
}
const moneyRow=B.rowsFromItems([{kind:'money',money:{payer:'甲公司',what:'咖啡豆',amountCents:486000,currency:'HKD'}}],state,opts)[0];
ok('收支題目顯示對方內容和金額',moneyRow.ask==='甲公司：咖啡豆 HK$4,860'&&!moneyRow.ask.includes('money'));
ok('專用原因不自動確認',!B.autoConfirmable({questions:[{kind:'row',row:{op:'misc',reasonKey:'sheetMiscRelativeDate'}}]}));
ok('沒有專用原因仍自動確認',B.autoConfirmable({questions:[{kind:'row',row:{op:'misc'}}]}));
const issue69 = freeze({file:'IMG_9999.jpg',files:['IMG_2041.jpg'],fileOk:false,what:'器材',amountText:'1293.50'});
const misc69 = B.rowsFromItems([{kind:'misc',text:'器材',reason:'badShape',moneyIssue:issue69},{kind:'misc',text:'其他'}],state,opts);
ok('收支問題完整帶到雜項行',same(misc69[0].row.to.moneyIssue,issue69));
ok('一般雜項沒有收支問題欄位',!Object.hasOwn(misc69[1].row.to,'moneyIssue'));
ok('收支問題雜項不可自動確認',!B.autoConfirmable({questions:misc69}));
ok('一般雜項仍可自動確認',B.autoConfirmable({questions:[misc69[1]]}));
ok('收支欄位及選項', same(rows[7].money,items[7].money) && same(rows[7].options,opts.moneyOptions.map(text=>({text}))) && rows[7].why==='有收據' && rows[7].about==='甲公司');
const follow = (extra={}, options={}) => B.rowsFromItems(freeze([{...items[0],...extra}]),state,{...opts,...options})[0];
ok('相同值補強',follow({date:'2026-11-20'}).row.op==='reinforce');
ok('較舊只入時間線',follow({asOf:'2026-11-09'}).row.op==='timeline');
ok('同日不同值衝突',follow({asOf:'2026-11-10'}).row.op==='update' && follow({asOf:'2026-11-10'}).conflict===true);
const assumed=follow({}, {input:freeze({...input,dateAssumed:true})});
ok('假定日期待決',assumed.row.op==='update' && assumed.row.basisAssumed && assumed.row.basisDate==='' && assumed.conflict===true && B.splitFounderRows([assumed]).decide.includes(assumed));
// 工作票 72：創辦人親口所講毋須因假定日期再決定，同日衝突仍須決定。
for (const founder72 of [{kind:'interview'}, {via:'debrief'}]) {
  const founderInput72=freeze({...input,dateAssumed:true,...founder72});
  const row72=follow({}, {input:founderInput72});
  ok('創辦人輸入假定日期毋須決定 '+JSON.stringify(founder72), row72.row.basisAssumed && !row72.conflict);
  ok('創辦人輸入同日不同值仍須決定 '+JSON.stringify(founder72), follow({asOf:'2026-11-10'}, {input:freeze({...founderInput72,dateAssumed:false})}).conflict===true);
}
const event72=follow({}, {input:freeze({...input,kind:'event',dateAssumed:true})});
ok('一般事件假定日期仍須決定', event72.conflict===true);
const undatedState70=freeze({...state,tasks:[{...state.tasks[0],basisDate:''}]});
const datedProposal70=B.rowsFromItems([items[0]],undatedState70,opts)[0];
ok('新說法有日期而現值無日期不標衝突',datedProposal70.row.basisAssumed===false && datedProposal70.row.basisDate==='2026-11-12' && B.trialRow(undatedState70,datedProposal70.row,{inputId:input.id,now:opts.now,newestDate:opts.newestDate}).result.why==='assumed' && !datedProposal70.conflict);
const pack70={type:'changeList',sheet:{inputId:input.id},questions:[assumed]};
const datedPlan70=C.sheetPlan(pack70,{answers:{},sheet:{basisDate:'2026-11-12',basisAssumed:false}},state,opts);
ok('補選確實日期後仍須明示決定',S.isRequired('changeList',assumed) && datedPlan70.missingRequired.includes(assumed.id) && !C.sheetConfirmable(datedPlan70));
const replayState=freeze(I.applyChange(state,{kind:'todo',id:'t1',how:'update',set:{dueAt:'2026-11-27'},source:{kind:'input',id:'in-1'},by:'zero',basisDate:'2026-11-12',basisAssumed:false},{now:opts.now,newestDate:opts.newestDate}).state);
ok('重播補強',B.rowsFromItems(freeze([items[0]]),replayState,opts)[0].row.op==='reinforce');
const prop=freeze({action:'跟進甲',date:'2026-11-22',actorIds:['a'],parent:'m1'});
const candidate = (proposal=prop,tasks=state.tasks) => B.findSameThing(freeze(proposal),freeze({...state,tasks:freeze(tasks)}),{today:'2026-11-13'});
ok('同對象相差兩日',candidate()==='t1');
ok('不同對象不算',candidate({...prop,actorIds:['b'],date:'2026-11-21'})==='');
ok('相差七日不算',candidate({...prop,date:'2026-11-27'})==='');
ok('無對象同所屬同動作',candidate({...prop,actorIds:[],date:'2026-11-23'},[{...state.tasks[0],actorIds:[]}])==='t1');
ok('已取消不算',candidate(prop,[{...state.tasks[0],status:'cancelled'}])==='');
ok('十五日前完成不算',candidate(prop,[{...state.tasks[0],status:'done',updatedAt:'2026-10-29'}])==='');
ok('最近完成日邊界',candidate(prop,[{...state.tasks[0],status:'done',doneAt:'2026-10-30'}])==='t1');
ok('取日期最近',candidate(prop,[state.tasks[0],{...state.tasks[0],id:'t2',dueAt:'2026-11-21'}])==='t2');
const newFollow = freeze([{kind:'followUp',action:'跟進 甲。',date:'2026-11-20',station:'m1',actors:['a']}]);
const exact=B.rowsFromItems(newFollow,state,opts)[0];
ok('同日同動作補強',exact.row.op==='reinforce' && exact.row.target==='t1' && exact.row.targetTitle==='跟進甲' && !exact.sameThing);
ok('同類補強保留欄位',exact.row.field==='dueAt' && exact.row.from==='2026-11-20' && exact.row.to==='2026-11-20');
const near=B.rowsFromItems(freeze([{...newFollow[0],date:'2026-11-22'}]),state,opts)[0];
ok('相近事帶候選',near.sameThing===true && near.row.candidate==='t1' && near.row.op==='add');
const other=freeze([{id:'ask-2',type:'changeList',questions:[{id:'r1',factKey:'task:t1'}]}]);
const rowsBefore=JSON.stringify(rows), otherBefore=JSON.stringify(other);
ok('其他單未答',B.markElsewhere(rows,other)[0].row.op==='elsewhere' && B.markElsewhere(rows,other)[0].row.candidate==='ask-2');
const q64 = (date, value, assumed=false, id='r1') => ({ id, factKey:'assumption:h1', row:{ op:'update', kind:'assumption', field:'grade', to:value, basisDate:date, basisAssumed:assumed, actorIds:['a'] } });
const p64 = (id, date, value, assumed=false) => ({ id, type:'changeList', questions:[q64(date,value,assumed)] });
const merge64 = (row, packs) => B.mergeAcrossSheets(freeze([row]),freeze(packs));
const new64=q64('2026-11-05','did'), old64=p64('old','2026-11-01','said');
let m64=merge64(new64,[old64]);
ok('較新行保留並收起舊行',m64.rows[0].row.op==='update' && same(m64.closes,[{packId:'old',qId:'r1',status:'superseded',reasonKey:'newerSheet',reason:'較新的建議取代未答題',rowId:'r1'}]));
m64=merge64(q64('2026-11-01','said'),[old64]); ok('同日同值留舊題',m64.rows[0].row.op==='elsewhere' && !m64.closes.length);
m64=merge64(q64('2026-10-30','did'),[old64]); ok('較舊留舊題',m64.rows[0].row.op==='elsewhere' && !m64.closes.length);
m64=merge64(q64('2026-11-01','did'),[old64]); ok('同日不同值並列',m64.rows[0].row.op==='update' && !m64.closes.length);
m64=merge64(q64('2026-11-05','did',true),[old64]); ok('新日期假定留舊題',m64.rows[0].row.op==='elsewhere' && !m64.closes.length);
m64=merge64(new64,[p64('old','2026-11-09','said',true)]); ok('舊日期假定收起舊題',m64.rows[0].row.op==='update' && m64.closes.length===1);
m64=merge64(q64('2026-11-05','did',true),[p64('old','2026-11-01','said',true)]); ok('兩日期假定留舊題',m64.rows[0].row.op==='elsewhere' && !m64.closes.length);
m64=merge64(new64,[old64,p64('newer','2026-11-09','paid')]); ok('多單任何一項阻擋則不收起',m64.rows[0].row.op==='elsewhere' && m64.rows[0].row.candidate==='newer' && !m64.closes.length);
m64=merge64(new64,[old64,p64('old2','2026-11-02','paid')]); ok('多單均較舊時全部收起',m64.closes.length===2);
m64=merge64(new64,[{...old64,questions:[{...old64.questions[0],row:{...old64.questions[0].row,against:true}}]}]); ok('對方反面紀錄不合併',m64.rows[0].row.op==='update' && !m64.closes.length);
for (const [label,p] of [['已答',{...other[0],answers:{answers:{r1:{value:'accept'}}}}],['已收起',{...other[0],questions:[{...other[0].questions[0],closed:true}]}]]) ok('其他單'+label,B.markElsewhere(rows,freeze([p]))[0].row.op==='update');
ok('空事實鍵不合併',B.markElsewhere(rows,other)[7].row.op==='add');
const marked=B.markElsewhere(freeze([{...near, conflict:true}]),freeze([{id:'p-other',type:'changeList',questions:[{id:'r',factKey:near.factKey}]}]))[0];
ok('已在另一單去掉旗號',marked.row.op==='elsewhere' && !Object.hasOwn(marked,'sameThing') && !Object.hasOwn(marked,'conflict'));
for (const bad of ['2026-02-30','11月10日']) {
  const q=follow({asOf:bad});
  ok('不合格日期回退 '+bad,q.row.basisDate===input.eventDate && q.row.dateFrom==='input');
}
const sameDayState=freeze({...state,tasks:[{...state.tasks[0],basisDate:input.eventDate}]});
const inSameDay=extra=>B.rowsFromItems(freeze([{...items[0],...extra}]),sameDayState,opts)[0];
ok('晚於事件日的日期不採用',same(inSameDay({asOf:'2026-12-31'}),inSameDay({})) && inSameDay({asOf:'2026-12-31'}).conflict===true);
const dated=follow({asOf:'2026-11-10',dated:{basisDate:'',basisAssumed:true}});
ok('日期裁決優先於合格 asOf',dated.row.basisDate==='' && dated.row.basisAssumed===true && dated.row.dateFrom==='item');
ok('逐項假定原因',follow({basisAssumedWhy:'文件沒有日期'}).row.basisAssumed===true);
ok('較舊更正仍為更新',follow({asOf:'2026-11-09',corrects:true}).row.op==='update');
const noActor={...state.tasks[0],actorIds:[]};
const buildNew=(item,tasks)=>B.rowsFromItems(freeze([{kind:'followUp',action:'跟進甲',date:'2026-11-20',station:'m1',...item}]),freeze({...state,tasks}),opts)[0];
ok('新有對象舊無對象同日補強',buildNew({actors:['a']},[noActor]).row.op==='reinforce');
ok('新無對象舊有對象同日補強',buildNew({},state.tasks).row.op==='reinforce');
ok('單邊無對象同所屬同動作相近',buildNew({actors:['a'],date:'2026-11-22'},[noActor]).sameThing===true);
const tie=buildNew({action:'寄報價給甲',actors:['a']},[{...state.tasks[0],id:'first',title:'致電甲'}, {...state.tasks[0],id:'second',title:'寄報價給甲'}]);
ok('同日先找動作完全相同',tie.row.op==='reinforce' && tie.row.target==='second');
ok('相同距離取帳本首項',candidate(prop,[{...state.tasks[0],id:'first',dueAt:'2026-11-21'},{...state.tasks[0],id:'second',dueAt:'2026-11-23'}])==='first');
const otherFollow=buildNew({action:'新事項',date:'2026-12-20',by:'other'},state.tasks);
ok('跟進帶 action 及對方負責',rows[0].row.action==='跟進甲' && otherFollow.row.action==='新事項' && otherFollow.row.to.by==='other');
const badItems=freeze([{kind:'taskDone',target:'t1',sourceQuote:'完成'}, {kind:'happened',sourceQuote:'發生'}, {kind:'actorUpdate',sourceQuote:'名單'}, {kind:'misc',text:'原有雜項'}, {kind:'followUp',sameAsTask:'missing',action:'跟進',date:'2026-11-27'}, {kind:'assumption',id:'missing',sourceQuote:'假設'}, {kind:'milestone',id:'missing',sourceQuote:'里程碑'}, {kind:'followUp',sameAsTask:'t1',action:'壞日期',date:'2026-11-27',dated:{basisDate:'not-a-date',basisAssumed:false}}, {kind:'nextAction',text:'合格'}]);
const reasons = ['relativeDate','followUpBeforeEvent','noKind','unknownRef','badShape','unrecognized'];
const reasonRows = B.rowsFromItems(reasons.map(reason => ({kind:'misc',text:'原句',reason})),state,opts);
for (const [index,key] of [[0,'sheetMiscRelativeDate'],[1,'sheetMiscFollowUpBeforeEvent']]) ok('專用雜項原因 '+reasons[index],reasonRows[index].row.to.reason===reasons[index] && reasonRows[index].row.reasonKey===key);
for (const index of [2,3,4]) ok('原有雜項原因不加字句鍵 '+reasons[index],reasonRows[index].row.to.reason===reasons[index] && !Object.hasOwn(reasonRows[index].row,'reasonKey'));
ok('不明雜項原因清空',reasonRows[5].row.to.reason==='' && !Object.hasOwn(reasonRows[5].row,'reasonKey'));
const mixed=B.rowsFromItems(badItems,state,opts);
ok('不合項目各自轉雜項',mixed.length===9 && mixed.slice(0,8).every(q=>q.row.op==='misc' && q.row.kind==='misc' && q.row.target==='new' && q.factKey==='') && same(mixed.slice(0,8).map(q=>q.row.to.reason),['noKind','noKind','noKind','','unknownRef','unknownRef','unknownRef','badShape']) && mixed[8].row.op==='update');
ok('雜項文字優先次序',mixed[0].row.to.text==='完成' && mixed[3].row.to.text==='原有雜項' && mixed[4].row.to.text==='跟進');
ok('misc quote falls back to text', mixed[3].row.sourceQuote === badItems[3].text);
const sample=JSON.parse(fs.readFileSync(fileURLToPath(new URL('../fixtures/changelist/sample-pack.json', import.meta.url)),'utf8'));
const sampleRows=freeze(sample.questions), sampleInput=freeze({id:sample.sheet.inputId,dateAssumed:true});
for (const [label,row,sampleIndex] of [['跟進更新',rows[0].row,0],['跟進新增',rows[1].row,6],['跟進候選',near.row,2],['假設',rows[2].row,4],['里程碑',rows[3].row,4],['下一動作',rows[4].row,1],['新對象',rows[5].row,5],['收支',rows[7].row,7],['雜項',mixed[0].row,11]]) {
  ok('樣本行鍵集合 '+label,same(Object.keys(row).sort(),Object.keys(sampleRows[sampleIndex].row).sort()));
}
const pack=B.buildSheet({input:sampleInput,rows:sampleRows,packId:sample.id,now:sample.askedAt,fromRun:sample.fromRun,title:sample.title,context:sample.context,afterConfirm:sample.afterConfirm,sheet:freeze({...sample.sheet})});
ok('樣本重建完整一致',same(pack,sample));
ok('題包種類及未答計數',S.packTypeOf(pack)==='changeList' && S.countPending([pack],{})===1);
const defaults=B.buildSheet({input,rows:freeze([]),packId:'p',now:opts.now,fromRun:'run',title:'題',context:'內文',afterConfirm:'後續',sheet:{formType:'doc'}});
ok('單頂預設',same(defaults.sheet,{inputId:'in-1',formType:'doc',formTypeBy:'zero',actorIds:[],basisDate:'2026-11-12',basisAssumed:false,parent:'ops',revisionOf:''}));
const aq = ops => ({questions:ops.map(op=>({kind:'row',row:{op}}))});
ok('可自動確認',B.autoConfirmable(aq(['reinforce','timeline','elsewhere','misc'])));
ok('更新不可自動確認',!B.autoConfirmable(aq(['reinforce','update'])));
ok('收支不可自動確認',!B.autoConfirmable({questions:[{kind:'money',row:{op:'reinforce'}}]}));
ok('空單不可自動確認',!B.autoConfirmable(aq([])));
ok('凍結輸入內容不變',before===JSON.stringify({input,state,items}) && rowsBefore===JSON.stringify(rows) && otherBefore===JSON.stringify(other));

// 第二輪反例：出單時的狀態與無效輸入。
for (const [label, st, item] of [
  ['已取消工作', {...state,tasks:[{...state.tasks[0],status:'cancelled'}]},items[0]],
  ['已取消里程碑', {...state,milestones:[{...state.milestones[0],state:'cancelled'}]},items[3]],
  ['已歸檔里程碑', {...state,milestones:[{...state.milestones[0],archivedAt:'2026-11-12'}]},items[3]],
  ['已停用假設', {...state,company:{...state.company,assumptions:[{...state.company.assumptions[0],status:'dropped'}]}},items[2]]
]) { const q=B.rowsFromItems([item],st,opts)[0]; ok(label+'出單為雜項',q.row.op==='misc' && q.row.to.reason==='unknownRef'); }
for (const next of [undefined,{text:'原動作',cancelledAt:'2026-11-11'}]) {
  const st={...state,company:{...state.company,nextExternalAction:next}};
  ok('未設定或取消的對外動作照出單',B.rowsFromItems([items[4]],st,opts)[0].row.op==='update');
}
const incomplete=B.rowsFromItems([{kind:'followUp',date:'2026-11-27'}],state,opts)[0];
ok('新跟進欠動作轉雜項',incomplete.row.op==='misc' && incomplete.row.to.reason==='badShape');
ok('新跟進欠有效日期轉雜項',B.rowsFromItems([{kind:'followUp',action:'跟進',date:'2026-02-30'}],state,opts)[0].row.to.reason==='badShape');
let missingNow=false, missingId=false;
try { B.rowsFromItems(items,state,{...opts,now:undefined}); } catch { missingNow=true; }
try { B.rowsFromItems(items,state,{...opts,input:{}}); } catch { missingId=true; }
ok('缺少呼叫必要資料直接丟錯',missingNow && missingId);
ok('同日補強使用工作事實鍵',exact.factKey==='task:t1');
ok('單邊無對象動作不同不是候選',candidate({...prop,action:'另一動作'},[{...noActor}])==='');
const differentAction=buildNew({action:'另一動作',actors:['a'],date:'2026-11-20'},[noActor]);
ok('單邊無對象同日動作不同不補強亦非同一事',differentAction.row.op==='add' && !differentAction.sameThing);
ok('單邊無對象所屬不同不是候選',candidate({...prop,parent:'ops'},[{...noActor}])==='');

// 第三輪反例：狀況類優先於更正，獨立回報而不依賴拋錯。
const statusHistory={at:'x',by:'founder',how:'update',field:'state',from:'planned',to:'active',basisDate:'2026-11-11',basisAssumed:false,source:{kind:'op',id:'old'}};
for (const kind of ['milestone','taskDone']) {
  const field=kind==='milestone'?'state':'status', id=kind==='milestone'?'m1':'t1';
  const st=kind==='milestone' ? {...state,milestones:[{id,state:'active',history:[statusHistory]}]} : {...state,tasks:[{id,title:'跟進',status:'active',history:[{...statusHistory,field:'status'}]}]};
  const row={kind,target:id,field,to:'done',corrects:true,actorIds:[],basisDate:'2026-11-09',basisAssumed:false};
  let op='error'; try { op=kind==='milestone' ? B.rowsFromItems([{kind:'milestone',id,asOf:'2026-11-09',corrects:true}],st,opts)[0].row.op : B.trialRow(st,row,{inputId:input.id,now:opts.now,newestDate:opts.newestDate}).op; } catch {}
  ok(kind+' 較舊更正出單為時間線',op==='timeline');
}
const badExisting=B.rowsFromItems([{kind:'followUp',sameAsTask:'t1',action:'跟進',date:'2026-02-30'}],state,opts)[0];
ok('現有跟進無效日期轉雜項',badExisting.row.op==='misc' && badExisting.row.to.reason==='badShape');
const cancelledSame={...state,company:{...state.company,nextExternalAction:{text:'原動作',basisDate:'2026-11-10',cancelledAt:'2026-11-11'}}};
const cancelledRow=B.rowsFromItems([{kind:'nextAction',text:'原動作'}],cancelledSame,opts);
ok('已取消動作相同文字重提須確認',cancelledRow[0].row.op==='update' && !B.autoConfirmable({questions:cancelledRow}));

const revised21 = B.rowsFromItems([{kind:'followUp', revisionOfTaskId:'t1', action:'新標題', date:'2026-11-27', station:'m1'}], state, opts);
ok('修改版日期及標題分行更新原工作', revised21.length===2 && revised21.every(q=>q.row.target==='t1' && q.row.kind==='followUp' && q.row.op!=='add') && same(revised21.map(q=>q.row.field),['dueAt','title']));
const ambiguous21 = B.rowsFromItems([{kind:'followUp',action:'新項目',date:'2026-12-12',revisionAmbiguity:{choices:[{revisionOfTaskId:'t1'}]}}],state,opts)[0];
ok('修改版配對不明須創辦人選擇', ambiguous21.row.op==='add' && ambiguous21.sameThing===true && ambiguous21.row.candidate==='t1');
const minutes21=B.rowsFromItems([{kind:'followUp',action:'會議新工作',date:'2026-12-12',sourceLine:'會議原句'}],state,{...opts,input:{...input,minutes:{id:'min-1'}}})[0];
ok('新跟進攜帶會議來源',same(minutes21.row.to.minutesSource,{id:'min-1',line:'會議原句'}));
const splitRows21f=freeze([{id:'ordinary'}, {id:'conflict',conflict:true}, {id:'money',kind:'money'}, {id:'same',sameThing:true}, {id:'other'}]);
const split21f=B.splitFounderRows(splitRows21f);
ok('創辦人行按三類分流且不改輸入',same(split21f.decide.map(q=>q.id),['conflict','money','same']) && same(split21f.auto.map(q=>q.id),['ordinary','other']) && splitRows21f.length===5);
ok('misc reason survives', B.rowsFromItems([{kind:'misc',text:'x',reason:'unknownRef'}],state,opts)[0].row.to.reason==='unknownRef');
const against39={id:'r39',factKey:'assumption:a1',row:{kind:'assumption',op:'timeline',against:true}};
const open39=[{id:'old39',type:'changeList',questions:[{id:'old',factKey:'assumption:a1'}]}];
ok('反面紀錄不轉為其他單',B.markElsewhere([against39],open39)[0].row.op==='timeline');
const fallback39=B.rowsFromItems([{kind:'misc',text:'',why:'有內容'}],state,opts)[0];
ok('空原句雜項以其他非空欄顯示',fallback39.ask==='有內容');
const q46 = (actor) => ({id:'q',factKey:'assumption:a1',row:{kind:'assumption',op:'update',actorIds:actor?[actor]:[]}});
const p46 = [{id:'p',type:'changeList',questions:[q46('Y')]}];
ok('不同對象不可標已在別處',B.markElsewhere([q46('X')],p46)[0].row.op==='update' && B.markElsewhere([q46('Y')],p46)[0].row.op==='elsewhere');
ok('未解析的單內對象不跨單合併',B.markElsewhere([q46('row:r1')], [{id:'p',type:'changeList',questions:[q46('row:r1')]}])[0].row.op==='update' && B.markElsewhere([q46('')], [{id:'p',type:'changeList',questions:[q46('')]}])[0].row.op==='elsewhere');
const m46=B.rowsFromItems([{kind:'misc',target:'as-123',text:'',why:'有意義的理由',date:'2026-11-13'}],state,opts)[0];
ok('雜項補句排除編號及日期',m46.ask==='有意義的理由' && m46.row.to.text==='有意義的理由');
// 工作票 63：按當時名單比對，歧義不猜測。
const actorState63={...state,company:{...state.company,actors:[{id:'pc-feng',name:'何志明',aliases:[],status:'active'}]}};
const make63=(name,st=actorState63,kind='newActor')=>B.rowsFromItems([{kind,name,actorKind:'customer'}],st,opts)[0];
const similar63=make63('何志明校長'), none63=make63('其他人'), ambiguous63=make63('何志明校長',{...actorState63,company:{...actorState63.company,actors:[...actorState63.company.actors,{id:'pc-other',name:'何志明校長先生'}]}});
ok('新對象唯一近似帶候選及必答',similar63.sameThing===true && similar63.row.similarTo==='pc-feng' && similar63.row.similarHow==='contains' && similar63.row.candidate==='pc-feng' && similar63.row.candidateTitle==='何志明');
ok('無命中不帶近似欄位',!none63.sameThing && ['similarTo','similarHow','candidate','candidateTitle'].every(k=>!Object.hasOwn(none63.row,k)));
ok('多個近似不猜測',!ambiguous63.sameThing && !Object.hasOwn(ambiguous63.row,'similarTo'));
ok('新名詞不比對對象',!make63('何志明校長',actorState63,'newTerm').sameThing);
ok('近似對象不可自動確認並列創辦人決定',!B.autoConfirmable({questions:[similar63]}) && B.splitFounderRows([similar63]).decide.includes(similar63));
// 工作票 71：保留成員類型、名稱候選及項目理由。
const team71=B.rowsFromItems([{kind:'newActor',name:'成員甲',actorKind:'team',teamType:'parttime'}],state,opts)[0];
ok('成員工作類型出單',team71.row.to.teamType==='parttime');
const termsState71={...state,company:{...state.company,terms:[{id:'tn-1',name:'星塵咖啡'}]}};
const termRows71=B.rowsFromItems([{kind:'newTerm',name:'星塵咖啡豆',termKind:'product',similarTo:'tn-1'},{kind:'newTerm',name:'茶葉',termKind:'product'},{kind:'newTerm',name:'無效候選',termKind:'product',similarTo:'missing'},{kind:'followUp',action:'跟進理由',date:'2026-12-20',why:'  因為需要回覆  '}],termsState71,opts);
const term71=termRows71[0];
ok('相似名稱帶候選並須決定',term71.row.similarTo==='tn-1' && term71.row.candidate==='tn-1' && term71.row.candidateTitle==='星塵咖啡' && term71.sameThing===true && B.splitFounderRows([term71]).decide.includes(term71));
ok('沒有有效相似名稱維持原狀',termRows71.slice(1,3).every(q=>!q.sameThing && !Object.hasOwn(q.row,'similarTo')));
ok('跟進理由修剪後出單',termRows71[3].why==='因為需要回覆');
// 工作票 73：來源只隨會議紀錄的下一步寫入。
const next73={kind:'nextAction',text:'新動作',sourceLine:'會議原文行'};
const minuteOpts73={...opts,input:{...input,minutes:{id:'m-73',version:2}}};
const nextMinute73=B.rowsFromItems([next73],state,minuteOpts73)[0].row;
const nextPlain73=B.rowsFromItems([next73],state,opts)[0].row;
const nextNoLine73=B.rowsFromItems([{kind:'nextAction',text:'新動作'}],state,minuteOpts73)[0].row;
ok('會議下一步保留來源行，非會議或無來源行不帶來源',same(nextMinute73.minutesSource,{id:'m-73',line:'會議原文行'}) && !Object.hasOwn(nextPlain73,'minutesSource') && !Object.hasOwn(nextNoLine73,'minutesSource'));
const follow73={kind:'followUp',action:'跟進甲',date:'2026-11-22',station:'m1',actors:['a']};
const revision73=B.rowsFromItems([follow73],state,minuteOpts73)[0];
const first73=B.rowsFromItems([follow73],state,{...opts,input:{...input,minutes:{id:'m-73',version:1}}})[0];
const plain73=B.rowsFromItems([follow73],state,opts)[0];
const distinct73=B.rowsFromItems([{...follow73,date:'2026-12-20'}],state,minuteOpts73)[0];
const other73=B.rowsFromItems([{kind:'newActor',name:'何志明校長',actorKind:'customer'}],actorState63,minuteOpts73)[0];
ok('修改版相似跟進建議更新原項且仍須決定',revision73.sameThing===true && revision73.row.candidate==='t1' && same(revision73.suggest,{choice:'retarget',target:'t1'}) && B.splitFounderRows([revision73]).decide.includes(revision73) && !B.autoConfirmable({questions:[revision73]}));
ok('首版、非會議、無相似項或其他種類不加建議',[first73,plain73,distinct73,other73].every(q=>!Object.hasOwn(q,'suggest')) && first73.sameThing && plain73.sameThing && other73.sameThing && !distinct73.sameThing);
// 工作票 74：轉介行不可阻擋較新資料，同值亦須比較日期。
const a74=p64('A','2026-11-10','said');
const b74=p64('B','2026-11-05','did'); b74.questions[0].row.op='elsewhere';
const three74=merge64(q64('2026-11-13','did'),[a74,b74]);
ok('三張單忽略轉介並收起較舊行',three74.rows[0].row.op==='update' && three74.closes.length===1 && three74.closes[0].packId==='A');
const equalNew74=merge64(q64('2026-11-13','said'),[a74]);
const equalOld74=merge64(q64('2026-11-09','said'),[a74]);
const equalAssumed74=merge64(q64('2026-11-13','said'),[p64('A','2026-11-10','said',true)]);
ok('同值較新及舊行日期假定時收起舊行',equalNew74.rows[0].row.op==='update' && equalNew74.closes.length===1 && equalAssumed74.rows[0].row.op==='update' && equalAssumed74.closes.length===1);
ok('同值較舊指向舊題',equalOld74.rows[0].row.op==='elsewhere' && equalOld74.closes.length===0);
const voiceState74={...state,company:{...state.company,assumptions:[{id:'h1',grade:'said',history:[{field:'grade',to:'said',against:true,actorId:'x',basisDate:'2026-11-13',basisAssumed:false},{field:'grade',to:'did',actorId:'other',basisDate:'2026-11-14'},{field:'grade',to:'said',actorId:'x',basisDate:'2026-11-14',stale:true}]}]}};
const voice74=(input74, extra={})=>B.rowsFromItems([{kind:'assumption',id:'h1',grade:'said',actors:['x'],...extra}],voiceState74,{...opts,input:{...input,...input74}})[0];
const assumed74=voice74({dateAssumed:true}), sameDay74=voice74({eventDate:'2026-11-13'}), newer74=voice74({eventDate:'2026-11-14'});
const interview74=voice74({kind:'interview',dateAssumed:true}), interviewDay74=voice74({kind:'interview',eventDate:'2026-11-13'}), debrief74=voice74({via:'debrief',dateAssumed:true});
ok('同一對象假定及同日不同說法必答不可自動確認',[assumed74,sameDay74].every(q=>q.conflict===true && q.row.op==='update' && !B.autoConfirmable({questions:[q]}) && B.splitFounderRows([q]).decide.includes(q)));
ok('同一對象較新說法不標衝突',!newer74.conflict);
ok('創辦人輸入假定例外但同日仍衝突',!interview74.conflict && !debrief74.conflict && interviewDay74.conflict===true);
const sameVoiceState74={...voiceState74,company:{...voiceState74.company,assumptions:[{id:'h1',grade:'said',history:[{field:'grade',to:'said',actorId:'x',basisDate:'2026-11-13'}]}]}};
const sameVoice74=B.rowsFromItems([{kind:'assumption',id:'h1',grade:'said',actors:['x']}],sameVoiceState74,{...opts,input:{...input,eventDate:'2026-11-13'}})[0];
ok('同一對象同日同說法仍補強',sameVoice74.row.op==='reinforce' && !sameVoice74.conflict);
const holder86 = {id:'holder',questions:[q64('2026-11-13','did',false,'lin'),{...q64('2026-11-13','did',false,'chan'),row:{...q64('2026-11-13','did').row,actorIds:['b']}}]};
const dependent86 = {...q64('2026-11-01','said'),row:{...q64('2026-11-01','said').row,actorIds:['b']}};
const merged86 = merge64(dependent86,[{...holder86,type:'changeList'}]).rows[0];
ok('跨單記錄持有行題號',merged86.row.candidateRow==='chan');
ok('新資料按持有行題號尋找',B.findSheetHolder(merged86,holder86)?.id==='chan');
const legacy86={...merged86,row:{...merged86.row}}; delete legacy86.row.candidateRow;
ok('舊資料按假設對象尋找',B.findSheetHolder(legacy86,holder86)?.id==='chan');
const anonymous86={...legacy86,row:{...legacy86.row,actorIds:[]}};
const anonymousHolder86={questions:[...holder86.questions,{...holder86.questions[0],id:'none',row:{...holder86.questions[0].row,actorIds:[]}}]};
ok('舊資料兩邊無對象才配對',B.findSheetHolder(anonymous86,anonymousHolder86)?.id==='none' && !B.findSheetHolder(anonymous86,holder86));
ok('指定題號失效時不猜另一行',!B.findSheetHolder({...merged86,row:{...merged86.row,candidateRow:'missing'}},holder86));
for (const r of results) console.log((r.pass?'PASS ':'FAIL ')+r.name);
const pass=results.filter(r=>r.pass).length; console.log(`${pass}/${results.length} passed`); process.exit(pass===results.length?0:1);
