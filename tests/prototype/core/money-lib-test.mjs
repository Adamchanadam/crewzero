// 業績共用模組測試：純計算、匯入分類及容錯讀取。
// 用法：node money-lib-test.mjs <原型資料夾> <輸出資料夾>
import fs from 'node:fs';
import { freshTestOut } from '../lib/out-guard.mjs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
const [PROTO = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../../../prototypes/proofread'), OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'cz-money-'))] = process.argv.slice(2);
const M = await import(pathToFileURL(path.join(PROTO, 'money-lib.mjs')).href);
const S = await import(pathToFileURL(path.join(PROTO, 'money-store.mjs')).href);
const fixture = JSON.parse(fs.readFileSync(path.join(PROTO, '../../tests/prototype/fixtures/money-scenarios.json'), 'utf8'));
const results = []; const ok = (name, pass, info) => results.push({ name, pass: !!pass, info: pass ? undefined : info });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const deep = value => JSON.parse(JSON.stringify(value));
const statuses = rows => rows.map(row => row.status);
const metrics = (records, month, mainCurrency, links) => M.monthMetrics(records, month, mainCurrency, links);
freshTestOut(OUT); fs.mkdirSync(OUT, { recursive: true });

// 對象身份按名單或連結判斷，並經實際推進計算驗證。
const b08Ids = ['pr-1', 'pc-2', 'ac-20261113-090000-ab12'];
const b08Missing = 'ac-20261113-090000-dead';
const b08Actors = b08Ids.map(id => ({ id }));
const b08Record = (index, counterpartId, payer, evidence = [{ store: 'money', file: 'a.pdf' }]) => ({
  ...deep(fixture.records[0]), id: `mn-2026-11-13-090000-${String(index).padStart(3, '0')}`,
  counterpartId, payer, payerKey: M.payerKeyOf(payer), evidence
});
const b08Records = [
  ...b08Ids.map((id, i) => b08Record(i + 1, id, `名單對象${i + 1}`)),
  b08Record(4, '', '未連名單'), b08Record(5, b08Missing, '名單外對象')
];
const sorted = values => [...values].sort();
const b08Links = { [M.payerKeyOf('未連名單')]: 'pr-1' };
ok('靜態檢查：業績及延伸功能不再以字首正規式判斷', ['money-lib.mjs', 'ext-lib.mjs'].every(file => !fs.readFileSync(path.join(PROTO, file), 'utf8').includes('^pc-')));
ok('測試紀錄均通過業績紀錄核對', b08Records.every(record => M.validateRecord(record).ok), b08Records.map(M.validateRecord));
ok('已有憑證付款：帶名單只收名單內三種編號', same(sorted(M.pipelinePaidIds(b08Records, {}, b08Actors)), sorted(b08Ids)));
ok('已有憑證付款：不帶名單按連結收取全部編號', same(sorted(M.pipelinePaidIds(b08Records)), sorted([...b08Ids, b08Missing])));
ok('已有憑證付款：名稱連結在有無名單時均有效', [undefined, b08Actors].every(actors => M.pipelinePaidIds([b08Records[3]], b08Links, actors).has('pr-1')));
const b08Unlisted = M.topUnlistedPayers(b08Records, 'HKD');
const b08UnlistedWithActors = M.topUnlistedPayers(b08Records, 'HKD', {}, 5, b08Actors);
ok('未連名單付款者：不帶名單時略過已連結編號', same(b08Unlisted.map(item => item.name), ['未連名單']), b08Unlisted);
ok('未連名單付款者：帶名單時包括名單外編號', same(sorted(b08UnlistedWithActors.map(item => item.name)), sorted(['未連名單', '名單外對象'])), b08UnlistedWithActors);
const b08NameKey = { ...b08Record(7, '', '新客甲'), payerKey: 'pr-1' };
ok('名稱鍵恰似名單編號但沒有連結時，有無名單均列為未連付款者且不計作已付款', M.validateRecord(b08NameKey).ok && [undefined, b08Actors].every(actors => same(M.topUnlistedPayers([b08NameKey], 'HKD', {}, 5, actors).map(item => item.name), ['新客甲']) && !M.pipelinePaidIds([b08NameKey], {}, actors).has('pr-1')));

const brain = await import(pathToFileURL(path.join(PROTO, 'brain-lib.mjs')).href);
const data = fs.mkdtempSync(path.join(OUT, 'data-'));
const dirs = { data, ledger: path.join(data, 'ledger'), company: path.join(data, 'company') };
fs.mkdirSync(dirs.ledger); fs.mkdirSync(dirs.company);
const pipelineActors = [...b08Ids, 'pr-4'].map((id, i) => ({ id, name: `客戶${i + 1}`, label: `客戶${i + 1}`, kind: 'customer', aliases: [], status: 'active', fromMilestoneIds: [] }));
fs.writeFileSync(path.join(dirs.ledger, 'state.json'), JSON.stringify({ company: { actors: pipelineActors }, milestones: [], inputs: [], events: [], tasks: [] }));
const stagesBefore = brain.pipelineOf(dirs, { today: '2026-11-13' }).prospects;
const pipelineRecords = [...b08Records.slice(0, 3), b08Record(6, 'pr-4', '客戶4', []), b08Records[4]];
fs.writeFileSync(path.join(dirs.ledger, 'money.json'), JSON.stringify({ schema: 1, mainCurrency: 'HKD', records: pipelineRecords }));
const stagesAfter = brain.pipelineOf(dirs, { today: '2026-11-13' }).prospects;
const stageOf = (rows, id) => rows.find(row => row.id === id)?.stage;
ok('推進格位：三種名單編號的有憑證收入經 pipelineOf 推至第三格', b08Ids.every(id => stageOf(stagesBefore, id) < 3 && stageOf(stagesAfter, id) === 3), { stagesBefore, stagesAfter });
ok('推進格位：沒有憑證維持原格，名單外對象不出現', stageOf(stagesBefore, 'pr-4') === stageOf(stagesAfter, 'pr-4') && stageOf(stagesAfter, 'pr-4') !== undefined && !stagesAfter.some(row => row.id === b08Missing), { stagesBefore, stagesAfter });

// 情景表：主要貨幣、月份指標、比較、趨勢、目標、付款者及格位。
const base = M.mergeMoney({ base: { records: fixture.records } });
ok('情景表：主要貨幣', base.mainCurrency === fixture.expect.mainCurrency, base.mainCurrency);
for (const [month, expect] of Object.entries(fixture.expect.months)) ok(`情景表：${month} 的所有指標（包括 other）`, same(metrics(base.records, month, base.mainCurrency, base.links), expect), metrics(base.records, month, base.mainCurrency, base.links));
ok('情景表：10 月較 9 月比較', same(M.compareMonths(metrics(base.records, '2026-10', base.mainCurrency, base.links).income, metrics(base.records, '2026-09', base.mainCurrency, base.links).income), fixture.expect.compareOctSep));
ok('情景表：9 月較 8 月比較', same(M.compareMonths(metrics(base.records, '2026-09', base.mainCurrency, base.links).income, metrics(base.records, '2026-08', base.mainCurrency, base.links).income), fixture.expect.compareSepAug));
for (const name of ['compareNegative', 'compareNegToPos']) {
  const expect = fixture.expect[name], actual = M.compareMonths(expect.cur, expect.prev);
  ok(`情景表：${name} 的差額及百分比`, actual.diff === expect.diff && Math.abs(actual.pct - expect.pct) <= 1e-9, actual);
}
ok('情景表：趨勢月份由舊至新', same(M.trend(base.records, '2026-10', 3, base.mainCurrency, base.links).map(item => item.month), fixture.expect.trend3To2026_10));
for (const goal of fixture.expect.goals) { const actual = M.goalProgress(goal.target, base.records, goal.endDate, base.mainCurrency, base.links); ok(`情景表：${goal.target.metric} 目標進度`, actual.current === goal.current && actual.ratio === goal.ratio, actual); }
ok('情景表：付款者統計', same(M.payerStats(base.records, 'pc-1', base.links, base.mainCurrency), fixture.expect.payerStatsPc1));
ok('情景表：未連名單付款者次序及金額', same(M.topUnlistedPayers(base.records, base.mainCurrency, base.links).map(({ name, totalCents }) => ({ name, totalCents })), fixture.expect.topUnlisted));
ok('情景表：已付款名單編號', same([...M.pipelinePaidIds(base.records, base.links)].sort(), fixture.expect.pipelinePaidIds));

// 合併情景：操作、待合併紀錄和重播都不應改變結果。
for (const scenario of fixture.scenarios) {
  const pending = scenario.add || [];
  const duplicate = scenario.duplicateEverything;
  const merged = M.mergeMoney({ base: { records: fixture.records }, pending: duplicate ? fixture.records : pending, ops: duplicate ? [...(scenario.ops || []), ...(scenario.ops || [])] : (scenario.ops || []) });
  const value = scenario.month ? metrics(merged.records, scenario.month, merged.mainCurrency, merged.links) : null;
  const metricPass = !scenario.expect || Object.entries(scenario.expect).every(([key, expected]) => value[key] === expected);
  const paidPass = !scenario.pipelinePaidIds || same([...M.pipelinePaidIds(merged.records, merged.links)].sort(), scenario.pipelinePaidIds);
  const linkPass = !scenario.links || same(merged.links, scenario.links);
  ok(`合併情景：${scenario.name}`, metricPass && paidPass && linkPass, { value, paid: [...M.pipelinePaidIds(merged.records, merged.links)], links: merged.links });
}

// 匯入：首次、再匯入、跨檔、相同交易及撤銷後均依 importKey 判斷。
const imp = fixture.imports, existing = [deep(imp.existingQuick)];
const classify = (file, list = existing) => M.classifyImportRows(file.drafts, list, { mapId: file.mapId });
const aFirst = classify(imp.fileA); ok('匯入 A 首次分類', same(statuses(aFirst), imp.fileA.expectFirst), statuses(aFirst));
const aBatch = { id: imp.fileA.batch, state: 'confirmed', confirmedAt: '2026-11-05T10:00:00+08:00', rows: aFirst.map((row, i) => ({ ...row, line: i + 2 })) };
const aRecords = M.recordsFromBatch(aBatch); existing.push(...aRecords);
ok('匯入 A 再次分類為已見或原有狀態', same(statuses(classify(imp.fileA)), imp.fileA.expectAgain), statuses(classify(imp.fileA)));
ok('匯入 B 在 A 後的分類', same(statuses(classify(imp.fileB)), imp.fileB.expect), statuses(classify(imp.fileB)));
ok('匯入 C 不同欄位對應的分類', same(statuses(classify(imp.fileC)), imp.fileC.expect), statuses(classify(imp.fileC)));
const dFirst = classify(imp.fileD); ok('匯入 D 兩行相同交易首次均可入帳', same(statuses(dFirst), imp.fileD.expectFirst) && dFirst[0].importKey !== dFirst[1].importKey, dFirst.map(row => ({ status: row.status, importKey: row.importKey })));
const dBatch = { id: imp.fileD.batch, state: 'confirmed', confirmedAt: '2026-11-06T10:00:00+08:00', rows: dFirst.map((row, i) => ({ ...row, line: i + 2 })) };
existing.push(...M.recordsFromBatch(dBatch));
ok('匯入 D 再次分類為已見', same(statuses(classify(imp.fileD)), imp.fileD.expectAgain), statuses(classify(imp.fileD)));
const eRows = M.classifyImportRows(imp.fileE.drafts, [deep(imp.existingQuick)], { mapId: imp.fileE.mapId });
ok('匯入 E：不同名稱不算重複，空白或相同名稱仍算可能重複', same(statuses(eRows), imp.fileE.expect), statuses(eRows));
const revoked = M.mergeMoney({ base: { records: existing }, batches: [{ ...aBatch, state: 'undone' }] });
ok('撤銷 A 後同一檔可重新匯入', same(statuses(M.classifyImportRows(imp.fileA.drafts, revoked.records, { mapId: imp.fileA.mapId })), imp.fileA.expectFirst));
const otherVoid = M.mergeMoney({ base: { records: existing.map(record => record.importBatch === imp.fileA.batch ? { ...record, status: 'void', voidReason: '資料有誤' } : record) } });
ok('其他原因作廢的仍視為已見', same(statuses(M.classifyImportRows(imp.fileA.drafts, otherVoid.records, { mapId: imp.fileA.mapId })), imp.fileA.expectAgain));

// 單元：轉換、正規化、核對、顯示、主要貨幣及匯入編號。
ok('toCents：貨幣、整數、負數、文字、零及超大數', M.toCents('HK$1,280.50') === 128050 && M.toCents('1280') === 128000 && M.toCents('-50') === null && M.toCents('abc') === null && M.toCents('0') === null && M.toCents('1000000001') === null);
ok('payerKeyOf：全形半形、大小寫、空白及標點一致', M.payerKeyOf(' ＡＢＣ　Cafe，有限公司！ ') === 'abccafe有限公司');
const sample = deep(fixture.records[0]);
const invalids = [
  ['零金額', { amountCents: 0 }], ['小數金額', { amountCents: 1.5 }], ['錯誤日期', { date: '2026-02-30' }], ['不認識類別', { category: 'unknown' }], ['錯誤方向', { dir: 'side' }], ['過長說明', { what: '長'.repeat(121) }]
];
for (const [name, patch] of invalids) ok(`validateRecord：拒絕${name}`, !M.validateRecord({ ...sample, ...patch }).ok, M.validateRecord({ ...sample, ...patch }));
const wrongTextFields = ['id', 'currency', 'counterpartId', 'importBatch', 'importKey', 'replaces'];
const wrongTextRecord = { ...sample, id: [sample.id] };
const wrongTextMerge = M.mergeMoney({ base: { records: [wrongTextRecord] } });
ok('validateRecord：代號、幣別及可空代號欄位必須是文字，合併列入 rejected', wrongTextFields.every(field => !M.validateRecord({ ...sample, [field]: [sample[field]] }).ok) && wrongTextMerge.records.length === 0 && wrongTextMerge.rejected.length === 1, wrongTextMerge);
ok('formatMoney：四種貨幣及有角分', M.formatMoney(128000, 'HKD') === 'HK$1,280' && M.formatMoney(1250, 'USD') === 'US$12.50' && M.formatMoney(30000, 'TWD') === 'NT$300' && M.formatMoney(5000, 'CNY') === 'RMB 50');
const later = { ...sample, id: 'mn-2026-11-03-000000-001', currency: 'USD', confirmedAt: '2026-11-03T00:00:00+08:00', date: '2020-01-01' };
ok('mainCurrencyOf：按確認時間而非交易日期，已存值優先', M.mainCurrencyOf('', [later, sample]) === 'HKD' && M.mainCurrencyOf('USD', [sample]) === 'USD');
const zoneEarlier = { ...sample, id: 'mn-2026-11-09-163000-001', currency: 'HKD', confirmedAt: '2026-11-10T00:30:00+08:00' };
const zoneLater = { ...sample, id: 'mn-2026-11-09-200000-001', currency: 'USD', confirmedAt: '2026-11-09T20:00:00Z' };
ok('mainCurrencyOf：以不同時區的確認時間值而非文字排序', M.mainCurrencyOf('', [zoneLater, zoneEarlier]) === 'HKD');
const linkByTime = M.mergeMoney({
  base: { records: [sample] },
  ops: [
    { op: 'moneyLink', target: '時間測試', value: { counterpartId: 'pc-2' }, at: '2026-11-10T11:00:00+08:00' },
    { op: 'moneyLink', target: '時間測試', value: { counterpartId: 'pc-1' }, at: '2026-11-10T10:00:00+08:00' }
  ]
});
ok('mergeMoney：moneyLink 按 at 時間值由舊至新，原讀檔次序不變', linkByTime.links.時間測試 === 'pc-2', linkByTime.links);
ok('recordIdForImport：同批同行編號固定', M.recordIdForImport('mb-2026-11-05-100000-000', 2) === M.recordIdForImport('mb-2026-11-05-100000-000', 2));
const feeRecordId = M.recordIdForImport('mb-2026-11-05-100000-000', 'fee:2');
ok('recordIdForImport：手續費編號與交易行不同且可通過紀錄核對', feeRecordId.endsWith('-F2') && feeRecordId !== M.recordIdForImport('mb-2026-11-05-100000-000', 2) && M.validateRecord({ ...sample, id: feeRecordId }).ok, feeRecordId);

// readMoney：容錯、隊列批次、待合併、匯入批次及四個合併時刻。
const DIR = { ledger: path.join(OUT, 'ledger') }, paths = S.moneyPaths(DIR);
fs.mkdirSync(paths.pending, { recursive: true }); fs.mkdirSync(paths.imports, { recursive: true });
const rec = { ...deep(sample), id: 'mn-2026-11-10-100000-001', date: '2026-10-10', amountCents: 1000, confirmedAt: '2026-11-10T10:00:00+08:00' };
const write = (file, value) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(value)); };
write(path.join(paths.pending, `${rec.id}.json`), rec);
let read = S.readMoney(DIR); ok('readMoney：只在待合併檔的紀錄只計一次', metrics(read.records, '2026-10', 'HKD', read.links).income === 1000, read);
write(paths.money, { schema: 1, records: [rec] }); read = S.readMoney(DIR); ok('readMoney：待合併檔及 money.json 同一紀錄仍只計一次', metrics(read.records, '2026-10', 'HKD', read.links).income === 1000, read);
write(paths.founderOps, [{ id: 'void-1', op: 'moneyVoid', target: rec.id, value: { reason: '測試' } }]); read = S.readMoney(DIR); ok('readMoney：主操作隊列的 moneyVoid 生效', read.records.find(item => item.id === rec.id)?.status === 'void');
const keptVoid = M.mergeMoney({ base: { records: [{ ...rec, status: 'void', voidReason: '原有原因', voidedAt: '2026-11-10T09:00:00+08:00' }] }, ops: [{ op: 'moneyVoid', target: rec.id, value: { reason: '後來原因' }, at: '2026-11-10T10:00:00+08:00' }] }).records[0];
ok('mergeMoney：已作廢紀錄不改寫原有作廢原因及時間', keptVoid.voidReason === '原有原因' && keptVoid.voidedAt === '2026-11-10T09:00:00+08:00', keptVoid);
fs.rmSync(paths.founderOps); write(path.join(DIR.ledger, '.founder-ops-1-20261110100000.json'), [{ id: 'void-2', op: 'moneyVoid', target: rec.id, value: { reason: '批次' } }]); read = S.readMoney(DIR); ok('readMoney：批次操作檔的 moneyVoid 同樣生效', read.records.find(item => item.id === rec.id)?.status === 'void');
fs.rmSync(path.join(DIR.ledger, '.founder-ops-1-20261110100000.json'));
const batchRecord = { ...rec, id: 'mn-2026-11-10-100000-002', amountCents: 2000 };
const batchRow = { line: 2, status: 'ok', include: true, importKey: 'map-x|o|#x', draft: { dir: 'in', amountCents: 2000, currency: 'HKD', date: '2026-10-11', payer: '甲', what: '', category: 'sales' } };
write(path.join(paths.imports, 'mb-2026-11-10-100000-002.json'), { id: 'mb-2026-11-10-100000-002', state: 'confirmed', confirmedAt: rec.confirmedAt, rows: [batchRow] });
write(path.join(paths.imports, 'mb-2026-11-10-100000-003.json'), { id: 'mb-2026-11-10-100000-003', state: 'parsed', confirmedAt: rec.confirmedAt, rows: [batchRow] });
write(path.join(paths.imports, 'mb-2026-11-10-100000-004.json'), { id: 'mb-2026-11-10-100000-004', state: 'undone', confirmedAt: rec.confirmedAt, rows: [{ ...batchRow, line: 3, importKey: 'map-x|o|#y' }] });
read = S.readMoney(DIR); ok('readMoney：confirmed 計入、parsed 不計、undone 作廢', read.records.some(item => item.importBatch === 'mb-2026-11-10-100000-002' && item.status === 'confirmed') && !read.records.some(item => item.importBatch === 'mb-2026-11-10-100000-003') && read.records.some(item => item.importBatch === 'mb-2026-11-10-100000-004' && item.status === 'void'), read.records);
fs.writeFileSync(paths.money, '{壞 JSON'); read = S.readMoney(DIR); ok('readMoney：money.json 損壞列入 problems，其他來源照讀', read.problems.some(item => item.file === 'money.json') && read.records.some(item => item.importBatch === 'mb-2026-11-10-100000-002'), read.problems);
const corruptDir = { ledger: path.join(OUT, 'corrupt-ledger') }, corruptPaths = S.moneyPaths(corruptDir);
write(corruptPaths.money, { records: { not: 'array' } }); const wrongRecords = S.readMoney(corruptDir);
write(corruptPaths.money, { records: [rec, { ...rec, id: [rec.id] }] }); const invalidRecord = S.readMoney(corruptDir);
ok('readMoney：money.json 的非陣列 records 及無效紀錄均列出檔名，合格紀錄照讀', wrongRecords.problems.some(item => item.file === 'money.json' && item.reason.includes('records')) && invalidRecord.problems.some(item => item.file === 'money.json' && item.reason.includes('紀錄格式不符')) && invalidRecord.records.length === 1, { wrongRecords, invalidRecord });

