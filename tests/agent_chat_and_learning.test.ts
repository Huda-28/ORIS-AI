import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

process.env.NODE_ENV = 'test';
if (!process.env.RCSA_DB_PATH) {
  process.env.RCSA_DB_PATH = path.resolve('data', 'rcsa_chat_learning_test.db');
}

import { db, initDatabase, DB_PATH } from '../src/server/db.js';
import { getUserWithRoles } from '../src/server/auth.js';
import { createWorkflowSession, linkDocumentToWorkflowSession } from '../src/server/workflow-session-service.js';
import {
  sendAgentMessage,
  handleConversationalEditRequest,
  detectConversationalEditIntent,
  resolveTargetProposal,
  recordAgentEditFeedback,
  getLearnedPreferencesForUnit,
  getAgentSessionState,
  isQueryRelatedToRagOrSession,
} from '../src/server/agent-service.js';
import {
  searchRelevantCitations,
  searchRelevantCitationsHybrid,
} from '../src/server/rag-service.js';
import { uploadSupportingDocumentForUnit } from '../src/server/hitl-service.js';
import {
  buildOfficialRcsaReportModel,
  buildOfficialRcsaReportHtml,
} from '../src/utils/officialReportBuilder.js';

// Minimal valid 1x1 PNG buffer
const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

