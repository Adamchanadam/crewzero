// CrewZero 問題包入口（唔綁定 AI）：將一個問題包放上待決事項，開頁面畀創辦人答。
// 用法：node ask.mjs --desk              打開 CrewZero（冇開就喺背景開，唔使任何視窗）
//       node ask.mjs --dashboard         打開 CrewZero（同一個伺服器）；加 --demo 開虛構示範（加 --reset-demo 重建）
//       node ask.mjs --dashboard --brain <資料夾>   生意大腦讀取一個試驗資料夾（只讀）；--brain off 取消
//       node ask.mjs <問題包.json>      放上去並打開頁面
//       node ask.mjs <問題包.json> --no-open
//       node ask.mjs --list              列出等緊答嘅問題包
//       node ask.mjs --read <檔案>        只讀附件，辨認逐字稿、講者例句、字數及已確認常用名稱表與公司概覽的名稱及用詞
//       node ask.mjs --check-minutes <紀錄檔> [--transcript <逐字稿檔>] [--print-fixed] 只讀核對會議紀錄
//       node ask.mjs --dashboard --sim <實例資料夾>   模擬實例（資料喺 <實例>/data，預設 4650；假 AI 喺 <實例>/../tools）
// 格式同出題規則：ask-format.md。超過 12 條會按優先自動拆包；答過嘅題目會自動拎走。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dataDirs, preparePacks, listPacks, readJSON, rootId, legacyRootId, SERVER_VERSION, BASE_PORT, NAMES, hostArg, hostUnknownText, currentTool, writeInstallHost } from './ask-lib.mjs';
import { placePack } from './store-lib.mjs';
import { rhythmOf } from './rhythm-lib.mjs';
import { fuseOf, startsOnDay } from './pace-lib.mjs';
import { pipelineOf } from './brain-lib.mjs';
import { peopleView, resolveActorId } from './people-ops.mjs';
import { seedDemo, DEMO_DIR } from './demo-seed.mjs';
import { dashboardState, guideCard } from './dash-lib.mjs';
import { officeKind, officeToText } from './office-text.mjs';
import { isPdf, pdfToText } from './pdf-text.mjs';
import { detect, samples, mapTemplate, isPageLine } from './transcript-lib.mjs';
import { oneLinerOf, readFounderOpsSnapshot, applyFounderOps } from './dash-lib.mjs';
import { overviewLines, termLines } from './minutes-lib.mjs';
import { checkMinutes, fixMinutes } from './minutes-check.mjs';
import { readMoney } from './money-store.mjs';
import { liveRecords, monthMetrics, monthsBack } from './money-lib.mjs';
import { FILE_MAX_BYTES, FILE_MAX_MB } from './limits.mjs';
import { validate as validateExtension } from './ext-lib.mjs';
import { listExtensions, readExtensionRows } from './ext-store.mjs';
import { readCanvas } from './canvas-store.mjs';
import { companyPage, stripPrivate } from './company-page.mjs';
// 讀背景及轉會議紀錄用的公司資料，與畫面相同：帳本疊加創辦人已存好、外殼未合併的修改（示範資料不疊加，與 dash-lib 一致）。
function effectiveState() {
  const raw = readJSON(path.join(DIR.ledger, 'state.json'), null);
  if (!raw || raw.demo === true) return raw;
  const snap = readFounderOpsSnapshot(DIR);
  return applyFounderOps(snap.state, snap.pending) || snap.state;
}

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const STATUS_ONLY = args.includes('--status');
const BRIEF = args.includes('--brief');
const READ_AT = args.indexOf('--read');
const RECORDS = args.includes('--records');
const CHECK_EXTENSION_AT = args.indexOf('--check-extension');
const CHECK_MINUTES_AT = args.indexOf('--check-minutes');
// 模擬實例（設計稿第 8 節）：獨立資料夾、模擬時鐘、預設 4650；唔係生意證據
const si = args.indexOf('--sim');
const PORT0 = si >= 0 ? 4650 : BASE_PORT;
if (si >= 0) {
  const inst = path.resolve(args[si + 1] || '.'), fake = path.join(inst, '..', 'tools', 'adapter-fake.json');
  process.env.SOS_SIM = '1'; process.env.SOS_DATA = path.join(inst, 'data');
  if (fs.existsSync(fake)) process.env.SOS_ADAPTER = fake;
}
// 示範（虛構公司「月月鮮烘」）：用另一個資料夾，唔會郁真實資料；未有就建
if (args.includes('--demo')) process.env.SOS_DATA = DEMO_DIR;
const HOST_OPT = hostArg(args);   // --host：打開 CrewZero 所用的 AI 工具（技能傳入）；只在打開頁面（--dashboard）時寫 install-host.json（需求 P18）
if (HOST_OPT.bad) { console.log('[CrewZero] ' + hostUnknownText(HOST_OPT.value) + '今次沒有改動任何檔案。'); process.exit(1); }   // 先驗參數，未寫任何檔（Sol 第 7 至 8 批閱碼應改 11）
const DIR = dataDirs(ROOT, { create: !STATUS_ONLY && !BRIEF && !RECORDS && CHECK_EXTENSION_AT < 0 && CHECK_MINUTES_AT < 0 && READ_AT < 0 });
if (HOST_OPT.id && args.includes('--dashboard') && fs.existsSync(DIR.ledger)) writeInstallHost(DIR.ledger, HOST_OPT.id);
if (fs.existsSync(DIR.ledger)) currentTool(DIR.ledger);
if (STATUS_ONLY) {
  if (!fs.existsSync(DIR.data)) {
    console.log('未能讀取目前安排：尚未找到 CrewZero 資料。');
    process.exit(1);
  }
  let firstWeek = ''; try { firstWeek = fs.readFileSync(path.join(ROOT, 'FIRST-WEEK.md'), 'utf8'); } catch {}
  let card = null; try {
    const c = readJSON(path.join(DIR.ledger, 'adapter-cert.json'), null);
    card = guideCard(firstWeek, dashboardState(DIR, { cert: c && c.host ? { host: c.host, label: c.label, certifiedAt: c.certifiedAt } : null }));
  } catch {
    // 剛安裝（未打開過頁面）：帶 --host 安裝會先建 ledger\install-host.json，其餘資料夾未建；照未設定 AI 指引（驗收例 9）
    if (!fs.existsSync(DIR.ledger) || (!fs.existsSync(DIR.asks) && !readJSON(path.join(DIR.ledger, 'adapter-cert.json'), null))) card = guideCard(firstWeek, { guide: 'noAI', todo: [] });
  }
  if (!card || !card.today || !card.button) {
    console.log('未能讀取目前安排：目前沒有可顯示的下一步。');
    process.exit(1);
  }
  console.log('目前：' + card.today);
  console.log('下一步：' + card.button + '（在 CrewZero 按此按鈕）');
  console.log('重新打開：在 AI 對話輸入 ' + NAMES.cmd('dashboard') + '（或說「打開 CrewZero」）');
  process.exit(0);
}
// 會議逐字稿及會議紀錄共用的只讀讀檔方式；不建立資料夾、不寫旁檔。
function readSupportedText(file) {
  if (!file) return { ok: false, message: NAMES.ui.minReadMissing };
  let buf;
  try {
    const st = fs.statSync(file);
    if (!st.isFile()) throw new Error('not-file');
    buf = fs.readFileSync(file);
  } catch {
    return { ok: false, message: NAMES.ui.minReadMissing };
  }
  const name = path.basename(file);
  let converted;
  if (isPdf(name)) converted = pdfToText(buf, name);
  else if (officeKind(name)) converted = officeToText(buf, name);
  else if (/\.(?:txt|md)$/i.test(name)) converted = { ok: true, text: buf.toString('utf8') };
  else return { ok: false, message: NAMES.ui.minReadUnsupported };
  if (!converted || !converted.ok || typeof converted.text !== 'string') {
    return { ok: false, message: NAMES.ui.minReadFailed };
  }
  return { ok: true, name, text: converted.text };
}
// --check-minutes：只讀核對對話路徑寫出的會議紀錄；需要時印出機械補正後全文，不寫回任何檔案。
if (CHECK_MINUTES_AT >= 0) {
  const minutes = readSupportedText(args[CHECK_MINUTES_AT + 1] || '');
  if (!minutes.ok) {
    console.log('會議紀錄檢查：有 1 項要修正');
    console.log('- ' + minutes.message);
    process.exit(1);
  }
  const transcriptAt = args.indexOf('--transcript');
  let transcript = '';
  if (transcriptAt >= 0) {
    const source = readSupportedText(args[transcriptAt + 1] || '');
    if (!source.ok) {
      console.log('會議紀錄檢查：有 1 項要修正');
      console.log('- 無法讀取逐字稿，未能核對會議紀錄。');
      process.exit(1);
    }
    transcript = source.text;
  }
  const detected = transcript ? detect(transcript) : null;
  const speakers = detected ? detected.generic.concat(detected.named).length : 0;
  const checked = checkMinutes(minutes.text, { transcript, speakers, expect: 'v2' });   // 對話路徑新寫的紀錄要新版十節（嚴重缺陷 G6-01）
  console.log(checked.ok ? '會議紀錄檢查：合格' : `會議紀錄檢查：有 ${checked.errors.length} 項要修正`);
  for (const error of checked.errors) console.log('- ' + error);
  if (args.includes('--print-fixed')) {
    console.log('---');
    console.log(fixMinutes(minutes.text, { transcript, speakers }).replace(/\n$/u, ''));
  }
  process.exit(checked.ok ? 0 : 1);
}
// --read：只讀一份附件，讓「和 Zero 討論」先辨認會議逐字稿及講者，並附已確認常用名稱表與公司概覽的名稱及用詞；不建立資料夾、不寫旁檔。
if (READ_AT >= 0) {
  const read = readSupportedText(args[READ_AT + 1] || '');
  if (!read.ok) { console.log(read.message); process.exit(1); }
  const { text, name } = read;
  const found = detect(text), labels = found.generic.concat(found.named);
  console.log(NAMES.t('minReadTranscript', { v: found.transcript ? NAMES.ui.minReadYes : NAMES.ui.minReadNo }));
  // J7：檔案開頭幾行（常寫有會議日期、地點），免得創辦人再答一次逐字稿已寫的日期
  const head = text.split(/\r?\n/).map(line => line.trim()).filter(line => line && !/^<!--.*-->$/u.test(line) && !isPageLine(line)).slice(0, 3);
  if (found.transcript && head.length) { console.log(NAMES.ui.minReadHead); head.forEach(line => console.log('- ' + line.slice(0, 160))); }
  console.log(NAMES.t('minReadLabels', { v: labels.length ? labels.join('、') : NAMES.ui.minReadNone }));
  labels.forEach(function (label) {
    console.log(NAMES.t('minReadSample', { label }));
    samples(text, label, 3).forEach(function (line) { console.log('- ' + line); });
  });
  console.log(NAMES.t('minReadWords', { n: [...text.replace(/\s/g, '')].length }));
  // 2026-12-03 第 3 日（J7-2 走查找到）：交給 Zero 時內容第二行要照填的講者對照，格式只由 transcript-lib 定一處（核對只要求 Speaker N 一類標籤有對照）
  if (found.transcript && found.generic.length) { console.log(NAMES.ui.minReadMap); console.log(mapTemplate(found.generic)); }
  const state = effectiveState();
  const terms = termLines(((state && state.company) || {}).terms || []);
  if (terms.length) {
    console.log(NAMES.ui.minReadTerms);
    terms.forEach(line => console.log(line));
  }
  const companyNames = overviewLines(readJSON(path.join(DIR.company, 'page.json'), null), readJSON(path.join(DIR.ledger, 'confirmed.json'), null), readCanvas(DIR, { proto: ROOT }), state);
  if (companyNames.length) {
    console.log(NAMES.ui.minReadOverview);
    companyNames.forEach(line => console.log(line));
  }
  process.exit(0);
}
// --records：只讀匯出已確認、未作廢的公司及業績資料，供創辦人自行保存或分析。
if (RECORDS) {
  const state = readJSON(path.join(DIR.ledger, 'state.json'), {}) || {}, page = readJSON(path.join(DIR.company, 'page.json'), {}) || {};
  const money = readMoney(DIR), now = new Date(), endMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const records = liveRecords(money.records);
  const months = monthsBack(endMonth, 12).map(month => ({ month, ...monthMetrics(records, month, money.mainCurrency, money.links) }));
  const out = {
    schema: 1,
    company: { name: String(page?.company?.name || ''), mainCurrency: money.mainCurrency || '' },
    people: (((state.company || {}).actors) || []).filter(person => person && !person.mergedInto && person.status !== 'inactive').map(person => ({ id: person.id, name: person.name, kind: person.kind, ...(person.org ? { org: person.org } : {}), ...(person.role ? { role: person.role } : {}) })),
    milestones: (state.milestones || []).map(item => ({ id: item.id, name: item.short, state: item.state })),
    goal: ((state.goals || {}).quarter) || null,
    money: { records, months }
  };
  console.log(JSON.stringify(out, null, 2));
  process.exit(0);
}
// --check-extension <資料夾名>：只讀核對宣告及資料列，不建立或修改任何檔案。
if (CHECK_EXTENSION_AT >= 0) {
  const folder = String(args[CHECK_EXTENSION_AT + 1] || '');
  const item = listExtensions(ROOT, DIR).find(entry => entry.folder === folder);
  if (!item) { console.log(JSON.stringify({ ok: false, error: '找不到延伸功能' })); process.exit(1); }
  if (!item.decl) { console.log(JSON.stringify({ ok: false, folder, validate: { ok: false, errors: [item.error || '設定不符合格式'] }, tables: [] }, null, 2)); process.exit(1); }
  const tables = item.decl.tables.map(table => ({ id: table.id, ...readExtensionRows(ROOT, DIR, folder, table.id) }));
  const checked = validateExtension(item.decl);
  console.log(JSON.stringify({ ok: checked.ok && tables.every(table => table.ok), folder, validate: checked, tables }, null, 2));
  process.exit(checked.ok && tables.every(table => table.ok) ? 0 : 1);
}
// --brief：只讀，印一段白話背景給 AI 對話討論前閱讀。不印檔案路徑、編號、秘密、通行證；沒有資料就印一句中文並以非零結束。
if (BRIEF) {
  const state = effectiveState(), page = readJSON(path.join(DIR.company, 'page.json'), null);
  if (!state || !page || !page.company) { console.log(NAMES.ui.briefNone); process.exit(1); }
  const clip = (t, n) => { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
  const day = d => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || '')); return m ? `${+m[2]} 月 ${+m[3]} 日` : ''; };
  const safe = t => stripPrivate(clip(t, 120));   // 去除做法與一頁公司資料共用（company-page.mjs）
  let ds = {}; try { ds = dashboardState(DIR, {}) || {}; } catch { }
  const out = [];
  const sentence = oneLinerOf(page, state);
  out.push('公司：' + safe(page.company.name) + (sentence ? '。' + safe(sentence) : ''));
  const q = ds.goals && ds.goals.quarter;
  if (q && q.text) out.push('目前目標：' + safe(q.text) + (q.endsOn ? '（目標日：' + day(q.endsOn) + '）' : ''));
  const na = ds.nextAction;
  if (na && na.text && !na.missing && !na.cancelledAt) out.push('下一個對外動作：' + safe(na.text) + (na.date ? '（' + day(na.date) + '）' : ''));
  const todo = (ds.todo || []).slice(0, 5);
  if (todo.length) out.push('待決事項（最多 5 項）：' + todo.map(t => safe(t.text)).join('；'));
  const as = ((state.company || {}).assumptions || []).slice(0, 8);
  if (as.length) out.push('假設及對方做到哪一步：' + as.map(a => safe(a.text) + '（' + NAMES.evName(a.grade || 'guess') + '）').join('；'));
  const modelCanvas = readCanvas(DIR, { proto: ROOT });
  if (modelCanvas.confirmed && modelCanvas.view) {
    const labels = { partners: '關鍵伙伴', activities: '關鍵活動', resources: '關鍵資源', value: '價值', relationship: '客戶關係', channel: '渠道', customer: '客戶', cost: '成本', revenue: '收入', problem: '對方的問題', alternatives: '現有替代方案' };
    const cells = Object.entries(labels).map(([key, label]) => {
      const cell = key === 'problem' || key === 'alternatives' ? modelCanvas.view.cells.customer?.sub?.[key] || modelCanvas.view.cells[key] : modelCanvas.view.cells[key];
      const text = safe(cell && cell.text);
      return text ? label + '：' + text : '';
    }).filter(Boolean);
    if (cells.length) out.push(NAMES.ui.readingTitle + '：' + cells.join('；'));
  }
  // 人物及機構名單：每個仍有效的外部對象一行（名稱、類別、推進格位、最近接觸、下一步及日期），按類別分段，段內先列十四日以上沒有接觸或下一步逾期者，每段最多 4 個；團隊成員一行（名稱、角色、負責）。不印編號、聯絡方式、已不再接觸的對象
  {
    const d0 = new Date(), p2 = n => String(n).padStart(2, '0'), todayS = `${d0.getFullYear()}-${p2(d0.getMonth() + 1)}-${p2(d0.getDate())}`;
    let pv = null; try { pv = peopleView(state, { today: todayS }); } catch { }
    // 格位、最近接觸、逾期都用對象推進（brain-lib 的 pipelineOf／contactDueOf）同一個判斷：格位高於未接觸而沒有接觸紀錄的，不寫「還沒有接觸」，也不當逾期
    const stageBy = new Map(), pr = new Map(); try { for (const p of pipelineOf(DIR, { state, today: todayS }).prospects || []) { stageBy.set(p.id, p.stage || 0); pr.set(p.id, p); } } catch { }
    const stationName = id => (((state.milestones || []).find(m => m && m.id === id)) || {}).short || '';
    if (pv) {
      for (const k of ['customer', 'partner', 'investor', 'advisor']) {
        const group = pv.external.filter(p => p.kind === k);
        if (!group.length) continue;
        const late = p => ((pr.get(p.id) || {}).gapDays != null && pr.get(p.id).gapDays >= 14) || (p.nextTask && p.nextTask.dueAt && p.nextTask.dueAt < todayS);
        const sorted = group.slice().sort((a, b) => (late(b) ? 1 : 0) - (late(a) ? 1 : 0));
        const line = p => safe(p.name) + '（' + [p.org ? safe(p.org) : '', p.stage === 0 || !stageBy.get(p.id) ? '未接觸' : NAMES.evName(NAMES.EV_KEYS[stageBy.get(p.id)]),
          (pr.get(p.id) || {}).lastContact ? '最近接觸 ' + day(pr.get(p.id).lastContact.date) : stageBy.get(p.id) > 0 ? NAMES.dash.ppl_noRecord : '還沒有接觸', p.nextTask ? '下一步：' + safe(p.nextTask.title) + (p.nextTask.dueAt ? '，' + day(p.nextTask.dueAt) : '') : ''].filter(Boolean).join('；') + '）';
        out.push(NAMES.dash['ppl_kind_' + k] + '：' + sorted.slice(0, 4).map(line).join('；') + (sorted.length > 4 ? '；另有 ' + (sorted.length - 4) + ' 個' : ''));
      }
      const members = pv.team.filter(p => p.team.state !== 'left');
      if (members.length) out.push('團隊成員：' + members.map(p => {
        const mine = (state.tasks || []).filter(t => t && !['done', 'cancelled'].includes(t.status) && resolveActorId(((state.company || {}).actors) || [], t.owner) === p.id).map(t => safe(t.title)).slice(0, 2);
        return safe(p.name) + '（' + [p.role ? safe(p.role) : '', '負責：' + ([...p.team.owns.map(stationName).filter(Boolean), ...mine].join('、') || '分工未定'), p.team.state === 'paused' ? NAMES.ui.pbOwnPaused : ''].filter(Boolean).join('；') + '）';
      }).join('；'));
    }
  }
  const ST = { unprocessed: 'Zero 處理中', awaitingFounder: '等你確認', processed: '已處理' };
  const inputs = (state.inputs || []).filter(i => i && i.title).slice().sort((a, b) => String(b.receivedAt).localeCompare(String(a.receivedAt))).slice(0, 5);
  if (inputs.length) out.push('最近交給 Zero 的事：' + inputs.map(i => safe(i.title) + '（' + (ST[i.status] || '已處理') + '）').join('；'));
  const runs = (state.runs || []).filter(r => r.state === 'ended' && r.summary).slice(-3).reverse();
  if (runs.length) out.push('最近三次 Zero 工作：' + runs.map(r => day(r.startedAt) + ' ' + safe(r.summary)).join('；'));
  // J2 U3（N-146）：與外殼保險絲同一算法（節奏檔的上限、按工作日計）
  let lines = []; try { lines = fs.readFileSync(path.join(DIR.ledger, 'ai-starts.log'), 'utf8').split('\n'); } catch { }
  const d = new Date(), p2 = n => String(n).padStart(2, '0'), used = startsOnDay(lines, state, `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`).total, cap = fuseOf(state);
  out.push('今日 Zero 還可以工作 ' + Math.max(0, cap - used) + ' 次（上限 ' + cap + ' 次）。');
  // A13／I03（2026-12-03）：上面是截短的背景；之後印一頁公司資料全文（不截字，與公司概覽頁「複製公司資料」同一份），討論讀到齊全的現行資料
  let full = ''; try { full = companyPage(DIR, { proto: ROOT }); } catch { }
  if (full) out.push('', full.trimEnd());
  console.log(out.join('\n'));
  process.exit(0);
}
// J10 單元 3b（需求清單 A11）：示範不複製真實資料夾的 AI 認證；示範沒有 AI，畫面照實寫未設定
if (args.includes('--demo')) seedDemo(DEMO_DIR, { copyCert: false, reset: args.includes('--reset-demo') });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let legacyServer = null;

