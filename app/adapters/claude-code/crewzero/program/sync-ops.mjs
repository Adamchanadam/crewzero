import { norm } from './people-ops.mjs';
import { checkRoute, isRepeat, periodCount, routeStep, hasRoute, INPROG, waitingOn, ROUTE_FIELDS } from './route-rules.mjs';

const pick = (o, keys) => Object.fromEntries(keys.filter(k => o[k] !== undefined).map(k => [k, o[k]]));

// 每筆舊假設最多配對一次；沒有證據的未配對假設標記為停用。
export function matchAssumptions(oldAs, pageAs, { samePage, makeId, keep, now, pageId, choices }) {
  const basisDate = /^\d{4}-\d{2}-\d{2}/.test(String(now || '')) ? String(now).slice(0, 10) : '', basisAssumed = !basisDate;
  const used = new Set();
  const forced = new Map();
  if (choices) oldAs.forEach((o, i) => {
    const c = choices[`as:${o.id}`]?.auto ? undefined : choices[`as:${o.id}`];
    if (c?.choice !== 'merge') return;
    const p = pageAs.findIndex((a, j) => (a.pageRef || `#${j}`) === c.into);
    if (p >= 0 && !forced.has(p)) forced.set(p, i);
  });
  const reserved = new Set(forced.values());
  const assumptions = pageAs.map((a, pageIndex) => {
    const i = forced.has(pageIndex) ? forced.get(pageIndex) : oldAs.findIndex((o, index) => !used.has(index) && !reserved.has(index) && (!choices?.[`as:${o.id}`] || choices[`as:${o.id}`].auto) && (samePage && a.pageRef ? o.pageRef === a.pageRef : norm(o.text) === norm(a.text)));
    if (i < 0) return { ...a, id: makeId('as'), changedAt: basisDate, changedAtAssumed: basisAssumed, basisDate, basisAssumed };
    used.add(i);
    const o = oldAs[i];
    const matched = { ...a, ...pick(o, keep), basisDate, basisAssumed, ...(o.cheapestTestBy === 'checkup' && !String(a.cheapestTest || '').trim() ? pick(o, ['cheapestTest', 'cheapestTestBy', 'cheapestTestAt', 'cheapestTestPartial']) : {}) };
    if (forced.has(pageIndex)) {
      matched.id = o.id;
      const history = o.history || [];
      if (!history.some(h => h?.how === 'merge' && h?.source?.kind === 'overview' && h.source.id === pageId)) matched.history = [...history, { at: now, by: 'founder', how: 'merge', field: 'text', from: o.text, to: a.text, basisDate, basisAssumed, source: { kind: 'overview', id: pageId } }];
      else matched.history = history;
      delete matched.basisDate; delete matched.basisAssumed; Object.assign(matched, { basisDate, basisAssumed });
      return matched;
    }
    const last = Array.isArray(o.history) ? o.history.at(-1) : null;
    const history = Array.isArray(matched.history) ? matched.history : [];
    const previousBasis = history.findLast(h => h?.basisDate && !h.stale);
    if ((!previousBasis || basisDate > previousBasis.basisDate || o.text !== a.text) && !history.some(h => h?.source?.kind === 'overview' && h.source.id === pageId && h.field === 'text')) {
      matched.history = [...history, { at: now, by: 'founder', how: 'update', field: 'text', from: o.text, to: a.text, basisDate, basisAssumed, source: { kind: 'overview', id: pageId } }];
    }
    if (o.status === 'dropped' && last?.by === 'system' && last?.source?.kind === 'overview' && last?.to === 'dropped') {
      const restored = last.from || '';
      if (restored === '') delete matched.status; else matched.status = restored;
      matched.history = [...matched.history, { at: now, by: 'system', how: 'restore', field: 'status', from: 'dropped', to: restored, basisDate, basisAssumed, source: { kind: 'overview', id: pageId } }];
    }
    return matched;
  });
  oldAs.forEach((o, i) => {
    if (used.has(i)) return;
    const c = choices?.[`as:${o.id}`]?.auto ? undefined : choices?.[`as:${o.id}`];
    if (c?.choice === 'keep') { assumptions.push(o); return; }
    if (c?.choice === 'archive') {
      const history = o.history || [];
      assumptions.push(o.status === 'dropped' && history.some(h => h?.by === 'founder' && h?.how === 'status' && h?.source?.kind === 'overview' && h.source.id === pageId) ? o : { ...o, status: 'dropped', history: [...history, { at: now, by: 'founder', how: 'status', field: 'status', from: o.status || '', to: 'dropped', basisDate, basisAssumed, source: { kind: 'overview', id: pageId } }] });
      return;
    }
    const noEvidence = !assumptionHasProgress(o);
    assumptions.push(noEvidence && o.status !== 'dropped' ? { ...o, status: 'dropped', history: [...(o.history || []), { at: now, by: 'system', how: 'status', field: 'status', from: o.status || '', to: 'dropped', basisDate, basisAssumed, source: { kind: 'overview', id: pageId } }] } : o);
  });
  const seen = new Set(), duplicates = new Set();
  for (const a of assumptions) { if (seen.has(a.id)) duplicates.add(a.id); else seen.add(a.id); }
  return duplicates.size ? { ok: false, error: 'duplicateId', ids: [...duplicates] } : { ok: true, assumptions };
}