const mergeDir = { ledger: path.join(OUT, 'merge-ledger') }, mergePaths = S.moneyPaths(mergeDir); fs.mkdirSync(mergePaths.pending, { recursive: true });
const mergeRec = { ...rec, id: 'mn-2026-11-10-100000-099' }, octIncome = () => metrics(S.readMoney(mergeDir).records, '2026-10', 'HKD', {}).income;
write(path.join(mergePaths.pending, `${mergeRec.id}.json`), mergeRec); const moments = [octIncome()];
write(mergePaths.money, { records: [mergeRec] }); moments.push(octIncome());
fs.rmSync(path.join(mergePaths.pending, `${mergeRec.id}.json`)); moments.push(octIncome());
write(mergePaths.founderOps, []); moments.push(octIncome());
ok('readMoney：合併中途四個時刻的 10 月收入相同', same(moments, [1000, 1000, 1000, 1000]), moments);

// 現金可撐多久：結餘核對、三個完整月份、合併操作及同期比較。
const B = (amountCents, asOf = '2026-11-01', currency = 'HKD', confirmedAt = '2026-11-02T09:00:00+08:00') => ({ amountCents, currency, asOf, confirmedAt, by: 'founder' });
let runwayRecordNumber = 0;
const runwayRecord = ({ dir = 'out', amountCents, date, category = dir === 'in' ? 'sales' : 'goods', currency = 'HKD', payer = '測試對方', refund = false, status = 'confirmed' }) => ({
  id: `mn-${date}-000000-${String(++runwayRecordNumber).padStart(3, '0')}`,
  dir, amountCents, currency, date, counterpartId: '', payer, payerKey: M.payerKeyOf(payer), category, what: '', refund, evidence: [],
  source: 'quick', importBatch: '', importKey: '', confirmedAt: '2026-11-02T09:00:00+08:00', confirmedBy: 'founder',
  status, voidedAt: '', voidReason: '', replaces: ''
});
const SRecords = () => [
  runwayRecord({ amountCents: 999900, date: '2026-07-15' }),
  runwayRecord({ dir: 'in', amountCents: 200000, date: '2026-08-02' }),
  runwayRecord({ amountCents: 500000, date: '2026-08-05', category: 'rent' }),
  runwayRecord({ dir: 'in', amountCents: 250000, date: '2026-09-03' }),
  runwayRecord({ amountCents: 520000, date: '2026-09-06' }),
  runwayRecord({ dir: 'in', amountCents: 300000, date: '2026-10-04' }),
  runwayRecord({ amountCents: 630000, date: '2026-10-07', category: 'people' }),
  runwayRecord({ amountCents: 777700, date: '2026-11-05' })
];
const runway = (balance, records = [], today = '2026-11-10', currency = 'HKD') => M.cashRunway(balance, records, today, currency);

