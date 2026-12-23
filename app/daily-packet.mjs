// J2 每日工作「今日資料包」（2026-12-08；實作計劃 evidence/J2/每日工作-實作計劃.md 甲段單元 1）：純函數，不讀寫檔、不用 AI。
// 由公司概覽頁、帳本、研究清單、方法卡及創辦人文件清單，逐字排出 Zero 寫判斷時讀的 packet.md；每列一個編號及來源標示（封閉詞表 LABELS，只在頁頂定義一次）。
// 防止（dev/rules/coding.md 專案附錄第 4 條）：Zero 把未定的事講成已定、引錯來源——事實由程式照原文印，不由 Zero 重寫。
export const LABELS = [
  ['你確認過','程式照你確認過的公司概覽或紀錄印出。'],
  ['你答過','你答過的題，照原文印出。'],
  ['等你答','題目已提出，你未答。'],
  ['只有你知道','只有你知道的事，資料內沒有。'],
  ['你交入的紀錄','你交入、已處理的事；摘要由 Zero 寫。'],
  ['你交過的文件','附在資料夾內的文件原文，內容以原文為準。'],
  ['Zero 研究時寫的摘要，未對原頁','Zero 上網研究時自己寫的一兩句，程式未對過原頁。'],
  ['Zero 抄錄的原頁句子及解讀，程式未對原頁','「」內是 Zero 從該網址抄下的句子（程式只對過 Zero 同一次抄的來源紀錄，沒有對原頁）；「Zero 的解讀」是 Zero 自己寫的。'],
  ['未能核實','Zero 查過而未能核實；查過甚麼由 Zero 寫。'],
  ['Zero 估計','Zero 推算的數；算式由 Zero 寫，程式未重算。你未定。'],
  ['Zero 之前寫的，你未定','Zero 之前一份工作寫的，你未確認。'],
  ['Zero 揀的','Zero 的選擇或分類；你未定。'],
  ['程式計算','程式照列明的紀錄計算。'],
  ['程式核對','程式核對時發現的情況。'],
  ['方法卡原文','產品方法卡的原文。'],
  ['生意模式卡原文','產品生意模式卡的原文：這類模式一般的常見陷阱及要看的指標，不是這間公司的事實。'],
  ['Zero 建議','Zero 擬的建議（例如第一個驗證的人數及期限）；有沒有採用，以目標、下一步及里程碑為準。'],
];
// 乙段單元 2：帳本（run.mjs rhythmLedger）用的兩個對應，放這裏以便純函數測試。
// 交入編號是 in-＋請求編號，「請 Zero 做一件事」開的工作編號是 a-＋同一請求編號；交了成品而未驗收的另標 done-review
export function workStatusOf(input, tasks) {
  const ref = String((input && input.id) || '').replace(/^in-/, ''), t = ref && (tasks || []).find(x => x && x.id === 'a-' + ref);
  if (!t) return '';
  return t.status === 'done' && t.needsAcceptance && !t.acceptedBy ? 'done-review' : String(t.status || '');
}
// 題包所指的里程碑（題包本身、深化題、節奏題、真事題各自的欄位）已撤回，回該里程碑短名，否則回空
export const packMilestoneId = pack => { const f = pack || {}; return String(f.milestoneId || (f.depth || {}).milestoneId || (f.rhythm || {}).milestoneId || (f.realEvent || {}).milestoneId || ''); };
export function retiredMilestoneOf(pack, milestones) {
  const id = packMilestoneId(pack);
  // 撤回與公司概覽同一判法（dash-lib currentCompanyView：archivedAt 或 pathStatus retired）；之前只認 retired，漏了以 archivedAt 撤回的里程碑（廣度測試乾跑咖啡待9）
  const m = id && (milestones || []).find(x => x && x.id === id && (x.archivedAt || x.pathStatus === 'retired'));
  return m ? String(m.short || m.id) : '';
}
// 乙段單元 2：由模式卡檔（model-cards.md）按模式名取卡。核心卡（#### 標題）取「常見陷阱」各點及「關鍵指標」一行；補充模式（表列）取說明及何時考慮。
// 卡號（C01、S01）及卡的「第一個驗證」不取：卡號是內部編號；卡的第一個驗證是一般建議，人數期限不屬這間公司（model-cards.md 使用規則「編號與數字」）。
function modelCard(md, name) {
  const lines = md.split(/\r?\n/), at = lines.findIndex(x => x === '#### ' + name);
  if (at >= 0) {
    const traps = [], card = { name, traps, metrics: '' };
    let inTraps = false;
    for (let i = at + 1; i < lines.length && !/^#{1,4} /.test(lines[i]); i++) {
      const t = lines[i];
      if (t.startsWith('- 關鍵指標：')) { card.metrics = t.slice('- 關鍵指標：'.length); inTraps = false; }
      else if (t === '- 常見陷阱：') inTraps = true;
      else if (inTraps && /^ {2}- /.test(t)) traps.push(t.replace(/^ {2}- /, ''));
      else if (/^- /.test(t)) inTraps = false;
    }
    return card;
  }
  const row = lines.map(x => x.split('|').map(c => c.trim())).find(c => c.length >= 7 && /^S\d+$/.test(c[1]) && c[2] === name);
  return row ? { name, supplement: true, about: row[4], when: row[5] } : null;
}

