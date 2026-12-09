// 试块平移归位：整块在世界坐标中移动 delta（整数格），稀疏索引与局部格表同步。
// 归位后逐格校验各埋点仍在原世界格。
import { unpack } from './coords.js';
import { SIDE } from './specimen.js';

export function translateBlock(world, blockIdx, d) {
  const block = world.blocks[blockIdx];
  const offset = block.offset || [0, 0, 0];
  block.origin = [block.origin[0] + d[0], block.origin[1] + d[1], block.origin[2] + d[2]];
  block.offset = [offset[0] + d[0], offset[1] + d[1], offset[2] + d[2]];
  return block.origin;
}

// 将块的点在稀疏索引中整体搬到新世界坐标（同局部格 -> 新世界格）。
export function moveBlockInIndex(world, blockIdx) {
  const block = world.blocks[blockIdx];
  world.index.removeBlock(block.blockId);
  for (const p of block.points) {
    const [lx, ly, lz] = p;
    world.index.addWorld(block.origin[0] + lx, block.origin[1] + ly, block.origin[2] + lz, block.blockId, p);
  }
}

// 逐格复位：核对每块所有埋点是否落在“原格 + 净平移”的预期世界坐标。
export function verifyReturned(world, snapshot, blockIdx) {
  const block = world.blocks[blockIdx];
  const base = snapshot[block.blockId];
  if (!base) return false;
  const d = block.offset || [0, 0, 0];
  for (const p of block.points) {
    const ex = base.origin[0] + p[0] + d[0];
    const ey = base.origin[1] + p[1] + d[1];
    const ez = base.origin[2] + p[2] + d[2];
    if (!world.index.hasWorld(ex, ey, ez)) return false;
    const e = world.index.getWorld(ex, ey, ez);
    if (e.blockId !== block.blockId) return false;
    if (e.local[0] !== p[0] || e.local[1] !== p[1] || e.local[2] !== p[2]) return false;
  }
  return true;
}

export function snapshotWorld(world) {
  const snap = {};
  for (const b of world.blocks) snap[b.blockId] = { origin: b.origin.slice(), blockId: b.blockId };
  return snap;
}
