// 0.44.0 名單比對流程測試（N 線）：直接叫 run.mjs，用假 AI 重播（<SOS_DATA>/replay-event.json），不開伺服器、不開瀏覽器。
// 依據：docs/evidence/people-team-2026-11-12/fable-analysis.md「回歸測試」第 1、2、4、6、9 項；
// 派工書 docs/evidence/journey-0440/dispatch/brief-n1.md 第 3.2、3.3 節。
// 檢查分兩類：「場景」＝證明測試世界造得正確；其餘為功能檢查。
// 用法：node people-match-flow-test.mjs <原型資料夾> <輸出資料夾> [port（不使用）]
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { assertTestOut } from '../lib/out-guard.mjs';
import { writeAdapters } from '../lib/adapters.mjs';
import { certifyDirect } from '../lib/testkit.mjs';

const [PROTO_ARG, OUT] = process.argv.slice(2);
const PROTO = path.resolve(PROTO_ARG);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const { oldInstall } = await import(pathToFileURL(path.join(HERE, '..', 'fixtures', 'old-install.mjs')).href);
const imp = file => import(pathToFileURL(path.join(PROTO, file)).href);
const lib = await imp('ask-lib.mjs');
const P = await imp('people-ops.mjs');
const N = createRequire(import.meta.url)(path.join(PROTO, 'names.js'));
const U = N.ui, T = (key, values) => N.t(key, values);
const results = [];
const ok = (name, pass, info = null) => { results.push({ name, pass: !!pass, info }); console.log((pass ? 'PASS ' : 'FAIL ') + name + (pass ? '' : '  ' + JSON.stringify(info).slice(0, 900))); };
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
let seq = 0;

if (fs.existsSync(OUT)) throw Error('輸出位置已存在');
assertTestOut(OUT);
fs.mkdirSync(OUT, { recursive: true });
const adapters = writeAdapters(path.join(OUT, 'adapters'));
const fake = read(adapters.fake);
fake.args = [path.join(HERE, '..', 'lib', 'fake-ai.mjs')];
const ADAPTER = path.join(OUT, 'adapters', 'people-match-fake.json');
fs.writeFileSync(ADAPTER, JSON.stringify(fake, null, 2));

const A = (id, name, kind = 'customer', extra = {}) => ({ id, name, label: name, kind, aliases: [], status: 'active', addedFrom: 'event', fromMilestoneIds: [], ...extra });

