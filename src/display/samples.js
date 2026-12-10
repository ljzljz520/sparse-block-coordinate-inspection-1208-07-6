// 实摆底样数据装配：
//  - buildDemoCabinet：主展柜，四层板、规则托点网格，托架 A 上另加一支
//    “悬空可活动托点”，其俯视投影与真承重点完全相同、高程错开 60mm；
//  - buildBaseCases：三种情况各 12 件（三点稳托 / 只有两点着托 / 隔层悬空），
//    每件都带构造期的预期接触托位与判定（独立于查询实现的构造 oracle）；
//  - buildStressCabinet / buildStressCases：一万托位 / 800 试摆性能场景。
import {
  DisplayCabinet, createShelf, createSupport, createArtifactModel, createPlacement,
} from './cabinet.js';

export const SHELF_TOPS = { 1: 300, 2: 1200, 3: 2100, 4: 3000 };
export const SHELF_ID = (level) => `SH-L${level}`;

const GRID_X0 = 200;
const GRID_Y0 = 200;
const GRID_STEP = 200;
const GRID_CX_MAX = 30; // x = 200 .. 6200
const GRID_CY_MAX = 4;  // y = 200 .. 1000

export function gridXY(cx, cy) {
  return [GRID_X0 + GRID_STEP * cx, GRID_Y0 + GRID_STEP * cy];
}

export function gridSupportId(level, cx, cy) {
  return `S-L${level}-${String(cx).padStart(2, '0')}-${cy}`;
}

function gridCellOf(x, y) {
  return [Math.round((x - GRID_X0) / GRID_STEP), Math.round((y - GRID_Y0) / GRID_STEP)];
}

// ---------- 藏品型号目录（足尖接触面局部 z=0） ----------

function feetOf(pairs) {
  return pairs.map((p, i) => ({ footId: `F${i + 1}`, p: [p[0], p[1], p[2] ?? 0] }));
}

