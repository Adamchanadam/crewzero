// F03 真實伺服器接線測試；輸出只建立，不清理。
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { oldInstall } from '../fixtures/old-install.mjs';
import { usePass, certifyDirect } from '../lib/testkit.mjs';
import { assertTestOut } from '../lib/out-guard.mjs';

const [protoArg, outArg, portArg, fakeArg] = process.argv.slice(2);
if (!protoArg || !outArg || !portArg || !fakeArg) throw Error('需要原型、輸出、埠及假 AI 設定');
const proto = path.resolve(protoArg), out = path.resolve(outArg), port = Number(portArg), fake = path.resolve(fakeArg);
if (fs.existsSync(out) || !Number.isInteger(port) || port < 1025 || port > 64999) throw Error('輸出位置已存在或埠超出範圍');
assertTestOut(out);
fs.mkdirSync(out, { recursive: true });
const data = path.join(out, 'data'); oldInstall(data, proto);
const { readMoney } = await import(pathToFileURL(path.join(proto, 'money-store.mjs')).href);
await certifyDirect(data, proto, fake);
const base = `http://127.0.0.1:${port}`, wait = ms => new Promise(r => setTimeout(r, ms));
const ledger = path.join(data, 'ledger'), inbox = path.join(data, 'founder', 'inbox'), stateFile = path.join(ledger, 'state.json');
const read = p => JSON.parse(fs.readFileSync(p, 'utf8'));
const state = () => read(stateFile);
const get = async p => (await fetch(base + p)).json();
const post = async (p, body) => { const r = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
const checks = [];
function ok(label, value) { checks.push(!!value); console.log((value ? 'PASS ' : 'FAIL ') + label); }
async function until(fn, ms = 40000) { const end = Date.now() + ms; while (Date.now() < end) { try { const v = await fn(); if (v) return v; } catch {} await wait(250); } throw Error('等候逾時'); }
const runs = async () => (await get('/api/status')).runs || [];
const seen = async () => new Set((await runs()).map(r => r.id));
const complete = async (before, match) => until(async () => (await runs()).find(r => !before.has(r.id) && match(r) && ['done', 'failed'].includes(r.state)));
const day = new Date().toISOString().slice(0, 10);
const datePlus = n => { const d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
let server, log = '', eventSerial = 0;
async function event(items, text = 'Alice Alpha met today.', files = [], eventDate = day) {
  text += ' ' + (++eventSerial);
  fs.writeFileSync(path.join(data, 'fake-mode.txt'), 'event:event-ok\n');
  fs.writeFileSync(path.join(data, 'replay-event.json'), JSON.stringify({ summary: 'Meeting update.', grade: 'said', read: { summary: 'Read.', highlights: [] }, ...(items.length ? {} : { reason: 'No changes.' }), contrasts: [], items }));
  const before = await seen(), submitted = await post('/api/intake', { kind: 'note', type: 'event', text, date: eventDate, ...(files.length ? { files } : {}) });
  if (submitted.status !== 202) throw Error('輸入失敗 ' + JSON.stringify(submitted));
  const run = await complete(before, r => r.kind === 'note' && r.noteType === 'event');
  if (run.state !== 'done') throw Error('事件失敗 ' + JSON.stringify(run));
  const input = state().inputs.find(i => i.id === 'in-' + submitted.body.id);
  return { input, pack: input.packId ? read(path.join(data, 'asks', input.packId + '.json')) : null };
}
async function answer(pack, pick = () => ({ choice: 'accept' })) {
  const before = await seen(), view = await get('/api/ask?id=' + encodeURIComponent(pack.id));
  const machine = { format: 'startup-os.ask-reply/0.1', pack: pack.id, confirmedAt: new Date().toISOString(), batch: pack.questions.map(q => q.id), answers: pack.questions.map(q => { const selected = pick(q); return { id: q.id, value: selected.choice === 'retarget' ? 'retarget' : q.value, ...selected }; }) };
  const head = ['kind: ask-answer', 'ref: ' + pack.id, 'option: confirm', 'rev: 1', 'hash: ' + view.hash, 'batch: false', 'shownAt: ' + new Date().toISOString()];
  const reply = await post('/api/submit', { kind: 'ask-answer', ref: pack.id, text: head.join('\n') + '\n\n```json\n' + JSON.stringify(machine) + '\n```\n' });
  if (reply.status !== 200) throw Error('確認失敗 ' + JSON.stringify(reply));
  const run = await complete(before, r => r.kind === 'ask' && r.ref === pack.id);
  if (run.state !== 'done') throw Error('確認單工作失敗 ' + JSON.stringify(run));
}
async function fix(id, value) {
  const before = await seen(), r = await post('/api/founder-op', { op: 'inputFix', target: id, value });
  if (r.status !== 202) throw Error('更正未排隊 ' + JSON.stringify(r));
  const shell = spawn(process.execPath, [path.join(proto, 'run.mjs')], { cwd: proto, env: { ...process.env, SOS_DATA: data, SOS_ADAPTER: fake, SOS_NO_OPEN: '1', SOS_SHEETS: '1' }, stdio: 'ignore', windowsHide: true });
  await new Promise((resolve, reject) => { shell.once('error', reject); shell.once('exit', resolve); });
  const run = await complete(before, x => x.noteType === 'inputfix');
  return { run, opId: r.body.op.id };
}
try {
  server = spawn(process.execPath, [path.join(proto, 'server.mjs'), '--port', String(port)], { cwd: proto, env: { ...process.env, SOS_DATA: data, SOS_ADAPTER: fake, SOS_NO_OPEN: '1', SOS_SHEETS: '1' }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  server.stdout.on('data', b => { log += b; }); server.stderr.on('data', b => { log += b; });
  await until(async () => { try { return (await fetch(base + '/api/health')).ok; } catch { return false; } }, 15000);
  await usePass(base);
  await event([]);
  const seeded = state();
  seeded.company.actors.push({ id: 'pc-f77', name: '測試對象', kind: 'customer', status: 'active' });
  for (const suffix of ['w', 'd', 't']) seeded.company.assumptions.push({ id: 'as-f77-' + suffix, text: '測試假設' + suffix, grade: 'guess', status: 'open', history: [{ at: '2026-10-01T12:00:00Z', by: 'founder', how: 'update', field: 'grade', from: 'guess', to: 'guess', basisDate: '2026-10-01', basisAssumed: false, source: { kind: 'op', id: 'fixture-' + suffix } }] });
  fs.writeFileSync(stateFile, JSON.stringify(seeded));
  const items = suffix => [
    { kind: 'followUp', target: 'new', action: '跟進測試' + suffix, date: datePlus(3), why: '跟進。' },
    { kind: 'assumption', target: 'as-f77-' + suffix, grade: 'said', actors: ['pc-f77'], why: '對方表示。' }
  ];
  const view = async id => (await get('/api/input?id=' + encodeURIComponent(id))).input;
  const receipt = (label, v) => console.log('實測 ' + label + ' ' + JSON.stringify({ status: v.status, title: v.title, originalTitle: v.originalTitle, effects: v.effects }));
  const w = await event(items('w'), '撤回測試。');
  if (!w.pack) throw Error('撤回測試沒有確認單');
  await answer(w.pack);
  const untouchedView = await view(w.input.id);
  ok('沒有更正時回傳空陣列', Array.isArray(untouchedView.corrections) && untouchedView.corrections.length === 0);
  const wf = await fix(w.input.id, { how: 'withdraw' });
  ok('撤回操作完成', wf.run.state === 'done' && wf.run.result?.restored?.some(x => x.kind === 'task'));
  const wv = await view(w.input.id); receipt('撤回', wv);
  ok('撤回狀態', wv.status.code === 'withdrawn' && wv.status.tag === 'inStWithdrawn' && wv.status.button === 'feedback');
  ok('撤回效果已還原', wv.effects.some(e => e.targetKind === 'todo' && e.reverted === true) && wv.effects.some(e => e.targetKind === 'assumption' && !('reverted' in e)));
  ok('再次撤回拒絕', (await post('/api/founder-op', { op: 'inputFix', target: w.input.id, value: { how: 'withdraw' } })).status === 400);
  const dateA = '2026-11-09', dateB = '2026-11-14';
  const d = await event(items('d'), '日期測試。', [], dateA);
  if (!d.pack) throw Error('日期測試沒有確認單');
  await answer(d.pack);
  const df = await fix(d.input.id, { how: 'date', eventDate: dateB });
  const dv = await view(d.input.id); receipt('改日期', dv);
  const onlyCorrectionFields = c => c && Object.keys(c).sort().join(',') === 'at,how';
  ok('日期更正只回傳種類及時間', dv.corrections?.some(c => c.how === 'date' && typeof c.at === 'string' && c.at) && dv.corrections.every(onlyCorrectionFields));
  ok('改日期操作完成', df.run.state === 'done');
  ok('日期標題與原標題', dv.title.includes('11 月 14 日') && !dv.title.includes('11 月 9 日') && dv.originalTitle?.includes('11 月 9 日'));
  const t = await event(items('t'), '類型測試。');
  if (!t.pack) throw Error('類型測試沒有確認單');
  await answer(t.pack);
  const tf = await fix(t.input.id, { how: 'type', formType: 'doc' });
  const tv = await view(t.input.id); receipt('改類型', tv);
  ok('類型更正只回傳種類及時間', tv.corrections?.some(c => c.how === 'type' && typeof c.at === 'string' && c.at) && tv.corrections.every(onlyCorrectionFields));
  ok('改類型操作完成', tf.run.state === 'done' && !tf.run.result?.blocked && tf.run.result?.restored?.some(x => x.kind === 'task'));
  ok('改類型後顯示目前類型並保留原標題', tv.title.startsWith('文件') && tv.originalTitle?.startsWith('發生了一件事'));
  ok('改類型效果已還原', tv.effects.some(e => e.targetKind === 'todo' && e.reverted === true) && tv.effects.some(e => e.targetKind === 'assumption' && !('reverted' in e)));

  // 經真實確認單建立多一個來源，再撤回並讀取伺服器視圖。
  const reinforced = await event([{ kind: 'assumption', target: 'as-f77-w', grade: 'said', actors: ['pc-f77'], why: '再次表示。' }, { kind: 'followUp', target: 'new', action: '跟進補強測試', date: datePlus(3), why: '跟進。' }], '補強測試。');
  const reinforceRow = reinforced.pack?.questions.find(q => q.row?.kind === 'assumption' && q.row?.target === 'as-f77-w' && q.row?.op === 'reinforce');
  if (!reinforceRow) throw Error('補強測試沒有多一個來源確認行');
  await answer(reinforced.pack);
  const reinforceFix = await fix(reinforced.input.id, { how: 'withdraw' });
  const reinforceView = await view(reinforced.input.id);
  ok('撤回後效果保留多一個來源', reinforceFix.run.state === 'done' && reinforceView.effects.some(e => e.targetId === 'as-f77-w' && e.how === 'reinforce'));
  const dashboard = await get('/api/dashboard'), listed = dashboard.inputs.all.find(x => x.id === w.input.id);
  ok('/api/dashboard 清單撤回狀態與還原效果', listed?.status.code === 'withdrawn' && listed.effects.some(e => e.targetKind === 'todo' && e.reverted === true) && listed.effects.some(e => e.targetKind === 'assumption' && !('reverted' in e)));
  ok('撤回不計入未處理', !dashboard.inputs.unprocessed.some(x => x.id === w.input.id));
  const { inputList } = await import(pathToFileURL(path.join(proto, 'dash-lib.mjs')).href);
  const edgeInput = { id: 'in-edge', via: 'event', status: 'processed', title: '發生了一件事（11 月 9 日）：測試', eventDate: '2026-11-20', corrections: [{ how: 'date', from: '2026-11-09' }, { how: 'date', from: '2026-11-14' }], effects: [{ targetKind: 'money', targetId: 'same', revertedBy: 'op-edge' }, { targetKind: 'todo', targetId: 'same' }, { targetKind: 'other', targetId: 'misc-1', revertedBy: 'op-edge' }, { targetKind: 'actor', targetId: 'other-input' }] };
  const edgeState = { inputs: [edgeInput], events: [{ type: 'inputFix', relatedIds: ['in-edge'], restored: [{ kind: 'money', id: 'same' }, { kind: 'misc', id: 'misc-1' }] }, { type: 'inputFix', relatedIds: ['in-other'], restored: [{ kind: 'actor', id: 'other-input' }] }] };
  const titleOriginal = '發生了一件事（11 月 9 日）：測試內文';
  const titleInput = { id: 'in-title', via: 'event', status: 'processed', title: titleOriginal, formType: 'happened', eventDate: '2026-11-09' };
  const titleView = changes => inputList({ data, ledger }, { inputs: [{ ...titleInput, ...changes }] })[0];
  const typeCorrection = { how: 'type', from: 'happened', to: 'other' }, dateCorrection = { how: 'date', from: '2026-11-09', to: '2026-11-14' };
  const typeOnly = titleView({ formType: 'other', corrections: [typeCorrection] });
  ok('改類型保留日期、內文及原標題', typeOnly.title === '其他（11 月 9 日）：測試內文' && typeOnly.originalTitle === titleOriginal);
  const dateOnly = titleView({ eventDate: '2026-11-14', corrections: [dateCorrection] });
  ok('改日期保留類型', dateOnly.title === '發生了一件事（11 月 14 日）：測試內文' && dateOnly.originalTitle === titleOriginal);
  for (const corrections of [[dateCorrection, typeCorrection], [typeCorrection, dateCorrection]]) {
    const both = titleView({ formType: 'other', eventDate: '2026-11-14', corrections });
    ok('日期及類型更正不受次序影響', both.title === '其他（11 月 14 日）：測試內文' && both.originalTitle === titleOriginal);
  }
  const unchanged = titleView({});
  const filteredCorrections = titleView({ corrections: [null, 42, '文字', false, [], { how: 'type', at: '時間', from: 'happened', to: 'other', opId: '私有' }] }).corrections;
  ok('過濾非物件更正及其他欄位', filteredCorrections.length === 1 && filteredCorrections[0].how === 'type' && filteredCorrections[0].at === '時間' && onlyCorrectionFields(filteredCorrections[0]));
  ok('沒有更正時保留標題且不顯示原標題', unchanged.title === titleOriginal && !('originalTitle' in unchanged));
  const meetingTitle = '會議紀錄或逐字稿：測試內文';
  const meeting = titleView({ title: meetingTitle, formType: 'other', corrections: [typeCorrection] });
  ok('原標題開頭不符原類型時不改寫', meeting.title === meetingTitle && !('originalTitle' in meeting));
  const multipleTypes = titleView({ formType: 'doc', corrections: [typeCorrection, { how: 'type', from: 'other', to: 'doc' }] });
  ok('多次改類型以最初及目前類型顯示', multipleTypes.title === '文件（11 月 9 日）：測試內文' && multipleTypes.originalTitle === titleOriginal);
  // Zero 已重寫原標題；創辦人更正應由重寫後的類型開始計算。
  const zeroTitle = '請 Zero 做一件事：測試內文';
  const zeroCorrection = { how: 'type', by: 'zero', from: '', to: 'ask' };
  const founderCorrection = { how: 'type', by: 'founder', from: 'ask', to: 'other' };
  const afterZero = titleView({ title: zeroTitle, formType: 'other', corrections: [zeroCorrection, founderCorrection] });
  ok('Zero 自動轉類型後創辦人更正', afterZero.title === '其他：測試內文' && afterZero.originalTitle === zeroTitle);
  const zeroOnly = titleView({ title: zeroTitle, formType: 'ask', corrections: [zeroCorrection] });
  ok('只有 Zero 自動轉類型時標題不變', zeroOnly.title === zeroTitle && !('originalTitle' in zeroOnly));
  for (const [label, formType] of [['未知', 'mystery'], ['缺失', undefined], ['空字串', '']]) {
    const invalidType = titleView({ formType, eventDate: '2026-11-14', corrections: [typeCorrection, dateCorrection] });
    ok(label + '目前類型保留原開頭並更新日期', invalidType.title === '發生了一件事（11 月 14 日）：測試內文' && !invalidType.title.includes('sch_form_') && invalidType.originalTitle === titleOriginal);
  }
  const invalidOldTitle = 'sch_form_mystery（11 月 9 日）：測試內文';
  const invalidOld = titleView({ title: invalidOldTitle, formType: 'other', eventDate: '2026-11-14', corrections: [{ how: 'type', from: 'mystery', to: 'other' }, dateCorrection] });
  ok('原類型沒有正式名稱時保留原開頭並更新日期', invalidOld.title === 'sch_form_mystery（11 月 14 日）：測試內文' && invalidOld.originalTitle === invalidOldTitle);
  const beforeEdge = JSON.stringify(edgeState), edge = inputList({ data, ledger }, edgeState)[0];
  ok('多次更正使用最初日期且不改帳本', edge.title.includes('11 月 20 日') && edge.originalTitle === edgeInput.title && JSON.stringify(edgeState) === beforeEdge);
  // 工作票 77c：還原標記改由外殼在還原當時寫入效果的 revertedBy（handleInputFix 按輸入、編號及種類對照），視圖只看此標記，不再掃事件。
  ok('還原須同時符合輸入、編號及種類', edge.effects[0].reverted === true && !('reverted' in edge.effects[1]) && edge.effects[2].reverted === true && !('reverted' in edge.effects[3]));
  const noMatch = inputList({ data, ledger }, { inputs: [{ ...edgeInput, title: '沒有日期的標題' }], events: [] })[0];
  ok('原標題沒有日期時保持原文', noMatch.title === '沒有日期的標題' && !('originalTitle' in noMatch));

  const savedEffects = state().inputs.find(i => i.id === w.input.id).effects;
  const savedTask = savedEffects.find(e => e.targetKind === 'todo');
  console.log('實測 還原標記 ' + JSON.stringify({ revertedBy: savedTask?.revertedBy, reverted: wv.effects.find(e => e.targetKind === 'todo')?.reverted, opId: wf.opId }));
  ok('只標記實際還原的既有效果', savedTask?.revertedBy === wf.opId);
  const successive = { ...edgeInput, effects: [{ targetKind: 'todo', targetId: 'same', revertedBy: 'op-old' }, { targetKind: 'followUp', targetId: 'same' }] };
  const successorState = { inputs: [successive], events: [{ type: 'inputFix', relatedIds: [successive.id], restored: [{ kind: 'task', id: 'same' }] }] };
  const successorList = inputList({ data, ledger }, successorState)[0];
  const { inputView } = await import(pathToFileURL(path.join(proto, 'dash-lib.mjs')).href);
  const successorDetail = inputView({ data, ledger }, successive, {}, { detail: true });
  console.log('實測 前後效果 ' + JSON.stringify({ 原始: successive.effects, 清單: successorList.effects, 詳情: successorDetail.effects }));
  ok('新效果不受舊還原事件影響，清單及詳情一致', [successorList, successorDetail].every(v => v.effects[0].reverted === true && !('reverted' in v.effects[1])));
  const fixedDash = await get('/api/dashboard');
  const recentTitle = fixedDash.inputs.recent.find(x => x.id === d.input.id)?.title;
  const eventTitle = fixedDash.inputs.events.find(x => x.id === d.input.id)?.title;
  console.log('實測 監察台標題 ' + JSON.stringify({ recent: recentTitle, events: eventTitle }));
  ok('監察台近期輸入及事件使用更正日期', [recentTitle, eventTitle].every(title => title?.includes('11 月 14 日') && !title.includes('11 月 9 日')));
  const unknownFix = await fix(d.input.id, { how: 'date', dateAssumed: true });
  const unknownView = await view(d.input.id);
  const unknownEvent = state().events.find(e => e.opId === unknownFix.opId);
  console.log('實測 記不起 ' + JSON.stringify({ title: unknownView.title, originalTitle: unknownView.originalTitle, dateAssumed: unknownView.dateAssumed, summary: unknownFix.run.result?.summary, eventTitle: unknownEvent?.title }));
  ok('記不起時標題及摘要不顯示原日期', unknownView.dateAssumed === true && unknownView.title.includes('記不起確實日子') && !unknownView.title.includes('11 月 9 日') && unknownView.originalTitle?.includes('11 月 9 日') && unknownFix.run.result?.summary.includes('記不起確實日子') && !unknownFix.run.result.summary.includes('11 月 9 日') && unknownEvent?.title === unknownFix.run.result.summary);


  // 透過真實更正入口檢查首頁及後續撤回，保留最初標題作歷史資料。
  const autoSeed = state(), autoInput = autoSeed.inputs.find(i => i.id === d.input.id);
  autoInput.autoConfirmPackId = 'ask-f77d-auto'; autoInput.processedAt = new Date().toISOString();
  fs.writeFileSync(stateFile, JSON.stringify(autoSeed));
  const autoTitle = (await get('/api/asks')).autoHandled.find(i => i.inputId === d.input.id)?.title;
  ok('首頁自動處理使用記不起日期的標題', autoTitle?.includes('記不起確實日子') && !autoTitle.includes('11 月 9 日'));
  const unknownWithdraw = await fix(d.input.id, { how: 'withdraw' });
  const unknownWithdrawTitle = state().events.find(e => e.opId === unknownWithdraw.opId)?.title;
  ok('記不起後撤回的摘要及時間線保留目前標題', unknownWithdraw.run.state === 'done' && unknownWithdraw.run.result?.summary.includes('記不起確實日子') && !unknownWithdraw.run.result.summary.includes('11 月 9 日') && unknownWithdrawTitle === unknownWithdraw.run.result.summary);

  // 使用真正的 handleInputFix、withdrawPlan 及 applyChange，建立同一待辦兩欄還原的反例。
  const { applyChange } = await import(pathToFileURL(path.join(proto, 'item-ops.mjs')).href);
  let partialSeed = state();
  partialSeed.milestones.push({ id: 'ms-f77d-retired', short: '已停做', state: 'retired' }, { id: 'ms-f77d-active', short: '有效', state: 'active' });
  for (const variant of ['partial', 'field', 'pack', 'full']) {
    const id = 'in-f77d-' + variant, taskId = 'task-f77d-' + variant;
    partialSeed.inputs.push({ id, via: 'event', status: 'processed', title: '部分還原測試', eventDate: day, effects: [] });
    partialSeed.tasks.push({ id: taskId, title: '測試待辦', status: 'planned', owner: 'founder', milestoneId: variant === 'full' ? 'ops' : 'ms-f77d-retired', dueAt: '2027-11-29' });
    for (const set of [{ milestoneId: variant === 'full' ? 'ms-f77d-active' : 'ops' }, { dueAt: '2027-11-30' }]) {
      const result = applyChange(partialSeed, { kind: 'todo', id: taskId, how: 'update', set, source: { kind: 'input', id }, by: 'founder', confirmed: true, basisDate: day, basisAssumed: false }, { now: new Date().toISOString() });
      if (result.result !== 'applied') throw Error('建立測試歷史失敗 ' + result.result);
      partialSeed = result.state;
    }
    partialSeed.inputs.find(i => i.id === id).effects = ['milestoneId', 'dueAt'].map(field => ({ targetKind: 'todo', targetId: taskId, how: 'update', change: field, ...(variant === 'field' ? { field } : {}), ...(variant === 'pack' ? { packId: 'ask-f77d-pack', rowId: field } : {}) }));
    if (variant === 'pack') fs.writeFileSync(path.join(data, 'asks', 'ask-f77d-pack.json'), JSON.stringify({ id: 'ask-f77d-pack', title: '欄位對照', sheet: { inputId: id }, questions: ['milestoneId', 'dueAt'].map(field => ({ id: field, row: { op: 'update', kind: 'todo', target: taskId, field } })) }));
  }
  fs.writeFileSync(stateFile, JSON.stringify(partialSeed));
  for (const variant of ['partial', 'field', 'pack', 'full']) {
    const id = 'in-f77d-' + variant, taskId = 'task-f77d-' + variant;
    const result = await fix(id, { how: 'withdraw' });
    const saved = state(), effects = saved.inputs.find(i => i.id === id).effects, task = saved.tasks.find(t => t.id === taskId);
    const manual = result.run.result?.affected?.some(a => a.id === taskId && a.why === 'manual');
    if (variant === 'partial') ok('無欄位對照時部分還原不誤標', result.run.state === 'done' && manual && task.dueAt === '2027-11-29' && task.milestoneId === 'ops' && effects.every(e => !e.revertedBy));
    if (variant === 'field') ok('有欄位對照時只標記已還原欄位', result.run.state === 'done' && manual && !effects[0].revertedBy && effects[1].revertedBy === result.opId);
    if (variant === 'pack') ok('確認單欄位對照只標記已還原欄位', result.run.state === 'done' && manual && !effects[0].revertedBy && effects[1].revertedBy === result.opId);
    if (variant === 'full') ok('同一事項兩欄全部還原時均標記', result.run.state === 'done' && !manual && task.dueAt === '2027-11-29' && task.milestoneId === 'ops' && effects.every(e => e.revertedBy === result.opId));
  }


  // 同一等級欄位可同時代表整體判斷及個別對象的說法，不能以欄位名稱冒認兩者均已還原。
  let voiceSeed = state();
  voiceSeed.inputs.push({ id: 'in-f77d-voice', via: 'event', status: 'processed', title: '說法測試', eventDate: day, effects: [] });
  voiceSeed.company.assumptions.push({ id: 'as-f77d-voice', text: '假設', grade: 'guess', status: 'open' });
  for (const extra of [{}, { actorId: 'pc-f77', voiceOnly: true }]) {
    const changed = applyChange(voiceSeed, { kind: 'assumption', id: 'as-f77d-voice', how: 'update', set: { grade: 'said' }, source: { kind: 'input', id: 'in-f77d-voice' }, by: 'founder', confirmed: true, basisDate: day, basisAssumed: false, ...extra }, { now: new Date().toISOString() });
    if (!['applied', 'reinforced'].includes(changed.result)) throw Error('建立說法測試失敗 ' + changed.result);
    voiceSeed = changed.state;
  }
  voiceSeed.inputs.find(i => i.id === 'in-f77d-voice').effects = [{ targetKind: 'assumption', targetId: 'as-f77d-voice', field: 'grade' }, { targetKind: 'assumption', targetId: 'as-f77d-voice', field: 'grade' }];
  fs.writeFileSync(stateFile, JSON.stringify(voiceSeed));
  const voiceFix = await fix('in-f77d-voice', { how: 'withdraw' });
  const voiceState = state(), voiceEffects = voiceState.inputs.find(i => i.id === 'in-f77d-voice').effects;
  ok('整體等級與未還原說法共用欄位時保守不標', voiceFix.run.state === 'done' && voiceFix.run.result?.affected?.some(a => a.id === 'as-f77d-voice') && voiceFix.run.result?.restored?.some(a => a.id === 'as-f77d-voice') && voiceEffects.every(e => !e.revertedBy));


  // 工作票 91d：以真實視圖檢查自動更正及不同更正事件的效果分類。
  const pendingInput = { id: 'in-f91d', via: 'event', status: 'processed', title: '效果分類', corrections: [{ how: 'type', by: 'zero', at: '自動' }], effects: [{ targetKind: 'todo', targetId: 'f91d-new' }] };
  const pendingView = (input, events) => inputView({ data, ledger }, input, events === undefined ? {} : { state: { events } });
  const zeroPending = pendingView(pendingInput, []);
  ok('只有 Zero 自動轉類型不算更正或待核對', zeroPending.corrections.length === 0 && zeroPending.effects.every(e => !('fixPending' in e)));
  ok('沒有狀態或事件時不標待核對', [pendingView(pendingInput), inputView({ data, ledger }, pendingInput, { state: {} })].every(v => v.effects.every(e => !('fixPending' in e))));
  const typeEvent = state().events.find(e => e.type === 'inputFix' && e.opId === tf.opId);
  const reprocessed = { ...pendingInput, id: t.input.id, corrections: [{ how: 'type', by: 'founder', at: '人手' }], effects: [{ targetKind: 'todo', targetId: 'f91d-new' }] };
  ok('改類型後重新處理的新效果不算待核對', !!typeEvent && pendingView(reprocessed, [typeEvent]).effects.every(e => !('fixPending' in e)));
  const keptKeys = ['f03VoiceKept', 'f03AliasKept', 'f03TermKept', 'f03NewerClosed'];
  const retained = { ...pendingInput, effects: keptKeys.map((key, i) => ({ targetId: 'kept-' + i })) };
  const retainedEvent = { type: 'inputFix', relatedIds: [retained.id], affected: keptKeys.map((detailKey, i) => ({ id: 'kept-' + i, detailKey })) };
  ok('明確保留項目及較新單收起提示不算待核對', pendingView(retained, [retainedEvent]).effects.every(e => !('fixPending' in e)));
  const mixedInput = { ...pendingInput, effects: [{ targetId: 'missing-key' }, { targetId: 'unknown-key' }, { targetId: 'restored', revertedBy: 'op' }, { targetId: 'other-input' }] };
  const mixedEvents = [{ type: 'inputFix', relatedIds: [mixedInput.id], affected: [{ id: 'missing-key' }, { id: 'restored' }] }, { type: 'inputFix', relatedIds: [mixedInput.id], affected: [{ id: 'unknown-key', detailKey: 'other' }] }, { type: 'inputFix', relatedIds: ['in-other'], affected: [{ id: 'other-input' }] }];
  const mixedEffects = pendingView(mixedInput, mixedEvents).effects;
  ok('合併多次更正，只標記本輸入未還原及非保留項目', mixedEffects[0].fixPending === true && mixedEffects[1].fixPending === true && mixedEffects[2].reverted === true && !('fixPending' in mixedEffects[2]) && !('fixPending' in mixedEffects[3]));

  // 經真實伺服器建立工作，另行更改後撤回，讀回實際更正事件及視圖。
  const pendingTask = await event([{ kind: 'followUp', target: 'new', action: '待核對工作', date: datePlus(3), why: '跟進。' }], '待核對測試。');
  if (!pendingTask.pack) throw Error('待核對測試沒有確認單');
  await answer(pendingTask.pack);
  const taskEffect = state().inputs.find(i => i.id === pendingTask.input.id).effects.find(e => e.targetKind === 'todo');
  if (!taskEffect) throw Error('待核對測試沒有工作效果');
  const changedTask = await post('/api/founder-op', { op: 'setTaskDue', target: taskEffect.targetId, value: { date: datePlus(9) } });
  if (changedTask.status !== 202) throw Error('待核對工作更改未排隊');
  await until(() => state().tasks.find(task => task.id === taskEffect.targetId)?.dueAt === datePlus(9));
  await until(() => !fs.existsSync(path.join(ledger, '.lock')));
  const pendingFix = await fix(pendingTask.input.id, { how: 'withdraw' });
  const pendingResult = await view(pendingTask.input.id);
  const pendingEffect = pendingResult.effects.find(e => e.targetId === taskEffect.targetId);
  ok('撤回後另行更改的工作標記待核對', pendingFix.run.state === 'done' && pendingFix.run.result?.affected?.some(a => a.id === taskEffect.targetId) && pendingEffect?.fixPending === true && !('reverted' in pendingEffect));

} catch (e) { ok('測試流程：' + String(e.stack || e), false); }
finally {
  if (server && server.exitCode === null && server.signalCode === null) { const end = new Promise(r => server.once('exit', r)); server.kill(); await Promise.race([end, wait(5000)]); }
  ok('測試伺服器已關閉', !server || server.exitCode !== null || server.signalCode !== null);
  fs.writeFileSync(path.join(out, 'server.log'), log);
  console.log(`${checks.filter(Boolean).length}/${checks.length} passed`);
  if (checks.some(x => !x)) process.exitCode = 1;
}
