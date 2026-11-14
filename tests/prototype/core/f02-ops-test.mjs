// 更正操作的純函數測試；指定埠及假轉接器時另測伺服器。
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import net from 'node:net';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { seedCompany, usePass, certifyDirect } from '../lib/testkit.mjs';

const [protoArg, out, portText, adapter] = process.argv.slice(2);
if (!protoArg || !out || fs.existsSync(out)) throw new Error('必須提供原型及全新的輸出資料夾');
fs.mkdirSync(out, { recursive: true });
const proto = path.resolve(protoArg), dash = await import(pathToFileURL(path.join(proto, 'dash-lib.mjs')).href);
const results = [];
const ok = (name, pass) => { results.push(!!pass); console.log((pass ? 'PASS ' : 'FAIL ') + name); };
const at = '2026-11-13T10:00:00+00:00';
const initial = { company: { assumptions: [{ id: 'a', text: '假設', grade: 'guess', status: 'open' }] }, tasks: [{ id: 't', title: '工作', status: 'active', dueAt: '2026-12-01', owner: 'founder' }], milestones: [{ id: 'm', short: '站', state: 'done', doneAt: '2026-11-01', pathStatus: 'confirmed' }] };
const cases = [
  ['taskDone', 't', { status: 'done' }, 'tasks', 'status', 'done'],
  ['taskCancel', 't', { status: 'cancelled' }, 'tasks', 'status', 'cancelled'],
  ['taskRetitle', 't', { title: '新工作' }, 'tasks', 'title', '新工作'],
  ['milestoneUndone', 'm', {}, 'milestones', 'state', 'active'],
  ['milestoneArchive', 'm', {}, 'milestones', 'archivedAt', '2026-11-13'],
  ['milestoneRestore', 'm', {}, 'milestones', 'archivedAt', undefined],
  ['assumptionGrade', 'a', { grade: 'said' }, 'assumptions', 'grade', 'said'],
  ['assumptionDrop', 'a', { status: 'dropped' }, 'assumptions', 'status', 'dropped']
];
const record = (s, list) => list === 'assumptions' ? s.company.assumptions[0] : s[list][0];
for (const [name, target, value, list, field, expected] of cases) {
  const s = structuredClone(initial);
  if (name === 'milestoneRestore') Object.assign(s.milestones[0], { archivedAt: '2026-11-01', archivedBy: 'overview' });
  const op = { id: 'op-' + name, at, op: name, target, value }, undo = { id: 'undo-' + name, at, op: 'restore', target, value: { of: name, opId: op.id } };
  const once = dash.applyFounderOps(s, [op]), changed = record(once, list), restored = dash.applyFounderOps(once, [undo]), final = record(restored, list);
  ok(name + ' 套用及歷史', changed[field] === expected && changed.history?.filter(h => h.source.id === op.id).length === 1);
  ok(name + ' 操作日為依據', changed.history?.at(-1)?.basisDate === '2026-11-13' && changed.history.at(-1).basisAssumed === false);
  ok(name + ' 還原及歷史', final[field] === record(s, list)[field] && final.history?.filter(h => h.source.id === undo.id).length === 1);
  if (name === 'taskDone') ok('創辦人完成後可顯示已完成', changed.confirmedBy === 'founder' && !final.confirmedBy);
  if (name === 'milestoneUndone') ok('撤回完成時保存並還原完成日期', !changed.doneAt && final.doneAt === '2026-11-01');
  if (name === 'milestoneRestore') ok('取回後還原原本歸檔來源', final.archivedBy === 'overview');
  ok(name + ' 重播', JSON.stringify(dash.applyFounderOps(restored, [op, undo])) === JSON.stringify(restored));
}
{
  const op = { id: 'archive-absent', at, op: 'milestoneArchive', target: 'm', value: {} };
  const undo = { id: 'restore-absent', at, op: 'restore', target: 'm', value: { of: op.op, opId: op.id } };
  const archived = dash.applyFounderOps(structuredClone(initial), [op]);
  const restored = dash.applyFounderOps(archived, [undo]);
  ok('停做再還原：原本沒有歸檔日期時不留欄位', !Object.hasOwn(restored.milestones[0], 'archivedAt'));
  for (const [label, value] of [['null', null], ['undefined', undefined]]) {
    const historical = structuredClone(archived);
    const entry = historical.milestones[0].history.find(h => h.source?.id === op.id && h.field === 'archivedAt');
    if (value === undefined) delete entry.from; else entry.from = value;
    const result = dash.applyFounderOps(historical, [undo]);
    ok('歷史 from ' + label + ' 還原後不留歸檔日期', !Object.hasOwn(result.milestones[0], 'archivedAt'));
  }
  const cancel = { id: 'cancel-absent', at, op: 'taskCancel', target: 't', value: { status: 'cancelled' } };
  const back = { id: 'restore-cancel-absent', at, op: 'restore', target: 't', value: { of: cancel.op, opId: cancel.id } };
  const cancelled = dash.applyFounderOps(structuredClone(initial), [cancel]);
  const uncancelled = dash.applyFounderOps(cancelled, [back]);
  ok('取消工作再還原：原本沒有取消日期時不留欄位', Object.hasOwn(cancelled.tasks[0], 'cancelledAt') && !Object.hasOwn(uncancelled.tasks[0], 'cancelledAt'));
}
for (const [name, target, field] of [['setTarget', 'm', 'targetDate'], ['setTaskDue', 't', 'dueAt']]) {
  const s = structuredClone(initial); s.milestones[0].targetDate = '2026-12-01';
  const mk = date => ({ op: name, target, value: { date }, id: name + date, at });
  const clear = dash.applyFounderOps(s, [mk('')]), back = dash.applyFounderOps(clear, [mk('2026-12-01')]);
  const get = x => name === 'setTarget' ? x.milestones[0][field] : x.tasks[0][field];
  ok(name + ' 清除及重送', get(clear) === '' && get(back) === '2026-12-01' && get(dash.applyFounderOps(clear, [mk('')])) === '');
  const history = (name === 'setTarget' ? clear.milestones[0] : clear.tasks[0]).history;
  ok(name + ' 依據日期是操作日', history?.at(-1)?.basisDate === '2026-11-13' && history.at(-1).basisAssumed === false);
}
// 創辦人的更正不受較新依據日期阻擋，並逐欄保留前後值。
for (const [name, target, value, list, field, expected] of cases) {
  const s = structuredClone(initial), row = record(s, list);
  if (name === 'milestoneRestore') row.archivedAt = '2026-11-01';
  row.basisDate = '2026-12-31';
  row.history = [{ at: '2026-12-31', by: 'zero', how: 'update', field, from: row[field], to: row[field], basisDate: '2026-12-31', basisAssumed: false, source: { kind: 'input', id: 'newer' } }];
  const result = record(dash.applyFounderOps(s, [{ id: 'older-' + name, op: name, target, value, at }]), list);
  const h = result.history.find(x => x.source?.id === 'older-' + name && x.field === field);
  ok(name + ' 即使已有較新依據仍即時套用', result[field] === expected && h?.basisDate === '2026-11-13' && h.basisAssumed === false && !h.stale);
}
const historyBase = { company: { nextExternalAction: { id: 'old-next', text: '舊動作', date: '2026-12-01', milestoneId: 'm', extra: '保留', history: [{ at: 'old', source: { kind: 'input', id: 'old' } }] }, actors: [{ id: 'person', name: '舊名', label: '舊名', kind: 'customer', aliases: [], status: 'active' }] }, tasks: [{ id: 'task', owner: 'founder', dueAt: '2026-12-01' }], milestones: [{ id: 'm', targetDate: '2026-12-01' }] };
Object.assign(historyBase.company.nextExternalAction, { pendingUpdate: true, basisFrom: 'in-old', minutesSource: { id: 'minutes-old', line: '舊來源' }, basisDate: '2026-11-01', basisAssumed: true });
const expectedHistory = (h, id, field, from, to) => h?.by === 'founder' && h.how === 'update' && h.field === field && h.from === from && h.to === to && h.basisDate === '2026-11-13' && h.basisAssumed === false && h.source?.kind === 'op' && h.source.id === id;
for (const [op, target, value, get, field, from, to] of [
  ['setNext', 'nextAction', { text: '新動作', date: '2026-12-10', milestoneId: 'm' }, s => s.company.nextExternalAction, 'text', '舊動作', '新動作'],
  ['setTaskDue', 'task', { date: '2026-12-10' }, s => s.tasks[0], 'dueAt', '2026-12-01', '2026-12-10'],
  ['taskOwner', 'task', { owner: 'member' }, s => s.tasks[0], 'owner', 'founder', 'member'],
  ['actorRename', 'person', { name: '新名' }, s => s.company.actors[0], 'name', '舊名', '新名'],
  ['reschedule', 'nextAction', { date: '2026-12-10' }, s => s.company.nextExternalAction, 'date', '2026-12-01', '2026-12-10'],
  ['cancelNext', 'nextAction', {}, s => s.company.nextExternalAction, 'cancelledAt', null, at],
  ['setTarget', 'm', { date: '2026-12-10' }, s => s.milestones[0], 'targetDate', '2026-12-01', '2026-12-10']
]) {
  const base = structuredClone(historyBase);
  if (op === 'taskOwner') { base.company.actors.push({ id: 'member', name: '成員', kind: 'team', status: 'active', team: { state: 'active', type: 'parttime', owns: [] } }); }
  const out = dash.applyFounderOps(base, [{ id: 'history-' + op, op, target, value, at }]), row = get(out), h = row.history.at(-1);
  ok(op + ' 歷史逐欄及前後值', expectedHistory(h, 'history-' + op, field, from, to));
  if (op === 'setNext') ok('換下一步保留舊紀錄及其他欄並記結局', row.id === 'old-next' && row.extra === '保留' && row.history[0].source.id === 'old' && h.outcome === 'superseded' && row.founderUpdatedAt === at && row.history.some(x => x.field === 'date') && base.company.nextExternalAction.text === '舊動作');
  if (op === 'setNext') ok('換下一步清除舊會議紀錄來源並留歷史', !Object.hasOwn(row, 'minutesSource') && row.history.some(x => x.field === 'minutesSource' && x.from?.id === 'minutes-old' && x.to === null));
  if (op === 'setNext') ok('換下一步清除舊出處並採用操作日', !Object.hasOwn(row, 'pendingUpdate') && !Object.hasOwn(row, 'basisFrom') && row.basisDate === '2026-11-13' && row.basisAssumed === false);
}
const sameTextNext = dash.applyFounderOps(structuredClone(historyBase), [{ id: 'same-text-next', op: 'setNext', target: 'nextAction', value: { text: '舊動作', date: '2026-12-10', milestoneId: 'm' }, at }]).company.nextExternalAction;
ok('setNext 文字不變只改日期仍清除待更新及舊依據', sameTextNext.text === '舊動作' && sameTextNext.date === '2026-12-10' && !Object.hasOwn(sameTextNext, 'pendingUpdate') && !Object.hasOwn(sameTextNext, 'basisFrom') && sameTextNext.minutesSource?.id === 'minutes-old' && ['pendingUpdate', 'basisFrom'].every(field => sameTextNext.history.filter(h => h.field === field && h.to === null).length === 1));
const laterBase = structuredClone(historyBase);
laterBase.company.nextExternalAction.history.push({ at: '2026-12-31', by: 'zero', how: 'update', field: 'date', from: '2026-11-01', to: '2026-12-01', basisDate: '2026-12-31', basisAssumed: false, source: { kind: 'input', id: 'future' } });
laterBase.tasks[0].history = [{ at: '2026-12-31', by: 'zero', how: 'update', field: 'dueAt', from: '', to: '2026-12-01', basisDate: '2026-12-31', basisAssumed: false, source: { kind: 'input', id: 'future' } }];
laterBase.milestones[0].history = [{ at: '2026-12-31', by: 'zero', how: 'update', field: 'targetDate', from: '', to: '2026-12-01', basisDate: '2026-12-31', basisAssumed: false, source: { kind: 'input', id: 'future' } }];
const laterResult = dash.applyFounderOps(laterBase, [
  { id: 'later-next', at, op: 'reschedule', target: 'nextAction', value: { date: '2026-12-10' } },
  { id: 'later-due', at, op: 'setTaskDue', target: 'task', value: { date: '2026-12-10' } },
  { id: 'later-target', at, op: 'setTarget', target: 'm', value: { date: '2026-12-10' } }
]);
ok('直接寫入在已有較新依據時仍即時生效', laterResult.company.nextExternalAction.date === '2026-12-10' && laterResult.tasks[0].dueAt === '2026-12-10' && laterResult.milestones[0].targetDate === '2026-12-10' && [laterResult.company.nextExternalAction, laterResult.tasks[0], laterResult.milestones[0]].every(x => !x.history.at(-1).stale));
const data = path.join(out, 'data');
const DIR = Object.fromEntries(['ledger', 'company', 'asks', 'answers', 'inbox', 'replies', 'work'].map(k => [k, path.join(data, k)]));
DIR.data = data;
for (const dir of Object.values(DIR)) fs.mkdirSync(dir, { recursive: true });
const viewState = structuredClone(initial);
viewState.tasks = [{ id: 'recent', title: '近期', status: 'cancelled', cancelledAt: '2026-11-07', owner: 'founder' }, { id: 'old', title: '較早', status: 'cancelled', cancelledAt: '2026-11-06', owner: 'founder' }];
viewState.milestones = [{ id: 'arch', short: '已停做', state: 'active', pathStatus: 'confirmed', archivedAt: '2026-11-10', archivedBy: 'founder' }, { id: 'live', short: '進行中', state: 'active', pathStatus: 'confirmed' }];
fs.writeFileSync(path.join(DIR.ledger, 'state.json'), JSON.stringify(viewState));
const view = dash.dashboardState(DIR, { now: new Date('2026-11-13T12:00:00Z') });
ok('七日內保留取消工作', view.tasks.some(t => t.id === 'recent' && t.recentlyCancelled) && !view.tasks.some(t => t.id === 'old'));
ok('停做里程碑保留但不計入進度', view.milestones.some(m => m.id === 'arch' && m.archivedBy === 'founder' && m.archivedAt) && view.parallel.count === 1 && view.metrics.quarter.total === 1);
const dashboardCases = structuredClone(viewState);
dashboardCases.pathOptions = [{ id: 'arch-option', status: 'open', branchFromMilestoneId: 'arch' }, { id: 'live-option', status: 'open', branchFromMilestoneId: 'live', extra: '保留' }, { id: 'missing-option', status: 'open', branchFromMilestoneId: 'missing' }, { id: 'closed-option', status: 'closed', branchFromMilestoneId: 'live' }];
dashboardCases.tasks = [
  { id: 'direct', title: '直接日期', status: 'cancelled', cancelledAt: '2026-11-12', owner: 'founder', history: [{ field: 'status', to: 'cancelled', at: '2026-11-11' }] },
  { id: 'historical', title: '歷史日期', status: 'cancelled', owner: 'founder', history: [{ field: 'status', to: 'cancelled', at: '2026-11-09' }, { field: 'status', to: 'active', at: '2026-11-10' }, { field: 'status', to: 'cancelled', at: '2026-11-11' }, { field: 'title', to: 'cancelled', at: '2026-11-12' }] },
  { id: 'active', title: '未取消', status: 'active', cancelledAt: '2026-11-12', owner: 'founder', history: [{ field: 'status', to: 'cancelled', at: '2026-11-11' }] },
  { id: 'undated', title: '沒有日期', status: 'cancelled', owner: 'founder' }
];
fs.writeFileSync(path.join(DIR.ledger, 'state.json'), JSON.stringify(dashboardCases));
const dashboardView = dash.dashboardState(DIR, { now: new Date('2026-11-13T12:00:00Z') });
ok('停做里程碑的路線建議不交出，正常及找不到里程碑的照交', JSON.stringify(dashboardView.options) === JSON.stringify(dashboardCases.pathOptions.slice(1, 3)));
ok('取消工作優先帶原有日期', dashboardView.tasks.find(t => t.id === 'direct')?.cancelledAt === '2026-11-12');
ok('取消工作取最後一筆取消狀態歷史日期', dashboardView.tasks.find(t => t.id === 'historical')?.cancelledAt === '2026-11-11');
ok('未取消工作不帶取消日期', !!dashboardView.tasks.find(t => t.id === 'active') && !Object.hasOwn(dashboardView.tasks.find(t => t.id === 'active'), 'cancelledAt'));
ok('沒有日期的取消工作維持原有篩選', !dashboardView.tasks.some(t => t.id === 'undated'));
const calendarState = { tasks: [{ id: 'c1', title: '已取消的見面', status: 'cancelled', cancelledAt: '2026-11-12T09:00:00+00:00', owner: 'founder', dueAt: '2026-11-15' }, { id: 'c2', title: '已取消而已逾期', status: 'cancelled', cancelledAt: '2026-11-12T09:00:00+00:00', owner: 'founder', dueAt: '2026-11-10' }, { id: 'live', title: '仍要做', status: 'planned', owner: 'founder', dueAt: '2026-11-17' }], milestones: [{ id: 'm', short: '站', state: 'active', pathStatus: 'confirmed', order: 1 }] };
fs.writeFileSync(path.join(DIR.ledger, 'state.json'), JSON.stringify(calendarState));
const cal = dash.dashboardState(DIR, { now: new Date('2026-11-13T12:00:00') });
ok('取消工作不進日程及月曆，仍在最近取消', ['c1', 'c2'].every(id => cal.tasks.some(t => t.id === id && t.recentlyCancelled) && !cal.schedule.some(t => t.taskId === id) && !cal.calendar.items.some(t => t.taskId === id)) && cal.schedule.some(t => t.taskId === 'live'));
const viewOps = [
  { id: 'cancel-id', at, op: 'taskCancel', target: 't', value: { status: 'cancelled' } },
  { id: 'drop-id', at, op: 'assumptionDrop', target: 'a', value: { status: 'dropped' } },
  { id: 'archive-id', at, op: 'milestoneArchive', target: 'm', value: {} }
];
fs.writeFileSync(path.join(DIR.ledger, 'state.json'), JSON.stringify(initial));
fs.writeFileSync(path.join(DIR.ledger, 'founder-ops.json'), JSON.stringify(viewOps));
const replayView = dash.dashboardState(DIR, { now: new Date('2026-11-13T12:00:00') });
ok('待合併的取消、放棄及停做各帶操作編號', replayView.tasks.find(t => t.id === 't')?.opId === 'cancel-id' && replayView.assumptions.list.find(a => a.id === 'a')?.opId === 'drop-id' && replayView.milestones.find(m => m.id === 'm')?.opId === 'archive-id');
fs.writeFileSync(path.join(DIR.ledger, 'founder-ops.json'), '[]');
const cancelNext = { id: 'cancel-next', at, op: 'cancelNext', target: 'nextAction', value: {} };
const restoreNext = { id: 'restore-next', at: '2026-11-13T10:05:00+00:00', op: 'restore', target: 'nextAction', value: { of: 'cancelNext', opId: cancelNext.id, cancelledAt: at } };
const nextBase = { company: { nextExternalAction: { text: '打電話' } } };
for (const [name, value] of [['reschedule', { date: '2026-12-03' }], ['cancelNext', {}], ['setNext', { text: '寄報價' }]]) {
  const result = dash.applyFounderOps(nextBase, [{ id: name, at, op: name, target: 'nextAction', value }]).company.nextExternalAction;
  ok(name + ' 依據日期及操作時間', result.history?.at(-1)?.basisDate === '2026-11-13' && result.history.at(-1).basisAssumed === false && result.founderUpdatedAt === at && (name !== 'cancelNext' || result.cancelledAt === at));
}
// 重設已取消的同一句，須恢復動作並保留正確歷史。
{
  const base = { company: { nextExternalAction: { text: '寄報價給工房丙', milestoneId: '' } } };
  const setup = { id: 'revive-setup', at, op: 'setNext', target: 'nextAction', value: { text: '寄報價給工房丙' } };
  const cancelled = dash.applyFounderOps(base, [setup, { id: 'revive-cancel', at, op: 'cancelNext', target: 'nextAction', value: {} }]);
  const reset = (id, value) => dash.applyFounderOps(cancelled, [{ id, at, op: 'setNext', target: 'nextAction', value }]).company.nextExternalAction;
  const withoutDate = reset('revive-no-date', { text: '寄報價給工房丙' });
  const cleared = withoutDate.history.filter(h => h.source?.id === 'revive-no-date' && h.field === 'cancelledAt' && h.to === null);
  const unchanged = withoutDate.history.filter(h => h.field === 'text' && h.from === h.to);
  ok('取消後同句重設不帶日期：清除取消及保留歷史', !Object.hasOwn(withoutDate, 'cancelledAt') && cleared.length === 1 && cleared[0].by === 'founder' && unchanged.length === 1 && unchanged[0].by === 'founder');
  const withDate = reset('revive-date', { text: '寄報價給工房丙', date: '2026-12-10' });
  ok('取消後同句重設帶新日期', !Object.hasOwn(withDate, 'cancelledAt') && withDate.date === '2026-12-10');
  const dateOnly = dash.applyFounderOps(base, [{ id: 'same-date-only', at, op: 'setNext', target: 'nextAction', value: { text: '寄報價給工房丙', date: '2026-12-10' } }]).company.nextExternalAction;
  ok('未取消時同句改日期不新增取消歷史', dateOnly.date === '2026-12-10' && !dateOnly.history.some(h => h.field === 'cancelledAt'));
}
// 同句重設以表單日期為準；先建立一筆文字未改動的既有歷史。
{
  const base = { company: { nextExternalAction: { text: '寄報價', milestoneId: '', date: '2026-11-20' } } };
  const set = (id, value) => ({ id, at, op: 'setNext', target: 'nextAction', value });
  const prior = dash.applyFounderOps(base, [set('date-form-setup', { text: '寄報價', date: '2026-11-20' })]);
  const cleared = dash.applyFounderOps(prior, [set('date-form-clear', { text: '寄報價' })]).company.nextExternalAction;
  const dateHistory = cleared.history.filter(h => h.source?.id === 'date-form-clear' && h.field === 'date');
  const unchanged = cleared.history.filter(h => h.field === 'text' && h.from === '寄報價' && h.to === '寄報價');
  ok('同句不填日期：刪除舊日期並保留文字未改動歷史', !Object.hasOwn(cleared, 'date') && dateHistory.length === 1 && dateHistory[0].from === '2026-11-20' && dateHistory[0].to === null && unchanged.length === 1 && unchanged[0].source?.id === 'date-form-setup');
  const changed = dash.applyFounderOps(prior, [set('date-form-change', { text: '寄報價', date: '2026-12-10' })]).company.nextExternalAction;
  const changedHistory = changed.history.filter(h => h.source?.id === 'date-form-change' && h.field === 'date');
  ok('同句填新日期：更新日期並記一筆歷史', changed.date === '2026-12-10' && changedHistory.length === 1 && changedHistory[0].from === '2026-11-20' && changedHistory[0].to === '2026-12-10');
}
const nextRestored = dash.applyFounderOps(nextBase, [cancelNext, restoreNext]);
ok('取消下一步後可還原', !nextRestored.company.nextExternalAction.cancelledAt && nextRestored.company.nextExternalAction.founderUpdatedAt === restoreNext.at);
ok('還原下一步記錄操作日', nextRestored.company.nextExternalAction.history.at(-1).basisDate === '2026-11-13' && nextRestored.company.nextExternalAction.history.at(-1).basisAssumed === false && JSON.parse(JSON.stringify(nextRestored.company.nextExternalAction.history.at(-1))).to === null);
const undated = dash.applyFounderOps(nextBase, [{ id: 'undated', op: 'cancelNext', target: 'nextAction', value: {} }]).company.nextExternalAction.history.at(-1);
ok('缺操作時間不以執行日作確實依據', undated.basisDate === '' && undated.basisAssumed === true);
const nextChanged = dash.applyFounderOps({ company: { nextExternalAction: { text: 'Zero 新動作' } } }, [restoreNext]);
ok('下一步被替換後不套用還原', nextChanged.company.nextExternalAction.text === 'Zero 新動作' && !nextChanged.company.nextExternalAction.founderUpdatedAt);

