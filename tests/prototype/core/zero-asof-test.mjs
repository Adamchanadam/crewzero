// 核對 Zero 背景的資料截至。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { assertTestOut } from '../lib/out-guard.mjs';

const [PROTO, OUT] = process.argv.slice(2);
if (!PROTO || !OUT) throw Error('需要原型及輸出目錄');
assertTestOut(OUT);
fs.mkdirSync(OUT, { recursive: true });
const { zeroAsOf } = await import(pathToFileURL(path.resolve(PROTO, 'event-items.mjs')).href);
const now = '2026-11-14T12:34:56+00:00';
const items = Object.freeze([
  Object.freeze({ basisDate: '2026-01-01', basisAssumed: false }),
  Object.freeze({ basisDate: '2026-09-05' }),
  Object.freeze({ basisDate: '2026-12-01', basisAssumed: true }),
  Object.freeze({ basisDate: '2026-11-31' }),
  Object.freeze({ basisDate: '2027-02-29' }),
  Object.freeze({ basisDate: 'not-a-date' }),
  Object.freeze({})
]);
assert.deepEqual(zeroAsOf(items, { now }), { basisDate: '2026-09-05', generatedAt: now });
console.log('PASS 選取最新有效非假定日期，並保留產生時間');
assert.deepEqual(zeroAsOf([{ basisDate: '2026-11-14', basisAssumed: true }], { now }), { basisDate: '', generatedAt: now });
console.log('PASS 全部假定時日期為空');
assert.deepEqual(zeroAsOf([], { now }), { basisDate: '', generatedAt: now });
console.log('PASS 空清單時日期為空');
console.log('3/3 passed');
