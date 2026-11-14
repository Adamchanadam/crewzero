// 帳本同步的配對、保留及重新登記契約。
import fs from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import path from 'node:path';
import vm from 'node:vm';
import { pathToFileURL } from 'node:url';
import { freshTestOut } from '../lib/out-guard.mjs';
const [PROTO, OUT] = process.argv.slice(2);
freshTestOut(OUT);
const load = name => import(pathToFileURL(path.resolve(PROTO, name)).href);
const { matchAssumptions, keepUnmatchedMilestones, activeMilestones, milestoneHasProgress, assumptionHasProgress, milestoneProgress, assumptionProgress, planMerge, cleanMergeAnswers, renamePageMilestones, renameIn, transferMilestone, rehangNextAction } = await load('sync-ops.mjs');
const { deriveActors } = await load('brain-lib.mjs');
const { norm: pnorm } = await load('people-ops.mjs');
const { registerInput } = await load('ledger-ops.mjs');
const { itemList, applyChange } = await load('item-ops.mjs');
const { validDay } = await load('company-page-check.mjs');
const results = [];
const ok = (name, pass) => results.push({ name, pass: !!pass });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const keep = ['grade', 'status', 'sourceId', 'changedAt', 'id', 'history', 'createdAt', 'changedAtAssumed'];
let seq = 0;
const makeId = p => `${p}-test-${++seq}`;
const match = (old, page, samePage = true, pageId = 'P2') => matchAssumptions(old, page, { samePage, makeId, keep, now: '2026-11-13T10:00:00Z', pageId });
const old = [{ id: 'old1', pageRef: '', text: '甲', grade: 'guess' }, { id: 'old2', pageRef: '', text: '乙', grade: 'guess' }];
let r = match(old, [{ id: 'H1', pageRef: '', text: '乙' }, { id: 'H2', pageRef: '', text: '丙' }]);
ok('空頁面參照依文字配對，未配者發新號', r.ok && r.assumptions[0].id === 'old2' && r.assumptions[1].id.startsWith('as-') && r.assumptions[2].id === 'old1' && r.assumptions[2].status === 'dropped');
r = match([{ id: 'old1', text: 'Ａ b', pageRef: '' }], [{ id: 'H1', text: 'a b', pageRef: '' }, { id: 'H2', text: 'ab', pageRef: '' }]);
ok('相同文字正規化及一對一', r.ok && r.assumptions[0].id === 'old1' && r.assumptions[1].id.startsWith('as-') && new Set(r.assumptions.map(a => a.id)).size === 2);
const evidence = { id: 'e', pageRef: 'a', text: '舊文字', grade: 'did', history: [{ at: 't' }] }, guess = { id: 'g', pageRef: 'b', text: '舊猜測', grade: 'guess', history: [] };
const pages = [{ id: 'H1', pageRef: 'a', text: '新文字' }];
r = match([evidence, guess], pages, false);
ok('換頁改文字保留有證據舊假設，沒有證據的停用', r.ok && r.assumptions[0].id.startsWith('as-') && same(r.assumptions[1], evidence) && r.assumptions[2].status === 'dropped');
const twice = match(r.assumptions, pages, false);
const thrice = match(twice.assumptions, pages, false);
ok('補上缺少的概覽依據後重做結果相同', twice.ok && twice.assumptions[0].history?.at(-1)?.source?.id === 'P2' && thrice.ok && isDeepStrictEqual(thrice.assumptions, twice.assumptions));
r = match([evidence], [{ id: 'H1', pageRef: 'a', text: '改字' }]);
ok('同頁依頁面參照配對', r.ok && r.assumptions[0].id === 'e');
r = match([{ id: 'dup', pageRef: 'a', text: '甲' }, { id: 'dup', pageRef: 'b', text: '乙' }], [{ id: 'H1', pageRef: 'a', text: '甲' }]);
ok('重複編號拒絕', !r.ok && r.error === 'duplicateId' && same(r.ids, ['dup']));
const full = { id: 'keep', pageRef: 'a', text: '文字', grade: 'did', status: 'open', sourceId: 'src', changedAt: 't', history: [{ at: 't' }], createdAt: 'created', changedAtAssumed: true, cheapestTest: '測試', cheapestTestBy: 'checkup', cheapestTestAt: 't', cheapestTestPartial: true };
r = match([full], [{ id: 'H1', pageRef: 'a', text: '文字', cheapestTest: '' }]);
ok('全部保留欄及體檢測試保留', r.ok && [...keep.filter(k => k !== 'history'), 'cheapestTest', 'cheapestTestBy', 'cheapestTestAt', 'cheapestTestPartial'].every(k => same(r.assumptions[0][k], full[k])) && same(r.assumptions[0].history[0], full.history[0]) && r.assumptions[0].history.at(-1)?.source?.id === 'P2');
r = match([full], [{ id: 'H1', pageRef: 'a', text: '文字', cheapestTest: '新測試' }]);
ok('概覽有新測試時優先採用', r.ok && r.assumptions[0].cheapestTest === '新測試' && !('cheapestTestBy' in r.assumptions[0]));
// 概覽來源不代表進度；舊依據須由最新概覽歷史更新。
const datedOld = { id: 'dated', text: '舊假設', grade: 'guess', history: [{ at: '2026-11-01', by: 'founder', how: 'update', field: 'text', from: '更舊', to: '舊假設', basisDate: '2026-11-01', basisAssumed: false, source: { kind: 'overview', id: 'P1' } }] };
const datedMatch = matchAssumptions([datedOld], [{ text: '舊假設' }], { samePage: false, makeId, keep, now: '2026-11-10T09:00:00Z', pageId: 'P2' }).assumptions[0];
const datedItem = itemList({ company: { assumptions: [datedMatch] } }, { today: '2026-11-13' }).find(x => x.id === 'dated');
ok('舊假設讀回確認日及保留來源歷史', datedItem?.basisDate === '2026-11-10' && datedItem.basisAssumed === false && datedMatch.history[0].source.id === 'P1' && datedMatch.history.at(-1).source.id === 'P2');
ok('概覽歷史不算進度，未配對時仍停用', !assumptionHasProgress(datedMatch) && match([datedMatch], [], false, 'P3').assumptions[0].status === 'dropped');
ok('其他來源歷史仍算進度', assumptionHasProgress({ grade: 'guess', history: [{ source: { kind: 'input', id: 'I1' } }] }));
const newerFounder = { ...datedOld, history: [...datedOld.history, { at: '2026-11-13T10:00:00Z', by: 'founder', how: 'update', field: 'grade', from: 'guess', to: 'said', basisDate: '2026-11-13', basisAssumed: false, source: { kind: 'op', id: 'f02' } }] };
for (const date of ['2026-10-20', '2026-11-13']) {
  const synced = matchAssumptions([newerFounder], [{ text: newerFounder.text }], { samePage: false, makeId, keep, now: date, pageId: 'older-page' }).assumptions[0];
  const view = itemList({ company: { assumptions: [synced] } }, { today: '2026-11-13' }).find(x => x.id === 'dated');
  ok('概覽同日或較舊不令創辦人依據倒退 ' + date, synced.history.length === 2 && view?.basisDate === '2026-11-13');
}
const newMs = [{ id: 'new', state: 'active' }], oldMs = [{ id: 'done', state: 'done' }, { id: 'task' }, { id: 'watch', watchItems: ['x'] }, { id: 'target' }, { id: 'empty' }, { id: 'archive', archivedAt: 'old', archivedBy: 'founder' }, { id: 'review', pendingReview: true }, { id: 'trial', trial: true }, { id: 'new', state: 'done' }];
const before = JSON.stringify([newMs, oldMs]);
const { milestones: ms } = keepUnmatchedMilestones(newMs, oldMs, { today: '2026-11-13', tasks: [{ milestoneId: 'task' }], targetOverride: { target: '' } });
ok('四種進度均待覆核', ['done', 'task', 'watch', 'target'].every(id => ms.find(m => m.id === id).pendingReview === true));
ok('沒有進度自動歸檔', ms.find(m => m.id === 'empty').archivedAt === '2026-11-13' && ms.find(m => m.id === 'empty').archivedBy === 'overview');
ok('原有歸檔及待覆核原樣保留，試行略過', same(ms.find(m => m.id === 'archive'), oldMs[5]) && same(ms.find(m => m.id === 'review'), oldMs[6]) && !ms.some(m => m.id === 'trial'));
ok('新里程碑及輸入資料不變', same(ms[0], newMs[0]) && JSON.stringify([newMs, oldMs]) === before);
ok('有效里程碑排除待覆核及已歸檔', same(activeMilestones([{ id: 1 }, { id: 2, pendingReview: true }, { id: 3, archivedAt: 't' }]), [{ id: 1 }]));
const src = fs.readFileSync(path.join(PROTO, 'run.mjs'), 'utf8');
const msLine = src.split(/\r?\n/).find(l => l.startsWith('const MS_KEEP =')), asLine = src.split(/\r?\n/).find(l => l.startsWith('const AS_KEEP ='));
ok('保留欄清單包含新增欄位', ['history', 'createdAt', 'archivedAt', 'archivedBy', 'pendingReview', 'actorIds'].every(k => msLine.includes(`'${k}'`)) && ['id', 'history', 'createdAt', 'changedAtAssumed'].every(k => asLine.includes(`'${k}'`)));
const page = { detail: { actors: { items: [{ id: 'A1', label: '陳' }] } } };
const actor = deriveActors(page, [], [], { makeId });
ok('新對象按注入函數發固定編號', actor[0].id.startsWith('ac-'));
ok('未提供發號函數沿用臨時編號', deriveActors(page, [])[0].id === 'pr-A1');
ok('既有對象沿用原編號', deriveActors(page, [], actor, { makeId })[0].id === actor[0].id);
const first = registerInput({ inputs: [] }, { id: 'i', title: '原題', dir: 'old', names: ['a'], receivedAt: 't1' });
first.inputs[0].effects = [{ result: '保留' }]; first.inputs[0].status = 'done'; first.inputs[0].fileInfo = [{ file: 'old' }]; first.inputs[0].linkErrors = [{ reason: 'old' }]; first.inputs[0].other = '保留';
const second = registerInput(first, { id: 'i', title: '新題', dir: 'new', names: ['b'], receivedAt: 't2' });
const input = second.inputs[0];
ok('同號重新登記保留進度及原收件時間', second.inputs.length === 1 && same(input.effects, first.inputs[0].effects) && input.status === 'done' && input.receivedAt === 't1' && input.other === '保留' && input.title === '原題');
ok('重新登記更新附件、清除缺省欄並記修訂', same(input.files, ['new/b']) && !('fileInfo' in input) && !('linkErrors' in input) && same(input.corrections, [{ at: 't2', by: 'system', how: 'reRegister', field: 'files', from: ['old/a'], to: ['new/b'] }]));

