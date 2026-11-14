// 過期跟進：伺服器收件、外殼保存及既有題目掃描。
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { assertTestOut } from '../lib/out-guard.mjs';
import { oldInstall } from '../fixtures/old-install.mjs';
import { pinInterviewDay } from '../lib/interview-pin.mjs';
import { usePass } from '../lib/testkit.mjs';

const [protoArg, outArg, portArg, adapter] = process.argv.slice(2);
const proto = path.resolve(protoArg), out = assertTestOut(outArg), port = Number(portArg);
if (fs.existsSync(out) || !adapter || !Number.isInteger(port) || port < 1 || port > 65535) throw new Error('需要新輸出目錄、假轉接器及指定範圍內的埠');
await new Promise((resolve, reject) => { const probe = net.createServer(); probe.once('error', reject); probe.listen(port, '127.0.0.1', () => probe.close(resolve)); });
fs.mkdirSync(out, { recursive: true });
const data = path.join(out, 'data'); fs.mkdirSync(data, { recursive: true }); oldInstall(data, proto);
const lib = await import(pathToFileURL(path.join(proto, 'ask-lib.mjs')).href);
const fu = await import(pathToFileURL(path.join(proto, 'followup-lib.mjs')).href);
const schema = createRequire(import.meta.url)(path.join(proto, 'schema.js'));
const childEnv = { ...process.env, SOS_DATA: data, SOS_ADAPTER: adapter, SOS_NO_OPEN: '1', CZ_NO_WELCOME: '1' };
const stateFile = path.join(data, 'ledger', 'state.json'), logFile = path.join(data, 'ledger', 'runs.log');
const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const write = (f, v) => fs.writeFileSync(f, JSON.stringify(v, null, 2));
const shell = (extraEnv = {}) => spawnSync(process.execPath, [path.join(proto, 'run.mjs'), '--type', 'rhythm', '--trigger', 'manual'], { cwd: proto, env: { ...childEnv, ...extraEnv }, encoding: 'utf8', timeout: 90000, windowsHide: true });
const packFile = id => path.join(data, 'asks', id + '.json'), answerFile = id => path.join(data, 'ledger', 'answers', id + '.json');
const replies = () => fs.readdirSync(path.join(data, 'founder', 'replies')).sort();
const base = `http://127.0.0.1:${port}`, sleep = ms => new Promise(r => setTimeout(r, ms));
const checks = [], ok = (name, pass, detail = '') => { checks.push(!!pass); console.log((pass ? 'PASS ' : 'FAIL ') + name + (!pass && detail ? '：' + detail : '')); };
async function waitFor(fn, ms = 45000) { const end = Date.now() + ms; while (Date.now() < end) { try { const v = fn(); if (v) return v; } catch {} await sleep(250); } throw new Error('等候處理逾時'); }
async function submit(pack, row) {
  const rows = Array.isArray(row) ? row : [row];
  const machine = { format: 'startup-os.ask-reply/0.1', pack: pack.id, confirmedAt: lib.localIso(), batch: rows.map(item => item.id), answers: rows };
  const head = ['kind: ask-answer', 'ref: ' + pack.id, 'option: confirm', 'rev: 1', 'hash: ' + lib.packHash(pack), 'batch: true', 'shownAt: ' + lib.localIso()];
  const r = await fetch(base + '/api/submit', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify({ kind: 'ask-answer', ref: pack.id, text: head.join('\n') + '\n\n# 答案\n\n```json\n' + JSON.stringify(machine) + '\n```\n' }) });
  return { status: r.status, body: await r.json() };
}
let srv;
try {
  const init = shell(); if (init.status !== 0) throw new Error('初始化外殼失敗：' + String(init.error || init.stderr || init.stdout).slice(-500));
  const state = read(stateFile), milestone = state.milestones[0]; if (!milestone) throw new Error('缺少里程碑');
  milestone.state = 'active';
  pinInterviewDay(state, data);
  state.peopleSync = { ...(state.peopleSync || {}), pending: [] };
  const today = lib.localIso().slice(0, 10), oldDate = '2000-01-01';
  const original = id => ({ id, kind: 'choice', effect: 'now', ask: '是否跟進', value: '', options: [{ text: '加入', apply: { op: 'addFollowUp', date: oldDate, action: '聯絡甲', station: milestone.id, actorIds: [] } }, { text: '不加入', apply: { op: 'keep' } }] });
  const unrelated = original('unrelated'); unrelated.options[0].apply.station = 'not-a-milestone'; unrelated.options[0].apply.action = '聯絡另一對象';
  const scan = { id: 'f30b-scan', title: '掃描', realEvent: { inputId: 'in-f30b-scan' }, questions: [original('q'), { ...original('closed'), closed: { reasonKey: 'stale' } }, original('answered'), unrelated] };
  const sheetQuestion = original('sheet-q'); sheetQuestion.options[0].apply.action = '確認單獨立跟進';
  const sheet = { id: 'f43-sheet', type: 'changeList', title: '確認單', realEvent: { inputId: 'in-f43-sheet' }, questions: [sheetQuestion] };
  state.inputs = [...(state.inputs || []), { id: scan.realEvent.inputId, status: 'awaitingFounder', effects: [] }]; write(stateFile, state); write(packFile(scan.id), scan);
  write(packFile(sheet.id), sheet);
  write(answerFile(scan.id), { answers: { answered: { value: '已答' } } });
  const beforeLog = fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8') : '';
  const scanRun = shell(); if (scanRun.status !== 0) throw new Error('掃描外殼失敗：' + String(scanRun.error || scanRun.stderr || scanRun.stdout).slice(-500));
  const actual = read(packFile(scan.id)), afterLog = fs.readFileSync(logFile, 'utf8').slice(beforeLog.length);
  ok('確認單的過期跟進題不轉換', !read(packFile(sheet.id)).questions[0].overdueFollowUp && JSON.stringify(read(packFile(sheet.id)).questions[0]) === JSON.stringify(sheetQuestion));
  if (typeof schema.followUpState === 'function') {
    ok('已匯出判斷函數，過期相關題已轉換', !!actual.questions[0].overdueFollowUp);
    ok('已答、已收起及無關題不變', actual.questions.slice(1).every((q, i) => JSON.stringify(q) === JSON.stringify(scan.questions[i + 1])));
  }
  else ok('未匯出判斷函數，題目不變並記錄一次', JSON.stringify(actual) === JSON.stringify(scan) && afterLog.split('\n').filter(x => x.includes('過期跟進掃描未執行：followUpState 尚未匯出')).length === 1);
  srv = spawn(process.execPath, [path.join(proto, 'server.mjs'), '--port', String(port)], { cwd: proto, env: childEnv, stdio: 'ignore', windowsHide: true });
  await usePass(base);
  // 主線要求：相關的過期跟進轉換後仍計入待決數字；無關的落入「可再補充」不計數（地基甲 followUpState 帶齊 items、activeDealActorIds 才會如此）
  if (typeof schema.followUpState === 'function') {
    const asks = await (await fetch(base + '/api/asks')).json(), row = [...(asks.packs || []), ...(asks.todo || []), ...(asks.snoozed || [])].find(p => p.id === scan.id);
    ok('轉換後仍計入待決：必答 1 題，無關題放可再補充', !!row && row.requiredLeft === 1 && Array.isArray(row.optionalIds) && row.optionalIds.includes('unrelated') && !row.optionalIds.includes('q'), JSON.stringify(row));
  }
  const converted = fu.convertOverdueFollowUp(original('q'), { today, state, followUpState: () => 'overdueRelated', t: (k, v) => lib.NAMES.t(k, v) });
  const makePack = id => { const s = read(stateFile); s.inputs.push({ id: 'in-' + id, status: 'awaitingFounder', effects: [] }); write(stateFile, s); const p = { id, title: '過期跟進', realEvent: { inputId: 'in-' + id }, questions: [structuredClone(converted)] }; write(packFile(id), p); return p; };
  const bad = makePack('f30b-bad');
  for (const [name, row] of [['缺結果', { value: lib.NAMES.t('f09Done') }], ['改期早於今日', { value: lib.NAMES.t('f09Move'), date: oldDate }], ['不是三選', { value: '其他' }]]) {
    const before = replies(), r = await submit(bad, { id: 'q', ...row });
    ok(name + '拒收且不寫回覆', r.status === 400 && JSON.stringify(replies()) === JSON.stringify(before), JSON.stringify(r));
  }
  const optional = makePack('f41a-optional'); optional.questions[0].effect = 'tentative';
  optional.questions.push({ id: 'other', kind: 'choice', effect: 'now', ask: '一般題', value: '', options: [{ text: '確認', apply: { op: 'keep' } }] }); write(packFile(optional.id), optional);
  const invalidBlank = await submit(optional, { id: 'q', value: '', result: 'agreed' });
  ok('空白跟進題帶結果拒收', invalidBlank.status === 400);
  const blank = await submit(optional, [{ id: 'q', value: '  ' }, { id: 'other', value: '確認' }]);
  ok('空白跟進題與另一答案同時接收', blank.status === 200, JSON.stringify(blank));
  const stored = await waitFor(() => fs.existsSync(answerFile(optional.id)) && read(answerFile(optional.id)).answers.other && read(answerFile(optional.id)));
  const beforeLater = read(stateFile).inputs.find(input => input.id === 'in-' + optional.id);
  ok('非必答空白跟進題不保存或套用而另一題已保存', !Object.hasOwn(stored.answers, 'q') && stored.answers.other.value === '確認' && !(beforeLater?.appliedQids || []).includes('q'));
  await waitFor(() => replies().length === 0);
  const later = await submit(optional, { id: 'q', value: lib.NAMES.t('f09Drop') });
  const laterStored = await waitFor(() => fs.existsSync(answerFile(optional.id)) && read(answerFile(optional.id)).answers.q);
  await waitFor(() => replies().length === 0);
  const afterLater = read(stateFile).inputs.find(input => input.id === 'in-' + optional.id);
  ok('其後真正作答照常保存並套用', later.status === 200 && laterStored.value === lib.NAMES.t('f09Drop') && afterLater?.appliedQids?.includes('q') && afterLater?.effects?.some(effect => effect.targetKind === 'followUp' && effect.change.includes('不會再跟進')));
  const rows = [{ value: lib.NAMES.t('f09Done'), result: 'agreed', note: '已確認' }, { value: lib.NAMES.t('f09Move'), date: today }, { value: lib.NAMES.t('f09Drop') }];
  for (let i = 0; i < rows.length; i++) {
    const p = makePack('f30b-answer-' + i), r = await submit(p, { id: 'q', ...rows[i] });
    if (r.status !== 200) throw new Error('答案未獲接收：' + JSON.stringify(r));
    const a = await waitFor(() => fs.existsSync(answerFile(p.id)) && read(answerFile(p.id)).answers.q);
    ok('三選答案保存 ' + i, Object.entries(rows[i]).every(([k, v]) => a[k] === v) && ['result', 'note', 'date'].every(k => k in rows[i] || !(k in a)));
    await waitFor(() => replies().length === 0);
    const run = await waitFor(() => (read(path.join(data, 'ledger', 'status.json')).runs || []).find(item => item.ref === p.id && item.state === 'done' && item.result?.summary));
    const expected = ['已記錄跟進結果', '已按新日期安排跟進', '已取消這項跟進'][i];
    ok('跟進工作摘要句號及內容 ' + i, run.result.summary.includes(expected) && !run.result.summary.includes('。。'), run.result.summary);
  }
  // 舊頁同時提交跟進題及已收起題，檢查外殼合併後的摘要。
  const waitIdle = async () => { const end = Date.now() + 45000; while ((await (await fetch(base + '/api/health')).json()).busy) { if (Date.now() >= end) throw new Error('等候外殼結束逾時'); await sleep(250); } };
  await waitIdle();
  const closedPack = makePack('f53-closed-summary');
  closedPack.questions.push({ id: 'other', kind: 'choice', effect: 'now', ask: '一般題', value: '', options: [{ text: '確認', apply: { op: 'keep' } }] });
  write(packFile(closedPack.id), closedPack);
  const loaded = await (await fetch(base + '/api/ask?id=' + closedPack.id)).json();
  const closeResponse = await fetch(base + '/api/founder-op', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify({ op: 'questionClose', target: closedPack.id, value: { qids: ['other'], reason: 'handled' } }) });
  await waitIdle();
  const closedReply = await submit(closedPack, [{ id: 'q', value: lib.NAMES.t('f09Done'), result: 'agreed', note: '已確認' }, { id: 'other', value: '確認' }]);
  const closedRun = await waitFor(() => (read(path.join(data, 'ledger', 'status.json')).runs || []).find(item => item.ref === closedPack.id && item.state === 'done' && item.result?.summary));
  ok('舊頁同答跟進題及已收起題的摘要句號', loaded.hash === lib.packHash(closedPack) && closeResponse.status === 202 && closedReply.status === 200 && closedRun.result.summary.includes('這一題已收起') && !closedRun.result.summary.includes('。。'), closedRun.result.summary);
  const idleDeadline = Date.now() + 45000;
  while ((await (await fetch(base + '/api/health')).json()).busy) { if (Date.now() >= idleDeadline) throw new Error('等候外殼結束逾時'); await sleep(250); }
  const offQuestion = original('off'); offQuestion.ask = '是否跟進獨立的測試事項'; offQuestion.options[0].apply.action = '聯絡獨立測試對象';
  const offPack = { id: 'f41b-disabled', title: '關閉轉換', realEvent: { inputId: 'in-f41b-disabled' }, questions: [offQuestion] };
  const offState = read(stateFile); offState.inputs.push({ id: offPack.realEvent.inputId, status: 'awaitingFounder', effects: [] }); write(stateFile, offState); write(packFile(offPack.id), offPack);
  const disabledRun = shell({ SOS_FOLLOWUP_CONVERT: '0' });
  ok('關閉轉換後外殼保留過期跟進題', disabledRun.status === 0 && JSON.stringify(read(packFile(offPack.id)).questions[0]) === JSON.stringify(offQuestion));
} catch (e) { ok('流程出錯', false, String(e.stack || e)); }
finally {
  if (srv) { const ended = new Promise(resolve => srv.once('exit', resolve)); if (srv.exitCode === null && srv.signalCode === null) { srv.kill(); await Promise.race([ended, sleep(5000)]); } if (srv.exitCode === null && srv.signalCode === null) ok('伺服器已關閉', false); }
  const passed = checks.filter(Boolean).length; console.log(`${passed}/${checks.length} passed`); if (passed !== checks.length) process.exitCode = 1;
}
