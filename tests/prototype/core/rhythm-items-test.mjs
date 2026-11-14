// 日常工作背景端對端測試；超過上限另以 vm 執行原函數。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { oldInstall } from '../fixtures/old-install.mjs';
import { assertTestOut } from '../lib/out-guard.mjs';
import { certifyDirect } from '../lib/testkit.mjs';

const [protoArg, outArg, portArg, adapterArg] = process.argv.slice(2);
assert.ok(protoArg && outArg && portArg && adapterArg, '需要原型、輸出、埠及假 AI 設定檔');
const proto = path.resolve(protoArg), out = path.resolve(outArg), adapter = path.resolve(adapterArg);
assert.ok(Number.isInteger(Number(portArg)), '埠須為整數');
assert.ok(!fs.existsSync(out), '輸出資料夾已存在');
assertTestOut(out);
fs.mkdirSync(out, { recursive: true });
const data = path.join(out, 'data');
oldInstall(data, proto);
await certifyDirect(data, proto, adapter);
const childEnv = { ...process.env, SOS_DATA: data, SOS_ADAPTER: adapter, SOS_SHEETS: '1', SOS_FACT_MERGE: '1', SOS_NO_OPEN: '1', CZ_NO_WELCOME: '1', SOS_CODEX_AUTH: path.join(out, 'no-auth.json') };
function run() {
  const result = spawnSync(process.execPath, [path.join(proto, 'run.mjs'), '--type', 'rhythm', '--trigger', 'manual'], { cwd: proto, env: childEnv, encoding: 'utf8', timeout: 120000, windowsHide: true });
  assert.equal(result.status, 0, result.error?.message || result.stderr || '日常工作失敗');
}
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
run();
const stateFile = path.join(data, 'ledger', 'state.json');
const state = read(stateFile);
state.company.actors = [{ id: 'ac-test', name: '測試對象', kind: 'customer', status: 'active', aliases: [] }];
assert.ok(state.company.assumptions.some(item => item.status !== 'dropped'), '測試帳本缺假設');
state.company.nextExternalAction = { text: '測試下一步', milestoneId: 'ops' };
state.company.rhythm = { ...state.company.rhythm, pace: 'fast' };
state.tasks = [
  { id: 'todo-late', title: '較遲待辦', owner: 'ai', status: 'todo', column: 'todo', milestoneId: 'ops', dueAt: '2099-12-31' },
  { id: 'todo-early', title: '較早待辦', owner: 'ai', status: 'todo', column: 'todo', milestoneId: 'ops', dueAt: '2099-01-01' }
];
state.updatedAt = new Date(Date.now() - 1000).toISOString();
fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));
const before = new Set(fs.readdirSync(path.join(data, 'sandbox')));
run();
const created = fs.readdirSync(path.join(data, 'sandbox')).filter(name => !before.has(name));
const dir = created.map(name => path.join(data, 'sandbox', name)).find(folder => {
  const job = path.join(folder, 'job.json');
  return fs.existsSync(job) && read(job).type === 'rhythm' && fs.existsSync(path.join(folder, 'ledger.json'));
});
assert.ok(dir, '找不到日常工作沙盒');
const ledger = read(path.join(dir, 'ledger.json'));
assert.ok(Array.isArray(ledger.items), '缺事項清單');
const { itemList } = await import(pathToFileURL(path.join(proto, 'item-ops.mjs')).href);
const today = ledger.today;
const reference = itemList(state, { today, forZero: true });
for (const id of ['ac-test', 'next-action', 'todo-early', 'todo-late']) assert.ok(ledger.items.some(item => item.id === id), '缺事項 ' + id);
assert.ok(ledger.items.some(item => item.kind === 'assumption'), '缺假設');
for (const item of reference.filter(item => item.kind === 'todo')) assert.ok(ledger.items.some(row => row.id === item.id), '缺待辦 ' + item.id);
assert.ok(reference.some(item => item.kind === 'milestone'), '測試帳本缺里程碑');
for (const item of reference.filter(item => item.kind === 'milestone' && !['done', 'cancelled'].includes(item.status))) assert.ok(ledger.items.some(row => row.id === item.id), '缺里程碑 ' + item.id);
assert.ok(Date.parse(ledger.asOf?.generatedAt) >= Date.parse(state.updatedAt), '資料截至無效或早於帳本');
assert.ok(ledger.items.findIndex(x => x.id === 'todo-early') < ledger.items.findIndex(x => x.id === 'todo-late'), '待辦未按期限排序');
assert.equal(ledger.itemsOmitted, undefined);
console.log('PASS 日常工作沙盒包含必要事項及資料截至');