const renamed = keepUnmatchedMilestones([{ id: 'm1', short: '工房簽約' }, { id: 'm2', short: '首批續訂' }], [{ id: 'm2', short: '訂戶試訂' }, { id: 'm3', short: ' 首批續訂 ' }], { today: '2026-11-13' });
ok('重新編號的同名舊站略過並回報編號', renamed.milestones.filter(m => m.short.trim() === '首批續訂').length === 1 && same(renamed.skipped, ['m3']));
const firstBatch = keepUnmatchedMilestones([], [{ id: 'm', short: '站' }], { today: '2026-11-13', tasks: [{ milestoneId: 'm', firstBatch: true }] }).milestones[0];
ok('自動首批工作不算進度', firstBatch.archivedBy === 'overview' && !firstBatch.pendingReview);
const founderDropped = { id: 'founder-as', text: '自停', status: 'dropped', history: [{ by: 'founder', to: 'dropped' }] };
ok('創辦人停用的假設不還原', match([founderDropped], [{ text: '自停' }], false).assumptions[0].status === 'dropped');
const dropOpen = match([{ id: 'open', text: '測試', status: 'open', grade: 'guess' }], [], false).assumptions[0];
const restoreOpen = match([dropOpen], [{ text: '測試' }], false, 'P3').assumptions[0];
ok('系統停用及還原記錄前後值與頁面', same(dropOpen.history[0], { at: '2026-11-13T10:00:00Z', by: 'system', how: 'status', field: 'status', from: 'open', to: 'dropped', basisDate: '2026-11-13', basisAssumed: false, source: { kind: 'overview', id: 'P2' } }) && restoreOpen.status === 'open' && same(restoreOpen.history[1], { at: '2026-11-13T10:00:00Z', by: 'system', how: 'restore', field: 'status', from: 'dropped', to: 'open', basisDate: '2026-11-13', basisAssumed: false, source: { kind: 'overview', id: 'P3' } }));

// 用實際同步入口依次套用 P2、P3，核對重新列出的站與假設。
let state = { ledgerFrom: 'P1', milestones: [{ id: 'm1', short: '第一站' }, { id: 'm2', short: '第二站' }, { id: 'm3', short: '第三站' }, { id: 'm4', short: '自停站', archivedAt: '2026-01-01', archivedBy: 'founder' }], tasks: [{ id: 't', milestoneId: 'm2' }], company: { assumptions: [{ id: 'H2', text: '假設乙', grade: 'guess' }] } };
let currentPage = { page: { id: 'P2' }, path: { milestones: [{ id: 'm1', short: '第一站' }, { id: 'm4', short: '自停站' }] }, detail: {}, glance: {}, assumptions: [] };
const context = { matchAssumptions, keepUnmatchedMilestones, applyChange, validDay, pnorm, JSON, Date, makeId, loadState: () => state, loadPage: () => currentPage, readJSON: () => ({ pageId: currentPage.page.id, confirmedAt: '2026-11-13' }), CONFIRMED: '',
  milestonesFromPage: p => p.path.milestones.map(m => ({ ...m })), assumptionsFromPage: p => p.assumptions, deriveActors: () => [], registry: () => ({}), listOf: x => Array.isArray(x) ? x : [],
  todayIso: () => '2026-11-13', localIso: () => '2026-11-13T10:00:00Z', openingFields: () => ({}), ROW_PLANS: [], RULE_PLANS: [], CELLS: [], NAMES: { field: {} },
  ensureActive() {}, rhythmFromText: () => ({ interviewWeekday: 1 }), nextWeekday: () => '2026-11-20', saveState: s => { state = s; }, log() {} };
