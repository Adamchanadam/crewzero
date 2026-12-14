# CrewZero（零號隊員）

創業起步常常孤軍作戰。Zero 是你的 AI 隊員，在背後陪你由構思開始一起打拚。CrewZero 在你的電腦上運行，配合已安裝並登入的 Claude Code 使用（第一版只支援 Claude Code）：Zero 團隊先替你整理資料、上網查證，並把要你決定的事列成題目；見客、收款、簽約仍由你決定和去做。

- 介紹頁：https://adamchanadam.github.io/crewzero/
- 原始碼及版本說明：https://github.com/Adamchanadam/crewzero

## 0.51.0（2026-12-14）

以下功能已用真實 AI 及真瀏覽器逐項試過：

- 開局：建立公司概覽。
- 交入一件事：要你決定的改動先出確認單，你確認後才寫入。
- 每日開工的「今日一頁」及驗收：Zero 先研究，程式照紀錄印事實，Zero 再寫判斷及建議。
- 待決事項及每週訪問：文字答案經確認單才寫入；下一個對外動作可按完成、改期、取消及還原；Zero 提議改公司資料時附出處，你可採用、不採用或自己改，不採用的不會再提；較大的相片先自動縮小才交給 Zero。
- 更正及撤回：撤回一次輸入，它改過的項目會還原；之後再改過的，或所屬里程碑已封存等不能還原的，留給你定並寫明原因；可改日期、改類型。
- 業績：收入、支出、淨額、付款客戶按整個月計，資金注入另列、不計入收入；按篩選列出的就是該格計入的紀錄；交收據給 Zero 可附相片，或只貼收據文字。

已知限制：

- 生意大腦（連人物及團隊頁、會後紀錄）、會議紀錄及和 Zero 討論、出錯及中斷時的處理，沿用起點版本，未逐項試過。
- 只貼收據文字時，金額要連貨幣寫，例如「HK$300」；「付 300」「80$」「300 HKD 2 件」一類寫法不當金額，畫面會叫你補寫。
- 撤回改了下一個對外動作的輸入後，Zero 按舊動作出的補資料題仍在待決事項，答「不知道」即可。
- 用一般問題答過的事，公司資料清單仍顯示「未定」，可在公司概覽頁自己改。
- 只支援 Claude Code 及 Windows。

## 你需要

