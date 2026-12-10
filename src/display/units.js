// 展柜验收的物理单位与几何常量。
// 全模块统一使用毫米（mm）：一公里 = 1_000_000 mm，与“原点挪远一公里”对照用例同尺度。
// 坐标一律为展柜局部坐标（原点在展柜基准角），世界坐标 = cabinet.origin + local。

export const MM = 1;
export const KM = 1_000_000;

// 原生接触容差：足点与托点的三维间隙不超过该值即判为“着托”。
// 实摆底样的命中点全部精确重合（gap=0），异常件间隙均在数十毫米以上，容差只用于吸收读数抖动。
export const CONTACT_TOL_MM = 3;

// 空间哈希格边长：小于 2*tol 也足够，取 16mm 让邻格扫描数量恒定。
export const GRID_CELL_MM = 16;

// 验重允许误差（kg）：实摆称重读数与藏品申报重量之差。
export const WEIGH_TOL_KG = 0.5;

// 间隙值对照允许的浮点误差（mm）：公里级世界坐标往返约 1e-9 量级舍入。
export const GAP_EPS_MM = 1e-6;

export function vadd(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
export function vsub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
export function vscale(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }

export function dist3(a, b) {
  const dx = a[0] - b[0], dy = a[1] - b[1], dz = a[2] - b[2];
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

// 接触间隙分解：gap 为三维净距，horizontal 为水平面内距，vertical 为有向高差（足 - 托）。
// 原生查询与逐托点穷查共用这一个函数，保证两侧间隙值逐位一致。
export function gapMetrics(footPos, supportPos) {
  const dx = footPos[0] - supportPos[0];
  const dy = footPos[1] - supportPos[1];
  const dz = footPos[2] - supportPos[2];
  return {
    gap: Math.sqrt(dx * dx + dy * dy + dz * dz),
    horizontal: Math.sqrt(dx * dx + dy * dy),
    vertical: dz,
  };
}

export function roundMm(v, digits = 6) {
  const k = 10 ** digits;
  return Math.round(v * k) / k;
}

// 三点（或多点）水平支撑多边形是否非退化，以及给定点（重心投影）是否落在凸包内。
// 返回 { stable, area, barycentric }；barycentric 仅对三角形三点给出。
export function supportGeometry(points, comXY) {
  if (points.length < 3) return { stable: false, area: 0, inside: false, barycentric: null };
  // 取前三点做三角形判定（验收样本均为三足托点）；多点时先求凸包。
  const hull = convexHull(points.map((p) => [p[0], p[1]]));
  const area = Math.abs(polygonArea(hull));
  if (area < 1e-6) return { stable: false, area, inside: false, barycentric: null };
  const inside = pointInConvex(hull, comXY);
  let barycentric = null;
  if (points.length === 3) {
    barycentric = barycentricTriangle(points[0], points[1], points[2], comXY);
  }
  return { stable: inside, area, inside, barycentric, hull };
}

export function polygonArea(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    s += x1 * y2 - x2 * y1;
  }
  return s / 2;
}

// 单调链凸包，返回逆时针顶点。
export function convexHull(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length <= 2) return p;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  lower.pop(); upper.pop();
  return lower.concat(upper);
}

export function pointInConvex(hull, p) {
  if (hull.length < 3) return false;
  // hull 为逆时针：点在每条有向边左侧（含边界）。
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i], b = hull[(i + 1) % hull.length];
    const cross = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    if (cross < -1e-7) return false;
  }
  return true;
}

// 重心在三角形内的面积坐标（λ 和为 1），用于按静力学分配各托点反力。
export function barycentricTriangle(a, b, c, p) {
  const den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
  if (Math.abs(den) < 1e-12) return null;
  const la = ((b[1] - c[1]) * (p[0] - c[0]) + (c[0] - b[0]) * (p[1] - c[1])) / den;
  const lb = ((c[1] - a[1]) * (p[0] - c[0]) + (a[0] - c[0]) * (p[1] - c[1])) / den;
  const lc = 1 - la - lb;
  return [la, lb, lc];
}

// 稳定、确定性的字符串哈希（cyrb53），用于封存签印；浏览器与 Node 同结果。
export function sealHash(input, seed = 0) {
  const str = typeof input === 'string' ? input : canonicalJSON(input);
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const h = (BigInt(h2 >>> 0) << 32n) | BigInt(h1 >>> 0);
  return h.toString(16).padStart(16, '0');
}

// 规范化 JSON：对象键排序，保证同一语义载荷在任意进程/移动前后得到同一签印。
export function canonicalJSON(value) {
  return JSON.stringify(normalize(value));
}

function normalize(v) {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(normalize);
  const out = {};
  for (const k of Object.keys(v).sort()) out[k] = normalize(v[k]);
  return out;
}
