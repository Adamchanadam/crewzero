import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { oldInstall } from '../fixtures/old-install.mjs';
import { assertTestOut } from '../lib/out-guard.mjs';
import { pinInterviewDay } from '../lib/interview-pin.mjs';
import { certifyDirect, usePass, forgetPass } from '../lib/testkit.mjs';

const NAMES = (await import(pathToFileURL(path.resolve(process.argv[2], 'ask-lib.mjs')).href)).NAMES;
const [protoArg, outArg, port, fake] = process.argv.slice(2);
assert.ok(protoArg && outArg && port && fake, 'expected {proto} {out} {port} {fake}');
const proto = path.resolve(protoArg), out = path.resolve(outArg);
const base = `http://127.0.0.1:${port}`;
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const write = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const results = [];
const check = async (name, fn) => {
  try { const info = await fn(); results.push({ name, pass: true, info }); }
  catch (error) { results.push({ name, pass: false, error: String(error.message).replace(/\s*\r?\n\s*/g, ' ') }); }
};
const until = async (fn, timeout = 45000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) { const value = await fn(); if (value) return value; await sleep(250); }
  throw new Error('timeout');
};
const request = async (route, body) => {
  const r = await fetch(base + route, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify(body) });
  return { code: r.status, json: await r.json() };
};
assertTestOut(out);
fs.mkdirSync(out, { recursive: true });
let serial = 0;
async function world(enabled) {
  const data = path.join(out, 'world-' + (++serial), 'data');
  fs.mkdirSync(data, { recursive: true });
  oldInstall(data, proto);
  const childEnv = { ...process.env, SOS_DATA: data, SOS_ADAPTER: fake, SOS_SHEETS: enabled ? '1' : '0', SOS_NO_OPEN: '1', CZ_NO_WELCOME: '1', SOS_CODEX_AUTH: path.join(out, 'no-real-codex-auth.json') };
  await certifyDirect(data, proto, fake);
  const seed = spawnSync(process.execPath, [path.join(proto, 'run.mjs'), '--type', 'rhythm', '--trigger', 'manual'], { cwd: proto, env: childEnv, encoding: 'utf8', timeout: 120000, windowsHide: true });
  if (seed.error || seed.status !== 0) throw new Error('seed failed: ' + (seed.error?.message || seed.status));
  const stateFile = path.join(data, 'ledger', 'state.json');
  const state = () => read(stateFile);
  const s = state();
  pinInterviewDay(s, data);
  s.peopleSync = { ...(s.peopleSync || {}), for: 'test' };
  s.rolesSync = { for: 'test' };
  write(stateFile, s);
  const ports = spawnSync('netstat', ['-ano', '-p', 'tcp'], { encoding: 'utf8', windowsHide: true });
  assert.equal(ports.status, 0); assert.ok(!ports.stdout.split(/\r?\n/).some(line => new RegExp(':' + port + '\\s').test(line) && /LISTENING/i.test(line)), 'port already listening');
  const server = spawn(process.execPath, [path.join(proto, 'server.mjs'), '--port', String(port)], { cwd: proto, env: childEnv, stdio: 'ignore', windowsHide: true });
  let spawnError; server.on('error', e => { spawnError = e; });
  try {
    await until(async () => { if (spawnError) throw spawnError; if (server.exitCode !== null) throw new Error('server exited: ' + server.exitCode); try { return (await fetch(base + '/api/health')).ok; } catch { return false; } }, 20000);
    await usePass(base);
  } catch (error) { server.kill(); throw error; }
  return { data, state, save: value => write(stateFile, value), server };
}
async function stop(w) {
  if (!w) return;
  forgetPass(base);
  if (w.server.exitCode === null) {
    const ended = new Promise(resolve => w.server.once('exit', resolve));
    w.server.kill();
    await Promise.race([ended, sleep(5000)]);
    if (w.server.exitCode === null && w.server.signalCode === null) throw new Error('server did not exit');
  }
}
const event = items => ({ summary: '測試事件記錄。', grade: 'said', read: { summary: '已閱讀事件資料。', highlights: [] }, contrasts: [], items });
async function intake(w, items, extra = {}) {
  write(path.join(w.data, 'replay-event.json'), event(items));
  const seen = new Set((await request('/api/status')).json.runs.map(r => r.id));
  const sent = await request('/api/intake', { kind: 'note', type: 'event', text: '測試事件：陳經理與陳經理乙已會面並安排跟進。', date: '2026-11-13', ...extra });
  assert.equal(sent.code, 202, JSON.stringify(sent.json));
  const run = await until(async () => (await request('/api/status')).json.runs.find(r => !seen.has(r.id) && r.kind === 'note' && (r.state === 'done' || r.state === 'failed')));
  assert.equal(run.state, 'done', JSON.stringify(run.error));
  const old = extra.supplementOf && read(path.join(w.data, 'asks', extra.supplementOf + '.json'));
  const input = w.state().inputs.find(i => i.id === (old ? old.sheet.inputId : 'in-' + sent.json.id));
  assert.ok(input, 'input missing');
  const pack = input.packId ? read(path.join(w.data, 'asks', input.packId + '.json')) : null;
  return { sent, run, input, pack };
}
async function answer(w, pack, choices = {}, afterSubmit = () => {}) {
  const view = await request('/api/ask?id=' + encodeURIComponent(pack.id));
  assert.equal(view.code, 200);
  const answers = pack.questions.map(q => ({ id: q.id, value: q.value, ...(pack.type === 'changeList' && q.kind !== 'money' ? { choice: 'accept' } : {}), ...(choices[q.id] || {}) }));
  const machine = { format: 'startup-os.ask-reply/0.1', pack: pack.id, confirmedAt: new Date().toISOString(), batch: answers.map(a => a.id), answers, ...(pack.type === 'changeList' ? { sheet: { basisDate: '2026-11-13', basisAssumed: false } } : {}) };
  const text = ['kind: ask-answer', 'ref: ' + pack.id, 'option: confirm', 'rev: 1', 'hash: ' + view.json.hash, 'batch: false', 'shownAt: ' + new Date().toISOString(), '', '```json', JSON.stringify(machine), '```', ''].join('\n');
  const seen = new Set((await request('/api/status')).json.runs.map(r => r.id));
  const sent = await request('/api/submit', { kind: 'ask-answer', ref: pack.id, text });
  assert.equal(sent.code, 200, JSON.stringify(sent.json));
  let submitError;
  try { await afterSubmit(sent); } catch (error) { submitError = error; }
  const run = await until(async () => (await request('/api/status')).json.runs.find(r => !seen.has(r.id) && r.kind === 'ask' && r.ref === pack.id && (r.state === 'done' || r.state === 'failed')));
  assert.equal(run.state, 'done', JSON.stringify(run.error));
  if (submitError) throw submitError;
  return { run, sent, text, store: read(path.join(w.data, 'ledger', 'answers', pack.id + '.json')) };
}
const assumption = w => { const a = w.state().company.assumptions.find(x => x.pageRef === 'a1'); assert.ok(a?.id?.startsWith('as-')); return a.id; };

