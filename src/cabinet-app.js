// 展柜摆放验收浏览器应用：装载 36 件实摆底样，冷态原生接触计算在看板构造时完成；
// 表格逐件呈现实际接触托位/判定，行内“跳回层板”驱动三维镜头，签核逐件落账，
// 三个专项演练（同款远隔独立签 / 横向平移 1km / 装箱载荷转移冷算）直接调用同构内核。
import { AcceptanceBoard, packTransferDrill } from './display/board.js';
import { createCabinetView } from './display/cabinet-view.js';
import { buildDemoCabinet, buildBaseCases } from './display/samples.js';
import { duplicateIdentityDrill, originShiftCrossCheck } from './acceptance.js';
import { KM } from './display/units.js';

const VERDICT_PILL = {
  'stable-three': 'ok',
  'two-point': 'bad',
  suspended: 'bad2',
  'single-point': 'bad',
  'unstable-geometry': 'bad2',
};

export function initCabinetApp() {
  const cabinet = buildDemoCabinet();
  const cases = buildBaseCases();
  const board = new AcceptanceBoard({ cabinet, cases, reviewer: '布展员·浏览器验收台' });

  const stage = document.getElementById('cabStage');
  const view = createCabinetView(stage);
  view.setCabinet(cabinet);

  const tbody = document.getElementById('cabTableBody');
  const detail = document.getElementById('cabDetail');
  const filterSel = document.getElementById('cabFilter');
  const searchInput = document.getElementById('cabSearch');
  const countEl = document.getElementById('cabCount');
  const statusEl = document.getElementById('cabStatus');
  const drillOut = document.getElementById('cabDrillOut');
  const drillBody = document.getElementById('cabDrillBody');

  let selectedCaseId = null;

  function refreshStatus() {
    const signed = board.signatures.size;
    const rejected = board.listRows().filter((r) => r.reviewed && r.reviewed.decision === 'rejected').length;
    statusEl.textContent = `冷态原生接触计算完成：36 件｜可签稳托 12｜已签支撑签 ${signed}｜已记录退回 ${rejected}`;
  }

  function shortSupport(id) {
    return id.replace(/^S-L(\d+)-(\d+)-(\d+)$/, 'L$1-$2-$3').replace(/^S-BRK-A-/, 'BRK-A-');
  }

  function rowMatches(r, filter, q) {
    if (filter === 'stable' && r.evaluation.verdict !== 'stable-three') return false;
    if (filter === 'two' && r.evaluation.verdict !== 'two-point') return false;
    if (filter === 'suspended' && r.evaluation.verdict !== 'suspended') return false;
    if (filter === 'signed' && !r.signature) return false;
    if (filter === 'rejected' && !(r.reviewed && r.reviewed.decision === 'rejected')) return false;
    if (q) {
      const hay = [
        r.case.caseId, r.case.artifact.artifactId, r.case.artifact.name, r.case.modelId,
        r.case.placement.shelfId, r.evaluation.contactSupportIds.join(' '),
      ].join(' ').toLowerCase();
      if (!hay.includes(q.toLowerCase())) return false;
    }
    return true;
  }

  function renderTable() {
    const filter = filterSel.value;
    const q = searchInput.value.trim();
    const rows = board.listRows().filter((r) => rowMatches(r, filter, q));
    countEl.textContent = `显示 ${rows.length} / 36 件`;
    tbody.innerHTML = rows.map((r) => {
      const c = r.case;
      const ev = r.evaluation;
      const contacts = ev.contacts.length
        ? ev.contacts.map((x) => `${shortSupport(x.supportId)}<span class="gap">g${x.gap.toFixed(2)}</span>`).join('<br>')
        : '<span class="dim">— 无接触 —</span>';
      const pillCls = VERDICT_PILL[ev.verdict] || '';
      let action;
      if (r.signature) {
        action = `<span class="signed-badge" title="${r.signature.seal}">✓ ${r.signature.sigNo.slice(-4)}</span>`;
      } else if (ev.signable) {
        action = `<button class="mini-btn primary" data-sign="${c.caseId}">签发支撑签</button>`;
      } else if (r.reviewed && r.reviewed.decision === 'rejected') {
        action = '<span class="rejected-badge">已退回</span>';
      } else {
        action = `<button class="mini-btn warn" data-sign="${c.caseId}">驳回·退回重摆</button>`;
      }
      const selected = selectedCaseId === c.caseId ? ' row-selected' : '';
      return `<tr data-case="${c.caseId}" class="${selected.trim()}">
        <td class="mono small">${c.caseId}<br><span class="dim">${c.placement.shelfId}</span></td>
        <td class="small">${c.artifact.artifactId}<br><span class="dim">${escapeHtml(c.artifact.name)} / ${c.artifact.modelId}</span></td>
        <td class="small">${c.scenarioLabel}</td>
        <td class="mono small contacts">${contacts}</td>
        <td><span class="pill ${pillCls}">${ev.verdictLabel}</span></td>
        <td class="actions-cell">
          <button class="mini-btn" data-jump="${c.caseId}" title="把三维视图跳到该件所在的正确层板">跳转层板</button>
          ${action}
        </td>
      </tr>`;
    }).join('');
    refreshStatus();
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }

  function threeViewsSVG(views) {
    const panels = [
      { v: views.top, title: '三视定位 · 俯视 XY' },
      { v: views.front, title: '正视 XZ' },
      { v: views.side, title: '侧视 YZ' },
    ];
    return `<div class="svgs">${panels.map(({ v, title }) => {
      const us = v.points.map((p) => p.u), vs = v.points.map((p) => p.v);
      const u0 = Math.min(...us), u1 = Math.max(...us), v0 = Math.min(...vs), v1 = Math.max(...vs);
      const W = 168, H = 118, pad = 22;
      const su = (W - pad * 2) / Math.max(1e-9, u1 - u0);
      const sv = (H - pad * 2) / Math.max(1e-9, v1 - v0);
      const s = Math.min(su, sv);
      const offX = pad + ((W - pad * 2) - (u1 - u0) * s) / 2;
      const offY = pad + ((H - pad * 2) - (v1 - v0) * s) / 2;
      const X = (u) => offX + (u - u0) * s;
      const Y = (vv) => H - offY - (vv - v0) * s; // 平面 v 轴向上为正（Z/大 Y 画在上方）
      const shapes = v.points.map((p) => {
        const x = X(p.u), y = Y(p.v);
        if (p.kind === 'foot') {
          return `<polygon points="${x},${y - 4} ${x + 4},${y} ${x},${y + 4} ${x - 4},${y}" fill="#ffd166" stroke="#0b0e12" stroke-width=".6"><title>${p.id}</title></polygon>`;
        }
        const decoy = p.id.includes('FLOAT');
        return `<circle cx="${x}" cy="${y}" r="${decoy ? 4 : 3.2}" fill="${decoy ? 'none' : '#5ad48a'}" stroke="${decoy ? '#ffb454' : '#0b0e12'}" stroke-width="${decoy ? 1.6 : 0.6}"><title>${p.id}</title></circle>`;
      }).join('');
      return `<figure class="svg-fig"><figcaption>${title}</figcaption>
        <svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="${title}">
          <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="6" fill="#0b0e12" stroke="#2a313b"/>
          ${shapes}
        </svg></figure>`;
    }).join('')}</div>`;
  }

  function renderDetail(row) {
    if (!row) {
      detail.innerHTML = '<div class="hint">在左侧核准表中选择一件底样：查看实际接触托位、间隙、三视定位、实摆验重与封存签；点“跳转层板”可直接回到它所在的层板。</div>';
      return;
    }
    const c = row.case, ev = row.evaluation;
    const pillCls = VERDICT_PILL[ev.verdict] || '';
    const contactsHtml = ev.contacts.length
      ? `<table class="detail-table"><thead><tr><th>托位</th><th>底足</th><th>间隙 mm</th><th>水平</th><th>竖直</th></tr></thead><tbody>
        ${ev.contacts.map((x) => `<tr><td class="mono">${x.supportId}</td><td>${x.footId}</td><td class="mono ok">${x.gap.toFixed(3)}</td><td class="mono">${x.horizontalGap.toFixed(3)}</td><td class="mono">${x.verticalGap.toFixed(3)}</td></tr>`).join('')}
      </tbody></table>`
      : `<div class="bad2">无任何三维托点接触。</div>`;

    let diagHtml = '';
    if (ev.diagnosis) {
      diagHtml = `<div class="sub-title">冷态归因：<span class="pill bad2">${ev.diagnosis.reasonCode}</span></div>
        <table class="detail-table"><thead><tr><th>底足</th><th>最近托点</th><th>三维间隙</th><th>水平对齐托点</th></tr></thead><tbody>
        ${ev.diagnosis.perFoot.map((pf) => `<tr>
          <td>${pf.footId}</td><td class="mono small">${pf.nearest3.supportId} (${pf.nearest3.gap.toFixed(1)}mm)</td>
          <td class="mono">${pf.nearest3.gap.toFixed(2)}</td>
          <td class="mono small">${pf.aligned.length ? pf.aligned.map((a) => `${a.supportId}${a.supportKind === 'floating' ? '(悬空)' : ''} Δz=${a.verticalGap.toFixed(0)}`).join('；') : '无'}</td>
        </tr>`).join('')}
      </tbody></table>`;
    }

    const loadHtml = ev.loadDistribution.length
      ? `<div class="sub-title">载荷分配（重心在承托三角形内，按面积坐标）</div>
        ${ev.loadDistribution.map((l) => `<div class="load-row"><span class="mono small">${l.supportId}</span>
          <span class="load-track"><span class="load-fill" style="width:${Math.max(2, l.lambda * 100)}%"></span></span>
          <span class="mono small">${l.reactionKg}kg (${(l.lambda * 100).toFixed(1)}%)</span></div>`).join('')}`
      : '<div class="hint">未形成三点稳托，不分配承载反力。</div>';

    const sigHtml = row.signature
      ? `<div class="sig-block">
          <div class="sub-title ok">支撑签已签发</div>
          <div class="mono small">签号：${row.signature.sigNo}</div>
          <div class="mono small">签 ID：${row.signature.signatureId}</div>
          <div class="mono seal">封存签印：${row.signature.seal}</div>
          <div class="hint">签发人：${escapeHtml(row.signature.reviewer)} ｜ 计算来源：${row.signature.computedBy}</div>
        </div>`
      : row.reviewed && row.reviewed.decision === 'rejected'
        ? `<div class="sig-block reject"><div class="sub-title bad2">已记录不予核准</div><div class="small">${escapeHtml(row.reviewed.reason)}</div></div>`
        : `<div class="hint">尚未签核：请在核查接触托位后逐件签发或驳回。</div>`;

    detail.innerHTML = `
      <div class="detail-head">
        <div><b>${c.caseId}</b> <span class="dim">${c.scenarioLabel}</span></div>
        <div class="small dim">${c.artifact.artifactId} · ${escapeHtml(c.artifact.name)}（${c.artifact.modelId} · ${c.artifact.category} · ${c.artifact.weightKg}kg）</div>
        <div class="small dim">定位层板：${c.placement.shelfId} ｜ ${cabinet.shelf(c.placement.shelfId)?.name || ''}</div>
      </div>
      <div class="detail-verdict"><span class="pill ${pillCls}">${ev.verdictLabel}</span>
        <span class="small">${escapeHtml(ev.reason || '')}</span></div>
      <div class="detail-actions">
        <button class="mini-btn primary" data-focus="${c.caseId}">▶ 跳回正确层板</button>
        ${ev.signable && !row.signature ? `<button class="mini-btn" data-sign="${c.caseId}">签发支撑签</button>` : ''}
        ${!ev.signable && !(row.reviewed && row.reviewed.decision === 'rejected') ? `<button class="mini-btn warn" data-sign="${c.caseId}">驳回·退回重摆</button>` : ''}
      </div>
      <div class="sub-title">实际接触的托位（原生三维接触查询，容差 3mm）</div>
      ${contactsHtml}
      ${diagHtml}
      <div class="sub-title">稳托几何与实摆验重</div>
      <div class="small">接触多边形面积 <span class="mono">${ev.geometry.area.toFixed(0)} mm²</span> ｜ 重心在多边形内：<span class="${ev.geometry.inside ? 'ok' : 'bad2'}">${ev.geometry.inside ? '是' : '否'}</span>
      ｜ 验重 申报 ${ev.weightCheck.declaredKg}kg / 实测 ${ev.weightCheck.measuredKg}kg / 偏差 ${ev.weightCheck.deltaKg}kg / <span class="${ev.weightCheck.ok ? 'ok' : 'bad2'}">${ev.weightCheck.ok ? '合格' : '超差'}</span></div>
      ${loadHtml}
      <div class="sub-title">封存三视定位</div>
      ${threeViewsSVG(ev.threeViews)}
      ${sigHtml}
      ${c.note ? `<div class="hint">底样备注：${escapeHtml(c.note)}</div>` : ''}
    `;
  }

  function focusCase(caseId) {
    const row = board.findRow(caseId);
    if (!row) return;
    selectedCaseId = caseId;
    view.showRows([row]);
    renderTable();
    renderDetail(row);
    const tr = tbody.querySelector(`tr[data-case="${CSS.escape(caseId)}"]`);
    tr && tr.scrollIntoView({ block: 'nearest' });
  }

  function showDrill(title, html) {
    drillOut.hidden = false;
    drillBody.innerHTML = `<div class="drill-title">${title}</div>${html}`;
    drillOut.scrollTop = 0;
  }

  // ---------- 事件 ----------
  tbody.addEventListener('click', (e) => {
    const jumpBtn = e.target.closest('[data-jump]');
    const signBtn = e.target.closest('[data-sign]');
    const tr = e.target.closest('tr[data-case]');
    if (jumpBtn) { focusCase(jumpBtn.dataset.jump); return; }
    if (signBtn) {
      board.signCase(signBtn.dataset.sign);
      renderTable();
      renderDetail(board.findRow(signBtn.dataset.sign));
      refreshStatus();
      return;
    }
    if (tr) {
      selectedCaseId = tr.dataset.case;
      const row = board.findRow(selectedCaseId);
      view.showRows([row]);
      renderTable();
      renderDetail(row);
    }
  });

  detail.addEventListener('click', (e) => {
    const focusBtn = e.target.closest('[data-focus]');
    const signBtn = e.target.closest('[data-sign]');
    if (focusBtn) focusCase(focusBtn.dataset.focus);
    if (signBtn) {
      board.signCase(signBtn.dataset.sign);
      renderTable();
      renderDetail(board.findRow(signBtn.dataset.sign));
      refreshStatus();
    }
  });

  filterSel.addEventListener('change', renderTable);
  searchInput.addEventListener('input', renderTable);

  document.getElementById('cabRunAll').addEventListener('click', () => {
    const r = board.signAll();
    renderTable();
    if (selectedCaseId) renderDetail(board.findRow(selectedCaseId));
    refreshStatus();
    showDrill('一键逐件签核完成', `核准签发 <b class="ok">${r.issued.length}</b> 张独立支撑签；不予核准并记录退回 <b class="bad2">${r.rejected.length}</b> 件。签号按底样顺序 ZQ-C-DEMO-0001…0012，签 ID 与藏品身份绑定（SIG-artifactId）。`);
  });

  document.getElementById('cabFit').addEventListener('click', () => {
    selectedCaseId = null;
    view.fitAll();
    renderTable();
    renderDetail(null);
  });

  document.getElementById('cabDrillDup').addEventListener('click', () => {
    board.signAll(); // 幂等：保证主表两件同款均已签
    const d = duplicateIdentityDrill({ shift: [KM, 0, 0] });
    const r1 = board.findRow('BASE-3P-01');
    const r2 = board.findRow('BASE-3P-02');
    selectedCaseId = 'BASE-3P-01';
    view.showRows([r1, r2], { pair: true });
    renderTable();
    renderDetail(r1);
    const sigRows = d.signatures.map((s) => `<tr><td class="mono">${s.artifactId}</td><td class="mono">${s.signatureId}</td><td class="mono">${s.sigNo}</td><td class="mono small">${s.contactSupportIds.join(', ')}</td><td class="mono small">${s.seal.slice(0, 20)}…</td></tr>`).join('');
    const moveRows = d.moveItems.map((i) => `<tr><td class="mono">${i.caseId}</td><td>${i.artifactIdentityUnchanged ? '不变' : '变了!'}</td><td>${i.signatureIdentityUnchanged ? '不变' : '变了!'}</td><td>${i.sealSame ? '一致' : '变化'}</td><td class="mono">${i.gapMaxDiff}</td></tr>`).join('');
    showDrill('专项演练 ① 同款远隔对验 + 横向挪柜身份不变', `
      <p>两件同为 MV-01 青花缠枝莲纹瓶，分置第 1 层板两端，底足间距 <b class="mono">${d.separationMm} mm（约 5.4 米）</b>，中间隔着大片空柜。</p>
      <table class="detail-table"><thead><tr><th>藏品</th><th>支撑签 ID</th><th>签号</th><th>实际接触托位</th><th>封存</th></tr></thead><tbody>${sigRows}</tbody></table>
      <p>独立签 ID：${d.distinctSignatureIds ? '<b class="ok">是（两张）</b>' : '<b class="bad2">否</b>'}；独立藏品身份：${d.distinctArtifactIds ? '<b class="ok">是</b>' : '<b class="bad2">否</b>'}。</p>
      <p>展柜横向移动 1km 后冷态重算：moveAllStable=${d.moveAllStable ? '<b class="ok">true</b>' : '<b class="bad2">false</b>'}</p>
      <table class="detail-table"><thead><tr><th>底样</th><th>藏品身份</th><th>签身份</th><th>封存印</th><th>间隙最大差</th></tr></thead><tbody>${moveRows}</tbody></table>
    `);
  });

  document.getElementById('cabDrillMove').addEventListener('click', () => {
    const report = board.moveCabinet([KM, 0, 0], { label: '浏览器演练：展柜横向移动一公里' });
    view.redraw();
    renderTable();
    if (selectedCaseId) renderDetail(board.findRow(selectedCaseId));
    const cross = originShiftCrossCheck([KM, 0, 0]);
    const changed = report.items.filter((i) => !(i.artifactIdentityUnchanged && i.sealSame && i.contactIdsSame && i.contactsSame && i.gapMaxDiff <= 1e-6));
    showDrill('专项演练 ② 横向挪动展柜 1km（已签藏品身份不得变）', `
      <p>新柜原点 origin=<span class="mono">${JSON.stringify(report.origin)}</span> mm（仅 origin 改变，柜内局部坐标不变）。</p>
      <p>36 件移动后复核 allStable=${report.allStable ? '<b class="ok">true</b>' : '<b class="bad2">false</b>'}；异常件 ${changed.length}。</p>
      <p>另对全部 36 件做“本地原生查询 vs 世界坐标逐托点穷查”一公里原点对照：allMatch=${cross.allMatch ? '<b class="ok">true</b>' : '<b class="bad2">false</b>'}，最大间隙差 ${Math.max(...cross.results.map((r) => r.maxGapDiff))} mm。</p>
      <p class="hint">三维画面始终使用柜内局部坐标渲染，所以平移后画面几何完全一致；HUD 中 origin 已更新。已签发的 SIG-artifactId / ZQ 签号 / SEAL 封存印均保持不变。</p>
    `);
  });

  document.getElementById('cabDrillPack').addEventListener('click', () => {
    const drill = packTransferDrill({ cabinet: buildDemoCabinet(), cases: buildBaseCases(), shift: [KM, 0, 0] });
    const trapRows = drill.projectionTrapHits
      .filter((h) => ['BASE-2P-03', 'BASE-SP-09', 'BASE-SP-10'].includes(h.caseId) && h.footId === 'F1')
      .map((h) => `<tr><td class="mono">${h.caseId}</td><td>${h.footId}</td><td class="mono small">${h.hits.map((x) => `${x.supportId}@z${x.capturedZ}(${x.supportKind},d=${x.distance.toFixed(1)})`).join('<br>')}</td></tr>`).join('');
    showDrill('专项演练 ③ 装箱 → 载荷转移：不得借原图像缓存签发新托位', `
      <p>先对展柜做俯视图像缓存（只存 XY 投影，丢失高程），再装箱横移 1km，随后用<b>冷态原生三维接触计算</b>重建看板并签核。</p>
      <p>冷签期间图像缓存读取次数 <b class="mono ${drill.coldCacheReads === 0 ? 'ok' : 'bad2'}">${drill.coldCacheReads}</b>（硬要求 0）；签发 ${drill.issuedCount} 张 / 驳回 ${drill.rejectedCount} 件；挪后复核 allStable=${drill.reverifyAllStable ? '<b class="ok">true</b>' : '<b class="bad2">false</b>'}。</p>
      <p>BASE-2P-03 原生实际接触托位：<b class="mono">${drill.bracketContactIds.join(', ')}</b>；是否排除同投影悬空点 S-BRK-A-FLOAT：<b class="${drill.bracketExcludesFloat ? 'ok' : 'bad2'}">${drill.bracketExcludesFloat ? '是' : '否'}</b>。BASE-SP-09 原生接触：<span class="mono">${drill.trapSuspendedContacts.length ? drill.trapSuspendedContacts.join(',') : '[]（零接触，判隔层悬空/projection-trap）'}</span>。</p>
      <p>对照：原图像缓存的二维投影查询会把真点与悬空诱饵一起“找”出来：</p>
      <table class="detail-table"><thead><tr><th>底样</th><th>足</th><th>图像缓存投影命中（含陷阱）</th></tr></thead><tbody>${trapRows}</tbody></table>
    `);
    focusCase('BASE-2P-03');
  });

  // ---------- 顶部页签切换 ----------
  const tabLocator = document.getElementById('tabLocator');
  const tabCabinet = document.getElementById('tabCabinet');
  const viewLocator = document.getElementById('viewLocator');
  const viewCabinet = document.getElementById('viewCabinet');
  function switchTab(name) {
    const isCab = name === 'cabinet';
    tabLocator.classList.toggle('on', !isCab);
    tabCabinet.classList.toggle('on', isCab);
    viewLocator.classList.toggle('active', !isCab);
    viewCabinet.classList.toggle('active', isCab);
    if (isCab) requestAnimationFrame(() => view.resize());
  }
  tabLocator.addEventListener('click', () => switchTab('locator'));
  tabCabinet.addEventListener('click', () => switchTab('cabinet'));

  renderTable();
  renderDetail(null);
  refreshStatus();

  window.__cabinet = {
    cabinet, board, view,
    focusCase,
    switchTab,
    drills: { duplicateIdentityDrill, originShiftCrossCheck, packTransferDrill },
  };
  return window.__cabinet;
}