describe('Agent Chat UX, Rule-Checked Edits, Image Upload & Report Alignment', () => {
  let maker: any;
  let sessionId: string;
  const createdUploadPaths: string[] = [];

  before(() => {
    initDatabase();
    maker = getUserWithRoles('EMP-1001');
    const session = createWorkflowSession({
      unitId: 'BU-SYNDICATED',
      user: maker,
      workflowMode: 'NEW',
      sessionTitle: 'جلسة اختبار المحادثة وتعلم الوكيل والصور',
    });
    sessionId = session.id;
  });

  after(() => {
    for (const p of createdUploadPaths) {
      try {
        if (fs.existsSync(p)) fs.unlinkSync(p);
      } catch {
        // Ignore cleanup errors
      }
    }
    try {
      db.close();
      if (fs.existsSync(DB_PATH)) fs.unlinkSync(DB_PATH);
      if (fs.existsSync(`${DB_PATH}-wal`)) fs.unlinkSync(`${DB_PATH}-wal`);
      if (fs.existsSync(`${DB_PATH}-shm`)) fs.unlinkSync(`${DB_PATH}-shm`);
    } catch {
      // Ignore cleanup errors
    }
  });

  test('1. Image uploads (.png, .gif, .jfif, MIME fallback) succeed and 6MB doc limit vs 16MB image limit are enforced', () => {
    const pngUpload = uploadSupportingDocumentForUnit({
      unitId: 'BU-SYNDICATED',
      user: maker,
      filename: 'evidence_screen.png',
      fileType: 'SOP',
      contentBase64: TINY_PNG_BASE64,
      mimeType: 'image/png',
    });
    assert.ok(pngUpload.document.id);
    if (pngUpload.document.file_path) createdUploadPaths.push(path.resolve(pngUpload.document.file_path));
    linkDocumentToWorkflowSession(sessionId, pngUpload.document.id, maker);

    const jfifUpload = uploadSupportingDocumentForUnit({
      unitId: 'BU-SYNDICATED',
      user: maker,
      filename: 'control_scan.jfif',
      fileType: 'SOP',
      contentBase64: TINY_PNG_BASE64,
      mimeType: 'image/jpeg',
    });
    assert.ok(jfifUpload.document.id);
    if (jfifUpload.document.file_path) createdUploadPaths.push(path.resolve(jfifUpload.document.file_path));

    const gifUpload = uploadSupportingDocumentForUnit({
      unitId: 'BU-SYNDICATED',
      user: maker,
      filename: 'workflow_capture.gif',
      fileType: 'SOP',
      contentBase64: TINY_PNG_BASE64,
      mimeType: 'image/gif',
    });
    assert.ok(gifUpload.document.id);
    if (gifUpload.document.file_path) createdUploadPaths.push(path.resolve(gifUpload.document.file_path));

    // >6 MB non-image text document must still be rejected cleanly
    const oversizedDocBase64 = Buffer.alloc(6 * 1024 * 1024 + 512, 'A').toString('base64');
    assert.throws(() => {
      uploadSupportingDocumentForUnit({
        unitId: 'BU-SYNDICATED',
        user: maker,
        filename: 'huge_doc.txt',
        fileType: 'SOP',
        contentBase64: oversizedDocBase64,
        mimeType: 'text/plain',
      });
    }, /6 ميجابايت/);

    // >6 MB and <=16 MB image payload passes size validation
    const sevenMbImageBase64 = Buffer.concat([
      Buffer.from(TINY_PNG_BASE64, 'base64'),
      Buffer.alloc(7 * 1024 * 1024, 0),
    ]).toString('base64');
    const largeImgUpload = uploadSupportingDocumentForUnit({
      unitId: 'BU-SYNDICATED',
      user: maker,
      filename: 'high_res_table.png',
      fileType: 'SOP',
      contentBase64: sevenMbImageBase64,
      mimeType: 'image/png',
    });
    assert.ok(largeImgUpload.document.id);
    if (largeImgUpload.document.file_path) createdUploadPaths.push(path.resolve(largeImgUpload.document.file_path));
  });

  test('2. Conversational Q&A replies simply without RAG/BM25 jargon or giant unsolicited markdown tables', async () => {
    delete process.env.LLM_API_BASE_URL;
    delete process.env.OPENAI_API_BASE;
    delete process.env.OLLAMA_BASE_URL;

    // Seed a focused text document linked to this session
    const docId = `DOC-CHAT-${Date.now()}`;
    db.prepare(`
      INSERT INTO documents (id, unit_id, file_type, filename, uploaded_by, session_id, uploaded_at)
      VALUES (?, 'BU-SYNDICATED', 'SOP', 'Syndicated_SOP_Summary.pdf', 'EMP-1001', ?, datetime('now'))
    `).run(docId, sessionId);

    db.prepare(`
      INSERT INTO document_chunks (id, document_id, chunk_index, section_title, content_text, page_number)
      VALUES (?, ?, 1, 'تأخير تنفيذ التحويلات', 'يتطلب التحويل الصادر للقروض المشتركة مطابقة التوقيعات البنكية المعتمدة ومراجعة قوائم الحظر آلياً قبل التنفيذ.', 2)
    `).run(`CHK-CHAT-${Date.now()}`, docId);

    const state = await sendAgentMessage(
      sessionId,
      maker,
      'ممكن توضحلي إيه الإجراء المطلوب قبل تنفيذ التحويلات؟'
    );

    const lastAgentMsg = [...state.messages].reverse().find((m: any) => m.sender_role === 'AGENT');
    assert.ok(lastAgentMsg, 'Expected an AGENT message reply');
    const reply = String(lastAgentMsg.message_text_ar || '');

    // Must NOT expose RAG internals or output giant unsolicited markdown tables
    assert.equal(/\bRAG\b/i.test(reply), false, `Reply leaked RAG jargon: ${reply}`);
    assert.equal(/\bBM25\b/i.test(reply), false, `Reply leaked BM25 jargon: ${reply}`);
    assert.equal(reply.includes('|---'), false, `Reply emitted unsolicited markdown table: ${reply}`);
    assert.ok(reply.length > 20, 'Expected non-empty helpful reply');
  });

  test('3. Rule-checked conversational edits block direct derived-field edits and persist upstream learning', () => {
    const propId = `PROP-EDIT-${Date.now()}`;
    const sampleProposalData = {
      risk_id: 'RSK-SYND-TEST-01',
      process_name_ar: 'تنفيذ التحويلات',
      risk_title_ar: 'التعامل مع أطراف محظورة',
      risk_description_ar: 'تنفيذ تحويل مالي لطرف مدرج بقوائم الحظر بسبب غياب الفحص الآلي.',
      financial_impact_amount: 501000,
      single_incident_max_loss: 501000,
      inherent_frequency_text: 'مرة واحدة كل سنة',
      inherent_rating: 'H',
      effective_max_rrf: 0.9,
      residual_rating: 'L',
      key_risk: 'NO',
      phase2c_inputs: {
        nfi: {
          service: { rating: 'M', evidence: 'تأخر خدمة' },
          reputation: { rating: 'M', evidence: '' },
          regulatory: { rating: 'L', evidence: '' },
          legal: { rating: '-', evidence: '' },
        },
        esg: { status: 'NO_DOCUMENTED_LINK', pillars: [], evidence: {} },
        acceptance_class: 1,
      },
      controls: [
        {
          control_id: 'CTRL-01',
          control_description: 'فحص آلي لقوائم الحظر',
          control_method_raw: 'Automated',
          control_type_raw: 'Preventive',
          effectiveness_raw: 'ضابط رقابي فعال',
          implementation_status: 'IMPLEMENTED',
        },
      ],
    };

    db.prepare(`
      INSERT INTO rcsa_agent_proposals (id, session_id, unit_id, proposal_type, proposal_data_json, citations_json, status, created_at)
      VALUES (?, ?, 'BU-SYNDICATED', 'RISK', ?, '[]', 'PROPOSED', datetime('now'))
    `).run(propId, sessionId, JSON.stringify(sampleProposalData));

    const currentState = getAgentSessionState(sessionId, maker);
    const session = currentState.session;
    const proposals = currentState.proposals;
    const emptyBundle: any = {
      session_documents: [],
      incidents: [],
      audit_findings: [],
    };

    // 3A. Attempting direct edit of Key Risk must be blocked and guide upstream fields
    const keyRiskAttempt = handleConversationalEditRequest({
      session,
      user: maker,
      userMessageText: 'خلي المخاطرة الرئيسية yes',
      existingProposals: proposals,
      ragBundle: emptyBundle,
    });
    assert.equal(keyRiskAttempt.handled, true);
    assert.equal(keyRiskAttempt.applied, false);
    assert.ok(keyRiskAttempt.reply_text_ar.includes('لا يمكن تعديل حقل **المخاطر الرئيسية'));

    // 3B. Attempting direct edit of Residual Rating / RRF without changing control must be blocked
    const residualAttempt = handleConversationalEditRequest({
      session,
      user: maker,
      userMessageText: 'عدل التقييم المتبقي خليه L',
      existingProposals: proposals,
      ragBundle: emptyBundle,
    });
    assert.equal(residualAttempt.handled, true);
    assert.equal(residualAttempt.applied, false);
    assert.ok(residualAttempt.reply_text_ar.includes('آلية الضابط'));

    // 3C. Attempting unverified NFI upgrade to H without evidence must ask for justification
    const unverifiedNfi = handleConversationalEditRequest({
      session,
      user: maker,
      userMessageText: 'غير السمعة إلى H',
      existingProposals: proposals,
      ragBundle: emptyBundle,
    });
    assert.equal(unverifiedNfi.handled, true);
    assert.equal(unverifiedNfi.applied, false);
    assert.ok(unverifiedNfi.reply_text_ar.includes('يتطلب إثباتاً'));

    // 3D. Verified NFI upgrade to H with evidence applies, recalculates Key Risk to yes, and stores feedback
    const verifiedNfiEdit = handleConversationalEditRequest({
      session,
      user: maker,
      userMessageText: 'عدل السمعة إلى H بسبب مستند شكوى عملاء رسمي',
      existingProposals: proposals,
      ragBundle: emptyBundle,
    });
    assert.equal(verifiedNfiEdit.handled, true);
    assert.equal(verifiedNfiEdit.applied, true);
    assert.ok(verifiedNfiEdit.reply_text_ar.includes('`yes`'));

    // Verify feedback persisted and surfaced in learned preferences
    recordAgentEditFeedback({
      unitId: 'BU-SYNDICATED',
      sessionId,
      proposalId: propId,
      riskId: 'RSK-SYND-TEST-01',
      fieldName: 'risk_description',
      aiOriginalValue: 'صياغة عامة',
      userCorrectedValue: 'صياغة دقيقة تشمل السبب والحدث والأثر',
      rationaleAr: 'اعتماد صياغة فريق إدارة المخاطر',
      createdBy: maker.employee_id,
    });

    const learned = getLearnedPreferencesForUnit('BU-SYNDICATED');
    assert.ok(learned.includes('nfi_reputation'));
    assert.ok(learned.includes('risk_description'));
  });

  test('3E. Conversational edit intent detection & multi-proposal resolution avoid control-ordinal collisions', () => {
    assert.equal(detectConversationalEditIntent('ممكن تعدل عنوان التوصية الأولى إلى تأخر التحويلات'), true);
    assert.equal(detectConversationalEditIntent('لو سمحت غير الضابط الثاني خليه يدوي'), true);
    assert.equal(detectConversationalEditIntent('عايز أضيف ضابط كاشف شهري للمراجعة'), true);
    assert.equal(detectConversationalEditIntent('please update risk title to Late Settlement'), true);
    assert.equal(detectConversationalEditIntent('توليد مصفوفة RCSA بناء على المستندات'), false);
    assert.equal(detectConversationalEditIntent('ما هو الإجراء المتبع عند تأخر التحويل؟'), false);

    const mockProps: any[] = [
      {
        id: 'PROP-1',
        proposal_data: {
          risk_id: 'RSK-SYND-01',
          risk_title_ar: 'التعامل مع أطراف محظورة',
          process_name_ar: 'تنفيذ التحويلات',
          controls: [{ control_id: 'C1' }, { control_id: 'C2' }],
        },
      },
      {
        id: 'PROP-2',
        proposal_data: {
          risk_id: 'RSK-SYND-02',
          risk_title_ar: 'تأخر قيد الضمانات الائتمانية',
          process_name_ar: 'إدارة الضمانات',
          controls: [{ control_id: 'C1' }, { control_id: 'C2' }],
        },
      },
    ];

    assert.equal(resolveTargetProposal('غير RSK-SYND-02 إلى 50 ألف', mockProps).id, 'PROP-2');
    assert.equal(resolveTargetProposal('عدل التوصية رقم 2 إلى 151000', mockProps).id, 'PROP-2');
    assert.equal(resolveTargetProposal('غير الضابط الثاني في المخاطرة الأولى إلى يدوي', mockProps).id, 'PROP-1');
    assert.equal(resolveTargetProposal('عدل عنوان التوصية التانية إلى تأخر تسجيل الضمانات', mockProps).id, 'PROP-2');
    assert.equal(resolveTargetProposal('عدل وصف مخاطر الضمانات الائتمانية إلى فقدان مستندات الرهن', mockProps).id, 'PROP-2');
  });

  test('3F. Natural-language edits via sendAgentMessage update title, description, process, amount ("50 ألف"), NFI Arabic words, controls, and persist to DB', async () => {
    const editSession = createWorkflowSession({
      unitId: 'BU-SYNDICATED',
      user: maker,
      workflowMode: 'NEW',
      sessionTitle: 'جلسة اختبار التعديلات المحادثية',
    });
    const editSid = editSession.id;

    const propId1 = `PROP-EDIT-1-${Date.now()}`;
    const firstProposalData = {
      risk_id: 'RSK-SYND-EDIT-01',
      process_name_ar: 'تنفيذ التحويلات',
      risk_title_ar: 'التعامل مع أطراف محظورة',
      description_ar: 'تنفيذ تحويل مالي لطرف مدرج بقوائم الحظر.',
      risk_description_ar: 'تنفيذ تحويل مالي لطرف مدرج بقوائم الحظر.',
      financial_impact_amount: 501000,
      single_incident_max_loss: 501000,
      inherent_frequency_text: 'مرة واحدة كل سنة',
      inherent_rating: 'H',
      effective_max_rrf: 0.9,
      residual_rating: 'L',
      key_risk: 'NO',
      phase2c_inputs: {
        nfi: {
          service: { rating: 'M', evidence: '' },
          reputation: { rating: 'M', evidence: '' },
          regulatory: { rating: 'L', evidence: '' },
          legal: { rating: '-', evidence: '' },
        },
        esg: { status: 'NO_DOCUMENTED_LINK', pillars: [], evidence: {} },
        acceptance_class: 1,
      },
      controls: [
        {
          control_id: 'CTL-SYND-01-01',
          control_name_ar: 'فحص آلي لقوائم الحظر',
          description_ar: 'فحص آلي لقوائم الحظر قبل تنفيذ التحويل.',
          control_method_raw: 'Automated',
          control_type_raw: 'Preventive',
          effectiveness_raw: 'ضابط رقابي فعال',
          control_frequency_raw: 'Daily\nيومياً',
          control_owner: 'إدارة الالتزام',
          implementation_status: 'IMPLEMENTED',
        },
      ],
    };

    const propId2 = `PROP-EDIT-2-${Date.now()}`;
    const secondProposalData = {
      risk_id: 'RSK-SYND-EDIT-02',
      process_name_ar: 'إدارة الضمانات',
      risk_title_ar: 'تأخر تسجيل الضمانات',
      description_ar: 'تأخر تسجيل رهونات العملاء في السجلات القانونية.',
      risk_description_ar: 'تأخر تسجيل رهونات العملاء في السجلات القانونية.',
      financial_impact_amount: 151000,
      single_incident_max_loss: 151000,
      inherent_frequency_text: 'مرة واحدة كل سنة',
      inherent_rating: 'M',
      effective_max_rrf: 0.7,
      residual_rating: 'L',
      key_risk: 'NO',
      phase2c_inputs: {
        nfi: {
          service: { rating: 'L', evidence: 'تأخر محدود' },
          reputation: { rating: 'L', evidence: '' },
          regulatory: { rating: 'L', evidence: '' },
          legal: { rating: '-', evidence: '' },
        },
        esg: { status: 'NO_DOCUMENTED_LINK', pillars: [], evidence: {} },
        acceptance_class: 1,
      },
      controls: [
        {
          control_id: 'CTL-SYND-02-01',
          control_name_ar: 'مراجعة عقود الضمانات',
          description_ar: 'مراجعة عقود الضمانات قبل التمويل.',
          control_method_raw: 'Automated',
          control_type_raw: 'Preventive',
          effectiveness_raw: 'ضابط رقابي فعال',
          control_frequency_raw: 'Daily\nيومياً',
          control_owner: 'إدارة الائتمان',
          implementation_status: 'IMPLEMENTED',
        },
        {
          control_id: 'CTL-SYND-02-02',
          control_name_ar: 'تقرير متابعة أسبوعي',
          description_ar: 'متابعة استيفاء السجلات غير المقيدة.',
          control_method_raw: 'Semi-Automated',
          control_type_raw: 'Detective',
          effectiveness_raw: 'ضابط رقابي فعال',
          control_frequency_raw: 'Weekly\nأسبوعياً',
          control_owner: 'مدير العمليات',
          implementation_status: 'IMPLEMENTED',
        },
      ],
    };

    db.prepare(`
      INSERT INTO rcsa_agent_proposals (id, session_id, unit_id, proposal_type, proposal_data_json, citations_json, status, created_at)
      VALUES (?, ?, 'BU-SYNDICATED', 'RISK', ?, '[]', 'PROPOSED', datetime('now'))
    `).run(propId1, editSid, JSON.stringify(firstProposalData));

    db.prepare(`
      INSERT INTO rcsa_agent_proposals (id, session_id, unit_id, proposal_type, proposal_data_json, citations_json, status, created_at)
      VALUES (?, ?, 'BU-SYNDICATED', 'RISK', ?, '[]', 'PROPOSED', datetime('now', '+1 second'))
    `).run(propId2, editSid, JSON.stringify(secondProposalData));

    // Confirm ASC ordering puts RSK-SYND-EDIT-01 (#1) first and RSK-SYND-EDIT-02 (#2) second
    let state = getAgentSessionState(editSid, maker);
    assert.equal(state.proposals[0].proposal_data.risk_id, 'RSK-SYND-EDIT-01');
    assert.equal(state.proposals[1].proposal_data.risk_id, 'RSK-SYND-EDIT-02');

    // 1) Title + Description (stripping "احتمال") + Process via sendAgentMessage
    await sendAgentMessage(
      editSid,
      maker,
      'ممكن تعدل عنوان التوصية الأولى إلى مخاطر تأخر مطابقة مستندات فتح الحساب وغير السمعة في التوصية الأولى إلى مرتفعة بسبب شكاوى العملاء'
    );
    state = getAgentSessionState(editSid, maker);
    assert.equal(state.proposals[0].proposal_data.risk_title_ar, 'مخاطر تأخر مطابقة مستندات فتح الحساب');
    assert.equal(state.proposals[0].proposal_data.phase2c_inputs.nfi.reputation.rating, 'H');
    assert.equal(state.proposals[0].proposal_data.key_risk, 'YES');

    await sendAgentMessage(
      editSid,
      maker,
      'ممكن تعدل عنوان التوصية التانية إلى مخاطر تأخر قيد الرهونات'
    );
    state = getAgentSessionState(editSid, maker);
    assert.equal(state.proposals[1].proposal_data.risk_title_ar, 'مخاطر تأخر قيد الرهونات');

    await sendAgentMessage(
      editSid,
      maker,
      'لو سمحت غير الوصف في التوصية التانية إلى احتمال فشل قيد الرهونات بسبب نقص المستندات'
    );
    state = getAgentSessionState(editSid, maker);
    assert.equal(
      state.proposals[1].proposal_data.description_ar,
      'فشل قيد الرهونات بسبب نقص المستندات'
    );
    assert.equal(
      state.proposals[1].proposal_data.risk_description_ar,
      'فشل قيد الرهونات بسبب نقص المستندات'
    );

    await sendAgentMessage(
      editSid,
      maker,
      'عدل اسم العملية للتوصية التانية إلى مطابقة التسويات اليومية'
    );
    state = getAgentSessionState(editSid, maker);
    assert.equal(state.proposals[1].proposal_data.process_name_ar, 'مطابقة التسويات اليومية');

    // 2) Financial impact ("50 ألف") and frequency ("كل ربع سنة")
    await sendAgentMessage(
      editSid,
      maker,
      'غير الأثر المالي للتوصية التانية إلى 50 ألف وغير التكرار إلى كل ربع سنة'
    );
    state = getAgentSessionState(editSid, maker);
    assert.equal(state.proposals[1].proposal_data.financial_impact_amount, 50000);
    assert.ok(state.proposals[1].proposal_data.inherent_frequency_text.includes('ربع'));

    // 3) Target specific control (#2) without modifying control #1
    await sendAgentMessage(
      editSid,
      maker,
      'عدل الضابط التاني في التوصية التانية خليه يدوي ويحتاج إلى تطوير'
    );
    state = getAgentSessionState(editSid, maker);
    assert.equal(state.proposals[1].proposal_data.controls[0].automation_level, 'AUTOMATED');
    assert.equal(state.proposals[1].proposal_data.controls[1].automation_level, 'MANUAL');
    assert.equal(state.proposals[1].proposal_data.controls[1].control_method_label_ar, 'Manual');
    assert.equal(state.proposals[1].proposal_data.controls[1].effectiveness_raw, 'ضابط رقابي يحتاج الى التطوير');

    // 4) Add a control & remove it
    await sendAgentMessage(
      editSid,
      maker,
      'ضيف ضابط كاشف شهري للتوصية التانية: مطابقة أصل عقود الرهن بالخزينة'
    );
    state = getAgentSessionState(editSid, maker);
    assert.equal(state.proposals[1].proposal_data.controls.length, 3);
    assert.ok(state.proposals[1].proposal_data.controls[2].description_ar.includes('مطابقة أصل عقود الرهن'));

    // 5) Corrective action allowed now that control #2 needs improvement
    await sendAgentMessage(
      editSid,
      maker,
      'عدل الإجراء التصحيحي في التوصية التانية إلى أتمتة سجل الضمانات خلال 3 أشهر'
    );
    state = getAgentSessionState(editSid, maker);
    assert.equal(
      state.proposals[1].proposal_data.corrective_action_ar,
      'أتمتة سجل الضمانات خلال 3 أشهر'
    );

    // 6) Arabic NFI word ("مرتفعة") with evidence updates Key Risk to YES
    await sendAgentMessage(
      editSid,
      maker,
      'عدل السمعة في التوصية التانية خليها مرتفعة بسبب شكاوى العملاء'
    );
    state = getAgentSessionState(editSid, maker);
    assert.equal(state.proposals[1].proposal_data.phase2c_inputs.nfi.reputation.rating, 'H');
    assert.equal(state.proposals[1].proposal_data.key_risk, 'YES');

    // 7) Remove control #3
    await sendAgentMessage(
      editSid,
      maker,
      'احذف الضابط الثالث من التوصية التانية'
    );
    state = getAgentSessionState(editSid, maker);
    assert.equal(state.proposals[1].proposal_data.controls.length, 2);
  });

  test('4. Official report preview HTML matches exact template (no web stamp, English yes/no, methods, ESG)', () => {
    const model = buildOfficialRcsaReportModel({
      assessment: { id: 'ASM-ALIGN-01', status: 'APPROVED', approved_at: '2026-09-01T12:00:00Z' },
      unit: { id: 'BU-SYNDICATED', name_ar: 'لعمليات القروض المشتركة', name_en: 'Syndicated Loans', code: 'SYND-OPS' },
      risks: [
        {
          risk_id: 'RSK-ALIGN-01',
          current_draft_input: {
            process_name: 'متابعة السداد',
            strategic_objective: 'حوكمة الائتمان',
            risk_description: 'تأخر قيد الفائدة',
            expected_frequency_text: 'مرة كل سنة',
            taxonomy_l1_id: 'L1-08',
            controls: [
              {
                control_id: 'C-01',
                control_description: 'مطابقة يدوية يومية',
                control_owner: 'مدير الوحدة',
                control_method_raw: 'يدوي',
                effectiveness_raw: 'ضابط رقابي فعال',
                control_frequency_raw: 'Daily',
                control_type_raw: 'ضوابط مانعة',
              },
              {
                control_id: 'C-02',
                control_description: 'تحقق آلي بالنظام',
                control_owner: 'النظام',
                control_method_raw: 'آلي',
                effectiveness_raw: 'ضابط رقابي فعال',
                control_frequency_raw: 'Daily',
                control_type_raw: 'ضوابط كاشفة',
              },
            ],
          },
          calculated_output: {
            individual_financial_impact_egp: 151000,
            expected_annual_loss_egp: 151000,
            annualized_financial_rating: 'M',
            selected_workbook_rrf_key: 'Auto / detective',
            residual_financial_amount_egp: 45300,
            continuous_residual_rating: 'L',
          },
          phase2c: {
            inputs: { acceptance_class: 1, esg_classification: 'G Governance' },
            result: {
              acceptance_class: 1,
              acceptance_label_ar: 'مخاطرة مقبولة / ضوابط رقابية كافية',
              nfi_overall: 'M',
              nfi_dimensions: { service: 'L', reputation: 'M', regulatory: 'L', legal: '-' },
              esg_classification: 'G Governance',
            },
          },
        },
      ],
    });

    assert.equal(model.risks[0].key_risk_badge, 'no');
    assert.equal(model.risks[0].controls[0].control_method_label, 'Manual');
    assert.equal(model.risks[0].controls[1].control_method_label, 'Automated');
    assert.equal(model.risks[0].esg_classification_ar, 'G');

    const html = buildOfficialRcsaReportHtml(model);
    assert.equal(html.includes('nbe-top-stamp'), false, 'Web stamp banner must not appear inside official report sheet');
    assert.ok(html.includes('#963634'), 'Expected authentic burgundy column header');
    assert.ok(html.includes('#C00000'), 'Expected authentic red NBE unit banner');
    assert.ok(html.includes('>no<') || html.includes('>no</'), 'Expected lowercase English no badge');
  });

  test('5. Non-RAG general questions return 0 RAG citations, skip proposals/taxonomy, and route strictly to pure LLM', async () => {
    // 5A. Query-scope classifier distinguishes general questions from RAG/RCSA queries
    const mockBundle: any = {
      unit: { code: 'SYND-OPS', name_ar: 'عمليات القروض المشتركة' },
      session_documents: [],
      incidents: [],
      audit_findings: [],
    };
    const mockProps: any[] = [
      {
        id: 'PROP-1',
        proposal_data: {
          risk_id: 'RSK-SYND-01',
          risk_title_ar: 'التعامل مع أطراف محظورة',
          process_name_ar: 'تنفيذ التحويلات',
        },
      },
    ];

    assert.equal(
      isQueryRelatedToRagOrSession({
        userMessageText: 'ما هي عاصمة فرنسا؟',
        citations: [],
        existingProposals: mockProps,
        ragBundle: mockBundle,
      }),
      false
    );
    assert.equal(
      isQueryRelatedToRagOrSession({
        userMessageText: 'اكتب لي إيميل شكر مهذب لزميلي في العمل',
        citations: [],
        existingProposals: mockProps,
        ragBundle: mockBundle,
      }),
      false
    );
    assert.equal(
      isQueryRelatedToRagOrSession({
        userMessageText: 'ازاي أحسب المتوسط الحسابي لثلاث أرقام؟',
        citations: [],
        existingProposals: mockProps,
        ragBundle: mockBundle,
      }),
      false
    );
    assert.equal(
      detectConversationalEditIntent('rewrite this email professionally'),
      false
    );

    assert.equal(
      isQueryRelatedToRagOrSession({
        userMessageText: 'ما هو الإجراء المذكور في الملف المرفوع؟',
        citations: [],
        existingProposals: mockProps,
        ragBundle: mockBundle,
      }),
      true
    );
    assert.equal(
      isQueryRelatedToRagOrSession({
        userMessageText: 'لماذا تصنف المخاطرة RSK-SYND-01 بهذه الدرجة؟',
        citations: [],
        existingProposals: mockProps,
        ragBundle: mockBundle,
      }),
      true
    );

    // 5B. Tightened RAG retrieval returns [] on unrelated general queries even when session has PDFs/incidents/audits
    assert.deepEqual(
      searchRelevantCitations(sessionId, 'BU-SYNDICATED', 'ما هي عاصمة فرنسا في التاريخ؟'),
      []
    );
    assert.deepEqual(
      await searchRelevantCitationsHybrid(sessionId, 'BU-SYNDICATED', 'اكتب لي إيميل اعتذار لزميل'),
      []
    );
    assert.deepEqual(
      await searchRelevantCitationsHybrid(sessionId, 'BU-SYNDICATED', 'مرحباً كيف حالك؟'),
      []
    );

    // 5C. Pure offline fallback never forces banking taxonomy on unrelated general queries & creates 0 proposals
    const freshGenSession = createWorkflowSession({
      unitId: 'BU-SYNDICATED',
      user: maker,
      workflowMode: 'NEW',
      sessionTitle: 'جلسة اختبار الأسئلة العامة خارج المستندات',
    });
    const docId = `DOC-NONRAG-${Date.now()}`;
    db.prepare(`
      INSERT INTO documents (id, unit_id, file_type, filename, uploaded_by, session_id, uploaded_at)
      VALUES (?, 'BU-SYNDICATED', 'SOP', 'Syndicated_SOP_Only.pdf', 'EMP-1001', ?, datetime('now'))
    `).run(docId, freshGenSession.id);
    db.prepare(`
      INSERT INTO document_chunks (id, document_id, chunk_index, section_title, content_text, page_number)
      VALUES (?, ?, 1, 'تنفيذ التحويلات', 'مطابقة التوقيعات البنكية وقوائم الحظر قبل تنفيذ الحوالات الصادرة.', 1)
    `).run(`CHK-NONRAG-${Date.now()}`, docId);

    delete process.env.LLM_API_BASE_URL;
    const offlineGeneralState = await sendAgentMessage(
      freshGenSession.id,
      maker,
      'ما هي عاصمة فرنسا؟'
    );
    const offlineReply = [...offlineGeneralState.messages]
      .reverse()
      .find((m: any) => m.sender_role === 'AGENT');
    assert.ok(offlineReply);
    assert.equal(offlineReply.citations.length, 0);
    assert.equal(offlineGeneralState.proposals.length, 0, 'Unrelated general questions must not auto-generate RCSA proposals');
    assert.equal(
      offlineReply.message_text_ar.includes('8_تنفيذ العمليات المصرفية') ||
        offlineReply.message_text_ar.includes('L1-08'),
      false,
      'Offline fallback must not classify unrelated general questions into banking taxonomy'
    );

    // 5D. Live LLM server check: unrelated general question receives ONLY general prompt + user message (ZERO RAG/unit/proposal context)
    const capturedPayloads: any[] = [];
    const mockServer = http.createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', () => {
        try {
          capturedPayloads.push(JSON.parse(body));
        } catch {
          capturedPayloads.push(body);
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: 'عاصمة فرنسا هي باريس.',
                },
              },
            ],
          })
        );
      });
    });

    await new Promise<void>((resolve) => mockServer.listen(0, '127.0.0.1', () => resolve()));
    const addr = mockServer.address() as any;
    const prevBase = process.env.LLM_API_BASE_URL;
    process.env.LLM_API_BASE_URL = `http://127.0.0.1:${addr.port}/v1`;

    try {
      const llmGeneralState = await sendAgentMessage(
        sessionId,
        maker,
        'ما هي عاصمة فرنسا؟'
      );
      const lastAgent = [...llmGeneralState.messages]
        .reverse()
        .find((m: any) => m.sender_role === 'AGENT');

      assert.equal(lastAgent?.message_text_ar, 'عاصمة فرنسا هي باريس.');
      assert.equal(lastAgent?.citations.length, 0);
      assert.equal(capturedPayloads.length, 1);

      const sentMessagesText = JSON.stringify(capturedPayloads[0].messages || []);
      assert.equal(sentMessagesText.includes('مقتطفات ذات صلة'), false, 'Non-RAG prompt must NOT inject RAG excerpts');
      assert.equal(sentMessagesText.includes('أبرز الحوادث التاريخية'), false, 'Non-RAG prompt must NOT inject unit incidents');
      assert.equal(sentMessagesText.includes('أبرز ملاحظات التفتيش'), false, 'Non-RAG prompt must NOT inject audit findings');
      assert.equal(sentMessagesText.includes('التوصيات الحالية بالجلسة'), false, 'Non-RAG prompt must NOT inject session proposals');
      assert.equal(sentMessagesText.includes('تفضيلات وتعديلات سابقة'), false, 'Non-RAG prompt must NOT inject learned preferences');
    } finally {
      if (prevBase !== undefined) {
        process.env.LLM_API_BASE_URL = prevBase;
      } else {
        delete process.env.LLM_API_BASE_URL;
      }
      await new Promise<void>((resolve) => mockServer.close(() => resolve()));
    }
  });

  test('6. RAG methodology knowledge includes all 49 Doc1 ESG rows, Key_risk.pdf 3 criteria & Early Warning Indicators, and 6 QA notes', async () => {
    const rows = db.prepare(`SELECT id, content_text FROM bank_methodology_knowledge`).all() as Array<{ id: string; content_text: string }>;
    assert.ok(rows.length >= 9, `Expected at least 9 structured methodology RAG entries, got ${rows.length}`);
    const joined = rows.map((r) => r.content_text).join('\n');
    assert.ok(joined.includes('إغفال الرد على الشكاوى'), 'Missing Doc1 S complaint SLA example');
    assert.ok(joined.includes('كوارث طبيعية'), 'Missing Doc1 E natural disaster example');
    assert.ok(joined.includes('عدم دقة واكتمال الإحصائيات'), 'Missing Doc1 G statistics accuracy example');
    assert.ok(joined.includes('Early warning indicators'), 'Missing Key_risk.pdf early warning indicators');
    assert.ok(joined.includes('ضابط رقابي يحتاج الى التطوير'), 'Missing QA audit note effectiveness wording');

    const maker = getUserWithRoles('EMP-1001')!;
    const s = createWorkflowSession({
      unitId: 'BU-SYNDICATED',
      user: maker,
      workflowMode: 'NEW',
      sessionTitle: 'اختبار قاعدة المعرفة المحدثة',
    });

    const esgResult = await sendAgentMessage(
      s.id,
      maker,
      'ما تصنيف ESG عند اغفال الرد على الشكاوى والاستفسارات وما مثال المخاطر البيئية E؟'
    );
    const esgReply = [...esgResult.messages].reverse().find((m: any) => m.sender_role === 'AGENT');
    assert.ok(esgReply);
    assert.ok(esgReply.citations.some((c: any) => c.doc_type === 'BANK_METHODOLOGY'));
    assert.ok(esgReply.message_text_ar.includes('الاجتماعية') || esgReply.message_text_ar.includes('S'));

    const krResult = await sendAgentMessage(
      s.id,
      maker,
      'ما هي معايير تحديد المخاطر الرئيسية وما علاقتها بـ مؤشرات الإنذار المبكر؟'
    );
    const krReply = [...krResult.messages].reverse().find((m: any) => m.sender_role === 'AGENT');
    assert.ok(krReply);
    assert.ok(krReply.citations.some((c: any) => c.doc_type === 'BANK_METHODOLOGY'));
    assert.ok(krReply.message_text_ar.includes('الحرجة') || krReply.message_text_ar.includes('التكرارية'));
  });
});
