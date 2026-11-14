// 工作票 38：核對更正輸入的伺服器收件，不執行外殼處理。
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { assertTestOut } from '../lib/out-guard.mjs';
import { seedCompany, usePass, certifyDirect } from '../lib/testkit.mjs';

const [protoArg, outArg, portArg, adapterArg] = process.argv.slice(2);
if (!protoArg || !outArg || !portArg || !adapterArg) throw new Error('需要 <原型資料夾> <新輸出資料夾> <埠> <假轉接器>');
const proto = path.resolve(protoArg), out = assertTestOut(outArg), port = Number(portArg), adapter = path.resolve(adapterArg);
if (fs.existsSync(out) || !Number.isInteger(port) || port < 1 || port > 65535) throw new Error('需要新輸出資料夾及有效的埠');
await new Promise((resolve, reject) => { const probe = net.createServer(); probe.once('error', reject); probe.listen(port, '127.0.0.1', () => probe.close(resolve)); });
fs.mkdirSync(out, { recursive: true });
const data = path.join(out, 'data'), ledger = path.join(data, 'ledger'), inbox = path.join(data, 'founder', 'inbox');
seedCompany(data, proto); fs.mkdirSync(ledger, { recursive: true }); fs.mkdirSync(inbox, { recursive: true });
const stateFile = path.join(ledger, 'state.json');
const state = { schemaVersion: 1, intake: { state: 'complete' }, company: { name: '測試' }, tasks: [], milestones: [], events: [], inputs: [
  ...['withdraw', 'date', 'date-assumed', 'date-both', 'date-false', 'date-empty', 'date-null', 'corrupt', 'wake', 'type', 'race'].map(id => ({ id: 'in-' + id, status: 'processed' })),
  { id: 'in-pending', status: 'unprocessed' }, { id: 'in-awaiting', status: 'awaitingFounder' }, { id: 'in-withdrawn', status: 'withdrawn' }
] };
fs.writeFileSync(stateFile, JSON.stringify(state));
fs.writeFileSync(path.join(ledger, '.lock'), String(process.pid));
await certifyDirect(data, proto, adapter);
const schema = createRequire(import.meta.url)(path.join(proto, 'schema.js'));
const formType = schema.FORM_TYPES.find(row => row.pick).formType;
const rejectedType = schema.FORM_TYPES.find(row => !row.pick).formType;
const base = `http://127.0.0.1:${port}`, checks = [], sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const ok = (name, pass) => { checks.push(!!pass); console.log((pass ? 'PASS ' : 'FAIL ') + name); };
const files = () => fs.readdirSync(inbox).filter(file => file.endsWith('-note-inputfix.md')).sort();
const post = async (target, value) => { const response = await fetch(base + '/api/founder-op', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify({ op: 'inputFix', target, value }) }); return { status: response.status, body: await response.json() }; };
let server, serverOutput = '';
try {
  server = spawn(process.execPath, [path.join(proto, 'server.mjs'), '--port', String(port)], { cwd: proto, env: { ...process.env, SOS_DATA: data, SOS_ADAPTER: adapter, SOS_NO_OPEN: '1' }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  server.stdout.on('data', data => { serverOutput += data; }); server.stderr.on('data', data => { serverOutput += data; });
  let spawnError; server.on('error', error => { spawnError = error; });
  let ready = false;
  for (let i = 0; i < 80 && !ready; i++) {
    if (spawnError || server.exitCode !== null) throw spawnError || new Error('伺服器提早結束');
    try { ready = (await fetch(base + '/api/health', { signal: AbortSignal.timeout(1000) })).ok; } catch { }
    if (!ready) await sleep(250);
  }
  if (!ready) throw new Error('伺服器未就緒');
  await usePass(base);
  const before = fs.readFileSync(stateFile, 'utf8');
  for (const [target, value] of [['in-withdraw', { how: 'withdraw' }], ['in-date', { how: 'date', eventDate: '2024-02-29' }], ['in-date-assumed', { how: 'date', dateAssumed: true }], ['in-date-empty', { how: 'date', eventDate: '', dateAssumed: true }], ['in-date-null', { how: 'date', eventDate: null, dateAssumed: true }], ['in-date-false', { how: 'date', eventDate: '2024-02-29', dateAssumed: false }], ['in-type', { how: 'type', formType }]]) {
    const prior = files(), result = await post(target, value), added = files().filter(file => !prior.includes(file));
    const raw = added.length === 1 ? fs.readFileSync(path.join(inbox, added[0]), 'utf8') : '';
    const match = /```json\s*([\s\S]*?)\s*```\s*$/.exec(raw);
    let machine; try { machine = match && JSON.parse(match[1]); } catch { }
    const expected = { opId: result.body.op?.id, inputId: target, ...Object.fromEntries(Object.entries(value).filter(([key, field]) => (key !== 'dateAssumed' || field === true) && (key !== 'eventDate' || !!field))) };
    ok((value.dateAssumed === true ? (value.eventDate ? '日期與假定標記' : '記不起確實日子') : value.how) + ' 排隊並寫入正確筆記', result.status === 202 && result.body.queued === true && typeof result.body.op?.id === 'string' && /^\d{4}-\d\d-\d\d-\d{6}-\d{3}-note-inputfix\.md$/.test(added[0] || '') && raw.startsWith('kind: note\ntype: inputfix\nat: ') && JSON.stringify(machine) === JSON.stringify(expected) && fs.readFileSync(stateFile, 'utf8') === before);
  }
  for (const [name, target, value] of [
    ['不存在', 'in-missing', { how: 'withdraw' }], ['未處理', 'in-pending', { how: 'withdraw' }],
    ['待創辦人', 'in-awaiting', { how: 'withdraw' }], ['已撤回', 'in-withdrawn', { how: 'withdraw' }],
    ['日期與假定標記矛盾', 'in-date-both', { how: 'date', eventDate: '2024-02-29', dateAssumed: true }], ['操作無效', 'in-race', { how: 'wrong' }], ['日期格式錯誤', 'in-race', { how: 'date', eventDate: '2026-2-03' }],
    ['日期不存在', 'in-race', { how: 'date', eventDate: '2026-02-30' }], ['無日期及假定標記', 'in-race', { how: 'date' }], ['假定標記非真', 'in-race', { how: 'date', dateAssumed: false }], ['假定標記非布林值', 'in-race', { how: 'date', dateAssumed: 'true' }], ['假定標記下日期不存在', 'in-race', { how: 'date', eventDate: '2026-02-30', dateAssumed: true }], ['類型不准選', 'in-race', { how: 'type', formType: rejectedType }],
    ['類型不存在', 'in-race', { how: 'type', formType: 'missing' }]
  ]) {
    const prior = files(), result = await post(target, value);
    ok(name + ' 拒收且不寫筆記', result.status === 400 && result.body.error === 'invalid' && JSON.stringify(files()) === JSON.stringify(prior));
  }
  const damaged = path.join(inbox, 'damaged-note-inputfix.md'); fs.writeFileSync(damaged, '損壞的內容');
  const corrupt = await post('in-corrupt', { how: 'withdraw' });
  await sleep(50);
  ok('損壞筆記不阻擋其他輸入並記錄', corrupt.status === 202 && serverOutput.includes('略過損壞的輸入更正筆記：damaged-note-inputfix.md'));
  fs.unlinkSync(damaged);
  const duplicateBefore = files(), duplicate = await post('in-withdraw', { how: 'withdraw' });
  ok('重複送出回 stale 且只保留原有筆記', duplicate.status === 409 && duplicate.body.error === 'stale' && duplicate.body.message === '這次輸入已有一項更正正在處理，請稍後再看。' && JSON.stringify(files()) === JSON.stringify(duplicateBefore));
  const raceBefore = files(), race = await Promise.all([post('in-race', { how: 'withdraw' }), post('in-race', { how: 'withdraw' })]);
  ok('同時送出只有一份排隊', race.filter(row => row.status === 202).length === 1 && race.filter(row => row.status === 409 && row.body.error === 'stale').length === 1 && files().length === raceBefore.length + 1);
  fs.unlinkSync(path.join(ledger, '.lock'));
  const wake = await post('in-wake', { how: 'withdraw' });
  const wakeFile = files().find(file => fs.readFileSync(path.join(inbox, file), 'utf8').includes(wake.body.op?.id || '\u0000')); let processed = false;
  for (let i = 0; i < 60 && !processed; i++) { await sleep(250); processed = !!wakeFile && !fs.existsSync(path.join(inbox, wakeFile)); }
  ok('合法更正喚醒外殼並處理收件筆記', wake.status === 202 && processed);
  let wakeStatus;
  for (let i = 0; i < 60; i++) {
    wakeStatus = JSON.parse(fs.readFileSync(stateFile, 'utf8')).inputs?.find(input => input.id === 'in-wake')?.status;
    if (wakeStatus === 'withdrawn') break;
    await sleep(250);
  }
  ok('喚醒後帳本輸入狀態改為已撤回', wake.status === 202 && processed && wakeStatus === 'withdrawn');
  const demoState = JSON.parse(before); demoState.demo = true; fs.writeFileSync(stateFile, JSON.stringify(demoState));
  const prior = files(), demo = await post('in-date', { how: 'date', eventDate: '2026-01-01' });
  ok('示範資料拒收且不寫筆記', demo.status === 409 && demo.body.error === 'demo' && JSON.stringify(files()) === JSON.stringify(prior));
} catch (error) { ok('伺服器測試出錯：' + String(error), false); }
finally {
  if (server && server.exitCode === null && server.signalCode === null) {
    const ended = new Promise(resolve => server.once('exit', resolve)); server.kill(); await Promise.race([ended, sleep(5000)]);
    if (server.exitCode === null && server.signalCode === null) ok('伺服器已關閉', false);
  }
  const passed = checks.filter(Boolean).length; console.log(`${passed}/${checks.length} passed`); if (passed !== checks.length) process.exitCode = 1;
}
