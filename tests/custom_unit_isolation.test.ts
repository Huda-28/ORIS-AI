import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

process.env.NODE_ENV = 'test';
if (!process.env.RCSA_DB_PATH) {
  process.env.RCSA_DB_PATH = path.resolve('data', 'rcsa_custom_unit_isolation_test.db');
}

import { db, initDatabase, DB_PATH } from '../src/server/db.js';
import { getUserWithRoles } from '../src/server/auth.js';

function createTestBusinessUnit(params: {
  code: string;
  name_ar: string;
  name_en: string;
  description: string;
  createdBy: string;
}) {
  const id = `BU-${params.code}`;
  db.prepare(
    'INSERT INTO business_units (id, name_ar, name_en, code, description) VALUES (?, ?, ?, ?, ?)'
  ).run(id, params.name_ar, params.name_en, params.code, params.description);
  db.prepare(
    'INSERT OR IGNORE INTO user_bu_roles (id, user_id, unit_id, role, granted_by) VALUES (?, ?, ?, ?, ?)'
  ).run(`R-${id}-9009-ADMIN`, params.createdBy, id, 'RISK_ADMIN', params.createdBy);
  return { id, code: params.code, name_ar: params.name_ar, name_en: params.name_en, description: params.description };
}
import {
  createWorkflowSession,
  linkDocumentToWorkflowSession,
} from '../src/server/workflow-session-service.js';
import {
  assembleRagContextBundle,
  searchRelevantCitations,
  searchRelevantCitationsHybrid,
} from '../src/server/rag-service.js';
import {
  buildHighPrecisionRcsaProposals,
  extractGuidedCandidateRisksFromDocuments,
  sendAgentMessage,
} from '../src/server/agent-service.js';
import {
  extractControlDetailsFromText,
  extractMatchedPatternsFromFullDocument,
  extractRiskDetailsFromText,
  isTransfersDomainText,
  containsTransfersHallucination,
} from '../src/server/proposal-extractor.js';
import {
  getGuidedAssessmentUnitContext,
  previewGuidedAssessmentCalculation,
  uploadSupportingDocumentForUnit,
} from '../src/server/hitl-service.js';

const TRANSFERS_LEAK_REGEX =
  /سويفت|\bswift\b|نوسترو|\bnostro\b|حوالات|تحويلات|mt103|mt199|mt950|mt940|OUTGOING_TRANSFERS/i;

