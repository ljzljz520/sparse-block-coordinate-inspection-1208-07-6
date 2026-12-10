#!/usr/bin/env node
// 展柜摆放验收独立核验器（不依赖 node:test，可在 CI / 交付现场直接跑）：
//   node scripts/acceptance-check.mjs
// 覆盖：36 底样数量与 oracle、原生×穷查对照、逐件签核、同款远隔独立签、
//       原点一公里对照、悬空托点/图像缓存红线、封存挪柜复核、性能硬线。
// 全部通过退出码 0，否则 1。
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { runBaseAcceptance, duplicateIdentityDrill, originShiftCrossCheck } from '../src/acceptance.js';
import { buildDemoCabinet, buildBaseCases, scenarioCounts, BRACKET_FLOAT_ID, BRACKET_REAL_ID } from '../src/display/samples.js';
import { crossCheckContacts, projectionOnly2D, nativeContactQuery } from '../src/display/contact.js';
import { packTransferDrill } from '../src/display/board.js';
import { runCabinetPerf, HARD_BUDGET_MS, RATIO_LIMIT } from '../bench/cabinet-perf.mjs';
import { KM } from '../src/display/units.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const results = [];
function check(name, fn) {
  try {
    const detail = fn();
    results.push({ name, ok: true, detail: detail ?? '' });
    console.log(`  PASS  ${name}${detail ? `  — ${detail}` : ''}`);
  } catch (err) {
    results.push({ name, ok: false, error: err && err.stack ? err.stack : String(err) });
    console.log(`  FAIL  ${name}\n        ${String(err && err.message ? err.message : err)}`);
  }
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }

console.log('=== 展柜摆放验收 · 独立核验 ===');

check('36 件实摆底样：三种情况各 12', () => {
  const cases = buildBaseCases();
  const c = scenarioCounts(cases);
  assert(cases.length === 36, `总数 ${cases.length}`);
  assert(c.three_point === 12 && c.two_point === 12 && c.suspended === 12, JSON.stringify(c));
  return JSON.stringify(c);
});

const run = runBaseAcceptance({ reviewer: 'acceptance-check', sign: true });
const { board } = run;

check('36 件判定/接触托位与构造 oracle 逐件一致', () => {
  let bad = 0;
  for (const row of board.listRows()) {
    const c = row.case;
    const ev = row.evaluation;
    if (ev.verdict !== c.expectation.verdict) { bad++; console.log('        verdict', c.caseId, ev.verdict, '!=', c.expectation.verdict); }
    const a = ev.contactSupportIds.slice().sort();
    const b = c.expectation.contactSupportIds.slice().sort();
    if (JSON.stringify(a) !== JSON.stringify(b)) { bad++; console.log('        ids', c.caseId, a, '!=', b); }
    if (c.expectation.reasonCode && c.expectation.reasonCode !== 'stable-triangle' &&
        c.expectation.reasonCode !== 'two-contacts') {
      const rc = ev.diagnosis && ev.diagnosis.reasonCode;
      if (rc !== c.expectation.reasonCode) { bad++; console.log('        reason', c.caseId, rc, '!=', c.expectation.reasonCode); }
    }
  }
  assert(bad === 0, `${bad} 件与 oracle 不符`);
  return '36/36';
});

check('原生空间索引查询与逐托点穷查基准：编号+间隙全一致', () => {
  const cabinet = buildDemoCabinet();
  let worst = 0;
  for (const c of buildBaseCases()) {
    const r = crossCheckContacts(cabinet, c.placement);
    assert(r.match, `${c.caseId} 对照差异 ${JSON.stringify(r.diffs)}`);
    for (let i = 0; i < r.native.length; i++) {
      assert(r.native[i].supportId === r.baseline[i].supportId, `${c.caseId} 编号`);
      worst = Math.max(worst, Math.abs(r.native[i].gap - r.baseline[i].gap));
    }
  }
  return `maxGapDiff=${worst.toExponential(2)}`;
});

check('12 件三点稳托逐件签发独立支撑签（含三视/验重/封存）', () => {
  assert(board.signatures.size === 12, `签数 ${board.signatures.size}`);
  const ids = new Set();
  for (const sig of board.signatures.values()) {
    assert(sig.signatureId === `SIG-${sig.artifactId}`, `签 ID 派生错误 ${sig.signatureId}`);
    ids.add(sig.sigNo);
    assert(/^SEAL-[0-9a-f]{16}$/.test(sig.seal), `封存印格式 ${sig.seal}`);
    assert(sig.threeViews.top.plane === 'XY' && sig.threeViews.front.plane === 'XZ' && sig.threeViews.side.plane === 'YZ');
    assert(sig.weightCheck.ok, `${sig.caseId} 验重超差`);
    const sum = sig.loadDistribution.reduce((a, l) => a + l.reactionKg, 0);
    assert(Math.abs(sum - sig.weightCheck.declaredKg) < 0.05, `${sig.caseId} 反力和 ${sum}`);
  }
  assert(ids.size === 12, '签号重复');
  return '12 张';
});

check('同款 MV-01 远隔 5.4m：两件独立支撑签，挪柜一公里身份/签印不变', () => {
  const d = duplicateIdentityDrill();
  assert(d.separationMm === 5400, `间距 ${d.separationMm}`);
  assert(d.distinctSignatureIds && d.distinctArtifactIds, '独立身份失败');
  assert(d.moveAllStable, '移动后复核不稳定');
  for (const i of d.moveItems) {
    assert(i.artifactIdentityUnchanged && i.signatureIdentityUnchanged, `${i.caseId} 身份变化`);
    assert(i.sealSame && i.contactIdsSame && i.contactsSame && i.gapMaxDiff === 0, `${i.caseId} 签件变化`);
  }
  return `sep=${d.separationMm}mm sigs=${d.signatures.map((s) => s.sigNo).join(',')}`;
});

