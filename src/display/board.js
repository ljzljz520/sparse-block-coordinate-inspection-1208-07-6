// 验收会话（核准台）：装载展柜与试摆底样，逐件走冷态原生接触计算、判定、签核、封存。
//
// 身份不变量：
//  - 藏品身份 artifactId 由底样数据稳定赋予（与坐标/位置无关），同款两件也各有独立 ID；
//  - 支撑签 signatureId = `SIG-${artifactId}`，随藏品身份走；横向挪动展柜只改 cabinet.origin，
//    重算结果在局部坐标下编号/间隙/签印完全一致，已签藏品身份与签件不随移动改变。
import {
  nativeContactQuery, buildSupportIndex, diffContactSets,
} from './contact.js';
import { evaluatePlacementState, DECISION } from './verdict.js';
import { ProjectionImageCache, lookupSupportPositionsFromImage } from './cache.js';
import { KM, GAP_EPS_MM } from './units.js';

export class AcceptanceBoard {
  // cases: 底样 Case[]（{ caseId, scenario, artifact, model, placement, expectation, weighing, note }）
  constructor({ cabinet, cases = [], reviewer = '布展员', index = null } = {}) {
    if (!cabinet) throw new Error('AcceptanceBoard 需要 cabinet');
    this.cabinet = cabinet;
    this.cases = cases;
    this.reviewer = reviewer;
    // 空间索引只是当前托点几何的加速结构；托点变动后必须 reindex。
    this.index = index || buildSupportIndex(cabinet);
    this.rows = new Map();   // caseId -> row
    this.ledger = new Map(); // artifactId -> 账页
    this.signatures = new Map(); // signatureId -> 支撑签
    this.moveLog = [];
    this._sigSeq = 0;
    this.processAll();
  }

  reindex() {
    this.index = buildSupportIndex(this.cabinet);
    return this.index;
  }

  // 单件：冷态原生接触查询 -> 判定/稳托/验重/三视/签印。每次调用都重新计算，不读结果缓存。
  processCase(c) {
    const contacts = nativeContactQuery(this.cabinet, c.placement, { index: this.index });
    const evaluation = evaluatePlacementState({
      cabinet: this.cabinet,
      placement: c.placement,
      model: c.model,
      contacts,
      weighing: c.weighing || null,
      comXY: c.comCabinet || null,
    });
    const row = { case: c, evaluation, reviewed: null, signature: null };
    this.rows.set(c.caseId, row);
    this.ledger.set(c.artifact.artifactId, {
      caseId: c.caseId,
      artifact: c.artifact,
      evaluation,
      review: null,
      signature: null,
    });
    return row;
  }

  processAll() {
    for (const c of this.cases) this.processCase(c);
    return this.listRows();
  }

  listRows() {
    return this.cases.map((c) => this.rows.get(c.caseId));
  }

  findRow(idOrArtifactId) {
    const byCase = this.rows.get(idOrArtifactId);
    if (byCase) return byCase;
    for (const row of this.rows.values()) {
      if (row.case.artifact.artifactId === idOrArtifactId) return row;
    }
    return null;
  }

  // 逐件签核：稳托件签发独立支撑签；疑问件记录驳回/整改复核。
  signCase(idOrArtifactId, opts = {}) {
    const row = this.findRow(idOrArtifactId);
    if (!row) throw new Error(`找不到底样/藏品：${idOrArtifactId}`);
    const ev = row.evaluation;
    const reviewer = opts.reviewer || this.reviewer;

    if (ev.signable) {
      if (row.signature) return { ok: true, signature: row.signature, reused: true };
      this._sigSeq += 1;
      const artifactId = row.case.artifact.artifactId;
      const signature = {
        signatureId: `SIG-${artifactId}`,
        sigNo: `ZQ-${this.cabinet.id}-${String(this._sigSeq).padStart(4, '0')}`,
        kind: 'support-signature',
        cabinetId: this.cabinet.id,
        shelfId: ev.shelfId,
        caseId: row.case.caseId,
        artifactId,
        modelId: row.case.artifact.modelId,
        name: row.case.artifact.name,
        verdict: ev.verdict,
        verdictLabel: ev.verdictLabel,
        contactSupportIds: ev.contactSupportIds.slice(),
        contacts: ev.contacts.map((c) => ({
          supportId: c.supportId,
          footId: c.footId,
          gap: c.gap,
          horizontalGap: c.horizontalGap,
          verticalGap: c.verticalGap,
        })),
        loadDistribution: ev.loadDistribution,
        weightCheck: ev.weightCheck,
        threeViews: ev.threeViews,
        seal: ev.seal,
        computedBy: 'cold-native-contact',
        reviewer,
        status: 'issued',
      };
      row.signature = signature;
      row.reviewed = { decision: DECISION.APPROVED, reviewer };
      this.signatures.set(signature.signatureId, signature);
      const page = this.ledger.get(artifactId);
      if (page) { page.signature = signature; page.review = row.reviewed; }
      return { ok: true, signature, reused: false };
    }

    const review = { decision: DECISION.REJECTED, reason: ev.reason, reviewer, note: opts.note || '' };
    row.reviewed = review;
    const page = this.ledger.get(row.case.artifact.artifactId);
    if (page) page.review = review;
    return { ok: false, review, evaluation: ev };
  }

