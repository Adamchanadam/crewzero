import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { FORM_TYPES } = require('./schema.js');

export function zeroFormType(ev) {
  const value = ev?.formType;
  return typeof value === 'string' && FORM_TYPES.some(type => type.pick && type.formType === value) ? value : '';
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

export function reroutePlan(input, formType) {
  const via = input?.via;
  if (input?.formTypeBy !== 'zero' || input?.kind === 'interview' || input?.via === 'debrief' || input?.status === 'processed' || input?.status === 'withdrawn') {
    return { reroute: false, via, formType: input?.formType || legacyFormType(input), formTypeBy: input?.formTypeBy || 'founder', correction: null };
  }
  formType = zeroFormType({ formType }) || 'happened';
  const targetVia = routeOf(formType);
  if ((formType === 'ask' || formType === 'plan') && via !== targetVia) {
    return { reroute: true, via: targetVia, formType, formTypeBy: 'zero', correction: { how: 'type', by: 'zero', from: input.formType, to: formType } };
  }
  return { reroute: false, via, formType, formTypeBy: 'zero', correction: null };
}
