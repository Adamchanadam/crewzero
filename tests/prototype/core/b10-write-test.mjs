import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const [protoArg, outArg] = process.argv.slice(2);
assert(protoArg && outArg);
const proto = path.resolve(protoArg), out = path.resolve(outArg);
fs.mkdirSync(out, { recursive: true });
const { applyChange } = await import(pathToFileURL(path.join(proto, 'item-ops.mjs')));
const NAMES = createRequire(import.meta.url)(path.join(proto, 'names.js'));
const U = NAMES.ui, copy = x => structuredClone(x);
const today = '2026-11-13', now = '2026-11-13T12:00:00Z';
const base = () => ({ interviews: {}, events: [], tasks: [], milestones: [
  { id:'m1', short:'One', state:'active', pathStatus:'confirmed', order:1, targetDate:'2026-11-20', targetDateTentative:true },
  { id:'m2', short:'Two', state:'not_started', pathStatus:'confirmed', order:2 },
  { id:'m3', short:'Three', state:'not_started', pathStatus:'confirmed', order:3 }
], company: { actors:[{id:'a1', name:'Alex'}], assumptions:[{id:'h1', text:'Hypothesis', grade:'guess', status:'open', sourceId:'old', changedAt:'2026-11-01'}], nextExternalAction:{text:'Old action', milestoneId:'m1', date:'2026-11-20', basisDate:'2026-11-01', basisFrom:'old'} } });
let state = base(), calls = [], nextId = 0;
const ctx = { NAMES, U, STATE:'state', DIR:{}, ADVANCED:false,
  applyChange:(s,c,o)=>{const r=applyChange(s,c,o); calls.push({change:copy(c),result:r.result,fields:copy(r.fields)}); return r;},
  todayIso:()=>today, localIso:()=>now, makeId:p=>p+'-test-'+(++nextId),
  loadState:()=>copy(state), readJSON:()=>copy(state), saveState:s=>{state=copy(s);},
  currentRoute:()=>state.milestones.filter(x=>x.pathStatus==='confirmed').map(x=>({id:x.id})),
  factMergeOn:()=>false, replySubmittedAt:()=>now, founderUpdatedAfter:()=>false,
  // 0.45.0 applyOrder 讀公司概覽避開編號；本測試沒有公司概覽，等同 page.json 不存在
  loadPage:()=>null, CONFIRMED:'confirmed',
  clip:(x,n)=>String(x).slice(0,n), pushEvent:(s,e)=>s.events.push(e), addEvent:(e,s)=>s.events.push(e),
  resolveActorId:(_a,id)=>id, addDays:(d,n)=>{const x=new Date(d+'T00:00:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10);},
  nextActionDay:x=>x.date, withDay:(t,_a,b)=>t+' '+b, dayText:x=>x,
  EV_RANK:g=>({guess:0,said:1,did:2,paid:3}[g]??0), noteCelebration:()=>{}, finishCelebration:()=>{},
  rhythmOf:()=>({interviewWeekday:1}), isWeekday:()=>true, nextWeekday:()=> '2026-11-20',
  writeInterviewRecord:()=>{}, step:()=>{}, finish:()=>{}, appendLog:()=>{},
};
vm.createContext(ctx);
const src=fs.readFileSync(path.join(proto,'run.mjs'),'utf8');
const section=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i);assert(i>=0&&j>i);return src.slice(i,j);};
vm.runInContext(section('function applyOrder(', '/* ---------- 免除 AI 腔') + '\n' + section('function handleInterviewAnswer(', '// 撤回一站') + '\nthis.interview=handleInterviewAnswer; this.order=applyOrder;',ctx);
const q=(id,bind,extra={})=>({id,bind,...extra});
const interview=(questions,answers,id='ask-test')=>ctx.interview({id:'run',result:{}},{id,title:'Test',rhythm:{on:'2026-11-06'},questions},{answers},new Set(questions.map(x=>x.id)));
const order=(order,add)=>ctx.order({id:'ask-order',title:'Test',questions:[{id:'o',options:[{text:'yes',apply:{order,...(add?{add}:{})}}]}]},{answers:{o:{value:'yes'}}},{id:'run'});
const withoutHistory = x => { if (Array.isArray(x)) return x.map(withoutHistory); if (!x || typeof x!=='object') return x; return Object.fromEntries(Object.entries(x).filter(([k])=>k!=='history' && k!=='createdAt').map(([k,v])=>[k,withoutHistory(v)])); };
const history = x => {assert.equal(x.history.length,1);const h=x.history[0];assert.equal(h.by,'founder');assert.equal(h.source.kind,'pack');assert.equal(h.basisDate,h.source.id==='ask-order'?today:'');assert.equal(h.basisAssumed,h.source.id!=='ask-order');};
const check=(name,f)=>{f();console.log('PASS '+name);};

