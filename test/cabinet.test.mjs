// 展柜摆放验收：36 件实摆底样、原生接触双实现对照、签核身份不变量、
// 悬空活动托点/图像缓存红线、一公里原点对照、封存三视验重、性能硬线。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import {
  buildDemoCabinet, buildBaseCases, scenarioCounts,
  BRACKET_REAL_ID, BRACKET_FLOAT_ID, BRACKET_XY,
} from '../src/display/samples.js';
import {
  nativeContactQuery, crossCheckContacts,
  projectionOnly2D,
} from '../src/display/contact.js';
import { AcceptanceBoard, packTransferDrill } from '../src/display/board.js';
import { ProjectionImageCache, lookupSupportPositionsFromImage } from '../src/display/cache.js';
import { toMarkdown, toCSV, toFormJSON } from '../src/display/report.js';
import { runBaseAcceptance, duplicateIdentityDrill, originShiftCrossCheck } from '../src/acceptance.js';
import { runCabinetPerf } from '../bench/cabinet-perf.mjs';
import { KM } from '../src/display/units.js';

const HERE = dirname(fileURLToPath(import.meta.url));

function freshBoard(sign = true) {
  const cabinet = buildDemoCabinet();
  const cases = buildBaseCases();
  const board = new AcceptanceBoard({ cabinet, cases });
  if (sign) board.signAll();
  return { cabinet, cases, board };
}

test('数据配齐：三种情况各 12 个实摆底样，编号/藏品号唯一且几何完整', () => {
  const cases = buildBaseCases();
  assert.equal(cases.length, 36);
  assert.deepEqual(scenarioCounts(cases), { three_point: 12, two_point: 12, suspended: 12 });
  const caseIds = new Set(cases.map((c) => c.caseId));
  const artifactIds = new Set(cases.map((c) => c.artifact.artifactId));
  assert.equal(caseIds.size, 36);
  assert.equal(artifactIds.size, 36);
  for (const c of cases) {
    assert.ok(c.placement.feet.length >= 3, `${c.caseId} 应有 ≥3 只底足`);
    for (const f of c.placement.feet) {
      assert.equal(f.p.length, 3);
      assert.ok(Number.isFinite(f.p[0]) && Number.isFinite(f.p[1]) && Number.isFinite(f.p[2]));
    }
    assert.ok(c.expectation && c.expectation.verdict);
  }
  // 编号段数量
  assert.equal(cases.filter((c) => /^BASE-3P-\d{2}$/.test(c.caseId)).length, 12);
  assert.equal(cases.filter((c) => /^BASE-2P-\d{2}$/.test(c.caseId)).length, 12);
  assert.equal(cases.filter((c) => /^BASE-SP-\d{2}$/.test(c.caseId)).length, 12);
});

test('托架含一支同投影、不同高程的悬空可活动托点', () => {
  const cabinet = buildDemoCabinet();
  const real = cabinet.support(BRACKET_REAL_ID);
  const floating = cabinet.support(BRACKET_FLOAT_ID);
  assert.ok(real && floating);
  assert.equal(real.kind, 'adjustable');
  assert.equal(floating.kind, 'floating');
  assert.equal(floating.movable, true);
  assert.equal(floating.status, 'suspended');
  assert.deepEqual(floating.proj, BRACKET_XY);
  assert.deepEqual(real.pos.slice(0, 2), BRACKET_XY);
  assert.equal(floating.pos[0], real.pos[0]);
  assert.equal(floating.pos[1], real.pos[1]);
  assert.ok(Math.abs(floating.pos[2] - real.pos[2]) >= 50, '悬空托点应与真承重点明显高差');
});

test('36 件全部通过原生查询 × 逐托点穷查对照：接触编号与间隙值一致', () => {
  const cabinet = buildDemoCabinet();
  for (const c of buildBaseCases()) {
    const r = crossCheckContacts(cabinet, c.placement);
    assert.ok(r.match, `${c.caseId} 对照不一致: ${JSON.stringify(r.diffs)}`);
    assert.equal(r.native.length, r.baseline.length);
    for (let i = 0; i < r.native.length; i++) {
      assert.equal(r.native[i].supportId, r.baseline[i].supportId);
      assert.equal(r.native[i].footId, r.baseline[i].footId);
      assert.ok(Math.abs(r.native[i].gap - r.baseline[i].gap) < 1e-9);
    }
  }
});