const next = { kind: 'nextAction', target: 'next-action', text: '向對方提交新方案', why: '需要跟進。' };
const rowFor = (pack, id) => pack?.questions.find(q => q.row?.kind === 'assumption' && q.row.target === id);
function seed(w) {
  const s = w.state(), id = assumption(w), a = s.company.assumptions.find(x => x.id === id);
  s.company.actors = [{ id: 'pc-x', name: '陳經理', kind: 'customer' }, { id: 'pc-y', name: '陳經理乙', kind: 'customer' }];
  Object.assign(a, { grade: 'did', status: 'supported', sourceId: 'old-source', changedAt: '2026-11-10', changedAtAssumed: false,
    history: [{ field: 'grade', from: 'guess', to: 'did', grade: 'did', actorId: 'pc-x', basisDate: '2026-11-10', basisAssumed: false, source: { kind: 'input', id: 'old-source' } }] });
  w.save(s); return id;
}
let w;
try {
  w = await world(true);
  const id = seed(w);
  let made;
  await check('反面紀錄與旁欄', async () => {
    const before = structuredClone(w.state().company.assumptions.find(a => a.id === id));
    made = await intake(w, [{ kind: 'assumption', target: id, grade: 'said', actors: ['pc-y'], why: '對方表示。' }, next]);
    const q = rowFor(made.pack, id); assert.equal(q?.row.op, 'timeline'); assert.equal(q.row.against, true); assert.ok(!q.conflict);
    await answer(w, made.pack);
    const a = w.state().company.assumptions.find(x => x.id === id), h = a.history.at(-1);
    assert.equal(a.grade, 'did'); for (const k of ['sourceId','changedAt','changedAtAssumed','status']) assert.equal(a[k], before[k]);
    const grades = x => (x.history || []).filter(e => e && e.field === 'grade'); /* 概覽同步另寫非級別歷史，只數級別紀錄 */ const g = grades(a).at(-1); assert.equal(grades(a).length, grades(before).length + 1); assert.equal(g.against, true); assert.equal(g.actorId, 'pc-y');
    const input = w.state().inputs.find(x => x.id === made.input.id);
    assert.equal(input.effects.find(e => e.rowId === q.id).change, NAMES.ui.fbRecorded);
  });
  await check('頁面資料假設行的逐對象說法', async () => {
    const view = (await request('/api/ask?id=' + encodeURIComponent(made.pack.id))).json;
    const q = rowFor(view.pack, id), voices = view.refs.items[q?.row.target]?.voices; assert.ok(Array.isArray(voices));
    assert.deepEqual(voices.filter(v => ['pc-x','pc-y'].includes(v.actorId)).map(v => [v.actorId,v.grade]).sort(), [['pc-x','did'],['pc-y','said']]);
  });
  await check('事件工作資料夾逐對象說法', async () => {
    const ledger = read(path.join(w.data, 'sandbox', made.run.id, 'ledger.json'));
    assert.ok(Array.isArray(ledger.items.find(x => x.id === id)?.byActor));
  });
  await check('原提供者降級', async () => {
    const m = await intake(w, [{ kind: 'assumption', target: id, grade: 'said', actors: ['pc-x'], why: '本人撤回。' }], { text: '陳經理撤回之前的安排。' });
    const q = rowFor(m.pack,id); assert.ok(q && q.row.op !== 'timeline'); await answer(w,m.pack);
    assert.equal(w.state().company.assumptions.find(a => a.id === id).grade,'said');
  });
  await check('新對象較低說法使用正式編號', async () => {
    seed(w);
    const m = await intake(w, [{kind:'newActor',target:'new',name:'黃小姐',actorKind:'customer',why:'新客戶。'}, {kind:'assumption',target:id,grade:'said',actors:['row:r1'],why:'對方表示。'}], {text:'黃小姐表示有興趣。'});
    const q = rowFor(m.pack,id); assert.equal(q?.row.op,'timeline'); assert.equal(q.row.against,true);
    await answer(w,m.pack);
    const s=w.state(), actor=s.company.actors.find(a=>a.name==='黃小姐'), h=s.company.assumptions.find(a=>a.id===id).history.at(-1);
    assert.ok(actor); assert.equal(h.actorId,actor.id); assert.equal(h.against,true); assert.equal(s.company.assumptions.find(a=>a.id===id).grade,'did');
  });
  await check('同級新對象補上來源而不改現值旁欄', async () => {
    seed(w);
    const before = structuredClone(w.state().company.assumptions.find(a => a.id === id));
    const m = await intake(w, [{ kind: 'assumption', target: id, grade: 'did', actors: ['pc-y'], why: '同級證據。' }, next], { text: '陳經理乙也實際行動。' });
    const q = rowFor(m.pack, id); assert.equal(q.row.op, 'reinforce'); await answer(w, m.pack);
    const a = w.state().company.assumptions.find(x => x.id === id);
    for (const k of ['grade', 'sourceId', 'changedAt', 'changedAtAssumed', 'status']) assert.equal(a[k], before[k]);
    assert.ok(a.history.some(h => h.field === 'grade' && h.actorId === 'pc-y' && h.grade === 'did'));
    const view = (await request('/api/ask?id=' + encodeURIComponent(m.pack.id))).json;
    assert.ok(view.refs.items[id].voices.some(v => v.actorId === 'pc-y' && v.grade === 'did'));
    assert.ok(!w.state().inputs.find(x => x.id === m.input.id).effects.some(e => /由「(.+)」改為「\1」/.test(e.change || '')));
  });
  await check('較舊同值時間線只記對象說法且旁欄不變', async () => {
    seed(w); const s = w.state(), a = s.company.assumptions.find(x => x.id === id);
    Object.assign(a, { grade: 'said', status: 'weakened', sourceId: 'newer', changedAt: '2026-11-13', changedAtAssumed: false, history: [{ field: 'grade', grade: 'said', to: 'said', actorId: 'pc-y', basisDate: '2026-11-13', basisAssumed: false, source: { kind: 'input', id: 'newer' } }] }); w.save(s);
    const before = structuredClone(a); s.tasks.push({ id: 'td-ticket58', title: '回覆客戶甲報價', owner: 'founder', status: 'planned', dueAt: '2026-11-28', basisDate: '2026-11-13' }); w.save(s);
    const m = await intake(w, [{ kind: 'assumption', target: id, grade: 'said', actors: ['pc-x'], why: '對方曾表示。' }, { kind: 'followUp', target: 'new', action: '回覆客戶甲報價', date: '2026-11-28', why: '需要跟進。' }], { date: '2026-11-10', text: '補交舊日會面紀錄。' });
    if (m.input.status !== 'processed') await answer(w, m.pack);
    const after = w.state().company.assumptions.find(x => x.id === id);
    for (const k of ['grade', 'status', 'sourceId', 'changedAt', 'changedAtAssumed']) assert.equal(after[k], before[k]);
    assert.ok(after.history.some(h => h.actorId === 'pc-x' && h.voice && h.grade === 'said'));
    assert.ok(!w.state().inputs.find(x => x.id === m.input.id).effects.some(e => /由「(.+)」改為「\1」/.test(e.change || '')));
  });
  await check('同一對象較舊說法不取代較新的拒絕', async () => {
    seed(w); const s = w.state(), a = s.company.assumptions.find(x => x.id === id);
    Object.assign(a, { grade: 'said', history: [{ field: 'grade', grade: 'guess', to: 'guess', actorId: 'pc-x', against: true, basisDate: '2026-11-13', basisAssumed: false, source: { kind: 'input', id: 'refusal' } }] }); w.save(s);
    const m = await intake(w, [{ kind: 'assumption', target: id, grade: 'said', actors: ['pc-x'], why: '對方曾表示。' }], { date: '2026-11-10', text: '補交較舊會面紀錄。' });
    if (m.input.status !== 'processed') await answer(w, m.pack);
    const a2 = w.state().company.assumptions.find(x => x.id === id), h = a2.history.filter(x => x.actorId === 'pc-x' && x.field === 'grade');
    assert.ok(h.some(x => x.voice && x.stale && x.basisDate === '2026-11-10'));
    assert.equal(h.filter(x => !x.stale).at(-1).against, true);
  });
  await check('未答降級單不吞掉另一對象的反面紀錄', async () => {
    seed(w);
    const first = await intake(w, [{ kind: 'assumption', target: id, grade: 'said', actors: ['pc-x'], why: '本人撤回。' }], { text: '陳經理撤回其原來說法。' });
    const second = await intake(w, [{ kind: 'assumption', target: id, grade: 'guess', actors: ['pc-y'], why: '對方表示。' }], { text: '陳經理乙表達不同意見。' });
    assert.equal(rowFor(second.pack, id).row.op, 'timeline');
    assert.equal(rowFor(second.pack, id).row.against, true);
    await until(() => w.state().company.assumptions.find(a => a.id === id).history.some(h => h.actorId === 'pc-y' && h.against));
    assert.ok(!read(path.join(w.data, 'asks', first.pack.id + '.json')).questions.find(q => q.id === rowFor(first.pack, id).id).closed);
  });
  await check('會後紀錄工作資料夾逐對象說法', async () => {
    const seen = new Set((await request('/api/status')).json.runs.map(r=>r.id));
    const sent=await request('/api/intake',{kind:'note',type:'debrief',text:'對方表示有興趣。',commitment:'no'}); assert.equal(sent.code,202);
    const run=await until(async()=> (await request('/api/status')).json.runs.find(r=>!seen.has(r.id)&&r.kind==='note'&&r.noteType==='debrief'&&['done','failed'].includes(r.state)));
    assert.equal(run.state,'done'); const ledger=read(path.join(w.data,'sandbox',run.id,'ledger.json'));
    assert.ok(Array.isArray(ledger.items.find(x=>x.id===id)?.byActor));
  });
  await stop(w); w = await world(true);
  { const id = seed(w);
  for (const order of [['x','y'],['y','x']]) await check('同單撤回與補強次序 '+order.join(''), async () => {
    seed(w);
    const its={x:{kind:'assumption',target:id,grade:'said',actors:['pc-x'],why:'本人撤回。'},y:{kind:'assumption',target:id,grade:'did',actors:['pc-y'],why:'對方已試用。'}};
    const m=await intake(w,order.map(k=>its[k]),{text:'測試同單次序 '+order.join('')}); await answer(w,m.pack);
    const a=w.state().company.assumptions.find(v=>v.id===id);
    assert.equal(a.grade,'said'); assert.equal(a.status,'weakened'); assert.ok(a.history.some(h=>h.actorId==='pc-y' && h.voice===true && h.grade==='did'));
    const view=(await request('/api/ask?id='+encodeURIComponent(m.pack.id))).json; assert.ok(view.refs.items[id].voices.some(v=>v.actorId==='pc-y' && v.grade==='did'));
  });
  await check('跨單不同對象撤回不被吞掉', async () => {
    seed(w);
    const first=await intake(w,[{kind:'assumption',target:id,grade:'did',actors:['pc-y'],why:'對方已試用。'}, {kind:'followUp',target:'new',action:'安排第二次試用',date:'2026-12-20',why:'需要跟進。'}],{text:'第一張單記下乙的說法。'});
    const second=await intake(w,[{kind:'assumption',target:id,grade:'said',actors:['pc-x'],why:'本人撤回。'}],{text:'第二張單記下甲的撤回。'});
    assert.notEqual(rowFor(second.pack,id).row.op,'elsewhere'); if (!second.input.autoConfirmPackId) await answer(w,second.pack); await answer(w,first.pack);
    const a=w.state().company.assumptions.find(v=>v.id===id); assert.ok(a.history.some(h=>h.actorId==='pc-x' && h.to==='said'));
  });
  }

  // 工作票 81：每個場景使用獨立資料，避免未答確認單互相干擾。
  async function fresh81() {
    await stop(w); w = await world(true);
    const id = seed(w), s = w.state(), a = s.company.assumptions.find(x => x.id === id);
    Object.assign(a, { grade: 'guess', status: 'open', sourceId: 'old-source', changedAt: '2026-11-10', changedAtAssumed: false, history: [] });
    w.save(s); return id;
  }
  const gradeHistory81 = (a, actor) => a.history.filter(h => h.field === 'grade' && h.actorId === actor);
  for (const order of [['x', 'y'], ['y', 'x']]) await check('81 同單原始重放 ' + order.join(''), async () => {
    const id = await fresh81(), before = structuredClone(w.state().company.assumptions.find(a => a.id === id));
    const items = { x: { kind: 'assumption', target: id, grade: 'paid', actors: ['pc-x'], why: '已付款。' }, y: { kind: 'assumption', target: id, grade: 'said', actors: ['pc-y'], why: '暫時不購買。' } };
    const m = await intake(w, order.map(k => items[k]));
    const q = m.pack.questions.find(q => q.row?.kind === 'assumption' && q.row.target === id && q.row.actorIds?.includes('pc-y'));
    assert.ok(q, '缺少乙的確認行'); await answer(w, m.pack);
    const a = w.state().company.assumptions.find(a => a.id === id), history = gradeHistory81(a, 'pc-y');
    const effect = w.state().inputs.find(i => i.id === m.input.id).effects.find(e => e.rowId === q.id)?.change;
    console.log('81 重放證據 ' + order.join('') + ' ' + JSON.stringify({ before: { grade: before.grade, status: before.status }, after: { grade: a.grade, status: a.status, sourceId: a.sourceId, changedAt: a.changedAt }, inputId: m.input.id, history, effect }));
    assert.equal(a.grade, 'paid'); assert.equal(a.status, 'supported'); assert.equal(a.sourceId, m.input.id); assert.equal(a.changedAt, '2026-11-13');
    assert.ok(history.some(h => h.grade === 'said' && h.against !== true)); assert.ok(!history.some(h => h.against === true));
    if (history.at(-1)?.voice === true) assert.ok(!/由「.+」改為「.+」/.test(effect || ''));
  });
  // 工作票 F2：無對象說法不覆蓋同單較高的整體級別。
  for (const order of [['x', 'y'], ['y', 'x']]) await check('F2 同單原始重放 ' + order.join(''), async () => {
    const id = await fresh81();
    const items = { x: { kind:'assumption', target:id, grade:'paid', actors:['pc-x'], why:'已付訂金。' }, y: { kind:'assumption', target:id, grade:'said', actors:[], why:'表示有興趣。' } };
    const m = await intake(w, order.map(k => items[k]), { text:'甲已付訂金，另有未指明對象表示有興趣。' }); await answer(w,m.pack);
    const a = w.state().company.assumptions.find(v => v.id === id), history = a.history.filter(h => h.field === 'grade' && !h.actorId);
    console.log('F2 證據 ' + order.join('') + ' ' + JSON.stringify({grade:a.grade,status:a.status,history}));
    assert.equal(a.grade,'paid'); assert.equal(a.status,'supported'); assert.equal(history.filter(h => h.grade === 'said').length,1);
    if (order[0] === 'x') assert.equal(history.find(h => h.grade === 'said').voice,true);
  });
  await check('F2 無對象提供者撤回', async () => {
    const id = await fresh81(), s = w.state(), a = s.company.assumptions.find(v => v.id === id);
    Object.assign(a,{grade:'paid',status:'supported',sourceId:'empty-provider',changedAt:'2026-11-10',changedAtAssumed:false,history:[{field:'grade',from:'guess',to:'paid',grade:'paid',actorId:'',basisDate:'2026-11-10',basisAssumed:false,source:{kind:'input',id:'empty-provider'}}]}); w.save(s);
    const m = await intake(w,[{kind:'assumption',target:id,grade:'said',actors:[],why:'原提供者撤回。'}],{text:'沒有指明對象的原提供者撤回訂金承諾。'}); await answer(w,m.pack);
    const after = w.state().company.assumptions.find(v => v.id === id), history = after.history.filter(h => h.field === 'grade' && !h.actorId);
    console.log('F2 證據 撤回 ' + JSON.stringify({grade:after.grade,status:after.status,history}));
    assert.equal(after.grade,'said'); assert.equal(after.status,'weakened'); assert.ok(history.some(h => h.grade === 'said' && h.voice !== true));
  });
  // 工作票 81c：支持說法按原次序記錄，舊說法不取代較新說法。
  for (const order of [['x', 'y'], ['y', 'x']]) await check('81c P36 ' + order.join(''), async () => {
    const id = await fresh81();
    const items = { x: { kind: 'assumption', target: id, grade: 'said', actors: ['pc-x'], why: '明確表示有興趣。' }, y: { kind: 'assumption', target: id, grade: 'paid', actors: ['pc-y'], why: '已付訂金。' } };
    const m = await intake(w, order.map(k => items[k]), { text: '甲表示有興趣，乙已付訂金。' }); await answer(w, m.pack);
    const a = w.state().company.assumptions.find(a => a.id === id), x = gradeHistory81(a, 'pc-x'), y = gradeHistory81(a, 'pc-y');
    console.log('81c P36 證據 ' + order.join('') + ' ' + JSON.stringify({ grade: a.grade, status: a.status, sourceId: a.sourceId, changedAt: a.changedAt, inputId: m.input.id, x, y }));
    assert.equal(a.grade, 'paid'); assert.equal(a.status, 'supported'); assert.equal(a.sourceId, m.input.id);
    assert.ok(x.some(h => h.grade === 'said')); assert.ok(y.some(h => h.grade === 'paid'));
    assert.ok(![...x, ...y].some(h => h.against === true));
  });
  await check('81c P41 較舊支持說法', async () => {
    const id = await fresh81(), s = w.state(), a = s.company.assumptions.find(a => a.id === id);
    // 照獨立驗收 P41：整體現值日期較新，舊說法經日期分流後只記作較舊說法。
    // 不帶方向欄而整體現值日期較舊的變體，建單時按「較低即反面」推斷而不比日期，屬 81 前已有缺口，主線 08:35 裁定入 0.46.0（F4 另一分支）。
    Object.assign(a, { grade: 'paid', status: 'supported', sourceId: 'paid-source', changedAt: '2026-11-10', changedAtAssumed: false, history: [
      { field: 'grade', from: 'guess', to: 'paid', grade: 'paid', actorId: 'pc-x', basisDate: '2026-11-10', basisAssumed: false, source: { kind: 'input', id: 'paid-source' } },
      { field: 'grade', from: null, to: 'said', grade: 'said', actorId: 'pc-y', voice: true, basisDate: '2026-11-13', basisAssumed: false, source: { kind: 'input', id: 'newer-source' } }
    ] }); w.save(s);
    const m = await intake(w, [{ kind: 'assumption', target: id, grade: 'said', actors: ['pc-y'], stance: 'against', asOf: '2026-11-01', why: '對方當日表示暫時不訂。' }], { date: '2026-11-01', text: '補交乙十一月一日表示暫時不訂的紀錄。' });
    if (w.state().inputs.find(i => i.id === m.input.id).status !== 'processed') await answer(w, m.pack);
    const state = w.state(), after = state.company.assumptions.find(a => a.id === id), history = gradeHistory81(after, 'pc-y');
    const { voicesFor } = await import(pathToFileURL(path.join(proto, 'evidence-ops.mjs')).href);
    const voice = voicesFor(after, state).find(v => v.actorId === 'pc-y');
    console.log('81c P41 證據 ' + JSON.stringify({ grade: after.grade, status: after.status, sourceId: after.sourceId, changedAt: after.changedAt, inputId: m.input.id, history, voice }));
    assert.equal(after.grade, 'paid'); assert.equal(after.status, 'supported'); assert.equal(after.sourceId, 'paid-source');
    assert.equal(voice?.basisDate, '2026-11-13'); assert.equal(voice?.sourceId, 'newer-source');
    // 經日期分流的舊說法可只記較舊提示而不寫歷史；如有寫入，必須標作較舊，不可成為最新說法。
    assert.ok(!history.some(h => h.basisDate === '2026-11-01' && h.stale !== true));
  });
  await check('81 明示反面方向', async () => {
    const id = await fresh81(), m = await intake(w, [{ kind: 'assumption', target: id, grade: 'said', actors: ['pc-y'], stance: 'against', why: '暫時不購買。' }]);
    const q = rowFor(m.pack, id); assert.equal(q?.row.against, true); assert.equal(q.row.op, 'timeline'); assert.ok(!q.conflict);
    if (w.state().inputs.find(i => i.id === m.input.id).status !== 'processed') await answer(w, m.pack);
    const a = w.state().company.assumptions.find(a => a.id === id); assert.equal(a.grade, 'guess'); assert.equal(gradeHistory81(a, 'pc-y').at(-1)?.against, true);
  });
  await check('81 提供者撤回', async () => {
    const id = await fresh81(); let m = await intake(w, [{ kind: 'assumption', target: id, grade: 'paid', actors: ['pc-x'], why: '已付款。' }], { text: '陳經理已付訂金。' }); await answer(w, m.pack);
    m = await intake(w, [{ kind: 'assumption', target: id, grade: 'said', actors: ['pc-x'], stance: 'against', why: '本人撤回。' }], { text: '陳經理撤回之前的訂金承諾。' });
    assert.notEqual(rowFor(m.pack, id)?.row.against, true); await answer(w, m.pack);
    const a = w.state().company.assumptions.find(a => a.id === id); assert.equal(a.grade, 'said'); assert.notEqual(gradeHistory81(a, 'pc-x').at(-1)?.against, true);
  });
  await check('81 支持照舊', async () => {
    const id = await fresh81(), m = await intake(w, [{ kind: 'assumption', target: id, grade: 'said', actors: ['pc-y'], why: '對方有興趣。' }]); await answer(w, m.pack);
    const a = w.state().company.assumptions.find(a => a.id === id); assert.equal(a.grade, 'said'); assert.notEqual(gradeHistory81(a, 'pc-y').at(-1)?.against, true);
  });
  await check('81 每週訪問保留無對象反面行', async () => {
    const id = await fresh81(), s = w.state(); s.interviews.nextOn = '2026-01-01'; w.save(s);
    const childEnv = { ...process.env, SOS_DATA: w.data, SOS_ADAPTER: fake, SOS_SHEETS: '1', SOS_FACT_MERGE: '1', SOS_NO_OPEN: '1', CZ_NO_WELCOME: '1', SOS_CODEX_AUTH: path.join(out, 'no-real-codex-auth.json') };
    const run = spawnSync(process.execPath, [path.join(proto, 'run.mjs'), '--type', 'rhythm', '--trigger', 'manual'], { cwd: proto, env: childEnv, encoding: 'utf8', timeout: 120000, windowsHide: true });
    assert.equal(run.status, 0, '訪問包建立失敗');
    const ivId = w.state().interviews?.packId; assert.ok(ivId, '訪問包未放出');
    const ivPath = path.join(w.data, 'asks', ivId + '.json'), iv = read(ivPath);
    const iq = iv.questions.find(q => (q.options || []).some(o => o.apply?.id === id)); assert.ok(iq, '訪問題沒有該假設');
    const m = await intake(w, [{ kind: 'assumption', target: id, grade: 'said', actors: [], stance: 'against', why: '暫時不購買。' }]);
    const q = rowFor(m.pack, id); assert.equal(q?.row.against, true); assert.equal(q.row.op, 'timeline');
    assert.ok(!read(ivPath).questions.find(q => q.id === iq.id)?.factSources?.includes(m.input.id), '反面說法被訪問題吸收');
  });
  await check('81 同對象同級拒絕觀察', async () => {
    const id = await fresh81(); let m = await intake(w, [{ kind: 'assumption', target: id, grade: 'said', actors: ['pc-y'], why: '對方有興趣。' }], { text: '陳經理乙表示有興趣。' }); await answer(w, m.pack);
    m = await intake(w, [{ kind: 'assumption', target: id, grade: 'said', actors: ['pc-y'], stance: 'against', why: '對方拒絕。' }], { text: '陳經理乙表示拒絕。' });
    if (w.state().inputs.find(i => i.id === m.input.id).status !== 'processed') await answer(w, m.pack);
    const state = w.state(), a = state.company.assumptions.find(a => a.id === id);
    const { evidenceMode } = await import(pathToFileURL(path.join(proto, 'evidence-ops.mjs')).href);
    const mode = evidenceMode({ grade: 'guess', actors: ['pc-y'] }, a, state).mode;
    console.log('81 同級觀察 ' + JSON.stringify({ grade: a.grade, provider: mode === 'downgrade', mode, last: gradeHistory81(a, 'pc-y').at(-1) }));
  });
} catch (error) { results.push({name:'開關開啟測試準備',pass:false,error:String(error.message)}); }
finally { await stop(w); w=null; }
try {
  w=await world(false); const id=seed(w);
  await check('開關關閉沿用舊路線', async()=>{
    const m=await intake(w,[{kind:'assumption',target:id,grade:'said',actors:['pc-y'],why:'對方表示。'}]);
    assert.ok(m.pack?.realEvent); assert.notEqual(m.pack.type,'changeList');
    assert.ok(!m.pack.questions.some(q=>q.row?.against));
  });
} catch(error) { results.push({name:'開關關閉測試準備',pass:false,error:String(error.message)}); }
finally { await stop(w); }
for(const r of results) console.log(`${r.pass?'PASS':'FAIL'} ${r.name}${r.error ? ': '+r.error : ''}`);
console.log(`${results.filter(r=>r.pass).length}/${results.length} passed`);
if(results.some(r=>!r.pass)) process.exitCode=1;