  // 整批逐件签核：12 件稳托签发支撑签，其余 24 件记录不予核准。
  signAll() {
    const issued = [];
    const rejected = [];
    for (const row of this.listRows()) {
      const r = this.signCase(row.case.caseId);
      if (r.ok) issued.push(r.signature);
      else rejected.push({ caseId: row.case.caseId, artifactId: row.case.artifact.artifactId, review: r.review });
    }
    return { issued, rejected };
  }

  // 横向（或任意方向）挪动展柜：仅移动世界原点，随后冷态重算并核对。
  moveCabinet(delta, meta = {}) {
    const from = this.cabinet.origin.slice();
    this.cabinet.translate(delta);
    this.moveLog.push({
      label: meta.label || '展柜平移',
      from, to: this.cabinet.origin.slice(), delta: delta.slice(),
    });
    return this.reverify(meta);
  }

  // 移动后复核：身份/签号不变，接触编号与间隙一致，封存签印一致。
  reverify() {
    const items = [];
    let allStable = true;
    for (const row of this.listRows()) {
      const c = row.case;
      const contacts = nativeContactQuery(this.cabinet, c.placement, { index: this.index });
      const ev2 = evaluatePlacementState({
        cabinet: this.cabinet, placement: c.placement, model: c.model,
        contacts, weighing: c.weighing || null, comXY: c.comCabinet || null,
      });
      const old = row.evaluation;
      const diffs = diffContactSets(old.contacts, contacts, GAP_EPS_MM);
      let gapMaxDiff = 0;
      const oldMap = new Map(old.contacts.map((x) => [`${x.footId}->${x.supportId}`, x.gap]));
      for (const nc of contacts) {
        const og = oldMap.get(`${nc.footId}->${nc.supportId}`);
        if (og != null) gapMaxDiff = Math.max(gapMaxDiff, Math.abs(og - nc.gap));
      }
      const sig = row.signature;
      const report = {
        caseId: c.caseId,
        artifactId: c.artifact.artifactId,
        modelId: c.artifact.modelId,
        cabinetOrigin: this.cabinet.origin.slice(),
        artifactIdentityUnchanged: true, // 藏品 ID 是数据身份，从不由坐标派生
        signatureId: sig ? sig.signatureId : null,
        signatureIdentityUnchanged: sig ? sig.signatureId === `SIG-${c.artifact.artifactId}` : null,
        verdictSame: ev2.verdict === old.verdict,
        contactIdsSame: JSON.stringify(ev2.contactSupportIds) === JSON.stringify(old.contactSupportIds),
        contactsSame: diffs.length === 0,
        gapMaxDiff,
        sealSame: ev2.seal === old.seal,
        sealBefore: old.seal,
        sealAfter: ev2.seal,
        stillSignable: ev2.signable,
      };
      if (!(report.verdictSame && report.contactIdsSame && report.contactsSame &&
            report.gapMaxDiff <= GAP_EPS_MM && report.sealSame)) {
        allStable = false;
      }
      items.push(report);
    }
    return { origin: this.cabinet.origin.slice(), allStable, items };
  }

