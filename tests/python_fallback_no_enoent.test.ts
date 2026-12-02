import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';

import { initDatabase, db, DB_PATH } from '../src/server/db.js';
import { apiRouter } from '../src/server/api.js';
import { getUserWithRoles, generateToken } from '../src/server/auth.js';
import {
  resolvePythonExecutable,
  isPythonUnavailableError,
} from '../src/server/python-runtime.js';
import { extractDocumentInNodeSync } from '../src/server/node-document-fallback.js';
import {
  invokePythonEngineBridge,
  uploadSupportingDocumentForUnit,
  ensureAssessmentPackagesPopulated,
} from '../src/server/hitl-service.js';
import { exportRcsaWorkbookInNode } from '../src/server/node-xlsx-fallback.js';

function startTestServer(): Promise<{ server: http.Server; baseUrl: string }> {
  return new Promise((resolve) => {
    initDatabase();
    ensureAssessmentPackagesPopulated('ASM-SYND-2026-V1');
    const app = express();
    app.use('/api', apiRouter);
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as any;
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

test('Node-only Fallback when Python is unavailable (zero spawnSync python3 ENOENT)', async (t) => {
  const prevPython = process.env.RCSA_PYTHON_EXECUTABLE;
  process.env.RCSA_PYTHON_EXECUTABLE = 'disabled';

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rcsa_no_py_test_'));
  const uploadedFilesToClean: string[] = [];

  t.after(() => {
    if (prevPython === undefined) {
      delete process.env.RCSA_PYTHON_EXECUTABLE;
    } else {
      process.env.RCSA_PYTHON_EXECUTABLE = prevPython;
    }
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore temp cleanup errors
    }
    for (const p of uploadedFilesToClean) {
      try {
        if (fs.existsSync(p)) fs.unlinkSync(p);
      } catch {
        // Ignore upload cleanup errors
      }
    }
    try {
      db.close();
      if (DB_PATH.includes('test')) {
        if (fs.existsSync(DB_PATH)) fs.unlinkSync(DB_PATH);
        if (fs.existsSync(`${DB_PATH}-wal`)) fs.unlinkSync(`${DB_PATH}-wal`);
        if (fs.existsSync(`${DB_PATH}-shm`)) fs.unlinkSync(`${DB_PATH}-shm`);
      }
    } catch {
      // Ignore cleanup errors
    }
  });

  await t.test('1. resolvePythonExecutable returns null & isPythonUnavailableError catches ENOENT', () => {
    assert.equal(resolvePythonExecutable(), null);
    assert.equal(isPythonUnavailableError({ code: 'ENOENT', message: 'spawnSync python3 ENOENT' }), true);
    assert.equal(isPythonUnavailableError(new Error('spawnSync /usr/bin/python3 ENOENT')), true);
    assert.equal(isPythonUnavailableError(new Error('Validation error')), false);
  });

  await t.test('2. invokePythonEngineBridge calculates Phase 2A/2B/2C & unit initialization in Node when Python is disabled', () => {
    const p2c = invokePythonEngineBridge({
      action: 'evaluate_phase2c',
      inputs: {
        financial_rating: 'H',
        residual_financial_rating: 'L',
        inherent_red_zone: 'STANDARD_ZONE',
        is_repetitive: false,
        has_key_control_high_severity: false,
        nfi: {
          service: { rating: 'M', evidence: 'تأخر التسوية يؤثر على مستوى الخدمة للعملاء.' },
          reputation: { rating: 'L', evidence: 'أثر محدود داخليًا.' },
          regulatory: { rating: 'M', evidence: 'متطلبات تقارير البنك المركزي.' },
          legal: { rating: '-', evidence: 'لا توجد غرامات تعاقدية موثقة.' },
        },
        esg: {
          status: 'ASSESSED',
          pillars: ['G'],
          evidence: { G: 'حوكمة صلاحيات الاعتماد المزدوج.' },
        },
        acceptance_class: 1,
        acceptance_rationale: 'مقبولة بعد الضوابط الفعالة المطبقة.',
      },
    });
    assert.equal(p2c.status, 'COMPLETE');
    assert.equal(p2c.nfi_overall, 'M');
    assert.equal(p2c.key_risk, 'YES');
    assert.equal(p2c.ready_for_export, true);

    const recalc = invokePythonEngineBridge({
      action: 'recalculate_single_risk',
      unit_id: 'BU-SYNDICATED',
      risk_id: 'RSK-TEST-01',
      current_draft_input: {
        individual_financial_impact: 501000,
        expected_frequency_text: 'مرة كل نصف سنة',
        controls: [
          {
            control_id: 'CTL-1',
            control_method_raw: 'Automated',
            control_type_raw: 'Preventive',
            effectiveness_raw: 'فعال',
            implementation_status: 'IMPLEMENTED',
          },
          {
            control_id: 'CTL-2',
            control_method_raw: 'Manual',
            control_type_raw: 'Detective',
            effectiveness_raw: 'فعال',
            implementation_status: 'IMPLEMENTED',
          },
        ],
      },
    });
    assert.equal(recalc.calculated_output.expected_annual_loss_egp, 1002000);
    assert.equal(recalc.calculated_output.annualized_financial_rating, 'H');
    assert.equal(recalc.calculated_output.effective_max_rrf, 0.95);
    assert.equal(recalc.calculated_output.residual_financial_amount_egp, 50100);
    assert.equal(recalc.calculated_output.continuous_residual_rating, 'L');

    const initSynd = invokePythonEngineBridge({
      action: 'initialize_unit_packages',
      unit_id: 'BU-SYNDICATED',
    });
    assert.equal(initSynd.risk_items.length, 8);
    assert.equal(initSynd.risk_items[0].risk_id, 'RSK-SYND-01');
  });

  await t.test('3. extractDocumentInNodeSync & uploadSupportingDocumentForUnit work for TXT/CSV/DOCX/PNG without Python', async () => {
    const csvPath = path.join(tempDir, 'losses.csv');
    fs.writeFileSync(csvPath, 'Incident,Amount\nINC-1,250000\nINC-2,120000\n', 'utf-8');
    const csvRes = extractDocumentInNodeSync(csvPath);
    assert.equal(csvRes.status, 'EXTRACTED');
    assert.equal(csvRes.table_count, 1);
    assert.ok(csvRes.text.includes('| Incident | Amount |'));

    const docxZip = new JSZip();
    docxZip.file(
      'word/document.xml',
      '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>دليل إجراءات التحويلات المصرفية</w:t></w:r></w:p></w:body></w:document>'
    );
    const docxPath = path.join(tempDir, 'sop.docx');
    fs.writeFileSync(docxPath, await docxZip.generateAsync({ type: 'nodebuffer' }));
    const docxRes = extractDocumentInNodeSync(docxPath);
    assert.equal(docxRes.status, 'EXTRACTED');
    assert.ok(docxRes.text.includes('دليل إجراءات التحويلات المصرفية'));

    const pngPath = path.join(tempDir, 'scan.png');
    fs.writeFileSync(pngPath, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]));
    const imgRes = extractDocumentInNodeSync(pngPath);
    assert.equal(imgRes.status, 'VISION_REQUIRED');
    assert.equal(imgRes.needs_vision, true);
    assert.equal(imgRes.is_image, true);

    initDatabase();
    const admin = getUserWithRoles('EMP-1001')!;
    const sopText = 'دليل عمل تجريبي للتحقق من رفع المستندات دون الاعتماد على بايثون.';
    const uploaded = uploadSupportingDocumentForUnit({
      unitId: 'BU-POS',
      filename: 'node_only_sop_check.txt',
      fileType: 'SOP',
      contentBase64: Buffer.from(sopText, 'utf-8').toString('base64'),
      user: admin,
    });
    if (uploaded?.stored_path) {
      uploadedFilesToClean.push(path.resolve(uploaded.stored_path));
    }
    assert.ok(uploaded.document_id);
    assert.equal(uploaded.extraction_status, 'EXTRACTED_TEXT_CHUNKS');
    assert.equal(uploaded.extracted_chunks_count >= 1, true);
  });

  await t.test('4. exportRcsaWorkbookInNode & HTTP GET /api/hitl/assessments/:id/export-xlsx succeed without Python', async () => {
    const { server, baseUrl } = await startTestServer();
    try {
      const admin = getUserWithRoles('EMP-1001')!;
      const token = generateToken(admin);

      const res = await fetch(`${baseUrl}/api/hitl/assessments/ASM-SYND-2026-V1/export-xlsx`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(res.status, 200);
      assert.ok(
        String(res.headers.get('content-type')).includes(
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        )
      );
      const ab = await res.arrayBuffer();
      const buf = Buffer.from(ab);
      assert.equal(buf.subarray(0, 2).toString('ascii'), 'PK');
      const zip = await JSZip.loadAsync(buf);
      const sheetXml = await zip.file('xl/worksheets/sheet1.xml')?.async('string');
      const sharedXml = await zip.file('xl/sharedStrings.xml')?.async('string');
      assert.ok(sheetXml && sheetXml.includes('C8'));
      assert.ok(sheetXml.includes('التقدير النهائي للمخاطرة'));
      assert.ok(sharedXml && sharedXml.includes('الأهداف الاستراتيجية'));

      const directBuf = await exportRcsaWorkbookInNode({
        unit_id: 'BU-POS',
        unit_name_ar: 'وحدة نقاط البيع',
        strategic_objective: 'تعزيز موثوقية العمليات',
        risks: [
          {
            risk_id: 'RSK-POS-01',
            current_draft_input: {
              process_name: 'تسوية معاملات POS',
              strategic_objective: 'تعزيز موثوقية العمليات',
              risk_library_name: 'أخطاء التسوية',
              risk_description: 'تأخر تسوية الحركات المعلقة',
              expected_frequency_text: 'مرة كل شهر',
              active_rationale_ar: 'تقييم تجريبي بدون بايثون',
              taxonomy_l1_id: 'L1-08',
              controls: [
                {
                  control_description: 'مطابقة يومية آلية',
                  control_owner: 'عمليات البطاقات',
                  control_method_raw: 'Automated',
                  effectiveness_raw: 'فعال',
                  control_frequency_raw: 'Daily',
                  control_type_raw: 'Preventive',
                },
              ],
            },
            calculated_output: {
              individual_financial_impact_egp: 100000,
              expected_annual_loss_egp: 1200000,
              annualized_financial_rating: 'H',
              selected_workbook_rrf_key: 'Auto / preventive',
              residual_financial_amount_egp: 60000,
              continuous_residual_rating: 'L',
            },
          },
        ],
        phase2c: {
          'RSK-POS-01': {
            inputs: { corrective_action: '', acceptance_rationale: 'ضوابط آلية كافية' },
            result: {
              key_risk: 'YES',
              nfi_dimensions: { service: 'M', reputation: 'L', regulatory: 'L', legal: '-' },
              nfi_overall: 'M',
              acceptance_class: 1,
              acceptance_label_ar: 'مخاطرة مقبولة / ضوابط رقابية كافية',
              esg_status: 'ASSESSED',
              esg_pillars: ['G'],
            },
          },
        },
      });
      assert.equal(directBuf.subarray(0, 2).toString('ascii'), 'PK');
    } finally {
      server.close();
    }
  });
});
