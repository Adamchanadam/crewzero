// 業務路徑多條線的規則（乙2；計劃 evidence/UI-新畫面-20261217/換入計劃/修改計劃-乙2-多條線.md 第一、二節；需求 F05、F13–F16）。
// 規則只寫在這裏；外殼及看板只調用，不另判先後。純函數：不讀寫檔、不讀時鐘（時間由呼叫者傳入）；applyRoute 照現行寫法直接改傳入的里程碑紀錄。
// 欄位：lineId（屬哪條線，沒有＝main）；dependsOn（要等哪幾站；沒有這一欄＝舊順序，[]＝寫明不用等）；dependsAny（任一完成即可）；
//   dependsPeriods（{站編號: 要等滿幾期}，沒寫即一期）；repeatDay（每月幾號重複，1–31）；periods（每期紀錄，只由外殼寫）；
//   startedAt、startReason（{ by: 'system' | 'founder', rule, source }，由開站時寫，退回時憑它判斷是否系統自己開的）。
export const INPROG = ['active', 'waiting', 'blocked'];
const list = v => Array.isArray(v) ? v : [];
const inactive = m => !!m && (!!m.archivedAt || m.pathStatus === 'retired' || !!m.pendingReview);
export const isRepeat = m => !!m && Number.isInteger(m.repeatDay) && m.repeatDay >= 1 && m.repeatDay <= 31;
// 有效期數：撤回了的不計
export const periodCount = m => list(m && m.periods).filter(p => p && typeof p === 'object' && !p.withdrawnAt && !p.withdrawn).length;
// 公司有沒有路線資料：帳本頂層有線清單，或任一站有 dependsOn 一欄或是每月重複的站（lineId 主線不算；修補甲：只有每月站的公司亦算）
const msRouted = ms => list(ms).some(m => m && (Object.hasOwn(m, 'dependsOn') || isRepeat(m)));
export const hasRoute = state => !!(state && Array.isArray(state.lines) && state.lines.length) || msRouted(state && state.milestones);

// 概覽一站的路線欄 → 帳本欄（只帶概覽寫了的欄；沒有 dependsOn 不補成 []）。lineIds：概覽線清單的編號，不在清單即回落 main。
export function routeFieldsOf(m, lineIds = new Set()) {
  const out = { lineId: typeof m?.lineId === 'string' && lineIds.has(m.lineId) ? m.lineId : 'main' };
  if (!m || typeof m !== 'object') return out;
  if (Array.isArray(m.dependsOn)) out.dependsOn = [...new Set(m.dependsOn.filter(x => typeof x === 'string' && x))];
  if (m.dependsAny === true) out.dependsAny = true;
  if (m.dependsPeriods && typeof m.dependsPeriods === 'object' && !Array.isArray(m.dependsPeriods)) {
    const dp = Object.fromEntries(Object.entries(m.dependsPeriods).filter(([, n]) => Number.isInteger(n) && n > 0));
    if (Object.keys(dp).length) out.dependsPeriods = dp;
  }
  if (isRepeat(m)) out.repeatDay = m.repeatDay;
  return out;
}

// 核對整份候選路線：交出問題清單 [{ id, why }]（why：self 等自己、missing 等不存在的站、cycle 成環、anyEmpty 任一配空清單、
//   periodsKey 期數鍵不在 dependsOn 或所指不是重複站、periodsValue 期數不是正整數、repeatDay 每月日不在 1–31）。空清單＝合法。
export function checkRoute(milestones) {
  const ms = list(milestones).filter(m => m && typeof m.id === 'string'), byId = new Map(ms.map(m => [m.id, m])), out = [];
  for (const m of ms) {
    const deps = Array.isArray(m.dependsOn) ? m.dependsOn : null;
    if (deps && deps.includes(m.id)) out.push({ id: m.id, why: 'self' });
    if (deps && deps.some(d => !byId.has(d))) out.push({ id: m.id, why: 'missing' });
    if (m.dependsAny === true && (!deps || !deps.length)) out.push({ id: m.id, why: 'anyEmpty' });
    if (m.dependsPeriods && typeof m.dependsPeriods === 'object') for (const [k, n] of Object.entries(m.dependsPeriods)) {
      if (!deps || !deps.includes(k) || !isRepeat(byId.get(k))) out.push({ id: m.id, why: 'periodsKey' });
      if (!Number.isInteger(n) || n < 1) out.push({ id: m.id, why: 'periodsValue' });
    }
    if (Object.hasOwn(m, 'repeatDay') && !isRepeat(m)) out.push({ id: m.id, why: 'repeatDay' });
  }
  // 成環：沿 dependsOn 深度走訪（等自己已另列，不重複報）
  const seen = new Map();
  const walk = id => { const s = seen.get(id); if (s === 1) return true; if (s === 2) return false; seen.set(id, 1);
    const hit = list(byId.get(id)?.dependsOn).some(d => d !== id && byId.has(d) && walk(d)); seen.set(id, 2); return hit; };
  for (const m of ms) if (!seen.has(m.id) && walk(m.id)) out.push({ id: m.id, why: 'cycle' });
  return out;
}

