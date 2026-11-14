import SCHEMA from './schema.js';

export function needsDateRow(q) {
  return !!(q && (!q.closed || q.reopened) && q.row?.basisAssumed === true && q.row.dateFrom !== 'item' && ['update', 'close'].includes(q.row.op));
}

export function sheetDateGate(pack, sheetAnswer) {
  return pack?.type === 'changeList' && Array.isArray(pack.questions) && pack.questions.some(needsDateRow) && !(SCHEMA.isDay(sheetAnswer?.basisDate) || sheetAnswer?.basisAssumed === true);
}