test('判定结果与构造 oracle 逐件一致：12 稳托核准、12 两点、12 悬空驳回', () => {
  const { cases, board } = freshBoard(false);
  const verdictCount = { 'stable-three': 0, 'two-point': 0, suspended: 0 };
  for (const c of cases) {
    const row = board.findRow(c.caseId);
    const ev = row.evaluation;
    verdictCount[ev.verdict] = (verdictCount[ev.verdict] || 0) + 1;
    assert.equal(ev.verdict, c.expectation.verdict, `${c.caseId} verdict`);
    assert.equal(ev.decision, c.expectation.decision, `${c.caseId} decision`);
    assert.deepEqual(ev.contactSupportIds.sort(), c.expectation.contactSupportIds.sort(), `${c.caseId} 托位`);
    assert.equal(ev.contactCount, c.expectation.contactCount);
    assert.equal(ev.computedBy, 'cold-native-contact');
    if (c.expectation.reasonCode === 'stable-triangle') {
      assert.equal(ev.signable, true);
      assert.ok(ev.geometry.stable, `${c.caseId} 重心应在承托三角形内`);
    } else if (c.expectation.reasonCode === 'two-contacts') {
      assert.equal(ev.signable, false);
      assert.equal(ev.contacts.length, 2);
      // 第三足间隙必须显著大于容差
      const all = cabinetNearestGaps(board.cabinet, c);
      const third = all.find((g) => g.footId === c.placement.feet[2].footId);
      assert.ok(third.gap > 10, `${c.caseId} 第三足应未着托，实际 ${third.gap}`);
    } else {
      assert.equal(ev.signable, false);
      assert.equal(ev.contacts.length, 0);
      assert.equal(ev.diagnosis.reasonCode, c.expectation.reasonCode, `${c.caseId} 归因`);
    }
  }
  assert.deepEqual(verdictCount, { 'stable-three': 12, 'two-point': 12, suspended: 12 });
});

function cabinetNearestGaps(cabinet, c) {
  const out = [];
  for (const f of c.placement.feet) {
    let best = Infinity;
    for (const s of cabinet.allSupports()) {
      const g = Math.hypot(f.p[0] - s.pos[0], f.p[1] - s.pos[1], f.p[2] - s.pos[2]);
      if (g < best) best = g;
    }
    out.push({ footId: f.footId, gap: best });
  }
  return out;
}

test('核准表一件一行列明实际接触托位与判定，Markdown/CSV/JSON 齐备', () => {
  const { board } = freshBoard(true);
  const rows = board.formRows();
  assert.equal(rows.length, 36);
  for (const r of rows) {
    assert.ok(r.caseId && r.artifactId && r.shelfId);
    assert.ok(['三点稳托', '只有两点着托', '隔层悬空'].includes(r.scenarioLabel));
    assert.ok(Array.isArray(r.contacts));
    assert.ok(typeof r.decisionLabel === 'string' && r.decisionLabel.length > 0);
  }
  const md = toMarkdown(rows, { cabinetName: board.cabinet.name, generatedAt: '2026-12-10' });
  for (const c of buildBaseCases()) assert.ok(md.includes(c.caseId), `Markdown 缺 ${c.caseId}`);
  assert.ok(md.includes('实际接触的托位'));
  assert.ok(md.includes('S-BRK-A-LOAD'));
  const csv = toCSV(rows);
  assert.equal(csv.split('\n').length, 37); // 表头 + 36 行
  assert.ok(csv.includes('BASE-3P-01'));
  const json = JSON.parse(toFormJSON(rows));
  assert.equal(json.summary.total, 36);
  assert.equal(json.summary.approved, 12);
  assert.equal(json.summary.rejected, 24);
  assert.equal(json.summary.signatures.length, 12);
});

test('逐件签核：12 件稳托各得独立支撑签，签内固化接触托位/间隙/三视/验重/封存', () => {
  const { board } = freshBoard(true);
  assert.equal(board.signatures.size, 12);
  for (const row of board.listRows().filter((r) => r.evaluation.signable)) {
    const sig = row.signature;
    assert.ok(sig);
    assert.equal(sig.signatureId, `SIG-${row.case.artifact.artifactId}`);
    assert.equal(sig.status, 'issued');
    assert.equal(sig.contacts.length, 3);
    assert.deepEqual(sig.contactSupportIds.sort(), row.case.expectation.contactSupportIds.sort());
    for (const c of sig.contacts) assert.ok(c.gap < 1e-6, '构造命中间隙应为 0');
    // 三视定位封存
    assert.ok(sig.threeViews.top.points.length >= 6);
    assert.equal(sig.threeViews.top.plane, 'XY');
    assert.equal(sig.threeViews.front.plane, 'XZ');
    assert.equal(sig.threeViews.side.plane, 'YZ');
    // 实摆验重：读数等于申报，反力分配之和等于重量
    assert.ok(sig.weightCheck.ok);
    const sum = sig.loadDistribution.reduce((a, l) => a + l.reactionKg, 0);
    assert.ok(Math.abs(sum - row.case.model.weightKg) < 0.05, `反力和 ${sum} vs ${row.case.model.weightKg}`);
    assert.match(sig.seal, /^SEAL-[0-9a-f]{16}$/);
  }
  // 签号互不相同
  const sigNos = [...board.signatures.values()].map((s) => s.sigNo);
  assert.equal(new Set(sigNos).size, 12);
  // 幂等：重复签同一 красивый 件不产生新签
  const again = board.signCase('ART-3P-01');
  assert.equal(again.reused, true);
  assert.equal(board.signatures.size, 12);
});

