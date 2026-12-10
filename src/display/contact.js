// 原生接触查询：藏品底足 vs 托架托点的三维接触判定。
//
// 两套独立实现，结果逐托位编号与间隙值互相对照（沿用本仓“双实现对照”约定）：
//   1) exhaustiveContactBaseline —— 逐托点穷查基准：每只足遍历全部托点算三维间隙；
//   2) nativeContactQuery       —— 原生稀疏空间哈希：托点按毫米格入 Map，
//                                  每只足只查邻格候选，再用同一间隙函数精算。
// 签核链路只允许走 nativeContactQuery；projectionOnly2D 是“图像缓存/俯视投影”捷径，
// 仅用于对照演示其会把同投影、不同高程的悬空活动托点误判成承重点。
import { CONTACT_TOL_MM, GRID_CELL_MM, gapMetrics } from './units.js';

// ---------- 逐托点穷查基准（reference） ----------

function scanAll(supports, feet, { tol, frame }) {
  const contacts = [];
  for (let fi = 0; fi < feet.length; fi++) {
    const foot = feet[fi];
    for (const s of supports) {
      const fp = frame.foot(foot.p, foot);
      const sp = frame.support(s);
      const m = gapMetrics(fp, sp);
      if (m.gap <= tol) {
        contacts.push(makeContact(s, foot, fi, m, fp, sp));
      }
    }
  }
  return sortContacts(contacts);
}

function localFrame(cabinet) {
  return {
    foot: (p) => [p[0], p[1], p[2]],
    support: (s) => [s.pos[0], s.pos[1], s.pos[2]],
  };
}

// 柜内局部坐标穷查：原点移动不影响结果（验收对照的主基准）。
export function exhaustiveContactBaseline(cabinet, placement, opts = {}) {
  const tol = opts.tol ?? CONTACT_TOL_MM;
  return scanAll(cabinet.allSupports(), placement.feet, { tol, frame: localFrame(cabinet) });
}

// 世界坐标穷查：显式加上 cabinet.origin 后逐托点扫描，用于“原点挪一公里”对照。
export function exhaustiveContactInWorld(cabinet, placement, opts = {}) {
  const tol = opts.tol ?? CONTACT_TOL_MM;
  const frame = {
    foot: (p) => cabinet.worldFoot(p),
    support: (s) => cabinet.worldPos(s),
  };
  return scanAll(cabinet.allSupports(), placement.feet, { tol, frame });
}

// ---------- 原生稀疏空间哈希索引 ----------

const cellKey = (ix, iy, iz) => `${ix}|${iy}|${iz}`;
const quant = (v) => Math.floor(v / GRID_CELL_MM);

export class SupportGrid {
  constructor(cabinet, cellMm = GRID_CELL_MM) {
    this.cellMm = cellMm;
    this.cells = new Map(); // cellKey -> SupportPoint[]
    this.supportCount = 0;
    for (const s of cabinet.allSupports()) this.add(s);
  }

  add(support) {
    const [x, y, z] = support.pos;
    const k = cellKey(Math.floor(x / this.cellMm), Math.floor(y / this.cellMm), Math.floor(z / this.cellMm));
    let bucket = this.cells.get(k);
    if (!bucket) { bucket = []; this.cells.set(k, bucket); }
    bucket.push(support);
    this.supportCount++;
  }

  // 返回与点 p 的三维距离可能 <= tol 的全部托点（邻域格扫描，不做距离过滤）。
  candidates(p, tol = CONTACT_TOL_MM) {
    const r = Math.max(1, Math.ceil(tol / this.cellMm));
    const cx = Math.floor(p[0] / this.cellMm);
    const cy = Math.floor(p[1] / this.cellMm);
    const cz = Math.floor(p[2] / this.cellMm);
    const out = [];
    for (let ix = cx - r; ix <= cx + r; ix++) {
      for (let iy = cy - r; iy <= cy + r; iy++) {
        for (let iz = cz - r; iz <= cz + r; iz++) {
          const bucket = this.cells.get(cellKey(ix, iy, iz));
          if (bucket) for (const s of bucket) out.push(s);
        }
      }
    }
    return out;
  }
}

export function buildSupportIndex(cabinet, cellMm = GRID_CELL_MM) {
  return new SupportGrid(cabinet, cellMm);
}

