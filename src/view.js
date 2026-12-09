// 三维视图：正交投影两/多块试样，切面高亮，埋点可点选。
// 视图保持“块局部坐标”刻度，平移只改变块的世界原点，因此在任意空距下画面稳定。
import { SIDE, MARKERS_LOCAL, MARKER_NAMES } from './specimen.js';
import { unpack } from './coords.js';

const A = 0.9; // 透视缩放常数

export function createView(stage, scene) {
  const canvas = document.createElement('canvas');
  stage.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  const state = {
    yaw: -0.7, pitch: 0.55, zoom: 1,
    hover: null, selected: null,
    world: scene.world,
    scene,
  };
  let dpr = 1, W = 0, H = 0;

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = stage.clientWidth; H = stage.clientHeight;
    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }

  function centerWorld() {
    // 当前焦点块的世界原点 + 局部中心
    const b = scene.world.blocks[state.focus ?? 0];
    return [b.origin[0] + (SIDE - 1) / 2, b.origin[1] + (SIDE - 1) / 2, b.origin[2] + (SIDE - 1) / 2];
  }

  function project(p, o) {
    const x = p[0] - o[0], y = p[1] - o[1], z = p[2] - o[2];
    const cy = Math.cos(state.yaw), sy = Math.sin(state.yaw);
    const cx = Math.cos(state.pitch), sx = Math.sin(state.pitch);
    const x1 = cy * x - sy * z;
    const z1 = sy * x + cy * z;
    const y1 = cx * y - sx * z1;
    const z2 = sx * y + cx * z1;
    // 正交投影 + 纵深轻微缩放；缩放基于块边长，不随世界空距变化。
    const s = state.zoom * Math.min(W, H) / (SIDE * 2.4) * (1 + z2 / (SIDE * 12));
    return [W / 2 + x1 * s, H / 2 - y1 * s, z2, s];
  }

  // 远块在视觉上用“方向压缩”表示：把空距压缩成有限偏移，方向保持真实。
  function compressedOrigin(b, focusBlock) {
    const dx = b.origin[0] - focusBlock.origin[0];
    const dy = b.origin[1] - focusBlock.origin[1];
    const dz = b.origin[2] - focusBlock.origin[2];
    const len = Math.hypot(dx, dy, dz) || 1;
    const cap = SIDE * 1.9; // 视觉上最多拉开不到两块边长的距离
    const k = Math.min(1, cap / len);
    return [focusBlock.origin[0] + dx * k, focusBlock.origin[1] + dy * k, focusBlock.origin[2] + dz * k];
  }

  function draw() {
    if (!W) return;
    ctx.clearRect(0, 0, W, H);
    const focus = state.focus ?? 0;
    const focusBlock = scene.world.blocks[focus];
    const o = [
      focusBlock.origin[0] + (SIDE - 1) / 2,
      focusBlock.origin[1] + (SIDE - 1) / 2,
      focusBlock.origin[2] + (SIDE - 1) / 2,
    ];
    // 只画焦点块与至多两个相邻块；远块用压缩后的原点绘制（虚线标注真实距离）。
    const drawSet = [];
    const n = scene.blockCount;
    if (n <= 3) {
      for (let i = 0; i < n; i++) drawSet.push(i);
    } else {
      drawSet.push(focus, (focus + 1) % n, (focus + n - 1) % n);
    }
    for (const bi of drawSet) {
      const b = scene.world.blocks[bi];
      if (bi === focus) { drawBlock(b, o, true, false); continue; }
      const c = compressedOrigin(b, focusBlock);
      drawBlock({ blockId: b.blockId, origin: c, points: b.points }, o, false, true, b.origin);
    }
    drawAxis(o);
  }

  function drawBlock(b, o, isFocus, compressed, realOrigin) {
    const verts = [];
    for (let i = 0; i < 8; i++) {
      const p = [b.origin[0] + (i & 1 ? SIDE : 0), b.origin[1] + (i & 2 ? SIDE : 0), b.origin[2] + (i & 4 ? SIDE : 0)];
      verts.push(project(p, o));
    }
    const faces = [[0,1,3,2],[4,6,7,5],[0,2,6,4],[1,5,7,3],[0,4,5,1],[2,3,7,6]];
    for (const f of faces) {
      ctx.beginPath();
      f.forEach((vi, k) => { const q = verts[vi]; k ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); });
      ctx.closePath();
      if (compressed) ctx.setLineDash([5, 4]);
      ctx.strokeStyle = isFocus ? 'rgba(99,210,255,.55)' : compressed ? 'rgba(255,180,84,.5)' : 'rgba(135,148,163,.3)';
      ctx.fillStyle = isFocus ? 'rgba(99,210,255,.04)' : compressed ? 'rgba(255,180,84,.05)' : 'rgba(135,148,163,.02)';
      ctx.fill(); ctx.stroke();
      if (compressed) ctx.setLineDash([]);
    }
    // 埋点
    for (let m = 0; m < MARKERS_LOCAL.length; m++) {
      const l = MARKERS_LOCAL[m];
      const p = project([b.origin[0] + l[0], b.origin[1] + l[1], b.origin[2] + l[2]], o);
      const sel = state.selected && state.selected.block === b.blockId && state.selected.marker === m;
      ctx.beginPath(); ctx.arc(p[0], p[1], sel ? 6 : 4, 0, Math.PI * 2);
      ctx.fillStyle = sel ? '#ffb454' : compressed ? '#c9a05a' : '#5ad48a';
      ctx.fill();
      if (isFocus) { ctx.fillStyle = '#d7dde5'; ctx.font = '11px monospace'; ctx.fillText(MARKER_NAMES[m], p[0] + 7, p[1] - 6); }
    }
    // 块编号与真实空距
    const p = project([b.origin[0], b.origin[1], b.origin[2]], o);
    ctx.font = '12px monospace';
    ctx.fillStyle = isFocus ? '#63d2ff' : '#c9a05a';
    const bi = scene.blockIndexOf(b.blockId);
    const label = `#${bi >= 0 ? bi : '?'}`;
    ctx.fillText(label, p[0], p[1] - 6);
    if (compressed) {
      const fb = scene.world.blocks[state.focus ?? 0];
      const real = Math.hypot(realOrigin[0] - fb.origin[0], realOrigin[1] - fb.origin[1], realOrigin[2] - fb.origin[2]);
      ctx.fillStyle = '#8794a3';
      ctx.fillText(`空距 ${fmt(real)} 格`, p[0], p[1] + 14);
    }
  }

  function drawAxis(o) {
    const origin = project([o[0] - SIDE / 2, o[1] - SIDE / 2, o[2] - SIDE / 2], o);
    const L = SIDE * 0.8;
    const ax = [
      ['X', [L, 0, 0], '#ff6b6b'],
      ['Y', [0, L, 0], '#5ad48a'],
      ['Z', [0, 0, L], '#63d2ff'],
    ];
    for (const [name, d, col] of ax) {
      const q = project([o[0] - SIDE / 2 + d[0], o[1] - SIDE / 2 + d[1], o[2] - SIDE / 2 + d[2]], o);
      ctx.beginPath(); ctx.moveTo(origin[0], origin[1]); ctx.lineTo(q[0], q[1]); ctx.strokeStyle = col; ctx.stroke();
      ctx.fillStyle = col; ctx.font = '10px monospace'; ctx.fillText(name, q[0] + 3, q[1]);
    }
  }

  // 屏幕坐标反查最近埋点（焦点块内）。
  function pickAt(mx, my) {
    const o = centerWorld();
    let best = null, bestD = 18;
    const bi = state.focus ?? 0;
    const b = scene.world.blocks[bi];
    for (let m = 0; m < MARKERS_LOCAL.length; m++) {
      const l = MARKERS_LOCAL[m];
      const p = project([b.origin[0] + l[0], b.origin[1] + l[1], b.origin[2] + l[2]], o);
      const d = Math.hypot(p[0] - mx, p[1] - my);
      if (d < bestD) { bestD = d; best = { block: b.blockId, marker: m }; }
    }
    return best;
  }

  // 交互
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, yaw: state.yaw, pitch: state.pitch, moved: false }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left, my = e.clientY - rect.top;
    state.hover = pickAt(mx, my);
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
      state.yaw = drag.yaw + dx * 0.01;
      state.pitch = clamp(drag.pitch + dy * 0.01, -1.35, 1.35);
      draw();
    }
    canvas.style.cursor = state.hover ? 'pointer' : (drag ? 'grabbing' : 'grab');
  });
  canvas.addEventListener('pointerup', (e) => {
    const wasDrag = drag && drag.moved;
    drag = null;
    if (wasDrag) return;
    const rect = canvas.getBoundingClientRect();
    const hit = pickAt(e.clientX - rect.left, e.clientY - rect.top);
    state.selected = hit;
    draw();
    if (hit) {
      const b = scene.world.blocks.find((q) => q.blockId === hit.block);
      const l = MARKERS_LOCAL[hit.marker];
      const dist = Math.hypot(l[0], l[1], l[2]);
      fireSelect({ block: hit.block, marker: hit.marker, name: MARKER_NAMES[hit.marker], local: l, world: [b.origin[0]+l[0], b.origin[1]+l[1], b.origin[2]+l[2]], distance: dist });
    }
  });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); state.zoom = clamp(state.zoom * (e.deltaY < 0 ? 1.12 : 0.89), 0.2, 40); draw(); }, { passive: false });

  const listeners = [];
  function fireSelect(info) { for (const fn of listeners) fn(info); }

  const api = {
    state, scene,
    redraw: draw,
    resize,
    onSelect: (fn) => listeners.push(fn),
    setFocus(i) { state.focus = i; draw(); },
    setZoom(z) { state.zoom = clamp(z, 0.2, 40); draw(); },
    zoomBy(k) { state.zoom = clamp(state.zoom * k, 0.2, 40); draw(); },
    fit() { state.zoom = 1; state.yaw = -0.7; state.pitch = 0.55; draw(); },
  };
  const ro = new ResizeObserver(resize);
  ro.observe(stage);
  resize();
  return api;
}

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function fmt(n) { return n >= 1000 ? (n / 1000).toFixed(n >= 1e6 ? 1 : 0) + 'k' : String(Math.round(n)); }
