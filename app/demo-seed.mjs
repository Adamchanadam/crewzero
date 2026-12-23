// CrewZero 營運監察台：虛構示範資料（月月鮮烘）。只寫示範資料夾，唔會郁創辦人用緊嘅 data/。
// 用法：node demo-seed.mjs [示範資料夾] [--reset]；ask.mjs --dashboard --demo 會自動叫（未有示範資料先建）。
// 帳本（ledger/state.json）保留相對時間，監察台讀嘅時候按今日推算；問題包、紀錄、產出喺建立時換成實際日子。
// AI 設定（copyCert 選項；J10 單元 3b 起「先看示範」不再用，需求清單 A11）：如果 data/ 已經認證咗 AI 工具，抄一份認證過去，示範入面試兩個新入口時唔使再認證（認證只關 AI 工具嘅啟動設定，同資料夾無關）。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolveTimes } from './dash-lib.mjs';
import { loadMatch, adoptionPacks } from './debate-lib.mjs';
import { validateRecord } from './money-lib.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const FIX = path.join(ROOT, 'fixtures', 'demo-shop');
export const DEMO_DIR = path.join(ROOT, 'demo-data');

const write = (f, obj) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2)); };

const ARTIFACTS = {
  'R-demo-a': { label: '整理工房甲合作要點', summary: '按工房甲會面紀錄整理合作要點及出處，待你驗收。', file: 'roaster-brief.md', title: '工房合作要點（工房甲會面）',
    text: "# 工房合作要點（工房甲會面）\n\n> Zero 只交要點及事實（附出處）；對外簡介由你按需要用其他 AI 工具寫。\n\n| 要點 | 內容 | 出處 |\n|---|---|---|\n| 首月供貨 | 先試供兩批，按首月訂閱量備貨 | 工房甲會面紀錄 |\n| 取豆 | 每週一次固定時間上門取豆 | 工房甲會面紀錄 |\n| 付款 | 月結，收貨後 30 日內付款 | 工房甲會面紀錄 |\n| 寄送 | 烘焙後三日內由我方包裝寄出，附烘焙日期 | 工房甲會面紀錄 |\n| 獨家 | 不設獨家 | 你在待決事項答「不接受」獨家要求 |\n\n## 未定，要問你\n\n- 首月價格（會面未談定）\n\n## 下一步\n\n- 工房丙確認首份三個月供貨協議\n" },
  'R-demo-b': { label: '整理工房甲供貨條款要點', summary: '按會面紀錄整理供貨條款要點及出處，已由你接受。', file: 'roaster-a-agreement.md', title: '工房甲供貨條款要點',
    text: "# 工房甲供貨條款要點\n\n> Zero 只交要點及事實（附出處）；協議文本由你或你的顧問寫。\n\n| 條款 | 會面談定的內容 | 出處 |\n|---|---|---|\n| 供應期 | 首三個月，期滿再議 | 工房甲會面紀錄 |\n| 數量 | 每月按訂閱量供貨，先完成兩批試供 | 工房甲會面紀錄 |\n| 價格 | 按當月生豆價，每月檢討一次 | 工房甲會面紀錄 |\n| 付款 | 月結 | 工房甲會面紀錄 |\n| 獨家 | 不設獨家 | 你在待決事項答「不接受」獨家要求 |\n" },
  'R-demo-c': { label: '整理收款及寄送查詢清單', summary: '列出三類開放訂閱前要辦妥的事項及查詢方法；建議先申請收款服務，再開速遞帳戶。', file: 'payment-shipping-checklist.md', title: '收款及寄送查詢清單（初稿）',
    text: '# 收款及寄送查詢清單（初稿）\n\n> 以下由 Zero 整理，**要確認**：以服務商答覆為準。\n\n| 類別 | 要問的問題 | 查詢方法 |\n|---|---|---|\n| 網上收款服務 | 審批需要甚麼文件、需時多久？ | 向兩間收款服務商查詢 |\n| 速遞月結帳戶 | 每月最低寄件量及收費？ | 速遞公司網頁 |\n| 商業登記 | 網店名稱是否需要另行登記？ | 商業登記處網頁 |\n' }
};