/* ---------- 測試世界（做法同 date-precedence-flow-test.mjs 的 world()） ---------- */
// actors 一律帶 addedFrom（不是舊對象），peopleSync.for 設為真實版本鍵，日常工作不會自動整理名單
async function world(name, actors = [], mutate = null) {
  const root = path.join(OUT, String(++seq).padStart(2, '0') + '-' + name), data = path.join(root, 'data');
  fs.mkdirSync(path.join(data, 'company'), { recursive: true });
  fs.mkdirSync(path.join(data, 'ledger'), { recursive: true });
  oldInstall(data, PROTO);
  // 確認單沒有自訂答案；只有 PM-6 使用舊事件題路線。
  const env = { ...process.env, SOS_DATA: data, SOS_ADAPTER: ADAPTER, SOS_NO_OPEN: '1', CZ_NO_WELCOME: '1', ...(name === 'r6-custom' ? { SOS_SHEETS: '0' } : {}) };
  const shell = (...a) => spawnSync(process.execPath, [path.join(PROTO, 'run.mjs'), ...a], { cwd: PROTO, env, encoding: 'utf8', timeout: 120000 });
  shell('--type', 'rhythm', '--trigger', 'manual');
  for (const d of ['asks', path.join('ledger', 'answers')]) { try { for (const f of fs.readdirSync(path.join(data, d))) fs.rmSync(path.join(data, d, f), { force: true }); } catch { } }
  await certifyDirect(data, PROTO, ADAPTER);
  const stateFile = path.join(data, 'ledger', 'state.json');
  const state = () => read(stateFile);
  const save = value => fs.writeFileSync(stateFile, JSON.stringify(value, null, 2));
  const s = state();
  s.company = s.company || {}; s.company.actors = actors;
  s.interviews = { ...(s.interviews || {}), nextOn: '2099-01-01' };
  s.peopleSync = { for: P.peopleSyncKey(s) }; s.rolesSync = { for: 'test' };
  if (mutate) mutate(s, data);
  save(s);
  process.env.SOS_DATA = data;
  const DIR = lib.dataDirs(PROTO);
  return { name, data, DIR, shell, state, save };
}
const packs = W => { try { return fs.readdirSync(W.DIR.asks).filter(f => f.endsWith('.json')).map(f => read(path.join(W.DIR.asks, f))); } catch { return []; } };
const packFile = (W, id) => path.join(W.DIR.asks, id + '.json');
const loadPack = (W, id) => (id && fs.existsSync(packFile(W, id)) ? read(packFile(W, id)) : null);
const inputOf = (W, ref) => (W.state().inputs || []).find(x => x.id === 'in-' + ref) || null;
const actorsOf = W => ((W.state().company || {}).actors || []);
// 新對象題：按 apply.op 找，不寫死題號
const actorQ = pack => ((pack && pack.questions) || []).find(q => q.row?.kind === 'newActor' || (q.options || []).some(o => o.apply && o.apply.op === 'addActor')) || null;
const actorQs = pack => ((pack && pack.questions) || []).filter(q => q.row?.kind === 'newActor' || (q.options || []).some(o => o.apply && o.apply.op === 'addActor'));
const optMode = (q, mode) => ((q && q.options) || []).find(o => o.apply && o.apply.op === 'addActor' && o.apply.mode === mode) || null;
const keepOpt = q => ((q && q.options) || []).find(o => o.apply && o.apply.op === 'keep') || null;
const view = q => q && { id: q.id, ask: q.ask, value: q.value, row: q.row, options: (q.options || []).map(o => ({ text: o.text, rec: !!o.rec, mode: o.apply && o.apply.mode, aliasOf: o.apply && o.apply.aliasOf })) };

let replaySeq = 0;
function replay(items) {
  return { summary: '名單比對測試第 ' + (++replaySeq) + ' 件。', grade: 'said', read: { summary: 'Zero 讀了創辦人原話，對照了現有名單。', highlights: [] }, contrasts: [], items, ...(items.length ? {} : { reason: '這件事沒有改變名單或其他紀錄。' }) };
}
const NA = (name, extra = {}) => ({ kind: 'newActor', name, actorKind: 'customer', why: '原話提到' + name + '，之後可能成為合作對象。', ...extra });
// 送出一件事：先寫 replay-event.json，再寫收件匣筆記（機讀區帶日期），然後跑一次外殼
function submit(W, ref, { date, said, ev }) {
  fs.writeFileSync(path.join(W.data, 'replay-event.json'), JSON.stringify(ev, null, 2));
  fs.mkdirSync(W.DIR.inbox, { recursive: true });
  fs.writeFileSync(path.join(W.DIR.inbox, `${ref}-note-event.md`), `kind: note\ntype: event\nat: ${lib.localIso()}\n\n${said}\n\n\`\`\`json\n${JSON.stringify({ date })}\n\`\`\`\n`);
  const r = W.shell();
  const input = inputOf(W, ref);
  return { ref, input, pack: input ? loadPack(W, input.packId) : null, accepted: !!(input && input.summary === ev.summary), log: (r.stdout || '') + (r.stderr || '') };
}
// 作答：pick 回傳字串；回傳 undefined 的題不答。答案按磁碟上最新一版問題包計雜湊。
function answer(W, pack, pick) {
  // 參考 sheet-e2e-test.mjs：確認單答案以 choice 和 target 交回。
  const answers = pack.questions.map(q => ({ q, v: pick ? pick(q) : q.value })).filter(x => x.v !== undefined).map(({ q, v }) => pack.type === 'changeList' ? (typeof v === 'object' ? { id: q.id, value: v.choice, ...v } : { id: q.id, value: v, choice: v }) : { id: q.id, value: v, ai: q.value, changed: v !== q.value });
  const machine = { format: 'startup-os.ask-reply/0.1', pack: pack.id, confirmedAt: lib.localIso(), batch: answers.map(a => a.id), answers, ...(pack.type === 'changeList' ? { sheet: { basisDate: pack.sheet.basisDate || '2026-11-12', basisAssumed: false } } : {}) };
  const head = ['kind: ask-answer', 'ref: ' + pack.id, 'option: confirm', 'rev: 1', 'hash: ' + (lib.packHash ? lib.packHash(pack) : lib.fnv(JSON.stringify(pack))), 'batch: ' + (answers.length < pack.questions.length), 'shownAt: ' + lib.localIso()];
  fs.mkdirSync(W.DIR.replies, { recursive: true });
  fs.writeFileSync(path.join(W.DIR.replies, `${Date.now()}-ask-answer-${pack.id}.md`), head.join('\n') + '\n\n# 答案\n\n```json\n' + JSON.stringify(machine) + '\n```\n');
  return W.shell();
}
const answerPick = (target, value) => q => (q.id === target.id ? value : q.value);

