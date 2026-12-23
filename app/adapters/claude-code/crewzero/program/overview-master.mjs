// 公司概覽已確認資料
import fs from 'node:fs';
import path from 'node:path';
import { dashboardState, currentCompanyView, overviewIsCurrent } from './dash-lib.mjs';
import { permissionsOf } from './roles-ops.mjs';
import { companyPage } from './company-page.mjs';

const present = value => value == null || value === '' ? null : value;

export function overviewMaster(DIR, { now = new Date() } = {}) {
  const ds = dashboardState(DIR, { now });
  const milestones = ds.milestones.filter(m => m.pathStatus !== 'retired' && !m.archivedAt).map(m => ({
    id: m.id, name: present(m.short || m.title), done: m.state === 'done'
  }));
  const n = ds.nextAction;
  const q = ds.goals && ds.goals.quarter;
  const goal = q ? { text: present(q.text), endsOn: present(q.endsOn) } : null;
  const linked = ds.milestones.find(m => m.id === n?.milestoneId);
  const nextAction = n && n.text && !n.missing ? { text: n.text, date: present(n.date), milestoneId: present(n.milestoneId), milestone: present(linked && (linked.short || linked.title)) } : null;
  // 「上次修改，原為…」：取時間線最新一筆該類單項修改。
  const latest = op => { const e = (ds.events || []).filter(x => x && x.type === 'founder-op' && x.founderOp === op).sort((x, y) => String(y.at || '').localeCompare(String(x.at || '')))[0]; return e ? { at: e.at || null, before: e.before == null ? '' : String(e.before) } : null; };
  const edits = { setGoal: latest('setGoal'), setOneLiner: latest('setOneLiner') };
  // 12甲（需求 A12 看得到，2026-12-02）：Zero 實際照做的三欄（與每件工作說明的權限段同一來源 permissionsOf；未確認時即確認後會寫入的預設）
  let state = null; try { state = JSON.parse(fs.readFileSync(path.join(DIR.ledger, 'state.json'), 'utf8')); } catch { }
  let overview = null, confirmed = null;
  try { overview = JSON.parse(fs.readFileSync(path.join(DIR.company, 'page.json'), 'utf8')); confirmed = JSON.parse(fs.readFileSync(path.join(DIR.ledger, 'confirmed.json'), 'utf8')); } catch { }
  const infoList = overview && confirmed && overviewIsCurrent(overview, confirmed) ? currentCompanyView(overview, confirmed, { ...(state || {}), company: ds.company || state?.company }).infoList : [];
  edits.setInfo = Object.fromEntries(infoList.map(it => {
    const e = (ds.events || []).filter(x => x?.type === 'founder-op' && x.founderOp === 'setInfo' && x.target === it.id && x.pageId === overview?.page?.id).sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')))[0];
    return [it.id, e ? { at: e.at || null, before: String(e.before ?? '') } : null];
  }));
  const perm = permissionsOf(state);
  const permissions = { self: [...(perm.self || [])], tellAfter: [...(perm.tellAfter || [])], askFirst: [...(perm.askFirst || [])] };
  // A13 一頁公司資料（2026-12-03）：頁面「複製公司資料」複製這一份；與 `ask.mjs --brief` 同一函數。未確認或屬舊概覽時是空字串（頁面不出按鍵）
  let page = ''; try { page = companyPage(DIR, { now }); } catch { }
  return { milestones, today: ds.today, goal, nextAction, oneLiner: present(ds.company && ds.company.oneLiner), infoList, infoPageId: infoList.length ? overview.page.id : null, edits, permissions, companyPage: page };
}
