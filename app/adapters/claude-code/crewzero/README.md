# CrewZero（零號隊員）

CrewZero 是陪 startup founder 一起闖關的 AI。Zero 是你的軍師，由一句構思開始，陪你一關一關走。

CrewZero 在你的電腦上運行，配合已安裝並登入的 Claude Code、Codex 或 Antigravity 使用：Zero 團隊先替你整理資料、上網查證，並把要你決定的事列成題目；見客、收款、簽約仍由你決定和去做。

- 介紹頁：https://adamchanadam.github.io/crewzero/
- 原始碼及版本說明：https://github.com/Adamchanadam/crewzero

## 0.63.1

以下功能已用真實 AI 及真瀏覽器試過：

- 開局：建立公司概覽。
- 交入一件事：要你決定的改動先出確認單，你確認後才寫入。
- 每日開工的「今日一頁」及驗收：Zero 先研究，程式照紀錄印事實，Zero 再寫判斷及建議。兩個或以上的里程碑都有下一個對外動作時，可以選 Zero 先為哪一個準備。
- 待決事項及每週訪問：每週訪問的文字答案經確認單才寫入；下一個對外動作可按完成、改期、取消及還原；Zero 提議改公司資料時附出處，你可採用、不採用或自己改，不採用的不會再提。
- 更正及撤回：撤回一次輸入，它的改動會還原。之後再被改過的，或所屬里程碑已封存等不能自動還原的，會列出原因留給你定。可以改日期、改類型。
- 業績：收入、支出、淨額、付款客戶按整個月計，資金注入另列、不計入收入。交收據給 Zero 可附相片，或只貼收據文字。
- 業務路徑：可以分多條線，每個里程碑寫明屬哪條線、要等哪一個先完成；重複的事每月開一期；可以改先後，改錯可還原。
- 生意大腦：生意體檢、紅藍對打、商機掃描、路線推演、聯絡人。紅藍對打判完即有今日可做的一步；轉強卡寫明會改生意模式圖的，採用後更新那一句，上一版保留。生意大腦有資料後，五個功能第一次打開會有簡介（一句講做甚麼、一行講怎樣開始、一張例子卡），頁頂「這是甚麼？」可以再看。
- 商機掃描：在電腦按「現在掃描」可要求更新，Zero 忙時會排隊；這一站的機會放上方，寫明對你的價值、第一步及出處，其他站的機會按站放在下方。
- Zero 工作中或有工作排隊時，主要頁面右下角會顯示狀態，可以收起，照常用其他頁。
- 「30 秒看懂」：園區入口及地圖，按名牌或地點看主要頁面做甚麼；在電腦完成 AI 工具認證後，可由地圖直接去那一頁。
- 會議紀錄及和 Zero 討論：在 AI 對話輸入轉會議紀錄指令（下面「指令」表，或說「轉會議紀錄」）把逐字稿轉成會議紀錄，你逐位確認講者，看過草稿才交給 Zero；網頁「交給 Zero」有教學。紀錄的待辦逐行列入確認單，寫明負責人及日期；紀錄頁「會議紀錄」列出交過的會議，可在同一頁打開全文。討論後要做的事，確認後寫入紀錄。
- 出錯及中斷：頁面寫明原因並可重試，不會把同一件事寫兩次；紀錄檔損壞時可以用上一份紀錄恢復。
- 安裝、更新、還原及移除。
- 背景工作可以交 Claude Code、Codex 或 Antigravity 做，在系統頁選一款認證後使用；頁面及指令照你安裝插件所用的工具寫。交收據相片，三款都會讀相片；交只有圖片的 PDF，Codex 及 Antigravity 會把讀不出文字的頁當圖片看。用 Antigravity 上網研究時，CrewZero 會先代它打開搜尋到的網頁，把全文交給它。
- 手機：可以看、作答及交給 Zero。

已知限制：

