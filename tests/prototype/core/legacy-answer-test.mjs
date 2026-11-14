// 舊題目包作答與現行字句的帳本結果對照；不啟動伺服器。
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { assertTestOut } from '../lib/out-guard.mjs';

const [proto, out] = process.argv.slice(2), root = path.resolve(proto);
const target = assertTestOut(out);
if (fs.existsSync(target)) throw new Error('測試輸出資料夾必須是新名稱');
fs.mkdirSync(target, { recursive: true });
const NAMES = createRequire(import.meta.url)(path.join(root, 'names.js'));
const ROLES = await import(pathToFileURL(path.join(root, 'roles-ops.mjs')).href);
// 0.45.0 B10：applyOrder 經統一寫入 applyChange，替身要提供真函數。
const ITEMS = await import(pathToFileURL(path.join(root, 'item-ops.mjs')).href);
const source = fs.readFileSync(path.join(root, 'run.mjs'), 'utf8');
const part = (a, b) => { const start = source.indexOf(a), end = source.indexOf(b, start); if (start < 0 || end < 0) throw new Error('找不到測試片段：' + a); return source.slice(start, end); };
let aliases;
try { aliases = await import(pathToFileURL(path.join(root, 'answer-alias.mjs')).href); }
catch (e) {
  if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e;
  aliases = { LEGACY_TEXT: {}, isAnswer: (v, k, n) => v === k.split('.').reduce((o, p) => o?.[p], n), answerKeyOf: () => '' };
}
const { LEGACY_TEXT, isAnswer, answerKeyOf } = aliases;
const results = [], ok = (name, pass) => results.push({ name, pass: !!pass });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const now = '2026-11-13T10:00:00+00:00';
function world() {
  let state = { milestones: [{ id: 'm1', short: '甲', order: 1, state: 'active', pathStatus: 'confirmed' }, { id: 'm2', short: '乙', order: 2, state: 'not_started', pathStatus: 'confirmed' }], company: { actors: [] }, rolesSync: {}, tasks: [], events: [] };
  const ctx = { NAMES, U: NAMES.ui, ROLES, isAnswer, answerKeyOf, STATE: 'state', DIR: {}, applyChange: ITEMS.applyChange,
    loadState: () => state, saveState: s => { state = s; }, readJSON: () => state,
    // 0.45.0 applyOrder 讀公司概覽避開編號；本測試沒有公司概覽，等同 page.json 不存在
    loadPage: () => null, CONFIRMED: 'confirmed',
    activeMilestones: ms => ms.filter(m => !m.archivedAt && !m.pendingReview && m.pathStatus !== 'retired'),
    currentRoute: () => state.milestones.filter(m => m.pathStatus === 'confirmed').sort((a, b) => a.order - b.order),
    localIso: () => now, todayIso: () => '2026-11-13', makeId: () => 'ms-new',
    pushEvent: (s, e) => s.events.push(e), appendLog() {}, step() {}, finish: (run, status) => { run.state = status; },
    founderUpdatedAfter: () => false, replySubmittedAt: () => now, mixSpace: s => s,
    openRolesPack: () => false, placeRolesBatch: () => null };
  vm.createContext(ctx);
  vm.runInContext(part('function applyOrder(', '/* ---------- 免除 AI 腔') + part('function handleRetireAnswer(', '// 訪問紀錄') + part('const INPROG =', 'function takeOpenSecond(') + part('function handleSecondAnswer(', 'function handleStopAnswer(') + part('function handleRolesAnswer(', '// 成員離開（Z52）') + '\nthis.retire = handleRetireAnswer; this.second = handleSecondAnswer; this.roles = handleRolesAnswer;', ctx);
  return { ctx, state: () => state };
}
function retirement(value) {
  const w = world(), run = {};
  w.ctx.retire(run, { id: 'p', rhythm: { milestoneId: 'm1' } }, { answers: { retire: { value } } });
  return w.state();
}
function second(value) {
  const w = world(), run = {};
  w.ctx.second(run, { id: 'p', rhythm: { milestoneId: 'm2' } }, { answers: { open: { value } } });
  return w.state();
}
const retireOld = retirement('撤回這一站'), retireNew = retirement(NAMES.ui.retireYes);
ok('撤回：新舊答案同樣撤回，帳本一致', same(retireOld, retireNew) && retireOld.milestones[0].pathStatus === 'retired' && retireOld.events.length === 1);
const keepOld = retirement('保留這一站'), keepNew = retirement(NAMES.ui.retireNo);
ok('保留：新舊答案同樣保留，帳本一致', same(keepOld, keepNew) && keepOld.milestones[0].pathStatus === 'confirmed' && keepOld.events.length === 0);
const secondOld = second('開始，兩站並行'), secondNew = second(NAMES.ui.secondYes);
ok('第二個里程碑：新舊答案同樣開始，帳本一致', same(secondOld, secondNew) && secondOld.milestones[1].state === 'active' && secondOld.events.length === 1);

