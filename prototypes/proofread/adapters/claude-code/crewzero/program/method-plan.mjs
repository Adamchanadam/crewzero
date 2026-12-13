// 測試及常見錯沿用知識庫內固定編號。
export const testKeys = c => ((c && c.tests) || []).map(t => ({ key: `${c.id}.${t.key}`, text: t.text, ...(t.judge ? { judge: t.judge } : {}), ...(t.after ? { after: t.after } : {}), ...(t.standardHint ? { standardHint: t.standardHint } : {}) }));
export const pitfallKeys = c => ((c && c.pitfalls) || []).map(t => ({ key: `${c.id}.${t.key}`, text: t.text }));