// 月月鮮烘的虛構業績紀錄，與 0.43.0 原型的 shopRecords() 相同。
function demoShopRecords() {
  let seq = 0;
  const pad = n => String(n).padStart(2, '0');
  const record = (dir, cents, date, o = {}) => ({
    id: 'mn-' + date + '-1000' + pad(seq % 60) + '-' + String(seq++).padStart(3, '0'),
    dir, amountCents: cents, currency: o.cur || 'HKD', date,
    counterpartId: o.cid || '', payer: o.payer || '', payerKey: o.payer || '',
    category: o.cat || (dir === 'in' ? 'sales' : 'otherOut'), what: o.what || '',
    refund: !!o.refund,
    evidence: o.ev === false ? [] : (o.src === 'import' ? [] : [{ store: 'money', file: '單據.jpg' }]),
    source: o.src || 'quick',
    importBatch: o.src === 'import' ? 'mb-2026-' + date.slice(5, 7) + '-02-090000-000' : '',
    importKey: o.src === 'import' ? 'map-shop0001|o|#' + (900 + seq) : '',
    confirmedAt: date + 'T21:00:00+08:00', confirmedBy: 'founder',
    status: o.void ? 'void' : 'confirmed', voidedAt: o.void ? date + 'T22:00:00+08:00' : '',
    voidReason: o.void || '', replaces: ''
  });
  const subscribers = ['林小姐', '黃先生', '周小姐', '陳先生', '何小姐', '梁先生', '吳小姐', '鄭先生', '馮小姐', '蔡先生', '袁小姐', '潘先生', '許小姐', '盧先生', '蕭小姐', '葉先生', '曾小姐', '羅先生', '韋小姐', '程先生'];
  const months = ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];
  const active = [5, 8, 10, 13, 16, 11];
  const records = [];
  months.forEach((month, i) => {
    const last = month === '2026-11' ? 10 : 28;
    for (let k = 0; k < active[i]; k++) {
      const day = Math.min(last, 1 + (k * 3) % last);
      records.push(record('in', k % 4 === 1 ? 39800 : 23800, month + '-' + pad(day), {
        payer: subscribers[k], what: k % 4 === 1 ? '雙人訂閱一個月' : '單人訂閱一個月', src: 'import'
      }));
    }
    records.push(record('out', Math.round(active[i] * 9800), month + '-' + pad(Math.min(last, 5)), { cat: 'goods', payer: '工房甲', cid: 'pc-ws1', what: '咖啡豆' }));
    records.push(record('out', active[i] * 3500, month + '-' + pad(Math.min(last, 8)), { cat: 'shipping', payer: '速遞公司', what: '寄送' }));
    records.push(record('out', 18800, month + '-' + pad(Math.min(last, 2)), { cat: 'tools', payer: '網店平台', what: '網店月費' }));
    records.push(record('out', 2900, month + '-' + pad(Math.min(last, 3)), { cat: 'tools', payer: '設計軟件', what: '設計軟件月費', cur: 'USD' }));
  });
  records.push(record('in', 168000, '2026-08-21', { payer: '安和設計', cid: 'pc-co1', what: '辦公室咖啡豆（月度）' }));
  records.push(record('in', 168000, '2026-10-20', { payer: '安和設計', cid: 'pc-co1', what: '辦公室咖啡豆（月度）' }));
  records.push(record('in', 120000, '2026-09-25', { payer: '曙光診所', cid: 'pc-co2', what: '候診室咖啡豆' }));
  records.push(record('in', 120000, '2026-11-06', { payer: '曙光診所', cid: 'pc-co2', what: '候診室咖啡豆', ev: false }));
  records.push(record('in', 2000000, '2026-06-01', { cat: 'funding', payer: '創辦人', what: '創辦人墊支', ev: false }));
  records.push(record('out', 60000, '2026-07-12', { cat: 'marketing', payer: '週末市集', what: '市集攤位' }));
  records.push(record('out', 60000, '2026-10-17', { cat: 'marketing', payer: '週末市集', what: '市集攤位' }));
  records.push(record('out', 45000, '2026-09-30', { cat: 'professional', payer: '會計師事務所', what: '開業登記諮詢' }));
  records.push(record('in', 23800, '2026-10-26', { payer: '黃先生', what: '退回一個月訂閱費', refund: true }));
  records.push(record('in', 86000, '2026-11-08', { payer: '', cat: 'sales', what: '市集現金銷售', ev: false }));
  records.push(record('out', 42000, '2026-11-09', { cat: 'goods', payer: '包材店', what: '試飲裝紙袋', ev: false }));
  records.push(record('out', 9900, '2026-11-04', { cat: 'tools', payer: '網店平台', what: '重複扣款', void: '重複扣款，已退回' }));
  return records;
}