export const MODELS = [
  createArtifactModel({
    modelId: 'MV-01', name: '青花缠枝莲纹瓶', category: '瓷器', weightKg: 18.6,
    com: [200, 133.3333333333, 260],
    feet: feetOf([[0, 0], [400, 0], [200, 400]]),
  }),
  createArtifactModel({
    modelId: 'MV-02', name: '铜鎏金三足鼎', category: '青铜器', weightKg: 24.2,
    com: [333.3333333333, 133.3333333333, 420],
    feet: feetOf([[0, 0], [600, 0], [400, 400]]),
  }),
  createArtifactModel({
    modelId: 'MV-03', name: '粉彩人物瓷板（三足座）', category: '瓷器', weightKg: 15.8,
    com: [133.3333333333, 133.3333333333, 300],
    feet: feetOf([[0, 0], [400, 0], [0, 400]]),
  }),
  createArtifactModel({
    modelId: 'MV-04', name: '青玉琮（带三足座）', category: '玉器', weightKg: 9.7,
    com: [66.6666666667, 66.6666666667, 180],
    feet: feetOf([[0, 0], [200, 0], [0, 200]]),
  }),
  createArtifactModel({
    modelId: 'MV-05', name: '青铜甗', category: '青铜器', weightKg: 31.5,
    com: [400, 133.3333333333, 520],
    feet: feetOf([[0, 0], [800, 0], [400, 400]]),
  }),
  createArtifactModel({
    modelId: 'MV-06', name: '珐琅彩碗（三足托）', category: '瓷器', weightKg: 7.4,
    com: [333.3333333333, 133.3333333333, 160],
    feet: feetOf([[0, 0], [400, 0], [600, 400]]),
  }),
  createArtifactModel({
    modelId: 'MV-07', name: '白釉观音像（三足座）', category: '瓷器', weightKg: 22.1,
    com: [133.3333333333, 133.3333333333, 640],
    feet: feetOf([[0, 0], [200, 0], [200, 400]]),
  }),
  createArtifactModel({
    modelId: 'MV-08', name: '黑漆描金长方匣', category: '漆器', weightKg: 13.9,
    com: [266.6666666667, 133.3333333333, 210],
    feet: feetOf([[0, 0], [600, 0], [200, 400]]),
  }),
  createArtifactModel({
    modelId: 'MV-09', name: '紫砂大壶（三足）', category: '陶器', weightKg: 6.8,
    com: [200, 66.6666666667, 190],
    feet: feetOf([[0, 0], [400, 0], [200, 200]]),
  }),
  // 两点着托组使用的型号：前两足落在 200mm 网格上，第三足为不规则真实底足。
  createArtifactModel({
    modelId: 'MP-01', name: '青瓷莲瓣纹尊', category: '瓷器', weightKg: 12.4,
    com: [190, 122.3333333333, 240],
    feet: feetOf([[0, 0], [400, 0], [173, 367]]),
  }),
  createArtifactModel({
    modelId: 'MP-02', name: '灰陶彩绘三足盘', category: '陶器', weightKg: 10.2,
    com: [295.6666666667, 81, 150],
    feet: feetOf([[0, 0], [600, 0], [287, 243]]),
  }),
  createArtifactModel({
    modelId: 'MP-03', name: '石砚（双足+斜撑）', category: '石器', weightKg: 16.0,
    com: [186, 47.3333333333, 90],
    feet: feetOf([[0, 0], [400, 0], [158, 142]]),
  }),
  createArtifactModel({
    modelId: 'MP-04', name: '铜错银犀形镇', category: '青铜器', weightKg: 8.9,
    com: [97, 103, 120],
    feet: feetOf([[0, 0], [200, 0], [91, 309]]),
  }),
  createArtifactModel({
    modelId: 'MP-05', name: '木雕金漆佛像', category: '木雕', weightKg: 14.6,
    com: [404, 119.3333333333, 480],
    feet: feetOf([[0, 0], [800, 0], [412, 358]]),
  }),
  createArtifactModel({
    modelId: 'MP-06', name: '玻璃料器双耳瓶', category: '料器', weightKg: 5.3,
    com: [200, 45.6666666667, 330],
    feet: feetOf([[0, 0], [400, 0], [200, 137]]),
  }),
];

export const MODEL_BY_ID = Object.fromEntries(MODELS.map((m) => [m.modelId, m]));

// ---------- 主展柜 ----------

export const BRACKET_REAL_ID = 'S-BRK-A-LOAD';
export const BRACKET_FLOAT_ID = 'S-BRK-A-FLOAT';
export const BRACKET_XY = [5300, 700];
export const BRACKET_SHELF = 'SH-L2';
export const BRACKET_REAL_Z = SHELF_TOPS[2];       // 1200：真承重点与层板同高
export const BRACKET_FLOAT_Z = 1260;                 // 悬空活动托点高 60mm，投影相同

export function buildDemoCabinet() {
  const cabinet = new DisplayCabinet({
    id: 'C-DEMO', name: '主展柜 A（四层板 + 托架 A）',
    origin: [0, 0, 0], widthMm: 6400, depthMm: 1200,
  });
  for (let level = 1; level <= 4; level++) {
    const shelf = createShelf({
      id: SHELF_ID(level),
      name: `第 ${level} 层板（台面 z=${SHELF_TOPS[level]}mm）`,
      level, topZ: SHELF_TOPS[level],
      bounds: [[100, 100], [6300, 1100]],
    });
    cabinet.addShelf(shelf);
    for (let cx = 0; cx <= GRID_CX_MAX; cx++) {
      for (let cy = 0; cy <= GRID_CY_MAX; cy++) {
        const [x, y] = gridXY(cx, cy);
        cabinet.addSupport(createSupport({
          id: gridSupportId(level, cx, cy),
          shelfId: shelf.id,
          pos: [x, y, SHELF_TOPS[level]],
          kind: 'fixed',
        }));
      }
    }
  }
  // 托架 A：真承重点 + 一支悬空的可活动托点（同投影、不同高程）。
  cabinet.addSupport(createSupport({
    id: BRACKET_REAL_ID, shelfId: BRACKET_SHELF,
    pos: [BRACKET_XY[0], BRACKET_XY[1], BRACKET_REAL_Z],
    kind: 'adjustable', movable: true, status: 'bearing', capacityKg: 80,
    note: '托架 A 真承重点',
  }));
  cabinet.addSupport(createSupport({
    id: BRACKET_FLOAT_ID, shelfId: BRACKET_SHELF,
    pos: [BRACKET_XY[0], BRACKET_XY[1], BRACKET_FLOAT_Z],
    proj: [BRACKET_XY[0], BRACKET_XY[1]],
    kind: 'floating', movable: true, status: 'suspended', capacityKg: 0,
    note: '托架 A 悬空可活动托点：投影与真承重点相同，高程错开 60mm',
  }));
  return cabinet;
}

