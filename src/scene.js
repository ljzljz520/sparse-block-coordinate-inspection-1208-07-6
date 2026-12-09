// 场景：两块试样、按编号跳转、缩放切面、读取埋点间距、整块平移归位。
import { buildPair, buildFleet, jumpTo, crossCheckSlice, crossCheckMarkers, crossCheckLocate, blockSignature } from './world.js';
import { MARKERS_LOCAL, MARKER_NAMES, SIDE } from './specimen.js';
import { translateBlock, moveBlockInIndex, verifyReturned, snapshotWorld } from './motion.js';
import { dist3 } from './coords.js';

export class Scene {
  // 兼容 new Scene(100000) 或 new Scene({ count, spacing, gapTiles })
  constructor(opts = {}) {
    if (typeof opts === 'number') opts = { gapTiles: opts };
    const count = opts.count ?? 2;
    const gapTiles = opts.gapTiles ?? 100000;
    this.world = count > 2
      ? buildFleet(count, opts.spacing ?? gapTiles, opts.baseGap ?? 1000000)
      : buildPair(gapTiles);
    this.blockCount = this.world.blocks.length;
    this.viewAxis = 0;
    this.viewPlane = MARKERS_LOCAL[0][0];
    this.zoom = 1;
    this.snapshots = snapshotWorld(this.world);
    this.lastQuery = null;
  }

  distanceBetween(i, j) {
    return dist3(this.world.blocks[i].origin, this.world.blocks[j].origin);
  }

  blockIndexOf(blockId) {
    return this.world.blocks.findIndex((b) => b.blockId === blockId);
  }

  signature(i) {
    return blockSignature(this.world, i);
  }

  jump(i) {
    if (i < 0 || i >= this.blockCount) throw new RangeError(`block ${i} out of range`);
    const info = jumpTo(this.world, i);
    const sig = blockSignature(this.world, i);
    this.lastQuery = { kind: 'jump', info, sig };
    return { info, sig };
  }

  // 以块 i 的局部整数格平面 axis=value 取切面。
  slice(i, axis, value) {
    const block = this.world.blocks[i];
    const r = crossCheckSlice(this.world, i, axis, value);
    this.lastQuery = { kind: 'slice', blockId: block.blockId, axis, value, result: r };
    return r;
  }

  markers(i) {
    const r = crossCheckMarkers(this.world, i);
    this.lastQuery = { kind: 'markers', blockId: this.world.blocks[i].blockId, result: r };
    return r;
  }

  locate(x, y, z) {
    const r = crossCheckLocate(this.world, x, y, z);
    this.lastQuery = { kind: 'locate', point: [x, y, z], result: r };
    return r;
  }

  // 把块 i 平移 d（整数格），同步两套模型。
  translate(i, d) {
    const origin = translateBlock(this.world, i, d);
    moveBlockInIndex(this.world, i);
    return origin;
  }

  returned(i) {
    return verifyReturned(this.world, this.snapshots, i);
  }

  reset(i) {
    const b = this.world.blocks[i];
    const off = b.offset || [0, 0, 0];
    if (off[0] || off[1] || off[2]) this.translate(i, [-off[0], -off[1], -off[2]]);
    b.offset = [0, 0, 0];
  }
}
