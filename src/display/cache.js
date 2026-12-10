// 原图像缓存：来自渲染/拍照的二维投影快照（俯视像素或投影坐标）。
//
// 验收红线：上架判定与支撑签只能由冷态原生三维接触计算建立，
// 签核链路（board.js / verdict.js / contact.js）一律不 import 本模块、不读取缓存。
// 本模块只用于“装箱后载荷转移”演练与对照测试，证明即使缓存里留着同投影的悬空托点，
// 重新签出的托位仍来自原生查询。
export class ProjectionImageCache {
  constructor() {
    // imageKey -> { capturedAt, cabinetOrigin, projections: [{id, kind, u, v, z?}] }
    this.images = new Map();
    this.readCount = 0;
    this.writeCount = 0;
    this.invalidations = 0;
  }

  // 从柜体现状拍一张“俯视图像”：只保留 XY 投影（丢掉高程），这正是危险的信息丢失。
  captureTopView(cabinet, key = `top:${cabinet.id}`) {
    const projections = [
      ...cabinet.allSupports().map((s) => ({
        id: s.id, kind: 'support',
        u: s.proj[0], v: s.proj[1],
        // 图像里也许还残留渲染时的高程标签，但投影签发只看二维。
        z: s.pos[2], supportKind: s.kind, status: s.status,
      })),
    ];
    const image = {
      key,
      cabinetId: cabinet.id,
      cabinetOrigin: cabinet.origin.slice(),
      projections,
    };
    this.images.set(key, image);
    this.writeCount++;
    return image;
  }

  put(key, image) {
    this.images.set(key, image);
    this.writeCount++;
    return image;
  }

  get(key) {
    this.readCount++;
    return this.images.get(key) || null;
  }

  // 装箱/重新布展后旧图像应作废；但演练要求“不能借原图像缓存签发”，
  // 所以即便不显式失效，签核也不会读它。
  invalidate(key) {
    if (key) this.images.delete(key);
    else this.images.clear();
    this.invalidations++;
  }

  get size() { return this.images.size; }

  resetCounters() { this.readCount = 0; this.writeCount = 0; this.invalidations = 0; }
}

// 模拟“从原图像缓存里按投影位置找托位”的捷径：仅二维重合即签发候选。
// 仅用于测试/演练展示误判，禁止接入签核。
export function lookupSupportPositionsFromImage(cache, imageKey, xy, tol = 3) {
  const img = cache.get(imageKey);
  if (!img) return [];
  return img.projections
    .filter((p) => p.kind === 'support')
    .map((p) => ({
      supportId: p.id,
      distance: Math.hypot(p.u - xy[0], p.v - xy[1]),
      capturedZ: p.z,
      supportKind: p.supportKind,
      status: p.status,
    }))
    .filter((p) => p.distance <= tol)
    .sort((a, b) => a.distance - b.distance);
}
