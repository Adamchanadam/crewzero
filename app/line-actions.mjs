// 業務路徑多條線：每個進行中的站各一個「下一個對外動作」（乙1 單元 2；計劃 evidence/UI-新畫面-20261217/換入計劃/修改計劃-乙1-每站下一步.md；需求 C08）。
// 存法：原位 company.nextExternalAction＝今日準備的那一個（每日工作、節奏、今日一頁照讀它）；其他站的放 company.nextActions，每站最多一個。
// 兩條規則只寫在這裏：①寫入地址＝站：帶所屬里程碑就寫該站那一個，沒有帶站（或 'ops'）就寫原位；②升位：原位那站已完成或停做、或動作已取消，
//   而另有未取消、所屬站仍進行中的動作，就把日期最早的升上原位（沒有日期的排最後，同日照清單次序）；原位空而另有動作亦升。
// 地址補充（全新 Fable 反審 `反審-Fable-乙1-地址補充.md` 照改）：寫某站而該站未有動作時，只有原位那站已完成或停做、而原位動作未取消，才接用原位
//   （只得一條仍進行的線，等同舊單線流程，歷史接續）；原位未歸屬（舊資料）或已取消，都另開一個，原位照留。
// 還原類（撤回、看板還原）用嚴格找 recordAt：按紀錄自己的站相符（空白＝沒有里程碑的紀錄），找不到交 null，不新建。
// 舊資料：動作沒有所屬里程碑時不自動掛站，讀出標「未歸屬」，不寫回（C08）。
// 純函數：不讀寫檔；傳入的帳本不改，交回新的一份。
// 乙2 單元 2：「可準備」資格（站進行中而且未停做、未待處理）供升位、揀站及顯示共用；stationDone 的地址含義不變。
//   動作所屬站不合資格（例如前置退回令它回到未開始）時紀錄照留，不升為今日準備；全部動作都不合資格即讀出「沒有可準備的站」。
import { INPROG } from './route-rules.mjs';
const list = v => Array.isArray(v) ? v : [];
const filled = r => !!r && typeof r === 'object' && (String(r.text || '').trim() !== '' || !!r.cancelledAt);
const norm = station => station && station !== 'ops' ? String(station) : '';
const stationOf = (state, id) => list(state && state.milestones).find(m => m && m.id === id);
// 已完成或停做；里程碑清單非空而所屬站不在清單，亦當已停做
const stationDone = (state, id) => { const m = stationOf(state, id); if (!m) return !!id && id !== 'ops' && list(state && state.milestones).length > 0; return m.state === 'done' || m.pathStatus === 'retired' || m.state === 'stopped' || !!m.archivedAt; };
// 可準備：所屬站已確認、進行中（active、waiting、blocked）而且未停做、未撤、未待處理；里程碑清單內沒有這站時沿用 stationDone 的讀法
export const canPrepare = (state, id) => { const m = stationOf(state, id); if (!m) return !stationDone(state, id); return INPROG.includes(m.state) && m.pathStatus === 'confirmed' && !m.archivedAt && !m.pendingReview; };   // 收貨跟進 3：只限已確認的站（試行中的站不被建議或升位）
const liveRec = (state, r) => filled(r) && !r.cancelledAt && (!r.milestoneId || canPrepare(state, r.milestoneId));
export const NO_PREPARE = '沒有可準備的站';
// 有動作紀錄而全部不合資格：交「沒有可準備的站」，否則交 ''
export const prepareNote = state => { const all = [((state && state.company) || {}).nextExternalAction, ...list(((state && state.company) || {}).nextActions)].filter(r => filled(r) && !r.cancelledAt); return all.length && !all.some(r => liveRec(state, r)) ? NO_PREPARE : ''; };
// 合資格的站（按次序）：完成後追問等揀站只在這些站中揀
export const prepareStations = state => list(state && state.milestones).filter(m => m && m.id && canPrepare(state, m.id)).sort((a, b) => (a.order || 0) - (b.order || 0));

