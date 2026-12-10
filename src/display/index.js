// 展柜摆放验收子系统统一出口。
export * from './units.js';
export * from './cabinet.js';
export * from './contact.js';
export * from './verdict.js';
export * from './cache.js';
export * from './samples.js';
export * from './board.js';
export * from './report.js';

import { buildDemoCabinet, buildBaseCases } from './samples.js';
import { AcceptanceBoard } from './board.js';

// 一键跑通 36 件实摆底样：建柜 -> 冷态原生接触判定 -> 逐件签核 -> 核准表数据。
export function runBaseAcceptance({ reviewer = '布展员', sign = true } = {}) {
  const cabinet = buildDemoCabinet();
  const cases = buildBaseCases();
  const board = new AcceptanceBoard({ cabinet, cases, reviewer });
  const signResult = sign ? board.signAll() : { issued: [], rejected: [] };
  return {
    cabinet,
    cases,
    board,
    rows: board.formRows(),
    signatures: board.signatures,
    signResult,
  };
}
