// 列出未答的過期跟進，並以原文核對可選的線索。
export function openFollowUpList(packs, answers, { limit = 10 } = {}) {
  return (packs || []).flatMap(pack => pack?.open === false ? [] : (pack?.questions || []).filter(q => q && !q.closed && q.overdueFollowUp && !answers?.[pack.id]?.answers?.[q.id]).map(q => ({ qid: q.id, packId: pack.id, action: q.overdueFollowUp.action, date: q.overdueFollowUp.date })))
    .sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, limit);
}

export function checkFollowUpClues(raw, { listed, sources, styleOk }) {
  const clues = [], dropped = [], seen = new Set();
  for (const [index, row] of (Array.isArray(raw) ? raw : []).entries()) {
    const reject = reason => dropped.push({ index, reason });
    if (!row || typeof row !== 'object' || !Array.isArray(listed) || !listed.some(x => x.qid === row.qid && x.packId === row.packId)) { reject('題目不在清單'); continue; }
    const key = JSON.stringify([row.packId, row.qid]);
    if (seen.has(key)) { reject('題目重複'); continue; }
    const quote = typeof row.quote === 'string' ? row.quote.trim() : '';
    if (quote && [...quote.replace(/[\s\p{P}]/gu, '')].length < 6) { reject('引句太短'); continue; }
    if (!quote || [...quote].length > 160 || !Array.isArray(sources) || !sources.some(source => typeof source === 'string' && source.includes(quote))) { reject('引句未能核對'); continue; }
    const text = typeof row.text === 'string' ? row.text.trim() : '';
    if (!text || [...text].length > 80 || !styleOk(text)) { reject('線索字句不合'); continue; }
    const suggest = row.suggest;
    if (!suggest || typeof suggest !== 'object' || Array.isArray(suggest) || !['done', 'move', 'drop'].includes(suggest.option) || (suggest.option === 'done' && !['agreed', 'pending', 'declined'].includes(suggest.result)) || (suggest.result !== undefined && !['agreed', 'pending', 'declined'].includes(suggest.result))) { reject('建議不合'); continue; }
    seen.add(key);
    clues.push({ qid: row.qid, packId: row.packId, quote, text, suggest: { option: suggest.option, ...(suggest.result !== undefined ? { result: suggest.result } : {}) } });
  }
  return { clues, dropped };
}