// ---------- 開始及退回（乙2 單元 2；第二節「站沒有 dependsOn」「[]／等齊／任一／滿幾期」「所等的站未確認」「開始及退回」各行） ----------
const started = m => INPROG.includes(m && m.state);
const notStarted = m => !!m && !started(m) && m.state !== 'done' && m.state !== 'stopped';   // pending、planned 等非標準狀態當未開始（批 0 子④），不改寫
const live = m => !!m && m.pathStatus === 'confirmed' && !inactive(m);
// 所等的一站是否成立：要有效、已確認；重複站看有效期數，其餘看完成
const met = (byId, id, need) => { const d = byId.get(id); return live(d) && (isRepeat(d) ? periodCount(d) >= need : d.state === 'done'); };
// 一站的開始條件是否成立，交 rule（none 寫明不用等、deps 等齊、any 任一、order 舊順序）或 ''
function readyRule(m, ms, byId) {
  if (Array.isArray(m.dependsOn)) {
    if (!m.dependsOn.length) return 'none';
    const need = id => (m.dependsPeriods && Number.isInteger(m.dependsPeriods[id]) && m.dependsPeriods[id] > 0) ? m.dependsPeriods[id] : 1;
    const hits = m.dependsOn.map(id => met(byId, id, need(id)));
    return m.dependsAny === true ? (hits.some(Boolean) ? 'any' : '') : (hits.every(Boolean) ? 'deps' : '');
  }
  // 舊順序：同一條線內前面已確認（未停做、未待處理）的站都完成才開；前面的重複站不擋
  const line = m.lineId || 'main', order = m.order || 0;
  return ms.every(x => x === m || !live(x) || (x.lineId || 'main') !== line || !((x.order || 0) < order) || isRepeat(x) || x.state === 'done') ? 'order' : '';
}
// 其後有沒有紀錄：創辦人或外殼在 since 之後改過這站（非系統、非補強）、有期數、名下有進行中的工作（批 0 子①；首批工作不算）
function laterRecords(m, since, tasks) {
  const after = h => h && h.how !== 'reinforce' && h.by !== 'system' && (!since || String(h.at || '') > String(since));
  return list(m.history).some(after) || periodCount(m) > 0 || list(tasks).some(t => t && t.milestoneId === m.id && !t.firstBatch && !['done', 'cancelled'].includes(t.status));
}
// 舊單線（沒有路線資料、沒有開始原因）照舊：只退回 target 同一條線緊接的下一個未完成已確認站（item-ops demoteNextMilestone 原有做法）
const legacyNext = (ms, target) => target ? ms.filter(m => live(m) && (m.lineId || 'main') === (target.lineId || 'main') && (m.order || 0) > (target.order || 0) && m.state !== 'done').sort((a, b) => (a.order || 0) - (b.order || 0))[0] || null : null;

// 一次算出應開及應退的站（不改傳入資料）。opts：tasks；route（有沒有路線資料，缺即按里程碑判；看 state.lines 的由呼叫者傳入）；
//   target（剛由完成退回的站，舊單線退回用）；untouchedSince（舊單線：其後被改過即不退）。
// 交 { open: [{ id, rule }], back: [{ id }], hold: [{ id, why }] }；hold 是條件不成立但不自動退的站（later 其後有紀錄、noReason 有路線資料而沒有開始原因），交創辦人處理。
export function routeStep(milestones, { tasks = [], route, target = null, untouchedSince = '' } = {}) {
  const ms = list(milestones).filter(m => m && typeof m.id === 'string'), byId = new Map(ms.map(m => [m.id, m]));
  const withRoute = route === undefined ? msRouted(ms) : !!route, next = withRoute ? null : legacyNext(ms, target);
  const out = { open: [], back: [], hold: [] };
  for (const m of ms) {
    if (!live(m)) continue;
    const rule = readyRule(m, ms, byId);
    if (rule && notStarted(m)) { out.open.push({ id: m.id, rule }); continue; }
    if (rule || !started(m) || m.parallelConfirmedAt || (m.startReason && m.startReason.by === 'founder')) continue;   // 創辦人自己開的不動
    // 主會話收貨定（批 0 子③）：退回只適用於有路線資料的公司；沒有路線資料的照舊行為（只在由完成退回時退 target 緊接的下一站，其餘調用點只開不退）
    if (withRoute && m.startReason && m.startReason.by === 'system') { if (laterRecords(m, m.startedAt, tasks)) out.hold.push({ id: m.id, why: 'later' }); else out.back.push({ id: m.id }); continue; }
    if (withRoute) { out.hold.push({ id: m.id, why: 'noReason' }); continue; }
    if (m === next) { if (untouchedSince && list(m.history).some(h => h && h.how !== 'reinforce' && String(h.at || '') > untouchedSince)) out.hold.push({ id: m.id, why: 'later' }); else out.back.push({ id: m.id }); }
  }
  return out;
}
// 照 routeStep 的結果寫入（直接改傳入的紀錄，與原有 ensureActive 同一寫法）：開站記 startedAt 及開始原因；退回記一條系統歷史並拿走開始原因。
// opts 同 routeStep，另加 at、source。交 { opened, demoted, held: [{ milestone, why }] }。
export function applyRoute(milestones, opts = {}) {
  const ms = list(milestones), step = routeStep(ms, opts), byId = new Map(ms.filter(m => m && m.id).map(m => [m.id, m]));
  const at = opts.at || '', source = opts.source || null, opened = [], demoted = [];
  for (const { id, rule } of step.open) { const m = byId.get(id); m.state = 'active'; m.startedAt = at; m.startReason = { by: 'system', rule, ...(source ? { source } : {}) }; opened.push(m); }
  for (const { id } of step.back) {
    const m = byId.get(id), from = m.state;
    m.state = 'not_started'; delete m.startedAt; delete m.startReason;
    m.history = [...list(m.history), { at, by: 'system', how: 'state', field: 'state', from, to: 'not_started', source }];
    demoted.push(m);
  }
  return { opened, demoted, held: step.hold.map(h => ({ milestone: byId.get(h.id), why: h.why })) };
}
// 舊「第二站」題作答「開始」時核對（第二節「舊第二站題」一行）：站仍存在、已確認、未撤、未待處理、未開始；沒有 dependsOn 的豁免舊順序，有則照開始條件。交原因或 ''。
export function startProblem(milestones, id) {
  const ms = list(milestones), m = ms.find(x => x && x.id === id);
  if (!m) return '找不到這個里程碑';
  if (inactive(m)) return '這個里程碑已停做或待處理';
  if (m.pathStatus !== 'confirmed') return '這個里程碑未經你確認';
  if (!notStarted(m)) return '這個里程碑已經開始或完成';
  if (Array.isArray(m.dependsOn) && !readyRule(m, ms, new Map(ms.filter(x => x && x.id).map(x => [x.id, x])))) return '這個里程碑要等的里程碑未完成';
  return '';
}

