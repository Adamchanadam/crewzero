import fs from 'node:fs';
import path from 'node:path';

// 固定測試世界的訪問日，並移除初始化期間已放出的訪問包及答案。
export function pinInterviewDay(state, dataDir) {
  const packId = state.interviews?.packId || '';
  if (packId) {
    fs.rmSync(path.join(dataDir, 'asks', packId + '.json'), { force: true });
    fs.rmSync(path.join(dataDir, 'ledger', 'answers', packId + '.json'), { force: true });
  }
  const { packId: _packId, packFor: _packFor, ...kept } = state.interviews || {};
  state.interviews = { ...kept, nextOn: '2099-01-01' };
  return packId;
}
