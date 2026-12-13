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

// J1 單元 7（規則 R2；SYN-G1-6、SYN-S-5）：下一個對外動作的唯一寫入函數，交回新的紀錄，呼叫者原樣放回帳本。
// 看板操作、公司概覽同步、每週訪問、更正訪問答案及撤回里程碑一律經此；確認單經帳本通用寫入（item-ops.mjs applyChange，同一清欄規則）。
// mode：'fields' 逐欄寫入並記歷史，不清其他欄、不改依據日期（看板改期、取消、取回、待更新旗）；
//       'replace' 換新動作，照 replaceNextAction 清走屬於舊動作的旁欄並記依據日期（看板換新動作、公司概覽同步）；
//       'rebuild' 已經 applyChange 記下歷史後，照每週訪問的寫法重建紀錄，沿用原有歷史。
// founderOp：創辦人在看板親手改，記下 founderUpdatedAt，供較舊的事件、訪問答案及公司概覽同步按時間比較。
// plainCreate：帳本未有下一個對外動作時直接建立、不記歷史（公司概覽第一次同步的原有寫法）。
export function writeNextAction(current, fields, { mode = 'fields', at, by = 'founder', source, basisDate, basisAssumed, recordUnchanged = false, outcomeField = '', founderOp = false, plainCreate = false } = {}) {
  const base = current && typeof current === 'object' && !Array.isArray(current) ? current : {};
  let next;
  if (mode === 'rebuild') next = { ...fields, ...(base.history ? { history: base.history } : {}) };
  else if (mode === 'replace') next = plainCreate && !Object.keys(base).length ? { ...fields, basisDate, basisAssumed } : replaceNextAction({ ...base }, fields, { at, basisDate, basisAssumed, source, by, recordUnchanged });
  else {
    next = { ...base };
    // 同一操作重送不重複寫（看板操作以操作編號為來源）
    if (source?.id && (base.history || []).some(h => h.source?.kind === source.kind && h.source.id === source.id)) return next;
    const history = [...(base.history || [])];
    for (const [field, to] of Object.entries(fields)) {
      const from = next[field];
      if (JSON.stringify(from) === JSON.stringify(to)) continue;
      history.push({ at, by, how: 'update', field, from: from === undefined ? null : from, to: to === undefined ? null : to, basisDate, basisAssumed, source, ...(field === outcomeField && from ? { outcome: 'superseded' } : {}) });
      if (to === undefined) delete next[field]; else next[field] = to;
    }
    if (recordUnchanged && history.length === (base.history || []).length) {
      const field = Object.keys(fields).at(-1), value = next[field];
      history.push({ at, by, how: 'update', field, from: value === undefined ? null : value, to: value === undefined ? null : value, basisDate, basisAssumed, source });
    }
    next.history = history;
  }
  if (founderOp) next.founderUpdatedAt = at;
  return next;
}