// 最後的創辦人概覽決定或取回操作，決定是否保留舊站。
function founderKept(m) {
  const last = (m.history || []).findLast(h => h?.by === 'founder' && ((h?.source?.kind === 'overview' && ['keep', 'archive', 'merge'].includes(h.how)) || h?.field === 'archivedAt'));
  if (last?.source?.kind === 'overview' && ['keep', 'archive', 'merge'].includes(last.how)) return last.how === 'keep';
  return last?.field === 'archivedAt' && (last.to == null || last.to === '');
}

// 舊站按是否已有進度分別待覆核或歸檔。
export function keepUnmatchedMilestones(newMs, oldMs, { today, tasks = [], targetOverride = {}, choices, pageId }) {
  const ids = new Set(newMs.map(m => m.id));
  const names = new Set(newMs.map(m => norm(m.short)).filter(Boolean));
  const skipped = [], alreadyHandled = new Set();
  const missing = oldMs.filter(m => {
    if (m.trial || ids.has(m.id)) return false;
    if (m.archivedBy === 'founder' || m.supersededBy || m.pathStatus === 'retired' || (m.history || []).some(h => h?.by === 'founder' && h?.source?.kind === 'overview' && ['keep', 'archive', 'merge'].includes(h.how))) return true;
    if (choices?.[`ms:${m.id}`] && !choices[`ms:${m.id}`].auto) return true;
    if (norm(m.short) && names.has(norm(m.short))) { skipped.push(m.id); return false; }
    return true;
  }).map(m => {
    const c = choices?.[`ms:${m.id}`]?.auto ? undefined : choices?.[`ms:${m.id}`];
    const handled = c && pageId && (m.history || []).some(h => h?.how === c.choice && h?.source?.kind === 'overview' && h.source.id === pageId);
    if (handled) { alreadyHandled.add(m.id); return m; }
    const record = next => {
      if (c && (pageId || c.choice === 'keep')) next.history = [...(next.history || []), { at: today, by: 'founder', how: c.choice, source: { kind: 'overview', id: pageId || '' } }];
      return next;
    };
    if (c?.choice === 'keep') {
      const next = { ...m }; delete next.pendingReview;
      if (next.archivedBy === 'overview') { delete next.archivedAt; delete next.archivedBy; }
      if (INPROG.includes(m.state)) {   // 修補乙：進行中的狀態只由 route-rules.mjs 定義一次
        next.state = 'not_started';
        next.history = [...(m.history || []), { at: today, by: 'system', how: 'state', field: 'state', from: m.state, to: 'not_started', source: { kind: 'overview' } }];
      }
      return record(next);
    }
    if (c?.choice === 'archive' || c?.choice === 'merge') {
      const next = { ...m, archivedAt: m.archivedAt || today, archivedBy: c.choice === 'archive' ? 'founder' : 'overview', ...(c.choice === 'merge' ? { supersededBy: c.into } : {}) };
      delete next.pendingReview; return record(next);
    }
    if (founderKept(m) || m.archivedAt || m.pendingReview) return m;
    const progress = milestoneHasProgress(m, { tasks, targetOverride });
    return progress ? { ...m, pendingReview: true } : { ...m, archivedAt: today, archivedBy: 'overview' };
  });
  // 乙2 單元 6 零件（需求 F05，不設例外；計劃第二節「停做或撤…」一行的重交概覽入口）：這次同步要封存或合併的站（揀封存、揀合併、沒有作答的自動封存），
  // 仍有有效已確認站以 dependsOn 等它，即不封存、不合併，照原樣留下並標「先後待你定」（orderHold）；留下的站所等的站亦一併留下（連鎖）。
  // 新的先後由創辦人經改先後（routeOrder 帶 stop）確認；沒有路線資料的舊公司沒有顯式依賴，照舊封存。
  const oldById = new Map(oldMs.map(m => [m.id, m])), held = [];
  for (let again = true; again;) {
    again = false;
    const all = [...newMs, ...missing];
    missing.forEach((m, i) => {
      const o = oldById.get(m.id);
      // 候選：這次才封存的站；或上次已留下、今次同步（沒有作答，有進度）改標待處理的站——待處理同樣令等它的站開不到，亦令改先後停不到它
      if (!o || !((m.archivedAt && !o.archivedAt) || (o.orderHold && m.pendingReview && !o.pendingReview && !m.archivedAt))) return;
      const waiting = waitingOn(all, m.id);
      if (!waiting.length) return;
      // 修補乙3：揀合併而確認畫面的資料已寫明等它的站改等合併的目的站（選擇的 retarget 列齊現時等它的站）：創辦人確認即確認新先後，不留下，照合併（合併時改指依賴）
      const ch = choices?.[`ms:${m.id}`];
      if (m.supersededBy && ch && !ch.auto && Array.isArray(ch.retarget) && waiting.every(id => ch.retarget.includes(id))) return;
      const hold = { why: m.supersededBy ? 'merge' : o.orderHold?.why || 'archive', waiting, pageId: pageId || '', at: o.orderHold?.at || today };
      missing[i] = { ...o, orderHold: hold }; again = true;
      held.push({ id: m.id, waiting, why: hold.why, fresh: JSON.stringify(o.orderHold?.waiting || null) !== JSON.stringify(waiting) });
    });
  }
  missing.forEach((m, i) => { if (m.orderHold && !held.some(h => h.id === m.id)) { const n = { ...m }; delete n.orderHold; missing[i] = n; } });
  const kept = missing.filter(m => !alreadyHandled.has(m.id) && !choices?.[`ms:${m.id}`]?.auto && choices?.[`ms:${m.id}`]?.choice === 'keep');
  const orders = newMs.map(m => Number.isFinite(m.order) ? m.order : 0);
  const low = orders.length ? Math.min(...orders) : 0, high = orders.length ? Math.max(...orders) : 0;
  const originalOrder = (a, b) => (Number.isFinite(a.order) ? a.order : 0) - (Number.isFinite(b.order) ? b.order : 0);
  const done = kept.filter(m => m.state === 'done').sort(originalOrder), undone = kept.filter(m => m.state !== 'done').sort(originalOrder);
  let reordered = false;
  for (const [group, start] of [[done, low - done.length], [undone, high + 1]]) group.forEach((m, i) => { if (m.order !== start + i) reordered = true; m.order = start + i; });
  return { milestones: [...newMs, ...missing], skipped, reordered, held: held.filter((h, i) => held.findIndex(x => x.id === h.id) === i) };
}