// ---------- 36 件实摆底样 ----------

function makeCase({
  caseId, scenario, scenarioLabel, artifactId, modelId, level, shelfId,
  feet, expectation, weighing, note = '', comCabinet = null,
}) {
  const model = MODEL_BY_ID[modelId];
  if (!model) throw new Error(`未知型号 ${modelId}`);
  const placement = createPlacement({
    placementId: `PL-${caseId}`,
    artifactId,
    modelId,
    shelfId: shelfId || SHELF_ID(level),
    feet,
  });
  return {
    caseId, scenario, scenarioLabel,
    artifact: {
      artifactId, modelId, name: model.name, category: model.category, weightKg: model.weightKg,
    },
    model,
    placement,
    // 重心在展柜局部坐标系中的 XY（随摆放姿态落位）；无接触判定时可为 null。
    comCabinet,
    expectation,
    weighing: weighing || { scaleKg: model.weightKg },
    note,
  };
}

// 三点稳托：型号三足精确落到同层三个网格托点，重心在三角形内。
function stableCase(n, spec) {
  const { modelId, level, cx, cy, dup = false, note = '' } = spec;
  const model = MODEL_BY_ID[modelId];
  const [ax, ay] = gridXY(cx, cy);
  const f0 = model.feet[0].p;
  // 摆放姿态平移 t：让型号 F1（局部 f0）落到锚点网格托点 [ax,ay,T]。
  const t = [ax - f0[0], ay - f0[1], SHELF_TOPS[level] - f0[2]];
  const feet = model.feet.map((f) => ({ footId: f.footId, p: [t[0] + f.p[0], t[1] + f.p[1], t[2] + f.p[2]] }));
  const contactSupportIds = model.feet.map((f) => {
    const p = [t[0] + f.p[0], t[1] + f.p[1]];
    const [dcx, dcy] = gridCellOf(p[0], p[1]);
    return gridSupportId(level, dcx, dcy);
  });
  const num = String(n).padStart(2, '0');
  return makeCase({
    caseId: `BASE-3P-${num}`,
    scenario: 'three_point', scenarioLabel: '三点稳托',
    artifactId: `ART-3P-${num}`,
    modelId, level,
    feet,
    comCabinet: [t[0] + model.com[0], t[1] + model.com[1]],
    expectation: {
      verdict: 'stable-three', decision: 'approved',
      contactSupportIds, contactCount: 3, reasonCode: 'stable-triangle',
      duplicateOf: dup ? 'ART-3P-02' : null,
    },
    note: dup ? `${note}（与 BASE-3P-02 为同款藏品，两件分置一层板左右两端，中间隔约 5.4m 空柜）` : note,
  });
}

