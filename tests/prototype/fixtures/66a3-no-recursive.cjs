// 本工作票禁止遞迴刪除；保留測試中建立的暫存資料夾。
const fs = require('node:fs');
const rmSync = fs.rmSync;
fs.rmSync = function (target, options) {
  if (options && options.recursive) throw new Error('工作票禁止遞迴刪除');
  return rmSync.apply(this, arguments);
};