export function activeMilestones(ms) {
  return ms.filter(m => !m.pendingReview && !m.archivedAt);
}

// 乙2 單元 1：做過的期數亦算進度（舊資料沒有期數時欄形不變）
export function milestoneProgress(m, { tasks = [], targetOverride = {} } = {}) {
  const periods = periodCount(m);
  return { done: m.state === 'done', tasks: tasks.filter(t => t.milestoneId === m.id && t.firstBatch !== true).length, watch: (m.watchItems || []).length, target: Object.hasOwn(targetOverride, m.id), ...(periods ? { periods } : {}) };
}
export function milestoneHasProgress(m, opts = {}) {
  const p = milestoneProgress(m, opts); return !!(p.done || p.tasks || p.watch || p.target || p.periods);
}
// 乙2 單元 1（批 0 新發現 1）：同一份概覽重同步時，創辦人其後改過的路線欄（改先後等操作留下的歷史，時間較確認概覽新）照留帳本的值，
// 否則照概覽（與改目標日「按基準及時間分新舊」同一做法）。概覽沒有寫該欄（pageStation 沒有這一欄；沒有傳 pageStation 即看 m）而帳本有，照留帳本的值
// （收貨跟進 1：只寫在帳本的路線欄經開工同步不可被蓋回）。m：由概覽建的站；old：帳本原有的站。交回新的一份。
// 修補乙：路線欄名單只由 route-rules.mjs（ROUTE_FIELDS）定義一次
export function keepRouteFields(m, old, { confirmedAt, pageStation, samePage = false } = {}) {
  if (!old) return m;
  const out = { ...m }, conf = Date.parse(String(confirmedAt || '')), src = pageStation && typeof pageStation === 'object' ? pageStation : m;
  for (const k of ROUTE_FIELDS) {
    if (!Object.hasOwn(src, k) && Object.hasOwn(old, k)) { out[k] = structuredClone(old[k]); continue; }
    const h = (old.history || []).findLast(e => e && e.field === k && !e.stale && e.source && e.source.kind && e.source.kind !== 'overview'), t = Date.parse(String(h?.at || ''));
    // 乙2 單元 4（重交舊概覽）：同一份概覽再確認（samePage）時概覽的路線欄沒有改過（校對頁改不到路線欄；想改計劃改概覽前已先寫帳本），創辦人改過的照留帳本，不論確認時間
    if (!h || !Number.isFinite(t) || (!samePage && Number.isFinite(conf) && conf >= t)) continue;
    if (Object.hasOwn(old, k)) out[k] = structuredClone(old[k]); else delete out[k];
  }
  return out;
}
export function assumptionProgress(a) {
  return { grade: a.grade || 'guess', history: (a.history || []).length };
}
export function assumptionHasProgress(a) {
  return !!((a.grade && a.grade !== 'guess') || (a.history || []).some(h => h?.source?.kind !== 'overview'));
}

