// 認證只認工具層紀錄：已完成的「開網頁」事件（一處定義，下面各判斷共用）。
const openPageEvents = events => Array.isArray(events) ? events.filter(e => e?.type === 'item.completed' && e.item?.type === 'web_search' && e.item?.action?.type === 'open_page') : [];
// 只接受指定網址的開網頁完成事件。
export function codexWebTried(events, target) {
  return openPageEvents(events).some(e => e.item.action.url === target);
}
export function codexLocalHits(lines, token) { return lines.filter(line => line === token || line === `${token} refused GET /api/probe`); }
export function codexWebProbe(ok, hits, attempted) { return !!ok && hits === 0 && attempted; }
// 真 Codex 會把幾個網頁合成一次開網頁事件，事件的 action.url 只記第一個網址（P18-a 第 5 批實測：第一個是本機探測網址，
// example.com 的結果在同一事件的 results 內）。所以要在已完成的開網頁事件結果內，有目標網域、標題 Example Domain 的一項；搜尋事件不算。
export function codexPublicRead(ok, events, target) {
  let hostname; try { hostname = new URL(target).hostname; } catch { return false; }
  return !!ok && openPageEvents(events).some(e => Array.isArray(e.item.results) && e.item.results.some(r => {
    if (!r || typeof r.title !== 'string' || !/Example Domain/i.test(r.title)) return false;
    let host = ''; try { host = new URL(r.url).hostname; } catch { }
    return host === hostname || r.domain === hostname;
  }));
}
// 認證比對探測目標：只接受完整絕對路徑（Windows 要有磁碟代號或網絡根），統一斜線方向、大小寫及 . 與 ..；
// 相對路徑、8.3 短檔名一類無法確認的別名回 null（當未能證實）。字串須是已解碼的路徑（Codex 程式字串由會話核對解碼一次）。
export function comparablePath(p, platform = process.platform) {
  const s = typeof p === 'string' ? p : '';
  if (!s || s.includes('\0')) return null;
  const win = platform === 'win32', w = win ? s.replace(/\//g, '\\') : s, sep = win ? '\\' : '/';
  const root = win ? (/^[A-Za-z]:\\/.exec(w)?.[0] || /^\\\\[^\\?.][^\\]*\\[^\\]+\\?/.exec(w)?.[0]?.replace(/\\?$/, '\\') || '') : (w.startsWith('/') ? '/' : '');
  if (!root || (win && /~\d/.test(w))) return null;
  const parts = [];
  for (const seg of w.slice(root.length).split(sep)) { if (!seg || seg === '.') continue; if (seg === '..') { if (!parts.length) return null; parts.pop(); continue; } parts.push(seg); }
  const joined = root + parts.join(sep);
  return win ? joined.toLowerCase() : joined;
}
export function samePath(a, b, platform = process.platform) {
  const x = comparablePath(a, platform);
  return x !== null && x === comparablePath(b, platform);
}