- Windows 電腦及 [Node.js](https://nodejs.org)（免費程式）。
- 已安裝並登入的 Claude Code。第一版只支援 Claude Code：Zero 的背景工作要擋住讀取工作資料夾以外的檔，暫時只有 Claude Code 經實測做得到。CrewZero 要在你的電腦上運行，claude.ai 網頁版及手機程式的對話不能使用。

## 安裝插件（每部電腦一次）

| 工具 | 在已登入的 AI 對話交給它 |
|---|---|
| Claude Code | 輸入 `/plugin marketplace add Adamchanadam/crewzero`，再輸入 `/plugin install crewzero@crewzero` |

## 指令

| 用途 | Claude Code |
|---|---|
| 安裝到你的生意資料夾 | `/crewzero:install` |
| 打開 CrewZero（每日入口） | `/crewzero:dashboard` |
| 和 Zero 討論 | `/crewzero:discuss` |
| 更新程式 | `/crewzero:update` |

亦可在 AI 對話直接說「安裝 CrewZero」「打開 CrewZero」「和 Zero 討論」或「更新 CrewZero」。安裝及更新前，AI 工具都會先問過你。

## CrewZero 在你電腦上做的事

- **資料位置**：在你指定的生意資料夾內建立 `crewzero/`，程式及公司資料只存放在這裏。更新只換程式，不改動 `crewzero/data/`。業績紀錄及生意模式圖的資料同樣存放在這個資料夾內。
- **本機網頁**：開啟本機網頁伺服器，只接受這部電腦（127.0.0.1）的連線，埠號由 4400 起（到 4409）。你在頁頭「更多」→「用手機開」開啟時，才另外在家中或辦公室網絡的私人位址開放，只限已配對的裝置；配對可隨時撤銷；30 分鐘沒有手機使用即自動關閉。
- **啟動 AI 工具**：Zero 的工作由你已登入的 AI 工具完成。CrewZero 在你的生意資料夾內啟動該工具；啟動前，名稱含 TOKEN、KEY、SECRET、PASSWORD、CREDENTIAL、BEARER、OAUTH 或以 CLAUDE 開頭的環境變數一律移除，不交給該工具。工作內容會經該工具送到其服務供應商，按該工具的條款處理。
- **上網研究**：AI 工具可按工作需要上網搜尋及開啟網頁。
- **自動開工**：你在系統分頁開啟後，每日自動開工由已開啟的 CrewZero 伺服器按你選的經營節奏進行。第一版不提供登入時自動打開：重新開機後，在 AI 對話說「打開 CrewZero」，Zero 才會按時開工。
- **CrewZero 程式本身的網絡連線**，只有以下三種：
  - 你貼上 Google 文件、試算表或簡報連結時，從 `docs.google.com` 下載匯出副本，存為附件。
  - Zero 在產出引用的外部網址，以 HTTPS 試開一次，確認能否開啟，不讀取或儲存網頁內容；本機及私人網段的位址一律不連線。
  - 認證 AI 工具時，連線 `https://example.com/`，確認這部電腦能上網。
- **給意見**：CrewZero 沒有使用統計。頁面上的「給意見」會先列出要送出的內容（評分、你寫的意見、使用階段、版本及 AI 工具名稱），你按送出，才經瀏覽器交到開發者的 Google 表單。「支持 CrewZero」只是連結。

## 關閉及移除

**關閉**：CrewZero 打開後在背景運行，直至你關閉它或重新開機。要關閉，在生意資料夾的 AI 對話請它執行 `node crewzero/stop.mjs .`。Zero 工作進行中不會關閉，請等完成再試；有程序未能核對是這份安裝的，不會被終止，會請你重新開機。

**移除**：在生意資料夾的 AI 對話說「照 crewzero/START-HERE.md 移除 CrewZero」（下面同一組步驟寫在安裝資料夾內的 `START-HERE.md`）。AI 工具會逐項列出，你答「好」才做；要刪的項目一律移到資源回收筒（可還原），不會強制刪除。

1. 執行 `node crewzero/stop.mjs . --where`：關閉 CrewZero，並列出第 3、4 項在這部電腦的實際位置及數目（這個命令本身不刪任何檔案）。
2. 如曾開啟「登入時打開 CrewZero」，執行 `node crewzero/adapters/scheduler/install-schedule.mjs --remove`。
3. 生意資料夾內的 `crewzero` 資料夾：程式、公司資料（`crewzero/data/`）及更新備份都在這裏。想保留公司資料，先把 `crewzero/data/` 複製到別處。
4. 這部電腦的瀏覽器配對資料（`%LOCALAPPDATA%\crewzero\` 內屬這份安裝的資料夾），及 Claude Code 為 Zero 每次工作留下的資料夾（`%USERPROFILE%\.claude\projects\` 內，名稱由生意資料夾路徑轉成〔中文、空格及符號都變成「-」〕並包含 `crewzero-data-sandbox`，第 1 步會列出名稱開頭及數目；存放 Zero 上網研究時下載的網頁等）。
5. 所有生意資料夾都不再用 CrewZero，才在 Claude Code 輸入 `/plugin uninstall crewzero@crewzero` 移除插件。

會留下的：瀏覽器內一個只對這部電腦本機網頁有效的配對紀錄，30 日後失效；可在瀏覽器清除 127.0.0.1 的 Cookie。

## 商業模式卡的參考來源

Zero 構思及檢視生意模式時參考程式內的商業模式卡（`program/model-cards.md`）。模式名稱及分類參考下列公開資料；卡片文字由 CrewZero 自行撰寫，不代表各來源的立場。

- Business Model Navigator 模式清單：https://businessmodelnavigator.com/explore
- Y Combinator Startup School「Startup Business Models and Pricing」摘要：https://summify.io/discover/startup-business-models-and-pricing-startup-school-oWZbWz
- Stone & Chalk 九種初創商業模式及指標：https://www.stoneandchalk.com.au/articles/9-business-models-for-billion-dollar-startups
- a16z 按用量收費與訂閱的選擇原則：https://a16z.com/usage-based-pricing-rule-of-thumb/
- Board of Innovation 商業模式例子：https://boardofinnovation.com/guides/50-business-model-examples/
- 生意模式圖按 Business Model Canvas 九格整理：https://www.strategyzer.com

## English

CrewZero is a local AI team for founders who already use Claude Code (the first version supports Claude Code only). Zero gathers information, checks it online and lists the decisions for you; the founder makes every decision and takes every real-world action. It needs a Windows computer, Node.js and a signed-in AI tool. It runs on your own computer, so it does not work in the claude.ai web or mobile chat.

What CrewZero does on your computer:

- Creates a `crewzero/` folder inside the business folder you choose. Program files and company data stay there; updates replace program files only and never change `crewzero/data/`.
- Runs a local web server on 127.0.0.1, starting at port 4400 (up to 4409). Only when you choose "用手機開" (open on phone) under "更多" in the page header does it also listen on a private address of your home or office network, for paired devices only. Pairing can be revoked at any time, and phone access closes after 30 minutes without use.
- Starts your signed-in Claude Code command-line tool to do Zero's work. Before starting it, CrewZero removes environment variables whose names contain TOKEN, KEY, SECRET, PASSWORD, CREDENTIAL, BEARER or OAUTH, or start with CLAUDE. Work content is sent to that tool's provider under that tool's terms. The AI tool may search and read the web.
- Daily auto-start is run by the CrewZero server after you turn it on in the System tab. The first version does not open CrewZero at login: after restarting the computer, say "打開 CrewZero" in the AI conversation so that Zero starts on schedule.
- CrewZero's own code makes only three kinds of network requests: it downloads export copies of Google Docs, Sheets or Slides links that you paste (docs.google.com only); it opens each external source link cited by Zero once over HTTPS to check that the link works, without reading or storing the page and never contacting local or private addresses; and it checks `https://example.com/` while certifying an AI tool, to confirm that the computer is online.
- No analytics. The "給意見" (feedback) button first lists what will be sent (rating, your comment, usage stage, version and AI tool name); it is sent to the developer's Google Form through your browser only when you press send.

To close CrewZero, ask the AI conversation in your business folder to run `node crewzero/stop.mjs .` (it does not close while Zero is working). To remove it, ask that conversation to follow the "關閉及移除" section of `crewzero/START-HERE.md`: run `node crewzero/stop.mjs . --where` (closes CrewZero and lists the locations to delete), run `node crewzero/adapters/scheduler/install-schedule.mjs --remove` if you turned on opening at login, move the `crewzero` folder (program, company data and update backups), the pairing folder and the Claude Code project folders it lists to the Recycle Bin, and only when no business folder uses CrewZero any more, enter `/plugin uninstall crewzero@crewzero` in Claude Code.

The business model cards (`program/model-cards.md`) are written by CrewZero. Pattern names and groupings draw on the public sources listed in the Chinese section above; they do not represent those sources' views. The business model map follows the nine blocks of the Business Model Canvas (Strategyzer).

Privacy policy: [https://adamchanadam.github.io/crewzero/privacy.html](https://adamchanadam.github.io/crewzero/privacy.html)

## 授權及作者 / License

CrewZero（零號隊員）由 Adam Chan 製作，以 Apache License 2.0 授權，詳見本資料夾的 `LICENSE` 及 `NOTICE`。CrewZero、零號隊員名稱、標誌及 Zero 角色圖不在授權範圍內。

CrewZero is made by Adam Chan and licensed under the Apache License 2.0 (see `LICENSE` and `NOTICE`). The CrewZero name, logo and Zero character artwork are not covered by the licence.

## 意見及支持

歡迎[給意見](https://docs.google.com/forms/d/e/1FAIpQLScnJzUP1-pt5IfWE29x8URA9fJpVBvgji4vHHdj12wIb2zRgA/viewform)，或[支持 CrewZero](https://buymeacoffee.com/adamchan)。

私隱政策：[https://adamchanadam.github.io/crewzero/privacy.html](https://adamchanadam.github.io/crewzero/privacy.html)