vm.createContext(context);
vm.runInContext(src.slice(src.indexOf('const MS_KEEP ='), src.indexOf('// 交資料嘅封存資料夾')) + '\nthis.syncLedger = syncLedger;', context);
context.syncLedger();
ok('P2 移除後有工作站待覆核、空站歸檔、假設停用', state.milestones.find(m => m.id === 'm2').pendingReview && state.milestones.find(m => m.id === 'm3').archivedBy === 'overview' && state.company.assumptions[0].status === 'dropped');
currentPage = { ...currentPage, page: { id: 'P3' }, path: { milestones: [{ id: 'm1', short: '第一站' }, { id: 'm2', short: '第二站' }, { id: 'm3', short: '第三站' }, { id: 'm4', short: '自停站' }] }, assumptions: [{ text: '假設乙' }] };
context.syncLedger();
const restoredMs = state.milestones, restoredAs = state.company.assumptions[0];
ok('P3 重新列出後待覆核及概覽歸檔標記清除且站點生效', !('pendingReview' in restoredMs.find(m => m.id === 'm2')) && !('archivedAt' in restoredMs.find(m => m.id === 'm3')) && !('archivedBy' in restoredMs.find(m => m.id === 'm3')) && ['m2', 'm3'].every(id => activeMilestones(restoredMs).some(m => m.id === id)));
ok('創辦人停做的站重新列出仍然停做', restoredMs.find(m => m.id === 'm4').archivedBy === 'founder' && !activeMilestones(restoredMs).some(m => m.id === 'm4'));
ok('P3 重新列出假設還原缺省狀態及歷史', restoredAs.id === 'H2' && !('status' in restoredAs) && restoredAs.history.length === 2 && restoredAs.history[0].from === '' && restoredAs.history[1].to === '');
context.syncLedger(); context.syncLedger();
ok('同頁重做兩次不增加假設歷史', state.company.assumptions[0].history.length === 2);
currentPage = { ...currentPage, page: { id: 'P4' }, assumptions: [] };
context.syncLedger();
ok('只有系統狀態歷史的假設再被移除仍會停用', state.company.assumptions[0].status === 'dropped' && state.company.assumptions[0].history.length === 3);

const screening = { ...((itemList) => ({ forZeroIds: (state, today) => new Set(itemList(state, { today, forZero: true }).map(item => `${item.kind}:${item.id}`)) }))((await load('item-ops.mjs')).itemList), loadState: () => ({ milestones: [{ id: 'live', short: '進行中', pathStatus: 'confirmed', state: 'active' }, { id: 'review', short: '待覆核', pathStatus: 'confirmed', pendingReview: true }, { id: 'archive', short: '已停做', pathStatus: 'confirmed', archivedAt: '2026-01-01' }, { id: 'next', short: '下一站', pathStatus: 'confirmed' }], company: { assumptions: [{ id: 'd', text: '停用', grade: 'guess', status: 'dropped', cheapestTest: '停用測試' }, { id: 'a', text: '有效', grade: 'guess', cheapestTest: '有效測試' }, { id: 'r', text: '已退役', status: 'retired' }] } }),
  INPROG: ['active', 'waiting', 'blocked'], activeMilestones, itemList, todayIso: () => '2026-11-13', ownerKind: x => x, listPacks: () => [], openUnknowns: () => [], pipelineOf: () => ({ prospects: [] }), DIR: {}, NAMES: { EV_KEYS: ['guess', 'asked', 'did'], evName: x => x, field: {} }, listMatches: () => [], brainSource: () => '', clockNow: () => new Date('2026-11-13') };