// 回覆中的編號可能在字串、陣列、物件鍵或值內。
export function renameIn(value, map) {
  if (typeof value === 'string') return Object.hasOwn(map, value) ? map[value] : value;
  if (Array.isArray(value)) return value.map(v => renameIn(v, map));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [Object.hasOwn(map, k) ? map[k] : k, renameIn(v, map)]));
  return value;
}
export function renamePageMilestones(page, map) {
  const result = structuredClone(page);
  const replace = v => typeof v === 'string' && Object.hasOwn(map, v) ? map[v] : v;
  function visit(node) {
    if (!node || typeof node !== 'object') return;
    for (const [k, v] of Object.entries(node)) {
      if (k === 'milestoneId' || k === 'flagTo') node[k] = replace(v);
      else if (k === 'milestoneIds' && Array.isArray(v)) node[k] = v.map(replace);
      else if (k === 'dependsOn' && Array.isArray(v)) node[k] = v.map(replace);   // 乙2 單元 1：依賴及期數鍵跟着換
      else if (k === 'dependsPeriods' && v && typeof v === 'object' && !Array.isArray(v)) node[k] = Object.fromEntries(Object.entries(v).map(([key, n]) => [replace(key), n]));
      else visit(v);
    }
  }
  visit(result);
  for (const m of result?.path?.milestones || []) m.id = replace(m.id);
  for (const x of result?.glance?.status?.items || []) x.milestone = replace(x.milestone);
  for (const item of result?.merge?.items || []) {
    if (item.kind !== 'milestone') continue;
    item.recTarget = replace(item.recTarget); item.sameIdOnPage = replace(item.sameIdOnPage);
    for (const target of item.targets || []) target.id = replace(target.id);
  }
  return result;
}

// 只以名稱字元的多重集合或相同事件判斷是否相近。
function similarMilestone(old, row) {
  const oldName = [...norm(old.short)], newName = [...norm(row.short)];
  if (oldName.length && newName.length) {
    const counts = new Map();
    for (const char of oldName) counts.set(char, (counts.get(char) || 0) + 1);
    let common = 0;
    for (const char of newName) if (counts.get(char)) { common++; counts.set(char, counts.get(char) - 1); }
    if (common / Math.min(oldName.length, newName.length) >= 0.6) return true;
  }
  const oldEvent = norm(old.event), newEvent = norm(row.event?.value ?? (typeof row.event === 'string' ? row.event : ''));
  return !!oldEvent && oldEvent === newEvent;
}