function demoMoney() {
  const records = demoShopRecords();
  for (const record of records) {
    const checked = validateRecord(record);
    if (!checked.ok) throw new Error('示範業績紀錄格式不符：' + checked.errors.join('；'));
  }
  return {
    schema: 1, mainCurrency: 'HKD', records, importMaps: [], links: {}, mergedBatches: [], undoneBatches: [],
    balance: { amountCents: 5800000, currency: 'HKD', asOf: '2026-11-01', confirmedAt: '2026-11-02T09:15:00+08:00', by: 'founder' }
  };
}

function seedDemoExtension(dir, now) {
  const source = path.join(ROOT, 'fixtures', 'ext-example', '訂單生產進度');
  const target = path.join(dir, '延伸功能', '訂單生產進度');
  fs.cpSync(source, target, { recursive: true });
  fs.renameSync(path.join(target, 'rows'), path.join(target, 'data'));
  const decl = fs.readFileSync(path.join(target, 'extension.json'));
  const hash = crypto.createHash('sha256').update(decl).digest('hex');
  write(path.join(dir, 'ledger', 'extensions', 'index.json'), {
    schema: 1,
    items: [{ folder: '訂單生產進度', state: 'enabled', enabledAt: now.toISOString(), declHash: hash, seenHash: hash }]
  });
}

// 實際位置：路徑未存在時，取最近一個已存在的上層的實際位置，再接回其餘部分（連結亦按實際指向計算）
function realOf(p) {
  let cur = path.resolve(p); const rest = [];
  while (!fs.existsSync(cur)) { const up = path.dirname(cur); if (up === cur) break; rest.unshift(path.basename(cur)); cur = up; }
  let r = cur; try { r = fs.realpathSync.native(cur); } catch { }
  r = path.join(r, ...rest);
  return process.platform === 'win32' ? r.toLowerCase() : r;
}
// 位置核對（任何寫入之前，路徑未存在亦然）：連結、真實資料夾（本程式的 data/）及其上下層一律拒絕
export function assertDemoPlace(dir) {
  const st = fs.lstatSync(dir, { throwIfNoEntry: false });
  if (st && st.isSymbolicLink()) throw new Error('示範資料夾不可以是連結，已停止：' + dir);
  const real = realOf(dir), data = realOf(path.join(ROOT, 'data'));
  // 用 path.relative 判斷相同、在內或是上層（磁碟根目錄如 D:\ 亦正確判斷）
  const within = (child, parent) => { const r = path.relative(parent, child); return r === '' || (r.split(path.sep)[0] !== '..' && !path.isAbsolute(r)); };
  if (within(real, data) || within(data, real)) throw new Error('這是真實資料夾，不可以放示範資料，已停止：' + dir);
}
// 有沒有內容：只有空的子資料夾不算（ask.mjs 開示範前會先建好資料夾骨架）；任何檔案或連結都算
function hasContent(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (!e.isDirectory() || hasContent(path.join(d, e.name))) return true; }
  return false;
}
// 內容核對（建立或重建之前）：有內容的資料夾必須有示範標記，reset 亦不例外
function assertDemoTarget(dir) {
  if (!fs.existsSync(dir) || !hasContent(dir)) return;
  let state = null;
  try { state = JSON.parse(fs.readFileSync(path.join(dir, 'ledger', 'state.json'), 'utf8')); } catch { }
  if (!state || state.demo !== true) throw new Error('這個資料夾沒有示範標記，不會改動，已停止：' + dir);
}

