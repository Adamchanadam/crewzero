// 待判類型的伺服器及外殼接線驗收。
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { oldInstall } from '../fixtures/old-install.mjs';
import { usePass } from '../lib/testkit.mjs';
import { pinInterviewDay } from '../lib/interview-pin.mjs';

const [protoArg, outArg, portArg, adapterArg] = process.argv.slice(2);
const proto = path.resolve(protoArg), out = path.resolve(outArg), adapter = path.resolve(adapterArg), port = Number(portArg);
if (fs.existsSync(out) || !Number.isInteger(port) || port < 1025 || port > 64999) throw Error('需要全新輸出目錄及指定範圍內的埠');
fs.mkdirSync(out, { recursive: true });
const data = path.join(out, 'data');
fs.mkdirSync(data, { recursive: true });
oldInstall(data, proto);
const base = `http://127.0.0.1:${port}`, delay = ms => new Promise(r => setTimeout(r, ms));
const ports = spawnSync('netstat', ['-ano', '-p', 'tcp'], { encoding: 'utf8', windowsHide: true });
if (ports.status !== 0 || ports.stdout.split(/\r?\n/).some(line => new RegExp(':' + port + '\\s').test(line) && /LISTENING/i.test(line))) throw Error('埠檢查未通過');
const srv = spawn(process.execPath, [path.join(proto, 'server.mjs'), '--port', String(port)], { cwd: proto, env: { ...process.env, SOS_DATA: data, SOS_ADAPTER: adapter, SOS_SHEETS: '1', SOS_NO_OPEN: '1' }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
let log = '';
srv.stdout.on('data', d => { log += d; }); srv.stderr.on('data', d => { log += d; });
const results = [];
function ok(name, pass, detail = '') { results.push(!!pass); console.log((pass ? 'PASS ' : 'FAIL ') + name + (pass ? '' : ' ' + JSON.stringify(detail))); }
async function until(fn, ms = 50000) { const end = Date.now() + ms; while (Date.now() < end) { try { const value = await fn(); if (value) return value; } catch {} await delay(300); } throw Error('等候逾時'); }
const get = async p => (await fetch(base + p)).json();
const post = async (p, body) => { const r = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
const state = () => JSON.parse(fs.readFileSync(path.join(data, 'ledger', 'state.json'), 'utf8'));
const pack = id => JSON.parse(fs.readFileSync(path.join(data, 'asks', id + '.json'), 'utf8'));
const runs = async () => (await get('/api/status')).runs;
const seen = async () => new Set((await runs()).map(r => r.id));
const completed = async (before, ref, kind) => until(async () => (await runs()).find(r => !before.has(r.id) && r.ref === ref && r.noteType === kind && ['done', 'failed'].includes(r.state)));
let serial = 0;
async function submit(formType, items, options = {}) {
  const text = options.text ?? `測試輸入 ${++serial}：無關句子需要保留。`;
  fs.writeFileSync(path.join(data, 'fake-mode.txt'), 'event:event-ok\n');
  fs.writeFileSync(path.join(data, 'replay-event.json'), JSON.stringify({ formType, summary: '已整理輸入。', read: { summary: '已閱讀輸入。', highlights: [] }, ...(options.omitReason ? {} : { reason: '沒有其他建議。' }), contrasts: [], items }));
  const before = await seen(), sent = await post('/api/intake', { kind: 'note', text, ...(options.type ? { type: options.type } : {}), ...(options.files ? { files: options.files } : {}), ...(options.date ? { date: options.date } : {}) });
  if (sent.status !== 202) throw Error('收件失敗 ' + JSON.stringify(sent));
  const id = sent.body.id, run = await completed(before, id, options.files && !text ? 'doc' : 'event');
  if (run.state !== 'done') throw Error('事件工作失敗 ' + JSON.stringify(run));
  return { id, run, before, input: state().inputs.find(i => i.id === 'in-' + id) };
}
try {
  await until(async () => { try { return (await fetch(base + '/')).ok; } catch { return false; } }, 15000);
  await usePass(base);
  await post('/api/setup', { action: 'certify', host: 'test' });
  const cert = await until(async () => { const x = (await get('/api/setup')).certify; return x && x.state !== 'running' ? x : null; });
  if (cert.state !== 'passed') throw Error('假 AI 認證失敗');
  // 每週訪問日視乎開跑當日是星期幾；固定訪問日並收走初始化期間已放出的訪問包，否則同一假設說法會併入訪問題。
  const stateFile = path.join(data, 'ledger', 'state.json');
  if (fs.existsSync(stateFile)) { const pinned = state(); pinInterviewDay(pinned, data); fs.writeFileSync(stateFile, JSON.stringify(pinned, null, 2)); }
  const item = { kind: 'happened', target: 'new', title: '測試事件', why: '已發生。' };
  const h = await submit('happened', [item]);
  const hp = h.input.packId && pack(h.input.packId);
  ok('待判為 happened：同一輸入及確認單顯示 Zero 判斷', h.input.formType === 'happened' && hp?.sheet?.formType === 'happened' && hp?.sheet?.formTypeBy === 'zero', { input: h.input, sheet: hp?.sheet });
  // 第一次外殼執行才建立狀態檔並可能放出訪問包；此時再固定一次。
  { const pinned = state(); pinInterviewDay(pinned, data); fs.writeFileSync(stateFile, JSON.stringify(pinned, null, 2)); }
  for (const [type, route] of [['ask', 'adhoc'], ['plan', 'order']]) {
    const sentence = '無關句子需要保留。';
    const x = await submit(type, [{ kind: 'misc', text: sentence, why: '原文。' }]);
    const next = await completed(x.before, x.id, route);
    const input = await until(() => { const i = state().inputs.find(v => v.id === 'in-' + x.id); return i?.packId ? i : null; });
    const p = pack(input.packId), all = (await runs()).filter(r => r.ref === x.id);
    ok(`待判為 ${type}：同一輸入改派及保留雜項`, next.state === 'done' && input.via === route && input.formType === type && input.formTypeBy === 'zero' && input.corrections?.some(c => c.how === 'type' && c.by === 'zero') && p.sheet?.inputId === input.id && p.questions.some(q => q.row?.op === 'misc' && q.row.sourceQuote === sentence) && !all.some(r => r.noteType === 'event' && r.result?.asks?.length), { input, next, sheet: p.sheet, questions: p.questions });
  }
  const c4 = await submit('happened', [{ kind: 'followUp', target: 'new', action: '安排補充會議', date: '2026-12-20', why: '需要後續跟進。' }], { text: '第一次記錄需要創辦人決定的事件。' });
  const old4 = pack(c4.input.packId), before4 = await seen();
  fs.writeFileSync(path.join(data, 'replay-event.json'), JSON.stringify({ formType: 'ask', summary: '已整理補充。', read: { summary: '已閱讀輸入。', highlights: [] }, reason: '沒有其他建議。', contrasts: [], items: [item] }));
  const sent4 = await post('/api/intake', { kind: 'note', type: 'event', text: '補充事件資料。', supplementOf: old4.id });
  if (sent4.status !== 202) throw Error('補充送出失敗 ' + JSON.stringify(sent4));
  const done4 = await completed(before4, sent4.body.id, 'event');
  const after4 = state().inputs.find(i => i.id === c4.input.id);
  ok('出單後補充沿用類型及原輸入', done4.state === 'done' && after4.via === 'event' && after4.formType === 'happened' && after4.corrections.some(c => c.how === 'supplement' && c.status === 'done') && !state().inputs.some(i => i.id === 'in-' + sent4.body.id), after4);
  const c9 = await submit('ask', [{ kind: 'misc', text: '同時記下其他事。', why: '原文。' }], { text: '請 Zero 擬定活動計劃，並記下其他事。', files: [{ name: '原始資料.md', data: Buffer.from('原始附件內容').toString('base64') }] });
  await completed(c9.before, c9.id, 'adhoc');
  const input9 = await until(() => { const i = state().inputs.find(v => v.id === c9.input.id); return i?.packId ? i : null; });
  const old9 = pack(input9.packId), before9 = await seen();
  const sent9 = await post('/api/intake', { kind: 'note', type: 'event', text: '補充參與人數二十人。', files: [{ name: '補充資料.md', data: Buffer.from('補充附件內容').toString('base64') }], supplementOf: old9.id });
  if (sent9.status !== 202) throw Error('改派補充失敗 ' + JSON.stringify(sent9));
  const sup9 = await completed(before9, sent9.body.id, 'event');
  const rerun9 = await completed(before9, c9.id, 'adhoc');
  const after9 = await until(() => { const i = state().inputs.find(v => v.id === c9.input.id); return i?.packId && i.packId !== old9.id ? i : null; });
  const closed9 = pack(old9.id), new9 = pack(after9.packId);
  ok('改派後補充重擬同路線並收起舊題', sup9.state === 'done' && rerun9.state === 'done' && new9.type === 'adhoc' && closed9.questions.every(q => q.closed && q.closedBy === 'zero' && q.reasonKey === 'superseded') && after9.corrections.some(c => c.how === 'supplement' && c.status === 'done') && !state().inputs.some(i => i.id === 'in-' + sent9.body.id), { after9, closed9, new9 });
  const correction9 = after9.corrections.find(c => c.how === 'supplement');
  const note9 = fs.readFileSync(path.join(data, 'sandbox', rerun9.id, 'note.md'), 'utf8');
  const files9 = path.join(data, 'sandbox', rerun9.id, 'files');
  ok('重擬新單指向舊單，舊未答題指向新單', new9.sheet?.revisionOf === old9.id && old9.questions.filter(q => !q.closed).every(q => closed9.questions.find(x => x.id === q.id)?.revisedBy === new9.id) && correction9?.status === 'done', { new9, closed9, correction9 });
  ok('重擬收到原本及補充附件，新題含補充附件', note9.includes('原始資料.md') && note9.includes('補充資料.md') && fs.readFileSync(path.join(files9, '原始資料.md'), 'utf8') === '原始附件內容' && fs.readFileSync(path.join(files9, '補充資料.md'), 'utf8') === '補充附件內容' && correction9.files?.every(f => new9.sheet?.files?.includes(f)) && correction9.files?.length > 0, { note9, questions: new9.questions });
  const fail = await submit('ask', [{ kind: 'misc', text: '保留失敗前資料。', why: '原文。' }], { text: '請 Zero 擬定失敗測試。' });
  await completed(fail.before, fail.id, 'adhoc');
  const failInput = await until(() => { const i = state().inputs.find(v => v.id === fail.input.id); return i?.packId ? i : null; });
  const failOld = pack(failInput.packId), failBefore = await seen();
  fs.writeFileSync(path.join(data, 'fake-mode.txt'), 'note:fail\n');
  const failSent = await post('/api/intake', { kind: 'note', type: 'event', text: '補充失敗測試。', supplementOf: failOld.id });
  if (failSent.status !== 202) throw Error('失敗測試補充送出失敗 ' + JSON.stringify(failSent));
  await completed(failBefore, failSent.body.id, 'event');
  const failedRun = await completed(failBefore, fail.id, 'adhoc');
  const failAfter = await until(() => { const i = state().inputs.find(v => v.id === fail.input.id); return i?.corrections?.some(c => c.how === 'supplement' && c.status === 'failed') ? i : null; });
  ok('重擬失敗保留舊題及標記補充失敗', failedRun.state === 'failed' && JSON.stringify(pack(failOld.id)) === JSON.stringify(failOld) && failOld.questions.some(q => !q.closed) && failAfter.packId === failOld.id && failAfter.corrections.some(c => c.how === 'supplement' && c.status === 'failed'), { failedRun, failAfter });
  // 補充重擬的失敗、重試、暫停及核對失敗，均經實際收件及重試入口。
  const task46 = id => { const t = state().tasks.find(x => x.id === 'a-' + id); return t && { status: t.status, waitingFor: t.waitingFor, packId: t.packId }; };
  const events46 = id => (state().events || []).filter(e => (e.relatedIds || []).includes('a-' + id)).length;
  async function request46(label) {
    const x = await submit('ask', [{ kind: 'misc', text: label, why: '原文。' }], { text: '請 Zero 整理' + label });
    await completed(x.before, x.id, 'adhoc');
    const input = await until(() => { const i = state().inputs.find(v => v.id === x.input.id); return i?.packId ? i : null; });
    return { ...x, input, old: pack(input.packId), task: task46(x.id), events: events46(x.id) };
  }
  async function supplement46(x, mode, files = []) {
    if (mode) fs.writeFileSync(path.join(data, 'fake-mode.txt'), 'note:' + mode + '\n');
    const before = await seen(), sent = await post('/api/intake', { kind: 'note', type: 'event', text: '補充測試資料。', files, supplementOf: x.old.id });
    if (sent.status !== 202) throw Error('補充送出失敗 ' + JSON.stringify(sent));
    await completed(before, sent.body.id, 'event');
    return { before, sent };
  }
  async function retry46(previous) {
    const before = await seen(), sent = await post('/api/retry', { runId: previous.id });
    if (sent.status !== 200) throw Error('重試未送出 ' + JSON.stringify(sent));
    return until(async () => (await runs()).find(r => !before.has(r.id) && r.retryOf === previous.id && ['done', 'failed', 'waiting'].includes(r.state)));
  }
  function revised46(x, run) {
    const input = state().inputs.find(i => i.id === x.input.id), newer = input.packId !== x.old.id && pack(input.packId), old = pack(x.old.id);
    return run.state === 'done' && newer?.sheet?.revisionOf === x.old.id && old.questions.filter(q => !q.closed).length === 0 && input.corrections.at(-1)?.status === 'done';
  }
  const noask46 = await request46('沒有新題測試');
  const ns46 = await supplement46(noask46, 'note-noask', [{ name: '補充測試.md', data: Buffer.from('補充附件').toString('base64') }]);
  const nf46 = await completed(ns46.before, noask46.id, 'adhoc');
  const ni46 = await until(() => { const i = state().inputs.find(v => v.id === noask46.input.id); return i.corrections?.at(-1)?.status === 'failed' ? i : null; });
  ok('沒有新題：舊包、工作及時間線不變，補充失敗', nf46.state === 'failed' && JSON.stringify(pack(noask46.old.id)) === JSON.stringify(noask46.old) && JSON.stringify(task46(noask46.id)) === JSON.stringify(noask46.task) && events46(noask46.id) === noask46.events && ni46.corrections.at(-1).status === 'failed', { taskBefore: noask46.task, taskAfter: task46(noask46.id), eventsBefore: noask46.events, eventsAfter: events46(noask46.id) });
  const nr46 = await retry46(nf46), retryFiles46 = path.join(data, 'sandbox', nr46.id, 'files');
  ok('失敗後重試保留補充及附件並取代舊包', revised46(noask46, nr46) && fs.existsSync(retryFiles46) && fs.readdirSync(retryFiles46).some(f => f.includes('補充測試')), nr46);
  const pause46 = await request46('暫停恢復測試');
  const ps46 = state(); ps46.health = { ...(ps46.health || {}), pausedByFounder: true }; fs.writeFileSync(path.join(data, 'ledger', 'state.json'), JSON.stringify(ps46));
  const psub46 = await supplement46(pause46), pw46 = await until(async () => (await runs()).find(r => !psub46.before.has(r.id) && r.ref === pause46.id && r.noteType === 'adhoc' && r.state === 'waiting'));
  ok('暫停時工作及時間線不變', JSON.stringify(task46(pause46.id)) === JSON.stringify(pause46.task) && events46(pause46.id) === pause46.events, { before: pause46.task, after: task46(pause46.id) });
  const prstate46 = state(); prstate46.health = { ...(prstate46.health || {}), pausedByFounder: false }; fs.writeFileSync(path.join(data, 'ledger', 'state.json'), JSON.stringify(prstate46));
  const pr46 = await retry46(pw46);
  ok('暫停後恢復沿用補充並取代舊包', revised46(pause46, pr46), pr46);
  const invalid46 = await request46('核對失敗測試');
  const is46 = await supplement46(invalid46, 'slow');
  await until(async () => (await runs()).find(r => !is46.before.has(r.id) && r.ref === invalid46.id && r.noteType === 'adhoc' && r.state === 'running'));
  const invalidPack46 = pack(invalid46.old.id); invalidPack46.sheet.inputId = 'in-not-the-original';
  fs.writeFileSync(path.join(data, 'asks', invalidPack46.id + '.json'), JSON.stringify(invalidPack46));
  const beforePacks46 = fs.readdirSync(path.join(data, 'asks')).sort();
  const ir46 = await completed(is46.before, invalid46.id, 'adhoc');
  const ii46 = await until(() => { const i = state().inputs.find(v => v.id === invalid46.input.id); return i.corrections?.at(-1)?.status === 'failed' ? i : null; });
  ok('核對失敗不放新包並保留工作', ir46.state === 'failed' && JSON.stringify(fs.readdirSync(path.join(data, 'asks')).sort()) === JSON.stringify(beforePacks46) && JSON.stringify(pack(invalidPack46.id)) === JSON.stringify(invalidPack46) && JSON.stringify(task46(invalid46.id)) === JSON.stringify(invalid46.task) && ii46.corrections.at(-1).status === 'failed', { run: ir46.state, before: invalid46.task, after: task46(invalid46.id) });
  fs.writeFileSync(path.join(data, 'asks', invalid46.old.id + '.json'), JSON.stringify(invalid46.old));
  const empty = await submit('ask', [], { text: '請 Zero 做一份簡報。', omitReason: true });
  const emptyRoute = await completed(empty.before, empty.id, 'adhoc');
  const emptyJob = JSON.parse(fs.readFileSync(path.join(data, 'sandbox', empty.run.id, 'job.json'), 'utf8'));
  ok('改派空項目不要求理由或修正', emptyRoute.state === 'done' && emptyJob.type !== 'event-repair', emptyJob);
  const drop = await submit('ask', [{ kind: 'misc', text: '', why: '保留此理由。' }, { kind: 'misc' }], { text: '請 Zero 擬一份簡報並處理雜項。' });
  await completed(drop.before, drop.id, 'adhoc');
  const dropped = await until(() => { const i = state().inputs.find(v => v.id === drop.input.id); return i?.packId ? i : null; });
  const droppedPack = pack(dropped.packId);
  ok('空白雜項有內容用內容，全空則記錄丟棄', droppedPack.questions.some(q => q.row?.op === 'misc' && q.ask === '保留此理由。') && dropped.droppedItems?.some(x => x.index === 1 && x.reason === 'empty') && !droppedPack.questions.some(q => q.ask === 'misc'), dropped);
  const chosen = await submit('minutes', [{ kind: 'assumption', target: state().company.assumptions[0].id, grade: 'did', why: '會上確認。' }], { text: '會議內容沒有列日期。', date: '2026-11-12' });
  const chosenRow = pack(chosen.input.packId).questions.find(q => q.row?.kind === 'assumption')?.row;
  ok('創辦人選定日期的會議行為確實日期', chosenRow?.basisDate === '2026-11-12' && chosenRow?.basisAssumed === false, chosenRow);
  const f = await submit('ask', [item], { type: 'event' });
  ok('創辦人已選事件：忽略 Zero 的改派類型', f.input.via === 'event' && f.input.formTypeBy !== 'zero' && !f.input.corrections?.some(c => c.how === 'type'), f.input);
  const d = await submit('doc', [], { text: '', files: [{ name: '測試文件.md', data: Buffer.from('這是一份文件。').toString('base64') }] });
  const eventMd = fs.readFileSync(path.join(data, 'sandbox', d.run.id, 'event.md'), 'utf8');
  const docAsk = await submit('ask', [], { text: '', files: [{ name: '報價需求.md', data: Buffer.from('請按文件擬報價。').toString('base64') }] });
  await completed(docAsk.before, docAsk.id, 'adhoc');
  const docTimeline = state().events.filter(e => (e.relatedIds || []).includes('a-' + docAsk.id)).map(e => e.title);
  ok('只附文件改派時間線顯示文件名', docTimeline.some(t => t.includes('報價需求')) && !docTimeline.some(t => t.includes('（沒有補充）')), docTimeline);
  ok('只附文件：文件路、無副檔名、封存及交 Zero 讀取', d.input.via === 'doc' && d.input.formTypeBy === 'zero' && /：測試文件$/.test(d.input.title) && d.input.files.length === 1 && fs.existsSync(path.join(data, d.input.files[0])) && eventMd.includes('files/測試文件.md') && d.run.steps.some(s => s.key === 'ai'), d.input);
  const assumption = state().company.assumptions[0];
  const m = await submit('minutes', [{ kind: 'assumption', target: assumption.id, grade: 'did', why: '會上已確認。' }]);
  const mp = m.input.packId && pack(m.input.packId);
  ok('待判為 minutes：沒有內容日期的行標為假定', mp?.questions.some(q => q.row?.kind === 'assumption' && q.row.basisAssumed === true), mp?.questions);
  const datedDay = h.input.eventDate, datedText = datedDay + ' 會面時已確認需求。';
  const dated = await submit('minutes', [{ kind: 'assumption', target: assumption.id, grade: 'said', why: '會上已確認。', asOf: datedDay, sourceQuote: datedText }], { text: datedText });
  const dp = dated.input.packId && pack(dated.input.packId);
  ok('會議日期有原文引句：採用內容日期', dp?.questions.some(q => q.row?.kind === 'assumption' && q.row.basisDate === datedDay && q.row.basisAssumed === false), dp?.questions);
  const invented = await submit('minutes', [{ kind: 'assumption', target: assumption.id, grade: 'said', why: '會上已確認。', asOf: datedDay, sourceQuote: datedText }], { text: '這次會面沒有寫日期。' });
  const ip = invented.input.packId && pack(invented.input.packId);
  ok('會議日期引句不在原文：標為假定', ip?.questions.some(q => q.row?.kind === 'assumption' && q.row.basisAssumed === true), ip?.questions);
} catch (error) { ok('測試流程', false, String(error.stack || error)); }
finally {
  if (srv.exitCode === null) { srv.kill(); await new Promise(resolve => srv.once('exit', resolve)); }
  fs.writeFileSync(path.join(out, 'server.log'), log);
}
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
if (results.some(x => !x)) process.exitCode = 1;
