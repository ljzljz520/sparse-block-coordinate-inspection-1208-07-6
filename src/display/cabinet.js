// 展柜域模型：展柜 -> 层板 -> 托点；藏品模型 -> 底足；试摆 -> 柜内坐标足点。
// 所有几何坐标均为展柜局部毫米坐标；cabinet.origin 是展柜在世界中的基准点。
// 横向挪动展柜只改 origin，局部几何与全部稳定身份（藏品号/托位号/签号）不变。

export function createSupport({
  id, shelfId, pos, kind = 'fixed', movable = false, status = 'bearing',
  capacityKg = 60, note = '',
}) {
  if (!Array.isArray(pos) || pos.length !== 3) throw new Error(`托点 ${id} 需要 [x,y,z] 坐标`);
  return {
    id,
    shelfId,
    // 托点真正的承重点（三维接触点）。
    pos: [pos[0], pos[1], pos[2]],
    // 俯视投影位置；默认与承重点 XY 相同。悬空活动托点可被故意设成同投影、不同高程。
    proj: [pos[0], pos[1]],
    kind,              // fixed 固定托点 | adjustable 可调托点 | floating 悬空可活动托点
    movable,
    status,            // bearing 就位承托 | suspended 悬空未就位
    capacityKg,
    note,
  };
}

export function createShelf({ id, name, level, topZ, bounds, thickness = 40 }) {
  return {
    id, name, level,
    topZ, // 层板上表面高程：固定托点承重点 z = topZ
    thickness,
    bounds: { min: [bounds[0][0], bounds[0][1]], max: [bounds[1][0], bounds[1][1]] },
    supportIds: [],
  };
}

export function createArtifactModel({
  modelId, name, category = '藏品', weightKg, com, feet,
}) {
  return {
    modelId, name, category, weightKg,
    // 重心（模型局部，足尖接触面 z=0）；水平分量用于稳托几何判定。
    com: [com[0], com[1], com[2] ?? 0],
    feet: feet.map((f) => ({ footId: f.footId, p: [f.p[0], f.p[1], f.p[2] ?? 0] })),
  };
}

// 一次试摆：一件藏品在某候选层板上的实际底足位置（柜内局部坐标，已含摆放姿态）。
export function createPlacement({
  placementId, artifactId, modelId, shelfId, feet, pose = null,
}) {
  return {
    placementId,
    artifactId,
    modelId,
    shelfId,
    feet: feet.map((f) => ({ footId: f.footId, p: [f.p[0], f.p[1], f.p[2]] })),
    // 可选的摆放姿态（模型局部 -> 柜内局部），仅用于三视定位存档与追溯。
    pose: pose ? { origin: pose.origin.slice(), modelFeet: pose.modelFeet ? pose.modelFeet.map((p) => p.slice()) : null } : null,
  };
}

export class DisplayCabinet {
  constructor({ id, name, origin = [0, 0, 0], widthMm, depthMm, shelves = [] }) {
    this.id = id;
    this.name = name;
    this.origin = origin.slice(); // 世界坐标（mm）；平移展柜只动这里
    this.widthMm = widthMm;
    this.depthMm = depthMm;
    this.shelves = shelves;
    this.supportsById = new Map();
  }

  addShelf(shelf) {
    this.shelves.push(shelf);
    return shelf;
  }

  addSupport(support) {
    if (this.supportsById.has(support.id)) throw new Error(`重复托位编号 ${support.id}`);
    this.supportsById.set(support.id, support);
    const shelf = this.shelf(support.shelfId);
    if (shelf && !shelf.supportIds.includes(support.id)) shelf.supportIds.push(support.id);
    return support;
  }

  shelf(shelfId) {
    return this.shelves.find((s) => s.id === shelfId) || null;
  }

  support(id) {
    return this.supportsById.get(id) || null;
  }

  // 全部托位（逐托点穷查基准的遍历对象），顺序即装配顺序。
  allSupports() {
    return Array.from(this.supportsById.values());
  }

  get supportCount() {
    return this.supportsById.size;
  }

  // 展柜整体横向/任意平移：只改世界原点，柜内局部几何与编号不变。
  translate(delta) {
    this.origin = [this.origin[0] + delta[0], this.origin[1] + delta[1], this.origin[2] + delta[2]];
    return this.origin.slice();
  }

  // 托点世界坐标（原点 + 局部承重点）。
  worldPos(support) {
    return [this.origin[0] + support.pos[0], this.origin[1] + support.pos[1], this.origin[2] + support.pos[2]];
  }

  worldFoot(footPos) {
    return [this.origin[0] + footPos[0], this.origin[1] + footPos[1], this.origin[2] + footPos[2]];
  }

  // 移动/调整一支活动托点（冷态几何变更后必须重建空间索引再查）。
  moveSupport(supportId, pos, patch = {}) {
    const s = this.support(supportId);
    if (!s) throw new Error(`未知托点 ${supportId}`);
    s.pos = [pos[0], pos[1], pos[2]];
    if (patch.proj) s.proj = [patch.proj[0], patch.proj[1]];
    if (patch.status) s.status = patch.status;
    if (patch.kind) s.kind = patch.kind;
    return s;
  }

  toJSON() {
    return {
      id: this.id, name: this.name, origin: this.origin.slice(),
      widthMm: this.widthMm, depthMm: this.depthMm,
      shelves: this.shelves.map((s) => ({ ...s })),
      supports: this.allSupports().map((s) => ({ ...s, pos: s.pos.slice(), proj: s.proj.slice() })),
    };
  }
}
