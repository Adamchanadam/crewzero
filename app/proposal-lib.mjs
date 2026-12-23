// J2 W1（2026-11-30，需求 A08、A09「Zero 提議題的規則」）：Zero 提議修改公司資料——目標及期限、公司一句、下一個對外動作。
// 純函數：不讀寫檔。外殼（run.mjs）收題、出題、寫回都用這裏的定義；寫回經頁面同一個修改操作（setGoal、setOneLiner、setNext）。
import { unknownAnswer, currentCompanyView, quarterGoalOf, oneLinerOf, listOf } from './dash-lib.mjs';
import { NAMES } from './ask-lib.mjs';
export const PROPOSAL_TARGETS = ['goal', 'oneLiner', 'nextAction'];
const infoTarget = target => typeof target === 'string' && target.startsWith('info:') && target.length > 5;
// 嚴重缺陷 G4-16：要是曆上真有的日子（2 月 30 日之類不出題，否則創辦人採用後期限改不了）
const isDay = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '')); if (!m) return false; const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])); return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3]; };
const hasDate = v => v && typeof v === 'object' && String(v.date || '').trim() !== '';
const txt = (s, n) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n);

// 建議值一律整理成 { text, date }：goal 的 date 是期限、nextAction 的 date 是日期、oneLiner 沒有 date。Zero 沒有寫日期就沿用現行的日期。
export function normalizeProposalValue(target, value, now = null) {
  if (!PROPOSAL_TARGETS.includes(target) && !infoTarget(target)) return null;
  const v = value && typeof value === 'object' ? value : { text: value };
  const text = txt(v.text, target === 'oneLiner' ? 120 : 200);
  if (!text || (infoTarget(target) && (unknownAnswer(text) || NAMES.isPlaceholder(text)))) return null;
  const date = target === 'oneLiner' || infoTarget(target) ? '' : isDay(v.date) ? v.date : String((now && now.date) || '');
  return { text, date };
}
export const sameProposalValue = (a, b) => !!a && !!b && String(a.text || '') === String(b.text || '') && String(a.date || '') === String(b.date || '');
// 現行值：與公司概覽畫面同一推算（目標及期限按 quarterGoalOf；公司一句按 oneLinerOf；下一個對外動作按帳本，取消了即當作沒有）。
// 純函數，外殼（出題、答題）及伺服器（題目頁顯示時判作廢，待定清單 2026-12-13 第 3 項）共用；未確認公司概覽回 null。
export function proposalCurrentOf(page, c, s) {
  if (!page || !c || c.pageId !== page.page?.id) return null;
  const q = quarterGoalOf(page, c, s) || {}, na = (s?.company || {}).nextExternalAction;
  const info = currentCompanyView(page, c, s).infoList;
  const targets = Object.fromEntries(info.filter(it => {
    const original = listOf(page.detail?.missing).find(x => x?.edit?.id === it.id), e = original?.edit || {};
    return !/(?:品牌|brand).*(?:語氣|語調|聲線|風格|文風|口吻|調性|tone|voice)|(?:語氣|語調|聲線|風格|文風|口吻|調性|tone|voice).*(?:品牌|brand)/i.test([e.plan, e.label, original?.title].join(' '));
  }).map(it => ['info:' + it.id, { text: it.value, date: '', title: it.title, pageId: page.page.id, at: it.source.at }]));
  return {
    goal: { text: String(q.text || ''), date: String(q.endsOn || '') },
    oneLiner: { text: String(oneLinerOf(page, s) || ''), date: '' },
    nextAction: na && typeof na === 'object' && !na.cancelledAt ? { text: String(na.text || ''), date: String(na.date || ''), milestoneId: String(na.milestoneId || '') } : { text: '', date: '' },
    ...targets
  };
}
// 提議出題後，現行值已有較新修改（或指明的項目已不存在）即作廢；答題時及題目頁顯示時共用同一判斷（需求「Zero 提議題的規則」第 5 條）。
// 題目頁顯示用：題包內未答的提議題，現行值已變即加 voided（不寫檔）；current 為 null（讀不到現行值）一律不判。
export function markVoidedQuestions(pack, list, current, answers = {}) {
  if (!current || !pack || !Array.isArray(pack.questions) || !Array.isArray(list)) return pack;
  const answered = id => !!answers && Object.prototype.hasOwnProperty.call(answers, id) && answers[id] != null; // 已交答案而外殼未處理：交回答題流程判，不在頁面換走答案
  if (!pack.questions.some(q => q && q.proposal && q.proposal.id)) return pack;
  return { ...pack, questions: pack.questions.map(q => { const rec = q && q.proposal && list.find(x => x && x.id === q.proposal.id); return rec && rec.state === 'open' && !answered(q.id) && proposalVoided(rec, current[rec.target]) ? { ...q, voided: true } : q; }) };
}
export function proposalVoided(rec, now) {
  return !now || !sameProposalValue(now, rec && rec.now) || (String(rec && rec.target || '').startsWith('info:') && (now.pageId !== rec.now.pageId || now.at !== rec.now.at));
}
// 日期寫全年月日（提議常跨年，例如期限由今年 12 月改到明年 1 月）
const fullDay = d => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d || '')); return m ? `${+m[1]} 年 ${+m[2]} 月 ${+m[3]} 日` : String(d || ''); };
export const proposalShown = v => v && v.text ? (v.date ? `${v.text}（${fullDay(v.date)}）` : v.text) : '（未填）';
// 題目及判斷句：內容不變只改日期時，只講日期由甲改為乙，現時記錄只出一次全文（一眼看得出改了甚麼）
export function proposalWording(p, { t, ui }) {
  const field = p.title || ui['prField_' + p.target] || p.target, source = p.source || ui.prNoSource;
  if (p.now.text && p.now.text === p.value.text && p.now.date !== p.value.date) return { field, ask: t('prAskDate', { field, from: fullDay(p.now.date) || ui.prNoDate, to: fullDay(p.value.date) }), judge: t('prJudgeDate', { now: proposalShown(p.now), source }) };
  return { field, ask: t('prAsk', { field, value: proposalShown(p.value) }), judge: t('prJudge', { now: proposalShown(p.now), value: proposalShown(p.value), source }) };
}