// 與日常資料函數的現有依賴保持一致。
Object.assign(screening, await load('event-items.mjs'), { localIso: () => '2026-11-13T10:00:00Z' });
vm.createContext(screening);
const extract = (start, end) => src.slice(src.indexOf(start), src.indexOf(end, src.indexOf(start)));
vm.runInContext(extract('function secondProblem(', '// AI 建議開第二站') + extract('function forZeroIds(', '// AI 建議每個對象') + extract('function brainLedger(', '// 創辦人上次對呢一項結果卡') + '\nthis.secondProblem=secondProblem; this.rhythmLedger=rhythmLedger; this.brainLedger=brainLedger;', screening);
const screenState = screening.loadState(), rhythm = screening.rhythmLedger('rhythm'), brain = screening.brainLedger();
ok('待覆核或已停做的站不可開第二站，正常站仍可開', ['review', 'archive'].every(id => screening.secondProblem(screenState, id) === '這個里程碑已停做或待處理') && screening.secondProblem(screenState, 'next') === '' && rhythm.secondStationAllowed.id === 'next');
ok('日常工作及生意體檢不交出停用假設', !rhythm.assumptions.some(a => a.text === '停用') && brain.assumptions.length === 1 && brain.assumptions[0].id === 'a' && brain.existingTests.assumptions.length === 1 && brain.existingTests.assumptions[0].assumptionId === 'a');
const weakLine = src.split(/\r?\n/).find(line => line.trim().startsWith('const weak = ((s.company || {}).assumptions'));
const weekly = vm.runInNewContext(weakLine + '\nweak', { s: screenState, zeroIds: screening.forZeroIds(screenState, '2026-11-13'), EV_RANK: () => 0 });
ok('每週訪問的弱假設排除停用項', !weekly.some(a => a.status === 'dropped') && weekly.some(a => a.id === 'a'));
// F06：以固定資料核對合併規劃、選擇、轉移與重播。
const fpage = { path: { milestones: [{ id: 'm1', short: '工房簽約' }, { id: 'm2', short: '首批續訂' }] } };
const fold = [{ id: 'm2', short: '訂戶試訂' }, { id: 'm3', short: '首批續訂', state: 'done' }];
const plan = extra => planMerge({ ledgerMilestones: fold, ledgerAssumptions: [], tasks: [], targetOverride: {}, page: fpage, pageAssumptions: [], makeId, ...extra });
const fp = plan({ tasks: [{ milestoneId: 'm2' }] });
ok('B09 同名改回帳本編號及有工作出保留卡', fp.page.path.milestones[1].id === 'm3' && fp.merge.items.length === 1 && fp.merge.items[0].key === 'ms:m2' && fp.merge.items[0].rec === 'keep' && fp.merge.auto.matched[0].ledgerId === 'm3');
ok('B09 沒有進度自動歸檔且沒有同名重複', plan({}).merge.auto.archive[0].ledgerId === 'm2' && fp.page.path.milestones.filter(m => m.short === '首批續訂').length === 1);
// 工作票 76：同號而名稱明顯不同不再建議併入（見下方批 5 各項）；這裏驗同號而名稱相近仍建議併入。
const conflict = planMerge({ ledgerMilestones: [{ id: 'm1', short: '工房簽約' }], page: { path: { milestones: [{ id: 'm1', short: '工房正式簽約' }] } }, makeId });
ok('同號近名出合併卡', conflict.merge.items[0].sameIdOnPage === 'm1' && conflict.merge.items[0].rec === 'merge' && conflict.merge.items[0].recWhy === 'sameId');
for (const [m, opts] of [[{ id: 'x', state: 'done' }, {}], [{ id: 'x' }, { tasks: [{ milestoneId: 'x' }] }], [{ id: 'x', watchItems: [{ id: 'w' }] }, {}], [{ id: 'x' }, { targetOverride: { x: '' } }]]) {
  const p = planMerge({ ledgerMilestones: [m], page: { path: { milestones: [] } }, makeId, ...opts });
  ok('有進度不建議歸檔 ' + JSON.stringify(opts) + JSON.stringify(m), p.merge.items[0].rec !== 'archive' && milestoneHasProgress(m, opts));
}
const excluded = [{ id: 'a', short: '甲', archivedBy: 'founder' }, { id: 'b', short: '乙', pathStatus: 'retired' }, { id: 'c', short: '丙', supersededBy: 'z' }, { id: 'd', short: '丁', trial: true }];
const ex = planMerge({ ledgerMilestones: excluded, page: { path: { milestones: excluded.map(({ id, short }) => ({ id, short })) } }, makeId });
ok('排除的舊站不出題及撞號改發', ex.merge === null && ex.page.path.milestones.every(m => !excluded.some(e => e.id === m.id)));
const abortPage = { path: { milestones: [{ id: 'dup', short: '甲' }, { id: 'dup', short: '乙' }, { id: 'n', short: '同名' }] }, ref: { milestoneId: 'dup' } };
const ab = planMerge({ ledgerMilestones: [{ id: 'old', short: '同名' }], page: abortPage, makeId });
try {
// 06ar 裁決：新稿里程碑編號重複（公司概覽格式檢查本已拒絕）時交回原稿，不出卡、不改寫
ok('新稿編號重複時交回原稿不出卡', ab.aborted && ab.merge === null && ab.page === abortPage);
} catch { ok('新稿編號重複時交回原稿不出卡', false); }
const ab2 = planMerge({ ledgerMilestones: [{ id: 'old', short: '甲', state: 'done' }], page: abortPage, makeId });
try {
ok('新稿編號重複時有進度的舊站亦不出卡', ab2.aborted && ab2.merge === null);
} catch { ok('新稿編號重複時有進度的舊站亦不出卡', false); }
const ap = planMerge({ ledgerAssumptions: [{ id: 'a', text: '配到', grade: 'did' }, { id: 'b', text: '有證據', grade: 'said' }, { id: 'c', text: '猜測', grade: 'guess' }], page: { path: { milestones: [] } }, pageAssumptions: [{ text: '配到', pageRef: 'p' }, { text: '新假設', pageRef: '' }], makeId });
ok('假設配到、保留、歸檔及空參照次序', ap.merge.auto.matched[0].ledgerId === 'a' && ap.merge.items[0].ledgerId === 'b' && same(ap.merge.items[0].targets, [{ id: '#1', title: '新假設' }]) && ap.merge.auto.archive[0].ledgerId === 'c');
ok('空帳本不產生合併', planMerge({ page: fpage, makeId }).merge === null);
ok('進度摘要與系統狀態歷史判斷', same(milestoneProgress({ id: 'x', watchItems: [1] }, { tasks: [{ milestoneId: 'x' }, { milestoneId: 'x', firstBatch: true }], targetOverride: { x: '' } }), { done: false, tasks: 1, watch: 1, target: true }) && same(assumptionProgress({ grade: 'said', history: [{}] }), { grade: 'said', history: 1 }) && !assumptionHasProgress({ grade: 'guess', history: [{ by: 'system', source: { kind: 'overview' }, field: 'status', how: 'restore' }] }));
const ca = cleanMergeAnswers(fp.merge, { unknown: { choice: 'keep' }, 'ms:m2': { choice: 'merge', into: 'bad' } });
ok('清理未知鍵及錯誤目標並回退', ca.notes.length === 2 && ca.choices['ms:m2'].choice === 'keep');
ok('缺項及沒有回覆使用建議而不記註', same(cleanMergeAnswers(conflict.merge, {}).choices, cleanMergeAnswers(conflict.merge).choices) && cleanMergeAnswers(conflict.merge).choices['ms:m1'].into === 'm1' && !cleanMergeAnswers(conflict.merge).notes.length);
ok('自動歸檔列入選擇', cleanMergeAnswers(plan({}).merge).choices['ms:m2'].auto === true);
const rp = { path: { milestones: [{ id: 'a' }] }, deep: { milestoneId: 'a', flagTo: 'a', milestoneIds: ['a'] }, glance: { status: { items: [{ milestone: 'a' }] } }, merge: { items: [{ kind: 'milestone', targets: [{ id: 'a' }], recTarget: 'a', sameIdOnPage: 'a' }] } };
const rpBefore = JSON.stringify(rp), rpAfter = renamePageMilestones(rp, { a: 'b' });
ok('頁面全部引用及合併欄改寫而原稿不變', JSON.stringify(rp) === rpBefore && rpAfter.path.milestones[0].id === 'b' && rpAfter.deep.milestoneId === 'b' && rpAfter.deep.flagTo === 'b' && rpAfter.deep.milestoneIds[0] === 'b' && rpAfter.glance.status.items[0].milestone === 'b' && rpAfter.merge.items[0].targets[0].id === 'b' && rpAfter.merge.items[0].recTarget === 'b' && rpAfter.merge.items[0].sameIdOnPage === 'b');
ok('回覆內鍵和值換號且不改原稿', same(renameIn({ order: ['a'], edits: { a: { into: 'a' } } }, { a: 'b' }), { order: ['b'], edits: { b: { into: 'b' } } }));
const ch = keepUnmatchedMilestones([{ id: 'new', short: '同名', order: 10 }], [{ id: 'd', state: 'done', order: 4 }, { id: 'u', short: '同名', state: 'active', pendingReview: true, archivedAt: 'old', archivedBy: 'overview' }, { id: 'a', pendingReview: true }, { id: 'm', pendingReview: true }], { today: 'today', choices: { 'ms:d': { choice: 'keep' }, 'ms:u': { choice: 'keep' }, 'ms:a': { choice: 'archive' }, 'ms:m': { choice: 'merge', into: 'new' } } });
ok('選擇保留完成站在前未完成站在後', ch.reordered && ch.milestones.find(m => m.id === 'd').order < 10 && ch.milestones.find(m => m.id === 'u').order > 10);
ok('進行中及待處理站保留後重新開始並記歷史', ch.milestones.find(m => m.id === 'u').state === 'not_started' && !('pendingReview' in ch.milestones.find(m => m.id === 'u')) && !('archivedAt' in ch.milestones.find(m => m.id === 'u')) && ch.milestones.find(m => m.id === 'u').history[0].from === 'active' && ch.skipped.length === 0);
ok('歸檔與併入標記（創辦人選歸檔記 founder，06ar 裁決）', ch.milestones.find(m => m.id === 'a').archivedBy === 'founder' && !('pendingReview' in ch.milestones.find(m => m.id === 'a')) && ch.milestones.find(m => m.id === 'm').supersededBy === 'new');
const ordering = keepUnmatchedMilestones([{ id: 'new', order: 10 }], [{ id: 'later', order: 8, state: 'done' }, { id: 'earlier', order: 2, state: 'done' }, { id: 'later2', order: 9 }, { id: 'earlier2', order: 3 }], { today: 'today', choices: Object.fromEntries(['later', 'earlier', 'later2', 'earlier2'].map(id => [`ms:${id}`, { choice: 'keep' }])) });
ok('保留站依原有路線次序排列', ordering.milestones.find(m => m.id === 'earlier').order < ordering.milestones.find(m => m.id === 'later').order && ordering.milestones.find(m => m.id === 'earlier2').order < ordering.milestones.find(m => m.id === 'later2').order);
const legacy = keepUnmatchedMilestones(newMs, oldMs, { today: '2026-11-13', tasks: [{ milestoneId: 'task' }], targetOverride: { target: '' } });
ok('沒有選擇時舊結果逐項不變', same(legacy.milestones, ms) && same(legacy.skipped, []) && legacy.reordered === false);
const ts = { milestones: [{ id: 'a', state: 'done', doneAt: 'day', doneEvidence: 'proof', doneInputId: 'i', doneCounterpartIds: ['p'], watchItems: [{ id: 'w1' }, { id: 'w2' }] }, { id: 'b', state: 'active', watchItems: [{ id: 'w1' }] }], tasks: [{ milestoneId: 'a' }], targetOverride: { a: 'new', b: 'existing' }, targetOverrideBase: { a: 'base' }, targetOverrideAt: { a: 'at' }, company: { assumptions: [{ milestoneIds: ['a', 'b'] }], actors: [{ fromMilestoneIds: ['a', 'b'] }], nextExternalAction: { milestoneId: 'a' } } };
const tsBefore = JSON.stringify(ts), moved = transferMilestone(ts, 'a', 'b', { at: 'now', pageId: 'P' }), dest = moved.milestones[1];
ok('轉移工作、假設、名單及下一動作', moved.tasks[0].milestoneId === 'b' && same(moved.company.assumptions[0].milestoneIds, ['b']) && same(moved.company.actors[0].fromMilestoneIds, ['b']) && moved.company.nextExternalAction.milestoneId === 'b');
ok('轉移三個目標旁表並保留新站原值', moved.targetOverride.b === 'existing' && !('a' in moved.targetOverride) && !('b' in moved.targetOverrideBase) && !('a' in moved.targetOverrideBase) && !('b' in moved.targetOverrideAt) && !('a' in moved.targetOverrideAt));
ok('轉移完成證據、留意數字及歷史', dest.state === 'done' && dest.doneAt === 'day' && dest.doneEvidence === 'proof' && dest.doneInputId === 'i' && same(dest.doneCounterpartIds, ['p']) && same(dest.watchItems.map(w => w.id), ['w1', 'w2']) && dest.history[0].from === 'a');
ok('轉移純函數及重做不變', JSON.stringify(ts) === tsBefore && same(transferMilestone(moved, 'a', 'b', { at: 'now', pageId: 'P' }), moved));
ok('歸檔站下一動作改掛未完成站', rehangNextAction(ts, ['a'], ['a', 'b']).company.nextExternalAction.milestoneId === 'b' && rehangNextAction(ts, ['a'], ['a']).company.nextExternalAction.milestoneId === '');
const ao = [{ id: 'old', text: '舊', grade: 'did', history: [] }], np = [{ pageRef: '', text: '新', grade: 'guess' }], aoOpts = { samePage: false, makeId, keep, now: 'now', pageId: 'P' };
const keptAs = matchAssumptions(ao, np, { ...aoOpts, choices: { 'as:old': { choice: 'keep' } } });
ok('假設選保留原樣', same(keptAs.assumptions[1], ao[0]));
const archivedAs = matchAssumptions(ao, [], { ...aoOpts, choices: { 'as:old': { choice: 'archive' } } }).assumptions[0];
ok('假設創辦人歸檔後重新列出不還原', archivedAs.history[0].by === 'founder' && matchAssumptions([archivedAs], [{ text: '舊' }], aoOpts).assumptions[0].status === 'dropped');
ok('假設歸檔同頁重做不增歷史', matchAssumptions([archivedAs], [], { ...aoOpts, choices: { 'as:old': { choice: 'archive' } } }).assumptions[0].history.length === 1);
const mergedAs = matchAssumptions(ao, np, { ...aoOpts, choices: { 'as:old': { choice: 'merge', into: '#0' } } });
const mergedTwice = matchAssumptions(mergedAs.assumptions, np, { ...aoOpts, choices: { 'as:old': { choice: 'merge', into: '#0' } } });
ok('假設併入沿用編號證據並重做不增歷史', mergedAs.assumptions.length === 1 && mergedAs.assumptions[0].id === 'old' && mergedAs.assumptions[0].grade === 'did' && mergedAs.assumptions[0].text === '新' && mergedTwice.assumptions[0].history.length === 1);