async function findServer() {
  legacyServer = null;
  for (let p = PORT0; p < PORT0 + 10; p++) {
    try {
      const response = await fetch(`http://127.0.0.1:${p}/api/health`, { signal: AbortSignal.timeout(800) });
      const j = response.ok ? await response.json() : null;
      if (j && j.version === SERVER_VERSION && j.root === rootId(DIR.data)) return `http://127.0.0.1:${p}/`;
    } catch { }
    // 舊版只有公開 /api/status，沒有通行證；發現後不可沿用，交由新版開機流程關閉或安全地阻擋。
    try {
      const response = await fetch(`http://127.0.0.1:${p}/api/status`, { signal: AbortSignal.timeout(800) });
      const j = response.ok ? await response.json() : null;
      if (j && (j.root === rootId(DIR.data) || j.root === legacyRootId(DIR.data)) && Number(j.pid) > 0) legacyServer = { port: p, busy: !!j.busy };
    } catch { }
  }
  return null;
}
async function ensureServer(noOpen = false) {
  let url = await findServer();
  if (url) return url;
  spawn(process.execPath, [path.join(ROOT, 'server.mjs'), ...(noOpen ? ['--no-open'] : []), ...(si >= 0 ? ['--port', String(PORT0)] : [])], { cwd: ROOT, detached: true, stdio: 'ignore', windowsHide: true }).unref();
  for (let i = 0; i < 20 && !url; i++) { await sleep(500); url = await findServer(); }
  return url;
}
// 打開頁面：唔係自己開瀏覽器，而係請伺服器開（裝置通行證，設計 2026-10-31 第 3.2 節）。伺服器自己產生一次性連結交畀系統瀏覽器，
// 回應唔含連結，所以呢個程式（同叫佢嘅 AI 對話）永遠攞唔到通行證；呢度印出嘅網址只係普通網址。
async function openPage(url, page) {
  if (args.includes('--no-open') || process.env.SOS_NO_OPEN) return { ok: true, skipped: true };
  try {
    const response = await fetch(url + 'api/pass/open', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ page }), signal: AbortSignal.timeout(5000) });
    let body = null; try { body = await response.json(); } catch { }
    if (response.ok && body && body.ok === true) return { ok: true };
    // 呢度印出嘅句會由 AI 轉述畀創辦人：只用中文原因同做法，唔印狀態碼或者英文
    return { ok: false, message: typeof body?.message === 'string' && /[一-鿿]/.test(body.message) ? body.message : 'CrewZero 未有接受這次開頁要求。請稍等十秒，再說一次。' };
  } catch { return { ok: false, message: 'CrewZero 未有回應。請稍等十秒，再說一次。' }; }
}

