// 名單對象下一步的狀態及重複檢查。
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const [proto] = process.argv.slice(2);
const root = path.resolve(proto);
const { unifiedStatus } = createRequire(import.meta.url)(path.join(root, 'schema.js'));
// 0.45.0 起 takeProspects 改用 run.mjs 檔頭匯入的 people-ops 函數；vm 環境放入同一組真函數
const people = await import(pathToFileURL(path.join(root, 'people-ops.mjs')).href);
const src = fs.readFileSync(path.join(root, 'run.mjs'), 'utf8');
const start = src.indexOf('function takeProspects('), end = src.indexOf('\n/* ----------', start);
if (start < 0 || end < 0) throw new Error('找不到下一步函數');
const results = [], ok = (name, pass) => results.push({ name, pass: !!pass });
const pending = () => ({ id: 'pn-p1-1', prospectId: 'p1', status: 'done', needsAcceptance: true, acceptedBy: null, title: '約見工房乙', owner: 'ai' });
const open = tasks => tasks.filter(t => t.prospectId === 'p1' && !['done', 'cancelled'].includes(unifiedStatus('todo', t, '2026-11-13').status));
function fixture(initial = [], actors = [{ id: 'p1', name: '工房乙' }], prospectId = 'p1') {
  const tasks = structuredClone(initial), logs = [], events = [];
  let next = '約見工房乙', day = 1;
  const ctx = {
    path, DIR: {}, NAMES: { styleIssues: () => [], t: () => '原因' },
    readJSON: () => [{ prospectId, next }],
    pipelineOf: () => ({ prospects: [{ id: prospectId, name: '工房乙' }] }),
    loadState: () => ({ tasks, company: { actors } }), upsertTask: task => { const i = tasks.findIndex(t => t.id === task.id); if (i < 0) tasks.push(task); else Object.assign(tasks[i], task); },
    stamp: () => String(day + 1), clip: (s, n) => String(s || '').slice(0, n), log: s => logs.push(s), addEvent: e => events.push(e),
    ownerKind: people.ownerKind, resolveActorId: people.resolveActorId, taskForActor: people.taskForActor, testRequire: createRequire(path.join(root, 'run.mjs')), todayIso: () => '2026-11-' + String(12 + day).padStart(2, '0')
  };
  vm.createContext(ctx);
  const code = src.slice(start, end).replace('createRequire(import.meta.url)', 'testRequire');
  vm.runInContext(code + '\nthis.takeProspects = takeProspects;', ctx);
  return { tasks, logs, events, run: (value, d = 1) => { next = value; day = d; return ctx.takeProspects('sandbox', { id: 'run' }); } };
}
{
  const f = fixture([pending()]); f.run('約見工房乙');
  ok('情景 A：等驗收的相同下一步只得一項', open(f.tasks).length === 1 && f.tasks.length === 1);
}
{
  const original = pending(), f = fixture([original]); f.run('準備合作方案');
  ok('情景 B：等驗收時不改寫或新增，並記錄原因', f.tasks.length === 1 && JSON.stringify(f.tasks[0]) === JSON.stringify(original) && f.logs.some(s => s.includes('等驗收，下一步暫不更新')) && f.events.length === 0);
}
{
  const f = fixture([{ ...pending(), acceptedBy: 'founder' }]); f.run('準備合作方案');
  ok('情景 C：已驗收後新增工作', f.tasks.length === 2 && f.tasks[1].id === 'pn-p1-2' && f.tasks[1].title === '準備合作方案' && open(f.tasks).length === 1);
}
{
  const f = fixture([{ id: 'pn-p1-1', prospectId: 'p1', status: 'planned', title: '舊下一步', owner: 'ai' }]); f.run('準備合作方案');
  ok('情景 D：一般未完成工作沿用編號改寫', f.tasks.length === 1 && f.tasks[0].id === 'pn-p1-1' && f.tasks[0].title === '準備合作方案' && f.tasks[0].status === 'planned');
}
{
  const f = fixture(), counts = [], ids = [];
  for (let day = 1; day <= 7; day++) {
    if (day === 2) Object.assign(f.tasks.at(-1), { status: 'done', needsAcceptance: true, acceptedBy: null });
    if (day === 4) f.tasks.at(-1).acceptedBy = 'founder';
    if (day === 6) f.tasks.at(-1).status = 'cancelled';
    f.run('第 ' + day + ' 日下一步', day);
    counts.push(open(f.tasks).length); ids.push(f.tasks.at(-1).id);
  }
  ok('情景 E：連續七日每天最多一項，驗收及取消後可新增', counts.every(n => n === 1) && ids[0] === ids[1] && ids[1] === ids[2] && ids[3] !== ids[2] && ids[5] !== ids[4] && f.tasks.length === 3);
}
{
  const founder = { id: 'ct-p1-1', prospectId: 'p1', owner: 'founder', status: 'planned', title: '創辦人聯絡工房乙' };
  const f = fixture([founder, { id: 'pn-p1-1', prospectId: 'p1', owner: 'ai', status: 'planned', title: '舊下一步' }]); f.run('準備合作方案');
  const g = fixture([founder]); g.run('準備合作方案');
  ok('情景 F：保留創辦人聯絡工作，改寫或新增 AI 工作', JSON.stringify(f.tasks[0]) === JSON.stringify(founder) && f.tasks.length === 2 && f.tasks[1].id === 'pn-p1-1' && f.tasks[1].title === '準備合作方案' && JSON.stringify(g.tasks[0]) === JSON.stringify(founder) && g.tasks.length === 2 && g.tasks[1].owner === 'ai');
}
{
  const task = { id: 'pn-p1-1', prospectId: 'p1', owner: 'founder', status: 'planned', title: '約見工房乙' }, f = fixture([task]);
  f.run(task.title);
  ok('改派創辦人後不重複開工作', f.tasks.length === 1 && JSON.stringify(f.tasks[0]) === JSON.stringify(task) && f.logs.length > 0);
}
{
  const task = { id: 'pn-p1-1', prospectId: 'p1', owner: 'tm1', status: 'planned', title: '約見工房乙' }, f = fixture([task]);
  f.run('準備合作方案');
  ok('改派成員後保留負責人及標題', f.tasks.length === 1 && JSON.stringify(f.tasks[0]) === JSON.stringify(task) && f.logs.length > 0);
}
{
  const task = { id: 'pn-ac-old-1', prospectId: 'ac-old', owner: 'ai', status: 'planned', title: '約見工房乙' };
  const f = fixture([task], [{ id: 'ac-old', mergedInto: 'p1' }, { id: 'p1', name: '工房乙' }]);
  f.run(task.title);
  ok('合併後找到舊對象編號的工作', f.tasks.length === 1 && JSON.stringify(f.tasks[0]) === JSON.stringify(task));
}
{
  const task = { id: 'pn-p1-1', prospectId: 'p1', owner: 'ai', status: 'active', title: '原有工作', returnNote: '請重做' }, f = fixture([task]);
  f.run('準備合作方案');
  ok('退回重做中的工作不改寫', f.tasks.length === 1 && JSON.stringify(f.tasks[0]) === JSON.stringify(task) && f.logs.length > 0);
}
{
  const task = { id: 'pn-p1-1', prospectId: 'p1', owner: 'ai', status: 'review', title: '等驗收工作' }, f = fixture([task]);
  f.run('準備合作方案');
  ok('review 等驗收的工作不改寫', f.tasks.length === 1 && JSON.stringify(f.tasks[0]) === JSON.stringify(task) && f.logs.length > 0);
}
{
  const task = { id: 'pn-ac-old-1', prospectId: 'ac-old', owner: 'ai', status: 'planned', title: '約見工房乙' };
  const f = fixture([task], [{ id: 'ac-old', mergedInto: 'ac-new' }, { id: 'ac-new', name: '工房乙' }], 'ac-new');
  f.run(task.title);
  ok('合併後的 ac 編號也可找到原工作', f.tasks.length === 1 && JSON.stringify(f.tasks[0]) === JSON.stringify(task));
}
{
  const { pipelineOf } = await import(pathToFileURL(path.join(root, 'brain-lib.mjs')).href);
  const missing = path.join(path.resolve(process.argv[3]), '不存在');
  const state = { company: { actors: [{ id: 'ac-1', name: '工房乙', kind: 'customer' }] }, tasks: [{ id: 'pn-ac-1', prospectId: 'ac-1', owner: 'ai', status: 'done', needsAcceptance: true, acceptedBy: null, title: '等待驗收' }] };
  const p = pipelineOf({ ledger: missing, company: missing, brain: missing }, { state, today: '2026-11-13' }).prospects[0];
  ok('名單路線顯示等驗收的 AI 下一步', p.next === '等待驗收' && p.nextBy === 'ai' && p.nextTaskId === 'pn-ac-1');
}
{
  const task = { id: 'follow-1', actorIds: ['p1'], owner: 'founder', status: 'planned', title: '創辦人跟進' }, f = fixture([task]);
  f.run(task.title);
  ok('只帶對象編號的創辦人跟進同標題不新增', f.tasks.length === 1 && JSON.stringify(f.tasks[0]) === JSON.stringify(task) && f.logs.some(s => s.includes('已有相同的下一步')) && f.events.length === 0);
  const g = fixture([task]); g.run('準備合作方案');
  ok('只帶對象編號的創辦人跟進不同標題照常新增', g.tasks.length === 2 && JSON.stringify(g.tasks[0]) === JSON.stringify(task) && g.tasks[1].title === '準備合作方案' && g.tasks[1].id.startsWith('pn-') && g.tasks[1].owner === 'ai');
}
{
  const task = { id: 'a-1', actorIds: ['p1'], owner: 'ai', status: 'planned', title: '一般 AI 工作' }, f = fixture([task]);
  f.run(task.title);
  ok('只帶對象編號的一般 AI 工作同標題不新增', f.tasks.length === 1 && JSON.stringify(f.tasks[0]) === JSON.stringify(task) && f.logs.some(s => s.includes('已有相同的下一步')) && f.events.length === 0);
  const g = fixture([task]); g.run('準備合作方案');
  ok('只帶對象編號的一般 AI 工作不同標題照常新增', g.tasks.length === 2 && JSON.stringify(g.tasks[0]) === JSON.stringify(task) && g.tasks[1].title === '準備合作方案' && g.tasks[1].id.startsWith('pn-') && g.tasks[1].owner === 'ai');
}
{
  const task = { id: 'follow-space', actorIds: ['p1'], owner: 'founder', status: 'planned', title: '  準備   合作方案  ' }, f = fixture([task]);
  f.run(' 準備 合作方案 ');
  ok('標題前後及中間多餘空白視為相同', f.tasks.length === 1 && JSON.stringify(f.tasks[0]) === JSON.stringify(task) && f.logs.some(s => s.includes('已有相同的下一步')) && f.events.length === 0);
}
{
  const task = { id: 'follow-long', actorIds: ['p1'], owner: 'founder', status: 'planned', title: '甲'.repeat(40) + '乙' }, f = fixture([task]);
  f.run('甲'.repeat(40) + '丙');
  ok('標題按四十字截取後相同比較', f.tasks.length === 1 && JSON.stringify(f.tasks[0]) === JSON.stringify(task) && f.logs.some(s => s.includes('已有相同的下一步')) && f.events.length === 0);
}
{
  const task = { id: 'pn-old', actorIds: ['old'], owner: 'ai', status: 'planned', title: '舊下一步' };
  const f = fixture([task], [{ id: 'old', mergedInto: 'p1' }, { id: 'p1', name: '工房乙' }]);
  f.run('準備合作方案');
  ok('只帶已合併舊編號的 pn 工作改寫而不新增', f.tasks.length === 1 && f.tasks[0].id === task.id && f.tasks[0].title === '準備合作方案' && f.tasks[0].status === task.status);
}
{
  const task = { id: 'pn-shared', prospectId: 'p1', actorIds: ['old-p2'], owner: 'ai', status: 'planned', title: '共同工作' };
  const f = fixture([task], [{ id: 'p1', name: '工房乙' }, { id: 'old-p2', mergedInto: 'p2' }, { id: 'p2', name: '另一對象' }]);
  f.run('準備合作方案');
  ok('同時連到其他對象的 pn 工作不改寫或新增', f.tasks.length === 1 && JSON.stringify(f.tasks[0]) === JSON.stringify(task) && f.logs.some(s => s.includes('連到其他對象')) && f.events.length === 0);
}
{
  const task = { id: 'a-other', actorIds: ['p2'], owner: 'ai', status: 'planned', title: '另一對象工作' };
  const f = fixture([task], [{ id: 'p1', name: '工房乙' }, { id: 'p2', name: '另一對象' }]);
  f.run('準備合作方案');
  ok('只連其他對象的工作不阻止新增', f.tasks.length === 2 && JSON.stringify(f.tasks[0]) === JSON.stringify(task) && f.tasks[1].prospectId === 'p1');
}
{
  const tasks = ['done', 'cancelled'].map(status => ({ id: 'a-' + status, actorIds: ['p1'], owner: 'ai', status, title: '已結束工作' })), f = fixture(tasks);
  f.run('準備合作方案');
  ok('已完成或取消的同對象工作不阻止新增', f.tasks.length === 3 && JSON.stringify(f.tasks.slice(0, 2)) === JSON.stringify(tasks) && f.tasks[2].prospectId === 'p1');
}
{
  const tasks = [{ id: 'pn-old', actorIds: ['p1'], owner: 'ai', status: 'planned', title: '較舊工作', updatedAt: '2026-11-01' }, { id: 'pn-new', actorIds: ['p1'], owner: 'ai', status: 'planned', title: '較新工作', updatedAt: '2026-11-12' }], f = fixture(tasks);
  f.run('準備合作方案');
  ok('多項 pn 工作只改陣列次序第一項', f.tasks.length === 2 && f.tasks[0].title === '準備合作方案' && f.tasks[0].id === 'pn-old' && JSON.stringify(f.tasks[1]) === JSON.stringify(tasks[1]));
}
// 使用正式合併操作建立兩項保留原對象編號的工作。
function mergedProspect() {
  const state = { company: { actors: [{ id: 'old', name: '舊對象', kind: 'customer' }, { id: 'p1', name: '工房乙', kind: 'customer' }] }, tasks: [
    { id: 'pn-old', actorIds: ['old'], owner: 'ai', status: 'planned', title: '準備合作方案', updatedAt: '2026-11-01' },
    { id: 'pn-current', actorIds: ['p1'], owner: 'ai', status: 'planned', title: '寄出試單報價', updatedAt: '2026-11-12' }
  ] };
  return people.applyActorOp(state, 'actorMerge', { id: 'old', into: 'p1' });
}
{
  const merged = mergedProspect(), original = structuredClone(merged.state.tasks), f = fixture(merged.state.tasks, merged.state.company.actors);
  const count = f.run('準備合作方案');
  ok('合併後建議第一項原標題時保留兩項不同工作', merged.ok && count === 0 && JSON.stringify(f.tasks) === JSON.stringify(original) && f.events.length === 0);
}
{
  const merged = mergedProspect(), original = structuredClone(merged.state.tasks), f = fixture(merged.state.tasks, merged.state.company.actors);
  const count = f.run('核對新報價');
  const { pipelineOf } = await import(pathToFileURL(path.join(root, 'brain-lib.mjs')).href);
  const missing = path.join(path.resolve(process.argv[3]), '不存在');
  const p = pipelineOf({ ledger: missing, company: missing, brain: missing }, { state: { ...merged.state, tasks: f.tasks }, today: '2026-11-13' }).prospects.find(x => x.id === 'p1');
  ok('合併後改寫第一項且名單讀回同一工作', merged.ok && count === 1 && f.tasks.length === 2 && f.tasks[0].id === 'pn-old' && f.tasks[0].title === '核對新報價' && JSON.stringify(f.tasks[1]) === JSON.stringify(original[1]) && p?.nextTaskId === 'pn-old' && p.next === '核對新報價');
}
{
  const merged = mergedProspect(), original = structuredClone(merged.state.tasks), f = fixture(merged.state.tasks, merged.state.company.actors);
  const count = f.run('  寄出試單報價  ');
  ok('另一項 pn 工作同標題時不改寫或新增', merged.ok && count === 0 && JSON.stringify(f.tasks) === JSON.stringify(original) && f.events.length === 0);
}
{
  const tasks = [
    { id: 'other', actorIds: ['p2'], owner: 'ai', status: 'planned', title: '核對新報價' },
    ...['done', 'cancelled'].map(status => ({ id: status, actorIds: ['p1'], owner: 'ai', status, title: '核對新報價' }))
  ], f = fixture(tasks, [{ id: 'p1', name: '工房乙' }, { id: 'p2', name: '另一對象' }]);
  const count = f.run('核對新報價');
  ok('其他對象及已結束工作的同標題不阻擋', count === 1 && f.tasks.length === 4 && JSON.stringify(f.tasks.slice(0, 3)) === JSON.stringify(tasks) && f.tasks[3].title === '核對新報價');
}
{
  const actors = [{ id: 'p1', name: '工房乙', kind: 'customer' }];
  const general = { id: 't-ai', prospectId: 'p1', owner: 'ai', status: 'planned', title: '整理既有訪談' };
  const pn = { id: 'pn-old', prospectId: 'p1', owner: 'ai', status: 'planned', title: '舊下一步' };
  const f = fixture([general, pn], actors);
  const count = f.run('核對新報價');
  const { pipelineOf } = await import(pathToFileURL(path.join(root, 'brain-lib.mjs')).href);
  const missing = path.join(path.resolve(process.argv[3]), '不存在');
  const read = tasks => pipelineOf({ ledger: missing, company: missing, brain: missing }, { state: { company: { actors }, tasks }, today: '2026-11-13' }).prospects[0];
  const preferred = read(f.tasks);
  ok('一般 AI 工作在前時名單讀回 Zero 改寫的下一步', count === 1 && f.tasks.length === 2 && JSON.stringify(f.tasks[0]) === JSON.stringify(general) && f.tasks[1].id === 'pn-old' && f.tasks[1].title === '核對新報價' && preferred.nextTaskId === 'pn-old' && preferred.next === '核對新報價');
  const fallback = read([general]);
  ok('沒有 pn 工作時名單沿用一般 AI 工作', fallback.nextTaskId === 't-ai' && fallback.next === '整理既有訪談');
  const human = { id: 't-human', prospectId: 'p1', owner: 'founder', status: 'planned', title: '創辦人跟進' };
  const priority = read([general, pn, human]);
  ok('有人手工作時名單仍優先顯示人手工作', priority.nextTaskId === 't-human' && priority.next === '創辦人跟進');
}
for (const r of results) console.log((r.pass ? 'PASS ' : 'FAIL ') + r.name);
const passed = results.filter(r => r.pass).length;
console.log(`${passed}/${results.length} passed`);
if (passed !== results.length) process.exitCode = 1;