// 06ar：核對新配對規則及實際選擇的結果。
const mkPage = rows => ({ path: { milestones: rows.map(([id, short]) => ({ id, short })) } });
const aOld = [{ id: 'm1', short: '甲', state: 'done' }, { id: 'm2', short: '乙', state: 'active' }];
const aPlan = planMerge({ ledgerMilestones: aOld, page: mkPage([['m1', '新站'], ['m2', '甲'], ['m3', '乙']]), makeId });
ok('06ar 前加新站配回舊號及保留進度', !aPlan.aborted && aPlan.page.path.milestones[0].id !== 'm1' && same(aPlan.page.path.milestones.slice(1).map(x => x.id), ['m1', 'm2']) && aPlan.merge.items.length === 0 && aPlan.merge.auto.matched.some(x => x.ledgerId === 'm1'));
const bOld = [{ id: 'm1', short: '甲' }, { id: 'm2', short: '乙', state: 'active' }, { id: 'm3', short: '丙', state: 'done' }, { id: 'm4', short: '丁' }];
const bTasks = [{ milestoneId: 'm2' }];
const bPlan = planMerge({ ledgerMilestones: bOld, tasks: bTasks, page: mkPage([['m1', '甲'], ['m2', '丙'], ['m3', '丁']]), makeId });
const bOut = keepUnmatchedMilestones(bPlan.page.path.milestones, bOld, { today: 'T', tasks: bTasks, choices: cleanMergeAnswers(bPlan.merge).choices });
ok('06ar 刪中站順移且保留舊紀錄', !bPlan.aborted && same(bPlan.page.path.milestones.map(x => x.id), ['m1', 'm3', 'm4']) && bPlan.merge.items[0].rec === 'keep' && bOld.every(m => bOut.milestones.some(x => x.id === m.id)));
const swapPage = { ...mkPage([['m2', '乙'], ['m3', '甲']]), ref: { milestoneId: 'm2', milestoneIds: ['m2', 'm3'] } };
const swap = planMerge({ ledgerMilestones: [{ id: 'm2', short: '甲' }, { id: 'm3', short: '乙' }], page: swapPage, makeId });
ok('06ar 對調同時改寫引用', same(swap.page.path.milestones.map(x => x.id), ['m3', 'm2']) && same(swap.page.ref, { milestoneId: 'm3', milestoneIds: ['m3', 'm2'] }) && same(renameIn({ m2: 'm3', m3: 'm2' }, { m2: 'm3', m3: 'm2' }), { m3: 'm2', m2: 'm3' }));
const cPlan = planMerge({ ledgerMilestones: [{ id: 'old', short: '同名', state: 'done' }], page: mkPage([['n1', '同名'], ['n2', '同名']]), makeId });
ok('06ar 同名兩項均可併入', cPlan.merge.items[0].recWhy === 'sameName' && same(cPlan.merge.items[0].targets.map(x => x.id), ['n1', 'n2']) && cPlan.merge.items[0].recTarget === 'n1');
const dPlan = planMerge({ ledgerAssumptions: [{ id: 'H', text: '假設', grade: 'guess' }], page: mkPage([]), makeId });
const dDropped = matchAssumptions([{ id: 'H', text: '假設', grade: 'guess' }], [], { ...aoOpts, choices: cleanMergeAnswers(dPlan.merge).choices }).assumptions;
const dRestored = matchAssumptions(dDropped, [{ text: '假設' }], { ...aoOpts, pageId: 'P3' }).assumptions[0];
ok('06ar 自動停用假設由系統還原', dDropped[0].history[0].by === 'system' && dRestored.status !== 'dropped' && dRestored.history.at(-1).how === 'restore');
const fChoices = { 'ms:u': { choice: 'keep' }, 'ms:x': { choice: 'archive' } };
const fOnce = keepUnmatchedMilestones([], [{ id: 'u', state: 'active' }, { id: 'x' }], { today: 'T1', pageId: 'P', choices: fChoices }).milestones;
const fChanged = fOnce.map(m => m.id === 'u' ? { ...m, state: 'active' } : Object.fromEntries(Object.entries(m).filter(([k]) => !['archivedAt', 'archivedBy'].includes(k))));
const fAgain = keepUnmatchedMilestones([], fChanged, { today: 'T2', pageId: 'P', choices: fChoices }).milestones;
ok('06ar 同頁重播不再變更保留或已還原站', same(fAgain, fChanged));
const duplicatePage = mkPage([['dup', '甲'], ['dup', '乙']]);
const duplicatePlan = planMerge({ page: duplicatePage, makeId });
ok('06ar 新稿重複編號中止並交回原稿', duplicatePlan.aborted && duplicatePlan.page === duplicatePage && duplicatePlan.merge === null);
const founderOnce = keepUnmatchedMilestones([], [{ id: 'founder', short: '停做' }], { today: 'T', pageId: 'P', choices: { 'ms:founder': { choice: 'archive' } } }).milestones[0];
const founderPlan = planMerge({ ledgerMilestones: [founderOnce], page: mkPage([['founder', '停做']]), makeId });
ok('06ar 創辦人歸檔不再出卡或接回', founderOnce.archivedBy === 'founder' && founderPlan.merge === null && founderPlan.page.path.milestones[0].id !== 'founder');
const founderAgain = keepUnmatchedMilestones(founderPlan.page.path.milestones, [founderOnce], { today: 'T2' }).milestones;
ok('06ar 同名新站不取代創辦人已歸檔的舊站', founderAgain.some(m => m.id === 'founder' && m.archivedBy === 'founder') && founderAgain.length === 2);
const twoAs = { items: ['a', 'b'].map(id => ({ key: `as:${id}`, kind: 'assumption', rec: 'merge', recTarget: 'p', targets: [{ id: 'p' }] })) };
const twoAnswers = cleanMergeAnswers(twoAs);
ok('06ar 假設重複併入改保留並記註', twoAnswers.choices['as:a'].choice === 'merge' && twoAnswers.choices['as:b'].choice === 'keep' && twoAnswers.notes.length === 1);
const movedEmpty = transferMilestone({ milestones: [{ id: 'a' }, { id: 'b' }], targetOverride: { a: 'd' }, targetOverrideBase: { a: 'base', b: '舊值' }, targetOverrideAt: { a: 'at' } }, 'a', 'b', { at: 'T', pageId: 'P' });
ok('06ar 目標沒有日期時以新站日期作基準', movedEmpty.targetOverride.b === 'd' && movedEmpty.targetOverrideBase.b === '' && movedEmpty.targetOverrideAt.b === 'at' && movedEmpty.milestones[1].targetDate === 'd' && !('a' in movedEmpty.targetOverride));

