import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { db, runInTransaction } from './db.js';
import type { User } from '../types/index.js';
import { isUserAuthorizedForBU } from './auth.js';
import { logAuditEvent } from './audit.js';
import { initHitlSchema, invokePythonEngineBridge } from './hitl-service.js';

function tableExists(name: string): boolean {
  return Boolean(
    db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name)
  );
}

export class DataManagerError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

const VALID_L1_IDS = new Set([
  'L1-01',
  'L1-02',
  'L1-03',
  'L1-04',
  'L1-05',
  'L1-06',
  'L1-07',
  'L1-08',
  'L1-PENDING',
]);

const FREQ_TO_ANNUAL_EVENTS: Record<number, { text: string; multiplier: number }> = {
  1: { text: 'أقل من مرة سنوياً (1-2 سنوات)', multiplier: 0.5 },
  2: { text: 'مرة سنوياً تقريباً', multiplier: 1 },
  3: { text: 'عدة مرات سنوياً (ربع سنوي)', multiplier: 4 },
  4: { text: 'شهرياً تقريباً (12 مرة/سنة)', multiplier: 12 },
  5: { text: 'أسبوعياً أو يومياً (24+ مرة/سنة)', multiplier: 24 },
};

function computeFinancialLevel(amountEgp: number): number {
  if (amountEgp <= 150_000) return 1;
  if (amountEgp <= 500_000) return 2;
  if (amountEgp <= 1_500_000) return 3;
  if (amountEgp <= 3_000_000) return 4;
  return 5;
}

function levelToRatingCode(lvl: number): 'L' | 'M' | 'H' | 'VH' | 'C' {
  if (lvl <= 1) return 'L';
  if (lvl === 2) return 'M';
  if (lvl === 3) return 'H';
  if (lvl === 4) return 'VH';
  return 'C';
}

function getActorRole(user: User, unitId?: string): string {
  if (user.roles.some((r) => r.role === 'RISK_ADMIN')) return 'RISK_ADMIN';
  if (unitId) {
    const match = user.roles.find(
      (r) => r.unit_id === unitId && (r.role === 'MAKER' || String(r.role) === 'BU_MAKER')
    );
    if (match) return match.role;
  }
  return user.roles[0]?.role || 'MAKER';
}

function getAuthorizedWriteUnitIds(user: User): { isGlobalAdmin: boolean; unitIds: string[] } {
  const isGlobalAdmin = user.roles.some((r) => r.role === 'RISK_ADMIN');
  if (isGlobalAdmin) {
    const allUnits = db.prepare('SELECT id FROM business_units ORDER BY code').all() as Array<{ id: string }>;
    return { isGlobalAdmin: true, unitIds: allUnits.map((u) => u.id) };
  }
  const allowed = Array.from(
    new Set(
      user.roles
        .filter((r) => r.role === 'MAKER' || String(r.role) === 'BU_MAKER')
        .map((r) => r.unit_id)
    )
  );
  return { isGlobalAdmin: false, unitIds: allowed };
}

function assertAnyDataManagerWriteAccess(user: User): { isGlobalAdmin: boolean; unitIds: string[] } {
  const scope = getAuthorizedWriteUnitIds(user);
  if (!scope.isGlobalAdmin && scope.unitIds.length === 0) {
    throw new DataManagerError(
      'غير مصرح: تعديل قاعدة البيانات وإدخال البيانات أو حذف الملفات مخصص لمُعد التقييم (Maker) أو مدير النظام فقط.',
      403
    );
  }
  return scope;
}

function assertUnitWriteAccess(user: User, unitId: string): void {
  if (!unitId) {
    throw new DataManagerError('معرف الوحدة التنظيمية مطلوب.', 400);
  }
  if (!isUserAuthorizedForBU(user, unitId, ['MAKER', 'BU_MAKER', 'RISK_ADMIN'])) {
    throw new DataManagerError(
      `غير مصرح: لا تملك صلاحية تعديل البيانات أو حذف الملفات في الوحدة (${unitId}).`,
      403
    );
  }
}

function isAssessmentLocked(assessmentId: string): { locked: boolean; assessment: any; meta: any } {
  initHitlSchema();
  const assessment = db.prepare('SELECT * FROM rcsa_assessments WHERE id = ?').get(assessmentId) as any;
  if (!assessment) {
    throw new DataManagerError('التقييم المرتبط غير موجود.', 404);
  }
  const meta = db.prepare('SELECT * FROM hitl_assessment_meta WHERE assessment_id = ?').get(assessmentId) as any;
  const locked =
    assessment.status === 'APPROVED' ||
    assessment.status === 'SUBMITTED' ||
    meta?.workflow_status === 'APPROVED' ||
    meta?.workflow_status === 'IN_REVIEW';
  return { locked, assessment, meta };
}

function assertAssessmentEditable(assessmentId: string): { assessment: any; meta: any } {
  const { locked, assessment, meta } = isAssessmentLocked(assessmentId);
  if (locked) {
    throw new DataManagerError(
      'السجل مقفل للحوكمة (معتمد نهائياً أو قيد المراجعة): لا يمكن تعديله أو حذفه. أنشئ مسودة تحديث جديدة بدلاً من ذلك.',
      409
    );
  }
  return { assessment, meta };
}

function refreshBuSourceCoverage(unitId: string): void {
  const cov = db.prepare('SELECT * FROM bu_source_coverage WHERE unit_id = ?').get(unitId) as any;
  if (!cov) return;

  const incCnt = (
    db.prepare('SELECT count(*) as cnt FROM historical_incidents WHERE unit_id = ?').get(unitId) as { cnt: number }
  ).cnt;
  const findingCnt = (
    db.prepare('SELECT count(*) as cnt FROM audit_findings WHERE unit_id = ?').get(unitId) as { cnt: number }
  ).cnt;
  const sopCnt = (
    db.prepare("SELECT count(*) as cnt FROM documents WHERE unit_id = ? AND file_type = 'SOP'").get(unitId) as {
      cnt: number;
    }
  ).cnt;

  db.prepare(`
    UPDATE bu_source_coverage
    SET incidents_count = ?,
        audit_findings_count = ?,
        incidents_status = CASE WHEN ? > 0 THEN 'AVAILABLE' ELSE 'MISSING_DOCUMENT' END,
        audit_findings_status = CASE WHEN ? > 0 THEN 'AVAILABLE' ELSE 'MISSING_DOCUMENT' END,
        sop_status = CASE WHEN ? > 0 OR sop_procedures_count > 0 THEN 'AVAILABLE' ELSE 'MISSING_DOCUMENT' END
    WHERE unit_id = ?
  `).run(incCnt, findingCnt, incCnt, findingCnt, sopCnt, unitId);
}

function recomputeRiskResidualFromControls(riskId: string): void {
  const risk = db.prepare('SELECT * FROM risks WHERE id = ?').get(riskId) as any;
  if (!risk) return;

  const linkedControls = db
    .prepare(`
      SELECT c.rrf_value, rc.control_status, rc.is_active_for_residual
      FROM risk_controls rc
      JOIN controls c ON c.id = rc.control_id
      WHERE rc.risk_id = ?
    `)
    .all(riskId) as Array<{ rrf_value: number; control_status: string; is_active_for_residual: number }>;

  let maxRrf = 0;
  for (const c of linkedControls) {
    if (c.control_status !== 'PROPOSED' && c.is_active_for_residual !== 0) {
      const val = Number(c.rrf_value || 0);
      const norm = val > 1 ? Math.min(val / 100, 0.99) : Math.max(0, Math.min(val, 0.99));
      if (norm > maxRrf) maxRrf = norm;
    }
  }

  const eal = Number(risk.expected_annual_loss || risk.financial_impact_amount || 50_000);
  const resLoss = Math.round(eal * (1 - maxRrf));
  const resLevel = computeFinancialLevel(resLoss);
  const resRating = levelToRatingCode(resLevel);

  db.prepare(`
    UPDATE risks
    SET applied_max_rrf = ?,
        residual_loss_amount = ?,
        residual_risk_rating = ?
    WHERE id = ?
  `).run(maxRrf, resLoss, resRating, riskId);

  // Sync hitl_risk_packages if row exists
  const pkg = db
    .prepare('SELECT * FROM hitl_risk_packages WHERE assessment_id = ? AND risk_id = ?')
    .get(risk.assessment_id, risk.risk_master_id) as any;

  if (pkg) {
    try {
      const calcOut = JSON.parse(pkg.calculated_output_json || '{}');
      calcOut.effective_max_rrf = maxRrf;
      calcOut.residual_financial_amount_egp = resLoss;
      calcOut.continuous_residual_rating = resRating;
      db.prepare(`
        UPDATE hitl_risk_packages
        SET calculated_output_json = ?,
            updated_at = datetime('now')
        WHERE id = ?
      `).run(JSON.stringify(calcOut), pkg.id);
    } catch {
      // Ignore malformed legacy JSON
    }
  }
}

