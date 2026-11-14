// CrewZero 原型回歸測試：一條命令跑全套（隔離資料夾、假 AI、零費用；唔掂原型嘅 data/）。
// 用法：node tests/prototype/run-all.mjs [--proto <原型資料夾>] [--out <輸出資料夾>] [--chrome <Chrome 路徑>] [--port <起始埠>] [--only <名稱或檔名，逗號分隔>] [--no-browser] [--ports（只列出各組埠段後結束）]
// 亦可用環境變數：SOS_TEST_PROTO、SOS_TEST_OUT、SOS_TEST_CHROME、SOS_TEST_PORT。詳情見同一資料夾嘅 README.md。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { writeAdapters } from './lib/adapters.mjs';
import { claimOutput, collectFailureEvidence, dirSize, FAILURE_GROUP_MAX_BYTES, FAILURE_RUN_MAX_BYTES, pruneOutputs, safeRemove, sweepInterrupted, updateOutputMarker } from './lib/test-output.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const opt = (k, env) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : process.env[env] || ''; };
const pad = n => String(n).padStart(2, '0');
const now = new Date(), stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
const PROTO = path.resolve(opt('proto', 'SOS_TEST_PROTO') || path.join(HERE, '..', '..', 'prototypes', 'proofread'));
const OUT = path.resolve(opt('out', 'SOS_TEST_OUT') || path.join(os.tmpdir(), 'crewzero-tests', stamp));
const PORT = Number(opt('port', 'SOS_TEST_PORT') || 4700);
const ONLY = (opt('only', 'SOS_TEST_ONLY') || '').split(',').map(s => s.trim()).filter(Boolean);
const NO_BROWSER = argv.includes('--no-browser');
const KEEP_RUNS = argv.includes('--keep-runs');
// 唔准喺原型自己嘅 data/ 或者專案入面跑
if (!fs.existsSync(path.join(PROTO, 'server.mjs'))) { console.log('搵唔到原型（server.mjs）：' + PROTO); process.exit(2); }
if (OUT.startsWith(path.resolve(PROTO))) { console.log('輸出資料夾唔可以喺原型資料夾入面：' + OUT); process.exit(2); }
const DEFAULT_OUTPUT_ROOT = path.join(os.tmpdir(), 'crewzero-tests');
const OUTPUT_ROOTS = [...new Map([path.dirname(OUT), DEFAULT_OUTPUT_ROOT].map(p => [process.platform === 'win32' ? path.resolve(p).toLocaleLowerCase('en-US') : path.resolve(p), path.resolve(p)])).values()];
try {
  claimOutput(OUT);
} catch (e) {
  console.log('輸出資料夾唔安全，唔會開始：' + (e && e.message || e));
  process.exit(2);
}
// 清理出事唔可以改變測試結果：只記低，留畀下次
const cleanupErrors = [];
const quietly = (fn, fallback = null) => { try { return fn(); } catch (e) { cleanupErrors.push(String(e && e.message || e)); return fallback; } };
quietly(() => sweepInterrupted(OUTPUT_ROOTS));
quietly(() => pruneOutputs(OUTPUT_ROOTS, OUT));
// 不可用嘅埠（其他服務、真實實例、模擬實例）；每項測試預設佔 10 個埠，需要更多的組在 TESTS 第 5 欄寫明（例如「目標日期」20 個）
// 另加 Fetch 標準封鎖嘅埠（Node fetch 同 Chrome 都拒絕連，例如 6000 會報 bad port，伺服器起咗都連唔到）
// 5040：Windows 系統服務長期佔用（綁唔到，伺服器會自動跳去下一個埠，測試就連錯埠）
const RESERVED = [4318, 4380, 4381, 7680, 4398, 4402, 4470, 4471, 4650, 5040, 5354, 5530,
  1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080,
  // 9222：本機常有其他程式佔用（Chrome 預設遙距除錯埠；2026-11-08 全套時被佔，「監察台」伺服器開不到）
  9222];
function findChrome() {
  const c = opt('chrome', 'SOS_TEST_CHROME');
  if (c) return fs.existsSync(c) ? c : '';
  const list = process.platform === 'win32'
    ? [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean).map(d => path.join(d, 'Google', 'Chrome', 'Application', 'chrome.exe'))
    : process.platform === 'darwin' ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'] : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  return list.find(f => fs.existsSync(f)) || '';
}
const CHROME = NO_BROWSER ? '' : findChrome();
fs.mkdirSync(path.join(OUT, 'logs'), { recursive: true });
const AD = writeAdapters(path.join(OUT, 'adapters'));
const FX = path.join(HERE, 'fixtures');
const fileUrl = p => 'file:///' + p.replace(/\\/g, '/');

