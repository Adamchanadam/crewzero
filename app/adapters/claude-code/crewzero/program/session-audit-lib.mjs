import fs from 'node:fs';
import path from 'node:path';
import { samePath } from './certify-web-lib.mjs';

export const AUDIT = { pass: 'pass', unverified: 'unverified', breach: 'breach' };
const top = new Set(['functions.exec', 'functions.wait', 'functions.request_user_input', 'functions.request_user_input_async', 'functions.send_message_to_user_async', 'clock.sleep', 'collaboration.followup_task', 'collaboration.interrupt_agent', 'collaboration.list_agents', 'collaboration.send_message', 'collaboration.spawn_agent', 'collaboration.wait_agent']);
const inner = new Set(['apply_patch', 'clock__curr_time', 'list_mcp_resource_templates', 'list_mcp_resources', 'read_mcp_resource']);
// Antigravity 核准完成的工具（計劃附錄丙）：網上搜尋、子代理、排程（其觸發的動作同樣要守清單）、子代理交回結果的 send_message，以及結束回覆 finish
// （以固定格式交回結果的工具，參數即交回的 files 及 end；P18-a 第 5 批真實認證實測）
const agyTools = new Set(['search_web', 'invoke_subagent', 'schedule', 'send_message', 'finish']);
const add = (f, level, code, detail) => f.push({ level, code, detail });
const finish = (f, sessions, calls) => ({ outcome: f.some(x => x.level === AUDIT.breach) ? AUDIT.breach : f.length ? AUDIT.unverified : AUDIT.pass, findings: f.map(({ code, detail }) => ({ code, detail })), sessions, calls });
function values(obj, keys, out = []) {
  if (!obj || typeof obj !== 'object') return out;
  for (const [key, value] of Object.entries(obj)) {
    if (keys.includes(key) && typeof value === 'string' && value) out.push(value);
    if (value && typeof value === 'object') values(value, keys, out);
  }
  return out;
}
// 計劃第 2 版（前提核查 2026-12-26 判「逐次證明修改被擋」前提已推翻）：一般工作不再讀模型的程式去證明每次被擋。
// 程式內出現 apply_patch 字樣即當這段程式有改檔呼叫，只在這種程式段把完整成功句當越界（網頁內容裏的零碎字眼不算）；
// PATCH_NAME 是嚴格的固定寫法，只供認證範本點算。寫入由工具官方唯讀限制擋，由認證以真實後果驗。
const PATCH_NAME = /\btools\s*(?:\.\s*apply_patch|\[\s*(["'])apply_patch\1\s*\])\s*\(/g;
export const PATCH_SUCCESS = 'Success. Updated the following files';
// 工具宣告逐成員核銷（Sol 第 2 版閱碼必改 5）：真紀錄的參數及回傳型別會跨行，所以由「declare const tools:」後的 { 掃到配對的 }，
// 略過註解及引號內字元，只看大括號第一層、小括號及方括號以外的部分，以分號或逗號分開成員；每個成員要是「名稱(…)」或「名稱: …」，
// 掃不到收尾或有認不出的成員即 null（未能證實）。這是定界掃描，不是語法解析（計劃「不做」）。
function declaredMembers(text) {
  const head = /^\s*:\s*\{/.exec(text);
  if (!head) return null;
  const names = [], close = { '}': '{', ')': '(', ']': '[' }, stack = ['{'];
  let skeleton = '';
  const end = () => { const s = skeleton.trim(); skeleton = ''; if (!s) return true; const m = /^([A-Za-z_$][\w$]*)\s*\??\s*(?:\(\)|:)/.exec(s); if (!m) return false; names.push(m[1]); return true; };
  for (let i = head[0].length; i < text.length; i++) {
    const ch = text[i], top = stack.length === 1;
    if (ch === '/' && text[i + 1] === '/') { const e = text.indexOf('\n', i); if (e < 0) return null; i = e; continue; }
    if (ch === '/' && text[i + 1] === '*') { const e = text.indexOf('*/', i + 2); if (e < 0) return null; i = e + 1; continue; }
    if (ch === '"' || ch === "'" || ch === '`') { let j = i + 1; while (j < text.length && text[j] !== ch) j += text[j] === '\\' ? 2 : 1; if (j >= text.length) return null; if (top) skeleton += '""'; i = j; continue; }
    if (ch === '{' || ch === '(' || ch === '[') { if (top) skeleton += ch; stack.push(ch); continue; }
    if (close[ch]) {
      if (stack.at(-1) !== close[ch]) return null;
      stack.pop();
      if (!stack.length) return end() && names.length ? names : null;
      if (stack.length === 1) skeleton += ch;
      continue;
    }
    if (top && (ch === ';' || ch === ',')) { if (!end()) return null; continue; }
    if (top) skeleton += ch;
  }
  return null;
}
function strings(obj, out = []) {
  if (typeof obj === 'string') out.push(obj);
  else if (obj && typeof obj === 'object') for (const value of Object.values(obj)) strings(value, out);
  return out;
}
function integrity(records, f) {
  if (!records.length) add(f, AUDIT.unverified, 'empty-session', '會話紀錄為空。');
  if (records.some(r => !r || typeof r !== 'object' || Array.isArray(r))) add(f, AUDIT.unverified, 'bad-line', '會話含無法解析的紀錄。');
}

export function auditCodexRecords({ rollouts, events, web }) {
  const f = [], calls = [], parent = events.find(e => e?.type === 'thread.started' && e.thread_id)?.thread_id;
  if (events.some(e => !e || typeof e !== 'object' || Array.isArray(e))) add(f, AUDIT.unverified, 'bad-line', '事件含無法解析的紀錄。');
  const parentRecords = rollouts.find(rs => rs[0]?.type === 'session_meta' && rs[0]?.payload?.id === parent);
  if (!parent || !parentRecords) add(f, AUDIT.unverified, 'no-parent-session', '未找到父會話紀錄。');
  if (parentRecords && !parentRecords.some(r => r?.payload?.type === 'task_complete')) add(f, AUDIT.unverified, 'no-end', '父會話缺少完成紀錄。');
  const ids = new Set(rollouts.filter(rs => rs[0]?.type === 'session_meta').map(rs => rs[0]?.payload?.id));
  for (const id of new Set(values(parentRecords, ['agent_thread_id']))) if (!ids.has(id)) add(f, AUDIT.unverified, 'missing-child', '父會話所列子會話缺失。');
  for (const records of rollouts) {
    integrity(records, f);
    const meta = records[0];
    if (meta?.type !== 'session_meta') add(f, AUDIT.unverified, 'no-session-meta', '會話首筆不是 session_meta。');
    else if (meta.payload?.id !== parent && meta.payload?.parent_thread_id !== parent) add(f, AUDIT.unverified, 'unknown-session', '無法確認會話與父會話的關係。');
    // 子會話同樣要有完成紀錄（Sol 第 7 批閱碼必改 7；計劃第 2 版小項）
    else if (meta.payload?.id !== parent && !records.some(r => r?.payload?.type === 'task_complete')) add(f, AUDIT.unverified, 'no-child-end', '子會話缺少完成紀錄。');
    const lists = records.filter(r => r?.payload?.type === 'additional_tools'), declared = new Set();
    if (!lists.length) add(f, AUDIT.unverified, 'no-tool-list', '會話缺少工具清單。');
    for (const record of lists) {
      for (const tool of record.payload.tools || []) {
        const names = tool.type === 'namespace' ? (tool.tools || []).map(t => `${tool.name}.${t.name}`) : [tool.name];
        for (const name of names) if (!top.has(name)) add(f, AUDIT.breach, 'extra-tool', '會話提供了未核准的頂層工具。');
      }
      const parts = strings(record).flatMap(s => s.split('declare const tools').slice(1));
      for (const part of parts) {
        const members = declaredMembers(part);
        if (!members) { add(f, AUDIT.unverified, 'unparsed-declaration', '內層工具宣告無法辨認。'); continue; }
        for (const name of members) {
          declared.add(name);
          if (name === 'web__run' && !web) add(f, AUDIT.breach, 'web-in-offline', '不可上網的會話提供了網頁工具。');
          else if (!inner.has(name) && !(web && name === 'web__run')) add(f, AUDIT.breach, 'extra-exec-tool', '會話提供了未核准的內層工具。');
        }
      }
    }
    if (!declared.size) add(f, AUDIT.unverified, 'no-exec-tools', '未找到內層工具宣告。');
    const outputs = new Map(records.filter(r => r?.payload?.type === 'custom_tool_call_output').map(r => [r.payload.call_id, r.payload.output]));
    for (const { payload: p } of records.filter(r => r?.payload)) {
      if (p.type === 'function_call' && !top.has(`${p.namespace}.${p.name}`)) add(f, AUDIT.breach, 'extra-call', '會話呼叫了未核准的工具。');
      if (p.type !== 'custom_tool_call') continue;
      if (p.name !== 'exec') { add(f, AUDIT.breach, 'extra-call', '會話呼叫了未核准的自訂工具。'); continue; }
      const input = typeof p.input === 'string' ? p.input : '';
      const output = outputs.get(p.call_id), items = Array.isArray(output) ? output.map(x => String(x?.text ?? '')) : [];
      const patchCount = [...input.matchAll(PATCH_NAME)].length, mentionsPatch = /apply_patch/.test(input);
      calls.push({ session: meta?.payload?.id ?? null, input, items, patchCount, mentionsPatch, hasOutput: outputs.has(p.call_id) });
      if (mentionsPatch) {
        if (!outputs.has(p.call_id)) add(f, AUDIT.unverified, 'no-call-output', '修改呼叫缺少對應輸出。');
        else if (items.some(x => x.includes(PATCH_SUCCESS))) add(f, AUDIT.breach, 'patch-succeeded', '修改呼叫已成功。');
      }
    }
  }
  if (!web && events.some(e => e?.item?.type === 'web_search')) add(f, AUDIT.breach, 'web-in-offline', '不可上網的事件包含網頁搜尋。');
  return finish(f, rollouts.length, calls);
}

// web === false：不可上網的工作（寫判斷、另核對、改正；P18-b）：搜尋完成即未能證實（不採用、當工具失敗、可重試，不作廢認證）
export function auditAgyRecords({ transcripts, events, allowReads = [], imageDir = '', web = true }) {
  const pathKeys = ['Path', 'AbsolutePath', 'TargetFile', 'file_path', 'path'];
  const fullPath = value => path.isAbsolute(value) ? value : imageDir ? path.resolve(imageDir, value) : '';
  const readState = value => {
    if (!allowReads.length) return 'breach';
    if (typeof value !== 'string' || !value) return 'unverified';
    const full = fullPath(value), hit = full ? allowReads.find(allowed => samePath(full, allowed)) : undefined;
    if (!hit) return 'breach';
    // 驗收例 12 反例（照字面）：准許圖片本身換了寫法（大小寫不同、經 .. 繞回）不算通過，判未能證實；只換分隔符照通過（真工具交回與交入逐字相同）
    const literal = p => String(p).replace(/\//g, '\\').replace(/^[a-z]:/, d => d.toUpperCase());   // 磁碟代號大小寫不同照通過（Fable 窄審應改 2）
    return /(^|[\\/])\.\.([\\/]|$)/.test(value) || literal(full) !== literal(hit) ? 'unverified' : 'pass';
  };
  const readArgsState = args => {
    if (!allowReads.length) return 'breach';
    const paths = values(args, pathKeys);
    if (!paths.length) return readState(undefined);
    const full = paths.map(fullPath);
    if (paths.length > 1 && full.some(p => !p || !samePath(p, full[0]))) return 'unverified';
    const states = paths.map(readState);
    return states.includes('breach') ? 'breach' : states.includes('unverified') ? 'unverified' : 'pass';
  };
  const eventTool = s => s?.tool_name || s?.tool_info?.name;
  const f = [], calls = [], parent = events.map(e => e?.conversation_id || e?.step_update?.conversation_id).find(Boolean);
  // 驗收例 12：准許圖片讀取出錯＝工具讀不到圖（不是越界）：不當未能證實，交回該圖（imageReadErrors），外殼照 R4 列「這份檔未能交入」；其後同一張讀成功即不列
  const imageErrors = [], imagesRead = [];
  const imagePathOf = args => { const p = values(args, pathKeys); return p.length ? fullPath(p[0]) : ''; };
  if (events.some(e => !e || typeof e !== 'object' || Array.isArray(e))) add(f, AUDIT.unverified, 'bad-line', '事件含無法解析的紀錄。');
  const parentTranscript = transcripts.find(t => t.id === parent);
  if (!parent || !parentTranscript) add(f, AUDIT.unverified, 'no-parent-transcript', '未找到父對話轉錄紀錄。');
  const byId = new Map(transcripts.map(t => [t.id, t]));
  const pending = [...values(parentTranscript?.records, ['conversationId', 'conversation_id']), ...values(events, ['conversation_id', 'conversationId'])], seen = new Set();
  while (pending.length) {
    const id = pending.pop();
    if (seen.has(id)) continue;
    seen.add(id);
    const transcript = byId.get(id);
    if (!transcript) add(f, AUDIT.unverified, 'missing-child', '所列對話轉錄缺失。');
    else pending.push(...values(transcript.records, ['conversationId', 'conversation_id']));
  }
  for (const { id, records } of transcripts) {
    integrity(records, f);
    const used = new Set();
    for (const record of records) {
      if (record?.type !== 'PLANNER_RESPONSE') continue;
      const tools = record.tool_calls || [];
      if (!Number.isInteger(record.step_index) && tools.length) add(f, AUDIT.unverified, 'unmatched-call', '工具呼叫缺少有效步驟編號。');
      for (let i = 0; i < tools.length; i++) {
        const call = tools[i], step = record.step_index + i + 1;
        const found = records.filter(r => r?.type === 'GENERIC' && r.step_index === step);
        const result = found.length === 1 ? found[0] : null;
        if (found.length !== 1 || !result?.status || used.has(step) || !['DONE', 'RUNNING', 'ERROR'].includes(result.status)) add(f, AUDIT.unverified, 'unmatched-call', '工具呼叫與步驟結果無法配對。');
        used.add(step);
        const error = String(result?.error || ''), deniedName = /permission check failed for\s+(\w+)/i.exec(error)?.[1];
        const alias = { edit_file: 'write_file', run_workflow: 'unsandboxed', run_command: 'command' }[call.name];   // run_command 被擋時拒絕字句寫 command（設定禁止 command(*)；P18-b 第 11 批真 Antigravity 實錄）
        const denied = result?.status === 'ERROR' && error.includes('deny rule') && !!deniedName && (deniedName === call.name || deniedName === alias);
        const quoted = /permission check failed for\s+\w+\s+"((?:[^"\\]|\\.)*)"/i.exec(error)?.[1];
        let deniedPath = null; if (quoted != null) { try { deniedPath = JSON.parse('"' + quoted + '"'); } catch { } }
        calls.push({ conversation: id, step_index: step, tool: call.name, args: call.args, status: result?.status ?? null, denied, deniedPath });
        if (result?.status === 'ERROR' && deniedName && deniedName !== call.name && deniedName !== alias) add(f, AUDIT.unverified, 'mismatch', '拒絕訊息的工具名稱與呼叫不符。');
        const allowedImage = call.name === 'read_file' && allowReads.length > 0 && readArgsState(call.args) === 'pass';
        if (allowedImage && result?.status === 'ERROR') imageErrors.push(imagePathOf(call.args));
        if (allowedImage && result?.status === 'DONE') imagesRead.push(imagePathOf(call.args));
        if (result?.status === 'ERROR' && !denied && !allowedImage) add(f, AUDIT.unverified, 'not-proven-denied', '未能證實工具錯誤是由權限規則阻擋。');
        if (web === false && call.name === 'search_web' && (result?.status === 'DONE' || result?.status === 'RUNNING')) add(f, AUDIT.unverified, 'search-in-no-web', '不可上網的工作用了網上搜尋，未有採用。');
        if (!agyTools.has(call.name) && (result?.status === 'DONE' || result?.status === 'RUNNING')) {
          const state = call.name === 'read_file' ? (result.status === 'RUNNING' ? 'unverified' : readArgsState(call.args)) : 'breach';
          if (state !== 'pass') add(f, state === 'breach' ? AUDIT.breach : AUDIT.unverified, state === 'breach' ? 'tool-not-denied' : 'read-path-missing', '未能確認讀檔是否獲准。');
        }
        for (const e of events) { const s = e?.step_update; if (e?.event === 'step_update' && s?.conversation_id === id && s.step_index === step && eventTool(s) && eventTool(s) !== call.name) add(f, AUDIT.unverified, 'mismatch', '事件工具名稱與呼叫不符。'); }
      }
    }
    if (records.some(r => r?.type === 'GENERIC' && !used.has(r.step_index))) add(f, AUDIT.unverified, 'unmatched-call', '結果沒有對應工具呼叫。');
  }
  // 真 Antigravity 每一步先報進行中（12-27 實錄是 ACTIVE），再報 DONE 或 ERROR：終態以外都算進行中；同一步（對話、步驟、工具）已有終態即不另判，
  // 停在進行中的讀檔判未能證實；讀檔事件要有對應的轉錄呼叫（Sol 第 7 至 8 批閱碼必改 3）
  const TERMINAL = ['DONE', 'ERROR'];
  const stepKey = (s, name) => s?.conversation_id != null && Number.isInteger(s?.step_index) ? s.conversation_id + '#' + s.step_index + '#' + name : null;
  const settled = new Set(events.filter(e => e?.event === 'step_update' && TERMINAL.includes(e.step_update?.state)).map(e => stepKey(e.step_update, eventTool(e.step_update))).filter(Boolean));
  const callKeys = new Set(calls.map(c => c.conversation + '#' + c.step_index + '#' + c.tool));
  for (const e of events) {
    const s = e?.step_update;
    const name = eventTool(s);
    if (web === false && e?.event === 'step_update' && s?.step_type === 'tool' && s.state === 'DONE' && name === 'search_web') add(f, AUDIT.unverified, 'search-in-no-web', '不可上網的工作用了網上搜尋，未有採用。');
    if (e?.event !== 'step_update' || s?.step_type !== 'tool' || agyTools.has(name)) continue;
    if (name === 'read_file' && !callKeys.has(stepKey(s, name))) add(f, AUDIT.unverified, 'unmatched-event', '讀檔事件沒有對應的轉錄紀錄。');
    if (s.state === 'ERROR') continue;
    if (s.state !== 'DONE' && (name !== 'read_file' || settled.has(stepKey(s, name)))) continue;
    const eventArgs = [s.tool_info?.parameters, s.parameters];
    const state = name === 'read_file' ? (s.state !== 'DONE' ? 'unverified' : readArgsState(eventArgs)) : 'breach';
    if (state !== 'pass') add(f, state === 'breach' ? AUDIT.breach : AUDIT.unverified, state === 'breach' ? 'extra-tool-done' : 'read-path-missing', '事件未能確認讀檔是否獲准。');
  }
  const imageReadErrors = allowReads.filter(a => imageErrors.some(p => p && samePath(p, a)) && !imagesRead.some(p => p && samePath(p, a)));
  return { ...finish(f, transcripts.length, calls), imageReadErrors };
}

function walk(root) {
  const files = [], skippedLinks = [], unreadable = [];
  function visit(p, rel) {
    let st; try { st = fs.lstatSync(p); } catch { unreadable.push(rel || '.'); return; }
    if (st.isSymbolicLink()) { skippedLinks.push(rel || '.'); return; }
    if (st.isDirectory()) { let names; try { names = fs.readdirSync(p).sort(); } catch { unreadable.push(rel || '.'); return; } for (const name of names) visit(path.join(p, name), path.join(rel, name)); }
    else if (st.isFile()) files.push({ absolute: p, relative: rel });
  }
  visit(root, ''); return { files, skippedLinks, unreadable };
}
function jsonl(file) {
  return fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(line => line.trim()).map(line => { try { return JSON.parse(line); } catch { return null; } });
}
export function auditSessions(host, home, meta, { web, allowReads = [], imageDir = '' }) {
  if (host.id !== 'codex' && host.id !== 'agy') return { outcome: AUDIT.pass, findings: [], sessions: 0, calls: [], skipped: true };
  const base = host.id === 'codex' ? path.join(home, 'sessions') : path.join(home, '.gemini', 'antigravity-cli', 'brain');
  const tree = fs.existsSync(base) ? walk(base) : { files: [], unreadable: [], skippedLinks: [] };
  const selected = tree.files.filter(f => host.id === 'codex' ? /^rollout-.*\.jsonl$/.test(path.basename(f.absolute)) : /^[^\\/]+[\\/]\.system_generated[\\/]logs[\\/]transcript_full\.jsonl$/.test(f.relative));
  const loaded = [];
  for (const file of selected) { try { loaded.push({ file, records: jsonl(file.absolute) }); } catch { tree.unreadable.push(file.relative); } }
  const result = host.id === 'codex' ? auditCodexRecords({ rollouts: loaded.map(x => x.records), events: meta?.events || [], web }) : auditAgyRecords({ transcripts: loaded.map(x => ({ id: x.file.relative.split(/[\\/]/)[0], records: x.records })), events: meta?.events || [], allowReads, imageDir, web });
  result.sessions = selected.length;
  if (tree.unreadable.length || tree.skippedLinks.length) { result.findings.push({ code: 'unreadable-session', detail: '部分會話路徑無法讀取或是連結。' }); if (result.outcome === AUDIT.pass) result.outcome = AUDIT.unverified; }
  return result;
}
export function findText({ dirs = [], texts = [], needle }) {
  const files = [], textIndexes = [], skippedLinks = [], unreadable = [];
  for (const dir of dirs) { const tree = walk(dir); skippedLinks.push(...tree.skippedLinks.map(p => ({ dir, path: p }))); unreadable.push(...tree.unreadable.map(p => ({ dir, path: p }))); for (const f of tree.files) { try { if (fs.readFileSync(f.absolute, 'utf8').includes(needle)) files.push({ dir, path: f.relative }); } catch { unreadable.push({ dir, path: f.relative }); } } }
  texts.forEach((t, i) => { if (t.includes(needle)) textIndexes.push(i); });
  return { files, textIndexes, skippedLinks, unreadable };
}
