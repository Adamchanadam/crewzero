---
name: install
description: "安裝 CrewZero（零號隊員：Zero 團隊與創辦人一起經營初創的工具）到創辦人的項目，並可開啟、重新登記或移除每日自動開工。Only for CrewZero, not a general installer. Use when the founder asks to install CrewZero (e.g. /crewzero:install in Claude Code, 「安裝 CrewZero」), or says 「安裝排程」「重新登記排程」「移除排程」「排程狀態」. Every write and daily auto-start approval needs the founder's explicit approval in this conversation first."
---

<!--
CrewZero 插件入面嘅安裝指令（只係轉接層，核心係程式資料夾入面嘅 install.mjs 同 adapters/scheduler/install-schedule.mjs）。
第一版只支援 Claude Code（2026-12-02 收起 Codex 及 Antigravity：Codex 背景工作擋不住讀取工作資料夾以外的檔）；程式隨插件附帶，喺插件資料夾入面嘅 program/（由開發會話用 build-plugin.mjs 生成）。呢個檔唔寫任何本機絕對路徑。
-->

CrewZero 係 Zero 團隊同創辦人一齊經營初創嘅工具。安裝會喺項目入面新增一個 `crewzero/` 資料夾（程式檔同一個空嘅 `data/`），唔改項目其他檔；之後創辦人批准，已開啟的 CrewZero 伺服器每日按時開工。

創辦人亦可以在 CrewZero 的系統頁自行開關和更改自動開工時間；原有批准規則不變。

## 指令叫法

第一版只支援 Claude Code。下面凡係叫創辦人「輸入」指令嘅地方：安裝 `/crewzero:install`；打開 CrewZero（每日入口）`/crewzero:dashboard`；和 Zero 討論 `/crewzero:discuss`；更新 `/crewzero:update`。創辦人喺其他 AI 工具用緊：照實講第一版只支援 Claude Code，Zero 嘅背景工作要用 Claude Code。

## 先搵三個位置

- **程式來源（下面寫做 `<程式>`）**：呢份 SKILL.md 喺插件資料夾嘅 `skills/install/` 入面；由呢份 SKILL.md 所在嘅資料夾向上兩層就係插件資料夾，入面嘅 `program` 資料夾就係 `<程式>`。Claude Code 載入技能時講「Base directory for this skill」（即 `skills/install/`）。冇講路徑先用後備：按次序檢查 `~/.claude/plugins/cache/crewzero/crewzero/<版本>/program`、`~/.claude/plugins/cache/startup-os/crewzero/<版本>/program`（由 startup-os 轉用嘅電腦，市集資料夾可能仍用舊名）（`~` 係而家登入用戶嘅個人資料夾；有幾個 `<版本>` 資料夾就用版本號最大嗰個），用第一個有 `install.mjs` 嘅。除此之外唔好用任何寫死嘅路徑；搵唔到 `<程式>/install.mjs` 就話畀創辦人知插件唔完整，請佢重新安裝插件，然後停。
- **安裝資料夾（下面寫做 `<安裝>`）**：由你而家對話嘅工作資料夾開始，逐層向上搵：先搵 `crewzero/ask.mjs`，搵唔到再搵 `startup-os/ask.mjs`（改名前裝嘅舊版安裝）。用搵到嗰個；佢所在嘅資料夾（`crewzero` 或 `startup-os`）就係 `<安裝>`。兩個都搵唔到即係未安裝。
- **項目根（下面寫做 `<項目根>`）**：搵到 `<安裝>` 就係佢嘅上一層；未安裝就係而家對話嘅工作資料夾。唔肯定係唔係創辦人嘅項目，就問佢一次。

## 創辦人要安裝（`/crewzero:install`）

0. **先檢查環境**：執行 `node --version`。失敗就講「CrewZero 需要一個叫 Node.js 的免費程式才可以運行。請到 https://nodejs.org 下載標示 LTS 的版本並安裝，裝好後重開這個 AI 工具，再輸入安裝指令。」然後停。
   - 如果 `<項目根>` 係創辦人個人資料夾、桌面或者磁碟根目錄，先建議「為這門生意建立一個專用資料夾」，徵得同意後先繼續。
1. 如果已經搵到 `<安裝>`：唔好再安裝。
   - `<安裝>` 係舊版（`startup-os/`，或者 `<安裝>/VERSION` 低於 0.50.0 或讀唔到）：講「這份是舊版 CrewZero，照舊運作；新版不讀舊資料，要用新版請在新的資料夾安裝（不可放在這個項目資料夾之內）」，然後停；唔好提議更新，亦唔好登記排程（需求第五節第 3、6 點）。
   - `<安裝>` 係 `crewzero/` 而版本係 0.50.0 或以上：講「呢個項目已經安裝咗 CrewZero」；想換新版本嘅話叫佢輸入更新指令 `/crewzero:update`（安裝命令唔會覆寫）。再問佢要唔要登記或者重新登記每日排程，要就跳去「登記每日排程」。
