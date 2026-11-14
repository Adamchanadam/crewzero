// 名單最近接觸、推進格位與生意大腦總覽的契約檢查。
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { freshTestOut } from '../lib/out-guard.mjs';

const [PROTO, OUT] = process.argv.slice(2);
if (!PROTO || !OUT) throw new Error('用法：node brain-contact-test.mjs <原型資料夾> <輸出資料夾>');
if (fs.existsSync(OUT)) throw new Error('輸出資料夾必須是全新路徑');
freshTestOut(OUT);
const brain = await import(pathToFileURL(path.resolve(PROTO, 'brain-lib.mjs')).href);
const { NAMES } = await import(pathToFileURL(path.resolve(PROTO, 'ask-lib.mjs')).href);
const results = [], ok = (name, pass) => results.push({ name, pass: !!pass });
const data = fs.mkdtempSync(path.join(OUT, 'data-'));
const DIR = { data, ledger: path.join(data, 'ledger'), company: path.join(data, 'company'), sandbox: path.join(data, 'sandbox') };
fs.mkdirSync(DIR.ledger); fs.mkdirSync(DIR.company);
const actor = (id, name, extra = {}) => ({ id, name, label: name, kind: 'partner', aliases: [], status: 'active', fromMilestoneIds: ['m1'], ...extra });
const base = { company: { actors: [actor('ac-a', '工房甲'), actor('ac-b', '工房乙')] }, milestones: [{ id: 'm1', short: '試做', state: 'not_started', pathStatus: 'confirmed' }], inputs: [], events: [], tasks: [] };
const event = { actor: 'founder', type: 'event', relatedIds: ['m1'], actorIds: ['ac-a'], at: '2026-11-10T10:00:00+00:00', title: '真實事件：工房甲試做開始' };
const rows = state => brain.pipelineOf(DIR, { state, today: '2026-11-13' }).prospects;
const byId = (list, id) => list.find(p => p.id === id);
const stages = list => list.map(p => [p.id, p.stage]);

const specific = rows({ ...base, events: [event] });
const a = byId(specific, 'ac-a'), b = byId(specific, 'ac-b');
ok('同一里程碑：甲的最近接觸為 11 月 10 日', a.lastContact?.date === '2026-11-10');
ok('同一里程碑：乙不會接收甲的事件', b.lastContact?.text !== '工房甲試做開始' && b.lastReal !== '工房甲試做開始' && b.lastAt === '');
ok('同一里程碑：甲的事件及日數一致', a.lastReal === '工房甲試做開始' && a.lastAt === event.at && a.gapDays === 3);
const { actorIds, ...oldEvent } = event;
for (const [label, legacy] of [['沒有對象編號', oldEvent], ['對象編號為空', { ...oldEvent, actorIds: [] }]]) {
  const contacts = rows({ ...base, events: [legacy] });
  ok('舊事件後備：' + label, contacts.every(p => p.lastContact?.date === '2026-11-10' && p.lastReal === '工房甲試做開始'));
}
const merged = rows({ ...base, company: { actors: [...base.company.actors, actor('ac-old', '舊工房甲', { mergedInto: 'ac-a' })] }, events: [{ ...event, relatedIds: [], actorIds: ['ac-old'] }] });
ok('已合併舊編號歸入最終對象', byId(merged, 'ac-a').lastContact?.date === '2026-11-10' && byId(merged, 'ac-b').lastReal === '');
const conflict = rows({ ...base, events: [{ ...event, relatedIds: ['m1', 'ac-b'] }] });
ok('明確對象編號優先於其他關聯對象', byId(conflict, 'ac-b').lastContact?.text !== '工房甲試做開始' && byId(conflict, 'ac-b').lastReal === '');
ok('事件情景的推進格位維持原值', JSON.stringify(stages(specific)) === JSON.stringify([['ac-a', 0], ['ac-b', 0]]));
const done = { ...base, milestones: [{ ...base.milestones[0], state: 'done' }] };
ok('沒有事件時兩名對象的推進格位維持原值', JSON.stringify(stages(rows(done))) === JSON.stringify([['ac-a', 2], ['ac-b', 2]]));

fs.writeFileSync(path.join(DIR.ledger, 'state.json'), JSON.stringify(base));
const demo = path.join(data, 'brain'); fs.mkdirSync(demo);
fs.writeFileSync(path.join(demo, 'brain.json'), JSON.stringify({ pipeline: { summary: '999 個對象', prospects: [{ name: '舊示範' }] }, checkup: { summary: '原有摘要' } }));
const overview = brain.loadBrain(DIR, { state: base }), pipe = overview.items.find(item => item.id === 'pipeline');
ok('舊示範總覽以名單全部數量計算', pipe.summary === NAMES.dash.pipeSummary.replace('{n}', pipe.detail.prospects.length));
ok('舊示範其他摘要維持不變', overview.items.find(item => item.id === 'checkup').summary === '原有摘要');

const fiveProspects = Array.from({ length: 5 }, (_, i) => ({ name: '舊對象' + (i + 1) }));
const legacyDemo = { pipeline: { summary: NAMES.dash.pipeSummary.replace('{n}', 5), prospects: fiveProspects } };
fs.writeFileSync(path.join(demo, 'brain.json'), JSON.stringify(legacyDemo));
const withoutActors = { ...base, company: {} };
const legacyPipe = brain.loadBrain(DIR, { state: withoutActors }).items.find(item => item.id === 'pipeline');
ok('舊帳本沒有名單：摘要等於五個示範對象', legacyPipe.detail.prospects.length === 5 && legacyPipe.summary === NAMES.dash.pipeSummary.replace('{n}', legacyPipe.detail.prospects.length));
const emptyActors = { ...base, company: { actors: [] } };
const emptyPipe = brain.loadBrain(DIR, { state: emptyActors }).items.find(item => item.id === 'pipeline');
ok('帳本名單為空：摘要等於示範名單數量', emptyPipe.summary === NAMES.dash.pipeSummary.replace('{n}', emptyPipe.detail.prospects.length));
fs.writeFileSync(path.join(demo, 'brain.json'), JSON.stringify({ checkup: { summary: '原有摘要' } }));
const missingPipe = brain.loadBrain(DIR, { state: base }).items.find(item => item.id === 'pipeline');
fs.writeFileSync(path.join(demo, 'brain.json'), JSON.stringify({ pipeline: { summary: '保留原有摘要' } }));
const missingProspects = brain.loadBrain(DIR, { state: withoutActors }).items.find(item => item.id === 'pipeline');
ok('示範沒有名單項目或對象陣列：保留原有摘要', missingPipe.status === 'not_started' && missingPipe.detail === null && missingPipe.summary === '' && missingProspects.summary === '保留原有摘要');

for (const result of results) console.log((result.pass ? 'PASS ' : 'FAIL ') + result.name);
const pass = results.filter(result => result.pass).length;
console.log(`${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
