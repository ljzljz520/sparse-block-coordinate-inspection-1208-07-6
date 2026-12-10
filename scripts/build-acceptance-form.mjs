#!/usr/bin/env node
// 生成展柜摆放验收交付物：
//   report/展柜摆放核准表.md / .csv / .json
//   data/cabinet-base-samples.json        （36 件实摆底样原始数据）
//   report/acceptance-seal-archive.json   （12 张支撑签的三视/验重/封存 + 挪柜一公里前后复核）
// 用法：node scripts/build-acceptance-form.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { runBaseAcceptance } from '../src/acceptance.js';
import { toMarkdown, toCSV, toFormJSON } from '../src/display/report.js';
import { duplicateIdentityDrill, originShiftCrossCheck } from '../src/acceptance.js';
import { packTransferDrill } from '../src/display/board.js';
import { buildDemoCabinet, buildBaseCases, scenarioCounts } from '../src/display/samples.js';
import { KM } from '../src/display/units.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const REPORT_DIR = join(ROOT, 'report');
const DATA_DIR = join(ROOT, 'data');
mkdirSync(REPORT_DIR, { recursive: true });
mkdirSync(DATA_DIR, { recursive: true });

const generatedAt = new Date().toISOString();
const run = runBaseAcceptance({ reviewer: '布展员·验收台', sign: true });
const { cabinet, cases, board, rows } = run;

// 硬一致性自检：交付前先确认口径无误，避免把错误表格落盘。
const counts = scenarioCounts(cases);
if (cases.length !== 36 || counts.three_point !== 12 || counts.two_point !== 12 || counts.suspended !== 12) {
  throw new Error(`底样数量不符：${JSON.stringify(counts)}`);
}
if (board.signatures.size !== 12) throw new Error(`应签发 12 张支撑签，实际 ${board.signatures.size}`);
for (const row of rows) {
  const c = cases.find((x) => x.caseId === row.caseId);
  if (JSON.stringify(row.contactSupportIds.slice().sort()) !== JSON.stringify(c.expectation.contactSupportIds.slice().sort())) {
    throw new Error(`${row.caseId} 接触托位与 oracle 不符`);
  }
  if (row.verdict !== c.expectation.verdict) throw new Error(`${row.caseId} 判定与 oracle 不符`);
}

const meta = {
  generatedAt,
  cabinetId: cabinet.id,
  cabinetName: cabinet.name,
  origin: cabinet.origin.slice(),
  contactEngine: 'cold-native-contact + uniform-spatial-grid; exhaustive-per-support baseline cross-checked',
  contactToleranceMm: 3,
};

writeFileSync(join(REPORT_DIR, '展柜摆放核准表.md'), toMarkdown(rows, { ...meta, cabinetName: cabinet.name }), 'utf8');
writeFileSync(join(REPORT_DIR, '展柜摆放核准表.csv'), toCSV(rows), 'utf8');
writeFileSync(join(REPORT_DIR, '展柜摆放核准表.json'), toFormJSON(rows, meta), 'utf8');

// 36 件实摆底样（可被 UI / 校验脚本 / 后续复测直接装载）。
writeFileSync(join(DATA_DIR, 'cabinet-base-samples.json'), JSON.stringify({
  title: '展柜摆放验收·实摆底样 36 件',
  generatedAt,
  cabinet: { id: cabinet.id, name: cabinet.name, origin: cabinet.origin.slice(), size: cabinet.size },
  counts,
  cases,
}, null, 2), 'utf8');

// 封存档案：签件全量（含三视定位、载荷分配、实摆验重、SEAL 印）。
const signatures = [...board.signatures.values()].map((s) => ({
  signatureId: s.signatureId,
  sigNo: s.sigNo,
  kind: s.kind,
  cabinetId: s.cabinetId,
  shelfId: s.shelfId,
  caseId: s.caseId,
  artifactId: s.artifactId,
  modelId: s.modelId,
  name: s.name,
  verdict: s.verdict,
  contactSupportIds: s.contactSupportIds,
  contacts: s.contacts,
  loadDistribution: s.loadDistribution,
  weightCheck: s.weightCheck,
  threeViews: s.threeViews,
  seal: s.seal,
  computedBy: s.computedBy,
  reviewer: s.reviewer,
  status: s.status,
}));

// 移动前后核对：同一看板横向挪一公里后冷态重算。
const moveReport = board.moveCabinet([KM, 0, 0], { label: '封存核对：展柜原点横向移动一公里' });