// ---------- 想改計劃的候選（乙2 單元 3；第二節「資料例」「想改計劃及開局的確認基準」）：收件、兩條套用路及接手都只用這裏建候選 ----------
const ROUTE_KEYS = ['lineId', 'dependsOn', 'dependsAny', 'dependsPeriods', 'repeatDay'];
const liveConfirmed = m => !!m && typeof m.id === 'string' && m.pathStatus === 'confirmed' && !inactive(m);
const byOrder = ms => list(ms).filter(liveConfirmed).sort((a, b) => (a.order || 0) - (b.order || 0));
// 候選內現有站 → 改前原紀錄（修補丁）：外殼只把候選交給 routeSentence（run.mjs 1524），說明句靠它比較改前改後的線及舊順序等候；元素被複製即查不到，當新站
const BASE_OF = new WeakMap();
// 數目的中文寫法（說明句及開局業務線數目共用）
export const zhCount = n => ['零', '一', '兩', '三', '四', '五', '六', '七', '八', '九', '十'][n] ?? String(n);
// 舊順序（沒有 dependsOn）實際會擋住的站：同一條線、有效已確認、次序較前、非每月站、未完成（同 readyRule 的條件：已完成的不擋）
const orderWaits = (m, ms) => list(ms).filter(x => x !== m && liveConfirmed(x) && (x.lineId || 'main') === (m.lineId || 'main') && (x.order || 0) < (m.order || 0) && !isRepeat(x) && x.state !== 'done').map(x => x.id);
// 路線投影：按次序列出有效站的編號及路線欄（沒有 dependsOn 一欄照樣不寫）；基準、已套用判斷共用
const project = ms => ms.map(m => ({ id: m.id, lineId: m.lineId || 'main', ...Object.fromEntries(ROUTE_KEYS.slice(1).filter(k => Object.hasOwn(m, k) && m[k] != null).map(k => [k, m[k]])) }));
export const orderBasis = milestones => project(byOrder(milestones));
// 候選：現行有效站照 apply.order 排，套 apply.route（缺欄保留原值；清空依賴時任一及期數一併清）；新站用 new1、new2…（舊 "new" 照收，按出現次序當 new1、new2…）。
// idMap（暫用編號 → 真編號）給了即一次過換齊整組編號及依賴。交 { candidate, problems, temp }；problems 有任何一項即整個選項不套用。
export function orderCandidate(milestones, apply, { lines = [], idMap = null } = {}) {
  const live = byOrder(milestones), ids = live.map(m => m.id), problems = [];
  const order = Array.isArray(apply && apply.order) ? apply.order.map(String) : [];
  const add = apply && apply.add == null ? [] : Array.isArray(apply && apply.add) ? apply.add : [apply.add];
  let k = 0; const legacy = order.includes('new');
  const norm = order.map(x => x === 'new' ? 'new' + (++k) : x);
  const temp = norm.filter(x => /^new\d+$/.test(x));
  if (legacy && order.some(x => /^new\d+$/.test(x))) problems.push({ why: 'tempMixed' });
  if (temp.length !== add.length || new Set(temp).size !== temp.length || temp.some(x => +x.slice(3) < 1 || +x.slice(3) > add.length)) problems.push({ why: 'tempCount' });
  if (norm.length !== ids.length + temp.length || !ids.every(id => norm.filter(x => x === id).length === 1)) problems.push({ why: 'order' });
  // 線（主會話定：選項 apply.lines；寫現有編號＝改名，寫暫用編號 line1、line2…＝新增一條線，真編號套用時與新站一併分配）
  const curLines = list(lines).filter(l => l && typeof l.id === 'string').map(l => ({ id: l.id, name: typeof l.name === 'string' && l.name ? l.name : l.id }));
  const candLines = (curLines.length ? curLines : [{ id: 'main', name: '主線' }]).map(l => ({ ...l })), tempLines = [];
  const lineIn = apply && apply.lines != null ? apply.lines : [];
  if (!Array.isArray(lineIn)) problems.push({ why: 'lineName' });
  for (const l of list(lineIn)) {
    const nm = l && typeof l.name === 'string' ? l.name.trim() : '';
    if (!l || typeof l.id !== 'string' || !nm || nm.length > 20) { problems.push({ id: l && typeof l.id === 'string' ? l.id : '', why: 'lineName' }); continue; }
    const have = candLines.find(x => x.id === l.id);
    if (have) { have.name = nm; continue; }
    if (!/^line\d+$/.test(l.id) || tempLines.includes(l.id)) { problems.push({ id: l.id, name: nm, why: 'lineId' }); continue; }   // 不是現有的線、亦不是 line 加數字：不合法
    tempLines.push(l.id); candLines.push({ id: l.id, name: nm });
  }
  if (new Set(candLines.map(l => l.name)).size !== candLines.length) problems.push({ why: 'lineDup' });
  const lineIds = new Set(['main', ...candLines.map(l => l.id)]);
  const route = apply && apply.route && typeof apply.route === 'object' && !Array.isArray(apply.route) ? apply.route : {};
  const byId = new Map(live.map(m => [m.id, m]));
  const candidate = norm.map((x, i) => {
    // 新站帶合格的目標日（修補丁：說明句據此判斷新的每月站有沒有首期日；寫入帳本仍照外殼取 add 的目標日）
    const item = add[+x.slice(3) - 1], day = item && typeof item.targetDate === 'string' ? item.targetDate.trim() : '';
    const base = byId.get(x), m = base ? { ...base } : { id: x, short: item?.short, pathStatus: 'confirmed', state: 'not_started', lineId: 'main', ...(DAY.test(day) ? { targetDate: day } : {}) };
    if (base) BASE_OF.set(m, base);
    m.order = i + 1;
    const r = route[x];
    if (r && typeof r === 'object') {
      if (Object.hasOwn(r, 'lineId')) { if (typeof r.lineId === 'string' && lineIds.has(r.lineId)) m.lineId = r.lineId; else problems.push({ id: x, why: 'line' }); }
      if (Object.hasOwn(r, 'dependsOn')) { if (Array.isArray(r.dependsOn) && r.dependsOn.every(d => typeof d === 'string' && d)) { m.dependsOn = [...new Set(r.dependsOn)];
        // 只改 dependsOn 而沒有寫 dependsPeriods：照看板 routeEdit 只留仍在新 dependsOn 內的期數鍵（建新物件，不改原紀錄）
        if (!Object.hasOwn(r, 'dependsPeriods') && m.dependsPeriods && typeof m.dependsPeriods === 'object') { const dp = Object.fromEntries(Object.entries(m.dependsPeriods).filter(([k]) => m.dependsOn.includes(k))); if (Object.keys(dp).length) m.dependsPeriods = dp; else delete m.dependsPeriods; }
        if (!m.dependsOn.length) { delete m.dependsAny; delete m.dependsPeriods; } } else problems.push({ id: x, why: 'dependsOn' }); }
      if (Object.hasOwn(r, 'dependsAny')) { if (r.dependsAny === true) m.dependsAny = true; else if (r.dependsAny === false) delete m.dependsAny; else problems.push({ id: x, why: 'dependsAny' }); }
      if (Object.hasOwn(r, 'dependsPeriods')) { if (r.dependsPeriods === null) delete m.dependsPeriods; else if (r.dependsPeriods && typeof r.dependsPeriods === 'object' && !Array.isArray(r.dependsPeriods)) m.dependsPeriods = { ...r.dependsPeriods }; else problems.push({ id: x, why: 'periodsValue' }); }   // null＝拿走期數條件（同看板 routeEdit）
      if (Object.hasOwn(r, 'repeatDay')) { if (r.repeatDay === null) delete m.repeatDay; else m.repeatDay = r.repeatDay; }   // null＝不再每月重複
    }
    return m;
  });
  for (const key of Object.keys(route)) if (!norm.includes(key)) problems.push({ id: key, why: 'routeKey' });
  if (idMap) {
    const to = x => Object.hasOwn(idMap, x) ? idMap[x] : x;
    for (const l of candLines) l.id = to(l.id);
    for (const m of candidate) {
      m.id = to(m.id); if (m.lineId) m.lineId = to(m.lineId);
      if (Array.isArray(m.dependsOn)) m.dependsOn = m.dependsOn.map(to);
      if (m.dependsPeriods) m.dependsPeriods = Object.fromEntries(Object.entries(m.dependsPeriods).map(([d, n]) => [to(d), n]));
    }
  }
  // 只核有效站（已撤、停做、待處理的不在候選內，等它們即「等不存在的站」）
  problems.push(...checkRoute(candidate));
  return { candidate, problems, temp, lines: candLines, tempLines, linesChanged: list(lineIn).length > 0 };
}
const normLines = ls => JSON.stringify(list(ls).filter(l => l && l.id).map(l => ({ id: l.id, name: l.name || l.id })));
// 不套用的原因（分項）：哪一站、哪一類；names：編號 → 站名
export function routeProblemText(problems, candidate = []) {
  const name = new Map(list(candidate).map(m => [m.id, m.short || m.title || ''])), q = id => name.get(id) ? '「' + name.get(id) + '」' : '有一站';
  const say = { self: id => q(id) + '要等自己', cycle: id => q(id) + '所等的站互相等，成了環', missing: id => q(id) + '要等的站已停做、未確認或不在路線上', anyEmpty: id => q(id) + '寫了任一完成即開，卻沒有寫等哪幾站',
    periodsKey: id => q(id) + '要做滿幾期的站不在所等的站內，或不是每月重複的站', periodsValue: id => q(id) + '要做滿的期數不是正整數', repeatDay: id => q(id) + '每月重複的日子不在 1 至 31 日', line: id => q(id) + '所屬的線不存在',
    dependsOn: id => q(id) + '要等的站寫法不對', dependsAny: id => q(id) + '「任一」寫法不對', routeKey: () => '有一站不在新次序內', order: () => '新次序未列齊現有里程碑', tempCount: () => '新里程碑的數目與內容不符', tempMixed: () => '新里程碑的寫法不一致',
    lineName: () => '線的名稱未寫或太長', lineId: () => '新線的寫法不對', lineDup: () => '有兩條線同名',
    // 乙2 單元 5：改先後及還原
    stale: () => '路線其後已改變，請重新讀取頁面再改', empty: () => '先後沒有改動', target: id => q(id) + '已停做、未確認或不在路線上，不可改它的先後', stopTarget: id => q(id) + '已停做或未確認', nothing: () => '先後其後全部改過，沒有可以還原的部分' };
  say.lineId = (_id, p) => '線「' + (p && p.name || '') + '」的寫法不對：改名要寫現有的線，新增要用新線的寫法';
  const out = [...new Set(list(problems).map(p => (say[p.why] || (() => '路線資料未能通過核對'))(p.id, p)))];
  return out.length ? '路線未能套用：' + out.join('；') : '';
}
// 實際寫入是否已與候選相同（中斷接手用：按記下的選項及真編號映射逐欄比，不以次序相同當已套用）
export const orderApplied = (milestones, candidate, curLines, candLines) => JSON.stringify(project(byOrder(milestones))) === JSON.stringify(project(candidate)) && (candLines === undefined || normLines(curLines) === normLines(candLines));
// 選項說明加的一句：只用站名及線名，寫明每個改了路線欄的站實際會寫甚麼
export function routeSentence(candidate, apply, { lines = [], routed: routedIn } = {}) {
  const route = apply && apply.route && typeof apply.route === 'object' ? apply.route : {};
  const lineSaid = list(apply && apply.lines).filter(l => l && typeof l.name === 'string').map(l => { const was = list(apply.oldLines).find(x => x && x.id === l.id); return was ? '線「' + was.name + '」改名為「' + l.name.trim() + '」' : '新增一條線「' + l.name.trim() + '」'; });
  // 修補單元 9 審閱嚴重 2：公司有路線資料（呼叫者可傳 routed；沒有傳即按改前資料判斷，與 hasRoute 同一條件：改前有線清單，或改前的站有 dependsOn 一欄或是每月站）
  // 時不提早交回：只改次序、只加站亦寫出舊站多等哪站、沒寫 route 的新站落入哪條線及會否即時開始、線數。沒有路線資料的公司照舊（逐字不變）
  const routed = typeof routedIn === 'boolean' ? routedIn : list(apply && apply.oldLines).length > 0 || msRouted(candidate.map(m => BASE_OF.get(m)).filter(Boolean));
  if (!Object.keys(route).length && !lineSaid.length && !routed) return '';
  const name = new Map(candidate.map(m => [m.id, m.short || m.title || ''])), lineName = new Map(list(lines).filter(l => l && l.id).map(l => [l.id, l.name || l.id]));
  const lineLabel = id => lineName.get(id || 'main') || (id === 'main' || !id ? '主線' : '');
  // 修補丁：改前的現有站（由 orderCandidate 記下）；舊順序站（沒有 dependsOn）因插站、移站而多等或不再等的站
  const was = candidate.map(m => BASE_OF.get(m)).filter(Boolean), names = ids => ids.map(d => name.get(d) || '').join('、');
  const shift = m => { const b = BASE_OF.get(m); if (!b || Array.isArray(m.dependsOn) || m.state === 'done') return '';   // 已完成的站不會因改先後重開
    const before = orderWaits(b, was), after = orderWaits(m, candidate), more = after.filter(x => !before.includes(x)), less = before.filter(x => !after.includes(x));
    return more.length || less.length ? '照' + lineLabel(m.lineId) + '先後' + (more.length ? '，會多等' + names(more) : '') + (less.length ? '，不再等' + names(less) : '') : ''; };
  const inRoute = m => Object.hasOwn(route, m.id) || Object.hasOwn(route, m.tempId || '');
  const said = candidate.filter(inRoute).map(m => {
    const bits = [lineLabel(m.lineId)];
    const deps = list(m.dependsOn);
    if (Array.isArray(m.dependsOn)) bits.push(!deps.length ? '不用等其他站' : '等' + deps.map(d => name.get(d) || '').join('、') + (deps.length > 1 ? (m.dependsAny ? '（任一完成即開）' : '（全部完成才開）') : '')
      + Object.entries(m.dependsPeriods || {}).map(([d, n]) => '，' + (name.get(d) || '') + '做滿 ' + n + ' 期').join(''));
    if (isRepeat(m)) bits.push('每月 ' + m.repeatDay + ' 日重複');
    else if ((route[m.id] || route[m.tempId || ''] || {}).repeatDay === null) bits.push('不再每月重複');
    if (isRepeat(m) && !BASE_OF.has(m) && !firstDue(m)) bits.push('首期日未定，記第一期前要先定');   // 修補丁：新加的每月站沒有首期日
    bits.push(shift(m));
    return (m.short || '') + '：' + bits.filter(Boolean).join('，');
  });
  // 修補丁：沒有寫進 route 而等候被連帶改變的現有站；套用後實際用到的線有變即寫明共有幾條（照各站所在的線計，不照線清單）
  // 字眼相同的站併成一項（舊單線插一站時其後各站不逐站列）
  const group = new Map(); for (const m of candidate) { const t = !inRoute(m) && shift(m); if (t) group.set(t, [...(group.get(t) || []), m.short || m.title || '']); }
  const moved = [...group].map(([text, shorts]) => shorts.join('、') + '：' + text);
  const used = ms => [...new Set(ms.map(m => m.lineId || 'main'))], at = id => { const i = list(lines).findIndex(l => l && l.id === id); return i < 0 ? Infinity : i; };
  const after = used(candidate).sort((a, b) => at(a) - at(b)), before = used(was);
  const count = was.length && (after.length !== before.length || after.some(x => !before.includes(x))) ? ['套用後共有' + zhCount(after.length) + '條線：' + after.map(lineLabel).join('、')] : [];
  // 嚴重 2：有路線資料時，沒有寫進 route 的新站（沒有 dependsOn＝照所在線的先後）：寫明落入哪條線、等哪站或確認後即開始（按候選實算，同 readyRule）
  const fresh = !routed ? [] : candidate.filter(m => !BASE_OF.has(m) && !inRoute(m)).map(m => { const w = orderWaits(m, candidate);
    return (m.short || '') + '：' + lineLabel(m.lineId) + '，照' + lineLabel(m.lineId) + '先後，' + (w.length ? '等' + names(w) + '完成才開始' : '前面沒有未完成的站，確認後即開始'); });
  const any = routed ? said.length || lineSaid.length || moved.length || fresh.length || count.length : said.length || lineSaid.length;
  return any ? '會寫入：' + [...lineSaid, ...said, ...fresh, ...moved, ...count].join('；') : '';
}
// 候選的來源：帳本有里程碑用帳本（連線清單）；沒有即按現行路線及公司概覽的站（概覽寫了的路線欄照帶）
export function orderSource(state, page, route) {
  if (state && Array.isArray(state.milestones) && state.milestones.length) return { milestones: state.milestones, lines: list(state.lines).length ? state.lines : list(page && page.path && page.path.lines) };
  const byId = new Map(list(page && page.path && page.path.milestones).map(m => [m && m.id, m]));
  return { milestones: list(route).map((r, i) => ({ ...Object.fromEntries(ROUTE_KEYS.filter(k => byId.get(r.id) && Object.hasOwn(byId.get(r.id), k)).map(k => [k, byId.get(r.id)[k]])), id: r.id, short: r.name, pathStatus: 'confirmed', order: i + 1 })), lines: list(page && page.path && page.path.lines) };
}
export const ROUTE_FIELDS = ROUTE_KEYS;

