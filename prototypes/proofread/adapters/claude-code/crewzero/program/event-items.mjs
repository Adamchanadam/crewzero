import { createRequire } from 'node:module';
import { itemList, toItem } from './item-ops.mjs';
import { rowsFromItems, findSameThing, trialRow } from './sheet-build.mjs';
import { factKey } from './fact-ops.mjs';

const list = x => Array.isArray(x) ? x : [];
const { FORM_TYPES, isDay } = createRequire(import.meta.url)('./schema.js');
const allowed = Object.fromEntries(FORM_TYPES.map(form => [form.formType, form.returns || []]));
const kindsFor = form => Object.hasOwn(allowed, form) ? allowed[form] : [];
const newKinds = ['misc', 'happened', 'money', 'newTerm', 'newActor', 'followUp'];
const onlyNew = ['misc', 'happened', 'money', 'newTerm', 'newActor'];
const textOf = item => [item?.sourceQuote, item?.text, item?.action, item?.title, item?.name, item?.what, item?.quote, item?.role].find(x => typeof x === 'string' && x.trim()) || '';

export function zeroList(state, { today } = {}) {
  return itemList(state, { today, forZero: true }).map(item => {
    if (item.kind === 'actor') return { id: item.id, name: item.title, org: item.org || '', kind: item.actorKind || '', role: item.role || '' };
    const value = item.kind === 'todo' ? item.dueAt : item.kind === 'assumption' ? item.grade : item.kind === 'nextAction' ? item.title : item.kind === 'milestone' ? item.state : item.title;
    return { id: item.id, kind: item.kind, title: item.title, value: value ?? '', basisDate: item.basisDate, basisAssumed: item.basisAssumed,
      status: item.status, parent: item.parent, actors: [...item.actorIds], ...(item.kind === 'assumption' ? { byActor: item.evidence.map(x => ({ ...x })) } : {}) };
  });
}

export function zeroAsOf(items, { now }) {
  const basisDate = items.reduce((latest, item) => item?.basisAssumed !== true && typeof item?.basisDate === 'string' && isDay(item.basisDate) && item.basisDate > latest ? item.basisDate : latest, '');
  return { basisDate, generatedAt: now };
}

export function normalizeReturned(items, { state = {}, formType = 'happened' } = {}) {
  formType = formType || 'happened';
  const source = list(items), actors = list(state.company?.actors), out = [], misc = [], droppedLinks = [];
  const refs = new Set(source.map((it, i) => it?.kind === 'newActor' && (it.target === undefined || it.target === 'new') && kindsFor(formType).includes('newActor') ? `row:r${i + 1}` : '').filter(Boolean));
  const validActor = id => typeof id === 'string' && (refs.has(id) || actors.some(a => a && a.id === id && !a.mergedInto && a.status !== 'inactive'));
  source.forEach((it, index) => {
    const item = it && typeof it === 'object' && !Array.isArray(it) ? it : {};
    const reject = reason => misc.push({ text: textOf(item), reason, kind: item.kind || '', index });
    if (!kindsFor(formType).includes(item.kind)) return reject('noKind');
    const target = item.target;
    const isNew = target === undefined || target === 'new';
    if (isNew ? !newKinds.includes(item.kind) : typeof target !== 'string' || !target || onlyNew.includes(item.kind) ||
      (['followUp', 'taskDone'].includes(item.kind) ? !list(state.tasks).some(x => x?.id === target) :
        item.kind === 'assumption' ? !list(state.company?.assumptions).some(x => x?.id === target) :
          item.kind === 'milestone' ? !list(state.milestones).some(x => x?.id === target) :
            item.kind === 'nextAction' ? target !== 'next-action' :
              item.kind === 'actorUpdate' ? !actors.some(x => x?.id === target && !x.mergedInto && x.status !== 'inactive') : true)) return reject('unknownRef');
    if (item.kind === 'actorUpdate') {
      const keys = ['kind', 'target', 'role', 'actors', 'by', 'corrects', 'sourceQuote', 'why', 'asOf', 'current', 'currentQuote', 'dated', 'basisAssumedWhy'];
      const role = typeof item.role === 'string' ? item.role.trim() : '';
      const normalized = role.normalize('NFKC');
      const numbers = normalized.match(/\+?\d[\d\s().-]*\d/g) || [];
      const phone = numbers.some(n => n.replace(/\D/g, '').length >= 8 && !/^\d{4}\s*-\s*\d{4}$/.test(n));
      if (Object.keys(item).some(k => !keys.includes(k)) || !role || role.length > 40 || /@|(?:https?:\/\/|www\.)/i.test(normalized) || phone) return reject('badShape');
    }
    const next = { ...item, index, ...(item.kind === 'actorUpdate' ? { role: item.role.trim() } : {}) };
    if (target === 'new') { delete next.sameAsTask; delete next.id; }
    if (!isNew && item.kind === 'followUp') next.sameAsTask = target;
    if (!isNew && ['assumption', 'milestone'].includes(item.kind)) next.id = target;
    if (Array.isArray(item.actors)) next.actors = item.actors.filter(ref => { if (validActor(ref)) return true; droppedLinks.push({ index, ref }); return false; });
    out.push(next);
  });
  return { items: out, misc, droppedLinks };
}

