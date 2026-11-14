// 重交概覽的外殼接線；用法：node overview-merge-test.mjs <原型資料夾> <全新暫存輸出資料夾>。
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { assertTestOut } from '../lib/out-guard.mjs';

const [proto, out] = process.argv.slice(2), root = path.resolve(proto), target = assertTestOut(out);
if (fs.existsSync(target)) throw new Error('測試輸出資料夾必須是新名稱');
fs.mkdirSync(target, { recursive: true });
const load = name => import(pathToFileURL(path.join(root, name)).href);
const [sync, dash, ask, check, people, brain] = await Promise.all(['sync-ops.mjs', 'dash-lib.mjs', 'ask-lib.mjs', 'company-page-check.mjs', 'people-ops.mjs', 'brain-lib.mjs'].map(load));
const { applyChange } = await load('item-ops.mjs');
const { replaceNextAction } = await load('next-action-lib.mjs');
const names = createRequire(import.meta.url)(path.join(root, 'names.js'));
const source = fs.readFileSync(path.join(root, 'run.mjs'), 'utf8');
const part = (a, b) => { const start = source.indexOf(a), end = source.indexOf(b, start); if (start < 0 || end < 0) throw new Error('找不到外殼片段：' + a); return source.slice(start, end); };
const results = [], ok = (name, pass) => results.push({ name, pass: !!pass });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const clone = x => JSON.parse(JSON.stringify(x));
const row = (id, short) => ({ id, short, kind: 'real', event: { id: id + '-field', label: '事件', value: '', origin: 'ai' } });
const page = rows => ({ format: 'startup-os.proofread/0.1', page: { id: 'P2', revision: 1 }, company: { name: '公司' }, glance: { rows: [], status: { items: [] } }, path: { milestones: rows }, detail: { assumptions: [], rules: [], missing: [] } });
const milestone = (id, short, state = 'not_started', order = 1) => ({ id, short, state, order, lineId: 'main', pathStatus: 'confirmed' });
const base = (milestones = [], extra = {}) => ({ ledgerFrom: 'P1', milestones, company: { assumptions: [], actors: [] }, tasks: [], events: [], ...extra });
let serial = 0;
function fixture(state, { realActors = false } = {}) {
  const dir = path.join(target, 'case-' + ++serial); fs.mkdirSync(dir);
  const DIR = { company: path.join(dir, 'company'), ledger: path.join(dir, 'ledger'), replies: path.join(dir, 'replies') };
  for (const d of Object.values(DIR)) fs.mkdirSync(d);
  const STATE = path.join(DIR.ledger, 'state.json'), CONFIRMED = path.join(DIR.ledger, 'confirmed.json');
  const writeJSON = (file, obj) => fs.writeFileSync(file, JSON.stringify(obj));
  const readJSON = (file, fallback) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; } };
  if (state !== undefined) writeJSON(STATE, state);
  let id = 0; const logs = [];
  const ctx = { fs, path, ROOT: root, DIR, STATE, CONFIRMED, createRequire, structuredClone, Object, Set, Date,
    NAMES: names, U: names.ui, ...sync, ...dash, ...check, applyChange, replaceNextAction, pnorm: people.norm, writeJSON, readJSON,
    makeId: (prefix, opts = {}) => { let next; do { next = prefix + '-test-' + ++id; } while (opts.taken?.(next)); return next; },
    loadState: () => readJSON(STATE, {}), saveState: s => writeJSON(STATE, s), log: x => logs.push(x),
    localIso: () => '2026-11-13T10:00:00+00:00', todayIso: () => '2026-11-13', stamp: () => 'stamp-' + ++id,
    listOf: x => Array.isArray(x) ? x : [], gradeCompletes: () => false, intakeArchive: () => '',
    deriveActors: realActors ? brain.deriveActors : (_p, _m, actors) => actors, rhythmFromText: () => ({ interviewWeekday: 1 }), nextWeekday: () => '2026-11-16',
    clip: (s, n) => String(s || '').slice(0, n), pushEvent: (s, e) => s.events.push({ ...e, id: 'ev-' + (s.events.length + 1), at: '2026-11-13T10:00:00+00:00' }),
    INPROG: ['active', 'waiting', 'blocked'], proofreadHash: ask.proofreadHash, proofreadHashMatches: ask.proofreadHashMatches,
    parseFounderReply: text => { const parsed = JSON.parse(text); ctx.lastMachine = parsed.machine; return parsed; }, replyVia: x => x, archive() {}, step() {}, finish() {} };
  vm.createContext(ctx);
  const handler = part('async function handleProofread(', '  if (!ensureCanvasBase(page, c))') + '  return c;\n}\n';
  vm.runInContext(part('const MS_KEEP =', '// 交資料嘅封存資料夾') + part('function loadPage()', '// 證據級：') + part('function installPage(', '// 來源網址必須') + part('function ensureActive(', 'function secondProblem(') + handler + '\nthis.install = installPage; this.confirm = handleProofread; this.sync = syncLedger; this.page = loadPage;', ctx);
  return { ctx, logs, state: () => readJSON(STATE, null), confirmed: () => readJSON(CONFIRMED, null), page: () => ctx.page(),
    install: p => ctx.install(clone(p)),
    confirm: async (merge, overrides = {}) => { const p = ctx.page(); const machine = { confirmedAt: '2026-11-13T10:00:00+00:00', order: p.path.milestones.map(m => m.id), kinds: {}, edits: [], ...overrides, ...(merge === undefined ? {} : { merge }) }; writeJSON(path.join(DIR.replies, 'answer.json'), { ok: true, head: { kind: 'proofread', ref: p.page.id, hash: ask.proofreadHash(p), via: 'terminal' }, machine }); const c = await ctx.confirm({}, ['answer.json']); ctx.sync(); return c; } };
}

