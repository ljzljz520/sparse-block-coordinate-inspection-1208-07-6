// 核准表渲染：把 AcceptanceBoard.formRows() 落成 Markdown / CSV / JSON 交付物。
import { canonicalJSON } from './units.js';

export const FORM_TITLE = '展柜摆放验收核准表（实摆底样 36 件）';

export function contactText(row) {
  if (!row.contacts.length) return '—（无托点接触）';
  return row.contacts
    .map((c) => `${c.supportId}[${c.footId}] g=${c.gap.toFixed(3)}mm`)
    .join('；');
}

export function toMarkdown(rows, meta = {}) {
  const lines = [];
  lines.push(`# ${FORM_TITLE}`);
  lines.push('');
  lines.push(`- 展柜：${meta.cabinetName || rows[0]?.cabinetId || 'C-DEMO'}（${meta.cabinetId || ''}）`);
  lines.push(`- 底样：三点稳托 12 件 / 只有两点着托 12 件 / 隔层悬空 12 件`);
  lines.push(`- 判定入口：冷态原生三维接触查询（空间哈希索引 × 逐托点穷查基准逐点核对）`);
  lines.push(`- 签发：核准 ${rows.filter((r) => r.decision === 'approved').length} 件，不予核准 ${rows.filter((r) => r.decision === 'rejected').length} 件`);
  if (meta.generatedAt) lines.push(`- 生成时间：${meta.generatedAt}`);
  lines.push('');
  lines.push('| # | 底样编号 | 藏品编号 | 品名/型号 | 场景 | 层板 | 实际接触的托位（托位[足点]@间隙） | 接触数 | 判定结果 | 签核 | 支撑签号 | 封存签印 |');
  lines.push('|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const r of rows) {
    const cell = (v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
    lines.push([
      r.seq,
      cell(r.caseId),
      cell(r.artifactId),
      `${cell(r.name)} / ${cell(r.modelId)}`,
      cell(r.scenarioLabel),
      cell(r.shelfId),
      cell(contactText(r)),
      r.contactCount,
      cell(r.verdictLabel),
      cell(r.decisionLabel),
      cell(r.signatureId || '—'),
      cell(r.seal.slice(0, 18) + '…'),
    ].join(' | '));
  }
  lines.push('');
  lines.push('## 逐件判定说明');
  lines.push('');
  for (const r of rows) {
    lines.push(`- **${r.caseId} · ${r.artifactId} · ${r.name}**（${r.scenarioLabel} / ${r.shelfId}）`);
    lines.push(`  - 实际接触托位：${contactText(r)}`);
    lines.push(`  - 判定：${r.verdictLabel}（${r.decisionLabel}）。${r.reason || ''}`);
    if (r.weightCheck) {
      lines.push(`  - 实摆验重：申报 ${r.weightCheck.declaredKg}kg / 称重 ${r.weightCheck.measuredKg}kg / 偏差 ${r.weightCheck.deltaKg}kg / ${r.weightCheck.ok ? '合格' : '超差'}`);
    }
    if (r.loadDistribution.length) {
      lines.push(`  - 载荷分配：${r.loadDistribution.map((l) => `${l.supportId}=${l.reactionKg}kg`).join('，')}`);
    }
    if (r.signatureId) lines.push(`  - 支撑签：${r.sigNo} / ${r.signatureId}，封存 ${r.seal}`);
    if (r.note) lines.push(`  - 底样备注：${r.note}`);
  }
  lines.push('');
  return lines.join('\n');
}

export function toCSV(rows) {
  const header = ['序号', '底样编号', '藏品编号', '品名', '型号', '场景', '展柜', '层板', '实际接触托位', '接触数', '判定', '处置', '支撑签号', '封存签印', '验重(申报/称重kg)'];
  const esc = (v) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [header.join(',')];
  for (const r of rows) {
    lines.push([
      r.seq, r.caseId, r.artifactId, r.name, r.modelId, r.scenarioLabel, r.cabinetId, r.shelfId,
      contactText(r), r.contactCount, r.verdictLabel, r.decisionLabel,
      r.signatureId || '', r.seal,
      `${r.weightCheck?.declaredKg ?? ''}/${r.weightCheck?.measuredKg ?? ''}`,
    ].map(esc).join(','));
  }
  return '﻿' + lines.join('\n'); // BOM，便于表格软件识别中文
}

export function toFormJSON(rows, meta = {}) {
  return canonicalJSON({
    title: FORM_TITLE,
    meta,
    summary: {
      total: rows.length,
      approved: rows.filter((r) => r.decision === 'approved').length,
      rejected: rows.filter((r) => r.decision === 'rejected').length,
      byScenario: rows.reduce((acc, r) => { acc[r.scenario] = (acc[r.scenario] || 0) + 1; return acc; }, {}),
      signatures: rows.filter((r) => r.signatureId).map((r) => ({
        signatureId: r.signatureId, sigNo: r.sigNo, artifactId: r.artifactId, caseId: r.caseId, seal: r.seal,
      })),
    },
    rows,
  });
}
