// 看板三類事項的出處測試，不啟動伺服器。
// 用法：node u06-sources-test.mjs <原型資料夾> <全新輸出資料夾>
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { assertTestOut } from '../lib/out-guard.mjs';

const [proto, out] = process.argv.slice(2);
if (!proto || !out) throw new Error('必須提供原型及全新的輸出資料夾');
const target = assertTestOut(out);
if (fs.existsSync(target)) throw new Error('測試輸出資料夾必須是新名稱');
fs.mkdirSync(target, { recursive: true });
const dash = await import(pathToFileURL(path.join(path.resolve(proto), 'dash-lib.mjs')).href);
const DIR = Object.fromEntries(['ledger', 'company', 'asks', 'answers', 'inbox', 'replies', 'work'].map(k => [k, path.join(target, k)]));
DIR.data = target;
for (const dir of Object.values(DIR)) fs.mkdirSync(dir, { recursive: true });

const at = '2026-11-13T10:00:00+00:00', basisDate = '2026-11-12';
const history = id => [{ source: { kind: 'input', id }, basisDate, at, how: 'update' }];
// 三類有出處的事項共用編號，驗證索引不會混淆類別。
const state = {
  milestones: [{ id: 'same', short: '有出處', state: 'active', pathStatus: 'confirmed', history: history('in-m') }, { id: 'm-empty', short: '沒有出處', archivedAt: '2026-11-10' }],
  company: { assumptions: [{ id: 'same', text: '有出處', history: history('in-a') }, { id: 'a-empty', text: '沒有出處', status: 'dropped' }] },
  tasks: [{ id: 'same', title: '有出處', status: 'planned', history: history('in-t') }, { id: 't-empty', title: '沒有出處', status: 'planned' }]
};
fs.writeFileSync(path.join(DIR.ledger, 'state.json'), JSON.stringify(state));
for (const pack of [
  { id: 'main-pack', title: '待決', questions: [{ id: 'q1', ask: '確認', effect: 'now' }] },
  { id: 'brain-pack', title: '生意大腦', debate: { kind: 'response' }, questions: [{ id: 'q2', ask: '確認', effect: 'now' }] }
]) fs.writeFileSync(path.join(DIR.asks, pack.id + '.json'), JSON.stringify(pack));
const view = dash.dashboardState(DIR, { now: new Date('2026-11-13T12:00:00Z') });
const results = [];
const ok = (name, pass) => { results.push(!!pass); console.log((pass ? 'PASS ' : 'FAIL ') + name); };
for (const [name, rows, emptyId, sourceId] of [
  ['里程碑', view.milestones, 'm-empty', 'in-m'],
  ['假設', view.assumptions.list, 'a-empty', 'in-a'],
  ['工作', view.tasks, 't-empty', 'in-t']
]) {
  const sourced = rows.find(row => row.id === 'same'), empty = rows.find(row => row.id === emptyId);
  ok(name + ' 每項都有出處陣列', rows.length === 2 && rows.every(row => Array.isArray(row.sources)));
  ok(name + ' 保留完整出處', JSON.stringify(sourced?.sources) === JSON.stringify([{ kind: 'input', id: sourceId, basisDate, at, how: 'update' }]));
  ok(name + ' 沒有出處時為空陣列', Array.isArray(empty?.sources) && empty.sources.length === 0);
}
ok('共用事項清單後待決數字仍與原有計算一致', view.metrics.pending === 1 && view.metrics.pending === dash.pendingSummary(DIR, new Date('2026-11-13T12:00:00Z')).pendingCount);
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
if (results.some(pass => !pass)) process.exitCode = 1;
