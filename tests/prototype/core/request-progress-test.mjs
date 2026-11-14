// 真實伺服器及假 AI：核對要求與改計劃的進度。
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { assertTestOut } from '../lib/out-guard.mjs';
import { oldInstall } from '../fixtures/old-install.mjs';
import { certifyDirect, usePass, forgetPass } from '../lib/testkit.mjs';

const [protoArg, outArg, portArg, fakeArg] = process.argv.slice(2);
if (!protoArg || !outArg || !portArg || !fakeArg) throw Error('需要原型、輸出、埠及假 AI 設定');
const proto = path.resolve(protoArg), out = assertTestOut(outArg), port = Number(portArg), fake = path.resolve(fakeArg);
if (fs.existsSync(out) || !Number.isInteger(port) || port < 1025 || port > 65534) throw Error('輸出已存在或埠不在指定範圍');
const listening = () => spawnSync('netstat', ['-ano', '-p', 'tcp'], { encoding: 'utf8' }).stdout.split(/\r?\n/).filter(l => /LISTENING/.test(l) && new RegExp(`:${port}\\s`).test(l));
if (listening().length) throw Error('埠已被佔用');
fs.mkdirSync(out, { recursive: true });
const data = path.join(out, 'data'); oldInstall(data, proto); await certifyDirect(data, proto, fake);
const base = `http://127.0.0.1:${port}`, sleep = ms => new Promise(r => setTimeout(r, ms));
const read = f => JSON.parse(fs.readFileSync(f, 'utf8')), state = () => read(path.join(data, 'ledger', 'state.json'));
const until = async (fn, ms = 90000) => { const end = Date.now() + ms; while (Date.now() < end) { try { const v = await fn(); if (v) return v; } catch {} await sleep(250); } throw Error('等候逾時'); };
const get = async p => (await fetch(base + p)).json();
const post = async (p, body) => { const r = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify(body) }); return { code: r.status, json: await r.json() }; };
const seen = async () => new Set((await get('/api/status')).runs.map(r => r.id));
async function intake(type, text) {
  const before = await seen(), sent = await post('/api/intake', { kind: 'note', type, text, date: '2026-11-13' });
  if (sent.code !== 202) throw Error('交件失敗 ' + JSON.stringify(sent));
  const run = await until(async () => (await get('/api/status')).runs.find(r => !before.has(r.id) && r.kind === 'note' && r.ref === sent.json.id && ['done', 'failed'].includes(r.state)), 180000);
  await sleep(1500); return { id: 'in-' + sent.json.id, run };
}
async function answer(id, choice) {
  const pack = read(path.join(data, 'asks', id + '.json')), view = await get('/api/ask?id=' + encodeURIComponent(id));
  const answers = pack.questions.map(q => ({ id: q.id, value: choice || q.value || (q.options || [])[0]?.text || '沒有' }));
  const now = new Date().toISOString(), machine = { format: 'startup-os.ask-reply/0.1', pack: id, confirmedAt: now, batch: answers.map(a => a.id), answers };
  const text = ['kind: ask-answer', 'ref: ' + id, 'option: confirm', 'rev: 1', 'hash: ' + view.hash, 'batch: false', 'shownAt: ' + now, '', '```json', JSON.stringify(machine), '```', ''].join('\n');
  const before = await seen(), sent = await post('/api/submit', { kind: 'ask-answer', ref: id, text });
  if (sent.code !== 200) throw Error('作答失敗 ' + JSON.stringify(sent));
  const run = await until(async () => (await get('/api/status')).runs.find(r => !before.has(r.id) && r.kind === 'ask' && r.ref === id && ['done', 'failed'].includes(r.state)));
  await sleep(1500); if (run.state !== 'done') throw Error('作答工作失敗 ' + JSON.stringify(run));
}
const view = async id => (await get('/api/input?id=' + encodeURIComponent(id))).input;
const snapshot = v => ({ code: v.status.code, tag: v.status.tag, reason: v.reason, effects: v.effects.map(e => e.text) });
const results = [], ok = (label, pass, detail) => { results.push(!!pass); console.log((pass ? 'PASS ' : 'FAIL ') + label + ' ' + JSON.stringify(detail)); };
let server;
try {
  server = spawn(process.execPath, [path.join(proto, 'server.mjs'), '--port', String(port)], { cwd: proto, env: { ...process.env, SOS_DATA: data, SOS_ADAPTER: fake, SOS_SHEETS: '1', SOS_NO_OPEN: '1', CZ_NO_WELCOME: '1', SOS_CODEX_AUTH: path.join(out, 'no-real-codex-auth.json') }, stdio: 'ignore', windowsHide: true });
  await until(async () => (await fetch(base + '/api/health')).ok, 30000); await usePass(base);
  const text = '請準備一頁簡介，星期五要。', first = await intake('adhoc', text), awaiting = await view(first.id);
  const input = state().inputs.find(i => i.id === first.id), title = state().tasks.find(t => t.id === 'a-' + first.id.slice(3))?.title;
  await answer(input.packId); const started = await view(first.id);
  const expected = `Zero 已按你確認的範圍開始做「${title}」，完成後會請你驗收。`;
  ok('請 Zero 做一件事', first.run.state === 'done' && awaiting.status.code === 'awaiting' && started.status.code === 'updated' && started.effects.some(e => e.text === expected && e.targetKind === 'task' && e.targetId === ''), { awaiting: snapshot(awaiting), answered: snapshot(started) });
  const second = await intake('adhoc', '再交一次。\n' + text), dropped = await view(second.id), raw = state().inputs.find(i => i.id === second.id), task = state().tasks.find(t => t.id === 'a-' + second.id.slice(3));
  const reason = '此要求與你先前回答過的問題相同，因此不再重複提問；如需再改，請寫清新做法後再提交。';
  ok('同一要求再交', second.run.state === 'done' && raw.status === 'processed' && task?.status === 'cancelled' && dropped.status.code === 'noeffect' && dropped.reason === reason, { run: second.run.state, input: raw.status, task: task?.status, ...snapshot(dropped) });
  for (const choice of ['採用新次序', '維持現有次序']) {
    const order = await intake('order', '想改計劃：' + choice), orderInput = state().inputs.find(i => i.id === order.id);
    await answer(orderInput.packId, choice); const result = await view(order.id);
    const pass = choice === '採用新次序' ? result.status.code === 'updated' && result.effects.some(e => e.text.startsWith('已按你的選擇更新路線') && e.targetKind === 'route' && e.targetId === '') : result.status.code === 'noeffect' && result.reason === '路線維持不變';
    ok('想改計劃：' + choice, order.run.state === 'done' && pass, snapshot(result));
  }
} catch (e) { ok('測試流程', false, String(e.stack || e)); }
finally {
  forgetPass(base);
  if (server && server.exitCode === null && server.signalCode === null) { const ended = new Promise(r => server.once('exit', r)); server.kill(); await ended; }
  if (listening().length) ok('伺服器已關閉', false, '埠仍在聽');
}
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
if (results.some(x => !x)) process.exitCode = 1;