const c1 = runway(null);
ok('C1：未設定結餘回傳 unset 預設值', same(c1, { state: 'unset', balanceCents: 0, currency: '', asOf: '', stale: false, basisMonths: [], avgNetCents: 0, burnCents: 0, months: null, otherCurrencies: [] }), c1);
const c2Invalids = [
  { ...B(1), amountCents: -1 }, { ...B(1), amountCents: 1.5 }, { ...B(1), amountCents: '100' },
  { ...B(1), currency: 'hkd' }, { ...B(1), asOf: '2026-02-30' }, { ...B(1), confirmedAt: '' }, { ...B(1), by: 'zero' }
];
ok('C2：七種不合格結餘均為 unset 並核對失敗', c2Invalids.every(item => !M.validateBalance(item).ok && runway(item).state === 'unset'));
const c3 = runway(B(2250000), [], '2026-13-01');
ok('C3：不合格 today 回傳 unset', same(c3, { state: 'unset', balanceCents: 0, currency: '', asOf: '', stale: false, basisMonths: [], avgNetCents: 0, burnCents: 0, months: null, otherCurrencies: [] }), c3);
const c4 = runway(B(2250000), SRecords());
ok('C4：基本組 S 的三個月淨支出及月數', same(c4, { state: 'months', balanceCents: 2250000, currency: 'HKD', asOf: '2026-11-01', stale: false, basisMonths: ['2026-08', '2026-09', '2026-10'], avgNetCents: -300000, burnCents: 300000, months: 7.5, otherCurrencies: [] }), c4);
ok('C5：一百萬結餘可撐 3.3 個月', runway(B(1000000), SRecords()).months === 3.3);
const c6 = runway(B(0), SRecords());
ok('C6：零結餘仍為 months 且月數為零', c6.state === 'months' && c6.months === 0);
const c7Records = [runwayRecord({ amountCents: 40000, date: '2026-08-01' }), runwayRecord({ amountCents: 30000, date: '2026-09-01' }), runwayRecord({ amountCents: 30000, date: '2026-10-01' })];
const c7 = runway(B(99999), c7Records);
ok('C7：平均淨額四捨五入及 2.9 個月', c7.avgNetCents === -33333 && c7.burnCents === 33333 && c7.months === 2.9, c7);
ok('C8：十萬結餘可撐 3 個月', runway(B(100000), c7Records).months === 3);
const c9 = runway(B(100000), [runwayRecord({ dir: 'in', amountCents: 1000, date: '2026-08-01' }), runwayRecord({ amountCents: 500, date: '2026-09-01' }), runwayRecord({ amountCents: 500, date: '2026-10-01' })]);
ok('C9：收支為零屬 balanced', c9.state === 'balanced' && c9.avgNetCents === 0 && c9.burnCents === 0 && c9.months === null, c9);
const c10 = runway(B(100000), [runwayRecord({ dir: 'in', amountCents: 300000, date: '2026-08-01' }), runwayRecord({ dir: 'in', amountCents: 100000, date: '2026-09-01' }), runwayRecord({ amountCents: 50000, date: '2026-09-02' }), runwayRecord({ amountCents: 20000, date: '2026-10-01' })]);
ok('C10：正平均淨額屬 balanced', c10.state === 'balanced' && c10.avgNetCents === 110000, c10);
const c11 = runway(B(600000), [runwayRecord({ amountCents: 100000, date: '2026-09-01' }), runwayRecord({ amountCents: 200000, date: '2026-10-02' })]);
ok('C11：兩個完整月份的平均及月數', same(c11.basisMonths, ['2026-09', '2026-10']) && c11.avgNetCents === -150000 && c11.months === 4, c11);
const c12 = runway(B(450000), [runwayRecord({ amountCents: 90000, date: '2026-10-03' })]);
ok('C12：單一完整月份的月數', same(c12.basisMonths, ['2026-10']) && c12.months === 5, c12);
const c13 = runway(B(600000), [runwayRecord({ amountCents: 50000, date: '2026-09-20' }), runwayRecord({ amountCents: 200000, date: '2026-10-02' })]);
ok('C13：首月第 20 日開始，略過該首月', same(c13.basisMonths, ['2026-10']) && c13.burnCents === 200000 && c13.months === 3, c13);
ok('C14：首筆為十月中旬而未有完整月份屬 noHistory', runway(B(100000), [runwayRecord({ amountCents: 50000, date: '2026-10-15' }), runwayRecord({ amountCents: 10000, date: '2026-11-02' })]).state === 'noHistory');
ok('C15：只有本月紀錄屬 noHistory', runway(B(100000), [runwayRecord({ amountCents: 10000, date: '2026-11-02' })]).state === 'noHistory');
const c16 = runway(B(100000), [], '2026-11-10', '');
ok('C16：未定主要貨幣仍帶回結餘', c16.state === 'noHistory' && c16.balanceCents === 100000, c16);
const c17 = runway(B(1000000), [runwayRecord({ dir: 'in', amountCents: 1000000, date: '2026-08-01', category: 'funding' }), runwayRecord({ amountCents: 100000, date: '2026-09-01' }), runwayRecord({ amountCents: 100000, date: '2026-10-01' })]);
ok('C17：資金注入不作起計或淨支出', same(c17.basisMonths, ['2026-09', '2026-10']) && c17.burnCents === 100000 && c17.months === 10, c17);
ok('C18：三個計算月份沒有紀錄屬 noHistory', runway(B(100000), [runwayRecord({ amountCents: 100000, date: '2026-05-01' })]).state === 'noHistory');
const c19 = runway(B(1000000), [runwayRecord({ amountCents: 300000, date: '2026-08-01' }), runwayRecord({ amountCents: 300000, date: '2026-10-01' })]);
ok('C19：中間空月仍計入平均', same(c19.basisMonths, ['2026-08', '2026-09', '2026-10']) && c19.avgNetCents === -200000 && c19.months === 5, c19);
const c20Records = [...SRecords(), runwayRecord({ dir: 'in', amountCents: 1000000, date: '2026-09-10', category: 'funding' })];
const c20 = runway(B(2250000), c20Records);
ok('C20：資金注入不改變基本組結果', c20.months === 7.5 && c20.burnCents === 300000, c20);
const c21Records = [...SRecords(), runwayRecord({ amountCents: 900000, currency: 'USD', date: '2026-09-12' }), runwayRecord({ dir: 'in', amountCents: 5000, currency: 'JPY', date: '2026-10-12' })];
const c21 = runway(B(2250000), c21Records);
ok('C21：其他貨幣不計入淨額但列出提示', c21.months === 7.5 && same(c21.otherCurrencies, ['JPY', 'USD']), c21);
const c22 = runway(B(2250000, '2026-11-01', 'USD'), SRecords());
ok('C22：結餘幣別不同屬 otherCurrency', c22.state === 'otherCurrency' && c22.months === null && c22.balanceCents === 2250000, c22);
const c23Records = [...SRecords(), runwayRecord({ amountCents: 999999, date: '2026-10-20', status: 'void' }), runwayRecord({ amountCents: 30000, date: '2026-10-21', refund: true })];
const c23 = runway(B(2900000), c23Records);
ok('C23：作廢及退款按月淨額處理', c23.avgNetCents === -290000 && c23.burnCents === 290000 && c23.months === 10, c23);
const c24a = runway(B(100000, '2026-10-10'), [], '2026-11-10', ''), c24b = runway(B(100000, '2026-10-10'), [], '2026-11-11', '');
ok('C24：剛好一個月不過期，翌日過期', c24a.state === 'noHistory' && c24a.stale === false && c24b.state === 'noHistory' && c24b.stale === true);
const c25a = runway(B(100000, '2026-01-31'), [], '2026-02-28', ''), c25b = runway(B(100000, '2026-01-31'), [], '2026-03-01', '');
ok('C25：平年月底的過期日正確', c25a.stale === false && c25b.stale === true);
const c26a = runway(B(100000, '2028-01-31'), [], '2028-02-29', ''), c26b = runway(B(100000, '2028-01-31'), [], '2028-03-01', '');
ok('C26：閏年月底的過期日正確', c26a.stale === false && c26b.stale === true);
ok('C27：截至日遲於今日不過期', runway(B(100000, '2026-11-20'), [], '2026-11-10', '').stale === false);
const c28 = runway(B(2250000, '2026-09-30'), SRecords());
ok('C28：過期結餘仍按相同基礎計算', c28.months === 7.5 && c28.stale === true, c28);

