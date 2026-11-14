// 新舊帳本編號的顯示轉換；不啟動伺服器。
// 用法：node plain-id-test.mjs <原型資料夾> <新的暫存輸出資料夾>
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { pathToFileURL } from 'node:url';
import { assertTestOut } from '../lib/out-guard.mjs';

const [proto, out] = process.argv.slice(2), root = path.resolve(proto);
const target = assertTestOut(out);
if (fs.existsSync(target)) throw new Error('測試輸出資料夾必須是新名稱');
fs.mkdirSync(target, { recursive: true });
const P = await import(pathToFileURL(path.join(root, 'plain-lib.mjs')).href);
const sample26 = { nextTaskId: 'pn-ac-20261113-131413-4abb-20261113-131440', prospectId: 'ac-20261113-131413-4abb', aboutActorIds: ['ac-20261113-131413-4abb'], title: '聯絡 ac-20261113-131413-4abb' };
const decoded26 = P.deCodeJSON(sample26, { actors: { 'ac-20261113-131413-4abb': '工房丙' } });
const ids = { a: 'as-20261113-101530-a1b2', m: 'ms-20261113-101530-c3d4', c: 'ac-20261113-101530-e5f6' };
const ctx = { assumptions: { [ids.a]: '上班族願意付月費', H1: '舊假設' }, milestones: { [ids.m]: '首張訂單', m1: '舊里程碑' }, actors: { [ids.c]: '陳先生' } };
const results = [], ok = (name, pass) => results.push({ name, pass: !!pass });
ok('編號欄位保持原值及標題換成名稱', decoded26.nextTaskId === sample26.nextTaskId && decoded26.prospectId === sample26.prospectId && JSON.stringify(decoded26.aboutActorIds) === JSON.stringify(sample26.aboutActorIds) && decoded26.title === '聯絡 工房丙');
ok('掃描不把編號欄位列為代碼', P.scanJSON({ nextTaskId: sample26.nextTaskId, prospectId: sample26.prospectId, aboutActorIds: sample26.aboutActorIds }).every(hit => hit.kind !== 'code'));
ok('改寫時還原被改過的下一步工作編號', P.mergeRewriteJSON(sample26, { ...sample26, nextTaskId: 'changed' }).value.nextTaskId === sample26.nextTaskId);
const decoded = P.deCode(`${ids.a}；${ids.m}；${ids.c}`, ctx);
ok('新式編號按類別換成內容', decoded === '假設「上班族願意付月費」；里程碑「首張訂單」；陳先生');
for (const id of [...Object.values(ids), 'H1']) {
  const d = P.deCodeInfo(id, {});
  ok('查不到的編號保留並標記：' + id, d.text === id + ' ' + P.MARK && d.marked === 1 && P.scanText(id).some(x => x.kind === 'code'));
}
ok('舊式編號仍換成內容', P.deCode('H1；m1', ctx) === '假設「舊假設」；里程碑「舊里程碑」');
const source = fs.readFileSync(path.join(root, 'run.mjs'), 'utf8');
const start = source.indexOf('function plainCtx('), end = source.indexOf('\nfunction plainTask(', start);
if (start < 0 || end < 0) throw new Error('找不到 plainCtx');
const state = { company: { assumptions: [{ id: ids.a, text: '帳本假設' }, { id: 'H1', text: '帳本舊假設' }], actors: [{ id: ids.c, name: '陳先生', mergedInto: 'other' }] }, milestones: [{ id: ids.m, short: '首張訂單' }] };
const sandbox = { loadState: () => state, folderAssumptions: () => ({ H1: '資料夾假設' }) };
vm.createContext(sandbox);
vm.runInContext(source.slice(start, end) + '\nthis.result = plainCtx({}, "folder");', sandbox);
ok('plainCtx 讀取帳本假設及保留資料夾優先', sandbox.result.assumptions[ids.a] === '帳本假設' && sandbox.result.assumptions.H1 === '資料夾假設');
ok('plainCtx 包括已合併對象及里程碑', sandbox.result.actors?.[ids.c] === '陳先生' && sandbox.result.milestones[ids.m] === '首張訂單');
const mapOk = c => c.assumptions[ids.a] === '帳本假設' && c.actors[ids.c] === '陳先生' && c.milestones[ids.m] === '首張訂單';
const evalLine = (line, name, extra = {}) => {
  const box = { ...sandbox, state, DIR: { ledger: 'ledger' }, path, readJSON: () => state, src: { kind: 'folder', dir: 'folder' }, ...extra };
  vm.createContext(box); vm.runInContext(line + '\nthis.value = ' + name + ';', box); return box.value;
};
const rctxLine = source.split('\n').find(s => s.includes('const st0 = loadState(), rctx ='));
ok('一般工作 rctx 包括帳本對照', mapOk(evalLine(rctxLine, 'rctx')));
const plainOfLine = source.split('\n').find(s => s.startsWith('const plainOf ='));
const plainOf = evalLine(plainOfLine, 'plainOf', { deCodeInfo: P.deCodeInfo });
const offered = plainOf(`${ids.a}；${ids.m}；${ids.c}`);
ok('待決定文字 plainOf 換成帳本內容', offered.includes('假設「帳本假設」；里程碑「首張訂單」；陳先生') && Object.values(ids).every(id => !offered.includes(id)));
const brainSource = fs.readFileSync(path.join(root, 'brain-lib.mjs'), 'utf8');
for (const name of ['actx', 'dctx']) {
  const line = brainSource.split('\n').find(s => s.includes('const ' + name + ' ='));
  const c = evalLine(line, name);
  ok('生意大腦 ' + name + ' 包括帳本及資料夾優先', mapOk(c) && c.assumptions.H1 === '資料夾假設');
}
const debateSource = fs.readFileSync(path.join(root, 'debate-lib.mjs'), 'utf8');
const ctxStart = debateSource.indexOf('  const ctx = { claims:'), ctxEnd = debateSource.indexOf('\n  if (prev', ctxStart);
if (ctxStart < 0 || ctxEnd < 0) throw new Error('找不到辯論對照表');
const v = { rows: [], strategies: [], synthesis: null, strengthen: null };
const dc = evalLine(debateSource.slice(ctxStart, ctxEnd), 'ctx', { v });
ok('辯論對照包括帳本及資料夾優先', mapOk(dc) && dc.assumptions.H1 === '資料夾假設');
const D = await import(pathToFileURL(path.join(root, 'debate-lib.mjs')).href);
const demo = D.loadMatch({ data: target }, { kind: 'demo', dir: path.join(root, 'fixtures', 'demo-shop', 'brain') }, 'D1');
ok('示範沒有帳本路徑時仍可讀取辯論', !!demo && !!demo.rows.length);
for (const r of results) console.log((r.pass ? '通過 ' : '失敗 ') + r.name);
console.log(`${results.filter(r => r.pass).length}/${results.length} passed`);
if (results.some(r => !r.pass)) process.exitCode = 1;