function roleStation(yesText, noText, accept) {
  const w = world(), run = { id: 'r' };
  const q1 = { id: 'q1', options: [{ text: yesText, apply: { order: ['m1', 'm2', 'new'], add: { short: '新項目', event: '完成' } } }, { text: noText, apply: { keep: true } }] };
  const q2 = { id: 'q2', options: [{ text: '採用崗位', apply: { op: 'roleAccept', card: { title: '策劃', mission: '規劃', milestoneIds: ['new'] } } }, { text: '不要崗位', apply: { op: 'roleDecline' } }] };
  const pack = { id: 'p', rolesSync: { kind: 'addRole' }, questions: [q1, q2] };
  w.ctx.roles(run, pack, { answers: { q1: { value: accept ? yesText : noText }, q2: { value: '採用崗位' } } });
  return w.state();
}
for (const accept of [true, false]) {
  const old = roleStation('加這一站', '不加這一站', accept), current = roleStation(NAMES.ui.role_addStationYes, NAMES.ui.role_addStationNo, accept);
  ok('崗位題' + (accept ? '加入' : '不加入') + '：新舊題包帳本一致', same(old, current) && old.milestones.some(m => m.id === 'ms-new') === accept);
}

const entries = Object.entries(LEGACY_TEXT);
ok('對照表非空', entries.length > 0);
for (const [key, values] of entries) {
  const current = key.split('.').reduce((o, p) => o?.[p], NAMES);
  ok(key + '：舊字、現字及無關文字', Array.isArray(values) && values.length > 0 && values.every(v => isAnswer(v, key, NAMES)) && isAnswer(current, key, NAMES) && !isAnswer('無關的答案', key, NAMES) && answerKeyOf(values[0], [key], NAMES) === key);
}
ok('不存在的鍵及無關選項不相符', !isAnswer(undefined, 'ui.不存在', NAMES) && !isAnswer('無關的答案', 'constructor', NAMES) && answerKeyOf('無關的答案', ['ui.retireYes', 'ui.secondYes'], NAMES) === '');
ok('多個候選鍵按新舊文字識別', answerKeyOf('開始，兩站並行', ['ui.retireYes', 'ui.secondYes'], NAMES) === 'ui.secondYes' && answerKeyOf(NAMES.ui.retireYes, ['ui.secondYes', 'ui.retireYes'], NAMES) === 'ui.retireYes');