// 由 out/ask.json 抽出提議題（帶 propose 的題）：回 { proposals, rest }；rest 是去掉提議題後的問題包，沒有其他題時為 null
export function extractProposals(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.questions)) return { proposals: [], rest: raw };
  const proposals = [], keep = [];
  for (const q of raw.questions) {
    if (q && typeof q === 'object' && q.propose && typeof q.propose === 'object') proposals.push({ target: String(q.propose.target || ''), value: q.propose.value, source: txt(q.propose.source, 160), why: txt(q.why, 200) });
    else keep.push(q);
  }
  if (!proposals.length) return { proposals, rest: raw };
  return { proposals, rest: keep.length ? { ...raw, questions: keep } : null };
}

// 核對：目標要在封閉清單、同一目標只收一題、建議值要與現行值不同（封閉清單三項，所以最多三題，合 ask-lib 每包即時生效題的上限）
// current：{ goal, oneLiner, nextAction }，每項 { text, date }；history：以往的提議紀錄（ledger/proposals.json）。回 { kept: [{ target, now, value, source, why }], dropped: [{ target, reason }] }
// 同一建議創辦人已答「不採用」，或寫入後自己改掉（現行值已不同）：不再提議（需求「Zero 提議題的規則」第 7 條）
const decidedBefore = (history, target, value) => (history || []).some(h => h && h.target === target && ['declined', 'written', 'queued', 'own'].includes(h.state) && sameProposalValue(h.value, value));
export function checkProposals(proposals, current = {}, history = []) {
  const kept = [], dropped = [], seen = new Set();
  for (const p of proposals || []) {
    const target = String(p && p.target || '');
    if (!PROPOSAL_TARGETS.includes(target) && !(infoTarget(target) && Object.hasOwn(current, target))) { dropped.push({ target, reason: 'unknownTarget' }); continue; }
    if (seen.has(target)) { dropped.push({ target, reason: 'duplicate' }); continue; }
    const now = { ...(current[target] || {}), text: String((current[target] || {}).text || ''), date: String((current[target] || {}).date || '') };
    // Zero 寫了日期而不是曆上真有的日子：整題不出（不靜靜改用現行日期，免得題面與 Zero 的建議不符）
    if (target !== 'oneLiner' && !infoTarget(target) && hasDate(p.value) && !isDay(p.value.date)) { dropped.push({ target, reason: 'invalidDate' }); continue; }
    const value = normalizeProposalValue(target, p.value, now);
    if (!value) { dropped.push({ target, reason: 'invalidValue' }); continue; }
    if (sameProposalValue(value, now)) { dropped.push({ target, reason: 'same' }); continue; }
    if (decidedBefore(history, target, value)) { dropped.push({ target, reason: 'decidedBefore' }); continue; }
    if (kept.length >= 3) { dropped.push({ target, reason: 'limit' }); continue; }
    seen.add(target); kept.push({ target, now, value, title: now.title || '', source: String(p.source || ''), why: String(p.why || '') });
  }
  return { kept, dropped };
}

// 組題包：每項一題，題面並列「現時記錄／Zero 建議／出處」；內容題可自己改，單改日期題維持兩個選項。
// items：checkProposals 的 kept 各加 id；t、ui：names.js
export function proposalPack(items, { t, ui, fromRun = null }) {
  return {
    format: 'startup-os.ask/0.1', title: ui.prTitle, context: ui.prContext, afterConfirm: ui.prNote, todoType: 'decision', fromRun,
    questions: items.map((p, i) => {
      const { field, ask, judge } = proposalWording(p, { t, ui });
      const dateOnly = p.now.text && p.now.text === p.value.text && p.now.date !== p.value.date;
      return { id: 'proposal-' + (i + 1), priority: i + 1, about: field, ask, judge,
        kind: 'choice', effect: 'now', allowCustom: false, proposal: { id: p.id }, options: [{ text: ui.prAdopt, rec: true }, { text: ui.prReject }, ...(!dateOnly ? [{ text: ui.prOwn, input: true }] : [])], ...(!dateOnly ? { inputHint: ui.prOwnHint } : {}), value: ui.prAdopt, why: p.why || ui.prNoWhy };
    })
  };
}

// 寫回：頁面同一個修改操作。current：該目標的現行值（nextAction 帶 milestoneId）
export function proposalOp(target, value, current = {}) {
  if (infoTarget(target)) return { op: 'setInfo', target: target.slice(5), value: { text: value.text } };
  if (target === 'goal') return { op: 'setGoal', value: { text: value.text, endsOn: value.date || '' } };
  if (target === 'oneLiner') return { op: 'setOneLiner', value: { text: value.text } };
  // 乙1 單元 6：帶站，接納時寫回提議所講的那一站（期間揀了別站亦然）
  if (target === 'nextAction') return { op: 'setNext', value: { text: value.text, milestoneId: String(current.milestoneId || ''), station: String(current.milestoneId || ''), ...(value.date ? { date: value.date } : {}) } };
  return null;
}