const b = fixture(base([milestone('m2', '訂戶試訂', 'active', 1), milestone('m3', '首批續訂', 'done', 2)], { tasks: [{ id: 't2', milestoneId: 'm2', status: 'planned' }] }));
b.install(page([row('m1', '工房簽約'), row('m2', '首批續訂')]));
const sample = clone(b.page().merge);
ok('B09 裝頁同名配回舊號並為有工作舊站出卡', b.page().path.milestones[1].id === 'm3' && sample.items.length === 1 && sample.items[0].key === 'ms:m2');
await b.confirm();
let bs = b.state();
ok('B09 按建議保留舊站、完成狀態及沒有同名重複', bs.milestones.find(m => m.id === 'm3').state === 'done' && bs.milestones.find(m => m.id === 'm2').state === 'not_started' && bs.milestones.find(m => m.id === 'm2').order > bs.milestones.find(m => m.id === 'm3').order && bs.milestones.filter(m => m.short === '首批續訂').length === 1);
ok('沒有回覆時採用建議', b.confirmed().merge['ms:m2'].choice === 'keep');
const first = JSON.stringify(bs); b.ctx.sync(); ok('同一份確認再次同步完全不變', JSON.stringify(b.state()) === first);
bs.milestones.find(m => m.id === 'm2').state = 'active'; fs.writeFileSync(path.join(b.ctx.DIR.ledger, 'state.json'), JSON.stringify(bs)); b.ctx.sync();
ok('日後改為進行中不被重播及不加待處理', b.state().milestones.find(m => m.id === 'm2').state === 'active' && !b.state().milestones.find(m => m.id === 'm2').pendingReview);
const savedChoices = clone(b.confirmed().merge), beforeResend = clone(b.state());
await b.confirm({ 'ms:m2': { choice: 'archive' } }); ok('重送不同合併答案沿用首次選擇及帳本', same(b.confirmed().merge, savedChoices) && same(b.state(), beforeResend));
await b.confirm(); ok('重送沒有合併答案沿用首次選擇及帳本', same(b.confirmed().merge, savedChoices) && same(b.state(), beforeResend));
ok('確認快照兩個分支均帶合併', same(ask.confirmedSnapshot(b.confirmed(), b.page()).merge, savedChoices) && same(ask.confirmedSnapshot(b.confirmed()).merge, savedChoices));
ok('沒有合併的確認快照不新增欄', !Object.hasOwn(ask.confirmedSnapshot({ pageId: 'P2', values: {} }, b.page()), 'merge'));
const t = fixture(base([milestone('m4', '舊站', 'active')], { tasks: [{ id: 't4', milestoneId: 'm4', status: 'planned' }], company: { assumptions: [], actors: [], nextExternalAction: { text: '跟進', milestoneId: 'm4', founderUpdatedAt: '2026-11-12' } } }));
t.install(page([row('m5', '新站')])); await t.confirm({ 'ms:m4': { choice: 'merge', into: 'm5' } });
ok('併入轉移工作、標記舊站及改掛下一動作', t.state().tasks.find(x => x.id === 't4').milestoneId === 'm5' && t.state().milestones.find(x => x.id === 'm4').supersededBy === 'm5' && t.state().company.nextExternalAction.milestoneId === 'm5');
const a = fixture(base([milestone('m2', '舊站', 'active'), milestone('m4', '另一舊站', 'active', 2)], { tasks: [{ id: 't2', milestoneId: 'm2' }, { id: 't4', milestoneId: 'm4' }] }));
a.install(page([row('m2', '新站'), row('m5', '第二新站')]));
const cards = a.page().merge.items, conflict = cards.find(item => item.key === 'ms:m2'), other = cards.find(item => item.key === 'ms:m4');
ok('同號新站不會出現在另一張卡的可併入目標', conflict.sameIdOnPage === 'm2' && !other.targets.some(target => target.id === conflict.sameIdOnPage) && other.targets.some(target => target.id === 'm5'));
await a.confirm({ 'ms:m2': { choice: 'archive' }, 'ms:m4': { choice: 'merge', into: 'm5' } }, { order: ['m5', 'm2'], orderProposed: ['m2', 'm5'], orderChanged: true, nextActionMilestone: 'm2', kinds: { m2: 'task', m5: 'real' }, kindsChanged: ['m2'], edits: [{ id: 'm2-field', value: '填寫' }] });
const ap = a.page(), ac = a.confirmed(), newid = ap.path.milestones[0].id, snap = ask.confirmedSnapshot(ac, ap);
ok('同號選歸檔後新站改號及舊站歸檔', newid !== 'm2' && a.state().milestones.find(m => m.id === 'm2').archivedBy === 'founder');
ok('改號後兩檔的 sameIdOnPage 一致', ac.merge['ms:m2'].sameIdOnPage === newid && ap.merge.items.find(item => item.key === 'ms:m2').sameIdOnPage === newid);
ok('種類及下一動作跟隨改號，另一張卡保留有效併入目標', ac.kinds[newid] === 'task' && ac.kindsChanged.includes(newid) && ac.nextActionMilestone === newid && ac.merge['ms:m4'].into === 'm5');
ok('改號後確認快照保留頁面及欄位編號', snap?.pageId === ap.page.id && snap.values['m2-field'] === '填寫' && snap.kinds[newid] === 'task' && snap.merge['ms:m4'].into === 'm5');
ok('創辦人次序及建議次序均換算編號，確認快照沿用創辦人次序', ac.orderChanged && same(ac.order, ['m5', newid]) && same(a.ctx.lastMachine.orderProposed, [newid, 'm5']) && same(snap.order, ['m5', newid]));
ok('帳本新站次序與創辦人所定相同', a.state().milestones.find(m => m.id === 'm5').order === 1 && a.state().milestones.find(m => m.id === newid).order === 2);
const beforeResendPage = clone(a.page()), beforeResendState = clone(a.state());
await a.confirm(undefined, { order: ac.order, orderProposed: [newid, 'm5'], orderChanged: true, nextActionMilestone: newid, kinds: ac.kinds, kindsChanged: ac.kindsChanged, edits: ac.edits });
ok('改號後不帶合併答案重送不再改號或重播合併', same(a.page(), beforeResendPage) && same(a.state(), beforeResendState) && same(a.confirmed().merge, ac.merge) && a.logs.includes('本輪合併已處理，沿用首次確認的選擇'));
const empty = fixture(base([], { ledgerFrom: '' })); empty.install(page([row('m1', '首站')])); ok('空帳本首次開局沒有合併', !Object.hasOwn(empty.page(), 'merge'));
const demo = fixture(base([milestone('m1', '示範')], { demo: true, ledgerFrom: '' })); demo.install(page([row('m1', '新站')])); ok('示範帳本不計合併', !Object.hasOwn(demo.page(), 'merge'));
const checked = check.checkCompanyPage(clone(b.page()), {}); ok('格式檢查保留合併欄', same(checked.page.merge, sample));

