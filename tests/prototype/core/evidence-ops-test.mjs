import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [PROTO, OUT] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
const file = path.resolve(PROTO, 'evidence-ops.mjs');
const src = fs.readFileSync(file, 'utf8');
const { voicesFor, evidenceMode } = await import(pathToFileURL(file).href);
const { applyChange } = await import(pathToFileURL(path.resolve(PROTO, 'item-ops.mjs')).href);
const results = [];
const ok = (name, pass) => results.push({ name, pass: !!pass });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const freeze = x => { if (x && typeof x === 'object' && !Object.isFrozen(x)) { Object.values(x).forEach(freeze); Object.freeze(x); } return x; };

const state = freeze({ company: { actors: [
  { id: 'A', name: 'Alpha' }, { id: 'B', name: 'Beta' }, { id: 'C', name: 'Old', mergedInto: 'D' },
  { id: 'D', name: 'Middle', mergedInto: 'E' }, { id: 'E', name: 'Final' }
] } });
const assumption = freeze({ grade: 'did', history: [
  { actorId:'A', field:'grade', grade:'guess', basisDate:'2026-01-01' },
  { actorId:'B', grade:'guess', basisDate:'2026-01-02' },
  { actorId:'C', grade:'guess', basisDate:'2026-01-03' },
  { grade:'paid', basisDate:'2026-01-04' },
  { actorId:'A', grade:'did', basisDate:'2026-01-05', source:{kind:'input',id:'in-A'} },
  { actorId:'B', grade:'said', basisDate:'2026-01-08', basisAssumed:true, against:true, source:{kind:'pack',id:'p-B'} },
  { actorId:'C', grade:'said', basisDate:'2026-01-06' },
  { grade:'guess', basisDate:'2026-01-09' },
  { actorId:'A', field:'text', to:'ignored' }
] });
const before = JSON.stringify([state, assumption]);
const voices = voicesFor(assumption, state);
ok('latest per actor and grade then date order', same(voices.map(v => [v.actorId,v.grade]), [['A','did'],['B','said'],['E','said'],['','guess']]));
ok('voice fields and source', same(voices[1], {actorId:'B',actorName:'Beta',grade:'said',against:true,basisDate:'2026-01-08',basisAssumed:true,sourceId:'p-B'}));
ok('empty actor group', voices[3].actorName === '' && voices[3].actorId === '');
ok('merged actor final name and id', voices[2].actorName === 'Final' && voices[2].actorId === 'E');
ok('legacy grade', same(voicesFor(freeze({grade:'paid',changedAt:'2026-02-01',changedAtAssumed:true,sourceId:'old'}),state), [{actorId:'',actorName:'',grade:'paid',against:false,basisDate:'2026-02-01',basisAssumed:true,sourceId:'old'}]));
ok('empty history and no grade', voicesFor(freeze({}),state).length === 0);
ok('missing or cyclic actor safely unnamed', voicesFor(freeze({history:[{actorId:'X',grade:'said'},{actorId:'Y',grade:'did'}]}), freeze({company:{actors:[{id:'Y',mergedInto:'Z'},{id:'Z',mergedInto:'Y'}]}})).every(v => v.actorName === ''));
const mode = (grade, actors, a=assumption) => evidenceMode(freeze({id:'h',grade,actors}),a,state).mode;
ok('same actor withdraws', mode('said',['A']) === 'downgrade');
ok('new actor against', mode('guess',['new']) === 'against');
ok('previous equal or lower against', mode('said',['B']) === 'against');
ok('higher level normal', mode('paid',['A']) === 'normal');
ok('stuck compared at highest level', mode('stuck',['A']) === 'normal' && mode('guess',['A'],freeze({grade:'stuck'})) === 'against' && mode('guess',['A'],freeze({grade:'did',history:[{actorId:'A',grade:'stuck'}]})) === 'against');
ok('legacy empty actor can withdraw', mode('said',[],freeze({grade:'did',changedAt:'2026-01-01'})) === 'downgrade');
ok('legacy unknown actor is against', mode('said',['A'],freeze({grade:'did'})) === 'against');
ok('unknown grades normal', mode('unknown',['A']) === 'normal' && mode('guess',['A'],freeze({grade:'unknown'})) === 'normal');
const result = (grade, actors, a, s=state) => evidenceMode(freeze({grade,actors}),freeze(a),s);
const top = {grade:'stuck',history:[{field:'grade',actorId:'A',grade:'stuck',from:'did'}]};
ok('stuck other actor against', same(result('guess',['B'],top),{mode:'against',reason:'other-actor-evidence'}));
ok('stuck provider withdrawal', same(result('said',['A'],top),{mode:'downgrade',reason:'provider-withdrawal'}));
ok('stuck sorts first', voicesFor(freeze({grade:'stuck',history:[{field:'grade',actorId:'A',grade:'stuck'}, {actorId:'B',grade:'guess'}]}),state)[0].grade === 'stuck');
const stale = {grade:'did',history:[{field:'grade',actorId:'A',grade:'did',basisDate:'2026-03-05'}, {field:'grade',actorId:'A',grade:'guess',basisDate:'2026-03-01',stale:true}]};
ok('stale excluded from latest voice and provider', voicesFor(freeze(stale),state).find(v => v.actorId === 'A').grade === 'did' && result('said',['A'],stale).mode === 'downgrade');
const legacyText = {grade:'did',history:[{field:'text',from:'a',to:'b'}]};
ok('legacy grade survives non-grade history', same(voicesFor(freeze(legacyText),state),[{actorId:'',actorName:'',grade:'did',against:false,basisDate:'',basisAssumed:true,sourceId:''}]) && result('said',[],legacyText).mode === 'downgrade');
const legacyWrite = applyChange({company:{assumptions:[{id:'legacy',grade:'did',changedAt:'2026-03-01'}]}},{kind:'assumption',id:'legacy',how:'update',source:{kind:'input',id:'legacy'},by:'zero',actorId:'A',set:{grade:'paid'},basisDate:'2026-03-05'},{now:'2026-11-13T12:00:00Z'});
const legacyFrom = structuredClone(legacyWrite.state.company.assumptions[0]); delete legacyFrom.history[0].recordFrom;
ok('named legacy without recordFrom has no empty voice', !voicesFor(freeze(legacyFrom),state).some(v => v.actorId === ''));
ok('absent first from does not invent legacy grade', !voicesFor(freeze({grade:'paid',history:[{field:'grade',grade:'paid',actorId:'A'}]}),state).some(v => v.actorId === ''));
const staleWrite = applyChange({company:{assumptions:[{id:'stale',grade:'did',changedAt:'2026-03-05'}]}},{kind:'assumption',id:'stale',how:'update',source:{kind:'input',id:'stale'},by:'zero',set:{grade:'said'},basisDate:'2026-03-01'},{now:'2026-11-13T12:00:00Z'});
const staleDirect = structuredClone(staleWrite.state.company.assumptions[0]); staleDirect.grade='paid';
ok('stale empty history preserves unowned current', voicesFor(freeze(staleDirect),state).find(v => v.actorId === '').grade === 'paid');
const against = {grade:'did',history:[{field:'grade',actorId:'A',grade:'did'}, {field:'grade',actorId:'B',grade:'said',against:true}]};
ok('against record is not provider', result('guess',['B'],against).mode === 'against');
const otherProvider = {grade:'paid',history:[{field:'grade',actorId:'A',grade:'did'}, {field:'grade',actorId:'B',grade:'paid'}]};
ok('previous higher voice is not current provider', result('said',['A'],otherProvider).mode === 'against');
const merged = {grade:'did',history:[{field:'grade',actorId:'C',grade:'said'}, {field:'grade',actorId:'E',grade:'did'}]};
ok('merged history grouped by final id', same(voicesFor(freeze(merged),state).map(v => [v.actorId,v.grade]),[['E','did']]));
ok('merged history provider resolved', result('said',['E'],{grade:'did',history:[{field:'grade',actorId:'C',grade:'did'}]}).mode === 'downgrade');
ok('row reference skipped', result('said',['row:r2','A'],stale).mode === 'downgrade');
ok('invalid actor entries skipped', voicesFor(freeze({history:[{actorId:'A',grade:'said'}]}),freeze({company:{actors:[null,42,'x',{id:'A',name:'Alpha'}]}}))[0].actorName === 'Alpha');
const brokenState = freeze({company:{actors:[{id:'C',mergedInto:'missing'},{id:'D',mergedInto:'E'},{id:'E',mergedInto:'D'}]}});
ok('broken and cyclic chains keep original ids', same(voicesFor(freeze({history:[{actorId:'C',grade:'said'},{actorId:'D',grade:'did'}]}),brokenState).map(v => [v.actorId,v.actorName]),[['D',''],['C','']]));
ok('unknown grade reason and sorting', same(result('unknown',['A'],stale),{mode:'normal',reason:'unknown-grade'}) && voicesFor(freeze({history:[{actorId:'A',grade:'unknown'},{actorId:'B',grade:'guess'}]}),state).at(-1).grade === 'unknown');
ok('equal grade reason', same(result('did',['A'],stale),{mode:'normal',reason:'not-lower'}));
ok('inputs unchanged', JSON.stringify([state,assumption]) === before);
const imports = [...src.matchAll(/\b(?:import|export)\s+(?:[^;]*?\s+from\s+)?['"]([^'"]+)['"]/g)].map(m => m[1]);
ok('permitted imports and pure operations', imports.length === 0 && !/\b(?:require\s*\(|import\s*\(|Date\.now|new Date\s*\(|Math\.random|\bfs\.)/.test(src));
const initial36 = () => ({company:{actors:[{id:'X'},{id:'C',mergedInto:'E'},{id:'E'}],assumptions:[{id:'h36',grade:'did',changedAt:'2026-03-05'}]}});
const write36 = (s, id, extra) => applyChange(s,{kind:'assumption',id:'h36',how:'update',source:{kind:'input',id},by:'zero',...extra},{now:'2026-11-13T12:00:00Z'});
const record36 = s => s.company.assumptions[0];
const emptyGrade36 = s => voicesFor(record36(s),s).find(v=>v.actorId==='')?.grade;
const named36 = write36(initial36(),'named36',{actorId:'X',set:{grade:'paid'},basisDate:'2026-03-10'});
const equal36 = write36(named36.state,'equal36',{set:{grade:'did'},basisDate:'2026-03-01'});
ok('written named history preserves empty voice', record36(named36.state).history[0].recordFrom==='did' && emptyGrade36(named36.state)==='did' && equal36.result==='reinforced');
const stale36 = write36(initial36(),'stale36',{set:{grade:'said'},basisDate:'2026-03-01'});
const direct36 = structuredClone(stale36.state); record36(direct36).grade='paid';
const later36 = write36(direct36,'later36',{set:{grade:'said'},basisDate:'2026-03-20'});
ok('stale empty history uses unowned current for provider and write', emptyGrade36(direct36)==='paid' && evidenceMode({grade:'said',actors:[]},record36(direct36),direct36).mode==='downgrade' && later36.result==='applied');
const merged36 = write36(initial36(),'merged36',{actorId:'C',set:{grade:'paid'},basisDate:'2026-03-10'});
ok('merged named current prevents empty claiming current', emptyGrade36(merged36.state)==='did' && evidenceMode({grade:'said',actors:['E']},record36(merged36.state),merged36.state).mode==='downgrade');
const against36 = write36(initial36(),'against36',{against:true,set:{grade:'said'},basisDate:'2026-03-01'});
ok('empty against is not the empty voice or provider', emptyGrade36(against36.state)==='did' && evidenceMode({grade:'said',actors:[]},record36(against36.state),against36.state).mode==='downgrade');
const switched36 = write36(named36.state,'switched36',{actorId:'X',set:{grade:'said'},basisDate:'2026-03-20'});
const reassigned36 = structuredClone(switched36.state); record36(reassigned36).grade='paid';
ok('named historical value is not a current provider', emptyGrade36(reassigned36)==='paid' && evidenceMode({grade:'said',actors:['X']},record36(reassigned36),reassigned36).mode==='against');
for (const r of results) console.log((r.pass ? 'PASS ' : 'FAIL ') + r.name);
const pass = results.filter(r => r.pass).length;
console.log(`${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
