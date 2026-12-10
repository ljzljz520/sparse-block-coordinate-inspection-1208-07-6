// 判定与封存：把原生接触结果转成验收判定、稳托几何、验重反力分配、三视定位与封存签印。
// 判定只消费 nativeContactQuery 的结果；本模块不接触任何图像缓存。
import {
  CONTACT_TOL_MM, WEIGH_TOL_KG, gapMetrics, supportGeometry, sealHash, roundMm,
} from './units.js';

export const VERDICT = Object.freeze({
  STABLE_THREE: 'stable-three',
  TWO_POINT: 'two-point',
  SUSPENDED: 'suspended',
  SINGLE_POINT: 'single-point',
  UNSTABLE_GEOMETRY: 'unstable-geometry',
});

export const VERDICT_LABEL = Object.freeze({
  'stable-three': '三点稳托',
  'two-point': '只有两点着托',
  suspended: '隔层悬空',
  'single-point': '仅单点着托',
  'unstable-geometry': '多点接触但重心越界',
});

export const DECISION = Object.freeze({ APPROVED: 'approved', REJECTED: 'rejected' });

// 三视定位：把试摆足点与接触托点投影到 俯视XY / 正视XZ / 侧视YZ 三个正交平面。
export function buildThreeViews(placement, contacts) {
  const points = [];
  for (const f of placement.feet) {
    points.push({ id: f.footId, kind: 'foot', x: f.p[0], y: f.p[1], z: f.p[2] });
  }
  const seen = new Set();
  for (const c of contacts) {
    if (seen.has(c.supportId)) continue;
    seen.add(c.supportId);
    points.push({ id: c.supportId, kind: 'support', x: c.supportPos[0], y: c.supportPos[1], z: c.supportPos[2] });
  }
  const proj = (uKey, vKey, name, plane) => ({
    name, plane,
    points: points.map((p) => ({ id: p.id, kind: p.kind, u: p[uKey], v: p[vKey] })),
  });
  return {
    top: proj('x', 'y', '俯视', 'XY'),
    front: proj('x', 'z', '正视', 'XZ'),
    side: proj('y', 'z', '侧视', 'YZ'),
  };
}

// 静力学验重：重心投影落在接触多边形内时，按面积坐标把申报重量分配到各承托托点。
export function distributeLoad(model, contacts, geometry) {
  if (!geometry.barycentric || contacts.length < 3) return [];
  const lambdas = geometry.barycentric;
  // contacts 按足序排列，前三点即三角形三顶点；若同一托点重复则按 distinct 处理。
  const uniq = [];
  const seen = new Set();
  for (const c of contacts) {
    if (seen.has(c.supportId)) continue;
    seen.add(c.supportId);
    uniq.push(c);
  }
  return uniq.slice(0, 3).map((c, i) => ({
    supportId: c.supportId,
    footId: c.footId,
    lambda: roundMm(Math.max(0, lambdas[i] ?? 0), 9),
    reactionKg: roundMm((lambdas[i] ?? 0) * model.weightKg, 3),
  }));
}

// 对未形成稳托的试摆做几何归因（只看原生三维坐标，不看图像）。
export function diagnoseNoContact(cabinet, placement) {
  const perFoot = placement.feet.map((foot) => {
    let nearest3 = null;
    const aligned = []; // 俯视投影与该足重合（水平容差内）的全部托点，含不同高程者
    for (const s of cabinet.allSupports()) {
      const m = gapMetrics(foot.p, s.pos);
      if (!nearest3 || m.gap < nearest3.gap) {
        nearest3 = { supportId: s.id, ...m, supportKind: s.kind, supportStatus: s.status };
      }
      if (m.horizontal <= CONTACT_TOL_MM) {
        aligned.push({
          supportId: s.id, supportKind: s.kind, supportStatus: s.status,
          horizontalGap: m.horizontal, verticalGap: m.vertical, gap: m.gap,
        });
      }
    }
    return { footId: foot.footId, nearest3, aligned };
  });

  const hasAligned = perFoot.some((f) => f.aligned.length > 0);
  const hasFloatingAligned = perFoot.some((f) => f.aligned.some((a) => a.supportKind === 'floating'));
  const far = perFoot.some((f) => !f.aligned.length && f.nearest3 && f.nearest3.horizontal > 50);

  let reasonCode;
  if (hasAligned && hasFloatingAligned) reasonCode = 'projection-trap';
  else if (hasAligned) reasonCode = 'height-gap';
  else if (far) reasonCode = 'empty-bay';
  else reasonCode = 'no-bearing-contact';

  return { reasonCode, perFoot };
}