// [名稱, 檔案, 參數, 要瀏覽器, 埠段大小（預設 10）]；{out} 每項自己一個資料夾，{port} 每項自己一段埠，{span} 這一段有多少個埠
// 測試自己另選埠時（例如「目標日期」第九節起）只可在 {port} 起、{span} 個埠之內選，否則會落入下一組的埠段
const TESTS = [
  // 硬防線：放最前，先攔「未定義名稱」及「伺服器一起動便出錯」兩類問題（0.43.0 反審第 6 節）
  ['未定義名稱靜態檢查', 'core/static-undefined-test.mjs', ['{proto}', '{out}']],
  // 沒有 Chrome 時只跑端點部分（頁面部分在輸出中註明未做），所以不標要瀏覽器
  ['啟動煙霧測試', 'core/boot-smoke-test.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}']],
  ['後端', 'core/backend-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['裝置通行證', 'core/pass-test.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['安裝', 'core/install-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['插件打包', 'core/plugin-bundle-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['更新', 'core/update-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['AI 工具啟動殼', 'core/host-shim-test.mjs', ['{proto}', '{out}', '{port}']],
  ['宿主認證與隔離', 'core/certify-test.mjs', ['{proto}', '{out}', '{port}']],
  ['模型對齊', 'core/model-alignment-test.mjs', ['{proto}', '{out}', '{port}']],
  ['手機配對', 'core/phone-pair-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['伺服器安全反例', 'core/round3-server-safety-test.mjs', ['{proto}', '{out}', '{port}']],
  ['公司標誌', 'core/logo-test.mjs', ['{chrome}', '{out}', '{proto}', '{port}'], true],
  ['求助流程', 'core/help-test.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['主動出手', 'core/proactive-test.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['出錯提示', 'core/error-text-test.mjs', ['{chrome}', '{out}', '{proto}', '{port}'], true],
  ['旅程（主線）', 'core/journey.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}', 'main'], true],
  ['旅程（出錯）', 'core/journey.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}', 'errors'], true],
  ['答題', 'core/cdp-ask.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', path.join(FX, 'demo-14.json')], true],
  ['鏈（假 AI）', 'core/cdp-chain.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}', 'ok', '90'], true],
  ['鏈（缺 AI）', 'core/cdp-chain.mjs', ['{chrome}', '{out}', '{proto}', '{missing}', '{port}', 'missing', '60'], true],
  ['開機補做', 'core/catchup.mjs', ['{proto}', '{fake}', '{port}']],
  ['校對頁', 'core/proofread-page-test.mjs', ['{chrome}', '{out}', fileUrl(path.join(PROTO, 'proofread.html')) + '?data=fixtures/sample-company-page.js', fileUrl(path.join(FX, 'farm-page.js'))], true],
  ['目標日期', 'core/goal-dates-test.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}', '{span}'], true, 20],
  ['舊分頁', 'core/stale.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['並發', 'core/race.mjs', ['{proto}', '{out}', '{port}']],
  ['名稱表', 'core/names-check.mjs', ['{proto}', '{out}']],
  ['頁面字句鍵靜態核對', 'core/names-keys-test.mjs', ['{proto}']],
  ['常用名稱表純函數', 'core/terms-test.mjs', ['{proto}', '{out}']],
  ['會議紀錄資料脈絡純函數', 'core/context-test.mjs', ['{proto}']],
  ['測試輸出清理', 'core/test-output-test.mjs', ['{proto}', '{out}']],
  ['真實事件', 'core/event-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['帳本寫入純函數', 'core/ledger-state-test.mjs', ['{proto}', '{out}']],
  // 0.44.0 帳本讀取失敗不可清空（主線全面審查 2026-11-12 06-architecture 第 1 項）
  ['帳本讀取保護', 'core/state-guard-test.mjs', ['{proto}', '{out}']],
  ['資料結構表純函數', 'core/schema-test.mjs', ['{proto}', '{out}']],
  ['共用儲存函數', 'core/store-lib-test.mjs', ['{proto}', '{out}']],
  ['事項共用函數', 'core/item-ops-test.mjs', ['{proto}', '{out}']],
  ['三張清單補齊', 'core/schema-registry-test.mjs', ['{proto}', '{out}']],
  ['創辦人操作登記', 'core/founder-ops-test.mjs', ['{proto}', '{out}']],
  ['題目包分派對照', 'core/pack-dispatch-test.mjs', ['{proto}', '{out}']],
  ['確認單出單純函數', 'core/sheet-build-test.mjs', ['{proto}', '{out}']],
  ['確認單確認計劃純函數', 'core/sheet-confirm-test.mjs', ['{proto}', '{out}']],
  ['待決數字', 'core/pending-count-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['確認單頁面資料', 'core/sheet-view-test.mjs', ['{proto}', '{out}']],
  ['確認單頁面接口', 'core/sheet-api-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['確認單接線', 'core/sheet-wiring-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['確認單執行器', 'core/sheet-executor-test.mjs', ['{proto}', '{out}']],
  ['確認單補充', 'core/sheet-supplement-test.mjs', ['{proto}', '{out}']],
  ['補充重擬狀態', 'core/supplement-state-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['外殼放題不以已套用收起', 'core/no-applied-on-placement-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['下一個對外動作替換', 'core/next-action-lib-test.mjs', ['{proto}', '{out}']],
  ['確認單端對端', 'core/sheet-e2e-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['每次輸入先盤點接線', 'core/b19-wiring-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['每週訪問兩種答法共用一筆輸入', 'core/b06-interview-input-test.mjs', ['{proto}', '{out}']],
  ['對象說法不被訪問題吸收', 'core/voice-absorb-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['舊確認單被較新取代後完成', 'core/sheet-supersede-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['假設證據按對象接線', 'core/b15-wiring-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['沒有類型由 Zero 判斷接線', 'core/b18-wiring-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['事件交回項目純函數', 'core/event-items-test.mjs', ['{proto}', '{out}']],
  ['Zero 背景資料截至純函數', 'core/zero-asof-test.mjs', ['{proto}', '{out}']],
  ['日期先後純函數', 'core/date-precedence-test.mjs', ['{proto}', '{out}']],
  ['相對日期換算判斷', 'core/relative-why-test.mjs', ['{proto}', '{out}']],
  ['逐對象證據純函數', 'core/evidence-ops-test.mjs', ['{proto}', '{out}']],
  ['表格類型判斷純函數', 'core/form-type-test.mjs', ['{proto}', '{out}']],
  ['統一寫入：週訪談及想改計劃', 'core/b10-write-test.mjs', ['{proto}', '{out}']],
  ['依據日期按入口取值', 'core/b16-dates-test.mjs', ['{proto}', '{out}']],
  ['Zero 指示由分類表生成', 'core/b12-instructions-test.mjs', ['{proto}', '{out}']],
  ['旁欄寫入、完成對象及相關編號', 'core/b11-b14-test.mjs', ['{proto}', '{out}']],
  ['確認單收支可能重複', 'core/sheet-money-dup-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['事項清單、發生日期及每週訪問假定', 'core/b53-gaps-test.mjs', ['{proto}', '{out}']],
  ['跟進不可靜靜丟走', 'core/no-silent-drop-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['請 Zero 做一件事連到現有工作', 'core/request-target-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['更正及撤回輸入純函數', 'core/input-fix-test.mjs', ['{proto}', '{out}']],
  ['請 Zero 做及想改計劃的雜項行', 'core/request-misc-test.mjs', ['{proto}', '{out}']],
  ['U06 來源純函數', 'core/u06-sources-test.mjs', ['{proto}', '{out}']],
  ['F03 伺服器入口', 'core/inputfix-server-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['F03 更正或撤回接線', 'core/f03-wiring-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['F09 過期跟進接線', 'core/f09-wiring-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['F09 過期跟進線索純函數', 'core/f09-clue-unit-test.mjs', ['{proto}', '{out}']],
  ['F09 過期跟進線索', 'core/f09-clue-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['Zero 已自動處理', 'core/auto-handled-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['確認單雜項行接線', 'core/request-misc-wire-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['記下新進展帶對象', 'core/about-actor-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['統一收件', 'core/receive-input-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['帳本同步純函數', 'core/sync-ops-test.mjs', ['{proto}', '{out}']],
  ['名單作答純函數', 'core/people-answer-test.mjs', ['{proto}', '{out}']],
  ['名單最近接觸', 'core/brain-contact-test.mjs', ['{proto}', '{out}']],
  ['接下來題', 'core/what-next-test.mjs', ['{proto}', '{out}']],
  ['看板急件', 'core/dash-urgent-test.mjs', ['{proto}', '{out}']],
  ['新舊答案比對', 'core/legacy-answer-test.mjs', ['{proto}', '{out}']],
  ['下一步不重複', 'core/prospect-next-test.mjs', ['{proto}', '{out}']],
  ['頁面操作計作創辦人輸入', 'core/page-input-test.mjs', ['{proto}', '{out}']],
  ['Zero 統一過濾', 'core/for-zero-test.mjs', ['{proto}', '{out}']],
  ['伺服器第一批', 'core/server-a-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['白話編號轉換', 'core/plain-id-test.mjs', ['{proto}', '{out}']],
  ['F02 更正操作', 'core/f02-ops-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['F04 改答', 'core/amend-flow-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['F09 過期跟進接線', 'core/followup-wire-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['F04 改答純函數', 'core/amend-test.mjs', ['{proto}', '{out}']],
  ['F09 過期跟進純函數', 'core/followup-test.mjs', ['{proto}', '{out}']],
  ['收起及取回題目', 'core/question-close-test.mjs', ['{proto}', '{out}', '--server', '{port}', '{fake}']],
  ['重交概覽合併', 'core/overview-merge-test.mjs', ['{proto}', '{out}']],
  ['人物及機構名單', 'core/people-test.mjs', ['{proto}', '{out}']],
  ['人物及機構名單後台', 'core/people-backend-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  // 0.44.0 共用名稱比對 matchActorName（N 線；docs/evidence/journey-0440/dispatch/brief-n1.md 第 4 節）
  ['名單比對純函數', 'core/people-match-test.mjs', ['{proto}', '{out}']],
  // 0.44.0 K 線：改類別為團隊成員、角色寫入（setActorRole）
  ['改類別純函數', 'core/people-kind-test.mjs', ['{proto}', '{out}']],
  // 0.44.0 K 線：改類別對話框「團隊成員」的端點及頁面（回歸第 7、8 項）；伺服器 port，Chrome port+1
  ['改類別團隊成員', 'core/cdp-people-kind.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  // 0.44.0 F 線：事實鍵及題目收起純函數
  ['事實合併純函數', 'core/fact-ops-test.mjs', ['{proto}', '{out}']],
  // 0.44.0 資訊模型第一期流程驗收（開關打開；驗收 1、2、3、5、7 及升級清理）
  ['事實合併流程（開關打開）', 'core/fact-flow-test.mjs', ['{proto}', '{out}']],
  ['已代你收起：網頁作答及取回（開關打開）', 'core/cdp-fact-answer.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['常用名稱表頁面', 'core/cdp-terms.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['會議紀錄資料脈絡頁面', 'core/cdp-context.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['Zero 整理名單', 'core/people-sync-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['公司概覽確認後狀態', 'core/overview-state-test.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['後台收件與回饋', 'core/inputs-v040-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  // 0.44.0 附件「重新讀取」真的叫伺服器（主線全面審查 2026-11-12）
  ['重新讀取按鈕', 'core/cdp-reread-button.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['0.40.2 十項修正', 'core/fixes-0402-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['Zero 團隊分工設計純函數', 'core/roles-design-test.mjs', []],
  ['Zero 團隊崗位接線', 'core/roles-run-test.mjs', ['{proto}', '{out}', '{port}']],
  ['Zero 團隊伺服器', 'core/roles-server-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['看板崗位及節奏畫面資料', 'core/roles-dash-test.mjs', ['{proto}', '{out}']],
  ['Zero 崗位題目', 'core/roles-ask-test.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['崗位指示及示範', 'core/roles-prompts-test.mjs', ['{proto}', '{out}']],
  ['Zero 團隊端到端', 'core/roles-chain-test.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['與 Zero 討論指令', 'core/tell-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['Office 轉文字', 'core/office-text-test.mjs', []],
  // 0.42.0 會議紀錄
  ['PDF 轉文字', 'core/pdf-text-test.mjs', []],
  ['逐字稿純函數', 'core/transcript-lib-test.mjs', []],
  ['會議紀錄共用模組', 'core/minutes-lib-test.mjs', ['{proto}', '{out}']],
  ['會議紀錄外殼', 'core/minutes-run-test.mjs', ['{proto}', '{out}', '{port}']],
  ['會議紀錄伺服器', 'core/minutes-server-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['會議紀錄頁面', 'core/cdp-minutes.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  // 0.44.0 交事類型切換與逐字稿講者確認（ARL 反審 2026-11-12 第二節問題 5）
  ['交事類型切換', 'core/cdp-minutes-switch.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['Google 連結取回', 'core/link-fetch-test.mjs', []],
  ['試開外部連結', 'core/link-check-test.mjs', []],
  ['輸入狀態純函數', 'core/input-status-test.mjs', ['{proto}', '{out}', '{port}']],
  ['技能文字', 'core/skills-text-test.mjs', ['{proto}', '{out}']],
  ['慶祝紀錄', 'core/celebration-test.mjs', []],
  ['示範保護', 'core/event-demo-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['待決排序', 'core/todo-test.mjs', ['{proto}', '{out}', '{port}']],
  ['首頁業務主線', 'core/founder-op-test.mjs', ['{proto}', '{out}', '{port}']],
  ['由文件預填', 'core/prefill-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['由文件預填頁面', 'core/cdp-prefill.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['八題及生意模式純函數', 'core/intake-v2-test.mjs', ['{proto}', '{out}']],
  ['八題及生意類別', 'core/biztype-test.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['Zero 稱呼', 'core/zero-voice-test.mjs', ['{proto}', '{out}']],
  ['和 Zero 一起想', 'core/ideate-test.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['給意見', 'core/cdp-feedback.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['第一天', 'core/cdp-firstday.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['告訴 Zero 文件核對', 'core/cdp-intake-check.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['慶祝', 'core/cdp-celebration.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['新手收尾', 'core/novice-test.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['入門頁', 'core/welcome-test.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['首頁業務主線頁面', 'core/main-line-page-test.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['階段 B 頁面', 'core/cdp-desk-b.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['公司概覽', 'overview/overview-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['監察台', 'dashboard/dash-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
    ['日程月曆與改日期', 'dashboard/calendar-test.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['監察台頁面', 'dashboard/cdp-dash.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['生意大腦', 'dashboard/brain-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['生意大腦第二批機械核對', 'dashboard/brain-second-batch-test.mjs', ['{proto}']],
  ['生意大腦第三批補完', 'dashboard/brain-third-completion-test.mjs', ['{proto}']],
  ['生意大腦第一批純函數', 'dashboard/brain-first-batch-test.mjs', ['{proto}']],
  ['生意大腦接帳本', 'dashboard/brain-ledger-test.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['生意大腦觸發表', 'dashboard/brain-c2-test.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['生意大腦頁面', 'dashboard/cdp-brain.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['修正', 'dashboard/fix-test.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['監察台對齊版', 'dashboard/v2-test.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['一個殼與運作環', 'dashboard/shell-de-test.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['站點完成後', 'dashboard/strip-done-test.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['自足檢查', 'dashboard/plain-test.mjs', ['{out}', '{proto}', '{fake}']],
  ['紅藍對打', 'debate/debate-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['紅藍對打頁面', 'debate/cdp-debate.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['情景演練', 'practice/practice-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['網上工具與對話協定', 'practice/web-chat-unit.mjs', ['{proto}']],
  ['情景演練頁面', 'practice/cdp-practice.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['上網', 'web/web-test.mjs', ['{proto}', '{out}', '{port}', '{web}']],
  ['經營節奏 14 日', 'rhythm/rhythm-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['經營節奏 14 日（21:00 後開始）', 'rhythm/rhythm-test.mjs', ['{proto}', '{out}', '{port}', '{fake}', '2026-10-29T21:30:00']],
  ['伺服器定時', 'rhythm/server-tick-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['排程登記', 'rhythm/schedule-test.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}']],
  ['自動開工設定', 'rhythm/rhythm-edit-test.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['每週訪問', 'rhythm/interview-test.mjs', ['{proto}', '{out}', '{port}', '{fake}', '{chrome}'], true],
  ['業績純函數', 'core/money-lib-test.mjs', ['{proto}', '{out}']],
  // 0.44.0 可能重複入帳提示（brief-r1 第 2.2 節；主線全面審查 M1 第 17–19 項）
  ['業績重複提示純函數', 'core/money-dup-test.mjs', ['{proto}', '{out}']],
  ['延伸功能純函數', 'core/ext-lib-test.mjs', ['{proto}', '{out}']],
  ['業績匯入解讀', 'core/money-import-test.mjs', ['{proto}', '{out}']],
  ['延伸功能讀寫', 'core/ext-store-test.mjs', ['{proto}', '{out}']],
  ['業績頁面計算', 'core/money-view-test.mjs', ['{proto}', '{out}']],
  ['延伸功能頁面計算', 'core/ext-view-test.mjs', ['{proto}']],
  ['業績合併', 'core/money-merge-test.mjs', ['{proto}', '{out}']],
  ['收據確認', 'core/receipt-test.mjs', ['{proto}', '{out}']],
  ['公司紀錄輸出', 'core/records-test.mjs', ['{proto}', '{out}']],
  ['延伸功能起草', 'core/ext-draft-test.mjs', ['{proto}', '{out}']],
  ['業績端點', 'core/money-api-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['延伸功能端點', 'core/ext-api-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['業績頁面', 'core/cdp-money.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['收據確認頁面', 'core/cdp-receipt.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['延伸功能頁面', 'core/cdp-ext.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['測試刪除守門', 'core/out-guard-test.mjs', ['{proto}', '{out}']],
  ['測試刪除靜態檢查', 'core/test-delete-static-test.mjs', ['{proto}', '{out}']],
  ['匯入原檔清理', 'core/import-original-test.mjs', ['{proto}', '{out}']],
  ['更新清單核對', 'core/update-manifest-test.mjs', ['{proto}', '{out}']],
  ['審閱修正甲', 'core/review-fix-a-test.mjs', ['{proto}', '{out}']],
  ['審閱修正乙', 'core/review-fix-b-test.mjs', ['{proto}', '{out}']],
  ['最後修正甲', 'core/review-fix-c-test.mjs', ['{proto}', '{out}']],
  ['最後修正乙', 'core/review-fix-d-test.mjs', ['{proto}', '{out}']],
  ['最後修正丙（畫面）', 'core/cdp-final-fix.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  // 0.44.0 開局旅程及商業模式卡（接口文件 docs/evidence/journey-0440/contracts-0440.md 第 8 節）
  ['商業模式卡解析', 'core/model-cards-lib-test.mjs', ['{proto}', '{out}']],
  ['生意模式圖純函數', 'core/canvas-lib-test.mjs', ['{proto}', '{out}']],
  ['開局旅程後端', 'core/journey-backend-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['開局旅程頁面', 'core/cdp-journey.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['生意模式圖頁面', 'core/cdp-canvas.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  // 0.44.0 會議紀錄改版（方案 B；docs/evidence/journey-0440/dispatch/brief-m1.md）
  ['會議紀錄改版', 'core/minutes-v2-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['會議紀錄共用檢查', 'core/minutes-check-test.mjs', ['{proto}', '{out}']],
  // 0.43.0 收據入帳修正（併入 0.44.0；docs/evidence/release-0430/receipt-fix/README.md）
  // 0.44.0 R 線加了庚段（埠 port+10 至 port+16），埠段改為 20 個
  ['收據入帳（真實 AI 形狀）', 'core/receipt-event-test.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true, 20],
  // 0.44.0 按日期逐項判斷（docs/evidence/journey-0440/dispatch/p-plan.md）；頁面測試用 port 起 8 個埠（伺服器 +0／+2／+4／+6，Chrome +1）
  ['日期判斷流程', 'core/date-precedence-flow-test.mjs', ['{proto}', '{out}', '{port}']],
  ['日期判斷頁面', 'core/cdp-date-precedence.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['確認單畫面', 'core/cdp-sheet.mjs', ['{chrome}', '{out}', '{proto}', '{port}'], true],
  ['名單記下新進展', 'dashboard/cdp-list-log.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['接下來卡', 'dashboard/cdp-what-next.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['更正答案畫面', 'core/cdp-amend.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['首頁全部失敗輸入', 'core/cdp-failed-inputs.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['名單整理題', 'core/cdp-people-sync.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['重交概覽合併', 'core/cdp-overview-merge.mjs', ['{chrome}', '{out}', '{proto}', '{port}'], true],
  ['不用再問', 'core/cdp-no-need.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['過期跟進作答', 'core/cdp-overdue.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['C01 作答頁入口', 'core/cdp-c01-ask.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['C01 看板承諾及入口', 'dashboard/cdp-c01.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['U06 對象說法及事項來源', 'core/cdp-u06.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['F03 更正或撤回輸入', 'core/cdp-f03.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  ['Zero 已自動處理（畫面）', 'core/cdp-auto-handled.mjs', ['{chrome}', '{out}', '{proto}', '{fake}', '{port}'], true],
  // 0.44.0 附件每份 25MB、合共 50MB（docs/evidence/attachment-size-2026-11-12/fable-analysis.md「回歸測試」）；port 延遲代理、+5 主伺服器、+8 造 500 實例
  ['附件上限', 'core/attach-size-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  // 0.44.0 名單比對（N 線；docs/evidence/people-team-2026-11-12/fable-analysis.md「回歸測試」第 1、2、4、6、9 項）；直接叫外殼，不用埠
  ['名單比對流程', 'core/people-match-flow-test.mjs', ['{proto}', '{out}', '{port}']],
  // 0.44.0 每週訪問被舊一期阻擋（docs/evidence/journey-0440/dispatch/brief-f2.md 第 4.4a 節）；直接叫外殼，不用埠
  ['假設題收起與取回', 'core/assume-closure-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['每週訪問下一期', 'core/interview-period-test.mjs', ['{proto}', '{out}', '{port}']],
  ['每週訪問下一期（開關打開）', 'core/interview-period-test.mjs', ['{proto}', '{out}', '{port}', 'on']],
  ['自動停工恢復資料', 'core/c03-test.mjs', ['{proto}', '{out}']],
  ['每週訪問收起及取回', 'core/interview-exit-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  // 0.45.0 地基乙 11-14：多張確認單矩陣（已知限制格不計結束碼）及當日修正
  ['多張確認單場景矩陣', 'core/sheet-matrix-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['請 Zero 做事及改計劃進度照實', 'core/request-progress-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['已收起題的答案不記為答案', 'core/closed-answer-reopen-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['舊版收起期間答案取回後可再答', 'core/legacy-closed-answer-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['更正這次輸入後的顯示', 'core/input-fix-view-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['日常工作背景事項清單', 'core/rhythm-items-test.mjs', ['{proto}', '{out}', '{port}', '{fake}']],
  ['想改計劃一次加多個里程碑', 'core/order-multi-add-test.mjs', ['{proto}', '{out}']]
];
// 結果：最後一行「x / y」「x/y passed」「x/y 通過」；冇總數就睇有冇 FAIL 行
function verdict(text, code) {
  const fails = (text.match(/^FAIL\b/gm) || []).length;
  // 測試自行略過的核對（例如快照內讀不到 git 基準版）：不改判，但要在每組及總結列出，不可靜靜當作全部做過
  const skips = (text.match(/^SKIP\b/gm) || []).length, skipped = skips ? { skips } : {};
  const sums = [...text.matchAll(/(?:^|\s)(\d+)\s*\/\s*(\d+)(?=\s*(?:passed|通過|$))/gm)];
  const last = sums.pop();
  // 0 個核對一律不算通過（t > 0、passes > 0），由呼叫者列為「未執行」並計入不通過
  if (last) { const [p, t] = [Number(last[1]), Number(last[2])]; return { pass: p === t && t > 0 && !fails && code === 0, score: p + '/' + t, ...skipped }; }
  const passes = (text.match(/^PASS\b/gm) || []).length;
  return { pass: passes > 0 && !fails && code === 0, score: passes + '/' + (passes + fails), ...skipped };
}
function run(file, args) {
  return new Promise(resolve => {
    // SOS_NO_OPEN：伺服器唔會開系統瀏覽器（裝置通行證嘅一次性連結由測試自己兌換）
    const env = { ...process.env, SOS_TEST_OUT: args.out, SOS_NO_OPEN: '1', CZ_NO_WELCOME: '1', SOS_CODEX_AUTH: path.join(args.out, 'no-real-codex-auth.json') };
    for (const k of ['SOS_DATA', 'SOS_SIM', 'SOS_ADAPTER', 'SOS_FAKE_PAGE']) delete env[k];
    const child = spawn(process.execPath, [path.join(HERE, file), ...args.list], { cwd: path.dirname(path.join(HERE, file)), env, stdio: ['ignore', 'pipe', 'pipe'] });
    let text = ''; child.stdout.on('data', d => { text += d; }); child.stderr.on('data', d => { text += d; });
    const kill = setTimeout(() => child.kill(), 20 * 60000);
    child.on('exit', code => { clearTimeout(kill); resolve({ text, code }); });
  });
}
// 埠段分配：每組佔 [起點, 起點 + 段大小)，段與段不重疊，也不含不可用的埠
function allocatePorts() {
  const plan = new Map(); let p = PORT; const taken = [];
  for (const [i, [name, file, , , span = 10]] of TESTS.entries()) {
    if (ONLY.length && !ONLY.some(o => name.includes(o) || file.includes(o))) continue;
    while (RESERVED.some(r => r >= p && r < p + span)) p += 10;
    const seg = { name, from: p, to: p + span - 1, span };
    const clash = taken.find(t => seg.from <= t.to && t.from <= seg.to);
    if (clash) { console.log(`埠段重疊：${seg.name} ${seg.from}-${seg.to} 與 ${clash.name} ${clash.from}-${clash.to}`); process.exit(2); }
    taken.push(seg); plan.set(i, seg); p += span;
  }
  return { plan, taken };
}
const PORTS = allocatePorts();
if (argv.includes('--ports')) {
  for (const t of PORTS.taken) console.log(`${t.from}-${t.to}（${t.span}）${t.name}`);
  console.log(`共 ${PORTS.taken.length} 組，埠段互不重疊`);
  process.exit(0);
}
const results = [];
let evidenceBytes = 0;
function writeSummary(finished, output) {
  const summary = { at: new Date().toISOString(), proto: PROTO, chrome: CHROME, results, finished };
  if (output) summary.output = output;
  fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(summary, null, 2));
}
console.log(`原型：${PROTO}\n輸出：${OUT}\nChrome：${CHROME || '（冇；要瀏覽器嘅測試唔會跑）'}\n`);
for (const [i, [name, file, params, browser]] of TESTS.entries()) {
  if (ONLY.length && !ONLY.some(o => name.includes(o) || file.includes(o))) continue;
  const seg = PORTS.plan.get(i), port = seg.from;
  const out = path.join(OUT, 'runs', pad(i + 1) + '-' + path.basename(file, '.mjs'));
  if (browser && !CHROME) {
    results.push({ name, file, pass: false, score: '未跑', note: '冇 Chrome', evidence: null, leftBytes: 0 });
    writeSummary(false);
    console.log(`－ ${name}：未跑（冇 Chrome）`); continue;
  }
  quietly(() => updateOutputMarker(OUT, { heartbeatAt: new Date().toISOString() }));
  const map = { '{proto}': PROTO, '{out}': out, '{port}': String(port), '{span}': String(seg.span), '{fake}': AD.fake, '{web}': AD.web, '{missing}': AD.missing, '{chrome}': CHROME };
  const list = params.map(p => map[p] ?? p);
  const t0 = Date.now(), log = path.join(OUT, 'logs', pad(i + 1) + '-' + path.basename(file, '.mjs') + '.txt');
  let { text, code } = await run(file, { list, out });
  fs.writeFileSync(log, text);
  // 得分 0/0：測試根本沒有執行任何核對，另列「未執行」，不與「不通過」混在一起
  const notRunOf = r => r.score === '0/0';
  let v = verdict(text, code), first = null;
  // 唔通過就自動重試一次（機器忙時嘅時序問題）；兩次都照記，總結標明「重試後通過」
  if (!v.pass) {
    first = v.score;
    const retryOut = path.join(out, 'retry');
    const retryList = list.map((arg, j) => params[j] === '{out}' ? retryOut : arg);
    ({ text, code } = await run(file, { list: retryList, out: retryOut }));
    fs.writeFileSync(log.replace(/\.txt$/, '-retry.txt'), text);
    v = verdict(text, code);
  }
  let evidence = null;
  if (!v.pass) {
    evidence = quietly(() => collectFailureEvidence(out, path.join(OUT, 'failed', path.basename(out)), { maxBytes: Math.min(FAILURE_GROUP_MAX_BYTES, Math.max(0, FAILURE_RUN_MAX_BYTES - evidenceBytes)) }));
    evidenceBytes += evidence ? evidence.bytes : 0;
  }
  let cleared = { removed: false, left: [] };
  if (!KEEP_RUNS && fs.existsSync(out)) cleared = quietly(() => safeRemove(out, OUT), cleared);
  const leftBytes = dirSize(out);
  const notRun = !v.pass && notRunOf(v);
  results.push({ name, file, port, ...v, ...(notRun ? { notRun: true } : {}), ...(first ? { retried: true, firstScore: first } : {}), seconds: Math.round((Date.now() - t0) / 1000), evidence, leftBytes, ...(cleared.left.length ? { cleanupLeft: cleared.left } : {}) });
  writeSummary(false);
  console.log(`${v.pass ? '✓' : '✗'} ${name}：${notRun ? '未執行（0/0，計作唔通過）' : v.score}${v.skips ? '（有 ' + v.skips + ' 項略過）' : ''}${first ? (v.pass ? '（重試後通過；第一次 ' + first + '）' : '（重試都唔通過；第一次 ' + first + '）') : ''}（${Math.round((Date.now() - t0) / 1000)} 秒）`);
}
const notRunList = results.filter(r => r.notRun), failed = results.filter(r => !r.pass && !r.notRun), retriedOk = results.filter(r => r.pass && r.retried);
if (!KEEP_RUNS && fs.existsSync(path.join(OUT, 'runs'))) quietly(() => safeRemove(path.join(OUT, 'runs'), OUT));
quietly(() => updateOutputMarker(OUT, { state: 'finished', heartbeatAt: new Date().toISOString() }));
const pruned = quietly(() => pruneOutputs(OUTPUT_ROOTS, OUT), { removed: [] });
const output = { bytes: dirSize(OUT), removedOld: pruned.removed, ...(cleanupErrors.length ? { cleanupErrors } : {}) };
writeSummary(true, output);
// 未執行（0 個核對）一律計入唔通過；有略過的組另列，提示要另行核實
const skippedList = results.filter(r => r.skips);
console.log(`\n${results.length - failed.length - notRunList.length}／${results.length} 項通過${retriedOk.length ? '（其中 ' + retriedOk.length + ' 項重試後通過：' + retriedOk.map(r => r.name).join('、') + '）' : ''}；唔通過 ${failed.length + notRunList.length} 項${failed.length ? '：' + failed.map(r => r.name).join('、') : ''}${notRunList.length ? '（其中未執行，即 0 個核對，' + notRunList.length + ' 項：' + notRunList.map(r => r.name).join('、') + '）' : ''}${skippedList.length ? '；有略過核對 ' + skippedList.length + ' 項：' + skippedList.map(r => r.name + '（' + r.skips + '）').join('、') : ''}${failed.length || notRunList.length ? '（逐項紀錄：' + path.join(OUT, 'logs') + '）' : ''}`);
console.log('輸出保留 ' + (output.bytes / 1024 / 1024).toFixed(1) + ' MB');
process.exit(failed.length || notRunList.length ? 1 : 0);
