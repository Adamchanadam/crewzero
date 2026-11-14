import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { oldInstall } from '../fixtures/old-install.mjs';
import { pinInterviewDay } from '../lib/interview-pin.mjs';
import { certifyDirect, usePass, forgetPass } from '../lib/testkit.mjs';

const [protoArg, outArg, port, fake] = process.argv.slice(2);
assert.ok(protoArg && outArg && port && fake, 'expected {proto} {out} {port} {fake}');
const proto = path.resolve(protoArg), out = path.resolve(outArg), data = path.join(out, 'data');
const base = `http://127.0.0.1:${port}`;
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const write = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const until = async (fn, timeout = 45000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) { const value = await fn(); if (value) return value; await sleep(250); }
  throw new Error('等待逾時');
};
const results = [];
async function check(name, fn) {
  try { await fn(); results.push({ name, ok: true }); }
  catch (e) { results.push({ name, ok: false, error: String(e.message).replace(/\s*\r?\n\s*/g, ' ') }); }
}
const request = async (route, body) => {
  const response = await fetch(base + route, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify(body) });
  return { code: response.status, json: await response.json() };
};
const jpeg = '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';
const item = (payer, amount, what) => ({ kind: 'money', dir: 'out', amount, currency: 'HKD', date: '2026-11-06', payer, what, category: 'tools', file: 'receipt.jpg', quote: `HK$${amount}`, why: '收據列明已付款。' });
const state = () => read(path.join(data, 'ledger', 'state.json'));
async function intake(items, serial, extra = {}) {
  write(path.join(data, 'replay-event.json'), { summary: '已付款收據。', grade: 'said', read: { summary: '已閱讀收據。', highlights: [] }, contrasts: [], items });
  const seen = new Set((await request('/api/status')).json.runs.map(r => r.id));
  const sent = await request('/api/intake', { kind: 'note', type: 'event', text: '附上已付款收據，請記錄。', date: '2026-11-13', files: [{ name: 'receipt.jpg', data: Buffer.concat([Buffer.from(jpeg, 'base64'), Buffer.from(String(serial))]).toString('base64') }], ...extra });
  assert.equal(sent.code, 202);
  const run = await until(async () => (await request('/api/status')).json.runs.find(r => !seen.has(r.id) && r.kind === 'note' && ['done', 'failed'].includes(r.state)));
  assert.equal(run.state, 'done', JSON.stringify(run.error));
  const old = extra.supplementOf && read(path.join(data, 'asks', extra.supplementOf + '.json'));
  const input = state().inputs.find(i => i.id === (old ? old.sheet.inputId : 'in-' + sent.json.id));
  assert.ok(input?.packId, '沒有確認單');
  const pack = read(path.join(data, 'asks', input.packId + '.json'));
  assert.equal(pack.type, 'changeList');
  return { input, pack, qs: pack.questions.filter(q => q.kind === 'money') };
}
async function answer(pack) {
  const view = await request('/api/ask?id=' + encodeURIComponent(pack.id));
  assert.equal(view.code, 200);
  const answers = pack.questions.map(q => ({ id: q.id, value: q.value, ...(q.kind !== 'money' ? { choice: 'accept' } : {}) }));
  const machine = { format: 'startup-os.ask-reply/0.1', pack: pack.id, confirmedAt: new Date().toISOString(), batch: answers.map(a => a.id), answers, sheet: { basisDate: '2026-11-13', basisAssumed: false } };
  const text = ['kind: ask-answer', 'ref: ' + pack.id, 'option: confirm', 'rev: 1', 'hash: ' + view.json.hash, 'batch: false', 'shownAt: ' + new Date().toISOString(), '', '```json', JSON.stringify(machine), '```', ''].join('\n');
  const seen = new Set((await request('/api/status')).json.runs.map(r => r.id));
  assert.equal((await request('/api/submit', { kind: 'ask-answer', ref: pack.id, text })).code, 200);
  const run = await until(async () => (await request('/api/status')).json.runs.find(r => !seen.has(r.id) && r.kind === 'ask' && r.ref === pack.id && ['done', 'failed'].includes(r.state)));
  assert.equal(run.state, 'done', JSON.stringify(run.error));
}
fs.mkdirSync(out, { recursive: true });
fs.mkdirSync(data, { recursive: true });
let server;
try {
  oldInstall(data, proto);
  await certifyDirect(data, proto, fake);
  const childEnv = { ...process.env, SOS_DATA: data, SOS_ADAPTER: fake, SOS_SHEETS: '1', SOS_NO_OPEN: '1', CZ_NO_WELCOME: '1', SOS_CODEX_AUTH: path.join(out, 'no-auth.json') };
  const seed = spawnSync(process.execPath, [path.join(proto, 'run.mjs'), '--type', 'rhythm', '--trigger', 'manual'], { cwd: proto, env: childEnv, encoding: 'utf8', timeout: 120000, windowsHide: true });
  if (seed.error || seed.status !== 0) throw new Error('初始化失敗：' + (seed.error?.message || seed.status));
  const s = state(); pinInterviewDay(s, data); s.peopleSync = { ...(s.peopleSync || {}), for: 'test' }; s.rolesSync = { for: 'test' }; write(path.join(data, 'ledger', 'state.json'), s);
  server = spawn(process.execPath, [path.join(proto, 'server.mjs'), '--port', String(port)], { cwd: proto, env: childEnv, stdio: 'ignore', windowsHide: true });
  let startError; server.on('error', e => { startError = e; });
  await until(async () => { if (startError) throw startError; if (server.exitCode !== null) throw new Error('伺服器退出：' + server.exitCode); try { return (await fetch(base + '/api/health')).ok; } catch { return false; } }, 20000);
  await usePass(base);
  const original = item('青嶺器材行', 1293.5, '器材 單據號碼 INV-52-001');
  await check('收據首次確認入帳，再交同一收據出現已入帳提示', async () => {
    const first = await intake([original], 1); assert.equal(first.qs.length, 1); assert.ok(!('dup' in first.qs[0]));
    await answer(first.pack);
    const recorded = await until(async () => (await request('/api/money')).json.records.find(r => r.evidence?.some(e => e.inputId === first.input.id)));
    const second = await intake([original], 2); assert.equal(second.qs.length, 1);
    assert.ok(second.qs[0].dup?.some(h => h.where === 'ledger' && h.amountCents === recorded.amountCents && h.payer === recorded.payer));
    assert.equal(second.qs[0].value, first.qs[0].value); assert.deepEqual(second.qs[0].options, first.qs[0].options);
    console.log('提示實例 ' + JSON.stringify(second.qs[0].dup));
  });
  await check('月結單匯入款項與收據重複', async () => {
    const dir = path.join(data, 'ledger', 'money', 'imports'); fs.mkdirSync(dir, { recursive: true });
    const id = 'mb-2026-11-10-100000-052';
    write(path.join(dir, id + '.json'), { id, state: 'confirmed', confirmedAt: '2026-11-10T10:00:00+08:00', rows: [{ line: 2, status: 'ok', include: true, importKey: 'map-52|o|1', draft: { dir: 'out', amountCents: 77700, currency: 'HKD', date: '2026-11-06', payer: '月結供應商', what: '月結付款', category: 'tools' } }] });
    const sheet = await intake([item('月結供應商', 777, '器材付款')], 3);
    assert.equal(sheet.qs.length, 1); assert.ok(sheet.qs[0].dup?.some(h => h.where === 'ledger' && h.amountCents === 77700 && h.payer === '月結供應商'));
  });
  await check('同一張單兩條相同收支，第二行提示', async () => {
    const one = item('同單供應商', 314, '兩筆相同付款');
    const sheet = await intake([one, { ...one }], 4);
    assert.equal(sheet.qs.length, 2); assert.ok(!('dup' in sheet.qs[0])); assert.ok(sheet.qs[1].dup?.some(h => h.where === 'waiting' && h.amountCents === 31400));
  });
  await check('其他確認單待確認收支及補充後重出', async () => {
    const pending = item('待確認供應商', 531, '材料');
    const first = await intake([pending], 6); assert.equal(first.qs.length, 1); assert.ok(!('dup' in first.qs[0]));
    const second = await intake([pending], 7);
    assert.ok(second.qs[0].dup?.some(h => h.where === 'waiting' && h.payer === '待確認供應商'));
    const revised = await intake([pending], 8, { supplementOf: first.pack.id, text: '補充付款收據。' });
    assert.equal(revised.pack.sheet.revisionOf, first.pack.id);
    assert.ok(revised.qs[0].dup?.some(h => h.where === 'waiting' && h.payer === '待確認供應商'));
  });
  await check('補充改額後舊收支不再等待或提示重複', async () => {
    const w0 = (await request('/api/money')).json.waiting;
    const first = await intake([item('補充改額供應商', 864, '材料')], 71);
    assert.equal(first.qs.length, 1); assert.ok(!('dup' in first.qs[0]));
    const w1 = (await request('/api/money')).json.waiting;
    assert.equal(w1, w0 + 1);
    const revised = await intake([item('補充改額供應商', 912, '材料')], 72, { supplementOf: first.pack.id, text: '補充：金額應為 912。' });
    const old = read(path.join(data, 'asks', first.pack.id + '.json'));
    assert.ok(old.questions.find(q => q.kind === 'money')?.closed);
    assert.equal(revised.pack.sheet.revisionOf, first.pack.id);
    const w2 = (await request('/api/money')).json.waiting;
    console.log(`補充改額實測 w0=${w0} w1=${w1} w2=${w2}`);
    assert.equal(w2, w1);
    const again = await intake([item('補充改額供應商', 864, '材料')], 73);
    assert.equal(again.qs.length, 1);
    console.log('補充改額後新單 dup 原文：' + (Object.hasOwn(again.qs[0], 'dup') ? JSON.stringify(again.qs[0].dup) : '沒有 dup 欄位'));
    assert.ok(!again.qs[0].dup?.some(h => h.where === 'waiting' && h.amountCents === 86400));
  });
  await check('無關收支沒有提示', async () => {
    const sheet = await intake([item('完全不同供應商', 642, '其他用品')], 5);
    assert.equal(sheet.qs.length, 1); assert.ok(!('dup' in sheet.qs[0]));
  });
} catch (e) { results.push({ name: '測試設置或伺服器', ok: false, error: String(e.message) }); }
finally {
  forgetPass(base);
  if (server && server.exitCode === null && server.signalCode === null) {
    const ended = new Promise(resolve => server.once('exit', resolve));
    server.kill(); await Promise.race([ended, sleep(5000)]);
    if (server.exitCode === null && server.signalCode === null) results.push({ name: '關閉測試伺服器', ok: false, error: '伺服器仍在執行' });
  }
  for (const r of results) console.log((r.ok ? 'PASS ' : 'FAIL ') + r.name + (r.error ? '：' + r.error : ''));
  console.log(`${results.filter(r => r.ok).length}/${results.length} passed`);
  if (results.some(r => !r.ok)) process.exitCode = 1;
}