// 汇总一次试摆的原生判定（不含账本/签号）。
// comXY 为藏品重心在展柜局部坐标系中的 XY（随摆放姿态落位）；缺省回退型号局部重心。
export function evaluatePlacementState({ cabinet, placement, model, contacts, weighing = null, comXY = null }) {
  const distinct = [];
  const seenSupport = new Set();
  for (const c of contacts) {
    if (!seenSupport.has(c.supportId)) { seenSupport.add(c.supportId); distinct.push(c); }
  }
  const contactCount = distinct.length;
  const contactSupportIds = distinct.map((c) => c.supportId);

  const com = comXY || [model.com[0], model.com[1]];
  const comXYResolved = [com[0], com[1]];
  const contactPoints = distinct.map((c) => c.supportPos);
  const geometry = contactCount >= 3 ? supportGeometry(contactPoints, comXYResolved) : { stable: false, area: 0, inside: false, barycentric: null };

  let verdict;
  let reason = null;
  let diagnosis = null;
  if (contactCount >= 3) {
    if (geometry.stable) {
      verdict = VERDICT.STABLE_THREE;
      reason = '三个及以上真实托点接触，且藏品重心投影落在承托多边形内';
    } else {
      verdict = VERDICT.UNSTABLE_GEOMETRY;
      reason = '接触托点构成退化多边形或重心越出承托范围';
    }
  } else if (contactCount === 2) {
    verdict = VERDICT.TWO_POINT;
    reason = '只有两个托点真实吃上力，未形成三点稳托';
  } else if (contactCount === 1) {
    verdict = VERDICT.SINGLE_POINT;
    reason = '仅一个托点接触，无法稳定承托';
  } else {
    verdict = VERDICT.SUSPENDED;
    const diag = diagnoseNoContact(cabinet, placement);
    reason = `隔层悬空：无托点三维接触（归因 ${diag.reasonCode}）`;
    diagnosis = diag;
  }

  const signable = verdict === VERDICT.STABLE_THREE;
  const decision = signable ? DECISION.APPROVED : DECISION.REJECTED;

  const scaleKg = weighing && Number.isFinite(weighing.scaleKg) ? weighing.scaleKg : model.weightKg;
  const weightCheck = {
    declaredKg: model.weightKg,
    measuredKg: scaleKg,
    deltaKg: roundMm(scaleKg - model.weightKg, 3),
    ok: Math.abs(scaleKg - model.weightKg) <= WEIGH_TOL_KG,
  };

  const threeViews = buildThreeViews(placement, contacts);
  const loadDistribution = distributeLoad(model, distinct, geometry);

  const sealPayload = {
    kind: 'display-placement-seal',
    cabinetId: cabinet.id,
    shelfId: placement.shelfId,
    artifactId: placement.artifactId,
    modelId: placement.modelId,
    placementId: placement.placementId,
    verdict,
    contactSupportIds,
    contacts: contacts.map((c) => ({
      footId: c.footId, supportId: c.supportId, gap: roundMm(c.gap, 9),
      horizontalGap: roundMm(c.horizontalGap, 9), verticalGap: roundMm(c.verticalGap, 9),
    })),
    geometry: { area: roundMm(geometry.area, 6), inside: geometry.inside },
    loadDistribution,
    weightCheck,
    threeViews,
  };
  const seal = 'SEAL-' + sealHash(sealPayload);

  return {
    placementId: placement.placementId,
    artifactId: placement.artifactId,
    modelId: placement.modelId,
    cabinetId: cabinet.id,
    shelfId: placement.shelfId,
    contacts,
    contactCount,
    contactSupportIds,
    verdict,
    verdictLabel: VERDICT_LABEL[verdict],
    decision,
    signable,
    reason,
    diagnosis: diagnosis || null,
    geometry: { stable: geometry.stable, area: roundMm(geometry.area, 6), inside: geometry.inside },
    loadDistribution,
    weightCheck,
    threeViews,
    seal,
    sealPayload,
    computedBy: 'cold-native-contact',
  };
}
