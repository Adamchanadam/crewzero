// 0.42.0 會議紀錄外殼測試：直接叫 run.mjs，用假 AI；不開瀏覽器、不經伺服器。
// 用法：node minutes-run-test.mjs <原型資料夾> <輸出資料夾> <port（不使用）>
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { assertTestOut } from '../lib/out-guard.mjs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { writeAdapters } from '../lib/adapters.mjs';
import { certifyDirect } from '../lib/testkit.mjs';

const [PROTO, OUT] = process.argv.slice(2);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const { oldInstall } = await import(pathToFileURL(path.join(HERE, '..', 'fixtures', 'old-install.mjs')).href);
const imp = file => import(pathToFileURL(path.join(PROTO, file)).href);
const lib = await imp('ask-lib.mjs');
const minutes = await imp('minutes-lib.mjs');
const transcript = await imp('transcript-lib.mjs');
const sheetConfirm = await imp('sheet-confirm.mjs');
const results = [];
const ok = (name, pass, info = null) => { results.push({ name, pass: !!pass, info }); console.log((pass ? 'PASS ' : 'FAIL ') + name + (pass ? '' : '  ' + JSON.stringify(info).slice(0, 700))); };
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const assumptionsOf = page => {
  const assumptions = page && page.detail && page.detail.assumptions;
  return Array.isArray(assumptions) ? assumptions : Array.isArray(assumptions && assumptions.items) ? assumptions.items : [];
};
const zeroAssumptionsSection = markdown => {
  const start = markdown.indexOf('## Zero 假設（未證實）');
  if (start < 0) return '';
  const next = markdown.indexOf('\n## ', start + 1);
  return markdown.slice(start, next < 0 ? undefined : next);
};
let seq = 0;

assertTestOut(OUT); fs.mkdirSync(OUT, { recursive: true });
const adapters = writeAdapters(path.join(OUT, 'adapters'));
const fake = read(adapters.fake);
fake.args = [path.join(HERE, '..', 'lib', 'fake-ai.mjs')];
const ADAPTER = path.join(OUT, 'adapters', 'minutes-fake.json');
fs.writeFileSync(ADAPTER, JSON.stringify(fake, null, 2));

async function world(name, legacy = false) {
  const root = path.join(OUT, String(++seq).padStart(2, '0') + '-' + name), data = path.join(root, 'data');
  fs.mkdirSync(path.join(data, 'company'), { recursive: true });
  fs.mkdirSync(path.join(data, 'ledger'), { recursive: true });
  oldInstall(data, PROTO);
  const env = { ...process.env, SOS_DATA: data, SOS_ADAPTER: ADAPTER, SOS_NO_OPEN: '1', CZ_NO_WELCOME: '1', ...(legacy ? { SOS_SHEETS: '0' } : {}) };
  const shell = (...a) => spawnSync(process.execPath, [path.join(PROTO, 'run.mjs'), ...a], { cwd: PROTO, env, encoding: 'utf8', timeout: 120000 });
  // 先讓外殼由舊安裝同步帳本（未認證 → 只同步帳本，不開工；做法同 roles-run-test）；認證後才會開假 AI。
  shell('--type', 'rhythm', '--trigger', 'manual');
  // 同步時外殼放上的深化站點、每週訪問題：清走，免得干擾本測試的題包
  for (const d of ['asks', path.join('ledger', 'answers')]) { try { for (const f of fs.readdirSync(path.join(data, d))) fs.rmSync(path.join(data, d, f), { force: true }); } catch { } }
  await certifyDirect(data, PROTO, ADAPTER);
  const stateFile = path.join(data, 'ledger', 'state.json');
  const state = () => read(stateFile);
  const save = value => fs.writeFileSync(stateFile, JSON.stringify(value, null, 2));
  const s = state();
  s.company = s.company || {}; s.company.actors = [{ id: 'pc-1', name: '陳經理', kind: 'partner', role: '採購' }];
  s.interviews = { ...(s.interviews || {}), nextOn: '2099-01-01' };
  s.peopleSync = { for: 'test' }; s.rolesSync = { for: 'test' }; save(s);
  process.env.SOS_DATA = data;
  const DIR = lib.dataDirs(PROTO);
  return { data, DIR, shell, state, save, mode: text => fs.writeFileSync(path.join(data, 'fake-mode.txt'), text + '\n') };
}

function meeting(W, suffix = String(seq).padStart(3, '0')) {
  const id = `m-2026-11-10-100000-${suffix}`;
  const text = [
    '00:01  Speaker 1', '我們會先核對首批數量。', '',
    '00:12  Speaker 2', '我會在下星期提供資料。', '',
    '00:24  Speaker 1', '請你確認負責人。', '',
    '00:36  Speaker 2', '首批大概二百件。', '',
    '00:48  Speaker 1', '完成後再回覆。', ''
  ].join('\n');
  const folder = minutes.sourceDir(W.DIR, id); fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'transcript.md'), text);
  minutes.createMinutes(W.DIR, { id, state: 'speakers', title: '首批安排', meetingDate: '2026-11-10', sources: [{ name: '逐字稿.txt', text: `ledger/minutes/${id}/transcript.md`, chars: text.length }], labels: [{ label: 'Speaker 1' }, { label: 'Speaker 2' }], suggest: { state: 'running', items: {} }, speakers: {}, version: 1, versions: [], inputId: '', error: '' });
  return { id, text };
}
// 0.44.0 按日期逐項判斷：正常使用時伺服器必定在事件筆記機讀區寫明 date；沒有日期的事件屬「日期屬假定」，AI 建議改為維持現有。
// 本測試的場景是「有日期、先後清楚」的正常使用：事件筆記預設 2026-11-10（新會議），舊會議另傳 2026-11-03；同一會議的修訂版沿用同一日期。
const EVENT_DAY = '2026-11-10', OLD_MEETING_DAY = '2026-11-03';
function withDate(body, date) {
  const blocks = [...String(body).matchAll(/```json\n([\s\S]*?)\n```/g)];
  if (blocks.length === 1) return body.replace(blocks[0][0], '```json\n' + JSON.stringify({ date, ...JSON.parse(blocks[0][1]) }) + '\n```');
  return body + '\n\n```json\n' + JSON.stringify({ date }) + '\n```';
}
function note(W, id, type, body = '', date = EVENT_DAY) {
  fs.mkdirSync(W.DIR.inbox, { recursive: true });
  const text = type === 'event' || type === 'doc' ? withDate(body, date) : body;
  fs.writeFileSync(path.join(W.DIR.inbox, `${id}-note-${type}.md`), `kind: note\ntype: ${type}\nat: ${lib.localIso()}\n\n${text}`);
}
function runs(W) { try { return read(path.join(W.DIR.ledger, 'status.json')).runs || []; } catch { return []; } }
function latest(W) { return runs(W)[0] || null; }
function answer(W, pack, pick, include = () => true) {
  const answers = pack.questions.filter(include).map(q => {
    const value = pick ? pick(q) : q.value;
    if (pack.type === 'changeList') if (q.kind === 'money') return { id: q.id, value };
    if (value && typeof value === 'object') return { id: q.id, value: value.choice, ...value };
    if (value === 'skip') return { id: q.id, value: 'skip', choice: 'skip' };
    if (value !== q.value) return { id: q.id, value: 'edit', choice: 'edit', to: q.row?.kind === 'followUp' && typeof q.row.to === 'object' ? { ...q.row.to, date: value } : value };
    return { id: q.id, value: 'accept', choice: 'accept' };
    return { id: q.id, value, ai: q.value, changed: false };
  });
  const machine = { format: 'startup-os.ask-reply/0.1', pack: pack.id, confirmedAt: lib.localIso(), batch: answers.map(a => a.id), answers, ...(pack.type === 'changeList' ? { sheet: { basisDate: pack.sheet.basisDate, basisAssumed: pack.sheet.basisAssumed } } : {}) };
  const head = ['kind: ask-answer', 'ref: ' + pack.id, 'option: confirm', 'rev: 1', 'hash: ' + (lib.packHash ? lib.packHash(pack) : lib.fnv(JSON.stringify(pack))), 'batch: false', 'shownAt: ' + lib.localIso()];
  fs.mkdirSync(W.DIR.replies, { recursive: true });
  fs.writeFileSync(path.join(W.DIR.replies, `${Date.now()}-ask-answer-${pack.id}.md`), head.join('\n') + '\n\n# 答案\n\n```json\n' + JSON.stringify(machine) + '\n```\n');
  return W.shell();
}
function packs(W) { try { return fs.readdirSync(W.DIR.asks).filter(f => f.endsWith('.json')).map(f => read(path.join(W.DIR.asks, f))); } catch { return []; } }

