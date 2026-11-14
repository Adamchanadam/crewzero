// 核對改計劃的整理與兩條套用路線；使用真實帳本變更函數。
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
const [protoArg, outArg] = process.argv.slice(2);
assert(protoArg && outArg);
const proto = path.resolve(protoArg), out = path.resolve(outArg);
assert(!fs.existsSync(out)); fs.mkdirSync(out, { recursive: true });
const { applyChange } = await import(pathToFileURL(path.join(proto, 'item-ops.mjs')));
const { milestonesFromPage } = await import(pathToFileURL(path.join(proto, 'dash-lib.mjs')));
const source = fs.readFileSync(path.join(proto, 'run.mjs'), 'utf8');
const section = (a, b) => { const i = source.indexOf(a), j = source.indexOf(b, i); assert(i >= 0 && j > i); return source.slice(i, j); };
const copy = x => structuredClone(x);
const initial = () => ({ milestones: [{ id: 'm1', short: '起步', event: '開始', order: 1, pathStatus: 'confirmed' }, { id: 'm2', short: '完成', event: '結束', order: 2, pathStatus: 'confirmed' }], company: { assumptions: [], actors: [] }, tasks: [], events: [] });
let state, page, confirmed, entries, logs;
function reset(overview = false) {
  state = initial(); if (overview) state.ledgerFrom = 'page1';
  page = { path: { milestones: state.milestones.map(m => ({ id: m.id, short: m.short, event: { id: m.id + '-e', value: m.event } })) } };
  confirmed = { order: ['m1', 'm2'], values: {} }; entries = []; logs = [];
}
const ctx = { STATE: 'state', CONFIRMED: 'confirmed', DIR: { company: out }, path,
  fs: { mkdirSync() {}, copyFileSync() {} }, NAMES: { field: {} }, U: { routeOrder: '路線次序' },
  currentRoute: () => state.milestones.filter(m => m.pathStatus === 'confirmed').sort((a,b) => a.order-b.order).map(m => ({ id: m.id, name: m.short })),
  readJSON: key => copy(key === 'state' ? state : confirmed), loadState: () => copy(state), loadPage: () => copy(page),
  saveState: s => { state = copy(s); }, writeJSON: (key, value) => { if (key === 'confirmed') confirmed = copy(value); else page = copy(value); },
  syncLedger: () => { state.milestones = milestonesFromPage(page, confirmed); },
  applyChange, makeId: (prefix, { taken }) => { let n = 1; while (taken(prefix + '-' + n)) n++; return prefix + '-' + n; },
  todayIso: () => '2026-11-14', localIso: () => '2026-11-14T12:00:00Z', stamp: () => 'test',
  pushEvent: (s, e) => s.events.push(e), addEvent: e => state.events.push(e), appendLog: (_d, es) => entries.push(...es), log: s => logs.push(s)
};
// 提供正式名稱規則及說明文字，令抽出的函數使用與正式程式相同的依賴。
ctx.pnorm = (await import(pathToFileURL(path.join(proto, 'people-ops.mjs')))).norm;
ctx.NAMES = (await import(pathToFileURL(path.join(proto, 'names.js')))).default;
vm.createContext(ctx);
vm.runInContext(section('function markRequest(', '// 改次序／加一站、臨時工作：') + '\n' + section('function applyOrder(', '/* ---------- 免除 AI 腔') + '\nthis.mark = markRequest; this.apply = applyOrder;', ctx);
const add = [{ short: '咖啡試賣', event: '咖啡店開始試賣', witness: '店主', evidence: '照片', deliveryCondition: '開始銷售', targetDate: '2026-12-01' }, { short: '十店訂購', event: '十間咖啡店訂購', witness: '經理', evidence: '訂單', deliveryCondition: '收到十份訂單' }];
const proposal = (order, additions) => ({ id: 'pack', title: '改計劃', questions: [{ id: 'q', options: [{ text: '採用', apply: { order, add: additions } }] }] });
const mark = p => ctx.mark({ id: 'run', noteType: 'order', ref: 'note' }, {}, [p]);
const apply = p => ctx.apply(p, { answers: { q: { value: '採用' } } }, { id: 'run' });
let passed = 0, total = 0;
function check(name, fn) { total++; try { fn(); passed++; console.log('PASS ' + name); } catch (e) { console.log('FAIL ' + name + '：' + e.message); } }
for (const overview of [false, true]) check(overview ? '公司概覽兩項' : '直接帳本兩項', () => {
  reset(overview); const p = proposal(['m1', 'new', 'm2', 'new'], add); mark(p);
  assert(Array.isArray(p.questions[0].options[0].apply?.add));
  const result = apply(p), route = state.milestones.slice().sort((a,b) => a.order-b.order);
  assert.deepEqual(route.map(m => m.short), ['起步', '咖啡試賣', '完成', '十店訂購']);
  assert.deepEqual(route.map(m => m.event), ['開始', '咖啡店開始試賣', '結束', '十間咖啡店訂購']);
  assert.notEqual(route[1].id, route[3].id); assert(result.includes('起步 → 咖啡試賣 → 完成 → 十店訂購'));
  assert.equal(state.events.at(-1).title, '新增 2 個里程碑：咖啡試賣、十店訂購；路線次序已更新');
  assert(entries.at(-1).answer.includes('新增 2 個里程碑：咖啡試賣、十店訂購；路線次序已更新'));
  if (overview) { assert.equal(confirmed.values[route[1].id + '-w'], '店主'); assert.equal(confirmed.values[route[3].id + '-p'], '訂單'); }
  console.log('路線：' + route.map(m => `${m.short}(${m.id})`).join(' → '));
});
check('舊單一物件', () => { reset(); const p = proposal(['m1','new','m2'], add[0]); mark(p); assert(Array.isArray(p.questions[0].options[0].apply.add)); apply(p); assert.equal(state.events.at(-1).title, '新增一個里程碑：咖啡試賣；路線次序已更新'); });
for (const [name, order, additions] of [['數目不符', ['m1','new','m2'], add], ['簡稱重複', ['m1','new','m2','new'], [add[0], add[0]]], ['已有簡稱', ['m1','new','m2'], [{...add[0], short:'起步'}]], ['現有編號重複', ['m1','new','m1'], [add[0]]]]) check(name, () => { reset(); const p = proposal(order, additions); mark(p); const o = p.questions[0].options[0]; assert.equal(o.apply, undefined); assert(o.note.includes('只會記錄')); assert(logs.length); });
// 乙 84b（主線 08:3x 批）：同名只比對有效里程碑，與已停做里程碑同名的新里程碑照加。
check('已停做里程碑同名照加', () => { reset(); state.milestones.push({id:'old', short:'舊站', pathStatus:'retired', order:3}); const p = proposal(['m1','new','m2'], [{...add[0], short:'舊站'}]); mark(p); assert.ok(p.questions[0].options[0].apply); });
check('純改次序整理為空陣列', () => { reset(); const p = proposal(['m2','m1'], undefined); mark(p); assert(Array.isArray(p.questions[0].options[0].apply.add)); assert.equal(p.questions[0].options[0].apply.add.length, 0); apply(p); assert.equal(state.events.at(-1).title, '路線次序已更新'); });
check('已用編號不重複分配', () => { reset(); state.tasks.push({id:'ms-1'}); const p = proposal(['m1','new','m2','new'], add); mark(p); apply(p); assert.deepEqual(state.milestones.filter(m => m.id.startsWith('ms-')).map(m => m.id).sort(), ['ms-2','ms-3']); });
check('公司概覽舊包直接套用', () => { reset(true); const p = proposal(['m1','new','m2'], add[0]); apply(p); assert(state.milestones.some(m => m.short === '咖啡試賣' && m.event === '咖啡店開始試賣')); });
check('缺少事件不可套用', () => { reset(); const p = proposal(['m1','new','m2'], [{...add[0], event:' '}]); mark(p); assert.equal(p.questions[0].options[0].apply, undefined); });
check('舊包直接套用', () => { reset(); const p = proposal(['m1','new','m2'], add[0]); apply(p); assert(state.milestones.some(m => m.short === '咖啡試賣')); });
// 核對停用及待審名稱、正規化與整頁欄位編號。
for (const [label, record] of [
  ['已歸檔', { archivedAt: '2026-01-01' }],
  ['已停做', { pathStatus: 'retired' }],
  ['待審', { pendingReview: true }]
]) check(label + '同名可以新增', () => {
  reset(); state.milestones.push({ id: 'old', short: '舊站', ...record });
  const p = proposal(['m1', 'new', 'm2'], [{ ...add[0], short: '舊站' }]); mark(p);
  assert(p.questions[0].options[0].apply); apply(p);
  assert(state.milestones.some(m => m.id !== 'old' && m.short === '舊站'));
});
const rejectedMessage = '這個選項的路線資料未能通過核對（例如新里程碑與現有里程碑同名，或次序未齊），確認後只會記錄你的選擇，不會改動路線；如仍要修改，請在頁頂「交給 Zero」再說明一次。';
for (const [label, setup, short] of [
  ['大小寫不同', () => { state.milestones[0].short = 'Cafe'; }, 'cAFE'],
  ['中間空白不同', () => { state.milestones[0].short = '試賣'; }, '試 賣'],
  ['頁面獨有', () => { page.path.milestones.push({ id: 'page-only', short: '頁面另站' }); }, '頁 面另站']
]) check(label + '同名退回並說明', () => {
  reset(); setup(); const p = proposal(['m1', 'new', 'm2'], [{ ...add[0], short }]); mark(p);
  const o = p.questions[0].options[0]; assert.equal(o.apply, undefined); assert.equal(o.note, rejectedMessage);
});
check('新增項目之間正規化同名退回', () => {
  reset(); const p = proposal(['m1', 'new', 'm2', 'new'], [{ ...add[0], short: 'Cafe' }, { ...add[1], short: ' C A F E ' }]); mark(p);
  assert.equal(p.questions[0].options[0].apply, undefined); assert.equal(p.questions[0].options[0].note, rejectedMessage);
});
for (const overview of [false, true]) for (const source of ['頁面欄位', '確認值', '帳本其他紀錄', '頁面里程碑']) check((overview ? '公司概覽' : '直接帳本') + source + '編號避撞及保留確認值', () => {
  reset(overview); confirmed.values['ms-1-e'] = '原事件';
  if (source === '頁面欄位') page.other = { id: 'ms-1-e', label: '舊欄位', value: '原事件' };
  if (source === '確認值') { delete confirmed.values['ms-1-e']; confirmed.values['ms-1-w'] = '原見證'; }
  if (source === '帳本其他紀錄') { delete confirmed.values['ms-1-e']; state.events.push({ id: 'ms-1-p' }); }
  if (source === '頁面里程碑') { delete confirmed.values['ms-1-e']; page.path.milestones.push({ id: 'ms-1', short: '另站' }); }
  const before = copy(confirmed.values), p = proposal(['m1', 'new', 'm2'], [add[0]]); mark(p); apply(p);
  assert(state.milestones.some(m => m.short === add[0].short && m.id !== 'ms-1'));
  for (const [key, value] of Object.entries(before)) assert.equal(confirmed.values[key], value);
});
for (const overview of [false, true]) check((overview ? '公司概覽' : '直接帳本') + '舊站事件欄位避撞', () => {
  reset(overview); page.path.milestones[0].event.id = 'ms-1-e';
  page.path.milestones[0].event.value = '原事件'; confirmed.values['ms-1-e'] = '原事件';
  const p = proposal(['m1', 'new', 'm2'], [add[0]]); mark(p); apply(p);
  assert(state.milestones.some(m => m.short === add[0].short && m.id !== 'ms-1'));
  assert.equal(confirmed.values['ms-1-e'], '原事件');
  assert.equal(page.path.milestones[0].event.id, 'ms-1-e');
  if (overview) assert.equal(state.milestones.find(m => m.id === 'm1').event, '原事件');
});
// 頁面仍保留舊站時，同編號帳本紀錄決定名稱是否有效。
for (const [label, record] of [
  ['已停做', { pathStatus: 'retired' }],
  ['已歸檔', { archivedAt: '2026-01-01' }],
  ['待審', { pendingReview: true }]
]) check('頁面保留' + label + '里程碑同名照加', () => {
  reset(); state.milestones.push({ id: 'old', short: '舊站', ...record });
  page.path.milestones.push({ id: 'old', short: '舊站' });
  const p = proposal(['m1', 'new', 'm2'], [{ ...add[0], short: '舊站' }]); mark(p);
  assert(p.questions[0].options[0].apply); apply(p);
  assert(state.milestones.some(m => m.id !== 'old' && m.short === '舊站'));
});
check('頁面獨有里程碑同名仍退回', () => {
  reset(); page.path.milestones.push({ id: 'page-only', short: '頁面站' });
  const p = proposal(['m1', 'new', 'm2'], [{ ...add[0], short: '頁面站' }]); mark(p);
  assert.equal(p.questions[0].options[0].apply, undefined);
});
check('頁面保留有效里程碑名稱仍退回', () => {
  reset(); state.milestones.push({ id: 'active', short: '帳本站' });
  page.path.milestones.push({ id: 'active', short: '頁面站' });
  const p = proposal(['m1', 'new', 'm2'], [{ ...add[0], short: '頁面站' }]); mark(p);
  assert.equal(p.questions[0].options[0].apply, undefined);
});
console.log(`${passed}/${total} passed`); if (passed !== total) process.exitCode = 1;