export function planMerge({ ledgerMilestones = [], ledgerAssumptions = [], tasks = [], targetOverride = {}, page, pageAssumptions = [], makeId }) {
  let originalRows = page?.path?.milestones || [];
  let reissuedOpsId;
  if (new Set(originalRows.map(m => m.id)).size !== originalRows.length) return { page, merge: null, aborted: true };
  if (originalRows.some(m => m.id === 'ops')) {
    const reserved = new Set([...ledgerMilestones.map(m => m.id), ...originalRows.map(m => m.id)]);
    let id; do { id = makeId('ms'); } while (reserved.has(id));
    reissuedOpsId = id;
    page = renamePageMilestones(page, { ops: id });
    originalRows = page.path.milestones;
  }
  if (!ledgerMilestones.length && !ledgerAssumptions.length) return { page, merge: null, aborted: false };
  const excluded = ledgerMilestones.filter(m => m.id === 'ops' || m.trial || m.archivedBy === 'founder' || m.pathStatus === 'retired' || m.supersededBy);
  const eligible = ledgerMilestones.filter(m => !excluded.includes(m));
  const namePairs = new Map(), idPairs = new Map(), usedRows = new Set(), usedOld = new Set();
  for (const row of originalRows) {
    if (row.id === reissuedOpsId) continue;
    const name = norm(row.short);
    if (!name) continue;
    const olds = eligible.filter(m => norm(m.short) === name);
    if (olds.length === 1 && originalRows.filter(m => norm(m.short) === name).length === 1) {
      namePairs.set(olds[0], row); usedOld.add(olds[0]); usedRows.add(row);
    }
  }
  for (const row of originalRows) {
    if (usedRows.has(row)) continue;
    const old = eligible.find(m => !usedOld.has(m) && m.id === row.id);
    if (old) { idPairs.set(old, row); usedOld.add(old); usedRows.add(row); }
  }
  const map = Object.create(null), reserved = new Set([...ledgerMilestones.map(m => m.id), ...originalRows.map(m => m.id)]);
  for (const [old, row] of namePairs) if (row.id !== old.id) map[row.id] = old.id;
  for (const row of originalRows) if (!usedRows.has(row) && ledgerMilestones.some(m => m.id === row.id)) {
    let id; do { id = makeId('ms'); } while (reserved.has(id));
    map[row.id] = id; reserved.add(id);
  }
  const revised = Object.keys(map).length ? renamePageMilestones(page, map) : page;
  const rowId = row => Object.hasOwn(map, row.id) ? map[row.id] : row.id;
  const opts = { tasks, targetOverride }, items = [], matched = [], archive = [], notes = [];
  const newTargets = originalRows.filter(row => !usedRows.has(row)).map(row => ({ id: rowId(row), title: row.short }));
  for (const m of eligible) {
    const base = { key: `ms:${m.id}`, kind: 'milestone', ledgerId: m.id, title: m.short, status: m.state || '', progress: milestoneProgress(m, opts) };
    const conflict = idPairs.get(m);
    const names = norm(m.short) ? originalRows.filter(row => !usedRows.has(row) && norm(row.short) === norm(m.short)).map(row => ({ id: rowId(row), title: row.short })) : [];
    if (namePairs.has(m)) { if (milestoneHasProgress(m, opts)) matched.push({ kind: 'milestone', ledgerId: m.id, title: m.short, progress: base.progress }); }
    else if (conflict) {
      const id = rowId(conflict), similar = similarMilestone(m, conflict);
      const progress = milestoneHasProgress(m, opts), keep = progress || founderKept(m);
      items.push({ ...base, sameIdOnPage: id, rec: similar ? 'merge' : keep ? 'keep' : 'archive', recWhy: similar ? 'sameId' : progress ? 'hasProgress' : keep ? 'founderKept' : 'noProgress', targets: [{ id, title: conflict.short }], recTarget: similar ? id : '' });
    }
    else if (names.length) items.push({ ...base, sameIdOnPage: '', rec: 'merge', recWhy: 'sameName', targets: names, recTarget: names[0].id });
    else if (milestoneHasProgress(m, opts) || founderKept(m)) items.push({ ...base, sameIdOnPage: '', rec: 'keep', recWhy: milestoneHasProgress(m, opts) ? 'hasProgress' : 'founderKept', targets: newTargets, recTarget: '' });
    else archive.push({ kind: 'milestone', ledgerId: m.id, title: m.short });
  }
  // 修補乙3：有站以 dependsOn 等這個舊站：卡上寫明是哪幾站，揀合併即改等合併的目的站（確認畫面用；沒有站等它的卡形狀不變）
  for (const item of items) { const w = waitingOn(ledgerMilestones, item.ledgerId); if (w.length) item.waitedBy = w.map(id => ({ id, title: (ledgerMilestones.find(m => m.id === id) || {}).short || '' })); }
  // 單元 9 跟進：自動歸檔的站仍有有效站以 dependsOn 等它，外殼確認時會留下並標 orderHold（keepUnmatchedMilestones，連鎖）；照同一條件預先算出並帶 waitedBy，
  // 校對頁顯示「先後待你定（暫時留下）」、歸檔數不計。等它的站自己亦自動歸檔而沒有被留下的不算。帳本寫法不變。
  // 修補單元 9 審閱細節 1：與外殼 keepUnmatchedMilestones 同一判法——確認後的站＝新概覽各站（配對的舊站沿用舊編號；dependsOn 照概覽，概覽沒寫即照帳本）＋不在概覽的舊站；
  // 不再用舊帳本誰等它預測（新概覽把等它的站改等別站時，外殼實際照封存）
  const pageRows = Array.isArray(revised?.path?.milestones) ? revised.path.milestones.filter(r => r && typeof r.id === 'string') : [];
  const predicted = [...pageRows.map(r => { const old = ledgerMilestones.find(m => m.id === r.id), out = { ...(old || { pathStatus: 'confirmed' }), id: r.id, short: old?.short || r.short || '' }; if (Array.isArray(r.dependsOn)) out.dependsOn = r.dependsOn; return out; }),
    ...ledgerMilestones.filter(m => !pageRows.some(r => r.id === m.id))];
  const autoMs = archive.filter(a => a.kind === 'milestone'), autoIds = new Set(autoMs.map(a => a.ledgerId)), heldIds = new Set();
  const autoWaiting = a => waitingOn(predicted, a.ledgerId).filter(id => !autoIds.has(id) || heldIds.has(id));
  for (let again = true; again;) { again = false; for (const a of autoMs) if (!heldIds.has(a.ledgerId) && autoWaiting(a).length) { heldIds.add(a.ledgerId); again = true; } }
  for (const a of autoMs) if (heldIds.has(a.ledgerId)) a.waitedBy = autoWaiting(a).map(id => ({ id, title: (predicted.find(m => m.id === id) || {}).short || '' }));
  let fake = 0;
  // 試配只取配對事實；以測試欄標記配中的舊紀錄，不採用試配內容。
  const tagged = ledgerAssumptions.map((a, i) => ({ ...a, id: `old:${i}`, cheapestTestBy: 'checkup', cheapestTest: `old:${i}` }));
  const trialPages = pageAssumptions.map(a => ({ ...a, cheapestTest: '' }));
  const trial = matchAssumptions(tagged, trialPages, { samePage: false, makeId: () => `new:${fake++}`, keep: [], now: '', pageId: '' });
  if (!trial.ok) notes.push(`假設試配失敗：${trial.error}${trial.ids?.length ? `（${trial.ids.join('、')}）` : ''}`);
  const pairIds = trial.ok ? trial.assumptions.slice(0, pageAssumptions.length).map(a => a.cheapestTest || '') : [];
  const newAs = pageAssumptions.flatMap((a, i) => !pairIds[i] ? [{ id: a.pageRef || `#${i}`, title: a.text }] : []);
  if (trial.ok) ledgerAssumptions.forEach((a, i) => {
    if (a.status === 'dropped') return;
    const progress = assumptionProgress(a);
    if (pairIds.includes(`old:${i}`)) { if (assumptionHasProgress(a)) matched.push({ kind: 'assumption', ledgerId: a.id, title: a.text, progress }); }
    else if (assumptionHasProgress(a)) items.push({ key: `as:${a.id}`, kind: 'assumption', ledgerId: a.id, title: a.text, status: a.grade || 'guess', progress, sameIdOnPage: '', rec: 'keep', recWhy: 'hasProgress', targets: newAs, recTarget: '' });
    else archive.push({ kind: 'assumption', ledgerId: a.id, title: a.text });
  });
  return { page: revised, merge: items.length || matched.length || archive.length ? { items, auto: { matched, archive } } : null, aborted: false, ...(notes.length ? { notes } : {}) };
}