// ---------- 改先後（F14）及停做連新先後（F05）：乙2 單元 5；第二節「停做或撤一個有站以 dependsOn 等它的站」「還原」兩行 ----------
// 看板操作 routeOrder、還原、伺服器即時核對及外殼稽核都只用這裏的計劃；寫入由呼叫者照 writes 逐站逐欄做（每欄一筆歷史）。
export const DEP_KEYS = ['dependsOn', 'dependsAny', 'dependsPeriods'];
const sameVal = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const pkey = p => p.id + ':' + p.why;
// 有站以 dependsOn 等這站：有效、已確認的站才算；沒有顯式依賴的舊順序不算（照現行做法）
export const waitingOn = (milestones, id) => list(milestones).filter(m => liveConfirmed(m) && m.id !== id && Array.isArray(m.dependsOn) && m.dependsOn.includes(id)).map(m => m.id);
// 改動後的新問題：只核有效、已確認的站；改了先後的站有任何問題都算，其餘只算改動前沒有的（舊資料原有的問題不擋無關的改動）
function newProblems(before, after, touched) {
  const had = new Set(checkRoute(list(before).filter(liveConfirmed)).map(pkey));
  return checkRoute(list(after).filter(liveConfirmed)).filter(p => touched.has(p.id) || !had.has(pkey(p)));
}
const applyWrites = (ms, writes) => list(ms).map(m => { const w = writes.filter(x => x.id === m.id); if (!w.length) return m; const n = { ...m }; for (const x of w) { if (x.to == null) delete n[x.field]; else n[x.field] = x.to; } return n; });
// 改先後的計劃。value：{ route: { 站: { dependsOn: [站…] | null（拿走＝回舊順序）, dependsAny?, dependsPeriods? } }, stop?: 一併停做的站, basis: 送出時的 orderBasis }。
// 缺 dependsAny 保留原值；缺 dependsPeriods 保留原值但只留仍在 dependsOn 內的鍵；清空依賴時兩欄一併清。
// 交 { problems: [{ id, why }], writes: [{ id, field, from, to }] }（from、to 用 null 表示沒有該欄）；problems 有任何一項即整項不寫。
// why：stale 送出後路線已變（或沒有基準）、empty 沒有改動、target 不是有效已確認的站或與停做同一站、stopTarget 停做的站無效，及 checkRoute 各類（self、missing、cycle…）。
export function routeEdit(milestones, value = {}, { at = '' } = {}) {
  const ms = list(milestones), byId = new Map(ms.filter(m => m && typeof m.id === 'string').map(m => [m.id, m])), problems = [], writes = [];
  const route = value && value.route && typeof value.route === 'object' && !Array.isArray(value.route) ? value.route : {};
  const stop = value && typeof value.stop === 'string' && value.stop ? value.stop : '';
  if (!Array.isArray(value && value.basis) || !sameVal(value.basis, orderBasis(ms))) problems.push({ id: '', why: 'stale' });
  if (stop && (!liveConfirmed(byId.get(stop)) || !/^\d{4}-\d{2}-\d{2}/.test(String(at || '')))) problems.push({ id: stop, why: 'stopTarget' });
  for (const [id, r] of Object.entries(route)) {
    const m = byId.get(id);
    if (!liveConfirmed(m) || id === stop) { problems.push({ id, why: 'target' }); continue; }
    if (!r || typeof r !== 'object' || Array.isArray(r) || !Object.hasOwn(r, 'dependsOn') || Object.keys(r).some(k => !DEP_KEYS.includes(k))) { problems.push({ id, why: 'dependsOn' }); continue; }
    const n = { ...m };
    if (r.dependsOn === null) { delete n.dependsOn; delete n.dependsAny; delete n.dependsPeriods; }
    else if (Array.isArray(r.dependsOn) && r.dependsOn.every(d => typeof d === 'string' && d)) {
      n.dependsOn = [...new Set(r.dependsOn)];
      if (Object.hasOwn(r, 'dependsAny')) { if (r.dependsAny === true) n.dependsAny = true; else if (r.dependsAny === false || r.dependsAny === null) delete n.dependsAny; else problems.push({ id, why: 'dependsAny' }); }
      if (Object.hasOwn(r, 'dependsPeriods')) { if (r.dependsPeriods === null) delete n.dependsPeriods; else if (r.dependsPeriods && typeof r.dependsPeriods === 'object' && !Array.isArray(r.dependsPeriods)) n.dependsPeriods = { ...r.dependsPeriods }; else problems.push({ id, why: 'periodsValue' }); }
      else if (n.dependsPeriods && typeof n.dependsPeriods === 'object') { const dp = Object.fromEntries(Object.entries(n.dependsPeriods).filter(([k]) => n.dependsOn.includes(k))); if (Object.keys(dp).length) n.dependsPeriods = dp; else delete n.dependsPeriods; }
      if (!n.dependsOn.length) { delete n.dependsAny; delete n.dependsPeriods; }
    } else { problems.push({ id, why: 'dependsOn' }); continue; }
    for (const k of DEP_KEYS) if (!sameVal(m[k], n[k])) writes.push({ id, field: k, from: m[k] ?? null, to: n[k] ?? null });
  }
  if (stop && !problems.some(p => p.why === 'stopTarget')) writes.push({ id: stop, field: 'archivedAt', from: byId.get(stop).archivedAt ?? null, to: String(at || '').slice(0, 10) });
  if (!writes.length && !problems.length) problems.push({ id: '', why: 'empty' });
  const touched = new Set(Object.keys(route)), after = applyWrites(ms, writes);
  problems.push(...newProblems(ms, after, touched));
  // 停做不靠差異判（等它的站本來已有問題時差異會濾走）：停做後仍有有效站以 dependsOn 等它，即整項不寫
  if (stop && writes.some(w => w.id === stop && w.field === 'archivedAt')) for (const id of waitingOn(after, stop)) problems.push({ id, why: 'missing' });
  return { problems, writes: problems.length ? [] : writes };
}
// 還原一次改先後。entries：該操作寫入的歷史（[{ id, field, from, to }]）。現值仍等於寫入值的才還原；其後改過的保留（kept，寫明）；
// 還原後的候選有新問題即整項不還原。交 { problems, writes, kept: [{ id, field, why: changed | missing }] }。
export function routeRevert(milestones, entries) {
  const ms = list(milestones), byId = new Map(ms.filter(m => m && typeof m.id === 'string').map(m => [m.id, m])), writes = [], kept = [];
  for (const e of list(entries)) {
    const m = byId.get(e && e.id);
    if (!m) { kept.push({ id: e && e.id, field: e && e.field, why: 'missing' }); continue; }
    if (sameVal(m[e.field], e.to)) writes.push({ id: e.id, field: e.field, from: e.to ?? null, to: e.from ?? null }); else kept.push({ id: e.id, field: e.field, why: 'changed' });
  }
  if (!writes.length) return { problems: [{ id: '', why: 'nothing' }], writes: [], kept };
  const problems = newProblems(ms, applyWrites(ms, writes), new Set(writes.filter(w => DEP_KEYS.includes(w.field)).map(w => w.id)));
  return { problems, writes: problems.length ? [] : writes, kept };
}
// 一次改先後寫入的歷史（還原、稽核用）：各站來源是該操作、op 為 routeOrder 的每一筆
export const routeEntries = (milestones, opId) => list(milestones).flatMap(m => list(m && m.history).filter(h => h && h.op === 'routeOrder' && h.source && h.source.kind === 'op' && h.source.id === opId && typeof h.field === 'string').map(h => ({ id: m.id, field: h.field, from: h.from ?? null, to: h.to ?? null })));

