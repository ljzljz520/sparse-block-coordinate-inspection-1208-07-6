// 对照实现：以“局部整数格”为单位逐块查找。
// 每块仅存真实埋点的局部整数坐标（稀疏）；块的“体积”是逻辑属性 SIDE^3，
// 不物化 SIDE^3 格，故每块开销恒定且与空距无关。
import { SIDE } from './specimen.js';

export class LocalGridBlock {
  constructor(origin, blockId) {
    this.origin = origin.slice();
    this.blockId = blockId;
    this.points = []; // 非空格（局部整数坐标），全部为真实埋点
  }
}

export function storeLocal(block, p) {
  block.points.push([p[0], p[1], p[2]]);
}

// 逐块、以局部整数格查找：只在给定块内搜索，不触碰其它块或空距。
export function sliceLocal(block, axis, localValue) {
  const out = [];
  for (const [x, y, z] of block.points) {
    const coord = axis === 'x' ? x : axis === 'y' ? y : z;
    if (coord !== localValue) continue;
    out.push({
      local: [x, y, z],
      world: [block.origin[0] + x, block.origin[1] + y, block.origin[2] + z],
    });
  }
  const [ua, va] = axis === 'x' ? [1, 2] : axis === 'y' ? [0, 2] : [0, 1];
  out.sort((p, q) => (p.local[ua] - q.local[ua]) || (p.local[va] - q.local[va]));
  return out;
}

export function markerDistancesLocal(block) {
  return block.points
    .slice()
    .sort((a, b) => (a[2] - b[2]) || (a[1] - b[1]) || (a[0] - b[0]))
    .map((p) => ({ local: [p[0], p[1], p[2]], distance: Math.hypot(p[0], p[1], p[2]) }));
}

// 归属格核对：给定世界坐标，逐块用局部整数格判定它属于哪块的哪一格。
export function locateBlockByLocalScan(blocks, x, y, z) {
  for (const block of blocks) {
    const lx = x - block.origin[0], ly = y - block.origin[1], lz = z - block.origin[2];
    if (lx < 0 || lx >= SIDE || ly < 0 || ly >= SIDE || lz < 0 || lz >= SIDE) continue;
    for (const p of block.points) {
      if (p[0] === lx && p[1] === ly && p[2] === lz) {
        return { blockId: block.blockId, local: [lx, ly, lz] };
      }
    }
  }
  return null;
}
