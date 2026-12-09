// 试块 = 边长为 SIDE 的立方体体积（SIDE^3 个局部整数格），加若干埋点。
// 埋点位置、距原点物理距离、以及“手性”均由局部格唯一确定，故平移副本与原件完全一致。
export const SIDE = 32;

// 四个埋点的局部整数格（近端/远端对称分布，构成非零手性）。
export const MARKERS_LOCAL = [
  [3, 4, 5],
  [27, 7, 2],
  [11, 28, 9],
  [24, 19, 29],
];

export const MARKER_NAMES = ['A', 'B', 'C', 'D'];

export function volume() {
  return SIDE * SIDE * SIDE; // 32768
}

// 局部格是否在体积内。
export function inside([x, y, z]) {
  return (
    Number.isInteger(x) && Number.isInteger(y) && Number.isInteger(z) &&
    x >= 0 && x < SIDE && y >= 0 && y < SIDE && z >= 0 && z < SIDE
  );
}

// 物理距离（世界坐标下两格间距，单位=格）。
export function markerDistances(origin) {
  return MARKERS_LOCAL.map((p) => Math.hypot(p[0], p[1], p[2]));
}

export function markerWorld(origin, idx) {
  const p = MARKERS_LOCAL[idx];
  return [origin[0] + p[0], origin[1] + p[1], origin[2] + p[2]];
}

// 手性：以三枚埋点为基，第四枚落在其有向体一侧的符号。
// tetraVolume 的符号与“镜像”相反，是可平移不变、可对照的整数判定。
export function handedness(origin) {
  const [a, b, c, d] = MARKERS_LOCAL.map((p) => [origin[0] + p[0], origin[1] + p[1], origin[2] + p[2]]);
  const s = signedTetraVolume(a, b, c, d);
  return s > 0 ? +1 : s < 0 ? -1 : 0;
}

export function signedTetraVolume(a, b, c, d) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const wx = d[0] - a[0], wy = d[1] - a[1], wz = d[2] - a[2];
  return (
    ux * (vy * wz - vz * wy) -
    uy * (vx * wz - vz * wx) +
    uz * (vx * wy - vy * wx)
  );
}

// 体积的几何中心（局部格坐标 =(SIDE-1)/2，整数锦上添花：SIDE 偶数时取 15.5），
// 用包围盒中心表达，避免半格歧义。
export function volumeCenterLocal() {
  return [(SIDE - 1) / 2, (SIDE - 1) / 2, (SIDE - 1) / 2];
}

export function sameBlockSignature(aOrigin, bOrigin) {
  const da = markerDistances(aOrigin);
  const db = markerDistances(bOrigin);
  if (da.some((d, i) => Math.abs(d - db[i]) > 1e-9)) return false;
  if (handedness(aOrigin) !== handedness(bOrigin)) return false;
  if (volume() !== volume()) return false;
  return true;
}
