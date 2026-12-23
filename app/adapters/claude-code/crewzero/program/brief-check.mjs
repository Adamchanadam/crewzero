const UNVERIFIED = ['guess', 'said', 'did'];   // 證據級別 guess 假設／said 口頭表示／did 實際行動／paid 付出成本／stuck 形成依賴（names.js EV_KEYS）；付出成本以上當已驗證；沒有級別當 guess
export const isUnverified = grade => UNVERIFIED.includes(grade || 'guess');
