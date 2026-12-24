// 紅藍對打尺度檔（唯一組裝處；紅藍對打根修改動二，計劃 evidence/生意大腦-紅藍對打-20261220/計劃-根本修改-Neon-第三稿.md）。
// 藍方、紅方、裁判、轉強四個回合讀同一份 yardstick.md：已選商業模式卡（model-cards.md，經 loadModelCards）＋目標尺度及收入的判斷（同檔第 1 節）
// ＋方法卡（playbook.json；揀卡只用 playbook-lib 的 cardsFor，不另寫揀卡規則）＋方法底座首三條。
// 不印卡號（C01、S01、方法卡代號）及方法論書名（只取各卡內容欄，不取 method、note）。純函數，不讀寫檔。
import { cardsFor } from './playbook-lib.mjs';

const FACE_NAME = { charge: '收錢方法', form: '供應形態', scale: '擴大方法' };
const BASE_MAX = 3;   // 方法底座：三類風險先後、寫好一條假設、證據強弱
const list = (title, xs) => (xs || []).filter(Boolean).length ? [`${title}：`, ...xs.filter(Boolean).map(x => '- ' + x)] : [];

// methods：方法卡及方法底座只交紅方及裁判（計劃改動二：縮短藍方上下文）；藍方、反駁、轉強傳 false
// title、intro：可換的標題及開頭幾句（需求 P11 第④點，商機掃描用）；不給即紅藍對打原有的兩句，輸出一字不變
const DEBATE_TITLE = '# 紅藍對打的參考（三方共用；只作參考，不是限制）';
const DEBATE_INTRO = ['藍方可對準已選模式的關鍵指標及目標尺度論證；紅方可用模式陷阱、不適合信號及方法卡的常見錯出擊，亦可質疑揀這個模式本身是否合適；裁判分致命、可以接受、錦上添花時可參考，以這間公司的實況為準（需求 P11）。',
  '卡是方法提醒，不是這間公司或市場的事實：引用時寫「（方法卡）」或「（模式卡）」，不可當作研究結果或數據出處。'];
export function yardstickText({ lib, model, playbook, state, goalLabel = '', methods = true, title = DEBATE_TITLE, intro = DEBATE_INTRO } = {}) {
  const byId = (lib && lib.byId) || {}, faces = (model && model.faces) || {}, rules = (lib && lib.rules) || [];
  const out = [title, '', ...intro, ''];
  const picked = [];
  for (const face of ['charge', 'form', 'scale']) for (const p of Array.isArray(faces[face]) ? faces[face] : []) {
    const c = byId[p && p.card]; if (c && !picked.includes(c)) picked.push(c);
  }
  if (picked.length) {
    out.push('## 已選商業模式', '');
    for (const c of picked) {
      out.push(`### ${c.name}（${FACE_NAME[c.face] || '模式'}）`);
      if (c.logic) out.push('原理：' + c.logic);
      if (c.desc) out.push('說明：' + c.desc);
      if (c.when) out.push('何時考慮：' + c.when);
      out.push(...list('適合信號', c.fit), ...list('不適合信號', c.unfit), ...list('關鍵指標', c.metrics), ...list('常見陷阱', c.traps));
      if (c.firstTest) out.push('第一個驗證：' + c.firstTest);
      out.push('');
    }
  }
  const goal = rules.find(r => goalLabel && r.name === goalLabel), income = rules.find(r => r.name === '收入的判斷');
  if (goal || income) out.push('## 目標尺度', '', ...(goal ? [`- ${goal.name}：${goal.text}`] : []), ...(income ? [`- ${income.name}：${income.text}`] : []), '');
  if (!methods) return out.join('\n');
  const pick = cardsFor(playbook, state, { max: 4 });
  if (pick.cards.length) {
    out.push('## 方法卡（紅方及裁判用）', '');
    for (const c of pick.cards) {
      out.push(`### ${c.title}`, '要定的決定：' + c.decision, ...list('必看項目', (c.mustCheck || []).map(m => m && m.item)), ...list('常見錯', (c.pitfalls || []).map(t => t && typeof t === 'object' ? t.text : t)));
      if (c.firstMove) out.push('第一個動作：' + c.firstMove);
      if (c.standardHint) out.push('標準要包括：' + c.standardHint);
      out.push('');
    }
  }
  const base = ((playbook && playbook.base) || []).slice(0, BASE_MAX);
  if (base.length) out.push('## 方法底座', '', ...base.flatMap(b => [`### ${b.title}`, ...(b.points || []).map(x => '- ' + x), '']));
  return out.join('\n');
}