// 只有两点着托：F1/F2 精确落网格托点，第三足为不规则底足（离最近托点 > 40mm）。
function twoPointCase(n, spec) {
  const { modelId, level, cx, cy, note = '' } = spec;
  const model = MODEL_BY_ID[modelId];
  const [ax, ay] = gridXY(cx, cy);
  const f0 = model.feet[0].p;
  const t = [ax - f0[0], ay - f0[1], SHELF_TOPS[level] - f0[2]];
  const feet = model.feet.map((f) => ({ footId: f.footId, p: [t[0] + f.p[0], t[1] + f.p[1], t[2] + f.p[2]] }));
  const contactSupportIds = [0, 1].map((fi) => {
    const p = feet[fi].p;
    const [dcx, dcy] = gridCellOf(p[0], p[1]);
    return gridSupportId(level, dcx, dcy);
  });
  const num = String(n).padStart(2, '0');
  return makeCase({
    caseId: `BASE-2P-${num}`,
    scenario: 'two_point', scenarioLabel: '只有两点着托',
    artifactId: `ART-2P-${num}`,
    modelId, level,
    feet,
    comCabinet: [t[0] + model.com[0], t[1] + model.com[1]],
    expectation: {
      verdict: 'two-point', decision: 'rejected',
      contactSupportIds, contactCount: 2, reasonCode: 'two-contacts',
    },
    note,
  });
}

function suspendedCase(n, spec) {
  const num = String(n).padStart(2, '0');
  return makeCase({
    caseId: `BASE-SP-${num}`,
    scenario: 'suspended', scenarioLabel: '隔层悬空',
    artifactId: `ART-SP-${num}`,
    modelId: spec.modelId,
    shelfId: spec.shelfId,
    feet: spec.feet.map((p, i) => ({ footId: `F${i + 1}`, p })),
    expectation: {
      verdict: 'suspended', decision: 'rejected',
      contactSupportIds: [], contactCount: 0,
      reasonCode: spec.reasonCode,
    },
    note: spec.note || '',
  });
}

// 三点稳托 12 件：01/02 为同款 MV-01，分置一层板左右两端（相距约 5.4m 空柜）。
const STABLE_PLAN = [
  { modelId: 'MV-01', level: 1, cx: 1, cy: 1, dup: true, note: '同款青花瓶·左端' },
  { modelId: 'MV-01', level: 1, cx: 28, cy: 1, dup: true, note: '同款青花瓶·右端' },
  { modelId: 'MV-02', level: 2, cx: 2, cy: 0 },
  { modelId: 'MV-03', level: 2, cx: 10, cy: 0 },
  { modelId: 'MV-04', level: 2, cx: 18, cy: 2 },
  { modelId: 'MV-05', level: 3, cx: 1, cy: 0 },
  { modelId: 'MV-06', level: 3, cx: 8, cy: 1 },
  { modelId: 'MV-07', level: 3, cx: 16, cy: 0 },
  { modelId: 'MV-08', level: 4, cx: 3, cy: 1 },
  { modelId: 'MV-09', level: 4, cx: 12, cy: 2 },
  { modelId: 'MV-02', level: 4, cx: 20, cy: 0 },
  { modelId: 'MV-05', level: 4, cx: 24, cy: 1 },
];

const TWO_POINT_PLAN = [
  { modelId: 'MP-01', level: 1, cx: 4, cy: 1 },
  { modelId: 'MP-02', level: 1, cx: 12, cy: 2 },
  // 03 为托架对照件：F1 精确压在托架真承重点上，同投影悬空托点高 60mm 不得被签。
  null,
  { modelId: 'MP-03', level: 2, cx: 14, cy: 3 },
  { modelId: 'MP-04', level: 3, cx: 6, cy: 0 },
  { modelId: 'MP-05', level: 3, cx: 10, cy: 1 },
  { modelId: 'MP-06', level: 3, cx: 20, cy: 2 },
  { modelId: 'MP-01', level: 4, cx: 2, cy: 1 },
  { modelId: 'MP-02', level: 4, cx: 10, cy: 3 },
  { modelId: 'MP-03', level: 1, cx: 20, cy: 0 },
  { modelId: 'MP-04', level: 2, cx: 24, cy: 0 },
  { modelId: 'MP-05', level: 4, cx: 22, cy: 1 },
];

