// 原生稀疏坐标索引：只存真实写入的点（sparse），按世界坐标 pack 后进 Map。
// 查询切面 = 在给定切面平面上取一矩形窗口内的点，代价与平面上的点数相关，不随空距增长。
import { pack, unpack } from './coords.js';
import { SIDE } from './specimen.js';

export class SparseIndex {
  constructor() {
    // key(BigInt) -> value{ blockId, local:[x,y,z], cellIndex }
    this.points = new Map();
    this.blockIds = new Set();
    this.keysByBlock = new Map(); // blockId -> Set<key>
    this.pointCount = 0;
  }

  addWorld(x, y, z, blockId, local) {
    const key = pack(x, y, z);
    if (this.points.has(key)) throw new Error(`duplicate point ${x},${y},${z}`);
    this.points.set(key, { blockId, local: local ? local.slice() : null });
    this.blockIds.add(blockId);
    if (!this.keysByBlock.has(blockId)) this.keysByBlock.set(blockId, new Set());
    this.keysByBlock.get(blockId).add(key);
    this.pointCount++;
    return key;
  }

  removeBlock(blockId) {
    const keys = this.keysByBlock.get(blockId);
    if (!keys) return;
    for (const k of keys) this.points.delete(k);
    this.keysByBlock.delete(blockId);
    this.blockIds.delete(blockId);
    this.pointCount -= keys.size;
  }

  hasWorld(x, y, z) {
    return this.points.has(pack(x, y, z));
  }

  getWorld(x, y, z) {
    return this.points.get(pack(x, y, z)) || null;
  }

  // 在平面 axis=value 上，取窗口 [u0,u1)×[v0,v1) 内的稀疏点；无点时直接空返回。
  // axis: 0/1/2；窗口以世界坐标给出，调用方负责传入与块包围盒相交的窗口。
  // 在平面 axis=value 上，在窗口 [u0,u1)×[v0,v1) 内查询稀疏点。
  // 只遍历该块自身的键集合，故代价与该块点数线性，不随空距或世界总点数增长。
  slice(axis, value, u0, u1, v0, v1, blockId) {
    const out = [];
    const [ua, va] = PLANE_AXES[axis];
    const scan = blockId != null ? (this.keysByBlock.get(blockId) || []) : this.points.keys();
    for (const key of scan) {
      const val = this.points.get(key);
      if (!val) continue;
      const [x, y, z] = unpack(key);
      const coord = axis === 'x' ? x : axis === 'y' ? y : z;
      if (coord !== value) continue;
      const u = ua === 'x' ? x : ua === 'y' ? y : z;
      const v = va === 'x' ? x : va === 'y' ? y : z;
      if (u < u0 || u >= u1 || v < v0 || v >= v1) continue;
      out.push({ x, y, z, u, v, blockId: val.blockId, local: val.local });
    }
    out.sort((p, q) => p.u - q.u || p.v - q.v);
    return out;
  }
}

const PLANE_AXES = {
  x: ['y', 'z'],
  y: ['x', 'z'],
  z: ['x', 'y'],
};

// 从原生稀疏坐标查询“切面与物理距离”：
// 给定块的原点、轴、局部格平面值，返回该块在该平面上的稀疏埋点及距块原点物理距离。
export function sliceSpecimen(index, origin, blockId, axis, localValue) {
  const planeWorld = origin[axis === 'x' ? 0 : axis === 'y' ? 1 : 2] + localValue;
  const [ua, va] = PLANE_AXES[axis];
  const a0 = origin[ua === 'x' ? 0 : ua === 'y' ? 1 : 2];
  const b0 = origin[va === 'x' ? 0 : va === 'y' ? 1 : 2];
  const pts = index.slice(axis, planeWorld, a0, a0 + SIDE, b0, b0 + SIDE, blockId);
  return pts.map((p) => ({
    world: [p.x, p.y, p.z],
    local: p.local,
    blockId: p.blockId,
    distanceFromOrigin: Math.hypot(p.x - origin[0], p.y - origin[1], p.z - origin[2]),
  }));
}

export function markerDistancesFromIndex(index, origin, blockId) {
  const res = [];
  for (const [key, val] of index.points) {
    if (val.blockId !== blockId) continue;
    const [x, y, z] = unpack(key);
    res.push({ local: val.local, distance: Math.hypot(x - origin[0], y - origin[1], z - origin[2]) });
  }
  res.sort((p, q) => (p.local[2] - q.local[2]) || (p.local[1] - q.local[1]) || (p.local[0] - q.local[0]));
  return res;
}
