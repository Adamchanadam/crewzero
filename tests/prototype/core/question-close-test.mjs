// 工作票 19：純函數預設執行；加 --server 才執行伺服器整合測試。
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { assertTestOut } from '../lib/out-guard.mjs';
import { usePass, forgetPass, certifyDirect, seedCompany } from '../lib/testkit.mjs';
import { oldInstall } from '../fixtures/old-install.mjs';

const [protoArg, outArg, mode, portArg, adapterArg] = process.argv.slice(2);
if (!protoArg || !outArg || (mode && mode !== '--server')) throw new Error('需要 <原型資料夾> <新輸出資料夾> [--server <埠> [假轉接器]]');
const PROTO = path.resolve(protoArg), OUT = assertTestOut(outArg);
if (fs.existsSync(OUT)) throw new Error('測試輸出資料夾必須是新名稱');
fs.mkdirSync(OUT, { recursive: true });
const write = (file, value) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(value, null, 2)); };
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const { listPacks, loadPack, packHash } = await import(pathToFileURL(path.join(PROTO, 'ask-lib.mjs')).href);
const { applyFounderOps } = await import(pathToFileURL(path.join(PROTO, 'dash-lib.mjs')).href);
const NAMES = createRequire(import.meta.url)(path.join(PROTO, 'names.js'));
const source = fs.readFileSync(path.join(PROTO, 'run.mjs'), 'utf8');
const part = (a, b) => { const start = source.indexOf(a), end = source.indexOf(b, start); if (start < 0 || end < 0) throw new Error('找不到外殼測試片段'); return source.slice(start, end); };
const results = [], ok = (name, pass, detail) => results.push({ name, pass: !!pass, detail });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const clip = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
function titleFunction(dirs, names = NAMES) {
  const ctx = vm.createContext({ NAMES: names, U: names.ui, DIR: dirs, loadPack, clip });
  vm.runInContext(part('function founderEventTitle(', 'const founderOpsBatchTime') + '\nthis.title = founderEventTitle;', ctx);
  return ctx.title;
}
const pure = { asks: path.join(OUT, 'pure', 'asks'), answers: path.join(OUT, 'pure', 'answers') };
fs.mkdirSync(pure.asks, { recursive: true }); fs.mkdirSync(pure.answers, { recursive: true });
const longQuestion = '很長的題目'.repeat(15);
write(path.join(pure.asks, 'pack.json'), { id: 'pack', askedAt: '2026-11-01', questions: [
  { id: 'a', ask: longQuestion, closed: { status: 'withdrawn', reasonKey: 'founderDone', by: { from: 'founder' } } },
  { id: 'b', closed: { status: 'withdrawn', reasonKey: 'founderStale', by: { from: 'founder' } } },
  { id: 'c', closed: { status: 'superseded', reasonKey: 'interview' } },
  { id: 'd', closed: { status: 'applied' } }
] });
const closed = listPacks(pure)[0].closed;
ok('摺疊清單分辨創辦人、Zero 及原因', same(closed.map(q => [q.closedBy, q.closeReason]), [['founder','handled'],['founder','stale'],['zero','interview'],['zero','applied']]));
const state = { company: { name: '測試' }, tasks: [{ id: 't1', status: 'active' }], events: [] }, before = structuredClone(state);
const ops = [{ op: 'questionClose', target: 'pack', value: { qids: ['a','b'], reason: 'handled' } }, { op: 'questionReopen', target: 'pack', value: { qid: 'a' } }];
ok('兩種操作不改帳本', same(applyFounderOps(state, ops), before) && same(state, before));
const title = titleFunction(pure);
ok('收起時間線標題', title(ops[0]) === '你收起了 2 題（事情已處理）');
ok('取回時間線標題及截短', title(ops[1]) === '你取回了一題：' + clip(longQuestion, 40));
const fallback = titleFunction(pure, { ui: {} });
ok('缺少名稱鍵時使用後備字句', fallback(ops[0]) === '你收起了 2 題（事情已處理）' && fallback(ops[1]) === '你取回了一題：' + clip(longQuestion, 40));
ok('過時原因的時間線標題', title({ ...ops[0], value: { qids: ['a'], reason: 'stale' } }) === '你收起了 1 題（內容已過時）');
ok('還原更正使用名稱鍵及後備字句', titleFunction(pure, { ui: { f02Restored: '名稱表字句' } })({ op: 'restore' }) === '名稱表字句' && fallback({ op: 'restore' }) === '已還原更正');
ok('還原里程碑標題帶現有名稱', title({ op: 'milestoneRestore', target: 'm' }, { milestones: [{ id: 'm', short: '測試站' }] }) === '已還原里程碑「測試站」');
// 登記尚未到位時，外殼仍可合併，亦不把這兩項算成輸入。
let missingRegistryEvents = [], missingRegistryInputs = 0;
const missingRegistry = vm.createContext({
  fs: { rmSync: () => {} }, path, moduleUrl: 'file:///test/run.mjs', createRequire: () => () => ({ FOUNDER_OPS: [] }),
  readListStrict: () => ops, loadState: () => ({ events: [] }), saveState: s => { missingRegistryEvents = s.events; },
  mergeMoneyOps: () => ({ ok: true }), mergeCanvasOps: () => ({ ok: true, skipped: [] }), applyFounderOps,
  applyShellOps: s => s, founderEventTitle: title, NAMES, localIso: () => '2026-11-13', log: () => {},
  pushEvent: (s, event) => s.events.push(event), noteFounderInput: () => { missingRegistryInputs++; }
});
const mergeSource = part('export function mergeFounderOpsBatch(', 'function mergeFounderOps()').replace('export function', 'function').replaceAll('import.meta.url', 'moduleUrl');
vm.runInContext(mergeSource + '\nthis.merge = mergeFounderOpsBatch;', missingRegistry);
ok('未登記時仍可合併且不算輸入', missingRegistry.merge('batch.json') && missingRegistryEvents.length === 2 && missingRegistryInputs === 0);