export function getDataManagerOverview(user: User, filterUnitId?: string) {
  const scope = assertAnyDataManagerWriteAccess(user);

  if (filterUnitId && !scope.unitIds.includes(filterUnitId)) {
    throw new DataManagerError(`غير مصرح بالوصول إلى بيانات الوحدة (${filterUnitId}).`, 403);
  }

  const targetUnitIds = filterUnitId ? [filterUnitId] : scope.unitIds;
  if (targetUnitIds.length === 0) {
    return {
      units: [],
      documents: [],
      assessments: [],
      risks: [],
      controls: [],
      action_plans: [],
      historical_incidents: [],
      taxonomy_l1: [],
      esg_catalogue: [],
    };
  }

  const placeholders = targetUnitIds.map(() => '?').join(',');

  const units = db
    .prepare(`
      SELECT bu.*,
        (SELECT count(*) FROM documents d WHERE d.unit_id = bu.id) as documents_count,
        (SELECT count(*) FROM rcsa_assessments a WHERE a.unit_id = bu.id) as assessments_count,
        (SELECT count(*) FROM rcsa_assessments a WHERE a.unit_id = bu.id AND a.status = 'APPROVED') as approved_count,
        (SELECT count(*) FROM risks r JOIN rcsa_assessments a ON a.id = r.assessment_id WHERE a.unit_id = bu.id) as risks_count
      FROM business_units bu
      WHERE bu.id IN (${placeholders})
      ORDER BY bu.code ASC
    `)
    .all(...targetUnitIds) as any[];

  const rawDocs = db
    .prepare(`
      SELECT d.*,
        bu.name_ar as unit_name_ar,
        bu.name_en as unit_name_en,
        bu.code as unit_code,
        u.full_name as uploader_name,
        (SELECT count(*) FROM document_chunks dc WHERE dc.document_id = d.id) as chunks_count,
        (SELECT count(*) FROM historical_incidents hi WHERE hi.source_document_id = d.id) as referenced_incidents_count,
        (SELECT count(*) FROM audit_findings af WHERE af.source_document_id = d.id) as referenced_findings_count
      FROM documents d
      JOIN business_units bu ON bu.id = d.unit_id
      LEFT JOIN users u ON u.employee_id = d.uploaded_by
      WHERE d.unit_id IN (${placeholders})
      ORDER BY d.uploaded_at DESC, d.id DESC
    `)
    .all(...targetUnitIds) as any[];

  const uploadsRoot = path.resolve(process.cwd(), 'data', 'uploads');
  const documents = rawDocs.map((d) => {
    let fileExistsOnDisk = false;
    let fileSizeBytes: number | null = null;
    if (typeof d.filename === 'string' && d.filename.trim()) {
      const candidate = path.resolve(process.cwd(), d.filename);
      if (candidate.startsWith(uploadsRoot + path.sep) && fs.existsSync(candidate)) {
        try {
          const stat = fs.statSync(candidate);
          if (stat.isFile()) {
            fileExistsOnDisk = true;
            fileSizeBytes = stat.size;
          }
        } catch {
          // ignore
        }
      }
    }
    return {
      ...d,
      display_name: path.basename(String(d.filename || d.id)),
      file_exists_on_disk: fileExistsOnDisk,
      file_size_bytes: fileSizeBytes,
      is_system_manual_registry: String(d.id).startsWith('DOC-MANUAL-'),
    };
  });

  const rawAssessments = db
    .prepare(`
      SELECT a.*,
        bu.name_ar as unit_name_ar,
        bu.name_en as unit_name_en,
        hm.workflow_status,
        hm.revision,
        (SELECT count(*) FROM risks r WHERE r.assessment_id = a.id) as risks_count
      FROM rcsa_assessments a
      JOIN business_units bu ON bu.id = a.unit_id
      LEFT JOIN hitl_assessment_meta hm ON hm.assessment_id = a.id
      WHERE a.unit_id IN (${placeholders})
      ORDER BY a.updated_at DESC, a.version_number DESC
    `)
    .all(...targetUnitIds) as any[];

  const assessments = rawAssessments.map((a) => ({
    ...a,
    is_locked:
      a.status === 'APPROVED' ||
      a.status === 'SUBMITTED' ||
      a.workflow_status === 'APPROVED' ||
      a.workflow_status === 'IN_REVIEW',
  }));

  const rawRisks = db
    .prepare(`
      SELECT r.*,
        a.unit_id,
        a.title as assessment_title,
        a.status as assessment_status,
        hm.workflow_status,
        bu.name_ar as unit_name_ar,
        bu.name_en as unit_name_en,
        rt.name_ar as taxonomy_l1_name_ar,
        rt.name_en as taxonomy_l1_name_en,
        (SELECT count(*) FROM risk_controls rc WHERE rc.risk_id = r.id) as controls_count,
        (SELECT count(*) FROM action_plans ap WHERE ap.risk_id = r.id) as action_plans_count
      FROM risks r
      JOIN rcsa_assessments a ON a.id = r.assessment_id
      JOIN business_units bu ON bu.id = a.unit_id
      LEFT JOIN hitl_assessment_meta hm ON hm.assessment_id = a.id
      LEFT JOIN risk_taxonomy rt ON rt.taxonomy_id = r.taxonomy_l1_id
      WHERE a.unit_id IN (${placeholders})
      ORDER BY r.created_at DESC, r.risk_code ASC
    `)
    .all(...targetUnitIds) as any[];

  const risks = rawRisks.map((r) => ({
    ...r,
    is_locked:
      r.assessment_status === 'APPROVED' ||
      r.assessment_status === 'SUBMITTED' ||
      r.workflow_status === 'APPROVED' ||
      r.workflow_status === 'IN_REVIEW',
  }));

  const rawControls = db
    .prepare(`
      SELECT c.*,
        rc.id as risk_control_id,
        rc.risk_id,
        rc.control_status,
        rc.is_active_for_residual,
        r.risk_code,
        r.process_name as risk_process_name,
        a.id as assessment_id,
        a.unit_id,
        a.status as assessment_status,
        hm.workflow_status,
        bu.name_ar as unit_name_ar,
        bu.name_en as unit_name_en
      FROM controls c
      JOIN risk_controls rc ON rc.control_id = c.id
      JOIN risks r ON r.id = rc.risk_id
      JOIN rcsa_assessments a ON a.id = r.assessment_id
      JOIN business_units bu ON bu.id = a.unit_id
      LEFT JOIN hitl_assessment_meta hm ON hm.assessment_id = a.id
      WHERE a.unit_id IN (${placeholders})
      ORDER BY c.created_at DESC, c.control_code ASC
    `)
    .all(...targetUnitIds) as any[];

  const controls = rawControls.map((c) => ({
    ...c,
    is_locked:
      c.assessment_status === 'APPROVED' ||
      c.assessment_status === 'SUBMITTED' ||
      c.workflow_status === 'APPROVED' ||
      c.workflow_status === 'IN_REVIEW',
  }));

  const rawActionPlans = db
    .prepare(`
      SELECT ap.*,
        r.risk_code,
        r.process_name as risk_process_name,
        a.id as assessment_id,
        a.unit_id,
        a.status as assessment_status,
        hm.workflow_status,
        bu.name_ar as unit_name_ar,
        bu.name_en as unit_name_en
      FROM action_plans ap
      JOIN risks r ON r.id = ap.risk_id
      JOIN rcsa_assessments a ON a.id = r.assessment_id
      JOIN business_units bu ON bu.id = a.unit_id
      LEFT JOIN hitl_assessment_meta hm ON hm.assessment_id = a.id
      WHERE a.unit_id IN (${placeholders})
      ORDER BY ap.created_at DESC
    `)
    .all(...targetUnitIds) as any[];

  const action_plans = rawActionPlans.map((ap) => ({
    ...ap,
    is_locked:
      ap.assessment_status === 'APPROVED' ||
      ap.assessment_status === 'SUBMITTED' ||
      ap.workflow_status === 'APPROVED' ||
      ap.workflow_status === 'IN_REVIEW',
  }));

  const historical_incidents = db
    .prepare(`
      SELECT hi.*,
        bu.name_ar as unit_name_ar,
        bu.name_en as unit_name_en,
        d.filename as source_filename
      FROM historical_incidents hi
      JOIN business_units bu ON bu.id = hi.unit_id
      LEFT JOIN documents d ON d.id = hi.source_document_id
      WHERE hi.unit_id IN (${placeholders})
      ORDER BY hi.incident_code ASC
    `)
    .all(...targetUnitIds) as any[];

  const taxonomy_l1 = db
    .prepare("SELECT taxonomy_id, name_ar, name_en FROM risk_taxonomy WHERE level = 'L1' ORDER BY taxonomy_id ASC")
    .all() as any[];

  let esg_catalogue: any[] = [];
  try {
    esg_catalogue = db
      .prepare('SELECT esg_id, item_number, risk_name_ar, esg_driver FROM esg_catalogue ORDER BY item_number ASC')
      .all() as any[];
  } catch {
    esg_catalogue = [];
  }

  return {
    units,
    documents,
    assessments,
    risks,
    controls,
    action_plans,
    historical_incidents,
    taxonomy_l1,
    esg_catalogue,
  };
}

export function deleteUploadedFile(documentId: string, user: User) {
  assertAnyDataManagerWriteAccess(user);
  const doc = db.prepare('SELECT * FROM documents WHERE id = ?').get(documentId) as any;
  if (!doc) {
    throw new DataManagerError('الملف المطلوب غير موجود في قاعدة البيانات.', 404);
  }
  assertUnitWriteAccess(user, doc.unit_id);

  let removedChunks = 0;
  let removedIncidents = 0;
  let removedFindings = 0;
  let unlinkedSessions = 0;

  runInTransaction(() => {
    const sessions = db
      .prepare('SELECT id, uploaded_document_ids_json FROM rcsa_workflow_sessions WHERE unit_id = ?')
      .all(doc.unit_id) as Array<{ id: string; uploaded_document_ids_json: string | null }>;

    for (const sess of sessions) {
      if (!sess.uploaded_document_ids_json) continue;
      try {
        const list = JSON.parse(sess.uploaded_document_ids_json);
        if (Array.isArray(list) && list.includes(documentId)) {
          const nextList = list.filter((id: string) => id !== documentId);
          db.prepare(
            "UPDATE rcsa_workflow_sessions SET uploaded_document_ids_json = ?, updated_at = datetime('now') WHERE id = ?"
          ).run(JSON.stringify(nextList), sess.id);
          unlinkedSessions++;
        }
      } catch {
        // ignore invalid session JSON
      }
    }

    if (tableExists('control_sop_evidence_links')) {
      db.prepare(`
        DELETE FROM control_sop_evidence_links
        WHERE sop_chunk_id IN (SELECT id FROM document_chunks WHERE document_id = ?)
      `).run(documentId);
    }

    if (tableExists('control_incident_evidence_links')) {
      db.prepare(`
        DELETE FROM control_incident_evidence_links
        WHERE incident_id IN (SELECT id FROM historical_incidents WHERE source_document_id = ?)
      `).run(documentId);
    }

    if (tableExists('control_audit_finding_links')) {
      db.prepare(`
        DELETE FROM control_audit_finding_links
        WHERE audit_finding_id IN (SELECT id FROM audit_findings WHERE source_document_id = ?)
      `).run(documentId);
    }

    const incRes = db.prepare('DELETE FROM historical_incidents WHERE source_document_id = ?').run(documentId);
    removedIncidents = incRes.changes;

    const findRes = db.prepare('DELETE FROM audit_findings WHERE source_document_id = ?').run(documentId);
    removedFindings = findRes.changes;

    const chunkRes = db.prepare('DELETE FROM document_chunks WHERE document_id = ?').run(documentId);
    removedChunks = chunkRes.changes;

    db.prepare('DELETE FROM documents WHERE id = ?').run(documentId);

    refreshBuSourceCoverage(doc.unit_id);

    logAuditEvent({
      userId: user.employee_id,
      userRole: getActorRole(user, doc.unit_id),
      unitId: doc.unit_id,
      entityType: 'DOCUMENT',
      entityId: documentId,
      action: 'DELETE_DOCUMENT',
      beforeState: {
        id: doc.id,
        filename: doc.filename,
        file_type: doc.file_type,
        unit_id: doc.unit_id,
        removed_chunks: removedChunks,
      },
      afterState: null,
      changeSummary: `حذف الملف المرفوع (${path.basename(String(doc.filename || doc.id))}) ومقاطعه (${removedChunks}) بواسطة ${user.full_name}`,
    });
  });

  // Delete physical file strictly inside data/uploads/
  let diskFileDeleted = false;
  if (typeof doc.filename === 'string' && doc.filename.trim()) {
    const uploadsRoot = path.resolve(process.cwd(), 'data', 'uploads');
    const resolvedPath = path.resolve(process.cwd(), doc.filename);
    if (resolvedPath.startsWith(uploadsRoot + path.sep) && fs.existsSync(resolvedPath)) {
      try {
        fs.unlinkSync(resolvedPath);
        diskFileDeleted = true;
      } catch {
        // Ignore if file already removed on disk
      }
    }
  }

  return {
    deleted_document_id: documentId,
    removed_chunks: removedChunks,
    removed_incidents: removedIncidents,
    removed_findings: removedFindings,
    unlinked_sessions: unlinkedSessions,
    disk_file_deleted: diskFileDeleted,
  };
}

