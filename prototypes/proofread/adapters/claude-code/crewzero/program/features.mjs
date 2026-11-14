// 0.44.0 資訊模型第一期（「已代你收起」）：創辦人選 A，發佈版預設打開（2026-11-13）。
// 沒有設定時打開；環境值 SOS_FACT_MERGE=0 才關閉。B 退路：把 FACT_MERGE_DEFAULT 改回 false。
export const FACT_MERGE_DEFAULT = true;
export const JIA_IN_RELEASE = false;

export function factMergeOn() {
  return process.env.SOS_FACT_MERGE === '1' ? true : process.env.SOS_FACT_MERGE === '0' ? false : FACT_MERGE_DEFAULT;
}

// 過期跟進轉換可在跨線接線完成前關閉。
export const FOLLOWUP_CONVERT_DEFAULT = true;
export function followUpConvertOn() {
  return process.env.SOS_FOLLOWUP_CONVERT === '1' ? true : process.env.SOS_FOLLOWUP_CONVERT === '0' ? false : FOLLOWUP_CONVERT_DEFAULT;
}

// 0.45.0 確認單（changeList）：發佈版預設打開（主線 2026-11-14 決定）；環境值 SOS_SHEETS=0 才關閉。
export const SHEETS_DEFAULT = true;

export function sheetsOn() {
  return process.env.SOS_SHEETS === '1' ? true : process.env.SOS_SHEETS === '0' ? false : SHEETS_DEFAULT;
}