- 只支援 Windows。Codex 及 Antigravity 不回報費用，系統頁寫「未能取得」。
- CrewZero 代 Antigravity 讀網頁時，網上的 PDF 檔及要登入的網頁讀不到，這些出處只經搜尋摘要。用 Antigravity 時，超過約 6 萬字的單一檔案要分成幾個檔案交入。
- Codex 及 Antigravity 讀不到 GIF 動圖；每件工作最多交 30 張圖（相片連 PDF 頁）。
- 用 Antigravity 處理附相片或只有圖片的 PDF 的工作時，它讀不到這部電腦各用戶的資料夾（例如桌面、文件、下載）及生意資料夾，但讀得到放在其他位置的檔案，例如其他磁碟。
- 用 Codex 或 Antigravity 時，「今日一頁」不會列出哪份附件沒有交到 AI；其他工作完成時會列出。
- 手機版只用電腦瀏覽器的手機闊度試過。會議紀錄未用真實錄音的逐字稿試過。
- Zero 寫的內容可能說錯，例如把邀請寫成付款目標，或把要你登入的系統寫成由它登入。照着做之前，先看原文出處。
- 今日一頁只查格式及出處編號，內容沒有另外核對。
- 紅藍對打：
  - 按「採用這個方向」後只留紀錄，不會改計劃或生意模式圖。
  - 補擬的一步沒有經紅方及裁判，每場只補擬一次。
  - 網上來源讀不到原頁時，畫面寫「裁判未能核實」，後面的補充卻可能說已核實。以未能核實為準。
- 換了先準備的里程碑後，之前一個未答的建議題會顯示「這題作廢，沒有改動」，選回即恢復。
- 在「想改計劃」寫不要某個里程碑，答完題它仍在。要到業務路徑按「停做這個里程碑」。
- iPhone 或 Mac 匯出的 PDF，轉成文字時「，」「？」「：」會少了，問句讀起來像陳述句，畫面不會提示；其他 PDF 亦可能少了個別字。
- 多欄排版的 PDF 發票，轉成文字後欄名和數字有時會錯開，Zero 可能因此把客戶編號寫成單據號碼。用 Claude Code 時，5 頁以內的 PDF 會先叫 Zero 讀原檔對照欄名；用 Codex、Antigravity，或 PDF 超過 5 頁，沒有這一步。記入前先對一對原檔。
- 自己打金額時，逗號只當千位：「717,97」會記成 71,797。小數點要用「.」，寫成「717.97」。
- 單據金額用逗號作小數點（例如 717,97）或用點分千位（例如 1.021,91、60.000）時，確認卡通常不出入帳一行，寫未能與原文核對；卡上沒有這一筆時，要自己記一筆。個別情況會照出 Zero 讀錯的金額（例如把 1.021,91 讀成 1.02），確認前先對一對原檔。
- PDF 轉成文字時，乘號、破折號等符號會略去，兩旁的數字可能連在一起，例如「12×50,00」讀成「1250,00」。確認卡的金額先對一對原檔。
- 以下幾項很少遇到：
  - 剛確認公司概覽時，頁面讀取中斷，生意模式圖會暫時留空，重新載入即可。
  - Zero 正忙時更正公司概覽的來源連結，連結會改，但可能沒有記下這次更正。
  - 重新讀取附件後，打開的可能仍是較舊的版本，或要等下一次開工才換新。
  - 紅藍對打按「採用」後程式剛好中斷，而你在續做之前改答「不採用」，生意模式圖可能已改了，卡卻記作不採用。
  - 逐字稿 PDF 的講者行或時間行有「€」「£」或帶重音的字母時，該行可能不被認作講者。
  - 操作紀錄檔內個別項目內容不齊（例如檔案受損）時，時間線可能寫已作廢而收支仍在，或之後的修改卡住。