export function updateUploadedFile(
  documentId: string,
  payload: { filename?: string; file_type?: string; unit_id?: string },
  user: User
) {
  assertAnyDataManagerWriteAccess(user);
  const existing = db.prepare('SELECT * FROM documents WHERE id = ?').get(documentId) as any;
  if (!existing) {
    throw new DataManagerError('الملف المطلوب غير موجود في قاعدة البيانات.', 404);
  }
  assertUnitWriteAccess(user, existing.unit_id);

  const validTypes = new Set(['SOP', 'AUDIT_REPORT', 'INCIDENT_LOG', 'PREVIOUS_RCSA']);
  const nextType =
    typeof payload.file_type === 'string' && validTypes.has(payload.file_type.trim().toUpperCase())
      ? payload.file_type.trim().toUpperCase()
      : existing.file_type;

  const targetUnitId =
    typeof payload.unit_id === 'string' && payload.unit_id.trim()
      ? payload.unit_id.trim()
      : existing.unit_id;
  if (targetUnitId !== existing.unit_id) {
    assertUnitWriteAccess(user, targetUnitId);
    const targetUnit = db.prepare('SELECT id FROM business_units WHERE id = ?').get(targetUnitId);
    if (!targetUnit) {
      throw new DataManagerError('الوحدة التنظيمية المستهدفة غير موجودة.', 404);
    }
  }

  let nextFilename = String(existing.filename || '');
  const currentBasename = path.basename(nextFilename).replace(/^\d{10,}_/, '');
  const requestedName = typeof payload.filename === 'string' ? payload.filename.trim() : '';

  if (requestedName && requestedName !== currentBasename && requestedName !== nextFilename) {
    const existingExt = path.extname(nextFilename);
    let safeBase = path.basename(requestedName).replace(/[^a-zA-Z0-9._\u0600-\u06FF-]/g, '_');
    if (existingExt && !path.extname(safeBase)) {
      safeBase = `${safeBase}${existingExt}`;
    }
    const uploadsRoot = path.resolve(process.cwd(), 'data', 'uploads');
    const oldResolved = path.resolve(process.cwd(), nextFilename);
    const newRelPath = path.join('data', 'uploads', targetUnitId, `${Date.now()}_${safeBase}`);
    const newResolved = path.resolve(process.cwd(), newRelPath);

    if (fs.existsSync(oldResolved)) {
      fs.mkdirSync(path.dirname(newResolved), { recursive: true });
      if (oldResolved.startsWith(uploadsRoot + path.sep)) {
        fs.renameSync(oldResolved, newResolved);
      } else {
        fs.copyFileSync(oldResolved, newResolved);
      }
      nextFilename = newRelPath;
    } else {
      nextFilename = safeBase;
    }
  }

  runInTransaction(() => {
    db.prepare(`
      UPDATE documents
      SET filename = ?, file_type = ?, unit_id = ?
      WHERE id = ?
    `).run(nextFilename, nextType, targetUnitId, documentId);

    if (targetUnitId !== existing.unit_id) {
      db.prepare('UPDATE historical_incidents SET unit_id = ? WHERE source_document_id = ?').run(
        targetUnitId,
        documentId
      );
      db.prepare('UPDATE audit_findings SET unit_id = ? WHERE source_document_id = ?').run(
        targetUnitId,
        documentId
      );
      const oldSessions = db
        .prepare('SELECT id, uploaded_document_ids_json FROM rcsa_workflow_sessions WHERE unit_id = ?')
        .all(existing.unit_id) as Array<{ id: string; uploaded_document_ids_json: string | null }>;
      for (const sess of oldSessions) {
        if (!sess.uploaded_document_ids_json) continue;
        try {
          const list = JSON.parse(sess.uploaded_document_ids_json);
          if (Array.isArray(list) && list.includes(documentId)) {
            db.prepare(
              "UPDATE rcsa_workflow_sessions SET uploaded_document_ids_json = ?, updated_at = datetime('now') WHERE id = ?"
            ).run(JSON.stringify(list.filter((id: string) => id !== documentId)), sess.id);
          }
        } catch {
          // ignore
        }
      }
      refreshBuSourceCoverage(existing.unit_id);
    }

    refreshBuSourceCoverage(targetUnitId);

    logAuditEvent({
      userId: user.employee_id,
      userRole: getActorRole(user, targetUnitId),
      unitId: targetUnitId,
      entityType: 'DOCUMENT',
      entityId: documentId,
      action: 'UPDATE_DOCUMENT',
      beforeState: {
        filename: existing.filename,
        file_type: existing.file_type,
        unit_id: existing.unit_id,
      },
      afterState: {
        filename: nextFilename,
        file_type: nextType,
        unit_id: targetUnitId,
      },
      changeSummary: `تحديث بيانات الملف (${path.basename(nextFilename).replace(/^\d{10,}_/, '')}) إلى نوع ${nextType}`,
    });
  });

  const updated = db.prepare('SELECT * FROM documents WHERE id = ?').get(documentId) as any;
  const base = path.basename(String(updated.filename || updated.id)).replace(/^\d{10,}_/, '');
  return {
    ...updated,
    display_name: base,
    title_ar: base,
    doc_type: updated.file_type,
  };
}

export function updateUnitRecord(
  unitId: string,
  payload: { name_ar?: string; name_en?: string; code?: string; description?: string },
  user: User
) {
  assertUnitWriteAccess(user, unitId);
  const existing = db.prepare('SELECT * FROM business_units WHERE id = ?').get(unitId) as any;
  if (!existing) {
    throw new DataManagerError('الوحدة التنظيمية غير موجودة.', 404);
  }

  const name_ar = typeof payload.name_ar === 'string' && payload.name_ar.trim() ? payload.name_ar.trim().slice(0, 160) : existing.name_ar;
  const name_en = typeof payload.name_en === 'string' && payload.name_en.trim() ? payload.name_en.trim().slice(0, 160) : existing.name_en;
  const rawCode = typeof payload.code === 'string' && payload.code.trim() ? payload.code.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '-') : existing.code;
  const description = typeof payload.description === 'string' ? payload.description.trim().slice(0, 600) : existing.description;

  if (!/^[A-Z0-9-]{2,32}$/.test(rawCode)) {
    throw new DataManagerError('رمز الوحدة التنظيمية غير صالح (حروف إنجليزية وأرقام وشرطة فقط).', 400);
  }

  const dupCode = db
    .prepare('SELECT id FROM business_units WHERE code = ? AND id != ?')
    .get(rawCode, unitId);
  if (dupCode) {
    throw new DataManagerError('رمز الوحدة مستخدم بالفعل من وحدة أخرى.', 409);
  }

  runInTransaction(() => {
    db.prepare(`
      UPDATE business_units
      SET name_ar = ?, name_en = ?, code = ?, description = ?
      WHERE id = ?
    `).run(name_ar, name_en, rawCode, description, unitId);

    logAuditEvent({
      userId: user.employee_id,
      userRole: getActorRole(user, unitId),
      unitId,
      entityType: 'BUSINESS_UNIT',
      entityId: unitId,
      action: 'UPDATE_BUSINESS_UNIT',
      beforeState: {
        name_ar: existing.name_ar,
        name_en: existing.name_en,
        code: existing.code,
        description: existing.description,
      },
      afterState: { name_ar, name_en, code: rawCode, description },
      changeSummary: `تعديل بيانات الوحدة التنظيمية "${name_ar}" (${rawCode})`,
    });
  });

  return db.prepare('SELECT * FROM business_units WHERE id = ?').get(unitId);
}

