// 展柜摆放验收顶层入口：与 src/scene.js 同为会话级入口。
// 完整能力见 ./display/index.js；本文件提供任务口径的一键验收与对照演练。
export * from './display/index.js';

import { runBaseAcceptance } from './display/index.js';
import { buildDemoCabinet, buildBaseCases, buildDuplicatePairCases } from './display/samples.js';
import { AcceptanceBoard } from './display/board.js';
import { crossCheckOriginShift } from './display/contact.js';
import { KM } from './display/units.js';

// 36 件实摆底样的完整核准结果（含逐件接触托位、判定、支撑签）。
export function acceptanceReport(options = {}) {
  return runBaseAcceptance(options);
}

// 同款藏品远隔空柜 + 横向挪柜的身份不变量演练：
// 两件同款 MV-01 分置一层板两端（相隔约 5.4m），各自签发独立支撑签；
// 展柜横向移动一公里后，藏品身份、签号、接触编号与间隙、封存签印全部不变。
export function duplicateIdentityDrill({ shift = [KM, 0, 0] } = {}) {
  const cabinet = buildDemoCabinet();
  const pair = buildDuplicatePairCases(buildBaseCases());
  const board = new AcceptanceBoard({ cabinet, cases: pair, reviewer: '身份不变量验收' });
  const before = board.signAll();
  const beforeSigs = before.issued.map((s) => ({
    signatureId: s.signatureId, sigNo: s.sigNo, artifactId: s.artifactId,
    contactSupportIds: s.contactSupportIds, seal: s.seal,
  }));
  const move = board.moveCabinet(shift, { label: '展柜横向挪动一公里' });
  return {
    shift,
    separationMm: Math.abs(pair[0].placement.feet[0].p[0] - pair[1].placement.feet[0].p[0]),
    signatures: beforeSigs,
    distinctSignatureIds: new Set(beforeSigs.map((s) => s.signatureId)).size === 2,
    distinctArtifactIds: new Set(pair.map((c) => c.artifact.artifactId)).size === 2,
    moveAllStable: move.allStable,
    moveItems: move.items.map((i) => ({
      caseId: i.caseId, artifactId: i.artifactId, signatureId: i.signatureId,
      artifactIdentityUnchanged: i.artifactIdentityUnchanged,
      signatureIdentityUnchanged: i.signatureIdentityUnchanged,
      verdictSame: i.verdictSame, contactIdsSame: i.contactIdsSame,
      contactsSame: i.contactsSame, gapMaxDiff: i.gapMaxDiff, sealSame: i.sealSame,
    })),
  };
}

// 原点远移一公里对照：对全部 36 件底样，本地原生查询 vs 世界坐标逐托点穷查，
// 核对接触编号与间隙值。返回逐件结果与总判定。
export function originShiftCrossCheck(shift = [KM, 0, 0]) {
  const cabinet = buildDemoCabinet();
  const cases = buildBaseCases();
  const results = [];
  let allMatch = true;
  for (const c of cases) {
    const r = crossCheckOriginShift(cabinet, c.placement, shift);
    if (!r.match) allMatch = false;
    results.push({
      caseId: c.caseId, ok: r.match,
      nativeIds: r.native.map((x) => x.supportId),
      worldIds: r.worldBaseline.map((x) => x.supportId),
      maxGapDiff: maxGapDiff(r.native, r.worldBaseline),
      diffs: [...r.nativeVsWorldDiffs, ...r.beforeVsWorldDiffs],
      origin: r.origin,
    });
  }
  return { shift, allMatch, results };
}

function maxGapDiff(a, b) {
  const m = new Map(b.map((x) => [`${x.footId}->${x.supportId}`, x.gap]));
  let d = 0;
  for (const x of a) {
    const g = m.get(`${x.footId}->${x.supportId}`);
    if (g != null) d = Math.max(d, Math.abs(x.gap - g));
  }
  return d;
}
