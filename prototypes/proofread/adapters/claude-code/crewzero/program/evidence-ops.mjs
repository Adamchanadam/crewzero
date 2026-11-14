// The order follows names.js EV_KEYS.
const RANK = Object.freeze({ guess: 0, said: 1, did: 2, paid: 3, stuck: 4 });
const rank = grade => Object.hasOwn(RANK, grade) ? RANK[grade] : -1;
const historyOf = assumption => Array.isArray(assumption?.history) ? assumption.history : [];

function actorLookup(state) {
  const actors = Array.isArray(state?.company?.actors) ? state.company.actors : [];
  return new Map(actors.filter(actor => actor && typeof actor === 'object').map(actor => [actor.id, actor]));
}

function resolveActor(actorId, actors) {
  if (!actorId) return { id: '', name: '' };
  const visited = new Set();
  let id = actorId;
  while (!visited.has(id)) {
    visited.add(id);
    const actor = actors.get(id);
    if (!actor) return { id: actorId, name: '' };
    if (!actor.mergedInto) return { id, name: actor.name || '' };
    id = actor.mergedInto;
  }
  return { id: actorId, name: '' };
}

const gradeEntry = entry => entry && (entry.field === 'grade' || entry.field == null && entry.grade != null);
const entryGrade = entry => Object.hasOwn(entry, 'to') ? entry.to : entry.grade;
const hasGrade = grade => grade != null && grade !== '';

export function emptyActorVoice(assumption, state) {
  const history = historyOf(assumption), actors = actorLookup(state), named = new Map();
  let empty;
  for (const entry of history) {
    if (!gradeEntry(entry) || entry.stale || entry.against) continue;
    const id = resolveActor(entry.actorId || '', actors).id;
    if (id) named.set(id, entryGrade(entry));
    else empty = entry;
  }
  if (empty) return { ...empty, grade: entryGrade(empty) };
  const current = assumption?.grade;
  const first = history.find(entry => entry?.field === 'grade');
  const oldGrade = first && (Object.hasOwn(first, 'recordFrom') ? first.recordFrom : !first.actorId ? first.from : undefined);
  const grade = hasGrade(current) && ![...named.values()].some(value => value === current) ? current : oldGrade;
  if (!hasGrade(grade)) return undefined;
  return { grade, basisDate: assumption?.changedAt || '',
    basisAssumed: !assumption?.changedAt || assumption.changedAtAssumed === true,
    source: { id: assumption?.sourceId || '' } };
}

function latestByActor(assumption, state, actors) {
  const latest = new Map();
  for (const entry of historyOf(assumption)) {
    if (gradeEntry(entry) && !entry.stale && hasGrade(entryGrade(entry))) {
      const id = resolveActor(entry.actorId || '', actors).id;
      if (id) latest.set(id, { ...entry, grade: entryGrade(entry) });
    }
  }
  const empty = emptyActorVoice(assumption, state);
  if (empty && hasGrade(empty.grade)) latest.set('', empty);
  return latest;
}

export function voicesFor(assumption, state) {
  const actors = actorLookup(state);
  const voices = [...latestByActor(assumption, state, actors)].map(([actorId, entry]) => ({
    actorId, actorName: resolveActor(actorId, actors).name, grade: entry.grade,
    against: entry.against === true, basisDate: entry.basisDate || '',
    basisAssumed: entry.basisAssumed === true, sourceId: entry.source?.id || ''
  }));
  return voices.sort((a, b) => rank(b.grade) - rank(a.grade) || (a.basisDate < b.basisDate ? 1 : a.basisDate > b.basisDate ? -1 : 0));
}

export function evidenceMode(item, assumption, state) {
  const current = rank(assumption?.grade), next = rank(item?.grade);
  if (current < 0 || next < 0) return { mode: 'normal', reason: 'unknown-grade' };
  if (next >= current) return { mode: 'normal', reason: 'not-lower' };
  const actors = actorLookup(state);
  const history = historyOf(assumption), latest = new Map();
  for (const entry of history) {
    if (gradeEntry(entry) && !entry.stale && !entry.against) {
      const id = resolveActor(entry.actorId || '', actors).id;
      if (id) latest.set(id, entry);
    }
  }
  const empty = emptyActorVoice(assumption, state);
  const providerEntry = [...history].reverse().find(entry => {
    if (!gradeEntry(entry) || entry.stale || entry.against) return false;
    const id = resolveActor(entry.actorId || '', actors).id;
    return id ? latest.get(id) === entry && entryGrade(entry) === assumption.grade
      : empty && empty.grade === assumption.grade && entryGrade(entry) === empty.grade;
  });
  const provider = providerEntry ? resolveActor(providerEntry.actorId || '', actors).id
    : empty?.grade === assumption.grade ? '' : undefined;
  const incoming = Array.isArray(item?.actors) ? item.actors.find(id => typeof id === 'string' && id && !id.startsWith('row:')) : '';
  const actorId = resolveActor(incoming || '', actors).id;
  return actorId === provider
    ? { mode: 'downgrade', reason: 'provider-withdrawal' }
    : { mode: 'against', reason: 'other-actor-evidence' };
}