// --tell <草稿.json>：把「與 Zero 討論」得出的一件事交給 Zero（發生了一件事／請 Zero 做一件事／想改計劃）。
// 草稿 { "type": "event"|"order"（adhoc＝請 Zero 做一件事，第一版收起，拒收）, "text": "…", "date"?: "YYYY-MM-DD", "files"?: ["路徑", …] }。
// 這裏只做草稿檢查及讀檔（附件必須是創辦人項目資料夾內已存在的普通檔），然後經本機伺服器的 /api/tell 送出：
// 伺服器之後與網頁送出完全同一條驗證及處理路徑（公司概覽要已確認、字數、附件類型及大小），所以這裏不寫入任何檔案，失敗也不會留下半寫入。
const ti = args.indexOf('--tell');
if (ti >= 0) {
  const bad = why => { console.log(NAMES.t('tellBadDraft', { why })); process.exit(1); };
  let draft;
  try { draft = JSON.parse(fs.readFileSync(args[ti + 1] || '', 'utf8').replace(/^﻿/, '')); } catch { bad('找不到草稿，或草稿不是有效的檔案'); }
  if (!draft || typeof draft !== 'object' || Array.isArray(draft)) bad('草稿格式不正確');
  const extra = Object.keys(draft).filter(k => !['type', 'text', 'date', 'files'].includes(k));
  if (extra.length) bad('草稿只可以有類型、內容、日期和附件四項，不接受其他項目');
  // 「請 Zero 做一件事」第一版收起（創辦人 2026-12-01 20:5x）
  if (!['event', 'order'].includes(draft.type)) bad('類型只可以是「發生了一件事」或「想改計劃」（「請 Zero 做一件事」第一版收起）');
  const text = typeof draft.text === 'string' ? draft.text.trim() : '';
  if (!text) bad('內容不可留空');
  if (text.length > 4000) bad('內容最多 4000 字');
  if (draft.date != null && (typeof draft.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(draft.date) || isNaN(new Date(draft.date + 'T00:00:00')))) bad('日期格式不正確');
  const list = draft.files == null ? [] : draft.files;
  if (!Array.isArray(list) || list.length > 20 || list.some(f => typeof f !== 'string' || !f)) bad('附件最多 20 份，而且每項要寫路徑');
  // 附件只可以是創辦人項目資料夾（安裝資料夾 crewzero/ 的上一層）內已存在的普通檔：每一層都不可以是連結，不可以在安裝資料夾的 data/ 內
  const project = fs.realpathSync(path.dirname(ROOT));
  const within = (root, p) => { const r = path.relative(root, p); return !!r && !r.startsWith('..') && !path.isAbsolute(r); };
  const EXTS = ['md', 'txt', 'csv', 'pdf', 'docx', 'pptx', 'xlsx', 'png', 'jpg', 'jpeg'];
  const files = []; let total = 0;
  for (const f of list) {
    const abs = path.resolve(process.cwd(), f), shown = '「' + path.basename(f).slice(0, 60) + '」';
    let real; try { real = fs.realpathSync(abs); } catch { bad(shown + ' 找不到'); }
    if (!within(project, real) || !within(project, abs)) bad(shown + ' 不在項目資料夾內');
    // 逐層檢查：從項目資料夾往下，任何一層是連結（含 Windows 資料夾連結）即拒絕
    let cur = project;
    for (const part of path.relative(project, abs).split(path.sep)) { cur = path.join(cur, part); let st; try { st = fs.lstatSync(cur); } catch { bad(shown + ' 找不到'); } if (st.isSymbolicLink()) bad(shown + ' 是連結，不接受'); }
    for (const dd of [DIR.data, path.join(ROOT, 'data')]) { let dataReal = ''; try { dataReal = fs.realpathSync(dd); } catch { } if (dataReal && (real === dataReal || within(dataReal, real))) bad(shown + ' 在 CrewZero 的資料夾內，不接受'); }
    const st = fs.statSync(real);
    if (!st.isFile()) bad(shown + ' 不是檔案');
    if (!EXTS.includes(path.extname(real).slice(1).toLowerCase())) bad(shown + ' 的檔案類型未能接收，請改為 PDF 或 Word 文件');
    if (st.size > FILE_MAX_BYTES) bad(NAMES.t('tellFileTooLarge', { name: shown, mb: FILE_MAX_MB }));
    total += st.size; if (total > 50 * 1024 * 1024) bad('附件合共太大，須在 50MB 以內');
    files.push({ name: path.basename(real), data: fs.readFileSync(real).toString('base64') });
  }
  const url = await ensureServer(true);
  if (!url) { console.log(NAMES.ui.tellNoServer); process.exit(1); }
  let res = null, body = null;
  try {
    res = await fetch(url + 'api/tell', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: draft.type, text, ...(draft.date ? { date: draft.date } : {}), files }), signal: AbortSignal.timeout(180000) });
    try { body = await res.json(); } catch { }
  } catch (error) { console.log(error?.name === 'AbortError' || error?.name === 'TimeoutError' ? NAMES.ui.tellTimeout : NAMES.ui.tellNoServer); process.exit(1); }
  if (!res.ok || !body || body.ok !== true) {
    const why = typeof body?.message === 'string' && /[一-鿿]/.test(body.message) ? body.message : NAMES.ui.tellNoServer;
    console.log(res.status === 403 ? NAMES.ui.tellNoServer : why);
    process.exit(1);
  }
  const one = text.replace(/\s+/g, ' ');
  console.log(body.duplicate === true ? NAMES.ui.tellDupSame : '已交給 Zero：' + (one.length > 40 ? one.slice(0, 39) + '…' : one) + '。可在 CrewZero 首頁『最近交給 Zero 的事』查看。');
  console.log('CrewZero：' + url);
  if (clearDraft(args[ti + 1])) console.log(NAMES.ui.tellDraftCleared);
  process.exit(0);
}
// J7：只清走直接放在系統暫存資料夾、名稱是 crewzero-tell-….json 的一般檔；連結、其他名稱或其他位置一律不碰，清不走亦不影響交出
function clearDraft(file) {
  try {
    const abs = path.resolve(String(file || ''));
    if (!/^crewzero-tell-[\w-]+\.json$/i.test(path.basename(abs)) || !fs.lstatSync(abs).isFile()) return false;
    // macOS、Linux 的技能說明寫 /tmp，與 os.tmpdir() 可以不同
    const temps = [os.tmpdir(), ...(process.platform === 'win32' ? [] : ['/tmp'])].map(dir => { try { return fs.realpathSync.native(dir); } catch { return ''; } });
    if (!temps.includes(fs.realpathSync.native(path.dirname(abs)))) return false;
    fs.unlinkSync(abs); return true;
  } catch { return false; }
}
// 生意大腦本機選項：指向一個試驗資料夾（只讀固定檔名）；--brain off 取消
// 規劃書 4.6、4.9：以「存在即失敗」新增 founder/desk/brain-source-<時間>.json，最新一份為準；取消都係再新增一份
const bi = args.indexOf('--brain');
if (bi >= 0) {
  const target = args[bi + 1] || '';
  const t = new Date(), p2 = n => String(n).padStart(2, '0');
  const cfg = path.join(DIR.data, 'founder', 'desk', `brain-source-${t.getFullYear()}${p2(t.getMonth() + 1)}${p2(t.getDate())}-${p2(t.getHours())}${p2(t.getMinutes())}${p2(t.getSeconds())}-${String(t.getMilliseconds()).padStart(3, '0')}.json`);
  fs.mkdirSync(path.dirname(cfg), { recursive: true });
  if (target === 'off') { fs.writeFileSync(cfg, JSON.stringify({ off: true, setAt: t.toISOString() }), { flag: 'wx' }); console.log('生意大腦：已取消讀取試驗資料夾。'); }
  else {
    const dir = path.resolve(target);
    let isDir = false; try { isDir = fs.statSync(dir).isDirectory(); } catch { }
    if (!isDir) { console.log('生意大腦：找不到此資料夾：' + dir); process.exit(1); }
    fs.writeFileSync(cfg, JSON.stringify({ dir, setAt: t.toISOString() }), { flag: 'wx' });
    console.log('生意大腦：將讀取 ' + dir + '（只讀）');
  }
}
// 觀察工作資料夾第一版收起（需求 L06；J8，N-172）：與伺服器同一句拒絕，不寫檔、不執行外殼
if (args.includes('--observe')) { console.log(NAMES.dash.observeRetired); process.exit(1); }
if (args.includes('--desk') || args.includes('--dashboard')) {
  const url = await ensureServer();
  // 開唔到：印一句原因同做法（AI 照住用白話轉述，唔好自己試其他方法）
  const want = '打開 CrewZero';
  if (!url) { console.log(legacyServer?.busy ? `舊版 CrewZero 正在處理工作；為保護資料，今次未有打開頁面。請等幾分鐘，再說一次「${want}」。` : `未能打開：這部電腦暫時未能啟動 CrewZero，公司資料沒有改動。請稍等十秒，再說一次「${want}」；仍然不行，請關閉其他已開的 CrewZero 視窗或重新開機後再試。`); process.exit(1); }
  // CrewZero 兩頁同一個伺服器，只係打開唔同頁
  const page = args.includes('--dashboard') ? url + 'dashboard' : url;
  const label = 'CrewZero' + (args.includes('--demo') ? '（示範：虛構公司）' : si >= 0 ? '（模擬實例：不是生意證據）' : '');
  const opened = await openPage(url, args.includes('--dashboard') ? 'dashboard' : 'desk');
  if (!opened.ok) { console.log(`${label} 已準備好，但瀏覽器未有打開：${opened.message.replace(/再說一次。$/, `再說一次「${want}」。`)}`); process.exit(1); }
  console.log(label + '：' + page);
  process.exit(0);
}
if (args.includes('--list')) {
  const packs = listPacks(DIR).filter(p => p.open);
  if (!packs.length) console.log('目前沒有待回答的問題包。');
  for (const p of packs) console.log(`- ${p.title}：尚有 ${p.open}／${p.total} 條未回答（${p.id}）`);
  process.exit(0);
}
// 只係改設定（--brain）冇開頁面：做完就停，唔好將資料夾當問題包
if (bi >= 0) process.exit(0);
const file = args.find((a, i) => !a.startsWith('--') && i !== HOST_OPT.skip);
if (!file) { console.log('用法：node ask.mjs <問題包.json>'); process.exit(1); }
let raw;
try { raw = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')); }
catch (e) { console.log('無法讀取問題包：' + e.message); process.exit(1); }
const by = args.includes('--by-founder') ? '你' : 'AI';
const prep = preparePacks(raw, { dirs: DIR, askedBy: by });
if (!prep.ok) {
  console.log('問題包不符合規格，未有放上待決事項：');
  for (const e of prep.errors) console.log('- ' + e);
  console.log('格式及出題規則見 ask-format.md。');
  process.exit(1);
}
if (prep.dropped.length) console.log(`有 ${prep.dropped.length} 條題目先前已回答，已移除。`);
if (!prep.packs.length) { console.log('全部題目先前均已回答，沒有新問題。'); process.exit(0); }
const placed = prep.packs.map(p => ({
  id: placePack(DIR, { ...p, type: p.actionConfirm ? 'actionConfirm' : 'general' }),
  title: p.title, count: p.questions.length
}));
const url = await ensureServer();
for (const p of placed) console.log(`已放上待決事項：${p.title}（共 ${p.count} 條；每次顯示 3 條，答完再出下一組）`);
if (!url) { console.log(legacyServer?.busy ? '問題包已放好；沒有通行證功能的舊版正在處理工作，為保護資料瀏覽器未有打開，完成後再試。' : '問題已準備好，但 CrewZero 暫時未能開啟；下次打開 CrewZero 便會看到。'); process.exit(legacyServer?.busy ? 1 : 0); }
const link = `${url}#/ask/${placed[0].id}`;
const opened = await openPage(url, 'ask/' + placed[0].id);
if (!opened.ok) { console.log('問題包已放好，但瀏覽器未有打開：' + opened.message + '請勿再放一次；創辦人打開 CrewZero 即可看到。'); console.log('CrewZero：' + link); process.exit(0); }
console.log('CrewZero：' + link);
