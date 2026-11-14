// 統一過濾交給 Zero 的帳本及每週訪問題目；不啟動伺服器。
// 用法：node for-zero-test.mjs <原型資料夾> <新的暫存輸出資料夾>
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { assertTestOut } from '../lib/out-guard.mjs';

const [proto, out] = process.argv.slice(2), root = path.resolve(proto);
const target = assertTestOut(out);
if (fs.existsSync(target)) throw new Error('測試輸出資料夾必須是新名稱');
fs.mkdirSync(target, { recursive: true });
const { itemList } = await import(pathToFileURL(path.join(root, 'item-ops.mjs')).href);
const { addDays } = createRequire(import.meta.url)(path.join(root, 'schema.js'));
const source = fs.readFileSync(path.join(root, 'run.mjs'), 'utf8');
const part = (a, b) => { const start = source.indexOf(a), end = source.indexOf(b, start); if (start < 0 || end < 0) throw new Error('找不到測試片段'); return source.slice(start, end); };
const today = '2026-11-13';
let state = {
  milestones: [
    { id: 'm1', short: '正常站', order: 1, pathStatus: 'confirmed', state: 'active', targetDate: '2026-12-01', watchItems: [{ id: 'w1', label: '正常數字', value: 1 }] },
    { id: 'm2', short: '歸檔站', order: 2, pathStatus: 'confirmed', state: 'active', targetDate: '2026-10-01', archivedAt: '2026-11-01', archivedBy: 'founder', watchItems: [{ id: 'w2', label: '歸檔數字', value: 2 }] },
    { id: 'm3', short: '待處理站', order: 3, pathStatus: 'confirmed', state: 'active', pendingReview: true }
  ],
  tasks: [
    { id: 't1', title: '正常工作', owner: 'ai', status: 'planned', milestoneId: 'm1' },
    { id: 't2', title: '歸檔工作', owner: 'ai', status: 'planned', milestoneId: 'm2' },
    { id: 't3', title: '待處理工作', owner: 'ai', status: 'planned', milestoneId: 'm3' },
    { id: 'f2', title: '歸檔行動', owner: 'founder', status: 'planned', dueAt: today, milestoneId: 'm2' },
    { id: 'old', title: '舊完成', owner: 'ai', status: 'done', doneAt: '2026-10-29', milestoneId: 'm1' },
    { id: 'recent', title: '近完成', owner: 'founder', status: 'done', doneAt: '2026-10-31', dueAt: today, milestoneId: 'm1' }
  ],
  company: { nextExternalAction: { text: '歸檔動作', date: '2026-11-01', milestoneId: 'm2' }, assumptions: [
    { id: 'H1', text: '正常假設', grade: 'guess', milestoneIds: ['m1'] },
    { id: 'H2', text: '停用假設', grade: 'guess', status: 'dropped' }
  ] },
  interviews: { nextOn: today }, intake: { confirmedAt: today, answers: {} }
};
const ctx = { itemList, addDays, todayIso: () => today, loadState: () => state, saveState: s => { state = s; },
  activeMilestones: ms => ms.filter(m => !m.archivedAt && !m.pendingReview), ownerKind: x => x,
  listPacks: () => [], loadPack: () => null, openUnknowns: () => [], pipelineOf: () => ({ prospects: [] }),
  secondProblem: () => '不可開第二站', listMatches: () => [], brainSource: () => null, clockNow: () => new Date(today),
  DIR: {}, INPROG: ['active', 'waiting', 'blocked'], EV_RANK: () => 0, MAX_PER_PACK: 12,
  NAMES: { field: {}, EV_KEYS: ['guess', 'said', 'did'], evName: x => x, t: (k, v) => k + JSON.stringify(v) },
  U: { interviewSame: '不變', unknownLater: '稍後', interviewNone: '沒有' },
  businessType: () => ({}), openRhythm: () => false, nextActionDay: a => ({ day: a.date }),
  relatedInput: () => null, nameWords: () => [], clip: x => String(x || ''), dayText: x => x,
  recOpts: (values, rec) => values.map(text => ({ text, rec: text === rec })), contactDueOf: () => [],
  rhythmPack: (id, body) => ({ id, ...body }), placeTyped: packs => packs, log: () => {},
  factMergeOn: () => false, staleMisc: () => [], pushEvent: () => {}, workDayNow: () => today };