export function deleteUnitRecord(unitId: string, user: User) {
  assertUnitWriteAccess(user, unitId);
  const existing = db.prepare('SELECT * FROM business_units WHERE id = ?').get(unitId) as any;
  if (!existing) {
    throw new DataManagerError('الوحدة التنظيمية غير موجودة.', 404);
  }

  const approvedCount = (
    db
      .prepare("SELECT count(*) as cnt FROM rcsa_assessments WHERE unit_id = ? AND status IN ('APPROVED', 'SUBMITTED')")
      .get(unitId) as { cnt: number }
  ).cnt;
  if (approvedCount > 0) {
    throw new DataManagerError(
      'لا يمكن حذف وحدة تحتوي على تقييمات معتمدة أو مقدمة للمراجعة حفاظاً على السجل التاريخي.',
      409
    );
  }

  const docPaths = db
    .prepare('SELECT id, filename FROM documents WHERE unit_id = ?')
    .all(unitId) as Array<{ id: string; filename: string }>;

  runInTransaction(() => {
    if (tableExists('control_sop_evidence_links')) {
      db.prepare('DELETE FROM control_sop_evidence_links WHERE unit_id = ?').run(unitId);
    }
    if (tableExists('control_incident_evidence_links')) {
      db.prepare('DELETE FROM control_incident_evidence_links WHERE unit_id = ?').run(unitId);
    }
    if (tableExists('control_audit_finding_links')) {
      db.prepare('DELETE FROM control_audit_finding_links WHERE unit_id = ?').run(unitId);
    }
    if (tableExists('workbook_reference_controls')) {
      db.prepare('DELETE FROM workbook_reference_controls WHERE unit_id = ?').run(unitId);
    }
    if (tableExists('risk_rrf_residual_traces')) {
      db.prepare('DELETE FROM risk_rrf_residual_traces WHERE unit_id = ?').run(unitId);
    }

    db.prepare('DELETE FROM historical_incidents WHERE unit_id = ?').run(unitId);
    db.prepare('DELETE FROM audit_findings WHERE unit_id = ?').run(unitId);
    db.prepare('DELETE FROM bu_source_coverage WHERE unit_id = ?').run(unitId);

    const draftAssessments = db
      .prepare('SELECT id FROM rcsa_assessments WHERE unit_id = ?')
      .all(unitId) as Array<{ id: string }>;
    for (const a of draftAssessments) {
      if (tableExists('phase2c_risk_assessments')) {
        db.prepare('DELETE FROM phase2c_risk_assessments WHERE assessment_id = ?').run(a.id);
      }
      db.prepare('DELETE FROM hitl_risk_packages WHERE assessment_id = ?').run(a.id);
      db.prepare('DELETE FROM hitl_assessment_meta WHERE assessment_id = ?').run(a.id);
      db.prepare('DELETE FROM risks WHERE assessment_id = ?').run(a.id);
      db.prepare('DELETE FROM rcsa_assessments WHERE id = ?').run(a.id);
    }

    db.prepare('DELETE FROM rcsa_workflow_sessions WHERE unit_id = ?').run(unitId);
    db.prepare('DELETE FROM documents WHERE unit_id = ?').run(unitId);
    db.prepare('DELETE FROM user_bu_roles WHERE unit_id = ?').run(unitId);
    db.prepare('DELETE FROM business_units WHERE id = ?').run(unitId);

    logAuditEvent({
      userId: user.employee_id,
      userRole: getActorRole(user, unitId),
      unitId,
      entityType: 'BUSINESS_UNIT',
      entityId: unitId,
      action: 'DELETE_BUSINESS_UNIT',
      beforeState: { id: unitId, name_ar: existing.name_ar, code: existing.code },
      afterState: null,
      changeSummary: `حذف الوحدة التنظيمية "${existing.name_ar}" (${existing.code})`,
    });
  });

  const uploadsRoot = path.resolve(process.cwd(), 'data', 'uploads');
  for (const d of docPaths) {
    if (d.filename) {
      const resolvedPath = path.resolve(process.cwd(), d.filename);
      if (resolvedPath.startsWith(uploadsRoot + path.sep) && fs.existsSync(resolvedPath)) {
        try {
          fs.unlinkSync(resolvedPath);
        } catch {
          // ignore
        }
      }
    }
  }

  return { deleted_unit_id: unitId };
}

export function updateAssessmentDraftMeta(
  assessmentId: string,
  payload: { title?: string; cycle_year?: number },
  user: User
) {
  assertAnyDataManagerWriteAccess(user);
  const { assessment } = assertAssessmentEditable(assessmentId);
  assertUnitWriteAccess(user, assessment.unit_id);

  const title =
    typeof payload.title === 'string' && payload.title.trim()
      ? payload.title.trim().slice(0, 220)
      : assessment.title;
  const cycle_year =
    payload.cycle_year !== undefined && Number.isInteger(Number(payload.cycle_year))
      ? Number(payload.cycle_year)
      : assessment.cycle_year;

  if (cycle_year < 2020 || cycle_year > 2035) {
    throw new DataManagerError('سنة دورة التقييم يجب أن تكون بين 2020 و2035.', 400);
  }

  runInTransaction(() => {
    db.prepare("UPDATE rcsa_assessments SET title = ?, cycle_year = ?, updated_at = datetime('now') WHERE id = ?").run(
      title,
      cycle_year,
      assessmentId
    );
    logAuditEvent({
      userId: user.employee_id,
      userRole: getActorRole(user, assessment.unit_id),
      unitId: assessment.unit_id,
      entityType: 'RCSA_ASSESSMENT',
      entityId: assessmentId,
      action: 'UPDATE_ASSESSMENT_DRAFT',
      beforeState: { title: assessment.title, cycle_year: assessment.cycle_year },
      afterState: { title, cycle_year },
      changeSummary: `تحديث بيانات المسودة "${title}" (${cycle_year})`,
    });
  });

  return db.prepare('SELECT * FROM rcsa_assessments WHERE id = ?').get(assessmentId);
}

export function deleteAssessmentDraft(assessmentId: string, user: User) {
  assertAnyDataManagerWriteAccess(user);
  const { assessment } = assertAssessmentEditable(assessmentId);
  assertUnitWriteAccess(user, assessment.unit_id);

  const hasSnapshot = db
    .prepare('SELECT id FROM immutable_assessment_snapshots WHERE assessment_id = ?')
    .get(assessmentId);
  if (hasSnapshot) {
    throw new DataManagerError('لا يمكن حذف تقييم مرتبط بلقطة اعتماد مجمدة.', 409);
  }

  runInTransaction(() => {
    db.prepare('UPDATE rcsa_workflow_sessions SET draft_assessment_id = NULL WHERE draft_assessment_id = ?').run(
      assessmentId
    );
    if (tableExists('phase2c_risk_assessments')) {
      db.prepare('DELETE FROM phase2c_risk_assessments WHERE assessment_id = ?').run(assessmentId);
    }
    db.prepare('DELETE FROM hitl_risk_packages WHERE assessment_id = ?').run(assessmentId);
    db.prepare('DELETE FROM hitl_assessment_meta WHERE assessment_id = ?').run(assessmentId);
    db.prepare('DELETE FROM risks WHERE assessment_id = ?').run(assessmentId);
    db.prepare('DELETE FROM rcsa_assessments WHERE id = ?').run(assessmentId);

    logAuditEvent({
      userId: user.employee_id,
      userRole: getActorRole(user, assessment.unit_id),
      unitId: assessment.unit_id,
      entityType: 'RCSA_ASSESSMENT',
      entityId: assessmentId,
      action: 'DELETE_ASSESSMENT_DRAFT',
      beforeState: { id: assessmentId, title: assessment.title, status: assessment.status },
      afterState: null,
      changeSummary: `حذف مسودة التقييم "${assessment.title}" (${assessmentId})`,
    });
  });

  return { deleted_assessment_id: assessmentId };
}

function getOrCreateEditableDraftForUnit(unitId: string, user: User, requestedAssessmentId?: string): any {
  initHitlSchema();

  if (requestedAssessmentId) {
    const { assessment } = assertAssessmentEditable(requestedAssessmentId);
    if (assessment.unit_id !== unitId) {
      throw new DataManagerError('المسودة المحددة لا تتبع هذه الوحدة التنظيمية.', 400);
    }
    return assessment;
  }

  const existingDraft = db
    .prepare(`
      SELECT a.*
      FROM rcsa_assessments a
      LEFT JOIN hitl_assessment_meta hm ON hm.assessment_id = a.id
      WHERE a.unit_id = ?
        AND a.status IN ('INCOMPLETE_DRAFT', 'READY_DRAFT', 'REJECTED')
        AND COALESCE(hm.workflow_status, 'DRAFT') NOT IN ('APPROVED', 'IN_REVIEW')
      ORDER BY a.updated_at DESC, a.version_number DESC
      LIMIT 1
    `)
    .get(unitId) as any;

  if (existingDraft) {
    return existingDraft;
  }

  const bu = db.prepare('SELECT * FROM business_units WHERE id = ?').get(unitId) as any;
  if (!bu) {
    throw new DataManagerError('الوحدة التنظيمية غير موجودة.', 404);
  }

  const maxVerRow = db
    .prepare('SELECT COALESCE(MAX(version_number), 0) as max_v FROM rcsa_assessments WHERE unit_id = ?')
    .get(unitId) as { max_v: number };
  const nextVersion = (maxVerRow?.max_v || 0) + 1;
  const newId = `ASM-${bu.code}-2026-V${nextVersion}-ENTRY-${Date.now().toString(36).toUpperCase()}`;
  const title = `مسودة إدخال بيانات مباشرة — ${bu.name_ar} (الإصدار ${nextVersion})`;

  db.prepare(`
    INSERT INTO rcsa_assessments (
      id, unit_id, cycle_year, title, workflow_source, status,
      version_number, is_latest_approved, created_by
    ) VALUES (?, ?, 2026, ?, 'MANUAL_OFFLINE', 'INCOMPLETE_DRAFT', ?, 0, ?)
  `).run(newId, unitId, title, nextVersion, user.employee_id);

  db.prepare(`
    INSERT INTO hitl_assessment_meta (
      assessment_id, workflow_status, revision, base_assessment_id, last_saved_by
    ) VALUES (?, 'DRAFT', 1, NULL, ?)
  `).run(newId, user.employee_id);

  return db.prepare('SELECT * FROM rcsa_assessments WHERE id = ?').get(newId);
}

export interface RiskEntryPayload {
  unit_id: string;
  assessment_id?: string;
  process_name: string;
  risk_description: string;
  taxonomy_l1_id?: string;
  financial_impact_amount?: number;
  inherent_frequency_level?: number;
  nfi_service_level?: number | null;
  nfi_reputation_level?: number | null;
  nfi_regulatory_level?: number | null;
  nfi_legal_level?: number | null;
  rational_text?: string;
  initial_control?: {
    control_description: string;
    control_type?: string;
    control_method?: string;
    control_frequency?: string;
    control_owner?: string;
    raw_efficiency_rating?: string;
    rrf_value?: number;
    control_status?: string;
  };
}