// 以真正的事項轉換和原函數，驗證截短、排序及截短前的資料截至。
const { zeroList, zeroAsOf } = await import(pathToFileURL(path.join(proto, 'event-items.mjs')).href);
const inactive = structuredClone(state);
inactive.company.actors.push({ id: 'ac-inactive', name: '停用對象', kind: 'customer', status: 'inactive' });
assert.ok(itemList(inactive, { today }).some(item => item.id === 'ac-inactive'), '完整事項應包含停用對象');
assert.ok(!zeroList(inactive, { today }).some(item => item.id === 'ac-inactive'), '需確認 Zero 清單對停用對象的現有篩選');
console.log('限制：現有 zeroList 排除未合併但停用的對象，與 W1.3 的完整對象條件不一致');
const source = fs.readFileSync(path.join(proto, 'run.mjs'), 'utf8');
const start = source.indexOf('function rhythmLedger(type, only = null) {');
const end = source.indexOf('\n// AI 建議每個對象', start);
assert.ok(start >= 0 && end > start, '找不到日常工作背景函數');
const large = structuredClone(state);
large.tasks = Array.from({ length: 160 }, (_, i) => ({ id: `todo-${i}`, title: `待辦 ${i}`, owner: 'ai', status: 'todo', column: 'todo', milestoneId: 'ops', dueAt: `2099-01-${String(28 - i % 28).padStart(2, '0')}`, history: i === 0 ? [{ how: 'add', basisDate: '2098-12-31', basisAssumed: false }] : [] }));
const context = { loadState: () => large, todayIso: () => today, zeroList, zeroAsOf, localIso: () => new Date().toISOString(), forZeroIds: (s, day) => new Set(itemList(s, { today: day, forZero: true }).map(x => `${x.kind}:${x.id}`)), ownerKind: () => 'ai', listPacks: () => [], DIR: {}, loadPack: () => ({}), secondProblem: () => true, NAMES: { field: {}, evName: x => x }, activeMilestones: x => x, openUnknowns: () => [], pipelineOf: () => ({ prospects: [] }) };
const result = vm.runInNewContext(source.slice(start, end) + '\nrhythmLedger("rhythm")', context);
const all = zeroList(large, { today });
assert.equal(result.items.length, 150);
assert.equal(result.itemsOmitted, all.length - 150);
for (const id of ['ac-test', 'next-action', ...large.company.assumptions.filter(item => item.status !== 'dropped').map(item => item.id)]) assert.ok(result.items.some(item => item.id === id), '截短後缺必要事項 ' + id);
const missing = all.filter(item => item.kind === 'todo' && !result.items.some(row => row.id === item.id));
assert.equal(result.itemsOmitted, missing.length);
assert.ok(missing.some(item => item.id === 'todo-0'), '最新日期事項須在截短部分，以核對資料截至');
assert.equal(result.asOf.basisDate, '2098-12-31');
assert.equal(result.asOf.basisDate, zeroAsOf(all, { now: result.asOf.generatedAt }).basisDate);
const dates = result.items.filter(item => item.kind === 'todo').map(item => item.value);
assert.deepEqual(dates, [...dates].sort());
console.log('PASS 超過 150 項：優先事項、待辦期限、截短數及全部事項資料截至');
const mixed = structuredClone(large);
mixed.misc = [{ id: 'misc-test', text: '其他事項', status: 'open' }];
context.loadState = () => mixed;
const mixedResult = vm.runInNewContext(source.slice(start, end) + '\nrhythmLedger("rhythm")', context);
const mixedTodos = zeroList(mixed, { today }).filter(item => item.kind === 'todo' && !mixedResult.items.some(row => row.id === item.id));
assert.ok(mixedTodos.length > 0 && mixedResult.itemsOmitted === mixedTodos.length + 1, '需確認截短其他事項時的計數差異');
console.log('限制：同時截短待辦和其他事項時，總截短數與 W1.3 所比對的待辦截短數不同');
// 工作票 81b：必要事項可超過 150 項，其餘事項才受餘額限制。
for (const [actorCount, assumptionCount, todoCount] of [[80, 70, 12], [8, 0, 200]]) {
  const sample = structuredClone(state);
  sample.company.actors = Array.from({ length: actorCount }, (_, i) => ({ id: `required-actor-${i}`, name: `對象 ${i}`, kind: 'customer', status: 'active' }));
  sample.company.assumptions = Array.from({ length: assumptionCount }, (_, i) => ({ id: `required-assumption-${i}`, text: `假設 ${i}`, status: 'open', grade: 'guess' }));
  sample.company.nextExternalAction = { text: '下一個對外動作', milestoneId: 'ops' };
  sample.milestones = [{ id: 'ops', short: '測試站', state: 'active' }];
  sample.tasks = Array.from({ length: todoCount }, (_, i) => ({ id: `extra-todo-${i}`, title: `待辦 ${i}`, owner: 'ai', status: 'todo', column: 'todo', milestoneId: 'ops', dueAt: `2099-01-${String(1 + i % 28).padStart(2, '0')}` }));
  sample.misc = [];
  const sampleAll = zeroList(sample, { today });
  const required = sampleAll.filter(item => !Object.hasOwn(item, 'basisDate') || ['milestone', 'assumption', 'nextAction'].includes(item.kind));
  assert.equal(required.length, actorCount + assumptionCount + 2, '測試資料的必要事項數不正確');
  assert.equal(sampleAll.length, required.length + todoCount, '測試資料的待辦數不正確');
  context.loadState = () => sample;
  const actual = vm.runInNewContext(source.slice(start, end) + '\nrhythmLedger("rhythm")', context);
  for (const item of required) assert.ok(actual.items.some(row => row.id === item.id), '截短後缺必要事項 ' + item.id);
  assert.equal(actual.items.length, Math.max(150, required.length));
  assert.equal(actual.itemsOmitted, sampleAll.length - actual.items.length);
  if (required.length > 150) assert.equal(actual.items.filter(item => item.kind === 'todo').length, 0);
  console.log(`PASS ${required.length} 項必要事項及 ${todoCount} 項待辦：必要事項齊全，截短數正確`);
}
console.log('4/4 passed');
