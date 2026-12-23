import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { FORM_TYPES } = require('./schema.js');

export function zeroFormType(ev) {
  const value = ev?.formType;
  return typeof value === 'string' && FORM_TYPES.some(type => type.pick && type.formType === value) ? value : '';
}

// 創辦人改類型可揀的類型：可揀而未收起（schema.js FORM_TYPES hidden）
export function founderPickable(formType) {
  return typeof formType === 'string' && FORM_TYPES.some(type => type.pick && !type.hidden && type.formType === formType);
}

export function routeOf(formType) {
  const via = FORM_TYPES.find(type => type.formType === formType)?.via;
  return ['event', 'doc', 'adhoc', 'order'].includes(via) ? via : 'event';
}

export function legacyFormType(input) {
  if (input?.kind === 'interview') return 'interview';
  switch (input?.via) {
    case 'event': return input.minutes ? 'minutes' : 'happened';
    case 'doc': return 'doc';
    case 'adhoc': return 'ask';
    case 'order': return 'plan';
    case 'debrief': return 'debrief';
    default: return '';
  }
}

// J1 單元 13 補：每週訪問及會後紀錄的類型固定（不改道）：確認單不給「改」，伺服器及外殼照實拒絕
export function typeFixed(input) {
  return input?.kind === 'interview' || input?.via === 'debrief';
}
// J1 單元 13 補（顧問 20:3x）：創辦人改類型之後，改類型之前出的確認單的定案不再作數：已處理的輸入改類型時舊單寫入的已還原，新單由頭擬過。
// 補充重擬剔走已定案的行（run.mjs decidedRowKeys）、伺服器及外殼的改類型把關三處用同一判斷。
export function askedBeforeTypeChange(pack, input) {
  const at = Math.max(0, ...(input?.corrections || []).filter(c => c?.how === 'type' && c.by === 'founder').map(c => Date.parse(c.at) || 0));
  return at > 0 && (Date.parse(pack?.askedAt) || 0) < at;
}

export function reroutePlan(input, formType) {
  const via = input?.via;
  if (input?.formTypeBy !== 'zero' || typeFixed(input) || input?.status === 'processed' || input?.status === 'withdrawn') {
    return { reroute: false, via, formType: input?.formType || legacyFormType(input), formTypeBy: input?.formTypeBy || 'founder', correction: null };
  }
  formType = zeroFormType({ formType }) || 'happened';
  // 已收起的類型（請 Zero 做一件事）：不改道，留在原路照原路的類型記下，標 askHidden 供回饋卡交代
  if (FORM_TYPES.some(type => type.hidden && type.formType === formType) && routeOf(formType) !== via) {
    return { reroute: false, via, formType: legacyFormType(input) || 'happened', formTypeBy: 'zero', correction: null, askHidden: true };
  }
  const targetVia = routeOf(formType);
  if ((formType === 'ask' || formType === 'plan') && via !== targetVia) {
    return { reroute: true, via: targetVia, formType, formTypeBy: 'zero', correction: { how: 'type', by: 'zero', from: input.formType, to: formType } };
  }
  return { reroute: false, via, formType, formTypeBy: 'zero', correction: null };
}
