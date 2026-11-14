// 核對記下新進展時的對象編號；暫存只准放在指定資料夾。
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { seedCompany, certifyDirect, usePass } from '../lib/testkit.mjs';

const [PROTO, OUT, PORT_TEXT, ADAPTER] = process.argv.slice(2);
if (!PROTO || !OUT || !PORT_TEXT || !ADAPTER) throw new Error('Expected: <proto> <out> <port> <fake>');
const output = path.resolve(OUT);
if (fs.existsSync(output)) throw new Error('Output already exists');
fs.mkdirSync(output, { recursive: true });
const DATA = path.join(output, 'data'), LEDGER = path.join(DATA, 'ledger');
const PORT = Number(PORT_TEXT), BASE = 'http://127.0.0.1:' + PORT;
const results = [];
const ok = (name, pass, info = '') => results.push({ name, pass: !!pass, info });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const writeJSON = (file, value) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(value, null, 2)); };
seedCompany(DATA, PROTO);
const page = JSON.parse(fs.readFileSync(path.join(DATA, 'company', 'page.json'), 'utf8'));
writeJSON(path.join(LEDGER, 'confirmed.json'), { company: page.company.name, pageId: page.page.id, confirmedAt: new Date().toISOString(), order: page.path.milestones.map(item => item.id), values: {}, edits: [] });
writeJSON(path.join(LEDGER, 'state.json'), { schemaVersion: 1, intake: { state: 'complete' }, tasks: [], events: [], milestones: [], interviews: { applied: {} }, company: { name: 'Test', initials: 'T', actors: [
  { id: 'pr-a1', name: 'Lee A', label: 'Lee A', kind: 'customer' },
  { id: 'pr-a2', name: 'Lee B', label: 'Lee B', kind: 'customer' },
  ...['pr-a3', 'pr-a4', 'pr-a5', 'pr-a6'].map(id => ({ id, name: id, label: id, kind: 'customer' })),
  { id: 'pr-old', name: 'Lee Old', label: 'Lee Old', kind: 'customer', mergedInto: 'pr-a1' }
] } });
fs.writeFileSync(path.join(LEDGER, '.lock'), String(process.pid));
await certifyDirect(DATA, PROTO, ADAPTER);
const server = spawn(process.execPath, [path.join(PROTO, 'server.mjs'), '--port', String(PORT)], { cwd: PROTO, env: { ...process.env, SOS_DATA: DATA, SOS_ADAPTER: ADAPTER, SOS_NO_OPEN: '1' }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
server.stdout.resume(); server.stderr.resume();
async function ready() {
  for (let i = 0; i < 80; i++) { try { if ((await fetch(BASE + '/api/health')).ok) return true; } catch { } await sleep(250); }
  return false;
}
async function submit(text, extra = {}) {
  const response = await fetch(BASE + '/api/intake', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: BASE }, body: JSON.stringify({ kind: 'note', type: 'event', text, date: '2026-11-06', ...extra }) });
  let json = null; try { json = await response.json(); } catch { }
  return { code: response.status, json };
}
function metadata(id) {
  if (typeof id !== 'string' || !/^[\w-]+$/.test(id)) return null;
  try {
    const text = fs.readFileSync(path.join(DATA, 'founder', 'inbox', id + '-note-event.md'), 'utf8');
    const match = /```json\s*\n([^\n]+)\n```/.exec(text);
    return match ? JSON.parse(match[1]) : null;
  } catch { return null; }
}
try {
  if (!await ready()) throw new Error('Server did not become ready');
  await usePass(BASE);
  const selected = await submit('selected actor', { aboutActorIds: ['pr-a1'] });
  const selectedMeta = metadata(selected.json?.id);
  ok('selected actor is saved', selected.code === 202 && JSON.stringify(selectedMeta?.aboutActorIds) === JSON.stringify(['pr-a1']), { selected, selectedMeta });
  const omitted = await submit('no actor');
  const omittedMeta = metadata(omitted.json?.id);
  ok('omitted actor is not saved', omitted.code === 202 && omittedMeta !== null && !Object.hasOwn(omittedMeta, 'aboutActorIds'), { omitted, omittedMeta });
  const five = await submit('five actors', { aboutActorIds: ['pr-a1', 'pr-a2', 'pr-a3', 'pr-a4', 'pr-a5'] });
  ok('five actors are saved', five.code === 202 && JSON.stringify(metadata(five.json?.id)?.aboutActorIds) === JSON.stringify(['pr-a1', 'pr-a2', 'pr-a3', 'pr-a4', 'pr-a5']), five);
  const invalid = [
    ['unknown', ['pr-missing']], ['merged', ['pr-old']], ['empty', []],
    ['six', ['pr-a1', 'pr-a2', 'pr-a3', 'pr-a4', 'pr-a5', 'pr-a6']],
    ['duplicate', ['pr-a1', 'pr-a1']], ['not an array', 'pr-a1'], ['null', null], ['non-string', [42]]
  ];
  for (const [name, value] of invalid) {
    const response = await submit('invalid ' + name, { aboutActorIds: value });
    ok('reject ' + name, response.code === 400 && response.json?.error === 'invalid' && typeof response.json?.message === 'string' && response.json.message.length > 0, response);
  }
  const first = await submit('same text for different actors', { aboutActorIds: ['pr-a1'] });
  const second = await submit('same text for different actors', { aboutActorIds: ['pr-a2'] });
  const firstMeta = metadata(first.json?.id), secondMeta = metadata(second.json?.id);
  ok('different actors are not treated as duplicates', first.code === 202 && second.code === 202 && first.json?.id !== second.json?.id && JSON.stringify(firstMeta?.aboutActorIds) === JSON.stringify(['pr-a1']) && JSON.stringify(secondMeta?.aboutActorIds) === JSON.stringify(['pr-a2']), { first, second, firstMeta, secondMeta });
  const ordered = await submit('same actors in different order', { aboutActorIds: ['pr-a1', 'pr-a2'] });
  const reversed = await submit('same actors in different order', { aboutActorIds: ['pr-a2', 'pr-a1'] });
  ok('actor order does not change duplicate detection', ordered.code === 202 && reversed.code === 202 && ordered.json?.id === reversed.json?.id && reversed.json?.duplicate === true, { ordered, reversed });
  const noActorFirst = await submit('same text without actors');
  const noActorSecond = await submit('same text without actors');
  ok('omitted actors retain duplicate detection', noActorFirst.code === 202 && noActorSecond.code === 202 && noActorFirst.json?.id === noActorSecond.json?.id && noActorSecond.json?.duplicate === true, { noActorFirst, noActorSecond });
} catch (error) {
  ok('test execution', false, String(error?.stack || error));
} finally {
  server.kill();
  const passed = results.filter(result => result.pass).length;
  for (const result of results) console.log((result.pass ? 'PASS ' : 'FAIL ') + result.name + (result.pass ? '' : ' ' + JSON.stringify(result.info)));
  console.log(`${passed}/${results.length} passed`);
  process.exitCode = passed === results.length ? 0 : 1;
}