try {
  // 講者建議：合格、伺服器期間寫入 speakers 不被外殼蓋掉、壞 actorId／quote 退為 unknown。
  const A = await world('speakers'); const ma = meeting(A, '001');
  minutes.patchMinutes(A.DIR, ma.id, { speakers: { 'Speaker 1': { kind: 'founder', name: '我' } } }, { who: 'server', from: 'speakers' });
  note(A, ma.id, 'minutes-speakers'); A.shell();
  let rec = minutes.readMinutes(A.DIR, ma.id);
  ok('講者建議合格：suggest.done，並保留伺服器期間寫入的 speakers', rec.suggest.state === 'done' && rec.suggest.items['Speaker 1'].kind === 'founder' && rec.suggest.items['Speaker 2'].actorId === 'pc-1' && rec.speakers['Speaker 1'].name === '我', rec);
  const B = await world('speakers-bad'); const mb = meeting(B, '002'); B.mode('minutes-speakers:bad'); note(B, mb.id, 'minutes-speakers'); B.shell();
  rec = minutes.readMinutes(B.DIR, mb.id);
  ok('不在名單的 actorId 或非原文 quote：外殼改為 unknown', Object.values(rec.suggest.items).every(item => item.kind === 'unknown'), rec.suggest);
  const C = await world('speakers-fail'); const mc = meeting(C, '003'); C.mode('minutes-speakers:fail'); note(C, mc.id, 'minutes-speakers'); C.shell();
  rec = minutes.readMinutes(C.DIR, mc.id);
  ok('講者建議 AI 失敗：suggest.state 為 failed', rec.suggest.state === 'failed', rec.suggest);

  // 草稿：固定結構、草稿檔、雜湊與說明行；壞模式修正一次後仍失敗。
  const aConfirmedFile = path.join(A.DIR.ledger, 'confirmed.json'), aConfirmed = read(aConfirmedFile);
  aConfirmed.values['canvas-value'] = '星塵慢烘禮盒'; delete aConfirmed.values['canvas-partners'];
  fs.writeFileSync(aConfirmedFile, JSON.stringify(aConfirmed, null, 2));
  const aPageFile = path.join(A.DIR.company, 'page.json'), aPage = read(aPageFile);
  aPage.detail.reading.find(field => field.id === 'canvas-partners').value = '銀杏速遞行';
  fs.writeFileSync(aPageFile, JSON.stringify(aPage, null, 2));
  const aState = A.state(); aState.company.actors[0].aliases = ['北角陳記', '', '   ', aState.company.actors[0].name, 123, '甲1', '甲2', '甲3', '甲4', '甲5', '甲6']; A.save(aState);
  minutes.patchMinutes(A.DIR, ma.id, { speakers: { 'Speaker 1': { kind: 'founder', name: '我' }, 'Speaker 2': { kind: 'actor', actorId: 'pc-1', name: '陳經理' } }, state: 'drafting' }, { who: 'server', from: 'speakers' });
  note(A, ma.id, 'minutes-draft'); A.shell(); rec = minutes.readMinutes(A.DIR, ma.id);
  const draft = rec.file && fs.readFileSync(path.join(minutes.minutesDir(PROTO, A.DIR), rec.file), 'utf8');
  // 0.44.0 會議紀錄改版（brief-m1 第 2.2 節）：說明行數目由程式按正文重寫，不寫死數目；核對說明行數目等於正文實際的 ⚠️／✏️ 數目
  const legendM = draft && /^>\s*⚠️ 不肯定，請核對（共\s*(\d+)\s*處）　✏️ 待你補充（共\s*(\d+)\s*處）\s*$/m.exec(draft);
  const bodyOf = draft ? draft.split(/\r?\n/).filter(line => !/^>\s*⚠️ 不肯定，請核對/.test(line)).join('\n') : '';
  const bodyWarn = bodyOf.split('⚠️').length - 1, bodyFill = bodyOf.split('✏️').length - 1;
  ok('草稿合格：ready、檔案、hash 與標示說明行齊全（說明行數目等於正文實際的 ⚠️／✏️ 數目）', rec.state === 'ready' && !!draft && rec.hash === minutes.sha256(draft) && !!legendM && Number(legendM[1]) === bodyWarn && Number(legendM[2]) === bodyFill && transcript.marks(draft).length === bodyWarn + bodyFill, { rec, legend: legendM && legendM[0], bodyWarn, bodyFill, marks: draft && transcript.marks(draft) });
  const aRun = latest(A), aSandbox = aRun && path.join(A.DIR.sandbox, aRun.id), aNames = aSandbox && path.join(aSandbox, 'company-names.md');
  ok('M1 已確認公司概覽名稱清單寫入草稿資料夾，包含公司及十二格的確認值', !!aNames && fs.existsSync(aNames) && fs.readFileSync(aNames, 'utf8').includes('月月鮮烘') && fs.readFileSync(aNames, 'utf8').includes('星塵慢烘禮盒'), aRun);
  ok('M2 名稱清單不退回頁面原值，且草稿資料夾沒有完整公司概覽', !!aNames && !fs.readFileSync(aNames, 'utf8').includes('銀杏速遞行') && !fs.existsSync(path.join(aSandbox, 'confirmed-page.md')), aSandbox);
  ok('M3 草稿工作說明列出公司名稱清單', !!aSandbox && fs.readFileSync(path.join(aSandbox, 'task-seen.md'), 'utf8').includes('company-names.md'), aSandbox);
  const aInput = aSandbox && fs.readFileSync(path.join(aSandbox, 'minutes-input.md'), 'utf8'), aRoster = (aInput && aInput.match(/^- 聯絡人：(.*)$/m) || [])[1] || '';
  const aAliases = ((aRoster.match(/陳經理（(?:[^；）]*；)?別名：([^）]+)）/) || [])[1] || '').split('、').filter(Boolean);
  ok('M6 名單只列有效別名：略過數字、空白及正式名字，並按加入次序保留首五個', !!aInput && !aRoster.includes('123') && aAliases.join('、') === '北角陳記、甲1、甲2、甲3、甲4' && !/(?:別名：|、)\s*(?:、|）)/.test(aRoster), { roster: aRoster, aliases: aAliases });
  const D = await world('draft-bad'); const md = meeting(D, '004');
  minutes.patchMinutes(D.DIR, md.id, { speakers: { 'Speaker 1': { kind: 'founder', name: '我' }, 'Speaker 2': { kind: 'actor', actorId: 'pc-1', name: '陳經理' } }, state: 'drafting' }, { who: 'server', from: 'speakers' });
  D.mode('minutes-draft:bad'); note(D, md.id, 'minutes-draft'); D.shell(); rec = minutes.readMinutes(D.DIR, md.id);
  // 0.44.0 會議紀錄改版（brief-m1 第 2.3 節）：修正後仍缺節，一律由 fixMinutes 補好再存；登記檔 ready，缺的節補「沒有」
  const dDraft = rec.file ? fs.readFileSync(path.join(minutes.minutesDir(PROTO, D.DIR), rec.file), 'utf8') : '';
  const dHeads = dDraft.split(/\r?\n/).map(l => (/^##\s+(.+?)\s*$/.exec(l) || [])[1]).filter(Boolean);
  // 假 AI「bad」模式刪去的是「下次會議」一節（與 minutes-missing-section 相同）
  const dUndecided = (() => { const lines = dDraft.split(/\r?\n/), i = lines.findIndex(l => /^##\s+下次會議\s*$/.test(l)); if (i < 0) return ''; const rest = lines.slice(i + 1), j = rest.findIndex(l => /^##\s+/.test(l)); return (j < 0 ? rest : rest.slice(0, j)).join('\n'); })();
  const V2_HEADS = ['會議資料', '參加者', '議題及討論要點', '已發生的事實', '對方的說法及承諾', '雙方決定', '待辦', '未定事項', '下次會議', '改動清單'];
  ok('草稿連修正一次仍缺節：由程式補好存檔，登記檔 ready，十節齊全，缺的節為「沒有」', rec.state === 'ready' && JSON.stringify(dHeads) === JSON.stringify(V2_HEADS) && /^-\s*沒有\s*$/m.test(dUndecided), { state: rec.state, error: rec.error, headings: dHeads, undecided: dUndecided });
  const dRun = latest(D), dSandbox = dRun && path.join(D.DIR.sandbox, dRun.id);
  ok('M4 修正一次沿用同一草稿資料夾，名稱清單及工作說明仍在', !!dSandbox && fs.existsSync(path.join(dSandbox, 'company-names.md')) && fs.readFileSync(path.join(dSandbox, 'task-seen.md'), 'utf8').includes('修正一次') && fs.readFileSync(path.join(dSandbox, 'task-seen.md'), 'utf8').includes('company-names.md'), dRun);
  // 不可自動修正的錯誤（未對照講者）仍令登記檔 failed
  const U = await world('draft-unmapped'); const mu = meeting(U, '008');
  minutes.patchMinutes(U.DIR, mu.id, { speakers: { 'Speaker 1': { kind: 'founder', name: '我' } }, state: 'drafting' }, { who: 'server', from: 'speakers' });
  note(U, mu.id, 'minutes-draft'); U.shell(); rec = minutes.readMinutes(U.DIR, mu.id);
  ok('草稿仍有未對照講者（不可自動修正）：登記檔成為 failed 並寫明原因', rec.state === 'failed' && !!rec.error, rec);
  const M = await world('draft-no-overview'); const mm = meeting(M, '006');
  fs.rmSync(path.join(M.DIR.ledger, 'confirmed.json'), { force: true });
  minutes.patchMinutes(M.DIR, mm.id, { speakers: { 'Speaker 1': { kind: 'founder', name: '我' }, 'Speaker 2': { kind: 'actor', actorId: 'pc-1', name: '陳經理' } }, state: 'drafting' }, { who: 'server', from: 'speakers' });
  note(M, mm.id, 'minutes-draft'); M.shell(); rec = minutes.readMinutes(M.DIR, mm.id);
  const mRun = latest(M), mSandbox = mRun && path.join(M.DIR.sandbox, mRun.id);
  ok('M5 沒有已確認公司概覽仍可完成草稿，且不寫空白名稱清單', rec.state === 'ready' && mRun && mRun.state !== 'failed' && mSandbox && !fs.existsSync(path.join(mSandbox, 'company-names.md')), { rec, run: mRun });
  const P = await world('draft-page-mismatch'); const mp = meeting(P, '007');
  const pConfirmedFile = path.join(P.DIR.ledger, 'confirmed.json'), pConfirmed = read(pConfirmedFile);
  pConfirmed.pageId = 'not-the-current-page'; fs.writeFileSync(pConfirmedFile, JSON.stringify(pConfirmed, null, 2));
  minutes.patchMinutes(P.DIR, mp.id, { speakers: { 'Speaker 1': { kind: 'founder', name: '我' }, 'Speaker 2': { kind: 'actor', actorId: 'pc-1', name: '陳經理' } }, state: 'drafting' }, { who: 'server', from: 'speakers' });
  note(P, mp.id, 'minutes-draft'); P.shell(); rec = minutes.readMinutes(P.DIR, mp.id);
  const pRun = latest(P), pSandbox = pRun && path.join(P.DIR.sandbox, pRun.id);
  ok('M7 已確認頁面編號不符時草稿仍完成，且工作資料夾不寫名稱清單', rec.state === 'ready' && pRun && pRun.state !== 'failed' && pSandbox && !fs.existsSync(path.join(pSandbox, 'company-names.md')), { rec, run: pRun });

  // 定稿附件：五項在同一張確認單，確認前不寫入。
  const E = await world('event-batches');
  const final = ['# 會議紀錄：測試（2026 年 11 月 10 日）', '> ⚠️ 不肯定，請核對（共 1 處）　✏️ 待你補充（共 1 處）', '', '## 已發生的事實', '', '⚠️（數字不確定）對方口頭表示首批約二百件。', '', '## 待辦', '', '- ✏️（請補負責人）確認首批數量。', '- 供應商負責在 2026 年 11 月 24 日寄出首批樣本。', '', '## 改動清單', '', '沒有。', ''].join('\n');
  const eid = 'R20261110-100000-1';
  note(E, eid, 'event', '會議紀錄：測試');
  fs.writeFileSync(path.join(E.DIR.inbox, `${eid}-note-event-file-1-會議紀錄.md`), final);
  E.shell(); let input = E.state().inputs.find(x => x.id === 'in-' + eid); const first = read(path.join(E.DIR.asks, input.packId + '.json'));
  const firstAssumption = first.questions.find(q => q.row?.kind === 'assumption');
  const firstMilestone = first.questions.find(q => q.row?.kind === 'milestone');
  const follows = first.questions.filter(q => q.row?.kind === 'followUp');
  const nextAction = first.questions.find(q => q.row?.kind === 'nextAction');
  ok('定稿事件：一張確認單列齊五行，確認前沒有寫入', first.type === 'changeList' && first.sheet.inputId === input.id && first.questions.length === 5 && (input.effects || []).length === 0, first.questions.map(q => q.row));
  answer(E, first);
  const afterFirst = E.state(); input = afterFirst.inputs.find(x => x.id === 'in-' + eid);
  ok('確認後假設、站點及第一項日程均生效', !!firstAssumption && !!firstMilestone && afterFirst.company.assumptions.find(a => a.id === firstAssumption.row.target)?.grade === firstAssumption.row.to && afterFirst.milestones.find(m => m.id === firstMilestone.row.target)?.state === 'done' && afterFirst.tasks.some(task => task.dueAt === '2026-11-24'), { tasks: afterFirst.tasks.map(t => [t.title, t.dueAt]) });
  ok('同一張單的第二項日程及下一個對外動作均生效', follows.length === 2 && !!nextAction && afterFirst.tasks.some(task => task.dueAt === '2026-12-01') && afterFirst.company.nextExternalAction.text === nextAction.row.to, { tasks: afterFirst.tasks.map(t => [t.title, t.dueAt]), nextAction: afterFirst.company.nextExternalAction });
  ok('五項均已處理、題號唯一，沒有後續包', input.status === 'processed' && input.packId === first.id && !input.pendingEventItems?.length && new Set(first.questions.map(q => q.id)).size === 5 && first.questions.every(q => input.sheetApplied?.[first.id]?.includes(q.id)), { status: input.status, sheetApplied: input.sheetApplied });

  // nextAction 單獨交回時亦有穩定識別碼，不可在已問篩選前被靜默丟棄。
  const H = await world('next-action'); const hid = 'R20261110-100000-next'; H.mode('event:event-next-only'); note(H, hid, 'event', '已定下寄出樣本的下一步。'); H.shell();
  let hInput = H.state().inputs.find(x => x.id === 'in-' + hid), hPack = hInput && read(path.join(H.DIR.asks, hInput.packId + '.json'));
  answer(H, hPack); hInput = H.state().inputs.find(x => x.id === 'in-' + hid);
  ok('nextAction 單獨一項會出題並寫入帳本', hPack?.sheet?.inputId === hInput.id && hPack.questions.some(q => q.row?.kind === 'nextAction') && H.state().company.nextExternalAction.text === '測試：先寄出樣本給對方', { rows: hPack?.questions.map(q => q.row), input: hInput });

  // ✏️ 實際日子／日期待定：AI 自行給的日期不得成為日程。
  const I = await world('unknown-date'); const iid = 'R20261110-100000-date'; I.mode('event:event-minute-unknown-date'); note(I, iid, 'event', '請整理會議紀錄。');
  fs.writeFileSync(path.join(I.DIR.inbox, `${iid}-note-event-file-1-會議紀錄.md`), '# 會議紀錄：測試\n> ⚠️ 不肯定，請核對（共 0 處）　✏️ 待你補充（共 1 處）\n\n## 待辦\n\n- 寄出樣本；✏️（請補實際日子）日期待定。\n'); I.shell();
  const iInput = I.state().inputs.find(x => x.id === 'in-' + iid);
  ok('✏️ 日期待定不保留 AI 提出的具體日程', iInput && iInput.status === 'processed' && !I.state().tasks.some(task => task.dueAt === '2026-11-30'), { input: iInput, tasks: I.state().tasks });

  // 可唯一定位而且原文明確寫出日期時，仍須保留正常的加入日程確認題。
  const K = await world('known-date'); const kid = 'R20261110-100000-known-date'; K.mode('event:event-minute-known-date'); note(K, kid, 'event', '請整理會議紀錄。');
  fs.writeFileSync(path.join(K.DIR.inbox, `${kid}-note-event-file-1-會議紀錄.md`), '# 會議紀錄：測試\n> ⚠️ 不肯定，請核對（共 0 處）　✏️ 待你補充（共 0 處）\n\n## 待辦\n\n- 供應商負責在 2026 年 11 月 30 日寄出樣本。\n'); K.shell();
  const kInput = K.state().inputs.find(x => x.id === 'in-' + kid), kPack = kInput && kInput.packId ? read(path.join(K.DIR.asks, kInput.packId + '.json')) : null;
  ok('可定位且明確日期的日程：仍會出加入日程題', kPack && kPack.questions.length === 1 && kPack.questions[0].row?.kind === 'followUp' && kPack.questions[0].row?.to?.date === '2026-11-30', { input: kInput, pack: kPack });

  // 項目文字出現未對照講者標籤，即使附件本身沒有標籤也必須退回。
  const J = await world('unmapped-item'); const jid = 'R20261110-100000-unmapped-item'; J.mode('event:event-unmapped-item\nevent-repair:event-unmapped-item'); note(J, jid, 'event', '請整理這次事件。'); J.shell();
  const jPack = packs(J).find(pack => pack.sheet?.inputId === 'in-' + jid);
  ok('確認單：未對照講者項目保留為雜項行，沒有更新假設', latest(J)?.state === 'done' && jPack?.questions.some(q => q.row?.kind === 'misc') && !J.state().company.assumptions.some(a => a.sourceId === 'in-' + jid), jPack);
  // 確認單路線不重試；本項驗舊路線。
  const JL = await world('unmapped-item-legacy', true); JL.mode('event:event-unmapped-item\nevent-repair:event-unmapped-item'); note(JL, jid, 'event', '請整理這次事件。'); JL.shell();
  ok('AI 項目 why 含未對照講者：checkEvent 拒絕，沒有問題包', latest(JL)?.state === 'failed' && !packs(JL).some(pack => pack.sheet?.inputId === 'in-' + jid || pack.realEvent?.inputId === 'in-' + jid), latest(JL));

  // 未對照標籤必須阻止事件包；對話同樣只靠附件也走同一守門。
  const F = await world('unmapped'); const fid = 'R20261110-100000-2';
  note(F, fid, 'event', '請整理附件'); fs.writeFileSync(path.join(F.DIR.inbox, `${fid}-note-event-file-1-會議紀錄.md`), final + '\nSpeaker 9：未確認。\n'); F.shell();
  ok('會議紀錄含未對照標籤：checkEvent 拒絕，沒有問題包', latest(F) && latest(F).state === 'failed' && !packs(F).some(pack => pack.sheet?.inputId === 'in-' + fid || pack.realEvent?.inputId === 'in-' + fid), latest(F));

  // 修改版全流程：第一版交出並確認，第二版機讀區以 revisionOf 指向第一件輸入；不可手設舊 inputId。
  const G = await world('revision'); const mg = meeting(G, '005');
  const gs = G.state(); for (const assumption of gs.company.assumptions || []) assumption.grade = 'guess'; G.save(gs);
  minutes.patchMinutes(G.DIR, mg.id, { speakers: { 'Speaker 1': { kind: 'founder', name: '我' }, 'Speaker 2': { kind: 'actor', actorId: 'pc-1', name: '陳經理' } } }, { who: 'server', from: 'speakers' });
  fs.writeFileSync(path.join(minutes.sourceDir(G.DIR, mg.id), 'v1.md'), '# 會議紀錄：首版\n\n首版內容：對方已作出實際行動。\n');
  const oldId = 'R20261110-100000-old'; G.mode('event:event-revision');
  note(G, oldId, 'event', '首版內容\n\n```json\n' + JSON.stringify({ minutes: { id: mg.id, version: 1 } }) + '\n```');
  fs.writeFileSync(path.join(G.DIR.inbox, `${oldId}-note-event-file-1-會議紀錄.md`), '# 會議紀錄：首版\n\n首版內容：對方已作出實際行動。\n'); G.shell();
  let oldInput = G.state().inputs.find(input => input.id === 'in-' + oldId), oldPack = read(path.join(G.DIR.asks, oldInput.packId + '.json'));
  answer(G, oldPack); oldInput = G.state().inputs.find(input => input.id === 'in-' + oldId);
  const affected = oldInput.effects.find(effect => effect.targetKind === 'assumption');
  const gid = 'R20261110-100000-3';
  G.mode('event:event-revision'); note(G, gid, 'event', '修訂內容\n\n```json\n' + JSON.stringify({ minutes: { id: mg.id, version: 2, revisionOf: oldInput.id } }) + '\n```');
  fs.writeFileSync(path.join(G.DIR.inbox, `${gid}-note-event-file-1-會議紀錄.md`), '# 會議紀錄：新版\n\n修訂內容：對方改為只作口頭表示。\n\n修訂內容：另一項建議不屬舊版已寫入事項。\n'); G.shell();
  const revised = G.state().inputs.find(input => input.id === 'in-' + gid), revisedPack = revised && revised.packId ? read(path.join(G.DIR.asks, revised.packId + '.json')) : null;
  ok('修改版只問牽動已寫入項目，並在新輸入保留 previous', affected && revised && revised.minutes.revisionOf === oldInput.id && Array.isArray(revised.previous) && revised.previous.some(entry => /v1\.md$/.test(entry.file)) && revisedPack && revisedPack.questions.length === 1 && revisedPack.sheet?.inputId === revised.id && revisedPack.questions[0].row?.kind === 'assumption' && revisedPack.questions[0].row?.target === affected.targetId, { oldInput, revised, revisedPack });

  // 修改版的跟進事項要按站點／原來源行對應上一版，而非用會改動的日期或文字作識別。
  async function revisedFollowUp(name, mode, before, after, pickOld) {
    const W = await world(name), mt = meeting(W);
    const oldRef = 'R20261110-100000-' + name + '-old'; W.mode('event:' + mode);
    note(W, oldRef, 'event', '首版\n\n```json\n' + JSON.stringify({ minutes: { id: mt.id, version: 1 } }) + '\n```');
    fs.writeFileSync(path.join(minutes.sourceDir(W.DIR, mt.id), 'v1.md'), before);
    fs.writeFileSync(path.join(W.DIR.inbox, `${oldRef}-note-event-file-1-會議紀錄.md`), before); W.shell();
    let oldInput = W.state().inputs.find(input => input.id === 'in-' + oldRef), oldPack = read(path.join(W.DIR.asks, oldInput.packId + '.json'));
    answer(W, oldPack, pickOld); oldInput = W.state().inputs.find(input => input.id === 'in-' + oldRef);
    const oldTasks = W.state().tasks;
    const newRef = 'R20261110-100000-' + name + '-new'; W.mode('event:' + mode);
    note(W, newRef, 'event', '修訂版\n\n```json\n' + JSON.stringify({ minutes: { id: mt.id, version: 2, revisionOf: oldInput.id } }) + '\n```');
    fs.writeFileSync(path.join(W.DIR.inbox, `${newRef}-note-event-file-1-會議紀錄.md`), after); W.shell();
    const revisedInput = W.state().inputs.find(input => input.id === 'in-' + newRef), revisedPack = revisedInput && revisedInput.packId ? read(path.join(W.DIR.asks, revisedInput.packId + '.json')) : null;
    return { W, oldInput, oldPack, oldTasks, revisedInput, revisedPack };
  }
  const dateChange = await revisedFollowUp('rev-date', 'event-revision-followup-date', '# 會議紀錄：首版\n\n- 供應商負責在 2026 年 11 月 20 日寄出樣本。\n', '# 會議紀錄：修訂版\n\n- 供應商負責在 2026 年 11 月 27 日寄出樣本。\n');
  const dateQuestion = dateChange.revisedPack && dateChange.revisedPack.questions[0];
  const sourceRows = dateChange.oldPack.questions.filter(q => q.row?.kind === 'followUp' && q.row.op === 'add');
  ok('會議跟進行及確認後日程保留相同會議來源與原文行', sourceRows.length > 0 && sourceRows.every(q => q.row.to.minutesSource?.id === dateChange.oldInput.minutes.id && !!q.row.to.minutesSource.line && dateChange.oldTasks.some(t => t.id === 'fu-' + dateChange.oldInput.id + '-' + q.id && t.minutesSource?.id === q.row.to.minutesSource.id && t.minutesSource?.line === q.row.to.minutesSource.line)), sourceRows.map(q => q.row.to));
  ok('修改待辦日期：仍會出修訂確認題', dateQuestion?.row?.kind === 'followUp' && dateQuestion.row.field === 'dueAt' && dateQuestion.row.from === '2026-11-20' && dateQuestion.row.to === '2026-11-27' && dateQuestion.row.target !== 'new', { input: dateChange.revisedInput, pack: dateChange.revisedPack });
  answer(dateChange.W, dateChange.revisedPack);
  const dateTasks = dateChange.W.state().tasks.filter(task => task && task.title === '寄出樣本');
  ok('同意修改日期後：原有日程更新，不新增重複項目', dateTasks.length === 1 && dateTasks[0].dueAt === '2026-11-27', dateTasks);

  const textChange = await revisedFollowUp('rev-text', 'event-revision-followup-text', '# 會議紀錄：首版\n\n- 供應商負責寄出樣本。\n', '# 會議紀錄：修訂版\n\n- 供應商負責預約試用。\n');
  const textQuestion = textChange.revisedPack?.questions.find(q => q.row?.field === 'title');
  ok('修改待辦文字：仍會出修訂確認題', textQuestion?.row?.from === '寄出樣本' && textQuestion.row.to === '預約試用', { input: textChange.revisedInput, pack: textChange.revisedPack });

  const unrelated = await revisedFollowUp('rev-unrelated', 'event-revision-followup-unrelated', '# 會議紀錄：首版\n\n- 供應商負責在 2026 年 11 月 20 日寄出樣本。\n- 備註：首版。\n', '# 會議紀錄：修訂版\n\n- 供應商負責在 2026 年 11 月 20 日寄出樣本。\n- 備註：只改這一句。\n');
  ok('不相關文字修改：不出題，修改版標為已處理', unrelated.revisedInput && unrelated.revisedInput.status === 'processed' && !unrelated.revisedPack, { input: unrelated.revisedInput });

  // 前面插入空行不會把同站另一項待辦當成修訂目標。
  const shifted = await revisedFollowUp('rev-shift', 'event-revision-followup-shift', '# 會議紀錄：首版\n\n- 供應商負責在 2026 年 11 月 20 日寄出樣本。\n- 供應商負責在 2026 年 11 月 21 日回覆報價。\n', '# 會議紀錄：修訂版\n\n\n- 供應商負責在 2026 年 11 月 27 日寄出樣本。\n- 供應商負責在 2026 年 11 月 21 日回覆報價。\n');
  const shiftedQuestion = shifted.revisedPack && shifted.revisedPack.questions[0];
  answer(shifted.W, shifted.revisedPack);
  const shiftedTasks = shifted.W.state().tasks.filter(task => task && /^(寄出樣本|回覆報價)$/.test(task.title));
  ok('插入空行後只更新寄出樣本：同站回覆報價不被覆寫、沒有重複日程', shiftedQuestion && shifted.revisedPack.questions.length === 1 && shiftedQuestion.row?.kind === 'followUp' && shiftedQuestion.row.target !== 'new' && shiftedQuestion.row.field === 'dueAt'
    && shiftedTasks.filter(task => task.title === '寄出樣本').length === 1 && shiftedTasks.find(task => task.title === '寄出樣本').dueAt === '2026-11-27'
    && shiftedTasks.filter(task => task.title === '回覆報價').length === 1 && shiftedTasks.find(task => task.title === '回覆報價').dueAt === '2026-11-21', shiftedTasks);

  // 最後核對必修：兩項之間原有空行，再在修改行前插入空行，修訂題不可消失（空行不作對齊錨點）
  const blankShift = await revisedFollowUp('rev-blank', 'event-revision-followup-shift', '# 會議紀錄：首版\n\n- 供應商負責在 2026 年 11 月 20 日寄出樣本。\n\n- 供應商負責在 2026 年 11 月 21 日回覆報價。\n', '# 會議紀錄：修訂版\n\n\n- 供應商負責在 2026 年 11 月 27 日寄出樣本。\n\n- 供應商負責在 2026 年 11 月 21 日回覆報價。\n');
  const blankQuestion = blankShift.revisedPack && blankShift.revisedPack.questions[0];
  if (blankShift.revisedPack) answer(blankShift.W, blankShift.revisedPack);
  const blankTasks = blankShift.W.state().tasks.filter(task => task && /^(寄出樣本|回覆報價)$/.test(task.title));
  ok('原有空行再加空行：仍出一條修訂題，同意後只更新寄出樣本', !!blankQuestion && blankShift.revisedPack.questions.length === 1 && blankQuestion.row?.kind === 'followUp' && blankQuestion.row.target !== 'new' && blankQuestion.row.field === 'dueAt'
    && blankTasks.filter(task => task.title === '寄出樣本').length === 1 && blankTasks.find(task => task.title === '寄出樣本').dueAt === '2026-11-27'
    && blankTasks.find(task => task.title === '回覆報價').dueAt === '2026-11-21', { pack: blankShift.revisedPack && blankShift.revisedPack.questions.map(q => q.ask), tasks: blankTasks });

  // 最後核對必修：上一版拒絕「寄出樣本」、只接受同站「回覆報價」；修訂版把寄樣改為 27 日，不可改到報價日程
  const notAdd = q => { if (q.row) return 'skip'; const keep = (q.options || []).find(o => !(o.apply && o.apply.op === 'addFollowUp')); return keep ? keep.text : q.value; };
  const rejected = await revisedFollowUp('rev-rejected', 'event-revision-followup-shift', '# 會議紀錄：首版\n\n- 供應商負責在 2026 年 11 月 20 日寄出樣本。\n- 供應商負責在 2026 年 11 月 21 日回覆報價。\n', '# 會議紀錄：修訂版\n\n- 供應商負責在 2026 年 11 月 27 日寄出樣本。\n- 供應商負責在 2026 年 11 月 21 日回覆報價。\n', q => /寄出樣本/.test(q.ask || '') ? notAdd(q) : q.value);
  const rejectedBefore = rejected.W.state().tasks.filter(task => task && task.title === '回覆報價').map(task => task.id + ':' + task.dueAt).join();
  if (rejected.revisedPack) answer(rejected.W, rejected.revisedPack);
  const rejectedTasks = rejected.W.state().tasks.filter(task => task && /^(寄出樣本|回覆報價)$/.test(task.title));
  ok('上一版拒絕寄樣、只接受報價：修訂版改寄樣日期不會改到報價日程', rejectedTasks.filter(task => task.title === '回覆報價').length === 1 && rejectedTasks.find(task => task.title === '回覆報價').dueAt === '2026-11-21' && rejectedTasks.filter(task => task.title === '回覆報價').map(task => task.id + ':' + task.dueAt).join() === rejectedBefore
    && !(rejected.revisedPack && rejected.revisedPack.questions.some(q => q.row?.kind === 'followUp' && rejectedBefore.includes(q.row.target))), { tasks: rejectedTasks, pack: rejected.revisedPack && rejected.revisedPack.questions.map(q => q.ask) });

  // 最後核對必修：下一個對外動作改動後，修訂題要能真正更新（不是只有「維持」）
  const nextRev = await revisedFollowUp('rev-next', 'event-revision-next', '# 會議紀錄：首版\n\n下一步：先寄出樣本給對方。\n', '# 會議紀錄：修訂版\n\n下一步：先為對方預約試用。\n');
  const nextQ = nextRev.revisedPack && nextRev.revisedPack.questions.find(q => q.row?.kind === 'nextAction');
  if (nextRev.revisedPack) answer(nextRev.W, nextRev.revisedPack);
  const nextNow = (nextRev.W.state().company || {}).nextExternalAction || {};
  ok('下一個對外動作的修訂題可更新，答「採用」後改為新動作', !!nextQ && /預約試用/.test(String(nextNow.text || '')), { pack: nextRev.revisedPack && nextRev.revisedPack.questions.map(q => ({ ask: q.ask, ops: (q.options || []).map(o => o.apply && o.apply.op) })), nextAction: nextNow });

  // 沒有站點時也以來源行內容對齊，不可依行號丟掉這一項。
  const noStation = await revisedFollowUp('rev-no-station', 'event-revision-followup-no-station', '# 會議紀錄：首版\n\n- 供應商負責在 2026 年 11 月 20 日寄出樣本。\n', '# 會議紀錄：修訂版\n\n- 供應商負責在 2026 年 11 月 27 日寄出樣本。\n');
  const noStationQuestion = noStation.revisedPack && noStation.revisedPack.questions[0];
  answer(noStation.W, noStation.revisedPack);
  const noStationTasks = noStation.W.state().tasks.filter(task => task && task.title === '寄出樣本');
  ok('沒有站點的日期修改仍正確對應，不會丟失或重複日程', noStationQuestion && noStationQuestion.row?.kind === 'followUp' && noStationQuestion.row.target !== 'new' && noStationQuestion.row.field === 'dueAt'
    && noStationTasks.length === 1 && noStationTasks[0].dueAt === '2026-11-27', noStationTasks);

  // 主線 2026-11-14 裁決：確認單必答保護；自動配對修訂延 0.46.0。
  const multi = await revisedFollowUp('rev-multi', 'event-revision-followup-multi', '# 會議紀錄：首版\n\n- 供應商負責在 2026 年 11 月 20 日寄出樣本。\n- 供應商負責在 2026 年 11 月 21 日回覆報價。\n', '# 會議紀錄：修訂版\n\n- 供應商負責在 2026 年 11 月 27 日寄出樣本。\n- 供應商負責在 2026 年 11 月 28 日回覆報價。\n');
  const multiTasks = multi.W.state().tasks.filter(task => task && /^(寄出樣本|回覆報價)$/.test(task.title));
  const multiPlan = multi.revisedPack && sheetConfirm.sheetPlan(multi.revisedPack, { answers: {} }, multi.W.state(), { moneyOptions: [lib.NAMES.ui.mnyConfirm, lib.NAMES.ui.mnyReject] });
  ok('同區塊兩行修改不猜配：相關行必答，確認前帳本未改', multi.revisedPack?.questions.length === 2
    && multi.revisedPack.questions.every(q => q.sameThing || (q.row?.kind === 'followUp' && q.row.op === 'update'))
    && multi.revisedPack.questions.every(q => multiPlan.missingRequired.includes(q.id)) && !sheetConfirm.sheetConfirmable(multiPlan)
    && JSON.stringify(multi.W.state().tasks) === JSON.stringify(multi.oldTasks)
    && multiTasks.filter(task => task.title === '寄出樣本').length === 1 && multiTasks.find(task => task.title === '寄出樣本').dueAt === '2026-11-20'
    && multiTasks.filter(task => task.title === '回覆報價').length === 1 && multiTasks.find(task => task.title === '回覆報價').dueAt === '2026-11-21', { pack: multi.revisedPack, plan: multiPlan, tasks: multiTasks });

  // 主線 2026-11-14 裁決：確認單必答保護；自動配對修訂延 0.46.0。
  const tasksBefore = JSON.stringify(multi.W.state().tasks);
  if (multi.revisedPack?.questions.length === 2) answer(multi.W, multi.revisedPack, () => 'skip', q => q.id === multi.revisedPack.questions[0].id);
  const multiAfter = multi.W.state(), multiInput = multiAfter.inputs.find(input => input.id === (multi.revisedInput || {}).id) || {};
  const multiStore = multi.revisedPack && lib.loadAnswers(multi.W.DIR, multi.revisedPack.id);
  const partialPlan = multi.revisedPack && sheetConfirm.sheetPlan(multi.revisedPack, multiStore, multiAfter, { moneyOptions: [lib.NAMES.ui.mnyConfirm, lib.NAMES.ui.mnyReject] });
  ok('只答部分行：未答必答行仍待處理，原日程不變', multi.revisedPack?.questions.length === 2 && partialPlan.missingRequired.includes(multi.revisedPack.questions[1].id)
    && !sheetConfirm.sheetConfirmable(partialPlan) && multiInput.status === 'awaitingFounder' && JSON.stringify(multiAfter.tasks) === tasksBefore,
    { tasks: multiAfter.tasks, status: multiInput.status, plan: partialPlan });

  // 第六輪必修：下一個對外動作修訂題自行填寫新內容，要寫入，不可只記「維持不變」
  const nextOwn = await revisedFollowUp('rev-next-own', 'event-revision-next', '# 會議紀錄：首版\n\n下一步：先寄出樣本給對方。\n', '# 會議紀錄：修訂版\n\n下一步：先為對方預約試用。\n');
  const ownQ = nextOwn.revisedPack && nextOwn.revisedPack.questions.find(q => q.row?.kind === 'nextAction');
  if (nextOwn.revisedPack) answer(nextOwn.W, nextOwn.revisedPack, q => ownQ && q.id === ownQ.id ? '先約對方試飲新豆' : q.value);
  const ownNow = (nextOwn.W.state().company || {}).nextExternalAction || {};
  ok('下一個對外動作修訂題自行填寫：以填寫內容作為新的下一個對外動作', !!ownQ && ownNow.text === '先約對方試飲新豆', { nextAction: ownNow });

  // 真實 AI 走查發現：創辦人只改待辦一行的日期，AI 沿用其他段落的舊日期或不交回事項，修改就被沉默忽略。外殼保底不可沉默。
  const baseText = '# 會議紀錄：首版\n\n## 雙方決定\n\n雙方決定：供應商在 2026 年 11 月 20 日前寄出樣本。\n\n## 待辦\n\n- 供應商負責在 2026 年 11 月 20 日寄出樣本。\n';
  const movedText = baseText.replace('# 會議紀錄：首版', '# 會議紀錄：修訂版').replace('- 供應商負責在 2026 年 11 月 20 日寄出樣本。', '- 供應商負責在 2026 年 11 月 27 日寄出樣本。');
  const sampleTasks = W => W.state().tasks.filter(task => task && task.title === '寄出樣本');
  const silent = await revisedFollowUp('rev-silent', 'event-revision-silent', baseText, movedText);
  const silentFirst = sampleTasks(silent.W)[0] || {}, silentQs = (silent.revisedPack || {}).questions || [];
  ok('修訂版 AI 沒有交回事項：外殼按改動行出一條日期修訂題（精確日程編號），同一行的下一步在回饋寫明沒有自動更新',
    silentQs.length === 1 && silentQs[0].row?.from === '2026-11-20' && silentQs[0].row?.to === '2026-11-27' && silentQs[0].row?.target === silentFirst.id
    && ((silent.revisedInput || {}).effects || []).some(effect => /下一個對外動作.*沒有自動更新/.test(effect.change || '')), { tasks: sampleTasks(silent.W), pack: silentQs.map(q => q.ask), effects: (silent.revisedInput || {}).effects });
  if (silent.revisedPack) answer(silent.W, silent.revisedPack);
  const silentAfter = sampleTasks(silent.W);
  ok('同意保底修訂題：同一項日程改為 27 日，沒有新增', silentAfter.length === 1 && silentAfter[0].id === silentFirst.id && silentAfter[0].dueAt === '2026-11-27', silentAfter);
  const silentEffects = ((silent.W.state().inputs || []).find(input => input.id === (silent.revisedInput || {}).id) || {}).effects || [];
  ok('同意後回饋寫「已更新日程」而不是「已加入日程」', silentEffects.some(effect => /^已更新日程：11 月 27 日/.test(effect.change || '') && effect.targetId === silentFirst.id) && !silentEffects.some(effect => /^已加入日程/.test(effect.change || '')), silentEffects);

  const stale = await revisedFollowUp('rev-stale', 'event-revision-stale', baseText, movedText);
  const staleQs = (stale.revisedPack || {}).questions || [];
  const sandboxes = fs.readdirSync(path.join(stale.W.data, 'sandbox')).map(d => path.join(stale.W.data, 'sandbox', d, 'event.md')).filter(f => fs.existsSync(f)).map(f => fs.readFileSync(f, 'utf8'));
  const toldAi = sandboxes.find(md => md.includes('修訂版')) || '';
  ok('修改版交給 AI 時寫明第幾版及改動行（舊行→新行）', /創辦人修改後的第 2 版/.test(toldAi) && toldAi.includes('「- 供應商負責在 2026 年 11 月 20 日寄出樣本。」改為「- 供應商負責在 2026 年 11 月 27 日寄出樣本。」'), toldAi.slice(0, 900));
  ok('AI 沿用舊日期並引用未改動的行：仍出一條日期修訂題，不會沉默', staleQs.length === 1 && staleQs[0].row?.from === '2026-11-20' && staleQs[0].row?.to === '2026-11-27', staleQs.map(q => q.ask));
  if (stale.revisedPack) answer(stale.W, stale.revisedPack, q => q.row ? 'skip' : ((q.options || []).find(o => !(o.apply && o.apply.op === 'addFollowUp')) || {}).text || q.value);
  const staleAfter = sampleTasks(stale.W);
  ok('保底修訂題答「不更新」：日程維持 20 日，沒有新增', staleAfter.length === 1 && staleAfter[0].dueAt === '2026-11-20', staleAfter);

  // 第二次修改：第二版正常更新到 27 日；第三版改為 30 日而 AI 不交回事項，仍按日程記下的來源行出題，同意後仍是同一項
  const chain = await revisedFollowUp('rev-chain', 'event-revision-chain', baseText, movedText);
  const chainFirst = sampleTasks(chain.W)[0] || {};
  if (chain.revisedPack) answer(chain.W, chain.revisedPack);
  const thirdText = movedText.replace('# 會議紀錄：修訂版', '# 會議紀錄：第三版').replace('2026 年 11 月 27 日寄出樣本。', '2026 年 11 月 30 日寄出樣本。');
  const chainMt = chain.revisedInput.minutes.id, thirdRef = 'R20261110-100000-rev-chain-third';
  fs.writeFileSync(path.join(minutes.sourceDir(chain.W.DIR, chainMt), 'v2.md'), movedText);
  chain.W.mode('event:event-revision-chain');
  note(chain.W, thirdRef, 'event', '第三版\n\n```json\n' + JSON.stringify({ minutes: { id: chainMt, version: 3, revisionOf: chain.revisedInput.id } }) + '\n```');
  fs.writeFileSync(path.join(chain.W.DIR.inbox, `${thirdRef}-note-event-file-1-會議紀錄.md`), thirdText); chain.W.shell();
  const thirdInput = chain.W.state().inputs.find(input => input.id === 'in-' + thirdRef) || {}, thirdPack = thirdInput.packId ? read(path.join(chain.W.DIR.asks, thirdInput.packId + '.json')) : null;
  const thirdQs = (thirdPack || {}).questions || [];
  ok('第三版（AI 不交回事項）：仍出一條日期修訂題，對應最初的同一項日程', sampleTasks(chain.W).length === 1 && sampleTasks(chain.W)[0].dueAt === '2026-11-27' && thirdQs.length === 1 && thirdQs[0].row?.from === '2026-11-27' && thirdQs[0].row?.to === '2026-11-30' && thirdQs[0].row?.target === chainFirst.id, { tasks: sampleTasks(chain.W), pack: thirdQs.map(q => q.ask) });
  if (thirdPack) answer(chain.W, thirdPack);
  const chainAfter = sampleTasks(chain.W);
  ok('第三版同意後：同一項日程改為 30 日，沒有重複', chainAfter.length === 1 && chainAfter[0].id === chainFirst.id && chainAfter[0].dueAt === '2026-11-30', chainAfter);

  // Sol 第七輪：下一版的通用做法（寫入上一版原文，交出新一版）
  let extraSeq = 0;
  function nextVersion(W, prevInput, version, prevText, nextText, mode) {
    const mt = prevInput.minutes.id, ref = 'R20261110-100000-x' + (++extraSeq) + '-v' + version;
    fs.writeFileSync(path.join(minutes.sourceDir(W.DIR, mt), 'v' + (version - 1) + '.md'), prevText);
    W.mode('event:' + mode);
    note(W, ref, 'event', '第三版\n\n```json\n' + JSON.stringify({ minutes: { id: mt, version, revisionOf: prevInput.id } }) + '\n```');
    fs.writeFileSync(path.join(W.DIR.inbox, `${ref}-note-event-file-1-會議紀錄.md`), nextText); W.shell();
    const input = W.state().inputs.find(x => x.id === 'in-' + ref) || {};
    return { input, pack: input.packId ? read(path.join(W.DIR.asks, input.packId + '.json')) : null };
  }
  const changesOf = input => (input.effects || []).map(effect => effect.change || '');

  // Sol 第七輪必修 1：同一行兩項日程，只改日期而不知屬哪一項——不出題、不改任何一項，兩項都寫明未有更新
  const sharedBase = '# 會議紀錄：首版\n\n## 待辦\n\n- 供應商在 2026 年 11 月 20 日寄出樣本及回覆報價。\n';
  const shared = await revisedFollowUp('rev-shared', 'event-revision-shared', sharedBase, sharedBase.replace('首版', '修訂版').replace('11 月 20 日', '11 月 27 日'));
  const sharedTasks = shared.W.state().tasks.filter(task => task && /^(寄出樣本|回覆報價)$/.test(task.title));
  ok('同一行兩項日程只改日期：不出題、兩項維持 20 日、回饋兩項都寫明未有更新', !shared.revisedPack && sharedTasks.length === 2 && sharedTasks.every(task => task.dueAt === '2026-11-20')
    && ['寄出樣本', '回覆報價'].every(name => changesOf(shared.revisedInput || {}).some(change => change.includes('「' + name + '」') && /沒有自動更新/.test(change))), { pack: shared.revisedPack, tasks: sharedTasks, effects: changesOf(shared.revisedInput || {}) });

  // Sol 第七輪必修 2a：第二版只改字眼（日期相同）→ 寫明未有更新；第三版再改日期而 AI 不交回 → 仍出題（來源行已跟住前移）
  const wordText = movedText.replace('2026 年 11 月 27 日寄出樣本。', '2026 年 11 月 20 日寄出全部樣本。');
  const word = await revisedFollowUp('rev-word', 'event-revision-silent', baseText, wordText);
  const wordFirst = sampleTasks(word.W)[0] || {};
  ok('第二版只改字眼：沒有日期題，回饋寫明未有自動更新', !(word.revisedPack && word.revisedPack.questions.some(q => q.row?.kind === 'followUp')) && changesOf(word.revisedInput || {}).some(change => /「寄出樣本」.*沒有自動更新/.test(change)), changesOf(word.revisedInput || {}));
  if (word.revisedPack) answer(word.W, word.revisedPack);
  const word3 = nextVersion(word.W, word.revisedInput, 3, wordText, wordText.replace('2026 年 11 月 20 日寄出全部樣本。', '2026 年 11 月 30 日寄出全部樣本。'), 'event-revision-silent');
  const word3Qs = (word3.pack || {}).questions || [];
  ok('第三版改日期（第二版只改字眼）：出一條日期修訂題，對應原日程', word3Qs.filter(q => q.row?.target === wordFirst.id && q.row?.from === '2026-11-20' && q.row?.to === '2026-11-30').length === 1, { pack: word3Qs.map(q => q.ask), effects: changesOf(word3.input) });

  // Sol 第七輪必修 2b：第二版改日期但答「不更新」；第三版再改日期 → 仍出題
  const no2 = await revisedFollowUp('rev-no2', 'event-revision-silent', baseText, movedText);
  const no2First = sampleTasks(no2.W)[0] || {};
  if (no2.revisedPack) answer(no2.W, no2.revisedPack, q => q.row ? 'skip' : ((q.options || []).find(o => !(o.apply && o.apply.op === 'addFollowUp')) || {}).text || q.value);
  const no3 = nextVersion(no2.W, no2.revisedInput, 3, movedText, movedText.replace('2026 年 11 月 27 日寄出樣本。', '2026 年 11 月 30 日寄出樣本。'), 'event-revision-silent');
  const no3Qs = (no3.pack || {}).questions || [];
  ok('第二版答「不更新」後第三版再改日期：仍出一條題，由 20 日改為 30 日', sampleTasks(no2.W)[0].dueAt === '2026-11-20' && no3Qs.filter(q => q.row?.target === no2First.id && q.row?.from === '2026-11-20' && q.row?.to === '2026-11-30').length === 1, { pack: no3Qs.map(q => q.ask), effects: changesOf(no3.input) });

  // Sol 第七輪必修 3：刪除已入帳事項的來源行 → 寫明未有更新；日程不變
  const del = await revisedFollowUp('rev-del', 'event-revision-silent', baseText, baseText.replace('首版', '修訂版').replace('- 供應商負責在 2026 年 11 月 20 日寄出樣本。\n', ''));
  ok('刪除來源行：日程不變，回饋寫明內容已刪除及下一步沒有自動更新', sampleTasks(del.W).length === 1 && sampleTasks(del.W)[0].dueAt === '2026-11-20'
    && changesOf(del.revisedInput || {}).some(change => /「寄出樣本」.*已刪除/.test(change)) && changesOf(del.revisedInput || {}).some(change => /下一個對外動作.*沒有自動更新/.test(change)), { pack: del.revisedPack && del.revisedPack.questions.map(q => q.ask), effects: changesOf(del.revisedInput || {}) });

  // 建議：不存在的日子（2 月 30 日）不當作新日期，寫明未有更新
  const bad = await revisedFollowUp('rev-baddate', 'event-revision-silent', baseText, baseText.replace('首版', '修訂版').replace('2026 年 11 月 20 日寄出樣本。', '2026 年 2 月 30 日寄出樣本。'));
  ok('不存在的日子：不出日期題，日程不變，寫明未有更新', !(bad.revisedPack && bad.revisedPack.questions.some(q => /2 月 30 日|3 月 2 日/.test(q.ask || ''))) && sampleTasks(bad.W)[0].dueAt === '2026-11-20' && changesOf(bad.revisedInput || {}).some(change => /「寄出樣本」.*沒有自動更新/.test(change)), { pack: bad.revisedPack && bad.revisedPack.questions.map(q => q.ask), effects: changesOf(bad.revisedInput || {}) });

  /* ---- TB4、TB5、TB11、TB12、TB14、TB15：名稱表與會議路線 ---- */
  const termQuestion = P => P && (P.questions || []).find(q => q.row?.kind === 'newTerm');
  const minuteEvent = (W, ref, body, mode) => {
    W.mode('event:' + mode); note(W, ref, 'event', '交出會議紀錄。');
    fs.writeFileSync(path.join(W.DIR.inbox, `${ref}-note-event-file-1-會議紀錄.md`), body); W.shell();
    const input = W.state().inputs.find(x => x.id === 'in-' + ref) || {};
    return { input, pack: input.packId ? read(path.join(W.DIR.asks, input.packId + '.json')) : null, run: latest(W) };
  };
  const minuteEventWithTranscript = (W, ref, body, transcriptBody, mode) => {
    W.mode('event:' + mode); note(W, ref, 'event', '交出會議紀錄及逐字稿。');
    fs.writeFileSync(path.join(W.DIR.inbox, `${ref}-note-event-file-1-會議紀錄.md`), body);
    fs.writeFileSync(path.join(W.DIR.inbox, `${ref}-note-event-file-2-工房丙會議逐字稿.txt`), transcriptBody); W.shell();
    const input = W.state().inputs.find(x => x.id === 'in-' + ref) || {};
    return { input, pack: input.packId ? read(path.join(W.DIR.asks, input.packId + '.json')) : null, run: latest(W) };
  };
  const minuteClean = '# 會議紀錄：名稱測試\n> ⚠️ 不肯定，請核對（共 0 處）　✏️ 待你補充（共 0 處）\n\n晨霧冷萃禮盒下星期推出。\n';
  const TM = await world('term-minute');
  const tm = minuteEvent(TM, 'R20261110-100000-term-minute', minuteClean, 'event-term-minute');
  ok('TB4 會議紀錄內逐字出現的名稱，且 sourceQuote 定位行包含名稱時才出題', tm.run && tm.run.state === 'done' && !!termQuestion(tm.pack) && Array.isArray(tm.input.minuteItems), tm.pack);
  const TNoName = await world('term-minute-no-name');
  const noName = minuteEvent(TNoName, 'R20261110-100000-term-no-name', '# 會議紀錄：名稱測試\n> ⚠️ 不肯定，請核對（共 0 處）　✏️ 待你補充（共 0 處）\n\n晨霧冷萃禮盒下星期推出。\n供應商會在兩星期內回覆報價。\n', 'event-term-minute-no-name');
  ok('TB4 反例：sourceQuote 所在行沒有名稱時不出新名稱行，保留待決資料', noName.run && noName.run.state === 'done' && !termQuestion(noName.pack) && noName.pack?.questions.some(q => q.row?.kind === 'misc' && q.row.to?.reason === 'badShape' && /回覆報價/.test(q.row.to.text)), noName.pack);
  const TMark = await world('term-minute-marked');
  const marked = minuteEvent(TMark, 'R20261110-100000-term-marked', '# 會議紀錄：名稱測試\n> ⚠️ 不肯定，請核對（共 1 處）　✏️ 待你補充（共 0 處）\n\n⚠️（名稱待核對）晨霧冷萃禮盒下星期推出。\n', 'event-term-minute-marked');
  ok('TB5 帶 ⚠️ 或 ✏️ 的會議紀錄行不可成為新名稱來源', marked.run && marked.run.state === 'done' && !termQuestion(marked.pack) && Array.isArray(marked.input.minuteItems), marked.pack);
  const TFill = await world('term-minute-filled');
  const filled = minuteEvent(TFill, 'R20261110-100000-term-filled', '# 會議紀錄：名稱測試\n> ⚠️ 不肯定，請核對（共 0 處）　✏️ 待你補充（共 1 處）\n\n✏️（請補名稱）晨霧冷萃禮盒下星期推出。\n', 'event-term-minute-filled');
  ok('TB5 反例：帶 ✏️ 的名稱行不出題', filled.run && filled.run.state === 'done' && !termQuestion(filled.pack), filled.pack);
  const TN = await world('term-draft');
  const tnState = TN.state();
  tnState.company.terms = [{ id: 'tn-1', name: '晨霧冷萃禮盒', kind: 'product', aliases: ['晨霧禮盒'], addedAt: '2026-11-10', addedFrom: 'event' }]; TN.save(tnState);
  const tnMeeting = meeting(TN, '901');
  minutes.patchMinutes(TN.DIR, tnMeeting.id, { speakers: { 'Speaker 1': { kind: 'founder', name: '我' }, 'Speaker 2': { kind: 'actor', actorId: 'pc-1', name: '陳經理' } }, state: 'drafting' }, { who: 'server', from: 'speakers' });
  note(TN, tnMeeting.id, 'minutes-draft'); TN.shell();
  const tnRun = latest(TN), tnNames = tnRun && path.join(TN.DIR.sandbox, tnRun.id, 'company-names.md'), tnText = tnNames && fs.readFileSync(tnNames, 'utf8');
  const tnTermsAt = tnText && tnText.indexOf('# ' + lib.NAMES.ui.minReadTerms), tnOverviewAt = tnText && tnText.indexOf('# ' + lib.NAMES.ui.minReadOverview);
  ok('TB11 草稿資料夾先寫名稱表，並在公司概覽段落之前', tnText && tnText.indexOf('晨霧冷萃禮盒') >= 0 && tnTermsAt >= 0 && tnOverviewAt >= 0 && tnTermsAt < tnOverviewAt, tnText);
  const TOld = await world('term-old');
  const oldMeeting = meeting(TOld, '902');
  minutes.patchMinutes(TOld.DIR, oldMeeting.id, { speakers: { 'Speaker 1': { kind: 'founder', name: '我' }, 'Speaker 2': { kind: 'actor', actorId: 'pc-1', name: '陳經理' } }, state: 'drafting' }, { who: 'server', from: 'speakers' });
  note(TOld, oldMeeting.id, 'minutes-draft'); TOld.shell();
  const oldRun = latest(TOld), oldNames = oldRun && path.join(TOld.DIR.sandbox, oldRun.id, 'company-names.md');
  ok('TB12 舊帳本沒有 terms 時，草稿照常完成且不增加名稱表段落', minutes.readMinutes(TOld.DIR, oldMeeting.id).state === 'ready' && (!oldNames || !fs.readFileSync(oldNames, 'utf8').includes(lib.NAMES.ui.minReadTerms)), oldNames && fs.readFileSync(oldNames, 'utf8'));
  const TTermsOnly = await world('term-draft-no-overview');
  const termsOnlyState = TTermsOnly.state(); termsOnlyState.company.terms = [{ id: 'tn-terms-only', name: '月光慢烘禮盒', kind: 'product', aliases: [], addedAt: '2026-11-10', addedFrom: 'event' }]; TTermsOnly.save(termsOnlyState);
  fs.rmSync(path.join(TTermsOnly.DIR.ledger, 'confirmed.json'), { force: true });
  const termsOnlyMeeting = meeting(TTermsOnly, '905');
  minutes.patchMinutes(TTermsOnly.DIR, termsOnlyMeeting.id, { speakers: { 'Speaker 1': { kind: 'founder', name: '我' }, 'Speaker 2': { kind: 'actor', actorId: 'pc-1', name: '陳經理' } }, state: 'drafting' }, { who: 'server', from: 'speakers' });
  note(TTermsOnly, termsOnlyMeeting.id, 'minutes-draft'); TTermsOnly.shell();
  const termsOnlyRun = latest(TTermsOnly), termsOnlyFile = termsOnlyRun && path.join(TTermsOnly.DIR.sandbox, termsOnlyRun.id, 'company-names.md'), termsOnlyText = termsOnlyFile && fs.readFileSync(termsOnlyFile, 'utf8');
  ok('TB11 沒有已確認公司概覽時，草稿資料夾仍有名稱表而沒有公司概覽段落', termsOnlyText && termsOnlyText.includes(lib.NAMES.ui.minReadTerms) && termsOnlyText.includes('月光慢烘禮盒') && !termsOnlyText.includes(lib.NAMES.ui.minReadOverview), termsOnlyText);
  const T14 = await world('term-bad-quote');
  const t14 = minuteEvent(T14, 'R20261110-100000-term-bad-quote', '# 會議紀錄：名稱測試\n> ⚠️ 不肯定，請核對（共 0 處）　✏️ 待你補充（共 0 處）\n\n晨霧冷萃禮盒下星期推出。\n供應商會在兩星期內回覆報價。\n', 'event-term-bad-quote');
  ok('TB14 新名稱 sourceQuote 找不到時不出新名稱行，保留待決資料及正常跟進行', t14.run && t14.run.state === 'done' && !termQuestion(t14.pack) && t14.pack && t14.pack.questions.some(q => q.row?.kind === 'followUp' && q.row.op === 'add') && t14.pack.questions.some(q => q.row?.kind === 'misc' && q.row.to?.text === '找不到的來源句') && JSON.parse(fs.readFileSync(path.join(T14.DIR.sandbox, t14.run.id, 'job.json'), 'utf8')).type === 'event' && Array.isArray(t14.input.minuteItems), t14);
  const T16 = await world('term-transcript-only');
  const t16 = minuteEventWithTranscript(T16, 'R20261110-100000-term-transcript-only', '# 會議紀錄：名稱附件測試\n> ⚠️ 不肯定，請核對（共 0 處）　✏️ 待你補充（共 0 處）\n\n供應商會在兩星期內回覆報價。\n', '工房丙提到晨霧冷萃禮盒將於下月推出。\n', 'event-term-transcript-only');
  ok('TB16 名稱只在逐字稿附件出現：不出新名稱行，保留待決資料及普通跟進', t16.run && t16.run.state === 'done' && !termQuestion(t16.pack) && t16.pack?.questions.some(q => q.row?.kind === 'misc' && /晨霧冷萃禮盒/.test(q.row.to?.text || '')) && t16.pack.questions.some(q => q.row?.kind === 'followUp') && Array.isArray(t16.input.minuteItems), t16);
  const T17 = await world('term-change-list');
  const t17State = T17.state(); t17State.company.terms = [{ id: 'tn-correct', name: '晨霧冷萃禮盒', kind: 'product', aliases: [], addedAt: '2026-11-10', addedFrom: 'event' }]; T17.save(t17State);
  const t17 = minuteEvent(T17, 'R20261110-100000-term-change-list', '# 會議紀錄：名稱測試\n> ⚠️ 不肯定，請核對（共 0 處）　✏️ 待你補充（共 0 處）\n\n晨霧冷萃禮盒下星期推出。\n\n## 改動清單\n晨霧冷翠禮盒 → 晨霧冷萃禮盒\n', 'event-term-change-list');
  ok('TB17 改動清單的錯寫法不出新名稱行，保留待決資料', t17.run && t17.run.state === 'done' && !termQuestion(t17.pack) && t17.pack?.questions.some(q => q.row?.kind === 'misc' && /晨霧冷翠禮盒/.test(q.row.to?.text || '')), t17.pack);
  const T17H3 = await world('term-change-list-h3');
  const t17H3State = T17H3.state(); t17H3State.company.terms = [{ id: 'tn-correct', name: '晨霧冷萃禮盒', kind: 'product', aliases: [], addedAt: '2026-11-10', addedFrom: 'event' }]; T17H3.save(t17H3State);
  const t17H3 = minuteEvent(T17H3, 'R20261110-100000-term-change-list-h3', '# 會議紀錄：名稱測試\n> ⚠️ 不肯定，請核對（共 0 處）　✏️ 待你補充（共 0 處）\n\n### 改動清單\n#### 人工核對\n晨霧冷翠禮盒 → 晨霧冷萃禮盒\n', 'event-term-change-list-h3');
  const T17Colon = await world('term-change-list-colon');
  const t17ColonState = T17Colon.state(); t17ColonState.company.terms = [{ id: 'tn-correct', name: '晨霧冷萃禮盒', kind: 'product', aliases: [], addedAt: '2026-11-10', addedFrom: 'event' }]; T17Colon.save(t17ColonState);
  const t17Colon = minuteEvent(T17Colon, 'R20261110-100000-term-change-list-colon', '# 會議紀錄：名稱測試\n> ⚠️ 不肯定，請核對（共 0 處）　✏️ 待你補充（共 0 處）\n\n## 改動清單：\n晨霧冷翠禮盒 → 晨霧冷萃禮盒\n', 'event-term-change-list-colon');
  ok('TB17 改動清單支援 ### 及更低級標題、## 末尾冒號，錯寫法均不出題', t17H3.run && t17H3.run.state === 'done' && !termQuestion(t17H3.pack) && t17Colon.run && t17Colon.run.state === 'done' && !termQuestion(t17Colon.pack), { h3: t17H3.pack, colon: t17Colon.pack });
  const T17After = await world('term-change-list-after');
  const t17AfterState = T17After.state(); t17AfterState.company.terms = [{ id: 'tn-correct', name: '晨霧冷萃禮盒', kind: 'product', aliases: [], addedAt: '2026-11-10', addedFrom: 'event' }]; T17After.save(t17AfterState);
  const t17After = minuteEvent(T17After, 'R20261110-100000-term-change-list-after', '# 會議紀錄：名稱測試\n> ⚠️ 不肯定，請核對（共 0 處）　✏️ 待你補充（共 0 處）\n\n### 改動清單\n晨霧冷翠禮盒 → 晨霧冷萃禮盒\n\n## 其他\n> 星塵禮盒下月推出。\n', 'event-term-change-list-after');
  const t17AfterQuestion = termQuestion(t17After.pack);
  ok('TB17 改動清單於同級或更高級標題結束，之後被引用的新名稱照常出題', t17After.run && t17After.run.state === 'done' && t17AfterQuestion && t17AfterQuestion.ask.includes('星塵禮盒') && !t17AfterQuestion.ask.includes('晨霧冷翠禮盒'), t17After.pack);
  const T20 = await world('term-minute-quote');
  const t20 = minuteEvent(T20, 'R20261110-100000-term-minute-quote', '# 會議紀錄：名稱測試\n> ⚠️ 不肯定，請核對（共 0 處）　✏️ 待你補充（共 0 處）\n\n> 星塵禮盒下月推出。\n', 'event-term-minute-quote');
  ok('TB20 正文引用行去掉 > 後仍作正文核對，被引用的新名稱會出題', t20.run && t20.run.state === 'done' && !!termQuestion(t20.pack) && termQuestion(t20.pack).ask.includes('星塵禮盒'), t20.pack);
  const T21 = await world('confirmed-assumption-label');
  const t21Page = read(path.join(T21.DIR.company, 'page.json')), t21Label = assumptionsOf(t21Page)[0] && assumptionsOf(t21Page)[0].label;
  T21.mode('event:none'); note(T21, 'R20261110-100000-confirmed-assumption-label', 'event', '這件事沒有新進展。'); T21.shell();
  const t21Run = latest(T21), t21Confirmed = t21Run && fs.readFileSync(path.join(T21.DIR.sandbox, t21Run.id, 'confirmed-page.md'), 'utf8'), t21Zero = t21Confirmed && zeroAssumptionsSection(t21Confirmed);
  ok('TB21 事件工作資料夾的確認稿在 Zero 假設段印出該世界的假設 label 原文', t21Run && t21Run.state === 'done' && typeof t21Label === 'string' && t21Label && t21Zero && t21Zero.includes(t21Label), t21Confirmed);
  const T22 = await world('confirmed-assumption-current-test');
  const t22PageFile = path.join(T22.DIR.company, 'page.json'), t22Page = read(t22PageFile), t22Assumption = assumptionsOf(t22Page)[0];
  t22Assumption.value = '尚未驗證'; t22Assumption.tentative = { test: '向兩位訂戶報同一個價' }; delete t22Assumption.test;
  fs.writeFileSync(t22PageFile, JSON.stringify(t22Page, null, 2));
  const t22ConfirmedFile = path.join(T22.DIR.ledger, 'confirmed.json'), t22Ledger = read(t22ConfirmedFile);
  t22Ledger.values[t22Assumption.id] = '尚未驗證'; fs.writeFileSync(t22ConfirmedFile, JSON.stringify(t22Ledger, null, 2));
  T22.mode('event:none'); note(T22, 'R20261110-100000-confirmed-assumption-current-test', 'event', '這件事沒有新進展。'); T22.shell();
  const t22Run = latest(T22), t22Confirmed = t22Run && fs.readFileSync(path.join(T22.DIR.sandbox, t22Run.id, 'confirmed-page.md'), 'utf8'), t22Zero = t22Confirmed && zeroAssumptionsSection(t22Confirmed);
  const t22Line = (t22Zero || '').split(/\r?\n/).find(line => line.includes(t22Assumption.label));
  ok('TB22 確認稿的 Zero 假設同一行印出標籤、目前值及 tentative 測試方法', t22Run && t22Run.state === 'done' && t22Line && t22Line.includes(t22Assumption.label) && t22Line.includes('（目前：尚未驗證）') && t22Line.includes('（成本最低的測試：向兩位訂戶報同一個價）'), t22Confirmed);
  const T23 = await world('term-minute-quote-marked');
  const t23State = T23.state(); t23State.company.terms = [{ id: 'tn-correct', name: '晨霧冷萃禮盒', kind: 'product', aliases: [], addedAt: '2026-11-10', addedFrom: 'event' }]; T23.save(t23State);
  const t23 = minuteEvent(T23, 'R20261110-100000-term-minute-quote-marked', '# 會議紀錄：名稱測試\n> ⚠️ 不肯定，請核對（共 0 處）　✏️ 待你補充（共 0 處）\n\n晨霧冷萃禮盒下星期推出。\n> ⚠️ 不肯定：晨霧冷翠禮盒下星期推出。\n', 'event-term-minute-quote-marked');
  ok('TB23 帶 ⚠️ 的引用行不可成為新名稱來源，保留待決資料', t23.run && t23.run.state === 'done' && !termQuestion(t23.pack) && t23.pack?.questions.some(q => q.row?.kind === 'misc' && /晨霧冷翠禮盒/.test(q.row.to?.text || '')), t23.pack);
  const T24 = await world('term-change-list-nested');
  const t24State = T24.state(); t24State.company.terms = [{ id: 'tn-correct', name: '晨霧冷萃禮盒', kind: 'product', aliases: [], addedAt: '2026-11-10', addedFrom: 'event' }]; T24.save(t24State);
  const t24 = minuteEvent(T24, 'R20261110-100000-term-change-list-nested', '# 會議紀錄：名稱測試\n> ⚠️ 不肯定，請核對（共 0 處）　✏️ 待你補充（共 0 處）\n\n晨霧冷萃禮盒下星期推出。\n\n## 改動清單\n### 改動清單\n### 名稱校正\n晨霧冷翠禮盒 → 晨霧冷萃禮盒\n', 'event-term-change-list-nested');
  ok('TB24 巢狀同名標題不會結束改動清單，保留待決資料', t24.run && t24.run.state === 'done' && !termQuestion(t24.pack) && t24.pack?.questions.some(q => q.row?.kind === 'misc' && /晨霧冷翠禮盒/.test(q.row.to?.text || '')), t24.pack);
  const T18No = await world('term-no-header-no-name');
  const t18No = minuteEventWithTranscript(T18No, 'R20261110-100000-term-no-header-no-name', '# 會議紀錄：名稱測試\n\n供應商會在兩星期內回覆報價。\n', '工房丙提到晨霧冷萃禮盒將於下月推出。\n', 'event-term-minute');
  const T18Yes = await world('term-no-header-name');
  const t18Yes = minuteEventWithTranscript(T18Yes, 'R20261110-100000-term-no-header-name', '# 會議紀錄：名稱測試\n\n晨霧冷萃禮盒下星期推出。\n', '工房丙提到另一個名稱。\n', 'event-term-minute');
  ok('TB18 沒有說明行或登記資料時，只按會議紀錄正文判斷名稱來源', t18No.run && t18No.run.state === 'done' && !termQuestion(t18No.pack) && t18Yes.run && t18Yes.run.state === 'done' && !!termQuestion(t18Yes.pack), { no: t18No.pack, yes: t18Yes.pack });
  const TR = await world('term-revision'); const trMeeting = meeting(TR, '903');
  const firstRef = 'R20261110-100000-term-revision-old', firstText = '# 會議紀錄：首版\n\n晨霧冷萃禮盒下星期推出。\n';
  fs.writeFileSync(path.join(minutes.sourceDir(TR.DIR, trMeeting.id), 'v1.md'), firstText);
  TR.mode('event:event-term-revision'); note(TR, firstRef, 'event', '首版\n\n```json\n' + JSON.stringify({ minutes: { id: trMeeting.id, version: 1 } }) + '\n```');
  fs.writeFileSync(path.join(TR.DIR.inbox, `${firstRef}-note-event-file-1-會議紀錄.md`), firstText); TR.shell();
  let firstInput = TR.state().inputs.find(x => x.id === 'in-' + firstRef), firstPack = firstInput && firstInput.packId ? read(path.join(TR.DIR.asks, firstInput.packId + '.json')) : null;
  if (firstPack) answer(TR, firstPack, q => termQuestion({ questions: [q] }) ? 'skip' : q.value);
  firstInput = TR.state().inputs.find(x => x.id === 'in-' + firstRef);
  const secondRef = 'R20261110-100000-term-revision-new', secondText = '# 會議紀錄：第二版\n\n晨霧冷萃禮盒明天推出。\n';
  TR.mode('event:event-term-revision'); note(TR, secondRef, 'event', '第二版\n\n```json\n' + JSON.stringify({ minutes: { id: trMeeting.id, version: 2, revisionOf: firstInput.id } }) + '\n```');
  fs.writeFileSync(path.join(TR.DIR.inbox, `${secondRef}-note-event-file-1-會議紀錄.md`), secondText); TR.shell();
  const secondInput = TR.state().inputs.find(x => x.id === 'in-' + secondRef) || {}, secondPack = secondInput.packId ? read(path.join(TR.DIR.asks, secondInput.packId + '.json')) : null;
  if (secondPack) answer(TR, secondPack);
  const termThirdRef = 'R20261110-100000-term-revision-third', termThirdText = '# 會議紀錄：第三版\n\n晨霧冷萃禮盒正式推出。\n';
  fs.writeFileSync(path.join(minutes.sourceDir(TR.DIR, trMeeting.id), 'v2.md'), secondText);
  TR.mode('event:event-term-revision'); note(TR, termThirdRef, 'event', '第三版\n\n```json\n' + JSON.stringify({ minutes: { id: trMeeting.id, version: 3, revisionOf: secondInput.id } }) + '\n```');
  fs.writeFileSync(path.join(TR.DIR.inbox, `${termThirdRef}-note-event-file-1-會議紀錄.md`), termThirdText); TR.shell();
  const termThirdInput = TR.state().inputs.find(x => x.id === 'in-' + termThirdRef) || {}, termThirdPack = termThirdInput.packId ? read(path.join(TR.DIR.asks, termThirdInput.packId + '.json')) : null;
  const TU = await world('term-revision-unchanged'); const tuMeeting = meeting(TU, '904'), tuFirstRef = 'R20261110-100000-term-unchanged-old', tuText = '# 會議紀錄：首版\n\n晨霧冷萃禮盒下星期推出。\n';
  fs.writeFileSync(path.join(minutes.sourceDir(TU.DIR, tuMeeting.id), 'v1.md'), tuText);
  TU.mode('event:event-term-unchanged'); note(TU, tuFirstRef, 'event', '首版\n\n```json\n' + JSON.stringify({ minutes: { id: tuMeeting.id, version: 1 } }) + '\n```');
  fs.writeFileSync(path.join(TU.DIR.inbox, `${tuFirstRef}-note-event-file-1-會議紀錄.md`), tuText); TU.shell();
  let tuFirst = TU.state().inputs.find(x => x.id === 'in-' + tuFirstRef), tuFirstPack = tuFirst && tuFirst.packId ? read(path.join(TU.DIR.asks, tuFirst.packId + '.json')) : null;
  if (tuFirstPack) answer(TU, tuFirstPack, q => termQuestion({ questions: [q] }) ? 'skip' : q.value);
  tuFirst = TU.state().inputs.find(x => x.id === 'in-' + tuFirstRef);
  const tuSecondRef = 'R20261110-100000-term-unchanged-new';
  TU.mode('event:event-term-unchanged'); note(TU, tuSecondRef, 'event', '第二版\n\n```json\n' + JSON.stringify({ minutes: { id: tuMeeting.id, version: 2, revisionOf: tuFirst.id } }) + '\n```');
  fs.writeFileSync(path.join(TU.DIR.inbox, `${tuSecondRef}-note-event-file-1-會議紀錄.md`), tuText.replace('首版', '第二版')); TU.shell();
  const tuSecond = TU.state().inputs.find(x => x.id === 'in-' + tuSecondRef) || {}, tuSecondPack = tuSecond.packId ? read(path.join(TU.DIR.asks, tuSecond.packId + '.json')) : null;
  ok('TB15 修改版：名稱行不變不重問；上一版已答加入後再改行由名稱表去重擋下；未加入時改行才再出題', !!termQuestion(secondPack) && !termQuestion(termThirdPack) && !termQuestion(tuSecondPack), { first: firstInput, second: secondPack, third: termThirdPack, unchanged: tuSecondPack });

  // 0.42.1 會議紀錄資料脈絡：以下均直接走 run.mjs + fake AI，沒有啟動伺服器。
  const contextBody = (date, lines) => ['# 會議紀錄：資料脈絡測試（' + date + '）', '> ⚠️ 不肯定，請核對（共 0 處）　✏️ 待你補充（共 0 處）', '', '## 參加者', '', '創辦人、陳經理。', '', '## 對方的說法及承諾', '', ...lines.map(line => '- ' + line), '', '## 雙方決定', '', '- 雙方確認安排。', '', '## 待辦', '', '- 陳經理：提供報價。', '', '## 未定事項', '', '- 仍待確認。', ''].join('\n');
  const submitContextMinute = async (W, ref, body, mode, meta = null, date = EVENT_DAY) => {
    W.mode('event:' + mode);
    note(W, ref, 'event', '交出會議紀錄。' + (meta ? '\n\n```json\n' + JSON.stringify({ minutes: meta }) + '\n```' : ''), date);
    fs.writeFileSync(path.join(W.DIR.inbox, `${ref}-note-event-file-1-會議紀錄.md`), body); W.shell();
    const input = W.state().inputs.find(item => item.id === 'in-' + ref) || {}, run = latest(W), pack = input.packId ? read(path.join(W.DIR.asks, input.packId + '.json')) : null;
    return { input, run, pack };
  };
  const contextWorld = async (name, oldLines = ['陳經理表示原有條件。']) => {
    const W = await world(name), old = await submitContextMinute(W, 'R20261110-100000-' + name + '-old', contextBody('2026 年 11 月 3 日', oldLines), 'event-context-idle', { id: 'm-' + name + '-old', version: 1 }, OLD_MEETING_DAY);
    const state = W.state(); state.tasks = [...(state.tasks || []),
      { id: 'fu-' + name, title: '提供報價', dueAt: '2026-11-18', status: 'open', owner: 'founder', fromInput: old.input.id, minutesSource: { id: old.input.minutes.id, line: '- 陳經理：提供報價。' } },
      { id: 'ai-' + name, title: 'Zero 自己建議的工作', dueAt: '2026-11-19', status: 'open', owner: 'ai', fromInput: old.input.id },
      { id: 'batch-' + name, title: '首批工作', dueAt: '2026-11-20', status: 'open', owner: 'founder', firstBatch: true, fromInput: old.input.id }]; W.save(state);
    return { W, old };
  };
  const CX = await contextWorld('context-write');
  const cx = await submitContextMinute(CX.W, 'R20261110-100000-context-write-now', contextBody('2026 年 11 月 10 日', ['陳經理會在 2026 年 11 月 25 日前提供報價。']), 'event-context-idle', { id: 'm-context-write-now', version: 1 });
  const cxFile = cx.run && path.join(CX.W.DIR.sandbox, cx.run.id, 'context.md'), cxText = cxFile && fs.existsSync(cxFile) ? fs.readFileSync(cxFile, 'utf8') : '';
  ok('TC5 C1、C2：有會議紀錄時寫 context.md；只含相關已確認日程及未標示會議原句，不含 AI／首批工作', cx.run && cx.run.state === 'done' && cxText.includes('提供報價') && cxText.includes('原有條件') && !cxText.includes('Zero 自己建議的工作') && !cxText.includes('首批工作') && !cxText.includes('⚠️'), { mode: 'event-context-idle', delivered: [], topLegend: true, quotesInMinutes: true, context: cxText });
  const CNone = await world('context-none');
  const cn = await submitContextMinute(CNone, 'R20261110-100000-context-none', contextBody('2026 年 11 月 10 日', ['陳經理只交代今次安排。']), 'event-context-idle', { id: 'm-context-none', version: 1 });
  const cnFile = cn.run && path.join(CNone.DIR.sandbox, cn.run.id, 'context.md');
  ok('TC6 C3：沒有相關資料時不寫 context.md，事件照常完成', cn.run && cn.run.state === 'done' && (!cnFile || !fs.existsSync(cnFile)), { mode: 'event-context-idle', delivered: [], topLegend: true, quotesInMinutes: true, context: '不應存在' });

  const CUpdate = await contextWorld('context-update');
  const cu = await submitContextMinute(CUpdate.W, 'R20261110-100000-context-update-now', contextBody('2026 年 11 月 10 日', ['陳經理會在 2026 年 11 月 25 日前提供報價。']), 'event-context-same', { id: 'm-context-update-now', version: 1 });
  const cuQuestion = (cu.pack || {}).questions && cu.pack.questions[0], cuTask = (CUpdate.W.state().tasks || []).find(task => task.id === 'fu-context-update');
  if (cu.pack) answer(CUpdate.W, cu.pack);
  const cuAfter = (CUpdate.W.state().tasks || []).filter(task => task && /提供報價/.test(task.title));
  ok('TC7 C5、情景 1：sameAsTask 出三選項；選更新後日程編號不變、日期更新且沒有重複', cuQuestion?.row?.kind === 'followUp' && cuQuestion.row.target === cuTask?.id && cuQuestion.row.to === '2026-11-25' && cuAfter.length === 1 && cuAfter[0].id === cuTask.id && cuAfter[0].dueAt === '2026-11-25', { mode: 'event-context-same', delivered: ['sameAsTask'], topLegend: true, quotesInMinutes: true, context: '原有日程及舊會議原句' });
  const CInvalid = await contextWorld('context-invalid');
  const ci = await submitContextMinute(CInvalid.W, 'R20261110-100000-context-invalid-now', contextBody('2026 年 11 月 10 日', ['陳經理會在 2026 年 11 月 25 日前提供報價。']), 'event-context-invalid-same', { id: 'm-context-invalid-now', version: 1 });
  const ciQuestion = (ci.pack || {}).questions && ci.pack.questions[0];
  ok('TC8 C6、情景 6：不在 context.md 的 sameAsTask 被丟棄，退回一般兩選項題而不修正 AI', ci.run && ci.run.state === 'done' && ciQuestion?.row?.kind === 'followUp' && ciQuestion.row.target === 'new', { mode: 'event-context-invalid-same', delivered: ['不存在的 sameAsTask'], topLegend: true, quotesInMinutes: true, context: '只有另一項日程' });
  const CAdd = await contextWorld('context-add');
  const ca = await submitContextMinute(CAdd.W, 'R20261110-100000-context-add-now', contextBody('2026 年 11 月 10 日', ['陳經理會在 2026 年 11 月 25 日前提供報價。']), 'event-context-same', { id: 'm-context-add-now', version: 1 });
  if (ca.pack) answer(CAdd.W, ca.pack, question => question.row?.kind === 'followUp' ? { choice: 'retarget', target: 'new' } : question.value);
  const caTasks = (CAdd.W.state().tasks || []).filter(task => task && /提供報價/.test(task.title));
  ok('TC9 C7、情景 4：選另加一項後新增日程，原有一項與來源維持不變', caTasks.length === 2 && caTasks.some(task => task.id === 'fu-context-add' && task.dueAt === '2026-11-18') && caTasks.some(task => task.id !== 'fu-context-add' && task.dueAt === '2026-11-25'), { mode: 'event-context-same', delivered: ['sameAsTask'], topLegend: true, quotesInMinutes: true, context: '原有日程及舊會議原句' });
  const CDuplicate = await contextWorld('context-duplicate');
  const cd = await submitContextMinute(CDuplicate.W, 'R20261110-100000-context-duplicate-now', contextBody('2026 年 11 月 10 日', ['陳經理會在 2026 年 11 月 25 日前提供報價。', '陳經理會補交報價附件。']), 'event-context-duplicate', { id: 'm-context-duplicate-now', version: 1 });
  const cdQs = (cd.pack || {}).questions || [];
  ok('TC10 情景 7：同一事件兩項跟進指向同一日程時，只有第一項保留更新原有一項選項', cdQs.length === 2 && cdQs.filter(question => question.row?.target === 'fu-context-duplicate').length === 1, { mode: 'event-context-duplicate', delivered: ['兩項相同 sameAsTask'], topLegend: true, quotesInMinutes: true, context: '同一項既有日程' });

  const CCompare = await contextWorld('context-compare', ['以往條件一。', '以往條件二。', '以往條件三。', '以往條件四。', '以往條件五。']);
  const compareBody = contextBody('2026 年 11 月 10 日', ['今次條件一：2026 年 11 月 25 日提供報價。', '今次條件二：付款安排不同。', '今次條件三：數量不同。', '今次條件四：條件不同。', '今次條件五：日期不同。']);
  const cm = await submitContextMinute(CCompare.W, 'R20261110-100000-context-compare-now', compareBody, 'event-context-many', { id: 'm-context-compare-now', version: 1 });
  const cmInput = CCompare.W.state().inputs.find(item => item.id === cm.input.id) || {};
  ok('TC11 C11：假 AI 交五項對照時只存三項', cm.run && cm.run.state === 'done' && Array.isArray(cmInput.compare) && cmInput.compare.length === 3, { mode: 'event-context-many', delivered: ['五項 contrasts'], topLegend: true, quotesInMinutes: true, context: '五句以往引句' });
  const CMissing = await contextWorld('context-missing');
  const cmi = await submitContextMinute(CMissing.W, 'R20261110-100000-context-missing-now', contextBody('2026 年 11 月 10 日', ['陳經理會在 2026 年 11 月 25 日前提供報價。']), 'event-context-missing', { id: 'm-context-missing-now', version: 1 });
  const cmiInput = CMissing.W.state().inputs.find(item => item.id === cmi.input.id) || {};
  ok('TC12 C10：以往引句不在 context.md 時只丟棄該對照，事件仍完成', cmi.run && cmi.run.state === 'done' && Array.isArray(cmiInput.compare) && cmiInput.compare.length === 0, { mode: 'event-context-missing', delivered: ['不存在的 pastQuotes'], topLegend: true, quotesInMinutes: true, context: '沒有該引句' });
  const CMerge = await contextWorld('context-merge', ['以往條件一。', '以往條件二。', '以往條件三。', '以往條件四。', '以往條件五。']);
  const cme = await submitContextMinute(CMerge.W, 'R20261110-100000-context-merge-now', compareBody, 'event-context-compare', { id: 'm-context-merge-now', version: 1 });
  const cmeInput = CMerge.W.state().inputs.find(item => item.id === cme.input.id) || {}, cmeQuestion = (cme.pack || {}).questions && cme.pack.questions[0];
  ok('原有要求 TC13：同一來源行的第一項對照併入 why', typeof cmeQuestion?.why === 'string' && cmeQuestion.why.includes('以往紀錄') && cmeQuestion.why.includes('提供報價') && cmeQuestion.why.length <= 200, cmeQuestion?.why);
  ok('TC13 C12：同一來源行已有確認題時，第一項對照併入 why 而不另存；其餘有效對照保留', cme.run && cme.run.state === 'done' && cmeQuestion && Array.isArray(cmeInput.compare) && cmeInput.compare.length === 2 && String(cmeQuestion.why || '').length <= 200, { mode: 'event-context-compare', delivered: ['五項 contrasts、一項 followUp'], topLegend: true, quotesInMinutes: true, context: '五句以往引句' });
  const CReplace = await contextWorld('context-replace', ['以往條件一。', '以往條件二。', '以往條件三。', '以往條件四。', '以往條件五。']);
  const replaceId = 'm-context-replace-now', replaceV1 = contextBody('2026 年 11 月 10 日', ['今次條件一：2026 年 11 月 25 日提供報價。', '今次條件二：付款安排不同。', '今次條件三：數量不同。', '今次條件四：條件不同。', '今次條件五：日期不同。']);
  const cr1 = await submitContextMinute(CReplace.W, 'R20261110-100000-context-replace-v1', replaceV1, 'event-context-many', { id: replaceId, version: 1 });
  const crState = CReplace.W.state(), crOld = crState.inputs.find(item => item.id === cr1.input.id); crOld.compare = [{ now: '上一版舊對照', past: [], note: '舊資料' }]; CReplace.W.save(crState);
  fs.mkdirSync(minutes.sourceDir(CReplace.W.DIR, replaceId), { recursive: true }); fs.writeFileSync(path.join(minutes.sourceDir(CReplace.W.DIR, replaceId), 'v1.md'), replaceV1);
  const cr2 = await submitContextMinute(CReplace.W, 'R20261110-100000-context-replace-v2', replaceV1.replace('11 月 25 日', '11 月 30 日'), 'event-context-many', { id: replaceId, version: 2, revisionOf: cr1.input.id });
  const cr2Input = CReplace.W.state().inputs.find(item => item.id === cr2.input.id) || {};
  ok('TC14 C14：交出第二版時以新的對照清單取代，沒有沿用上一版的對照', cr2.run && cr2.run.state === 'done' && Array.isArray(cr2Input.compare) && cr2Input.compare.length === 3 && !cr2Input.compare.some(item => item.now === '上一版舊對照'), { mode: 'event-context-many', delivered: ['新版 contrasts'], topLegend: true, quotesInMinutes: true, context: '只含舊會議，排除同一會議上一版' });
  const CChat = await contextWorld('context-chat');
  const chatState = CChat.W.state(); chatState.company.actors[0].aliases = ['陳總']; CChat.W.save(chatState);
  const chatBody = contextBody('2026 年 11 月 10 日', ['陳總會在 2026 年 11 月 25 日前提供報價。']).replace('創辦人、陳經理。', '創辦人、陳總。');
  const cc = await submitContextMinute(CChat.W, 'R20261110-100000-context-chat-now', chatBody, 'event-context-idle', { id: 'm-context-chat-now', version: 1 });
  const ccFile = cc.run && path.join(CChat.W.DIR.sandbox, cc.run.id, 'context.md'), ccText = ccFile && fs.existsSync(ccFile) ? fs.readFileSync(ccFile, 'utf8') : '';
  ok('TC15 C15：沒有會議登記檔的對話路線，按參加者名稱及別名找到以往會議', cc.run && cc.run.state === 'done' && ccText.includes('原有條件'), { mode: 'event-context-idle', delivered: [], topLegend: true, quotesInMinutes: true, context: '以別名陳總配對陳經理的舊會議' });

  const CChain = await world('context-chain'), chainA = 'm-context-chain-a', chainB = 'm-context-chain-b';
  const chainA1 = contextBody('2026 年 11 月 3 日', ['陳經理會在 2026 年 11 月 18 日前提供報價。']);
  fs.mkdirSync(minutes.sourceDir(CChain.DIR, chainA), { recursive: true }); fs.writeFileSync(path.join(minutes.sourceDir(CChain.DIR, chainA), 'v1.md'), chainA1);
  const ctxChainFirst = await submitContextMinute(CChain, 'R20261110-100000-context-chain-a1', chainA1, 'event-context-same', { id: chainA, version: 1 }, OLD_MEETING_DAY);
  if (ctxChainFirst.pack) answer(CChain, ctxChainFirst.pack);
  const ctxChainTask = (CChain.state().tasks || []).find(task => task && task.title === '提供報價');
  const chainB1 = contextBody('2026 年 11 月 10 日', ['陳經理會在 2026 年 11 月 25 日前提供報價。']);
  fs.mkdirSync(minutes.sourceDir(CChain.DIR, chainB), { recursive: true }); fs.writeFileSync(path.join(minutes.sourceDir(CChain.DIR, chainB), 'v1.md'), chainB1);
  const ctxChainSecond = await submitContextMinute(CChain, 'R20261110-100000-context-chain-b1', chainB1, 'event-context-same', { id: chainB, version: 1 });
  if (ctxChainSecond.pack) answer(CChain, ctxChainSecond.pack);
  const ctxAfterB = (CChain.state().tasks || []).find(task => task && task.id === (ctxChainTask || {}).id);
  const chainA2 = contextBody('2026 年 11 月 3 日', ['陳經理會在 2026 年 11 月 27 日前提供報價。']);
  const ctxRevA = await submitContextMinute(CChain, 'R20261110-100000-context-chain-a2', chainA2, 'event-context-revision', { id: chainA, version: 2, revisionOf: ctxChainFirst.input.id }, OLD_MEETING_DAY);
  const ctxAfterA = (CChain.state().tasks || []).find(task => task && task.id === (ctxChainTask || {}).id);
  const chainB2 = contextBody('2026 年 11 月 10 日', ['陳經理會在 2026 年 11 月 30 日前提供報價。']);
  const ctxRevB = await submitContextMinute(CChain, 'R20261110-100000-context-chain-b2', chainB2, 'event-context-revision', { id: chainB, version: 2, revisionOf: ctxChainSecond.input.id });
  // 主線 2026-11-14 裁決：確認單必答保護；自動配對修訂延 0.46.0。
  const ctxAQuestion = ctxRevA.pack?.questions.find(q => q.row?.kind === 'followUp');
  const ctxBQuestion = ctxRevB.pack?.questions.find(q => q.row?.kind === 'followUp');
  const ctxBeforeBCount = CChain.state().tasks.length;
  if (ctxRevB.pack && ctxBQuestion?.suggest?.choice === 'retarget') answer(CChain, ctxRevB.pack, q => q.id === ctxBQuestion.id ? { choice: 'retarget', target: q.suggest.target } : 'skip');
  const ctxAfterB2 = (CChain.state().tasks || []).filter(task => task && task.id === (ctxChainTask || {}).id);
  ok('TC16：修改甲受保護；修改乙依建議更新同一日程', ctxChainTask && ctxAfterB?.dueAt === '2026-11-25'
    && ctxAfterA?.dueAt === '2026-11-25' && (ctxAQuestion?.row?.op === 'timeline' || ctxAQuestion?.sameThing || ctxAQuestion?.conflict)
    && ctxBQuestion?.sameThing && ctxBQuestion.suggest?.choice === 'retarget' && ctxBQuestion.suggest.target === ctxChainTask.id && ctxBQuestion.row.candidate === ctxChainTask.id
    && CChain.state().tasks.length === ctxBeforeBCount && ctxAfterB2.length === 1 && ctxAfterB2[0].dueAt === '2026-11-30', { a: ctxAQuestion, b: ctxBQuestion, tasks: CChain.state().tasks });

  const CF4 = await contextWorld('context-revision-same'), f4Meeting = 'm-context-revision-same';
  const f4V1 = contextBody('2026 年 11 月 10 日', ['陳經理會在 2026 年 11 月 25 日前提供報價。']);
  fs.mkdirSync(minutes.sourceDir(CF4.W.DIR, f4Meeting), { recursive: true }); fs.writeFileSync(path.join(minutes.sourceDir(CF4.W.DIR, f4Meeting), 'v1.md'), f4V1);
  const f4First = await submitContextMinute(CF4.W, 'R20261110-100000-context-revision-same-v1', f4V1, 'event-context-same', { id: f4Meeting, version: 1 });
  const f4T = (CF4.W.state().tasks || []).find(task => task && task.id === 'fu-context-revision-same');
  if (f4First.pack) answer(CF4.W, f4First.pack, question => question.row?.kind === 'followUp' ? { choice: 'retarget', target: 'new' } : question.value);
  const f4FirstStored = (CF4.W.state().inputs || []).find(input => input.id === f4First.input.id);
  const f4AddedId = (f4FirstStored?.effects || []).find(effect => effect.targetKind === 'todo' && effect.how === 'add')?.targetId;
  const f4U = (CF4.W.state().tasks || []).find(task => task && task.id === f4AddedId && task.id !== (f4T || {}).id);
  const f4V2 = contextBody('2026 年 11 月 10 日', ['陳經理會在 2026 年 11 月 30 日前提供報價。']);
  const f4Second = await submitContextMinute(CF4.W, 'R20261110-100000-context-revision-same-v2', f4V2, 'event-context-same', { id: f4Meeting, version: 2, revisionOf: f4First.input.id });
  const f4Question = (f4Second.pack || {}).questions && f4Second.pack.questions[0];
  // 主線 2026-11-14 裁決：確認單必答保護；自動配對修訂延 0.46.0。
  const f4Count = CF4.W.state().tasks.length;
  if (f4Second.pack && f4Question?.suggest?.choice === 'retarget') answer(CF4.W, f4Second.pack, q => q.id === f4Question.id ? { choice: 'retarget', target: q.suggest.target } : 'skip');
  const f4AfterT = (CF4.W.state().tasks || []).find(task => task && task.id === (f4T || {}).id), f4AfterU = (CF4.W.state().tasks || []).find(task => task && task.id === (f4U || {}).id);
  ok('TC30：依建議更新首版另加日程，原日程及數目不變', f4T && f4U && f4Question?.sameThing && f4Question.suggest?.choice === 'retarget' && f4Question.suggest.target === f4U.id && f4Question.row.candidate === f4U.id
    && f4AfterT?.dueAt === f4T.dueAt && f4AfterU?.dueAt === '2026-11-30' && CF4.W.state().tasks.length === f4Count, { question: f4Question, tasks: CF4.W.state().tasks });

  // 主線 2026-11-14 裁決：確認單必答保護；自動配對修訂延 0.46.0。獨立建立已完成日程。
  const C31 = await world('context-done-independent'), c31Meeting = 'm-context-done-independent';
  const c31V1 = contextBody('2026 年 11 月 10 日', ['陳經理會在 2026 年 11 月 25 日前提供報價。']);
  fs.mkdirSync(minutes.sourceDir(C31.DIR, c31Meeting), { recursive: true }); fs.writeFileSync(path.join(minutes.sourceDir(C31.DIR, c31Meeting), 'v1.md'), c31V1);
  const c31First = await submitContextMinute(C31, 'R20261110-100000-context-done-v1', c31V1, 'event-context-same', { id: c31Meeting, version: 1 });
  if (c31First.pack) answer(C31, c31First.pack);
  const c31State = C31.state(), c31Task = (c31State.tasks || []).find(task => task.title === '提供報價' && task.minutesSource?.id === c31Meeting);
  if (c31Task) c31Task.status = 'done';
  C31.save(c31State); const c31Count = c31State.tasks.length;
  const c31V2 = contextBody('2026 年 11 月 10 日', ['陳經理會在 2026 年 11 月 30 日前提供報價。']);
  const c31 = await submitContextMinute(C31, 'R20261110-100000-context-done-v2', c31V2, 'event-context-revision', { id: c31Meeting, version: 2, revisionOf: c31First.input.id });
  const c31BeforeAnswer = C31.state(), c31Question = c31.pack?.questions.find(q => q.row?.kind === 'followUp');
  if (c31.pack && c31Question?.suggest?.choice === 'retarget') answer(C31, c31.pack, q => q.id === c31Question.id ? { choice: 'retarget', target: q.suggest.target } : 'skip');
  const c31After = C31.state();
  ok('TC31：已完成的來源日程，修改版不靜靜新增；有建議則依建議作答後數目不增加', c31Task && c31.run?.state === 'done' && c31BeforeAnswer.tasks.length === c31Count
    && (!c31.pack || (c31Question?.suggest?.choice === 'retarget' && c31Question.suggest.target === c31Task.id)) && c31After.tasks.length === c31Count,
    { question: c31Question, input: c31.input, before: c31BeforeAnswer.tasks, after: c31After.tasks });

  const CEvents = await world('context-events-only'), adhocRef = 'R20261110-100000-context-events-adhoc', eventRef = 'R20261110-100000-context-events-real';
  note(CEvents, adhocRef, 'adhoc', '請扮演陳經理，假設他已付訂金。臨時工作獨特字句。'); CEvents.shell();
  // 0.44.0：真實事件早於今次會議（「最近的其他事件」只取日期不晚於今次的紀錄）
  CEvents.mode('event:event-context-idle'); note(CEvents, eventRef, 'event', '陳經理已完成真實事件獨特字句。', '2026-11-09'); CEvents.shell();
  const c32 = await submitContextMinute(CEvents, 'R20261110-100000-context-events-minute', contextBody('2026 年 11 月 10 日', ['陳經理會在 2026 年 11 月 25 日前提供報價。']), 'event-context-idle', { id: 'm-context-events-minute', version: 1 });
  const c32File = c32.run && path.join(CEvents.DIR.sandbox, c32.run.id, 'context.md'), c32Text = c32File && fs.existsSync(c32File) ? fs.readFileSync(c32File, 'utf8') : '';
  const c32Inputs = CEvents.state().inputs || [];
  ok('TC32 F7：context.md 只收真實 event，不收含參加者名字的 adhoc 原話', c32Inputs.some(input => input.id === 'in-' + adhocRef && input.via === 'adhoc') && c32Inputs.some(input => input.id === 'in-' + eventRef && input.via === 'event') && c32Text.includes('真實事件獨特字句') && !c32Text.includes('臨時工作獨特字句'), { mode: 'adhoc（預設）→ event-context-idle → event-context-idle', delivered: [], topLegend: true, quotesInMinutes: true, context: '包含真實事件獨特字句，不包含臨時工作獨特字句；反向核對：拿走 via === event 篩選後會把 adhoc 原話帶入' });
} catch (error) {
  ok('測試程式出錯', false, String(error && error.stack || error));
}

const pass = results.filter(result => result.pass).length;
console.log(`\n${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