function bracketTwoPointCase(n) {
  const num = String(n).padStart(2, '0');
  const feet = [
    { footId: 'F1', p: [BRACKET_XY[0], BRACKET_XY[1], BRACKET_REAL_Z] }, // 真承重点 gap=0
    { footId: 'F2', p: [5400, 800, BRACKET_REAL_Z] },                      // S-L2-26-03
    { footId: 'F3', p: [5150, 650, BRACKET_REAL_Z] },                       // 离最近托点 ~71mm
  ];
  return makeCase({
    caseId: `BASE-2P-${num}`,
    scenario: 'two_point', scenarioLabel: '只有两点着托',
    artifactId: `ART-2P-${num}`,
    modelId: 'MP-03', shelfId: BRACKET_SHELF,
    feet,
    expectation: {
      verdict: 'two-point', decision: 'rejected',
      contactSupportIds: [BRACKET_REAL_ID, gridSupportId(2, 26, 3)],
      contactCount: 2, reasonCode: 'two-contacts',
      forbiddenSupportIds: [BRACKET_FLOAT_ID],
    },
    note: 'F1 压托架真承重点；同投影的悬空活动托点高 60mm，原生三维查询不得计入',
  });
}

// 隔层悬空 12 件：
//  01-04 足点 XY 与网格托点精确对齐，但高程落在相邻两层板之间（隔层）；
//  05-08 投影对齐、整体抬离本层板；
//  09-10 正对托架同投影双托点，但足点高程错开（图像缓存陷阱）；
//  11-12 落在柜端无托点空 bay（水平远离所有托位）。
const SUSPENDED_SPECS = [
  { modelId: 'MV-01', shelfId: 'SH-L2', reasonCode: 'height-gap', note: '足点位于 L1/L2? 实为 L2 台面与 L3 之间隔层 z=1650',
    feet: [[1400, 400, 1650], [1800, 400, 1650], [1600, 800, 1650]] },
  { modelId: 'MV-02', shelfId: 'SH-L3', reasonCode: 'height-gap', note: '足点 z=1650 悬在 L2(1200) 与 L3(2100) 隔层之间',
    feet: [[1000, 200, 1650], [1600, 200, 1650], [1400, 600, 1650]] },
  { modelId: 'MV-03', shelfId: 'SH-L1', reasonCode: 'height-gap', note: '足点 z=750 悬在 L1(300) 与 L2(1200) 隔层之间',
    feet: [[2200, 400, 750], [2600, 400, 750], [2200, 600, 750]] },
  { modelId: 'MV-04', shelfId: 'SH-L3', reasonCode: 'height-gap', note: '足点 z=2550 悬在 L3(2100) 与 L4(3000) 隔层之间',
    feet: [[3800, 600, 2550], [4000, 600, 2550], [3800, 800, 2550]] },
  { modelId: 'MV-01', shelfId: 'SH-L1', reasonCode: 'height-gap', note: '投影与一层网格对齐，整体抬高 250mm',
    feet: [[3400, 400, 550], [3800, 400, 550], [3600, 800, 550]] },
  { modelId: 'MV-02', shelfId: 'SH-L2', reasonCode: 'height-gap', note: '投影与二层网格对齐，整体抬高 180mm',
    feet: [[1800, 600, 1380], [2400, 600, 1380], [2200, 1000, 1380]] },
  { modelId: 'MV-06', shelfId: 'SH-L3', reasonCode: 'height-gap', note: '投影与三层网格对齐，整体抬高 220mm',
    feet: [[4600, 400, 2320], [5000, 400, 2320], [5200, 800, 2320]] },
  { modelId: 'MV-05', shelfId: 'SH-L4', reasonCode: 'height-gap', note: '投影与四层网格对齐，整体抬高 260mm',
    feet: [[600, 200, 3260], [1400, 200, 3260], [1000, 600, 3260]] },
  { modelId: 'MV-03', shelfId: BRACKET_SHELF, reasonCode: 'projection-trap', note: '一足正对托架同投影双托点，z=1450 高于真点 250/悬点 190mm',
    feet: [[5300, 700, 1450], [5700, 700, 1450], [5500, 900, 1450]] },
  { modelId: 'MV-04', shelfId: BRACKET_SHELF, reasonCode: 'projection-trap', note: '一足正对托架同投影双托点，z=1300 与两托点均错开 >40mm',
    feet: [[5300, 700, 1300], [5500, 500, 1300], [5100, 500, 1300]] },
  { modelId: 'MV-09', shelfId: 'SH-L1', reasonCode: 'empty-bay', note: '位于展柜右端无托点空 bay，最近托位水平距离 >140mm',
    feet: [[6360, 300, 300], [6360, 700, 300], [6300, 500, 300]] },
  { modelId: 'MV-04', shelfId: 'SH-L3', reasonCode: 'empty-bay', note: '位于展柜左端无托点空 bay，最近托位水平距离 >140mm',
    feet: [[40, 300, 2100], [40, 700, 2100], [100, 500, 2100]] },
];