export function declinedProposalRows(list, { shown }) {
  const time = p => { const n = Date.parse(p.doneAt); return Number.isNaN(n) ? -Infinity : n; };
  return (Array.isArray(list) ? list : []).filter(p => p && p.target === 'nextAction' && p.state === 'declined' && p.doneAt)
    .sort((a, b) => time(b) - time(a))
    .slice(0, 5).map(p => {
      const date = String(p.doneAt).slice(0, 10);
      return { date, text: `${date} 你不採用 Zero 的提議：把下一個對外動作改為「${shown(p.value)}」；下一個對外動作照舊，不改。` };
    });
}

export function buildDailyPacket({ today, pageMd = '', ledger = {}, research = null, researchMissing = '', cardsMd = '', docs = {}, modelCardsMd = '', proposalRows = [], otherStations = [] }) {
  today ??= ledger.today;
  // 需求 D19：公司有幾個站同時進行時，寫明今日為哪一站準備、其他站各有自己的下一步（otherStations：{ name, text, date, pendingUpdate }，外殼按帳本交入）；只有一個站時一字不加
  const forStation = otherStations.length ? String((m => m && (m.short || m.title) || '')((ledger.milestones || []).find(x => x.id === (ledger.nextExternalAction || {}).milestoneId))).trim() : '';
  const problems = [], ids = [], counts = {}, sections = [], checks = [];
  if (otherStations.length && !forStation) problems.push('有其他站的下一步，但認不出今日為哪一站準備，其他站沒有印出。');
  const esc = s => String(s ?? '').replace(/\r?\n/g, ' ').replace(/\|/g, '\\|');   // 表格一列一行：換行改空格
  const row = (prefix, text, label) => ({ prefix, text, label });
  // 方法卡先編號，研究小節才能引用；真正輸出時才記錄頁面順序。
  let cardNumber = 0, current, mode = '';
  // 方法卡開頭的「公司現時階段」一行（程式按紀錄判斷，標程式計算；其餘前言是給研究一步的說明，不印）
  const stage = cardsMd.split(/\r?\n/).find(x => x.startsWith('公司現時階段'));
  if (stage) { current = { title: '公司現時階段', rows: [{ id: '卡' + ++cardNumber, text: stage.trim(), label: '程式計算' }] }; sections.push(current); current = null; }
  for (const raw of cardsMd.split(/\r?\n/)) {
    if (raw.startsWith('## ')) {
      current = { title: raw.slice(3).replace(/卡代號 [^；]+；/, ''), rows: [] };
      sections.push(current); mode = ''; continue;
    }
    if (!current) continue;
    const t = raw.trim();
    if (!t) continue;
    if (t === '必看項目（外殼核對）：') { mode = 'check'; continue; }
    if (t === '做法（提醒）：') { mode = 'steps'; continue; }
    const check = t.match(/^- `([^`]+)`：(.+)$/);
    const step = t.match(/^(\d+)\. (.+)$/);
    let lines;
    if (check && mode === 'check') lines = ['要看的項目：' + check[2]];
    else if (step && mode === 'steps') lines = [`做法 ${step[1]}：${step[2]}`];
    else if (t.includes('`')) {
      mode = '';
      const h = t.match(/^([^：`]+：)(.*)$/);
      if (!h) { problems.push('方法卡有一行無法按標題拆分。'); lines = [t.replace(/`/g, '').replace(/外殼核對/g, '')]; }
      else lines = h[2].split(/；(?=`)/).map(part => h[1] + part.replace(/^`[^`]+`\s*/, '').replace(/`/g, ''));
    } else { mode = ''; lines = [t.replace(/外殼核對/g, '')]; }
    for (const text of lines) {
      const id = '卡' + ++cardNumber;
      current.rows.push({ id, text, label:'方法卡原文' });
      if (check && mode === 'check') checks.push({ code:check[1], text:check[2], id });
    }
  }
  // 概覽頁第一行（外殼 confirmedMarkdown）括號內寫明確認日期及哪幾項按現行紀錄，照原文引入通則一句
  const confirmedNote = ((pageMd.split(/\r?\n/)[0] || '').match(/公司概覽（([^）]*確認[^）]*)）\s*$/) || [])[1] || '';
  const lines = ['# 今日資料（程式照紀錄、方法卡及研究印出；編號只在這一頁用）', '', `今日日期：${today ?? ''}`, '', '## 來源標示說明', '', ...LABELS.map(([w,d]) => `- **${w}**：${d}`), '', '內容內寫明「假設」「未定」「暫定」「Zero 建議」「Zero 推斷」的，同樣是未定。「：假設」「：口頭表示」「：實際行動」「：付出成本」「：形成依賴」是證據級別的名稱。「…」是程式遮去的日期、金額或數字，不是漏字。', '', '紀列照公司概覽印出' + (confirmedNote ? '（概覽頁頂寫明「' + confirmedNote + '」）' : '') + '。同一件事，紀列、答列（附日期）及待列講法不同，或仍有題等你答，這件事都未定（即使紀列標「你確認過」）：不要照其中一列直接去做，先答待列的題，或在公司概覽確認哪個是現行。', ...(forStation ? ['', '今日為「' + forStation + '」一站準備。公司有幾個站同時進行，其他站的下一步在「現況」一節逐站列明；各站的下一步不同，是各站各做各的，不算講法不同。除此之外，目標、對象、金額、日期等講法不同，或仍有題等你答的，照上一段仍是未定。第 2 部分「建議」及第 5 部分「今日怎樣做」為「' + forStation + '」這一站而寫（不論今日結果都要做的事照舊寫）；這一站有事未定的，第一步可以是請你先定。其他站未做完而會令這一站做不成或有風險的事（例如未定價、未有貨或未能收款），在第 1 部分「形勢」或第 3 部分「代價」照實寫。Zero 認為今日應先做其他站的事，寫在第 4 部分「另一做法」並講理由，不寫成建議，亦不提議把這一站的下一個對外動作改成其他站的事。'] : []), '', '## 一、現況', ''];
  const idOf = new Map();   // 研究項目名 → 編號（欠列寫明對應哪一列）
  const standing = [];   // 不論今次結果都仍然有效的列（頁面在「之後怎樣推進」頂上照印；廣度測試第二輪裝修軟件判16）
  const founderOnly = [];   // 乙段單元 4：研究標「只有你知道」的列（外殼照原文出補資料題，fillQuestions）
  const table = rows => {
    lines.push('| 編號 | 內容 | 來源標示 |', '|---|---|---|');
    for (const r of rows) {
      const id = r.id || r.prefix + (counts[r.prefix] = (counts[r.prefix] || 0) + 1);
      if (r.standing) standing.push({ id, text: r.text, label: r.label });
      if (r.founderOnly) founderOnly.push({ id, ...r.founderOnly });
      if (r.item != null && !idOf.has(r.item)) idOf.set(r.item, id);
      ids.push(id); lines.push(`| ${id} | ${esc(r.text)} | ${esc(r.label)} |`);
    }
  };
  const pageLines = pageMd.split(/\r?\n/);
  const section = (heading, optional = false) => {
    const start = pageLines.findIndex(x => x === '## ' + heading);
    if (start < 0) { if (!optional) problems.push(`公司概覽找不到「${heading}」一節。`); return []; }
    let end = start + 1; while (end < pageLines.length && !/^## /.test(pageLines[end])) end++;
    return pageLines.slice(start + 1,end).filter(x=>x.startsWith('- ')).map(x=>x.slice(2));
  };
  const rows = [];
  // 現況一節的標題由概覽頁帶出（外殼 confirmedMarkdown：page.glance.status.title，沒有即「而家去到邊」），兩種都認；都找不到才取「目標及下一步」之後的下一節（不是里程碑路線）
  const statusHeading = ['目前去到哪裏','而家去到邊'].find(h => pageLines.includes('## ' + h)) || (() => {
    const g = pageLines.indexOf('## 目標及下一步'); if (g < 0) return '';
    const n = pageLines.slice(g + 1).find(x => /^## /.test(x)); return n && !n.includes('里程碑路線') ? n.slice(3) : '';
  })();
  // 乙1 單元 1（每個進行中的站各一個下一個對外動作）：今日為哪一站準備只由帳本原位（ledger.nextExternalAction）定。
  // 概覽原文標的下一步與原位不同時，原文那一行只作背景，下一步及所屬里程碑改以原位為準；兩者相同時照舊。
  const primary = ledger.nextExternalAction && String(ledger.nextExternalAction.text || '').trim() ? ledger.nextExternalAction : null;
  // 概覽原文格式：「下一個對外動作：〈句子〉　← 下一個對外動作」；比較時去掉字頭及標記。原文改作背景時只去掉標記，字句照原文；標示只用 LABELS 內的。
  const naOf = text => text.replace(/\s*←\s*下一個對外動作.*$/, '').trim(), bare = text => naOf(text).replace(/^下一個對外動作：/, '').trim(), MARK = '（下一個對外動作屬於這個里程碑）';
  let pageOther = false;
  for (const h of ['目標及下一步', statusHeading || '目前去到哪裏']) for (const text of section(h)) {
    const marked = text.includes('← 下一個對外動作');
    if (marked && primary && bare(text) !== String(primary.text).trim()) { rows.push({ ...row('紀', naOf(text), '你確認過'), standing: false }); pageOther = true; continue; }
    rows.push({ ...row('紀',text,'你確認過'), standing: marked });
  }
  if (pageOther) rows.push({ ...row('紀', '下一個對外動作：' + String(primary.text).trim() + '　← 下一個對外動作', '你確認過'), standing: true });
  const pm = primary && (ledger.milestones || []).find(x => x.id === primary.milestoneId), pmName = pm && String(pm.short || pm.title || '').trim();
  const byPrimary = pmName ? pageLines.findIndex(x => x.startsWith('### ') && x.slice(4).replace(MARK, '').trim() === pmName) : -1;
  const mi = byPrimary >= 0 ? byPrimary : pageLines.findIndex(x=>x.startsWith('### ') && x.includes(MARK));
  if (mi < 0) problems.push('公司概覽找不到下一個對外動作所屬里程碑。');
  else {
    rows.push({ ...row('紀','所屬里程碑：'+pageLines[mi].slice(4).replace(MARK, '').trim()+MARK,'你確認過'), inMilestone: true, standing: true });
    for (let i=mi+1;i<pageLines.length && !/^#{1,3} /.test(pageLines[i]);i++) if (pageLines[i].startsWith('- ')) { const text = pageLines[i].slice(2); rows.push({ ...row('紀',text,'你確認過'), standing: /^(點先算做到|目標日期)：/.test(text) }); }
  }
  if (forStation) for (const o of otherStations) rows.push(row('紀', '其他站的下一步（今日不是為這一站準備）：' + (o.name ? '「' + o.name + '」：' : '') + o.text + (o.date ? '（日期 ' + o.date + '）' : '') + (o.date && today && o.date < today ? '（日期已過，待創辦人更新）' : o.pendingUpdate ? '（待創辦人更新）' : ''), '你確認過'));
  // 這兩節在沒有缺少資料或假設時不印（外殼 confirmedMarkdown），找不到不算問題
  for (const [h,label] of [['缺少嘅資料','你確認過；列在缺少的資料'],['Zero 假設（未證實）','你確認過；內容是未證實的假設']]) for (const text of section(h, true)) rows.push(row('紀',text,label));
  const must = pageLines.find(x=>x.startsWith('- 必須先問創辦人'));
  if (must) rows.push(row('紀',must.slice(2),'你確認過')); else problems.push('公司概覽找不到必須先問創辦人的一行。');
  const action = ledger.nextExternalAction || {}, milestone = (ledger.milestones || []).find(x=>x.id===action.milestoneId);
  const day = (value, name) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) { problems.push(`${name}不是有效日期。`); return null; }
    const ms = Date.parse(value+'T00:00:00Z');
    if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0,10)!==value) { problems.push(`${name}不是有效日期。`); return null; }
    return ms / 86400000;
  };
  let td, ad, md;
  if (action.date || milestone?.targetDate) td = day(today,'今日日期');
  if (action.date) ad = day(action.date,'下一個對外動作日期');
  if (milestone?.targetDate) md = day(milestone.targetDate,'里程碑目標日期');
  const relative = n => n===0 ? '就是今日' : n>0 ? `尚餘 ${n} 日` : `已過 ${-n} 日`;
  if (td != null && ad != null) rows.push(row('算',`下一個對外動作的日期 ${action.date}；今日 ${today}，${relative(ad-td)}`,'程式計算'));
  if (td != null && md != null) rows.push(row('算',`里程碑目標日期 ${milestone.targetDate}；今日 ${today}，${relative(md-td)}`,'程式計算'));
  if (ad != null && md != null) rows.push(row('算',`下一個對外動作的日期比里程碑目標日期${ad===md?'同一日':ad>md?`遲 ${ad-md} 日`:`早 ${md-ad} 日`}`,'程式計算'));
  for (const q of ledger.openQuestions || []) {
    let text = `題包「${q.title ?? ''}」，${q.askedOn ?? ''} 提出，未答。` + (q.milestoneRetired ? `所指里程碑「${q.milestoneRetired}」已撤回。` : '');
    // 題目照帳本印（帳本已把改資料前提出的題內日期、金額、數字遮去）；改資料前提出的另加警示
    const qs = (q.questions || []).map(x=>`「${typeof x==='string'?x:x.ask ?? ''}」`).join('；');
    if (q.askedBeforeLatestChange) text += '提出之後公司資料改過，題內的日期、金額、數字已遮去（…），所講的狀況可能已不成立，不當事實引用。' + (qs ? '題目：' + qs : '');
    else text += qs;
    rows.push(row('待',text,'等你答'));
  }
  for (const a of ledger.founderAnswers || []) rows.push(row('答',`${a.date ?? ''} 問：「${a.question ?? ''}」答：「${a.answer ?? ''}」`,'你答過'));
  for (const { text } of proposalRows) rows.push({ ...row('答', text, '你答過'), proposal: true });
  // 交入（外殼 rhythmLedger：date、title、summary、facts 重點、effects 結果）及筆記（date、text）
  const list = (name, xs) => Array.isArray(xs) && xs.length ? `。${name}：${xs.map(String).join('；')}` : '';
  for (const a of ledger.recentInputs || []) {
    const head = [a.date,a.title].filter(x=>x != null && x !== '').join(' ');
    const WORK = { planned:'未開始', active:'進行中', waiting:'待你回覆', blocked:'受阻', review:'待你驗收', 'done-review':'已完成，等你驗收', done:'已完成', cancelled:'已取消' };
    const work = a.workStatus ? `。這項工作現時：${WORK[a.workStatus] ?? a.workStatus}` : '';
    rows.push(row('入',head + (a.summary != null && a.summary !== '' ? (head?'：':'')+a.summary : '') + list('重點', a.facts) + list('結果', a.effects) + work,'你交入的紀錄'));
  }
  for (const a of ledger.recentNotes || []) rows.push(row('入',[a.date, a.text ?? a.summary ?? a.title].filter(x=>x != null && x !== '').join(' '),'你交入的紀錄'));
  // 收支（外殼 rhythmLedger：date、dir 已是中文、amount、payer、what、evidence）；其他欄照「鍵：值」
  const MONEY = { date:'日期', dir:'收或支', amount:'金額', payer:'付款方', what:'項目', evidence:'證據' };
  for (const a of ledger.recentMoney || []) rows.push(row('錢',Object.entries(a).filter(([,v])=>v != null && v !== '').map(([k,v])=>`${MONEY[k] || k}：${typeof v==='object'?JSON.stringify(v):v}`).join('；'),'你確認過'));
  for (const a of ledger.findings?.opportunities || []) rows.push(row('舊',`${a.title ?? ''}：${a.zeroReading ?? ''}（來源：${[a.source,a.url].filter(Boolean).join(' ')}）`,'Zero 之前寫的，你未定'));
  for (const a of docs?.files || []) rows.push(row('文',`《${a.name ?? ''}》${a.about ?? ''}`,'你交過的文件'));
  for (const a of docs?.left || []) rows.push(row('文',`附不上：${a.title ?? ''}（${a.why ?? ''}）`,'程式核對'));
  // 乙段單元 3 根修（2026-12-08 廣度測試咖啡紀28、餐廳紀20）：不再逐字比對概覽行與未答題（意思相同而字眼不同、題內數字遮去時對不上，
  // 只加註部分列反令沒有註的列像已定案）。改為：只在有結構化編號對得上時加註——題包所指里程碑就是下一個對外動作所屬里程碑，
  // 在該里程碑各列加註；其餘由頁頂一句通則交代（見 lines 的「紀列」一句）。
  const linked = (ledger.openQuestions || []).map((q, k) => ({ id: '待' + (k + 1), m: q.milestoneId })).filter(x => x.m && x.m === action.milestoneId).map(x => '［' + x.id + '］');
  const msRow = rows.find(r => r.inMilestone);
  if (linked.length && msRow) msRow.label += '；這個里程碑至少仍有題等你答' + linked.join('') + '（其他未答題見待列）';
  // 接駁核對：概覽頁有所屬里程碑，而帳本的下一個對外動作沒有里程碑編號或對不上，加註會無聲消失——照實記下
  if (msRow && (ledger.openQuestions || []).some(q => q.milestoneId)) {
    if (!action.milestoneId) problems.push('帳本的下一個對外動作沒有所屬里程碑編號，未能核對題包是否屬這個里程碑。');
    else if (milestone && milestone.short && !msRow.text.includes(milestone.short)) problems.push('帳本的下一個對外動作所屬里程碑與公司概覽所標的里程碑對不上。');
  }
  // 頁面在「之後怎樣推進」頂上照印下一個對外動作一列；概覽沒有標記時照實記下（頁頂列出），不靜靜漏印
  if (!rows.some(r => r.standing && String(r.text).includes('← 下一個對外動作'))) problems.push('公司概覽找不到標有「← 下一個對外動作」的一行。');
  table(rows); lines.push('', '## 二、查到的資料', '');
  // 接句：前一段已以句號等結尾就不再加句號
  const join = (s, t) => t ? s + (/[。；！？]$/.test(s) ? '' : '。') + t : s;
  const researchRow = a => {
    const base = `${a.item ?? ''}：${a.kind==='notApplicable' ? a.why ?? '' : a.finding ?? ''}`;
    switch (a.kind) {
      case 'record': return null;
      case 'public': {
        // 2026-12-08 廣度第三輪根修：有核對過的引句（外殼 verifiedQuotes 已拿走對不上的）就同列印引句及 Zero 的解讀；沒有引句照舊印摘要
        const qs = (Array.isArray(a.quotes) ? a.quotes : []).map(q => String(q ?? '').trim()).filter(Boolean), url = a.url != null ? `（網址：${a.url}）` : '';
        const dropped = a.quotesDropped ? `（另有 ${a.quotesDropped} 句引句在同一網址的來源紀錄找不到，沒有印出）` : '';
        // 廣度第四輪長者網3：外殼寫入前記下解讀仍寫「原頁沒有」（research-lib absentClaimIn），來源標示照實加註
        const absent = a.absentClaim === true ? '；解讀寫「沒有提及」一類，只代表 Zero 讀的部分未見，未能確定原頁沒有' : '';
        if (!qs.length) return row('網', base + dropped + url, 'Zero 研究時寫的摘要，未對原頁' + absent);
        return row('網', `${a.item ?? ''}：Zero 抄錄的原頁句子${qs.map(q => `「${q}」`).join('')}。Zero 的解讀：${a.finding ?? ''}${dropped}${url}`, 'Zero 抄錄的原頁句子及解讀，程式未對原頁' + absent);
      }
      case 'estimate': return row('估',join(join(join(base, a.scenario != null ? `情境：${a.scenario}` : ''), a.terms?.length ? `所用條款：${a.terms.map(t=>`「${t}」`).join('')}` : ''), a.formula != null ? `算式：${a.formula}` : ''),'Zero 估計');
      case 'founderOnly': return { ...row('只',base,'只有你知道'), founderOnly: { item: String(a.item ?? '').trim(), finding: String(a.finding ?? '').trim() } };
      case 'unverified': return row('未',join(base, a.tried?.length ? `查過：${a.tried.join('；')}` : ''),'未能核實');
      case 'notApplicable': return row('不',base,'Zero 揀的；方法卡這一項不適用');
      default: problems.push(`研究項目「${a.item ?? ''}」的類型不認識。`); return row('其',base,'Zero 研究時寫的摘要，未對原頁');
    }
  };
  if (research == null) table([row('研',`今日沒有研究：${researchMissing}`,'程式核對')]);
  else {
    const items = research.items || [];
    const emit = group => { const list=group.map(a => { const r = researchRow(a); if (r) r.item = a.item; return r; }).filter(Boolean); if (list.length) table(list); else lines.push('（這一項沒有資料）'); };
    for (const c of checks) { lines.push(`### 方法卡要看的項目［${c.id}］：「${c.text}」`, ''); emit(items.filter(x=>x.check===c.code)); lines.push(''); }
    const other=items.filter(x=>!checks.some(c=>c.code===x.check) && x.kind!=='record');
    if (other.length) { lines.push('### 其他查到的資料',''); emit(other); lines.push(''); }
    if (research.gaps?.length) {
      const reasons={notRead:'來源未讀全文',badLink:'連結的假設或里程碑對不上',missingCheck:'研究清單沒有這一項',noWhy:'寫了不適用但沒有理由',termNotVerbatim:'所引條款未能在來源逐字找到',noTerms:'估計所用的數沒有引用來源條款或價目',noScenario:'估計沒有寫情境',noQuotes:'公開查到的項目沒有逐字引句',quoteNotOnPage:'引句在同一網址的來源紀錄找不到（沒有印出）',absentClaim:'解讀寫了原頁「沒有提及」一類，只代表 Zero 讀的部分未見',notTried:'寫了未能核實但查過的字眼或來源少於三種',tooFewLookups:'要查的事比實際搜尋及讀頁多',badKind:'類別寫錯',noCards:'未寫明用了哪幾張卡',noLink:'沒有一項連到公司紀錄',missingResearch:'沒有研究清單'};
      lines.push('### 研究仍欠的項目',''); table(research.gaps.map(g=>row('欠',`${g.item ?? ''}${g.check ? `（${g.check}）` : ''}：${reasons[g.reason] ?? g.reason ?? ''}${g.term ? `（條款：「${g.term}」）` : ''}${g.nth ? `（第 ${g.nth} 句）` : ''}${g.nums?.length ? `（數字：${g.nums.join('、')}）` : ''}${idOf.has(g.item) ? `（對應［${idOf.get(g.item)}］）` : ''}`,'程式核對'))); lines.push('');
    }
  }
  lines.push('', '## 三、所用方法卡（原文）', '');
  for (const card of sections) { lines.push('### '+card.title, ''); table(card.rows); lines.push(''); }
  // 乙段單元 2：公司概覽的生意模式圖（你確認過；格內寫明 Zero 建議或估計的仍未定）及所揀模式的模式卡要點（原文）
  const mapLines = section('生意模式圖', true);
  if (mapLines.length) {
    lines.push('## 四、生意模式（公司概覽的生意模式圖及所揀模式的模式卡原文）', '');
    const mapRows = [];
    for (const text of mapLines) {
      if (text.startsWith('第一個驗證：')) {
        // 開局「一起想」採用的第一個驗證已寫成下一步（本資料包「一、現況」已印的列逐字含這一句）：不另印，免重複及標示相撞；
        // 其餘（可能已改寫成某個里程碑，亦可能未採用，或只見於資料包不印的已撤回里程碑）只標「Zero 建議」，不寫成你定或你未定
        const v = text.slice('第一個驗證：'.length);
        if (!rows.some(r => !r.proposal && String(r.text).includes(v))) mapRows.push(row('圖', text, 'Zero 建議'));
      } else if (text.startsWith('另一種收錢方法：')) {
        // 生意模式圖的「另一種收錢方法」是 Zero 建議、你未揀的寫法（run.mjs confirmedMarkdown；names.js cvAltChargeNote）
        mapRows.push(row('圖', text, 'Zero 建議'));
      } else mapRows.push(row('圖', text, '你確認過；內容寫明 Zero 建議或估計的仍未定'));
    }
    table(mapRows); lines.push('');
    const faces = (mapLines.find(x => x.startsWith('收錢／形態／擴大：')) || '').slice('收錢／形態／擴大：'.length).split('；');
    const cardRows = [];
    ['怎樣收錢', '賣甚麼形態', '怎樣擴大'].forEach((face, k) => {
      const name = (faces[k] || '').trim();
      if (!name || name === '未定') { cardRows.push(row('模', `${face}：生意模式圖未定，沒有對應的模式卡`, '程式核對')); return; }
      if (!modelCardsMd) { if (!problems.some(p => p.startsWith('沒有模式卡'))) problems.push('沒有模式卡檔，模式卡要點未能印出。'); return; }
      const card = modelCard(modelCardsMd, name);
      if (!card) { problems.push(`模式卡找不到「${name}」。`); return; }
      if (card.supplement) { cardRows.push(row('模', `${name}（補充模式）：${card.about}；何時考慮：${card.when}`, '生意模式卡原文')); return; }
      for (const t of card.traps) cardRows.push(row('模', `${name}常見陷阱：${t}`, '生意模式卡原文'));
      if (card.metrics) cardRows.push(row('模', `${name}關鍵指標：${card.metrics}`, '生意模式卡原文'));
    });
    if (cardRows.length) { table(cardRows); lines.push(''); }
  }
  return { md:lines.join('\n'), ids, problems, standing, founderOnly };
}
// 乙段單元 6（底稿 evidence/每日工作重設計/全新設計/草稿-計劃-定稿.md 5.4；決定檔 2026-12-05 09:1x–09:2x「唔好留有殘餘影響」）：
// 找出舊版每日工作留下而仍有未答題的一般題包。兩樣都要對：①題包類型是一般題（typeOf）；②來源工作屬舊每日鏈——
// 每日自選件（runs[].items 沒有 taskId）、確認概覽後首件（工作 run.json kind proofread）、帶簡報記號的工作（runs[].briefFor），
// 或以上各件題包的答題後續（工作 run.json kind ask，ref 是上述題包）；新做法今日一頁（run.json dailyPage）一律不算。純函數，只讀傳入的資料。
// 回 [{ packId, title, qIds }]（只列未答、未收起的題）
export function oldDailyPacks({ runs = [], packs = [], answersOf = () => ({}), workOf = () => null, typeOf = () => '' } = {}) {
  const byId = new Map((packs || []).filter(Boolean).map(p => [String(p.id), p]));
  const free = new Set(), briefed = new Set();
  for (const r of runs || []) {
    if (!r) continue;
    for (const i of r.items || []) if (i && i.workId && !i.taskId) free.add(String(i.workId));
    if (r.briefFor && r.briefFor.workId) briefed.add(String(r.briefFor.workId));
  }
  const memo = new Map();
  const isOld = (w, depth = 0) => {
    w = String(w || ''); if (!w || depth > 8) return false;
    if (memo.has(w)) return memo.get(w);
    memo.set(w, false);
    const rj = workOf(w) || null;
    let old = false;
    if (rj && rj.dailyPage === true) old = false;
    else if (free.has(w) || briefed.has(w) || (rj && rj.kind === 'proofread')) old = true;
    else if (rj && rj.kind === 'ask' && rj.ref && byId.has(String(rj.ref))) old = isOld(byId.get(String(rj.ref)).fromRun, depth + 1);
    memo.set(w, old); return old;
  };
  const out = [];
  for (const p of byId.values()) {
    if (typeOf(p) !== 'general' || !p.fromRun || !isOld(p.fromRun)) continue;
    const ans = answersOf(p.id) || {};
    // 創辦人按過「取回」的題（reopened，server.mjs 取回一段）是他特意留下要答的，不再收起（12-09 審閱）
    const qIds = (p.questions || []).filter(q => q && !q.closed && !q.reopened && ans[q.id] == null).map(q => String(q.id));
    if (qIds.length) out.push({ packId: String(p.id), title: String(p.title || ''), qIds });
  }
  return out;
}
// 乙段單元 4（evidence/J2/每日工作-乙段計劃.md）：今日資料「只有你知道」各列由程式出補資料題（一般題，最多 3 題，不帶後續工作）。
// 題目＝研究項目名原文，理由＝Zero 寫的原文（不經 AI 改字）；項目名空白及同頁重複的不出；isAsked（外殼傳入：已在未答題包、答過或答「不知道」未到期的同一件事）跳過。
// 先跳過再計上限，免得前幾項一直被跳過而後面的項目永遠問不到（12-09 審閱）。外殼要再經 preparePacks 去重時，傳 max: Infinity 並在去重後才截。
// 建議答案寫「不知道／稍後提供」（unknown）。12-10 真走查三項：每題加 fill: 'daily' 記號——Zero 停着等這包題，所以計入待決（schema isKey），
// 答「不知道」亦算創辦人回應了（pace-lib freePlan；同一件事一星期內不再問，不會循環）。不可改用 basis founderOnly 認：AI 寫的一般題亦可帶
export function fillQuestions(founderOnly, { isAsked = () => false, max = 3, unknown = '' } = {}) {
  const norm = s => String(s ?? '').replace(/\s+/g, ' ').trim(), seen = new Set(), out = [];
  for (const f of founderOnly || []) {
    if (out.length >= max) break;
    const ask = norm(f && f.item);
    if (!ask || seen.has(ask)) continue;
    seen.add(ask);
    const q = { id: 'f' + (out.length + 1), priority: out.length + 1, about: ask, ask, kind: 'text', effect: 'tentative', value: unknown, why: norm(f.finding) || '研究時標為只有你知道，資料內沒有。', basis: { kind: 'founderOnly', why: 'private' }, fill: 'daily' };
    if (isAsked(q)) continue;
    out.push(q);
  }
  return out;
}