// 首次選擇後，日常同步不再帶選擇。
for (const choice of ['keep', 'merge', 'archive']) {
  const oldStation = { id: 'old', short: '同名', state: 'done', history: [{ by: 'system', how: 'note' }] };
  const pageStations = [{ id: 'new1', short: '同名' }, { id: 'new2', short: '同名' }];
  const first = keepUnmatchedMilestones(pageStations, [oldStation], { today: 'T1', pageId: 'P', choices: { 'ms:old': { choice, into: 'new1' } } }).milestones;
  const second = keepUnmatchedMilestones(pageStations, first, { today: 'T2' }).milestones;
  const before = first.find(m => m.id === 'old'), after = second.find(m => m.id === 'old');
  ok(`06ar2 同名站選${choice}後不帶選擇再次同步`, !!after && same(after, before) && (choice !== 'keep' || (!after.pendingReview && !after.archivedAt && after.state === 'done')) && (choice !== 'merge' || (after.supersededBy === 'new1' && after.archivedAt === 'T1')) && (choice !== 'archive' || after.archivedBy === 'founder'));
}
const keepWithoutPage = keepUnmatchedMilestones([], [{ id: 'k', short: '保留', state: 'done' }], { today: 'T', choices: { 'ms:k': { choice: 'keep' } } }).milestones[0];
ok('06ar2 沒有頁面編號仍記下保留及日後保持原樣', same(keepWithoutPage.history.at(-1), { at: 'T', by: 'founder', how: 'keep', source: { kind: 'overview', id: '' } }) && same(keepUnmatchedMilestones([], [keepWithoutPage], { today: 'T2' }).milestones[0], keepWithoutPage));
const keptEmpty = keepUnmatchedMilestones([], [{ id: 'empty', short: '無進度', state: 'not_started' }], { today: 'T1', pageId: 'P1', choices: { 'ms:empty': { choice: 'keep' } } }).milestones[0];
const keptPlan = planMerge({ ledgerMilestones: [keptEmpty], page: mkPage([]), makeId });
ok('06ar2 上次保留的無進度站再次重交時出保留卡，不列自動歸檔', keptPlan.merge?.items.some(i => i.ledgerId === 'empty' && i.rec === 'keep' && i.recWhy === 'founderKept') && !keptPlan.merge.auto.archive.some(i => i.ledgerId === 'empty'));
const decisionHistory = [{ by: 'founder', how: 'keep', source: { kind: 'overview', id: 'P1' } }, { by: 'founder', how: 'archive', source: { kind: 'overview', id: 'P2' } }];
const latestDecision = keepUnmatchedMilestones([], [{ id: 'latest', state: 'done', history: decisionHistory }], { today: 'T2' }).milestones[0];
ok('06ar2 預設路徑以最後一筆創辦人決定為準', latestDecision.pendingReview === true);
const preservedKinds = [{ id: 'retired', short: '同名', pathStatus: 'retired' }, { id: 'merged', short: '同名', supersededBy: 'n' }, { id: 'history', short: '同名', history: [{ by: 'founder', how: 'archive', source: { kind: 'overview', id: 'P' } }] }];
ok('06ar2 停做、已併入及曾決定的同名舊站均不略過', preservedKinds.every(m => keepUnmatchedMilestones([{ id: 'n', short: '同名' }], [m], { today: 'T' }).milestones.some(x => x.id === m.id)));
const opsPage = { path: { milestones: [{ id: 'ops', short: '新站' }] }, ref: { milestoneId: 'ops', milestoneIds: ['ops'] }, glance: { status: { items: [{ milestone: 'ops' }] } } };
for (const ledgerMilestones of [[], [{ id: 'ops', short: '新站' }], [{ id: 'old', short: '新站' }]]) {
  const opsResult = planMerge({ page: opsPage, ledgerMilestones, makeId });
  const id = opsResult.page.path.milestones[0].id;
  ok('06ar2 保留編號 ops 改發及改寫引用', id.startsWith('ms-test-') && opsResult.page.ref.milestoneId === id && opsResult.page.ref.milestoneIds[0] === id && opsResult.page.glance.status.items[0].milestone === id && opsPage.path.milestones[0].id === 'ops');
}
const asOld2 = [{ id: 'K', text: '保留', grade: 'said' }, { id: 'A', text: '歸檔', grade: 'did' }, { id: 'M', text: '併入舊', grade: 'did' }];
const asPage2 = [{ id: 'H1', text: '併入新', pageRef: 'p1' }, { id: 'H2', text: '其他', pageRef: '' }];
const asPlan2 = planMerge({ ledgerAssumptions: asOld2, page: mkPage([]), pageAssumptions: asPage2, makeId });
const asChoices2 = cleanMergeAnswers(asPlan2.merge, { 'as:K': { choice: 'keep' }, 'as:A': { choice: 'archive' }, 'as:M': { choice: 'merge', into: 'p1' } }).choices;
const asFirst2 = matchAssumptions(asOld2, asPage2, { samePage: false, makeId, keep, now: 'T1', pageId: 'P', choices: asChoices2 });
const asSecond2 = matchAssumptions(asFirst2.assumptions, asPage2, { samePage: true, makeId, keep, now: 'T2', pageId: 'P' });
const asThird2 = matchAssumptions(asSecond2.assumptions, asPage2, { samePage: true, makeId, keep, now: 'T2', pageId: 'P' });
ok('06ar2 假設保留、併入、歸檔補上缺少的概覽依據後不變', asFirst2.ok && asSecond2.ok && asThird2.ok && isDeepStrictEqual(asThird2.assumptions, asSecond2.assumptions) && asSecond2.assumptions.find(a => a.id === 'K')?.text === '保留' && asSecond2.assumptions.find(a => a.id === 'M')?.text === '併入新' && asSecond2.assumptions.find(a => a.id === 'A')?.status === 'dropped');

