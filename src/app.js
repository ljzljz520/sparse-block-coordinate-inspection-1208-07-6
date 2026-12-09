// 控制器：把定位台控件与会话场景/视图连起来，并把双实现对照结果渲染成报告。
import { MARKERS_LOCAL, MARKER_NAMES, SIDE } from './specimen.js';
import { unpack } from './coords.js';

const $ = (id) => document.getElementById(id);

export function initControls(scene, view) {
  const status = $('status');
  const setStatus = (txt, cls = '') => { status.textContent = txt; status.className = 'mono ' + cls; };

  function renderJump(i) {
    const { info, sig } = scene.jump(i);
    view.setFocus(i);
    $('blockIndex').value = i;
    $('jumpInfo').innerHTML =
      `<div class="k">块号</div><div class="v">#${i} &middot; ${info.blockId}</div>` +
      `<div class="k" style="margin-top:6px">世界原点</div><div class="v mono">(${info.origin.join(', ')})</div>` +
      `<div class="k" style="margin-top:6px">包围盒</div><div class="v mono">[${info.box.min.join(',')}] &rarr; [${info.box.max.join(',')}]</div>`;
    $('sig').innerHTML =
      `<div class="row"><div class="k">体积</div><div class="v mono">${sig.volume} = 32&sup3;</div></div>` +
      `<div class="row"><div class="k">手性</div><div class="v mono">${sig.handedness > 0 ? '右手(+)' : sig.handedness < 0 ? '左手(-)' : '退化(0)'}</div></div>` +
      `<div class="row"><div class="k">四点距</div><div class="v mono">${sig.distances.map((d) => d.toFixed(2)).join(' / ')}</div></div>`;
    setStatus(`已跳转 #${i}（${info.blockId}），世界原点 (${info.origin.join(', ')})`);
    renderSlice();
    renderMarkers();
    refreshMoveInfo();
  }

  function renderSlice() {
    const bi = parseInt($('plane').value, 10);
    const axis = parseInt($('axis').value, 10);
    const value = parseInt($('sliceValue').value, 10);
    $('sliceValueOut').textContent = value;
    const r = scene.slice(bi, axis, value);
    const axisName = 'XYZ'[axis];
    const pts = r.native;
    let html = `<div class="row"><span class="pill ${r.match ? 'ok' : 'bad2'}">${r.match ? '双实现一致' : '不一致'}</span>` +
      `<span class="k">平面 ${axisName}=${value} &middot; 命中 ${pts.length} 点</span></div>`;
    if (pts.length) {
      html += `<table><thead><tr><th>局部格</th><th>世界格</th><th>距原点</th></tr></thead><tbody>` +
        pts.map((p) => `<tr><td class="mono">${p.local.join(',')}</td><td class="mono">${p.world.join(',')}</td><td class="mono">${p.distance.toFixed(3)}</td></tr>`).join('') +
        `</tbody></table>`;
    } else {
      html += `<div class="hint">该平面无埋点（空切面同样参与双实现核对）</div>`;
    }
    $('sliceReport').innerHTML = html;
    if (!r.match) setStatus('切面对照不一致', 'bad');
    return r;
  }

  function renderMarkers() {
    const bi = parseInt($('plane').value, 10);
    const r = scene.markers(bi);
    $('markerReport').innerHTML =
      `<div class="row"><span class="pill ${r.match ? 'ok' : 'bad2'}">${r.match ? '双实现一致' : '不一致'}</span>` +
      `<span class="k">共 ${r.count} 点 &middot; 手性 ${scene.signature(bi).handedness > 0 ? '+' : '-'}</span></div>`;
    const b = scene.world.blocks[bi];
    const rows = b.points.map((p, k) => {
      const d = Math.hypot(p[0], p[1], p[2]);
      return `<tr><td>${MARKER_NAMES[k]}</td><td class="mono">${p.join(',')}</td><td class="mono">${d.toFixed(3)}</td></tr>`;
    }).join('');
    $('distBody').innerHTML = rows;
    if (!r.match) setStatus('埋点距离对照不一致', 'bad');
    return r;
  }

  function renderLocate(x, y, z) {
    const r = scene.locate(x, y, z);
    const hit = r.local;
    $('locateReport').innerHTML =
      `<div class="row"><span class="pill ${r.match ? 'ok' : 'bad2'}">${r.match ? '双实现一致' : '不一致'}</span>` +
      `<span class="k mono">世界点 (${x}, ${y}, ${z})</span></div>` +
      (hit
        ? `<div class="v mono" style="margin-top:4px">归属 ${hit.blockId} 的局部格 [${hit.local.join(',')}]</div>`
        : `<div class="hint" style="margin-top:4px">不属于任何块（空命中）</div>`);
    return r;
  }

  function refreshMoveInfo() {
    const b = scene.world.blocks[parseInt($('blockIndex').value, 10)] || scene.world.blocks[0];
    const off = b.offset || [0, 0, 0];
    $('moveInfo').innerHTML =
      `<div class="k">当前原点</div><div class="v mono">(${b.origin.join(', ')})</div>` +
      `<div class="k">净平移</div><div class="v mono">(${off.join(', ')})</div>` +
      `<div class="k">归位校验</div><div class="v ${scene.returned(scene.blockIndexOf(b.blockId)) ? 'ok' : 'bad'}">${scene.returned(scene.blockIndexOf(b.blockId)) ? '各点仍在原格 / 原格+净平移' : '有偏移'}</div>`;
  }

  // 绑定
  $('blockIndex').addEventListener('change', () => renderJump(clampInt($('blockIndex').value, 0, scene.blockCount - 1)));
  $('prev').addEventListener('click', () => renderJump(clampInt(parseInt($('blockIndex').value, 10) - 1, 0, scene.blockCount - 1)));
  $('next').addEventListener('click', () => renderJump(clampInt(parseInt($('blockIndex').value, 10) + 1, 0, scene.blockCount - 1)));
  $('toFar').addEventListener('click', () => renderJump(scene.blockCount - 1));
  for (const id of ['axis', 'plane', 'sliceValue']) $(id).addEventListener('input', () => renderSlice());
  $('zoomIn').addEventListener('click', () => view.zoomBy(1.2));
  $('zoomOut').addEventListener('click', () => view.zoomBy(1 / 1.2));
  $('zoomFit').addEventListener('click', () => view.fit());

  $('applyMove').addEventListener('click', () => {
    const bi = clampInt(parseInt($('blockIndex').value, 10), 0, scene.blockCount - 1);
    try {
      scene.translate(bi, [parseInt($('dx').value, 10) || 0, parseInt($('dy').value, 10) || 0, parseInt($('dz').value, 10) || 0]);
    } catch (e) { setStatus('平移失败：' + e.message, 'bad'); return; }
    view.redraw();
    renderJump(bi);
    setStatus(`块 #${bi} 已平移 (${$('dx').value}, ${$('dy').value}, ${$('dz').value})`, 'ok');
  });
  $('resetMove').addEventListener('click', () => {
    const bi = clampInt(parseInt($('blockIndex').value, 10), 0, scene.blockCount - 1);
    scene.reset(bi);
    view.redraw(); renderJump(bi);
    setStatus(`块 #${bi} 已归位，各点回到原格`, 'ok');
  });
  $('moveTen').addEventListener('click', () => {
    const bi = clampInt(parseInt($('blockIndex').value, 10), 0, scene.blockCount - 1);
    scene.translate(bi, [scene.distanceBetween(0, bi) * 10 || 1000000, 0, 0]);
    view.redraw(); renderJump(bi);
    setStatus(`块 #${bi} 已再次拉开约十倍空距`, 'ok');
  });
  $('moveBack').addEventListener('click', () => {
    const bi = clampInt(parseInt($('blockIndex').value, 10), 0, scene.blockCount - 1);
    scene.reset(bi);
    view.redraw(); renderJump(bi);
    setStatus(`块 #${bi} 已拉回原位`, 'ok');
  });

  view.onSelect((info) => {
    renderLocate(info.world[0], info.world[1], info.world[2]);
    setStatus(`读取埋点 ${info.name}：局部格 (${info.local.join(',')})，距块原点 ${info.distance.toFixed(3)}（世界格）`);
  });

  // 初始
  renderJump(0);
  renderLocate(MARKERS_LOCAL[0][0], MARKERS_LOCAL[0][1], MARKERS_LOCAL[0][2]);
  renderSlice();
  renderMarkers();
  refreshMoveInfo();
  setStatus('就绪：按编号跳转、拖动缩放切面、点击埋点读取距离', 'ok');
  return { renderJump, renderSlice, renderMarkers, renderLocate };
}

function clampInt(v, a, b) { v = parseInt(v, 10) || 0; return Math.max(a, Math.min(b, v)); }