// 需求 P03：商機掃描的「現時這一站」（外殼交給 Zero 及頁面擺位共用這一個判法）：今日準備那一站（原位動作可準備而有所屬站）；
// 沒有就是次序最前、可準備的站；再沒有就是次序最前、已確認而未完成的站；都沒有交 null。
export function currentStation(state) {
  const p = listActions(state).find(a => a.primary && a.prepare && a.milestoneId);
  const m = (p && stationOf(state, p.milestoneId)) || prepareStations(state)[0] || list(state && state.milestones).filter(x => x && x.id && x.pathStatus === 'confirmed' && x.state !== 'done' && x.state !== 'stopped' && !x.archivedAt).sort((a, b) => (a.order || 0) - (b.order || 0))[0];
  return m ? { id: m.id, name: m.short || m.title || '' } : null;
}
// 交出全部動作（原位在先）；每項加 primary（是否原位）、cancelled、unassigned（沒有所屬里程碑）、inactive（所屬站已完成或停做）。只讀，不改帳本。
export function listActions(state) {
  const c = (state && state.company) || {}, out = [];
  const view = (r, primary) => ({ ...r, primary, cancelled: !!r.cancelledAt, unassigned: !r.milestoneId, inactive: !!(r.milestoneId && stationDone(state, r.milestoneId)), prepare: liveRec(state, r) });
  if (filled(c.nextExternalAction)) out.push(view(c.nextExternalAction, true));
  for (const r of list(c.nextActions)) if (filled(r)) out.push(view(r, false));
  return out;
}

// 寫入地址（見檔頭規則①及地址補充）：交 { where: 'primary' | 'list', index, record }；清單內未有該站時 index -1、record null，由 putAt 新建。
export function addressOf(state, station) {
  const c = (state && state.company) || {}, p = c.nextExternalAction, st = norm(station);
  const i = st ? list(c.nextActions).findIndex(r => r && r.milestoneId === st) : -1;
  // 原位未歸屬而只得這一個進行中的站：舊動作必然屬這一站（已取消亦然，重新提出即恢復），按「每站最多一個」由新確認的取代（歷史接續）；多過一站才另開
  const onlyActive = () => { const a = list(state && state.milestones).filter(m => m && m.state === 'active' && !stationDone(state, m.id)); return a.length === 1 && a[0].id === st; };
  if (!st || !filled(p) || p.milestoneId === st || (i < 0 && p.milestoneId && !p.cancelledAt && stationDone(state, p.milestoneId)) || (i < 0 && !p.milestoneId && onlyActive())) return { where: 'primary', index: -1, record: p || null };
  return i >= 0 ? { where: 'list', index: i, record: c.nextActions[i] } : { where: 'list', index: -1, record: null };
}
// 嚴格找：紀錄自己的站（沒有里程碑＝空白）與 station 相符，原位先、清單後；找不到交 null。
export function recordAt(state, station) {
  const c = (state && state.company) || {}, p = c.nextExternalAction, st = norm(station);
  if (p && typeof p === 'object' && norm(p.milestoneId) === st) return { where: 'primary', index: -1, record: p };
  const i = list(c.nextActions).findIndex(r => r && typeof r === 'object' && norm(r.milestoneId) === st);
  return i >= 0 ? { where: 'list', index: i, record: c.nextActions[i] } : null;
}
// 照地址放回一個紀錄；清單內的紀錄沒有文字又未取消（例如撤回建立它的輸入後）即清走，原位照留。交回新的帳本。
export function putAt(state, address, record) {
  const c = { ...((state && state.company) || {}) }, l = list(c.nextActions).slice();
  if (address.where === 'primary') c.nextExternalAction = record;
  else if (address.index >= 0) { if (filled(record)) l[address.index] = record; else l.splice(address.index, 1); }
  else if (filled(record)) l.push(record);
  if (l.length) c.nextActions = l; else delete c.nextActions;
  return { ...state, company: c };
}

// 升位：見檔頭規則②。原位舊紀錄（有內容的）移入清單，歷史跟紀錄走，不留副本。
// 原位是未歸屬的舊動作（舊資料）而清單有掛站的動作：掛站的升上原位，舊動作移入清單照留未歸屬、一字不改（C08；今日一頁跟着創辦人確認過的站）
export function promote(state) {
  const c = (state && state.company) || {}, p = c.nextExternalAction, l = list(c.nextActions);
  if (!l.length || liveRec(state, p) && (p.milestoneId || !l.some(r => liveRec(state, r) && r.milestoneId))) return state;
  const day = r => /^\d{4}-\d{2}-\d{2}$/.test(String(r.date || '')) ? r.date : '9999-99-99';
  const cands = l.map((r, i) => ({ r, i })).filter(x => liveRec(state, x.r)).sort((a, b) => day(a.r).localeCompare(day(b.r)) || a.i - b.i);
  if (!cands.length) return state;
  const pick = cands[0], rest = l.filter((_, i) => i !== pick.i);
  if (filled(p)) rest.push(p);
  const company = { ...c, nextExternalAction: pick.r };
  if (rest.length) company.nextActions = rest; else delete company.nextActions;
  return { ...state, company };
}