const balanceOp = (at, amount, currency = 'HKD', asOf = '2026-11-01') => ({ op: 'moneyBalance', target: 'balance', at, value: { amount, currency, asOf } });
const m1 = M.mergeMoney({ base: { balance: B(5800000) } });
ok('M1：base 結餘沒有操作時原樣回傳', same(m1.balance, { amountCents: 5800000, currency: 'HKD', asOf: '2026-11-01', confirmedAt: '2026-11-02T09:00:00+08:00', by: 'founder' }), m1);
const m2 = M.mergeMoney({ ops: [balanceOp('2026-11-02T09:00:00+08:00', '5800000')] });
ok('M2：moneyBalance 建立完整結餘', same(m2.balance, { amountCents: 5800000, currency: 'HKD', asOf: '2026-11-01', confirmedAt: '2026-11-02T09:00:00+08:00', by: 'founder' }), m2);
const m3Ops = [balanceOp('2026-11-02T10:00:00+08:00', '100'), balanceOp('2026-11-02T09:00:00+08:00', '200')];
ok('M3：以實際較新時間的操作取代', M.mergeMoney({ ops: m3Ops }).balance?.amountCents === 100);
ok('M4：不同時區按實際時間比較', M.mergeMoney({ ops: [balanceOp('2026-11-02T01:00:00Z', '1'), balanceOp('2026-11-02T08:30:00+08:00', '2')] }).balance?.amountCents === 1);
const m5Base = B(300, '2026-11-01', 'HKD', '2026-11-05T00:00:00Z');
const m5Early = M.mergeMoney({ base: { balance: m5Base }, ops: [balanceOp('2026-11-04T00:00:00Z', '100')] });
const m5Late = M.mergeMoney({ base: { balance: m5Base }, ops: [balanceOp('2026-11-06T00:00:00Z', '200')] });
const m5Same = M.mergeMoney({ base: { balance: m5Base }, ops: [balanceOp('2026-11-05T00:00:00Z', '400')] });
ok('M5：早於 base 保留，相同或較遲操作取代', m5Early.balance?.amountCents === 300 && m5Late.balance?.amountCents === 200 && m5Same.balance?.amountCents === 400);
const m6Values = [balanceOp('2026-11-02T09:00:00+08:00', '12.5'), balanceOp('2026-11-02T09:00:00+08:00', '-5'), balanceOp('2026-11-02T09:00:00+08:00', ''), balanceOp('2026-11-02T09:00:00+08:00', '100', 'HKD', '2026-02-30')];
ok('M6：四種不合格操作均略過並列 rejected', m6Values.every(item => { const merged = M.mergeMoney({ ops: [item] }); return merged.balance === null && merged.rejected.some(rejected => rejected.id === 'balance'); }));
const m7 = M.mergeMoney({ base: { balance: { ...B(100), amountCents: '100' } } });
ok('M7：不合格 base 結餘清空並列 rejected', m7.balance === null && m7.rejected.some(rejected => rejected.id === 'balance'));
const m8a = M.mergeMoney({ ops: [...m3Ops, ...m3Ops] }), m8b = M.mergeMoney({ ops: [m3Ops[0], m3Ops[1], m3Ops[0]] });
ok('M8：重播及重複操作保持相同結果', m8a.balance?.amountCents === 100 && m8b.balance?.amountCents === 100);
const m10a = { ...balanceOp('2026-11-02T00:00:00Z', '100'), id: 'op-a' }, m10b = { ...balanceOp('2026-11-02T00:00:00Z', '200'), id: 'op-b' };
const m10Values = [[m10a, m10b], [m10b, m10a], [m10a, m10b, m10a]].map(ops => M.mergeMoney({ ops }).balance?.amountCents);
ok('M10：相同時間結餘操作按 id 穩定去重及取勝', same(m10Values, [200, 200, 200]), m10Values);
const m11Balances = [
  { ...B(100), asOf: ['2026-11-01'] }, { ...B(100), asOf: { toString: null } },
  { ...B(100), confirmedAt: ['2026-11-02T09:00:00+08:00'] }, { ...B(100), currency: ['HKD'] }, { ...B(100), by: ['founder'] }
];
const m11Record = runwayRecord({ amountCents: 100, date: '2026-08-01' }); m11Record.date = ['2026-08-01'];
const m11Op = { ...balanceOp('2026-11-02T09:00:00+08:00', '100'), value: { amount: '100', currency: 'HKD', asOf: { toString: null } } };
const m11Dir = { ledger: path.join(OUT, 'invalid-date-ledger') }, m11Paths = S.moneyPaths(m11Dir);
let m11NoThrow = true, m11Merge, m11Read, m11Runway, m11Period;
try {
  m11Merge = M.mergeMoney({ ops: [m11Op] });
  m11Runway = M.cashRunway(B(100), [m11Record], { toString: null }, 'HKD');
  m11Period = M.samePeriodMetrics([m11Record], ['2026-11-10'], 'HKD');
  write(m11Paths.money, { records: [], balance: { ...B(100), asOf: { toString: null } } }); write(m11Paths.founderOps, [m11Op]);
  m11Read = S.readMoney(m11Dir);
} catch { m11NoThrow = false; }
ok('M11：非字串日期及結餘欄位拒絕、略過且不拋錯', m11NoThrow && m11Balances.every(balance => !M.validateBalance(balance).ok) && m11Merge.balance === null && m11Merge.rejected.some(item => item.id === 'balance') && m11Runway.state === 'unset' && m11Period.month === '' && m11Period.cur.income === 0 && m11Read.balance === null && m11Read.problems.every(item => item.reason === '現金結餘格式不符'), { m11Merge, m11Read, m11Runway, m11Period });
const m9Dir = { ledger: path.join(OUT, 'balance-ledger') }, m9Paths = S.moneyPaths(m9Dir);
write(m9Paths.money, { records: [], balance: B(5800000) }); const m9Good = S.readMoney(m9Dir);
write(m9Paths.money, { records: [], balance: { ...B(5800000), amountCents: '5800000' } }); const m9Bad = S.readMoney(m9Dir);
write(m9Paths.money, { records: [] }); write(m9Paths.founderOps, [balanceOp('2026-11-02T09:00:00+08:00', '5800000')]); const m9Op = S.readMoney(m9Dir);
ok('M9：readMoney 回傳合格結餘、隱藏不合格金額及套用操作', same(m9Good.balance, { amountCents: 5800000, currency: 'HKD', asOf: '2026-11-01', confirmedAt: '2026-11-02T09:00:00+08:00', by: 'founder' }) && m9Bad.balance === null && m9Bad.problems.some(item => item.reason === '現金結餘格式不符' && !/\d/.test(item.reason)) && same(m9Op.balance, { amountCents: 5800000, currency: 'HKD', asOf: '2026-11-01', confirmedAt: '2026-11-02T09:00:00+08:00', by: 'founder' }), { m9Good, m9Bad, m9Op });

const p1Records = [
  runwayRecord({ dir: 'in', amountCents: 10000, date: '2026-10-05', payer: '對方甲' }),
  runwayRecord({ dir: 'in', amountCents: 20000, date: '2026-10-20', payer: '對方乙' }),
  runwayRecord({ dir: 'in', amountCents: 15000, date: '2026-11-03', payer: '對方甲' }),
  runwayRecord({ dir: 'in', amountCents: 99999, date: '2026-11-12', payer: '對方丙' })
];
const p1 = M.samePeriodMetrics(p1Records, '2026-11-10', 'HKD');
ok('P1：本月及上月同期只計截至日的紀錄', p1.month === '2026-11' && p1.prevMonth === '2026-10' && p1.cutoff === '2026-10-10' && p1.cur.income === 15000 && p1.cur.payers === 1 && p1.cur.repeat === 1 && p1.prev.income === 10000 && p1.prev.payers === 1, p1);
const p2a = M.samePeriodMetrics([], '2026-03-31', 'HKD'), p2b = M.samePeriodMetrics([], '2028-03-31', 'HKD'), p2c = M.samePeriodMetrics([], '2026-01-15', 'HKD');
ok('P2：同期截止日處理平年、閏年及跨年', p2a.cutoff === '2026-02-28' && p2b.cutoff === '2028-02-29' && p2c.cutoff === '2025-12-15' && p2c.prevMonth === '2025-12');
const p3 = M.samePeriodMetrics(p1Records, 'x', 'HKD');
ok('P3：不合格 today 回傳空指標', p3.cur.income === 0 && p3.cur.avg === null && p3.prev.income === 0, p3);

// 收款生命周期：所有狀態變更先由計劃函數產生，再交給四種合併路徑。
const lifeId = n => `mn-2026-11-10-120000-${String(n).padStart(3, '0')}`;
const lifeTime = '2026-11-10T12:00:00Z';
const lifeRec = (n, extra = {}) => ({ id: lifeId(n), dir: 'in', amountCents: 10000, currency: 'HKD', date: '2026-11-10', counterpartId: '', payer: '顧客', payerKey: M.payerKeyOf('顧客'), category: 'sales', what: '貨品', refund: false, evidence: [{ store: 'money', file: 'a.pdf' }], source: 'quick', importBatch: '', importKey: '', confirmedAt: lifeTime, confirmedBy: 'founder', status: 'confirmed', voidedAt: '', voidReason: '', replaces: '', ...extra });
const snapshot = ledger => ledger.records.map(({ id, status, voidReason }) => ({ id, status, voidReason })).sort((a, b) => a.id.localeCompare(b.id));
const validChains = ledger => ledger.records.every(record => M.chainMembers(record.id, ledger.records).filter(item => item.status === 'confirmed').length <= 1);
function checkReplay(name, { base, steps }) {
  const all = { pending: [], ops: [], batches: [] };
  for (const step of steps) for (const key of Object.keys(all)) all[key].push(...(step[key] || []));
  const once = M.mergeMoney({ base, ...all });
  const replay = M.mergeMoney({ base: once, ...all });
  let shell = base, server = base, valid = true;
  const cumulative = { pending: [], ops: [], batches: [] };
  for (const step of steps) {
    shell = M.mergeMoney({ base: shell, ...step });
    for (const key of Object.keys(cumulative)) cumulative[key].push(...(step[key] || []));
    server = M.mergeMoney({ base: server, ...cumulative });
    valid &&= validChains(shell) && validChains(server);
  }
  const snapshots = [once, replay, shell, server].map(snapshot);
  ok(`${name}：四種走法及每步版本鏈`, valid && snapshots.every(value => same(value, snapshots[0])), snapshots);
  return once;
}
function scenario(base = { records: [] }) {
  let state = M.mergeMoney({ base }), tick = 0;
  const steps = [];
  const stamp = (op, at) => ({ ...op, id: `fo-${(1800000000000 + ++tick).toString(36)}-000000`, at: at ?? new Date(Date.parse(lifeTime) + tick * 1000).toISOString() });
  const add = (plan, options = {}) => {
    if (!plan.ok) throw new Error(`計劃失敗：${JSON.stringify(plan)}`);
    const step = { pending: plan.record ? [plan.record] : [], ops: plan.ops.map(op => stamp(op, options.at)), batches: options.batches || [] };
    steps.push(step); state = M.mergeMoney({ base: state, ...step }); return plan.record;
  };
  const undo = (batch, extra = {}) => {
    const op = stamp({ op: 'moneyUndoImport', target: batch.id });
    const step = { pending: [], ops: [op], batches: [{ ...batch, state: 'undone', undoneAt: op.at }], ...extra };
    steps.push(step); state = M.mergeMoney({ base: state, ...step });
  };
  return { get state() { return state; }, steps, add, undo, stamp, check: name => checkReplay(name, { base, steps }) };
}
const get = (s, id) => s.state.records.find(r => r.id === id);
const edit = (s, id, n, amount, reason = '') => s.add(M.makeEdit(get(s, id), { amount }, { id: lifeId(n), confirmedAt: lifeTime, reason }, s.state.records));
const voidIt = (s, id, reason = '') => s.add(M.planVoid(get(s, id), s.state.records, { reason, undoneBatches: s.state.undoneBatches }));
const unvoidIt = (s, id) => s.add(M.planUnvoid(get(s, id), s.state.records, { undoneBatches: s.state.undoneBatches }));

