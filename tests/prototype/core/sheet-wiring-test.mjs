import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const PROTO = path.resolve(process.argv[2]);
const B = await import(pathToFileURL(path.join(PROTO, 'sheet-build.mjs')));
const A = await import(pathToFileURL(path.join(PROTO, 'ask-lib.mjs')));
const C = await import(pathToFileURL(path.join(PROTO, 'sheet-confirm.mjs')));
const L = await import(pathToFileURL(path.join(PROTO, 'ledger-ops.mjs')));
const F = await import(pathToFileURL(path.join(PROTO, 'fact-ops.mjs')));
// 0.45.0 B19：checkEvent／finishEvent 用到事件交回項目模組及排序常數，替身要提供真函數。
const E = await import(pathToFileURL(path.join(PROTO, 'event-items.mjs')));
const PO = await import(pathToFileURL(path.join(PROTO, 'people-ops.mjs')));
const ML = await import(pathToFileURL(path.join(PROTO, 'minutes-lib.mjs')));
// 0.45.0 F09-4（工作票 42）：checkEvent 核對過期跟進線索，用真函數。
const FC = await import(pathToFileURL(path.join(PROTO, 'followup-clue.mjs')).href);
const B19 = { matchActorName: PO.matchActorName, zeroList: E.zeroList, normalizeReturned: E.normalizeReturned, newKindRows: E.newKindRows, itemDedupeKey: E.itemDedupeKey, EVENT_ITEM_ORDER: PO.EVENT_ITEM_ORDER, pnorm: PO.norm, sha256: ML.sha256, checkFollowUpClues: FC.checkFollowUpClues, openFollowUpList: FC.openFollowUpList };
const FT = await import(pathToFileURL(path.join(PROTO, 'form-type.mjs')).href);
const EO = await import(pathToFileURL(path.join(PROTO, 'evidence-ops.mjs')).href);
const RM = await import(pathToFileURL(path.join(PROTO, 'request-misc.mjs')).href);
Object.assign(B19, { checkAsOf: (await import(pathToFileURL(path.join(PROTO, 'ledger-ops.mjs')).href)).checkAsOf, zeroFormType: FT.zeroFormType, reroutePlan: FT.reroutePlan, evidenceMode: EO.evidenceMode, requestMiscQuestions: RM.requestMiscQuestions });
const S = createRequire(import.meta.url)(path.join(PROTO, 'schema.js'));
const U = createRequire(import.meta.url)(path.join(PROTO, 'names.js')).ui;
const src = fs.readFileSync(path.join(PROTO, 'run.mjs'), 'utf8');
const part = (a, b) => { const start = src.indexOf(a), end = src.indexOf(b, start); if (start < 0 || end < 0) throw Error(a); return src.slice(start, end); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
let total = 0, passed = 0;
function check(label, condition) { total++; if (condition) passed++; else console.log('FAIL ' + label); }
const at = '2026-11-13T12:00:00+00:00';
const base = () => ({ inputs: [{ id: 'in-test', eventDate: '2026-11-12', title: '輸入', summary: '摘要', aboutActorIds: ['pr-a1'], effects: [] }],
  company: { actors: [{ id: 'pr-a1', name: '甲' }, { id: 'pr-a2', name: '甲乙' }], assumptions: [], nextExternalAction: {} }, tasks: [], milestones: [] });
const items = [1, 2, 3, 4].map(n => ({ itemId: 'i' + n, kind: 'followUp', action: '跟進' + n, date: '2026-12-0' + n, ...(n === 2 ? { actors: ['pr-a2'] } : {}) }));
let registered;
const registration = { path, fs: { readdirSync: () => [], renameSync() {} }, DIR: { inbox: 'inbox', data: 'data' }, U,
  sheetsOn: () => true, parseReply: () => ({ machine: { date: '2026-11-12', aboutActorIds: ['pr-a1'] } }), validDay: S.isDay, localIso: () => at,
  syncLedger() {}, loadState: () => ({ inputs: [], milestones: [{ id: 'm1' }], company: { assumptions: [] } }), registerInput: L.registerInput,
  clip: (s, n) => s.slice(0, n), dayText: x => x, pushEvent() {}, saveState: s => { registered = s; }, step() {},
  newSandbox: () => 'sandbox', attachmentRows: () => [], eventTask() {}, runAIStep: async () => {}, isMinutesFileName: () => false };
vm.createContext(registration); vm.runInContext(part('async function handleEvent(', '// 附件檔名清單') + '\nthis.handleEvent=handleEvent;', registration);
await registration.handleEvent({ ref: 'test', noteType: 'event', replyFiles: ['note.md'] }, '', '測試', 'archive');
check('輸入登記保留指定對象', same(registered.inputs[0].aboutActorIds, ['pr-a1']));
let eventEnabled = true;
const eventContext = { path, fs: { readFileSync: () => '', readdirSync: () => [] },
  readJSON: () => ({ summary: '摘要', items: [{ kind: 'followUp', action: '跟進', date: '2026-12-01', why: '理由', actors: ['pr-a2'] }] }),
  loadState: base, minuteContext: () => ({ text: '', map: {} }), contextTasks: () => new Map(), unmappedIn: () => [],
  NAMES: { EV_KEYS: [], styleIssues: () => [], t: () => '' }, U, sheetsOn: () => eventEnabled, validDay: S.isDay,
  checkFollowUpItem: () => [], checkRead: () => ({ errors: [], read: null }), checkReason: () => ({ errors: [], reason: '' }),
  orderEventItems: x => x, contextCompareItems: () => [], unreadList: x => x, log() {}, ...B19 };
vm.createContext(eventContext); vm.runInContext(part('const EVENT_ORDER =', '// 新對象確認題') + '\nthis.checkEvent=checkEvent;', eventContext);
const checkedOn = eventContext.checkEvent('out', { eventDate: '2026-11-12' });
eventEnabled = false;
const checkedOff = eventContext.checkEvent('out', { eventDate: '2026-11-12' });
// 0.45.0 B19：交回欄位統一保留，開關兩邊都帶 Zero 指定的對象；關閉時舊路線照常核對通過。
check('Zero 指定對象經事件核對保留且關閉時沿用原狀', checkedOn.ok && same(checkedOn.items[0].actors, ['pr-a2']) && checkedOff.ok && checkedOff.items.length === 1 && same(checkedOff.items[0].actors, ['pr-a2']));
async function issue(enabled, proposed, notes = [], options = {}) {
  let state = base(), saved, pack, writes = {}, closed = false;
  state.tasks = options.tasks || [];
  if (options.assumptions) state.company.assumptions = options.assumptions;
  if (options.eventDate) state.inputs[0].eventDate = options.eventDate;
  const ctx = { path, fs: { cpSync() {} }, DIR: { work: 'work', answers: 'answers', asks: 'asks' }, U, ...B, ...B19,
    sheetPlan: C.sheetPlan, followUpTaskId: L.followUpTaskId, loadAnswers: (_d, id) => writes[path.join('answers', id + '.json')] || options.openAnswers || { answers: {} }, applyChange: () => ({ result: 'reinforced', state }), RETURN_NAMES: S.RETURN_NAMES, pushEvent: () => {}, ADVANCED: false, appendEvent: () => {}, makeId: () => 'stub', isSim: () => false, EV_RANK: () => 0, finishCelebration: () => {},
    sheetsOn: () => enabled, loadState: () => state, saveState: s => { saved = structuredClone(s); },
    checkEvent: () => ({ ok: true, ev: { actors: ['pr-a2', 'pr-a1'] }, items: proposed, followUpClues: [], unreadable: [], read: null, reason: '', minute: { entries: [] } }),
    writeJSON: (file, data) => { writes[file] = structuredClone(data); }, recordReading: s => s, recordOverviewNotes() {}, guardMinuteItems: x => x,
    gateEventItems: (s, input, x) => { if (notes.length) input.effects.push({ targetKind: 'dated' }); return { items: x, notes, removedIds: [] }; },
    rematchNewActorItems: (_s, x) => x, factMergeItems: (_s, _i, x) => ({ items: x, removedIds: [], replacements: [], sources: [] }),
    writeFactSources() {}, eventPack: (_r, _s, input, x) => ({ id: 'old', realEvent: { inputId: input.id }, questions: x }),
    placeTyped: ps => { pack = ps[0]; return [{ id: pack.id, title: pack.title, count: pack.questions.length }]; },
    closeFactReplacements: () => { closed = true; }, listPacks: () => options.packs || [], packTypeOf: S.packTypeOf,
    loadPack: (_dir, id) => writes[path.join('asks', id + '.json')] || (options.openPack?.id === id ? options.openPack : null),
    withFounderOpsLock: fn => fn(), closeQuestion: F.closeQuestion,
    factAnswers: packs => Object.fromEntries(packs.map(p => [p.id, options.freshAnswers || { answers: {} }])),
    localIso: () => at, todayIso: () => '2026-11-13', newestEventDate: () => '', stamp: () => 'stamp', dayText: x => x,
    step() {}, finish: (_run, status) => status, log() {} };
  vm.createContext(ctx); vm.runInContext(part('function openSheets()', '// 你確認真實事件') + '\nthis.finishEvent = finishEvent;', ctx);
  await ctx.finishEvent({ id: 'run', ref: 'test' }, 'sandbox', 'test', []);
  return { pack, input: saved.inputs[0], writes, closed };
}
const legacy = await issue(false, items), sheet = await issue(true, items);
check('關閉開關沿用舊事件包', !!legacy.pack.realEvent && legacy.pack.questions.length === 3 && legacy.input.pendingEventItems.length === 1);
check('打開開關一次出全部行', sheet.pack.type === 'changeList' && sheet.pack.questions.length === 4 && sheet.pack.sheet.inputId === 'in-test' && !('pendingEventItems' in sheet.input) && sheet.input.status === 'awaitingFounder' && sheet.input.packId === sheet.pack.id && sheet.closed);
check('包頂及逐行對象', same(sheet.pack.sheet.actorIds, ['pr-a1', 'pr-a2']) && same(sheet.pack.questions[0].actorIds, ['pr-a1']) && same(sheet.pack.questions[0].row.actorIds, ['pr-a1']) && same(sheet.pack.questions[1].row.actorIds, ['pr-a2']));
const reinforced = await issue(true, [{ itemId: 'x', kind: 'followUp', action: '跟進', date: '2026-12-01' }], [], { tasks: [{ id: 't1', title: '跟進', dueAt: '2026-12-01', status: 'active' }] });
check('全是補強的單寫自動答案', reinforced.pack.questions[0].row.op === 'reinforce' && reinforced.input.autoConfirmPackId === reinforced.pack.id && reinforced.writes[path.join('answers', reinforced.pack.id + '.json')].answers.r1.auto === true && reinforced.writes[path.join('answers', reinforced.pack.id + '.json')].answers.r1.choice === 'accept');
const other = { id: 'other', type: 'changeList', questions: [{ id: 'r1', factKey: 'followUp:2026-12-01:跟進1' }] };
const elsewhere = await issue(true, items.slice(0, 1), [], { packs: [{ id: 'other' }], openPack: other });
check('未答的其他確認單標為已在另一張單', elsewhere.pack.questions[0].row.op === 'elsewhere' && elsewhere.pack.questions[0].row.candidate === 'other');
const reopened = await issue(true, items.slice(0, 1), [], { packs: [{ id: 'other' }], openPack: { ...other, questions: [{ ...other.questions[0], closed: true, reopened: true }] } });
check('重新打開的未答行仍可識別', reopened.pack.questions[0].row.op === 'elsewhere');
const old64 = { id:'old64', type:'changeList', questions:[{id:'r1',factKey:'assumption:h1',row:{op:'update',kind:'assumption',field:'grade',to:'said',basisDate:'2026-11-01',basisAssumed:false,actorIds:[]}}] };
const issue64 = (old, freshAnswers) => issue(true, [{kind:'assumption',id:'h1',grade:'did',itemId:'64'}], [], { packs:[{id:old.id}], openPack:old, freshAnswers, eventDate:'2026-11-05', assumptions:[{id:'h1',text:'假設',grade:'guess',changedAt:'2026-10-01'}] });
const newer64=await issue64(old64);
const closure64=newer64.writes[path.join('asks','old64.json')]?.questions[0].closed;
check('出新單後收起較舊未答行並連往新單',newer64.pack.questions[0].row.op!=='elsewhere' && closure64?.status==='superseded' && closure64.reasonKey==='newerSheet' && closure64.by.packId===newer64.pack.id && closure64.by.qId===newer64.pack.questions[0].id && !!closure64.at);
const answered64=await issue64(old64,{answers:{r1:{value:'accept'}}});
check('收起前重讀答案，已答便略過',!answered64.writes[path.join('asks','old64.json')]);
const older64=await issue64({...old64,questions:[{...old64.questions[0],row:{...old64.questions[0].row,basisDate:'2026-11-09'}}]});
check('新單較舊時連往舊單且不收起',older64.pack.questions[0].row.op==='elsewhere' && !older64.writes[path.join('asks','old64.json')]);
const note = { kind: 'followUp', targetId: 't1', now: { dueAt: '2026-12-20', title: '原事' }, said: { dueAt: '2026-12-10', title: '原事' }, basisDate: '2026-11-01', item: { kind: 'followUp', action: '原事', actors: ['pr-a1'], sourceQuote: '原句' } };
const dated = await issue(true, items.slice(0, 1), [note]);
const q = dated.pack.questions[1];
check('較舊說法列最後且保留原有影響紀錄', q.id === 'r2' && q.row.op === 'timeline' && q.row.field === 'dueAt' && q.row.from === '2026-12-20' && q.row.to === '2026-12-10' && q.row.basisDate === '2026-11-01' && q.row.action === '原事' && dated.input.effects.length === 1);
const olderRows = B.rowsFromNotes([{ kind: 'assumption', targetId: 'h1', now: 'said', said: 'guess', basisDate: '2026-11-01', item: { kind: 'assumption', sourceQuote: '假設原句' } },
  { kind: 'nextAction', targetId: 'nextAction', now: '現行', said: '以前', basisDate: '2026-11-01', item: { kind: 'nextAction', text: '以前' } }], base(), { startIndex: 4 });
check('假設及對外動作的較舊值', olderRows[0].id === 'r5' && olderRows[0].row.field === 'grade' && olderRows[0].row.from === 'said' && olderRows[0].row.to === 'guess' && olderRows[1].row.target === 'next-action' && olderRows[1].row.field === 'text' && olderRows[1].row.to === '以前');

async function answer(pack, reply, existing = { answers: {} }, validate = A.validateAskReply) {
  let written, outcome, called = 0;
  const parsed = { ok: true, head: { kind: 'ask-answer', ref: pack.id, hash: 'hash' }, machine: { format: 'startup-os.ask-reply/0.1', pack: pack.id, ...reply } };
  const ctx = { fs: { readFileSync: () => '' }, path, DIR: { replies: 'replies', ledger: 'ledger', answers: 'answers' }, U,
    parseFounderReply: () => parsed, replyVia: () => '', loadPack: () => pack, loadAnswers: () => structuredClone(existing),
    validateAskReply: (...args) => { called++; return validate(...args); }, packHash: () => 'hash', readJSON: () => ({}),
    localIso: () => at, validDay: S.isDay, requiresFounderAnswer: () => false, hasAnswer: () => true, showAns: (_q, value) => value, factMergeOn: () => true,
    writeJSON: (_f, data) => { written = structuredClone(data); }, archive() {}, appendLog() {}, markUnknowns() {}, requiredLeft: () => [],
    PACK_TYPES: S.PACK_TYPES, packTypeOf: S.packTypeOf, PACK_HANDLERS: { handleSheetConfirm: () => { outcome = 'done'; } }, step() {}, finish: (_r, status) => { outcome = status; }, log() {} };
  vm.createContext(ctx); vm.runInContext(part('async function handleAsk(', '// 你嘅現實行動') + '\nthis.handleAsk=handleAsk;', ctx);
  await ctx.handleAsk({ id: 'reply-run' }, 'reply.md');
  return { written, outcome, called };
}
const pack = { id: 'p', type: 'changeList', questions: [{ id: 'r1', kind: 'row', value: 'accept', row: { op: 'update', basisAssumed: true, dateFrom: 'input' } }] };
const a = await answer(pack, { sheet: { basisDate: '2026-11-12', actorIds: ['pr-a1'], basisAssumed: false, parent: 'ops', formType: 'event' }, answers: [{ id: 'r1', value: 'retarget', choice: 'retarget', to: { action: '新事' }, target: 'new' }] });
check('確認單答案和單頂紀錄', a.outcome === 'done' && a.written.answers.r1.choice === 'retarget' && a.written.answers.r1.target === 'new' && a.written.answers.r1.to.action === '新事' && a.written.sheet.basisDate === '2026-11-12');
const previousDate = await answer(pack, { answers: [{ id: 'r1', value: 'accept' }] }, { answers: {}, sheet: { basisDate: '2026-11-12' } });
check('已有單頂日期的回覆可收件', previousDate.outcome === 'done' && previousDate.written.answers.r1.value === 'accept');
const invalid = await answer(pack, { answers: [{ id: 'r1', value: 'accept', choice: 'drop' }] }, { answers: {}, sheet: { basisDate: '2026-11-12' } });
check('非法 choice 由正式核對拒收', invalid.outcome === 'failed' && !invalid.written);
const miscPack = { ...pack, questions: [{ id: 'r1', kind: 'row', value: 'accept', row: { op: 'misc' } }] };
const resent = await answer(miscPack, { answers: [{ id: 'r1', value: 'skip', choice: 'skip', resent: true }] });
check('重新交給 Zero 的紀錄', resent.written.answers.r1.choice === 'skip' && resent.written.answers.r1.resent === true);
const guard = await answer(pack, { answers: [{ id: 'r1', value: 'accept', choice: 'drop' }] }, { answers: {}, sheet: { basisDate: '2026-11-12' } }, () => ({ ok: true }));
check('即使核對替身放行也不儲存非法 choice', !('choice' in guard.written.answers.r1));
const oldPack = { id: 'old', type: 'realEvent', questions: [{ id: 'q1', kind: 'choice', value: 'A' }] };
const oldAnswer = await answer(oldPack, { answers: [{ id: 'q1', value: 'A', choice: 'accept', target: 'x', to: 1 }] });
check('其他包沿用舊答案格式', oldAnswer.outcome === 'done' && same(Object.keys(oldAnswer.written.answers.q1), ['value', 'changed', 'at', 'reply', 'runId']));


// 工作票 72：其他關閉原因同樣略過；已重開行與非確認單維持原有處理。
const closed72 = { status:'superseded', reasonKey:'other', by:{packId:'p2',qId:'r2'} };
const closedPack72 = { ...pack, questions:[{...pack.questions[0],closed:closed72}] };
const closedAnswer72 = await answer(closedPack72, {answers:[{id:'r1',value:'accept'}]}, {answers:{}}, () => ({ok:true}));
check('其他原因收起的確認單行不記答案', !closedAnswer72.written.answers.r1);
const reopened72 = await answer({...closedPack72,questions:[{...closedPack72.questions[0],reopened:true}]}, {answers:[{id:'r1',value:'accept'}]}, {answers:{}}, () => ({ok:true}));
check('已重開的確認單行照常記答案', reopened72.written.answers.r1?.value==='accept');
const otherClosed72 = await answer({...oldPack,questions:[{...oldPack.questions[0],closed:closed72}]}, {answers:[{id:'q1',value:'A'}]}, {answers:{}}, () => ({ok:true}));
// 工作票 75：其他問題包的已收起題，答案改記 closedReplies，不記為該題答案（取回後可再答）。
check('其他問題包已收起的題記入 closedReplies 而不記為答案', !otherClosed72.written.answers.q1 && otherClosed72.written.closedReplies?.q1?.[0]?.value==='A');

console.log(`${passed}/${total} passed`);
if (passed !== total) process.exitCode = 1;

// 工作票 86：以實際 gateEventItems 核對較舊說法的對象資料。
let noteEffect8586;
const gate8586 = { dateGate: (_s,_i,items) => ({items:[],dropped:[],notes:[{targetId:'t1',kind:'followUp',item:items[0]}]}),
  NAMES:{t:()=> '較舊說法'}, dayText:()=>'', eventDateWhere:()=>'', datedValue:()=>'',
  addEffect: (s,_id,e) => {noteEffect8586=e; return s;}, mergeInPlace:()=>{}, log:()=>{}, sheetsOn:()=>true };
vm.createContext(gate8586);
vm.runInContext(part('function gateEventItems(', 'function recordOverviewNotes(') + '\nthis.gateEventItems=gateEventItems;', gate8586);
const effect8586 = actors => { const item = actors === undefined ? {} : {actors}; gate8586.gateEventItems({}, {id:'in'}, [item]); return noteEffect8586; };
const prior8586 = passed;
check('較舊說法保留對象並去重', same(effect8586(['pr-a1','pr-a2','pr-a1']).actorIds,['pr-a1','pr-a2']));
check('較舊說法過濾行參照及非字串', same(effect8586(['row:r1',42,null,'pr-a1']).actorIds,['pr-a1']));
check('較舊說法沒有有效對象時省略欄位', !Object.hasOwn(effect8586(['row:r1',42]),'actorIds') && !Object.hasOwn(effect8586(undefined),'actorIds'));
console.log(`工作票 86：${passed-prior8586}/3 通過`);
// 工作票 86b：以真實日期判斷、效果保存及合併核對實際狀態。
const gate86b = { dateGate: L.dateGate, addEffect: L.addEffect, mergeInPlace: L.mergeInPlace,
  NAMES: { t: () => '較舊說法' }, dayText: () => '', eventDateWhere: () => '', datedValue: () => '', log() {}, sheetsOn: () => true };
vm.createContext(gate86b);
vm.runInContext(part('function gateEventItems(', 'function recordOverviewNotes(') + '\nthis.gateEventItems=gateEventItems;', gate86b);
const state86b = () => ({ inputs: [{ id: 'in-older', eventDate: '2026-11-01', effects: [] }, { id: 'in-other', effects: [{ targetKind: 'dated', targetId: 't1', change: '較舊說法', actorIds: ['other'] }] }],
  tasks: [{ id: 't1', title: '原事', dueAt: '2026-12-20', basisDate: '2026-11-10' }], company: {} });
const item86b = actors => ({ itemId: 'older', kind: 'followUp', sameAsTask: 't1', action: '原事', date: '2026-12-10', ...(actors === undefined ? {} : { actors }) });
const withActors86b = state86b();
const gated86b = gate86b.gateEventItems(withActors86b, withActors86b.inputs[0], [item86b(['pr-a1', 'row:r1', 42, 'pr-a2', 'pr-a1'])]);
const saved86b = structuredClone(withActors86b.inputs[0].effects[0]);
gate86b.gateEventItems(withActors86b, withActors86b.inputs[0], [item86b(['pr-a2', 'pr-a3'])]);
const noActors86b = state86b();
gate86b.gateEventItems(noActors86b, noActors86b.inputs[0], [item86b(['row:r1', 42])]);
check('真實保存對象、重複項合併及無對象時省略欄位', gated86b.notes.length === 1 &&
  same(saved86b, { targetKind: 'dated', targetId: 't1', change: '較舊說法', actorIds: ['pr-a1', 'pr-a2'] }) &&
  withActors86b.inputs[0].effects.length === 1 && same(withActors86b.inputs[0].effects[0].actorIds, ['pr-a1', 'pr-a2', 'pr-a3']) &&
  same(withActors86b.inputs[1].effects[0].actorIds, ['other']) && noActors86b.inputs[0].effects.length === 1 &&
  !Object.hasOwn(noActors86b.inputs[0].effects[0], 'actorIds'));
console.log('工作票 86b 保存後效果：' + JSON.stringify(saved86b));
console.log('工作票 86b 合併後效果：' + JSON.stringify(withActors86b.inputs[0].effects[0]));
console.log('工作票 86b 無對象效果：' + JSON.stringify(noActors86b.inputs[0].effects[0]));
console.log(`工作票 86b：${passed-prior8586-3}/1 通過`);
if (passed !== total) process.exitCode = 1;

// 工作票 86c：以實際翻譯、效果保存及合併核對整句。
const names86c = createRequire(import.meta.url)(path.join(PROTO, 'names.js'));
const ctx86c = { dateGate: L.dateGate, addEffect: L.addEffect, mergeInPlace: L.mergeInPlace, NAMES: names86c,
  dayText: L.dayText, eventDateWhere: () => '的事件', datedValue: (_kind, value) => value.title || value,
  log() {}, sheetsOn: () => true };
vm.createContext(ctx86c);
vm.runInContext(part('function inputFixRecord(', 'function handleInputFix(') + part('function gateEventItems(', 'function recordOverviewNotes(') + '\nthis.gateEventItems=gateEventItems;', ctx86c);
const state86c = () => ({ inputs: [{ id: 'in-older', eventDate: '2026-11-01', effects: [] }], tasks: [{ id: 't1', title: '寄出報價', dueAt: '2026-12-20', basisDate: '2026-11-10' }], company: { actors: [{ id: 'a1', name: '陳經理' }, { id: 'a2', name: '已合併', mergedInto: 'a1' }] } });
const gateSentence86c = actors => { const s = state86c(); ctx86c.gateEventItems(s, s.inputs[0], [{ kind: 'followUp', itemId: 'i', sameAsTask: 't1', action: '寄出報價', date: '2026-12-10', actors }]); return s.inputs[0].effects[0].change; };
const actorSentence86c = gateSentence86c(['a1', 'a2', 'missing']);
const noActorSentence86c = gateSentence86c([]);
const missingDateCtx86c = { ...ctx86c, dateGate: () => ({ items: [], dropped: [], notes: [{ kind: 'followUp', targetId: 't1', basisDate: '2026-11-01', said: { title: '舊說法' }, item: {} }] }) };
vm.createContext(missingDateCtx86c);
vm.runInContext(part('function gateEventItems(', 'function recordOverviewNotes(') + '\nthis.gateEventItems=gateEventItems;', missingDateCtx86c);
const missingDateState86c = state86c(); missingDateCtx86c.gateEventItems(missingDateState86c, missingDateState86c.inputs[0], []);
const missingDateSentence86c = missingDateState86c.inputs[0].effects[0].change;
const factCtx86c = { factMergeOn: () => true, factPacks: () => [], factAnswers: () => [], openByFact: () => new Map(), factKey: () => 'k', mergeProposal: () => ({ action: 'older', note: { dateAssumed: true } }), sheetsOn: () => false, NAMES: names86c, dayText: L.dayText, eventDateWhere: () => '的事件', datedItemValue: () => '假設', addEffect: L.addEffect, mergeInPlace: L.mergeInPlace };
vm.createContext(factCtx86c); vm.runInContext(part('function factMergeItems(', 'function closeFactReplacements(') + '\nthis.factMergeItems=factMergeItems;', factCtx86c);
const factState86c = state86c(); factCtx86c.factMergeItems(factState86c, factState86c.inputs[0], [{ kind: 'assumption' }]);
const unsureSentence86c = factState86c.inputs[0].effects[0].change;
check('86c 有對象使用名稱及日期', actorSentence86c === '陳經理在 11 月 1 日的事件的說法較舊，未有寫入「寄出報價」；現時的紀錄來自 11 月 10 日。');
check('86c 無對象使用項目名稱', noActorSentence86c === '11 月 1 日的事件的說法較舊，未有寫入「寄出報價」；現時的紀錄來自 11 月 10 日。');
check('86c 缺日期使用現時紀錄', missingDateSentence86c === '11 月 1 日的事件的說法「舊說法」比現時的紀錄舊，所以未有寫入。');
// r46OlderUnsure 字句由畫面線定案，其後已改寫；只核對「未能確定」的意思及不說「比……舊」。
check('86c 假定日期不說較舊', unsureSentence86c.includes('未能確定是否較新') && !unsureSentence86c.includes('比'));
// 工作票 86d：按實際比較結果選句，缺欄位亦不能斷定較舊。
const passedBefore86d = passed;
const sentence86d = note => {
  const context = { ...factCtx86c, mergeProposal: () => ({ action: 'older', note }) };
  vm.createContext(context); vm.runInContext(part('function factMergeItems(', 'function closeFactReplacements(') + '\nthis.factMergeItems=factMergeItems;', context);
  const s = state86c(); context.factMergeItems(s, s.inputs[0], [{ kind: 'assumption' }]); return s.inputs[0].effects[0].change;
};
const values86d = { d: L.dayText('2026-11-01'), where: '的事件', x: '假設', now: '較新的待確認建議' };
for (const note of [null, {}, { newer: false, dateAssumed: false }, { newer: 'true' }]) {
  const sentence = sentence86d(note);
  check('86d 非真用未能確定且不含比：' + JSON.stringify(note), sentence === names86c.t('r46OlderUnsure', values86d) && !sentence.includes('比'));
}
check('86d 真值用較新建議', sentence86d({ newer: true }) === names86c.t('r46OlderNewer', values86d));
console.log(`工作票 86d：${passed - passedBefore86d}/5 通過`);
check('86c 四句均無空白日期', [actorSentence86c, noActorSentence86c, missingDateSentence86c, unsureSentence86c].every(x => !/來自 。|於 更新/.test(x)));
console.log('工作票 86c 實際字句：' + JSON.stringify([actorSentence86c, noActorSentence86c, missingDateSentence86c, unsureSentence86c]));
if (passed !== total) process.exitCode = 1;

// 核對其他字句分支及現有項目名稱的來源。
const branch86c = (kind, targetId, targetState) => {
  const s = state86c(); Object.assign(s, targetState);
  const context = { ...ctx86c, dateGate: () => ({ items: [], dropped: [], notes: [{ kind, targetId, basisDate: '2026-11-01', currentDate: '2026-11-10', said: kind === 'assumption' ? 'said' : kind === 'nextAction' ? '舊動作' : { title: '舊內容' }, item: {} }] }) };
  vm.createContext(context); vm.runInContext(part('function inputFixRecord(', 'function handleInputFix(') + part('function gateEventItems(', 'function recordOverviewNotes(') + '\nthis.gateEventItems=gateEventItems;', context);
  context.gateEventItems(s, s.inputs[0], []); return s.inputs[0].effects[0].change;
};
check('86c 假設名稱', branch86c('assumption', 'h1', { company: { assumptions: [{ id: 'h1', text: '客戶有需求' }] } }).includes('未有寫入「客戶有需求」'));
check('86c 下一步名稱', branch86c('nextAction', 'nextAction', { company: { nextExternalAction: { text: '安排會議' } } }).includes('未有寫入「安排會議」'));
check('86c 里程碑名稱', branch86c('milestone', 'm1', { milestones: [{ id: 'm1', short: '試用' }] }).includes('未有寫入「試用」'));
check('86c 找不到名稱保留原句', branch86c('followUp', 'missing', {}).includes('未有寫入；現時的紀錄來自 11 月 10 日。'));
const knownFactCtx86c = { ...factCtx86c, mergeProposal: () => ({ action: 'older', note: { dateAssumed: false } }) };
// 舊測試的場景是已證實較新；補上比較結果，保留原有斷言。
const knownMerge86d = knownFactCtx86c.mergeProposal;
knownFactCtx86c.mergeProposal = () => { const result = knownMerge86d(); return { ...result, note: { ...result.note, newer: true } }; };
vm.createContext(knownFactCtx86c); vm.runInContext(part('function factMergeItems(', 'function closeFactReplacements(') + '\nthis.factMergeItems=factMergeItems;', knownFactCtx86c);
const knownFactState86c = state86c(); knownFactCtx86c.factMergeItems(knownFactState86c, knownFactState86c.inputs[0], [{ kind: 'assumption' }]);
check('86c 日期確實的待答題用較新建議', knownFactState86c.inputs[0].effects[0].change.includes('比較新的待確認建議舊'));
const overview86c = { NAMES: names86c, readJSON: () => ({ confirmedAt: '2026-11-10' }), CONFIRMED: '', dayText: L.dayText, eventDateWhere: () => '的事件', compareByDate: L.compareByDate, newestEventDate: L.newestEventDate, addEffect: L.addEffect, mergeInPlace: L.mergeInPlace };
vm.createContext(overview86c); vm.runInContext(part('function recordOverviewNotes(', 'function eventPack(') + '\nthis.recordOverviewNotes=recordOverviewNotes;', overview86c);
const overviewState86c = state86c(); overviewState86c.company.actors[0].role = '經理'; overviewState86c.company.actors[0].addedAt = '2026-11-10';
overview86c.recordOverviewNotes(overviewState86c, overviewState86c.inputs[0], [{ topic: 'role', who: '陳經理', said: '顧問', current: '經理' }]);
check('86c 角色說法顯示對象及角色', overviewState86c.inputs[0].effects[0].change.includes('陳經理在 11 月 1 日') && overviewState86c.inputs[0].effects[0].change.includes('角色：顧問'));
if (passed !== total) process.exitCode = 1;