export function newKindRows(items, state, { input, today, now, newestDate, startIndex = 0 } = {}) {
  const selected = list(items).filter(item => ['taskDone', 'happened', 'actorUpdate'].includes(item?.kind));
  const seen = new Set();
  return selected.map((item, index) => {
    const taskPool = { ...state, tasks: list(state.tasks).filter(t => t && !['done', 'cancelled'].includes(t.status)) };
    const actorIds = list(item.actors).length ? [...item.actors] : item.kind === 'taskDone' && list(input?.aboutActorIds).length === 1 ? [...list(input?.aboutActorIds)] : [];
    const match = item.kind === 'happened' ? findSameThing({ action: item.title || item.action || item.text, date: item.date || input?.eventDate, actorIds, parent: item.parent || input?.parent || 'ops' }, taskPool, { today }) : '';
    const kind = match ? 'taskDone' : item.kind;
    const target = match || item.target;
    const record = kind === 'taskDone' ? list(state.tasks).find(t => t?.id === target) : kind === 'actorUpdate' ? list(state.company?.actors).find(a => a?.id === target) : null;
    // J1 F2：「已做」一項的日子當作該行依據日期（rowsFromItems 經 checkAsOf：創辦人沒有選日期時，只在引句逐字寫明才用）
    const template = rowsFromItems([{ ...item, kind: 'misc', actors: actorIds, ...(item.kind === 'happened' && item.date && !item.asOf ? { asOf: item.date } : {}) }], state, { input, today, now, newestDate })[0];
    const row = { ...template.row, kind, op: 'timeline', target: 'new', targetTitle: '', field: '', from: null, to: { title: item.title || item.action || item.text || '' } };
    let conflict = false;
    if (kind !== 'happened') {
      const view = record && toItem(kind === 'taskDone' ? 'todo' : 'actor', record, state, today);
      Object.assign(row, { target, targetTitle: view?.title || '', field: kind === 'taskDone' ? 'status' : 'role', from: record?.[kind === 'taskDone' ? 'status' : 'role'] ?? null, to: kind === 'taskDone' ? 'done' : item.role });
      try {
        if (!record || record.status === 'cancelled' || record.mergedInto) throw new Error('unknownRef');
        const trial = trialRow(state, kind === 'actorUpdate' ? { ...row, kind: 'actor' } : row, { inputId: input.id, now, newestDate });
        row.op = trial.op;
        conflict = trial.result.result === 'needsFounder' && trial.result.why === 'sameDay';
      } catch (error) {
        Object.assign(row, { op: 'misc', kind: 'misc', target: 'new', targetTitle: '', field: '', from: null, to: { text: textOf(item), reason: error.message === 'unknownRef' ? 'unknownRef' : 'badShape' } });
      }
    }
    const key = row.kind === 'taskDone' ? 'task:' + row.target : row.kind === 'actorUpdate' ? 'actor:' + row.target + ':role' : '';
    if (key && seen.has(key)) return null;
    if (key) seen.add(key);
    return { ...template, ask: row.kind === 'misc' ? textOf(item) : row.targetTitle || row.to?.title || item.kind, ...(conflict ? { conflict: true } : {}),
      ...(match ? { sameThing: true } : {}), factKey: key, actorIds, row: match ? { ...row, candidate: match } : row };
  }).filter(Boolean).map((row, index) => ({ ...row, id: 'r' + (startIndex + index + 1), priority: startIndex + index + 1 }));
}

// happened、misc、money 由呼叫者自定去重鍵。
export function itemDedupeKey(item, state = {}) {
  if (['happened', 'misc', 'money'].includes(item?.kind)) return null;
  if (item?.kind === 'taskDone') return 'task:' + item.target;
  if (item?.kind === 'actorUpdate') return 'actor:' + item.target + ':role';
  if (item?.kind === 'assumption') return `assumption:${item.id || item.target || ''}:${item.actorId || list(item.actors)[0] || ''}`;
  return factKey(item, state);
}
