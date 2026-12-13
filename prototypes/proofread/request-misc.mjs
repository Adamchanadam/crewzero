import { createRequire } from 'node:module';
import { applyChange } from './item-ops.mjs';
import { rowsFromItems } from './sheet-build.mjs';

const { ui } = createRequire(import.meta.url)('./names.js');

export function requestMiscQuestions(miscItems, state, { input, now, takenIds = [] }) {
  if (!miscItems.length) return [];
  const taken = new Set(takenIds);
  let nextId = 1;
  return rowsFromItems(miscItems.map(({ text, reason }) => ({ kind: 'misc', text, reason })), state, { input, now })
    .map((question, index) => {
      while (taken.has('m' + nextId)) nextId++;
      const id = 'm' + nextId++;
      taken.add(id);
      return { ...question, id, priority: index + 1, row: { ...question.row, sourceQuote: question.row.sourceQuote || question.row.to?.text || '' } };
    });
}

export function writeRequestMisc(state, pack, store, { now } = {}) {
  const questions = pack.questions || [];
  const misc = questions.filter(q => q.row?.op === 'misc');
  const result = { state, written: [], skipped: [], resent: [], pending: [], closed: [], already: [], autoAnswers: {}, effects: [] };
  if (!misc.length) return result;
  const inputId = pack.sheet?.inputId || (pack.request?.noteId ? 'in-' + pack.request.noteId : '');
  if (!inputId) return { ...result, error: 'INPUT_UNKNOWN' };
  const answers = store.answers || {};
  const allOthersAnswered = questions.filter(q => q.row?.op !== 'misc' && !q.closed).every(q => !!answers[q.id]);
  const input = (state.inputs || []).find(item => item.id === inputId);
  const hasEffect = id => (input?.effects || []).some(effect => effect.packId === pack.id && effect.rowId === id);
  // J1 單元 17：記下的雜項在回饋卡寫出那句並帶原句（供「補一句交 Zero」）；略過及舊的重新交給照舊
  // 日子只帶創辦人選定的（假定的不帶，規則 R5）
  const kept = row => { const t = String(row?.to?.text || '').trim(); return t ? { change: ui.fbMiscKept.replace('{t}', Array.from(t).slice(0, 60).join('')), quote: Array.from(t).slice(0, 200).join(''), ...(row.basisDate && row.basisAssumed !== true ? { basisDate: row.basisDate } : {}) } : { change: ui.fbRecorded }; };
  const effect = (q, targetId, how) => ({ targetKind: 'misc', targetId, packId: pack.id, rowId: q.id, how, ...(how === 'add' ? kept(q.row) : { change: ui.fbRecorded }) });
  for (const q of misc) {
    if (q.closed) { result.closed.push(q.id); continue; }
    const answer = answers[q.id];
    if (answer && (answer.value === 'skip' || answer.choice === 'skip')) {
      result.skipped.push(q.id);
      if (answer.resent === true) result.resent.push(q.id);
      if (!hasEffect(q.id)) result.effects.push(effect(q, '', answer.resent === true ? 'resent' : 'skip'));
      continue;
    }
    const at = now || answer?.at;
    if ((!answer && !allOthersAnswered) || !at) { result.pending.push(q.id); continue; }
    const row = q.row, id = 'mi-' + inputId.replace(/^in-/, '') + '-' + String(pack.id).replace(/[^A-Za-z0-9_-]/g, '-') + '-' + q.id;
    const source = { kind: 'input', id: inputId };
    const record = { id, text: row.to?.text || '', sourceQuote: row.sourceQuote || '', reason: row.to?.reason || '', raw: row.raw || row.to,
      source, actorIds: row.actorIds || [], basisDate: row.basisDate || '', basisAssumed: row.basisAssumed === true, createdAt: at, status: 'open' };
    const applied = applyChange(result.state, { kind: 'misc', id, how: 'add', record, source, by: 'founder', confirmed: true,
      basisDate: row.basisDate || '', basisAssumed: row.basisAssumed === true }, { now: at });
    result.state = applied.state;
    if (!answer && (applied.result === 'applied' || applied.result === 'duplicate')) {
      result.autoAnswers[q.id] = { value: 'accept', choice: 'accept', at, auto: true };
    }
    if (applied.result === 'duplicate') result.already.push(q.id);
    else {
      result.written.push(q.id);
      if (!hasEffect(q.id)) result.effects.push(effect(q, id, 'add'));
    }
  }
  return result;
}
