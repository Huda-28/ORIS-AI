import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import fs from 'fs';
import path from 'path';

async function apiReq(baseUrl: string, method: string, urlPath: string, token: string, body?: any) {
  const res = await fetch(`${baseUrl}/api${urlPath}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

test('Data Entry, Existing File Deletion, Database CRUD, Governance Locks & RBAC', async (t) => {
  process.env.NODE_ENV = 'test';
  process.env.RCSA_DB_PATH = path.resolve('data', 'rcsa_data_manager_test.db');

  const { initDatabase, db, DB_PATH } = await import('../src/server/db.js');
  const { apiRouter } = await import('../src/server/api.js');
  const { getUserWithRoles, generateToken } = await import('../src/server/auth.js');

  initDatabase();
  const app = express();
  app.use('/api', apiRouter);
  const { server, baseUrl } = await new Promise<{ server: http.Server; baseUrl: string }>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => {
      const addr = s.address() as any;
      resolve({ server: s, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });

  const adminToken = generateToken(getUserWithRoles('EMP-9009')!); // RISK_ADMIN (all units)
  const makerToken = generateToken(getUserWithRoles('EMP-1001')!); // MAKER (BU-SYNDICATED, BU-ACCOUNT, BU-POS)
  const checkerToken = generateToken(getUserWithRoles('EMP-2002')!); // CHECKER
  const auditorToken = generateToken(getUserWithRoles('EMP-8008')!); // AUDITOR

  let uploadedDocId = '';
  let uploadedFilename = '';
  let createdRiskId = '';
  let createdControlId = '';
  let createdActionPlanId = '';
  let createdIncidentId = '';
  let createdDraftAssessmentId = '';
  let createdUnitId = '';

  t.after(() => {
    try {
      server.close();
      if (uploadedFilename) {
        const p = path.resolve(process.cwd(), uploadedFilename);
        if (fs.existsSync(p)) fs.unlinkSync(p);
      }
      db.close();
      if (fs.existsSync(DB_PATH)) fs.unlinkSync(DB_PATH);
      if (fs.existsSync(`${DB_PATH}-wal`)) fs.unlinkSync(`${DB_PATH}-wal`);
      if (fs.existsSync(`${DB_PATH}-shm`)) fs.unlinkSync(`${DB_PATH}-shm`);
    } catch {
      // ignore cleanup errors
    }
  });

  await t.test('1. RBAC strictly rejects AUDITOR, CHECKER, and unauthorized MAKER cross-unit writes with 403', async () => {
    for (const deniedToken of [auditorToken, checkerToken]) {
      const ov = await apiReq(baseUrl, 'GET', '/data-manager/overview', deniedToken);
      assert.equal(ov.status, 403);

      const postRisk = await apiReq(baseUrl, 'POST', '/data-manager/risks', deniedToken, {
        unit_id: 'BU-SYNDICATED',
        process_name: 'Unauthorized attempt',
        risk_description: 'Should fail with 403',
      });
      assert.equal(postRisk.status, 403);

      const delFile = await apiReq(baseUrl, 'DELETE', '/data-manager/files/NONEXISTENT', deniedToken);
      assert.equal(delFile.status, 403);
    }

    // EMP-1001 is MAKER on BU-SYNDICATED/BU-ACCOUNT/BU-POS, NOT BU-BRANCHES
    const crossUnitDenied = await apiReq(baseUrl, 'POST', '/data-manager/risks', makerToken, {
      unit_id: 'BU-BRANCHES',
      process_name: 'Cross unit attempt',
      risk_description: 'Should fail with 403 for unassigned unit',
    });
    assert.equal(crossUnitDenied.status, 403);
  });

  await t.test('2. Authorized ADMIN & MAKER can inspect overview, upload file, and delete uploaded file with disk & audit cleanup', async () => {
    const ov = await apiReq(baseUrl, 'GET', '/data-manager/overview?unit_id=BU-SYNDICATED', makerToken);
    assert.equal(ov.status, 200);
    assert.ok(Array.isArray(ov.json.units));
    assert.ok(Array.isArray(ov.json.documents));

    const upload = await apiReq(baseUrl, 'POST', '/data-manager/files/upload', adminToken, {
      unit_id: 'BU-SYNDICATED',
      doc_type: 'SOP',
      file_name: 'test_dm_sop_cleanup.txt',
      mime_type: 'text/plain',
      text_content: 'دليل إجراءات تجريبي لاختبار الرفع والحذف الكامل من قاعدة البيانات والقرص.',
    });
    assert.equal(upload.status, 201);
    assert.ok(upload.json.document?.id);
    uploadedDocId = upload.json.document.id;
    uploadedFilename = upload.json.document.filename || '';

    if (uploadedFilename) {
      assert.ok(fs.existsSync(path.resolve(process.cwd(), uploadedFilename)), 'Uploaded file should exist on disk');
    }

    // Verify GET /api/business-units exposes Two Unit Types flags (has_stored_files, unit_type)
    const buListRes = await apiReq(baseUrl, 'GET', '/business-units', adminToken);
    assert.equal(buListRes.status, 200);
    const compBu = (buListRes.json.business_units || []).find((u: any) => u.id === 'BU-COMPENSATION');
    assert.ok(compBu, 'BU-COMPENSATION must exist in seeded business units');
    assert.equal(compBu.has_stored_files, true, 'BU-COMPENSATION must be marked as Type 1 (has_stored_files: true)');
    assert.equal(compBu.unit_type, 'STORED_FILES');

    // Verify PATCH /api/data-manager/files/:id updates filename & file_type cleanly
    const patchFileRes = await apiReq(baseUrl, 'PATCH', `/data-manager/files/${uploadedDocId}`, adminToken, {
      filename: 'updated_dm_sop_file.txt',
      file_type: 'AUDIT_REPORT',
    });
    assert.equal(patchFileRes.status, 200);
    assert.equal(patchFileRes.json.document?.file_type, 'AUDIT_REPORT');
    assert.equal(patchFileRes.json.document?.title_ar, 'updated_dm_sop_file.txt');

    const delRes = await apiReq(baseUrl, 'DELETE', `/data-manager/files/${uploadedDocId}`, adminToken);
    assert.equal(delRes.status, 200);
    assert.equal(delRes.json.deleted_document_id, uploadedDocId);

    const remainingDoc = db.prepare('SELECT id FROM documents WHERE id = ?').get(uploadedDocId);
    assert.equal(remainingDoc, undefined, 'Document row must be removed from SQLite');
    const remainingChunks = db
      .prepare('SELECT count(*) as cnt FROM document_chunks WHERE document_id = ?')
      .get(uploadedDocId) as { cnt: number };
    assert.equal(remainingChunks.cnt, 0, 'Document chunks must be cascaded on deletion');

    if (uploadedFilename) {
      assert.ok(!fs.existsSync(path.resolve(process.cwd(), uploadedFilename)), 'Disk file must be deleted');
      uploadedFilename = '';
    }

    const auditEntry = db
      .prepare("SELECT * FROM audit_logs WHERE entity_id = ? AND action = 'DELETE_DOCUMENT'")
      .get(uploadedDocId) as any;
    assert.ok(auditEntry, 'DELETE_DOCUMENT must be logged in audit_logs');
  });

  await t.test('3. Direct Data Entry & Edit/Delete lifecycle for Risk, Control, Action Plan, Incident, and Draft Assessment', async () => {
    const riskRes = await apiReq(baseUrl, 'POST', '/data-manager/risks', makerToken, {
      unit_id: 'BU-SYNDICATED',
      process_name: 'إدارة القروض المشتركة التجريبية',
      risk_description: 'خطأ في التحقق من مستندات القرض قبل الصرف',
      taxonomy_l1_id: 'L1-07',
      financial_impact_amount: 600000,
      inherent_frequency_level: 3,
      nfi_service_level: 3,
      nfi_reputation_level: 2,
      nfi_regulatory_level: 3,
      nfi_legal_level: null,
      initial_control: {
        control_description: 'التحقق الآلي من اكتمال مستندات الصرف قبل التنفيذ',
        control_type: 'PREVENTIVE',
        control_method: 'AUTOMATED',
        rrf_value: 0.95,
        control_status: 'IMPLEMENTED',
      },
    });
    assert.equal(riskRes.status, 201);
    createdRiskId = riskRes.json.risk.id;
    createdDraftAssessmentId = riskRes.json.risk.assessment_id;
    assert.ok(createdRiskId);
    assert.equal(riskRes.json.risk.applied_max_rrf, 0.95);

    const updRisk = await apiReq(baseUrl, 'PATCH', `/data-manager/risks/${encodeURIComponent(createdRiskId)}`, makerToken, {
      process_name: 'إدارة القروض المشتركة المحدثة',
      financial_impact_amount: 800000,
    });
    assert.equal(updRisk.status, 200);
    assert.equal(updRisk.json.risk.process_name, 'إدارة القروض المشتركة المحدثة');

    const ctrlRes = await apiReq(baseUrl, 'POST', '/data-manager/controls', makerToken, {
      risk_id: createdRiskId,
      control_description: 'مراجعة لاحقة لتقارير الاستثناءات اليومية',
      control_type: 'DETECTIVE',
      control_method: 'SEMI_AUTOMATED',
      rrf_value: 0.9,
      control_status: 'IMPLEMENTED',
    });
    assert.equal(ctrlRes.status, 201);
    createdControlId = ctrlRes.json.control.id;

    const updCtrl = await apiReq(baseUrl, 'PATCH', `/data-manager/controls/${encodeURIComponent(createdControlId)}`, makerToken, {
      control_description: 'مراجعة لاحقة محدثة لتقارير الاستثناءات',
      rrf_value: 0.85,
    });
    assert.equal(updCtrl.status, 200);
    assert.equal(updCtrl.json.control.rrf_value, 0.85);

    const apRes = await apiReq(baseUrl, 'POST', '/data-manager/action-plans', makerToken, {
      risk_id: createdRiskId,
      title: 'خطة تطوير بوابة التحقق الآلي',
      assigned_owner: 'مدير عمليات الائتمان',
      target_completion_date: '2026-12-31',
      current_status: 'IN_PROGRESS',
    });
    assert.equal(apRes.status, 201);
    createdActionPlanId = apRes.json.action_plan.id;

    const updAp = await apiReq(baseUrl, 'PATCH', `/data-manager/action-plans/${encodeURIComponent(createdActionPlanId)}`, makerToken, {
      current_status: 'COMPLETED',
    });
    assert.equal(updAp.status, 200);
    assert.equal(updAp.json.action_plan.current_status, 'COMPLETED');

    const delAp = await apiReq(baseUrl, 'DELETE', `/data-manager/action-plans/${encodeURIComponent(createdActionPlanId)}`, makerToken);
    assert.equal(delAp.status, 200);

    const delCtrl = await apiReq(baseUrl, 'DELETE', `/data-manager/controls/${encodeURIComponent(createdControlId)}`, makerToken);
    assert.equal(delCtrl.status, 200);

    const incRes = await apiReq(baseUrl, 'POST', '/data-manager/incidents', makerToken, {
      unit_id: 'BU-SYNDICATED',
      incident_code: 'INC-DM-991',
      event_summary_ar: 'حادثة اختبار لإدخال قاعدة البيانات',
      net_loss_amount: 125000,
      mapped_l1_id: 'L1-07',
    });
    assert.equal(incRes.status, 201);
    createdIncidentId = incRes.json.incident.id;

    const updInc = await apiReq(baseUrl, 'PATCH', `/data-manager/incidents/${encodeURIComponent(createdIncidentId)}`, makerToken, {
      net_loss_amount: 140000,
    });
    assert.equal(updInc.status, 200);
    assert.equal(updInc.json.incident.net_loss_amount, 140000);

    const delInc = await apiReq(baseUrl, 'DELETE', `/data-manager/incidents/${encodeURIComponent(createdIncidentId)}`, makerToken);
    assert.equal(delInc.status, 200);

    const updDraft = await apiReq(baseUrl, 'PATCH', `/data-manager/assessments/${encodeURIComponent(createdDraftAssessmentId)}`, makerToken, {
      title: 'مسودة محدثة عبر الاختبار',
      cycle_year: 2026,
    });
    assert.equal(updDraft.status, 200);
    assert.equal(updDraft.json.assessment.title, 'مسودة محدثة عبر الاختبار');

    const delRisk = await apiReq(baseUrl, 'DELETE', `/data-manager/risks/${encodeURIComponent(createdRiskId)}`, makerToken);
    assert.equal(delRisk.status, 200);
  });

  await t.test('4. Business Unit creation, edit, deletion, and APPROVED assessment immutability guard (409)', async () => {
    const buRes = await apiReq(baseUrl, 'POST', '/business-units', adminToken, {
      name_ar: 'إدارة تجريبية مؤقتة',
      name_en: 'Temporary Test Unit',
      code: 'BU-TMP99',
      description: 'Created in automated test',
    });
    assert.ok(buRes.status === 200 || buRes.status === 201);
    createdUnitId = buRes.json.business_unit?.id || buRes.json.id;
    assert.ok(createdUnitId);

    const updBu = await apiReq(baseUrl, 'PATCH', `/data-manager/units/${encodeURIComponent(createdUnitId)}`, adminToken, {
      name_ar: 'إدارة تجريبية محدثة',
    });
    assert.equal(updBu.status, 200);
    assert.equal(updBu.json.business_unit.name_ar, 'إدارة تجريبية محدثة');

    const delBu = await apiReq(baseUrl, 'DELETE', `/data-manager/units/${encodeURIComponent(createdUnitId)}`, adminToken);
    assert.equal(delBu.status, 200);

    const approvedRow = db
      .prepare("SELECT id FROM rcsa_assessments WHERE status = 'APPROVED' LIMIT 1")
      .get() as { id: string } | undefined;
    assert.ok(approvedRow, 'Seed DB should contain at least one APPROVED assessment');

    const lockEdit = await apiReq(baseUrl, 'PATCH', `/data-manager/assessments/${encodeURIComponent(approvedRow!.id)}`, adminToken, {
      title: 'Should not mutate approved assessment',
    });
    assert.equal(lockEdit.status, 409);

    const lockDel = await apiReq(baseUrl, 'DELETE', `/data-manager/assessments/${encodeURIComponent(approvedRow!.id)}`, adminToken);
    assert.equal(lockDel.status, 409);

    const approvedRisk = db
      .prepare('SELECT id FROM risks WHERE assessment_id = ? LIMIT 1')
      .get(approvedRow!.id) as { id: string } | undefined;
    assert.ok(approvedRisk, 'APPROVED assessment should have at least one risk');

    const lockRiskEdit = await apiReq(baseUrl, 'PATCH', `/data-manager/risks/${encodeURIComponent(approvedRisk!.id)}`, adminToken, {
      process_name: 'Tamper attempt',
    });
    assert.equal(lockRiskEdit.status, 409);
  });
});