state=base();calls=[];
const old=copy(state);
const qs=[q('n','next'),q('c','contact',{contact:{id:'a1'},options:[{text:'contact'},{text:'wait'},{text:'stop'}]}),q('m','odDate',{overdue:{milestoneId:'m1'}}),q('a','assume',{options:[{text:'keep',apply:{id:'h1',grade:'guess'}},{text:'upgrade',apply:{id:'h1',grade:'did'}}]})];
const answers={n:{value:'New action'},c:{value:'contact'},m:{value:'2026-12-01'},a:{value:'upgrade'}};
interview(qs,answers);
check('interview values and histories',()=>{
  assert.equal(state.company.nextExternalAction.text,'New action'); history(state.company.nextExternalAction);
  assert.equal(state.tasks.length,1); history(state.tasks[0]);
  assert.equal(state.milestones[0].targetDate,'2026-12-01'); history(state.milestones[0]);
  assert.equal(state.company.assumptions[0].grade,'did'); history(state.company.assumptions[0]);
  assert(calls.every(c=>c.change.source.id==='ask-test' && c.change.confirmed===true));
});
check('legacy comparison for applied writes',()=>{
  old.company.nextExternalAction={text:'New action',milestoneId:'m1',basisDate:today,basisAssumed:true,basisFrom:'founder'};
  old.tasks.push({id:'ct-ask-test-a1',title:NAMES.t('contactTaskTitle',{n:'Alex'}),owner:'founder',status:'planned',dueAt:'2026-11-20',prospectId:'a1',updatedAt:now});
  Object.assign(old.milestones[0],{targetDate:'2026-12-01'});delete old.milestones[0].targetDateTentative;
  Object.assign(old.company.assumptions[0],{grade:'did',status:'supported',sourceId:'ask-test',changedAt:today,changedAtAssumed:true});
  for(const key of ['tasks','milestones']) assert.deepEqual(withoutHistory(state[key]),withoutHistory(old[key]));
  for(const key of ['nextExternalAction','assumptions']) assert.deepEqual(withoutHistory(state.company[key]),withoutHistory(old.company[key]));
  assert.equal(state.targetOverride.m1,'2026-12-01');assert.equal(state.targetOverrideBase.m1,'2026-11-20');assert.equal(state.targetOverrideAt.m1,now);
});
check('full ledger comparison using minimal legacy writes',()=>{
  const actual=copy(state), unified=ctx.applyChange;
  ctx.applyChange=(s,c)=>{
    const next={...s};
    if(c.how==='add') { const key=c.kind==='todo'?'tasks':'milestones'; next[key]=[...(s[key]||[]),copy(c.record)]; }
    else if(c.kind==='nextAction') next.company={...s.company,nextExternalAction:{...s.company.nextExternalAction,...copy(c.set)}};
    else if(c.kind==='assumption') next.company={...s.company,assumptions:s.company.assumptions.map(x=>x.id===c.id?{...x,...copy(c.set)}:x)};
    else next.milestones=s.milestones.map(x=>x.id===c.id?{...x,...copy(c.set)}:x);
    return {state:next,result:'applied'};
  };
  state=base();interview(qs,answers);
  assert.deepEqual(withoutHistory(actual),withoutHistory(state));
  state=actual;ctx.applyChange=unified;
});
check('replay does not add histories',()=>{const before=copy(state);interview(qs,answers);for(const k of ['tasks','milestones'])assert.deepEqual(state[k],before[k]);assert.deepEqual(state.company,before.company);});
state=base(); calls=[];
interview([q('d','newDate')],{d:{value:'2026-12-02'}});
check('next action date',()=>{assert.equal(state.company.nextExternalAction.date,'2026-12-02');history(state.company.nextExternalAction);});
state=base();calls=[];const original=copy(state);
order(['m3','new','m1','m2'],{short:'Four',event:'Test'});
check('order and add with history',()=>{
  assert.deepEqual(state.milestones.map(x=>x.order),[3,4,1,2]);
  for(const m of state.milestones.slice(0,3)) history(m);
  const added=state.milestones[3];assert.equal(added.history[0].how,'add');assert.equal(added.history[1].field,'order');
  const legacy=copy(original.milestones);legacy[0].order=3;legacy[1].order=4;legacy[2].order=1;
  legacy.push({id:added.id,title:'Four',short:'Four',lineId:'main',event:'Test',witness:'',evidence:'',deliveryCondition:'',targetDate:'',state:'not_started',pathStatus:'confirmed',depth:'shallow',addedBy:'founder',watchItems:[],order:2});
  assert.deepEqual(withoutHistory(state.milestones),legacy);
});
state=base();state.company.nextExternalAction={text:'Hello!',milestoneId:'m1',basisDate:'2026-11-01',basisFrom:'old',date:'2026-11-20',pendingUpdate:true};calls=[];
const punct=copy(state.company.nextExternalAction);interview([q('n','next')],{n:{value:'Hello'}});
check('punctuation reinforces without changing accompanying fields',()=>{const a=state.company.nextExternalAction;assert.equal(calls[0].result,'reinforced');assert.equal(a.text,'Hello!');assert.equal(a.history.length,1);assert.equal(a.history[0].how,'reinforce');assert.deepEqual(withoutHistory(a),punct);});
state=base();state.company.nextExternalAction={text:'Future action',milestoneId:'m1',basisDate:'2026-11-14',basisFrom:'future',date:'2026-12-01',pendingUpdate:true};calls=[];
const future=copy(state.company.nextExternalAction);interview([q('n','next')],{n:{value:'Another action'}});
check('confirmed interview action applies despite future basis',()=>{const a=state.company.nextExternalAction;assert.equal(calls[0].result,'applied');assert.equal(a.text,'Another action');assert.equal(a.basisAssumed,true);assert.equal(a.history[0].basisDate,'');});
state=base();calls=[];interview([q('n','next')],{n:{value:'New action'}});
state.interviews.applied['ask-test']=[];calls=[];const replayAction=copy(state.company.nextExternalAction);
interview([q('n','next')],{n:{value:'New action'}});
check('duplicate result preserves accompanying fields and history',()=>{assert.equal(calls[0].result,'duplicate');assert.deepEqual(state.company.nextExternalAction,replayAction);});
state=base();state.milestones[0].history=[{field:'order',to:1,basisDate:'2026-11-14',basisAssumed:false,source:{kind:'op',id:'future'},how:'update'}];calls=[];
order(['m2','m1','m3']);
check('future milestone order is not overwritten',()=>{assert.equal(calls.find(x=>x.change.id==='m1').result,'staleOnly');assert.equal(state.milestones[0].order,1);assert.equal(state.milestones[0].history.at(-1).stale,true);});
state=base();state.milestones[0].history=[{field:'targetDate',to:'2026-11-20',basisDate:'2026-11-14',basisAssumed:false,source:{kind:'op',id:'future'},how:'update'}];calls=[];
const beforeM=copy(state.milestones[0]);interview([q('m','odDate',{overdue:{milestoneId:'m1'}})],{m:{value:'2026-12-01'}});
check('confirmed interview milestone date applies despite future basis',()=>{assert.equal(calls[0].result,'applied');assert.equal(state.milestones[0].targetDate,'2026-12-01');assert.equal(state.milestones[0].targetDateTentative,undefined);assert.equal(state.targetOverride.m1,'2026-12-01');});
state=base();state.company.assumptions[0].history=[{field:'grade',to:'guess',basisDate:'2026-11-14',basisAssumed:false,source:{kind:'op',id:'future'},how:'update'}];calls=[];
interview([q('a','assume',{options:[{text:'keep',apply:{id:'h1',grade:'guess'}},{text:'upgrade',apply:{id:'h1',grade:'did'}}]})],{a:{value:'upgrade'}});
check('confirmed interview assumption applies despite future basis',()=>{assert.equal(calls[0].result,'applied');assert.equal(state.company.assumptions[0].grade,'did');assert.equal(state.company.assumptions[0].status,'supported');assert.equal(state.company.assumptions[0].sourceId,'ask-test');assert.equal(state.company.assumptions[0].changedAt,today);assert.equal(state.company.assumptions[0].changedAtAssumed,true);});
console.log('PASS all B10 write checks');