// 工作票 81：日常工作背景加入事項清單及資料截至，沿用共用產生函數。
Object.assign(ctx, await import(pathToFileURL(path.join(root, 'event-items.mjs')).href), { localIso: () => today + 'T10:00:00Z' });
vm.createContext(ctx);
const helperAt = source.indexOf('function forZeroIds(');
const helper = helperAt < 0 ? '' : part('function forZeroIds(', 'function rhythmLedger(');
vm.runInContext(helper + part('function rhythmLedger(', '// AI 建議每個對象') + part('function brainLedger()', '// 創辦人上次對呢一項') + part('function placeInterviewIfDue(', 'function handleInterviewAnswer(') + '\nthis.rhythmLedger=rhythmLedger; this.brainLedger=brainLedger; this.placeInterviewIfDue=placeInterviewIfDue;', ctx);
const results = [], ok = (name, pass) => results.push({ name, pass: !!pass });
const titles = rows => rows.map(x => x.title), ids = rows => rows.map(x => x.id);
const filtered = itemList(state, { today, forZero: true });
ok('共用過濾：舊完成排除、近完成保留', !ids(filtered).includes('old') && ids(filtered).includes('recent'));
const rhythm = ctx.rhythmLedger('rhythm'), brain = ctx.brainLedger(), questions = ctx.placeInterviewIfDue().questions;
ok('日常帳本排除歸檔及待處理工作', titles(rhythm.canDo).includes('正常工作') && !titles(rhythm.canDo).includes('歸檔工作') && !titles(rhythm.canDo).includes('待處理工作'));
ok('指定工作同樣過濾', ctx.rhythmLedger('rhythm', [state.tasks[1]]).canDo.length === 0 && ctx.rhythmLedger('rhythm', [state.tasks[0]]).canDo.length === 1);
ok('創辦人行動排除歸檔工作', !titles(rhythm.founderActions).includes('歸檔行動'));
ok('日常帳本過濾里程碑、對外動作和假設', ids(rhythm.milestones).includes('m1') && !ids(rhythm.milestones).includes('m2') && !ids(rhythm.milestones).includes('m3') && rhythm.nextExternalAction === null && !rhythm.assumptions.some(a => a.text === '停用假設'));
ok('生意體檢過濾里程碑、對外動作和假設', ids(brain.milestones).includes('m1') && !ids(brain.milestones).includes('m2') && !ids(brain.milestones).includes('m3') && brain.nextExternalAction === null && !ids(brain.assumptions).includes('H2'));
ok('每週訪問不問歸檔站、數字及下一個動作', !questions.some(q => q.overdue?.milestoneId === 'm2' || q.watch?.milestoneId === 'm2' || ['stale', 'next'].includes(q.id)) && questions.some(q => q.watch?.milestoneId === 'm1'));
ok('每週訪問不問停用假設', !ids(questions).includes('a-H2') && ids(questions).includes('a-H1'));
ok('舊完成工作不在可做清單', !titles(rhythm.canDo).includes('舊完成'));
// 以實際單件工作入口核對已停做和待處理工作不開 AI，正常工作仍可進入後續流程。
let aiCalls = 0, sandboxCalls = 0;
const workCtx = { itemList, forZeroIds: (s, day) => new Set(itemList(s, { today: day, forZero: true }).map(x => `${x.kind}:${x.id}`)),
  U: {}, ROLES: { cardById: () => null }, localIso: () => today, log() {},
  runAI: () => { aiCalls++; }, newSandbox: () => { sandboxCalls++; throw new Error('進入工作流程'); } };
vm.createContext(workCtx);
vm.runInContext(part('async function workItem(', 'async function dailyLoop(') + '\nthis.workItem=workItem;', workCtx);
const workArgs = task => [{ id: 'run' }, {}, state, { task }, 1, { workDay: today, type: 'rhythm' }];
const archivedSkip = await workCtx.workItem(...workArgs(state.tasks[1]));
const pendingSkip = await workCtx.workItem(...workArgs(state.tasks[2]));
let normalReached = false;
try { await workCtx.workItem(...workArgs(state.tasks[0])); } catch (e) { normalReached = e.message === '進入工作流程'; }
ok('停做及待處理工作跳過且不開 AI、不建立收據；正常工作可進入流程', archivedSkip.skipped && pendingSkip.skipped && archivedSkip.reason === 'nothingToDo' && pendingSkip.reason === 'nothingToDo' && aiCalls === 0 && sandboxCalls === 1 && normalReached);
delete state.milestones[1].archivedAt;
const restored = ctx.rhythmLedger('rhythm'), restoredBrain = ctx.brainLedger();
state.interviews.packFor = '';
const restoredQuestions = ctx.placeInterviewIfDue().questions;
ok('還原後工作、創辦人行動及對外動作回復', titles(restored.canDo).includes('歸檔工作') && titles(restored.founderActions).includes('歸檔行動') && restored.nextExternalAction?.text === '歸檔動作' && restoredBrain.nextExternalAction?.text === '歸檔動作');
ok('還原後訪問可問過期站、留意數字及對外動作', restoredQuestions.some(q => q.overdue?.milestoneId === 'm2') && restoredQuestions.some(q => q.watch?.milestoneId === 'm2') && restoredQuestions.some(q => q.id === 'stale'));
for (const r of results) console.log((r.pass ? 'PASS ' : 'FAIL ') + r.name);
const passed = results.filter(r => r.pass).length;
console.log(`${passed}/${results.length} passed`);
if (passed !== results.length) process.exitCode = 1;