// 工作票 26：沿用反例腳本的情景資料。
const fld26 = (id, label, value = '') => ({ id, label, value, origin: 'ai' });
const row26 = (id, short, extra = {}) => ({ id, short, kind: 'real', event: fld26(id + '-ev', '事件'), target: fld26(id + '-tg', '目標日', extra.target || ''), ...extra.more });
const page26 = (id, rows, assumptions = []) => ({ format: 'startup-os.proofread/0.1', page: { id, revision: 1 }, company: { name: '公司' }, glance: { rows: [], status: { items: [] } }, path: { milestones: rows }, detail: { assumptions, rules: [], missing: [] } });
const ms26 = (id, short, state = 'not_started', order = 1, extra = {}) => ({ id, short, title: short, state, order, lineId: 'main', pathStatus: 'confirmed', ...extra });
const ledger26 = (milestones = [], extra = {}) => ({ ledgerFrom: 'P1', milestones, company: { assumptions: [], actors: [] }, tasks: [], events: [], ...extra });
const original1 = ledger26([ms26('m2', '訂戶試訂', 'active', 1), ms26('m3', '首批 續訂', 'done', 2, { doneAt: '2026-11-01', doneEvidence: ['archive/x'], history: [{ at: '2026-11-01', how: 'confirmed', by: 'founder' }] })], { tasks: [{ id: 't2', milestoneId: 'm2', status: 'planned' }] });
const f1 = fixture(original1); f1.install(page26('P2', [row26('m1', '工房簽約'), row26('m2', '首批續訂')])); await f1.confirm();
const actual1 = f1.state().milestones.find(m => m.id === 'm3'), old1 = original1.milestones[1];
ok('反例 1 簡稱空格差異保留完成狀態、日期、證據及原有歷史', actual1.state === 'done' && same(actual1.doneAt, old1.doneAt) && same(actual1.doneEvidence, old1.doneEvidence) && same(actual1.history.slice(0, old1.history.length), old1.history) && actual1.history.at(-1).source?.kind === 'overview');
const f2 = fixture(ledger26([ms26('m4', '舊名站', 'done', 1, { doneAt: '2026-11-02' }), ms26('m6', '另一舊站', 'not_started', 2)]));
f2.install(page26('P2', [row26('m5', '新名站'), row26('m7', '第二站')])); await f2.confirm({ 'ms:m4': { choice: 'merge', into: 'm5' } });
const s21 = f2.state(), bytes21 = fs.readFileSync(path.join(f2.ctx.DIR.ledger, 'state.json')), sync2 = f2.ctx.sync(), bytes22 = fs.readFileSync(path.join(f2.ctx.DIR.ledger, 'state.json'));
if (sync2 !== false || !bytes21.equals(bytes22)) {
  const other = f2.state(), diff = (x, y, p = '') => same(x, y) ? [] : x && y && typeof x === 'object' && typeof y === 'object' ? [...new Set([...Object.keys(x), ...Object.keys(y)])].flatMap(k => diff(x[k], y[k], p + '.' + k)) : [p + ':' + JSON.stringify(x) + '→' + JSON.stringify(y)];
  console.log('反例 2 差異：' + diff(s21, other).join('；') + '；同步返回：' + sync2);
}
const active21 = s21.milestones.filter(m => !m.archivedAt && !m.pendingReview && ['active', 'waiting', 'blocked'].includes(m.state));
ok('反例 2 併入後只有 m7 進行中', active21.length === 1 && active21[0].id === 'm7' && s21.milestones.find(m => m.id === 'm5').state === 'done');
ok('反例 2 首批工作狀態穩定，第二次回 false 且帳本逐位元不變', s21.tasks.find(t => t.id === 'md-m5')?.status === f2.state().tasks.find(t => t.id === 'md-m5')?.status && sync2 === false && bytes21.equals(bytes22));
// 工作票 26b：沿用反例 B7 的已完成舊站及真實名單推導。
for (const [label, newActor, pageActors] of [['另一人', '李小姐', false], ['另一人及頁面名單', '李小姐', true], ['沒有決策者', '', false], ['同一人', '陳先生', false]]) {
  const actorA = { id: 'ac-A', name: '陳先生', label: '陳先生', kind: 'customer', aliases: [], status: 'active', addedAt: '2026-10-01', fromMilestoneIds: ['m4'] };
  const old = ms26('m4', '舊名站', 'done', 1, { doneAt: '2026-11-02', actorName: '陳先生', doneCounterpartIds: ['ac-A'] });
  const f = fixture(ledger26([old, ms26('m6', '另一舊站', 'not_started', 2)], { company: { assumptions: [], actors: [actorA] } }), { realActors: true });
  const p = page26('P2', [row26('m5', '新名站', { more: newActor ? { actor: fld26('m5-ac', '決策者', newActor) } : {} }), row26('m7', '第二站')]);
  if (pageActors) p.detail.actors = { items: ['李小姐', '陳先生'].map((name, i) => ({ id: 'act-' + i, label: name, value: '', origin: 'ai' })) };
  f.install(p); await f.confirm({ 'ms:m4': { choice: 'merge', into: 'm5' } });
  const s = f.state(), a = s.company.actors.find(x => x.id === 'ac-A');
  const before = fs.readFileSync(path.join(f.ctx.DIR.ledger, 'state.json')), again = f.ctx.sync();
  ok('完成對象保留：' + label, same(s.milestones.find(m => m.id === 'm5').doneCounterpartIds, ['ac-A']));
  ok('名單關聯轉移並去重：' + label, a.fromMilestoneIds.filter(id => id === 'm5').length === 1 && !a.fromMilestoneIds.includes('m4'));
  ok('真實名單再次同步逐位元不變：' + label, again === false && before.equals(fs.readFileSync(path.join(f.ctx.DIR.ledger, 'state.json'))));
}
const f3 = fixture(ledger26([ms26('m4', '舊站', 'active', 1, { targetDate: '2026-12-20' })], { tasks: [{ id: 't4', milestoneId: 'm4', status: 'planned' }], targetOverride: { m4: '2026-12-20' }, targetOverrideBase: { m4: '2026-12-01' }, targetOverrideAt: { m4: '2026-11-10T09:00:00+00:00' } }));
f3.install(page26('P2', [row26('m5', '新站', { target: '2026-12-31' })])); await f3.confirm({ 'ms:m4': { choice: 'merge', into: 'm5' } });
const s31 = f3.state(), bytes31 = fs.readFileSync(path.join(f3.ctx.DIR.ledger, 'state.json')); f3.ctx.sync();
ok('反例 3 併入時轉移覆蓋、日期及新稿基準', s31.targetOverride.m5 === '2026-12-20' && s31.milestones.find(m => m.id === 'm5').targetDate === '2026-12-20' && s31.targetOverrideBase.m5 === '2026-12-31' && s31.targetOverrideAt.m5 === '2026-11-10T09:00:00+00:00');
ok('反例 3 併入後再次同步帳本不變', bytes31.equals(fs.readFileSync(path.join(f3.ctx.DIR.ledger, 'state.json'))));
f3.install(page26('P3', [row26('m5', '新站', { target: '2027-01-15' })])); await f3.confirm();
ok('反例 3 較新概覽改日期後移除覆蓋', !Object.hasOwn(f3.state().targetOverride, 'm5') && f3.state().milestones.find(m => m.id === 'm5').targetDate === '2027-01-15');
const edited3 = fixture(ledger26([ms26('m4', '舊站', 'active', 1, { targetDate: '2026-12-20' })], { tasks: [{ id: 't4', milestoneId: 'm4', status: 'planned' }], targetOverride: { m4: '2026-12-20' }, targetOverrideBase: { m4: '2026-12-01' }, targetOverrideAt: { m4: '2026-11-10T09:00:00+00:00' } }));
edited3.install(page26('P2', [row26('m5', '新站', { target: '2026-12-31' })]));
await edited3.confirm({ 'ms:m4': { choice: 'merge', into: 'm5' } }, { edits: [{ id: 'm5-tg', value: '2027-02-01' }] });
const es = edited3.state(), eb = fs.readFileSync(path.join(edited3.ctx.DIR.ledger, 'state.json'));
ok('同份確認改目標日優先，舊站三個旁表均移除', es.milestones.find(m => m.id === 'm5').targetDate === '2027-02-01' && ['targetOverride', 'targetOverrideBase', 'targetOverrideAt'].every(key => !Object.hasOwn(es[key], 'm4') && !Object.hasOwn(es[key], 'm5')));
ok('創辦人改日期後再次同步逐位元不變', edited3.ctx.sync() === false && eb.equals(fs.readFileSync(path.join(edited3.ctx.DIR.ledger, 'state.json'))));
const g3 = fixture(ledger26([ms26('m4', '舊站', 'active', 1, { targetDate: '2026-12-20' })], { targetOverride: { m4: '2026-12-20' }, targetOverrideBase: { m4: '2026-12-01' }, targetOverrideAt: { m4: '2026-11-10T09:00:00+00:00' } }));
g3.install(page26('P2', [row26('m5', '新站', { target: '2026-12-31' })])); await g3.confirm({ 'ms:m4': { choice: 'keep' } });
ok('反例 3 保留舊站時保留覆蓋及目標日', g3.state().targetOverride.m4 === '2026-12-20' && g3.state().milestones.find(m => m.id === 'm4').targetDate === '2026-12-20');
const f5 = fixture(undefined), draft5 = page26('P1', [row26('m1', '首站')]);
draft5.merge = { items: [{ key: 'ms:m1', kind: 'milestone', ledgerId: 'm1', title: '首站', status: '', progress: {}, sameIdOnPage: '', rec: 'archive', recWhy: 'noProgress', targets: [], recTarget: '' }], auto: { matched: [], archive: [] } };
const checked5 = check.checkCompanyPage(clone(draft5), { id: 'intake-x', revision: 1, preparedAt: '2026-11-13', ready: true, newDraft: true }); f5.install(checked5.ok ? checked5.page : draft5);
ok('反例 5 首次開局移除擬稿合併欄且不記讀檔錯誤', !Object.hasOwn(f5.page(), 'merge') && !f5.logs.some(l => /ENOENT|裝頁時計算合併未完成/.test(l)));
const f5b = fixture(ledger26([ms26('m1', '工房簽約', 'not_started', 1), ms26('m9', '創辦人停做的站', 'not_started', 2, { archivedAt: '2026-11-05', archivedBy: 'founder' })]));
const draft5b = page26('P2', [row26('m1', '工房簽約')]); draft5b.merge = { items: [{ key: 'ms:m9', kind: 'milestone', ledgerId: 'm9', title: '創辦人停做的站', status: '', progress: {}, sameIdOnPage: '', rec: 'keep', recWhy: 'hasProgress', targets: [], recTarget: '' }], auto: { matched: [], archive: [] } };
const checked5b = check.checkCompanyPage(clone(draft5b), { id: 'intake-x', revision: 2, preparedAt: '2026-11-13', ready: true, newDraft: true }); f5b.install(checked5b.ok ? checked5b.page : draft5b);
ok('反例 5b 計劃沒有合併時移除擬稿合併欄', !Object.hasOwn(f5b.page(), 'merge'));
for (const date of ['2026-11-10T09:00:00+00:00', '']) {
  const f = fixture(undefined, { realActors: true }), p = page([row('date-m', '測試站')]);
  p.glance.rows.push({ id: 'g5', plan: 'G5', label: '下一步', value: '聯絡客戶' });
  p.glance.status.items.push({ id: 'done', label: '已完成', value: 'did', milestone: 'date-m', origin: 'doc' });
  p.detail.assumptions = [{ id: 'assumption', label: '測試假設' }];
  p.detail.actors = { items: [{ id: 'person', label: '陳先生', actorKind: 'customer' }] };
  f.install(p);
  fs.writeFileSync(f.ctx.CONFIRMED, JSON.stringify({ pageId: f.page().page.id, confirmedAt: date, values: {}, order: ['date-m'] }));
  f.ctx.gradeCompletes = () => true; f.ctx.sync();
  const s = f.state(), expected = date.slice(0, 10), assumed = !date;
  const entries = [s.milestones[0]?.history?.at(-1), s.company.nextExternalAction, s.tasks.find(t => t.firstBatch), s.company.assumptions[0]];
  ok(date ? '延後同步仍用確認日' : '缺確認時間標記假定', entries.every(x => x && x.basisDate === expected && x.basisAssumed === assumed) && s.milestones[0].doneAt === expected && (!date || s.company.actors[0]?.addedAt === expected));
}
// 舊假設經正式概覽同步後，讀取視圖要用確認日；以後移除仍會自動停用。
const oldDated = { id: 'dated-old', text: '測試舊假設', grade: 'guess', history: [{ at: '2026-11-01', by: 'founder', how: 'update', field: 'text', from: '原假設', to: '測試舊假設', basisDate: '2026-11-01', basisAssumed: false, source: { kind: 'overview', id: 'P1' } }] };
const datedFixture = fixture(base([], { company: { assumptions: [oldDated], actors: [] } }));
const datedPage = page([row('dated-m', '站')]); datedPage.detail.assumptions = [{ id: 'dated-page', label: '測試舊假設' }];
datedFixture.install(datedPage); await datedFixture.confirm(undefined, { confirmedAt: '2026-11-10T09:00:00+00:00' });
const datedState = datedFixture.state(), datedRow = datedState.company.assumptions.find(x => x.id === 'dated-old');
const { itemList } = await load('item-ops.mjs');
const newer = { ...oldDated, history: [...oldDated.history, { at: '2026-11-13T10:00:00+00:00', by: 'founder', how: 'update', field: 'grade', from: 'guess', to: 'said', basisDate: '2026-11-13', basisAssumed: false, source: { kind: 'op', id: 'f02' } }] };
const newerFixture = fixture(base([], { company: { assumptions: [newer], actors: [] } }));
newerFixture.install(datedPage); await newerFixture.confirm(undefined, { confirmedAt: '2026-10-20T09:00:00+00:00' });
const newerState = newerFixture.state(), newerRow = newerState.company.assumptions.find(x => x.id === 'dated-old');
ok('正式概覽不覆蓋較新的創辦人依據', newerRow.history.length === 2 && itemList(newerState, { today: '2026-11-13' }).find(x => x.id === 'dated-old')?.basisDate === '2026-11-13');
const datedView = itemList(datedState, { today: '2026-11-13' }).find(x => x.id === 'dated-old');
ok('正式概覽更新舊假設後視圖讀取確認日', datedView?.basisDate === '2026-11-10' && datedView.basisAssumed === false && datedRow.history.at(-1).source?.kind === 'overview' && datedRow.history[0].basisDate === '2026-11-01');
const removed = page([row('dated-m', '站')]); removed.page.id = 'P3'; datedFixture.install(removed); await datedFixture.confirm();
ok('概覽來源歷史不阻擋舊假設自動停用', datedFixture.state().company.assumptions.find(x => x.id === 'dated-old')?.status === 'dropped');
for (const founderUpdatedAt of ['', '2026-11-12T10:00:00+00:00']) {
  const oldNext = { id: 'next-old', text: '舊動作', milestoneId: 'g5-m', pendingUpdate: true, basisFrom: 'in-old', history: [{ at: '2026-11-01', source: { kind: 'input', id: 'in-old' } }], ...(founderUpdatedAt ? { founderUpdatedAt } : {}) };
  const g5Fixture = fixture(base([milestone('g5-m', '站', 'active')], { company: { assumptions: [], actors: [], nextExternalAction: oldNext } }));
  const g5Page = page([row('g5-m', '站')]); g5Page.glance.rows.push({ id: 'g5-test', plan: 'G5', label: '下一步', value: '新動作' });
  g5Fixture.install(g5Page); await g5Fixture.confirm(undefined, { nextActionMilestone: 'g5-m', confirmedAt: '2026-11-13T10:00:00+00:00' });
  const actualNext = g5Fixture.state().company.nextExternalAction;
  if (founderUpdatedAt) ok('創辦人已更新時概覽不改下一步', same(actualNext, oldNext));
  else {
    const h = actualNext.history.at(-1);
    ok('概覽更新下一步保留編號及歷史、清除舊出處', actualNext.id === oldNext.id && actualNext.history[0].source.id === 'in-old' && h.at === '2026-11-13T10:00:00+00:00' && h.by === 'founder' && h.how === 'update' && h.field === 'text' && h.from === '舊動作' && h.to === '新動作' && h.outcome === 'superseded' && h.basisDate === '2026-11-13' && h.basisAssumed === false && h.source.kind === 'overview' && h.source.id === 'P2' && !Object.hasOwn(actualNext, 'pendingUpdate') && !Object.hasOwn(actualNext, 'basisFrom'));
    console.log('G5 歷史實例：' + JSON.stringify(h));
  }
}
// 概覽更換文字時清除舊動作的日期；只換里程碑時保留日期。
for (const changeText of [true, false]) {
  const oldNext = { id: 'next-dated', text: '舊動作', milestoneId: 'g5-a', date: '2026-11-20', cancelledAt: '2026-11-12', history: [{ field: 'text', to: '舊動作' }], pendingUpdate: true, basisFrom: 'old', minutesSource: { id: 'minutes-old', line: '舊來源' } };
  const f = fixture(base([milestone('g5-a', '甲', 'active'), milestone('g5-b', '乙', 'not_started', 2)], { company: { assumptions: [], actors: [], nextExternalAction: oldNext } }));
  const p = page([row('g5-a', '甲'), row('g5-b', '乙')]); p.glance.rows.push({ id: 'g5-dated', plan: 'G5', label: '下一步', value: changeText ? '新動作' : '舊動作' });
  f.install(p); await f.confirm(undefined, { nextActionMilestone: 'g5-b', confirmedAt: '2026-11-13T10:00:00+00:00' });
  const next = f.state().company.nextExternalAction;
  const removal = field => next.history.find(h => h.field === field && same(h.from, oldNext[field]) && h.to === null && h.source?.kind === 'overview' && h.source.id === 'P2' && h.basisDate === '2026-11-13' && h.basisAssumed === false);
  if (!changeText) ok('G5 文字不變只換里程碑仍清除待更新及舊依據', next.text === oldNext.text && next.milestoneId === 'g5-b' && ['pendingUpdate', 'basisFrom'].every(field => !Object.hasOwn(next, field) && !!removal(field) && next.history.filter(h => h.field === field && h.to === null).length === 1));
  ok(changeText ? 'G5 換新動作清除會議紀錄來源並留歷史' : 'G5 只換里程碑保留會議紀錄來源', changeText ? !Object.hasOwn(next, 'minutesSource') && !!removal('minutesSource') : same(next.minutesSource, oldNext.minutesSource));
  ok(changeText ? 'G5 換新動作清除舊日期及取消日期並保留歷史' : 'G5 只換里程碑保留日期', changeText ? !Object.hasOwn(next, 'date') && !Object.hasOwn(next, 'cancelledAt') && !!removal('date') && !!removal('cancelledAt') && next.id === oldNext.id && next.history[0].to === '舊動作' && next.history.some(h => h.field === 'text' && h.outcome === 'superseded') : next.date === oldNext.date && next.cancelledAt === oldNext.cancelledAt && !next.history.some(h => h.field === 'date' || h.field === 'cancelledAt'));
}
// 工作票 76：以批 5 資料裝頁，照建議確認後核對帳本及新編號。
const f76 = fixture(base([milestone('m1', '工房丙試供', 'done', 1), milestone('m2', '收款及寄送設定', 'not_started', 2), milestone('m3', '首月五十位訂戶', 'not_started', 3)], { tasks: [{ id: 'f76-task', milestoneId: 'm2', status: 'planned' }] }));
f76.install(page([row('m1', '工房丙完成兩批試供'), row('m2', '批發咖啡店試賣'), row('m3', '首十間咖啡店訂購')]));
const f76Cards = clone(f76.page().merge.items);
for (const [id, rec, why, target] of [['m1', 'merge', 'sameId', 'm1'], ['m2', 'keep', 'hasProgress', ''], ['m3', 'archive', 'noProgress', '']]) {
  const card = f76Cards.find(x => x.key === `ms:${id}`);
  ok(`工作票 76 裝頁 ${id} 建議`, card?.rec === rec && card.recWhy === why && card.recTarget === target && card.sameIdOnPage === id);
}
await f76.confirm();
const f76State = f76.state(), f76Page = f76.page();
const f76New2 = f76Page.path.milestones.find(m => m.short === '批發咖啡店試賣')?.id, f76New3 = f76Page.path.milestones.find(m => m.short === '首十間咖啡店訂購')?.id;
const f76Old2 = f76State.milestones.find(m => m.id === 'm2'), f76Old3 = f76State.milestones.find(m => m.id === 'm3'), f76Old1 = f76State.milestones.find(m => m.id === 'm1');
ok('工作票 76 照建議保留舊 m2 及其工作', f76Old2?.short === '收款及寄送設定' && !f76Old2.archivedAt && f76State.tasks.find(t => t.id === 'f76-task')?.milestoneId === 'm2');
ok('工作票 76 兩個新站均另獲不同編號', !!f76New2 && !!f76New3 && f76New2 !== f76New3 && !['m2', 'm3'].includes(f76New2) && !['m2', 'm3'].includes(f76New3) && f76State.milestones.some(m => m.id === f76New2) && f76State.milestones.some(m => m.id === f76New3));
ok('工作票 76 舊 m3 歸檔並保留紀錄', f76Old3?.short === '首月五十位訂戶' && !!f76Old3.archivedAt && f76Old3.archivedBy === 'founder' && !f76Old3.supersededBy);
const f76Restored = dash.applyFounderOps(clone(f76State), [{ id: 'f76-restore', op: 'milestoneRestore', target: 'm3', at: '2026-11-14T10:00:00+00:00' }]).milestones.find(m => m.id === 'm3');
ok('工作票 76 已歸檔舊 m3 可取回', f76Restored?.short === '首月五十位訂戶' && !f76Restored.archivedAt && !f76Restored.archivedBy);
ok('工作票 76 舊 m1 併入後仍為已完成', f76Old1?.short === '工房丙完成兩批試供' && f76Old1.state === 'done');
console.log('工作票 76 實測：' + JSON.stringify({ cards: f76Cards.map(({ key, rec, recWhy, recTarget }) => ({ key, rec, recWhy, recTarget })), taskMilestoneId: f76State.tasks.find(t => t.id === 'f76-task')?.milestoneId, newIds: [f76New2, f76New3] }));
// 工作票 76b：創辦人自行確認同號併入，保留原有歷史並記下改名。
const f76b = fixture(base([{ ...milestone('m2', '收款及寄送設定', 'active'), history: [{ field: 'note', to: '原有紀錄' }] }]));
f76b.install(page([row('m2', '批發咖啡店試賣')]));
await f76b.confirm({ 'ms:m2': { choice: 'merge', into: 'm2' } });
const f76bM = f76b.state().milestones.find(m => m.id === 'm2'), f76bHistory = f76bM.history || [];
const f76bRename = f76bHistory.findLast(h => h.field === 'short');
ok('76b 自選同號併入記下完整改名歷史', f76bM.short === '批發咖啡店試賣' && f76bHistory[0]?.to === '原有紀錄' && f76bRename?.at === '2026-11-13T10:00:00+00:00' && f76bRename.by === 'founder' && f76bRename.how === 'update' && f76bRename.field === 'short' && f76bRename.from === '收款及寄送設定' && f76bRename.to === '批發咖啡店試賣' && f76bRename.basisDate === '2026-11-13' && f76bRename.basisAssumed === false && f76bRename.source?.kind === 'overview' && f76bRename.source.id === 'P2');
ok('76b 改名紀錄排在原有歷史之後', f76bHistory.findIndex(h => h.field === 'short') > 0);
f76b.ctx.sync();
ok('76b 同頁再次同步不重複改名歷史', f76b.state().milestones.find(m => m.id === 'm2').history?.filter(h => h.field === 'short' && h.from === '收款及寄送設定' && h.to === '批發咖啡店試賣' && h.source?.id === 'P2').length === 1);
// 即使舊帳本已含同頁同欄同值，重新處理也不重複加入。
const f76bDuplicate = fixture(base([{ ...milestone('m2', '收款及寄送設定', 'active'), history: [{ field: 'short', from: '收款及寄送設定', to: '批發咖啡店試賣', source: { kind: 'overview', id: 'P2' } }] }]));
f76bDuplicate.install(page([row('m2', '批發咖啡店試賣')]));
await f76bDuplicate.confirm({ 'ms:m2': { choice: 'merge', into: 'm2' } });
ok('76b 已有同頁同欄同值不重複加入', f76bDuplicate.state().milestones.find(m => m.id === 'm2').history.filter(h => h.field === 'short' && h.source?.id === 'P2').length === 1);
// 批 5 新稿重放：舊名、工作、歸檔及新編號均須可讀回。
const p2 = fixture(base([milestone('m1', '工房丙試供', 'done', 1), milestone('m2', '收款及寄送設定', 'active', 2), milestone('m3', '首月五十位訂戶', 'not_started', 3), milestone('m4', '首次自動扣款', 'not_started', 4), milestone('m5', '兩月續訂', 'not_started', 5)], { tasks: [{ id: 'td-p2', title: '與工房丙試做掛耳包', milestoneId: 'm2', status: 'planned', dueAt: '2026-12-05' }] }));
const p2Rows = [['m1', '工房丙完成兩批試供', '工房丙完成兩批試供'], ['m2', '批發咖啡店試賣', '有咖啡店付款購買試賣貨品'], ['m3', '首十間咖啡店訂購', '首十間咖啡店訂購']].map(([id, short, event]) => { const r = row(id, short); r.event.value = event; return r; });
p2.install(page(p2Rows));
const p2Cards = clone(p2.page().merge.items);
ok('76b p2 Zero 建議 m1 併入', p2Cards.find(c => c.key === 'ms:m1')?.rec === 'merge' && p2Cards.find(c => c.key === 'ms:m1')?.recTarget === 'm1');
// 確認前已有的工作；確認後系統為新里程碑自動建立的「補資料」工作不在此列。
const p2TasksBefore = new Set((p2.state().tasks || []).map(t => t.id));
await p2.confirm();
const p2State = p2.state(), p2Ms = p2State.milestones, p2Old = id => p2Ms.find(m => m.id === id), p2New = short => p2Ms.find(m => m.short === short);
ok('76b p2 舊 m2 在路線且工作仍掛舊編號', p2Old('m2')?.short === '收款及寄送設定' && !p2Old('m2').archivedAt && p2State.tasks.find(t => t.id === 'td-p2')?.milestoneId === 'm2');
ok('76b p2 舊 m3、m4、m5 均歸檔保留', [['m3', '首月五十位訂戶'], ['m4', '首次自動扣款'], ['m5', '兩月續訂']].every(([id, short]) => p2Old(id)?.short === short && !!p2Old(id).archivedAt));
ok('76b p2 新站使用新編號且沒有舊工作掛入', p2TasksBefore.has('td-p2') && ['批發咖啡店試賣', '首十間咖啡店訂購'].every(short => { const m = p2New(short); return m && !['m1', 'm2', 'm3', 'm4', 'm5'].includes(m.id) && !p2State.tasks.some(t => t.milestoneId === m.id && p2TasksBefore.has(t.id)); }) && p2New('批發咖啡店試賣').id !== p2New('首十間咖啡店訂購').id);
ok('76b p2 舊 m1 併入並記改名', p2Old('m1')?.short === '工房丙完成兩批試供' && p2Old('m1').state === 'done' && p2Old('m1').history?.some(h => h.field === 'short' && h.from === '工房丙試供' && h.to === '工房丙完成兩批試供' && h.source?.kind === 'overview' && h.source.id === 'P2'));
console.log('工作票 76b p2 實測：' + JSON.stringify({ milestones: p2Ms.map(m => ({ id: m.id, short: m.short, archived: !!m.archivedAt })), taskMilestoneId: p2State.tasks.find(t => t.id === 'td-p2')?.milestoneId }));
console.log('實際裝頁樣本：' + JSON.stringify(sample));
// 工作票 80：沿用外殼重交、創辦人取回及同頁重播的實際路徑。
const f80 = fixture(base([milestone('f80-old', '舊站')]));
f80.install(page([row('f80-new', '新站')]));
await f80.confirm();
const f80Archived = f80.state().milestones.find(m => m.id === 'f80-old');
ok('工作票 80 重交概覽後舊站自動歸檔', f80Archived?.archivedBy === 'overview' && !!f80Archived.archivedAt);
const f80RestoredState = dash.applyFounderOps(f80.state(), [{ id: 'f80-restore', op: 'milestoneRestore', target: 'f80-old', at: '2026-11-14T10:00:00Z' }]);
fs.writeFileSync(path.join(f80.ctx.DIR.ledger, 'state.json'), JSON.stringify(f80RestoredState));
f80.ctx.sync(); f80.ctx.sync();
const f80After = f80.state().milestones.find(m => m.id === 'f80-old');
ok('工作票 80 取回後外殼同步兩次仍在有效路線', sync.activeMilestones(f80.state().milestones).some(m => m.id === 'f80-old') && !f80After?.archivedAt && !f80After?.pendingReview);
for (const r of results) console.log((r.pass ? 'PASS ' : 'FAIL ') + r.name);
console.log(results.filter(r => r.pass).length + '/' + results.length + ' passed');
if (results.some(r => !r.pass)) process.exitCode = 1;