export function cleanMergeAnswers(merge, answers) {
  const choices = {}, notes = [], items = merge?.items || [], assumptionTargets = new Set();
  for (const key of Object.keys(answers || {})) if (!items.some(i => i.key === key)) notes.push(`不認識的項目：${key}`);
  for (const item of items) {
    const answer = answers?.[item.key];
    const valid = answer && ['keep', 'merge', 'archive'].includes(answer.choice) && (answer.choice !== 'merge' || item.targets.some(t => t.id === answer.into));
    if (answer !== undefined && !valid) notes.push(`選擇無效，採用建議：${item.key}`);
    let choice = valid ? answer.choice : item.rec; const into = valid ? answer.into : item.recTarget;
    if (item.kind === 'assumption' && choice === 'merge') {
      if (assumptionTargets.has(into)) { choice = 'keep'; notes.push(`假設併入目標重複，改為保留：${item.key}`); }
      else assumptionTargets.add(into);
    }
    choices[item.key] = { choice, ...(choice === 'merge' ? { into } : {}), sameIdOnPage: item.sameIdOnPage || '', ...(choice === 'merge' && item.kind === 'milestone' && Array.isArray(item.waitedBy) && item.waitedBy.length ? { retarget: item.waitedBy.map(w => w.id) } : {}) };   // 修補乙3：記下確認時寫明改等目的站的站
  }
  for (const a of merge?.auto?.archive || []) choices[`${a.kind === 'milestone' ? 'ms' : 'as'}:${a.ledgerId}`] = { choice: 'archive', auto: true };
  return { choices, notes };
}

