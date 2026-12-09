// 世界坐标：每轴 32 位有符号整数，打包进一个 BigInt，支持 ±2×10^9 格与十万格以上远距。
// 加 0x80000000 偏置转无符号，平移(±)不破坏位域。
const SHIFT_Y = 32n;
const SHIFT_Z = 64n;
const MASK32 = 0xffffffffn;
const BIAS = 0x80000000n;

export function pack(x, y, z) {
  return ((BigInt(x) + BIAS) & MASK32)
    | (((BigInt(y) + BIAS) & MASK32) << SHIFT_Y)
    | (((BigInt(z) + BIAS) & MASK32) << SHIFT_Z);
}

export function unpack(xyz) {
  return [
    Number((xyz & MASK32) - BIAS),
    Number(((xyz >> SHIFT_Y) & MASK32) - BIAS),
    Number(((xyz >> SHIFT_Z) & MASK32) - BIAS),
  ];
}

export function dist3(a, b) {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  const dz = a[2] - b[2];
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export function manhattan3(a, b) {
  return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
}

export function chebyshev3(a, b) {
  return Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));
}

// 世界坐标平移：返回把 a 平移到 b 的整数偏移。
export function delta(a, b) {
  return [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
}

export function addDelta(a, d) {
  return [a[0] + d[0], a[1] + d[1], a[2] + d[2]];
}

// 两块试样的世界原点：相距 gapTiles（十万格示例，再拉十倍即百万格）。
export function pairOrigins(gapTiles) {
  return [[0, 0, 0], [gapTiles, gapTiles * 2, -gapTiles * 3]];
}