test('同款藏品隔大片空柜：两件各自独立支撑签，移动后身份与签件不变', () => {
  const d = duplicateIdentityDrill();
  assert.ok(d.separationMm >= 5000, `同款间距应约 5.4m，实际 ${d.separationMm}`);
  assert.equal(d.distinctArtifactIds, true);
  assert.equal(d.distinctSignatureIds, true);
  assert.equal(d.signatures.length, 2);
  assert.notEqual(d.signatures[0].signatureId, d.signatures[1].signatureId);
  assert.notEqual(d.signatures[0].sigNo, d.signatures[1].sigNo);
  // 两件接触的是不同层板/不同托位（左右两端）
  assert.notDeepEqual(d.signatures[0].contactSupportIds, d.signatures[1].contactSupportIds);
  // 横向挪一公里后逐项核对
  assert.equal(d.moveAllStable, true);
  for (const i of d.moveItems) {
    assert.equal(i.artifactIdentityUnchanged, true);
    assert.equal(i.signatureIdentityUnchanged, true);
    assert.equal(i.verdictSame, true);
    assert.equal(i.contactIdsSame, true);
    assert.equal(i.contactsSame, true);
    assert.equal(i.gapMaxDiff, 0);
    assert.equal(i.sealSame, true);
  }
});

test('展柜原点远移一公里：36 件本地原生 vs 世界坐标逐托点穷查，编号与间隙全一致', () => {
  const r = originShiftCrossCheck([KM, 0, 0]);
  assert.equal(r.allMatch, true, r.results.filter((x) => !x.ok).map((x) => x.caseId).join(','));
  assert.ok(r.results.every((x) => x.maxGapDiff < 1e-6));
});

test('横向平移任意增量后，已签核藏品身份/签号/封存不变（36 件全量复核）', () => {
  const { cabinet, board } = freshBoard(true);
  const originBefore = cabinet.origin.slice();
  const report = board.moveCabinet([123456, -789, 0], { label: '横向挪动验收' });
  assert.deepEqual(cabinet.origin, [originBefore[0] + 123456, -789, 0]);
  assert.equal(report.allStable, true);
  for (const i of report.items) {
    assert.equal(i.artifactIdentityUnchanged, true);
    assert.equal(i.sealSame, true, `${i.caseId} seal`);
    assert.equal(i.contactsSame, true, `${i.caseId} contacts`);
    assert.ok(i.gapMaxDiff <= 1e-6);
  }
  // 托位局部坐标未随平移改变
  assert.equal(cabinet.support(BRACKET_REAL_ID).pos[0], BRACKET_XY[0]);
  // 账本仍按原藏品 ID 持有原签
  assert.ok(board.ledger.get('ART-3P-07').signature.signatureId === 'SIG-ART-3P-07');
});

test('同投影悬空活动托点：二维投影捷径误判，原生三维查询与冷签排除它', () => {
  const cabinet = buildDemoCabinet();
  const cases = buildBaseCases();
  const p23 = cases.find((c) => c.caseId === 'BASE-2P-03').placement;
  const p09 = cases.find((c) => c.caseId === 'BASE-SP-09').placement;

  // 错误捷径：2P-03 的 F1 二维投影同时命中真点与悬空点
  const proj23 = projectionOnly2D(cabinet, p23).filter((c) => c.footId === 'F1').map((c) => c.supportId).sort();
  assert.deepEqual(proj23, [BRACKET_FLOAT_ID, BRACKET_REAL_ID].sort());
  // 原生：只认真承重点（gap=0），悬空点高差 60mm 被排除
  const native23 = nativeContactQuery(cabinet, p23);
  const f1Native = native23.filter((c) => c.footId === 'F1').map((c) => c.supportId);
  assert.deepEqual(f1Native, [BRACKET_REAL_ID]);
  const floatHit = native23.some((c) => c.supportId === BRACKET_FLOAT_ID);
  assert.equal(floatHit, false);

  // SP-09：投影捷径同样命中托架双点；原生零接触 -> 悬空判定
  const proj09 = projectionOnly2D(cabinet, p09).filter((c) => c.footId === 'F1').map((c) => c.supportId);
  assert.ok(proj09.includes(BRACKET_FLOAT_ID) && proj09.includes(BRACKET_REAL_ID));
  const native09 = nativeContactQuery(cabinet, p09);
  assert.equal(native09.length, 0);

  // 图像缓存里确实存着同投影陷阱；按缓存查会给出两个托位
  const cache = new ProjectionImageCache();
  cache.captureTopView(cabinet, 'top:before-pack');
  const fromCache = lookupSupportPositionsFromImage(cache, 'top:before-pack', BRACKET_XY, 3);
  assert.deepEqual(fromCache.map((h) => h.supportId).sort(), [BRACKET_FLOAT_ID, BRACKET_REAL_ID].sort());
});

