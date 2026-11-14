// 臨時工作與現有工作關聯：經伺服器及外殼驗收，使用隔離的假 AI。
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { spawn, spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { oldInstall } from '../fixtures/old-install.mjs';
import { pinInterviewDay } from '../lib/interview-pin.mjs';
import { certifyDirect, usePass } from '../lib/testkit.mjs';

const [protoArg, outArg, portArg, fakeArg] = process.argv.slice(2);
if (!protoArg || !outArg || !portArg || !fakeArg) throw Error('需要原型、全新輸出目錄、埠及假 AI 設定');
const proto = path.resolve(protoArg), out = path.resolve(outArg), port = Number(portArg), fake = path.resolve(fakeArg);
if (fs.existsSync(out) || !Number.isInteger(port) || port < 1 || port > 65535) throw Error('輸出目錄或埠無效');
const ports = spawnSync('netstat', ['-ano', '-p', 'tcp'], { encoding: 'utf8', windowsHide: true });
if (ports.status !== 0 || ports.stdout.split(/\r?\n/).some(line => new RegExp(':' + port + '\\s').test(line) && /LISTENING/i.test(line))) throw Error('埠檢查未通過');
fs.mkdirSync(out, { recursive: true });
const data = path.join(out, 'data'); fs.mkdirSync(data, { recursive: true });
oldInstall(data, proto);
const adapter = JSON.parse(fs.readFileSync(fake, 'utf8'));
const wrapper = path.join(out, 'replay-fake.mjs'), replay = path.join(data, 'replay-request.json');
fs.writeFileSync(wrapper, `import fs from 'node:fs';\nimport path from 'node:path';\nimport { spawnSync } from 'node:child_process';\nconst r = spawnSync(process.execPath, [${JSON.stringify(adapter.args[0])}, ...process.argv.slice(2)], { encoding: 'utf8', windowsHide: true });\nif (r.stdout) process.stdout.write(r.stdout); if (r.stderr) process.stderr.write(r.stderr);\nif (r.status !== 0) process.exit(r.status || 1);\nif (fs.existsSync('job.json') && JSON.parse(fs.readFileSync('job.json')).type === 'note' && fs.existsSync('out/ask.json')) { const f = 'out/ask.json', a = JSON.parse(fs.readFileSync(f)), p = JSON.parse(fs.readFileSync(${JSON.stringify(replay)})); Object.assign(a, p.fields); if (a.target === '__own_task__') { const s = JSON.parse(fs.readFileSync(${JSON.stringify(path.join(data, 'ledger', 'status.json'))})); const run = s.runs.find(r => r.id === path.basename(process.cwd())); if (!run || !run.ref) throw Error('找不到本次工作'); a.target = 'a-' + run.ref; } a.questions.forEach(q => { q.ask = p.label + '：' + q.ask; }); fs.writeFileSync(f, JSON.stringify(a)); }\n`);
const adapterPath = path.join(out, 'replay-adapter.json');
fs.writeFileSync(adapterPath, JSON.stringify({ ...adapter, args: [wrapper] }, null, 2));
const ask = await import(pathToFileURL(path.join(proto, 'ask-lib.mjs')).href);
const childEnv = { ...process.env, SOS_DATA: data, SOS_ADAPTER: adapterPath, SOS_NO_OPEN: '1', CZ_NO_WELCOME: '1' };
const stateFile = path.join(data, 'ledger', 'state.json'), read = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const state = () => read(stateFile), save = s => fs.writeFileSync(stateFile, JSON.stringify(s, null, 2));
const base = `http://127.0.0.1:${port}`, sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [], ok = (name, value) => { results.push(!!value); console.log((value ? 'PASS ' : 'FAIL ') + name); };
// 重擬時若明確交回無效欄位，清走本票先前寫入的關聯。
const source = fs.readFileSync(path.join(proto, 'run.mjs'), 'utf8');
const start = source.indexOf('function markRequest('), end = source.indexOf('// 改次序／加一站、臨時工作', start);
if (start < 0 || end < 0) throw Error('找不到核對函數');
let revisedTask = { id: 'a-ref', relatedTaskId: 'founder-task', actorIds: ['actor-a'] };
const context = { currentRoute: () => [], loadState: () => ({ tasks: [revisedTask], company: { actors: [] } }), upsertTask: patch => { revisedTask = { ...revisedTask, ...patch }; }, clip: (s, n) => s.slice(0, n) };
vm.createContext(context); vm.runInContext(source.slice(start, end), context);
context.markRequest({ noteType: 'adhoc', ref: 'ref', supplementOf: 'old' }, { target: 'missing', actors: ['missing'] }, [{ questions: [] }]);
ok('重擬明確交回無效欄位時清走舊關聯', revisedTask.relatedTaskId === undefined && revisedTask.actorIds === undefined);
// 舊輸入沒有類型欄位時，仍須按原有路線顯示正確類型。
for (const [type, formType] of [['adhoc', 'ask'], ['order', 'plan']]) {
  const legacyInput = { id: 'in-legacy', via: type };
  const prepared = { ok: true, packs: [{ questions: [] }], warnings: [], dropped: [] };
  const testContext = { fs: { existsSync: () => true }, path, DIR: {}, U: { reqAwaiting: '等你確認' }, readJSON: f => f.endsWith('job.json') ? null : {}, preparePacks: () => prepared,
    isRequest: () => false, loadState: () => ({ inputs: [legacyInput] }), placeTyped: packs => packs, setRequestInput: () => {}, upsertTask: () => {}, log: () => {} };
  vm.createContext(testContext);
  const first = source.indexOf('function takeAIQuestions('), last = source.indexOf('// 請 Zero 做一件事／想改計劃的輸入紀錄', first);
  if (first < 0 || last < 0) throw Error('找不到題目包處理函數');
  vm.runInContext(source.slice(first, last), testContext);
  const run = { kind: 'note', noteType: type, ref: 'legacy', result: {} };
  testContext.takeAIQuestions('sandbox', run);
  ok(type + ' 舊輸入缺少類型時按路線推導', run.result.asks[0].sheet.formType === formType && run.result.asks[0].sheet.inputId === legacyInput.id);
}
const get = async p => (await fetch(base + p)).json();
const post = async (p, body) => { const r = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
async function waitFor(fn, ms = 60000) { const end = Date.now() + ms; while (Date.now() < end) { try { const v = await fn(); if (v) return v; } catch {} await sleep(250); } throw Error('等候逾時'); }
const runs = async () => (await get('/api/status')).runs;
const idle = () => waitFor(async () => { const s = await get('/api/status'); return !s.busy && !s.pending.length; });
const pack = id => read(path.join(data, 'asks', id + '.json'));
async function reply(p, answers) {
  const machine = { format: 'startup-os.ask-reply/0.1', pack: p.id, confirmedAt: ask.localIso(), batch: answers.map(a => a.id), answers };
  const head = ['kind: ask-answer', 'ref: ' + p.id, 'option: confirm', 'rev: 1', 'hash: ' + ask.packHash(p), 'batch: true', 'shownAt: ' + ask.localIso()];
  const before = (await runs()).map(r => r.id), r = await post('/api/submit', { kind: 'ask-answer', ref: p.id, text: head.join('\n') + '\n\n# 答案\n\n```json\n' + JSON.stringify(machine) + '\n```\n' });
  if (r.status !== 200) throw Error('答案未獲接收：' + JSON.stringify(r));
  const done = await waitFor(async () => (await runs()).find(x => !before.includes(x.id) && x.ref === p.id && ['done', 'failed'].includes(x.state)));
  await idle(); if (done.state !== 'done') throw Error('答案處理失敗：' + JSON.stringify(done));
}
let srv;
try {
  await certifyDirect(data, proto, adapterPath);
  const init = spawnSync(process.execPath, [path.join(proto, 'run.mjs'), '--type', 'rhythm', '--trigger', 'manual'], { cwd: proto, env: childEnv, encoding: 'utf8', timeout: 90000, windowsHide: true });
  if (init.status !== 0) throw Error('初始化失敗：' + String(init.error || init.stderr || init.status).slice(-500));
  const settings = state(); pinInterviewDay(settings, data); settings.peopleSync = { ...(settings.peopleSync || {}), pending: [] }; save(settings);
  srv = spawn(process.execPath, [path.join(proto, 'server.mjs'), '--port', String(port)], { cwd: proto, env: childEnv, stdio: 'ignore', windowsHide: true });
  await usePass(base); await idle();
  const initial = state(); initial.tasks = [...(initial.tasks || []), { id: 'founder-task', title: '寄報價單給甲公司', owner: 'founder', status: 'planned', dueAt: '2026-12-31', history: [{ note: '原有紀錄' }] }];
  initial.company = initial.company || {}; initial.company.actors = [{ id: 'actor-a', name: '甲公司', kind: 'customer' }, { id: 'actor-merged', name: '已合併', mergedInto: 'actor-a' }]; save(initial);
  const original = JSON.stringify(initial.tasks.find(t => t.id === 'founder-task')), beforeIds = new Set(initial.tasks.map(t => t.id));
  async function request(label, fields) {
    fs.writeFileSync(replay, JSON.stringify({ label, fields }));
    const before = (await runs()).map(r => r.id), sent = await post('/api/intake', { kind: 'note', type: 'adhoc', text: '請 Zero 處理' + label + '。' });
    if (sent.status !== 202) throw Error('收件失敗：' + JSON.stringify(sent));
    const done = await waitFor(async () => (await runs()).find(r => !before.includes(r.id) && r.ref === sent.body.id && r.noteType === 'adhoc' && ['done', 'failed'].includes(r.state)));
    await idle(); if (done.state !== 'done') throw Error('擬題失敗：' + JSON.stringify(done));
    const input = state().inputs.find(i => i.id === 'in-' + sent.body.id);
    return { id: sent.body.id, task: state().tasks.find(t => t.id === 'a-' + sent.body.id), pack: pack(input.packId) };
  }
  const valid = await request('關聯報價', { target: 'founder-task', actors: ['actor-a', 'missing', 'actor-merged', 'actor-a'] });
  const validRun = (await runs()).find(r => r.ref === valid.id && r.noteType === 'adhoc');
  const validItems = JSON.parse(fs.readFileSync(path.join(data, 'sandbox', validRun.id, 'items.json'), 'utf8'));
  ok('要求背景有產生時間', typeof validItems.asOf?.generatedAt === 'string' && validItems.asOf.generatedAt.length > 0);
  ok('有效工作及未合併對象寫入臨時工作', valid.task.relatedTaskId === 'founder-task' && JSON.stringify(valid.task.actorIds) === JSON.stringify(['actor-a']));
  ok('題目包保留關聯編號、標題及有效對象', valid.pack.request.target === 'founder-task' && valid.pack.request.targetTitle === '寄報價單給甲公司' && JSON.stringify(valid.pack.request.actors) === JSON.stringify(['actor-a']));
  ok('現有工作完全相同及只新增一項臨時工作', JSON.stringify(state().tasks.find(t => t.id === 'founder-task')) === original && JSON.stringify(state().tasks.filter(t => !beforeIds.has(t.id)).map(t => t.id)) === JSON.stringify([valid.task.id]));
  await reply(valid.pack, valid.pack.questions.map(q => ({ id: q.id, value: q.kind === 'date' ? '2026-12-15' : q.value, changed: true })));
  const after = state(), temporary = after.tasks.find(t => t.id === valid.task.id);
  ok('期限只寫入臨時工作', temporary.dueAt === '2026-12-15' && JSON.stringify(after.tasks.find(t => t.id === 'founder-task')) === original);
  const delivery = after.events.find(e => e.title.startsWith('Zero 完成臨時工作：') && e.relatedIds?.includes(valid.task.id));
  ok('交付事件包含現有工作', !!delivery && delivery.relatedIds.includes('founder-task'));
  const acceptance = pack(temporary.packId);
  await reply(acceptance, [{ id: 'accept', value: '接受', changed: true }, { id: 'reason', value: '不用改', changed: false }]);
  ok('驗收事件包含現有工作且原工作不變', state().events.some(e => e.title.startsWith('接受：') && e.relatedIds?.includes(valid.task.id) && e.relatedIds.includes('founder-task')) && JSON.stringify(state().tasks.find(t => t.id === 'founder-task')) === original);
  const invalid = await request('無效關聯', { target: 'missing-task', actors: ['missing', 'actor-merged'] });
  ok('不存在工作及無效對象均略去', !invalid.task.relatedTaskId && !invalid.task.actorIds && !invalid.pack.request.target && !invalid.pack.request.actors);
  const own = await request('自己的臨時工作', { target: '__own_task__' });
  ok('自己的臨時工作視作新增，不寫入工作或題目包關聯', !own.task.relatedTaskId && !own.pack.request.target && !own.pack.request.targetTitle);
  const legacy = await request('舊格式', {});
  ok('舊格式沒有新增關聯欄位', !legacy.task.relatedTaskId && !legacy.task.actorIds && !legacy.pack.request.target && !legacy.pack.request.actors);
  // 直接交出的兩類要求及其補充，均經真實伺服器和外殼核對。
  for (const [type, formType] of [['adhoc', 'ask'], ['order', 'plan']]) {
    fs.writeFileSync(replay, JSON.stringify({ label: '直接要求' + type, fields: {} }));
    const before = (await runs()).map(r => r.id);
    const sent = await post('/api/intake', { kind: 'note', type, text: '直接交出的測試要求 ' + type });
    if (sent.status !== 202) throw Error('直接要求收件失敗：' + JSON.stringify(sent));
    const done = await waitFor(async () => (await runs()).find(r => !before.includes(r.id) && r.ref === sent.body.id && r.noteType === type && ['done', 'failed'].includes(r.state)));
    await idle();
    if (done.state !== 'done') throw Error('直接要求擬題失敗：' + JSON.stringify(done));
    const input = state().inputs.find(i => i.id === 'in-' + sent.body.id), first = pack(input.packId);
    ok(type + ' 直接要求有正確確認單且沒有雜項', first.type === type && first.sheet?.inputId === input.id && first.sheet?.formType === formType && !first.questions.some(q => q.row?.op === 'misc'));
    const supplement = await post('/api/intake', { kind: 'note', type: 'event', supplementOf: first.id, text: '補充這項直接要求。', files: [{ name: '補充.txt', data: Buffer.from('補充附件內容').toString('base64') }] });
    ok(type + ' 確認單接收補充及附件', [200, 202].includes(supplement.status));
    if (![200, 202].includes(supplement.status)) continue;
    const updated = await waitFor(() => { const current = state().inputs.find(i => i.id === input.id); return current?.packId !== first.id && current?.corrections?.some(c => c.how === 'supplement' && c.status === 'done') ? current : null; });
    const next = pack(updated.packId), closed = pack(first.id);
    ok(type + ' 補充重擬連接舊單、保留附件並收起未答題', next.sheet?.revisionOf === first.id && next.sheet?.inputId === input.id && next.sheet?.formType === formType && next.sheet?.files?.length > 0 && closed.questions.every(q => q.closed && q.revisedBy === next.id));
    await idle();
  }
} catch (e) { results.push(false); console.log('FAIL 流程：' + String(e.stack || e)); }
finally {
  if (srv && srv.exitCode === null && srv.signalCode === null) { const ended = new Promise(resolve => srv.once('exit', resolve)); srv.kill(); await Promise.race([ended, sleep(5000)]); }
  if (srv && srv.exitCode === null && srv.signalCode === null) { results.push(false); console.log('FAIL 伺服器未關閉'); }
  console.log(`${results.filter(Boolean).length}/${results.length} passed`); if (results.some(x => !x)) process.exitCode = 1;
}