export function buildBaseCases() {
  const cases = [];
  STABLE_PLAN.forEach((spec, i) => cases.push(stableCase(i + 1, spec)));
  TWO_POINT_PLAN.forEach((spec, i) => {
    const n = i + 1;
    cases.push(spec === null ? bracketTwoPointCase(n) : twoPointCase(n, spec));
  });
  SUSPENDED_SPECS.forEach((spec, i) => cases.push(suspendedCase(i + 1, spec)));
  return cases;
}

export function scenarioCounts(cases = buildBaseCases()) {
  const counts = { three_point: 0, two_point: 0, suspended: 0 };
  for (const c of cases) counts[c.scenario]++;
  return counts;
}

// 同款远隔对验：取两件同款 MV-01 底样（BASE-3P-01/02）作为同一展柜内同时实摆，
// 它们在一层板左右两端、 footprint 互不重叠。
export function buildDuplicatePairCases(baseCases = buildBaseCases()) {
  return [baseCases[0], baseCases[1]];
}

// ---------- 万托位 / 800 试摆性能场景 ----------

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildStressCabinet(targetCount = 10000) {
  const perShelf = 1000; // 100 列 x 10 行
  const shelfCount = Math.ceil(targetCount / perShelf);
  const cabinet = new DisplayCabinet({
    id: 'C-STRESS', name: `万托位压力展柜（目标 ${targetCount} 托位）`,
    origin: [0, 0, 0], widthMm: 6000, depthMm: 1000,
  });
  let added = 0;
  for (let l = 0; l < shelfCount; l++) {
    const topZ = 200 + l * 800;
    const shelf = createShelf({
      id: `SH-S${l + 1}`, name: `压力层板 ${l + 1}`, level: l + 1,
      topZ, bounds: [[0, 0], [6000, 1000]],
    });
    cabinet.addShelf(shelf);
    for (let c = 0; c < 100 && added < targetCount; c++) {
      for (let r = 0; r < 10 && added < targetCount; r++) {
        const x = 100 + c * 59;
        const y = 100 + r * 90;
        cabinet.addSupport(createSupport({
          id: `S-S${l + 1}-${String(c).padStart(3, '0')}-${r}`,
          shelfId: shelf.id, pos: [x, y, topZ], kind: 'fixed',
        }));
        added++;
      }
    }
  }
  return cabinet;
}

function stressModel(i, com) {
  return createArtifactModel({
    modelId: `M-STRESS-${i % 8}`,
    name: `压力试摆藏品 ${i + 1}`,
    category: '试摆',
    weightKg: 10 + (i % 20) + (i % 7) * 0.3,
    com: [com[0], com[1], 200],
    feet: [
      { footId: 'F1', p: [0, 0, 0] },
      { footId: 'F2', p: [1, 0, 0] },
      { footId: 'F3', p: [0, 1, 0] },
    ],
  });
}

