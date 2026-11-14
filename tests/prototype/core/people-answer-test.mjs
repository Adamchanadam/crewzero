// 名單題純作答、出題與成員負責範圍的契約檢查。
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { assertTestOut } from '../lib/out-guard.mjs';

const [proto, out] = process.argv.slice(2);
const target = assertTestOut(out);
if (fs.existsSync(target)) throw new Error('測試輸出資料夾必須是新名稱');
fs.mkdirSync(target, { recursive: true });
const root = path.resolve(proto), P = await import(pathToFileURL(path.join(root, 'people-ops.mjs')).href);
const NAMES = createRequire(import.meta.url)(path.join(root, 'names.js'));
const results = [], ok = (name, pass) => results.push({ name, pass: !!pass });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const freeze = x => { if (x && typeof x === 'object' && !Object.isFrozen(x)) { Object.values(x).forEach(freeze); Object.freeze(x); } return x; };
const base = () => ({ company: { actors: [] }, inputs: [], events: [] });
const item = { kind: 'newActor', name: '李小姐', actorKind: 'customer' };
const add = k => ({ text: k, apply: { op: 'addActor', mode: 'add', item: { ...item, actorKind: k } } });
const q = { options: [...P.KINDS.map(add), { text: '不加入', apply: { op: 'keep' } }] };
const answer = (state, question, value, extra = {}) => P.applyPeopleAnswer(state, { question, answer: { value, ...extra }, inputId: 'in-1', qid: 'q1', today: '2026-11-13', now: '時間', addedFrom: 'overview' });
for (const kind of P.KINDS) {
  const s = freeze(base()), before = JSON.stringify(s), r = answer(s, q, kind, { role: '負責人', teamType: 'fulltime' });
  ok('加入類別 ' + kind, r.change.kind === 'added' && r.change.actorKind === kind && r.state.company.actors[0].kind === kind && JSON.stringify(s) === before && (kind !== 'team' || r.state.company.actors[0].role === '負責人' && r.state.company.actors[0].team.type === 'fulltime'));
}
for (const [name, fields] of [['缺角色', { teamType: 'fulltime' }], ['角色過長', { role: '甲'.repeat(41), teamType: 'fulltime' }], ['角色含電話', { role: '9123 4567', teamType: 'fulltime' }], ['成員類別不合規', { role: '負責人', teamType: 'bad' }]]) {
  const s = freeze(base()), r = answer(s, q, 'team', fields); ok(name, r.change.kind === 'invalid' && r.state === s);
}
const first = answer(freeze(base()), q, 'customer'), replay = answer(first.state, q, 'customer');
ok('同題重播只加入一次', replay.change.kind === 'unchanged' && replay.state === first.state);
ok('同名不重複加入', answer(first.state, q, 'partner').change.kind === 'unchanged');
const existing = freeze({ company: { actors: [{ id: 'a1', name: '李經理', kind: 'customer', aliases: [] }] } });
const aliasQ = { options: [{ text: '別名', apply: { op: 'addActor', mode: 'alias', aliasOf: 'a1', item } }, ...q.options] };
const aliased = answer(existing, aliasQ, '別名');
ok('記為別名', aliased.change.kind === 'aliased' && aliased.change.actorId === 'a1' && aliased.state.company.actors[0].aliases.includes(item.name) && !existing.company.actors[0].aliases.length);
ok('不加入', answer(existing, q, '不加入').change.kind === 'skipped');
ok('自訂答案', same(answer(existing, q, '另外安排').change, { kind: 'custom', text: '另外安排' }));
ok('不支援的題目', answer(existing, { options: [] }, 'x').change.kind === 'invalid');
const kindQ = { options: [{ text: '保持', apply: { op: 'keepKind', id: 'a1' } }, ...['partner', 'advisor', 'team'].map(k => ({ text: k, apply: { op: 'fixKind', id: 'a1', kind: k } }))] };
ok('保持類別', answer(existing, kindQ, '保持').change.kind === 'kept');
for (const kind of ['partner', 'advisor', 'team']) {
  const r = answer(existing, kindQ, kind, { role: '策劃', teamType: 'contractor' });
  ok('改類別 ' + kind, r.change.kind === 'kindFixed' && r.change.actorKind === kind && r.state.company.actors[0].kind === kind && (kind !== 'team' || r.state.company.actors[0].team.type === 'contractor'));
}
ok('改為成員缺欄拒絕', answer(existing, kindQ, 'team', {}).change.kind === 'invalid');
const withOldRole = freeze({ company: { actors: [{ id: 'a1', name: '李經理', kind: 'customer', role: '舊角色', aliases: [] }] } });
ok('改為成員採用創辦人填寫的角色', answer(withOldRole, kindQ, 'team', { role: '新角色', teamType: 'fulltime' }).state.company.actors[0].role === '新角色');
const teamState = freeze({ company: { actors: [{ id: 't1', name: '成員', kind: 'team', team: { type: 'fulltime', state: 'active', owns: ['old'] } }] }, milestones: [{ id: 'old', archivedAt: '2026-01-01' }, { id: 'archived', archivedAt: '2026-01-01' }, { id: 'pending', pendingReview: true }, { id: 'active' }], tasks: [{ id: 'work', owner: 't1' }] });
const team = owns => P.applyActorOp(teamState, 'actorTeam', { id: 't1', team: { owns } });
ok('負責範圍可清空，工作不變', team([]).ok && same(team([]).state.tasks, teamState.tasks));
ok('未知編號拒絕', !team(['missing']).ok);
ok('不可新增已歸檔及待審里程碑', !team(['archived']).ok && !team(['pending']).ok);
ok('可保留已有歸檔里程碑及加入現有工作', team(['old', 'active', 'work']).ok);
ok('無帳本清單時不可加入未知編號', !P.applyActorOp({ company: teamState.company }, 'actorTeam', { id: 't1', team: { owns: ['unknown'] } }).ok);
const src = fs.readFileSync(path.join(root, 'run.mjs'), 'utf8');
const section = (a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)));
const ctx = { NAMES, U: NAMES.ui, pnorm: P.norm, nameKeys: P.nameKeys, mixSpace: P.mixSpace, clip: (s, n) => String(s || '').slice(0, n) };
vm.createContext(ctx);
vm.runInContext(section('function newActorQuestion(', '// 擱置項目重新放出前') + section('function customAnswered(', '// 你回答整理名單的題') + '\nthis.newActorQuestion = newActorQuestion; this.customAnswered = customAnswered;', ctx);
const made = ctx.newActorQuestion(base(), { ...item, actorKind: 'advisor', why: '建議' }, 0, 'peopleSyncAsk');
ok('新對象題五類、建議優先及團隊欄位', made.options.length === 6 && made.options[0].rec && made.options[0].apply.item.actorKind === 'advisor' && made.value === made.options[0].text && same(made.options.find(o => o.apply.item?.actorKind === 'team').needs, ['role', 'teamType']) && made.options.at(-1).apply.op === 'keep');
const similar = ctx.newActorQuestion(existing, { ...item, similarTo: 'a1', why: '建議' }, 0, 'peopleSyncAsk');
ok('相似對象先列別名', similar.options.length === 7 && similar.options[0].apply.mode === 'alias');
// 改名獲准片語（names.js 新舊字句逐句核對，11-14）：只換這兩句，不作泛換
const RENAME_LEGACY = [['加入後可在名單更正類別或名稱。名單只記名稱', '加入後可在聯絡人頁更正類別或名稱。聯絡人只記名稱'], ['加入名單', '加入聯絡人']];
const renameText = s => typeof s === 'string' ? RENAME_LEGACY.reduce((t, [a, b]) => t.split(a).join(b), s) : s;
const renameLegacy = q => { const c = JSON.parse(JSON.stringify(q)); for (const k of ['ask', 'judge', 'value']) c[k] = renameText(c[k]); c.options = (c.options || []).map(o => ({ ...o, text: renameText(o.text) })); return c; };
// 樣本由工作票指定的舊快照，以本測試各組輸入執行舊出題函數一次生成。
const legacy = JSON.parse(fs.readFileSync(new URL('../fixtures/people-question-legacy.json', import.meta.url), 'utf8'));
const eventItem = { ...item, actorKind: 'team', org: '甲公司', role: '策劃', teamType: 'fulltime', fromDoc: true, why: '建議' };
for (const kind of P.KINDS) for (const [label, state, candidate] of [
  ['無相似對象', base(), { ...eventItem, actorKind: kind }],
  ['相似名稱建議別名', existing, { ...eventItem, actorKind: kind, name: '李經理助理', similarTo: 'a1' }],
  ['相似對象建議加入', existing, { ...eventItem, actorKind: kind, name: '陳小姐', similarTo: 'a1' }],
]) {
  const actual = ctx.newActorQuestion(state, candidate, 1, 'newActorAsk', 'event-q');
  const expected = legacy.eventQuestions.find(x => x.kind === kind && x.label === label).question;
  // 0.45.0「名單」改名「聯絡人」（創辦人 11-14）：快照是改名前生成。只在預期複本的 ask、judge、選項文字、value
  // 套用獲准的整句片語對照，其餘欄位（apply、編號等）不動，再與實際題目逐字比較
  const renamedExpected = renameLegacy(expected);
  ok('事件題對照快照：' + kind + ' ' + label, same(actual, renamedExpected) && actual.options.some(o => o.text === actual.value));
  if (kind === 'customer' && label === '無相似對象') {
    const broken = JSON.parse(JSON.stringify(actual)); broken.value = '加入聯絡人頁（客戶）';
    ok('快照比較攔得住預設答案偏離選項', !same(broken, renamedExpected) && !broken.options.some(o => o.text === broken.value));
  }
}
const rebuiltPacks = [false, true].map(peopleSync => ({ id: peopleSync ? 'people' : 'event', peopleSync, questions: [ctx.newActorQuestion(base(), eventItem, 0, peopleSync ? 'peopleSyncAsk' : 'newActorAsk', 'q1')] }));
const rematchCtx = { ...ctx, path, DIR: { asks: 'asks' }, listPacks: () => rebuiltPacks.map(p => ({ id: p.id, open: true })), loadPack: (_dir, id) => rebuiltPacks.find(p => p.id === id), loadAnswers: () => ({ answers: {} }), matchActorName: () => ({ id: 'a1', how: 'name' }), factMergeOn: () => false, writeJSON() {} };
vm.createContext(rematchCtx);
vm.runInContext(section('function rematchOpenActorQuestions(', '// 新名稱確認題') + '\nthis.rematch = rematchOpenActorQuestions;', rematchCtx);
rematchCtx.rematch(existing, 'a1', 'current');
// 0.45.0：事件包出題時已用五類選項（finishEvent 舊路線新對象題），重組須與出題一致；題目字句仍按題包種類。
const teamAdd = q => q.options.find(o => o.apply.item?.actorKind === 'team' && o.apply.mode === 'add');
ok('重組時按題包種類保留事件及名單選項', rebuiltPacks[0].questions[0].options.length === 7 && rebuiltPacks[0].questions[0].options[0].apply.mode === 'alias' && rebuiltPacks[0].questions[0].options.at(-1).apply.op === 'keep' && teamAdd(rebuiltPacks[0].questions[0]).needs.length === 2 && rebuiltPacks[0].questions[0].ask !== rebuiltPacks[1].questions[0].ask && rebuiltPacks[1].questions[0].options.length === 7 && rebuiltPacks[1].questions[0].options.find(o => o.apply.item?.actorKind === 'team' && o.apply.mode === 'add').needs.length === 2);
const ps = {}, pending = { kind: 'actorKind', id: 'a1', from: 'customer', actorKind: 'partner' };
ctx.customAnswered({}, ps, 'kind:a1:partner', pending, '李經理', '自訂');
ok('改類別首次自訂排隊一次', ps.reasked['kind:a1:partner'] === 1 && ps.pending.length === 1);
ps.pending = [];
ctx.customAnswered({}, ps, 'kind:a1:partner', pending, '李經理', '再自訂');
ok('改類別第二次自訂結束且不留封鎖', !ps.reasked['kind:a1:partner'] && ps.pending.length === 0);
const batchState = { company: { actors: [{ id: 'a1', name: '李經理', kind: 'customer' }] }, peopleSync: { pending: [pending, { ...pending }], reasked: { 'kind:a1:partner': 2 } }, events: [] };
let batchQuestions;
const batchCtx = { NAMES, U: NAMES.ui, PEOPLE_SYNC_MAX: 3, pnorm: P.norm, duplicateActor: P.duplicateActor, kindOf: P.kindOf, mixSpace: P.mixSpace, clip: ctx.clip, loadState: () => batchState, saveState() {}, log() {}, pushEvent() {}, rhythmPack: (_id, pack) => pack, placeTyped: packs => { batchQuestions = packs[0].questions; return [{ id: 'new-pack' }]; } };
vm.createContext(batchCtx);
vm.runInContext(section('function placePeopleSyncBatch(', '// key：日常工作內用') + '\nthis.place = placePeopleSyncBatch;', batchCtx);
batchCtx.place(batchState);
ok('舊封鎖及重複擱置不阻止出題或造成同批重複', batchQuestions.length === 1 && batchState.peopleSync.pending.length === 0);
ok('保持類別選項帶現時類別並可作答', batchQuestions[0].options[0].apply.kind === 'customer' && answer(existing, batchQuestions[0], batchQuestions[0].options[0].text).change.kind === 'kept');
ok('改類別題含保持、建議和其他類別', batchQuestions[0].options.length === 5 && batchQuestions[0].options[0].apply.op === 'keepKind' && batchQuestions[0].options[1].rec && batchQuestions[0].options[1].apply.kind === 'partner' && same(batchQuestions[0].options.find(o => o.apply.kind === 'team').needs, ['role', 'teamType']));
const { mergeInPlace } = await import(pathToFileURL(path.join(root, 'ledger-ops.mjs')).href);
const live = { company: { actors: [] }, peopleSync: { packId: 'p1' }, events: [] }, store = { answers: { q1: { value: 'team', teamType: 'fulltime' } } };
let savedAnswers;
const handlerCtx = { NAMES, U: NAMES.ui, path, DIR: { answers: out }, loadState: () => live, saveState() {}, pushEvent() {}, log() {}, step() {}, finish: () => 'done', todayIso: () => '2026-11-13', localIso: () => '時間', kindTexts: () => P.TXT, mergeInPlace, applyPeopleAnswer: P.applyPeopleAnswer, pnorm: P.norm, mixSpace: P.mixSpace, kindOf: P.kindOf, clip: ctx.clip, customAnswered: ctx.customAnswered, rematchOpenActorQuestions() {}, writeJSON: (_file, value) => { savedAnswers = JSON.parse(JSON.stringify(value)); } };
vm.createContext(handlerCtx);
const handlerSrc = section('function handlePeopleSyncAnswer(', 'const eventDateSource =');
vm.runInContext(handlerSrc + '\nthis.handle = handlePeopleSyncAnswer;', handlerCtx);
const invalidRun = { id: 'run' };
handlerCtx.handle(invalidRun, { id: 'p1', questions: [{ id: 'q1', about: '李小姐', ...q }] }, store);
ok('未合規答案從答案檔移除並保留待答', !store.answers.q1 && !savedAnswers.answers.q1 && live.peopleSync.packId === 'p1' && live.peopleSync.applied.p1.length === 0 && live.company.actors.length === 0);
ok('不合規結果指出題目及需補填欄位', invalidRun.result.summary.includes('李小姐') && invalidRun.result.summary.includes('角色及成員類別') && !invalidRun.result.summary.includes('全部回答'));
store.answers.q1 = { value: 'team', role: '策劃', teamType: 'fulltime' };
handlerCtx.handle({ id: 'run' }, { id: 'p1', questions: [{ id: 'q1', ...q }] }, store);
ok('補答後套用指定團隊資料', live.company.actors[0]?.kind === 'team' && live.company.actors[0]?.role === '策劃' && live.peopleSync.applied.p1.includes('q1'));
const suggestedQ = { options: [{ text: '加入', apply: { op: 'addActor', mode: 'add', item: { name: '陳大文', actorKind: 'team', role: '營運主管', teamType: 'fulltime' } } }] };
for (const [label, extra] of [['未送欄位', {}], ['空白欄位', { role: '  ', teamType: ' ' }], ['非字串欄位', { role: 42, teamType: false }]]) {
  const r = answer(base(), suggestedQ, '加入', extra), a = r.state.company.actors[0];
  ok('加入沿用建議：' + label, r.change.kind === 'added' && a.role === '營運主管' && a.team.type === 'fulltime');
}
ok('明送 41 字角色不換成建議', answer(base(), suggestedQ, '加入', { role: '甲'.repeat(41) }).change.kind === 'invalid');
const fixSuggested = { options: [{ text: '改類別', apply: { op: 'fixKind', id: 'a1', kind: 'team', role: '技術顧問' } }] };
const formerTeam = { company: { actors: [{ id: 'a1', name: '李經理', kind: 'advisor', team: { type: 'contractor', state: 'active', owns: [] } }] } };
const fixed = answer(formerTeam, fixSuggested, '改類別', { role: ' ' });
ok('改類別沿用建議角色及原成員類別', fixed.change.kind === 'kindFixed' && fixed.state.company.actors[0].role === '技術顧問' && fixed.state.company.actors[0].team.type === 'contractor');
ok('改類別無原成員類別用兼職', answer(existing, fixSuggested, '改類別').state.company.actors[0].team.type === 'parttime');
ok('改類別明送 41 字角色不換建議', answer(existing, fixSuggested, '改類別', { role: '甲'.repeat(41) }).change.kind === 'invalid');
const retained = { company: { actors: [{ id: 't1', kind: 'team', team: { type: 'fulltime', state: 'active', owns: ['lost', 'archived', 'pending'] } }] }, milestones: [{ id: 'archived', archivedAt: '2026-01-01' }, { id: 'pending', pendingReview: true }], tasks: [{ id: 'closed', archivedAt: '2026-01-01' }] };
ok('原有不存在、已歸檔及待處理編號可原樣保存', P.applyActorOp(retained, 'actorTeam', { id: 't1', team: { owns: ['lost', 'archived', 'pending'] } }).ok);
ok('不可新加入已歸檔工作', !P.applyActorOp(retained, 'actorTeam', { id: 't1', team: { owns: ['closed'] } }).ok);
const cleanupLine = src.slice(src.indexOf('const kept = Object.fromEntries(Object.entries(s.peopleSync.reasked)'), src.indexOf('\n', src.indexOf('const kept = Object.fromEntries(Object.entries(s.peopleSync.reasked)')));
const cleanupCtx = { s: { peopleSync: { reasked: { 'kind:a1:investor': 2, 'kind:a1:advisor': 1, '舊名': 2 } } } }; vm.createContext(cleanupCtx);
vm.runInContext(cleanupLine + '\nthis.kept = kept;', cleanupCtx);
const checked = P.checkPeopleSync({ items: [{ kind: 'actorKind', name: '李經理', actorKind: 'investor', why: '原文提到' }] }, { actors: existing.company.actors, reasked: cleanupCtx.kept, lenient: true });
ok('同步清除舊類別封鎖後經檢查可再建議', !cleanupCtx.kept['kind:a1:investor'] && cleanupCtx.kept['kind:a1:advisor'] === 1 && checked.items.length === 1);
const oldQuestions = legacy.peopleSyncQuestions;
let oldState = { company: { actors: [{ id: 'a1', name: '李經理', kind: 'advisor' }] }, inputs: [], events: [] };
for (const question of oldQuestions) oldState = answer(oldState, question, question.value).state;
ok('快照舊形狀題包加入及改類別保留舊版建議', oldState.company.actors.find(a => a.name === '陳大文')?.team.type === 'fulltime' && oldState.company.actors.find(a => a.id === 'a1')?.role === '技術顧問' && oldState.company.actors.find(a => a.id === 'a1')?.team.type === 'parttime');
const aliasState = freeze({ company: { actors: [{ id: 'a1', name: '李先生', aliases: ['李 經理', '別名二'] }, { id: 'a2', name: '合併者', aliases: [], mergedInto: 'a1' }, { id: 'a3', name: '其他人', aliases: ['別人別名'] }] } });
const removed = P.removeAlias(aliasState, { id: 'a2', alias: '李經理', at: '時間' });
ok('移除別名解析合併編號、正規化、記歷史且不改原狀', removed.ok && same(removed.state.company.actors[0].aliases, ['別名二']) && aliasState.company.actors[0].aliases.length === 2 && same(removed.state.company.actors[0].history[0], { at: '時間', by: 'founder', how: 'removeAlias', field: 'aliases', from: ['李 經理', '別名二'], to: ['別名二'] }));
ok('移除重播不增加歷史', P.removeAlias(removed.state, { id: 'a1', alias: '李經理', at: '時間' }).state.company.actors[0].history.length === 1);
for (const [label, id, alias, error] of [['對象不存在', 'missing', '李經理', 'notFound'], ['並非別名', 'a1', '未知', 'notAlias'], ['現有名稱', 'a1', '李先生', 'isName'], ['合併對象名稱', 'a1', '合併者', 'fromMerge']]) ok('移除拒絕：' + label, P.removeAlias(aliasState, { id, alias }).error === error);
const restored = P.restoreAlias(removed.state, { id: 'a2', alias: '李經理', at: '時間二' });
ok('還原別名及歷史', restored.ok && restored.state.company.actors[0].aliases.includes('李經理') && restored.state.company.actors[0].history[1].how === 'restoreAlias');
ok('還原重播不增加歷史', P.restoreAlias(restored.state, { id: 'a1', alias: '李 經理', at: '時間二' }).state.company.actors[0].history.length === 2);
ok('還原拒絕別人已用名稱或別名', P.restoreAlias(aliasState, { id: 'a1', alias: '其他人' }).error === 'taken' && P.restoreAlias(aliasState, { id: 'a1', alias: '別人別名' }).error === 'taken');
ok('還原找不到對象', P.restoreAlias(aliasState, { id: 'missing', alias: '甲' }).error === 'notFound');
const storeLine = src.slice(src.indexOf('store.answers[a.id] = { value: a.value'), src.indexOf('\n    entries.push(', src.indexOf('store.answers[a.id] = { value: a.value')));
const storeAnswer = role => {
  const c = { store: { answers: {} }, q: { id: 'q' }, a: { id: 'q', value: '加入', role }, at: '', file: '', run: { id: '' }, machine: {}, pack: { peopleSync: true }, packTypeOf: () => 'peopleSync' };
  vm.createContext(c); vm.runInContext(storeLine, c); return c.store.answers.q;
};
ok('存答案時空白角色不存', !('role' in storeAnswer('   ')));
ok('存答案保留原文及超過 200 字', storeAnswer(' 甲 ').role === ' 甲 ' && storeAnswer('甲'.repeat(201)).role.length === 201);
const { validateAskReply } = await import(pathToFileURL(path.join(root, 'ask-lib.mjs')).href);
const rolePack = { id: 'role-pack', questions: [{ id: 'q' }] };
const roleReply = role => ({ ok: true, head: { kind: 'ask-answer', ref: rolePack.id }, machine: { format: 'startup-os.ask-reply/0.1', pack: rolePack.id, answers: [{ id: 'q', value: '加入', role }] } });
ok('收件拒絕 41 字角色', validateAskReply(roleReply('甲'.repeat(41)), rolePack).reason === 'role-too-long');
ok('收件接受 40 字角色及前後空白', validateAskReply(roleReply('  ' + '甲'.repeat(40) + '  '), rolePack).ok);
// 取 handleAsk 的保存片段，寫出事件題答案檔並讀回。
const handleAskStart = src.indexOf('async function handleAsk(');
if (handleAskStart < 0) throw new Error('找不到 handleAsk');
const saveStart = src.indexOf('  const store = loadAnswers(DIR, pack.id);', handleAskStart);
// 只取函數層（兩格縮排）的封存；工作票 28 在失敗分支另有一個更深縮排的封存
const saveEnd = src.replace(/\r\n/g, '\n') === src ? src.indexOf('\n  archive([file]);', saveStart) + 1 : src.indexOf('\r\n  archive([file]);', saveStart) + 2;
const eventFile = path.join(out, 'event-answer.json');
const saveCtx = { path, DIR: { answers: out }, pack: { id: 'event-answer', realEvent: true, questions: [{ id: 'q', ask: '成員', value: '加入' }] },
  machine: { answers: [{ id: 'q', value: '加入', role: ' 策劃 ', teamType: 'fulltime' }] }, file: '', run: { id: 'r' }, via: 'test', U: {},
  loadAnswers: () => ({ answers: {} }), localIso: () => '時間', requiresFounderAnswer: () => false, showAns: (_q, v) => v, packTypeOf: () => 'event', factMergeOn: () => true,
  writeJSON: (file, value) => fs.writeFileSync(file, JSON.stringify(value)) };
