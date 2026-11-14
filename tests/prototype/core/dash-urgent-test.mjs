// 名單操作與確認單舊版行的回歸檢查。
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [PROTO, OUT] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
const root = path.resolve(PROTO);
const dash = await import(pathToFileURL(path.join(root, 'dash-lib.mjs')).href);
const ask = await import(pathToFileURL(path.join(root, 'ask-lib.mjs')).href);
const people = await import(pathToFileURL(path.join(root, 'people-ops.mjs')).href);
process.env.SOS_FACT_MERGE = '1';
const results = [];
const ok = (name, pass) => { results.push(!!pass); console.log((pass ? 'PASS ' : 'FAIL ') + name); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const withoutHistory = rows => rows.map(({ history, ...row }) => row);
const state = {
  company: { actors: [
    { id: 'ac-1', name: '陳小姐', kind: 'team', status: 'active', role: '營運', aliases: [], team: { type: 'fulltime', state: 'active', owns: ['m2'] } },
    { id: 'ac-2', name: '李先生', kind: 'customer', status: 'active', aliases: [] }
  ] },
  milestones: [{ id: 'm1' }, { id: 'm2' }],
  tasks: [{ id: 't1', owner: 'founder' }]
};
const operation = (op, target, value) => ({ op, target, value, at: '2026-11-13T10:00:00Z', id: 'fo-1' });
const milestoneOp = operation('actorTeam', 'ac-1', { team: { owns: ['m1'] } });
ok('成員負責里程碑儲存後生效', same(dash.applyFounderOps(state, [milestoneOp]).company.actors[0].team.owns, ['m1']));
for (const [name, op] of [
  ['改名', operation('actorRename', 'ac-1', { name: '陳經理' })],
  ['改類別', operation('actorKind', 'ac-2', { kind: 'partner' })],
  ['改狀態', operation('actorStatus', 'ac-2', { status: 'inactive' })],
  ['負責里程碑', milestoneOp],
  ['負責工作', operation('actorTeam', 'ac-1', { team: { owns: ['t1'] } })],
  ['清空負責範圍', operation('actorTeam', 'ac-1', { team: { owns: [] } })],
  ['改工作負責人', operation('taskOwner', 't1', { owner: 'ac-1' })]
]) {
  const trial = people.applyActorOp({ company: state.company, tasks: state.tasks, milestones: state.milestones }, op.op, { ...op.value, id: op.target, from: op.target });
  const applied = dash.applyFounderOps(state, [op]);
  ok('試套與正式套用一致：' + name, trial.ok && same(withoutHistory(trial.state.company.actors), withoutHistory(applied.company.actors)) && same(withoutHistory(trial.state.tasks), withoutHistory(applied.tasks)));
  if (op.op === 'actorRename' || op.op === 'taskOwner') {
    const rows = op.op === 'actorRename' ? applied.company.actors : applied.tasks;
    const row = rows.find(item => item.id === op.target);
    ok('正式套用保留操作歷史：' + name, (row?.history || []).some(entry => entry.source?.kind === 'op' && entry.source.id === op.id));
  }
}
const DIR = { asks: path.join(OUT, 'asks'), answers: path.join(OUT, 'answers'), ledger: path.join(OUT, 'ledger') };
for (const dir of Object.values(DIR)) fs.mkdirSync(dir, { recursive: true });
const pack = { id: 'pack1', title: '確認單', askedAt: '2026-11-13', questions: [
  { id: 'q1', closed: true }, { id: 'q2', closed: true, revisedBy: 'q9' }, { id: 'q3' }
] };
fs.writeFileSync(path.join(DIR.asks, 'pack1.json'), JSON.stringify(pack));
const closedIds = row => (row?.closed || []).map(q => q.id);
ok('推進板已收起清單排除舊版行', same(closedIds(dash.pendingContext(DIR).listed[0]), ['q1']));
ok('問題包已收起清單排除舊版行', same(closedIds(ask.listPacks(DIR)[0]), ['q1']));
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
if (results.some(x => !x)) process.exitCode = 1;