const undoBase = { milestones: [{ id: 'm1', state: 'done', pathStatus: 'confirmed', order: 1 }, { id: 'm2', state: 'not_started', pathStatus: 'confirmed', order: 2 }, { id: 'other', state: 'active', pathStatus: 'confirmed', order: 2, lineId: 'other' }], tasks: [{ id: 'keep', milestoneId: 'm2', status: 'active' }] };
const runSource = fs.readFileSync(path.join(proto, 'run.mjs'), 'utf8');
const startActive = runSource.indexOf('const INPROG ='), endActive = runSource.indexOf('function secondProblem(', startActive);
if (startActive < 0 || endActive < 0) throw new Error('找不到站點自動啟動函數');
const { activeMilestones } = await import(pathToFileURL(path.join(proto, 'sync-ops.mjs')).href);
const activeContext = vm.createContext({ activeMilestones });
vm.runInContext(runSource.slice(startActive, endActive) + '\nthis.ensureActive = ensureActive;', activeContext);
activeContext.ensureActive(undoBase.milestones);
ok('完成第一站後下一站自動進行中', undoBase.milestones[1].state === 'active');
const undone = dash.applyFounderOps(undoBase, [{ id: 'undone', op: 'milestoneUndone', target: 'm1', at }]);
ok('撤回完成後下一站回到未開始，保留工作及其他路線', undone.milestones[0].state === 'active' && undone.milestones[1].state === 'not_started' && undone.milestones[2].state === 'active' && JSON.stringify(undone.tasks) === JSON.stringify(undoBase.tasks) && undone.milestones[1].history.filter(h => h.by === 'system' && h.how === 'state' && h.source?.kind === 'op' && h.source.id === 'undone').length === 1);
const parallelBase = structuredClone(undoBase); parallelBase.milestones[1].parallelConfirmedAt = at;
const parallel = dash.applyFounderOps(parallelBase, [{ id: 'parallel', op: 'milestoneUndone', target: 'm1', at }]);
ok('已確認並行的下一站保持進行中', parallel.milestones[1].state === 'active' && !parallel.milestones[1].history);
for (const state of ['waiting', 'blocked']) {
  const r = dash.applyFounderOps({ milestones: [{ id: 'm1', state: 'done', pathStatus: 'confirmed', order: 1 }, { id: 'm2', state, pathStatus: 'confirmed', order: 2 }] }, [{ id: 'undo-' + state, op: 'milestoneUndone', target: 'm1', at }]);
  ok('撤回完成令下一站由 ' + state + ' 回到未開始', r.milestones[0].state === 'active' && r.milestones[1].state === 'not_started' && r.milestones[1].history.some(h => h.by === 'system' && h.from === state));
}
const itemOps = await import(pathToFileURL(path.join(proto, 'item-ops.mjs')).href);
const NAMES = createRequire(import.meta.url)(path.join(proto, 'names.js'));
const part = (a, b) => runSource.slice(runSource.indexOf(a), runSource.indexOf(b, runSource.indexOf(a)));
function mergeRestore(state, op) {
  let saved = structuredClone(state);
  const ctx = vm.createContext({ fs: { rmSync() {} }, path, createRequire, moduleUrl: pathToFileURL(path.join(proto, 'run.mjs')).href, readListStrict: () => [op], loadState: () => structuredClone(saved), saveState: s => { saved = structuredClone(s); }, mergeMoneyOps: () => ({ ok: true }), mergeCanvasOps: () => ({ ok: true, skipped: [] }), applyFounderOps: dash.applyFounderOps, applyShellOps: s => s, NAMES, U: NAMES.ui, DIR: {}, loadPack: () => null, clip: (x, n) => String(x || '').slice(0, n), localIso: () => at, log() {}, pushEvent: (s, e) => s.events.push(e), noteFounderInput() {}, applyFounderInput: s => s, healthOf: s => (s.health = s.health || {}) });
  vm.runInContext(part('function founderEventTitle(', 'const founderOpsBatchTime') + part('export function mergeFounderOpsBatch(', 'function mergeFounderOps()').replace('export function', 'function').replaceAll('import.meta.url', 'moduleUrl') + '\nthis.merge = mergeFounderOpsBatch;', ctx);
  ctx.merge('batch.json'); return saved;
}
const renamed = dash.applyFounderOps({ tasks: [{ id: 't', title: '原名', status: 'active', owner: 'founder' }], events: [] }, [{ id: 'op1', at, op: 'taskRetitle', target: 't', value: { title: '新名' } }]);
const restoreRace = { id: 'op2', at: '2026-11-13T10:05:00+00:00', op: 'restore', target: 't', value: { of: 'taskRetitle', opId: 'op1' } };
const zeroChanged = itemOps.applyChange(renamed, { kind: 'todo', id: 't', how: 'correct', set: { title: 'Zero 改的名' }, source: { kind: 'run', id: 'R1' }, by: 'zero' }, { now: '2026-11-13T10:06:00+00:00' }).state;
const failedRestore = mergeRestore(zeroChanged, restoreRace), successfulRestore = mergeRestore(renamed, restoreRace);
ok('合併時已改欄位保留新值並記失敗及 affected、opId', failedRestore.tasks[0].title === 'Zero 改的名' && failedRestore.events[0].title === NAMES.ui.f02RestoreFailed && failedRestore.events[0].affected?.length > 0 && failedRestore.events[0].opId === 'op2');
ok('成功還原的時間線帶 opId', successfulRestore.tasks[0].title === '原名' && successfulRestore.events[0].title === NAMES.ui.f02Restored && successfulRestore.events[0].opId === 'op2');