try {
  /* ---------- 回歸第 1 項：確認單比對及別名 ---------- */
  {
    const W = await world('r1-alias', [A('pc-feng', '何志明')]);
    const e = submit(W, 'R20261110-100000-pm1', { date: '2026-11-10', said: '今日與何志明校長見面，他同意安排試用。', ev: replay([NA('何志明校長')]) });
    const q = actorQ(e.pack);
    ok('PM-1-0 場景：重播被接受並出新對象題', e.accepted && e.pack?.type === 'changeList' && !!q, view(q));
    ok('PM-1-1 相似對象題須決定，可記為現有對象別名', q?.sameThing === true && q.row.similarTo === 'pc-feng' && q.row.similarHow === 'contains' && q.row.candidate === 'pc-feng' && q.row.candidateTitle === '何志明', view(q));
    if (e.pack) answer(W, e.pack, x => x.id === q.id ? undefined : x.value);
    ok('PM-1-未答 不答相似對象不會加入', actorsOf(W).length === 1 && !(actorsOf(W)[0].aliases || []).includes('何志明校長'), actorsOf(W));
    if (e.pack) answer(W, loadPack(W,e.pack.id), answerPick(q, {choice:'retarget',target:'pc-feng'}));
    const ac = actorsOf(W);
    ok('PM-1-2 答記為別名：名單仍只有一個對象', ac.length === 1 && (ac[0].aliases || []).includes('何志明校長'), ac);
    const machine={opId:'op-pm1-withdraw',inputId:e.input.id,how:'withdraw'};
    fs.writeFileSync(path.join(W.DIR.inbox,'R20261113-100000-pm1withdraw-note-inputfix.md'), ['kind: note','type: inputfix','at: '+lib.localIso(),'','撤回','','```json',JSON.stringify(machine),'```',''].join('\n'));
    W.shell();
    const after=actorsOf(W), withdrawn=inputOf(W,e.ref);
    ok('PM-撤回 撤回輸入後現有對象仍有效', withdrawn?.status==='withdrawn' && after.length===1 && after[0].status!=='inactive', {status:withdrawn?.status,actors:after});
    ok('PM-撤回別名記錄 撤回後別名仍在', after.length===1 && after[0].aliases?.includes('何志明校長'), after[0]?.aliases);
  }
  // 出單後別名已由其他途徑記下，重新確認仍視為已處理。
  {
    const W=await world('r1-already-alias',[A('pc-feng','何志明')]);
    const e=submit(W,'R20261110-100000-pm1already',{date:'2026-11-10',said:'何志明校長來電。',ev:replay([NA('何志明校長')])});
    const q=actorQ(e.pack), s=W.state(); s.company.actors[0].aliases=['何志明校長']; W.save(s);
    if(e.pack) answer(W,e.pack,answerPick(q,{choice:'retarget',target:'pc-feng'}));
    const current=inputOf(W,e.ref), actor=actorsOf(W)[0];
    ok('PM-別名已存在 不重複加入且視為已處理',current?.status==='processed' && actor.aliases.filter(n=>n==='何志明校長').length===1 && current.sheetApplied?.[e.pack.id]?.includes(q.id),{input:current?.status,actor});
  }
  // 兩者同批出現（名單原本沒有此人）：只出一題（註：orderEventItems 每件事本來只留一個新對象，這一項亦受其保證）
  {
    const W = await world('r1-same-batch', []);
    const e = submit(W, 'R20261110-100000-pm1b', { date: '2026-11-10', said: '今日見了何志明，即是何志明校長，他同意安排試用。', ev: replay([NA('何志明'), NA('何志明校長')]) });
    const pending = ((e.input && e.input.pendingEventItems) || []).filter(x => x && x.kind === 'newActor');
    ok('PM-1-3 同一件事同批建議「何志明」及「何志明校長」：只出一題新對象題，沒有擱置第二題', e.accepted && actorQs(e.pack).length === 1 && !pending.length, { accepted: e.accepted, qs: e.pack && e.pack.questions.map(x => x.ask), pending });
  }
  // Zero 整理名單同一批：「何志明」與「何志明校長」互相包含，只出一題（派工書 3.2 第 2 點「同批去重」）
  {
    const pure = P.checkPeopleSync({ items: [NA('何志明', { actorKind: 'team', teamType: 'fulltime', role: '校務聯絡' }), NA('何志明校長', { actorKind: 'advisor', role: '顧問' })] }, { actors: [], texts: ['校務聯絡：何志明（已答應加入）及何志明校長（顧問）'] });
    ok('PM-1-4 整理名單核對（純函數）：同批「何志明」及「何志明校長」只保留一項', pure.ok && pure.items.filter(x => x.kind === 'newActor').length === 1, { items: pure.items.map(x => x.name), dropped: pure.dropped });
    const G6 = '校務聯絡：何志明（已答應加入）及何志明校長（顧問）';
    const W = await world('r1-people-sync', [], (s, data) => {
      const pf = path.join(data, 'company', 'page.json'), cf = path.join(data, 'ledger', 'confirmed.json');
      const page = read(pf), conf = read(cf);
      page.glance.rows.push({ id: 'g6', plan: 'G6', label: '已有人負責的事', kind: 'text', value: G6, origin: 'ai' });
      conf.values = conf.values || {}; conf.values.g6 = G6;
      fs.writeFileSync(pf, JSON.stringify(page, null, 2)); fs.writeFileSync(cf, JSON.stringify(conf, null, 2));
      s.peopleSync.requested = true;
    });
    W.shell();
    const sp = packs(W).filter(p => p.peopleSync);
    ok('PM-1-5 場景：創辦人要求整理名單，Zero 交回後出一包整理名單題', sp.length === 1, { n: sp.length, ps: W.state().peopleSync });
    ok('PM-1-6 整理名單端到端：同批「何志明」及「何志明校長」只出一題', sp.length === 1 && actorQs(sp[0]).length === 1, sp[0] && sp[0].questions.map(x => x.ask));
  }

  /* ---------- 回歸第 2 項：兩張未答確認單 ---------- */
  {
    const W = await world('r2-two-packs', []);
    const e1=submit(W,'R20261110-100000-pm2a',{date:'2026-11-10',said:'今日與何志明通電話，他想了解價錢。',ev:replay([NA('何志明')])});
    const e2=submit(W,'R20261111-100000-pm2b',{date:'2026-11-11',said:'何志明校長來信，表示學校有興趣試用。',ev:replay([NA('何志明校長')])});
    const q1=actorQ(e1.pack),q2=actorQ(e2.pack),before2=q2 && structuredClone(q2);
    ok('PM-2-0 兩件事各出一張未答確認單',e1.accepted && e2.accepted && e1.pack?.type==='changeList' && e2.pack?.type==='changeList' && q1 && q2 && !q1.row.similarTo && !q2.row.similarTo && e1.pack.id!==e2.pack.id,{q1:view(q1),q2:view(q2)});
    if(e1.pack) answer(W,e1.pack,answerPick(q1,{choice:'accept'}));
    const added=actorsOf(W).find(a=>a.name==='何志明');
    ok('PM-2-1 先加入何志明',actorsOf(W).length===1 && !!added,actorsOf(W));
    if(e2.pack) answer(W,e2.pack,answerPick(q2,{choice:'accept'}));
    const p2=loadPack(W,e2.pack.id), r2=actorQ(p2), store=read(path.join(W.DIR.answers,e2.pack.id+'.json'));
    ok('PM-2-2 第二張確認時發現近似，交回決定',actorsOf(W).length===1 && store.sheetResult?.changed.some(x=>x.rowId===q2.id && x.reason==='similar') && r2?.sameThing===true && r2.row.similarTo===added?.id && r2.row.candidate===added?.id, {r2:view(r2),result:store.sheetResult});
    ok('PM-2-3 轉題保留原題欄位',!!r2 && r2.id===before2.id && r2.priority===before2.priority && r2.why===before2.why && r2.effect===before2.effect && Object.keys(before2).every(k=>k in r2),{before:before2,after:r2});
    await new Promise(resolve=>setTimeout(resolve,1100));
    if(p2) answer(W,p2,answerPick(r2,{choice:'retarget',target:added.id}));
    const ac=actorsOf(W);
    ok('PM-2-4 再答記為別名，名單仍只有一個對象',ac.length===1 && (ac[0].aliases||[]).includes('何志明校長'),ac);
  }
  {
    const W=await world('r2-apply-time',[]);
    const e=submit(W,'R20261110-100000-pm2c',{date:'2026-11-10',said:'何志明校長來電，想預約參觀。',ev:replay([NA('何志明校長')])});
    const q=actorQ(e.pack);
    ok('PM-2-5 場景：出單時未有近似',e.accepted && e.pack?.type==='changeList' && !!q && !q.sameThing,view(q));
    {const s=W.state();s.company.actors=[A('pc-feng','何志明')];W.save(s);}
    if(e.pack) answer(W,e.pack,answerPick(q,{choice:'accept'}));
    const next=loadPack(W,e.pack.id),nq=actorQ(next),store=read(path.join(W.DIR.answers,e.pack.id+'.json'));
    ok('PM-2-6 新增時發現近似，不直接加入',actorsOf(W).length===1 && !actorsOf(W).some(a=>a.name==='何志明校長') && store.sheetResult?.changed.some(x=>x.reason==='similar'),actorsOf(W));
    ok('PM-2-7 同一題補上別名候選',nq?.sameThing===true && nq.row.similarTo==='pc-feng' && nq.row.similarHow==='contains' && nq.row.candidateTitle==='何志明',view(nq));
    // 乙 89：真實確認流程寫入答案檔的相近結果要保存相近對象，作答頁讀 change.now.similarName／similarTo 不可拋錯
    const sim=(store.sheetResult?.changed||[]).find(x=>x.rowId===q?.id && x.reason==='similar');
    let simRead=''; try { const c=JSON.parse(JSON.stringify(sim)); simRead=c.now.similarName || c.now.similarTo; } catch { simRead=''; }
    ok('PM-2-9 相近結果保存相近對象編號及名稱，頁面取值不拋錯',sim?.now?.similarTo==='pc-feng' && sim.now.similarName==='何志明' && simRead==='何志明',sim);
    await new Promise(resolve=>setTimeout(resolve,1100));
    if(next) answer(W,next,answerPick(nq,{choice:'retarget',target:'pc-feng'}));
    ok('PM-2-8 記為別名，名單仍只有一個對象',actorsOf(W).length===1 && (actorsOf(W)[0].aliases||[]).includes('何志明校長'),actorsOf(W));
  }

  /* ---------- 回歸第 4 項：答「另一個對象，加入」確實新增第二個對象 ---------- */
  {
    const W = await world('r4-other', [A('pc-feng', '何志明')]);
    const e = submit(W, 'R20261110-100000-pm4', { date: '2026-11-10', said: '今日與何志明校長見面，他是另一間學校的校長。', ev: replay([NA('何志明校長')]) });
    const q = actorQ(e.pack);
    ok('PM-4-0 場景：近似對象可選另一個加入', e.accepted && e.pack?.type==='changeList' && q?.sameThing===true && q.row.similarTo==='pc-feng', view(q));
    if (e.pack) answer(W, e.pack, answerPick(q, {choice:'accept'}));
    const ac = actorsOf(W), nu = ac.find(a => a.name === '何志明校長'), old = ac.find(a => a.id === 'pc-feng');
    ok('PM-4-1 答「另一個對象，加入」：名單新增第二個對象「何志明校長」', ac.length === 2 && !!nu && nu.kind === 'customer' && nu.id !== 'pc-feng', ac);
    ok('PM-4-2 原有「何志明」不變（沒有加別名）', !!old && old.name === '何志明' && !(old.aliases || []).length, old);
    const again = submit(W, 'R20261112-100000-pm4b', { date: '2026-11-12', said: '何志明校長再來電確認日期。', ev: replay([NA('何志明校長')]) });
    ok('PM-4-3 之後再建議「何志明校長」：已在名單，不再出題', again.accepted && !actorQ(again.pack), again.pack && again.pack.questions.map(x => x.ask));
  }

  /* ---------- 回歸第 6 項：自訂答案兩次之後，其後事件再提到同一名稱，仍會出題 ---------- */
  {
    const W = await world('r6-custom', []);
    const key = P.norm('王伯');
    const e1 = submit(W, 'R20261110-100000-pm6a', { date: '2026-11-10', said: '今日與王伯見面，他是本地農務前輩。', ev: replay([NA('王伯', { actorKind: 'advisor', role: '農務顧問' })]) });
    const q1 = actorQ(e1.pack);
    ok('PM-6-0 場景：事件出「王伯」新對象題', e1.accepted && !!q1, view(q1));
    if (e1.pack) answer(W, e1.pack, answerPick(q1, '先不決定，我再想想'));
    let ps = W.state().peopleSync || {};
    ok('PM-6-1 第一次自訂答案：不算拒絕、不加入；記下原話；放回擱置清單再問一次', !(ps.declined || {})[key] && (ps.reasked || {})[key] === 1 && (ps.pending || []).some(x => x && x.name === '王伯') && !actorsOf(W).some(a => a.name === '王伯'), ps);
    W.shell();
    const sp1 = packs(W).filter(p => p.peopleSync);
    ok('PM-6-2 下一次外殼放出整理名單包，再問「王伯」一次', sp1.length === 1 && /王伯/.test((actorQ(sp1[0]) || {}).ask || ''), sp1.map(p => p.questions.map(x => x.ask)));
    if (sp1[0]) answer(W, sp1[0], q => (actorQ(sp1[0]) === q ? '還是先不要' : q.value));
    const s2 = W.state(); ps = s2.peopleSync || {};
    const sp2 = packs(W).filter(p => p.peopleSync);
    // 0.44.0：第二次自訂答案只結束這一題，不再永久封鎖名稱；名稱鍵不留在 reasked
    ok('PM-6-3 第二次自訂答案：這一題結束（沒有新包、擱置清空、packId 清空），仍不算拒絕', sp2.length === 1 && !(ps.pending || []).length && !ps.packId && !(ps.declined || {})[key], { packs: sp2.length, pending: ps.pending, packId: ps.packId, reasked: ps.reasked });
    ok('PM-6-4 第二次自訂答案的回饋句為 peopleCustomClosed', (s2.events || []).some(e => e.title === T('peopleCustomClosed', { n: '王伯', s: '還是先不要' })), (s2.events || []).slice(-3).map(e => e.title));
    ok('PM-6-5 名稱沒有留下永久封鎖（reasked 沒有「王伯」）', !(ps.reasked || {})[key], ps.reasked);
    const e3 = submit(W, 'R20261112-100000-pm6b', { date: '2026-11-12', said: '王伯今日再來電，願意擔任顧問。', ev: replay([NA('王伯', { actorKind: 'advisor', role: '農務顧問' })]) });
    ok('PM-6-6 其後事件再提到「王伯」：仍會出新對象題', e3.accepted && !!actorQ(e3.pack), { accepted: e3.accepted, qs: e3.pack && e3.pack.questions.map(x => x.ask), log: e3.log.slice(-300) });
  }

  /* ---------- 回歸第 9 項：舊資料已封鎖的名稱，升級後解除封鎖 ---------- */
  {
    const W = await world('r9-legacy', [A('pc-1', '陳經理', 'partner')]);
    // 0.44.0 前的舊格式（run.mjs customAnswered 舊寫法）：新對象以正規化名稱為鍵、改類別以 kind:編號:類別 為鍵，值 2 = 已再問兩次、永久不再建議
    const legacy = { [P.norm('王伯')]: 2, 'kind:pc-1:advisor': 2 };
    { const s = W.state(); s.peopleSync = { ...s.peopleSync, reasked: legacy, declined: { [P.norm('李叔')]: 1 }, applied: { 'ask-old': ['q1'] } }; W.save(s); }
    const before = W.state().peopleSync;
    W.shell('--type', 'rhythm', '--trigger', 'manual');
    const after = W.state().peopleSync || {};
    ok('PM-9-1 升級後（跑一次日常工作）：名稱封鎖鍵清走', !Object.hasOwn(after.reasked || {}, P.norm('王伯')), after.reasked);
    ok('PM-9-2 改類別鍵值 2 或以上清除、值 1 保留，其餘紀錄原樣保留', Object.entries(before.reasked || {}).filter(([k]) => k.startsWith('kind:')).every(([k, v]) => v >= 2 ? !Object.hasOwn(after.reasked || {}, k) : v !== 1 || after.reasked[k] === 1) && after.for === before.for && JSON.stringify(after.declined) === JSON.stringify(before.declined) && JSON.stringify(after.applied) === JSON.stringify(before.applied), { before, after });
    W.shell('--type', 'rhythm', '--trigger', 'manual');
    const again = W.state().peopleSync || {};
    ok('PM-9-3 冪等：再跑一次，peopleSync 紀錄不變', JSON.stringify({ r: again.reasked, d: again.declined, a: again.applied, f: again.for }) === JSON.stringify({ r: after.reasked, d: after.declined, a: after.applied, f: after.for }), { after, again });
    const e = submit(W, 'R20261112-100000-pm9', { date: '2026-11-12', said: '王伯今日來電，願意擔任農務顧問。', ev: replay([NA('王伯', { actorKind: 'advisor', role: '農務顧問' })]) });
    ok('PM-9-4 解除封鎖後，事件提到「王伯」會出新對象題', e.accepted && !!actorQ(e.pack), { accepted: e.accepted, qs: e.pack && e.pack.questions.map(x => x.ask), log: e.log.slice(-300) });
  }
} catch (error) {
  ok('PM-X 測試程式出錯', false, String(error && error.stack || error));
}

const pass = results.filter(result => result.pass).length;
console.log(`\n${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