describe('Custom Business Unit Isolation & File-Only RCSA Extraction', () => {
  let adminUser: any;

  before(() => {
    initDatabase();
    adminUser = getUserWithRoles('EMP-9009');
    assert.ok(adminUser, 'EMP-9009 admin user must exist');
  });

  after(() => {
    try {
      db.close();
      if (fs.existsSync(DB_PATH)) fs.unlinkSync(DB_PATH);
      if (fs.existsSync(`${DB_PATH}-wal`)) fs.unlinkSync(`${DB_PATH}-wal`);
      if (fs.existsSync(`${DB_PATH}-shm`)) fs.unlinkSync(`${DB_PATH}-shm`);
    } catch {
      // ignore cleanup errors
    }
  });

  test('1. Non-Transfers SOP with tricky banking terms (Maker-Checker, SLA, مطابقة يومية, امتثال) never triggers Transfers/SWIFT patterns', () => {
    const cyberSop = `
      دليل إجراءات إدارة أمن المعلومات السيبراني (Cybersecurity Operations SOP)
      1. إدارة صلاحيات الوصول المميزة (Privileged Access & Maker-Checker): مراجعة حدود الصلاحيات واعتماد فتح حسابات الأنظمة الحرجة عبر المراجعة الثنائية ومنع تداخل المهام.
      2. المطابقة اليومية لسجلات الدخول والشهادات الرقمية: فحص الفروقات في سجلات الوصول المعلقة وأرشفة تقارير الفحص يومياً ضمن اتفاقية مستوى الخدمة SLA خلال 24 ساعة.
      3. الامتثال لمعايير حماية البيانات والوقاية من التصيد الاحتيالي والتزوير الإلكتروني: فحص رسائل البريد الإلكتروني وتنفيذ اختبارات الاختراق الدورية.
    `;

    assert.equal(isTransfersDomainText(cyberSop), false);
    assert.deepEqual(
      extractMatchedPatternsFromFullDocument(cyberSop, 8),
      [],
      'Non-Transfers document must never inject hardcoded Transfers/SWIFT patterns'
    );

    const chunk1 =
      '• إدارة صلاحيات الوصول المميزة (Maker-Checker): مراجعة حدود الصلاحيات واعتماد فتح حسابات الخوادم عبر المراجعة الثنائية لمنع الاختراق الداخلي.';
    const ctrl = extractControlDetailsFromText(chunk1, 'صلاحيات الوصول السيبراني');
    const risk = extractRiskDetailsFromText(chunk1, 'إدارة أمن المعلومات السيبراني', ctrl, 'صلاحيات الوصول السيبراني');

    assert.ok(!TRANSFERS_LEAK_REGEX.test(JSON.stringify(ctrl)), `Control leaked Transfers jargon: ${JSON.stringify(ctrl)}`);
    assert.ok(!TRANSFERS_LEAK_REGEX.test(JSON.stringify(risk)), `Risk leaked Transfers jargon: ${JSON.stringify(risk)}`);
    assert.ok(
      risk.process_name_ar.includes('صلاحيات') || risk.risk_title_ar.includes('صلاحيات'),
      'Extracted risk must reflect the Cybersecurity clause'
    );
  });

  test('2. Brand-new unit with 0 uploaded files returns 0 proposals (no ZERO-SHOT, no Transfers leakage)', async () => {
    const suffix = Date.now().toString(36).slice(-4).toUpperCase();
    const emptyUnit = createTestBusinessUnit({
      code: `EMPTY-${suffix}`,
      name_ar: `إدارة التمويل العقاري ${suffix}`,
      name_en: `Mortgage Finance ${suffix}`,
      description: 'وحدة التمويل العقاري للأفراد',
      createdBy: adminUser.employee_id,
    });

    const session = createWorkflowSession({
      unitId: emptyUnit.id,
      user: adminUser,
      workflowMode: 'NEW',
      sessionTitle: 'جلسة وحدة جديدة بدون ملفات',
    });

    const state = await sendAgentMessage(
      session.id,
      adminUser,
      'قم بتحليل كافة المستندات المرفوعة بالجلسة واقتراح قائمة المخاطر والضوابط بدقة عالية.',
      'qwen-4b'
    );

    assert.equal(state.proposals.length, 0, 'Unit with 0 uploaded files must not fabricate zero-shot or Transfers proposals');
    const replies = state.messages.filter((m: any) => m.sender_role === 'AGENT');
    const lastReply = replies[replies.length - 1];
    assert.ok(lastReply);
    assert.ok(lastReply.message_text_ar.includes('لا توجد ملفات'), 'Should instruct user to upload files for this unit first');
    assert.ok(!TRANSFERS_LEAK_REGEX.test(lastReply.message_text_ar), 'Reply on empty new unit must not leak Transfers/SWIFT');
  });

  test('3. Brand-new Retail Loans unit extracts ONLY Retail Loans risks strictly from its uploaded SOP file', async () => {
    const suffix = Date.now().toString(36).slice(-4).toUpperCase();
    const retailUnit = createTestBusinessUnit({
      code: `RETAIL-${suffix}`,
      name_ar: `إدارة قروض التجزئة ${suffix}`,
      name_en: `Retail Loans ${suffix}`,
      description: 'تمويل القروض الشخصية وقروض السيارات للأفراد',
      createdBy: adminUser.employee_id,
    });

    const session = createWorkflowSession({
      unitId: retailUnit.id,
      user: adminUser,
      workflowMode: 'NEW',
      sessionTitle: 'تقييم قروض التجزئة من الملفات فقط',
      useHistoricalSources: false,
    });

    const retailDocText = [
      '• فحص الجدارة الائتمانية والاستعلام عن عملاء القروض الشخصية: التحقق الآلي من تقرير I-Score وحدود عبء الدين DBR قبل منح التمويل الشخصي.',
      '• توثيق ضمانات وعقود قروض السيارات (Maker-Checker): مراجعة أصل عقد القرض وبوليصة التأمين الشامل وحظر الصرف قبل استيفاء التوقيعات وحدود الصلاحيات.',
      '• متابعة سداد الأقساط الشهرية ومعالجة المتأخرات: مطابقة يومية لحسابات سداد القروض المعلقة وإرسال إشعارات السداد ضمن SLA وأرشفة المخالصات.',
    ].join('\n\n');

    const uploadRes = uploadSupportingDocumentForUnit({
      unitId: retailUnit.id,
      user: adminUser,
      fileType: 'SOP',
      filename: 'retail_loans_policy.txt',
      contentText: retailDocText,
    });
    assert.equal(uploadRes.extraction_status, 'EXTRACTED_TEXT_CHUNKS');
    linkDocumentToWorkflowSession(session.id, uploadRes.document_id, adminUser);

    const state = await sendAgentMessage(
      session.id,
      adminUser,
      'قم بتحليل كافة المستندات المرفوعة بالجلسة واقتراح قائمة المخاطر والضوابط بدقة عالية.',
      'qwen-4b'
    );

    assert.ok(state.proposals.length >= 2, 'Should extract multiple risks from uploaded Retail Loans file');
    const serialized = JSON.stringify(state.proposals);
    assert.ok(
      !TRANSFERS_LEAK_REGEX.test(serialized),
      `Retail Loans proposals must contain ZERO Transfers/SWIFT/Nostro terms! Got: ${serialized}`
    );
    assert.ok(
      serialized.includes('القروض') || serialized.includes('الجدارة الائتمانية') || serialized.includes('السيارات'),
      'Proposals must reflect uploaded Retail Loans file content'
    );
    for (const p of state.proposals) {
      assert.equal(p.unit_id, retailUnit.id);
      assert.ok(p.citations.every((c: any) => c.document_id === uploadRes.document_id));
    }
  });

  test('4. Cross-unit RAG & Guided Context isolation + hallucination detector verification', async () => {
    // Hallucination guard helper accurately catches SWIFT/Transfers text
    assert.equal(
      containsTransfersHallucination('أخطاء تنفيذ التحويلات الخارجية عبر نظام السويفت MT103'),
      true
    );
    assert.equal(
      containsTransfersHallucination('قصور فحص الجدارة الائتمانية لعملاء القروض الشخصية I-Score'),
      false
    );

    // Upload a Transfers doc to BU-SYNDICATED and verify a brand-new unit NEVER sees it
    const transfersDoc = uploadSupportingDocumentForUnit({
      unitId: 'BU-SYNDICATED',
      user: adminUser,
      fileType: 'SOP',
      filename: 'swift_transfers_only.txt',
      contentText: 'التحويلات الصادرة عبر نظام السويفت MT103 ومطابقة النوسترو MT950.',
    });

    const suffix = Date.now().toString(36).slice(-4).toUpperCase();
    const isolatedUnit = createTestBusinessUnit({
      code: `ISO-${suffix}`,
      name_ar: `إدارة الخزانة المحلية ${suffix}`,
      name_en: `Local Treasury ${suffix}`,
      description: 'أذون الخزانة المحلية',
      createdBy: adminUser.employee_id,
    });

    const isoSession = createWorkflowSession({
      unitId: isolatedUnit.id,
      user: adminUser,
      workflowMode: 'NEW',
    });

    // Even if a stale Transfers document ID were injected into uploaded_document_ids_json,
    // assembleRagContextBundle must filter strictly by unit_id = isolatedUnit.id
    db.prepare('UPDATE rcsa_workflow_sessions SET uploaded_document_ids_json = ? WHERE id = ?').run(
      JSON.stringify([transfersDoc.document_id]),
      isoSession.id
    );

    const bundle = assembleRagContextBundle(isoSession.id, isolatedUnit.id);
    assert.equal(bundle.session_documents.length, 0, 'Cross-unit document ID must be blocked by unit_id guard');

    const citations = searchRelevantCitations(isoSession.id, isolatedUnit.id, 'تحليل المستندات المرفوعة', 5);
    assert.equal(citations.length, 0, 'Empty isolated unit must not return BANK_METHODOLOGY or other-unit docs as file citations');

    const guidedCtx = getGuidedAssessmentUnitContext(isolatedUnit.id, adminUser);
    assert.equal(guidedCtx.unit.id, isolatedUnit.id);
    assert.equal(guidedCtx.documents.length, 0);
    assert.ok(!TRANSFERS_LEAK_REGEX.test(JSON.stringify(guidedCtx.candidate_risks)));

    // Verify buildHighPrecisionRcsaProposals returns [] when unit has 0 readable chunks
    const emptyProposals = await buildHighPrecisionRcsaProposals({
      session: { id: isoSession.id, unit_id: isolatedUnit.id, unit: isolatedUnit, workflow_mode: 'NEW' },
      ragBundle: bundle,
      modelProfile: 'qwen-4b',
      existingProposals: [],
    });
    assert.equal(emptyProposals.length, 0);
  });

  test('5. Single SOP-only upload (1 chunk, multi-clause) extracts multiple risks, suppresses BANK_METHODOLOGY, and isolates clean NEW sessions', async () => {
    const suffix = Date.now().toString(36).slice(-4).toUpperCase();
    const hrUnit = createTestBusinessUnit({
      code: `HRSOP-${suffix}`,
      name_ar: `إدارة الموارد البشرية ${suffix}`,
      name_en: `Human Resources ${suffix}`,
      description: 'التوظيف وشؤون العاملين وصلاحيات الدخول',
      createdBy: adminUser.employee_id,
    });

    const session1 = createWorkflowSession({
      unitId: hrUnit.id,
      user: adminUser,
      workflowMode: 'NEW',
      sessionTitle: 'تقييم الموارد البشرية - SOP فقط',
      useHistoricalSources: false,
    });

    // Single contiguous SOP text (no blank lines -> stored as 1 prose chunk) with 3 distinct procedures
    const singleChunkSop = [
      'دليل إجراءات التوظيف والرواتب (HR SOP)',
      '1. التحقق من مسوغات التعيين والشهادات: فحص ومطابقة أصول المستندات والفيش الجنائي عبر مراجع مستقل قبل تفعيل كود الموظف.',
      '2. إلغاء صلاحيات تاركي الخدمة (Offboarding): إغلاق حسابات البريد والأنظمة المصرفية آلياً فور تسجيل تاريخ انتهاء الخدمة خلال 24 ساعة.',
      '3. اعتماد كشوف المرتبات الشهرية: مراجعة التعديلات والمتغيرات الشهرية بواسطة مسؤول ثانٍ (Maker-Checker) قبل الترحيل.',
    ].join('\n');

    const uploadRes = uploadSupportingDocumentForUnit({
      unitId: hrUnit.id,
      user: adminUser,
      fileType: 'SOP',
      filename: 'hr_single_sop.txt',
      contentText: singleChunkSop,
    });
    assert.equal(uploadRes.extraction_status, 'EXTRACTED_TEXT_CHUNKS');
    linkDocumentToWorkflowSession(session1.id, uploadRes.document_id, adminUser);

    // Hybrid search on uploaded SOP must cite ONLY the uploaded SOP file, never BANK_METHODOLOGY
    const arCitations = await searchRelevantCitationsHybrid(
      session1.id,
      hrUnit.id,
      'لخص ملف الإجراءات والمخاطر والضوابط الموجودة بالملف المرفوع',
      5
    );
    assert.ok(arCitations.length >= 1, 'Should retrieve citation from uploaded SOP');
    assert.ok(
      arCitations.every((c) => c.doc_type !== 'BANK_METHODOLOGY' && c.document_id === uploadRes.document_id),
      'SOP-only file queries must NOT inject BANK_METHODOLOGY Transfers/methodology hits'
    );

    const enCitations = await searchRelevantCitationsHybrid(
      session1.id,
      hrUnit.id,
      'analyze the uploaded sop file and extract risks',
      5
    );
    assert.ok(enCitations.length >= 1);
    assert.ok(
      enCitations.every((c) => c.doc_type !== 'BANK_METHODOLOGY' && c.document_id === uploadRes.document_id)
    );

    // English extraction prompt generates multiple distinct risks & controls from the 1-chunk SOP
    const agentState = await sendAgentMessage(
      session1.id,
      adminUser,
      'extract risks and controls from the uploaded sop',
      'qwen-4b'
    );
    assert.ok(
      agentState.proposals.length >= 3,
      `Expected >= 3 distinct risks extracted from 3-clause single SOP chunk, got ${agentState.proposals.length}`
    );
    const serialized = JSON.stringify(agentState.proposals);
    assert.ok(!TRANSFERS_LEAK_REGEX.test(serialized), `HR SOP leaked Transfers terms: ${serialized}`);
    assert.ok(serialized.includes('مسوغات التعيين') || serialized.includes('تاركي الخدمة') || serialized.includes('المرتبات'));

    // A brand-new clean NEW_DOCS session on the same unit with 0 uploaded files must NOT inherit session1's files
    const session2 = createWorkflowSession({
      unitId: hrUnit.id,
      user: adminUser,
      workflowMode: 'NEW',
      sessionTitle: 'جلسة نظيفة ثانية',
      useHistoricalSources: false,
    });
    const cleanBundle = assembleRagContextBundle(session2.id, hrUnit.id);
    assert.equal(cleanBundle.session_documents.length, 0, 'Clean NEW session with no uploads must not pull prior session docs');
  });

  test('6. Guided Setup extract-from-documents extracts SOP-only candidate risks and runs Python preview cleanly', async () => {
    const suffix = Date.now().toString(36).slice(-4).toUpperCase();
    const opsUnit = createTestBusinessUnit({
      code: `PROC-${suffix}`,
      name_ar: `إدارة المشتريات والعقود ${suffix}`,
      name_en: `Procurement & Contracts ${suffix}`,
      description: 'تقييم الموردين وإبرام العقود',
      createdBy: adminUser.employee_id,
    });

    const session = createWorkflowSession({
      unitId: opsUnit.id,
      user: adminUser,
      workflowMode: 'NEW',
      sessionTitle: 'إعداد تقييم من SOP المشتريات فقط',
      useHistoricalSources: false,
    });

    // Empty check first: 0 documents -> 0 risks
    const emptyRes = await extractGuidedCandidateRisksFromDocuments({
      unitId: opsUnit.id,
      user: adminUser,
      sessionId: session.id,
    });
    assert.equal(emptyRes.extracted_count, 0);
    assert.deepEqual(emptyRes.candidate_risks, []);

    // Upload a single SOP file only (no incidents, no audits, no baseline)
    const sopText = [
      '| العملية | وصف المخاطرة | الضابط الرقابي | المالك | التكرار |',
      '| --- | --- | --- | --- | --- |',
      '| تأهيل الموردين الجدد | التعاقد مع مورد غير مؤهل أو متعثر مالياً لعدم التحقق من السجل التجاري والبطاقة الضريبية | فحص ومطابقة المستندات القانونية والضريبية للمورد قبل الترسية | لجنة المشتريات | يومياً |',
      '| اعتماد فواتير الموردين | صرف مبالغ مكررة أو غير مستحقة نتيجة غياب مطابقة أمر التوريد مع محضر الاستلام | المطابقة الثلاثية الآلية بين أمر الشراء ومحضر الفحص والفاتورة قبل الصرف | مراقبة الحسابات الدائنة | يومياً |',
    ].join('\n');

    const docUpload = uploadSupportingDocumentForUnit({
      unitId: opsUnit.id,
      user: adminUser,
      fileType: 'SOP',
      filename: 'procurement_sop.txt',
      contentText: sopText,
    });
    linkDocumentToWorkflowSession(session.id, docUpload.document_id, adminUser);

    const extractRes = await extractGuidedCandidateRisksFromDocuments({
      unitId: opsUnit.id,
      user: adminUser,
      sessionId: session.id,
      modelProfile: 'qwen-4b',
    });

    assert.equal(extractRes.success, true);
    assert.ok(extractRes.extracted_count >= 2, `Expected >= 2 risks from SOP table rows, got ${extractRes.extracted_count}`);
    const risksJson = JSON.stringify(extractRes.candidate_risks);
    assert.ok(!TRANSFERS_LEAK_REGEX.test(risksJson), `Procurement SOP leaked Transfers terms: ${risksJson}`);
    assert.ok(risksJson.includes('الموردين'));

    // Verify extracted candidate_risks run cleanly through authoritative Python Step 5 preview
    const preview = previewGuidedAssessmentCalculation({
      unitId: opsUnit.id,
      user: adminUser,
      candidateRisks: extractRes.candidate_risks,
    });
    assert.equal(preview.summary.total_risks, extractRes.candidate_risks.length);
    assert.ok(preview.summary.complete_risks >= 1);
  });

  test('7. Seeded BU-COMPENSATION (Type 1 Stored SOP) extracts Compensation & Benefits risks with zero Transfers/SWIFT leakage', async () => {
    const { getAgentSessionState } = await import('../src/server/agent-service.js');

    const compSession = createWorkflowSession({
      unitId: 'BU-COMPENSATION',
      user: adminUser,
      workflowMode: 'NEW',
      sessionTitle: 'تقييم إدارة الأجور والمزايا',
      useHistoricalSources: false,
    });

    const initialState = getAgentSessionState(compSession.id, adminUser);
    assert.equal(initialState.unit_has_stored_files, true, 'BU-COMPENSATION must report unit_has_stored_files: true');
    assert.ok(
      initialState.unit_stored_documents.some((d: any) => d.id === 'DOC-SOP-COMP'),
      'BU-COMPENSATION must include DOC-SOP-COMP in unit_stored_documents'
    );

    linkDocumentToWorkflowSession(compSession.id, 'DOC-SOP-COMP', adminUser);

    const agentState = await sendAgentMessage(
      compSession.id,
      adminUser,
      'قم بتحليل كافة المستندات المرفوعة بالجلسة، واقتراح قائمة المخاطر والضوابط بدقة عالية.',
      'qwen-4b'
    );

    assert.ok(
      agentState.proposals.length >= 2,
      `Expected >= 2 Compensation & Benefits RCSA proposals from DOC-SOP-COMP, got ${agentState.proposals.length}`
    );
    const serialized = JSON.stringify(agentState.proposals);
    assert.ok(
      !TRANSFERS_LEAK_REGEX.test(serialized),
      `BU-COMPENSATION proposals must contain ZERO Transfers/SWIFT/Nostro terms! Got: ${serialized}`
    );
    assert.ok(
      /payroll|salary|salaries|loan|medical|reimbursement|رواتب|مرتبات|أجور|مزايا|علاج|قروض|تسوية|GL/i.test(serialized),
      'BU-COMPENSATION proposals must reflect Compensation & Benefits SOP topics'
    );
    for (const p of agentState.proposals) {
      const d = p.proposal_data || {};
      assert.ok(
        typeof d.confidence_score_pct === 'number' && d.confidence_score_pct >= 45 && d.confidence_score_pct <= 98,
        `Expected numeric confidence_score_pct on BU-COMPENSATION proposal, got ${d.confidence_score_pct}`
      );
      assert.ok(d.confidence_level === 'CONFIRMED' || d.confidence_level === 'SUSPECTED');
      assert.ok(typeof d.confidence_reason_ar === 'string' && d.confidence_reason_ar.length > 8);
    }
  });

  test('8. Transfers SOP (including 4-page inline multi-procedure structure) extracts >= 8 confirmed & suspected risks in BOTH Fast (qwen-0.5b) and Accurate (qwen-4b) and Guided modes', async () => {
    const suffix = Date.now() + 88;
    const transfersUnit = createTestBusinessUnit({
      code: `TRF-${suffix}`,
      name_ar: 'إدارة التحويلات المركزية (اختبار شامل)',
      name_en: 'Central Transfers Operations',
      description: 'تنفيذ ومراقبة التحويلات الصادرة والواردة وسويفت والنوسترو',
      createdBy: adminUser.employee_id,
    });

    // Simulate a 4-page PDF with inline procedures (no bullets) — the exact layout that previously collapsed to 4 risks
    const fourPageSop = [
      `الصفحة 1: دليل إجراءات العمل الافتراضية لأعمال التحويلات (Transfers SOP)\nالإجراء الأول: التحقق من التحويلات الصادرة عبر سويفت MT103 ومراجعة رقم الآيبان ومبدأ الصلاحيات المزدوجة والالتزام بمواعيد القطع Cut-off.`,
      `الصفحة 2: الإجراء الثاني: معالجة التحويلات الواردة ومطابقة بيانات المستفيد وتطبيق STP أو الإضافة اليدوية لحساب العميل ومراقبة المعاملات المعلقة.`,
      `الصفحة 3: الإجراء الثالث: فحص قوائم الحظر ومكافحة غسل الأموال OFAC وAML قبل التمرير.\nالإجراء الرابع: الاستفسارات والمرتجعات والتعديلات والالغاءات MT199 وMT192 ضمن مهلة SLA.\nالإجراء الخامس: مطابقة حسابات النوسترو وحسابات الأستاذ العام MT950 وMT940 وحصر الفروقات المعلقة.`,
      `الصفحة 4: الإجراء السادس: الوقاية من الاحتيال الخارجي ومعاودة الاتصال Call-Back Verification للتحقق من التوقيعات.\nالإجراء السابع: القيود المحاسبية وتحصيل العمولات والمصاريف وحفظ المستندات والأرشفة وتجميد الأموال وفك التجميد بموافقة الامتثال.`,
    ].join('\n\n---\n\n');

    const docUpload = uploadSupportingDocumentForUnit({
      unitId: transfersUnit.id,
      user: adminUser,
      fileType: 'SOP',
      filename: 'transfers_4page_inline_sop.pdf',
      contentText: fourPageSop,
    });

    // 1) Fast Mode (qwen-0.5b) via buildHighPrecisionRcsaProposals
    const fastSession = createWorkflowSession({
      unitId: transfersUnit.id,
      user: adminUser,
      workflowMode: 'NEW',
      sessionTitle: 'جلسة التحويلات - الوضع السريع',
      useHistoricalSources: false,
    });
    linkDocumentToWorkflowSession(fastSession.id, docUpload.document_id, adminUser);

    const fastState = await sendAgentMessage(
      fastSession.id,
      adminUser,
      'قم بتوليد مصفوفة RCSA كاملة لكافة المخاطر المؤكدة والمشتبه بها.',
      'qwen-0.5b'
    );
    assert.ok(
      fastState.proposals.length >= 8,
      `Fast mode (qwen-0.5b) MUST extract >= 8 Transfers risks (not drop to 4!), got ${fastState.proposals.length}`
    );
    for (const p of fastState.proposals) {
      const d = p.proposal_data || {};
      assert.ok(typeof d.confidence_score_pct === 'number' && d.confidence_score_pct >= 45 && d.confidence_score_pct <= 98);
      assert.ok(d.confidence_level === 'CONFIRMED' || d.confidence_level === 'SUSPECTED');
      assert.ok(typeof d.confidence_reason_ar === 'string' && d.confidence_reason_ar.length > 8);
    }

    // Check assistant chat reply surfaces confirmed/suspected breakdown & confidence %
    const summaryMsg = fastState.messages.find(
      (m: any) =>
        m.sender_role === 'AGENT' &&
        (m.message_text_ar?.includes('مؤكدة') || m.message_text_ar?.includes('نسبة التأكد'))
    );
    assert.ok(
      Boolean(summaryMsg),
      `Expected an assistant summary reply with confirmed/suspected confidence breakdown`
    );

    // 2) Accurate Mode (qwen-4b)
    const accSession = createWorkflowSession({
      unitId: transfersUnit.id,
      user: adminUser,
      workflowMode: 'NEW',
      sessionTitle: 'جلسة التحويلات - الوضع الدقيق',
      useHistoricalSources: false,
    });
    linkDocumentToWorkflowSession(accSession.id, docUpload.document_id, adminUser);

    const accState = await sendAgentMessage(
      accSession.id,
      adminUser,
      'قم بتوليد مصفوفة RCSA كاملة بدقة عالية لكافة المخاطر المؤكدة والمشتبه بها.',
      'qwen-4b'
    );
    assert.ok(
      accState.proposals.length >= 8,
      `Accurate mode (qwen-4b) MUST extract >= 8 Transfers risks, got ${accState.proposals.length}`
    );
    const accConfirmedCount = accState.proposals.filter(
      (p: any) => (p.proposal_data?.confidence_level || 'CONFIRMED') === 'CONFIRMED'
    ).length;
    assert.ok(accConfirmedCount >= 5, `Expected >= 5 confirmed risks, got ${accConfirmedCount}`);

    // 3) Guided Mode Step 4 extraction
    const guidedRes = await extractGuidedCandidateRisksFromDocuments({
      unitId: transfersUnit.id,
      user: adminUser,
      sessionId: accSession.id,
      modelProfile: 'qwen-4b',
    });
    assert.ok(
      guidedRes.candidate_risks.length >= 8,
      `Guided Step 4 extraction MUST extract >= 8 Transfers risks, got ${guidedRes.candidate_risks.length}`
    );
    for (const r of guidedRes.candidate_risks) {
      assert.ok(typeof r.confidence_score_pct === 'number' && r.confidence_score_pct >= 45 && r.confidence_score_pct <= 98);
      assert.ok(r.confidence_level === 'CONFIRMED' || r.confidence_level === 'SUSPECTED');
      assert.ok(typeof r.confidence_reason_ar === 'string' && r.confidence_reason_ar.length > 8);
    }
  });
});

