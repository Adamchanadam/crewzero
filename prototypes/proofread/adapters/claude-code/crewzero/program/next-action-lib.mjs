// 換新動作只清除屬於舊動作的旁欄；編號、建立時間及歷史沿用。
export const NEXT_ACTION_ALWAYS_CLEAR = ['pendingUpdate', 'basisFrom'];
export const NEXT_ACTION_CLEAR = ['milestoneId', 'date', 'cancelledAt', 'pendingUpdate', 'basisFrom', 'minutesSource', 'fromInput', 'actorIds', 'prospectId', 'counterpartId', 'counterpartIds', 'doneCounterpartIds', 'waitFor', 'updatedAt'];

export function replaceNextAction(target, next, { at, basisDate, basisAssumed, source, by = 'founder', recordUnchanged = false } = {}) {
  const history = [...(target.history || [])];
  const initialLength = history.length;
  const write = (field, to) => {
    const from = target[field];
    if (JSON.stringify(from) === JSON.stringify(to) && !(to === undefined && Object.hasOwn(target, field))) return;
    history.push({ at, by, how: 'update', field, from: from === undefined ? null : from, to: to === undefined ? null : to, basisDate, basisAssumed, source, ...(field === 'text' && from ? { outcome: 'superseded' } : {}) });
    if (to === undefined) delete target[field]; else target[field] = to;
  };
  const clear = Object.hasOwn(next, 'text') && target.text !== next.text
    ? new Set([...NEXT_ACTION_CLEAR, ...NEXT_ACTION_ALWAYS_CLEAR]) : NEXT_ACTION_ALWAYS_CLEAR;
  for (const field of clear) if (Object.hasOwn(target, field) && !Object.hasOwn(next, field)) write(field, undefined);
  for (const [field, to] of Object.entries(next)) write(field, to);
  if (recordUnchanged && history.length === initialLength) {
    const field = Object.keys(next).at(-1), value = target[field];
    history.push({ at, by, how: 'update', field, from: value === undefined ? null : value, to: value === undefined ? null : value, basisDate, basisAssumed, source });
  }
  target.history = history;
  target.basisDate = basisDate;
  target.basisAssumed = basisAssumed;
  return target;
}