const a = lifeRec(1);
ok('退款原紀錄欄位可選但必須是文字', M.validateRecord(a).ok && M.validateRecord({ ...a, refundOf: '' }).ok && !M.validateRecord({ ...a, refundOf: 5 }).ok);
const s1 = scenario({ records: [a] }); edit(s1, a.id, 2, '120'); voidIt(s1, lifeId(2), '作廢新版'); voidIt(s1, a.id, '作廢舊版');
const r1 = s1.check('反例1 重播修改與兩次作廢');
ok('反例1：兩筆最終作廢，重播不改業績', r1.records.every(r => r.status === 'void') && metrics(r1.records, '2026-11', 'HKD').income === 0);
const s2 = scenario({ records: [a] }); edit(s2, a.id, 2, '120'); voidIt(s2, lifeId(2)); edit(s2, a.id, 3, '140');
const rejectB = M.planUnvoid(get(s2, lifeId(2)), s2.state.records); const r2 = s2.check('反例2 分支及取消作廢');
ok('反例2：分支舊修改拒絕取消作廢', !rejectB.ok && rejectB.reason === 'superseded' && rejectB.ops.length === 0 && metrics(r2.records, '2026-11', 'HKD').income === 14000);
const s3 = scenario({ records: [a] }); edit(s3, a.id, 2, '120'); edit(s3, lifeId(2), 3, '140');
ok('反例2：隔代舊版不可取消作廢', M.canUnvoid(get(s3, a.id), s3.state.records).reason === 'superseded');
voidIt(s3, lifeId(3)); const r3 = s3.check('兩次修改後作廢最新版');
ok('兩次修改只回復第二版', r3.records.find(r => r.id === a.id).status === 'void' && r3.records.find(r => r.id === lifeId(2)).status === 'confirmed');
const s4 = scenario({ records: [a] });
const refundA = s4.add(M.makeRefund(get(s4, a.id), { amount: '80', date: a.date }, { id: lifeId(10), confirmedAt: lifeTime }, s4.state.records));
voidIt(s4, refundA.id); s4.add(M.makeRefund(get(s4, a.id), { amount: '20', date: a.date }, { id: lifeId(11), confirmedAt: lifeTime }, s4.state.records));
s4.add(M.makeRefund(get(s4, a.id), { amount: '80', date: a.date }, { id: lifeId(12), confirmedAt: lifeTime }, s4.state.records));
const rejectRefund = M.planUnvoid(get(s4, refundA.id), s4.state.records); const r4 = s4.check('反例4 退款還原超額');
ok('反例4：拒絕超額還原', !rejectRefund.ok && rejectRefund.reason === 'overRefund' && rejectRefund.ops.length === 0 && M.refundState(a, r4.records).refundedCents === 10000);
const s6 = scenario({ records: [a] }); for (let n = 2; n <= 52; n++) edit(s6, lifeId(n - 1), n, String(100 + n));
s6.add(M.makeRefund(get(s6, lifeId(52)), { amount: '80', date: a.date }, { id: lifeId(53), confirmedAt: lifeTime }, s6.state.records));
const r6 = s6.check('反例6 五十二個版本');
ok('反例6：整條長鏈只有一筆確認且退款不歸零', M.versionChain(r6.records[0], r6.records).length === 52 && M.chainRootId(lifeId(52), r6.records) === a.id && r6.records.filter(r => !r.refund && r.status === 'confirmed').length === 1 && M.refundState(get(s6, lifeId(52)), r6.records).refundedCents === 8000);
const sr = scenario({ records: [a] }); edit(sr, a.id, 2, '120', ' 金額打錯 '); voidIt(sr, lifeId(2)); unvoidIt(sr, lifeId(2));
const rr = sr.check('修改後還原及重新套用');
ok('重新套用修改後只有新版確認', rr.records.find(r => r.id === a.id).voidReason === '已修改' && rr.records.find(r => r.id === lifeId(2)).status === 'confirmed');
const chain = M.versionChain(get(sr, a.id), sr.state.records);
ok('版本鏈記錄各自前版差異', same(chain.map(x => x.replaces), ['', a.id]) && same(chain[1].changes, [{ field: 'amountCents', from: 10000, to: 12000 }]));
const cyc = [{ ...a, replaces: lifeId(2) }, lifeRec(2, { replaces: a.id })];
ok('版本鏈防止循環且同根', M.chainRootId(a.id, cyc) === M.chainRootId(lifeId(2), cyc) && M.chainMembers(a.id, cyc).length === 2 && M.replacedById(cyc) instanceof Map);

const draft = { dir: 'in', amountCents: 10000, currency: 'HKD', date: '2026-11-10', payer: '顧客', what: '貨品', category: 'sales', orderNo: '訂單1' };
const row = { ...M.classifyImportRows([draft], [], { mapId: 'map-m6' })[0], line: 1 };
const batch = { id: 'mb-2026-11-10-100000-011', state: 'confirmed', confirmedAt: lifeTime, rows: [row] };
const imported = M.mergeMoney({ batches: [batch] }).records[0];
for (const variant of ['原封不動', '手動作廢同一步', '手動作廢分開', '修改', '修改後作廢新版', '原因已修改備註', '作廢後取消作廢']) {
  const s = scenario({ records: [imported], mergedBatches: [batch.id] });
  if (variant === '手動作廢同一步' || variant === '手動作廢分開' || variant === '作廢後取消作廢') voidIt(s, imported.id, '重複');
  if (variant === '原因已修改備註') voidIt(s, imported.id, '已修改備註');
  if (variant === '修改' || variant === '修改後作廢新版') edit(s, imported.id, 9, '120');
  if (variant === '修改後作廢新版') voidIt(s, lifeId(9), '退回');
  if (variant === '作廢後取消作廢') unvoidIt(s, imported.id);
  if (variant === '手動作廢同一步') {
    const previous = s.steps.pop(), op = s.stamp({ op: 'moneyUndoImport', target: batch.id });
    s.steps.push({ ...previous, ops: [...previous.ops, op], batches: [{ ...batch, state: 'undone', undoneAt: op.at }] });
  } else s.undo(batch);
  const result = s.check(`反例3／5及 M-6 ${variant}`);
  const classified = M.classifyImportRows([draft], result.records, { mapId: 'map-m6' })[0];
  const shouldReturn = !['手動作廢同一步', '手動作廢分開', '原因已修改備註'].includes(variant);
  ok(`M-6 ${variant}：重匯分類及原金額`, shouldReturn ? classified.status === 'ok' && classified.include && classified.draft.amountCents === 10000 : classified.status === 'seen' && !classified.include, classified);
}
const sameSecond = scenario({ records: [a] }); sameSecond.add(M.planVoid(a, sameSecond.state.records, { reason: '重複' }), { at: lifeTime }); sameSecond.add(M.planUnvoid(get(sameSecond, a.id), sameSecond.state.records), { at: lifeTime });
const sameResult = sameSecond.check('同秒作廢及取消作廢');
ok('同秒按操作編號排序', sameResult.records[0].status === 'confirmed');
const secondStart = Date.parse(lifeTime);
const timedVoid = { id: `fo-${(secondStart + 300).toString(36)}-000000`, op: 'moneyVoid', target: imported.id, at: lifeTime, value: { reason: '手動' } };
const timedUndo = { id: `fo-${(secondStart + 800).toString(36)}-000000`, op: 'moneyUndoImport', target: batch.id, at: lifeTime };
const timedBatch = { ...batch, state: 'undone', undoneAt: lifeTime };
const timedMerge = (ops, batches = [timedBatch]) => M.mergeMoney({ base: { records: [imported] }, ops, batches }).records[0].voidReason;
ok('撤銷時間優先採用操作毫秒，沒有操作才採批次時間或最早',
  timedMerge([timedVoid, timedUndo]) === '手動' && timedMerge([timedVoid]) === '撤銷匯入' &&
  timedMerge([timedVoid], [{ ...timedBatch, undoneAt: '' }]) === '撤銷匯入' &&
  timedMerge([timedVoid, { ...timedUndo, id: '', at: '2026-11-10T12:00:00.800Z' }]) === '手動' &&
  timedMerge([timedVoid, timedUndo, { ...timedUndo, id: `fo-${(secondStart + 100).toString(36)}-000001` }]) === '撤銷匯入' &&
  timedMerge([timedVoid, { ...timedUndo, id: '', at: '無效' }]) === '撤銷匯入');
const tiedId = `fo-${(secondStart + 500).toString(36)}-`;
const tiedVoid = { ...timedVoid, id: tiedId + '1', at: '2026-11-10T12:00:02Z' };
const tiedUnvoid = { id: tiedId + '2', op: 'moneyUnvoid', target: imported.id, at: '2026-11-10T12:00:01Z' };
ok('同編號毫秒按 at 排序；缺少編號與無效時間按原位置排序',
  M.mergeMoney({ base: { records: [imported] }, ops: [tiedVoid, tiedUnvoid] }).records[0].status === 'void' &&
  M.mergeMoney({ base: { records: [imported] }, ops: [{ ...tiedVoid, id: '' }, { ...tiedUnvoid, id: '' }] }).records[0].status === 'void' &&
  M.mergeMoney({ base: { records: [imported] }, ops: [{ ...tiedVoid, id: '', at: '無效' }, { ...tiedUnvoid, id: '', at: '無效' }] }).records[0].status === 'confirmed');
ok('撤銷匯入與同毫秒操作按各自 at 排序',
  timedMerge([{ ...timedVoid, id: tiedId + '1', at: '2026-11-10T12:00:02Z' }, { ...timedUndo, id: tiedId + '2', at: '2026-11-10T12:00:01Z' }]) === '撤銷匯入' &&
  timedMerge([{ ...timedVoid, id: tiedId + '1', at: '2026-11-10T12:00:01Z' }, { ...timedUndo, id: tiedId + '2', at: '2026-11-10T12:00:02Z' }]) === '手動');