// 800 件试摆：约 60% 三点稳托、20% 两点、20% 隔层悬空（按 i%10 固定分布，种子可复现）。
export function buildStressCases(cabinet, count = 800, seed = 20261210) {
  const rnd = mulberry32(seed);
  const cases = [];
  const shelves = cabinet.shelves;
  for (let i = 0; i < count; i++) {
    const kind = i % 10;
    const shelf = shelves[Math.floor(rnd() * shelves.length)];
    const supports = shelf.supportIds.map((id) => cabinet.support(id));
    const pick = () => supports[Math.floor(rnd() * supports.length)];
    const artifactId = `ART-STRESS-${String(i + 1).padStart(4, '0')}`;
    let feet;
    let com;
    let scenario;
    if (kind <= 5) {
      const s0 = pick();
      let s1 = pick();
      let s2 = pick();
      let guard = 0;
      while (s1.id === s0.id && guard++ < 20) s1 = pick();
      guard = 0;
      while ((s2.id === s0.id || s2.id === s1.id) && guard++ < 20) s2 = pick();
      // 保证三托点非共线：必要时换 s2。
      let area = Math.abs(
        (s1.pos[0] - s0.pos[0]) * (s2.pos[1] - s0.pos[1]) -
        (s1.pos[1] - s0.pos[1]) * (s2.pos[0] - s0.pos[0]),
      );
      guard = 0;
      while (area < 1e4 && guard++ < 30) {
        s2 = pick();
        area = Math.abs(
          (s1.pos[0] - s0.pos[0]) * (s2.pos[1] - s0.pos[1]) -
          (s1.pos[1] - s0.pos[1]) * (s2.pos[0] - s0.pos[0]),
        );
      }
      feet = [
        { footId: 'F1', p: s0.pos.slice() },
        { footId: 'F2', p: s1.pos.slice() },
        { footId: 'F3', p: s2.pos.slice() },
      ];
      com = [(s0.pos[0] + s1.pos[0] + s2.pos[0]) / 3, (s0.pos[1] + s1.pos[1] + s2.pos[1]) / 3];
      scenario = 'three_point';
    } else if (kind <= 7) {
      const s0 = pick();
      let s1 = pick();
      let guard = 0;
      while (s1.id === s0.id && guard++ < 20) s1 = pick();
      feet = [
        { footId: 'F1', p: s0.pos.slice() },
        { footId: 'F2', p: s1.pos.slice() },
        { footId: 'F3', p: [s0.pos[0] + 37.7, s0.pos[1] + 53.3, s0.pos[2]] },
      ];
      com = [s0.pos[0] + 12, s0.pos[1] + 17];
      scenario = 'two_point';
    } else {
      const s0 = pick(), s1 = pick(), s2 = pick();
      const z = shelf.topZ + 300;
      feet = [
        { footId: 'F1', p: [s0.pos[0], s0.pos[1], z] },
        { footId: 'F2', p: [s1.pos[0], s1.pos[1], z] },
        { footId: 'F3', p: [s2.pos[0], s2.pos[1], z] },
      ];
      com = [s0.pos[0], s0.pos[1]];
      scenario = 'suspended';
    }
    const model = stressModel(i, com);
    const placement = createPlacement({
      placementId: `PL-STRESS-${String(i + 1).padStart(4, '0')}`,
      artifactId, modelId: model.modelId, shelfId: shelf.id, feet,
    });
    cases.push({
      caseId: `STRESS-${String(i + 1).padStart(4, '0')}`,
      scenario, scenarioLabel: scenario === 'three_point' ? '三点稳托' : scenario === 'two_point' ? '只有两点着托' : '隔层悬空',
      artifact: { artifactId, modelId: model.modelId, name: model.name, weightKg: model.weightKg },
      model, placement,
      comCabinet: com,
      expectation: null,
      weighing: { scaleKg: model.weightKg },
    });
  }
  return cases;
}
