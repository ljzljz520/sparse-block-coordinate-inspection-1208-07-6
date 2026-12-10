// 展柜三维画布：柜内局部毫米坐标的正交斜投影渲染。
// 职责：画四层板/全部托点；把焦点底样的“真实吃上力”接触点、足点三角形、
// 重心、间隙连线画出来；同投影悬空活动托点用琥珀色空心点 + 竖直投影连线单列。
// 相机始终使用展柜局部坐标（平移展柜只改 cabinet.origin，画面几何不变），
// focusSample 把镜头直接送到某件底样所在的正确层板。
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function createCabinetView(stage) {
  const canvas = document.createElement('canvas');
  canvas.className = 'cab-canvas';
  stage.appendChild(canvas);
  const ctx = canvas.getContext('2d');

  const cam = {
    yaw: -0.62,
    pitch: 0.46,
    zoom: 1,
    target: [3200, 600, 1500],
    frameR: 3800,
  };
  let cabinet = null;
  let focus = null; // { items: [{ row, accent }], title }
  let W = 0, H = 0, dpr = 1;

  const ACCENTS = ['#5ad48a', '#63d2ff', '#c792ff'];
  const COL = {
    dimSupport: 'rgba(150,165,180,.45)',
    shelfStroke: 'rgba(135,148,163,.30)',
    shelfFill: 'rgba(120,150,180,.045)',
    focusShelf: '#63d2ff',
    decoy: '#ffb454',
    foot: '#ffd166',
    bad: '#ff6b6b',
    ink: '#d7dde5',
    dim: '#8794a3',
  };

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = stage.clientWidth;
    H = stage.clientHeight;
    if (!W || !H) return;
    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }

  // 正交斜投影：x 柜长 / y 柜深 / z 竖直。
  function project(p) {
    const dx = p[0] - cam.target[0];
    const dy = p[1] - cam.target[1];
    const dz = p[2] - cam.target[2];
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
    const x1 = cy * dx - sy * dy;
    const y1 = sy * dx + cy * dy;
    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    const v = cp * dz - sp * y1;   // 屏幕竖直分量（向上为正）
    const depth = sp * dz + cp * y1;
    const fit = (0.46 * Math.min(W, H)) / cam.frameR;
    const s = fit * cam.zoom;
    return [W / 2 + x1 * s, H / 2 - v * s, depth, s];
  }

  function setCabinet(c) {
    cabinet = c;
    fitAll();
  }

  function fitAll() {
    focus = null;
    cam.target = [cabinet.widthMm / 2, cabinet.depthMm / 2, 1650];
    cam.frameR = Math.hypot(cabinet.widthMm / 2, cabinet.depthMm / 2, 1750) + 120;
    cam.zoom = 1;
    draw();
  }

  // rows: AcceptanceBoard 的 row 数组（1 件焦点，或同款对验 2 件）。
  function showRows(rows, opts = {}) {
    if (!rows || !rows.length) return fitAll();
    focus = {
      items: rows.map((row, i) => ({ row, accent: ACCENTS[i % ACCENTS.length] })),
      title: opts.title || '',
    };
    const pts = [];
    const shelfIds = new Set();
    for (const item of focus.items) {
      const c = item.row.case;
      shelfIds.add(c.placement.shelfId);
      for (const f of c.placement.feet) pts.push(f.p);
      for (const ct of item.row.evaluation.contacts) pts.push(ct.supportPos);
      const diag = item.row.evaluation.diagnosis;
      if (diag) for (const pf of diag.perFoot) for (const a of pf.aligned) {
        const s = cabinet.support(a.supportId);
        if (s) pts.push(s.pos);
      }
    }
    const c0 = pts.reduce((a, p) => [a[0] + p[0], a[1] + p[1], a[2] + p[2]], [0, 0, 0]).map((v) => v / pts.length);
    cam.target = c0;
    let r = 260;
    for (const p of pts) r = Math.max(r, Math.hypot(p[0] - c0[0], p[1] - c0[1], p[2] - c0[2]));
    // 单件焦点：镜头贴近摆放区域并保留约 1m 层板上下文；同款对验：容纳 5.4m 跨距。
    cam.frameR = opts.pair ? Math.max(r + 220, 2400) : Math.max(r + 240, 1000);
    cam.zoom = 1;
    draw();
  }

  function draw() {
    if (!W || !H || !cabinet) return;
    ctx.clearRect(0, 0, W, H);
    drawCabinetFrame();
    for (const shelf of cabinet.shelves) drawShelf(shelf, isFocusShelf(shelf.id));
    drawSupports();
    drawDecoy();
    if (focus) for (const item of focus.items) drawPlacement(item);
    if (focus && focus.items.length === 2) drawPairGap();
    drawHud();
  }

  function isFocusShelf(id) {
    return focus && focus.items.some((it) => it.row.case.placement.shelfId === id);
  }

  function drawCabinetFrame() {
    const w = cabinet.widthMm, d = cabinet.depthMm, hTop = 3350;
    const corners = [
      [0, 0, 0], [w, 0, 0], [w, d, 0], [0, d, 0],
      [0, 0, hTop], [w, 0, hTop], [w, d, hTop], [0, d, hTop],
    ].map(project);
    ctx.strokeStyle = 'rgba(135,148,163,.22)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 5]);
    const edges = [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]];
    for (const [a, b] of edges) line2(corners[a], corners[b]);
    ctx.setLineDash([]);
  }

  function drawShelf(shelf, focused) {
    const { min, max } = shelf.bounds;
    const t = shelf.topZ, th = shelf.thickness || 40;
    const top = [
      project([min[0], min[1], t]), project([max[0], min[1], t]),
      project([max[0], max[1], t]), project([min[0], max[1], t]),
    ];
    const bot = [
      project([min[0], min[1], t - th]), project([max[0], min[1], t - th]),
      project([max[0], max[1], t - th]), project([min[0], max[1], t - th]),
    ];
    // 板厚侧面
    ctx.beginPath();
    ctx.moveTo(bot[0][0], bot[0][1]);
    for (let i = 1; i < 4; i++) ctx.lineTo(bot[i][0], bot[i][1]);
    ctx.closePath();
    ctx.fillStyle = 'rgba(40,52,66,.55)';
    ctx.fill();
    // 上表面
    ctx.beginPath();
    ctx.moveTo(top[0][0], top[0][1]);
    for (let i = 1; i < 4; i++) ctx.lineTo(top[i][0], top[i][1]);
    ctx.closePath();
    ctx.fillStyle = focused ? 'rgba(99,210,255,.10)' : COL.shelfFill;
    ctx.fill();
    ctx.strokeStyle = focused ? COL.focusShelf : COL.shelfStroke;
    ctx.lineWidth = focused ? 2 : 1;
    ctx.stroke();
    // 前边缘加重
    line2(top[1], top[2], focused ? 'rgba(99,210,255,.9)' : 'rgba(135,148,163,.45)', focused ? 2 : 1);
    const lp = project([min[0] + 30, max[1] - 10, t + 26]);
    text(shelf.name, lp[0], lp[1], focused ? COL.focusShelf : COL.dim, 11, focused ? 'bold' : 'normal');
  }

  function drawSupports() {
    const contactIds = new Set();
    const focusShelfIds = new Set();
    if (focus) for (const it of focus.items) {
      for (const c of it.row.evaluation.contacts) contactIds.add(c.supportId);
      focusShelfIds.add(it.row.case.placement.shelfId);
    }
    for (const s of cabinet.allSupports()) {
      if (s.kind === 'floating') continue; // 诱饵单独画
      if (contactIds.has(s.id)) continue;     // 接触点在 drawPlacement 里高亮
      const p = project(s.pos);
      const onFocusShelf = focusShelfIds.has(s.shelfId);
      ctx.beginPath();
      ctx.arc(p[0], p[1], onFocusShelf ? 2.6 : 1.8, 0, Math.PI * 2);
      ctx.fillStyle = onFocusShelf ? 'rgba(99,210,255,.8)' : COL.dimSupport;
      ctx.fill();
    }
  }

  // 悬空可活动托点：琥珀空心菱形 + 与真承重点之间的竖直投影连线。
  function drawDecoy() {
    const float = cabinet.support('S-BRK-A-FLOAT');
    const real = cabinet.support('S-BRK-A-LOAD');
    if (!float) return;
    const pf = project(float.pos);
    const pr = real ? project(real.pos) : project(float.proj.concat(float.pos[2] - 60));
    ctx.setLineDash([5, 4]);
    line2(pf, pr, 'rgba(255,180,84,.8)', 1.4);
    ctx.setLineDash([]);
    // 投影重合标记：真点位置画一个琥珀环
    ctx.beginPath(); ctx.arc(pr[0], pr[1], 6, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,180,84,.9)'; ctx.lineWidth = 1.4; ctx.stroke();
    diamond(pf[0], pf[1], 7, COL.decoy, true);
    const decoyLabel = '悬空活动托点 S-BRK-A-FLOAT（同投影 Δz=60mm）';
    ctx.font = 'bold 11px "Noto Sans CJK SC", ui-monospace, Menlo, monospace';
    const lw = ctx.measureText(decoyLabel).width;
    const lx = pf[0] + 10 + lw > W - 6 ? pf[0] - 10 - lw : pf[0] + 10;
    text(decoyLabel, lx, pf[1] - 8, COL.decoy, 11, 'bold');
  }

  function drawPlacement(item) {
    const { row, accent } = item;
    const c = row.case;
    const pl = c.placement;
    const ev = row.evaluation;
    const feet = pl.feet.map((f) => ({ f, p: project(f.p) }));
    const dense = (feet[0] && feet[0].p[3] < 0.2) || false; // 同款对验等远景：精简标注防重叠
    const verdict = ev.verdict;
    const stable = ev.signable;

    // 无接触时：把诊断出的水平对齐托位用虚线连出高差（含陷阱）。
    if (!ev.contacts.length && ev.diagnosis) {
      for (const pf of ev.diagnosis.perFoot) {
        const fp = project(pl.feet.find((f) => f.footId === pf.footId).p);
        for (const a of pf.aligned) {
          const s = cabinet.support(a.supportId);
          if (!s) continue;
          const sp = project(s.pos);
          ctx.setLineDash([3, 4]);
          line2(fp, sp, a.supportKind === 'floating' ? 'rgba(255,180,84,.9)' : 'rgba(255,107,107,.55)', 1.2);
          ctx.setLineDash([]);
        }
      }
    }

    // 藏品体块的示意拉伸（足三角形 -> 重心高度顶面）。
    const footZ = pl.feet.reduce((a, f) => a + f.p[2], 0) / pl.feet.length;
    const bodyH = (c.model.com[2] || 200) + 220;
    const topPts = pl.feet.map((f) => project([f.p[0], f.p[1], footZ + bodyH]));
    const botPts = feet.map((x) => x.p);
    if (feet.length >= 3) {
      for (let i = 0; i < feet.length; i++) {
        const j = (i + 1) % feet.length;
        ctx.beginPath();
        ctx.moveTo(botPts[i][0], botPts[i][1]);
        ctx.lineTo(botPts[j][0], botPts[j][1]);
        ctx.lineTo(topPts[j][0], topPts[j][1]);
        ctx.lineTo(topPts[i][0], topPts[i][1]);
        ctx.closePath();
        ctx.fillStyle = stable ? hexA(accent, 0.05) : 'rgba(215,221,229,.03)';
        ctx.fill();
        ctx.strokeStyle = stable ? hexA(accent, 0.35) : 'rgba(215,221,229,.18)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      poly(botPts, stable ? hexA(accent, 0.14) : 'rgba(255,107,107,.07)',
        stable ? accent : (verdict === 'two-point' ? COL.decoy : COL.bad), stable ? 2 : 1.6,
        verdict !== 'stable-three');
      poly(topPts, hexA(accent, 0.05), hexA(accent, 0.4), 1, false);
    }

    // 真实接触连线 + 托点高亮 + 间隙标注。
    for (const ct of ev.contacts) {
      const fp = project(ct.footPos);
      const sp = project(ct.supportPos);
      line2(fp, sp, accent, dense ? 1.4 : 2);
      ctx.beginPath(); ctx.arc(sp[0], sp[1], dense ? 3.6 : 6, 0, Math.PI * 2);
      ctx.fillStyle = accent; ctx.fill();
      if (!dense) {
        ctx.beginPath(); ctx.arc(sp[0], sp[1], 9, 0, Math.PI * 2);
        ctx.strokeStyle = hexA(accent, 0.55); ctx.lineWidth = 1.5; ctx.stroke();
        text(shortId(ct.supportId), sp[0] + 9, sp[1] + 3, accent, 10, 'bold');
        const mx = (fp[0] + sp[0]) / 2, my = (fp[1] + sp[1]) / 2;
        if (ct.gap > 0.001) text(`g=${ct.gap.toFixed(2)}`, mx + 4, my - 4, COL.bad, 10);
        else text('g=0.000', mx + 4, my - 4, hexA(accent, 0.9), 9);
      }
    }

    // 重心（柜内 XY 来自摆放姿态，z 取型号重心高）。
    if (c.comCabinet && !dense) {
      const cp = project([c.comCabinet[0], c.comCabinet[1], footZ + (c.model.com[2] || 0)]);
      ctx.beginPath(); ctx.arc(cp[0], cp[1], 3.5, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff'; ctx.fill();
      ctx.strokeStyle = '#0b0e12'; ctx.lineWidth = 1; ctx.stroke();
      text('重心', cp[0] + 6, cp[1] - 5, '#ffffff', 10);
    }

    // 底足标记。
    for (const { f, p } of feet) {
      const contacted = ev.contacts.some((ct) => ct.footId === f.footId);
      diamond(p[0], p[1], dense ? 3 : 4.5, contacted ? accent : COL.foot, false);
      if (!dense) text(f.footId, p[0] + 6, p[1] + 12, contacted ? accent : COL.foot, 10);
    }

    // 焦点标题（放在体块顶面上方的投影位置）。
    const center = feet.reduce((a, x) => [a[0] + x.p[0], a[1] + x.p[1]], [0, 0]).map((v) => v / feet.length);
    const titleP = project([center[0], center[1], footZ + bodyH + 90]);
    const label = `${c.caseId} · ${c.artifact.name}｜${ev.verdictLabel}`;
    text(label, titleP[0] - 10, titleP[1], stable ? accent : COL.bad, 12, 'bold', true);
  }

  function drawPairGap() {
    const [a, b] = focus.items;
    const f0a = a.row.case.placement.feet[0].p;
    const f0b = b.row.case.placement.feet[0].p;
    const pa = project(f0a), pb = project(f0b);
    const mid = project([(f0a[0] + f0b[0]) / 2, (f0a[1] + f0b[1]) / 2, f0a[2] + 120]);
    ctx.setLineDash([7, 6]);
    line2(pa, pb, 'rgba(255,209,102,.85)', 1.6);
    ctx.setLineDash([]);
    const sep = Math.abs(f0b[0] - f0a[0]);
    text(`同款两件 · 中间空柜 ${sep}mm（各自独立支撑签）`, mid[0], mid[1] - 10, COL.foot, 12, 'bold', true);
  }

  function drawHud() {
    const hud = stage.querySelector('#cabHud');
    if (!hud) return;
    const origin = cabinet.origin;
    const mode = focus
      ? `焦点 ${focus.items.map((i) => i.row.case.caseId).join(' + ')}`
      : '全柜总览';
    hud.textContent = `拖动旋转 · 滚轮缩放 · ${mode} · origin=[${origin.map((v) => Math.round(v)).join(', ')}]mm`;
  }

  // ---------- 绘制小工具 ----------
  function line2(a, b, color = 'rgba(215,221,229,.5)', width = 1) {
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
  }
  function poly(pts, fill, stroke, width, dashed) {
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.closePath();
    if (dashed) ctx.setLineDash([6, 4]);
    ctx.fillStyle = fill; ctx.fill();
    ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke();
    ctx.setLineDash([]);
  }
  function diamond(x, y, r, color, hollow) {
    ctx.beginPath();
    ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y);
    ctx.closePath();
    if (hollow) { ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke(); }
    else { ctx.fillStyle = color; ctx.fill(); }
  }
  function text(str, x, y, color = COL.ink, size = 11, weight = 'normal', bg = false) {
    ctx.font = `${weight} ${size}px "Noto Sans CJK SC", ui-monospace, Menlo, monospace`;
    const w = ctx.measureText(str).width;
    if (bg) {
      ctx.fillStyle = 'rgba(11,14,18,.72)';
      ctx.fillRect(x - 4, y - size - 3, w + 8, size + 7);
    }
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
  }
  function hexA(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }
  function shortId(id) {
    return id.replace(/^S-L(\d+)-(\d+)-(\d+)$/, 'L$1-$2-$3').replace(/^S-BRK-A-/, 'BRK-A-');
  }

  // ---------- 交互 ----------
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, y: e.clientY, yaw: cam.yaw, pitch: cam.pitch, moved: false };
    canvas.setPointerCapture(e.pointerId);
    canvas.style.cursor = 'grabbing';
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) { canvas.style.cursor = 'grab'; return; }
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
    cam.yaw = drag.yaw + dx * 0.008;
    cam.pitch = clamp(drag.pitch + dy * 0.008, 0.08, 1.25);
    draw();
  });
  const endDrag = () => { drag = null; canvas.style.cursor = 'grab'; };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    cam.zoom = clamp(cam.zoom * (e.deltaY < 0 ? 1.12 : 0.89), 0.25, 6);
    draw();
  }, { passive: false });
  canvas.style.cursor = 'grab';

  const ro = new ResizeObserver(resize);
  ro.observe(stage);

  return {
    state: cam,
    setCabinet,
    showRows,
    fitAll,
    resize,
    redraw: draw,
    zoomBy(k) { cam.zoom = clamp(cam.zoom * k, 0.25, 6); draw(); },
    rotateBy(dyaw, dpitch = 0) { cam.yaw += dyaw; cam.pitch = clamp(cam.pitch + dpitch, 0.08, 1.25); draw(); },
  };
}
