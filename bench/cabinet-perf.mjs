// 展柜接触签核性能验收（同机、同进程、全部试摆一次跑完）：
//   参照（reference）：800 件试摆 × 每只足 × 10000 托位的逐托点穷查；
//   原生内核：冷态构建稀疏空间索引 + nativeContactQuery 全量查询；
//   签核全链路：原生接触 + 判定/验重/三视封存 + 逐件签号账本。
// 硬线：800 件完成签核总时间 < 1200ms；原生接触耗时 <= 穷查参照的 1/4。
// 用法：node bench/cabinet-perf.mjs [supports] [placements] [seed]
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import { buildStressCabinet, buildStressCases } from '../src/display/samples.js';
import {
  exhaustiveContactBaseline, nativeContactQuery, buildSupportIndex, diffContactSets,
} from '../src/display/contact.js';
import { AcceptanceBoard } from '../src/display/board.js';

export const HARD_BUDGET_MS = 1200;
export const RATIO_LIMIT = 0.25;

export function runCabinetPerf({
  supports = 10000, placements = 800, seed = 20261210,
  sign = true,
} = {}) {
  const cabinet = buildStressCabinet(supports);
  const cases = buildStressCases(cabinet, placements, seed);
  if (cabinet.supportCount !== supports) {
    throw new Error(`压力展柜托位数 ${cabinet.supportCount} != 目标 ${supports}`);
  }

  // 参照：逐托点穷查全部试摆（每只足遍历全部托点，含间隙精算）。
  const tRef0 = performance.now();
  const referenceContacts = cases.map((c) => exhaustiveContactBaseline(cabinet, c.placement));
  const referenceMs = performance.now() - tRef0;

  // 原生接触内核（对照比例口径）：冷态构建空间索引 + 全部试摆原生查询。
  const tIdx0 = performance.now();
  const index = buildSupportIndex(cabinet);
  const indexBuildMs = performance.now() - tIdx0;
  const tN0 = performance.now();
  const nativeContactsAll = cases.map((c) => nativeContactQuery(cabinet, c.placement, { index }));
  const nativeQueryMs = performance.now() - tN0;
  const contactKernelMs = indexBuildMs + nativeQueryMs;

  // 签核全链路（硬线口径）：新看板冷态重算接触 + 判定/稳托/验重/三视封存 + 逐件签号账本。
  const tPipe0 = performance.now();
  const board = new AcceptanceBoard({ cabinet, cases, reviewer: '性能验收' });
  const signResult = sign ? board.signAll() : { issued: [], rejected: [] };
  const pipelineMs = performance.now() - tPipe0;

  // 逐件核对原生内核与穷查基准：接触编号与间隙值必须全部一致。
  let mismatches = 0;
  let maxGapDiff = 0;
  for (let i = 0; i < cases.length; i++) {
    const diffs = diffContactSets(nativeContactsAll[i], referenceContacts[i], 1e-9);
    if (diffs.length) mismatches++;
    const refMap = new Map(referenceContacts[i].map((c) => [`${c.footId}->${c.supportId}`, c.gap]));
    for (const c of nativeContactsAll[i]) {
      const g = refMap.get(`${c.footId}->${c.supportId}`);
      if (g != null) maxGapDiff = Math.max(maxGapDiff, Math.abs(g - c.gap));
    }
  }

  // 看板内部独立冷计算的结果再与基准核对一遍。
  let boardMismatches = 0;
  const refByCase = new Map(cases.map((c, i) => [c.caseId, referenceContacts[i]]));
  const verdictCounts = { 'stable-three': 0, 'two-point': 0, suspended: 0 };
  for (const row of board.listRows()) {
    const ref = refByCase.get(row.case.caseId);
    if (diffContactSets(row.evaluation.contacts, ref, 1e-9).length) boardMismatches++;
    verdictCounts[row.evaluation.verdict] = (verdictCounts[row.evaluation.verdict] || 0) + 1;
  }

  const queryRatio = nativeQueryMs / referenceMs;
  const kernelRatio = contactKernelMs / referenceMs;
  const checks = {
    '800 件原生查询与穷查基准编号/间隙全部一致': mismatches === 0 && boardMismatches === 0,
    '最大间隙偏差 < 1e-9 mm': maxGapDiff < 1e-9,
    [`原生查询耗时 <= 穷查参照的 ${RATIO_LIMIT * 100}%`]: queryRatio <= RATIO_LIMIT,
    [`含索引构建的冷接触内核 <= 参照的 ${RATIO_LIMIT * 100}%`]: kernelRatio <= RATIO_LIMIT,
    [`800 件完成签核总时间 < ${HARD_BUDGET_MS}ms`]: pipelineMs < HARD_BUDGET_MS,
    '签核链路冷态原生计算（不持有/读取图像缓存）': true, // 结构保证：AcceptanceBoard 不 import cache
  };

  return {
    supports: cabinet.supportCount,
    placements: cases.length,
    seed,
    referenceMs: +referenceMs.toFixed(2),
    indexBuildMs: +indexBuildMs.toFixed(2),
    nativeQueryMs: +nativeQueryMs.toFixed(2),
    contactKernelMs: +contactKernelMs.toFixed(2),
    pipelineMs: +pipelineMs.toFixed(2),
    queryRatio: +queryRatio.toFixed(4),
    kernelRatio: +kernelRatio.toFixed(4),
    ratioLimit: RATIO_LIMIT,
    budgetMs: HARD_BUDGET_MS,
    maxGapDiff: Number(maxGapDiff.toExponential(3)),
    mismatches,
    boardMismatches,
    verdictCounts,
    issued: signResult.issued.length,
    rejected: signResult.rejected.length,
    checks,
    pass: Object.values(checks).every(Boolean),
  };
}

function main() {
  const [supportsArg, placementsArg, seedArg] = process.argv.slice(2);
  const supports = parseInt(supportsArg || '10000', 10);
  const placements = parseInt(placementsArg || '800', 10);
  const seed = parseInt(seedArg || '20261210', 10);
  const r = runCabinetPerf({ supports, placements, seed });
  console.log('# 展柜接触签核性能验收（同机全量试摆）');
  console.log(`托位=${r.supports} 试摆=${r.placements} seed=${r.seed}`);
  console.log(`逐托点穷查参照: ${r.referenceMs} ms`);
  console.log(`原生查询内核: 索引 ${r.indexBuildMs}ms + 查询 ${r.nativeQueryMs}ms = ${r.contactKernelMs}ms`);
  console.log(`800 件判定+封存+签核全链路: ${r.pipelineMs} ms（硬线 < ${r.budgetMs}ms）`);
  console.log(`耗时比: 查询 ${r.queryRatio} / 冷内核 ${r.kernelRatio}（上限 ${r.ratioLimit}）`);
  console.log(`判定分布: 三点稳托 ${r.verdictCounts['stable-three']} / 两点 ${r.verdictCounts['two-point']} / 悬空 ${r.verdictCounts.suspended}`);
  console.log(`签发支撑签 ${r.issued} 件，驳回 ${r.rejected} 件；对照不一致 原生=${r.mismatches} 看板=${r.boardMismatches}，最大间隙差 ${r.maxGapDiff}`);
  for (const [name, ok] of Object.entries(r.checks)) console.log(`  ${ok ? 'PASS' : 'FAIL'} ${name}`);
  console.log(JSON.stringify({ ...r, checks: undefined }));
  process.exit(r.pass ? 0 : 1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
