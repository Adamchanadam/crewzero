// 資料結構表及純函數的獨立檢查。
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const [PROTO, OUT] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
fs.mkdtempSync(path.join(OUT, 'schema-'));
const file = path.resolve(PROTO, 'schema.js'), src = fs.readFileSync(file, 'utf8');
const S = createRequire(import.meta.url)(file), results = [];
const ok = (name, pass, info) => results.push({ name, pass: !!pass, info });
const unique = a => new Set(a).size === a.length;
const browser = new Function('globalThis', 'module', src + '\nreturn globalThis.SCHEMA;')({}, undefined);
ok('瀏覽器及 Node 共用且零匯入', !/require\(|import |import\(/.test(src) && JSON.stringify(Object.keys(browser)) === JSON.stringify(Object.keys(S)));
for (const [name, n, key] of [['KINDS',20,'key'],['FORM_TYPES',9,'formType'],['STATUS',5,'key'],['FLAGS',11,'key'],['PACK_TYPES',23,'type'],['LINK_RULES',8,'id']]) ok(name + ' 行數及鍵', S[name].length === n && unique(S[name].map(x => x[key])));
ok('確認單可選表格類型', S.FORM_TYPES.every(x => typeof x.pick === 'boolean') && JSON.stringify(S.FORM_TYPES.filter(x => x.pick).map(x => x.formType)) === JSON.stringify(['happened','minutes','receipt','doc','ask','plan','other']) && ['debrief','interview'].every(type => S.FORM_TYPES.find(x => x.formType === type)?.pick === false));
ok('狀況表的狀況及標記', Object.values(S.STATUS_MAP).flat().every(row => (row.status === null || S.STATUS.some(s => s.key === row.status)) && row.flags.every(flag => S.FLAGS.some(f => f.key === flag))));
ok('交回名稱及題包次序', Object.keys(S.RETURN_NAMES).length === 11 && S.PACK_TYPES.every((x,i) => x.order === i+1));
const packHandlers = { help: 'handleHelpAnswer', ideate: 'handleIdeateAnswer', interview: 'handleInterviewAnswer', monthly: 'handleMonthlyAnswer', trial: 'handleTrialAnswer', second: 'handleSecondAnswer', debateOffer: 'handleDebateOfferAnswer', opportunity: 'handleOpportunityAnswer', stop: 'handleStopAnswer', retire: 'handleRetireAnswer', peopleSync: 'handlePeopleSyncAnswer', rolesSync: 'handleRolesAnswer', event: 'handleEventConfirm', canvasSug: 'handleCanvasSuggestionAnswer', depth: 'handleDepthAnswer', acceptance: 'handleAcceptance', actionConfirm: 'handleActionConfirm', debate: 'handleDebateAnswer', adhoc: 'followUp', order: 'followUp', general: 'followUp', changeList: 'handleSheetConfirm', whatNext: 'handleWhatNextAnswer' };
ok('題目包處理器對照', S.PACK_TYPES.length === Object.keys(packHandlers).length && S.PACK_TYPES.every(row => Object.hasOwn(row, 'handler') && row.handler === packHandlers[row.type]));
const returnNames = { assumption:'assumption', milestone:'milestone', nextAction:'nextAction', followUp:'todo', taskDone:'todo', newActor:'actor', actorUpdate:'actor', newTerm:'term', money:'money', happened:'event', misc:'misc' };
ok('交回名稱對照', Object.keys(S.RETURN_NAMES).length === Object.keys(returnNames).length && Object.entries(returnNames).every(([key,value]) => S.RETURN_NAMES[key] === value));
const packTypes = ['help','ideate','interview','monthly','trial','second','debateOffer','opportunity','stop','retire','peopleSync','rolesSync','event','canvasSug','depth','acceptance','actionConfirm','debate','adhoc','order','general','changeList','whatNext'];
ok('題目包類型次序對照', JSON.stringify(S.PACK_TYPES.map(x => x.type)) === JSON.stringify(packTypes));
ok('創辦人操作登記', unique(S.FOUNDER_OPS.map(x => x.name)) && S.FOUNDER_OPS.filter(x => ['0.43','0.44'].includes(x.stage)).length === 37 && S.FOUNDER_OPS.every(x => (['reserved','0.46'].includes(x.stage) || x.titleKey && (!Array.isArray(x.titleKey) || x.titleKey.length)) && /^(inverse:[A-Za-z]+|redo|restore|none|n\/a)$/.test(x.undo) && (x.kind === null || S.KINDS.some(k => k.key === x.kind))));
const N = createRequire(import.meta.url)(path.resolve(PROTO, 'names.js'));
ok('現有操作標題鍵', S.FOUNDER_OPS.filter(x => ['0.43','0.44'].includes(x.stage)).every(x => [].concat(x.titleKey).every(key => [N.ui,N.dash,N].some(obj => Object.prototype.hasOwnProperty.call(obj,key)))));
const op = name => S.FOUNDER_OPS.find(x => x.name === name);
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
ok('款項作廢及恢復欄位', same(op('moneyUnvoid'), {name:'moneyUnvoid',stage:'0.45',kind:'money',fields:['status'],valueFields:['status'],titleKey:'moneyUnvoid',undo:'inverse:moneyVoid'}) && op('moneyVoid')?.undo === 'inverse:moneyUnvoid');
ok('收起事件題操作欄位', same(op('questionClose'), {name:'questionClose',stage:'0.45',kind:null,fields:['closed'],valueFields:['qids','reason'],titleKey:'qcEventClosed',undo:'inverse:questionReopen'}));
ok('取回事件題操作欄位', same(op('questionReopen'), {name:'questionReopen',stage:'0.45',kind:null,fields:['closed'],valueFields:['qid'],titleKey:'qcEventReopened',undo:'inverse:questionClose'}));
const server = fs.readFileSync(path.resolve(PROTO, 'server.mjs'), 'utf8');
ok('伺服器共用 schema', /const SHARED = \[[^\]]*['\"]schema\.js['\"][^\]]*\]/.test(server));
ok('操作值欄位對照', same(op('reschedule')?.valueFields,['date']) && ['text','date','milestoneId'].every(key => op('setNext')?.valueFields.includes(key)) && same(op('setTaskDue')?.valueFields,['date']) && same(op('snooze')?.valueFields,['until']) && same(op('canvasEdit')?.valueFields,['text','forRev']));
ok('操作種類對照', Object.entries({setTarget:'milestone',setTaskDue:'todo',taskOwner:'todo',actorRename:'actor',setGoalNumber:'goal',snooze:null}).every(([name,kind]) => op(name)?.kind === kind));
ok('新操作欄位對照', [['milestoneUndone',['state']],['openSecond',['state']],['inputFix',['eventDate','formType','status']]].every(([name,fields]) => same(op(name)?.fields,fields) && same(op(name)?.valueFields,fields)));
const run = fs.readFileSync(path.resolve(PROTO, 'run.mjs'), 'utf8');
const shellFunctions = new Set([...run.matchAll(/\b(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/g)].map(match => match[1]));
const entryErrors = S.ENTRIES.flatMap(entry => [
  ...(['content','op','auto','none'].includes(entry.shape) ? [] : [`${entry.id}: shape=${entry.shape}`]),
  ...entry.routes.filter(route => !/^(note|api|shell|op|cli):\S+$/.test(route) || (route.startsWith('shell:') && !shellFunctions.has(route.slice(6)))).map(route => `${entry.id}: ${route}`)
]);
ok('入口路徑、形狀及外殼函數', entryErrors.length === 0, entryErrors);
const keys = [S.KINDS,S.FORM_TYPES,S.STATUS,S.FLAGS,S.PACK_TYPES].flat().map(x => x.nameKey);
ok('名稱鍵格式及不重複', unique(keys) && keys.every(k => /^sch_(kind|form|st|flag|pack)_[A-Za-z0-9]+$/.test(k)));
ok('日期及跨年', ['2026-02-28','2024-02-29'].every(S.isDay) && ['2026-02-30','2026-13-01','2026-1-01','',null,'2025-02-29'].every(x => !S.isDay(x) && S.realDay(x) === '') && S.realDay('2026-02-28') === '2026-02-28' && S.addDays('2026-12-25',14) === '2027-01-08' && S.addDays('bad',1) === '');
const cases = [['ideate',{},'general',{}],['actionConfirm',{},'general',{}],['acceptance',{id:'accept'},'acceptance',{id:'reason'}],['general',{acceptance:true},'acceptance',{id:'reason',acceptance:true}],['general',{effect:'now'},'general',{effect:'later'}],['general',{conflict:true},'general',{conflict:false}],['general',{bind:'results'},'general',{bind:'other'}],['general',{kind:'money'},'general',{kind:'date'}],['general',{sameThing:true},'general',{sameThing:false}]];
ok('必答各項及驗收包例外', cases.every(([t,q,f,r]) => S.isRequired(t,q) && !S.isRequired(f,r)) && !S.isRequired('ideate',null));
const shell = (pack,q) => !!(q && (pack.ideate || q.effect === 'now' || q.conflict || q.bind === 'results' || pack.actionConfirm || pack.acceptance && q.id === 'accept'));
const page = (P,q) => !!(q && (q.kind === 'money' || P.ideate || q.effect === 'now' || q.conflict || q.bind === 'results' || (P.actionConfirm || (P.acceptance && q.id === 'accept') || (!P.acceptance && q && q.acceptance))));
const multi = [], errors = [];
for (let b=0;b<8;b++) for (let m=0;m<128;m++) {
  const p = {ideate:!!(b&1),actionConfirm:!!(b&2),acceptance:!!(b&4)};
  const q = {id:m&1?'accept':'reason', acceptance:!!(m&2), effect:m&4?'now':'later', conflict:!!(m&8), bind:m&16?'results':'other', kind:m&32?'money':'date', sameThing:!!(m&64)};
  const actual=S.isRequired(S.packTypeOf(p),q), old=page(p,q), sh=shell(p,q), bits=[p.ideate,p.actionConfirm,p.acceptance].filter(Boolean).length;
  if (bits <= 1 && !q.sameThing && actual !== old) errors.push({b,m,ref:'page'});
  if (bits <= 1 && actual !== sh && !(q.kind==='money' || !p.acceptance && q.acceptance || q.sameThing)) errors.push({b,m,ref:'shell'});
  if (bits > 1 && (actual !== old || actual !== sh)) multi.push(`${b}/${m}:${+actual}${+old}${+sh}`);
}
ok('單一旗標與現有公式對照', errors.length === 0, errors);
// 三個二進位數字依次為新公式、作答頁、外殼；b 和 m 是逐項旗標位元。
ok('多旗標差異（只列出）', true, multi);
const sample = {help:{help:1},ideate:{ideate:1},interview:{rhythm:{kind:'interview'}},monthly:{rhythm:{kind:'monthly'}},trial:{rhythm:{kind:'trial'}},second:{rhythm:{kind:'second'}},debateOffer:{rhythm:{kind:'debate'}},opportunity:{rhythm:{kind:'opportunity'}},stop:{rhythm:{kind:'autoStop'}},retire:{rhythm:{kind:'retire'}},peopleSync:{peopleSync:1},rolesSync:{rolesSync:1},event:{realEvent:1},canvasSug:{questions:[{canvasSug:1}]},depth:{depth:1},acceptance:{acceptance:1},actionConfirm:{actionConfirm:1},debate:{debate:1},adhoc:{request:{type:'adhoc'}},order:{request:{type:'order'}},general:{next:{task:'x'}},changeList:{type:'changeList'},whatNext:{type:'whatNext'}};
ok('題目包類型與優先次序', S.PACK_TYPES.every(x => S.packTypeOf(sample[x.type]) === x.type) && S.packTypeOf({type:'depth',help:true}) === 'depth' && S.packTypeOf({type:'unknown',acceptance:true}) === 'acceptance' && S.packTypeOf({rhythm:{kind:'foo'},acceptance:true}) === 'acceptance' && S.packTypeOf({rhythm:{kind:'paused'}}) === 'stop' && S.packTypeOf({request:{type:'order'},next:{task:'x'}}) === 'order');
const ctx={today:'2026-11-13',items:[{kind:'assumption',id:'a',milestoneIds:['m']},{kind:'milestone',id:'m',status:'active'},{kind:'todo',id:'t',dueAt:'2026-11-27'}],activeDealActorIds:['ac-1']};
ok('計入題六類及日期邊界', S.isKey({}, {kind:'money'},ctx) && S.isKey({type:'stop'}, {},ctx) && S.isKey({}, {factKey:'assumption:a'},ctx) && S.isKey({}, {factKey:'nextAction:x'},ctx) && S.isKey({}, {kind:'date',value:'2026-11-27'},ctx) && !S.isKey({}, {kind:'date',value:'2026-11-28'},ctx) && S.isKey({}, {kind:'date',value:'2026-11-01'},ctx) && S.isKey({}, {target:'t'},ctx) && S.isKey({}, {row:{field:'dueAt',to:'2026-11-27'}},ctx) && ['actor:ac-1','actor:ac-1:role'].every(factKey => S.isKey({}, {factKey},ctx)) && S.isKey({}, {factKey:'none'}, {...ctx,factKeyOf:()=> 'nextAction'}) && !S.isKey({}, {factKey:'assumption:a'}, {...ctx,items:ctx.items.map(i=>i.id==='m'?{...i,status:'done'}:i)}));
const p={id:'p',questions:[{id:'a',kind:'money'},{id:'b',conflict:true}]}, a={p:{answers:{a:{value:'yes'},b:{value:'yes'}}}};
ok('待決計數及不改輸入', S.countPending([{...p,sheet:{}}],{p:{answers:{a:{value:'x'}}}},ctx)===1 && S.countPending([{...p,sheet:{}}],a,ctx)===0 && S.countPending([{id:'n',questions:[{id:'x'}]}],{},ctx)===0 && S.countPending([p],{p:{answers:{a:{value:''},b:{value:'x'}}}},ctx)===1 && S.countPending([{...p,questions:[{id:'a',kind:'money',closed:true}]}],{},ctx)===0 && S.countPending([p],{}, {...ctx,snoozes:{p:{until:'2026-11-14'}}})===0 && S.countPending([p],{}, {...ctx,snoozes:{p:{until:'2026-11-12'}}})===1 && S.countPending([],{}, {...ctx,inputs:[{code:'failed'},{code:'failed'},{code:'working'}],minutesDrafts:[{},{}]})===4 && S.countPending([p],{},ctx)===1 && (()=>{const before=JSON.stringify([p,a,ctx]); S.countPending([p],a,ctx); return before===JSON.stringify([p,a,ctx]);})());
// 單包資料同時交代必答、可補充及是否計數。
const ps = (pack, answers = {}, extra = {}) => S.packPending(pack, answers, { ...ctx, ...extra });
ok('單包只有非必答題', same(ps({id:'o',questions:[{id:'q'}]}), {counted:false,requiredLeft:0,optionalIds:['q']}));
ok('可再補充只列不計入的未答題', same(ps({id:'k',questions:[{id:'q1',actorIds:['ac-1']},{id:'q2'}]}), {counted:true,requiredLeft:0,optionalIds:['q2']}));
ok('帶 sheet 的確認單沒有可再補充', same(ps({id:'s2',sheet:{},questions:[{id:'q'}]}), {counted:true,requiredLeft:0,optionalIds:[]}));
ok('單包必答值留空', same(ps({id:'e',questions:[{id:'q',kind:'money'}]}, {e:{answers:{q:{value:''}}}}), {counted:true,requiredLeft:1,optionalIds:[]}));
ok('確認單未答一行', same(ps({id:'s',type:'changeList',questions:[{id:'q'}]}), {counted:true,requiredLeft:0,optionalIds:[]}));
ok('已收起的題不計', same(ps({id:'c',questions:[{id:'a',kind:'money',closed:true},{id:'b',closed:true}]}), {counted:false,requiredLeft:0,optionalIds:[]}));
ok('暫緩仍列題目狀態但不計', same(ps({id:'z',questions:[{id:'a',kind:'money'},{id:'b'}]}, {}, {snoozes:{z:{until:'2026-11-14'}}}), {counted:false,requiredLeft:1,optionalIds:['b']}));
ok('求助仍列題目狀態但不計', same(ps({id:'h',type:'help',questions:[{id:'a',kind:'money'},{id:'b'}]}), {counted:false,requiredLeft:1,optionalIds:['b']}));
// 過期跟進題依現行里程碑及進行中交易判斷。
const followUp = (date, station = 'old', extra = {}) => ({id:'follow',kind:'date',value:date,effect:'now',options:[{apply:{op:'addFollowUp',date,station},...extra},{apply:{op:'keep'}}]});
const pendingFollowUp = q => ({id:'follow-pack',type:'event',questions:[q]});
const oldFollowUp = followUp('2026-11-12');
ok('過期無關跟進題不必答及不計數', !S.isRequired('event',oldFollowUp,ctx) && S.isRequired('event',oldFollowUp) && !S.isKey(pendingFollowUp(oldFollowUp),oldFollowUp,ctx) && same(ps(pendingFollowUp(oldFollowUp)),{counted:false,requiredLeft:0,optionalIds:['follow']}) && S.countPending([pendingFollowUp(oldFollowUp)],{},ctx) === 0);
const milestoneFollowUp = followUp('2026-11-12','m');
ok('過期但屬現行里程碑的跟進題必答及計數', S.isRequired('event',milestoneFollowUp,ctx) && S.isKey(pendingFollowUp(milestoneFollowUp),milestoneFollowUp,ctx) && same(ps(pendingFollowUp(milestoneFollowUp)),{counted:true,requiredLeft:1,optionalIds:[]}));
const dealFollowUps = [{...oldFollowUp,actorIds:['ac-1']},followUp('2026-11-12','old',{actorIds:['ac-1']}),{...oldFollowUp,options:[{apply:{op:'addFollowUp',date:'2026-11-12',station:'old',actorIds:['ac-1']}}]}];
ok('過期但與進行中交易對象有關的跟進題必答及計數', dealFollowUps.every(q => S.isRequired('event',q,ctx) && S.isKey(pendingFollowUp(q),q,ctx) && same(ps(pendingFollowUp(q)),{counted:true,requiredLeft:1,optionalIds:[]})) && S.isRequired('event',dealFollowUps[0],{...ctx,activeDealActorIds:new Set(['ac-1'])}));
// F09：followUpState 三種狀況，obsoleteFollowUp 與它一致。
ok('followUpState 三種狀況', S.followUpState(oldFollowUp,ctx) === 'overdueUnrelated' && S.followUpState(milestoneFollowUp,ctx) === 'overdueRelated' && dealFollowUps.every(q => S.followUpState(q,ctx) === 'overdueRelated') && ['2026-11-13','2026-11-14'].every(d => S.followUpState(followUp(d),ctx) === 'current') && S.followUpState(oldFollowUp) === 'current' && S.followUpState({id:'x',options:[{apply:{op:'keep'}}]},ctx) === 'current' && S.followUpState(null,ctx) === 'current');
ok('followUpState 未傳對象或事項資料時照舊問', S.followUpState(milestoneFollowUp,{today:ctx.today}) === 'current' && S.followUpState(oldFollowUp,{today:ctx.today,items:ctx.items}) === 'current' && S.followUpState(oldFollowUp,{today:ctx.today,activeDealActorIds:ctx.activeDealActorIds}) === 'current' && S.isRequired('event',oldFollowUp,{today:ctx.today}));
ok('followUpState 傳空陣列時照舊判斷', S.followUpState(oldFollowUp,{today:ctx.today,items:[],activeDealActorIds:[]}) === 'overdueUnrelated' && S.followUpState(milestoneFollowUp,{today:ctx.today,items:[],activeDealActorIds:[]}) === 'overdueUnrelated' && S.followUpState({...oldFollowUp,actorIds:['ac-1']},{today:ctx.today,items:[],activeDealActorIds:['ac-1']}) === 'overdueRelated');
ok('今日及未來跟進題維持原來結果', ['2026-11-13','2026-11-14','2026-12-30'].every(date => { const q=followUp(date); return S.isRequired('event',q,ctx) === S.isRequired('event',q) && S.isRequired('event',q,ctx) && S.isKey(pendingFollowUp(q),q,ctx); }));
ok('非跟進題的即時生效維持原來結果', (() => { const q={id:'other',effect:'now',kind:'date',value:'2026-11-12',options:[{apply:{op:'keep'}}]}; return S.isRequired('event',q,ctx) && S.isRequired('event',q) && S.isKey(pendingFollowUp(q),q,ctx) && ps(pendingFollowUp(q)).counted; })());
ok('無效日期及多個跟進選項保守維持原來結果', (() => { const q=followUp('2026-11-12'); return S.isRequired('event',q,{...ctx,today:'bad'}) && S.isRequired('event',followUp('bad'),ctx) && S.isRequired('event',{...q,options:[...q.options,{apply:{op:'addFollowUp',date:'2026-11-13',station:'old'}}]},ctx) && S.isRequired('event',{...q,options:[...q.options,{apply:{op:'addFollowUp',date:'2026-11-12',station:'m'}}]},ctx); })());
const statusCases = [
  ['待辦未開始','todo',{status:'planned'},'notStarted',[]], ['待辦進行中','todo',{status:'active'},'active',[]],
  ['待辦受阻','todo',{status:'blocked'},'active',['blocked']], ['待辦等創辦人','todo',{status:'waiting'},'active',['awaitingFounder']],
  ['待辦審閱','todo',{status:'review'},'active',[]], ['待辦待驗收','todo',{status:'done',needsAcceptance:true},'active',[]],
  ['待辦已驗收','todo',{status:'done',needsAcceptance:true,acceptedBy:'a'},'done',[]], ['待辦取消','todo',{status:'cancelled'},'cancelled',[]],
  ['待辦外部等候保留標記','todo',{status:'blocked',waitFor:{kind:'external'}},'waitingOther',['blocked']],
  ['待辦逾期','todo',{dueAt:'2026-11-12'},'notStarted',['overdue']], ['待辦到期日當天','todo',{dueAt:'2026-11-13'},'notStarted',[]], ['待辦完成不逾期','todo',{status:'done',dueAt:'2026-11-12'},'done',[]],
  ['里程碑未開始','milestone',{state:'not_started'},'notStarted',[]], ['里程碑進行中','milestone',{state:'active'},'active',[]], ['里程碑受阻','milestone',{state:'blocked'},'active',['blocked']],
  ['里程碑等創辦人','milestone',{state:'waiting'},'active',['awaitingFounder']], ['里程碑完成','milestone',{state:'done'},'done',[]],
  ['里程碑歸檔','milestone',{archivedAt:'x'},'cancelled',[]], ['里程碑退役','milestone',{pathStatus:'retired'},'cancelled',[]],
  ['里程碑待審','milestone',{pendingReview:true},'notStarted',['pendingReview']], ['里程碑試行無標記','milestone',{pathStatus:'trial',state:'active'},'active',[]],
  ['里程碑逾期','milestone',{targetDate:'2026-11-12',pendingReview:true},'notStarted',['pendingReview','overdue']],
  ['假設放棄','assumption',{status:'dropped'},'cancelled',[]], ['假設其他','assumption',{},'active',[]], ['觀察事項','watch',{},'active',[]],
  ['對外動作有日期','nextAction',{text:'聯絡',date:'2026-11-13'},'active',[]], ['對外動作無日期','nextAction',{text:'聯絡'},'notStarted',[]],
  ['對外動作取消','nextAction',{cancelledAt:'x',date:'2026-11-12'},'cancelled',[]], ['對外動作待更新及逾期','nextAction',{text:'聯絡',date:'2026-11-12',pendingUpdate:true},'active',['awaitingFounder','overdue']],
  ['名單合併','actor',{mergedInto:'a'},'cancelled',['merged']], ['名單不活躍','actor',{status:'inactive'},'cancelled',[]], ['名單活躍','actor',{},'active',[]],
  ['雜項待整理','misc',{status:'open'},'active',[]], ['雜項預設','misc',{},'active',[]], ['雜項已整理','misc',{status:'sorted'},'done',[]], ['雜項棄置','misc',{status:'dismissed'},'cancelled',[]]
];
for (const [name,kind,record,status,flags] of statusCases) ok(name,same(S.unifiedStatus(kind,record,'2026-11-13'),{status,flags}));
ok('未實作種類及非物件', ['input','money'].every(kind=>S.unifiedStatus(kind,{},'2026-11-13')===null) && [null,'x',3].every(record=>S.unifiedStatus('todo',record,'2026-11-13')===null));
ok('不發預留標記', statusCases.every(([,kind,record])=>S.unifiedStatus(kind,record,'2026-11-13').flags.every(f=>!['awaitingAcceptance','trial','proposed'].includes(f))) && !S.unifiedStatus('milestone',{pathStatus:'proposed'},'2026-11-13').flags.includes('proposed'));
ok('求助包不計待決', S.countPending([{id:'help',type:'help',questions:[{id:'q',kind:'money'}]}],{},ctx)===0);
for (const r of results) console.log((r.pass?'PASS ':'FAIL ')+r.name+(r.info !== undefined ? '\n      '+JSON.stringify(r.info) : ''));
const pass=results.filter(r=>r.pass).length; console.log(`${pass}/${results.length} passed`); process.exit(pass===results.length?0:1);