// R-1 ⑩（2026-12-03）：示範資料不出現第一版收起、真實用戶做不到的功能（規則 R9）——試行站（其名下工作及確認題歸回它分出的里程碑，「你確認本人行動」的示範照留）、路線分岔（連它建議的里程碑及題包）、能力建設（連其工作）、「請 Zero 做一件事」的臨時工作（連題包及交入紀錄）；示範延伸功能「訂單生產進度」及情景演練場景不再放入。fixtures 原檔照留，建立示範時拿走。撤回：DEMO_RETIRED_EXTRAS 改 false
const DEMO_RETIRED_EXTRAS = true, DEMO_RETIRED_ASKS = new Set(['ask-demo-route', 'ask-demo-adhoc']);
// 試行站 → 它分出的里程碑（branchFrom）；題包照同一對照改，並拿走提到試行的一句
let demoRehome = {};
function rehomeDemoPack(p) {
  if (!DEMO_RETIRED_EXTRAS || !demoRehome[p.milestoneId]) return p;
  const { afterConfirm, ...rest } = p;
  return { ...rest, milestoneId: demoRehome[p.milestoneId], ...(afterConfirm && !/試行/.test(afterConfirm) ? { afterConfirm } : {}) };
}
function dropRetiredDemo(s) {
  const routeIds = new Set((s.pathOptions || []).map(p => p.id));
  const trials = s.milestones.filter(m => m.pathStatus === 'trial');
  demoRehome = Object.fromEntries(trials.filter(m => m.branchFrom).map(m => [m.id, m.branchFrom]));
  const gone = new Set([...trials.map(m => m.id), ...(s.pathOptions || []).flatMap(p => p.milestoneIds || [])]);
  const home = t => demoRehome[t.milestoneId] ? { ...t, milestoneId: demoRehome[t.milestoneId] } : t;
  const keepTask = t => !gone.has(t.milestoneId) && !t.capabilityId && !t.adhoc && !DEMO_RETIRED_ASKS.has(t.packId);
  const goneTasks = new Set(s.tasks.map(home).filter(t => !keepTask(t)).map(t => t.id));
  s.milestones = s.milestones.filter(m => !gone.has(m.id)).map(m => gone.has(m.supersededBy) ? (({ supersededBy, ...rest }) => rest)(m) : m);
  s.tasks = s.tasks.map(home).filter(keepTask);
  s.pathOptions = [];
  s.capabilities = [];
  s.decisions = (s.decisions || []).filter(d => !DEMO_RETIRED_ASKS.has(d.packId)).map(d => demoRehome[d.milestoneId] ? { ...d, milestoneId: demoRehome[d.milestoneId] } : d);
  s.events = (s.events || []).filter(e => !(e.relatedIds || []).some(id => routeIds.has(id) || goneTasks.has(id) || gone.has(id)));
  for (const a of s.company?.actors || []) if (Array.isArray(a.fromMilestoneIds)) a.fromMilestoneIds = a.fromMilestoneIds.filter(id => !gone.has(id));
  return s;
}

