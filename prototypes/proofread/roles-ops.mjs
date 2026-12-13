// 權限及無卡派工：保留舊資料相容所需的純函數。
const clone = x => (x === undefined ? x : JSON.parse(JSON.stringify(x)));
const clip = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

export const PERMISSIONS_DEFAULT = {
  self: ['讀取與分析公司紀錄內的檔案', '上網研究、核對與查證，每條引用附出處', '起草內部文件與草稿（清單、研究摘要）', '有訊號時草擬路線建議，不自行啟動', '更新工作、事件與系統狀態', '處理交來的資料並歸檔', '準備訪問問題'],
  tellAfter: ['因訪問或資料而更新商業模式讀解與假設', '同一個里程碑內新增或重排工作', '為對話或筆記中的事實建立確認題', '清走「等待對方回覆」標記'],
  askFirst: ['任何對外發送（電郵、訊息、填表、登入、留言、發布、付款、提交）', '花錢或簽約', '作出承諾（價格、日期、條件）', '同時開第二個里程碑', '把暫定值定案', '改變里程碑的次序或目標', '改動已確認里程碑的標題、事件、證明、交付條件或目標日期', '採用路線選項、撤回里程碑、轉向', '刪除或移走你的檔案', '安裝軟件或其他不可回復的操作', '新功能', '最終交付品質驗收']
};
// 公司概覽確認後（或已確認舊公司缺此欄）寫入預設；已有即原樣（不覆寫創辦人收窄後的內容）。只寫 state.company，不碰 page／confirmed。
export function ensurePermissions(state, { source = 'default' } = {}) {
  const p = state && state.company && state.company.permissions;
  if (p && Array.isArray(p.self) && Array.isArray(p.tellAfter) && Array.isArray(p.askFirst)) return state;
  const s = clone(state || {}); s.company = s.company || {};
  s.company.permissions = { ...clone(PERMISSIONS_DEFAULT), source };
  return s;
}
// 舊預設「自己做」第三句含「訊息草稿、簡介」（Zero 已不擬對外文字稿，需求第一節定位）：讀取時換成現行句，不改存檔；只會收窄。
const OLD_SELF_DRAFT = '起草內部文件與草稿（訊息草稿、簡介、清單、研究摘要）';
const currentSelf0 = p => Array.isArray(p.self) && p.self.includes(OLD_SELF_DRAFT) ? { ...p, self: p.self.map(x => x === OLD_SELF_DRAFT ? PERMISSIONS_DEFAULT.self[2] : x) } : p;
// 12甲（2026-12-02）：崗位已退場（U14），舊預設的兩句崗位句讀取時拿走，不改存檔（頁面及工作說明同用這份）
const ROLE_LINES = ['擬新崗位卡及其啟用任務', '啟用崗位'];
const noRoles = list => Array.isArray(list) ? list.filter(x => !ROLE_LINES.includes(x)) : list;
const currentSelf = p => { const q = currentSelf0(p); return { ...q, self: noRoles(q.self), tellAfter: noRoles(q.tellAfter), askFirst: noRoles(q.askFirst) }; };
// 唯一讀取舊崗位卡的地方：只合併仍有效卡的額外必須先問事項，不寫回帳本。
export const permissionsOf = state => {
  const p = state && state.company && state.company.permissions;
  const base = p && Array.isArray(p.askFirst) ? currentSelf(p) : PERMISSIONS_DEFAULT;
  const cards = Array.isArray(state && state.teammates) ? state.teammates : [];
  const extra = cards.filter(c => c && !['merged', 'retired'].includes(c.lifecycle))
    .flatMap(c => Array.isArray(c.bounds && c.bounds.askFirst) ? c.bounds.askFirst : []);
  return extra.length ? { ...base, askFirst: [...new Set([...base.askFirst, ...extra])] } : base;
};

export const titleOf = t => String((t && (t.title || t.name)) || '');
// U14 遮蔽：找不到崗位卡。
export const cardById = (state, id) => null;
const liveCards = state => [];
const isPausedToday = (t, today) => !!t && (t.lifecycle === 'paused' || (t.pausedAuto === true && (!today || t.pausedOn === today)));
const ownerOfStation = (state, milestoneId) => null;
export const pausedCardsToday = (state, today) => liveCards(state).filter(t => isPausedToday(t, today));

const openTask = x => x && !['done', 'cancelled'].includes(x.status);
export function pauseCard(state, { teammateId, reason = '', now = '' } = {}) {
  const s = clone(state || {}); const t = cardById(s, teammateId);
  if (!t || !['planned', 'enabled'].includes(t.lifecycle || 'planned')) return state;
  t.lifecycleBefore = t.lifecycle || 'planned'; t.lifecycle = 'paused'; t.pausedReason = clip(reason, 80); if (now) t.updatedAt = now;
  for (const x of s.tasks || []) if (openTask(x) && x.teammateId === t.id && x.id !== t.activationTaskId) { x.teammateIdBefore = x.teammateId; x.teammateId = ''; }
  return s;
}
export function resumeCard(state, { teammateId, now = '' } = {}) {
  const s = clone(state || {}); const t = cardById(s, teammateId);
  if (!t || t.lifecycle !== 'paused') return state;
  t.lifecycle = t.lifecycleBefore || (t.activation ? 'enabled' : 'planned'); delete t.lifecycleBefore; delete t.pausedReason; if (now) t.updatedAt = now;
  for (const x of s.tasks || []) if (openTask(x) && x.teammateIdBefore === t.id) { x.teammateId = t.id; delete x.teammateIdBefore; }
  return s;
}

const COORDINATOR = '';   // teammateId 空＝統籌
export function pickAssignment(state, canDo, { today = '' } = {}) {
  const list = (canDo || []).filter(Boolean);
  if (!list.length) return { task: null, teammateId: COORDINATOR, reason: 'nothingToDo' };
  const task = list[0];
  if (!task.milestoneId) return { task, teammateId: COORDINATOR, reason: task.adhoc ? 'adhoc' : task.cadence === 'standing' ? 'standing' : 'noStation' };
  const t = ownerOfStation(state, task.milestoneId);
  if (!t) return { task, teammateId: COORDINATOR, reason: 'noOwner' };
  // 啟用任務永遠由該崗位做（當日自動暫停不改派，覆核建議 d）；創辦人暫停的卡連啟用任務都不派
  if (task.id === t.activationTaskId) return t.lifecycle === 'paused' ? { task, teammateId: COORDINATOR, reason: 'ownerPaused' } : { task, teammateId: t.id, reason: 'activation' };
  if (isPausedToday(t, today)) return { task, teammateId: COORDINATOR, reason: 'ownerPaused' };
  if ((t.lifecycle || 'planned') === 'planned') return { task, teammateId: COORDINATOR, reason: 'ownerPlanned' };
  return { task, teammateId: t.id, reason: 'owner' };
}