// 固定種子，四種變化輪流覆蓋；同步保留原有進度或明確歸檔。
let seed06 = 20261113;
const rnd06 = n => { seed06 = (Math.imul(seed06, 1664525) + 1013904223) >>> 0; return seed06 % n; };
let fuzzError = '';
for (let round = 0; round < 600 && !fuzzError; round++) {
  const ledger = ['甲', '乙', '丙', '丁'].map((short, i) => ({ id: `m${i + 1}`, short, ...(rnd06(2) ? { state: 'done' } : {}) }));
  let names = ledger.map(m => m.short);
  if (round % 4 === 0) names.splice(1 + rnd06(2), 1);
  if (round % 4 === 1) [names[1], names[2]] = [names[2], names[1]];
  if (round % 4 === 2) names.unshift('新站');
  if (round % 4 === 3) { names.splice(1, 1); names.push(names[0]); }
  const input = mkPage(names.map((name, i) => [`m${i + 1}`, name]));
  const pm = planMerge({ ledgerMilestones: ledger, page: input, makeId });
  const cards = (pm.merge?.items || []).filter(i => i.kind === 'milestone');
  const choices = cleanMergeAnswers(pm.merge).choices;
  const rows = pm.page.path.milestones.map(row => ({ ...ledger.find(m => m.id === row.id), ...row }));
  const output = keepUnmatchedMilestones(rows, ledger, { today: 'T', pageId: 'P', choices }).milestones;
  const secondRows = pm.page.path.milestones.map(row => ({ ...output.find(m => m.id === row.id && m.short === row.short), ...row }));
  const output2 = keepUnmatchedMilestones(secondRows, output, { today: 'T2' }).milestones;
  if (output.some(m => !output2.some(x => x.id === m.id)) || output.some(m => choices[`ms:${m.id}`]?.choice === 'keep' && !choices[`ms:${m.id}`]?.auto && output2.find(x => x.id === m.id)?.pendingReview)) fuzzError = `第二次同步第 ${round + 1} 輪`;
  const live = output.filter(m => !m.archivedAt && !m.pendingReview && !m.supersededBy);
  const extraNames = live.some(m => live.filter(x => x.short === m.short).length > Math.max(1, names.filter(name => name === m.short).length));
  if (pm.aborted || new Set(cards.map(c => c.key)).size !== cards.length || ledger.some(m => !output.some(x => x.id === m.id)) || (pm.merge?.auto.archive || []).some(x => ledger.find(m => m.id === x.ledgerId)?.state === 'done') || extraNames) fuzzError = `第 ${round + 1} 輪`;
}
ok(`06ar 固定種子隨機測試 600 輪${fuzzError ? `（${fuzzError}）` : ''}`, !fuzzError);
// 工作票 76：同號卡要依名稱及事件建議，保留新稿目標供創辦人判斷。
const f76Old = [{ id: 'm1', short: '工房丙試供', state: 'done' }, { id: 'm2', short: '收款及寄送設定' }, { id: 'm3', short: '首月五十位訂戶' }];
const f76Rows = [{ id: 'm1', short: '工房丙完成兩批試供' }, { id: 'm2', short: '批發咖啡店試賣' }, { id: 'm3', short: '首十間咖啡店訂購' }];
const f76Plan = planMerge({ ledgerMilestones: f76Old, tasks: [{ milestoneId: 'm2' }], page: { path: { milestones: f76Rows } }, makeId });
for (const [id, rec, why, target] of [['m1', 'merge', 'sameId', 'm1'], ['m2', 'keep', 'hasProgress', ''], ['m3', 'archive', 'noProgress', '']]) {
  const card = f76Plan.merge.items.find(x => x.key === `ms:${id}`), row = f76Rows.find(x => x.id === id);
  ok(`工作票 76 批 5 ${id} 建議及保留同號目標`, card?.rec === rec && card.recWhy === why && card.recTarget === target && card.sameIdOnPage === id && same(card.targets, [{ id, title: row.short }]));
}
for (const event of [{ value: ' 共 同 事件 ' }, '共同事件']) {
  const p = planMerge({ ledgerMilestones: [{ id: 'e', short: '甲', event: '共同事件' }], page: { path: { milestones: [{ id: 'e', short: '乙', event }] } }, makeId });
  ok('工作票 76 名稱不同但事件相同則建議併入', p.merge.items[0].rec === 'merge' && p.merge.items[0].recWhy === 'sameId');
}
for (const [oldName, newName, expected] of [['甲乙丙丁戊', '甲乙丙新新', 'merge'], ['甲甲甲甲甲', '甲乙丙丁戊', 'archive'], ['', '', 'archive']]) {
  const p = planMerge({ ledgerMilestones: [{ id: 'edge', short: oldName }], page: { path: { milestones: [{ id: 'edge', short: newName }] } }, makeId });
  ok('工作票 76 名稱比例及重複字元：' + oldName + '／' + newName, p.merge.items[0].rec === expected);
}
const f76Kept = planMerge({ ledgerMilestones: [{ id: 'k', short: '舊', history: [{ by: 'founder', how: 'keep', source: { kind: 'overview' } }] }], page: { path: { milestones: [{ id: 'k', short: '新' }] } }, makeId });
ok('工作票 76 上次保留而沒有進度的同號舊站仍建議保留', f76Kept.merge.items[0].rec === 'keep' && f76Kept.merge.items[0].recWhy === 'founderKept');
// 工作票 80：以實際創辦人操作取回，再重播同步及下一份概覽。
const { applyFounderOps: f80Apply } = await load('dash-lib.mjs');
const f80Archive = keepUnmatchedMilestones([], [{ id: 'f80', short: '舊站', state: 'not_started' }], { today: '2026-11-13' }).milestones[0];
const f80Restore = m => f80Apply({ milestones: [m], tasks: [] }, [{ id: 'f80-op', op: 'milestoneRestore', target: 'f80', at: '2026-11-14T10:00:00Z' }]).milestones[0];
const f80Restored = f80Restore(f80Archive);
ok('工作票 80 由概覽歸檔後實際取回', f80Archive.archivedBy === 'overview' && !f80Restored.archivedAt && f80Restored.history.at(-1)?.how === 'restore' && f80Restored.history.at(-1)?.field === 'archivedAt');
for (const [label, restored] of [['沒有進度', f80Restored], ['有觀察', f80Restore({ ...f80Archive, watchItems: [{ id: 'watch' }] })]]) {
  const first = keepUnmatchedMilestones([], [restored], { today: '2026-11-14' }).milestones;
  const second = keepUnmatchedMilestones([], first, { today: '2026-11-14' }).milestones;
  ok('工作票 80 ' + label + '取回後同步兩次仍有效', activeMilestones(second).some(m => m.id === 'f80') && !second[0].archivedAt && !second[0].pendingReview);
}
const f80Choice = keepUnmatchedMilestones([], [f80Restored], { today: '2026-11-15', pageId: 'P3', choices: { 'ms:f80': { choice: 'archive' } } }).milestones[0];
ok('工作票 80 取回後明確選歸檔仍生效', f80Choice.archivedBy === 'founder' && !!f80Choice.archivedAt && f80Choice.history.at(-1)?.how === 'archive');
const f80Plan = rows => planMerge({ ledgerMilestones: [f80Restored], page: { path: { milestones: rows } }, makeId });
const f80MissingPlan = f80Plan([]);
ok('工作票 80 取回且沒有進度的舊站出保留卡', f80MissingPlan.merge.items.some(i => i.key === 'ms:f80' && i.rec === 'keep' && i.recWhy === 'founderKept') && !f80MissingPlan.merge.auto.archive.some(i => i.ledgerId === 'f80'));
ok('工作票 80 取回後同號不同名亦出保留卡', f80Plan([{ id: 'f80', short: '完全不同' }]).merge.items.some(i => i.rec === 'keep' && i.recWhy === 'founderKept'));
const f80ProgressPlan = rows => planMerge({ ledgerMilestones: [{ ...f80Restored, state: 'done' }], page: { path: { milestones: rows } }, makeId });
ok('工作票 80b 有進度且曾取回的舊站兩種情況仍以進度為原因', [[], [{ id: 'f80', short: '完全不同' }]].every(rows => f80ProgressPlan(rows).merge.items.some(i => i.rec === 'keep' && i.recWhy === 'hasProgress')));
for (const how of ['archive', 'merge']) {
  const m = { ...f80Restored, history: [...f80Restored.history, { by: 'founder', how, source: { kind: 'overview', id: 'P4' } }] };
  ok('工作票 80 較後概覽' + how + '決定優先於取回', planMerge({ ledgerMilestones: [m], page: { path: { milestones: [] } }, makeId }).merge.auto.archive.some(i => i.ledgerId === 'f80'));
}
// 工作票 83：撤銷取回後須依最後一次歸檔決定處理。
const f83Undo = f80Apply({ milestones: [f80Restored], tasks: [] }, [{ id: 'f83-undo', op: 'restore', target: 'f80', at: '2026-11-15T10:00:00Z', value: { of: 'milestoneRestore', opId: 'f80-op' } }]).milestones[0];
const f83Plan = planMerge({ ledgerMilestones: [f83Undo], page: { path: { milestones: [] } }, makeId });
const f83Confirmed = keepUnmatchedMilestones([], [f83Undo], { today: '2026-11-16', pageId: 'P83', choices: cleanMergeAnswers(f83Plan.merge).choices }).milestones;
ok('工作票 83 撤銷取回後確認建議仍歸檔且沒有保留卡', !!f83Undo.archivedAt && f83Undo.history.at(-1)?.to === f83Undo.archivedAt && !f83Plan.merge.items.some(i => i.key === 'ms:f80' && i.rec === 'keep') && f83Plan.merge.auto.archive.some(i => i.ledgerId === 'f80') && !activeMilestones(f83Confirmed).some(m => m.id === 'f80'));
const f83Kept = keepUnmatchedMilestones([], [f80Archive], { today: '2026-11-14', pageId: 'P83', choices: { 'ms:f80': { choice: 'keep' } } }).milestones[0];
const f83Archived = f80Apply({ milestones: [f83Kept], tasks: [] }, [{ id: 'f83-archive', op: 'milestoneArchive', target: 'f80', at: '2026-11-15T09:00:00Z' }]).milestones[0];
const f83KeptThenRestored = f80Restore(f83Archived);
const f83KeptPlan = planMerge({ ledgerMilestones: [f83KeptThenRestored], page: { path: { milestones: [] } }, makeId });
ok('工作票 83 概覽保留後取回仍建議保留', f83KeptPlan.merge.items.some(i => i.key === 'ms:f80' && i.rec === 'keep'));
// 概覽選擇保持原規則；其他創辦人歸檔欄紀錄按最後結果判斷。
for (const [how, expected] of [['keep', true], ['archive', false], ['merge', false]]) {
  const m = { id: 'f83-overview', short: '站', history: [{ by: 'founder', how, field: 'archivedAt', to: '', source: { kind: 'overview', id: 'P83' } }] };
  const p = planMerge({ ledgerMilestones: [m], page: { path: { milestones: [] } }, makeId });
  ok('工作票 83 概覽決定規則不變 ' + how, p.merge.items.some(i => i.rec === 'keep') === expected);
}
for (const value of [undefined, null, '', '2026-11-13']) {
  const m = { id: 'f83-field', short: '站', history: [{ by: 'founder', how: 'keep', source: { kind: 'overview' } }, { by: 'founder', how: 'change', field: 'archivedAt', to: value }] };
  const p = planMerge({ ledgerMilestones: [m], page: { path: { milestones: [] } }, makeId });
  ok('工作票 83 最後歸檔欄結果 ' + String(value), p.merge.items.some(i => i.rec === 'keep') === (value == null || value === ''));
}
for (const { name, pass } of results) console.log(`${pass ? 'PASS' : 'FAIL'} ${name}`);
const passed = results.filter(x => x.pass).length;
console.log(`${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