export function seedDemo(dir = DEMO_DIR, { reset = false, now = new Date(), copyCert = false } = {}) {
  assertDemoPlace(dir);
  const cert = path.join(ROOT, 'data', 'ledger', 'adapter-cert.json');
  const existingState = path.join(dir, 'ledger', 'state.json');
  if (fs.existsSync(existingState) && !reset) {
    let existing = null;
    try { existing = JSON.parse(fs.readFileSync(existingState, 'utf8')); } catch { return { created: false, dir }; }
    // 沒有示範標記的既有資料：甚麼都不寫（連認證檔也不補抄）
    if (existing?.demo !== true) return { created: false, dir };
    const demoName = JSON.parse(fs.readFileSync(path.join(FIX, 'state.json'), 'utf8')).company?.name || '';
    if (existing.company?.name !== demoName) reset = true;
    else {
      // 示範已經有：真實資料後來先認證 AI 工具嘅話，補抄認證。帳本資料夾必須是真資料夾（不是連結），目的位置不可有任何東西（包括失效連結），以免寫入沿連結越界
      const ledgerSt = fs.lstatSync(path.join(dir, 'ledger'), { throwIfNoEntry: false }), dst = path.join(dir, 'ledger', 'adapter-cert.json');
      if (copyCert && fs.existsSync(cert) && ledgerSt && ledgerSt.isDirectory() && !fs.lstatSync(dst, { throwIfNoEntry: false })) fs.copyFileSync(cert, dst);
      return { created: false, dir };
    }
  }
  assertDemoTarget(dir);
  if (reset && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  for (const d of ['founder/inbox', 'founder/replies', 'founder/desk', 'company', 'archive', 'ledger/answers', 'asks', 'sandbox', 'work']) fs.mkdirSync(path.join(dir, d), { recursive: true });
  // 帳本：保留相對時間
  const demoState = JSON.parse(fs.readFileSync(path.join(FIX, 'state.json'), 'utf8'));
  if (DEMO_RETIRED_EXTRAS) dropRetiredDemo(demoState);
  demoState.company.assumptions = [
    { id: 'H1', text: '上班族表示願意為新鮮烘焙付較高月費。', grade: 'said', cell: 'value' },
    { id: 'H2', text: '已付工房首月供貨成本。', grade: 'paid', cell: 'partners' },
    { id: 'H3', text: '已付首批咖啡豆成本。', grade: 'paid', cell: 'resources' },
    { id: 'H4', text: '已完成首批包裝及寄送流程。', grade: 'did', cell: 'activities' },
    { id: 'H5', text: '上班族表示會經網店訂購。', grade: 'said', cell: 'channel' },
    { id: 'H6', text: '上班族表示需要新鮮烘焙咖啡豆。', grade: 'said', cell: 'customer' },
    { id: 'H7', text: '訂戶會持續訂閱，仍待驗證。', grade: 'guess', cell: 'relationship' },
    { id: 'H8', text: '包裝及寄送成本仍待報價。', grade: 'guess', cell: 'cost' },
    { id: 'H9', text: '每月訂閱收入仍是假設。', grade: 'guess', cell: 'revenue' }
  ];
  write(path.join(dir, 'ledger', 'state.json'), demoState);
  write(path.join(dir, 'ledger', 'money.json'), demoMoney());
  if (!DEMO_RETIRED_EXTRAS) seedDemoExtension(dir, now);
  // 公司概覽同成頁確認（次序照附錄 C 更正句：工房、收款寄送、試訂、續訂、連續兩個月）
  const page = JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures', 'example-company-page.json'), 'utf8'));
  page.page.preparedAt = resolveTimes('@-26d', now);
  page.detail.reading.splice(1, 0, { id: 'biz-goal', plan: 'biz.goal', label: '想做成哪種生意', kind: 'choice', value: '小而穩的生意', origin: 'ai', picked: true, options: [{ text: '盡快有收入' }, { text: '小而穩的生意', rec: true }, { text: '高速擴張' }, { text: '準備融資' }, { text: '未定' }], why: '影響 Zero 評估路線的標準，可以更改。' });
  page.detail.model = { name: '每月鮮豆訂閱', payer: '上班族按月付訂閱費，每月收到一包新鮮烘焙的咖啡豆。', faces: { charge: [{ card: 'C01', name: '訂閱制', quote: '顧客的需求每週或每月再度出現。' }], form: [{ card: 'C13', name: '網上直銷', quote: '顧客願意自行上網搜尋和購買。' }], scale: { undecided: true, missing: '首批訂戶穩定後再定。' } }, why: '每月補貨的需要可先測試訂閱。', trap: { card: 'C01', text: '顧客試飲一兩個月便取消。' }, firstTest: { card: 'C01', text: '向首批上班族提出首月收費試飲。', watch: '付款人數；第二個月續訂人數', counts: '只計真正付款及續訂；讚好或口頭說會買都不計', zero: true } };
  write(path.join(dir, 'company', 'page.json'), page);
  write(path.join(dir, 'company', 'biz.json'), { type: 'goods', other: '' });
  const values = {};
  (function walk(o) { if (Array.isArray(o)) return o.forEach(walk); if (!o || typeof o !== 'object') return; if (typeof o.id === 'string' && 'value' in o && 'label' in o) values[o.id] = String(o.value); for (const k in o) if (o[k] && typeof o[k] === 'object') walk(o[k]); })(page);
  write(path.join(dir, 'ledger', 'confirmed.json'), { company: page.company.name, pageId: page.page.id, confirmedAt: resolveTimes('@-25d 22:10', now), replyFile: 'demo', order: ['m1', 'm4', 'm2', 'm3', 'm5'], orderChanged: true, nextActionMilestone: 'm1', edits: [], stillMissing: [], note: '', values });
  const reading = Object.fromEntries(page.detail.reading.map(item => [item.plan, item]));
  const cell = key => ({ text: reading['canvas.' + key] ? reading['canvas.' + key].value : '', tag: 'zero' });
  const cells = { partners: cell('partners'), activities: cell('activities'), resources: cell('resources'), value: cell('value'), relationship: cell('relationship'), channel: cell('channel'), customer: { ...cell('customer'), sub: { problem: cell('problem'), alternatives: cell('alternatives') } }, cost: cell('cost'), revenue: cell('revenue') };
  const canvasAt = resolveTimes('@-25d 22:10', now), oldCells = JSON.parse(JSON.stringify(cells)); oldCells.revenue.text = '訂戶按月付訂閱費。';
  write(path.join(dir, 'ledger', 'canvas.json'), { pageId: page.page.id, rev: 1, at: canvasAt, cells, history: [{ rev: 0, at: resolveTimes('@-25d 21:40', now), cells: oldCells, why: '示範上一版' }], suggestions: [{ id: 'canvas-demo-revenue', cell: 'revenue', now: oldCells.revenue.text, text: '訂戶按月付訂閱費；另設三個月預付。', why: '可分辨誰願意長期訂閱。', from: 'checkup', at: canvasAt, state: 'open', packId: '' }] });
  // 問題包
  for (const p of resolveTimes(JSON.parse(fs.readFileSync(path.join(FIX, 'asks.json'), 'utf8')), now)) if (!(DEMO_RETIRED_EXTRAS && DEMO_RETIRED_ASKS.has(p.id))) write(path.join(dir, 'asks', p.id + '.json'), rehomeDemoPack(p));
  // 生意大腦（六項）：紅藍對打用同真實試驗一樣嘅三個檔；reveal.json 令示範由建立嗰刻起按秒數逐步出現
  fs.cpSync(path.join(FIX, 'brain'), path.join(dir, 'brain'), { recursive: true });
  write(path.join(dir, 'brain', 'brain.json'), resolveTimes(JSON.parse(fs.readFileSync(path.join(FIX, 'brain', 'brain.json'), 'utf8')), now));
  write(path.join(dir, 'brain', 'reveal.json'), { ...JSON.parse(fs.readFileSync(path.join(FIX, 'brain', 'reveal.json'), 'utf8')), seededAt: now.toISOString() });
  // 紅藍對打第 1 場（全場＋轉強）：日子按今日推算；「採用轉強」問題包由同一套規則出（debate-lib）
  for (const f of fs.readdirSync(path.join(FIX, 'brain', 'wargame')).filter(f => f.endsWith('.json'))) write(path.join(dir, 'brain', 'wargame', f), resolveTimes(JSON.parse(fs.readFileSync(path.join(FIX, 'brain', 'wargame', f), 'utf8')), now));
  const d1 = loadMatch({ data: dir }, { kind: 'demo', dir: path.join(dir, 'brain') }, 'D1', { now });
  for (const [i, p] of adoptionPacks(d1).entries()) write(path.join(dir, 'asks', 'ask-demo-strengthen' + (i ? '-' + (i + 1) : '') + '.json'), { ...p, id: 'ask-demo-strengthen' + (i ? '-' + (i + 1) : ''), askedBy: 'AI', askedAt: resolveTimes('@-1d 21:20', now), fromRun: null, todoType: 'decision', questions: p.questions.map((q, k) => ({ ...q, kind: q.kind || 'choice', effect: q.effect || 'tentative', priority: q.priority || k + 1 })) });
  // 情景演練場景（兩個虛構對象，證明換對象都用得）
  if (!DEMO_RETIRED_EXTRAS) for (const f of fs.readdirSync(path.join(FIX, 'practice'))) write(path.join(dir, 'practice', 'scenarios', f), resolveTimes(JSON.parse(fs.readFileSync(path.join(FIX, 'practice', f), 'utf8')), now));
  // 產出（監察台「產出物件」可以打開睇）
  for (const [id, a] of Object.entries(ARTIFACTS)) {
    write(path.join(dir, 'work', id, a.file), a.text);
    write(path.join(dir, 'work', id, 'receipt.json'), { summary: a.summary, artifacts: [{ file: a.file, title: a.title }], founderNext: [] });
    write(path.join(dir, 'work', id, 'run.json'), { id, kind: 'demo', label: a.label });
  }
  // 第三份交付（R-demo-e，博主乙合作推介跟進要點）：與其他產出一樣可以打開閱讀全文
  const roleArt = JSON.parse(fs.readFileSync(path.join(FIX, 'roles-artifact.json'), 'utf8'));
  write(path.join(dir, 'work', roleArt.runId, roleArt.file), roleArt.text);
  write(path.join(dir, 'work', roleArt.runId, 'receipt.json'), { summary: roleArt.summary, artifacts: [{ file: roleArt.file, title: roleArt.title }], founderNext: [] });
  write(path.join(dir, 'work', roleArt.runId, 'run.json'), { id: roleArt.runId, kind: 'demo', label: roleArt.label });
  // 決定紀錄
  const at = s => resolveTimes(s, now);
  const log = [
    { at: at('@-25d 22:10'), source: 'proofread', packId: page.page.id, packTitle: '公司概覽', qid: 'order', question: '里程碑路線次序', ai: '工房簽約 → 訂戶試訂 → 首批續訂 → 收款寄送 → 連續兩個月', answer: '工房簽約 → 收款寄送 → 訂戶試訂 → 首批續訂 → 連續兩個月', changed: true, effect: 'now' },
    { at: at('@-25d 22:10'), source: 'proofread', packId: page.page.id, packTitle: '公司概覽', qid: 'rest', question: 'Zero 已擬好的其他內容', ai: '', answer: '採用建議（暫定，到期再問）', changed: false, effect: 'tentative' },
    { at: at('@-18d 20:40'), source: 'ask', packId: 'ask-demo-exclusive', packTitle: '工房甲的獨家要求', qid: 'exclusive', question: '工房甲要求獨家供應，接受嗎？', ai: '不接受', answer: '不接受', changed: false, effect: 'now' },
    { at: at('@-18d 20:41'), source: 'ask', packId: 'ask-demo-accept-a', packTitle: '驗收：工房甲供貨條款要點', qid: 'accept', question: '供貨條款要點可以用嗎？', ai: '接受', answer: '接受', changed: false, effect: 'now' },
    { at: at('@-10d 09:15'), source: 'ask', packId: 'ask-demo-route0', packTitle: '工房乙退出後的路線', qid: 'route', question: '工房乙退出，先以兩間工房試做兩批嗎？', ai: '採用', answer: '採用', changed: false, effect: 'now' }
  ];
  // R-1 ⑩：「工房乙退出後的路線」一題屬路線分岔（所採用的試行站已拿走），示範不列
  const shownLog = DEMO_RETIRED_EXTRAS ? log.filter(e => e.packId !== 'ask-demo-route0') : log;
  write(path.join(dir, 'ledger', 'decisions.jsonl'), shownLog.map(e => JSON.stringify(e)).join('\n') + '\n');
  if (copyCert && fs.existsSync(cert)) fs.copyFileSync(cert, path.join(dir, 'ledger', 'adapter-cert.json'));
  return { created: true, dir };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = process.argv.slice(2).find(a => !a.startsWith('--')) || DEMO_DIR;
  const r = seedDemo(path.resolve(dir), { reset: process.argv.includes('--reset') });
  console.log(r.created ? '已建立示範資料：' + r.dir : '示範資料已存在：' + r.dir + '（加 --reset 重建）');
}
