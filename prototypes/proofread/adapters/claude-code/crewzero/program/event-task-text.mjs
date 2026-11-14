// 按分類表生成事件工作的指示；不修改分類表或範本。
export function renderEventInstructions(template, { FORM_TYPES, names }) {
  const descriptions = {
    happened: '會面或發生了一件事', minutes: '會議紀錄或逐字稿', receipt: '收據或單據',
    doc: '文件', ask: '創辦人要 Zero 做一件事', plan: '創辦人想改計劃，例如改次序或加里程碑',
    other: '其他不屬以上類別的內容'
  };
  const label = form => names.ui[form.nameKey] || form.formType;
  const shown = FORM_TYPES.filter(form => form.pick && (form.returns !== null || ['ask', 'plan'].includes(form.formType)));
  const forms = shown.map(form => `- \`${form.formType}\`：${descriptions[form.formType] || label(form)}。`).join('\r\n');
  const itemForms = FORM_TYPES.filter(form => Array.isArray(form.returns));
  const kinds = [...new Set(itemForms.flatMap(form => form.returns))];
  const codeList = values => values.map(value => `\`${value}\``).join('、');
  const number = new Intl.NumberFormat('zh-Hant-u-nu-hanidec').format(kinds.length);
  const count = kinds.length === 10 ? '十' : kinds.length > 10 && kinds.length < 20 ? '十' + new Intl.NumberFormat('zh-Hant-u-nu-hanidec').format(kinds.length - 10) : number;
  const lines = [`可用${count}類：${codeList(kinds)}。`];
  for (const form of itemForms) {
    const all = kinds.length === form.returns.length && kinds.every(kind => form.returns.includes(kind));
    lines.push(`${label(form)}${all ? '可用全部' : '只用 ' + (form.returns.length ? codeList(form.returns) : '沒有類別')}。`);
  }
  const routes = FORM_TYPES.filter(form => ['ask', 'plan'].includes(form.formType) && form.returns === null).map(form => form.formType);
  if (routes.length) lines.push(`${codeList(routes)} 按各自路線輸出，不當作此項目清單。`);
  return template.replace('{{formTypes}}', forms).replace('{{itemKinds}}', lines.join(''));
}
