// 装配世界：两套独立模型同时建立。
// 1) 原生稀疏坐标索引（SparseIndex）：只存点，世界坐标。
// 2) 局部整数格对照表（LocalGridBlock）：每块 SIDE^3 位图 + 局部点表。
import { SparseIndex, sliceSpecimen, markerDistancesFromIndex } from './sparse.js';
import { LocalGridBlock, storeLocal, sliceLocal, markerDistancesLocal, locateBlockByLocalScan } from './localgrid.js';
import { MARKERS_LOCAL, SIDE, handedness, markerDistances, volume } from './specimen.js';
import { pairOrigins } from './coords.js';

export function buildPair(gapTiles) {
  const origins = pairOrigins(gapTiles);
  const index = new SparseIndex();
  const blocks = [];
  for (let b = 0; b < 2; b++) {
    const blockId = b === 0 ? 'near' : 'far';
    const origin = origins[b];
    const grid = new LocalGridBlock(origin, blockId);
    blocks.push(grid);
    for (const l of MARKERS_LOCAL) {
      const [ax, ay, az] = l;
      index.addWorld(origin[0] + ax, origin[1] + ay, origin[2] + az, blockId, l);
      storeLocal(grid, l);
    }
  }
  return { origins, index, blocks, gapTiles };
}

// 装配多块世界（用于 4000 块压力场景）：每块是同一份试样的平移副本，
// 保证体积/点距/手性逐块一致。块间可相距任意空距。
export function buildFleet(count, spacing, baseGap = 0) {
  const index = new SparseIndex();
  const blocks = [];
  for (let i = 0; i < count; i++) {
    const blockId = `b${i}`;
    // 网格状疏布，块间保持 spacing 格空距；baseGap 用于整体拉远。
    const nx = Math.ceil(Math.sqrt(count));
    const row = Math.floor(i / nx);
    const origin = [
      baseGap + (i % nx) * spacing,
      baseGap + row * spacing,
      baseGap + ((i % 17) + row) * spacing,
    ];
    const grid = new LocalGridBlock(origin, blockId);
    blocks.push(grid);
    for (const l of MARKERS_LOCAL) {
      index.addWorld(origin[0] + l[0], origin[1] + l[1], origin[2] + l[2], blockId, l);
      storeLocal(grid, l);
    }
  }
  return { origins: blocks.map((b) => b.origin.slice()), index, blocks, gapTiles: spacing };
}

// 按编号跳转：返回第 i 块的世界原点与包围盒。
export function jumpTo(world, i) {
  const b = world.blocks[i];
  return {
    blockId: b.blockId,
    origin: b.origin.slice(),
    box: { min: b.origin.slice(), max: [b.origin[0] + SIDE - 1, b.origin[1] + SIDE - 1, b.origin[2] + SIDE - 1] },
  };
}

// 对照：原生世界坐标稀疏查询 vs 局部整数格逐块查找，逐点比较。
export function crossCheckSlice(world, blockIdx, axis, localValue) {
  const block = world.blocks[blockIdx];
  const origin = block.origin;
  const axisName = axis === 0 ? 'x' : axis === 1 ? 'y' : 'z';
  const native = sliceSpecimen(world.index, origin, block.blockId, axisName, localValue).map((p) => ({
    local: p.local, world: p.world, distance: p.distanceFromOrigin,
  }));
  const local = sliceLocal(block, axisName, localValue).map((p) => ({
    local: p.local, world: p.world, distance: Math.hypot(p.local[0], p.local[1], p.local[2]),
  }));
  return { ...diffPoints(native, local), native, local }; // native/local 数组用于 UI 展示
}

export function crossCheckMarkers(world, blockIdx) {
  const block = world.blocks[blockIdx];
  const native = markerDistancesFromIndex(world.index, block.origin, block.blockId);
  const local = markerDistancesLocal(block);
  return diffDistances(native, local);
}

// 归属格核对：给定世界坐标，两种实现各自判定属于哪块哪格。
export function crossCheckLocate(world, x, y, z) {
  const localHit = locateBlockByLocalScan(world.blocks, x, y, z);
  let nativeHit = null;
  for (const b of world.blocks) {
    if (world.index.hasWorld(x, y, z)) {
      const lx = x - b.origin[0], ly = y - b.origin[1], lz = z - b.origin[2];
      if (lx >= 0 && lx < SIDE && ly >= 0 && ly < SIDE && lz >= 0 && lz < SIDE) {
        nativeHit = { blockId: b.blockId, local: [lx, ly, lz] };
        break;
      }
    }
  }
  return { match: sameLocate(localHit, nativeHit), native: nativeHit, local: localHit };
}

// 一致性签名：体积、四点距、手性。
export function blockSignature(world, i) {
  const b = world.blocks[i];
  return {
    volume: volume(),
    distances: markerDistances(b.origin),
    handedness: handedness(b.origin),
    origin: b.origin.slice(),
  };
}

function sameLocate(a, b) {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return a.blockId === b.blockId && a.local[0] === b.local[0] && a.local[1] === b.local[1] && a.local[2] === b.local[2];
}

function diffPoints(native, local) {
  const diffs = [];
  const n = Math.max(native.length, local.length);
  for (let i = 0; i < n; i++) {
    const a = native[i], b = local[i];
    if (!a || !b) { diffs.push({ i, native: a, local: b }); continue; }
    if (a.local[0] !== b.local[0] || a.local[1] !== b.local[1] || a.local[2] !== b.local[2]) diffs.push({ i, native: a, local: b, why: 'cell' });
    else if (Math.abs(a.distance - b.distance) > 1e-9) diffs.push({ i, native: a, local: b, why: 'distance' });
  }
  return { match: diffs.length === 0, nativeCount: native.length, localCount: local.length, diffs };
}

function diffDistances(native, local) {
  const diffs = [];
  const n = Math.max(native.length, local.length);
  for (let i = 0; i < n; i++) {
    const a = native[i], b = local[i];
    if (!a || !b) { diffs.push({ i, native: a, local: b }); continue; }
    if (a.local[0] !== b.local[0] || a.local[1] !== b.local[1] || a.local[2] !== b.local[2]) diffs.push({ i, native: a, local: b, why: 'cell' });
    else if (Math.abs(a.distance - b.distance) > 1e-9) diffs.push({ i, native: a, local: b, why: 'distance' });
  }
  return { match: diffs.length === 0, count: n, diffs };
}