// ---------- 每月一期（乙2 單元 6；第二節「每期的地址及確認」「一件交入屬哪一期」「同一期多個來源」；需求 F15） ----------
// 期地址＝「站＋該期原定目標日」：首期月份起每月一期，日子是該月的 repeatDay，超過月尾取月尾；已記的期照記下的日子（改每月日只影響未確認的將來期）。
// 首期日取概覽原定日（創辦人改過日子即存在覆蓋基準 targetOverrideBase），不由上一期的實際日子或改過的目標日推（否則 31 → 28 → 28）。
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const lastDay = (y, mo) => new Date(Date.UTC(y, mo, 0)).getUTCDate();
const addMonths = (ym, n) => { const [y, mo] = String(ym).split('-').map(Number), t = y * 12 + mo - 1 + n; return Math.floor(t / 12) + '-' + String(t % 12 + 1).padStart(2, '0'); };
// 某月（YYYY-MM）的期日子
export const dueIn = (ym, day) => { const [y, mo] = String(ym).split('-').map(Number); return ym + '-' + String(Math.min(day, lastDay(y, mo))).padStart(2, '0'); };
// 下一期日子：所屬月份加一個月的每月日，超過月尾才取月尾（1 月 31 日 → 2 月尾 → 3 月 31 日）
export const nextDue = (due, repeatDay) => dueIn(addMonths(String(due).slice(0, 7), 1), repeatDay);
// 有效的期（未撤回）
export const livePeriods = m => list(m && m.periods).filter(p => p && typeof p === 'object' && !p.withdrawnAt && !p.withdrawn && DAY.test(String(p.due || '')));
// 首期日：概覽原定日；已記的期早過它即以最早一期為準；都沒有交 ''（未有合法首期日，先請創辦人定，不憑今日造一期）
export function firstDue(m, state = {}) {
  if (!m) return '';
  const ov = !!(state && state.targetOverride && Object.hasOwn(state.targetOverride, m.id) && state.targetOverrideBase && Object.hasOwn(state.targetOverrideBase, m.id));
  // 概覽原定日不是合法日子（例如概覽沒有寫日子、創辦人其後在看板定了日子）即用現行目標日作首期日
  const base = String((ov && DAY.test(String(state.targetOverrideBase[m.id] || '')) ? state.targetOverrideBase[m.id] : m.targetDate) || '');
  return [...(DAY.test(base) ? [base] : []), ...livePeriods(m).map(p => p.due)].sort()[0] || '';
}
// 某月的期地址 { key, id, due, confirmed }；不是重複站、未有首期日或早過首期月份交 null
export function periodAt(m, state, ym) {
  if (!isRepeat(m)) return null;
  const first = firstDue(m, state); if (!first || !/^\d{4}-\d{2}$/.test(String(ym)) || ym < first.slice(0, 7)) return null;
  const rec = livePeriods(m).find(p => p.due.slice(0, 7) === ym), due = rec ? rec.due : dueIn(ym, m.repeatDay);
  return { key: m.id + '@' + due, id: m.id, due, confirmed: !!rec };
}
// 當期：最近一期之後的一期；未有期即首期
export function currentPeriod(m, state) {
  const first = isRepeat(m) ? firstDue(m, state) : ''; if (!first) return null;
  const last = livePeriods(m).map(p => p.due).sort().at(-1);
  return periodAt(m, state, last ? addMonths(last.slice(0, 7), 1) : first.slice(0, 7));
}
// 一個期地址此刻是否仍可確認（出單、確認計劃、寫入點共用）：交原因或 ''（notRepeat 不是重複站、noFirst 未有首期日、address 不是該月的期日子）
export function periodProblem(m, state, due) {
  if (!isRepeat(m)) return 'notRepeat';
  if (!firstDue(m, state)) return 'noFirst';
  const p = DAY.test(String(due || '')) ? periodAt(m, state, String(due).slice(0, 7)) : null;
  return p && p.due === due ? '' : 'address';
}
// 一件交入屬哪一期（第二節「一件交入屬哪一期」）：按事件日期所屬月份定；該期已確認（交該期作補證明的建議）、日期不明或對不上（早過首期月份、遲過今日），
// 交未確認各期由創辦人揀，不自動當下一期。交 { due（建議；要創辦人揀即 ''）, why（'' 對得上、confirmed、unknown、mismatch、noFirst）, choices（未確認各期，最多最近 12 期）}。
export function periodFor(m, state, { date = '', assumed = false, today = '' } = {}) {
  if (!isRepeat(m)) return null;
  const first = firstDue(m, state); if (!first) return { due: '', why: 'noFirst', choices: [] };
  // 清單終點只用今日（修補甲，審閱丙第 9 項：事件日期誤讀成將來亦不列將來月份）；沒有今日才用事件日期或首期
  const known = !assumed && DAY.test(String(date)), end = DAY.test(String(today)) ? today : known ? date : first;
  const choices = [];
  for (let ym = first.slice(0, 7), n = 0; ym <= end.slice(0, 7) && n < 1200; ym = addMonths(ym, 1), n++) { const p = periodAt(m, state, ym); if (p && !p.confirmed) choices.push(p.due); }
  const at = known && (!DAY.test(String(today)) || date <= today) ? periodAt(m, state, date.slice(0, 7)) : null;
  if (at && !at.confirmed) return { due: at.due, why: '', choices: [] };
  return { due: at ? at.due : '', why: !known ? 'unknown' : at ? 'confirmed' : 'mismatch', choices: choices.slice(-12) };
}