const forged = M.planVoid(imported, [imported], { reason: ' 撤銷匯入 ' });
const forgedResult = M.mergeMoney({ base: { records: [imported] }, ops: forged.ops });
const longVoid = M.planVoid(a, [a], { reason: '甲'.repeat(201) });
const longResult = M.mergeMoney({ base: { records: [a] }, ops: longVoid.ops });
const externalLong = M.mergeMoney({ base: { records: [a] }, ops: [{ op: 'moneyVoid', target: a.id, value: { reason: '😀'.repeat(201) } }] });
ok('手動原因不可冒充撤銷匯入', forgedResult.records[0].voidReason === '手動作廢：撤銷匯入' && M.classifyImportRows([draft], forgedResult.records, { mapId: 'map-m6' })[0].status === 'seen');
ok('長作廢原因整理後可重播', longResult.records[0].voidReason.length === 190 && M.mergeMoney({ base: longResult }).rejected.length === 0 && Array.from(externalLong.records[0].voidReason).length === 200 && M.mergeMoney({ base: externalLong }).rejected.length === 0);
const duplicate = scenario({ records: [a] }); voidIt(duplicate, a.id, '重複'); duplicate.steps[0].ops.push({ ...duplicate.steps[0].ops[0], value: { reason: '不應套用' } });
const dupResult = duplicate.check('重複操作編號');
ok('重複編號只取第一次', dupResult.records[0].voidReason === '重複');
const invalid = scenario({ records: [a] }); voidIt(invalid, a.id, '第一個原因');
invalid.add(M.planUnvoid(get(invalid, a.id), invalid.state.records), { at: '無效' });
voidIt(invalid, a.id, '第二個原因');
const invalidResult = invalid.check('無法解析的時間');
ok('無效時間仍按操作編號保留第二個作廢原因', invalidResult.records[0].status === 'void' && invalidResult.records[0].voidReason === '第二個原因');

const refund1 = M.makeRefund(a, { amount: '30', date: a.date }, { id: lifeId(20), confirmedAt: lifeTime }, [a]).record;
const refund2 = M.makeRefund(a, { amount: '70', date: a.date }, { id: lifeId(21), confirmedAt: lifeTime }, [a, refund1]).record;
const fullList = [a, refund1, refund2], state = M.refundState(a, fullList);
ok('部分及多次退款、全退與超額標記', M.refundState(a, [a, refund1]).remainingCents === 7000 && state.full && !state.over && M.refundState(a, [a, refund1, { ...refund2, amountCents: 7100 }]).over && !M.refundState(a, [a, refund1, { ...refund2, amountCents: 7100 }]).full);
ok('退款禁止超額、早於原日期及不合資格紀錄', !M.makeRefund(a, { amount: '1', date: a.date }, { id: lifeId(22), confirmedAt: lifeTime }, fullList).ok && !M.makeRefund(a, { amount: '1', date: '2026-11-09' }, { id: lifeId(22), confirmedAt: lifeTime }, [a]).ok && !M.makeRefund({ ...a, category: 'funding' }, { amount: '1', date: a.date }, { id: lifeId(22), confirmedAt: lifeTime }, [a]).ok && !M.makeRefund(refund1, { amount: '1', date: a.date }, { id: lifeId(22), confirmedAt: lifeTime }, fullList).ok);
ok('退款限制修改及作廢原收入', M.canVoid(a, fullList).reason === 'hasRefunds' && !M.makeEdit(a, { amount: '50' }, { id: lifeId(23), confirmedAt: lifeTime }, fullList).ok && M.makeEdit(refund1, { amount: '31' }, { id: lifeId(23), confirmedAt: lifeTime }, fullList).reason === 'refundNotEditable' && M.makeEdit(refund1, { amount: '29' }, { id: lifeId(23), confirmedAt: lifeTime }, fullList).reason === 'refundNotEditable');
const incomeEdit = M.makeEdit(a, { amount: '120' }, { id: lifeId(24), confirmedAt: lifeTime }, [a, refund1]);
ok('修改收入後退款仍計入同一版本鏈', M.refundState(incomeEdit.record, [{ ...a, status: 'void' }, incomeEdit.record, refund1]).refundedCents === 3000);
ok('修改保留來源、匯入鍵及證據', ['source', 'importBatch', 'importKey', 'evidence', 'refund', 'dir', 'currency'].every(field => same(incomeEdit.record[field], a[field])) && !M.makeEdit(a, {}, { id: lifeId(25), confirmedAt: lifeTime }, [a]).ok);
ok('退款取消作廢核對原收入及餘額', M.canUnvoid({ ...refund1, status: 'void' }, [refund1]).reason === 'incomeVoid' && M.canUnvoid({ ...refund1, status: 'void', amountCents: 3100 }, [a, refund2]).reason === 'overRefund' && M.canUnvoid({ ...refund1, status: 'void' }, [a, refund2]).ok);
const flags = M.recordFlags(fullList)[a.id];
ok('業績標記反映全退及作廢限制', flags.fullyRefunded && !flags.canRefund && !flags.canVoid && flags.canEdit);
const summary = M.importSummaryOf(batch, 'HKD');
ok('匯入摘要與手算一致', summary.total === 1 && summary.inSum === 10000 && M.importSummaryOf(null, 'HKD').total === 0);
ok('未確認批次按時間排序並只顯示檔名', M.openImportBatches([{ ...batch, state: 'parsed', file: { name: 'C:\\來源\\記錄.csv' } }], 'HKD')[0].fileName === '記錄.csv');
ok('撤銷預覽計算已確認紀錄', M.undoImportPreview(batch.id, [imported], 'HKD').count === 1 && M.undoImportPreview(batch.id, [imported], 'HKD').months[0].incomeCents === 10000);
// 舊計法直接逐筆追查，供索引結果對照；包括分支、循環及找不到的原紀錄。
function referenceRoot(id, records) {
  const byId = new Map(records.map(item => [item.id, item])), seen = new Set();
  let current = id;
  while (!seen.has(current)) {
    seen.add(current);
    const previous = byId.get(current)?.replaces;
    if (!previous || !byId.has(previous)) break;
    if (seen.has(previous)) return [...seen].slice([...seen].indexOf(previous)).sort()[0];
    current = previous;
  }
  return current;
}
function referenceMembers(id, records) {
  const root = referenceRoot(id, records);
  return records.filter(item => referenceRoot(item.id, records) === root)
    .sort((x, y) => String(x.confirmedAt || '').localeCompare(String(y.confirmedAt || '')) || String(x.id || '').localeCompare(String(y.id || '')));
}
function referenceRefund(record, records) {
  const root = referenceRoot(record.id, records);
  const refunds = records.filter(item => item.status === 'confirmed' && item.refund === true && item.refundOf && referenceRoot(item.refundOf, records) === root);
  const refundedCents = refunds.reduce((sum, item) => sum + item.amountCents, 0);
  return { refundedCents, remainingCents: record.amountCents - refundedCents, full: refundedCents === record.amountCents, over: refundedCents > record.amountCents, refundIds: refunds.map(item => item.id) };
}
const compareRecords = Array.from({ length: 30 }, (_, i) => lifeRec(i + 100, {
  status: i % 4 === 0 ? 'void' : 'confirmed',
  replaces: i === 1 || i === 2 ? lifeId(100) : i === 3 ? lifeId(102) : i === 4 ? lifeId(105) : i === 5 ? lifeId(104) : '',
  ...(i >= 20 ? { refund: true, refundOf: i === 20 ? 'missing' : lifeId(i % 2 ? 101 : 103), amountCents: 100 + i } : {})
}));
const compared = compareRecords.every(record => {
  const members = referenceMembers(record.id, compareRecords);
  return M.chainRootId(record.id, compareRecords) === referenceRoot(record.id, compareRecords) &&
    same(M.chainMembers(record.id, compareRecords), members) &&
    M.isSuperseded(record, compareRecords) === members.some(item => item.id !== record.id && item.status === 'confirmed') &&
    same(M.refundState(record, compareRecords), referenceRefund(record, compareRecords));
});
ok('索引結果與逐筆舊計法一致：分支、修改鏈、循環及退款', compared);

