// 下一個對外動作替換的純函數測試；輸出資料夾必須使用新名稱。
// 用法：node next-action-lib-test.mjs <原型資料夾> <新輸出資料夾>
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { assertTestOut } from '../lib/out-guard.mjs';

const [proto, output] = process.argv.slice(2), out = assertTestOut(output);
if (!proto || fs.existsSync(out)) throw new Error('需要原型資料夾及全新輸出資料夾');
fs.mkdirSync(out, { recursive: true });
const { replaceNextAction, NEXT_ACTION_CLEAR, NEXT_ACTION_ALWAYS_CLEAR } = await import(pathToFileURL(path.join(path.resolve(proto), 'next-action-lib.mjs')).href);
const options = { at: '2026-11-13T10:00:00Z', basisDate: '2026-11-13', basisAssumed: false, source: { kind: 'op', id: 'op-1' } };
const original = { id: 'next-1', createdAt: 'old', history: [{ field: 'text', to: '舊動作' }], text: '舊動作', milestoneId: 'm1', date: '2026-11-20', cancelledAt: '2026-11-12', pendingUpdate: true, basisFrom: 'in-old', minutesSource: { id: 'min-1', line: '舊紀錄' }, fromInput: 'in-1', actorIds: ['a'], prospectId: 'p', counterpartId: 'c', counterpartIds: ['c'], doneCounterpartIds: ['d'], waitFor: { actorId: 'a' }, updatedAt: 'old-update', basisDate: '2026-11-01', basisAssumed: true };
const results = [];
const ok = (name, pass) => { results.push(!!pass); console.log((pass ? 'PASS ' : 'FAIL ') + name); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
{
  const target = structuredClone(original), returned = replaceNextAction(target, { text: '新動作' }, options);
  ok('換新動作原地清除所有旁欄並逐欄記歷史', returned === target && NEXT_ACTION_CLEAR.every(field => !Object.hasOwn(target, field) && target.history.filter(h => h.field === field && same(h.from, original[field]) && h.to === null && same(h.source, options.source)).length === 1));
  ok('換新動作保留編號建立時間及原歷史並記結局', target.id === original.id && target.createdAt === original.createdAt && same(target.history[0], original.history[0]) && target.history.some(h => h.field === 'text' && h.from === '舊動作' && h.to === '新動作' && h.outcome === 'superseded') && target.basisDate === options.basisDate && target.basisAssumed === false);
}
{
  const target = structuredClone(original);
  replaceNextAction(target, { milestoneId: 'm2', text: original.text }, options);
  ok('只換里程碑保留其餘旁欄', NEXT_ACTION_CLEAR.filter(field => field !== 'milestoneId' && !NEXT_ACTION_ALWAYS_CLEAR.includes(field)).every(field => same(target[field], original[field])) && !target.history.some(h => h.field !== 'milestoneId' && !NEXT_ACTION_ALWAYS_CLEAR.includes(h.field) && NEXT_ACTION_CLEAR.includes(h.field)));
  ok('只換里程碑清除待更新及舊依據', NEXT_ACTION_ALWAYS_CLEAR.every(field => !Object.hasOwn(target, field) && target.history.filter(h => h.field === field && h.to === null).length === 1));
}
{
  const target = structuredClone(original);
  replaceNextAction(target, { date: '2026-12-10', text: '新動作' }, options);
  ok('新動作給出日期時保留新日期並記前後值', target.date === '2026-12-10' && target.history.some(h => h.field === 'date' && h.from === original.date && h.to === target.date));
}
{
  const target = structuredClone(original);
  replaceNextAction(target, { text: original.text, date: '2026-12-10' }, options);
  ok('文字不變只改日期時清除兩欄並各記一次歷史', target.date === '2026-12-10' && NEXT_ACTION_ALWAYS_CLEAR.every(field => !Object.hasOwn(target, field) && target.history.filter(h => h.field === field && same(h.from, original[field]) && h.to === null).length === 1) && same(target.minutesSource, original.minutesSource));
}
{
  const target = structuredClone(original);
  replaceNextAction(target, { text: '新動作' }, options);
  ok('文字改變時兩張清單重疊欄不重複記歷史', NEXT_ACTION_ALWAYS_CLEAR.every(field => target.history.filter(h => h.field === field).length === 1 && target.history.find(h => h.field === field).to === null));
}
{
  const target = structuredClone(original);
  replaceNextAction(target, { text: original.text, pendingUpdate: false, basisFrom: 'new' }, { ...options, recordUnchanged: true });
  ok('新值明示兩欄時保留並記錄新值', target.pendingUpdate === false && target.basisFrom === 'new' && NEXT_ACTION_ALWAYS_CLEAR.every(field => target.history.filter(h => h.field === field).length === 1));
}
{
  const target = { text: '原動作', history: [] };
  replaceNextAction(target, { text: '原動作' }, { ...options, recordUnchanged: true });
  ok('沒有其他變更時仍按設定記錄未改文字', target.history.length === 1 && target.history[0].field === 'text' && target.history[0].from === '原動作' && target.history[0].to === '原動作');
}
{
  const target = structuredClone(original), previous = target.history.length;
  replaceNextAction(target, { text: '新動作' }, options);
  const added = target.history.slice(previous);
  ok('預設創辦人寫入所有新增歷史', added.length > 1 && added.every(h => h.by === 'founder'));
}
{
  const target = { text: '原動作', history: [] };
  replaceNextAction(target, { text: '原動作' }, { ...options, recordUnchanged: true });
  ok('預設創辦人寫入未改動歷史', target.history.length === 1 && target.history[0].by === 'founder');
}
{
  const target = structuredClone(original), previous = target.history.length;
  replaceNextAction(target, { text: '新動作' }, { ...options, by: 'zero' });
  const added = target.history.slice(previous);
  ok('Zero 寫入所有新增歷史包括清除欄', added.length > 1 && NEXT_ACTION_CLEAR.every(field => added.some(h => h.field === field && h.to === null)) && added.some(h => h.field === 'text' && h.to === '新動作') && added.every(h => h.by === 'zero'));
}
{
  const target = { text: '原動作', history: [] };
  replaceNextAction(target, { text: '原動作' }, { ...options, by: 'zero', recordUnchanged: true });
  ok('Zero 寫入未改動歷史', target.history.length === 1 && target.history[0].field === 'text' && target.history[0].by === 'zero');
}
console.log(results.filter(Boolean).length + '/' + results.length + ' passed');
if (results.some(x => !x)) process.exitCode = 1;