// 這一站現時是否就在今日準備的位置而且可準備（伺服器收「現在為這一站準備」及外殼每件之前共用，需求 D19）
export const preparing = (state, station) => listActions(state).some(a => a.primary && a.milestoneId === station && a.prepare);
// 揀站（需求 D19，創辦人操作 prepareFor）：把該站的動作搬上原位，原位舊紀錄移入清單；該站沒有動作、動作已取消、站不可準備或已在原位即不變。
export function pickStation(state, station) {
  const c = (state && state.company) || {}, p = c.nextExternalAction, l = list(c.nextActions), st = norm(station);
  if (!st || (filled(p) && p.milestoneId === st)) return state;
  const i = l.findIndex(r => r && r.milestoneId === st && liveRec(state, r));
  if (i < 0) return state;
  const rest = l.filter((_, k) => k !== i);
  if (filled(p)) rest.push(p);
  const company = { ...c, nextExternalAction: l[i] };
  if (rest.length) company.nextActions = rest; else delete company.nextActions;
  return { ...state, company };
}

// 撤回、更正掃描用：原位及清單內全部紀錄，連所屬站（地址）。
export function records(state) {
  const c = (state && state.company) || {}, out = [];
  if (c.nextExternalAction && typeof c.nextExternalAction === 'object') out.push({ where: 'primary', station: c.nextExternalAction.milestoneId || '', record: c.nextExternalAction });
  list(c.nextActions).forEach((r, index) => { if (r && typeof r === 'object') out.push({ where: 'list', index, station: r.milestoneId || '', record: r }); });
  return out;
}

// 同一站只留一個：把 dropped 連同歷史寫入 kept 的歷史（how: merge）後拿走；拿走的是原位，kept 就放回原位。直接改傳入的 company。
function foldAction(c, kept, dropped, at, source) {
  const { history: droppedHistory, ...droppedFields } = dropped;
  kept.history = [...(kept.history || []), { at, by: 'founder', how: 'merge', field: 'text', from: dropped.text ?? null, to: kept.text ?? null, merged: droppedFields, mergedHistory: droppedHistory || [], source }];
  if (c.nextExternalAction === dropped) { c.nextExternalAction = kept; c.nextActions = list(c.nextActions).filter(x => x !== kept); }
  else c.nextActions = list(c.nextActions).filter(x => x !== dropped);
  if (!c.nextActions.length) delete c.nextActions;
}
// 創辦人把一個動作改掛另一站（kept＝剛寫的一個）而該站已有自己的動作：併入剛寫的一個（需求 C08「每站最多一個」）。沒有即交回同一份帳本。
export function keepOnly(state, kept, { at, source } = {}) {
  const same = r => r && typeof r === 'object' && r !== kept && r.milestoneId === kept.milestoneId, c = (state && state.company) || {};
  if (!kept.milestoneId || !(same(c.nextExternalAction) || list(c.nextActions).some(same))) return state;
  const company = { ...c };
  for (const r of [c.nextExternalAction, ...list(c.nextActions)].filter(same)) foldAction(company, kept, r, at, source);
  return { ...state, company };
}

// 合併里程碑（乙1 單元 7）：屬被併站 fromId 的動作改掛 toId；toId 已有動作即留依據日期較新的一個（同日留 toId 原有的），
// 另一個連同歷史寫入留下那個的歷史（how: merge）後拿走；留下的若原本在清單而被拿走的是原位，留下的放回原位。交回新的帳本。
export function mergeStation(state, fromId, toId, { at, pageId } = {}) {
  const s = structuredClone(state), c = s.company = s.company || {};
  const all = () => [c.nextExternalAction, ...list(c.nextActions)].filter(r => r && typeof r === 'object');
  for (const r of all().filter(x => x.milestoneId === fromId)) {
    const there = all().find(x => x !== r && x.milestoneId === toId);
    if (!there) { r.milestoneId = toId; continue; }
    const keepMoving = String(r.basisDate || '') > String(there.basisDate || ''), kept = keepMoving ? r : there, dropped = keepMoving ? there : r;
    kept.milestoneId = toId;
    foldAction(c, kept, dropped, at, { kind: 'overview', id: pageId });
  }
  return s;
}