- 已看過的介紹記在各自的瀏覽器；換到未看過的瀏覽器，第一次打開功能頁會再出。
- 只貼收據文字，要寫齊金額、日期、對方及付款方式。「付 300」「80$」「300 HKD 2 件」一類寫法不當金額，要寫成「HK$300」。
- 撤回改了下一個對外動作的輸入後，Zero 按舊動作出的補資料題仍在待決事項，答「不知道／稍後提供」即可。
- 用一般問題答過的事，公司資料清單仍顯示「未定」，可以在公司概覽頁自己改。

## 你需要

- Windows 電腦及 [Node.js](https://nodejs.org)（免費程式）。
- 已安裝並登入的 Claude Code、Codex 或 Antigravity 其中一款，用你自己的訂閱額度。CrewZero 要在你的電腦上運行，這些工具的網頁版及手機程式對話不能使用。

## 安裝插件（每部電腦一次）

| 工具 | 安裝 | 換入新版插件 |
|---|---|---|
| Claude Code | 在 Claude Code 輸入 `/plugin marketplace add Adamchanadam/crewzero`，再輸入 `/plugin install crewzero@crewzero` | 在對話說「更新 CrewZero」 |
| Codex | 在終端機輸入 `codex plugin marketplace add Adamchanadam/crewzero`，再輸入 `codex plugin add crewzero@crewzero` | 在對話說「更新 CrewZero」 |
| Antigravity | 在終端機輸入 `agy plugin install https://github.com/Adamchanadam/crewzero/tree/main/app/adapters/claude-code/crewzero` | 在對話說「更新 CrewZero」 |

## 指令

| 用途 | Claude Code | Codex | Antigravity |
|---|---|---|---|
| 安裝到你的生意資料夾 | `/crewzero:install` | `$crewzero:install` | `/install` |
| 打開 CrewZero（每日入口） | `/crewzero:dashboard` | `$crewzero:dashboard` | `/dashboard` |
| 和 Zero 討論 | `/crewzero:discuss` | `$crewzero:discuss` | `/discuss` |
| 把會議逐字稿轉成會議紀錄 | `/crewzero:minutes` | `$crewzero:minutes` | `/minutes` |
| 更新程式 | `/crewzero:update` | `$crewzero:update` | `/update` |

亦可在 AI 對話直接說「安裝 CrewZero」「打開 CrewZero」「和 Zero 討論」「轉會議紀錄」或「更新 CrewZero」。安裝及更新前，AI 工具都會先問過你。

## CrewZero 在你電腦上做的事

- **資料位置**：在你指定的生意資料夾內建立 `crewzero/`，程式及公司資料（包括業績紀錄及生意模式圖）存放在這裏。更新只換程式，不改動 `crewzero/data/`；舊版程式備份只保留最近兩個版本。你在 AI 對話請它「轉會議紀錄」時，整理好的會議紀錄檔會存在生意資料夾，在 `crewzero/` 以外。
- **本機網頁**：開啟本機網頁伺服器，只接受這部電腦（127.0.0.1）的連線，埠號由 4400 起（到 4409）。你在頁頭「更多」→「用手機開」開啟時，才另外在家中或辦公室網絡的私人位址開放，公司資料只限已配對的裝置讀取；這段連線沒有加密，只在信任的家中或辦公室 Wi-Fi 用；手機只可看、作答及「交給 Zero」，改設定、業績及公司概覽要在電腦上做；配對可隨時撤銷；連續 30 分鐘沒有手機活動即自動關閉（手機頁面開着時的自動更新也算活動）。
- **同一部電腦上的 AI 對話**：在生意資料夾開的 AI 對話，可以經 CrewZero 的程式直接讀公司現況、請 CrewZero 打開頁面、把題目放入待決事項，以及把一件事交給 Zero，不用配對。交入的事與在頁面交入的一樣處理：要你決定的改動，你在頁面確認後才寫入。
- **啟動 AI 工具**：Zero 的工作由你已登入的 AI 工具完成。CrewZero 為每件工作在 `crewzero/data/sandbox/` 內開一個獨立資料夾，並在那裏啟動該工具，工具讀不到這個資料夾以外的檔案（Antigravity 處理帶相片或只有圖片的 PDF 的工作時例外：用戶資料夾及項目資料夾仍被擋，其他位置的檔讀得到，詳見介紹頁私隱聲明）；啟動前，名稱含 TOKEN、KEY、SECRET、PASSWORD、CREDENTIAL、BEARER、OAUTH 或以 CLAUDE 開頭的環境變數一律移除，不交給該工具。工作內容會經該工具送到其服務供應商，按該工具的條款處理。
- **上網研究**：AI 工具可按工作需要上網搜尋及開啟網頁。
- **自動開工**：你在系統分頁開啟後，每日自動開工由已開啟的 CrewZero 伺服器按你選的經營節奏進行。第一版不提供登入時自動打開：重新開機後，在 AI 對話說「打開 CrewZero」，Zero 才會按時開工。
- **CrewZero 程式本身連到互聯網**，只有以下六種：
  - 你貼上已開放分享的 Google 文件、試算表或簡報連結時，從 `docs.google.com` 下載匯出副本，存為附件；Google 可能把下載轉到 `*.googleusercontent.com`。
  - Zero 在產出引用的外部網址，以 HTTPS 試開，確認能否開啟；網址指向本機或私人網段的不開。
  - 紅藍對打時，以 HTTPS 讀取 Zero 引用的公開網頁，把網頁文字存在這部電腦的 `crewzero/data/` 內，用來核對引用是否屬實。
  - 認證 AI 工具時，連線 `https://example.com/`，確認這部電腦能上網。
  - Antigravity 交回的研究出處若是 Google 轉址，向 Google 查一次原頁網址（這一步只查網址），存原頁網址；不可上網的工作不查。
  - 用 Antigravity 做要上網研究的工作時，以 HTTPS 讀取它搜尋到的公開網頁（網址指向本機或私人網段的不讀），把網頁文字交給 Antigravity，並存在該件工作的資料夾內。
- **給意見**：CrewZero 沒有使用統計。頁面上的「給意見」會先列出要送出的內容（評分、你寫的意見及可否引用、使用階段、版本及 AI 工具名稱），你按送出，才經瀏覽器交到開發者的 Google 表單；內容不會寫在網址內。「支持 CrewZero」只是連結。

## 關閉及移除

**關閉**：CrewZero 打開後在背景運行，直至你關閉它或重新開機。要關閉，在生意資料夾的 AI 對話請它執行 `node crewzero/stop.mjs .`。Zero 工作進行中不會關閉，請等完成再試；有程序未能核對是這份安裝的，不會被終止，會請你重新開機。

**移除**：在生意資料夾的 AI 對話說「照 crewzero/START-HERE.md 移除 CrewZero」（下面同一組步驟寫在安裝資料夾內的 `START-HERE.md`）。AI 工具會逐項列出，你答「好」才做；要刪的項目一律移到資源回收筒（可還原），不會強制刪除。

1. 執行 `node crewzero/stop.mjs . --where`：關閉 CrewZero，並列出第 3、4 項在這部電腦的實際位置及數目（這個命令本身不刪任何檔案）。
2. 執行 `node crewzero/adapters/scheduler/install-schedule.mjs --remove`：收回每日自動開工的批准，並清走舊版可能登記過的「登入電腦時自動打開」。
3. 生意資料夾內的 `crewzero` 資料夾：程式、公司資料（`crewzero/data/`）及更新備份都在這裏。想保留公司資料，先把 `crewzero/data/` 複製到別處。
4. 這部電腦的瀏覽器配對資料，及用 Codex 或 Antigravity 時留下的工作夾（都在 `%LOCALAPPDATA%\crewzero\` 內屬這份安裝的資料夾）；Antigravity 讀相片用的圖片區（`%ProgramData%\CrewZero\` 內屬這份安裝的資料夾）；以及 Claude Code 為 Zero 每次工作留下的資料夾（`%USERPROFILE%\.claude\projects\` 內，名稱由生意資料夾路徑轉成〔中文、空格及符號都變成「-」〕並包含 `crewzero-data-sandbox`，第 1 步會列出名稱開頭及數目；存放 Zero 上網研究時下載的網頁等）。
5. 所有生意資料夾都不再用 CrewZero，才移除插件：Claude Code 輸入 `/plugin uninstall crewzero@crewzero`；Codex 在終端機輸入 `codex plugin remove crewzero@crewzero`；Antigravity 在終端機輸入 `agy plugin uninstall crewzero`。

會留下的：你請 AI 對話轉成的會議紀錄檔（在生意資料夾，檔名以「會議紀錄.md」結尾）是你的文件，不會刪；另有瀏覽器內一個只對這部電腦本機網頁有效的配對紀錄，30 日後失效；可在瀏覽器清除 127.0.0.1 的 Cookie。

## 商業模式卡的參考來源

Zero 構思及檢視生意模式時參考程式內的商業模式卡（`program/model-cards.md`）。模式名稱及分類參考下列公開資料；卡片文字由 CrewZero 自行撰寫，不代表各來源的立場。

- Business Model Navigator 模式清單：https://businessmodelnavigator.com/explore
- Y Combinator Startup School「Startup Business Models and Pricing」摘要：https://summify.io/discover/startup-business-models-and-pricing-startup-school-oWZbWz
- Stone & Chalk 九種初創商業模式及指標：https://www.stoneandchalk.com.au/articles/9-business-models-for-billion-dollar-startups
- a16z 按用量收費與訂閱的選擇原則：https://a16z.com/usage-based-pricing-rule-of-thumb/
- Board of Innovation 商業模式例子：https://boardofinnovation.com/guides/50-business-model-examples/
- 生意模式圖按 Business Model Canvas 九格整理：https://www.strategyzer.com

## English

CrewZero is an AI that goes through each stage of a startup together with its founder. Zero is the founder's adviser. It is for founders who already use Claude Code, Codex or Antigravity. Zero gathers information, checks it online and lists the decisions for you; the founder makes every decision and takes every real-world action. It needs a Windows computer, Node.js and a signed-in AI tool. It runs on your own computer, so it does not work in the claude.ai web or mobile chat.

What CrewZero does on your computer:

- Creates a `crewzero/` folder inside the business folder you choose. Program files and company data stay there; updates replace program files only and never change `crewzero/data/`, and only the two most recent versions are kept as program backups. When you ask the AI conversation to turn a transcript into meeting minutes, the finished minutes file is saved in your business folder, outside `crewzero/`.
- Runs a local web server on 127.0.0.1, starting at port 4400 (up to 4409). Only when you choose "用手機開" (open on phone) under "更多" in the page header does it also listen on a private address of your home or office network, and company data is available only to paired devices. This connection is not encrypted, so use it only on a home or office Wi-Fi network you trust. A phone can only view, answer questions and hand things to Zero; settings, money records and the company overview are changed on the computer. Pairing can be revoked at any time. Phone access closes after 30 minutes with no phone activity; an open phone page refreshing in the background counts as activity.
- An AI conversation opened in your business folder on this computer can, through CrewZero's program and without pairing, read the company status, ask CrewZero to open a page, add questions for you and hand something to Zero. Anything handed over is treated the same as on the page: changes that need your decision are saved only after you confirm them there.
- Starts the signed-in AI tool you certified (Claude Code, Codex or Antigravity) to do Zero's work, in a separate folder for each job under `crewzero/data/sandbox/`; the tool cannot read files outside that folder, except that when Antigravity handles work with photos or image-only PDFs it can read files kept outside your user folders and the project folder (see the privacy statement on the introduction page). Before starting it, CrewZero removes environment variables whose names contain TOKEN, KEY, SECRET, PASSWORD, CREDENTIAL, BEARER or OAUTH, or start with CLAUDE. Work content is sent to that tool's provider under that tool's terms. The AI tool may search and read the web.
- Daily auto-start is run by the CrewZero server after you turn it on in the System tab. The first version does not open CrewZero at login: after restarting the computer, say "打開 CrewZero" in the AI conversation so that Zero starts on schedule.
- CrewZero's own code connects to the internet in only six ways: it downloads export copies of shared Google Docs, Sheets or Slides links that you paste (from docs.google.com, which may redirect to *.googleusercontent.com); it opens external source links cited by Zero over HTTPS to check that they work, skipping links that point to local or private addresses; during a red-versus-blue debate it reads the public pages Zero cites over HTTPS and stores their text in `crewzero/data/` on this computer to check the citations; it checks `https://example.com/` while certifying an AI tool, to confirm that the computer is online; and when Antigravity returns a Google redirect as a research source, it asks Google once for the original page address (this step only looks up the address) and stores that address, except for work that may not use the web; and when Antigravity does work that needs web research, it reads the public pages Antigravity found over HTTPS (skipping local or private addresses), gives their text to Antigravity and keeps it in that job's folder.
- No analytics. The "給意見" (feedback) button first lists what will be sent (rating, your comment and whether it may be quoted, usage stage, version and AI tool name); it is sent to the developer's Google Form through your browser only when you press send, and is not placed in the web address. "Support CrewZero" is a separate link.

To close CrewZero, ask the AI conversation in your business folder to run `node crewzero/stop.mjs .` (it does not close while Zero is working). To remove it, ask that conversation to follow the "關閉及移除" section of `crewzero/START-HERE.md`. The AI tool lists every item first and acts only after you say yes; to keep your company data, copy `crewzero/data/` somewhere else beforehand. The steps are: run `node crewzero/stop.mjs . --where` (closes CrewZero and lists the locations to delete), run `node crewzero/adapters/scheduler/install-schedule.mjs --remove` (withdraws the daily auto-start approval and clears any login start registered by an older version), move the `crewzero` folder (program, company data and update backups), the pairing folder, the Codex and Antigravity job folders, the Antigravity image folder and the Claude Code project folders it lists to the Recycle Bin, and only when no business folder uses CrewZero any more, remove the plugin: `/plugin uninstall crewzero@crewzero` in Claude Code, `codex plugin remove crewzero@crewzero` or `agy plugin uninstall crewzero` in a terminal.

The business model cards (`program/model-cards.md`) are written by CrewZero. Pattern names and groupings draw on the public sources listed in the Chinese section above; they do not represent those sources' views. The business model map follows the nine blocks of the Business Model Canvas (Strategyzer).

Privacy policy: [https://adamchanadam.github.io/crewzero/privacy.html](https://adamchanadam.github.io/crewzero/privacy.html)

## 授權及作者 / License

CrewZero（零號隊員）由 Adam Chan 製作，以 Apache License 2.0 授權，詳見本資料夾的 `LICENSE` 及 `NOTICE`。CrewZero、零號隊員名稱、標誌及 Zero 角色圖不在授權範圍內。

CrewZero is made by Adam Chan and licensed under the Apache License 2.0 (see `LICENSE` and `NOTICE`). The CrewZero name, logo and Zero character artwork are not covered by the licence.

## 意見及支持

歡迎[給意見](https://docs.google.com/forms/d/e/1FAIpQLScnJzUP1-pt5IfWE29x8URA9fJpVBvgji4vHHdj12wIb2zRgA/viewform)，或[支持 CrewZero](https://buymeacoffee.com/adamchan)。

私隱政策：[https://adamchanadam.github.io/crewzero/privacy.html](https://adamchanadam.github.io/crewzero/privacy.html)
