// pair-verify 的查询内核：对两块试样，每次查询随机块 + 随机埋点，同时核对
// 归属格（已知点与空命中）与埋点距离（四点）。
import { crossCheckMarkers, crossCheckLocate } from '../src/world.js';
import { MARKERS_LOCAL } from '../src/specimen.js';

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function probePoint(world, blockIdx, markerIdx) {
  const b = world.blocks[blockIdx];
  const l = MARKERS_LOCAL[markerIdx];
  return [b.origin[0] + l[0], b.origin[1] + l[1], b.origin[2] + l[2]];
}

export function runBothFleets(world, queries, seed) {
  const rnd = mulberry32(seed);
  let locateOk = 0, markerOk = 0, correct = 0;
  for (let q = 0; q < queries; q++) {
    const bi = Math.floor(rnd() * world.blocks.length);
    const m = Math.floor(rnd() * MARKERS_LOCAL.length);
    // 归属格：已知埋点
    const p = probePoint(world, bi, m);
    const hit = crossCheckLocate(world, p[0], p[1], p[2]);
    // 归属格：空命中（远离所有块）
    const bx = world.blocks[bi].origin[0] + 1_000_003, by = world.blocks[bi].origin[1] - 999_979, bz = world.blocks[bi].origin[2] + 500_021;
    const miss = crossCheckLocate(world, bx, by, bz);
    const locateThis = hit.match && miss.match && hit.local && hit.local.blockId === world.blocks[bi].blockId;
    // 埋点距离：该块四点，两套实现逐点一致
    const md = crossCheckMarkers(world, bi);
    const bothOk = hit.match && miss.match && md.match;
    if (locateThis) locateOk++;
    if (md.match) markerOk++;
    if (bothOk) correct++;
  }
  return { ok: correct === queries, locateOk, markerOk, correct };
}