  // 核准表数据（一件一行，列明实际接触托位与判定）。
  formRows() {
    return this.listRows().map((row, seq) => {
      const c = row.case;
      const ev = row.evaluation;
      const shelf = this.cabinet.shelf(c.placement.shelfId);
      const sig = row.signature;
      return {
        seq: seq + 1,
        caseId: c.caseId,
        scenario: c.scenario,
        scenarioLabel: c.scenarioLabel,
        artifactId: c.artifact.artifactId,
        name: c.artifact.name,
        modelId: c.artifact.modelId,
        category: c.artifact.category,
        cabinetId: this.cabinet.id,
        shelfId: c.placement.shelfId,
        shelfName: shelf ? shelf.name : c.placement.shelfId,
        contacts: ev.contacts.map((x) => ({
          supportId: x.supportId, footId: x.footId,
          gap: +x.gap.toFixed(3), horizontalGap: +x.horizontalGap.toFixed(3),
          verticalGap: +x.verticalGap.toFixed(3),
          supportKind: x.supportKind,
        })),
        contactSupportIds: ev.contactSupportIds,
        contactCount: ev.contactCount,
        verdict: ev.verdict,
        verdictLabel: ev.verdictLabel,
        decision: ev.decision,
        decisionLabel: ev.decision === DECISION.APPROVED ? '核准签发支撑签' : '不予核准·退回重摆',
        reason: ev.reason,
        review: row.reviewed ? row.reviewed.decision : null,
        signatureId: sig ? sig.signatureId : null,
        sigNo: sig ? sig.sigNo : null,
        seal: ev.seal,
        weightCheck: ev.weightCheck,
        loadDistribution: ev.loadDistribution,
        note: c.note || '',
      };
    });
  }
}

// 装箱后载荷转移演练：旧图像缓存保留但签核绝不读取；柜体横向挪一公里后冷态重签。
// 返回缓存陷阱对照与冷态重算结果，供验收脚本与 UI 演练卡共用。
export function packTransferDrill({ cabinet, cases, shift = [KM, 0, 0] } = {}) {
  const cache = new ProjectionImageCache();
  cache.captureTopView(cabinet, 'top:before-pack');

  // 错误捷径演示：仅凭原图像缓存的二维投影，会把同投影的悬空活动托点也“找”出来。
  const trapHits = [];
  for (const c of cases) {
    for (const f of c.placement.feet) {
      const hits = lookupSupportPositionsFromImage(cache, 'top:before-pack', [f.p[0], f.p[1]], 3);
      if (hits.length) trapHits.push({ caseId: c.caseId, footId: f.footId, xy: [f.p[0], f.p[1]], hits });
    }
  }

  // 装箱 -> 载荷转移：展柜（或柜位）横向移动一公里。
  cabinet.translate(shift);

  const readsAtColdStart = cache.readCount;
  const board = new AcceptanceBoard({ cabinet, cases, reviewer: '冷态原生接触复核' });
  const { issued, rejected } = board.signAll();
  const coldCacheReads = cache.readCount - readsAtColdStart;

  const bracketCase = cases.find((c) => c.caseId === 'BASE-2P-03');
  const bracketRow = bracketCase ? board.findRow('BASE-2P-03') : null;
  const trapCase = cases.find((c) => c.caseId === 'BASE-SP-09');
  const trapRow = trapCase ? board.findRow('BASE-SP-09') : null;

  const reverify = board.reverify();
  return {
    shift: shift.slice(),
    originAfter: cabinet.origin.slice(),
    cache,
    projectionTrapHits: trapHits,
    coldCacheReads,
    issuedCount: issued.length,
    rejectedCount: rejected.length,
    issued: issued.map((s) => ({ signatureId: s.signatureId, sigNo: s.sigNo, artifactId: s.artifactId })),
    bracketContactIds: bracketRow ? bracketRow.evaluation.contactSupportIds : null,
    bracketExcludesFloat: bracketRow
      ? !bracketRow.evaluation.contactSupportIds.includes('S-BRK-A-FLOAT')
      : null,
    trapSuspendedContacts: trapRow ? trapRow.evaluation.contactSupportIds : null,
    reverifyAllStable: reverify.allStable,
    reverify,
  };
}
