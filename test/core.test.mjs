import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pack, unpack, dist3, pairOrigins } from '../src/coords.js';
import { SIDE, MARKERS_LOCAL, volume, handedness, markerDistances, signedTetraVolume } from '../src/specimen.js';
import { buildPair, buildFleet, crossCheckSlice, crossCheckMarkers, crossCheckLocate, blockSignature, jumpTo } from '../src/world.js';
import { Scene } from '../src/scene.js';

test('坐标打包/解包在远端大整数上可逆', () => {
  const vals = [0, 1, -1, 100000, -100000, 200000, -300000, 1000000, -1000000, 2147483647, -2147483648];
  for (const x of vals) for (const y of vals) for (const z of vals) {
    const k = pack(x, y, z);
    const [rx, ry, rz] = unpack(k);
    assert.deepEqual([rx, ry, rz], [x, y, z]);
  }
});

test('体积为 32^3，四点埋点在手性与点距上平移不变', () => {
  assert.equal(volume(), 32768);
  assert.equal(SIDE ** 3, volume());
  const [a, b] = pairOrigins(100000);
  assert.deepEqual(markerDistances(a), markerDistances(b));
  assert.equal(handedness(a), handedness(b));
  assert.equal(handedness(a), 1);
  // 镜像负样本：手性应相反
  const mirrored = MARKERS_LOCAL.map(([x, y, z]) => [-x, y, z]);
  assert.equal(signedTetraVolume(mirrored[0], mirrored[1], mirrored[2], mirrored[3]) > 0 ? 1 : -1, -1);
});

test('两块试样相距十万格，世界原点距离 10 万量级', () => {
  const w = buildPair(100000);
  assert.deepEqual(w.origins[0], [0, 0, 0]);
  assert.deepEqual(w.origins[1], [100000, 200000, -300000]);
  assert.ok(dist3(w.origins[0], w.origins[1]) >= 100000);
});

test('切面：原生稀疏查询与局部整数格逐块查找逐点一致（含空切面）', () => {
  const w = buildPair(100000);
  for (let bi = 0; bi < 2; bi++) {
    for (let axis = 0; axis < 3; axis++) {
      for (let v = 0; v <= SIDE; v += 1) {
        const r = crossCheckSlice(w, bi, axis, v);
        assert.ok(r.match, `block ${bi} axis ${axis} v ${v}: ${JSON.stringify(r.diffs)}`);
        assert.equal(r.nativeCount, r.localCount);
      }
    }
  }
});

test('埋点距离：两块试样一致，且两种查询一致', () => {
  const w = buildPair(100000);
  const r0 = crossCheckMarkers(w, 0);
  const r1 = crossCheckMarkers(w, 1);
  assert.ok(r0.match && r1.match);
  assert.equal(r0.count, 4);
  const d0 = markerDistances(w.blocks[0].origin);
  const d1 = markerDistances(w.blocks[1].origin);
  d0.forEach((d, i) => assert.ok(Math.abs(d - d1[i]) < 1e-9));
});

test('归属格：命中与未命中两种实现一致', () => {
  const w = buildPair(100000);
  for (let bi = 0; bi < 2; bi++) {
    for (const p of w.blocks[bi].points) {
      const x = w.blocks[bi].origin[0] + p[0], y = w.blocks[bi].origin[1] + p[1], z = w.blocks[bi].origin[2] + p[2];
      const r = crossCheckLocate(w, x, y, z);
      assert.ok(r.match);
      assert.equal(r.local.blockId, w.blocks[bi].blockId);
    }
  }
  const miss = crossCheckLocate(w, w.blocks[0].origin[0] + 1, w.blocks[0].origin[1] + 1, w.blocks[0].origin[2] + 1000);
  assert.ok(miss.match);
  assert.equal(miss.local, null);
});

test('按编号跳转返回正确的块包围盒', () => {
  const w = buildPair(100000);
  const j0 = jumpTo(w, 0), j1 = jumpTo(w, 1);
  assert.deepEqual(j0.origin, [0, 0, 0]);
  assert.deepEqual(j1.origin, [100000, 200000, -300000]);
  assert.deepEqual(j0.box.max, [31, 31, 31]);
});

test('平移归位：移动后各点仍在“原格+净平移”，归位后回到原格', () => {
  const w = buildPair(100000);
  const s = new Scene(100000);
  const before = s.snapshots;
  // 把远端块拉开，再平移回来
  s.translate(1, [500000, -300000, 900000]);
  assert.ok(s.returned(1), '归位前应落在 原格+净平移');
  s.reset(1);
  assert.ok(s.returned(1), '归位后各点仍在原格');
  // 原始世界坐标仍可精确命中
  const r = s.locate(w.origins[1][0] + 3, w.origins[1][1] + 4, w.origins[1][2] + 5);
  assert.ok(r.match);
  assert.equal(r.local.blockId, 'far');
  // 净平移为零时，快照原点等于当前原点
  assert.deepEqual(s.world.blocks[1].origin, before['far'].origin);
});

test('4000 块舰队：随机块切面/距离/归属仍双实现一致', () => {
  const w = buildFleet(4000, 200000, 1000000);
  assert.equal(w.blocks.length, 4000);
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let q = 0; q < 200; q++) {
    const i = Math.floor(rnd() * 4000);
    const r = crossCheckSlice(w, i, Math.floor(rnd() * 3), Math.floor(rnd() * SIDE));
    assert.ok(r.match);
    assert.ok(crossCheckMarkers(w, i).match);
    const p = w.blocks[i].points[0];
    const rl = crossCheckLocate(w, w.blocks[i].origin[0] + p[0], w.blocks[i].origin[1] + p[1], w.blocks[i].origin[2] + p[2]);
    assert.ok(rl.match);
    assert.equal(rl.local.blockId, `b${i}`);
  }
});
