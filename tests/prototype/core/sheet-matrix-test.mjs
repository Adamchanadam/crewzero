// 工作票 72：逐格核對多張確認單；每格使用獨立資料及伺服器。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { oldInstall } from '../fixtures/old-install.mjs';
import { assertTestOut } from '../lib/out-guard.mjs';
import { certifyDirect } from '../lib/testkit.mjs';

const KNOWN = [];
const [protoArg, outArg, portArg, adapterArg, selected] = process.argv.slice(2);
assert.ok(protoArg && outArg && portArg && adapterArg, '需要原型、輸出、埠及假 AI 設定檔');
const proto = path.resolve(protoArg), OUT = path.resolve(outArg), adapter = path.resolve(adapterArg), port = Number(portArg);
assert.ok(Number.isInteger(port) && port >= 1025 && port <= 65534, '埠須為 1025 至 65534');
assert.ok(!fs.existsSync(OUT), '輸出資料夾已存在');
assertTestOut(OUT);
fs.mkdirSync(OUT, { recursive: true });
const base = `http://127.0.0.1:${port}`;
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const write = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let deadline = 0, cookie = '';
const remaining = () => { const ms = deadline - Date.now(); if (ms <= 0) throw Error('本格等候超過 90 秒'); return ms; };
async function until(fn, timeout = 90000) {
  const end = Math.min(deadline, Date.now() + timeout);
  while (Date.now() < end) { const value = await fn(); if (value) return value; await sleep(Math.min(300, Math.max(1, end - Date.now()))); }
  throw Error('等候逾時');
}
function listeners() {
  const result = spawnSync('netstat', ['-ano', '-p', 'tcp'], { encoding: 'utf8', windowsHide: true, timeout: Math.min(5000, remaining()) });
  if (result.error || result.status !== 0) throw Error('無法查詢埠');
  return result.stdout.split(/\r?\n/).filter(line => /LISTENING/i.test(line) && new RegExp(`:${port}\\s`).test(line)).map(line => line.trim().split(/\s+/).at(-1));
}
async function request(route, body) {
  const init = body === undefined ? { headers: { cookie } } : { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base, cookie }, body: JSON.stringify(body) };
  const response = await fetch(base + route, { ...init, signal: AbortSignal.timeout(Math.min(10000, remaining())) });
  return { code: response.status, json: await response.json() };
}
async function idle(w) {
  const ledger = path.join(w.data, 'ledger'), inbox = path.join(w.data, 'founder', 'inbox'), replies = path.join(w.data, 'founder', 'replies');
  await sleep(Math.min(600, remaining()));
  await until(() => {
    if (fs.existsSync(path.join(ledger, '.lock'))) return false;
    if (fs.existsSync(inbox) && fs.readdirSync(inbox).some(f => !f.startsWith('.'))) return false;
    const ops = path.join(ledger, 'founder-ops.json');
    if (fs.existsSync(ops) && read(ops).length) return false;
    if (fs.readdirSync(ledger).some(f => /^\.founder-ops-/.test(f))) return false;
    return !(fs.existsSync(replies) && fs.readdirSync(replies).some(f => f.endsWith('.md')));
  });
  await sleep(Math.min(800, remaining()));
  await until(() => !fs.existsSync(path.join(ledger, '.lock')));
}
async function world(name) {
  const data = path.join(OUT, name, 'data');
  fs.mkdirSync(data, { recursive: true });
  oldInstall(data, proto);
  await certifyDirect(data, proto, adapter);
  const childEnv = { ...process.env, SOS_DATA: data, SOS_ADAPTER: adapter, SOS_SHEETS: '1', SOS_FACT_MERGE: '1', SOS_NO_OPEN: '1', CZ_NO_WELCOME: '1', SOS_CODEX_AUTH: path.join(OUT, 'no-real-codex-auth.json') };
  const seed = spawnSync(process.execPath, [path.join(proto, 'run.mjs'), '--type', 'rhythm', '--trigger', 'manual'], { cwd: proto, env: childEnv, encoding: 'utf8', timeout: remaining(), windowsHide: true });
  if (seed.error || seed.status !== 0) throw Error('建立場景失敗：' + (seed.error?.message || seed.status));
  const stateFile = path.join(data, 'ledger', 'state.json'), state = () => read(stateFile), save = value => write(stateFile, value);
  const s = state();
  s.company.actors = [...(s.company.actors || []), { id: 'ac-x', name: '陳經理', label: '陳經理', kind: 'customer', aliases: [], status: 'active', addedFrom: 'event', fromMilestoneIds: [] }];
  s.company.actors.push({ id: 'ac-y', name: '林小姐', label: '林小姐', kind: 'customer', aliases: [], status: 'active', addedFrom: 'event', fromMilestoneIds: [] });
  if (['R4', 'R5', 'R6'].includes(name)) s.company.actors.push({ id: 'pc-ho', name: '何志明', label: '何志明', kind: 'customer', aliases: [], status: 'active', addedFrom: 'event', fromMilestoneIds: [] });
  s.peopleSync = { ...(s.peopleSync || {}), for: 'test' }; s.rolesSync = { for: 'test' };
  for (const [id, title] of [['t-mx', '寄報價給甲農場'], ['t-oth', '寄樣本給乙商店']]) s.tasks.push({ id, title, owner: 'founder', status: 'planned', dueAt: '2026-11-30', basisDate: '2026-11-01', history: [{ at: '2026-11-01T10:00:00+00:00', by: 'founder', how: 'add', basisDate: '2026-11-01', basisAssumed: false, source: { kind: 'op', id: 'seed' } }] });
  save(s);
  assert.ok(s.interviews?.packId && fs.existsSync(path.join(data, 'asks', s.interviews.packId + '.json')), '訪問包未放出');
  if (listeners().length) throw Error('指定埠已有監聽程序');
  const server = spawn(process.execPath, [path.join(proto, 'server.mjs'), '--port', String(port)], { cwd: proto, env: childEnv, stdio: 'ignore', windowsHide: true });
  let error; server.on('error', e => { error = e; });
  const w = { data, state, save, server, childEnv, entries: {}, fixes: [], notes: {} };
  try {
    await until(async () => {
      if (error) throw error;
      if (server.exitCode !== null) throw Error('伺服器已退出：' + server.exitCode);
      const pids = listeners();
      if (pids.some(pid => pid !== String(server.pid))) throw Error('指定埠不屬於本測試程序');
      if (!pids.length) return false;
      try { return (await fetch(base + '/api/health', { signal: AbortSignal.timeout(Math.min(1000, remaining())) })).ok; } catch { return false; }
    }, 30000);
    const opened = await fetch(base + '/api/pass/open', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ page: 'desk', noOpen: true }), signal: AbortSignal.timeout(Math.min(10000, remaining())) });
    const openBody = await opened.json();
    assert.ok(opened.ok && openBody.link, '無法取得測試通行連結');
    const exchanged = await fetch(base + openBody.link, { redirect: 'manual', signal: AbortSignal.timeout(Math.min(10000, remaining())), headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0 Safari/537.36 crewzero-test' } });
    const match = /^(sos_pass_[a-f0-9]{32})=([a-f0-9]{64})/.exec(exchanged.headers.get('set-cookie') || '');
    assert.ok(exchanged.status === 302 && match, '兌換測試通行證失敗');
    cookie = match[1] + '=' + match[2];
    return w;
  } catch (e) { await stop(w); throw e; }
}
async function stop(w) {
  if (!w) return;
  cookie = '';
  if (w.server.exitCode === null && w.server.signalCode === null) {
    const ended = new Promise(resolve => w.server.once('exit', resolve));
    w.server.kill();
    await Promise.race([ended, sleep(5000)]);
    if (w.server.exitCode === null && w.server.signalCode === null) throw Error('本測試伺服器未退出');
  }
}
const pack = (w, e) => e?.pack ? read(path.join(w.data, 'asks', e.pack.id + '.json')) : null;
const input = (w, e) => w.state().inputs.find(i => i.id === e.input.id);
const task = (w, id = 't-mx') => w.state().tasks.find(t => t.id === id);
const row = (w, e, target = 't-mx') => pack(w, e)?.questions.find(q => q.row?.target === target);
const store = (w, e) => { const f = path.join(w.data, 'ledger', 'answers', e.pack.id + '.json'); return fs.existsSync(f) ? read(f) : {}; };
const changed = (w, e) => e?.pack ? (store(w, e).sheetResult?.changed || []).map(x => x.rowId) : [];
const fu = (date, target = 't-mx') => ({ kind: 'followUp', target, action: target === 't-mx' ? '寄報價給甲農場' : '寄樣本給乙商店', date, why: '對方確認期限。' });
const aliasItem = () => ({ kind: 'newActor', target: 'new', name: '何志明校長', actorKind: 'customer', why: '對方出現在原話。' });
const specs = { S05a: ['2026-11-05', '2026-12-01'], S05b: ['2026-11-05', '2026-12-05'], S09: ['2026-11-09', '2026-12-03'], S13: ['2026-11-13', '2026-12-05'], S13a: ['2026-11-13', '2026-12-01'], P1: ['2026-11-05'], P2: ['2026-11-13'], GA: ['2026-11-05'], GA2: ['2026-11-05'], GB: ['2026-11-13'] };
async function intake(w, label, extra = false, customItems = null, allowMissingPack = false) {
  const [date, due] = specs[label];
  const items = customItems || (label.startsWith('P') ? [aliasItem()] : [fu(due), ...(extra ? [fu('2026-12-10', 't-oth')] : [])]);
  write(path.join(w.data, 'replay-event.json'), { summary: '測試事件記錄。', grade: 'said', read: { summary: '已閱讀事件資料。', highlights: [] }, contrasts: [], items });
  const seen = new Set((await request('/api/status')).json.runs.map(r => r.id));
  const names = (customItems || []).filter(item => item.kind === 'newActor').map(item => item.name).join('、');
  const text = label.startsWith('P') ? `測試 ${label}：${date} 何志明校長來電。` : `測試 ${label}：${date} 的獨立事件記錄。${names}`;
  const sent = await request('/api/intake', { kind: 'note', type: 'event', text, date });
  assert.equal(sent.code, 202, '事件交件失敗：' + JSON.stringify(sent.json));
  const run = await until(async () => (await request('/api/status')).json.runs.find(r => !seen.has(r.id) && r.kind === 'note' && ['done', 'failed'].includes(r.state)));
  assert.equal(run.state, 'done', JSON.stringify(run.error));
  await idle(w);
  const found = w.state().inputs.find(i => i.id === 'in-' + sent.json.id);
  assert.ok(found, '找不到事件輸入');
  const e = { input: found, pack: found.packId ? read(path.join(w.data, 'asks', found.packId + '.json')) : null };
  w.entries[label] = e;
  if (!e.pack) { w.notes[label + '無確認單'] = { status:found.status, effects:found.effects || [] }; if (!allowMissingPack) throw Error(`${label} 找不到確認單，輸入狀態 ${found.status}`); }
  return e;
}
// expect：該次確認的預期結果；redo：上一次確認被拒而答案仍留在檔內、頁面仍列為再看的行，可再答
async function answer(w, e, pick = () => ({ choice: 'accept' }), expect = 'done', redo = []) {
  const current = pack(w, e), existing = store(w, e);
  const questions = current.questions.filter(q => (!q.closed || q.reopened) && (existing.answers?.[q.id] == null || redo.includes(q.id)));
  if (!questions.length) return;
  const lastResult = Date.parse(existing.sheetResult?.at || '');
  if (Number.isFinite(lastResult)) await sleep(Math.max(0, lastResult + 1500 - Date.now()));
  const view = await request('/api/ask?id=' + encodeURIComponent(current.id));
  assert.equal(view.code, 200);
  const answers = questions.map(q => { const choice = current.type === 'changeList' ? pick(q) : {}; return { id: q.id, value: choice.choice === 'retarget' || choice.choice === 'skip' ? choice.choice : q.value == null || q.value === '' ? (q.options || [])[0]?.text || '沒有' : q.value, ...choice }; });
  const now = new Date().toISOString();
  const machine = { format: 'startup-os.ask-reply/0.1', pack: current.id, confirmedAt: now, batch: answers.map(a => a.id), answers, ...(current.sheet?.basisAssumed ? { sheet: { basisDate: current.sheet.basisDate, basisAssumed: false } } : {}) };
  const text = ['kind: ask-answer', 'ref: ' + current.id, 'option: confirm', 'rev: 1', 'hash: ' + view.json.hash, 'batch: false', 'shownAt: ' + now, '', '```json', JSON.stringify(machine), '```', ''].join('\n');
  const seen = new Set((await request('/api/status')).json.runs.map(r => r.id));
  const sent = await request('/api/submit', { kind: 'ask-answer', ref: current.id, text });
  assert.equal(sent.code, 200, '確認單被拒：' + JSON.stringify(sent.json));
  const run = await until(async () => (await request('/api/status')).json.runs.find(r => !seen.has(r.id) && r.kind === 'ask' && r.ref === current.id && ['done', 'failed'].includes(r.state)));
  assert.equal(run.state, expect, JSON.stringify(run.error));
  await idle(w);
}
async function fix(w, e) {
  const seen = new Set((await request('/api/status')).json.runs.map(r => r.id));
  const sent = await request('/api/founder-op', { op: 'inputFix', target: e.input.id, value: { how: 'withdraw' } });
  w.notes.fixCode = sent.code;
  assert.equal(sent.code, 202, '撤回未排隊：' + JSON.stringify(sent.json));
  const shell = spawn(process.execPath, [path.join(proto, 'run.mjs')], { cwd: proto, env: w.childEnv, stdio: 'ignore', windowsHide: true });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { shell.kill(); reject(Error('撤回外殼等候逾時')); }, remaining());
    shell.once('error', e => { clearTimeout(timer); reject(e); });
    shell.once('exit', code => { clearTimeout(timer); code === 0 ? resolve() : reject(Error('撤回外殼退出：' + code)); });
  });
  const run = await until(async () => (await request('/api/status')).json.runs.find(r => !seen.has(r.id) && r.noteType === 'inputfix' && ['done', 'failed'].includes(r.state)));
  assert.equal(run.state, 'done', '撤回工作：' + JSON.stringify(run.error));
  w.fixes.push(run.result || {});
  await idle(w);
  return run.result || {};
}
function observation(w) {
  if (!w) return { 資料: '場景未建立' };
  const entries = Object.fromEntries(Object.entries(w.entries).map(([label, e]) => [label, { packId: e.pack?.id, status: input(w, e)?.status, rows: (pack(w, e)?.questions || []).map(q => ({ id: q.id, target: q.row?.target ?? null, op: q.row?.op ?? null, candidate: q.row?.candidate ?? null, closed: q.closed?.reasonKey ?? null, by: q.closed?.by?.packId ?? null })), changed: changed(w, e) }]));
  return { dueAt: { 't-mx': task(w)?.dueAt, 't-oth': task(w, 't-oth')?.dueAt }, entries, affected: w.fixes.flatMap(f => (f.affected || []).map(a => ({ detailKey: a.detailKey ?? null, title: a.title ?? a.detailVars?.title ?? null }))), ...w.notes };
}
const names = { A1:'新單收起舊單', A2:'不可取回舊行', A3:'先新後舊', A4:'先答舊單', A5:'同值較新', A6:'同日先答較早單', A7:'同日先答較後單', A8:'三單依日期交件', A9:'三單交錯交件', A10:'部分行收起先答舊單', A11:'部分行收起先答新單', W1:'撤回收起舊行的新單', W2:'撤回較舊單', W3:'撤回較新單保留舊說法', W4:'撤回較新單保留同值說法', W5:'同日撤回後確認', W6:'撤回自動處理的舊單', R1:'改配對後保留舊說法', R2:'剔走後保留舊說法', R3:'先答舊單再改配對', R4:'重複記為別名', R5:'別名後採用新對象', R6:'先交兩單後記為別名', F1:'確認單不可更正答案', G1:'同對象先舊後新', G2:'同對象先新後舊', G3:'不同對象', G4:'沒有對象', G5:'新對象及訪問' };
class BusinessFailure extends Error {}
async function runCase(w, id) {
  const checks = [];
  const check = (ok, msg) => { if (!ok) checks.push(msg); };
  const add = (label, extra, allowMissingPack = false) => intake(w, label, extra, null, allowMissingPack);
  const due = (value, tid = 't-mx') => check(task(w, tid)?.dueAt === value, `${tid} 期限應為 ${value}，實際 ${task(w, tid)?.dueAt}`);
  const status = (e, value = 'processed') => check(input(w, e)?.status === value, `${e.input.id} 狀態應為 ${value}，實際 ${input(w, e)?.status}`);
  const closed = (a, b) => { const q = row(w, a); check(q?.closed?.reasonKey === 'newerSheet' && q.closed.by?.packId === b.pack.id, '舊行未由指定新單收起'); };
  const elsewhere = (a, b) => { const q = row(w, a); check(q?.row?.op === 'elsewhere' && q.row.candidate === b.pack.id, '舊行未指向指定新單'); };
  const isChanged = e => changed(w, e).includes(row(w, e)?.id);
  const reviewable = (e, q) => { status(e, 'awaitingFounder'); check(q && (!q.closed || q.reopened), '再看行已收起'); check(q && store(w,e).answers?.[q.id] == null, '再看行答案未清除'); };
  const historyAbsent = () => check(!(task(w)?.history || []).some(h => h.field === 'dueAt' && h.to === '2026-12-01'), '工作歷史寫入 12-01');
  const affected = (result, title) => (result.affected || []).some(a => a.detailKey === 'f03NewerClosed' && a.detailVars?.title === title);
  const aliasPick = q => q.row?.kind === 'newActor' ? { choice: 'retarget', target: 'pc-ho' } : { choice: 'accept' };
  let a, b, c, result;
  if (['N1','N2','N3'].includes(id)) {
    const actor={kind:'newActor',target:'new',name:'羅小姐',actorKind:'customer',why:'新對象。'};
    const follow={kind:'followUp',target:'new',action:'向羅小姐寄樣本',date:'2026-12-10',why:'約定跟進。'};
    a=await intake(w,'GA',false,[actor,follow]);
    b=await intake(w,'GA2',false,[actor,follow,fu('2026-12-01','t-oth')]);
    const newRows=pack(w,b).questions.filter(q=>['newActor','followUp'].includes(q.row?.kind) && q.row.target==='new');
    check(newRows.length===2 && newRows.every(q=>q.row.op==='elsewhere' && q.row.candidate===a.pack.id), '乙的新增行未依附甲');
    await answer(w,a,id==='N1' ? q=>['newActor','followUp'].includes(q.row?.kind) ? {choice:'skip'} : {choice:'accept'} : undefined);
    if (id!=='N1') await fix(w,a);
    await answer(w,b);
    const changes=store(w,b).sheetResult?.changed || [];
    const view=await request('/api/ask?id='+encodeURIComponent(b.pack.id));
    for (const q of newRows) {
      const change=changes.find(x=>x.rowId===q.id), shown=view.json.pack.questions.find(x=>x.id===q.id);
      check(change?.reason==='op' && change.nowOp==='add' && change.now===null, q.id+' 未以新增行列入再看');
      check(shown?.row.op==='add' && shown.row.from===null, q.id+' 的再看畫面未交出新增及空原值');
    }
    if (id==='N1') await answer(w,b);
    else {
      // 已知限制 N2（主線 11-14 裁決）：持有單撤回後，新對象與已停用對象名稱相近，「照 Zero 建議」整次不寫入
      const redo=newRows.map(q=>q.id), actorRow=newRows.find(q=>q.row.kind==='newActor');
      await answer(w,b,undefined,'failed',redo);
      check(input(w,b)?.status==='awaitingFounder','照建議被拒後乙未保持待你確認');
      const again=(store(w,b).sheetResult?.changed || []).map(x=>x.rowId);
      check(redo.every(x=>again.includes(x)),'照建議被拒後頁面不再列出要再看的行');
      if (id==='N3') {
        // 改一改保留原名：名單已有同名停用對象，新對象未能加入，該行列為未寫入；跟進行同次寫入
        await answer(w,b,q=>q.id===actorRow.id ? {choice:'edit',value:'edit',to:{name:'羅小姐',kind:'customer'}} : {choice:'accept'},'done',redo);
        check((store(w,b).sheetResult?.invalid || []).some(x=>x.rowId===actorRow.id),'改一改同名新對象未列為未寫入');
        check(input(w,b)?.status==='awaitingFounder','改一改同名後乙未保持待你確認');
        await answer(w,b,q=>({choice:'skip'}),'done',[actorRow.id]);
      } else {
        // 不採用新對象行，跟進行同次寫入
        await answer(w,b,q=>q.id===actorRow.id ? {choice:'skip'} : {choice:'accept'},'done',redo);
      }
    }
    const actors=w.state().company.actors.filter(x=>x.name==='羅小姐');
    const activeActors=actors.filter(x=>!x.mergedInto && !['inactive','retired'].includes(x.status));
    const activeTasks=w.state().tasks.filter(x=>x.title==='向羅小姐寄樣本' && !['cancelled','done','inactive'].includes(x.status));
    const actorChange=(store(w,b).sheetResult?.changed || []).find(x=>x.rowId===newRows.find(q=>q.row.kind==='newActor')?.id);
    w.notes.n2ActorResult=id==='N2' ? { changed:actorChange?.reason || null, actors:actors.map(x=>({status:x.status,id:x.id})) } : undefined;
    check(activeTasks.length===1,'進行中的新跟進不是一項');
    check(activeActors.length===(id==='N1' ? 1 : 0),'有效新對象數目不符');
    status(b);
  } else if (['A1','A2','W1','W6','F1'].includes(id)) {
    a = await add('S05a'); b = await add('S13'); closed(a, b); status(a);
    if (id === 'W6') { result = await fix(w, a); due('2026-11-30'); await answer(w, b); due('2026-12-05'); }
    else {
      await answer(w, b); due('2026-12-05'); status(b);
      if (id === 'A1') check((input(w, a).effects || []).some(e => e.targetKind === 'dated' && e.change === '「寄報價給甲農場」已由較新的確認單取代，請在該單確認。'), '舊輸入取代效果字句不正確');
      if (id === 'A2') { const r = await request('/api/founder-op', { op: 'questionReopen', target: a.pack.id, value: { qid: row(w, a).id } }); w.notes.reopen = { code: r.code, error: r.json.error }; check(r.code === 409 && r.json.error === 'superseded', '取回未以 superseded 拒絕'); due('2026-12-05'); }
      if (id === 'W1') { result = await fix(w, b); due('2026-11-30'); closed(a, b); status(a); check((result.affected || []).some(x => x.detailKey === 'f03NewerClosed'), '撤回結果欠缺 f03NewerClosed'); }
      if (id === 'F1') { const v = await request('/api/ask?id=' + encodeURIComponent(b.pack.id)); w.notes.amend = v.json.amend; check(v.code === 200 && pack(w, b).questions.every(q => v.json.amend?.[q.id]?.ok === false && v.json.amend?.[q.id]?.why === 'type'), '確認單行的更正能力並非 type 禁止'); }
    }
  } else if (['A3','A4','W2','W3','W4','R1','R2','R3'].includes(id)) {
    b = await add('S13'); a = await add(id === 'W4' ? 'S05b' : 'S05a'); elsewhere(a, b);
    if (id === 'A4' || id === 'R3') { await answer(w, a); await answer(w, b, id === 'R3' ? q => q.row?.target === 't-mx' ? { choice:'retarget', target:'t-oth' } : { choice:'accept' } : undefined); }
    else { await answer(w, b, id === 'R1' ? q => q.row?.target === 't-mx' ? { choice:'retarget', target:'t-oth' } : { choice:'accept' } : id === 'R2' ? q => q.row?.target === 't-mx' ? { choice:'skip' } : { choice:'accept' } : undefined); await answer(w, a); }
    if (['A3','A4','W2','W3','W4'].includes(id)) { due('2026-12-05'); status(a); status(b); }
    if (id === 'A3') { check(!row(w, b)?.closed, '新行被收起'); historyAbsent(); }
    if (id === 'W2') { await fix(w, a); due('2026-12-05'); }
    if (id === 'W3' || id === 'W4') { result = await fix(w, b); check(task(w)?.dueAt === (id === 'W3' ? '2026-12-01' : '2026-12-05') || affected(result, '寄報價給甲農場'), '撤回後舊說法既未寫入亦未列入受影響清單'); }
    if (['R1','R2','R3'].includes(id)) {
      due(id === 'R2' ? '2026-11-30' : '2026-12-05', 't-oth');
      const notice = '另一次輸入（11 月 5 日）亦提到「寄報價給甲農場」，內容未有寫入；如需要，請在頁頂「交給 Zero」再交一次。';
      const found = (input(w,b).effects || []).some(e => e.targetKind === 'note' && e.targetId === '' && e.change === notice);
      w.notes.droppedNotice = found ? notice : null;
      if (found) console.log(`提示 ${id}：${notice}`);
      check(task(w)?.dueAt === '2026-12-01' || found, '舊說法既未寫入亦沒有提示');
    }
  } else if (id === 'A5') {
    a = await add('S05b'); b = await add('S13'); closed(a, b); status(a); await answer(w, b); due('2026-12-05');
  } else if (['A6','A7','W5'].includes(id)) {
    a = await add('S13a'); b = await add('S13');
    if (id === 'A6') { for (const e of [a,b]) { const q = row(w,e); check(q && !q.closed && q.row.op !== 'elsewhere', '同日行不應收起或列為 elsewhere'); } await answer(w,a); due('2026-12-01'); await answer(w,b); due('2026-12-01'); check(isChanged(b), '後答行未列入 changed'); check(input(w,b).status !== 'processed', '後答輸入不應已處理'); }
    if (id === 'A7') { await answer(w,b); await answer(w,a); due('2026-12-05'); check(isChanged(a), '後答行未列入 changed'); check(input(w,a).status !== 'processed', '後答輸入不應已處理'); }
    if (id === 'W5') { await answer(w,a); await fix(w,a); due('2026-11-30'); await answer(w,b); check(task(w)?.dueAt === '2026-12-05' || isChanged(b), '期限未寫入且未列入 changed'); if (isChanged(b)) { w.notes.w5Changed = true; reviewable(b, row(w,b)); } }
  } else if (id === 'A8' || id === 'A9') {
    a = await add('S05a'); if (id === 'A8') { b = await add('S09'); c = await add('S13'); closed(a,b); closed(b,c); status(a); status(b); await answer(w,c); } else { c = await add('S13'); b = await add('S09'); closed(a,c); elsewhere(b,c); await answer(w,b); await answer(w,c); status(a); status(b); status(c); } due('2026-12-05');
  } else if (id === 'A10' || id === 'A11') {
    a = await add('S05a', true); b = await add('S13'); closed(a,b); check(!row(w,a,'t-oth')?.closed, '另一工作行被收起'); status(a,'awaitingFounder');
    if (id === 'A10') { await answer(w,a); await answer(w,b); } else { await answer(w,b); await answer(w,a); }
    due('2026-12-05'); due('2026-12-10','t-oth'); status(a); if (id === 'A10') historyAbsent();
  } else if (['R4','R5','R6'].includes(id)) {
    a = await add('P1');
    if (id !== 'R6') { await answer(w,a,aliasPick); status(a); }
    b = await add('P2', false, id !== 'R6');
    if (id === 'R6') { const q = pack(w,a).questions.find(x => x.row?.kind === 'newActor'); check(q?.closed?.reasonKey === 'newerSheet' && q.closed.by?.packId === b.pack.id, '舊行未由指定新單收起'); }
    w.notes.aliasBeforeP2 = (w.state().company.actors.find(x => x.id === 'pc-ho')?.aliases || []).includes('何志明校長');
    if (id !== 'R6') check(w.notes.aliasBeforeP2, 'P2 交件前未建立 P1 的別名');
    if (b.pack) await answer(w,b,id === 'R5' ? undefined : aliasPick);
    const actors = w.state().company.actors, ho = actors.find(x => x.id === 'pc-ho'), duplicate = actors.filter(x => x.name === '何志明校長' && !x.mergedInto && !['inactive', 'retired'].includes(x.status));
    w.notes.aliases = ho?.aliases; w.notes.duplicateActors = duplicate.map(x => ({ id:x.id, status:x.status }));
    status(a); status(b); check((ho?.aliases || []).filter(x => x === '何志明校長').length === 1, '別名數量不是一次'); check(duplicate.length === 0, '多建了有效對象');
  } else if (id.startsWith('G') || id.startsWith('H1')) {
    const ass = () => w.state().company.assumptions[0], aid = ass().id;
    const item = (grade, actors) => ({kind:'assumption',target:aid,grade,actors,why:'對方表示。'});
    const submit = (label, items) => intake(w,label,false,items);
    const ar = e => pack(w,e).questions.find(q => q.row?.kind === 'assumption' && q.row.target === aid);
    const voices = actor => (ass().history || []).filter(h => h.actorId === actor && h.field === 'grade');
    if (id.startsWith('H1')) {
      const skipActor = id.endsWith('B') || id.endsWith('D') ? 'ac-x' : 'ac-y';
      const processed = id.endsWith('C') || id.endsWith('D');
      b=await submit('GB',[item('did',['ac-y']),item('did',['ac-x'])]);
      a=await submit('GA',[item('said',['ac-x']),...(processed ? [] : [fu('2026-12-01')])]);
      c=await submit('GA2',[item('said',['ac-y']),...(processed ? [] : [fu('2026-12-10','t-oth')])]);
      for (const [entry,actor] of [[a,'ac-x'],[c,'ac-y']]) {
        const oldRow=ar(entry), holder=pack(w,b).questions.find(q=>q.row?.kind==='assumption' && q.row.actorIds?.includes(actor));
        check(oldRow?.row?.op==='elsewhere' && oldRow.row.candidateRow===holder?.id, actor+' 的舊說法未連到正確持有行');
        if (processed) check((input(w,entry).sheetApplied?.[entry.pack.id] || []).includes(oldRow?.id), actor+' 的舊說法未自動確認');
      }
      await answer(w,b,q=>q.row?.kind==='assumption' && q.row.actorIds?.includes(skipActor) ? {choice:'skip'} : {choice:'accept'});
      for (const [entry,actor] of [[a,'ac-x'],[c,'ac-y']]) {
        const oldRow=ar(entry), notice=(input(w,b).effects || []).some(e=>e.elsewherePackId===entry.pack.id && e.elsewhereRowId===oldRow?.id);
        check(notice === (processed && skipActor===actor), actor+' 的提示與實際被剔走的對象不符');
        if (!processed) { await answer(w,entry); check(changed(w,entry).includes(oldRow?.id) === (skipActor===actor), actor+' 的再看與實際被剔走的對象不符'); }
      }
    } else if (id === 'G1' || id === 'G2') {
      if (id === 'G1') { a=await submit('GA',[item('said',['ac-x'])]); b=await submit('GB',[item('did',['ac-x'])]); check(ar(a)?.closed?.reasonKey === 'newerSheet', '舊說法未被收起'); status(a); await answer(w,b); }
      else { b=await submit('GB',[item('did',['ac-x'])]); a=await submit('GA',[item('said',['ac-x'])]); check(ar(a)?.row?.op === 'elsewhere', '舊說法不是 elsewhere'); await answer(w,b); await answer(w,a); }
      check(voices('ac-x').at(-1)?.to === 'did', '陳經理最新說法不是 did');
      if (id === 'G1') check(!voices('ac-x').some(h => h.source?.id === a.input.id), '舊輸入寫入說法');
    } else if (id === 'G3') {
      a=await submit('GA',[item('said',['ac-x'])]); b=await submit('GB',[item('did',['ac-y'])]);
      for (const e of [a,b]) check(ar(e) && !ar(e).closed && ar(e).row.op !== 'elsewhere', '不同對象說法被合併');
      await answer(w,a); await answer(w,b);
      check(voices('ac-x').some(h=>h.to==='said') && (voices('ac-y').some(h=>h.to==='did') || changed(w,b).includes(ar(b)?.id)), '不同對象說法不完整');
      if (changed(w,b).includes(ar(b)?.id)) reviewable(b, ar(b));
    } else if (id === 'G4') {
      a=await submit('GA',[item('said',[])]); b=await submit('GB',[item('did',[])]);
      check(ar(a)?.closed?.reasonKey === 'newerSheet', '舊說法未被收起'); await answer(w,b); check(ass().grade==='did', '假設級別不是 did');
    } else {
      const grade=ass().grade;
      a=await submit('GA',[{kind:'newActor',target:'new',name:'李小姐',actorKind:'customer',why:'新對象。'},item(grade,['row:r1'])]);
      b=await submit('GB',[{kind:'newActor',target:'new',name:'王先生',actorKind:'customer',why:'新對象。'},item(grade,['row:r1'])]);
      for (const e of [a,b]) check(ar(e) && !ar(e).closed && ar(e).row.op !== 'elsewhere', '新對象說法被合併');
      await answer(w,a); await answer(w,b);
      const iv=read(path.join(w.data,'asks',w.state().interviews.packId+'.json')); await answer(w,{pack:iv});
      for (const name of ['李小姐','王先生']) { const actor=w.state().company.actors.find(x=>x.name===name); check(actor && voices(actor.id).length===1, name+' 的說法不是一筆'); }
    }
    w.notes.assumption = { grade:ass().grade, history:(ass().history || []).filter(h=>h.field==='grade').map(h=>({actorId:h.actorId ?? null,to:h.to,source:h.source?.id})) };

  }
  if (checks.length) throw new BusinessFailure(checks.join('；')); 
}
let passed = 0, failed = 0;
Object.assign(names, { H1A:'林小姐剔走時陳經理待答行不誤列再看', H1B:'陳經理剔走時其待答行須再看', H1C:'林小姐剔走時陳經理已答行不誤提示', H1D:'陳經理剔走時其已答行須提示' });
Object.assign(names, { N1:'新增行持有單剔走後重新確認', N2:'新增行持有單撤回後不採用新對象', N3:'新增行持有單撤回後改一改同名新對象' });
const filter = selected ? new Set(selected.split(',')) : null;
for (const [id, name] of Object.entries(names)) {
  if (filter && !filter.has(id)) continue;
  deadline = Date.now() + 90000;
  let w, error;
  try { w = await world(id); await runCase(w, id); } catch (e) { error = e; }
  try { await stop(w); } catch (e) { error = Error((error ? error.message + '；' : '') + e.message); }
  try { console.log(`觀察 ${id}：${JSON.stringify(observation(w))}`); } catch (e) { console.log(`觀察 ${id}：讀取失敗 ${e.message}`); error ||= e; }
  if (KNOWN.includes(id) && error instanceof BusinessFailure) { console.log(`已知限制格 ${id} ${name}：${String(error.message).replace(/\s*\n\s*/g, '；')}`); continue; }
  if (error) { failed++; console.log(`FAIL ${id} ${name}：${String(error.message).replace(/\s*\n\s*/g, '；')}`); } else { passed++; console.log(`PASS ${id} ${name}`); }
}
if (!filter || filter.has('W5')) console.log('已知限制 W5：撤回後重新試算列為再看；再次接受仍只記時間線，不會更新期限');
if (!filter || filter.has('G3')) console.log('已知限制 G3：不同對象的說法，因假設現行級別已變而要再看一次');
if (!filter || filter.has('N2') || filter.has('N3')) console.log('已知限制 N2：持有新對象的確認單撤回後，另一張單同一新對象名稱與已停用對象相近，「照 Zero 建議」整次不寫入，改一改保留原名亦未能加入；只可不採用，跟進行照常寫入');
console.log(`${passed}/${passed + failed} 格通過；已知限制 ${filter ? KNOWN.filter(id => filter.has(id)).length : KNOWN.length} 格`);
if (failed) process.exitCode = 1;
