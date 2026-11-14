// 確認單依伺服器目前的雜湊及各行選擇送出。
export async function answerSheet({ base, request, pack, choices = {}, sheet = {} }) {
  const call = request || (async (route, body) => {
    const response = await fetch(base + route, body === undefined ? {} : {
      method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify(body)
    });
    return { code: response.status, json: await response.json() };
  });
  const view = await call('/api/ask?id=' + encodeURIComponent(pack.id));
  if (view.code !== 200) throw new Error('無法讀取確認單：' + view.code);
  const answers = pack.questions.map(q => ({ id: q.id, value: q.value,
    ...(q.kind !== 'money' ? { choice: 'accept' } : {}), ...(choices[q.id] || {}) }));
  const now = new Date().toISOString();
  const machine = { format: 'startup-os.ask-reply/0.1', pack: pack.id, confirmedAt: now,
    batch: answers.map(a => a.id), answers, sheet: { basisDate: pack.sheet.basisDate, basisAssumed: pack.sheet.basisAssumed, ...sheet } };
  const text = ['kind: ask-answer', 'ref: ' + pack.id, 'option: confirm', 'rev: 1',
    'hash: ' + view.json.hash, 'batch: false', 'shownAt: ' + now, '', '```json', JSON.stringify(machine), '```', ''].join('\n');
  return call('/api/submit', { kind: 'ask-answer', ref: pack.id, text });
}

export const findRow = (pack, pred) => pack?.questions.find(q => q.row && pred(q.row));

// 以一致的 value 與 choice 送出確認單選擇，並支援改寫及重新配對。
export async function answerSheetChoices({ base, request, pack, choices = {}, sheet = {} }) {
  const call = request || (async (route, body) => {
    const response = await fetch(base + route, body === undefined ? {} : {
      method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify(body)
    });
    return { code: response.status, json: await response.json() };
  });
  const view = await call('/api/ask?id=' + encodeURIComponent(pack.id));
  if (view.code !== 200) throw new Error('無法讀取確認單：' + view.code);
  const answers = pack.questions.map(q => {
    const selected = choices[q.id] || {};
    if (q.kind === 'money') return { id: q.id, value: q.value, ...selected };
    const choice = selected.choice || 'accept';
    return { id: q.id, value: choice, ...selected, choice };
  });
  const now = new Date().toISOString();
  const machine = { format: 'startup-os.ask-reply/0.1', pack: pack.id, confirmedAt: now,
    batch: answers.map(a => a.id), answers, sheet: { basisDate: pack.sheet.basisDate, basisAssumed: pack.sheet.basisAssumed, ...sheet } };
  const text = ['kind: ask-answer', 'ref: ' + pack.id, 'option: confirm', 'rev: 1',
    'hash: ' + view.json.hash, 'batch: false', 'shownAt: ' + now, '', '```json', JSON.stringify(machine), '```', ''].join('\n');
  return call('/api/submit', { kind: 'ask-answer', ref: pack.id, text });
}
