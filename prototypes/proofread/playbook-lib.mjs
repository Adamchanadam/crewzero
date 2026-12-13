// 內部生意方法卡（playbook.json；創辦人 2026-12-01 17:xx 定：知識庫作底座，不靠 AI 自律）。只放純函數，不讀寫檔。
// 揀卡只按資料：公司階段（收入格的假設有沒有付出成本以上的證據）＋下一個對外動作所屬里程碑連到的假設屬九格哪幾格；
// 不按原話關鍵字配卡（之前反審否決把部門表寫成程式）。請求入口沒有格：給卡目錄，由研究一步報用了哪幾張。
// 必看項目核對：研究清單每一項寫 check（「卡 id.項 key」），每張所用的卡每個必看項目都要有一項；不適用寫 notApplicable 並附 why。
// playbook.json 只放方法內容（用途及來源一句），不放變更經過（在決定檔及提交紀錄）。內容規矩：不寫行業字眼及數字（brief-check-test 核對）；
// 外殼核對必看項目及 methodLinks 編號。
import { testKeys, pitfallKeys } from './method-plan.mjs';
export const STAGE_NAMES = { validate: '驗證需求', launch: '準備正式營運', grow: '量度及成長' };
const PAID_OR_MORE = ['paid', 'stuck'];
const evKey = g => String(g || 'guess');

// 收入格（revenue）有未撤銷的假設而證據去到付出成本以上：準備營運；否則仍在驗證需求
export function stageOf(state) {
  const as = (((state || {}).company || {}).assumptions || []).filter(a => a && a.status !== 'dropped');
  return as.some(a => a.cell === 'revenue' && PAID_OR_MORE.includes(evKey(a.grade))) ? 'launch' : 'validate';
}
const DEFAULT_CARDS = { validate: ['pay', 'unit'], launch: ['metric', 'channel'], grow: ['metric', 'funnel'] };

// 作戰簡報入口：下一個對外動作 → 里程碑 → 連到該里程碑的假設 → 九格 → 卡（同階段，最多 4 張；按配中的格數排）
const SUB_CELL = { problem: 'customer', alternatives: 'customer' };   // canvas-lib.js 的子格歸回所屬一格
export function cardsFor(playbook, state, { max = 4 } = {}) {
  const cards = (playbook && playbook.cards) || [], stage = stageOf(state);
  const nea = (((state || {}).company || {}).nextExternalAction) || {};
  const cells = new Set((((state || {}).company || {}).assumptions || []).filter(a => a && a.status !== 'dropped' && nea.milestoneId && Array.isArray(a.milestoneIds) && a.milestoneIds.includes(nea.milestoneId)).map(a => SUB_CELL[a.cell] || a.cell).filter(Boolean));
  let picked = cards.filter(c => c.stages.includes(stage) && c.cells.some(x => cells.has(x)))
    .map(c => ({ c, hit: c.cells.filter(x => cells.has(x)).length })).sort((a, b) => b.hit - a.hit).map(x => x.c);
  if (!picked.length) picked = cards.filter(c => (DEFAULT_CARDS[stage] || []).includes(c.id));
  return { stage, cells: [...cells], cards: picked.slice(0, max) };
}

