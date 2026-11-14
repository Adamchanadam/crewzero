import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

const [, , PROTO, OUT] = process.argv;
if (!PROTO || !OUT) throw new Error('Expected {proto} {out}');
fs.mkdirSync(OUT, { recursive: true });
const modulePath = path.resolve(PROTO, 'form-type.mjs');
const mod = await import(pathToFileURL(modulePath).href);
const { zeroFormType, routeOf, legacyFormType, reroutePlan } = mod;
let passed = 0, total = 0;
function freeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}
function test(name, fn) {
  total++;
  try { fn(); passed++; console.log(`PASS ${name}`); }
  catch (error) { console.log(`FAIL ${name}: ${error.message}`); }
}

test('exports and imports', () => {
  assert.deepEqual(Object.keys(mod).sort(), ['legacyFormType', 'reroutePlan', 'routeOf', 'zeroFormType']);
  const source = fs.readFileSync(modulePath, 'utf8');
  assert.deepEqual([...source.matchAll(/^import\s+[^;]+\s+from\s+['"]([^'"]+)['"]/gm)].map(m => m[1]), ['node:module']);
  assert.deepEqual([...source.matchAll(/\brequire\(\s*['"]([^'"]+)['"]\s*\)/g)].map(m => m[1]), ['./schema.js']);
  assert.doesNotMatch(source, /\bimport\s*\(/);
});
for (const type of ['happened', 'minutes', 'receipt', 'doc', 'ask', 'plan', 'other']) {
  test(`zero accepts ${type}`, () => assert.equal(zeroFormType(freeze({ formType: type })), type));
}
for (const value of ['debrief', 'interview', 'unknown', 1, null, {}, ['ask']]) {
  test(`zero rejects ${JSON.stringify(value)}`, () => assert.equal(zeroFormType(freeze({ formType: value })), ''));
}
test('zero reads only top-level and handles absent input', () => {
  assert.equal(zeroFormType(freeze({ nested: { formType: 'ask' } })), '');
  assert.equal(zeroFormType(null), '');
});
for (const [type, via] of Object.entries({ happened: 'event', minutes: 'event', receipt: 'doc', doc: 'doc', ask: 'adhoc', plan: 'order', other: 'event', debrief: 'event', interview: 'event', unknown: 'event' })) {
  test(`route ${type}`, () => assert.equal(routeOf(type), via));
}
for (const [input, expected] of [
  [{ via: 'event', minutes: { text: 'x' } }, 'minutes'], [{ via: 'event' }, 'happened'],
  [{ via: 'doc' }, 'doc'], [{ via: 'adhoc' }, 'ask'], [{ via: 'order' }, 'plan'],
  [{ via: 'debrief' }, 'debrief'], [{ kind: 'interview', via: 'event' }, 'interview'],
  [{ via: 'unknown' }, ''],
]) test(`legacy ${expected || 'unknown'}`, () => assert.equal(legacyFormType(freeze(input)), expected));
test('founder selection wins', () => assert.deepEqual(reroutePlan(freeze({ via: 'event', formType: 'happened', formTypeBy: 'founder' }), 'ask'), { reroute: false, via: 'event', formType: 'happened', formTypeBy: 'founder', correction: null }));
for (const [name, input, expectedType, expectedBy] of [
  ['interview', { kind: 'interview', via: 'event' }, 'interview', 'founder'],
  ['debrief', { via: 'debrief' }, 'debrief', 'founder'],
  ['legacy event', { via: 'event', minutes: { text: 'x' } }, 'minutes', 'founder'],
  ['legacy explicit type', { via: 'event', formType: 'other' }, 'other', 'founder'],
  ['founder without type', { via: 'event', formTypeBy: 'founder' }, 'happened', 'founder'],
  ['interview marked zero', { kind: 'interview', via: 'event', formTypeBy: 'zero' }, 'interview', 'zero'],
  ['debrief marked zero', { via: 'debrief', formTypeBy: 'zero' }, 'debrief', 'zero'],
  ['other provenance', { via: 'event', formType: 'other', formTypeBy: 'other' }, 'other', 'other'],
]) test(`preserve ${name}`, () => assert.deepEqual(reroutePlan(freeze(input), 'ask'), { reroute: false, via: input.via, formType: expectedType, formTypeBy: expectedBy, correction: null }));
for (const value of ['', 'ASK', 'debrief', 42, null]) {
  test(`pending rejects ${JSON.stringify(value)}`, () => assert.deepEqual(reroutePlan(freeze({ via: 'event', formType: '', formTypeBy: 'zero' }), value), { reroute: false, via: 'event', formType: 'happened', formTypeBy: 'zero', correction: null }));
}
test('ask reroutes with actual empty previous type', () => assert.deepEqual(reroutePlan(freeze({ via: 'event', formType: '', formTypeBy: 'zero' }), 'ask'), { reroute: true, via: 'adhoc', formType: 'ask', formTypeBy: 'zero', correction: { how: 'type', by: 'zero', from: '', to: 'ask' } }));
test('plan reroutes with actual previous type', () => assert.deepEqual(reroutePlan(freeze({ via: 'event', formType: '', formTypeBy: 'zero', minutes: { text: 'x' } }), 'plan'), { reroute: true, via: 'order', formType: 'plan', formTypeBy: 'zero', correction: { how: 'type', by: 'zero', from: '', to: 'plan' } }));
for (const status of ['processed', 'withdrawn']) {
  test(`${status} preserves pending input`, () => assert.deepEqual(reroutePlan(freeze({ via: 'event', formType: '', formTypeBy: 'zero', status }), 'plan'), { reroute: false, via: 'event', formType: 'happened', formTypeBy: 'zero', correction: null }));
  test(`${status} preserves explicit type`, () => assert.deepEqual(reroutePlan(freeze({ via: 'event', formType: 'other', formTypeBy: 'zero', status }), 'ask'), { reroute: false, via: 'event', formType: 'other', formTypeBy: 'zero', correction: null }));
}
test('happened stays on current route', () => assert.deepEqual(reroutePlan(freeze({ via: 'event', formType: '', formTypeBy: 'zero' }), 'happened'), { reroute: false, via: 'event', formType: 'happened', formTypeBy: 'zero', correction: null }));
test('ask already on route', () => assert.deepEqual(reroutePlan(freeze({ via: 'adhoc', formType: 'ask', formTypeBy: 'zero' }), 'ask'), { reroute: false, via: 'adhoc', formType: 'ask', formTypeBy: 'zero', correction: null }));
test('plan already on route', () => assert.deepEqual(reroutePlan(freeze({ via: 'order', formType: 'plan', formTypeBy: 'zero' }), 'plan'), { reroute: false, via: 'order', formType: 'plan', formTypeBy: 'zero', correction: null }));
console.log(`${passed}/${total} passed`);
if (passed !== total) process.exitCode = 1;