// 從選項、預設值和答案比對用法取得鍵；不把所有顯示文字都當成答案。
function scanAnswerText(text, keys) {
  const ref = String.raw`(?:U\.[\w$]+|NAMES\.[\w$]+\.[\w$]+|N\.ui\.[\w$]+|(?:NAMES|ctx)\.t\(\s*(?:['"][\w$]+['"]|[^?(),\n]+\?\s*['"][\w$]+['"]\s*:\s*['"][\w$]+['"]))`;
  const addRefs = part => {
    for (const m of part.matchAll(/\bU\.([\w$]+)|\bNAMES\.([\w$]+)\.([\w$]+)|\bN\.ui\.([\w$]+)|\b(?:NAMES|ctx)\.t\(\s*['"]([\w$]+)['"]/g)) keys.add(m[1] ? 'ui.' + m[1] : m[2] ? m[2] + '.' + m[3] : 'ui.' + (m[4] || m[5]));
    for (const m of part.matchAll(/\b(?:NAMES|ctx)\.t\(\s*[^?(),\n]+\?\s*['"]([\w$]+)['"]\s*:\s*['"]([\w$]+)['"]/g)) { keys.add('ui.' + m[1]); keys.add('ui.' + m[2]); }
  };
  // 略過首個參數內的括號與字串，避免把巢狀呼叫的逗號當成參數分隔。
  for (const call of text.matchAll(/\b(isAnswer|answerKeyOf)\s*\(/g)) {
    let depth = 0, quote = '', start = call.index + call[0].length, second = -1;
    for (let i = start; i < text.length; i++) {
      const c = text[i];
      if (quote) { if (c === '\\') i++; else if (c === quote) quote = ''; continue; }
      if (c === "'" || c === '"' || c === '`') { quote = c; continue; }
      if ('([{'.includes(c)) depth++;
      else if (')]}'.includes(c)) { if (depth === 0) break; depth--; }
      else if (c === ',' && depth === 0) { second = i + 1; break; }
    }
    if (second < 0) continue;
    const rest = text.slice(second);
    if (call[1] === 'isAnswer') {
      const key = rest.match(/^\s*['"]([\w$]+\.[\w$]+)['"]/);
      if (key) keys.add(key[1]);
    } else {
      const list = rest.match(/^\s*\[([^\]]*)\]/s);
      if (list) for (const key of list[1].matchAll(/['"]([\w$]+\.[\w$]+)['"]/g)) keys.add(key[1]);
    }
  }
  for (const m of text.matchAll(new RegExp(String.raw`\b(?:text|value)\s*:\s*${ref}`, 'g'))) addRefs(m[0]);
  for (const m of text.matchAll(/\b(?:recOpts\s*\(\s*|options\s*:\s*)\[([^\]]*)\]/gs)) addRefs(m[1]);
  for (const m of text.matchAll(new RegExp(String.raw`(?:===|!==)\s*${ref}|${ref}\s*(?:===|!==)`, 'g'))) addRefs(m[0]);
  for (const m of text.matchAll(/\[([^\]]*)\]\s*\.includes\s*\(/gs)) addRefs(m[1]);
}
function scanAnswerKeys(dir, keys = new Set()) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory() && entry.name !== 'dev' && entry.name !== 'adapters') scanAnswerKeys(file, keys);
    else if (entry.isFile() && /\.(?:mjs|js|html)$/.test(entry.name)) scanAnswerText(fs.readFileSync(file, 'utf8'), keys);
  }
  return keys;
}
// 模型通知是狀態字句，不是題目選項；其 text 欄被通用掃描規則識別。
const answerKeys = scanAnswerKeys(root);
for (const key of ['ui.aiModelFallback', 'ui.aiModelUpdated']) answerKeys.delete(key);
ok('掃描包含已知答案鍵', ['ui.retireYes', 'ui.secondYes', 'ui.interviewNone', 'ui.unknownLater'].every(key => answerKeys.has(key)));
ok('掃描不包含已知非答案鍵 ui.err_notFound', !answerKeys.has('ui.err_notFound'));
const sampleKeys = new Set();
scanAnswerText(`isAnswer(read(v, 1), 'ui.a'); answerKeyOf(read(v, 2), ['ui.b', 'dash.c']);
  text: U.d; text: NAMES.dash.e; text: NAMES.t('f'); value: U.g;
  recOpts([U.h, NAMES.ui.i], rec); options: [U.j, NAMES.dash.k].map(f);
  v === U.l; v !== NAMES.ui.m; U.n === v; NAMES.ui.o !== v;
  text: NAMES.t(cond ? 'p' : 'q'); text: ctx.t('r'); v === N.ui.s; [U.t, U.u].includes(v);`, sampleKeys);
ok('掃描涵蓋各種答案用法', ['ui.a', 'ui.b', 'dash.c', 'ui.d', 'dash.e', 'ui.f', 'ui.g', 'ui.h', 'ui.i', 'ui.j', 'dash.k', 'ui.l', 'ui.m', 'ui.n', 'ui.o', 'ui.p', 'ui.q', 'ui.r', 'ui.s', 'ui.t', 'ui.u'].every(key => sampleKeys.has(key)));
let headText;
try { headText = execFileSync('git', ['show', 'd836814:prototypes/proofread/names.js'], { cwd: path.dirname(fileURLToPath(import.meta.url)), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); }
catch (e) {
  ok('對照表完整性：無法讀取基準版（' + (e.code || e.status || '未知原因') + '）', false);
}
if (headText) {
  const old = {}; vm.runInNewContext(headText, old);
  // 只作問句的字句：不作答案比對（題目包各自存下當時的問句），改名不用收入對照表
  const QUESTION_ONLY = new Set(['ui.peopleSyncKindAsk']);
  let count = 0, missing = [];
  for (const [section, before] of Object.entries(old.SOS_NAMES)) {
    const after = NAMES[section];
    if (!before || !after || typeof before !== 'object' || typeof after !== 'object') continue;
    for (const [key, value] of Object.entries(before)) if (typeof value === 'string' && typeof after[key] === 'string' && value !== after[key]) {
      const fullKey = section + '.' + key;
      if (!answerKeys.has(fullKey) || QUESTION_ONLY.has(fullKey)) continue;
      count++; if (!(LEGACY_TEXT[fullKey] || []).includes(value)) missing.push(fullKey);
    }
  }
  ok('基準版與工作樹改名的答案鍵已收錄（答案鍵：' + answerKeys.size + '，改名答案鍵：' + count + '，缺少：' + (missing.join('、') || '沒有') + '；問句豁免：' + [...QUESTION_ONLY].join('、') + '）', missing.length === 0);
}
for (const r of results) console.log((r.pass ? 'PASS ' : 'FAIL ') + r.name);
const passed = results.filter(r => r.pass).length;
console.log(`${passed}/${results.length} passed`);
if (passed !== results.length) process.exitCode = 1;
