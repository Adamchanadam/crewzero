// 真實事件鏈測試（缺口 1、3、4；唔開瀏覽器，用假 AI、隔離資料夾）
// 起點：已確認公司概覽但帳本未有里程碑（虛構「從田間到餐桌」舊格式夾具）＝補種子嘅情況
// 用法：node event-test.mjs <原型資料夾> <輸出資料夾> <port> <假 adapter>
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { assertTestOut } from '../lib/out-guard.mjs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { usePass, certifyDirect } from '../lib/testkit.mjs';
import { answerSheetChoices as answerSheet, findRow } from '../lib/sheet-answer.mjs';
const [PROTO, OUT, PORT, ADAPTER] = process.argv.slice(2);
const { oldInstall } = await import(new URL('../fixtures/old-install.mjs', import.meta.url).href);
const N = createRequire(import.meta.url)(path.join(PROTO, 'names.js'));
const lib = await import(new URL('file:///' + path.join(PROTO, 'ask-lib.mjs').replace(/\\/g, '/')).href);
const termsOps = await import(new URL('file:///' + path.join(PROTO, 'terms-ops.mjs').replace(/\\/g, '/')).href);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = []; const ok = (n, p, i) => results.push({ name: n, pass: !!p, info: i });
assertTestOut(OUT); fs.mkdirSync(OUT, { recursive: true });
const DATA = path.join(OUT, 'data');
for (const d of ['company', 'ledger']) fs.mkdirSync(path.join(DATA, d), { recursive: true });
const FX = oldInstall(DATA, PROTO);
const BASE = `http://127.0.0.1:${PORT}`;
const srv = spawn(process.execPath, [path.join(PROTO, 'server.mjs'), '--port', PORT], { cwd: PROTO, env: { ...process.env, SOS_DATA: DATA, SOS_ADAPTER: ADAPTER }, stdio: ['ignore', 'pipe', 'pipe'] });
let log = ''; srv.stdout.on('data', d => { log += d; }); srv.stderr.on('data', d => { log += d; });
const get = async p => (await fetch(BASE + p)).json();
const post = async (p, body) => { const r = await fetch(BASE + p, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: BASE }, body: JSON.stringify(body) }); let j = null; try { j = await r.json(); } catch { } return { code: r.status, j }; };
async function waitFor(fn, ms = 40000) { const t = Date.now(); while (Date.now() - t < ms) { const v = await fn(); if (v) return v; await sleep(400); } return null; }
const state = () => JSON.parse(fs.readFileSync(path.join(DATA, 'ledger', 'state.json'), 'utf8'));
const mode = m => fs.writeFileSync(path.join(DATA, 'fake-mode.txt'), m + '\n');
const runsOf = async () => (await get('/api/status')).runs;
const newRun = async (seen, pred) => waitFor(async () => (await runsOf()).find(r => !seen.has(r.id) && pred(r) && (r.state === 'done' || r.state === 'failed')));
const seenIds = async () => new Set((await runsOf()).map(r => r.id));
const pack = id => JSON.parse(fs.readFileSync(path.join(DATA, 'asks', id + '.json'), 'utf8'));
function answer(P, pick) {
  if (P.type === 'changeList') {
    const choices = Object.fromEntries(P.questions.flatMap(q => { const chosen = pick ? pick(q) : q.value; return chosen === q.value ? [] : [[q.id, typeof chosen === 'object' ? chosen : { choice: 'skip' }]]; }));
    return answerSheet({ base: BASE, pack: P, choices }).then(r => ({ code: r.code, j: r.json }));
  }
  const answers = P.questions.map(q => { const v = pick ? pick(q) : q.value; return { id: q.id, value: v, ai: q.value, changed: JSON.stringify(v) !== JSON.stringify(q.value) }; });
  const machine = { format: 'startup-os.ask-reply/0.1', pack: P.id, confirmedAt: lib.localIso(), batch: P.questions.map(q => q.id), answers };
  const head = ['kind: ask-answer', 'ref: ' + P.id, 'option: confirm', 'rev: 1', 'hash: ' + (lib.packHash ? lib.packHash(P) : lib.fnv(JSON.stringify(P))), 'batch: false', 'shownAt: ' + lib.localIso()];
  return post('/api/submit', { kind: 'ask-answer', ref: P.id, text: head.join('\n') + '\n\n# 答案\n\n```json\n' + JSON.stringify(machine) + '\n```\n' });
}
function proofread(edits) {
  const page = JSON.parse(fs.readFileSync(path.join(DATA, 'company', 'page.json'), 'utf8')), c = JSON.parse(fs.readFileSync(path.join(DATA, 'ledger', 'confirmed.json'), 'utf8'));
  const machine = { format: 'startup-os.proofread-reply/0.1', page: page.page.id, company: page.company.name, confirmedAt: lib.localIso(), confirm: ['intake', 'order'], order: c.order, orderProposed: c.order, orderChanged: false, nextActionMilestone: c.nextActionMilestone, decided: [], edits, keptAsAI: [], tentativeKept: [], stillMissing: [], note: '' };
  const head = ['kind: proofread', 'ref: ' + page.page.id, 'option: confirm-with-edits', 'rev: 1', 'hash: ' + lib.fnv(JSON.stringify(page)), 'batch: false', 'shownAt: ' + lib.localIso()];
  return post('/api/submit', { kind: 'proofread', ref: page.page.id, text: head.join('\n') + '\n\n# 確認\n\n```json\n' + JSON.stringify(machine) + '\n```\n' });
}
const shown = P => [P.title, P.context, ...P.questions.flatMap(q => [q.ask, q.judge, q.why, q.value, ...(q.options || []).map(o => o.text)])];

// 確認單路線不重試；本項驗舊路線。
async function legacyEvent(name, eventMode, repairMode, text, date) {
  const data = path.join(OUT, 'legacy-' + name);
  fs.mkdirSync(path.join(data, 'company'), { recursive: true });
  fs.mkdirSync(path.join(data, 'ledger'), { recursive: true });
  oldInstall(data, PROTO);
  const legacyEnv = { ...process.env, SOS_DATA: data, SOS_ADAPTER: ADAPTER, SOS_SHEETS: '0', SOS_NO_OPEN: '1', CZ_NO_WELCOME: '1' };
  const shell = (...args) => { const result = spawnSync(process.execPath, [path.join(PROTO, 'run.mjs'), ...args], { cwd: PROTO, env: legacyEnv, encoding: 'utf8', timeout: 120000 }); if (result.error || result.status !== 0) throw new Error('舊路線執行失敗：' + (result.error || result.stderr)); };
  shell('--type', 'rhythm', '--trigger', 'manual');
  await certifyDirect(data, PROTO, ADAPTER);
  fs.writeFileSync(path.join(data, 'fake-mode.txt'), 'event:' + eventMode + '\n' + (repairMode ? 'event-repair:' + repairMode + '\n' : ''));
  const id = 'R20261110-100000-legacy-' + name;
  const inbox = path.join(data, 'founder', 'inbox'); fs.mkdirSync(inbox, { recursive: true });
  fs.writeFileSync(path.join(inbox, id + '-note-event.md'), 'kind: note\ntype: event\nat: ' + lib.localIso() + '\n\n' + text + '\n\n```json\n' + JSON.stringify({ date }) + '\n```\n');
  shell();
  const state = JSON.parse(fs.readFileSync(path.join(data, 'ledger', 'state.json'), 'utf8'));
  const input = state.inputs.find(item => item.id === 'in-' + id);
  const pack = input?.packId ? JSON.parse(fs.readFileSync(path.join(data, 'asks', input.packId + '.json'), 'utf8')) : null;
  const status = JSON.parse(fs.readFileSync(path.join(data, 'ledger', 'status.json'), 'utf8'));
  const run = status.runs.find(item => item.ref === id);
  const log = fs.readFileSync(path.join(data, 'ledger', 'runs.log'), 'utf8');
  return { input, pack, run, log };
}