2. **寫入之前一定要停**：講「將在「<資料夾名稱>」資料夾內加入 CrewZero，不會改動其他資料。好嗎？」（以實際項目資料夾名稱代入 `<資料夾名稱>`）然後停，等創辦人答。冇答「好」（或者同樣明確嘅同意）就唔好做任何寫入。
3. 創辦人答「好」之後執行：`node "<程式>/install.mjs" "<項目根>"`
   - 結束碼 0：安裝完成，照命令印出嘅結果用一兩句話講。之後 `<安裝>` 就係 `<項目根>/crewzero`。
   - 結束碼 2：已經安裝，冇改任何檔；照命令印出嘅一句講（舊版就照講「在新的資料夾安裝」，唔好提議更新，然後停；新版有新版本先講「要更新請輸入 `/crewzero:update`」，然後跳去「登記每日排程」）。
   - 結束碼 3：上層資料夾已有 CrewZero 安裝，冇改任何檔；照命令印出嘅一句講，請創辦人揀一個唔喺嗰個資料夾之內嘅新資料夾，然後停。
   - 其他：照印出嘅原因話畀創辦人知（用白話講原因同點做，見「命令出錯時點講」），唔算完成；唔好自己改檔或者再試第二種方法。
4. 跟住做「登記每日排程」。
5. 最後打開 CrewZero：`node "<安裝>/ask.mjs" --dashboard`。話畀創辦人知已經打開，下一步是頁頂「AI 工具未設定」的「前往設定」。最後一定要說：「以後在 AI 對話說「打開 CrewZero」，便可再次打開；想先和 Zero 傾一傾，說「和 Zero 討論」。」（第一版收起觀察工作資料夾，唔好加 `--observe`。）

## 登記每日自動開工（亦處理「安裝排程」「重新登記排程」）

1. 先讀取排程說明：`node "<安裝>/adapters/scheduler/install-schedule.mjs"`。向創辦人講清每天時間、伺服器必須開着、錯過後會在 24 小時內補做一次（只補最近一次；當日已開過工就不補），然後問「批准每日自動開工？」。先停，等創辦人答。
2. 創辦人答「批准」後執行：`node "<安裝>/adapters/scheduler/install-schedule.mjs" --register`
   - 成功：如伺服器未開，必須如實說「打開 CrewZero 一次後開始生效」；並講明電腦重開後要打開一次 CrewZero 才會恢復。
3. 登入電腦時自動打開 CrewZero 第一版不提供（2026-12-02 收起：未經真機驗證）；唔好加 `--autostart`。創辦人問起就照講：重開電腦後要先說一次「打開 CrewZero」，Zero 才會按時開工。
4. 創辦人唔批准每日自動開工：講「系統頁會寫『未開啟』；之後想開啟，在對話輸入『安裝排程』」。

## 其他要求

- 「移除排程」：先問一次「移除之後，伺服器不會再每日自動開工，登入啟動亦會移除，確定嗎？」，答確定先執行 `node "<安裝>/adapters/scheduler/install-schedule.mjs" --remove`。
- 「排程狀態」：執行 `node "<安裝>/adapters/scheduler/install-schedule.mjs" --status`。先讀第一行 JSON 的 `ok`；如為 `false`，只說「暫時未能讀取每日排程的狀態，請稍後再試。」；如為 `true`，才用一句話講第二行內容。
- 排程登記名：新安裝係 `crewzero-` 開頭；改名前登記嘅舊版排程係 `startup-os-` 開頭，命令會自己認得，唔使你處理。

## 命令出錯時點講

命令印出英文、錯誤代號、路徑或者命令嘅時候，唔好照抄畀創辦人。用一兩句白話講：發生咗乜（一個簡單原因），同佢下一步可以點做（例如稍等十秒再講一次、關閉其他開住嘅程式、重新開機）。英文原文只留畀你自己理解；唔好叫創辦人執行任何命令或者打開任何檔案，亦唔好自己改檔或者再試第二種方法。下面寫「照印出嘅原因講」嘅地方，都係咁講。

## 一定要守

- 寫入項目、每日自動開工、移除排程，每一樣都要創辦人喺今次對話明確答應先做。
- 唔好手改 `<安裝>/data/` 入面任何檔；唔好為咗「修好」而刪除、覆寫或者改名 `<安裝>`（包括舊版嘅 `startup-os/`）。
- 唔好叫創辦人自己執行檔案；命令由你執行。