export function createRiskEntry(payload: RiskEntryPayload, user: User) {
  assertUnitWriteAccess(user, payload.unit_id);

  const processName = typeof payload.process_name === 'string' ? payload.process_name.trim() : '';
  const riskDescription = typeof payload.risk_description === 'string' ? payload.risk_description.trim() : '';
  if (!processName || !riskDescription) {
    throw new DataManagerError('اسم العملية ووصف المخاطرة مطلوبان.', 400);
  }

  const l1Id = payload.taxonomy_l1_id && VALID_L1_IDS.has(payload.taxonomy_l1_id) ? payload.taxonomy_l1_id : 'L1-08';
  const finAmount = Math.max(0, Number(payload.financial_impact_amount ?? 151_000));
  const freqLvl = Math.min(5, Math.max(1, Math.round(Number(payload.inherent_frequency_level ?? 2))));
  const freqMeta = FREQ_TO_ANNUAL_EVENTS[freqLvl] || FREQ_TO_ANNUAL_EVENTS[2];

  const sanitizeNfi = (v: any): number | null => {
    if (v === null || v === undefined || v === '' || v === '-') return null;
    const n = Math.round(Number(v));
    if (Number.isNaN(n) || n < 1 || n > 5) return null;
    return n;
  };

  const nfiService = sanitizeNfi(payload.nfi_service_level);
  const nfiReputation = sanitizeNfi(payload.nfi_reputation_level);
  const nfiRegulatory = sanitizeNfi(payload.nfi_regulatory_level);
  const nfiLegal = sanitizeNfi(payload.nfi_legal_level);

  const finLvl = computeFinancialLevel(finAmount);
  const expectedAnnualLoss = Math.round(finAmount * freqMeta.multiplier);
  const inhLevel = computeFinancialLevel(expectedAnnualLoss);
  const inhRating = levelToRatingCode(inhLevel);

  const maxNfiNum = Math.max(nfiService || 0, nfiReputation || 0, nfiRegulatory || 0, nfiLegal || 0);
  const nfiComposite = maxNfiNum > 0 ? levelToRatingCode(maxNfiNum) : 'NA';

  let initialRrf = 0;
  let initialCtrlNorm: any = null;
  if (payload.initial_control && payload.initial_control.control_description?.trim()) {
    const ic = payload.initial_control;
    const rawType = String(ic.control_type || 'PREVENTIVE').toUpperCase();
    const cType = rawType.includes('DETECT') ? 'DETECTIVE' : rawType.includes('CORRECT') ? 'CORRECTIVE' : 'PREVENTIVE';
    const rawMethod = String(ic.control_method || 'SEMI_AUTOMATED').toUpperCase();
    const cMethod = rawMethod.includes('SEMI')
      ? 'SEMI_AUTOMATED'
      : rawMethod.includes('AUTO')
        ? 'AUTOMATED'
        : 'MANUAL';
    const rawStatus = String(ic.control_status || 'IMPLEMENTED').toUpperCase();
    const cStatus = rawStatus === 'PROPOSED' ? 'PROPOSED' : rawStatus === 'VERIFIED' ? 'VERIFIED' : 'IMPLEMENTED';
    const rawRrf = Number(ic.rrf_value ?? (cMethod === 'AUTOMATED' ? 0.95 : cMethod === 'SEMI_AUTOMATED' ? 0.9 : 0.75));
    const normRrf = rawRrf > 1 ? Math.min(rawRrf / 100, 0.99) : Math.max(0, Math.min(rawRrf, 0.99));
    initialRrf = cStatus === 'PROPOSED' ? 0 : normRrf;
    initialCtrlNorm = {
      control_description: ic.control_description.trim().slice(0, 800),
      control_type: cType,
      control_method: cMethod,
      control_frequency: ic.control_frequency?.trim() || 'شهرياً / Monthly',
      control_owner: ic.control_owner?.trim() || 'إدارة العمليات',
      raw_efficiency_rating: ic.raw_efficiency_rating?.trim() || 'فعال / Effective',
      rrf_value: normRrf,
      control_status: cStatus,
    };
  }

  const resLoss = Math.round(expectedAnnualLoss * (1 - initialRrf));
  const resRating = levelToRatingCode(computeFinancialLevel(resLoss));

  let createdRisk: any = null;

  runInTransaction(() => {
    const draftAssessment = getOrCreateEditableDraftForUnit(payload.unit_id, user, payload.assessment_id);
    const existingCnt = (
      db.prepare('SELECT count(*) as cnt FROM risks WHERE assessment_id = ?').get(draftAssessment.id) as { cnt: number }
    ).cnt;
    const orderNum = existingCnt + 1;
    const riskMasterId = `RSK-ENTRY-${Date.now().toString(36).toUpperCase()}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;
    const dbRiskId = `${draftAssessment.id}::${riskMasterId}`;
    const riskCode = `RSK-${String(orderNum).padStart(3, '0')}`;

    db.prepare(`
      INSERT INTO risks (
        id, risk_master_id, assessment_id, risk_code, process_name, risk_description,
        taxonomy_l1_id, taxonomy_l2_id, taxonomy_l3_id,
        financial_impact_level, financial_impact_amount, single_incident_max_loss,
        nfi_service_level, nfi_reputation_level, nfi_regulatory_level, nfi_legal_level, nfi_composite_score,
        final_inherent_impact_level, inherent_frequency_level, inherent_frequency_text,
        expected_annual_loss, inherent_risk_rating,
        residual_loss_amount, residual_risk_rating, applied_max_rrf,
        is_assessment_complete, rational_text
      ) VALUES (
        ?, ?, ?, ?, ?, ?,
        ?, NULL, NULL,
        ?, ?, ?,
        ?, ?, ?, ?, ?,
        ?, ?, ?,
        ?, ?,
        ?, ?, ?,
        1, ?
      )
    `).run(
      dbRiskId,
      riskMasterId,
      draftAssessment.id,
      riskCode,
      processName.slice(0, 220),
      riskDescription.slice(0, 1500),
      l1Id,
      finLvl,
      finAmount,
      finAmount,
      nfiService,
      nfiReputation,
      nfiRegulatory,
      nfiLegal,
      nfiComposite,
      Math.max(finLvl, maxNfiNum),
      freqLvl,
      freqMeta.text,
      expectedAnnualLoss,
      inhRating,
      resLoss,
      resRating,
      initialRrf,
      payload.rational_text?.trim() || 'إدخال مباشر عبر وحدة إدارة البيانات'
    );

    const ctrlListForPkg: any[] = [];
    if (initialCtrlNorm) {
      const ctrlId = `CTRL-${Date.now().toString(36).toUpperCase()}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;
      const ctrlCode = `CTL-${ctrlId.slice(-6)}`;
      db.prepare(`
        INSERT INTO controls (
          id, control_code, control_description, control_type, control_method,
          control_frequency, control_owner, raw_efficiency_rating, rrf_value
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        ctrlId,
        ctrlCode,
        initialCtrlNorm.control_description,
        initialCtrlNorm.control_type,
        initialCtrlNorm.control_method,
        initialCtrlNorm.control_frequency,
        initialCtrlNorm.control_owner,
        initialCtrlNorm.raw_efficiency_rating,
        initialCtrlNorm.rrf_value
      );

      db.prepare(`
        INSERT INTO risk_controls (id, risk_id, control_id, control_status, is_active_for_residual)
        VALUES (?, ?, ?, ?, ?)
      `).run(
        `RC::${dbRiskId}::${ctrlId}`,
        dbRiskId,
        ctrlId,
        initialCtrlNorm.control_status,
        initialCtrlNorm.control_status === 'PROPOSED' ? 0 : 1
      );

      ctrlListForPkg.push({
        control_id: ctrlId,
        control_code: ctrlCode,
        control_description: initialCtrlNorm.control_description,
        control_type_raw: initialCtrlNorm.control_type,
        control_method_raw: initialCtrlNorm.control_method,
        control_frequency_raw: initialCtrlNorm.control_frequency,
        control_owner: initialCtrlNorm.control_owner,
        effectiveness_raw: initialCtrlNorm.raw_efficiency_rating,
        implementation_status: initialCtrlNorm.control_status,
      });
    }

    // Keep hitl_risk_packages synchronized so Matrix & Dashboard display this entry seamlessly
    const taxRow = db.prepare('SELECT name_ar FROM risk_taxonomy WHERE taxonomy_id = ?').get(l1Id) as any;
    const draftInputJson = {
      risk_id: riskMasterId,
      unit_id: payload.unit_id,
      process_name: processName,
      risk_description: riskDescription,
      taxonomy_l1_id: l1Id,
      taxonomy_l1_ar: taxRow?.name_ar || l1Id,
      financial_impact_egp: finAmount,
      expected_frequency_level: freqLvl,
      expected_frequency_text: freqMeta.text,
      nfi_service: nfiService ? levelToRatingCode(nfiService) : '-',
      nfi_reputation: nfiReputation ? levelToRatingCode(nfiReputation) : '-',
      nfi_regulatory: nfiRegulatory ? levelToRatingCode(nfiRegulatory) : '-',
      nfi_legal: nfiLegal ? levelToRatingCode(nfiLegal) : '-',
      active_rationale_ar: payload.rational_text?.trim() || '',
      controls: ctrlListForPkg,
    };

    const calcOutputJson = {
      individual_impact_level: finLvl,
      individual_financial_impact_egp: finAmount,
      normalized_frequency_level: freqLvl,
      normalized_frequency_label_ar: freqMeta.text,
      expected_annual_loss_egp: expectedAnnualLoss,
      annualized_financial_rating: inhRating,
      effective_max_rrf: initialRrf,
      residual_financial_amount_egp: resLoss,
      continuous_residual_rating: resRating,
      heatmap_zone:
        resRating === 'H' || resRating === 'VH' || resRating === 'C'
          ? 'RED_ESCALATION_ZONE'
          : 'GREEN_TOLERANCE_ZONE',
    };

    db.prepare(`
      INSERT INTO hitl_risk_packages (
        id, assessment_id, risk_id, unit_id, excel_row, display_order,
        original_source_json, current_draft_input_json, calculated_output_json,
        previous_calculated_output_json, source_discrepancies_json, package_full_json,
        suggestion_decisions_json, discrepancy_decisions_json, provenance_map_json,
        is_reviewed, reviewed_by, reviewed_at, reviewer_notes_ar
      ) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, NULL, '[]', '{}', '{}', '{}', '{}', 0, NULL, NULL, NULL)
    `).run(
      `${draftAssessment.id}::${riskMasterId}`,
      draftAssessment.id,
      riskMasterId,
      payload.unit_id,
      orderNum,
      JSON.stringify(draftInputJson),
      JSON.stringify(draftInputJson),
      JSON.stringify(calcOutputJson)
    );

    db.prepare("UPDATE rcsa_assessments SET updated_at = datetime('now') WHERE id = ?").run(draftAssessment.id);

    logAuditEvent({
      userId: user.employee_id,
      userRole: getActorRole(user, payload.unit_id),
      unitId: payload.unit_id,
      entityType: 'RISK',
      entityId: dbRiskId,
      action: 'DATA_ENTRY_CREATE_RISK',
      beforeState: null,
      afterState: {
        risk_code: riskCode,
        process_name: processName,
        financial_impact_amount: finAmount,
        inherent_risk_rating: inhRating,
        residual_risk_rating: resRating,
      },
      changeSummary: `إدخال مخاطرة جديدة "${processName}" (${riskCode}) بالوحدة ${payload.unit_id}`,
    });

    createdRisk = db.prepare('SELECT * FROM risks WHERE id = ?').get(dbRiskId);
  });

  return createdRisk;
}

export function updateRiskEntry(riskId: string, payload: Partial<RiskEntryPayload>, user: User) {
  assertAnyDataManagerWriteAccess(user);
  const existing = db.prepare('SELECT * FROM risks WHERE id = ?').get(riskId) as any;
  if (!existing) {
    throw new DataManagerError('المخاطرة المطلوبة غير موجودة.', 404);
  }
  const { assessment } = assertAssessmentEditable(existing.assessment_id);
  assertUnitWriteAccess(user, assessment.unit_id);

  const processName =
    typeof payload.process_name === 'string' && payload.process_name.trim()
      ? payload.process_name.trim().slice(0, 220)
      : existing.process_name;
  const riskDescription =
    typeof payload.risk_description === 'string' && payload.risk_description.trim()
      ? payload.risk_description.trim().slice(0, 1500)
      : existing.risk_description;
  const l1Id =
    payload.taxonomy_l1_id && VALID_L1_IDS.has(payload.taxonomy_l1_id)
      ? payload.taxonomy_l1_id
      : existing.taxonomy_l1_id;

  const finAmount =
    payload.financial_impact_amount !== undefined
      ? Math.max(0, Number(payload.financial_impact_amount))
      : Number(existing.financial_impact_amount ?? 151_000);
  const freqLvl =
    payload.inherent_frequency_level !== undefined
      ? Math.min(5, Math.max(1, Math.round(Number(payload.inherent_frequency_level))))
      : Number(existing.inherent_frequency_level ?? 2);
  const freqMeta = FREQ_TO_ANNUAL_EVENTS[freqLvl] || FREQ_TO_ANNUAL_EVENTS[2];

  const sanitizeOptNfi = (val: any, fallback: number | null) => {
    if (val === undefined) return fallback;
    if (val === null || val === '' || val === '-') return null;
    const n = Math.round(Number(val));
    return n >= 1 && n <= 5 ? n : null;
  };

  const nfiService = sanitizeOptNfi(payload.nfi_service_level, existing.nfi_service_level);
  const nfiReputation = sanitizeOptNfi(payload.nfi_reputation_level, existing.nfi_reputation_level);
  const nfiRegulatory = sanitizeOptNfi(payload.nfi_regulatory_level, existing.nfi_regulatory_level);
  const nfiLegal = sanitizeOptNfi(payload.nfi_legal_level, existing.nfi_legal_level);

  const finLvl = computeFinancialLevel(finAmount);
  const eal = Math.round(finAmount * freqMeta.multiplier);
  const inhRating = levelToRatingCode(computeFinancialLevel(eal));
  const maxRrf = Number(existing.applied_max_rrf || 0);
  const resLoss = Math.round(eal * (1 - maxRrf));
  const resRating = levelToRatingCode(computeFinancialLevel(resLoss));
  const maxNfi = Math.max(nfiService || 0, nfiReputation || 0, nfiRegulatory || 0, nfiLegal || 0);
  const nfiComposite = maxNfi > 0 ? levelToRatingCode(maxNfi) : 'NA';
  const rationale =
    typeof payload.rational_text === 'string' ? payload.rational_text.trim().slice(0, 1200) : existing.rational_text;

  runInTransaction(() => {
    db.prepare(`
      UPDATE risks
      SET process_name = ?,
          risk_description = ?,
          taxonomy_l1_id = ?,
          financial_impact_level = ?,
          financial_impact_amount = ?,
          single_incident_max_loss = ?,
          nfi_service_level = ?,
          nfi_reputation_level = ?,
          nfi_regulatory_level = ?,
          nfi_legal_level = ?,
          nfi_composite_score = ?,
          final_inherent_impact_level = ?,
          inherent_frequency_level = ?,
          inherent_frequency_text = ?,
          expected_annual_loss = ?,
          inherent_risk_rating = ?,
          residual_loss_amount = ?,
          residual_risk_rating = ?,
          rational_text = ?
      WHERE id = ?
    `).run(
      processName,
      riskDescription,
      l1Id,
      finLvl,
      finAmount,
      finAmount,
      nfiService,
      nfiReputation,
      nfiRegulatory,
      nfiLegal,
      nfiComposite,
      Math.max(finLvl, maxNfi),
      freqLvl,
      freqMeta.text,
      eal,
      inhRating,
      resLoss,
      resRating,
      rationale,
      riskId
    );

    // Sync matching hitl_risk_packages entry if present
    const pkg = db
      .prepare('SELECT * FROM hitl_risk_packages WHERE assessment_id = ? AND risk_id = ?')
      .get(existing.assessment_id, existing.risk_master_id) as any;

    if (pkg) {
      try {
        const draftIn = JSON.parse(pkg.current_draft_input_json || '{}');
        const calcOut = JSON.parse(pkg.calculated_output_json || '{}');
        draftIn.process_name = processName;
        draftIn.risk_description = riskDescription;
        draftIn.taxonomy_l1_id = l1Id;
        draftIn.financial_impact_egp = finAmount;
        draftIn.expected_frequency_level = freqLvl;
        draftIn.expected_frequency_text = freqMeta.text;
        draftIn.active_rationale_ar = rationale || '';

        calcOut.individual_impact_level = finLvl;
        calcOut.individual_financial_impact_egp = finAmount;
        calcOut.normalized_frequency_level = freqLvl;
        calcOut.expected_annual_loss_egp = eal;
        calcOut.annualized_financial_rating = inhRating;
        calcOut.residual_financial_amount_egp = resLoss;
        calcOut.continuous_residual_rating = resRating;

        db.prepare(`
          UPDATE hitl_risk_packages
          SET current_draft_input_json = ?,
              calculated_output_json = ?,
              updated_at = datetime('now')
          WHERE id = ?
        `).run(JSON.stringify(draftIn), JSON.stringify(calcOut), pkg.id);
      } catch {
        // ignore JSON parse issues
      }
    }

    db.prepare("UPDATE rcsa_assessments SET updated_at = datetime('now') WHERE id = ?").run(existing.assessment_id);

    logAuditEvent({
      userId: user.employee_id,
      userRole: getActorRole(user, assessment.unit_id),
      unitId: assessment.unit_id,
      entityType: 'RISK',
      entityId: riskId,
      action: 'DATA_ENTRY_UPDATE_RISK',
      beforeState: {
        process_name: existing.process_name,
        financial_impact_amount: existing.financial_impact_amount,
        residual_risk_rating: existing.residual_risk_rating,
      },
      afterState: {
        process_name: processName,
        financial_impact_amount: finAmount,
        residual_risk_rating: resRating,
      },
      changeSummary: `تعديل المخاطرة (${existing.risk_code}) "${processName}" في قاعدة البيانات`,
    });
  });

  return db.prepare('SELECT * FROM risks WHERE id = ?').get(riskId);
}

export function deleteRiskEntry(riskId: string, user: User) {
  assertAnyDataManagerWriteAccess(user);
  const existing = db.prepare('SELECT * FROM risks WHERE id = ?').get(riskId) as any;
  if (!existing) {
    throw new DataManagerError('المخاطرة غير موجودة.', 404);
  }
  const { assessment } = assertAssessmentEditable(existing.assessment_id);
  assertUnitWriteAccess(user, assessment.unit_id);

  runInTransaction(() => {
    db.prepare('DELETE FROM hitl_risk_packages WHERE assessment_id = ? AND risk_id = ?').run(
      existing.assessment_id,
      existing.risk_master_id
    );
    db.prepare('DELETE FROM risks WHERE id = ?').run(riskId);
    db.prepare("UPDATE rcsa_assessments SET updated_at = datetime('now') WHERE id = ?").run(existing.assessment_id);

    logAuditEvent({
      userId: user.employee_id,
      userRole: getActorRole(user, assessment.unit_id),
      unitId: assessment.unit_id,
      entityType: 'RISK',
      entityId: riskId,
      action: 'DATA_ENTRY_DELETE_RISK',
      beforeState: { risk_code: existing.risk_code, process_name: existing.process_name },
      afterState: null,
      changeSummary: `حذف المخاطرة (${existing.risk_code}) "${existing.process_name}" من المسودة`,
    });
  });

  return { deleted_risk_id: riskId };
}

export function createControlEntry(
  payload: {
    risk_id: string;
    control_description: string;
    control_type?: string;
    control_method?: string;
    control_frequency?: string;
    control_owner?: string;
    raw_efficiency_rating?: string;
    rrf_value?: number;
    control_status?: string;
  },
  user: User
) {
  assertAnyDataManagerWriteAccess(user);
  const risk = db.prepare('SELECT * FROM risks WHERE id = ?').get(payload.risk_id) as any;
  if (!risk) {
    throw new DataManagerError('المخاطرة المرتبطة غير موجودة.', 404);
  }
  const { assessment } = assertAssessmentEditable(risk.assessment_id);
  assertUnitWriteAccess(user, assessment.unit_id);

  const desc = typeof payload.control_description === 'string' ? payload.control_description.trim() : '';
  if (!desc) {
    throw new DataManagerError('وصف الضابط الرقابي مطلوب.', 400);
  }

  const rawType = String(payload.control_type || 'PREVENTIVE').toUpperCase();
  const cType = rawType.includes('DETECT') ? 'DETECTIVE' : rawType.includes('CORRECT') ? 'CORRECTIVE' : 'PREVENTIVE';
  const rawMethod = String(payload.control_method || 'SEMI_AUTOMATED').toUpperCase();
  const cMethod = rawMethod.includes('SEMI') ? 'SEMI_AUTOMATED' : rawMethod.includes('AUTO') ? 'AUTOMATED' : 'MANUAL';
  const rawStatus = String(payload.control_status || 'IMPLEMENTED').toUpperCase();
  const cStatus = rawStatus === 'PROPOSED' ? 'PROPOSED' : rawStatus === 'VERIFIED' ? 'VERIFIED' : 'IMPLEMENTED';
  const rawRrf = Number(payload.rrf_value ?? 0.9);
  const normRrf = rawRrf > 1 ? Math.min(rawRrf / 100, 0.99) : Math.max(0, Math.min(rawRrf, 0.99));

  const ctrlId = `CTRL-${Date.now().toString(36).toUpperCase()}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;
  const ctrlCode = `CTL-${ctrlId.slice(-6)}`;

  runInTransaction(() => {
    db.prepare(`
      INSERT INTO controls (
        id, control_code, control_description, control_type, control_method,
        control_frequency, control_owner, raw_efficiency_rating, rrf_value
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      ctrlId,
      ctrlCode,
      desc.slice(0, 800),
      cType,
      cMethod,
      (payload.control_frequency || 'شهرياً / Monthly').trim().slice(0, 100),
      (payload.control_owner || 'إدارة العمليات').trim().slice(0, 120),
      (payload.raw_efficiency_rating || 'فعال / Effective').trim().slice(0, 120),
      normRrf
    );

    db.prepare(`
      INSERT INTO risk_controls (id, risk_id, control_id, control_status, is_active_for_residual)
      VALUES (?, ?, ?, ?, ?)
    `).run(`RC::${risk.id}::${ctrlId}`, risk.id, ctrlId, cStatus, cStatus === 'PROPOSED' ? 0 : 1);

    recomputeRiskResidualFromControls(risk.id);
    db.prepare("UPDATE rcsa_assessments SET updated_at = datetime('now') WHERE id = ?").run(risk.assessment_id);

    logAuditEvent({
      userId: user.employee_id,
      userRole: getActorRole(user, assessment.unit_id),
      unitId: assessment.unit_id,
      entityType: 'CONTROL',
      entityId: ctrlId,
      action: 'DATA_ENTRY_CREATE_CONTROL',
      afterState: { control_code: ctrlCode, risk_id: risk.id, control_type: cType, rrf_value: normRrf },
      changeSummary: `إضافة ضابط رقابي جديد (${ctrlCode}) للمخاطرة ${risk.risk_code}`,
    });
  });

  return db.prepare('SELECT * FROM controls WHERE id = ?').get(ctrlId);
}

export function updateControlEntry(
  controlId: string,
  payload: {
    control_description?: string;
    control_type?: string;
    control_method?: string;
    control_frequency?: string;
    control_owner?: string;
    raw_efficiency_rating?: string;
    rrf_value?: number;
    control_status?: string;
  },
  user: User
) {
  assertAnyDataManagerWriteAccess(user);
  const existing = db.prepare('SELECT * FROM controls WHERE id = ?').get(controlId) as any;
  if (!existing) {
    throw new DataManagerError('الضابط الرقابي غير موجود.', 404);
  }

  const linkedRows = db
    .prepare(`
      SELECT rc.risk_id, rc.control_status, r.assessment_id, a.unit_id
      FROM risk_controls rc
      JOIN risks r ON r.id = rc.risk_id
      JOIN rcsa_assessments a ON a.id = r.assessment_id
      WHERE rc.control_id = ?
    `)
    .all(controlId) as Array<{ risk_id: string; control_status: string; assessment_id: string; unit_id: string }>;

  if (linkedRows.length === 0) {
    assertAnyDataManagerWriteAccess(user);
  } else {
    for (const lr of linkedRows) {
      assertUnitWriteAccess(user, lr.unit_id);
      assertAssessmentEditable(lr.assessment_id);
    }
  }

  const desc =
    typeof payload.control_description === 'string' && payload.control_description.trim()
      ? payload.control_description.trim().slice(0, 800)
      : existing.control_description;
  const rawType = String(payload.control_type || existing.control_type).toUpperCase();
  const cType = rawType.includes('DETECT') ? 'DETECTIVE' : rawType.includes('CORRECT') ? 'CORRECTIVE' : 'PREVENTIVE';
  const rawMethod = String(payload.control_method || existing.control_method).toUpperCase();
  const cMethod = rawMethod.includes('SEMI') ? 'SEMI_AUTOMATED' : rawMethod.includes('AUTO') ? 'AUTOMATED' : 'MANUAL';
  const rawRrf = payload.rrf_value !== undefined ? Number(payload.rrf_value) : Number(existing.rrf_value);
  const normRrf = rawRrf > 1 ? Math.min(rawRrf / 100, 0.99) : Math.max(0, Math.min(rawRrf, 0.99));
  const freq =
    typeof payload.control_frequency === 'string' && payload.control_frequency.trim()
      ? payload.control_frequency.trim().slice(0, 100)
      : existing.control_frequency;
  const owner =
    typeof payload.control_owner === 'string' && payload.control_owner.trim()
      ? payload.control_owner.trim().slice(0, 120)
      : existing.control_owner;
  const eff =
    typeof payload.raw_efficiency_rating === 'string' && payload.raw_efficiency_rating.trim()
      ? payload.raw_efficiency_rating.trim().slice(0, 120)
      : existing.raw_efficiency_rating;

  runInTransaction(() => {
    db.prepare(`
      UPDATE controls
      SET control_description = ?,
          control_type = ?,
          control_method = ?,
          control_frequency = ?,
          control_owner = ?,
          raw_efficiency_rating = ?,
          rrf_value = ?
      WHERE id = ?
    `).run(desc, cType, cMethod, freq, owner, eff, normRrf, controlId);

    if (payload.control_status) {
      const rawStatus = String(payload.control_status).toUpperCase();
      const cStatus = rawStatus === 'PROPOSED' ? 'PROPOSED' : rawStatus === 'VERIFIED' ? 'VERIFIED' : 'IMPLEMENTED';
      db.prepare('UPDATE risk_controls SET control_status = ?, is_active_for_residual = ? WHERE control_id = ?').run(
        cStatus,
        cStatus === 'PROPOSED' ? 0 : 1,
        controlId
      );
    }

    for (const lr of linkedRows) {
      recomputeRiskResidualFromControls(lr.risk_id);
      db.prepare("UPDATE rcsa_assessments SET updated_at = datetime('now') WHERE id = ?").run(lr.assessment_id);
    }

    const primaryUnit = linkedRows[0]?.unit_id;
    logAuditEvent({
      userId: user.employee_id,
      userRole: getActorRole(user, primaryUnit),
      unitId: primaryUnit,
      entityType: 'CONTROL',
      entityId: controlId,
      action: 'DATA_ENTRY_UPDATE_CONTROL',
      beforeState: {
        control_description: existing.control_description,
        control_type: existing.control_type,
        rrf_value: existing.rrf_value,
      },
      afterState: { control_description: desc, control_type: cType, rrf_value: normRrf },
      changeSummary: `تعديل الضابط الرقابي (${existing.control_code})`,
    });
  });

  return db.prepare('SELECT * FROM controls WHERE id = ?').get(controlId);
}

export function deleteControlEntry(controlId: string, user: User) {
  assertAnyDataManagerWriteAccess(user);
  const existing = db.prepare('SELECT * FROM controls WHERE id = ?').get(controlId) as any;
  if (!existing) {
    throw new DataManagerError('الضابط الرقابي غير موجود.', 404);
  }

  const linkedRows = db
    .prepare(`
      SELECT rc.risk_id, r.assessment_id, a.unit_id
      FROM risk_controls rc
      JOIN risks r ON r.id = rc.risk_id
      JOIN rcsa_assessments a ON a.id = r.assessment_id
      WHERE rc.control_id = ?
    `)
    .all(controlId) as Array<{ risk_id: string; assessment_id: string; unit_id: string }>;

  if (linkedRows.length === 0) {
    assertAnyDataManagerWriteAccess(user);
  } else {
    for (const lr of linkedRows) {
      assertUnitWriteAccess(user, lr.unit_id);
      assertAssessmentEditable(lr.assessment_id);
    }
  }

  runInTransaction(() => {
    db.prepare('DELETE FROM risk_controls WHERE control_id = ?').run(controlId);
    db.prepare('DELETE FROM controls WHERE id = ?').run(controlId);

    for (const lr of linkedRows) {
      recomputeRiskResidualFromControls(lr.risk_id);
      db.prepare("UPDATE rcsa_assessments SET updated_at = datetime('now') WHERE id = ?").run(lr.assessment_id);
    }

    const primaryUnit = linkedRows[0]?.unit_id;
    logAuditEvent({
      userId: user.employee_id,
      userRole: getActorRole(user, primaryUnit),
      unitId: primaryUnit,
      entityType: 'CONTROL',
      entityId: controlId,
      action: 'DATA_ENTRY_DELETE_CONTROL',
      beforeState: { control_code: existing.control_code, control_description: existing.control_description },
      afterState: null,
      changeSummary: `حذف الضابط الرقابي (${existing.control_code})`,
    });
  });

  return { deleted_control_id: controlId };
}

export function createActionPlanEntry(
  payload: {
    risk_id: string;
    title: string;
    assigned_owner: string;
    target_completion_date: string;
    current_status?: string;
  },
  user: User
) {
  assertAnyDataManagerWriteAccess(user);
  const risk = db.prepare('SELECT * FROM risks WHERE id = ?').get(payload.risk_id) as any;
  if (!risk) {
    throw new DataManagerError('المخاطرة المرتبطة غير موجودة.', 404);
  }
  const { assessment } = assertAssessmentEditable(risk.assessment_id);
  assertUnitWriteAccess(user, assessment.unit_id);

  const title = typeof payload.title === 'string' ? payload.title.trim() : '';
  const owner = typeof payload.assigned_owner === 'string' ? payload.assigned_owner.trim() : '';
  const targetDate = typeof payload.target_completion_date === 'string' ? payload.target_completion_date.trim() : '';
  if (!title || !owner || !targetDate) {
    throw new DataManagerError('عنوان خطة المعالجة والمسؤول وتاريخ الإنجاز المستهدف مطلوبة.', 400);
  }

  const rawStatus = String(payload.current_status || 'PENDING').toUpperCase();
  const status = ['PENDING', 'IN_PROGRESS', 'COMPLETED', 'DELAYED'].includes(rawStatus) ? rawStatus : 'PENDING';
  const planId = `AP-${Date.now().toString(36).toUpperCase()}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;

  runInTransaction(() => {
    db.prepare(`
      INSERT INTO action_plans (id, risk_id, title, assigned_owner, target_completion_date, current_status)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(planId, risk.id, title.slice(0, 400), owner.slice(0, 120), targetDate.slice(0, 40), status);

    db.prepare("UPDATE rcsa_assessments SET updated_at = datetime('now') WHERE id = ?").run(risk.assessment_id);

    logAuditEvent({
      userId: user.employee_id,
      userRole: getActorRole(user, assessment.unit_id),
      unitId: assessment.unit_id,
      entityType: 'ACTION_PLAN',
      entityId: planId,
      action: 'DATA_ENTRY_CREATE_ACTION_PLAN',
      afterState: { risk_id: risk.id, title, assigned_owner: owner, current_status: status },
      changeSummary: `إضافة خطة معالجة "${title}" للمخاطرة ${risk.risk_code}`,
    });
  });

  return db.prepare('SELECT * FROM action_plans WHERE id = ?').get(planId);
}

export function updateActionPlanEntry(
  planId: string,
  payload: { title?: string; assigned_owner?: string; target_completion_date?: string; current_status?: string },
  user: User
) {
  assertAnyDataManagerWriteAccess(user);
  const existing = db.prepare('SELECT * FROM action_plans WHERE id = ?').get(planId) as any;
  if (!existing) {
    throw new DataManagerError('خطة المعالجة غير موجودة.', 404);
  }
  const risk = db.prepare('SELECT * FROM risks WHERE id = ?').get(existing.risk_id) as any;
  if (!risk) {
    throw new DataManagerError('المخاطرة المرتبطة غير موجودة.', 404);
  }
  const { assessment } = assertAssessmentEditable(risk.assessment_id);
  assertUnitWriteAccess(user, assessment.unit_id);

  const title = typeof payload.title === 'string' && payload.title.trim() ? payload.title.trim().slice(0, 400) : existing.title;
  const owner =
    typeof payload.assigned_owner === 'string' && payload.assigned_owner.trim()
      ? payload.assigned_owner.trim().slice(0, 120)
      : existing.assigned_owner;
  const targetDate =
    typeof payload.target_completion_date === 'string' && payload.target_completion_date.trim()
      ? payload.target_completion_date.trim().slice(0, 40)
      : existing.target_completion_date;
  const rawStatus = String(payload.current_status || existing.current_status).toUpperCase();
  const status = ['PENDING', 'IN_PROGRESS', 'COMPLETED', 'DELAYED'].includes(rawStatus)
    ? rawStatus
    : existing.current_status;

  runInTransaction(() => {
    db.prepare(`
      UPDATE action_plans
      SET title = ?, assigned_owner = ?, target_completion_date = ?, current_status = ?
      WHERE id = ?
    `).run(title, owner, targetDate, status, planId);

    logAuditEvent({
      userId: user.employee_id,
      userRole: getActorRole(user, assessment.unit_id),
      unitId: assessment.unit_id,
      entityType: 'ACTION_PLAN',
      entityId: planId,
      action: 'DATA_ENTRY_UPDATE_ACTION_PLAN',
      beforeState: { title: existing.title, current_status: existing.current_status },
      afterState: { title, current_status: status },
      changeSummary: `تحديث خطة المعالجة "${title}" (${status})`,
    });
  });

  return db.prepare('SELECT * FROM action_plans WHERE id = ?').get(planId);
}

export function deleteActionPlanEntry(planId: string, user: User) {
  assertAnyDataManagerWriteAccess(user);
  const existing = db.prepare('SELECT * FROM action_plans WHERE id = ?').get(planId) as any;
  if (!existing) {
    throw new DataManagerError('خطة المعالجة غير موجودة.', 404);
  }
  const risk = db.prepare('SELECT * FROM risks WHERE id = ?').get(existing.risk_id) as any;
  if (!risk) {
    throw new DataManagerError('المخاطرة المرتبطة غير موجودة.', 404);
  }
  const { assessment } = assertAssessmentEditable(risk.assessment_id);
  assertUnitWriteAccess(user, assessment.unit_id);

  runInTransaction(() => {
    db.prepare('DELETE FROM action_plans WHERE id = ?').run(planId);
    logAuditEvent({
      userId: user.employee_id,
      userRole: getActorRole(user, assessment.unit_id),
      unitId: assessment.unit_id,
      entityType: 'ACTION_PLAN',
      entityId: planId,
      action: 'DATA_ENTRY_DELETE_ACTION_PLAN',
      beforeState: { title: existing.title, risk_id: existing.risk_id },
      afterState: null,
      changeSummary: `حذف خطة المعالجة "${existing.title}"`,
    });
  });

  return { deleted_action_plan_id: planId };
}

function ensureManualIncidentRegistryDocument(unitId: string, userId: string): string {
  const docId = `DOC-MANUAL-${unitId}`;
  const existing = db.prepare('SELECT id FROM documents WHERE id = ?').get(docId);
  if (!existing) {
    db.prepare(`
      INSERT INTO documents (id, unit_id, filename, file_type, file_hash, uploaded_by)
      VALUES (?, ?, ?, 'INCIDENT_LOG', ?, ?)
    `).run(docId, unitId, `manual-incident-registry-${unitId}.json`, 'MANUAL-REGISTRY', userId);
  }
  return docId;
}

export function createHistoricalIncidentEntry(
  payload: {
    unit_id: string;
    incident_code?: string;
    event_summary_ar: string;
    incident_detail_ar?: string;
    net_loss_amount: number;
    mapped_l1_id?: string;
    source_document_id?: string;
  },
  user: User
) {
  assertUnitWriteAccess(user, payload.unit_id);

  const summary = typeof payload.event_summary_ar === 'string' ? payload.event_summary_ar.trim() : '';
  if (!summary) {
    throw new DataManagerError('ملخص الحادثة التاريخية مطلوب.', 400);
  }
  const netLoss = Math.max(0, Number(payload.net_loss_amount ?? 0));
  const l1Id = payload.mapped_l1_id && VALID_L1_IDS.has(payload.mapped_l1_id) ? payload.mapped_l1_id : 'L1-08';
  const code =
    typeof payload.incident_code === 'string' && payload.incident_code.trim()
      ? payload.incident_code.trim().toUpperCase().slice(0, 40)
      : `INC-${Date.now().toString(36).toUpperCase().slice(-6)}`;
  const detail = payload.incident_detail_ar?.trim() || summary;
  const id = `HI-${payload.unit_id}-${code}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;

  const dup = db
    .prepare('SELECT id FROM historical_incidents WHERE unit_id = ? AND incident_code = ?')
    .get(payload.unit_id, code);
  if (dup) {
    throw new DataManagerError(`رمز الحادثة (${code}) مسجل بالفعل لهذه الوحدة.`, 409);
  }

  runInTransaction(() => {
    let sourceDocId = payload.source_document_id;
    if (sourceDocId) {
      const docExists = db.prepare('SELECT id FROM documents WHERE id = ? AND unit_id = ?').get(sourceDocId, payload.unit_id);
      if (!docExists) sourceDocId = undefined;
    }
    if (!sourceDocId) {
      sourceDocId = ensureManualIncidentRegistryDocument(payload.unit_id, user.employee_id);
    }

    const taxRow = db.prepare('SELECT name_ar FROM risk_taxonomy WHERE taxonomy_id = ?').get(l1Id) as any;

    db.prepare(`
      INSERT INTO historical_incidents (
        id, unit_id, incident_code, event_summary_ar, incident_detail_ar,
        net_loss_amount, risk_category_l1_raw, mapped_l1_id, source_document_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      payload.unit_id,
      code,
      summary.slice(0, 400),
      detail.slice(0, 1200),
      netLoss,
      taxRow?.name_ar || l1Id,
      l1Id,
      sourceDocId
    );

    refreshBuSourceCoverage(payload.unit_id);

    logAuditEvent({
      userId: user.employee_id,
      userRole: getActorRole(user, payload.unit_id),
      unitId: payload.unit_id,
      entityType: 'HISTORICAL_INCIDENT',
      entityId: id,
      action: 'DATA_ENTRY_CREATE_INCIDENT',
      afterState: { incident_code: code, net_loss_amount: netLoss, mapped_l1_id: l1Id },
      changeSummary: `إدخال حادثة تاريخية (${code}) بصافي خسارة ${netLoss.toLocaleString('en-US')} جم`,
    });
  });

  return db.prepare('SELECT * FROM historical_incidents WHERE id = ?').get(id);
}

export function updateHistoricalIncidentEntry(
  incidentId: string,
  payload: {
    event_summary_ar?: string;
    incident_detail_ar?: string;
    net_loss_amount?: number;
    mapped_l1_id?: string;
  },
  user: User
) {
  assertAnyDataManagerWriteAccess(user);
  const existing = db.prepare('SELECT * FROM historical_incidents WHERE id = ?').get(incidentId) as any;
  if (!existing) {
    throw new DataManagerError('الحادثة التاريخية غير موجودة.', 404);
  }
  assertUnitWriteAccess(user, existing.unit_id);

  const summary =
    typeof payload.event_summary_ar === 'string' && payload.event_summary_ar.trim()
      ? payload.event_summary_ar.trim().slice(0, 400)
      : existing.event_summary_ar;
  const detail =
    typeof payload.incident_detail_ar === 'string' && payload.incident_detail_ar.trim()
      ? payload.incident_detail_ar.trim().slice(0, 1200)
      : existing.incident_detail_ar;
  const netLoss =
    payload.net_loss_amount !== undefined ? Math.max(0, Number(payload.net_loss_amount)) : Number(existing.net_loss_amount);
  const l1Id =
    payload.mapped_l1_id && VALID_L1_IDS.has(payload.mapped_l1_id) ? payload.mapped_l1_id : existing.mapped_l1_id;

  runInTransaction(() => {
    const taxRow = db.prepare('SELECT name_ar FROM risk_taxonomy WHERE taxonomy_id = ?').get(l1Id) as any;
    db.prepare(`
      UPDATE historical_incidents
      SET event_summary_ar = ?,
          incident_detail_ar = ?,
          net_loss_amount = ?,
          risk_category_l1_raw = ?,
          mapped_l1_id = ?
      WHERE id = ?
    `).run(summary, detail, netLoss, taxRow?.name_ar || existing.risk_category_l1_raw, l1Id, incidentId);

    logAuditEvent({
      userId: user.employee_id,
      userRole: getActorRole(user, existing.unit_id),
      unitId: existing.unit_id,
      entityType: 'HISTORICAL_INCIDENT',
      entityId: incidentId,
      action: 'DATA_ENTRY_UPDATE_INCIDENT',
      beforeState: { event_summary_ar: existing.event_summary_ar, net_loss_amount: existing.net_loss_amount },
      afterState: { event_summary_ar: summary, net_loss_amount: netLoss },
      changeSummary: `تعديل الحادثة التاريخية (${existing.incident_code})`,
    });
  });

  return db.prepare('SELECT * FROM historical_incidents WHERE id = ?').get(incidentId);
}

export function deleteHistoricalIncidentEntry(incidentId: string, user: User) {
  assertAnyDataManagerWriteAccess(user);
  const existing = db.prepare('SELECT * FROM historical_incidents WHERE id = ?').get(incidentId) as any;
  if (!existing) {
    throw new DataManagerError('الحادثة التاريخية غير موجودة.', 404);
  }
  assertUnitWriteAccess(user, existing.unit_id);

  runInTransaction(() => {
    if (tableExists('control_incident_evidence_links')) {
      db.prepare('DELETE FROM control_incident_evidence_links WHERE incident_id = ?').run(incidentId);
    }
    db.prepare('DELETE FROM historical_incidents WHERE id = ?').run(incidentId);
    refreshBuSourceCoverage(existing.unit_id);

    logAuditEvent({
      userId: user.employee_id,
      userRole: getActorRole(user, existing.unit_id),
      unitId: existing.unit_id,
      entityType: 'HISTORICAL_INCIDENT',
      entityId: incidentId,
      action: 'DATA_ENTRY_DELETE_INCIDENT',
      beforeState: { incident_code: existing.incident_code, net_loss_amount: existing.net_loss_amount },
      afterState: null,
      changeSummary: `حذف الحادثة التاريخية (${existing.incident_code})`,
    });
  });

  return { deleted_incident_id: incidentId };
}