// 片段內有確認單雜項行的失敗分支（含 return），包成函數執行
vm.createContext(saveCtx); vm.runInContext('(() => {\n' + src.slice(saveStart, saveEnd) + '\n})();', saveCtx);
const eventAnswer = JSON.parse(fs.readFileSync(eventFile, 'utf8')).answers.q;
ok('事件包答案檔保留角色及成員類別', eventAnswer.role === ' 策劃 ' && eventAnswer.teamType === 'fulltime');
// 跟進工作可用新舊欄位配對對象；合併後沿用舊編號。
{
  const actors = [{ id: 'a1', name: '甲', kind: 'customer' }, { id: 'a2', name: '乙', kind: 'customer' }, { id: 'old', name: '舊甲', kind: 'customer', mergedInto: 'a1' }];
  const state = { company: { actors }, inputs: [], events: [], milestones: [], tasks: [] };
  const human = { id: 'follow', title: '確認試單', owner: 'founder', status: 'planned', dueAt: '2026-12-01', actorIds: ['a2', 'a1'] };
  const next = task => P.peopleView({ ...state, tasks: [task] }).actors.find(a => a.id === 'a1').nextTask;
  ok('名單下一步：只帶對象編號的創辦人跟進及期限', next(human)?.id === 'follow' && next(human)?.dueAt === '2026-12-01');
  ok('名單下一步：對象編號經合併解析', next({ ...human, actorIds: ['old'] })?.id === 'follow');
  ok('名單下一步：已完成或 AI 工作不顯示，其他對象不誤配', !next({ ...human, status: 'done' }) && !next({ ...human, owner: 'ai' }) && !next({ ...human, actorIds: ['a2'] }));
  const brain = await import(pathToFileURL(path.join(root, 'brain-lib.mjs')).href);
  const data = path.join(target, 'pipeline'), DIR = { data, ledger: path.join(data, 'ledger'), company: path.join(data, 'company'), work: path.join(data, 'work'), sandbox: path.join(data, 'sandbox'), inbox: path.join(data, 'inbox') };
  for (const dir of [DIR.ledger, DIR.company, DIR.work]) fs.mkdirSync(dir, { recursive: true });
  const ai = { id: 'ai-next', title: '整理試單資料', owner: 'ai', status: 'planned', actorIds: ['old'] };
  const prospect = tasks => brain.pipelineOf(DIR, { state: { ...state, tasks }, today: '2026-11-13' }).prospects.find(a => a.id === 'a1');
  const existing = prospect([ai]);
  ok('生意大腦：只帶合併舊編號的 AI 工作就是既有下一步', existing.next === ai.title && existing.nextBy === 'ai' && existing.nextTaskId === ai.id);
  fs.mkdirSync(path.join(data, 'brain'));
  fs.writeFileSync(path.join(data, 'brain', 'brain.json'), JSON.stringify({ pipeline: { prospects: [{ name: '甲', next: '另一項建議' }] } }));
  const shown = brain.loadBrain(DIR, { state: { ...state, tasks: [ai] } }).items.find(item => item.id === 'pipeline').detail.prospects.find(a => a.id === 'a1');
  ok('生意大腦總覽：既有 AI 工作不被另一項建議取代', shown.next === ai.title && shown.nextTaskId === ai.id);
  ok('生意大腦：人手工作優先，完成的 AI 工作不再是下一步', prospect([ai, human]).nextTaskId === human.id && prospect([{ ...ai, status: 'done' }]).nextTaskId !== ai.id);
  fs.mkdirSync(path.join(DIR.work, 'R87'));
  fs.writeFileSync(path.join(DIR.work, 'R87', 'receipt.json'), JSON.stringify({ artifacts: [{ title: '試單資料' }] }));
  const withMaterial = prospect([{ ...ai, fromRun: 'R87' }]);
  ok('生意大腦：只帶對象編號的工作可找到已有產物', withMaterial.material?.runId === 'R87' && withMaterial.material?.title === '試單資料');
  ok('生意大腦：其他對象的工作不會帶入產物', !prospect([{ ...ai, actorIds: ['a2'], fromRun: 'R87' }]).material);
}

for (const r of results) console.log((r.pass ? 'PASS ' : 'FAIL ') + r.name);
const passed = results.filter(r => r.pass).length;
console.log(`${passed}/${results.length} passed`);
if (passed !== results.length) process.exitCode = 1;
