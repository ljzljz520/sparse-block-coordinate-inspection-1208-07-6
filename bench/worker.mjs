// 在独立子进程中装配世界并执行查询，输出一次 JSON，供主基准比较“额外驻留”。
// 用法: node --expose-gc bench/worker.mjs <count> <spacing> <queries> <mode:pair|fleet>
import { performance } from 'node:perf_hooks';
import { buildPair, buildFleet, crossCheckSlice, crossCheckMarkers, crossCheckLocate } from '../src/world.js';
import { SIDE } from '../src/specimen.js';

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[idx];
}

const rss = () => process.memoryUsage().rss / 1048576;

const [countArg, spacingArg, queriesArg, mode = 'fleet'] = process.argv.slice(2);
const COUNT = parseInt(countArg, 10);
const SPACING = parseInt(spacingArg, 10);
const QUERIES = parseInt(queriesArg, 10);

global.gc?.();
const rss0 = rss();
const tBuild0 = performance.now();
const world = mode === 'pair' ? buildPair(SPACING) : buildFleet(COUNT, SPACING, 1_000_000);
const buildMs = performance.now() - tBuild0;
global.gc?.();
const rss1 = rss();

const nBlocks = world.blocks.length;
const rnd = mulberry32(99);
const lat = [];
let correct = 0;
const t0 = performance.now();
for (let q = 0; q < QUERIES; q++) {
  const i = Math.floor(rnd() * nBlocks);
  const axis = Math.floor(rnd() * 3);
  const value = Math.floor(rnd() * SIDE);
  const tq = performance.now();
  const slice = crossCheckSlice(world, i, axis, value);
  const markers = crossCheckMarkers(world, i);
  const block = world.blocks[i];
  const known = block.points[Math.floor(rnd() * block.points.length)];
  const wpt = [block.origin[0] + known[0], block.origin[1] + known[1], block.origin[2] + known[2]];
  const hit = crossCheckLocate(world, wpt[0], wpt[1], wpt[2]);
  const miss = crossCheckLocate(world, wpt[0] + 5000, wpt[1] + 5000, wpt[2] + 5000);
  lat.push(performance.now() - tq);
  if (slice.match && markers.match && hit.match && miss.match) correct++;
}
const totalMs = performance.now() - t0;
lat.sort((a, b) => a - b);
global.gc?.();
const rss2 = rss();

console.log(JSON.stringify({
  mode,
  count: nBlocks,
  spacing: SPACING,
  queries: QUERIES,
  buildMs: +buildMs.toFixed(1),
  queryTotalMs: +totalMs.toFixed(1),
  extraMiB: +(rss1 - rss0).toFixed(2),   // 装配世界带来的额外驻留
  retainedMiB: +(rss2 - rss0).toFixed(2), // 查询后仍驻留
  p50: percentile(lat, 50),
  p95: percentile(lat, 95),
  p99: percentile(lat, 99),
  max: lat[lat.length - 1],
  correct,
  mismatches: QUERIES - correct,
}));
