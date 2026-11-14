// 工作票 39：核對自動處理的純函數及伺服器回應。
// 用法：node auto-handled-test.mjs <原型資料夾> <全新輸出資料夾> <埠> <假轉接器>
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { assertTestOut } from '../lib/out-guard.mjs';
import { seedCompany, usePass, certifyDirect } from '../lib/testkit.mjs';

const [protoArg, outArg, portArg, adapterArg] = process.argv.slice(2);
if (!protoArg || !outArg || !portArg || !adapterArg) throw new Error('需要 <原型資料夾> <新輸出資料夾> <埠> <假轉接器>');
const proto = path.resolve(protoArg), out = assertTestOut(outArg), port = Number(portArg), adapter = path.resolve(adapterArg);
if (fs.existsSync(out) || !Number.isInteger(port) || port < 1 || port > 65535) throw new Error('需要新輸出資料夾及有效的埠');
await new Promise((resolve, reject) => { const probe = net.createServer(); probe.once('error', reject); probe.listen(port, '127.0.0.1', () => probe.close(resolve)); });
fs.mkdirSync(out, { recursive: true });
const { autoHandledInputs } = await import(pathToFileURL(path.join(proto, 'dash-lib.mjs')).href);
const checks = [], ok = (name, pass) => { checks.push(!!pass); console.log((pass ? 'PASS ' : 'FAIL ') + name); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const now = Date.now(), day = 24 * 60 * 60 * 1000, iso = n => new Date(now + n * day).toISOString();
const auto = { id: 'in-auto', autoConfirmPackId: 'pack-auto', status: 'processed', title: '自動確認', processedAt: iso(-1) };
const founder = { id: 'in-founder', status: 'processed', title: '創辦人確認', processedAt: iso(-1) };
const old = { ...auto, id: 'in-old', processedAt: iso(-8) };
const expected = { inputId: auto.id, packId: auto.autoConfirmPackId, title: auto.title, at: auto.processedAt };
const select = inputs => autoHandledInputs({ inputs }, { now });
ok('合資格輸入的四個欄位', same(select([auto]), [expected]));
const simulatedNow = now - 30 * day, simulatedInput = { ...auto, processedAt: new Date(simulatedNow - day).toISOString() };
ok('指定較早時鐘時列出其前一日的輸入', same(autoHandledInputs({ inputs: [simulatedInput] }, { now: simulatedNow }), [{ ...expected, at: simulatedInput.processedAt }]));
ok('創辦人確認不列出', same(select([founder]), []));
ok('超過七日不列出', same(select([old]), []));
ok('待創辦人及已撤回不列出', same(select([{ ...auto, status: 'awaitingFounder' }, { ...auto, status: 'withdrawn' }]), []));
ok('沒有時間或無效時間不列出', same(select([{ ...auto, processedAt: undefined }, { ...auto, processedAt: '無效' }]), []));
const newer = { ...auto, id: 'in-newer', title: '', processedAt: iso(0) };
ok('由新到舊排列及空標題', same(select([auto, newer]).map(item => [item.inputId, item.title]), [['in-newer', ''], ['in-auto', '自動確認']]));
ok('非預期帳本格式安全回傳空陣列', [null, {}, { inputs: {} }].every(state => same(autoHandledInputs(state, { now }), [])));
ok('七日邊界包含、未來時間排除', same(select([{ ...auto, id: 'in-edge', processedAt: iso(-7) }, { ...auto, processedAt: iso(1) }]).map(item => item.inputId), ['in-edge']));
ok('空標記及非字串標記不列出', same(select([null, { ...auto, autoConfirmPackId: '' }, { ...auto, autoConfirmPackId: 1 }]), []));

const data = path.join(out, 'data'), ledger = path.join(data, 'ledger');
seedCompany(data, proto); fs.mkdirSync(ledger, { recursive: true });
const stateFile = path.join(ledger, 'state.json');
const state = { schemaVersion: 1, intake: { state: 'complete' }, company: { name: '測試' }, tasks: [], milestones: [], events: [], inputs: [] };
fs.writeFileSync(stateFile, JSON.stringify(state));
fs.writeFileSync(path.join(ledger, '.lock'), String(process.pid));
await certifyDirect(data, proto, adapter);
const base = `http://127.0.0.1:${port}`, sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let server;
try {
  server = spawn(process.execPath, [path.join(proto, 'server.mjs'), '--port', String(port)], { cwd: proto, env: { ...process.env, SOS_DATA: data, SOS_ADAPTER: adapter, SOS_NO_OPEN: '1' }, stdio: 'ignore', windowsHide: true });
  let spawnError; server.on('error', error => { spawnError = error; });
  let ready = false;
  for (let i = 0; i < 80 && !ready; i++) {
    if (spawnError || server.exitCode !== null) throw spawnError || new Error('伺服器提早結束');
    try { ready = (await fetch(base + '/api/health', { signal: AbortSignal.timeout(1000) })).ok; } catch { }
    if (!ready) await sleep(250);
  }
  if (!ready) throw new Error('伺服器未就緒');
  await usePass(base);
  const getAsks = async () => { const response = await fetch(base + '/api/asks'); if (!response.ok) throw new Error('待決事項讀取失敗：' + response.status); return response.json(); };
  const before = await getAsks();
  state.inputs = [auto, founder, old]; fs.writeFileSync(stateFile, JSON.stringify(state));
  const after = await getAsks();
  ok('伺服器只列最近自動處理輸入', same(after.autoHandled, [expected]));
  ok('自動處理不影響待決數字', after.pendingCount === before.pendingCount);
  console.log('回應實例：' + JSON.stringify({ autoHandled: after.autoHandled, pendingCount: after.pendingCount }));
} catch (error) { ok('伺服器測試出錯：' + String(error), false); }
finally {
  if (server && server.exitCode === null && server.signalCode === null) {
    const ended = new Promise(resolve => server.once('exit', resolve)); server.kill(); await Promise.race([ended, sleep(5000)]);
    if (server.exitCode === null && server.signalCode === null) ok('伺服器已關閉', false);
  }
  const passed = checks.filter(Boolean).length; console.log(`${passed}/${checks.length} passed`); if (passed !== checks.length) process.exitCode = 1;
}