// 原生接触查询（签核唯一允许的判定入口）。
export function nativeContactQuery(cabinet, placement, opts = {}) {
  const tol = opts.tol ?? CONTACT_TOL_MM;
  const index = opts.index || new SupportGrid(cabinet, opts.cellMm || GRID_CELL_MM);
  const contacts = [];
  for (let fi = 0; fi < placement.feet.length; fi++) {
    const foot = placement.feet[fi];
    const candidates = index.candidates(foot.p, tol);
    for (const s of candidates) {
      const m = gapMetrics(foot.p, s.pos);
      if (m.gap <= tol) contacts.push(makeContact(s, foot, fi, m, foot.p, s.pos));
    }
  }
  return sortContacts(contacts);
}

// ---------- 俯视投影捷径（仅作陷阱对照，禁止用于签发） ----------

export function projectionOnly2D(cabinet, placement, opts = {}) {
  const tolXY = opts.tol ?? CONTACT_TOL_MM;
  const contacts = [];
  for (let fi = 0; fi < placement.feet.length; fi++) {
    const foot = placement.feet[fi];
    for (const s of cabinet.allSupports()) {
      const sp = s.proj || [s.pos[0], s.pos[1]];
      const dx = foot.p[0] - sp[0];
      const dy = foot.p[1] - sp[1];
      const horizontal = Math.sqrt(dx * dx + dy * dy);
      if (horizontal <= tolXY) {
        contacts.push({
          supportId: s.id, shelfId: s.shelfId, footId: foot.footId, footIndex: fi,
          gap: horizontal, horizontalGap: horizontal, verticalGap: foot.p[2] - s.pos[2],
          footPos: foot.p.slice(), supportPos: s.pos.slice(),
          supportKind: s.kind, supportStatus: s.status, projectionOnly: true,
        });
      }
    }
  }
  return sortContacts(contacts);
}

// ---------- 对照 ----------

function makeContact(s, foot, footIndex, m, footPos, supportPos) {
  return {
    supportId: s.id,
    shelfId: s.shelfId,
    footId: foot.footId,
    footIndex,
    gap: m.gap,
    horizontalGap: m.horizontal,
    verticalGap: m.vertical,
    footPos: footPos.slice(),
    supportPos: supportPos.slice(),
    supportKind: s.kind,
    supportStatus: s.status,
  };
}

function sortContacts(cs) {
  return cs.slice().sort((a, b) => {
    if (a.footIndex !== b.footIndex) return a.footIndex - b.footIndex;
    return a.supportId < b.supportId ? -1 : a.supportId > b.supportId ? 1 : 0;
  });
}

export function contactKey(c) {
  return `${c.footId}->${c.supportId}`;
}

// 逐对核对接触编号与间隙值；eps 用于公里级世界坐标的浮点舍入。
export function diffContactSets(native, baseline, eps = 1e-6) {
  const diffs = [];
  const nMap = new Map(native.map((c) => [contactKey(c), c]));
  const bMap = new Map(baseline.map((c) => [contactKey(c), c]));
  for (const [k, b] of bMap) {
    const n = nMap.get(k);
    if (!n) { diffs.push({ key: k, why: 'missing-in-native', baseline: b }); continue; }
    if (Math.abs(n.gap - b.gap) > eps) {
      diffs.push({ key: k, why: 'gap', nativeGap: n.gap, baselineGap: b.gap });
    }
  }
  for (const [k, n] of nMap) {
    if (!bMap.has(k)) diffs.push({ key: k, why: 'extra-in-native', native: n });
  }
  return diffs;
}

export function crossCheckContacts(cabinet, placement, opts = {}) {
  const native = nativeContactQuery(cabinet, placement, opts);
  const baseline = exhaustiveContactBaseline(cabinet, placement, opts);
  const diffs = diffContactSets(native, baseline, opts.gapEps ?? 1e-9);
  return { match: diffs.length === 0, native, baseline, diffs };
}

// 原点远移对照：本地原生 vs 世界坐标穷查，核对编号与间隙。
export function crossCheckOriginShift(cabinet, placement, shift, opts = {}) {
  const before = exhaustiveContactBaseline(cabinet, placement, opts);
  cabinet.translate(shift);
  try {
    const native = nativeContactQuery(cabinet, placement, opts); // 本地坐标，索引不变
    const worldBase = exhaustiveContactInWorld(cabinet, placement, opts);
    const d1 = diffContactSets(native, worldBase, opts.gapEps ?? 1e-6);
    const d2 = diffContactSets(before, worldBase, opts.gapEps ?? 1e-6);
    return {
      match: d1.length === 0 && d2.length === 0,
      native, worldBaseline: worldBase, localBaselineBefore: before,
      nativeVsWorldDiffs: d1, beforeVsWorldDiffs: d2,
      origin: cabinet.origin.slice(),
    };
  } finally {
    cabinet.translate([-shift[0], -shift[1], -shift[2]]);
  }
}
