// 頁面操作及防空轉的接線檢查；以虛擬環境執行外殼原文，不啟動伺服器。
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { assertTestOut } from '../lib/out-guard.mjs';

const [proto, out] = process.argv.slice(2), root = path.resolve(proto);
const target = assertTestOut(out);
if (fs.existsSync(target)) throw new Error('測試輸出資料夾必須是新名稱');
fs.mkdirSync(target, { recursive: true });
const source = fs.readFileSync(path.join(root, 'run.mjs'), 'utf8');
const part = (a, b) => { const start = source.indexOf(a), end = source.indexOf(b, start); if (start < 0 || end < 0) throw new Error('找不到測試片段'); return source.slice(start, end); };
const requireFromRun = createRequire(pathToFileURL(path.join(root, 'run.mjs')));
const PACE = await import(pathToFileURL(path.join(root, 'pace-lib.mjs')).href);
const results = [], ok = (name, pass) => results.push({ name, pass: !!pass });
let serial = 0;
function fixture(initial = {}) {
  const dir = path.join(target, 'case-' + ++serial); fs.mkdirSync(dir);
  const f = { state: { health: {}, events: [], ...initial }, now: '2026-11-13T10:00:00+00:00', logs: [], packs: [], moneyOK: true, canvasOK: true, failSave: false };
  const ctx = { fs, path, PACE, createRequire, moduleUrl: pathToFileURL(path.join(root, 'run.mjs')).href,
    readListStrict: file => JSON.parse(fs.readFileSync(file, 'utf8')),
    loadState: () => structuredClone(f.state), saveState: s => { if (f.failSave) throw new Error('測試寫入失敗'); f.state = structuredClone(s); },
    mergeMoneyOps: () => ({ ok: f.moneyOK }), mergeCanvasOps: () => ({ ok: f.canvasOK, skipped: [] }),
    applyFounderOps: (s) => s, applyShellOps: (s) => s, founderEventTitle: op => op.op,
    NAMES: { ui: { founderNewerNext: '較新的操作' } }, U: { skip_autoStopped: '自動停工', skip_pausedByFounder: '暫停', autoStopTitle: '自動停工：要繼續嗎？' },
    localIso: () => f.now, log: text => f.logs.push(text), pushEvent: (s, event) => s.events.push(event),
    placeStopPack: kind => f.packs.push(kind) };
  vm.createContext(ctx);
  const health = part('const HEALTH0 =', 'function recordRun(');
  const note = part('function noteFounderInput(', '// 創辦人輸入解除當日卡住');
  const count = part('function countStreak(', 'function placeStopPack(');
  const merge = part('export function mergeFounderOpsBatch(', 'function mergeFounderOps()').replace('export function', 'function').replaceAll('import.meta.url', 'moduleUrl');
  vm.runInContext('let ADVANCED = false;\n' + health + note + count + merge + '\nthis.count = countStreak; this.note = noteFounderInput; this.merge = mergeFounderOpsBatch;', ctx);
  f.count = input => ctx.count(input);
  f.note = () => ctx.note();
  f.merge = ops => { const file = path.join(dir, 'batch-' + ++serial + '.json'); fs.writeFileSync(file, JSON.stringify(ops)); return { result: ctx.merge(file), exists: fs.existsSync(file) }; };
  return f;
}
const page = fixture(); page.count(false);
ok('第一次沒有輸入，計數為一', page.state.health.noProgressStreak === 1);
page.now = '2026-11-13T10:01:00+00:00'; page.merge([{ id: 'p1', op: 'setTaskDue' }]);
ok('改事項合併後計數歸零', page.state.health.noProgressStreak === 0 && !!page.state.health.lastInputAt);
page.now = '2026-11-13T10:02:00+00:00'; page.count(false);
ok('同次工作結束仍計作有輸入', page.state.health.noProgressStreak === 0 && !page.state.health.autoStopped);
page.now = '2026-11-13T10:03:00+00:00'; page.count(false);
ok('輸入只計入一次，下一次沒有輸入計數為一', page.state.health.noProgressStreak === 1 && !page.state.health.autoStopped);
const direct = fixture(); direct.count(false); direct.now = '2026-11-13T10:01:00+00:00'; direct.note(); direct.now = '2026-11-13T10:02:00+00:00'; direct.count(true);
ok('改動前後均直接核對：收到輸入後同次工作不加一', direct.state.health.noProgressStreak === 0);
const reply = fixture({ health: { autoStopped: true, noProgressStreak: 2, lastValidatedAt: '2026-11-12T10:00:00+00:00' } });
reply.note(); reply.count(false);
ok('不用 AI 的回覆後首次沒有輸入計一次', reply.state.health.noProgressStreak === 1 && !reply.state.health.autoStopped && !reply.state.health.pageInputAt);
reply.now = '2026-11-14T10:00:00+00:00'; reply.count(false);
ok('不用 AI 的回覆後第二次沒有輸入即停工', reply.state.health.noProgressStreak === 2 && reply.state.health.autoStopped && reply.packs.length === 1);
const sameSecond = fixture(); sameSecond.count(false); sameSecond.merge([{ id: 'same-second', op: 'setTaskDue' }]); sameSecond.count(false);
ok('同一秒內先驗證再收輸入，同次工作不加一', sameSecond.state.health.noProgressStreak === 0);
sameSecond.now = '2026-11-13T10:00:01+00:00'; sameSecond.count(false);
sameSecond.now = '2026-11-13T10:00:02+00:00'; sameSecond.count(false);
ok('驗證時間較輸入新後，下一次沒有輸入計數為一', sameSecond.state.health.noProgressStreak === 1);
const beforeRestart = fixture(); beforeRestart.count(false); beforeRestart.merge([{ id: 'restart', op: 'setTaskDue' }]);
const afterRestart = fixture(structuredClone(beforeRestart.state)); afterRestart.count(false);
ok('同一秒收到輸入後重開程序仍不加一', afterRestart.state.health.noProgressStreak === 0);
const validationFirst = fixture(); validationFirst.count(false); validationFirst.merge([{ id: 'validation-first', op: 'setTaskDue' }]);
const inputFirst = fixture(); inputFirst.merge([{ id: 'input-first', op: 'setTaskDue' }]); inputFirst.count(false);
const orderResults = [validationFirst, inputFirst].map(f => { const restarted = fixture(structuredClone(f.state)); restarted.count(false); return restarted.state.health.noProgressStreak; });
ok('同秒先驗證或先操作，重開後均不加一', orderResults.every(n => n === 0));
const oldInput = fixture({ health: { lastInputAt: '2026-11-12T10:00:00+00:00', lastValidatedAt: '2026-11-13T09:00:00+00:00' } });
oldInput.count(false); oldInput.now = '2026-11-13T10:01:00+00:00'; oldInput.count(false);
ok('舊輸入後兩次沒有新輸入的工作仍會停工', oldInput.state.health.noProgressStreak === 2 && oldInput.state.health.autoStopped && oldInput.packs.length === 1);
for (const op of ['snooze', 'setRhythm']) {
  const f = fixture(); f.count(false); f.now = '2026-11-13T10:01:00+00:00'; f.merge([{ id: op, op }]); f.now = '2026-11-13T10:02:00+00:00'; f.count(false);
  ok(op + ' 不算輸入，第二次自動停工', f.state.health.noProgressStreak === 2 && f.state.health.autoStopped && f.packs.length === 1);
}
for (const op of ['moneyAdd', 'actorRename']) {
  const f = fixture({ health: { noProgressStreak: 1 } }); f.merge([{ id: op, op }]);
  ok(op + ' 算輸入', f.state.health.noProgressStreak === 0 && !!f.state.health.lastInputAt);
}
const restoreInput = fixture({ health: { noProgressStreak: 1 } }); restoreInput.merge([{ id: 'restore-input', op: 'restore', target: 't', value: { of: 'taskCancel', opId: 'old' } }]);
ok('還原計入頁面輸入且已登記', !!restoreInput.state.health.pageInputAt && !restoreInput.logs.some(s => s.includes('未在登記表中：restore')));
const stopped = fixture({ health: { autoStopped: true, autoStopReason: '自動停工', noProgressStreak: 2, pausedByFounder: true } }); stopped.merge([{ id: 'resume', op: 'setTaskDue' }]);
ok('改事項解除自動停工並記錄恢復事件，持續暫停不變', !stopped.state.health.autoStopped && stopped.state.health.pausedByFounder && stopped.state.events.some(e => e.title === 'Zero 已恢復工作：收到你的輸入'));
const demo = fixture({ demo: true, health: { noProgressStreak: 1 } }); const dr = demo.merge([{ id: 'demo', op: 'setTaskDue' }]);
ok('示範帳本不合併、不算輸入並保留批次', !dr.result && dr.exists && demo.state.health.noProgressStreak === 1 && !demo.state.health.lastInputAt);
const unknown = fixture({ health: { noProgressStreak: 1 } }); unknown.merge([{ id: 'unknown', op: 'unknownOperation' }]);
ok('未登記操作不算輸入並記錄', unknown.state.health.noProgressStreak === 1 && !unknown.state.health.lastInputAt && unknown.logs.some(s => s.includes('unknownOperation')));
const replay = fixture({ health: { noProgressStreak: 1 }, founderOpsDone: ['done'] }); replay.merge([{ id: 'done', op: 'setTaskDue' }]);
ok('已合併操作重播不算新輸入', replay.state.health.noProgressStreak === 1 && !replay.state.health.lastInputAt);
const failed = fixture({ health: { noProgressStreak: 1 } }); failed.moneyOK = false; const fr = failed.merge([{ id: 'f', op: 'moneyAdd' }]);
ok('合併失敗不算輸入並保留批次', !fr.result && fr.exists && failed.state.health.noProgressStreak === 1 && !failed.state.health.lastInputAt);
for (const r of results) console.log((r.pass ? 'PASS ' : 'FAIL ') + r.name);
const passed = results.filter(r => r.pass).length; console.log(`${passed}/${results.length} passed`);
if (passed !== results.length) process.exitCode = 1;