// 核對撤銷有退款的匯入、重新匯入及三條共用規則。
const guarded = scenario({ records: [imported], mergedBatches: [batch.id] });
const guardedRefund = guarded.add(M.makeRefund(imported, { amount: '80', date: imported.date }, { id: lifeId(40), confirmedAt: lifeTime }, guarded.state.records));
const rejectedUndo = M.planUndoImport(batch.id, guarded.state.records);
ok('撤銷匯入拒絕已確認退款及未知政策', rejectedUndo.reason === 'hasRefunds' && same(rejectedUndo.refundIds, [guardedRefund.id]) && rejectedUndo.ops.length === 0 && M.planUndoImport(batch.id, guarded.state.records, { refundPolicy: 'other' }).reason === 'hasRefunds');
voidIt(guarded, guardedRefund.id);
const acceptedUndo = M.planUndoImport(batch.id, guarded.state.records);
guarded.add(acceptedUndo);
const newBatch = { ...batch, id: 'mb-2026-11-10-100000-012' };
const reimported = M.recordsFromBatch(newBatch)[0];
guarded.add({ ok: true, ops: [{ op: 'moneyImport', target: newBatch.id }] }, { batches: [newBatch] });
const againRefund = M.makeRefund(get(guarded, reimported.id), { amount: '80', date: reimported.date }, { id: lifeId(41), confirmedAt: lifeTime }, guarded.state.records);
guarded.add(againRefund);
ok('退款作廢後可撤銷，重新匯入後可再退款', acceptedUndo.ok && againRefund.ok && M.planUndoImport(batch.id, guarded.state.records, { undoneBatches: guarded.state.undoneBatches }).reason === 'undoneImport' && M.planUndoImport('missing', guarded.state.records).reason === 'notFound' && !checkRandomReplay({ records: [imported], mergedBatches: [batch.id] }, guarded.steps));
const touchedChain = M.checkTouched([a, lifeRec(42, { status: 'void', replaces: a.id })], [{ op: 'moneyUnvoid', target: lifeId(42) }]);
const touchedCap = M.checkTouched([a, refund1], [{ op: 'moneyAdd', target: lifeId(43) }], { pending: [lifeRec(43, { refund: true, refundOf: a.id, amountCents: 8000 })] });
const touchedOrphan = M.checkTouched([imported, { ...refund1, refundOf: imported.id }], [{ op: 'moneyUndoImport', target: batch.id }]);
const badOutside = [lifeRec(44), lifeRec(45, { replaces: lifeId(44) })];
ok('共用核對直接識別三條規則', touchedChain.rule === 'chain' && touchedChain.ids.length === 2 && touchedCap.rule === 'refundCap' && touchedCap.ids.includes(a.id) && touchedOrphan.rule === 'orphanRefund' && touchedOrphan.ids.includes(refund1.id));
ok('範圍外舊壞鏈不影響本次操作', M.checkTouched([a, ...badOutside], [{ op: 'moneyVoid', target: a.id }]).ok);
const kindEdit = M.makeEdit(a, { category: 'funding' }, { id: lifeId(60), confirmedAt: lifeTime }, [a, refund1]);
const lateEdit = M.makeEdit(a, { date: '2026-11-11' }, { id: lifeId(61), confirmedAt: lifeTime }, [a, refund1]);
const fundingVersion = lifeRec(62, { status: 'void', replaces: a.id, category: 'funding' });
const lateVersion = lifeRec(63, { status: 'void', replaces: a.id, date: '2026-11-11' });
const kindUnvoid = M.planUnvoid(fundingVersion, [a, fundingVersion, refund1]);
const lateUnvoid = M.planUnvoid(lateVersion, [a, lateVersion, refund1]);
ok('退款後改資金注入或改日期，修改及重新套用均被拒', [kindEdit, lateEdit, kindUnvoid, lateUnvoid].every(plan => !plan.ok && plan.reason === 'ruleBroken' && plan.rule === 'refundKind' && plan.ops.length === 0), { kindEdit, lateEdit, kindUnvoid, lateUnvoid });
ok('無退款的收入可改為資金注入', M.makeEdit(a, { category: 'funding' }, { id: lifeId(64), confirmedAt: lifeTime }, [a]).ok);
const kindWrongDirection = M.checkTouched([{ ...a, dir: 'out', category: 'goods' }, refund1], [{ op: 'moneyAdd', target: a.id }]);
const kindRefundIncome = M.checkTouched([{ ...a, refund: true }, refund1], [{ op: 'moneyAdd', target: a.id }]);
ok('退款原鏈的已確認版本必須是非退款收入', kindWrongDirection.rule === 'refundKind' && kindRefundIncome.rule === 'refundKind');
const originalNow = Date.now;
let clockFree = false;
try { Date.now = () => { throw new Error('不可讀取時鐘'); }; clockFree = M.checkTouched([], []).ok && M.makeEdit(a, { what: '時鐘核對' }, { id: lifeId(65), confirmedAt: lifeTime }, [a]).ok; } finally { Date.now = originalNow; }
ok('共用核對及計劃函數不讀時鐘', clockFree);
ok('退款不可修改及標記', same(M.makeEdit(refund1, { amount: '29' }, { id: lifeId(46), confirmedAt: lifeTime }, [a, refund1]), { ok: false, reason: 'refundNotEditable', errors: ['退款紀錄不可修改，請作廢後再記'], ops: [] }) && !M.recordFlags([a, refund1])[refund1.id].canEdit);
const platformRefund = lifeRec(47, { refund: true, source: 'import', importBatch: 'platform' });
const platformVoid = M.planVoid(platformRefund, [a, platformRefund]);
ok('無原收入連結的匯入退款不可修改但不受連結退款規則限制', M.makeEdit(platformRefund, { what: '修改' }, { id: lifeId(48), confirmedAt: lifeTime }, [a, platformRefund]).reason === 'refundNotEditable' && M.makeRefund(a, { amount: '1', date: a.date }, { id: lifeId(49), confirmedAt: lifeTime }, [a, platformRefund]).ok && platformVoid.ok && M.planUnvoid({ ...platformRefund, status: 'void' }, [a, { ...platformRefund, status: 'void' }]).ok && M.planUndoImport('platform', [a, platformRefund]).ok);
const badRefunds = [lifeRec(50, { refund: true, refundOf: a.id, amountCents: 100 }), lifeRec(51, { refund: true, refundOf: a.id, amountCents: 100, replaces: lifeId(50) })];
const extraRefund = lifeRec(52, { refund: true, refundOf: a.id, amountCents: 100 });
const guardRecords = [a, ...badRefunds, extraRefund];
const guardedPlans = [M.makeEdit(a, { amount: '120' }, { id: lifeId(53), confirmedAt: lifeTime }, guardRecords), M.makeRefund(a, { amount: '1', date: a.date }, { id: lifeId(53), confirmedAt: lifeTime }, guardRecords), M.planVoid(extraRefund, guardRecords), M.planUnvoid({ ...extraRefund, status: 'void' }, [a, ...badRefunds, { ...extraRefund, status: 'void' }])];
ok('各計劃函數保留原有檢查後再由共用核對兜底', guardedPlans.every(plan => !plan.ok && plan.reason === 'ruleBroken' && plan.rule === 'chain' && plan.ops.length === 0) && guardedPlans.slice(0, 2).every(plan => same(plan.errors, ['收支規則不合：chain'])), guardedPlans);

// 固定種子產生可重現的操作序列，逐步核對四種重播路徑與金額約束。
function checkRandomReplay(base, steps) {
  const all = { pending: [], ops: [], batches: [] };
  let shell = base, server = base;
  const check = (ledger, route, step) => {
    if (ledger.rejected.length) return { assertion: '沒有紀錄被拒絕', route, step, actual: ledger.rejected, expected: [] };
    for (const record of ledger.records) {
      const confirmed = M.chainMembers(record.id, ledger.records).filter(item => item.status === 'confirmed');
      if (confirmed.length > 1) return { assertion: '版本鏈最多一筆確認', route, step, actual: confirmed.map(item => item.id), expected: '最多一筆' };
      if (record.status === 'confirmed' && record.dir === 'in' && !record.refund) {
        const total = M.refundState(record, ledger.records).refundedCents;
        if (total > record.amountCents) return { assertion: '退款不超過收入', route, step, actual: total, expected: `不超過 ${record.amountCents}` };
      }
      if (record.status === 'confirmed' && record.refund === true && record.refundOf) {
        const income = M.chainMembers(record.refundOf, ledger.records).find(item => item.status === 'confirmed');
        if (!income) return { assertion: '退款有已確認原收入', route, step, actual: record.id, expected: '已確認收入' };
        if (income.dir !== 'in' || income.refund || income.category === 'funding' || record.date < income.date) return { assertion: '退款類別及日期', route, step, actual: { income, refund: record }, expected: '收入類別合格且日期不遲於退款' };
      }
    }
    for (const month of new Set(ledger.records.map(item => item.date.slice(0, 7)))) {
      const manual = ledger.records.filter(item => item.status === 'confirmed' && item.currency === 'HKD' && item.date.startsWith(month + '-')).reduce((sum, item) => {
        const value = item.refund ? -item.amountCents : item.amountCents;
        if (item.category === 'funding') sum.funding += value; else if (item.dir === 'in') sum.income += value;
        return sum;
      }, { income: 0, funding: 0 });
      const actual = M.monthMetrics(ledger.records, month, 'HKD');
      if (actual.income !== manual.income || actual.funding !== manual.funding) return { assertion: '每月收入及資金合計', route, step, actual: { income: actual.income, funding: actual.funding }, expected: manual };
    }
    return null;
  };
  const view = ledger => ({ records: ledger.records.slice().sort((x, y) => x.id.localeCompare(y.id)),
    mergedBatches: [...ledger.mergedBatches].sort(), undoneBatches: [...ledger.undoneBatches].sort() });
  for (const [i, step] of steps.entries()) {
    shell = M.mergeMoney({ base: shell, ...step });
    for (const key of Object.keys(all)) all[key].push(...(step[key] || []));
    server = M.mergeMoney({ base: server, ...all });
    const once = M.mergeMoney({ base, ...all }), replay = M.mergeMoney({ base: once, ...all });
    const routes = [once, replay, shell, server];
    for (const [route, ledger] of routes.entries()) {
      const failure = check(ledger, ['一次過', '重播', '外殼逐步', '伺服器累計'][route], i + 1);
      if (failure) return failure;
    }
    const views = routes.map(view);
    if (!views.every(value => same(value, views[0]))) return { assertion: '四種走法結果相同', step: i + 1, actual: views, expected: '四種結果相同' };
  }
  return null;
}
function randomSequences() {
  const seed = 0x02f04504; let randomState = seed, rejected = 0, reimports = 0, newActions = 0;
  const random = () => { randomState = (randomState + 0x6D2B79F5) >>> 0; let n = randomState; n = Math.imul(n ^ n >>> 15, n | 1); n ^= n + Math.imul(n ^ n >>> 7, n | 61); return ((n ^ n >>> 14) >>> 0) / 4294967296; };
  const pick = n => Math.floor(random() * n), started = performance.now();
  const fixed = scenario({ records: [a] });
  edit(fixed, a.id, 2, '20'); voidIt(fixed, lifeId(2));
  fixed.add(M.makeRefund(get(fixed, a.id), { amount: '80', date: a.date }, { id: lifeId(3), confirmedAt: lifeTime }, fixed.state.records));
  const blocked = M.planUnvoid(get(fixed, lifeId(2)), fixed.state.records);
  const fixedFailure = checkRandomReplay({ records: [a] }, fixed.steps);
  if (fixedFailure || blocked.ok || blocked.reason !== 'overRefund' || blocked.ops.length) return { seed, sequence: '固定反例', actions: ['修改收入為 2000', '作廢修改版', '退款 8000', '取消作廢修改版'], failure: fixedFailure || { assertion: '拒絕超額退款', actual: blocked, expected: { ok: false, reason: 'overRefund', ops: [] } }, rejected, elapsed: performance.now() - started };
  for (let sequence = 1; sequence <= 1500; sequence++) {
    const importBatch = 'mb-2026-11-10-100000-011';
    const originalBatch = { ...batch, id: importBatch };
    const base = { records: [...M.recordsFromBatch(originalBatch), ...Array.from({ length: 2 + pick(3) }, (_, i) => lifeRec(i + 1, i === 1 ? { dir: 'out', category: 'goods' } : {}))], mergedBatches: [importBatch] };
    let state = M.mergeMoney({ base }), tick = 0, nextId = 10;
    const steps = [], actions = [], count = 2 + pick(5);
    for (let i = 0; i < count; i++) {
      const type = pick(8), target = state.records[pick(state.records.length)], opts = { undoneBatches: state.undoneBatches };
      const id = lifeId(nextId++), stamp = op => ({ ...op, id: `fo-${(1800000000000 + ++tick).toString(36)}-000000`, at: lifeTime });
      let plan, label;
      if (type === 0) {
        const changes = pick(2) ? { amount: String(1 + pick(150)) } : { what: `說明${sequence}-${i}` };
        label = { action: '修改', target: target.id, changes }; plan = M.makeEdit(target, changes, { id, confirmedAt: lifeTime }, state.records);
      } else if (type === 1) {
        const amount = String(1 + pick(150)); label = { action: '退款', target: target.id, amount };
        plan = M.makeRefund(target, { amount, date: target.date }, { id, confirmedAt: lifeTime }, state.records);
      } else if (type === 2) { label = { action: '作廢', target: target.id }; plan = M.planVoid(target, state.records, opts); }
      else if (type === 3) { label = { action: '取消作廢', target: target.id }; plan = M.planUnvoid(target, state.records, opts); }
      else if (type === 4) {
        const batches = [...new Set(state.records.map(item => item.importBatch).filter(Boolean))];
        const chosen = batches[pick(batches.length)];
        label = { action: '撤銷匯入', target: chosen };
        plan = M.planUndoImport(chosen, state.records, opts);
      } else if (type === 5) {
        const fresh = { ...originalBatch, id: `mb-2026-11-10-${String(sequence).padStart(6, '0')}-${String(i + 100).padStart(3, '0')}` };
        label = { action: '重新匯入', target: fresh.id };
        plan = state.undoneBatches.length ? { ok: true, ops: [{ op: 'moneyImport', target: fresh.id }], batches: [fresh] } : { ok: false, reason: '未撤銷匯入' };
      } else {
        const changes = type === 6 ? { category: target.dir === 'in' ? (pick(2) ? 'funding' : 'sales') : 'goods' } : { date: pick(2) ? '2026-11-09' : '2026-11-11' };
        label = { action: type === 6 ? '修改類別' : '修改日期', target: target.id, changes };
        plan = M.makeEdit(target, changes, { id, confirmedAt: lifeTime }, state.records);
      }
      if (!plan.ok) { rejected++; actions.push({ ...label, result: '拒絕', reason: plan.reason || plan.errors }); continue; }
      if (type === 5) reimports++;
      if (type <= 1 && target.importBatch && target.importBatch !== importBatch) newActions++;
      actions.push({ ...label, result: '接受' });
      const step = { pending: plan.record ? [plan.record] : [], ops: plan.ops.map(stamp), batches: plan.batches || [] };
      steps.push(step); state = M.mergeMoney({ base: state, ...step });
      const failure = checkRandomReplay(base, steps);
      if (failure) return { seed, sequence, actions, failure, rejected, elapsed: performance.now() - started };
    }
  }
  return { seed, sequences: 1500, rejected, reimports, newActions, elapsed: performance.now() - started };
}
const randomResult = randomSequences();
console.log(`隨機序列：${randomResult.sequences ?? randomResult.sequence}；拒絕 ${randomResult.rejected} 次；耗時 ${randomResult.elapsed.toFixed(2)} 毫秒`);
ok('固定種子隨機序列及固定反例', !randomResult.failure && randomResult.reimports > 0 && randomResult.newActions > 0 && randomResult.elapsed < 5000, randomResult);