// 卡寫成給 Zero 讀的文字。方法底座及卡內做法、做得好、一人簡化只作提醒，外殼不核對；只核對必看項目（coverageProblems）
const REMIND = '卡及方法底座是做這類決定的方法提醒，不是這間公司或市場的事實：引用時寫「（方法卡）」，不可當作研究結果或數據出處。';
export function baseText(playbook) {
  const base = (playbook && playbook.base) || [];
  if (!base.length) return '';
  return ['## 方法底座（每件工作都適用，只作提醒）', '', ...base.flatMap(b => [`### ${b.title}`, ...b.points.map(x => '- ' + x), ''])].join('\n');
}
export function cardText(c, { showStages = false } = {}) {
  const st = showStages ? `；階段：${c.stages.map(s => STAGE_NAMES[s] || s).join('、')}` : '';
  const lines = [`## ${c.title}（卡代號 ${c.id}；方法：${c.method}${st}）`, '', `要定的決定：${c.decision}`, '', '必看項目（外殼核對）：'];
  for (const m of c.mustCheck) lines.push(`- \`${c.id}.${m.key}\`：${m.item}`);
  if ((c.steps || []).length) lines.push('', '做法（提醒）：', ...c.steps.map((x, k) => `${k + 1}. ${x}`));
  if ((c.good || []).length) lines.push('', '做得好的樣子：' + c.good.join('；'));
  if (c.simple) lines.push('', '一人公司簡化：' + c.simple);
  if (c.firstMove) lines.push('', '第一個動作：' + c.firstMove);
  if (c.standardHint) lines.push('', '標準要包括：' + c.standardHint);
  if (c.after) lines.push('', '結果出來後要做甚麼（接觸類測試按人數、期間及標準判斷；計算類照測試條件）：' + ['達標：' + c.after.pass, '不達標：' + c.after.fail, '看不清：' + c.after.unclear].join('；'));
  // 測試及常見錯使用固定編號。
  if ((c.tests || []).length) lines.push('', '常見的最低成本測試：' + testKeys(c).map(t => '`' + t.key + '` ' + t.text + (t.judge ? '（計算類：不填人數及期間，判斷照卡上條件）' : '')).join('；'));
  if ((c.pitfalls || []).length) lines.push('', '常見錯：' + pitfallKeys(c).map(t => '`' + t.key + '` ' + t.text).join('；'));
  lines.push('');
  return lines.join('\n');
}
export function renderCards(playbook, cards, stage) {
  return ['# 生意方法卡（這件工作要用的卡）', '', `公司現時階段（按紀錄判斷）：${STAGE_NAMES[stage] || stage}。`, '',
    '研究清單（out/research.json 的 items）要逐項對上下面每張卡的每個必看項目：該項寫 `"check": "卡代號.項目代號"`；真的不適用，寫 `"kind": "notApplicable"` 並在 `why` 寫一句理由。外殼只核對必看項目。卡只是提醒做這類決定必看甚麼，不是答案範本：這件工作要回答的事放第一位。' + REMIND, '',
    ...cards.map(c => cardText(c)), baseText(playbook)].join('\n');
}
// suggested：作戰簡報入口按下一個對外動作所屬里程碑配到的卡（只作建議先看；2026-12-02 通用性修正：階段及里程碑可能已不合這件工作，改由研究一步按工作揀）
export function catalogText(playbook, stage, suggested = []) {
  const cards = (playbook && playbook.cards) || [];
  const sug = (suggested || []).map(c => c && c.id).filter(Boolean);
  return ['# 生意方法卡目錄', '', `公司現時階段（按紀錄判斷，只作參考）：${STAGE_NAMES[stage] || stage}。`, '',
    ...(sug.length ? [`按下一個對外動作所屬里程碑，建議先看：${sug.map(id => '`' + id + '`').join('、')}。這只是建議：這件工作要辦妥一件事（不用證明假設）的，用 \`execute\`（辦妥一件事），再按需要加一兩張；建議的卡不合這件工作或這門生意的，不要用。`, ''] : []),
    '先按創辦人的要求揀最相關的一至三張卡，在 out/research.json 寫 `"cards": ["卡代號", …]`；之後研究清單逐項對上所揀的卡的每個必看項目（寫法同上：`check` 或 `notApplicable` 加 `why`）。外殼會按你揀的卡核對。要求對不上任何一張卡，寫 `"cards": []` 及 `"noCardWhy": "一句理由"`，照要求本身去研究，不要為了套卡而偏離要求。' + REMIND, '',
    ...cards.map(c => cardText(c, { showStages: true })), baseText(playbook)].join('\n');
}
// 方法卡連公司資料（創辦人 2026-12-01 17:53：方法知識要與公司概覽、生意模式圖等互相參照）。
// 只放編號（假設、里程碑），事實本身留在帳本的 assumptions、milestones、checkup；外殼用編號核對研究清單有沒有連上。
export function linkCards(cards, state) {
  const co = (state || {}).company || {}, nea = co.nextExternalAction || {};
  const as = (co.assumptions || []).filter(a => a && a.id && a.status !== 'dropped');
  return (cards || []).map(c => {
    const mine = as.filter(a => c.cells.includes(SUB_CELL[a.cell] || a.cell));
    const onPath = a => nea.milestoneId && Array.isArray(a.milestoneIds) && a.milestoneIds.includes(nea.milestoneId) ? 0 : 1;
    return { card: c.id, assumptions: mine.slice().sort((a, b) => onPath(a) - onPath(b)).map(a => a.id).slice(0, 8), milestone: nea.milestoneId || '' };
  });
}
// 研究清單連上公司紀錄：每張有可連紀錄的卡，最少一項（不計不適用）寫 links 連到該卡的編號；寫了的編號一律要在該卡的連結之內
export function linkProblems(items, links) {
  const list = Array.isArray(items) ? items.filter(Boolean) : [], out = [];
  for (const l of links || []) {
    const allowed = new Set([...(l.assumptions || []), ...(l.milestone ? [l.milestone] : [])]);
    const mine = list.filter(i => String(i.check || '').split('.')[0] === l.card && i.kind !== 'notApplicable');
    for (const i of mine) for (const id of (Array.isArray(i.links) ? i.links : [])) if (!allowed.has(String(id))) out.push({ item: String(i.what || i.check), check: i.check, reason: 'badLink', id: String(id) });
    if (allowed.size && mine.length && !mine.some(i => Array.isArray(i.links) && i.links.some(id => allowed.has(String(id))))) out.push({ item: `卡 ${l.card}`, check: l.card, reason: 'noLink' });
  }
  return out;
}
// 研究一步報的卡（請求入口）：只收存在的代號，最多 3 張
export function chosenCards(playbook, ids) {
  const by = Object.fromEntries(((playbook && playbook.cards) || []).map(c => [c.id, c]));
  return [...new Set(Array.isArray(ids) ? ids.map(String) : [])].filter(id => by[id]).slice(0, 3).map(id => by[id]);
}
// 必看項目核對：回問題清單（空即齊）
// noCardWhy：請求對不上任何卡時，研究一步寫一句理由即照收，不逼它硬套卡（創辦人 2026-12-01 擔心太硬、答非所問）
export function coverageProblems(items, cards, { noCardWhy = '' } = {}) {
  const list = Array.isArray(items) ? items.filter(Boolean) : [], out = [];
  if (!cards.length) return String(noCardWhy || '').trim() ? [] : [{ item: '', reason: 'noCards' }];
  for (const c of cards) for (const m of c.mustCheck) {
    const key = `${c.id}.${m.key}`, hit = list.filter(i => String(i.check || '').trim() === key);
    if (!hit.length) out.push({ item: `${c.title}：${m.item}`, check: key, reason: 'missingCheck' });
    else if (hit.every(i => i.kind === 'notApplicable' && !String(i.why || '').trim())) out.push({ item: `${c.title}：${m.item}`, check: key, reason: 'noWhy' });
  }
  return out;
}