check('展柜原点远移 1km：36 件本地原生 vs 世界坐标穷查全匹配', () => {
  const r = originShiftCrossCheck([KM, 0, 0]);
  assert(r.allMatch, r.results.filter((x) => !x.ok).map((x) => x.caseId).join(','));
  const worst = Math.max(...r.results.map((x) => x.maxGapDiff));
  return `36/36 match, maxGapDiff=${worst}`;
});

check('同投影悬空活动托点陷阱：2D 捷径误中双点，原生 3D 只认真承重点', () => {
  const cabinet = buildDemoCabinet();
  const cases = buildBaseCases();
  const p23 = cases.find((c) => c.caseId === 'BASE-2P-03').placement;
  const p09 = cases.find((c) => c.caseId === 'BASE-SP-09').placement;
  const proj = projectionOnly2D(cabinet, p23).filter((c) => c.footId === 'F1').map((c) => c.supportId).sort();
  assert(JSON.stringify(proj) === JSON.stringify([BRACKET_FLOAT_ID, BRACKET_REAL_ID].sort()), `2D 陷阱对照 ${proj}`);
  const native = nativeContactQuery(cabinet, p23).filter((c) => c.footId === 'F1').map((c) => c.supportId);
  assert(JSON.stringify(native) === JSON.stringify([BRACKET_REAL_ID]), `原生 F1 ${native}`);
  assert(nativeContactQuery(cabinet, p09).length === 0, 'SP-09 应零接触');
  const real = cabinet.support(BRACKET_REAL_ID);
  const flt = cabinet.support(BRACKET_FLOAT_ID);
  assert(Math.abs(real.pos[2] - flt.pos[2]) === 60, '高差应为 60mm');
  return 'decoy z+60mm / same XY';
});

check('装箱载荷转移演练：冷态重签零图像缓存读取，悬空托点不签发', () => {
  const drill = packTransferDrill({ cabinet: buildDemoCabinet(), cases: buildBaseCases(), shift: [KM, 0, 0] });
  assert(drill.coldCacheReads === 0, `冷签缓存读取 ${drill.coldCacheReads}`);
  assert(drill.bracketExcludesFloat === true, '托架接触含悬空点');
  assert(JSON.stringify(drill.bracketContactIds) === JSON.stringify([BRACKET_REAL_ID, 'S-L2-26-3']), JSON.stringify(drill.bracketContactIds));
  assert(Array.isArray(drill.trapSuspendedContacts) && drill.trapSuspendedContacts.length === 0);
  assert(drill.issuedCount === 12 && drill.rejectedCount === 24);
  assert(drill.reverifyAllStable === true);
  return `coldCacheReads=0 issued=${drill.issuedCount}`;
});

check(`性能硬线：10000 托位 / 800 试摆全签 < ${HARD_BUDGET_MS}ms 且原生/穷查比例 <= ${RATIO_LIMIT}`, () => {
  const r = runCabinetPerf();
  assert(r.mismatches === 0 && r.boardMismatches === 0, `对照不一致 ${r.mismatches}/${r.boardMismatches}`);
  assert(r.pipelineMs < HARD_BUDGET_MS, `全链路 ${r.pipelineMs}ms`);
  assert(r.kernelRatio <= RATIO_LIMIT, `内核比例 ${r.kernelRatio}`);
  assert(r.queryRatio <= RATIO_LIMIT, `查询比例 ${r.queryRatio}`);
  assert(r.pass, JSON.stringify(r.checks));
  return `pipeline=${r.pipelineMs.toFixed(1)}ms kernelRatio=${r.kernelRatio.toFixed(4)} queryRatio=${r.queryRatio.toFixed(4)} ref=${r.referenceMs.toFixed(1)}ms`;
});

// 若已生成交付物，顺带核验落盘文件与档案一致性。
const formJson = join(ROOT, 'report', '展柜摆放核准表.json');
if (existsSync(formJson)) {
  check('交付物 report/展柜摆放核准表.json 摘要一致', () => {
    const form = JSON.parse(readFileSync(formJson, 'utf8'));
    assert(form.summary.total === 36 && form.summary.approved === 12 && form.summary.rejected === 24, JSON.stringify(form.summary));
    assert(form.rows.length === 36);
    return '36 rows / 12 approved';
  });
}
const archivePath = join(ROOT, 'report', 'acceptance-seal-archive.json');
if (existsSync(archivePath)) {
  check('封存档案：12 签 + 挪柜前后复核全稳定', () => {
    const arc = JSON.parse(readFileSync(archivePath, 'utf8'));
    assert(arc.signatures.length === 12, `档案签数 ${arc.signatures.length}`);
    assert(arc.moveBeforeAfter.allStable === true, '档案挪柜复核非全稳定');
    assert(arc.drills.packTransferColdSign.coldCacheReads === 0);
    assert(arc.drills.originShiftCrossCheck.allMatch === true);
    return `archive seals=${arc.signatures.length}`;
  });
}

const failed = results.filter((r) => !r.ok);
console.log('');
console.log(`=== 核验结果：${results.length - failed.length}/${results.length} 通过 ===`);
if (failed.length) {
  console.log('失败项：');
  for (const f of failed) console.log(`  - ${f.name}\n    ${f.error || ''}`);
  process.exit(1);
}
console.log('ALL ACCEPTANCE CHECKS PASSED');