// ---------- 撤回一期；完成目標只計非重複站（乙2 單元 7；第二節「同一期多個來源及撤回」一行） ----------
// 計入完成目標（完成比、「全部完成」）的站：非重複站。完整站清單照留給路線圖及 Zero。
export const countsTowardGoal = m => !!m && !isRepeat(m);
// 交給頁面的每站路線摘要（乙2 單元 8）：line 線名；waits（none 寫明不用等、all 等齊、any 任一、order 舊順序即未記下可同時做）；
// on 所等的站 [{ id, short, met 此刻是否已成立, need 要滿幾期, have 已做幾期（後兩項只在所等的是重複站）}]；
// periods 本站是重複站時 { count 已做幾期, due 當期的原定地址日（作「某年某月一期」）, date 當期實際日子（現行目標日，創辦人改過即改後的日子；沒有合法目標日即同 due）, next 同 due（舊欄，照留）, repeatDay }。
export function stationRoute(m, milestones, state = {}, lines = []) {
  const byId = new Map(list(milestones).filter(x => x && typeof x.id === 'string').map(x => [x.id, x])), lineId = (m && m.lineId) || 'main';
  const line = (list(lines).find(l => l && l.id === lineId) || {}).name || (lineId === 'main' ? '主線' : '');
  const deps = Array.isArray(m && m.dependsOn) ? m.dependsOn : null;
  const need = id => (m.dependsPeriods && Number.isInteger(m.dependsPeriods[id]) && m.dependsPeriods[id] > 0) ? m.dependsPeriods[id] : 1;
  // 舊順序（沒有 dependsOn）：照 readyRule 同一條件列出要等的站——同一條線、有效已確認、次序較前、非重複站
  const on = deps ? deps.map(id => { const d = byId.get(id); return { id, short: d ? d.short || d.title || '' : '', met: met(byId, id, need(id)), ...(isRepeat(d) ? { need: need(id), have: periodCount(d) } : {}) }; })
    : [...byId.values()].filter(x => x.id !== m.id && live(x) && (x.lineId || 'main') === lineId && (x.order || 0) < (m.order || 0) && !isRepeat(x)).sort((a, b) => (a.order || 0) - (b.order || 0)).map(x => ({ id: x.id, short: x.short || x.title || '', met: x.state === 'done' }));
  const cur = isRepeat(m) ? currentPeriod(m, state) : null, due = cur ? cur.due : '', date = due && DAY.test(String(m.targetDate || '')) ? m.targetDate : due;
  return { line, waits: !deps ? 'order' : !deps.length ? 'none' : m.dependsAny === true ? 'any' : 'all', on, ...(isRepeat(m) ? { periods: { count: periodCount(m), due, date, next: due, repeatDay: m.repeatDay } } : {}) };
}
// 一件交入撤回時，這站每期怎樣處理。mine(source)：來源是否這件交入；withdrawn(inputId)：該交入是否已撤回（其補證明不算）。
// 只自動撤最近一期，而且只限該期由這件交入確認、其後沒有人改過；其餘留給創辦人，理由分項：
//   proof 這件只是補證明、earlier 不是最近一期、otherProof 該期另有其他交入作證明、redated 記下後日子被改過（目標日或覆蓋欄已不是寫入時的值）。
// 交 [{ due, act: 'withdraw' | 'keep', why, entry }]；entry 是寫入該期的那筆歷史（撤回時按它記下的原值退回目標日及覆蓋欄）。
export function periodWithdrawPlan(m, state = {}, mine = () => false, withdrawn = () => false) {
  const live = livePeriods(m), last = live.map(p => p.due).sort().at(-1), out = [];
  for (const p of live) {
    const own = mine(p.source), proofOwn = list(p.proofs).some(x => mine(x && x.source));
    if (!own && !proofOwn) continue;
    if (!own) { out.push({ due: p.due, act: 'keep', why: 'proof' }); continue; }
    const entry = list(m.history).findLast(h => h && h.field === 'period' && h.to === p.due && h.how !== 'reinforce' && mine(h.source));
    if (p.due !== last) { out.push({ due: p.due, act: 'keep', why: 'earlier', entry }); continue; }
    if (list(p.proofs).some(x => x && x.source && !mine(x.source) && !(x.source.kind === 'input' && withdrawn(x.source.id)))) { out.push({ due: p.due, act: 'keep', why: 'otherProof', entry }); continue; }
    // 記下這期之後這站另記了一期（例如補交較早的月份）：照 prev 退回會退錯日子，留給創辦人
    const hist = list(m.history), idx = entry ? hist.lastIndexOf(entry) : -1;
    if (idx >= 0 && hist.slice(idx + 1).some(h => h && h.field === 'period' && h.how !== 'reinforce' && h.to)) { out.push({ due: p.due, act: 'keep', why: 'laterPeriod', entry }); continue; }
    const ov = state && state.targetOverride || {}, at = state && state.targetOverrideAt || {};
    const redated = !entry || !entry.next || m.targetDate !== entry.next || ov[m.id] !== entry.next || at[m.id] !== entry.at;
    out.push({ due: p.due, act: redated ? 'keep' : 'withdraw', why: redated ? 'redated' : '', entry });
  }
  return out;
}