// 三项专项演练随档案留痕。
const duplicateDrill = duplicateIdentityDrill({ shift: [KM, 0, 0] });
const originCheck = originShiftCrossCheck([KM, 0, 0]);

const drillCabinet = buildDemoCabinet();
const drillCases = buildBaseCases();
const packDrill = packTransferDrill({ cabinet: drillCabinet, cases: drillCases, shift: [KM, 0, 0] });
const packSummary = {
  shift: packDrill.shift,
  originAfter: packDrill.originAfter,
  coldCacheReads: packDrill.coldCacheReads,
  issuedCount: packDrill.issuedCount,
  rejectedCount: packDrill.rejectedCount,
  bracketContactIds: packDrill.bracketContactIds,
  bracketExcludesFloat: packDrill.bracketExcludesFloat,
  trapSuspendedContacts: packDrill.trapSuspendedContacts,
  reverifyAllStable: packDrill.reverifyAllStable,
  projectionTrapCaseCount: new Set(packDrill.projectionTrapHits.map((h) => h.caseId)).size,
  // 只留陷阱命中的托位编号与距离，不带缓存对象
  trapHighlights: packDrill.projectionTrapHits
    .filter((h) => ['BASE-2P-03', 'BASE-SP-09', 'BASE-SP-10'].includes(h.caseId) && h.footId === 'F1')
    .map((h) => ({ caseId: h.caseId, footId: h.footId, xy: h.xy, hits: h.hits.map((x) => ({ supportId: x.supportId, distance: +x.distance.toFixed(3), capturedZ: x.capturedZ, supportKind: x.supportKind })) })),
};

const archive = {
  title: '展柜摆放验收·封存三视定位与实摆验重档案',
  generatedAt,
  meta,
  sealScheme: 'canonical-JSON payload -> cyrb53-64 -> SEAL-<16hex>；Node 与浏览器同构',
  signatures,
  moveBeforeAfter: {
    shift: [KM, 0, 0],
    originAfter: moveReport.origin,
    allStable: moveReport.allStable,
    items: moveReport.items.map((i) => ({
      caseId: i.caseId, artifactId: i.artifactId, signatureId: i.signatureId,
      artifactIdentityUnchanged: i.artifactIdentityUnchanged,
      signatureIdentityUnchanged: i.signatureIdentityUnchanged,
      verdictSame: i.verdictSame, contactIdsSame: i.contactIdsSame,
      contactsSame: i.contactsSame, gapMaxDiff: i.gapMaxDiff, sealSame: i.sealSame,
      sealBefore: i.sealBefore, sealAfter: i.sealAfter,
    })),
  },
  drills: {
    duplicateIdentity: {
      shift: duplicateDrill.shift,
      separationMm: duplicateDrill.separationMm,
      distinctSignatureIds: duplicateDrill.distinctSignatureIds,
      distinctArtifactIds: duplicateDrill.distinctArtifactIds,
      moveAllStable: duplicateDrill.moveAllStable,
      signatures: duplicateDrill.signatures,
      moveItems: duplicateDrill.moveItems,
    },
    originShiftCrossCheck: {
      shift: originCheck.shift,
      allMatch: originCheck.allMatch,
      results: originCheck.results.map((r) => ({ caseId: r.caseId, ok: r.ok, maxGapDiff: r.maxGapDiff })),
    },
    packTransferColdSign: packSummary,
  },
};
writeFileSync(join(REPORT_DIR, 'acceptance-seal-archive.json'), JSON.stringify(archive, null, 2), 'utf8');

console.log('[form] 36 件底样：', JSON.stringify(counts));
console.log('[form] 核准签发支撑签：', board.signatures.size, ' 不予核准：', rows.filter((r) => r.decision === 'rejected').length);
console.log('[form] 挪柜 1km 复核 allStable =', moveReport.allStable);
console.log('[form] 同款远隔 drill：sep =', duplicateDrill.separationMm, 'mm distinctSigs =', duplicateDrill.distinctSignatureIds);
console.log('[form] 原点 1km 穷查对照 allMatch =', originCheck.allMatch);
console.log('[form] 装箱冷签 coldCacheReads =', packDrill.coldCacheReads, ' bracketExcludesFloat =', packDrill.bracketExcludesFloat);
console.log('[form] 写出：');
for (const f of ['report/展柜摆放核准表.md', 'report/展柜摆放核准表.csv', 'report/展柜摆放核准表.json', 'data/cabinet-base-samples.json', 'report/acceptance-seal-archive.json']) {
  console.log('  -', f);
}