if (mode === '--server') {
  const port = Number(portArg);
  if (!Number.isInteger(port) || port <= 1024) throw new Error('需要大於 1024 的整數埠，示範伺服器用埠加 2');
  const adapter = adapterArg ? path.resolve(adapterArg) : (await import('../lib/adapters.mjs')).writeAdapters(path.join(OUT, 'adapters')).fake;
  const DATA = path.join(OUT, 'data'), DEMO = path.join(OUT, 'demo-data');
  const seed = (data, demo = false) => {
    seedCompany(data, PROTO);
    write(path.join(data, 'ledger', 'state.json'), { schemaVersion: 1, intake: { state: 'complete' }, company: { name: '測試' }, tasks: [], milestones: [], events: [], ...(demo ? { demo: true } : {}) });
    fs.writeFileSync(path.join(data, 'ledger', '.lock'), String(process.pid));
    fs.mkdirSync(path.join(data, 'asks'), { recursive: true });
    fs.mkdirSync(path.join(data, 'ledger', 'answers'), { recursive: true });
  };
  seed(DATA); seed(DEMO, true);
  const pack = (id, questions, extra = {}) => ({ id, title: id, askedBy: 'Zero', askedAt: '2026-11-01T10:00:00Z', open: true, questions, ...extra });
  const event = pack('old-event', [{ id: 'q1', ask: '第一題', kind: 'choice', effect: 'now' }, { id: 'q2', ask: '第二題', kind: 'choice', effect: 'now' }, { id: 'money', ask: '款項', kind: 'money' }], { realEvent: { inputId: 'in-old', date: '2026-11-01' } });
  const acceptance = pack('acceptance', [{ id: 'ac1', ask: '驗收', kind: 'choice' }], { acceptance: { id: 'work' }, realEvent: { inputId: 'in-ac' } });
  const whatNext = pack('what-next', [{ id: 'next', ask: '接下來', kind: 'choice' }], { type: 'whatNext', realEvent: { inputId: 'in-next' } });
  const sheet = pack('sheet', [{ id: 's1', ask: '確認行' }], { type: 'changeList' });
  const required = pack('required', [{ id: 'r1', ask: '必答', kind: 'money' }]);
  const answered = pack('answered', [{ id: 'a1', ask: '已答' }], { realEvent: { inputId: 'in-a', date: '2026-11-01' } });
  const optional = pack('optional', [{ id: 'o1', ask: '可再補充' }]);
  for (const p of [event, sheet, required, answered, optional, acceptance, whatNext]) write(path.join(DATA, 'asks', p.id + '.json'), p);
  write(path.join(DATA, 'ledger', 'answers', 'answered.json'), { answers: { a1: { value: '已答' } } });
  write(path.join(DEMO, 'asks', event.id + '.json'), event);
  await certifyDirect(DATA, PROTO, adapter); await certifyDirect(DEMO, PROTO, adapter);
  const errors = [];
  function start(data, p) {
    const child = spawn(process.execPath, [path.join(PROTO, 'server.mjs'), '--port', String(p)], { cwd: PROTO, env: { ...process.env, SOS_DATA: data, SOS_ADAPTER: adapter, SOS_NO_OPEN: '1', SOS_FACT_MERGE: '1' }, stdio: ['ignore','pipe','pipe'], windowsHide: true });
    child.on('error', e => errors.push(e.message));
    const keep = chunk => { for (const line of String(chunk).split('\n')) if (/請求出錯/.test(line)) errors.push(line.trim()); };
    child.stdout.on('data', keep); child.stderr.on('data', keep); return child;
  }
  const server = start(DATA, port), demoServer = start(DEMO, port + 2);
  const base = 'http://127.0.0.1:' + port, demoBase = 'http://127.0.0.1:' + (port + 2);
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function ready(url) { for (let i = 0; i < 80; i++) { try { if ((await fetch(url + '/api/health')).ok) return true; } catch {} await sleep(250); } return false; }
  async function api(url, route, body) { const r = await fetch(url + route, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: url }, body: JSON.stringify(body) }); return { code: r.status, json: await r.json() }; }
  const post = (target, qids, reason = 'handled') => api(base, '/api/founder-op', { op: 'questionClose', target, value: { qids, reason } });
  const reopen = (target, qid) => api(base, '/api/founder-op', { op: 'questionReopen', target, value: { qid } });
  const asks = () => api(base, '/api/asks');
  const row = data => [...data.json.packs, ...data.json.todo, ...data.json.snoozed].find(p => p.id === 'old-event');
  try {
    if (!(await ready(base)) || !(await ready(demoBase))) throw new Error('伺服器未就緒：' + errors.join('；'));
    await usePass(base); await usePass(demoBase);
    const ledgerBefore = fs.readFileSync(path.join(DATA, 'ledger', 'state.json'), 'utf8');
    const beforeBatch = fs.readFileSync(path.join(DATA, 'asks', 'old-event.json'), 'utf8');
    for (const [label, target, ids] of [['事件款項題', 'old-event', ['money']], ['驗收包', 'acceptance', ['ac1']], ['接下來', 'what-next', ['next']], ['混合整批', 'old-event', ['q1', 'money']]]) {
      const denied = await post(target, ids);
      ok(label + '不可收起', denied.code === 400 && denied.json.error === 'notAllowed' && (label !== '混合整批' || fs.readFileSync(path.join(DATA, 'asks', 'old-event.json'), 'utf8') === beforeBatch), denied);
    }
    const start = await asks(), first = await post('old-event', ['q1']), afterFirst = await asks();
    ok('先收起一題：必答減一、包數不變', first.code === 202 && row(start).requiredLeft === 3 && row(afterFirst).requiredLeft === 2 && afterFirst.json.pendingCount === start.json.pendingCount, { start, first, afterFirst });
    const second = await post('old-event', ['q2'], 'stale'), afterSecond = await asks();
    ok('再收起一題：款項題仍待答，收起者均為創辦人', second.code === 202 && row(afterSecond).requiredLeft === 1 && afterSecond.json.pendingCount === start.json.pendingCount && row(afterSecond).closed.length === 2 && row(afterSecond).closed.every(q => q.closedBy === 'founder'), { second, afterSecond });
    const back = await reopen('old-event', 'q1'), afterBack = await asks();
    ok('取回後待答數增加，包數不變', back.code === 202 && row(afterBack).requiredLeft === 2 && afterBack.json.pendingCount === afterSecond.json.pendingCount, { back, afterBack });
    const snapshot = fs.readFileSync(path.join(DATA, 'asks', 'old-event.json'), 'utf8');
    const badBatch = await post('old-event', ['q1', 'missing']);
    ok('混合不合格題整批不寫入', badBatch.code === 409 && badBatch.json.error === 'stale' && same(badBatch.json.bad, ['missing']) && badBatch.json.message === NAMES.ui.factClosedStale + '。' && fs.readFileSync(path.join(DATA, 'asks', 'old-event.json'), 'utf8') === snapshot, badBatch);
    for (const [name, target, ids, status, error] of [['確認單','sheet',['s1'],400,'useSkip'], ['必答題','required',['r1'],400,'notAllowed'], ['已答題','answered',['a1'],409,'stale'], ['已收起','old-event',['q2'],409,'stale']]) {
      const result = await post(target, ids); ok(name + '拒收', result.code === status && result.json.error === error && same(result.json.bad, ids), result);
    }
    const invalid = await post('old-event', [], 'handled');
    ok('空題號拒收', invalid.code === 400 && invalid.json.error === 'invalid', invalid);
    const demo = await api(demoBase, '/api/founder-op', { op: 'questionClose', target: 'old-event', value: { qids: ['q1'], reason: 'handled' } });
    ok('示範資料拒收', demo.code === 409 && demo.json.error === 'demo', demo);
    const opt = await post('optional', ['o1']);
    ok('可再補充的題可收起', opt.code === 202 && same(opt.json.closed, ['o1']), opt);
    const legacy = await api(base, '/api/asks/reopen', { packId: 'old-event', qId: 'q2' });
    ok('舊路徑取回成功', legacy.code === 200 && legacy.json.ok === true, legacy);
    ok('伺服器操作不改帳本紀錄', fs.readFileSync(path.join(DATA, 'ledger', 'state.json'), 'utf8') === ledgerBefore);
    const queued = read(path.join(DATA, 'ledger', 'founder-ops.json'));
    const chosen = queued.filter(op => [first.json.op?.id, back.json.op?.id, legacy.code === 200 && queued.findLast(x => x.op === 'questionReopen' && x.value.qid === 'q2')?.id].includes(op.id));
    let merged = JSON.parse(ledgerBefore), inputCalls = 0;
    const ctx = vm.createContext({
      fs: { rmSync: () => {} }, path, createRequire, moduleUrl: pathToFileURL(path.join(PROTO, 'run.mjs')).href,
      readListStrict: () => chosen, loadState: () => structuredClone(merged), saveState: s => { merged = structuredClone(s); },
      mergeMoneyOps: () => ({ ok: true }), mergeCanvasOps: () => ({ ok: true, skipped: [] }),
      applyFounderOps, applyShellOps: s => s, founderEventTitle: titleFunction({ asks: path.join(DATA, 'asks') }),
      NAMES, localIso: () => '2026-11-13T10:00:00Z', log: () => {}, pushEvent: (s, e) => s.events.push(e), noteFounderInput: () => { inputCalls++; }
    });
    const merge = part('export function mergeFounderOpsBatch(', 'function mergeFounderOps()').replace('export function', 'function').replaceAll('import.meta.url', 'moduleUrl');
    vm.runInContext(merge + '\nthis.merge = mergeFounderOpsBatch;', ctx); ctx.merge('batch.json');
    ok('外殼合併收起及取回各一件時間線', merged.events.length === 3 && merged.events[0].title === '你收起了 1 題（事情已處理）' && merged.events[1].title === '你取回了一題：第一題', merged.events);
    ok('舊路徑取回亦有時間線，不算創辦人輸入', merged.events[2]?.title === '你取回了一題：第二題' && inputCalls === 0, { events: merged.events, inputCalls });
    // 頁面載入後題目改動：只在答案核對失敗時按原版本拒收。
    const stalePack = pack('stale-reply', [
      { id: 'follow', ask: '跟進結果', kind: 'choice', effect: 'now', overdueFollowUp: {}, options: [{ text: '已完成', apply: { op: 'followUpDone' } }, { text: '取消', apply: { op: 'followUpDrop' } }] },
      { id: 'remaining', ask: '其他事項', kind: 'choice', effect: 'now', options: [{ text: '確認' }, { text: '稍後' }] }
    ], { realEvent: { inputId: 'in-stale' } });
    const staleFile = path.join(DATA, 'asks', stalePack.id + '.json'); write(staleFile, stalePack);
    const loaded = await api(base, '/api/ask?id=' + stalePack.id), oldHash = loaded.json.hash;
    const submitReply = (hash, answers) => {
      const head = ['kind: ask-answer', 'ref: ' + stalePack.id, 'option: confirm', 'rev: 1', ...(hash ? ['hash: ' + hash] : []), 'batch: true', 'shownAt: 2026-11-13T10:00:00Z'];
      const machine = { format: 'startup-os.ask-reply/0.1', pack: stalePack.id, confirmedAt: '2026-11-13T10:00:00Z', batch: answers.map(a => a.id), answers };
      return api(base, '/api/submit', { kind: 'ask-answer', ref: stalePack.id, text: head.join('\n') + '\n\n```json\n' + JSON.stringify(machine) + '\n```\n' });
    };
    const replyDir = path.join(DATA, 'founder', 'replies'), filesBefore = fs.readdirSync(replyDir).sort();
    const badAnswer = [{ id: 'follow', value: '已完成', result: 'agreed' }];
    const wrongSame = await submitReply(oldHash, [{ id: 'follow', value: '無效' }]);
    ok('雜湊相同而答案錯誤維持 400', oldHash === packHash(stalePack) && wrongSame.code === 400 && wrongSame.json.error === 'answer-identity' && same(fs.readdirSync(replyDir).sort(), filesBefore), wrongSame);
    stalePack.questions[0].options[0].text = '已完成並確認'; write(staleFile, stalePack);
    const staleReply = await submitReply(oldHash, badAnswer);
    ok('舊頁選項變更回 409 且不寫回覆', oldHash !== packHash(stalePack) && staleReply.code === 409 && staleReply.json.error === 'stale' && staleReply.json.message === NAMES.ui.r6Stale && same(fs.readdirSync(replyDir).sort(), filesBefore), staleReply);
    const noHash = await submitReply('', badAnswer);
    ok('沒有雜湊而答案錯誤維持 400', noHash.code === 400 && noHash.json.error === 'answer-identity' && same(fs.readdirSync(replyDir).sort(), filesBefore), noHash);
    stalePack.questions[0].options[0].text = '已完成'; write(staleFile, stalePack);
    const closeOnly = await post(stalePack.id, ['follow']);
    const closedPack = read(staleFile);
    const validNoHash = await submitReply('', [{ id: 'remaining', value: '確認' }]);
    ok('有效答案欠雜湊回 409 且不寫回覆', validNoHash.code === 409 && validNoHash.json.error === 'stale' && validNoHash.json.message === NAMES.ui.r6Stale && same(fs.readdirSync(replyDir).sort(), filesBefore), validNoHash);
    const accepted = await submitReply(oldHash, [{ id: 'remaining', value: '確認' }]);
    ok('只收起一題仍接收其他有效答案', closeOnly.code === 202 && !!closedPack.questions[0].closed && packHash(closedPack) === oldHash && accepted.code === 200 && accepted.json.ok === true && fs.existsSync(path.join(replyDir, accepted.json.file)), { closeOnly, accepted });
    ok('伺服器沒有請求出錯', errors.length === 0, errors);
  } catch (error) { ok('伺服器整合測試', false, String(error?.stack || error)); }
  finally { server.kill(); demoServer.kill(); await sleep(300); }

  // 以真實事件流程建立確認單，另設測試世界避免影響上面的鎖定情境。
  let eventServer;
  try {
    const data = path.join(OUT, 'event-data');
    oldInstall(data, PROTO);
    const childEnv = { ...process.env, SOS_DATA: data, SOS_ADAPTER: adapter, SOS_SHEETS: '1', SOS_FACT_MERGE: '1', SOS_NO_OPEN: '1', CZ_NO_WELCOME: '1', SOS_CODEX_AUTH: path.join(OUT, 'no-real-codex-auth.json') };
    await certifyDirect(data, PROTO, adapter);
    const seeded = spawnSync(process.execPath, [path.join(PROTO, 'run.mjs'), '--type', 'rhythm', '--trigger', 'manual'], { cwd: PROTO, env: childEnv, encoding: 'utf8', timeout: 120000, windowsHide: true });
    if (seeded.error || seeded.status !== 0) throw new Error('初始化失敗：' + (seeded.error?.message || seeded.status));
    const stateFile = path.join(data, 'ledger', 'state.json'), state = read(stateFile);
    state.interviews = { ...(state.interviews || {}), nextOn: '2099-01-01' };
    state.peopleSync = { ...(state.peopleSync || {}), for: 'test' }; state.rolesSync = { for: 'test' };
    write(stateFile, state);
    const assumption = state.company.assumptions.find(item => item.pageRef === 'a1');
    const milestone = state.milestones.find(item => item.state === 'active') || state.milestones[0];
    if (!assumption || !milestone) throw new Error('初始化後缺少事件所需資料');
    write(path.join(data, 'replay-event.json'), { summary: '測試事件記錄。', grade: 'said', read: { summary: '已閱讀事件資料。', highlights: [] }, contrasts: [], items: [
      { kind: 'assumption', id: assumption.id, grade: 'did', why: '已有實際行動。' },
      { kind: 'milestone', id: milestone.id, done: true, why: '已完成。' }
    ] });
    eventServer = spawn(process.execPath, [path.join(PROTO, 'server.mjs'), '--port', String(port)], { cwd: PROTO, env: childEnv, stdio: 'ignore', windowsHide: true });
    eventServer.on('error', error => errors.push(error.message));
    if (!(await ready(base))) throw new Error('事件伺服器未就緒：' + errors.join('；'));
    forgetPass(base); await usePass(base);
    const seen = new Set((await api(base, '/api/status')).json.runs.map(run => run.id));
    const sent = await api(base, '/api/intake', { kind: 'note', type: 'event', text: '測試事件：陳經理已會面並安排跟進。', date: '2026-11-13' });
    if (sent.code !== 202) throw new Error('事件未接收：' + JSON.stringify(sent));
    let run;
    for (let i = 0; i < 180 && !run; i++) {
      run = (await api(base, '/api/status')).json.runs.find(item => !seen.has(item.id) && item.kind === 'note' && ['done', 'failed'].includes(item.state));
      if (!run) await sleep(250);
    }
    if (!run || run.state !== 'done') throw new Error('事件處理未完成：' + JSON.stringify(run));
    const input = read(stateFile).inputs.find(item => item.id === 'in-' + sent.json.id);
    if (!input?.packId) throw new Error('事件沒有產生題目包');
    const file = path.join(data, 'asks', input.packId + '.json'), made = read(file);
    if (made.type !== 'changeList' || made.questions.length < 2) throw new Error('事件沒有產生至少兩行確認單');
    const newer = pack('newer-sheet', [{ id: 'new-row', ask: '較新題目' }], { type: 'changeList' });
    write(path.join(data, 'asks', newer.id + '.json'), newer);
    // 介面 8.12 格式
    const superseded = { status: 'superseded', reasonKey: 'newerSheet', reason: '較新的建議取代未答題', by: { packId: newer.id, qId: 'new-row' }, at: '2026-11-14' };
    const [firstRow, secondRow] = made.questions;
    firstRow.closed = superseded; secondRow.closed = { status: 'withdrawn' }; write(file, made);
    const view = await api(base, '/api/ask?id=' + encodeURIComponent(made.id));
    const shown = view.json.pack?.questions.find(q => q.id === firstRow.id);
    ok('真實事件確認單交出被較新單收起的行', view.code === 200 && view.json.pack.questions.length === made.questions.length && same(shown?.closed, superseded), view);
    const ordinary = pack('ordinary-closed', [{ id: 'hidden', closed: { status: 'withdrawn' } }, { id: 'visible' }]);
    write(path.join(data, 'asks', ordinary.id + '.json'), ordinary);
    const ordinaryView = await api(base, '/api/ask?id=' + ordinary.id);
    ok('非確認單仍濾走已收起的題', ordinaryView.code === 200 && same(ordinaryView.json.pack.questions.map(q => q.id), ['visible']), ordinaryView);
    const opsFile = path.join(data, 'ledger', 'founder-ops.json');
    const beforePack = fs.readFileSync(file, 'utf8'), beforeOps = fs.existsSync(opsFile) ? fs.readFileSync(opsFile, 'utf8') : null;
    const expectedMessage = NAMES.t('qcUndoPartial', { reason: NAMES.ui.factWhySuperseded });
    const unchanged = () => fs.readFileSync(file, 'utf8') === beforePack && (fs.existsSync(opsFile) ? fs.readFileSync(opsFile, 'utf8') : null) === beforeOps;
    const legacyDenied = await api(base, '/api/asks/reopen', { packId: made.id, qId: firstRow.id });
    ok('舊路徑拒絕取回較新單收起的行且不寫入', legacyDenied.code === 409 && legacyDenied.json.error === 'superseded' && same(legacyDenied.json.bad, [firstRow.id]) && legacyDenied.json.message === expectedMessage && unchanged(), legacyDenied);
    const founderDenied = await reopen(made.id, firstRow.id);
    ok('創辦人路徑拒絕取回較新單收起的行且不寫入', founderDenied.code === 409 && founderDenied.json.error === 'superseded' && same(founderDenied.json.bad, [firstRow.id]) && founderDenied.json.message === expectedMessage && unchanged(), founderDenied);
    const withdrawn = await api(base, '/api/asks/reopen', { packId: made.id, qId: secondRow.id });
    ok('確認單一般收起的行仍可取回', withdrawn.code === 200 && withdrawn.json.ok && !read(file).questions.find(q => q.id === secondRow.id).closed, withdrawn);
    // 每週訪問舊題同樣是 superseded 並帶 by.packId（fact-ops、run.mjs 收起較舊一期），但不是 newerSheet，照舊可取回
    const legacyPack = read(file); legacyPack.questions.find(q => q.id === secondRow.id).closed = { status: 'superseded', reasonKey: 'interview', reason: '已有較新一期訪問', by: { packId: newer.id, qId: 'new-row' }, at: '2026-11-14' }; write(file, legacyPack);
    const oldSuperseded = await api(base, '/api/asks/reopen', { packId: made.id, qId: secondRow.id });
    ok('較新一期訪問收起的題（帶較新包編號）仍可取回', oldSuperseded.code === 200 && oldSuperseded.json.ok && !read(file).questions.find(q => q.id === secondRow.id).closed, oldSuperseded);
    const plainPack = read(file); plainPack.questions.find(q => q.id === secondRow.id).closed = { status: 'superseded' }; write(file, plainPack);
    const plainSuperseded = await api(base, '/api/asks/reopen', { packId: made.id, qId: secondRow.id });
    ok('沒有較新單編號的舊收起資料仍可取回', plainSuperseded.code === 200 && plainSuperseded.json.ok && !read(file).questions.find(q => q.id === secondRow.id).closed, plainSuperseded);
  } catch (error) { ok('真實事件確認單整合測試', false, String(error?.stack || error)); }
  finally {
    if (eventServer && eventServer.exitCode === null && eventServer.signalCode === null) {
      const ended = new Promise(resolve => eventServer.once('exit', resolve));
      eventServer.kill(); await Promise.race([ended, sleep(5000)]);
    }
  }
}
for (const result of results) console.log((result.pass ? 'PASS ' : 'FAIL ') + result.name + (result.pass ? '' : ' ' + JSON.stringify(result.detail)));
const passed = results.filter(r => r.pass).length;
console.log(`${passed}/${results.length} passed`);
if (passed !== results.length) process.exitCode = 1;