const perfId = i => `mn-2026-11-10-${String(Math.floor(i / 1000)).padStart(6, '0')}-${String(i % 1000).padStart(3, '0')}`;
const perfRecords = Array.from({ length: 2000 }, (_, i) => lifeRec(1, { id: perfId(i), status: i < 150 && i % 3 !== 2 ? 'void' : 'confirmed', replaces: i < 150 && i % 3 ? perfId(i - 1) : '' }));
for (let i = 0; i < 20; i++) perfRecords.push(lifeRec(1, { id: perfId(2000 + i), refund: true, refundOf: perfId(150 + i), amountCents: 100 }));
const measure = fn => { const start = performance.now(); fn(); return performance.now() - start; };
const perfFlags = measure(() => M.recordFlags(perfRecords));
let perfMerged;
const perfMerge = measure(() => { perfMerged = M.mergeMoney({ base: { records: perfRecords } }); });
const perfVoid = measure(() => M.planVoid(perfRecords[2], perfRecords));
const perfUnvoid = measure(() => M.planUnvoid(perfRecords[0], perfRecords));
const undoPerfRecords = perfRecords.map((item, i) => i >= 200 && i < 400 ? { ...item, importBatch: 'perf-batch' } : item);
let undoPerfResult;
const perfUndoImport = measure(() => { undoPerfResult = M.planUndoImport('perf-batch', undoPerfRecords); });
const longChain = (count, start, confirmedLast = false) => Array.from({ length: count }, (_, i) => lifeRec(1, { id: perfId(start + i), replaces: i ? perfId(start + i - 1) : '', what: `版本${i}`, status: confirmedLast && i === count - 1 ? 'confirmed' : 'void' }));
const allVoidChain = longChain(2000, 10000), lastConfirmedChain = longChain(500, 13000, true);
const refundGroup = (start, count) => {
  const income = lifeRec(1, { id: perfId(start), amountCents: 100000 });
  return [income, ...Array.from({ length: count }, (_, i) => lifeRec(1, { id: perfId(start + i + 1), refund: true, refundOf: income.id, amountCents: 100 }))];
};
const manyRefunds = refundGroup(20000, 300), groupedRefunds = Array.from({ length: 10 }, (_, i) => refundGroup(21000 + i * 200, 100)).flat();
const perfAllVoid = measure(() => M.recordFlags(allVoidChain));
const perfLastConfirmed = measure(() => M.recordFlags(lastConfirmedChain));
const perfManyRefunds = measure(() => M.recordFlags(manyRefunds));
const perfGroupedRefunds = measure(() => M.recordFlags(groupedRefunds));
function directFlags(records, undoneBatches = []) {
  const replacements = M.replacedById(records), flags = {};
  for (const record of records) {
    const eligible = record.status === 'confirmed';
    const state = record.dir === 'in' && !record.refund ? M.refundState(record, records) : { refundedCents: 0, remainingCents: 0, full: false };
    const unvoid = M.planUnvoid(record, records, { undoneBatches });
    flags[record.id] = { superseded: M.isSuperseded(record, records), replacedBy: replacements.get(record.id) || '', replaces: record.replaces || '', refundedCents: state.refundedCents,
      remainingCents: state.remainingCents, fullyRefunded: state.full, canEdit: eligible && record.refund !== true,
      canRefund: eligible && record.dir === 'in' && !record.refund && record.category !== 'funding' && state.remainingCents > 0,
      canVoid: M.planVoid(record, records, { undoneBatches }).ok, canUnvoid: unvoid.ok, unvoidReason: unvoid.reason };
  }
  return flags;
}
const comparison = [...longChain(35, 30000), ...longChain(30, 31000, true), ...longChain(25, 32000, true), ...refundGroup(33000, 20)];
comparison.push(lifeRec(1, { id: perfId(34000), refund: true, refundOf: perfId(32024), amountCents: 300 }));
ok('標記與逐筆計劃函數完全一致', same(M.recordFlags(comparison), directFlags(comparison)) && same(M.recordFlags(comparison, { undoneBatches: ['x'] }), directFlags(comparison, ['x'])));
ok('效能：二千版全作廢鏈少於一千毫秒', perfAllVoid < 1000, perfAllVoid);
ok('效能：五百版最後確認鏈少於五百毫秒', perfLastConfirmed < 500, perfLastConfirmed);
ok('效能：三百筆退款少於五百毫秒', perfManyRefunds < 500, perfManyRefunds);
ok('效能：十組各百筆退款少於五百毫秒', perfGroupedRefunds < 500, perfGroupedRefunds);
console.log(`新增效能量度：二千版全作廢 ${perfAllVoid.toFixed(2)} 毫秒；五百版最後確認 ${perfLastConfirmed.toFixed(2)} 毫秒；三百筆退款 ${perfManyRefunds.toFixed(2)} 毫秒；十組各百筆退款 ${perfGroupedRefunds.toFixed(2)} 毫秒`);
ok('效能：recordFlags 少於五百毫秒', perfFlags < 500, perfFlags);
ok('效能：mergeMoney 少於五百毫秒且合併全部紀錄', perfMerge < 500 && perfMerged.records.length === 2020 && perfMerged.rejected.length === 0, { perfMerge, count: perfMerged.records.length, rejected: perfMerged.rejected.length });
ok('效能：planVoid 少於五十毫秒', perfVoid < 50, perfVoid);
ok('效能：planUnvoid 少於五十毫秒', perfUnvoid < 50, perfUnvoid);
ok('效能：二百行 planUndoImport 少於一百毫秒', perfUndoImport < 100 && undoPerfResult.ok, { perfUndoImport, undoPerfResult });
console.log(`效能量度：recordFlags ${perfFlags.toFixed(2)} 毫秒；mergeMoney ${perfMerge.toFixed(2)} 毫秒；planVoid ${perfVoid.toFixed(2)} 毫秒；planUnvoid ${perfUnvoid.toFixed(2)} 毫秒；planUndoImport ${perfUndoImport.toFixed(2)} 毫秒`);

// 只容許計劃函數建立作廢操作；第二階段 F05 收支路徑改用 `planVoid` 後刪除此豁免。
// server 撤銷匯入的暫時豁免在第二階段改經 planUndoImport 後刪除。
// 靜態搜尋不能識別以變數傳入的操作名稱或含插值的模板字串。
function scanVoidCreation(file, source) {
  const ranges = [];
  if (file === 'money-lib.mjs') {
    const exports = [...source.matchAll(/^export /gm)];
    for (const [i, entry] of exports.entries()) {
      const name = /^export function (makeEdit|planVoid|planUnvoid|planUndoImport)\(/.exec(source.slice(entry.index))?.[1];
      if (name) ranges.push({ name, start: entry.index, end: exports[i + 1]?.index ?? source.length });
    }
  }
  const creation = /(?:\bfounderOperation\s*\(\s*|(?:\bop\b|['"]op['"])\s*:\s*)(['"`])(?:moneyVoid|moneyUnvoid|moneyUndoImport)\1/g;
  return [...source.matchAll(creation)].map(match => {
    const range = ranges.find(item => match.index >= item.start && match.index < item.end);
    return { file, line: source.slice(0, match.index).split('\n').length, location: range?.name ?? '違規' };
  });
}
const voidCreations = fs.readdirSync(PROTO, { withFileTypes: true })
  .filter(entry => entry.isFile() && /\.(?:mjs|js|html)$/.test(entry.name))
  .flatMap(entry => scanVoidCreation(entry.name, fs.readFileSync(path.join(PROTO, entry.name), 'utf8')));
for (const item of voidCreations) console.log(`作廢操作建立位置：${item.file}:${item.line} ${item.location}`);
ok('作廢操作只在計劃函數建立', voidCreations.every(item => item.location !== '違規'), voidCreations);
ok('作廢操作掃描自我核對：人造違規必須被發現', ["const x = founderOperation('moneyVoid', id, {});", '{"op":"moneyVoid"}', "{ 'op': 'moneyUnvoid' }", "founderOperation('moneyUndoImport', id)"].every(source => scanVoidCreation('example.mjs', source).some(item => item.location === '違規')));

const pass = results.filter(item => item.pass).length;
for (const item of results) console.log((item.pass ? 'PASS ' : 'FAIL ') + item.name + (item.pass ? '' : '\n      ' + (item.name === '固定種子隨機序列及固定反例' ? JSON.stringify(item.info ?? '') : JSON.stringify(item.info ?? '').slice(0, 400))));
console.log(`\n${pass}/${results.length} 通過`);
process.exit(pass === results.length ? 0 : 1);
