import { createRequire } from 'node:module';
import { voicesFor } from './evidence-ops.mjs';
import { itemList } from './item-ops.mjs';
import { needsDateRow, sheetDateGate } from './sheet-date.mjs';

const SCHEMA = createRequire(import.meta.url)('./schema.js');
const list = value => Array.isArray(value) ? value : [];

export function sheetView(pack, answerStore, state, ctx, { today, opsName, packTitles } = {}) {
  const s = state || {}, company = s.company || {}, items = itemList(s, { today });
  const actors = list(company.actors), milestones = list(s.milestones), terms = list(company.terms);
  const refs = { actors: {}, milestones: {}, items: {}, sheets: {}, terms: {} };
  const choices = {
    actors: actors.filter(a => a && !a.mergedInto && a.status !== 'inactive').map(a => ({ id: a.id, name: a.name || '', org: a.org || '', kind: a.kind || '' })),
    milestones: [{ id: 'ops', name: opsName }, ...milestones.filter(m => m && !m.archivedAt && m.pathStatus !== 'retired').map(m => ({ id: m.id, name: m.short || m.title || '' }))],
    terms: terms.filter(term => term && term.id && term.name).map(term => ({ id: term.id, name: term.name, kind: term.kind })),
    items: items.filter(item => {
      if (!['todo', 'assumption', 'milestone'].includes(item.kind) || item.status === 'cancelled') return false;
      const task = item.kind === 'todo' ? list(s.tasks).find(t => t && t.id === item.id) : null;
      if (!task || task.status !== 'done') return true;
      const activity = String(task?.updatedAt || task?.doneAt || list(task?.history).at(-1)?.at || '').slice(0, 10);
      return SCHEMA.isDay(activity) && SCHEMA.isDay(today) && activity >= SCHEMA.addDays(today, -14) && activity <= today;
    }).map(item => ({ id: item.id, kind: item.kind, title: item.title, ...(item.dueAt ? { dueAt: item.dueAt } : {}) }))
  };
  const addRef = id => {
    if (typeof id !== 'string' || !id || id === 'new' || id.startsWith('row:')) return;
    const actor = actors.find(a => a && a.id === id);
    if (actor) refs.actors[id] = { name: actor.name || '', org: actor.org || '', kind: actor.kind || '' };
    if (id === 'ops') refs.milestones[id] = { name: opsName };
    const milestone = milestones.find(m => m && m.id === id);
    if (milestone) refs.milestones[id] = { name: milestone.short || milestone.title || '' };
    const item = items.find(i => i.id === id && ['todo', 'assumption', 'milestone', 'nextAction'].includes(i.kind));
    if (item) {
      const assumption = item.kind === 'assumption' && list(company.assumptions).find(a => a?.id === id);
      refs.items[id] = { kind: item.kind, title: item.title, ...(assumption ? { voices: voicesFor(assumption, s) } : {}) };
    }
    if (Object.hasOwn(packTitles || {}, id)) refs.sheets[id] = { title: packTitles[id] };
  };
  const addTermRef = id => {
    if (typeof id !== 'string' || !id || id === 'new' || id.startsWith('row:')) return;
    const term = terms.find(t => t && t.id === id);
    if (term) refs.terms[id] = { name: term.name || '', kind: term.kind || '' };
  };
  list(pack?.sheet?.actorIds).forEach(addRef); addRef(pack?.sheet?.parent);
  const mustDecide = {}, needsDate = {};
  for (const q of list(pack?.questions)) {
    if (!q) continue;
    const row = q.row || {};
    [...list(q.actorIds), ...list(row.actorIds), q.parent, row.parent].forEach(addRef);
    if (row.kind === 'newTerm') {
      const answer = answerStore?.answers?.[q.id];
      [row.candidate, row.similarTo, ...(answer?.choice === 'retarget' ? [answer.target] : [])].forEach(addTermRef);
    } else {
      [q.target, row.target, q.candidate, row.candidate].forEach(addRef);
    }
    if (pack.type === 'changeList') {
      mustDecide[q.id] = !!(!q.closed && ['update', 'add', 'close'].includes(row.op) && SCHEMA.isKey(pack, q, ctx));
      needsDate[q.id] = needsDateRow(q);
    }
  }
  return { mustDecide, needsDate, dateGate: sheetDateGate(pack, answerStore?.sheet), refs, choices };
}