test('装箱后载荷转移：冷态重签不读原图像缓存，陷阱托位不被签发', () => {
  const cabinet = buildDemoCabinet();
  const cases = buildBaseCases();
  const drill = packTransferDrill({ cabinet, cases, shift: [KM, 0, 0] });
  assert.equal(drill.coldCacheReads, 0, '冷态签核期间不得读取图像缓存');
  assert.equal(drill.bracketExcludesFloat, true);
  assert.deepEqual(drill.bracketContactIds, [BRACKET_REAL_ID, 'S-L2-26-3']);
  assert.deepEqual(drill.trapSuspendedContacts, []);
  assert.equal(drill.issuedCount, 12);
  assert.equal(drill.rejectedCount, 24);
  assert.equal(drill.reverifyAllStable, true);
  // 缓存陷阱对照确实记录了“原图像会误找悬空托点”
  const trap23 = drill.projectionTrapHits.find((h) => h.caseId === 'BASE-2P-03' && h.footId === 'F1');
  assert.ok(trap23);
  assert.ok(trap23.hits.some((h) => h.supportId === BRACKET_FLOAT_ID));
});

test('看板签核链路在缓存存在时也完全不访问缓存对象', () => {
  const cabinet = buildDemoCabinet();
  const cache = new ProjectionImageCache();
  cache.captureTopView(cabinet);
  const readsBefore = cache.readCount;
  const board = new AcceptanceBoard({ cabinet, cases: buildBaseCases() });
  board.signAll();
  assert.equal(cache.readCount, readsBefore, 'AcceptanceBoard 不得触碰传入/外部缓存');
  assert.equal(board.signatures.size, 12);
});

test('封存签印：同载荷稳定可复现，接触变化即变印', () => {
  const r1 = runBaseAcceptance();
  const row1 = r1.board.findRow('BASE-3P-01');
  const seal1 = row1.evaluation.seal;
  const r2 = runBaseAcceptance();
  const row2 = r2.board.findRow('BASE-3P-01');
  assert.equal(row2.evaluation.seal, seal1);
  // 挪动柜前后局部签印一致（已在他处覆盖），这里验证载荷敏感：改一个足点坐标
  const cabinet = buildDemoCabinet();
  const cases = buildBaseCases();
  const c = cases[0];
  c.placement.feet[2].p = [c.placement.feet[2].p[0] + 50, c.placement.feet[2].p[1], c.placement.feet[2].p[2]];
  const board2 = new AcceptanceBoard({ cabinet, cases: [c] });
  assert.notEqual(board2.findRow(c.caseId).evaluation.seal, seal1);
});

test('性能硬线：四核口径 10000 托位 / 800 试摆签核 < 1.2s，原生耗时 <= 穷查 1/4', () => {
  const r = runCabinetPerf();
  assert.equal(r.supports, 10000);
  assert.equal(r.placements, 800);
  assert.equal(r.mismatches, 0);
  assert.equal(r.boardMismatches, 0);
  assert.equal(r.issued, 480);
  assert.ok(r.pipelineMs < 1200, `全链路 ${r.pipelineMs}ms 超硬线`);
  assert.ok(r.kernelRatio <= 0.25, `冷内核比例 ${r.kernelRatio}`);
  assert.ok(r.queryRatio <= 0.25, `查询比例 ${r.queryRatio}`);
  assert.equal(r.pass, true, JSON.stringify(r.checks));
});

test('交付脚本与 UI 入口文件存在且可被静态服务路径解析', () => {
  const root = join(HERE, '..');
  for (const f of [
    'scripts/acceptance-check.mjs',
    'scripts/build-acceptance-form.mjs',
    'src/display/cabinet-view.js',
    'src/cabinet-app.js',
    'src/acceptance.js',
    'public/index.html',
  ]) {
    assert.ok(readFileSync(join(root, f), 'utf8').length > 100, `${f} 应存在且非空`);
  }
});
