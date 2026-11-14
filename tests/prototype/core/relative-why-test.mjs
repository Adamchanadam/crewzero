import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { assertTestOut } from '../lib/out-guard.mjs';

const [proto, out] = process.argv.slice(2);
assertTestOut(out); fs.mkdirSync(out, { recursive: true });
const { isRelativeWhy, dateGate } = await import(pathToFileURL(path.join(path.resolve(proto), 'ledger-ops.mjs')).href);
const exchange = '按匯率換算後於 11 月 30 日前付款';
assert.equal(isRelativeWhy(exchange), false);
for (const why of ['由『下星期三』換算', '由「下星期三」換算']) assert.equal(isRelativeWhy(why), true);
// 工作票 87b：補充無引號的相對日期及非日期換算。
for (const why of ['由下星期換算', '由相對日期換算。']) assert.equal(isRelativeWhy(why), true);
for (const why of ['以美元按匯率換算為港元', '對方說月底前交，由收到日推算']) assert.equal(isRelativeWhy(why), false);
for (const why of ['', '由『』換算', '由「」換算']) assert.equal(isRelativeWhy(why), false);
const state = { inputs: [], tasks: [{ id: 't', title: '付款', dueAt: '2026-12-30', basisDate: '2026-10-01' }], company: {} };
const follow = why => ({ kind: 'followUp', sameAsTask: 't', action: '付款', date: '2026-12-01', asOf: '2026-11-01', sourceQuote: '11 月 1 日付款', why });
const ordinary = follow(exchange), relative = follow('由『下星期三』換算');
const assumed = dateGate(state, { id: 'in', dateAssumed: true }, [ordinary, relative]);
assert(assumed.items.some(item => item.action === '付款' && item.why === exchange));
assert(assumed.dropped.some(row => row.item === relative && row.reason === 'relative'));
const dated = dateGate(state, { id: 'in', eventDate: '2026-11-15' }, [ordinary]);
assert.equal(dated.items[0].dated.basisDate, '2026-11-01');
// 工作票 87d：長引號、由於與沒有事件日期的相對日期。
const longQuotedWhy = '由『下個星期三下午三時』換算';
assert.equal(isRelativeWhy(longQuotedWhy), true);
for (const why of ['由於匯率換算後金額為 500 元', '由於成本上升按匯率換算', '這是換算後的金額']) assert.equal(isRelativeWhy(why), false);
const longRelative = follow(longQuotedWhy);
const noEventDate = dateGate(state, { id: 'in', dateAssumed: true }, [longRelative]);
assert(noEventDate.dropped.some(row => row.item === longRelative && row.reason === 'relative'));
assert(!noEventDate.items.includes(longRelative));
console.log('工作票 87：純函數及日期閘門通過');
console.log('1/1 passed');
