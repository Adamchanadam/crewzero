// 「接下來」出題及作答的契約檢查；不啟動伺服器。
// 用法：node what-next-test.mjs <原型資料夾> <新的暫存輸出資料夾>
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
const load = name => import(pathToFileURL(path.join(root, name)).href);
const [ask, sync, item, storage, company] = await Promise.all(['ask-lib.mjs', 'sync-ops.mjs', 'item-ops.mjs', 'store-lib.mjs', 'company-page-check.mjs'].map(load));
const NAMES = createRequire(import.meta.url)(path.join(root, 'names.js'));
const S = createRequire(import.meta.url)(path.join(root, 'schema.js'));
const source = fs.readFileSync(path.join(root, 'run.mjs'), 'utf8');
const part = (a, b) => { const start = source.indexOf(a), end = source.indexOf(b, start); if (start < 0 || end < 0) throw new Error('找不到測試片段'); return source.slice(start, end); };
const results = [], ok = (name, pass) => results.push({ name, pass: !!pass });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
let serial = 0;
function fixture(ms, due = '2026-11-13', names = NAMES) {
  const dir = path.join(target, 'case-' + ++serial); fs.mkdirSync(dir);
  const DIR = { asks: path.join(dir, 'asks'), answers: path.join(dir, 'answers'), inbox: path.join(dir, 'inbox'), replies: path.join(dir, 'replies'), ledger: path.join(dir, 'ledger') };
  for (const d of Object.values(DIR)) fs.mkdirSync(d);
  const f = { DIR, state: { milestones: ms, goals: { quarter: { text: '三十位訂戶', endsOn: due } }, inputs: [], events: [] }, today: '2026-11-13', page: null, confirmed: null, logs: [], failNote: false, n: 0 };
  const ctx = { fs, path, DIR, CONFIRMED: 'confirmed', NAMES: names, U: names.ui, activeMilestones: sync.activeMilestones, validDay: company.validDay, addDays: S.addDays,
    dayText: d => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d); return m ? `${+m[2]} 月 ${+m[3]} 日` : d; },
    PACK_TYPES: S.PACK_TYPES, packTypeOf: S.packTypeOf, parseFounderReply: ask.parseFounderReply, validateAskReply: ask.validateAskReply, packHash: ask.packHash, loadAnswers: ask.loadAnswers,
    replyVia: v => v || 'terminal', step: () => {}, archive: () => {}, appendLog: () => {}, markUnknowns: () => {},
    showAns: (q, v) => String(v ?? ''), requiresFounderAnswer: (pack, q) => q.effect === 'now', hasAnswer: a => !!String(a?.value ?? '').trim(), requiredLeft: () => [], factMergeOn: () => true,
    loadState: () => f.state, saveState: s => { f.state = s; }, loadPage: () => f.page, readJSON: () => f.confirmed,
    registry: page => { const r = {}; (function walk(o) { if (Array.isArray(o)) return o.forEach(walk); if (!o || typeof o !== 'object') return; if (typeof o.id === 'string' && 'value' in o && 'label' in o) r[o.id] = o; Object.values(o).forEach(walk); })(page); return r; },
    listPacks: ask.listPacks, loadPack: ask.loadPack, todayIso: () => f.today, localIso: () => f.today + 'T10:00:00+00:00',
    newInputId: () => ({ ref: 'input-' + ++f.n }), stamp: () => '20261113-101500-' + String(++f.n).padStart(3, '0'), placePack: storage.placePack, log: m => f.logs.push(m), writeJSON: (p, v) => fs.writeFileSync(p, JSON.stringify(v)),
    pushEvent: (s, e) => { s.events = item.appendEvent(s, e, { now: f.today, id: 'event-' + (s.events.length + 1) }).events; },
    finish: (run, state, error) => { run.state = state; run.error = error; } };
  vm.createContext(ctx);
  for (const row of S.PACK_TYPES) if (row.handler !== 'followUp' && row.handler !== 'handleWhatNextAnswer') ctx[row.handler] = () => { throw new Error('不應呼叫其他處理器'); };
  vm.runInContext(part('function placeTyped(', '// 真實走查') + part('const rhythmPack =', '// 你嘅輸入') + part('function founderNote(', 'async function handleHelpAnswer(') + part('function whatNextContext(', '// 你嘅現實行動') + '\nthis.place = placeWhatNextIfDue; this.answer = handleWhatNextAnswer; this.handleAsk = handleAsk; this.handlers = PACK_HANDLERS;', ctx);
  f.place = () => { const placed = ctx.place(); return placed ? ask.loadPack(DIR, placed.id) : null; };
  f.answer = (pack, value) => { const store = { answers: { next: { value } } }, run = {}; fs.writeFileSync(path.join(DIR.answers, pack.id + '.json'), JSON.stringify(store)); ctx.answer(run, pack, store); return { run, store }; };
  f.submit = async (pack, value, via) => {
    const machine = { format: 'startup-os.ask-reply/0.1', pack: pack.id, confirmedAt: f.today + 'T10:00:00+00:00', batch: ['next'], answers: [{ id: 'next', value, changed: true }] };
    const text = ['kind: ask-answer', 'ref: ' + pack.id, 'option: confirm', 'rev: 1', 'hash: ' + ask.packHash(pack), 'via: ' + via, 'batch: false', '', '# 答案', '', '```json', JSON.stringify(machine, null, 2), '```', ''].join('\n');
    const parsed = ask.parseFounderReply(text), valid = ask.validateAskReply(parsed, pack, ask.loadAnswers(DIR, pack.id));
    const file = 'reply.md', run = { id: 'run-1' }; fs.writeFileSync(path.join(DIR.replies, file), text);
    await ctx.handleAsk(run, file);
    return { run, valid };
  };
  f.handlers = ctx.handlers;
  return f;
}
const m = (id, state = 'done', extra = {}) => ({ id, short: '站' + id, state, pathStatus: 'confirmed', order: Number(id.slice(1)), ...extra });
const done = fixture([m('m2'), m('m1')], '2026-11-14'), sample = done.place();
ok('全部完成出題、排序及介面格式', sample?.type === 'whatNext' && sample.whatNext.reason === 'allDone' && same(sample.whatNext.milestones.map(x => x.id), ['m1', 'm2']) && same(sample.whatNext.undone, []) && sample.questions.length === 1 && sample.questions[0].value === '' && same(sample.questions[0].options.map(x => x.apply.op), ['whatNextPlan', 'whatNextOps', 'whatNextLater']));
ok('已有未答包不再放', done.place() === null);
const due = fixture([m('m1'), m('m2', 'active')]), dp = due.place();
ok('目標今日到期及未完成站', dp?.whatNext.reason === 'targetDue' && same(dp.whatNext.undone, ['m2']) && dp.questions[0].ask === NAMES.t('wnAskDue', { goal: '三十位訂戶', total: 2, done: 1 }) && dp.questions[0].options[0].note.includes('站m2'));
const dueDone = fixture([m('m1')]), dueDonePack = dueDone.place();
ok('同日全部完成時以到期為原因', dueDonePack.whatNext.reason === 'targetDue');
const ops = fixture([m('m1')], '2026-11-14'), op = ops.place(); ops.answer(op, NAMES.ui.wnOps);
ok('維持現況後相同路線和期限不放', ops.place() === null);
ok('維持現況事件記下原本原因', ops.state.events[0].whatNext.reason === 'allDone');
ops.today = '2026-11-14'; const redue = ops.place();
ok('全部完成後維持現況，到期日再問', redue?.whatNext.reason === 'targetDue');
if (redue) ops.answer(redue, NAMES.ui.wnOps);
ops.today = '2026-11-15'; ok('到期時維持現況，路線及期限不變不再問', redue && ops.state.events.at(-1).whatNext.reason === 'targetDue' && ops.place() === null);
ops.state.milestones.push(m('m2')); ok('新增里程碑後再放', !!ops.place());
const ops2 = fixture([m('m1')]), op2 = ops2.place(); ops2.answer(op2, NAMES.ui.wnOps); ops2.state.goals.quarter.endsOn = '2026-11-14';
ok('期限改變後再放', !!ops2.place());
const later = fixture([m('m1')]), lp = later.place(); later.answer(lp, NAMES.ui.wnLater); later.today = '2026-11-19'; ok('第六日不放', later.place() === null); later.today = '2026-11-20'; ok('第七日再放', !!later.place());
const plan = fixture([m('m1', 'active')]), pp = plan.place(); plan.answer(pp, NAMES.ui.wnPlan); plan.answer(pp, NAMES.ui.wnPlan);
const notes = fs.readdirSync(plan.DIR.inbox), ev = plan.state.events[0];
ok('建議只寫一次 order 筆記及事件', notes.length === 1 && notes[0].endsWith('-note-order.md') && plan.state.events.length === 1 && ev.type === 'decision' && ev.whatNext.choice === 'plan' && fs.readFileSync(path.join(plan.DIR.inbox, notes[0]), 'utf8').includes('站m1'));
ok('筆記仍在收件匣時不再放', plan.place() === null);
plan.state.inputs.push({ id: 'in-' + ev.whatNext.noteId.replace(/-note-order$/, ''), status: 'awaitingFounder' });
// 模擬收件匣已封存，驗證輸入狀態仍然阻擋。
fs.renameSync(path.join(plan.DIR.inbox, notes[0]), path.join(target, 'archived-note.md'));
ok('輸入未處理完時不再放', plan.place() === null); plan.state.inputs[0].status = 'processed'; ok('輸入處理後可再放', !!plan.place());
const custom = fixture([m('m1', 'active')]), cp = custom.place(); custom.answer(cp, '先考慮社區合作');
ok('自訂文字寫入筆記及事件', fs.readFileSync(path.join(custom.DIR.inbox, fs.readdirSync(custom.DIR.inbox)[0]), 'utf8').includes('先考慮社區合作') && custom.state.events[0].whatNext.said === '先考慮社區合作');
const filtered = fixture([m('m1'), m('m2', 'active', { archivedAt: '2026-01-01' }), m('m3', 'active', { pendingReview: true }), m('m4', 'active', { pathStatus: 'retired' })]);
ok('停做、待處理及退役不計入', same(filtered.place()?.whatNext.milestones.map(x => x.id), ['m1']));
const fallback = fixture([m('m1', 'active')], ''); fallback.state.goals.quarter = { text: '帳本目標' }; fallback.page = { glance: { rows: [{ id: 'g', plan: 'G1', value: '概覽目標', due: { id: 'd', value: '2026-11-13' } }] } }; fallback.confirmed = { values: { d: '2026-11-12' } };
ok('目標期限回落至確認後概覽', fallback.place()?.whatNext.goal.due === '2026-11-12');
const overdueNames = { ...NAMES, ui: { ...NAMES.ui, wnAskOverdue: '目前目標「{goal}」已於 {date} 到期。{total} 個里程碑完成了 {done} 個：' } };
overdueNames.t = (key, values) => (overdueNames.ui[key] ?? key).replace(/\{(\w+)\}/g, (match, k) => values[k] ?? match);
const overdue = fixture([m('m1'), m('m2', 'active')], '2026-11-12', overdueNames).place();
ok('過期時使用逾期字句和中文日期', overdue.questions[0].ask === '目前目標「三十位訂戶」已於 11 月 12 日 到期。2 個里程碑完成了 1 個：');
const fallbackNames = { ...NAMES, ui: { ...NAMES.ui, wnAskOverdue: undefined } };
fallbackNames.t = (key, values) => (fallbackNames.ui[key] ?? key).replace(/\{(\w+)\}/g, (match, k) => values[k] ?? match);
const overdueFallback = fixture([m('m1', 'active')], '2026-11-12', fallbackNames).place();
ok('缺少逾期字句時退回到期字句', overdueFallback.questions[0].ask === NAMES.t('wnAskDue', { goal: '三十位訂戶', total: 1, done: 0 }));
ok('類型表和分派表登記接下來處理器', S.PACK_TYPES.find(row => row.type === 'whatNext')?.handler === 'handleWhatNextAnswer' && typeof done.handlers.handleWhatNextAnswer === 'function');
for (const [via, value] of [['browser:abcdef', NAMES.ui.wnPlan], ['device:abcdef12', '先考慮社區合作']]) {
  const submitted = fixture([m('m1', 'active')]), pack = submitted.place(), result = await submitted.submit(pack, value, via);
  const event = submitted.state.events[0], files = fs.readdirSync(submitted.DIR.inbox);
  ok(via + ' 真實回覆格式經核對及 handleAsk 寫入事件和 order 筆記', result.valid.ok && result.run.state === 'done' && event?.whatNext?.choice === 'plan' && event.relatedIds.includes(pack.id) && files.length === 1 && files[0].endsWith('-note-order.md') && (value === NAMES.ui.wnPlan || event.whatNext.said === value && fs.readFileSync(path.join(submitted.DIR.inbox, files[0]), 'utf8').includes(value)));
}
ok('無效期限不出題', fixture([m('m1', 'active')], '2026-02-30').place() === null);
const failed = fixture([m('m1')]), fp = failed.place(); fs.rmdirSync(failed.DIR.inbox); const fr = failed.answer(fp, NAMES.ui.wnPlan);
ok('筆記寫入失敗可再作答且沒有事件', fr.run.state === 'failed' && !fr.store.answers.next && !failed.state.events.length && failed.logs.length > 0 && ask.listPacks(failed.DIR)[0].open === 1);
fs.mkdirSync(failed.DIR.inbox); failed.answer(fp, NAMES.ui.wnPlan);
ok('筆記寫入恢復後可重新提交', failed.state.events.length === 1 && fs.readdirSync(failed.DIR.inbox).length === 1);
// 核對名稱表字句、缺鍵回退及每個未完成里程碑的引號。
const customNames = { ...NAMES, ui: { ...NAMES.ui, wnPlanRequest: '自訂建議開首。', wnEventPlan: '自訂建議事件', wnEventOps: '自訂營運事件', wnEventLater: '自訂稍後事件' } };
for (const [choice, key] of [['wnPlan', 'wnEventPlan'], ['wnOps', 'wnEventOps'], ['wnLater', 'wnEventLater']]) {
  const named = fixture([m('m1', 'active')], '2026-11-13', customNames), pack = named.place();
  named.answer(pack, customNames.ui[choice]);
  ok(choice + ' 事件標題讀取名稱表', named.state.events[0].title === customNames.ui[key]);
  if (choice === 'wnPlan') {
    const note = fs.readFileSync(path.join(named.DIR.inbox, fs.readdirSync(named.DIR.inbox)[0]), 'utf8').split('\n\n')[1];
    ok('建議筆記以名稱表的開首開始', note.startsWith(customNames.ui.wnPlanRequest));
  }
}
const twoNames = fixture([m('m1', 'active', { short: '甲' }), m('m2', 'active', { short: '乙' })]);
const twoPack = twoNames.place();
ok('到期提示的未完成里程碑各自加引號', twoPack.questions[0].options[0].note.includes('「甲」、「乙」'));
twoNames.answer(twoPack, NAMES.ui.wnPlan);
const twoNote = fs.readFileSync(path.join(twoNames.DIR.inbox, fs.readdirSync(twoNames.DIR.inbox)[0]), 'utf8').split('\n\n')[1];
ok('建議筆記開首及未完成里程碑引號', twoNote.startsWith(NAMES.ui.wnPlanRequest) && twoNote.includes('未完成的里程碑：「甲」、「乙」。'));
const missingNames = { ...NAMES, ui: { ...NAMES.ui, wnPlanRequest: '', wnEventPlan: undefined, wnEventOps: undefined, wnEventLater: undefined } };
for (const [choice, title] of [['wnPlan', '接下來：已請 Zero 建議下一批里程碑'], ['wnOps', '接下來：維持現況，只做日常營運'], ['wnLater', '接下來：稍後再說']]) {
  const missing = fixture([m('m1', 'active')], '2026-11-13', missingNames), pack = missing.place();
  missing.answer(pack, missingNames.ui[choice]);
  const note = choice === 'wnPlan' ? fs.readFileSync(path.join(missing.DIR.inbox, fs.readdirSync(missing.DIR.inbox)[0]), 'utf8').split('\n\n')[1] : '';
  ok(choice + ' 缺少名稱鍵時退回原有字句', missing.state.events[0].title === title && (choice !== 'wnPlan' || note.startsWith('請按現有紀錄建議下一批里程碑。')));
}
console.log('實際題目包樣本：' + JSON.stringify(sample));
for (const r of results) console.log((r.pass ? 'PASS ' : 'FAIL ') + r.name);
const passed = results.filter(r => r.pass).length; console.log(`${passed}/${results.length} passed`);
if (passed !== results.length) process.exitCode = 1;