try {
  await usePass(BASE);
  await waitFor(async () => { try { return (await get('/api/status')).ok; } catch { return false; } }, 15000);
  ok('伺服器版本同程式一致（' + lib.SERVER_VERSION + '）', (await get('/api/status')).version === lib.SERVER_VERSION, (await get('/api/status')).version);
  await post('/api/setup', { action: 'certify', host: 'test' });
  const cert = await waitFor(async () => { const s = await get('/api/setup'); return s.certify && s.certify.state !== 'running' ? s.certify : null; });
  ok('假 AI 認證通過', cert && cert.state === 'passed', cert && cert.state);
  ok('起點：已確認公司概覽、帳本未有里程碑', !fs.existsSync(path.join(DATA, 'ledger', 'state.json')) || !(state().milestones || []).length);
  const d0 = await get('/api/dashboard');
  ok('監察台（未種子）已由公司概覽列出假設清單：全部仍是假設級', d0.assumptions.list.length === 3 && d0.assumptions.guess === 3 && d0.assumptions.acted === 0, d0.assumptions);

  // 入口檢查
  const bad2 = await post('/api/intake', { kind: 'note', type: 'event', text: '', date: '2026-10-29' });
  ok('真實事件：未寫內容即拒收', bad2.code === 400, bad2);

  // 缺口 1：記錄真實事件 → AI 擬確認問題 → 外殼出包
  let seen = await seenIds();
  const TEXT = '10 月 29 日與 農場丙的陳先生 視像會面：對方答應介紹兩間餐廳，並約定 11 月 5 日再談分帳。';
  const sub = await post('/api/intake', { kind: 'note', type: 'event', text: TEXT, date: '2026-10-29', files: [{ name: '會後紀錄.md', data: Buffer.from('# 會後紀錄\n陳先生 答應介紹兩間餐廳。').toString('base64') }] });
  ok('真實事件：收到', sub.code === 202 && sub.j.id, sub);
  let r = await newRun(seen, x => x.kind === 'note' && x.noteType === 'event');
  ok('真實事件：AI 工作完成', r && r.state === 'done', r && { state: r.state, error: r.error, steps: r.steps.map(s => s.key + ':' + s.state) });
  let s = state();
  ok('補種子：帳本嘅站同假設數目同公司概覽一樣，全部由公司概覽同步', s.milestones.length === FX.milestones && s.company.assumptions.length === FX.assumptions && s.ledgerFrom && ['complete', 'incomplete'].includes(s.intake.state), { ms: s.milestones.length, as: s.company.assumptions.length, from: s.ledgerFrom });
  let input = s.inputs.find(i => i.id === 'in-' + sub.j.id);
  ok('輸入已登記：事件日期係你填嘅 10 月 29 日、等你確認、證明文件已封存', input && input.eventDate === '2026-10-29' && input.status === 'awaitingFounder' && input.files.length === 1 && fs.existsSync(path.join(DATA, input.file)) && fs.existsSync(path.join(DATA, input.files[0])), input);
  ok('收件匣已清空（筆記同證明文件搬去封存）', fs.readdirSync(path.join(DATA, 'founder', 'inbox')).length === 0, fs.readdirSync(path.join(DATA, 'founder', 'inbox')));
  const P1 = pack(input.packId);
  ok('確認單：外殼生成一張單，兩行分別是升級假設及完成站點', P1.type === 'changeList' && P1.questions.length === 2 && !!findRow(P1, row => row.kind === 'assumption' && row.op === 'update') && !!findRow(P1, row => row.kind === 'milestone' && row.op === 'close'), P1.questions.map(q => q.row));
  const hits = shown(P1).flatMap(t => N.styleIssues(String(t || '')).map(h => h.term));
  ok('確認問題包畫面文字：零內部術語、零口語字、零編號', !hits.length, hits);
  ok('AI 工作說明有列可用的站同假設（ledger.json）', fs.existsSync(path.join(DATA, 'sandbox', r.id, 'ledger.json')) && fs.readFileSync(path.join(DATA, 'sandbox', r.id, 'task-seen.md'), 'utf8').includes('out/event.json'));
  { const evMd = fs.readFileSync(path.join(DATA, 'sandbox', r.id, 'event.md'), 'utf8'); ok('event.md 逐份列出附件檔名（不只寫份數）', /證明文件：1 份（在 files\/）/.test(evMd) && evMd.includes('  - files/會後紀錄.md'), evMd.slice(0, 200)); }
  { const ai = fs.readFileSync(path.join(PROTO, 'ai-event.md'), 'utf8'); ok('工作說明：PDF 整份一次讀、不用 pages；Word／PowerPoint／Excel 要如實列出未能讀取及建議另存 PDF', /一次過讀整份/.test(ai) && /唔好用 `pages` 參數/.test(ai) && /Word、PowerPoint、Excel/.test(ai) && /另存為 PDF/.test(ai)); }
  let dash = await get('/api/dashboard');
  ok('監察台：待你處理有確認真實事件、現實輸入「等你回覆」有一項', dash.todo.some(t => t.id === P1.id) && dash.inputs.awaiting.some(a => a.packId === P1.id), { todo: dash.todo.map(t => t.text), awaiting: dash.inputs.awaiting });

  // 你確認：照 AI 建議（一按）
  seen = await seenIds();
  const sent = await answer(P1);
  ok('送出確認', sent.code === 200, sent);
  r = await newRun(seen, x => x.kind === 'ask' && x.ref === P1.id);
  ok('套用完成', r && r.state === 'done', r && r.result);
  s = state(); input = s.inputs.find(i => i.id === input.id);
  // 工作票 75（M4）：確認單完成里程碑後另放「下一個對外動作」追問包（同一輸入），答完前輸入維持等你確認。
  const nadPack = fs.readdirSync(path.join(DATA, 'asks')).filter(name => name.endsWith('.json')).map(name => { try { return JSON.parse(fs.readFileSync(path.join(DATA, 'asks', name), 'utf8')); } catch { return null; } }).find(p => p && p.id !== P1.id && p.realEvent?.inputId === input.id && (p.questions || []).some(q => q.id === 'nad'));
  ok('確認單完成里程碑後必須放出追問包', !!nadPack, nadPack);
  ok('確認單所有行已套用，輸入等候追問', input.status === 'awaitingFounder' && P1.questions.every(q => (input.sheetApplied?.[P1.id] || []).includes(q.id)), { status: input.status, sheetApplied: input.sheetApplied });
  const celebration = (s.celebrations?.entries || []).at(-1);
  ok('同一次確認只記一筆最高級，並列另一項', s.celebrations?.entries.length === 1 && celebration?.level === 'top' && celebration.also?.length === 1, celebration);
  const statusBefore = await get('/api/status');
  ok('狀態回傳未看的紀錄', statusBefore.celebrations.some(e => e.id === celebration?.id) && statusBefore.company.firstFlagSeen === false, statusBefore.celebrations);
  const missingPass = await fetch(BASE + '/api/celebrations/seen', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: BASE, Cookie: 'invalid=1' }, body: JSON.stringify({ id: celebration?.id }) });
  const wrongOrigin = await fetch(BASE + '/api/celebrations/seen', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://example.invalid' }, body: JSON.stringify({ id: celebration?.id }) });
  ok('沒有通行證或來源錯誤均拒絕', missingPass.status === 403 && wrongOrigin.status === 403, [missingPass.status, wrongOrigin.status]);
  const unknownCelebration = await post('/api/celebrations/seen', { id: 'unknown' });
  const claim = await post('/api/celebrations/seen', { id: celebration?.id });
  const againClaim = await post('/api/celebrations/seen', { id: celebration?.id });
  const statusAfter = await get('/api/status');
  ok('領取只成功一次，已看後不再顯示，未知編號拒絕', unknownCelebration.code === 400 && claim.j?.claimed === true && againClaim.j?.claimed === false && !statusAfter.celebrations.some(e => e.id === celebration?.id) && statusAfter.company.firstFlagSeen === true, { unknownCelebration, claim, againClaim });
  const q1 = findRow(P1, row => row.kind === 'assumption').row, q2 = findRow(P1, row => row.kind === 'milestone').row;
  const as = s.company.assumptions.find(a => a.id === q1.target), ms = s.milestones.find(m => m.id === q2.target);
  ok('假設級別：由「假設」改為「實際行動」，狀態轉為有支持，來源記這件事，日期係事件日期', as.grade === 'did' && as.status === 'supported' && as.sourceId === input.id && as.changedAt === '2026-10-29', as);
  ok('站點完成：完成日期係事件日期、證明係封存嘅紀錄同文件', ms.state === 'done' && ms.doneAt === '2026-10-29' && ms.doneEvidence.length === 2 && ms.doneEvidence.every(f => fs.existsSync(path.join(DATA, f))), ms);
  // 0.24 站點完成後（規劃書 3.3）：小旗掛喺完成咗嘅站 → 同一份確認加「下一個對外動作」題，答咗先算處理完
  const nadSource = nadPack || pack(P1.id), nad = nadSource.questions.find(q => q.id === 'nad');
  if (nad) {
    ok('站點完成後：同一份確認加「下一個對外動作」題，未答前小旗標待更新', input.status === 'awaitingFounder' && s.company.nextExternalAction.pendingUpdate === true && nad.options[0].rec, { status: input.status, nea: s.company.nextExternalAction });
    seen = await seenIds();
    await answer(pack(nadSource.id));
    r = await newRun(seen, x => x.kind === 'ask' && x.ref === nadSource.id);
    s = state(); input = s.inputs.find(i => i.id === input.id);
    ok('答咗小旗題：小旗移去進行中嘅站', !s.company.nextExternalAction.pendingUpdate && s.company.nextExternalAction.milestoneId !== q2.target, s.company.nextExternalAction);
  }
  ok('輸入收據：兩項影響（站點完成後加小旗一項）、已處理', input.status === 'processed' && input.effects.length === (nad ? 3 : 2), input.effects);
  const evs = s.events.filter(e => (e.relatedIds || []).includes(input.id));
  ok('事件流：記錄真實事件、證據級更新、里程碑完成各一筆', evs.some(e => e.type === 'input' && /記錄真實事件/.test(e.title)) && evs.some(e => e.type === 'input' && /證據級更新/.test(e.title)) && evs.some(e => e.type === 'milestone' && /里程碑完成/.test(e.title)), evs.map(e => e.type + ':' + e.title));
  dash = await get('/api/dashboard');
  ok('監察台進度證據：假設清單變為 2 條仍是假設級 · 1 條已有實際行動', dash.assumptions.guess === 2 && dash.assumptions.acted === 1, dash.assumptions);
  ok('監察台路徑：該站顯示已完成', dash.milestones.find(m => m.id === ms.id).state === 'done');
  ok('監察台最近發生有里程碑完成同證據級更新', dash.recent.some(e => /里程碑完成/.test(e.title)) && dash.recent.some(e => /證據級更新/.test(e.title)), dash.recent.map(e => e.title));
  ok('監察台現實輸入「最近已處理」列出影響', dash.inputs.recent.some(i => i.id === input.id && i.effects.length === (nad ? 3 : 2)), dash.inputs.recent);
  const dashLines = [dash.recent.map(e => e.title), dash.inputs.recent.flatMap(i => i.effects)].flat();
  const dHits = dashLines.flatMap(t => N.styleIssues(t).map(h => h.term));
  ok('監察台新文字：零內部術語、零編號、零口語字', !dHits.length, dHits);

  // 同一包再送一次：唔會重複套用
  seen = await seenIds();
  await answer(pack(P1.id));
  await newRun(seen, x => x.kind === 'ask' && x.ref === P1.id);
  s = state();
  ok('同一包再送：唔會重複套用（影響項數不變、事件冇多）', s.inputs.find(i => i.id === input.id).effects.length === (nad ? 3 : 2) && s.events.filter(e => (e.relatedIds || []).includes(input.id)).length === evs.length);

  // 缺口 4：再次成頁確認，改動唔影響下一步 → 唔開 AI；帳本進度保留
  seen = await seenIds();
  await proofread([{ id: 's2', plan: 'G4', label: '餐廳接觸過', ai: '未發生', founder: '實際行動', value: 'did' }]);
  r = await newRun(seen, x => x.kind === 'proofread');
  ok('再次確認（只改程度）：唔開 AI，講明原因', r && r.state === 'done' && !r.steps.some(x => x.key === 'ai') && r.result.summary === N.ui.aiNextSkip, r && { steps: r.steps.map(x => x.key), summary: r.result && r.result.summary });
  s = state();
  ok('再次確認後同步：站點完成同假設級別保留', s.milestones.find(m => m.id === ms.id).state === 'done' && s.company.assumptions.find(a => a.id === as.id).grade === 'did');
  seen = await seenIds();
  const page = JSON.parse(fs.readFileSync(path.join(DATA, 'company', 'page.json'), 'utf8')), g5 = page.glance.rows.find(x => x.plan === 'G5');
  await proofread([{ id: g5.id, plan: 'G5', label: g5.label, ai: g5.value, founder: '11 月 5 日與 陳先生 再談分帳', value: '11 月 5 日與 陳先生 再談分帳' }]);
  r = await newRun(seen, x => x.kind === 'proofread');
  ok('再次確認（改下一個對外動作）：照開 AI 準備下一步', r && r.state === 'done' && r.steps.some(x => x.key === 'ai'), r && r.steps.map(x => x.key + ':' + x.state));

  // 修正一次：AI 第一次交錯格式
  mode('event:event-bad');
  seen = await seenIds();
  const sub2 = await post('/api/intake', { kind: 'note', type: 'event', text: '11 月 5 日 陳先生 回覆：暫時不能出資。', date: '2026-11-05' });
  r = await newRun(seen, x => x.kind === 'note' && x.noteType === 'event');
  const invalidInput = state().inputs.find(i => i.id === 'in-' + sub2.j.id), invalidPack = invalidInput?.packId && pack(invalidInput.packId);
  ok('AI 建議的假設不存在：不更新假設，保留待決資料', r && r.state === 'done' && !!findRow(invalidPack, row => row.kind === 'misc' && row.to?.reason === 'unknownRef') && !state().company.assumptions.some(a => a.id === 'H99'), invalidPack?.questions.map(q => q.row));
  const legacyBad = await legacyEvent('bad-assumption', 'event-bad', '', '11 月 5 日 陳先生 回覆：暫時不能出資。', '2026-11-05');
  ok('原有要求：無效假設由 AI 修正一次後出包', legacyBad.run?.state === 'done' && /修正一次/.test(legacyBad.log) && (legacyBad.run.result.asks || []).length === 1, legacyBad.run);
  // 證據級題答「維持」：唔改級，收據記低維持
  const replaySkip = path.join(DATA, 'replay-event.json');
  const skipTarget = state().company.assumptions.find(a => a.grade === 'guess');
  fs.writeFileSync(replaySkip, JSON.stringify({ summary: '測試保留現有假設。', grade: 'said', read: { summary: '已讀原話。', highlights: [] }, contrasts: [], items: [{ kind: 'assumption', id: skipTarget.id, grade: 'did', why: '對方已採取行動。' }] }));
  seen = await seenIds();
  let skipSub;
  try { skipSub = await post('/api/intake', { kind: 'note', type: 'event', text: '11 月 6 日對方已採取行動。', date: '2026-11-06' }); await newRun(seen, x => x.kind === 'note' && x.noteType === 'event'); } finally { fs.rmSync(replaySkip, { force: true }); }
  const in2 = state().inputs.find(i => i.id === 'in-' + skipSub.j.id), P2 = pack(in2.packId), qa = findRow(P2, row => row.kind === 'assumption');
  const before = qa && state().company.assumptions.find(a => a.id === qa.row.target)?.grade;
  seen = await seenIds();
  await answer(P2, q => q === qa ? 'skip' : q.value);
  await newRun(seen, x => x.kind === 'ask' && x.ref === P2.id);
  s = state();
  ok('略過假設行：級別不變，確認單記錄該行已處理', qa && s.company.assumptions.find(a => a.id === qa.row.target)?.grade === before && (s.inputs.find(i => i.id === in2.id).sheetSkipped?.[P2.id] || []).includes(qa.id), s.inputs.find(i => i.id === in2.id));

  // 冇影響：AI 交空清單 → 唔出包，講明
  mode('event:event-none');
  seen = await seenIds();
  const sub3 = await post('/api/intake', { kind: 'note', type: 'event', text: '收到 陳先生 的電郵，內容只是問候。', date: '2026-11-06' });
  r = await newRun(seen, x => x.kind === 'note' && x.noteType === 'event');
  ok('冇影響：唔出問題包，記錄並講明', r && r.state === 'done' && !(r.result.asks || []).length && r.result.summary.includes(N.ui.eventNoChange) && state().inputs.find(i => i.id === 'in-' + sub3.j.id).status === 'processed', r && r.result);

  // 0.39.1 第八輪-6：四份各 80 字檔名的 Word 附件讀不到 → 摘要只寫事件重點（≤300 字），未能讀取的檔案走獨立清單，結果卡及真實進展逐份顯示
  mode('event:event-unread');
  seen = await seenIds();
  const longDocs = ['甲', '乙', '丙', '丁'].map(c => ({ name: c.repeat(75) + '.docx', data: Buffer.from('PK fake docx').toString('base64') }));
  const sub6 = await post('/api/intake', { kind: 'note', type: 'event', text: '11 月 7 日 陳先生 寄來四份 Word 附件，內容未能閱讀。', date: '2026-11-07', files: longDocs });
  ok('第八輪-6：四份長檔名 Word 附件的事件：收到', sub6.code === 202 && sub6.j.id, sub6);
  r = await newRun(seen, x => x.kind === 'note' && x.noteType === 'event');
  const in6 = state().inputs.find(i => i.id === 'in-' + sub6.j.id);
  ok('第八輪-6：事件處理成功（不因未能讀取而被 300 字上限拒絕），摘要只寫事件重點', r && r.state === 'done' && in6 && in6.summary.length <= 300 && !longDocs.some(d => in6.summary.includes(d.name.slice(0, 10))), r && { state: r.state, error: r.error, summary: in6 && in6.summary });
  ok('第八輪-6：事件紀錄保留結構化的「未能讀取的檔案」，四份逐份列出且檔名完整', in6 && Array.isArray(in6.unreadable) && in6.unreadable.length === 4 && longDocs.every(d => in6.unreadable.some(u => u.file === d.name && /讀不到/.test(u.reason))), in6 && in6.unreadable);
  ok('第八輪-6：結果卡（工作結果）帶同一份清單', r && r.result && Array.isArray(r.result.unreadable) && r.result.unreadable.length === 4, r && r.result);
  const dash6 = await get('/api/dashboard');
  const ev6 = (dash6.inputs.events || []).find(e => e.id === in6.id);
  ok('第八輪-6：監察台「真實進展」的事件紀錄帶未能讀取的檔案清單', ev6 && Array.isArray(ev6.unreadable) && ev6.unreadable.length === 4, ev6);
  // 假檔名：AI 列出不屬於這次附件的檔名 → 核對不通過，叫 AI 修正一次（修正後只留真正的附件），不留假紀錄
  mode('event:event-unread-bogus');
  seen = await seenIds();
  const sub7 = await post('/api/intake', { kind: 'note', type: 'event', text: '11 月 8 日 陳先生 再寄一份 Word 附件。', date: '2026-11-08', files: [longDocs[0]] });
  r = await newRun(seen, x => x.kind === 'note' && x.noteType === 'event');
  const in7 = state().inputs.find(i => i.id === 'in-' + sub7.j.id);
  ok('第八輪-6：AI 列出不是這次附件的檔名：外殼不接受並叫 AI 修正一次，紀錄只留真正的附件', r && r.state === 'done' && /unreadable 第 \d+ 項/.test(fs.readFileSync(path.join(DATA, 'ledger', 'runs.log'), 'utf8')) && in7 && Array.isArray(in7.unreadable) && in7.unreadable.length === 1 && in7.unreadable[0].file === longDocs[0].name, r && { state: r.state, error: r.error, unreadable: in7 && in7.unreadable });
  // 0.39.1 第九輪：AI 常加 files/ 前綴、副檔名大小寫不同、原因寫成口語 → 認得是同一份附件（換回實際檔名），事件不會被判為不合格
  mode('event:event-unread-loose');
  seen = await seenIds();
  const fixCount = () => (fs.readFileSync(path.join(DATA, 'ledger', 'runs.log'), 'utf8').match(/unreadable 第 \d+ 項/g) || []).length;
  const fix0 = fixCount();
  const sub8 = await post('/api/intake', { kind: 'note', type: 'event', text: '11 月 9 日 陳先生 又寄來一份 Word 附件。', date: '2026-11-09', files: [{ name: '會後紀錄.docx', data: Buffer.from('PK fake docx').toString('base64') }] });
  r = await newRun(seen, x => x.kind === 'note' && x.noteType === 'event');
  const in8 = state().inputs.find(i => i.id === 'in-' + sub8.j.id);
  ok('第九輪-6：AI 寫 files/會後紀錄.DOCX：不被判為不合格（沒有叫 AI 修正），事件處理成功', r && r.state === 'done' && fixCount() === fix0, r && { state: r.state, error: r.error, fixes: fixCount() - fix0 });
  ok('第九輪-6：紀錄換回實際檔名「會後紀錄.docx」', in8 && Array.isArray(in8.unreadable) && in8.unreadable.length === 1 && in8.unreadable[0].file === '會後紀錄.docx', in8 && in8.unreadable);
  ok('第九輪-6：AI 的口語原因只保存作紀錄，畫面原因由 names.js 固定（Office 檔一句）', in8 && in8.unreadable[0].reason === 'Word 檔目前讀唔到' && /未能轉成文字/.test(N.unreadReason('會後紀錄.docx')) && !/讀唔到|唔/.test(N.unreadReason('會後紀錄.docx')), in8 && in8.unreadable);
  // 0.39.1 第十輪：原因超過 80 字 → 截斷並記警告，不判整份事件不合格（與預填一致）
  mode('event:event-unread-longreason');
  seen = await seenIds();
  const fix10 = fixCount();
  const sub10 = await post('/api/intake', { kind: 'note', type: 'event', text: '11 月 10 日 陳先生 再寄一份 Word 附件。', date: '2026-11-10', files: [{ name: '補充說明.docx', data: Buffer.from('PK fake docx').toString('base64') }] });
  r = await newRun(seen, x => x.kind === 'note' && x.noteType === 'event');
  const in10 = state().inputs.find(i => i.id === 'in-' + sub10.j.id);
  ok('第十輪-3：AI 寫的未能讀取原因超過 80 字：不被判為不合格（沒有叫 AI 修正），事件處理成功', r && r.state === 'done' && fixCount() === fix10, r && { state: r.state, error: r.error, fixes: fixCount() - fix10 });
  ok('第十輪-3：紀錄的原因截斷為 80 字，檔名完整保留', in10 && Array.isArray(in10.unreadable) && in10.unreadable.length === 1 && in10.unreadable[0].file === '補充說明.docx' && in10.unreadable[0].reason.length === 80, in10 && in10.unreadable);
  ok('第十輪-3：後台日誌記了截斷警告', /未能讀取原因超過 80 字，已截斷/.test(fs.readFileSync(path.join(DATA, 'ledger', 'runs.log'), 'utf8')));
  ok('第十輪-3：事件說明（ai-event.md）寫明原因最多 80 字', /最多 80 字/.test(fs.readFileSync(path.join(PROTO, 'ai-event.md'), 'utf8').split(/\r?\n/).filter(l => /unreadable/.test(l) && /reason/.test(l)).join('')));
  mode('event:event-ok');

  // 缺口 3：提示句建議 → 「不知道／稍後提供」；答咗之後到期前唔再問
  const raw = { format: 'startup-os.ask/0.1', title: '會面前的資料', questions: [
    { id: 'start', ask: '10 月 29 日與 陳先生 視像會面，實際開始時間是甚麼？', kind: 'text', value: '請直接填寫時間，例如「下午 3 時」', why: '訊息要寫明時間。' },
    { id: 'how', ask: '訊息應如何處理開始時間？', options: [{ text: '訊息不寫時間，請對方回覆方便的時段', rec: true }, { text: '我自己寫明時間' }], value: '訊息不寫時間，請對方回覆方便的時段', why: '對方可揀時段。' }] };
  const prep = lib.preparePacks(raw, { dirs: { ledger: path.join(DATA, 'ledger') }, strictTitle: false });
  const qs = prep.packs[0].questions, qStart = qs.find(q => q.id === 'start'), qHow = qs.find(q => q.id === 'how');
  ok('提示句建議改為「不知道／稍後提供」選項並作建議，原句留作提示', qStart.kind === 'choice' && qStart.value === N.ui.unknownLater && qStart.options.some(o => o.text === N.ui.unknownLater && o.rec) && /請直接填寫/.test(qStart.hint), qStart);
  ok('真答案建議照用，只把「我自己寫明」選項換成「不知道／稍後提供」', qHow.value === raw.questions[1].value && qHow.options.some(o => o.text === N.ui.unknownLater) && !qHow.options.some(o => /我自己寫明/.test(o.text)), qHow.options);
  // 放一個包（帶跟進工作）上去，照建議答（＝不知道）
  const P3 = { ...prep.packs[0], id: 'ask-test-unknown', next: { task: '按答案更新約見訊息' }, askedBy: 'AI', askedAt: lib.localIso() };
  fs.writeFileSync(path.join(DATA, 'asks', P3.id + '.json'), JSON.stringify(P3));
  seen = await seenIds();
  await answer(P3);
  r = await newRun(seen, x => x.kind === 'ask' && x.ref === P3.id);
  s = state();
  const md = (s.intake.missingDetails || []).find(m => m.qid === 'start');
  ok('答「不知道／稍後提供」：記入缺少的細節，一星期後到期', md && !md.answeredAt && md.until > lib.localIso().slice(0, 10), s.intake.missingDetails);
  const seenTask = fs.readFileSync(path.join(DATA, 'sandbox', r.id, 'task-seen.md'), 'utf8');
  ok('之後 AI 工作說明列出「不知道」的事項，叫 AI 到期前不要再問', seenTask.includes('創辦人已答「' + N.ui.unknownLater + '」的事項') && seenTask.includes('實際開始時間'), seenTask.slice(-400));
  const again = lib.preparePacks({ format: 'startup-os.ask/0.1', title: '會面時間', questions: [{ id: 'st2', ask: '10 月 29 日與 陳先生 的視像會面，實際開始時間是幾點？', kind: 'text', value: '下午 3 時', why: '訊息要寫明時間。' }, { id: 'jk', ask: '10 月 27 日與乙公司 林小姐 會面的結果是甚麼？', kind: 'text', value: '暫無共識', why: '要知道乙公司立場。' }] }, { dirs: { ledger: path.join(DATA, 'ledger') }, strictTitle: false });
  ok('換個講法再問同一件事：到期前拎走；唔同嘅事照問', again.packs[0].questions.length === 1 && again.packs[0].questions[0].id === 'jk' && again.dropped.length === 1, { kept: again.packs[0].questions.map(q => q.id), dropped: again.dropped });


  /* ---- 0.40.0 人物及機構名單：Zero 建議新對象 → 確認題 → 加入／別名／不加入；退回修正；逐字核對；丟棄 ---- */
  const actorsNow = () => (state().company.actors || []);
  const actorQ = P => P && P.questions.find(q => q.row?.kind === 'newActor' && q.row.op === 'add');
  const runActor = async (text, modes) => {
    mode(modes.join(String.fromCharCode(10))); seen = await seenIds();
    // 0.44.0 按日期逐項判斷：同日兩件事沒有建議；每件事用原話寫的日期（11 月 11 日起逐日遞增）
    const md = /^(\d+) 月 (\d+) 日/.exec(text), date = md ? `2026-${md[1].padStart(2, '0')}-${md[2].padStart(2, '0')}` : '2026-11-11';
    const sub = await post('/api/intake', { kind: 'note', type: 'event', text, date });
    const run = await newRun(seen, x => x.kind === 'note' && x.noteType === 'event');
    const inp = state().inputs.find(i => i.id === 'in-' + sub.j.id);
    return { sub, run, inp, P: inp && inp.packId ? pack(inp.packId) : null };
  };
  const nA0 = actorsNow().length;
  const NA1 = await runActor('11 月 11 日 乙餐廳的黃小姐 來電，說想先試單。', ['event:event-actor']);
  const nq1 = actorQ(NA1.P);
  ok('N1 新對象確認單列出姓名、機構、角色及類別', NA1.run && NA1.run.state === 'done' && nq1?.row.to.name === '黃小姐' && nq1.row.to.org === '乙餐廳' && nq1.row.to.role === '負責人' && nq1.row.to.kind === 'customer', nq1?.row);
  ok('N1 確認單新對象只有約定欄位，沒有聯絡欄位', !!nq1 && Object.keys(nq1.row.to).every(k => ['name', 'org', 'role', 'kind', 'teamType'].includes(k)), nq1?.row.to);
  const legacyN1 = await legacyEvent('n1', 'event-actor', '', '11 月 11 日 乙餐廳的黃小姐 來電，說想先試單。', '2026-11-11');
  const legacyN1q = legacyN1.pack?.questions.find(q => q.options?.some(o => o.apply?.op === 'addActor'));
  ok('原有要求 N1：新對象題提示不記聯絡方式', typeof legacyN1q?.judge === 'string' && /不記聯絡方式/.test(legacyN1q.judge), legacyN1q);
  ok('N1 確認前名單沒有改動', actorsNow().length === nA0);
  { const hits = [NA1.P.title, NA1.P.context, ...NA1.P.questions.flatMap(q => [q.ask, q.judge, q.why, q.value, ...(q.options || []).map(o => o.text)])].flatMap(t => N.styleIssues(String(t || '')).map(h => h.term)); ok('N1 確認題畫面文字零內部術語、零編號', !hits.length, hits); }
  seen = await seenIds(); await answer(NA1.P);
  await newRun(seen, x => x.kind === 'ask' && x.ref === NA1.P.id);
  { const a = actorsNow().find(x => x.name === '黃小姐'), inp = state().inputs.find(i => i.id === NA1.inp.id);
    ok('N2 創辦人按加入：名單新增一人，類別、機構、角色、來源、確認時間齊，狀態在冊，只有約定欄位', a && a.kind === 'customer' && a.org === '乙餐廳' && a.role === '負責人' && a.addedFrom === 'event' && a.status === 'active' && a.confirmedAt && a.addedAt && !Object.keys(a).some(k => !['id', 'name', 'label', 'kind', 'org', 'role', 'aliases', 'status', 'addedFrom', 'addedAt', 'confirmedAt', 'fromMilestoneIds', 'team', 'mergedInto'].includes(k)), a);
    ok('N2 回饋卡效果：已加入名單，帶編號指向新對象', inp.effects.some(e => e.targetKind === 'actor' && e.targetId === (a && a.id) && /已加入聯絡人：黃小姐（客戶）/.test(e.change)), inp.effects); }
  // 同名再被建議：丟棄（名單已有），不出題
  const NA2 = await runActor('11 月 12 日 黃小姐 再來電。', ['event:event-actor']);
  ok('N3 與名單同名：靜默丟棄、不出新對象題、日誌有記錄', NA2.run && NA2.run.state === 'done' && !actorQ(NA2.P) && /名稱已在聯絡人中/.test(fs.readFileSync(path.join(DATA, 'ledger', 'runs.log'), 'utf8')));
  // 疑似變體 → 三選項；選記為別名
  const known = actorsNow().find(a => a.name === '黃小姐');
  // 0.44.0 共用比對 matchActorName：一個字的名稱（假 AI 模式 event-actor-similar 交現有名稱的首字）不再作包含比對。
  // 改用重播（<SOS_DATA>/replay-event.json）交「乙餐廳黃小姐」：包含現有名稱「黃小姐」、雙方至少兩字、只對上唯一一個 → 疑似變體。重播檔用完即刪，免得影響之後的事件。
  const VARIANT = '乙餐廳黃小姐', replayFile = path.join(DATA, 'replay-event.json');
  fs.writeFileSync(replayFile, JSON.stringify({ summary: '測試重播：疑似變體。', grade: 'said', read: { summary: 'Zero 讀了創辦人原話，對照了現有聯絡人。', highlights: [] }, contrasts: [], items: [{ kind: 'newActor', name: VARIANT, actorKind: 'customer', why: '原話提到乙餐廳黃小姐來電。' }] }, null, 2));
  let NA3;
  try { NA3 = await runActor('11 月 13 日 ' + VARIANT + ' 來電，提到下星期。', []); } finally { fs.rmSync(replayFile, { force: true }); }
  const nq3 = actorQ(NA3.P);
  ok('N4 疑似相同對象：確認行標出候選對象', nq3?.sameThing === true && nq3.row.candidate === known.id && nq3.row.to.name === VARIANT, nq3);
  if (nq3) { seen = await seenIds(); await answer(NA3.P, q => q.id === nq3.id ? { choice: 'retarget', target: known.id } : q.value); await newRun(seen, x => x.kind === 'ask' && x.ref === NA3.P.id); }
  { const t = actorsNow().find(a => a.id === known.id);
    ok('N4 記為別名：目標對象的別名加了新稱呼，名稱與類別不變，名單沒有新增人', t && t.aliases.includes(VARIANT) && t.name === known.name && t.kind === known.kind && actorsNow().length === nA0 + 1, t); }
  // 相似名稱仍可選擇加入另一個對象。
  const otherName = '黃小姐新分店';
  fs.writeFileSync(replayFile, JSON.stringify({ summary: '測試另一個對象。', grade: 'said', read: { summary: '已讀原話。', highlights: [] }, contrasts: [], items: [{ kind: 'newActor', name: otherName, actorKind: 'customer', why: '原話提到另一個對象。' }] }));
  let otherActor;
  try { otherActor = await runActor('11 月 13 日 ' + otherName + ' 來電。', []); } finally { fs.rmSync(replayFile, { force: true }); }
  const otherQ = actorQ(otherActor.P), countBeforeOther = actorsNow().length;
  seen = await seenIds(); if (otherQ) { await answer(otherActor.P); await newRun(seen, x => x.kind === 'ask' && x.ref === otherActor.P.id); }
  ok('相似對象選加入：新增另一個對象，原有對象保留', otherQ?.sameThing === true && otherQ.row.candidate === known.id && actorsNow().length === countBeforeOther + 1 && actorsNow().some(a => a.name === otherName) && actorsNow().some(a => a.id === known.id), otherQ);
  // 不加入
  const NA4 = await runActor('11 月 14 日 乙餐廳的黃小姐 的同事 林師傅 也來電。', ['event:event-actor-team']);
  const nq4 = actorQ(NA4.P), nn4 = actorsNow().length;
  seen = await seenIds(); await answer(NA4.P, q => q.id === (nq4 || {}).id ? N.ui.newActorNo : q.value); await newRun(seen, x => x.kind === 'ask' && x.ref === NA4.P.id);
  ok('N5 創辦人按不加入：不寫任何對象，只記「沒有加入名單」', nq4 && actorsNow().length === nn4 && !actorsNow().some(a => a.name === '林師傅') && state().inputs.find(i => i.id === NA4.inp.id).sheetSkipped?.[NA4.P.id]?.includes(nq4.id) && state().inputs.find(i => i.id === NA4.inp.id).effects.some(e => /沒有加入聯絡人：林師傅/.test(e.change)), state().inputs.find(i => i.id === NA4.inp.id).effects);
  // 團隊成員：同一個建議再來，這次加入
  const NA5 = await runActor('11 月 15 日 新請了 林師傅 幫手送貨。', ['event:event-actor-team']);
  seen = await seenIds(); await answer(NA5.P); await newRun(seen, x => x.kind === 'ask' && x.ref === NA5.P.id);
  { const m = actorsNow().find(a => a.name === '林師傅');
    ok('N6 團隊成員：類別 team，team 欄預設在職、工作類型 parttime、分工空白；之前按過不加入不影響之後加入', m && m.kind === 'team' && m.role === '送貨' && m.team && m.team.type === 'parttime' && m.team.state === 'active' && Array.isArray(m.team.owns) && !m.team.owns.length, m); }
  // 電郵 → 退回修正一次
  const NA6 = await runActor('11 月 16 日 乙餐廳的吳小姐 來電。', ['event:event-actor-contact', 'event-repair:event-actor-contact']);
  ok('N7 機構含電郵：不加入對象，保留待決資料', NA6.run && NA6.run.state === 'done' && !actorQ(NA6.P) && !!findRow(NA6.P, row => row.kind === 'misc' && row.to?.reason === 'badShape' && row.to?.text === '吳小姐'), NA6.P?.questions.map(q => q.row));
  const legacyN7 = await legacyEvent('n7', 'event-actor-contact', 'event-actor-contact', '11 月 16 日 乙餐廳的吳小姐 來電。', '2026-11-16');
  ok('原有要求 N7：含電郵的對象退回修正後出題', legacyN7.run?.state === 'done' && /不可含電郵或長串數字/.test(legacyN7.log) && !!legacyN7.pack?.questions.some(q => q.options?.some(o => o.apply?.op === 'addActor')), legacyN7.run);
  ok('N7 修正後的確認題及名單內沒有電郵', !/@/.test(JSON.stringify(NA6.P)) && !JSON.stringify(actorsNow()).includes('@'));
  // 名稱不在原話 → 退回，修正後仍不在 → 只丟棄該項，整件事不失敗
  const NA7 = await runActor('11 月 17 日 只是例行問候。', ['event:event-actor-ghost', 'event-repair:event-actor-ghost']);
  ok('N8 名稱沒有逐字出現在原話：不加入對象，保留待決資料', NA7.run && NA7.run.state === 'done' && !actorQ(NA7.P) && !!findRow(NA7.P, row => row.kind === 'misc' && row.to?.text === '周先生') && !actorsNow().some(a => a.name === '周先生'), NA7.P?.questions.map(q => q.row));
  const legacyN8 = await legacyEvent('n8', 'event-actor-ghost', 'event-actor-ghost', '11 月 17 日 只是例行問候。', '2026-11-17');
  ok('原有要求 N8：名稱未逐字出現時退回一次，仍不合格才丟棄', legacyN8.run?.state === 'done' && !legacyN8.pack?.questions.some(q => q.options?.some(o => o.apply?.op === 'addActor')) && /沒有逐字出現在創辦人原話/.test(legacyN8.log) && /修正後仍不合格，已丟棄/.test(legacyN8.log), legacyN8.run);
  ok('N9 AI 說明檔寫明新對象項目、逐字出現、不寫聯絡方式', (() => { const t = fs.readFileSync(path.join(PROTO, 'ai-event.md'), 'utf8'); return /"kind": "newActor"/.test(t) && /逐字/.test(t) && /唔好寫電話、電郵/.test(t); })());

  // 使用本測試獨立的假設夾具核對確認單慶祝批次；完成後還原原有假設。
  const celebrationFile = path.join(DATA, 'ledger', 'state.json'), savedCelebrationState = state();
  const originalAssumptions = savedCelebrationState.company.assumptions, originalCelebrations = savedCelebrationState.celebrations;
  const synthetic = originalAssumptions.slice(0, 2).map(a => ({ ...a, grade: 'guess', status: 'open', history: [], basisDate: '2026-10-20', basisAssumed: false }));
  savedCelebrationState.company.assumptions = originalAssumptions.map(a => synthetic.find(x => x.id === a.id) || a); savedCelebrationState.celebrations = { entries: [], kinds: {} };
  fs.writeFileSync(celebrationFile, JSON.stringify(savedCelebrationState, null, 2));
  try {
    const celebrationReplay = path.join(DATA, 'replay-event.json');
    const confirmUpgrades = async (ids, grades, date) => {
      fs.writeFileSync(celebrationReplay, JSON.stringify({ summary: '測試假設升級。', grade: 'did', read: { summary: '已讀原話。', highlights: [] }, contrasts: [], items: ids.map((id, i) => ({ kind: 'assumption', id, grade: grades[i], why: '已發生的行動。' })) }));
      seen = await seenIds(); let submission, run;
      try { submission = await post('/api/intake', { kind: 'note', type: 'event', text: '測試假設已有實際行動。', date }); run = await newRun(seen, x => x.kind === 'note' && x.noteType === 'event'); } finally { fs.rmSync(celebrationReplay, { force: true }); }
      const inp = state().inputs.find(i => i.id === 'in-' + submission.j.id), sheet = inp?.packId && pack(inp.packId);
      seen = await seenIds(); const response = sheet && await answer(sheet); const appliedRun = response?.code === 200 && await newRun(seen, x => x.kind === 'ask' && x.ref === sheet.id);
      return { run, sheet, response, appliedRun, input: state().inputs.find(i => i.id === inp?.id) };
    };
    const high = await confirmUpgrades([synthetic[0].id, synthetic[1].id], ['did', 'paid'], '2026-12-02');
    const highState = state(), highEntry = highState.celebrations?.entries.at(-1);
    ok('兩項假設升級只記一筆最高級慶祝', high.sheet?.questions.filter(q => q.row?.kind === 'assumption').length === 2 && high.appliedRun?.state === 'done' && highState.celebrations.entries.length === 1 && highEntry?.level === 'top' && highEntry.kind === 'first-paid', highEntry);
    ok('雙假設確認後輸入已處理且各行已套用', high.input?.status === 'processed' && high.sheet?.questions.length === 2 && high.sheet.questions.every(q => q.row?.kind === 'assumption' && high.input.sheetApplied?.[high.sheet.id]?.includes(q.id)) && synthetic.every(a => highState.company.assumptions.find(x => x.id === a.id)?.grade !== 'guess'), high.input?.sheetApplied);
    const claimed = await post('/api/celebrations/seen', { id: highEntry?.id });
    // 為獨立同級案例重置同兩項假設，保留剛才領取的慶祝紀錄。
    const tieFixture = state(); tieFixture.company.assumptions = tieFixture.company.assumptions.map(a => synthetic.find(x => x.id === a.id) || a); fs.writeFileSync(celebrationFile, JSON.stringify(tieFixture, null, 2));
    const tie = await confirmUpgrades([synthetic[0].id, synthetic[1].id], ['did', 'did'], '2026-12-03');
    const tieState = state(), tieEntry = tieState.celebrations?.entries.at(-1);
    ok('兩項同級升級只記一筆慶祝，另一項列為並列', tie.appliedRun?.state === 'done' && tieState.celebrations.entries.length === 2 && tieEntry?.level === 2 && tieEntry.also?.length === 1 && [synthetic[0].text, synthetic[1].text].includes(tieEntry.also[0]), tieEntry);
    ok('領取後確認另一張單，不重複出相同首次慶祝', claimed.j?.claimed === true && !!highEntry && tieState.celebrations.entries.filter(e => e.kind === highEntry.kind).length === 1 && !(await get('/api/status')).celebrations.some(e => e.id === highEntry.id), tieState.celebrations.entries);
  } finally {
    const restored = state(); restored.company.assumptions = originalAssumptions;
    if (originalCelebrations) restored.celebrations = originalCelebrations; else delete restored.celebrations;
    fs.writeFileSync(celebrationFile, JSON.stringify(restored, null, 2));
  }

  /* ---- TB1–TB10、TB13：常用名稱表事件鏈（全部使用假 AI） ---- */
  const termQ = P => P && P.questions.find(q => q.row?.kind === 'newTerm' && q.row.op === 'add');
  let termDay = 0;
  const runTerm = async (text, modes) => {
    mode(modes.join(String.fromCharCode(10))); seen = await seenIds();
    // 0.44.0 按日期逐項判斷：同日多件事會令同一項沒有建議；每次遞增一日（由 11 月 18 日起），先後清楚
    const date = new Date(Date.UTC(2026, 10, 18 + termDay++)).toISOString().slice(0, 10);
    const sub = await post('/api/intake', { kind: 'note', type: 'event', text, date });
    const run = await newRun(seen, x => x.kind === 'note' && x.noteType === 'event');
    const inp = state().inputs.find(i => i.id === 'in-' + sub.j.id);
    return { sub, run, inp, P: inp && inp.packId ? pack(inp.packId) : null };
  };
  const TB1 = await runTerm('11 月 18 日新產品正式定名為晨霧冷萃禮盒。', ['event:event-term']);
  const tb1q = termQ(TB1.P);
  ok('TB1 主鏈：新名稱出確認題，加入後寫入常用名稱表', TB1.run && TB1.run.state === 'done' && tb1q?.row.to.name === '晨霧冷萃禮盒' && tb1q.row.to.kind === 'product', tb1q);
  seen = await seenIds(); if (TB1.P) await answer(TB1.P); if (TB1.P) await newRun(seen, x => x.kind === 'ask' && x.ref === TB1.P.id);
  ok('TB1 加入後：名稱、類別及事件來源都在帳本，且只寫一次', (() => { const ts = (state().company.terms || []).filter(t => t.name === '晨霧冷萃禮盒'); return ts.length === 1 && ts[0].kind === 'product' && ts[0].addedFrom === 'event'; })(), state().company.terms);
  const TB2 = await runTerm('11 月 18 日只作例行記錄。', ['event:event-term-only-ghost']);
  const tb2Ledger = TB2.run && JSON.parse(fs.readFileSync(path.join(DATA, 'sandbox', TB2.run.id, 'ledger.json'), 'utf8'));
  ok('TB2 原話沒有名稱：不出新名稱行，保留待決資料', TB2.run && TB2.run.state === 'done' && !termQ(TB2.P) && JSON.parse(fs.readFileSync(path.join(DATA, 'sandbox', TB2.run.id, 'job.json'), 'utf8')).type === 'event' && !!findRow(TB2.P, row => row.kind === 'misc'), TB2.run);
  ok('TB13 事件工作資料夾 ledger.json 的 terms 只含名稱、別名及類別', tb2Ledger && Array.isArray(tb2Ledger.terms) && tb2Ledger.terms.some(t => t.name === '晨霧冷萃禮盒') && tb2Ledger.terms.every(t => Object.keys(t).sort().join(',') === 'aliases,kind,name'), tb2Ledger && tb2Ledger.terms);
  const TB3 = await runTerm('11 月 18 日討論產品計劃。', ['event:event-term-phrase']);
  ok('TB3 普通片語不出新名稱題', TB3.run && TB3.run.state === 'done' && !termQ(TB3.P), TB3.P);
  const TB4 = await runTerm('11 月 18 日晨霧冷萃將作為禮盒短稱使用。', ['event:event-term-similar']);
  const tb4q = termQ(TB4.P);
  ok('TB4 疑似另一個寫法：確認相似標記及候選名稱編號', tb4q?.sameThing === true && tb4q.row.candidate === (state().company.terms || []).find(t => t.name === '晨霧冷萃禮盒')?.id, tb4q);
  seen = await seenIds(); if (TB4.P && tb4q?.sameThing && tb4q.row.candidate) { await answer(TB4.P, q => q.id === tb4q.id ? { choice: 'retarget', target: tb4q.row.candidate } : q.value); await newRun(seen, x => x.kind === 'ask' && x.ref === TB4.P.id); }
  ok('TB4 選別名後不新增名稱，正式名稱保留而別名已寫入', (() => { const t = (state().company.terms || []).find(x => x.name === '晨霧冷萃禮盒'); return t && t.aliases.includes('晨霧冷萃') && state().company.terms.filter(x => x.name === '晨霧冷萃').length === 0; })(), state().company.terms);
  const TB6 = await runTerm('11 月 18 日晨霧91234567禮盒正在測試。', ['event:event-term-contact']);
  ok('TB6 含八位數字的名稱靜默丟棄', TB6.run && TB6.run.state === 'done' && !termQ(TB6.P) && !(state().company.terms || []).some(t => /91234567/.test(t.name)), TB6.P);
  const decline = async () => {
    const r = await runTerm('11 月 18 日微光試飲禮盒開始測試。', ['event:event-term-decline']), q = termQ(r.P);
    seen = await seenIds(); if (r.P && q) await answer(r.P, x => x.id === q.id ? N.ui.newTermNo : x.value); if (r.P) await newRun(seen, x => x.kind === 'ask' && x.ref === r.P.id);
    return { r, q };
  };
  const d1 = await decline(), d2 = await decline(), d3 = await runTerm('11 月 18 日微光試飲禮盒再次測試。', ['event:event-term-decline']);
  ok('TB7 兩次不加入後不再建議同名名稱', d1.q && d2.q && !termQ(d3.P) && (((state().termSync || {}).declined || {})['微光試飲禮盒'] === 2), (state().termSync || {}).declined);
  const tb8Before = { company: { terms: [{ id: 'tn-delete', name: '已刪禮盒', kind: 'product', aliases: ['舊禮盒'] }], actors: [] }, termSync: { declined: {} } };
  const tb8Deleted = termsOps.applyTermOp(tb8Before, 'termRemove', { id: 'tn-delete' });
  const tb8Again = termsOps.checkNewTermItem({ kind: 'newTerm', name: '已刪禮盒', termKind: 'product', why: '測試重新建議的名稱。' }, { texts: ['已刪禮盒'], terms: tb8Deleted.state.company.terms, actors: [], declined: tb8Deleted.state.termSync.declined });
  ok('TB8 刪除名稱後：名稱表移除，名稱及別名均記為不再建議', tb8Deleted.ok && !tb8Deleted.state.company.terms.length && tb8Deleted.state.termSync.declined['已刪禮盒'] === 2 && tb8Deleted.state.termSync.declined['舊禮盒'] === 2 && tb8Again.status === 'drop', tb8Deleted);
  const termsBeforeSync = JSON.stringify(state().company.terms || []);
  seen = await seenIds(); await proofread([]); const TB9 = await newRun(seen, x => x.kind === 'proofread');
  ok('TB9 再次確認公司概覽後，已確認名稱表仍保留', TB9 && TB9.state === 'done' && JSON.stringify(state().company.terms || []) === termsBeforeSync, { run: TB9, terms: state().company.terms });
  const TB10 = await runTerm('11 月 18 日午後冰滴禮盒需要跟進報價，兩星期內回覆乙餐廳報價，三星期內寄出樣本，並約定試用日期。', ['event:event-term-order']);
  ok('TB10 新名稱及其他三行均在同一張單而不遺失', TB10.P?.type === 'changeList' && !!termQ(TB10.P) && !TB10.inp?.pendingEventItems?.length, { first: TB10.P && TB10.P.questions.map(q => q.ask), pending: TB10.inp && TB10.inp.pendingEventItems });
  ok('TB10 確認單列齊四行', TB10.P && TB10.P.questions.length === 4, TB10.P && TB10.P.questions.map(q => q.ask));
  seen = await seenIds(); if (TB10.P) await answer(TB10.P); if (TB10.P) await newRun(seen, x => x.kind === 'ask' && x.ref === TB10.P.id);
  const tb10Next = state().inputs.find(i => i.id === TB10.inp.id), tb10NextPack = tb10Next && tb10Next.packId ? pack(tb10Next.packId) : null, tb10NextQuestion = termQ(tb10NextPack);
  ok('TB10 答完確認單後沒有後續包，新名稱行保留', tb10Next?.status === 'processed' && tb10Next.packId === TB10.P.id && tb10NextQuestion?.row.to.name === '午後冰滴禮盒', tb10NextPack);
  // 同一張確認單已作答，不重送後續包。
  ok('TB10 確認單答加入後，名稱已寫入常用名稱表', (state().company.terms || []).some(term => term.name === '午後冰滴禮盒' && term.kind === 'product'), state().company.terms);
  const addConflictTarget = (id, name) => { const next = state(); next.company.terms = [...(next.company.terms || []), { id, name, kind: 'product', aliases: [], addedAt: '2026-11-18', addedFrom: 'event' }]; fs.writeFileSync(path.join(DATA, 'ledger', 'state.json'), JSON.stringify(next, null, 2)); };
  addConflictTarget('tn-conflict-target', '暮色熱泡禮盒');
  const TB19a = await runTerm('11 月 18 日暮色熱泡將作為禮盒短稱使用。', ['event:event-term-conflict']), tb19aQuestion = termQ(TB19a.P);
  const staleName = state(); staleName.company.terms.push({ id: 'tn-conflict-standalone', name: '暮色熱泡', kind: 'product', aliases: [], addedAt: '2026-11-18', addedFrom: 'event' }); fs.writeFileSync(path.join(DATA, 'ledger', 'state.json'), JSON.stringify(staleName, null, 2));
  seen = await seenIds(); let TB19aApply = null; if (TB19a.P && tb19aQuestion?.sameThing && tb19aQuestion.row.candidate) { await answer(TB19a.P, q => q.id === tb19aQuestion.id ? { choice: 'retarget', target: tb19aQuestion.row.candidate } : q.value); TB19aApply = await newRun(seen, x => x.kind === 'ask' && x.ref === TB19a.P.id); }
  addConflictTarget('tn-conflict-gone-target', '晚霧熱泡禮盒');
  const TB19b = await runTerm('11 月 18 日晚霧熱泡將作為禮盒短稱使用。', ['event:event-term-conflict-gone']), tb19bQuestion = termQ(TB19b.P);
  const missingTarget = state(); missingTarget.company.terms = (missingTarget.company.terms || []).filter(term => term.id !== 'tn-conflict-gone-target'); fs.writeFileSync(path.join(DATA, 'ledger', 'state.json'), JSON.stringify(missingTarget, null, 2));
  seen = await seenIds(); let TB19bApply = null; if (TB19b.P && tb19bQuestion?.sameThing && tb19bQuestion.row.candidate) { await answer(TB19b.P, q => q.id === tb19bQuestion.id ? { choice: 'retarget', target: tb19bQuestion.row.candidate } : q.value); TB19bApply = await newRun(seen, x => x.kind === 'ask' && x.ref === TB19b.P.id); }
  ok('TB19 別名套用時重查：名稱其間已入表 → 不寫入並回報 termNotApplied；別名目標已刪除 → 判無效、請創辦人重新揀（主線 2026-11-14 裁決）', tb19aQuestion && tb19bQuestion && !((state().company.terms || []).find(term => term.id === 'tn-conflict-target') || {}).aliases.includes('暮色熱泡') && !(state().company.terms || []).some(term => term.name === '晚霧熱泡') && TB19aApply && TB19bApply && state().inputs.find(i => i.id === TB19a.inp.id)?.effects.some(e => e.change === N.t('termNotApplied', { n: '暮色熱泡' })) && (() => { try { const r = JSON.parse(fs.readFileSync(path.join(DATA, 'ledger', 'answers', TB19b.P.id + '.json'), 'utf8')).sheetResult || {}; return (r.invalid || []).some(x => x.rowId === tb19bQuestion.id); } catch { return false; } })(), { first: TB19aApply && TB19aApply.result, second: TB19bApply && TB19bApply.result, terms: state().company.terms });
  mode('event:event-ok');
  // 完成事件鏈後才測沒有日期，避免額外輸入影響前面的工作次序。
  fs.writeFileSync(path.join(DATA, 'ledger', '.lock'), String(process.pid), { flag: 'wx' });
  const undated = await post('/api/intake', { kind: 'note', type: 'event', text: '與 陳先生 會面', date: '' });
  const undatedPath = path.join(DATA, 'founder', 'inbox', (undated.j?.id || '') + '-note-event.md');
  ok('真實事件：未揀日期照收並標記假定日期', undated.code === 202 && fs.existsSync(undatedPath) && /"dateAssumed":true/.test(fs.readFileSync(undatedPath, 'utf8')), undated);
} catch (e) {
  ok('測試程式出錯', false, String(e && e.stack || e));
} finally {
  srv.kill();
  const pass = results.filter(r => r.pass).length;
  for (const r of results) console.log((r.pass ? 'PASS ' : 'FAIL ') + r.name + (r.pass ? '' : '\n      ' + String(JSON.stringify(r.info)).slice(0, 900)));
  console.log(`\n${pass}/${results.length} passed`);
  fs.writeFileSync(path.join(OUT, 'server.log'), log);
  process.exit(pass === results.length ? 0 : 1);
}