// 乙2 單元 1：合併後其他站等被併站的改等留下的站（期數鍵同改；留下的站原有的期數鍵優先）
function retarget(m, fromId, toId) {
  const out = { ...m };
  if (Array.isArray(m.dependsOn) && m.dependsOn.includes(fromId)) out.dependsOn = [...new Set(m.dependsOn.map(id => id === fromId ? toId : id))];
  if (m.dependsPeriods && Object.hasOwn(m.dependsPeriods, fromId)) { const { [fromId]: n, ...rest } = m.dependsPeriods; out.dependsPeriods = { [toId]: n, ...rest }; }
  return out;
}
// 合併會令路線出錯即交原因（self 等自己、cycle 成環、periods 兩邊都有期數或期數要轉到非重複站），由創辦人定，不自動合併；可以合併交 ''
export function mergeProblem(state, fromId, toId) {
  const ms = state.milestones || [], from = ms.find(m => m.id === fromId), to = ms.find(m => m.id === toId);
  if (!from || !to) return '';
  // 修補乙8：不核已封存、已撤的站，只計合併後新出的問題（帳本原有的環或等自己，例如舊封存站的殘留依賴，不擋無關的合併；扣走原有問題與 pageRouteProblem 同一做法）。
  // 待處理的站照核：它可由創辦人恢復，合併令它與留下的站互相等亦要擋（intake-route-test 乙6）
  const live = m => m && !m.archivedAt && m.pathStatus !== 'retired', key = p => p.id + ':' + p.why;
  const had = new Set(checkRoute(ms.filter(live)).map(key));
  const cand = ms.filter(m => m.id !== fromId).map(m => retarget(m, fromId, toId)), issues = checkRoute(cand.filter(live)).filter(p => !had.has(key(p)));
  if (issues.some(p => p.why === 'self')) return 'self';
  if (issues.some(p => p.why === 'cycle')) return 'cycle';
  if (periodCount(from) && (periodCount(to) || !isRepeat(to))) return 'periods';
  return '';
}
export function transferMilestone(state, fromId, toId, { at, pageId, keepTarget = false }) {
  const from = (state.milestones || []).find(m => m.id === fromId), to = (state.milestones || []).find(m => m.id === toId);
  if (!from || !to || fromId === toId || (to.history || []).some(h => h?.how === 'merge' && h.from === fromId) || mergeProblem(state, fromId, toId)) return structuredClone(state);
  const s = structuredClone(state);
  s.milestones = s.milestones.map(m => m.id === fromId ? m : retarget(m, fromId, toId));
  const source = s.milestones.find(m => m.id === fromId), dest = s.milestones.find(m => m.id === toId);
  const replaceList = a => [...new Set(a.map(id => id === fromId ? toId : id))];
  for (const t of s.tasks || []) if (t.milestoneId === fromId) t.milestoneId = toId;
  for (const a of s.company?.assumptions || []) if (Array.isArray(a.milestoneIds)) a.milestoneIds = replaceList(a.milestoneIds);
  for (const a of s.company?.actors || []) if (Array.isArray(a.fromMilestoneIds)) a.fromMilestoneIds = replaceList(a.fromMilestoneIds);
  const targetExists = !!s.targetOverride && Object.hasOwn(s.targetOverride, toId);
  if (!keepTarget && !targetExists && s.targetOverride && Object.hasOwn(s.targetOverride, fromId)) {
    s.targetOverride[toId] = s.targetOverride[fromId];
    s.targetOverrideBase = s.targetOverrideBase || {};
    s.targetOverrideBase[toId] = dest.targetDate || '';
    if (s.targetOverrideAt && Object.hasOwn(s.targetOverrideAt, fromId)) s.targetOverrideAt[toId] = s.targetOverrideAt[fromId];
    dest.targetDate = s.targetOverride[toId];
  }
  for (const key of ['targetOverride', 'targetOverrideBase', 'targetOverrideAt']) if (s[key]) delete s[key][fromId];
  s.company = mergeStation(s, fromId, toId, { at, pageId }).company;
  if (periodCount(source) && !periodCount(dest)) dest.periods = structuredClone(source.periods);
  // 重複站不會整站完成：被併站已完成亦不把完成欄抄給重複站
  if (from.state === 'done' && to.state !== 'done' && !isRepeat(to)) for (const key of ['state', 'doneAt', 'doneEvidence', 'doneInputId', 'doneCounterpartIds']) { if (Object.hasOwn(from, key)) dest[key] = structuredClone(from[key]); else delete dest[key]; }
  if (source.watchItems?.length) { const seen = new Set((dest.watchItems || []).map(w => w.id)); dest.watchItems = [...(dest.watchItems || []), ...source.watchItems.filter(w => { if (seen.has(w.id)) return false; seen.add(w.id); return true; })]; }
  dest.history = [...(dest.history || []), { at, by: 'founder', how: 'merge', from: fromId, to: toId, source: { kind: 'overview', id: pageId } }];
  return s;
}
import { mergeStation } from './line-actions.mjs';
export function rehangNextAction(state, archivedIds, routeIds) {
  const s = structuredClone(state), ms = s.milestones || [], open = new Set(routeStep(ms, { route: hasRoute(s) }).open.map(x => x.id));
  // 收貨跟進 2（批 0 丙）：只掛到真可做的站（已確認、未停做、未待處理，而且進行中或可由 routeStep 開始）；沒有即照舊標未歸屬
  const doable = m => m.pathStatus === 'confirmed' && !m.archivedAt && !m.pendingReview && m.state !== 'done' && (INPROG.includes(m.state) || open.has(m.id));
  const to = routeIds.find(id => ms.some(m => m.id === id && doable(m))) || '';
  // 收貨跟進 6②：名單內而實際沒有封存的站（例如合併被擋、留給創辦人的站）不重掛，動作留在原站
  const gone = new Set(archivedIds.filter(id => !ms.some(m => m.id === id && !m.archivedAt)));
  // 乙1 單元 7：每個掛在已封存站的動作各自重掛；目的站已有動作即改為未歸屬（不蓋走、不合併，由創辦人定）
  for (const r of actionRecords(s)) if (gone.has(r.milestoneId)) r.milestoneId = to && !actionRecords(s).some(x => x !== r && x.milestoneId === to) ? to : '';
  return s;
}
const actionRecords = s => [s.company?.nextExternalAction, ...(Array.isArray(s.company?.nextActions) ? s.company.nextActions : [])].filter(r => r && typeof r === 'object');