if (portText) {
  const port = Number(portText);
  if (!Number.isInteger(port) || port < 1 || port > 65535 || !adapter) throw new Error('伺服器測試須提供有效的整數埠及假轉接器');
  await new Promise((resolve, reject) => { const probe = net.createServer(); probe.once('error', reject); probe.listen(port, '127.0.0.1', () => probe.close(resolve)); });
  const serverData = path.join(out, 'server'), base = 'http://127.0.0.1:' + port;
  seedCompany(serverData, proto);
  const ledger = path.join(serverData, 'ledger'); fs.mkdirSync(ledger, { recursive: true });
  const serverState = structuredClone(initial);
  serverState.company.nextExternalAction = { text: '打電話', milestoneId: '' };
  serverState.milestones.push({ id: 'proposal', short: '建議', state: 'not_started', pathStatus: 'proposed' });
  serverState.milestones.push({ id: 'archived', short: '已停做', state: 'not_started', pathStatus: 'confirmed', archivedAt: '2026-11-12' });
  fs.writeFileSync(path.join(ledger, 'state.json'), JSON.stringify(serverState));
  fs.writeFileSync(path.join(ledger, '.lock'), String(process.pid));
  await certifyDirect(serverData, proto, adapter);
  const child = spawn(process.execPath, [path.join(proto, 'server.mjs'), '--port', String(port)], { cwd: proto, env: { ...process.env, SOS_DATA: serverData, SOS_ADAPTER: adapter, SOS_NO_OPEN: '1' }, stdio: 'ignore', windowsHide: true });
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const post = async (op, target, value) => { const r = await fetch(base + '/api/founder-op', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify({ op, target, value }) }); return { status: r.status, body: await r.json() }; };
  try {
    let ready = false; for (let i = 0; i < 80 && !ready; i++) {
      const listeners = spawnSync('netstat', ['-ano', '-p', 'tcp'], { encoding: 'utf8' }).stdout.split(/\r?\n/).filter(line => line.includes(':' + port + ' ') && /LISTENING/.test(line));
      if (listeners.length && !listeners.every(line => line.trim().split(/\s+/).at(-1) === String(child.pid))) throw new Error('伺服器埠不屬於本測試程序');
      if (listeners.length) { try { ready = (await fetch(base + '/api/health')).ok; } catch {} }
      if (!ready) await sleep(250);
    }
    if (!ready) throw new Error('伺服器未就緒');
    await usePass(base);
    for (const [name, target, value] of cases) {
      const bad = await post(name, '不存在', value); ok(name + ' 拒絕不存在的目標', bad.status === 400);
      // 每次還原，避免前一項改動影響下一項的前置條件。
      if (name === 'milestoneRestore') { const setup = await post('milestoneArchive', target, {}); ok('停做供取回', setup.status === 202); }
      const good = await post(name, target, value); ok(name + ' 接受並回操作編號及 affected', good.status === 202 && typeof good.body.op?.id === 'string' && Array.isArray(good.body.affected) && good.body.affected.length === 0);
      if (good.body.op?.id) { const undo = await post('restore', target, { of: name, opId: good.body.op.id }); ok(name + ' 可還原及回 affected', undo.status === 202 && Array.isArray(undo.body.affected) && undo.body.affected.length === 0); }
    }
    const resetMilestone = await post('milestoneRestore', 'm', {});
    ok('取回里程碑供無編號還原測試', resetMilestone.status === 202);
    for (const [name, target, value] of [['assumptionDrop', 'a', { status: 'dropped' }], ['taskCancel', 't', { status: 'cancelled' }], ['milestoneArchive', 'm', {}]]) {
      const stopped = await post(name, target, value);
      const restored = await post('restore', target, { of: name, opId: null });
      ok(name + ' 沒有操作編號可取回', stopped.status === 202 && restored.status === 202);
    }
    const noId = await post('restore', 't', { of: 'taskRetitle', opId: null });
    ok('一般改名沒有操作編號拒絕', noId.status === 400 && noId.body.error === 'needOpId');
    const proposal = await post('milestoneArchive', 'proposal', {}); ok('未確認里程碑不可停做', proposal.status === 400);
    const first = await post('taskRetitle', 't', { title: '第一個名稱' });
    await post('taskRetitle', 't', { title: '第二個名稱' });
    const conflict = await post('restore', 't', { of: 'taskRetitle', opId: first.body.op?.id });
    ok('其後改動時回 409 和 affected', conflict.status === 409 && conflict.body.error === 'changed' && conflict.body.affected?.[0]?.why === 'changed');
    const invalidRestore = await post('restore', 't', { of: 'setTaskDue', opId: 'missing' }); ok('redo 操作不可經 restore 還原', invalidRestore.status === 400);
    const archivedTarget = await post('setTarget', 'archived', { date: '' }), archivedNext = await post('setNext', 'nextAction', { text: '新動作', milestoneId: 'archived' });
    ok('不可為已停做里程碑定目標日', archivedTarget.status === 400 && archivedTarget.body.error === 'invalid');
    ok('下一步不可掛已停做里程碑', archivedNext.status === 400 && archivedNext.body.error === 'invalid');
    const noNextId = await post('restore', 'nextAction', { of: 'cancelNext' });
    ok('還原下一步缺編號返回訊息', noNextId.status === 400 && noNextId.body.error === 'needOpId' && !!noNextId.body.message);
    const cancelled = await post('cancelNext', 'nextAction', {}), restored = await post('restore', 'nextAction', { of: 'cancelNext', opId: cancelled.body.op?.id });
    ok('取消下一步後可經伺服器還原', cancelled.status === 202 && restored.status === 202 && Array.isArray(restored.body.affected));
    const cancelledAgain = await post('cancelNext', 'nextAction', {});
    const queueFile = path.join(ledger, 'founder-ops.json'), queue = JSON.parse(fs.readFileSync(queueFile, 'utf8'));
    const diskState = JSON.parse(fs.readFileSync(path.join(ledger, 'state.json'), 'utf8'));
    diskState.company.nextExternalAction = { text: 'Zero 新動作' }; (diskState.events = diskState.events || []).push({ founderOp: 'cancelNext', opId: cancelledAgain.body.op.id, at: cancelledAgain.body.op.at });
    fs.writeFileSync(path.join(ledger, 'state.json'), JSON.stringify(diskState)); fs.writeFileSync(queueFile, JSON.stringify(queue.filter(op => ![cancelled.body.op.id, restored.body.op.id, cancelledAgain.body.op.id].includes(op.id))));
    const changedNext = await post('restore', 'nextAction', { of: 'cancelNext', opId: cancelledAgain.body.op.id });
    ok('Zero 換了下一步後還原回 409 及 affected', changedNext.status === 409 && changedNext.body.error === 'changed' && changedNext.body.affected?.[0]?.kind === 'nextAction');
  } finally { child.kill(); }
} else console.log('伺服器測試未執行（未指定埠）');
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
if (results.some(v => !v)) process.exitCode = 1;
