// 創辦人操作的登記查詢及現有處理位置。
// 這裡只提供資料，實際核對與套用仍由既有程式負責。
// 新版本的操作可查詢，處理位置只列已有入口的版本。
import { createRequire } from 'node:module';
const { FOUNDER_OPS } = createRequire(import.meta.url)('./schema.js');

export const opSpec = name => FOUNDER_OPS.find(op => op.name === name) || null;
export const isRegisteredOp = name => ['0.43', '0.44', '0.45', '0.50'].includes(opSpec(name)?.stage);
export const countsAsFounderInput = name => !!opSpec(name) && opSpec(name).kind !== null;

const homes = {};
function assign(names, check, apply) {
  for (const name of names.split(' ')) homes[name] = { check, apply };
}
assign('setGoal setOneLiner setInfo reschedule cancelNext setNext prepareFor snooze unsnooze setTarget setTaskDue peopleSync oppScan', 'server.mjs#founderOp', 'dash-lib.mjs#applyFounderOps');
assign('setRhythm', 'server.mjs#rhythmSetup', 'dash-lib.mjs#applyFounderOps');
assign('setPace pauseZero resumeZero', 'ledger-ops.mjs#checkRolesOp', 'pace-lib.mjs#applyPaceOps');
assign('rolePause', 'ledger-ops.mjs#checkRolesOp', 'roles-ops.mjs#pauseCard');
assign('roleResume', 'ledger-ops.mjs#checkRolesOp', 'roles-ops.mjs#resumeCard');
assign('rolesSync', 'ledger-ops.mjs#checkRolesOp', 'run.mjs#applyShellOps');
assign('actorAdd', 'server.mjs#receiveMoney', 'people-ops.mjs#applyActorOp');
assign('actorRename actorKind actorMerge actorStatus actorAliasRemove actorTeam taskOwner', 'people-ops.mjs#applyActorOp', 'people-ops.mjs#applyActorOp');
assign('termAdd termRename termRemove', 'terms-ops.mjs#applyTermOp', 'terms-ops.mjs#applyTermOp');
assign('moneyAdd moneyImport moneyUndoImport moneyVoid moneyUnvoid moneyEvidence moneyLink moneyBalance', 'server.mjs#receiveMoney', 'run.mjs#mergeMoneyOps');
assign('setGoalNumber', 'server.mjs#receiveMoney', 'dash-lib.mjs#applyFounderOps');
assign('extEnable', 'server.mjs#receiveExt', 'server.mjs#receiveExt');
assign('canvasEdit canvasSugAnswer', 'server.mjs#canvasAction', 'run.mjs#mergeCanvasOps');
assign('setSourceUrl', 'server.mjs#fixSourceUrl', 'server.mjs#fixSourceUrl');
assign('questionClose questionReopen', 'server.mjs#founderOp', 'server.mjs#founderOp');
assign('prospectStart suppCancel', 'server.mjs#founderOp', 'run.mjs#applyShellOps');
assign('routeOrder', 'server.mjs#founderOp', 'dash-lib.mjs#applyFounderOps');   // 乙2 單元 5
export const HANDLER_HOME = homes;
