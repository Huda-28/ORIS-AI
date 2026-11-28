import { db, runInTransaction } from './db.js';
import { User } from '../types/index.js';
import { isUserAuthorizedForBU } from './auth.js';
import { logAuditEvent } from './audit.js';
import { getWorkflowSession, updateWorkflowSession } from './workflow-session-service.js';
import {
  assembleRagContextBundle,
  searchRelevantCitations,
  searchRelevantCitationsHybrid,
  matchBestTaxonomyAndEsg,
  extractMonetaryAmountsFromText,
  normalizeTextForRag,
  CitationReference,
  RagContextBundle,
} from './rag-service.js';
import {
  generateLlmCompletion,
  generateAgentAutonomousCompletion,
  generateStructuredRcsaProposalsWithLlm,
  extractConversationalProposalEditWithLlm,
  LlmConversationalProposalEditPlan,
  evaluateAndRefineRcsaProposalQa,
  runLlmSelfCritiquePass,
  getLlmConfigStatus,
  resolveQwenModelProfile,
  stripForbiddenLlmFields,
  QwenModelProfileId,
} from './llm-adapter.js';
import {
  OFFICIAL_FINANCIAL_ANCHORS_EGP,
  OFFICIAL_NBE_STRATEGIC_OBJECTIVES,
  buildNbeAssessmentRationale,
  containsTransfersHallucination,
  isBoilerplateOrCoverChunk,
  isTransfersDomainText,
  extractControlDetailsFromText,
  extractMatchedPatternsFromFullDocument,
  extractRiskDetailsFromText,
  extractSuspectedGapRisksFromDocument,
  normalizeOfficialControlFrequency,
  normalizeOfficialStrategicObjective,
  snapToOfficialReferenceAnchor,
  stripControlMechanismFromDescription,
  stripLocationMarkers,
} from './proposal-extractor.js';
import {
  createGuidedAssessmentDraft,
  invokePythonEngineBridge,
} from './hitl-service.js';

export interface AgentProposalRecord {
  id: string;
  session_id: string;
  unit_id: string;
  proposal_type: 'RISK' | 'CONTROL' | 'CLARIFICATION' | 'CHANGE_RECOMMENDATION';
  proposal_data: any;
  citations: CitationReference[];
  status: 'PROPOSED' | 'ACCEPTED' | 'MODIFIED_ACCEPTED' | 'REJECTED';
  user_decision_notes?: string;
  decided_by?: string;
  decided_at?: string;
  created_at: string;
}

export interface AgentConversationRecord {
  id: string;
  session_id: string;
  unit_id: string;
  sender_role: 'USER' | 'AGENT' | 'SYSTEM';
  message_text_ar: string;
  model_profile?: QwenModelProfileId;
  citations: CitationReference[];
  created_at: string;
}

export interface AgentClarificationRecord {
  id: string;
  session_id: string;
  proposal_id?: string;
  field_name: string;
  question_ar: string;
  options?: string[];
  user_answer_ar?: string;
  answered_by?: string;
  answered_at?: string;
  created_at: string;
}

export function getAgentSessionState(sessionId: string, user: User) {
  const session = getWorkflowSession(sessionId, user);
  const activeProfile: QwenModelProfileId =
    session.selected_model_profile === 'qwen-0.5b' ? 'qwen-0.5b' : 'qwen-4b';

  const messages = db
    .prepare(`
    SELECT * FROM rcsa_agent_conversations 
    WHERE session_id = ? 
    ORDER BY created_at ASC, rowid ASC
  `)
    .all(sessionId) as any[];

  const formattedMessages: AgentConversationRecord[] = messages.map(m => {
    let citations: CitationReference[] = [];
    try {
      citations = JSON.parse(m.citations_json || '[]');
    } catch {
      citations = [];
    }
    return {
      id: m.id,
      session_id: m.session_id,
      unit_id: m.unit_id,
      sender_role: m.sender_role,
      message_text_ar: m.message_text_ar,
      model_profile: m.model_profile === 'qwen-0.5b' ? 'qwen-0.5b' : 'qwen-4b',
      citations,
      created_at: m.created_at,
    };
  });

  const proposals = db
    .prepare(`
    SELECT * FROM rcsa_agent_proposals 
    WHERE session_id = ? 
    ORDER BY created_at ASC, rowid ASC
  `)
    .all(sessionId) as any[];

  const formattedProposals: AgentProposalRecord[] = proposals.map(p => {
    let proposal_data: any = {};
    let citations: CitationReference[] = [];
    try {
      proposal_data = JSON.parse(p.proposal_data_json || '{}');
    } catch {
      proposal_data = {};
    }
    try {
      citations = JSON.parse(p.citations_json || '[]');
    } catch {
      citations = [];
    }
    return {
      id: p.id,
      session_id: p.session_id,
      unit_id: p.unit_id,
      proposal_type: p.proposal_type,
      proposal_data,
      citations,
      status: p.status,
      user_decision_notes: p.user_decision_notes,
      decided_by: p.decided_by,
      decided_at: p.decided_at,
      created_at: p.created_at,
    };
  });

  const clarifications = db
    .prepare(`
    SELECT * FROM rcsa_agent_clarifications 
    WHERE session_id = ? 
    ORDER BY created_at ASC, rowid ASC
  `)
    .all(sessionId) as any[];

  const formattedClarifications: AgentClarificationRecord[] = clarifications.map(c => {
    let options: string[] = [];
    try {
      options = JSON.parse(c.options_json || '[]');
    } catch {
      options = [];
    }
    return {
      id: c.id,
      session_id: c.session_id,
      proposal_id: c.proposal_id,
      field_name: c.field_name,
      question_ar: c.question_ar,
      options,
      user_answer_ar: c.user_answer_ar,
      answered_by: c.answered_by,
      answered_at: c.answered_at,
      created_at: c.created_at,
    };
  });

  const llmStatus = getLlmConfigStatus(activeProfile);
  const ragBundle = assembleRagContextBundle(sessionId, session.unit_id);
  const storedDocsRows = db
    .prepare(`
      SELECT d.id, d.unit_id, d.filename, d.file_type, d.uploaded_at,
             d.extraction_method, d.table_count, d.needs_vision,
             (SELECT count(*) FROM document_chunks dc WHERE dc.document_id = d.id) as chunks_count
      FROM documents d
      WHERE d.unit_id = ?
      ORDER BY d.uploaded_at DESC, d.id ASC
    `)
    .all(session.unit_id) as any[];

  const unitStoredDocuments = storedDocsRows.map((d) => {
    const cleanName = String(d.filename || d.id)
      .split('/')
      .pop()!
      .replace(/^\d{10,}_/, '');
    return {
      id: d.id,
      unit_id: d.unit_id,
      filename: cleanName,
      title_ar: cleanName,
      doc_type: d.file_type,
      file_type: d.file_type,
      uploaded_at: d.uploaded_at,
      extraction_method: d.extraction_method || 'TEXT',
      table_count: Number(d.table_count || 0),
      needs_vision: Boolean(d.needs_vision),
      chunks_count: Number(d.chunks_count || 0),
    };
  });

  return {
    session,
    messages: formattedMessages,
    proposals: formattedProposals,
    clarifications: formattedClarifications,
    llm_status: llmStatus,
    rag_stats: ragBundle.rag_stats,
    unit_stored_documents: unitStoredDocuments,
    unit_has_stored_files: unitStoredDocuments.length > 0,
  };
}

export function setAgentSessionModel(
  sessionId: string,
  user: User,
  modelProfile: QwenModelProfileId | string
) {
  const resolved = resolveQwenModelProfile(modelProfile);
  updateWorkflowSession(sessionId, user, {
    selected_model_profile: resolved.id,
  });
  return getAgentSessionState(sessionId, user);
}

export function recordAgentEditFeedback(params: {
  unitId: string;
  sessionId?: string;
  proposalId?: string;
  riskId?: string;
  fieldName: string;
  aiOriginalValue: unknown;
  userCorrectedValue: unknown;
  rationaleAr?: string;
  evidenceCited?: string;
  createdBy: string;
}): void {
  try {
    const id = `FB-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    db.prepare(`
      INSERT INTO agent_edit_feedback (
        id, unit_id, session_id, proposal_id, risk_id, field_name,
        ai_original_value, user_corrected_value, rationale_ar, evidence_cited, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      params.unitId,
      params.sessionId || null,
      params.proposalId || null,
      params.riskId || null,
      params.fieldName,
      params.aiOriginalValue !== undefined && params.aiOriginalValue !== null ? String(params.aiOriginalValue) : null,
      String(params.userCorrectedValue ?? ''),
      params.rationaleAr || null,
      params.evidenceCited || null,
      params.createdBy
    );
  } catch {
    // Non-blocking feedback logging
  }
}

export function getLearnedPreferencesForUnit(unitId: string, limit = 12): string {
  try {
    const rows = db.prepare(`
      SELECT field_name, ai_original_value, user_corrected_value, rationale_ar
      FROM agent_edit_feedback
      WHERE unit_id = ?
      ORDER BY created_at DESC, rowid DESC
      LIMIT ?
    `).all(unitId, limit) as Array<{
      field_name: string;
      ai_original_value: string | null;
      user_corrected_value: string;
      rationale_ar: string | null;
    }>;
    if (!rows.length) return '';
    return rows
      .map(
        (r) =>
          `- حقل (${r.field_name}): تم تصحيح "${r.ai_original_value || '-'}" إلى "${r.user_corrected_value}"${
            r.rationale_ar ? ` (${r.rationale_ar})` : ''
          }`
      )
      .join('\n');
  } catch {
    return '';
  }
}

/**
 * Enrich a candidate risk proposal with authoritative Python RCSA calculations
 * (Inherent Risk, MAX Eligible Control RRF, Continuous Residual Risk).
 */
function enrichProposalWithPythonCalculation(unitId: string, rawPropData: any): any {
  const { sanitized: propData, strippedFields } = stripForbiddenLlmFields(rawPropData);
  try {
    const controlsInput = (propData.controls || []).map((c: any, idx: number) => {
      const rawTypeStr = String(c.control_type_raw || c.design_classification || '').toLowerCase();
      let mappedType = 'ضوابط مانعة Preventive';
      if (
        c.design_classification === 'CORRECTIVE' ||
        rawTypeStr.includes('corrective') ||
        rawTypeStr.includes('تصحيح')
      ) {
        mappedType = 'ضوابط تصحيحية Corrective';
      } else if (
        c.design_classification === 'DETECTIVE' ||
        rawTypeStr.includes('detective') ||
        rawTypeStr.includes('كاشف')
      ) {
        mappedType = 'ضوابط كاشفة Detective';
      }

      const rawMethodStr = String(c.control_method_raw || c.automation_level || '').toLowerCase();
      // IMPORTANT: Check SEMI_AUTOMATED BEFORE AUTOMATED because 'نصف آلي' / 'شبه آلي' includes 'آلي'!
      let mappedMethod = 'Manual';
      if (
        c.automation_level === 'SEMI_AUTOMATED' ||
        rawMethodStr.includes('semi') ||
        rawMethodStr.includes('نصف') ||
        rawMethodStr.includes('شبه')
      ) {
        mappedMethod = 'Semi-Automated';
      } else if (
        c.automation_level === 'MANUAL' ||
        rawMethodStr.includes('manual') ||
        rawMethodStr.includes('يدوي')
      ) {
        mappedMethod = 'Manual';
      } else if (
        c.automation_level === 'AUTOMATED' ||
        rawMethodStr.includes('auto') ||
        rawMethodStr.includes('آلي') ||
        rawMethodStr.includes('الي')
      ) {
        mappedMethod = 'Automated';
      }

      const normEff = String(c.effectiveness_raw || '').trim();
      const normalizedEff =
        normEff && (normEff.includes('يحتاج') || normEff.includes('تطوير')) && !normEff.includes('غير فعال')
          ? 'ضابط رقابي يحتاج الى التطوير'
          : normEff || 'ضابط رقابي فعال';

      return {
        control_id: c.control_id || `CTL-${propData.risk_id || '01'}-0${idx + 1}`,
        linked_risk_id: propData.risk_id,
        control_description: stripControlMechanismFromDescription(
          c.description_ar || c.control_description || 'ضابط رقابي تشغيلي'
        ),
        control_owner: c.control_owner || c.control_owner_ar || 'السلطة الإشرافية',
        control_type_raw: mappedType,
        control_method_raw: mappedMethod,
        control_frequency_raw: normalizeOfficialControlFrequency(c.control_frequency_raw || 'Daily\nيومياً'),
        effectiveness_raw: normalizedEff,
        implementation_status: c.implementation_status || 'IMPLEMENTED',
        eligible_for_scope_override: c.scope_relevance === 'EXCLUDED' ? false : null,
      };
    });

    const impactAmt = propData.financial_impact_amount ?? OFFICIAL_FINANCIAL_ANCHORS_EGP.M;
    const freqText = propData.inherent_frequency_text || 'مرة واحدة كل سنة';

    const draftInput = {
      risk_id: propData.risk_id,
      unit_id: unitId,
      process_name: propData.process_name_ar || 'العمليات المصرفية للوحدة',
      risk_description: propData.description_ar || propData.risk_title_ar || '',
      individual_financial_impact: impactAmt,
      financial_value_origin: 'EXPLICIT_HUMAN_ESTIMATE',
      financial_evidence_justification: propData.financial_impact_justification || '',
      expected_frequency_text: freqText,
      frequency_origin: 'AUTHORIZED_USER_ESTIMATE',
      frequency_justification: propData.frequency_justification || '',
      taxonomy_l1_id: propData.taxonomy_l1_id,
      taxonomy_l1_ar: propData.taxonomy_l1_ar,
      taxonomy_l2_id: propData.taxonomy_l2_id,
      taxonomy_l2_ar: propData.taxonomy_l2_ar,
      taxonomy_l3_id: propData.taxonomy_l3_id,
      taxonomy_l3_ar: propData.taxonomy_l3_ar,
      controls: controlsInput,
    };

    const pyRes = invokePythonEngineBridge({
      action: 'recalculate_single_risk',
      unit_id: unitId,
      risk_id: propData.risk_id,
      current_draft_input: draftInput,
      preserve_custom_rationale: true,
    });

    const calc = pyRes?.calculated_output || {};
    const computedInhRating = calc.annualized_financial_rating || null;
    const computedResRating = calc.continuous_residual_rating || null;

    const rankOrder: Record<string, number> = { '-': 0, L: 1, M: 2, H: 3, VH: 4, C: 5 };
    const compLabelMap: Record<string, string> = {
      '-': '- (لا يوجد)',
      L: 'L (منخفض)',
      M: 'M (متوسط)',
      H: 'H (كبير)',
      VH: 'VH (كبير جداً)',
      C: 'C (كارثي)',
    };

    // Derive authoritative Key Risk status per Key_risk_a6504ea8.pdf (3 criteria):
    // 1. Critical Zone (المنطقة الحرجة) on 5x5 matrix
    // 2. Most repetitive (recurring incidents / is_repetitive) OR High Financial Impact (H/VH/C)
    // 3. Key Control failure / High Severity (residual H/VH/C or High NFI H/VH/C)
    const p2cNfi = propData.phase2c_inputs?.nfi || {};
    const nfiValues = [
      p2cNfi.service?.rating || '-',
      p2cNfi.reputation?.rating || '-',
      p2cNfi.regulatory?.rating || '-',
      p2cNfi.legal?.rating || '-',
    ];
    const isCriticalZone = calc.inherent_red_zone_matrix_5x5 === 'RED_ESCALATION_ZONE';
    const hasHighInherentFinancial = computedInhRating === 'H' || computedInhRating === 'VH' || computedInhRating === 'C';
    const isRepetitiveRisk = Boolean(propData.is_repetitive || propData.has_documented_incident);
    const hasHighResidual = computedResRating === 'H' || computedResRating === 'VH' || computedResRating === 'C';
    const hasHighNfi = nfiValues.some((v) => v === 'H' || v === 'VH' || v === 'C');
    const hasKeyControlHighSeverity = Boolean(propData.has_key_control_high_severity) || hasHighResidual;
    const isKeyRisk =
      isCriticalZone ||
      hasHighInherentFinancial ||
      isRepetitiveRisk ||
      hasKeyControlHighSeverity ||
      hasHighNfi;
    const computedNfiOverall = nfiValues.reduce(
      (best: string, cur: string) => ((rankOrder[cur] || 0) > (rankOrder[best] || 0) ? cur : best),
      '-'
    );
    const keyRiskRuleAr =
      'تُصنّف المخاطرة كمخاطرة رئيسية (yes) وفق معايير البنك الثلاثة: (1) وقوعها في المنطقة الحرجة بمصفوفة المخاطر 5×5، أو (2) كونها من المخاطر الأكثر تكرارية أو ذات التأثير المالي الكبير (H/VH/C)، أو (3) أن يؤدي فشل/عدم تطبيق ضوابطها الرئيسية (Key Controls) إلى خسائر مالية كبيرة (High Severity) أو أثر غير مالي H/VH/C.';

    // Ensure Phase 2C acceptance class & corrective action stay strictly consistent with control effectiveness & Risk Matrix
    const hasNeedsImprovement = controlsInput.some((c: any) => {
      const eff = String(c.effectiveness_raw || '');
      return eff.includes('يحتاج') || eff.includes('تطوير') || eff.includes('تجويد') || eff.includes('لا يوجد') || eff.includes('غير فعال');
    });
    const updatedPhase2c = propData.phase2c_inputs ? { ...propData.phase2c_inputs } : undefined;
    let finalCorrectiveAction = propData.corrective_action_ar || '';
    const nfiForRationale = computedNfiOverall === '-' ? 'L' : computedNfiOverall;
    if (updatedPhase2c) {
      if (!hasNeedsImprovement && (computedResRating === 'L' || computedResRating === 'M') && !hasHighNfi) {
        updatedPhase2c.acceptance_class = 1;
        updatedPhase2c.corrective_action = '';
        finalCorrectiveAction = '';
      } else if (updatedPhase2c.acceptance_class === 3 && computedResRating === 'L' && !hasHighNfi) {
        updatedPhase2c.acceptance_class = 2;
      } else if (updatedPhase2c.acceptance_class === 1) {
        updatedPhase2c.corrective_action = '';
        finalCorrectiveAction = '';
      }
      const rebuiltRationale = buildNbeAssessmentRationale({
        acceptanceClass: (updatedPhase2c.acceptance_class || 1) as 1 | 2 | 3 | 4,
        frequencyAr: calc.normalized_frequency_label_ar || freqText,
        individualImpactEgp: Number(calc.individual_financial_impact_egp ?? impactAmt),
        residualRating: computedResRating || 'L',
        nfiOverall: nfiForRationale,
        hasDocumentedIncident: Boolean(propData.has_documented_incident),
        incidentLossEgp: propData.documented_incident_loss_egp,
      });
      updatedPhase2c.acceptance_rationale = rebuiltRationale;
      propData.acceptance_rationale_ar = rebuiltRationale;
    }

    const resolvedDescription =
      propData.description_ar || propData.risk_description_ar || '';

    return {
      ...propData,
      description_ar: resolvedDescription,
      risk_description_ar: resolvedDescription,
      strategic_objective_ar: normalizeOfficialStrategicObjective(propData.strategic_objective_ar),
      inherent_frequency_text: calc.normalized_frequency_label_ar || freqText,
      expected_annual_loss: calc.expected_annual_loss_egp ?? propData.expected_annual_loss,
      expected_loss_egp: impactAmt,
      inherent_rating: computedInhRating,
      inherent_label_ar: calc.annualized_financial_label_ar || null,
      inherent_red_zone_matrix_5x5: calc.inherent_red_zone_matrix_5x5 || null,
      effective_max_rrf: calc.effective_max_rrf ?? null,
      selected_workbook_rrf_key: calc.selected_workbook_rrf_key ?? null,
      selected_max_rrf_control_id: calc.selected_max_rrf_control_id || controlsInput[0]?.control_id,
      residual_loss_amount: calc.residual_financial_amount_egp ?? null,
      residual_rating: computedResRating,
      nfi_overall: computedNfiOverall,
      nfi_composite_score: compLabelMap[computedNfiOverall] || propData.nfi_composite_score,
      key_risk: isKeyRisk ? 'YES' : 'NO',
      key_risk_basis: {
        critical_zone: isCriticalZone,
        inherent_financial: computedInhRating || 'PENDING',
        is_repetitive: isRepetitiveRisk,
        residual_financial: computedResRating || 'PENDING',
        nfi_high: hasHighNfi,
        high_nfi_dimensions: nfiValues.filter((v) => v === 'H' || v === 'VH' || v === 'C'),
      },
      key_risk_rule_ar: keyRiskRuleAr,
      corrective_action_ar: finalCorrectiveAction,
      phase2c_inputs: updatedPhase2c || propData.phase2c_inputs,
      controls: (propData.controls || []).map((origCtrl: any, idx: number) => {
        const ci = controlsInput[idx];
        const mappedDesign = ci.control_type_raw.includes('تصحيح')
          ? 'CORRECTIVE'
          : ci.control_type_raw.includes('كاشف')
            ? 'DETECTIVE'
            : 'PREVENTIVE';
        const mappedAuto =
          ci.control_method_raw === 'Semi-Automated'
            ? 'SEMI_AUTOMATED'
            : ci.control_method_raw === 'Automated'
              ? 'AUTOMATED'
              : 'MANUAL';
        const mappedMethodLabel =
          mappedAuto === 'AUTOMATED'
            ? 'Automated'
            : mappedAuto === 'SEMI_AUTOMATED'
              ? 'Semi-Automated'
              : 'Manual';
        return {
          ...origCtrl,
          control_id: ci.control_id,
          description_ar: ci.control_description,
          control_frequency_raw: ci.control_frequency_raw,
          control_type_raw: ci.control_type_raw,
          control_type_label_ar: ci.control_type_raw,
          design_classification: mappedDesign,
          control_method_raw: mappedMethodLabel,
          control_method_label_ar: mappedMethodLabel,
          automation_level: mappedAuto,
          effectiveness_raw: ci.effectiveness_raw,
          control_owner: ci.control_owner,
        };
      }),
      python_verified: true,
      calculation_trace: {
        methodology_version: 'v1',
        rule_ids: ['BR-001', 'BR-007', 'BR-008', 'BR-009', 'BR-012'],
        action_plan_improves_residual: false,
        stripped_llm_fields: strippedFields,
      },
    };
  } catch {
    return propData;
  }
}

/**
 * Natural Conversational Expert Synthesizer:
 * Answers clearly and concisely without exposing internal RAG mechanics or heavy Markdown tables.
 */
function synthesizeOpenDomainExpertAnswer(params: {
  userQuestion: string;
  modelProfile: QwenModelProfileId;
  ragBundle: RagContextBundle;
  llmFailureCode?: string;
}): string {
  const { userQuestion, ragBundle, llmFailureCode } = params;
  const normQ = normalizeTextForRag(userQuestion);
  const isEnglish = /[a-zA-Z]{4,}/.test(userQuestion) && !/[\u0600-\u06FF]/.test(userQuestion);
  const unitName = isEnglish
    ? ((ragBundle.unit as any)?.name_en || ragBundle.unit?.name_ar || 'the Business Unit')
    : (ragBundle.unit?.name_ar || 'الوحدة التنظيمية');

  if (normQ.match(/^(مرحبا|اهلا|سلام|صباح|مساء|ازيك|كيف حالك|hi|hello|hey|من انت|عرف نفسك|تقدر تعمل ايه|ما هي قدراتك|مساعده|help)/)) {
    return isEnglish
      ? `Hello! I'm your operational risk assistant for **${unitName}**. You can upload policies, tables, or images and ask me about any specific figure, request edits with rule validation, or ask any general or banking question.`
      : `أهلاً بك! أنا مساعدك الذكي لوحدة **${unitName}**. يمكنك طرح أي سؤال عام، أو سؤالي عن أي نقطة داخل الملفات أو الصور المرفوعة، أو طلب تعديل أي بند في التقييم مباشرة.`;
  }

  if (normQ.match(/مخاطر رئيسي|key\s*risk|كارثي/)) {
    return isEnglish
      ? `Under NBE's 5-tier operational risk scale (` +
          `\`L\` ≤ 150K, \`M\` 150K–500K, \`H\` 500K–1.5M, \`VH\` 1.5M–3M, and \`C\` Critical > 3,000,000 EGP), ` +
          `a risk is flagged as a **Key Risk (\`yes\`)** if it satisfies any of the 3 official criteria:\n` +
          `1. Located in the **Critical Zone** of the 5×5 risk matrix.\n` +
          `2. Among the **most repetitive** risks OR has **high financial impact** (\`H\`, \`VH\`, or \`C\` — above 500,000 EGP).\n` +
          `3. Failure or non-application of its **Key Controls** results in major financial losses (**High Severity** / \`H\`, \`VH\`, or \`C\` residual or non-financial impact).`
      : `وفق منهجية البنك الأهلي المصري المعتمدة لتصنيف شدة الأثر المالي إلى 5 مستويات منفصلة:\n` +
          `- **L (منخفض):** حتى 150,000 ج.م\n` +
          `- **M (متوسط):** من 150,001 إلى 500,000 ج.م\n` +
          `- **H (كبير):** من 500,001 إلى 1,500,000 ج.م\n` +
          `- **VH (كبير جداً):** من 1,500,001 إلى 3,000,000 ج.م\n` +
          `- **C (كارثي):** أكثر من 3,000,000 ج.م\n\n` +
          `وتُصنّف المخاطرة كمخاطرة رئيسية (**yes**) عند تحقق أي من المعايير الثلاثة التالية:\n` +
          `1. وقوعها في **المنطقة الحرجة** بمصفوفة المخاطر 5×5.\n` +
          `2. كونها من المخاطر **الأكثر تكرارية** أو ذات **تأثير مالي كبير** (من 500,001 ج.م فأكثر: \`H\` أو \`VH\` أو \`C\`).\n` +
          `3. إخفاق الضوابط الرئيسية (**Key Controls**) بما يؤدي إلى خسائر مالية كبيرة (**High Severity**) أو أثر غير مالي (\`H\` أو \`VH\` أو \`C\`).`;
  }

  const parts: string[] = [];

  if (normQ.match(/بازل|basel|المركزي|cbe|رقاب|خطوط الدفاع|حوكمة|منهجي/)) {
    parts.push(
      isEnglish
        ? `**Governance & Three Lines of Defense for ${unitName}:**\n- **1st Line (${unitName}):** Owns risks, performs RCSA self-assessments, and operates daily controls.\n- **2nd Line (Operational Risk & Compliance):** Sets methodology, challenges assessments, and monitors KRIs.\n- **3rd Line (Internal Audit):** Provides independent assurance on control design and operating effectiveness.`
        : `**المرجعية الرقابية ونموذج خطوط الدفاع الثلاثة (${unitName}):**\n- **خط الدفاع الأول (${unitName}):** يمتلك المخاطر وينفذ التقييم الذاتي والضوابط اليومية.\n- **خط الدفاع الثاني (إدارة المخاطر التشغيلية):** يراجع التقييمات، يضع المنهجية، ويتابع مؤشرات الإنذار المبكر.\n- **خط الدفاع الثالث (المراجعة الداخلية والتفتيش):** يقدم تأكيداً مستقلاً على كفاءة التصميم والتشغيل الفعلي للضوابط.`
    );
  }

  if (normQ.match(/(?:^|\s)(?:ضابط|ضوابط|وقائي|كاشف|تصحيحي|يدوي|الي|رقابه|رقابة|تصميم|فعاليه)(?=\s|$)/)) {
    parts.push(
      isEnglish
        ? `**Control Design Rules:**\n- **Preventive Automated controls** provide the strongest risk reduction (up to \`90%\` RRF when effective and implemented).\n- **Detective controls** catch errors after occurrence (daily reconciliations/exception reports) with lower reduction factors.\n- Only **IMPLEMENTED** eligible controls reduce residual risk; proposed action plans do not.`
        : `**قواعد تصميم الضوابط الرقابية:**\n- **الضوابط المانعة الآلية** هي الأعلى كفاءة (تمنح معامل خفض يصل إلى \`90%\` متى كانت مطبقة وفعالة).\n- **الضوابط الكاشفة** ترصد الأخطاء بعد وقوعها (مثل التسويات اليومية) بمعامل خفض أقل.\n- الضوابط **المطبقة فعلياً** فقط هي التي تخفض الخطر المتبقي، بينما لا تدخل خطط العمل المقترحة في الخفض.`
    );
  }

  if (normQ.match(/مؤشر|مؤشرات|kri|انذار مبكر|شهي|appetite|tolerance/)) {
    parts.push(
      isEnglish
        ? `**Key Risk Indicators (KRIs):**\nDefine three clear thresholds for **${unitName}**: Green (within appetite), Amber (early warning trigger for root-cause review), and Red (tolerance breach requiring escalation and a corrective action plan).`
        : `**مؤشرات الإنذار المبكر (KRIs):**\nحدد ثلاثة مستويات واضحة لوحدة **${unitName}**: النطاق الأخضر (طبيعي)، والأصفر (إنذار مبكر لمراجعة السبب الجذري)، والأحمر (تجاوز حد التحمل ويستلزم تصعيداً وإجراءً تصحيحياً).`
    );
  }

  if (parts.length > 0) {
    return parts.join('\n\n');
  }

  const hasBankingOrRiskTopic = Boolean(
    normQ.match(/مخاطر|مخاطره|خطر|بنك|مصرف|قرض|قروض|تحويل|عميل|عملاء|شيك|حوال|حساب|ائتمان|تفتيش|احتيال|تزوير|غسل|اموال|التزام|ضمان|عمليات/)
  );

  if (hasBankingOrRiskTopic) {
    const matchedTax = matchBestTaxonomyAndEsg(userQuestion, ragBundle);
    return isEnglish
      ? `For **${unitName}**, this falls under **${matchedTax.taxonomy_l1_ar}** (\`${matchedTax.taxonomy_l1_id}\`). Could you share which specific risk, amount, or policy clause you would like me to clarify or adjust?`
      : `بخصوص سؤالك لوحدة **${unitName}**، يندرج هذا الموضوع تحت تصنيف **${matchedTax.taxonomy_l1_ar}** (\`${matchedTax.taxonomy_l1_id}\` — ${matchedTax.taxonomy_l3_ar}). هل تود توضيح بند محدد من الملفات أو اقتراح ضابط رقابي مناسب له؟`;
  }

  if (llmFailureCode === 'LLM_QUOTA_EXCEEDED') {
    return isEnglish
      ? `The free-tier Gemini API daily quota was exceeded (429 RESOURCE_EXHAUSTED). Upgrading to a paid tier increases your quota—you can select a billing-enabled API key in **Settings > Secrets**, or retry after the quota resets. Meanwhile, you can still ask about your uploaded documents, historical incidents, or edit RCSA proposals immediately.`
      : `تم استنفاد الحد اليومي لخطة Gemini المجانية (429 RESOURCE_EXHAUSTED). يمكنك الترقية إلى خطة مدفوعة لزيادة الحصة باختيار مفتاح API مفعّل عليه الفوترة من لوحة **Settings > Secrets** أو إعادة المحاولة بعد تجدد الحصة، بينما لا يزال بإمكانك الاستفسار عن الملفات المرفوعة وتعديل التوصيات فوراً.`;
  }

  if (llmFailureCode === 'LLM_API_KEY_ERROR') {
    return isEnglish
      ? `The Gemini API key could not be authorized. Please check or select a valid API key in **Settings > Secrets**. Meanwhile, document-grounded Q&A and RCSA proposal edits remain available.`
      : `تعذر التحقق من صلاحية مفتاح Gemini API؛ يرجى مراجعة المفتاح في لوحة **Settings > Secrets**. لا يزال بإمكانك الاستفسار عن الملفات المرفوعة وتعديل التوصيات مباشرة.`;
  }

  if (llmFailureCode === 'LLM_UNAVAILABLE') {
    return isEnglish
      ? `The AI chat service is experiencing temporary high demand right now. Please resend your general question in a few seconds, or ask anything about your uploaded documents and assessment proposals for an immediate answer.`
      : `تشهد خدمة المحادثة الذكية ضغطاً مؤقتاً في الوقت الحالي؛ يرجى إعادة إرسال سؤالك خلال ثوانٍ قليلة للمتابعة، بينما يمكنني إجابتك فوراً في أي وقت عن ملفات الوحدة أو تعديل التوصيات.`;
  }

  return isEnglish
    ? `This question is outside the uploaded documents and risk assessment scope. Answering general-knowledge questions requires an active AI language model connection in the server environment, while I can still answer questions about your uploaded files, incidents, or assessment edits immediately.`
    : `هذا السؤال عام ولا يتعلق بالملفات المرفوعة أو بنود التقييم. للإجابة عن الأسئلة العامة خارج المستندات يلزم اتصال نشط بنموذج اللغة الذكي في إعدادات الخادم، بينما يمكنني حالياً إجابتك فوراً عن أي سؤال يخص ملفات الوحدة أو تعديل التوصيات.`;
}

/**
 * Concise Conversational Grounded Answer:
 * Pulls ONLY the exact relevant snippet(s) matching the user's question without technical RAG chatter or big tables.
 */
function synthesizeQwenGroundedRagAnswer(params: {
  userQuestion: string;
  modelProfile: QwenModelProfileId;
  ragBundle: RagContextBundle;
  citations: CitationReference[];
  workflowMode: 'NEW' | 'UPDATE';
}): string {
  const { userQuestion, modelProfile, ragBundle, citations, workflowMode } = params;
  const normQ = normalizeTextForRag(userQuestion);
  const isFast = modelProfile === 'qwen-0.5b';
  const isEnglish = /[a-zA-Z]{4,}/.test(userQuestion) && !/[\u0600-\u06FF]/.test(userQuestion);

  const isAskingCalculation = Boolean(
    normQ.match(/حساب|معادل|rrf|متبقي|كامنه|كامن|تخفيض|كيفيه احتساب|ازاي بتحسب|درجه المخاطر/)
  );
  const isAskingComparison = Boolean(
    normQ.match(/مقارن|فرق|تغيير|تحديث|سابق|قديم|جديد|تاريخ/)
  );
  const isAskingIncidentsOrAudit = Boolean(
    normQ.match(/حادث|حوادث|تفتيش|ملاحظ|فجو|خسار|خسائر/)
  );
  const isAskingSummaryOrFiles = Boolean(
    normQ.match(/ملف|مستند|داتا|بيانات|ملخص|لخص|محتوي|شوف|اقرا|فهمت|مرفوع/)
  );

  const isOpenDomainQuery =
    citations.length === 0 &&
    !isAskingCalculation &&
    !isAskingComparison &&
    !isAskingIncidentsOrAudit &&
    !isAskingSummaryOrFiles;

  if (isOpenDomainQuery) {
    return synthesizeOpenDomainExpertAnswer({ userQuestion, modelProfile, ragBundle });
  }

  const lines: string[] = [];

  if (citations.length > 0) {
    const topCitations = isFast ? citations.slice(0, 2) : citations.slice(0, 3);
    const includesMethodology = topCitations.some((c) => c.doc_type === 'BANK_METHODOLOGY');
    lines.push(
      isEnglish
        ? `Here is the exact relevant detail from the uploaded documents:`
        : includesMethodology
          ? `إليك الجزء المتعلق بسؤالك مباشرة من المنهجية والمستندات المعتمدة:`
          : `إليك الجزء المتعلق بسؤالك مباشرة من المستندات المرفوعة:`
    );
    for (const c of topCitations) {
      const maxLen = c.doc_type === 'BANK_METHODOLOGY' ? 1200 : isFast ? 320 : 520;
      const trimmed = c.quote_text.trim();
      let cleanQuote = trimmed;
      if (trimmed.length > maxLen) {
        const sub = trimmed.slice(0, maxLen);
        const sp = sub.lastIndexOf(' ');
        cleanQuote = `${(sp > maxLen * 0.55 ? sub.slice(0, sp) : sub).trim()}...`;
      }
      lines.push(`- **${c.title_ar}** (${c.section_title || 'مقطع مرجعي'}): "${cleanQuote}"`);
    }

    const matchedTextCombined = topCitations.map((c) => c.quote_text).join(' ');
    const foundAmounts = extractMonetaryAmountsFromText(matchedTextCombined);
    if (foundAmounts.length > 0) {
      lines.push(
        isEnglish
          ? `\nMentioned amount(s): ${foundAmounts.map((a) => `${a.toLocaleString()} EGP`).join(', ')}`
          : `\nالمبالغ الواردة في هذا الجزء: ${foundAmounts.map((a) => `${a.toLocaleString()} ج.م`).join(' ، ')}`
      );
    }
    return lines.join('\n');
  }

  if (isAskingSummaryOrFiles) {
    if (ragBundle.session_documents.length === 0) {
      return `لا توجد مستندات مرفوعة في هذه الجلسة حالياً. يمكنك رفع ملفات PDF أو Word أو Excel أو صور وسأقرأها وأجيبك عن تفاصيلها فوراً.`;
    }
    lines.push(`المستندات المرفوعة حالياً (${ragBundle.session_documents.length}):`);
    for (const doc of ragBundle.session_documents) {
      const rawPrev = (doc.chunks[0]?.content_text || '').replace(/\s+/g, ' ').trim();
      const prevSub = rawPrev.slice(0, 140);
      const sp = prevSub.lastIndexOf(' ');
      const preview = rawPrev.length > 140 ? (sp > 75 ? prevSub.slice(0, sp) : prevSub).trim() : rawPrev;
      lines.push(`- **${doc.title_ar}**: ${preview ? `"${preview}..."` : 'مستند مسجل'}`);
    }
    return lines.join('\n');
  }

  if (isAskingIncidentsOrAudit) {
    if (ragBundle.incidents.length > 0) {
      const maxInc = ragBundle.incidents.reduce(
        (max: any, inc: any) => ((inc.loss_amount_egp || 0) > (max?.loss_amount_egp || 0) ? inc : max),
        ragBundle.incidents[0]
      );
      lines.push(`أعلى حادث مسجل حالياً بقيمة **${Number(maxInc?.loss_amount_egp || 0).toLocaleString()} ج.م** (${maxInc?.event_type || maxInc?.id}).`);
      for (const inc of ragBundle.incidents.slice(0, 3)) {
        lines.push(`- [${inc.id}] ${inc.description} (${Number(inc.loss_amount_egp || 0).toLocaleString()} ج.م)`);
      }
    }
    if (ragBundle.audit_findings.length > 0) {
      lines.push(`\nأهم ملاحظات التفتيش (${ragBundle.audit_findings.length}):`);
      for (const af of ragBundle.audit_findings.slice(0, 2)) {
        const det = (af.details_ar || '').trim();
        const detSub = det.slice(0, 140);
        const detSp = detSub.lastIndexOf(' ');
        const cleanDet = det.length > 140 ? `${(detSp > 75 ? detSub.slice(0, detSp) : detSub).trim()}...` : det;
        lines.push(`- **${af.title_ar}**: ${cleanDet}`);
      }
    }
    return lines.join('\n') || 'لا توجد حوادث أو ملاحظات تفتيش مسجلة لهذه الوحدة حتى الآن.';
  }

  if (isAskingCalculation) {
    return [
      `تُحسب الدرجات وفق معادلات المنهجية المعتمدة كما يلي:`,
      `- **الخسارة السنوية المتوقعة:** الأثر المالي الفردي × معامل التكرار السنوي.`,
      `- **معامل الخفض الأقصى (MAX RRF):** يُؤخذ أعلى معامل للضوابط **المطبقة فعلياً** والمؤهلة نطاقياً فقط (بدون الضوابط المقترحة).`,
      `- **الأثر المتبقي:** الخسارة السنوية × \`(1 - MAX RRF)\`، وبناءً عليه يُحدد تصنيف المخاطرة الرئيسية.`,
    ].join('\n');
  }

  if ((isAskingComparison || workflowMode === 'UPDATE') && ragBundle.baseline_risks.length > 0) {
    lines.push(`ملخص سريع للتقييم المرجعي السابق (${ragBundle.baseline_risks.length} مخاطر):`);
    for (const br of ragBundle.baseline_risks.slice(0, 3)) {
      lines.push(
        `- **[${br.risk_id}] ${br.process_name}**: الأثر الفردي ${Number(br.individual_financial_impact || 0).toLocaleString()} ج.م · RRF ${Math.round(Number(br.effective_max_rrf || 0) * 100)}% · المتبقي ${br.residual_financial_rating || '-'}`
      );
    }
    return lines.join('\n');
  }

  return synthesizeOpenDomainExpertAnswer({ userQuestion, modelProfile, ragBundle });
}

/**
 * Extract high-precision RCSA Risk & Control proposals from ALL uploaded session documents
 * using Qwen profile depth (`qwen-0.5b` Fast vs `qwen-4b` High Accuracy), official 84-row L1-L3 taxonomy,
 * 34-row ESG catalogue, and authoritative Python recalculation.
 */
export async function buildHighPrecisionRcsaProposals(params: {
  session: any;
  ragBundle: RagContextBundle;
  modelProfile: QwenModelProfileId;
  existingProposals: AgentProposalRecord[];
}): Promise<
  Array<{
    type: 'RISK' | 'CONTROL' | 'CLARIFICATION' | 'CHANGE_RECOMMENDATION';
    data: any;
    citations: CitationReference[];
  }>
> {
  const { session, ragBundle, modelProfile, existingProposals } = params;
  const generatedProposals: Array<{
    type: 'RISK' | 'CONTROL' | 'CLARIFICATION' | 'CHANGE_RECOMMENDATION';
    data: any;
    citations: CitationReference[];
  }> = [];

  const isAccurateMode = modelProfile === 'qwen-4b';
  const maxProposalsToGenerate = isAccurateMode ? 16 : 12;

  // Track already-cited chunk IDs or risk titles so we don't duplicate existing proposals
  const existingChunkIds = new Set<string>();
  const existingTitles = new Set<string>();
  const coveredPatternIds = new Set<string>();
  for (const ep of existingProposals) {
    if (ep.proposal_data?.risk_title_ar) existingTitles.add(ep.proposal_data.risk_title_ar);
    if (ep.proposal_data?.pattern_id) coveredPatternIds.add(ep.proposal_data.pattern_id);
    for (const cit of ep.citations || []) {
      if (cit.chunk_id) existingChunkIds.add(cit.chunk_id);
    }
  }

  let nextRiskSeq = existingProposals.length + 1;
  const maxUnitIncidentLoss = ragBundle.incidents.reduce(
    (max: number, inc: any) => Math.max(max, Number(inc.loss_amount_egp || 0)),
    0
  );

  // Helper to split a multi-row Markdown table or multi-clause SOP chunk into atomic extraction units
  // so a single uploaded SOP file or PDF yields ALL distinct operational risks & controls.
  const splitChunkIntoExtractionUnits = (doc: any, chunk: any): any[] => {
    const rawText = String(chunk.content_text || '').trim();
    if (!rawText) return [];
    const baseUnit = { ...chunk, parent_chunk_id: chunk.parent_chunk_id || chunk.id };

    // 1. Multi-row Markdown table chunk: split each data row with header + separator repeated
    const rawLines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const isTable =
      chunk.chunk_kind === 'TABLE' ||
      (rawLines.length >= 3 && rawLines[0].startsWith('|') && /^\|(?:\s*:?-{2,}:?\s*\|)+$/.test(rawLines[1]));
    if (isTable && rawLines.length >= 4) {
      const headerLine = rawLines[0];
      const sepLine = /^\|(?:\s*:?-{2,}:?\s*\|)+$/.test(rawLines[1]) ? rawLines[1] : null;
      const dataRows = (sepLine ? rawLines.slice(2) : rawLines.slice(1)).filter(
        (r) =>
          r.startsWith('|') &&
          !/^\|(?:\s*:?-{2,}:?\s*\|)+$/.test(r) &&
          r.replace(/\|/g, ' ').replace(/\s+/g, ' ').trim().length >= 30
      );
      if (dataRows.length >= 2) {
        return dataRows.slice(0, 16).map((row, idx) => ({
          ...chunk,
          id: `${chunk.id}::row-${idx + 1}`,
          parent_chunk_id: chunk.id,
          chunk_kind: 'TABLE',
          content_text: sepLine ? `${headerLine}\n${sepLine}\n${row}` : `${headerLine}\n${row}`,
        }));
      }
    }

    // 2. Inline Arabic SOP procedure heading splitter (handles multi-procedure PDF pages like "الإجراء الثالث: ... الإجراء الرابع: ...")
    const procSplitRegex =
      /(?=(?:الإجراء|البند|العملية|المرحلة|الخطوة)\s+(?:الأول|الاول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر|الحادي\s+عشر|الثاني\s+عشر|\d+)\s*:|(?:أولاً|اولاً|ثانياً|ثالثاً|رابعاً|خامساً|سادساً|سابعاً|ثامناً)\s*:)/g;
    const procSegments = rawText
      .split(procSplitRegex)
      .map((s) => s.trim())
      .filter((s) => s.length >= 45);
    if (procSegments.length >= 2) {
      return procSegments.slice(0, 14).map((seg, idx) => ({
        ...chunk,
        id: `${chunk.id}::proc-${idx + 1}`,
        parent_chunk_id: chunk.id,
        section_title: seg.split(/[:\n]/)[0]?.slice(0, 75).trim() || chunk.section_title,
        content_text: seg,
      }));
    }

    // 3. Multi-clause SOP prose chunk: split distinct numbered/bulleted/colon-headed lines or clauses
    if (rawLines.length >= 2 && rawText.length >= 95) {
      const hasListOrColonMarkers =
        rawLines.filter(
          (l) =>
            /^(?:\d+(?:\.\d+)*[\.\)\-]|[•\-\*▪])\s+/.test(l) ||
            /^[^:\n]{4,85}:\s*\S{6,}/.test(l)
        ).length >= 2;
      const docHasFewChunks = (doc.chunks || []).length <= 4;

      if (hasListOrColonMarkers || (docHasFewChunks && rawLines.length >= 2)) {
        const units: any[] = [];
        let pendingHeading = '';
        for (const line of rawLines) {
          const isShortHeading = line.length < 34 && !line.includes(':') && !/^(?:\d+[\.\)\-]|[•\-\*▪])\s+/.test(line);
          if (isShortHeading) {
            pendingHeading = line.replace(/^[#*\-\s]+/, '').trim();
            continue;
          }
          if (line.length >= 35) {
            const idx = units.length + 1;
            units.push({
              ...chunk,
              id: `${chunk.id}::cl-${idx}`,
              parent_chunk_id: chunk.id,
              section_title: pendingHeading || chunk.section_title,
              content_text: line,
            });
            pendingHeading = '';
          }
          if (units.length >= 14) break;
        }
        if (units.length >= 2) {
          return units;
        }
      }
    }

    return [baseUnit];
  };

  // Collect informative operational chunks (filtering out cover titles / prefaces whenever operational clauses exist)
  const unindexedDocChunks: Array<{ doc: any; chunk: any; score: number }> = [];
  const allDocTextParts: string[] = [];
  for (const doc of ragBundle.session_documents) {
    allDocTextParts.push(doc.title_ar || '');
    for (const ch of doc.chunks) {
      if (ch.content_text) allDocTextParts.push(ch.content_text);
    }

    const candidatePool = doc.chunks.filter(
      ch => ch.content_text && ch.content_text.trim().length >= 8 && !existingChunkIds.has(ch.id)
    );
    const nonCoverPool = candidatePool.filter(
      ch => !isBoilerplateOrCoverChunk(ch.content_text, doc.chunks.length)
    );
    const substantivePool = nonCoverPool.filter(ch => ch.content_text.trim().length >= 85);
    const activePool =
      substantivePool.length >= 3
        ? substantivePool
        : nonCoverPool.length > 0
          ? nonCoverPool
          : candidatePool;
    const expandedPool = activePool.flatMap((ch) => splitChunkIntoExtractionUnits(doc, ch));

    const scored = expandedPool.map((ch, idx) => {
      const txt = normalizeTextForRag(ch.content_text);
      const len = ch.content_text.trim().length;
      let s = 0;
      if ((ch.chunk_kind === 'TABLE' || ch.content_text.includes('| --- |')) && len >= 120) s += 4;
      if (ch.chunk_kind === 'VISION_OCR' || ch.content_text.includes('[Vision Page')) s += 4;
      if (ch.content_text.includes('•') || ch.content_text.includes(':')) s += 4;
      if (txt.match(/الضوابط الرقابيه|فصل بين المهام|الفصل التام|حظر|يمنع|الزام|تصعيد|احتيال|ازدواجيه|سريه|تزوير/)) s += 6;
      if (txt.match(/حظر|عقوبات|غسل|احتيال|تزوير|maker|checker|اعتماد|صلاحيات|ضمان|ائتمان|تامينات|رواتب|استرداد|مطابقه/)) s += 5;
      if (txt.match(/نوسترو|مطابقه|تسويه|مقاصه|تجميد|فك تجميد|قيد مزدوج|السيوله|صادره|وارده|اغفال/)) s += 4;
      if (txt.match(/ضابط|رقاب|فحص|تحقق|تدقيق|مراجعه|تقرير|sla|انذار|شكاو|استقطاع|استحقاق/)) s += 3;
      if (len >= 120) s += 3;
      if (len < 70) s -= 4;
      return { doc, chunk: ch, score: s, order: idx, page: Number(ch.page_number || 1) };
    });

    // Select top chunks with round-robin page diversity so multi-page SOPs cover all procedures
    scored.sort((a, b) => b.score - a.score || a.order - b.order);
    const perDocLimit = isAccurateMode ? 16 : 12;
    const byPage = new Map<number, typeof scored>();
    for (const item of scored) {
      const bucket = byPage.get(item.page) || [];
      bucket.push(item);
      byPage.set(item.page, bucket);
    }
    const pageKeys = Array.from(byPage.keys()).sort((a, b) => a - b);
    const selected: typeof scored = [];
    const seenSelectedIds = new Set<string>();
    while (selected.length < perDocLimit && selected.length < scored.length) {
      let addedInRound = false;
      for (const pk of pageKeys) {
        if (selected.length >= perDocLimit) break;
        const bucket = byPage.get(pk)!;
        const nextItem = bucket.shift();
        if (nextItem && !seenSelectedIds.has(nextItem.chunk.id)) {
          seenSelectedIds.add(nextItem.chunk.id);
          selected.push(nextItem);
          addedInRound = true;
        }
      }
      if (!addedInRound) break;
    }
    for (const item of selected) {
      unindexedDocChunks.push({ doc: item.doc, chunk: item.chunk, score: item.score });
    }
  }

  // Strictly extract ONLY from readable chunks belonging to the selected Business Unit's uploaded files
  const totalUnitReadableChunks = ragBundle.session_documents.reduce(
    (sum, doc) => sum + doc.chunks.filter(c => c.content_text && c.content_text.trim().length >= 8).length,
    0
  );
  if (totalUnitReadableChunks === 0) {
    return [];
  }

  const combinedDocumentText = allDocTextParts.join('\n');
  const docIsTransfersDomain = isTransfersDomainText(
    `${session.unit?.name_ar || ''} ${combinedDocumentText}`
  );

  // Special case: ONLY if the active session unit is specifically POS and has minimal uploaded text
  const isPosUnit =
    session.unit_id === 'BU-POS' ||
    (session.unit.code === 'POS' && !session.unit_id.includes('SWIFT') && !session.unit_id.includes('SETTLE'));

  if (existingProposals.length === 0 && isPosUnit && unindexedDocChunks.length <= 2) {
    const docSettlement =
      ragBundle.session_documents.find(d => d.title_ar.includes('SOP') || d.title_ar.includes('إجراءات')) ||
      ragBundle.session_documents[0];
    const chunk1 = docSettlement?.chunks[0];
    const historicalLoss1 = maxUnitIncidentLoss > 0 ? maxUnitIncidentLoss : OFFICIAL_FINANCIAL_ANCHORS_EGP.M;

    const rawPos1 = enrichProposalWithPythonCalculation(session.unit_id, {
      risk_id: `RSK-${session.unit.code}-01`,
      process_name_ar: 'تسوية وسداد معاملات نقاط البيع (POS Settlement)',
      strategic_objective_ar: OFFICIAL_NBE_STRATEGIC_OBJECTIVES[0],
      risk_title_ar: 'أخطاء وتأخير تسوية المعاملات المالية عبر أجهزة نقاط البيع POS',
      description_ar:
        'عدم مطابقة إجمالي المبالغ المسواة عبر ماكينات POS مع الحسابات الجارية للتجار نتيجة خلل إدخال البيانات أو انقطاع الربط مع شبكة الخصم، مما يؤدي إلى فروق محاسبية وخسائر مالية مباشرة وشكاوى التجار.',
      single_incident_max_loss: historicalLoss1,
      financial_impact_amount: historicalLoss1,
      has_documented_incident: maxUnitIncidentLoss > 0,
      documented_incident_loss_egp: maxUnitIncidentLoss > 0 ? maxUnitIncidentLoss : undefined,
      financial_impact_justification:
        maxUnitIncidentLoss > 0
          ? `مستند إلى سجل الحوادث الميدانية المسجلة بقيمة ${Number(historicalLoss1).toLocaleString()} ج.م`
          : `قيمة مرجعية معيارية وفق منهجية البنك الأهلي المصري (${historicalLoss1.toLocaleString()} ج.م)`,
      inherent_frequency_text: 'مرة واحدة كل نصف سنة',
      frequency_multiplier: 2,
      frequency_justification: 'تقدير تكرار نصف سنوي استناداً لحجم معاملات التسوية اليومية لأجهزة نقاط البيع.',
      expected_annual_loss: historicalLoss1 * 2,
      clarification_status: 'CONFIRMED',
      taxonomy_l1_id: 'L1-08',
      taxonomy_l1_ar: '_8_تنفيذ وتوصيل وإدارة العمليات',
      taxonomy_l2_id: 'L2-08-01',
      taxonomy_l2_ar: 'تخطيط وتنفيذ المعاملات',
      taxonomy_l3_id: 'L3-08-01-02',
      taxonomy_l3_ar: 'أخطاء إدخال البيانات أو صيانتها أو تحميلها',
      taxonomy_rationale_ar:
        'التصنيف المعتمد وفق منهجية البنك (_8_تنفيذ وتوصيل وإدارة العمليات) لتعلق المخاطرة بتسوية المعاملات.',
      nfi_service_level: 2,
      nfi_reputation_level: 2,
      nfi_regulatory_level: 1,
      nfi_legal_level: 1,
      nfi_composite_score: 'M (متوسط)',
      esg_pillar: 'G (حوكمة العمليات المصرفية والرقابة الداخلية)',
      esg_pathway_ar: '[32] حوكمة العمليات والرقابة والتقارير الرقابية (L1-08)',
      acceptance_class: 1,
      corrective_action_ar: '',
      phase2c_inputs: {
        nfi: {
          service: { rating: 'M', evidence: 'تأخر محتمل في إضافة تسويات التجار.' },
          reputation: { rating: 'M', evidence: 'تأثر محدود لرضا التجار عند تأخر التسوية.' },
          regulatory: { rating: 'L', evidence: 'ملاحظات رقابية منخفضة.' },
          legal: { rating: 'L', evidence: 'مغطى بعقود التجار المعتمدة.' },
        },
        esg: {
          status: 'ASSESSED',
          pillars: ['G'],
          catalogue_ids: [32],
          evidence: { G: 'ضوابط حوكمة التسويات اليومية وتقارير المطابقة (مرجع CBE #32).' },
        },
        acceptance_class: 1,
        acceptance_rationale: '',
        corrective_action: '',
      },
      model_generated_by: modelProfile,
      confidence_score_pct: maxUnitIncidentLoss > 0 ? 94 : 88,
      confidence_level: 'CONFIRMED',
      confidence_reason_ar:
        maxUnitIncidentLoss > 0
          ? `مخاطرة مؤكدة (94%): مدعومة بدليل إجراءات نقاط البيع وسجل الحوادث الفعلي (${Number(historicalLoss1).toLocaleString()} ج.م).`
          : 'مخاطرة مؤكدة (88%): موثقة مباشرة في دليل عمليات أجهزة نقاط البيع (POS).',
      controls: [
        {
          control_id: `CTL-${session.unit.code}-01-01`,
          control_name_ar: 'المطابقة اليومية الآلية لتسويات أجهزة نقاط البيع',
          control_type_label_ar: 'ضوابط مانعة Preventive',
          control_method_label_ar: 'Automated',
          description_ar: 'إجراء المطابقة الآلية اليومية بين ملفات تسوية ماكينات POS وحسابات التجار الجارية قبل الترحيل.',
          control_frequency_raw: 'Daily\nيومياً',
          control_owner: 'النظام المصرفي الأساسي',
          design_classification: 'PREVENTIVE',
          automation_level: 'AUTOMATED',
          effectiveness_raw: 'ضابط رقابي فعال',
          implementation_status: 'IMPLEMENTED',
          scope_relevance: 'ELIGIBLE',
        },
        {
          control_id: `CTL-${session.unit.code}-01-02`,
          control_name_ar: 'المراجعة الإشرافية لتقارير فروقات التسوية اليومية',
          control_type_label_ar: 'ضوابط كاشفة Detective',
          control_method_label_ar: 'Semi-Automated',
          description_ar: 'فحص ومراجعة تقرير فروقات التسوية اليومية ومعالجة البنود المعلقة خلال 24 ساعة.',
          control_frequency_raw: 'Daily\nيومياً',
          control_owner: 'السلطة الإشرافية',
          design_classification: 'DETECTIVE',
          automation_level: 'SEMI_AUTOMATED',
          effectiveness_raw: 'ضابط رقابي فعال',
          implementation_status: 'IMPLEMENTED',
          scope_relevance: 'ELIGIBLE',
        },
      ],
    });

    generatedProposals.push({
      type: 'RISK',
      data: rawPos1,
      citations: chunk1
        ? [
            {
              document_id: docSettlement.id,
              chunk_id: chunk1.id,
              title_ar: docSettlement.title_ar,
              file_name: docSettlement.file_name,
              section_title: chunk1.section_title || 'تسوية المعاملات اليومية',
              quote_text: chunk1.content_text.slice(0, 220),
              doc_type: docSettlement.doc_type,
            },
          ]
        : [],
    });

    const docAudit =
      ragBundle.session_documents.find(d => d.doc_type === 'AUDIT_REPORT' || d.title_ar.includes('تفتيش')) ||
      ragBundle.session_documents[1] ||
      ragBundle.session_documents[0];
    const chunk2 = docAudit?.chunks[0] || chunk1;
    const financialLoss2 = OFFICIAL_FINANCIAL_ANCHORS_EGP.L; // 50,000 official Low anchor

    const rawPos2 = enrichProposalWithPythonCalculation(session.unit_id, {
      risk_id: `RSK-${session.unit.code}-02`,
      process_name_ar: 'تشغيل وصيانة أجهزة نقاط البيع (Terminal Operations)',
      strategic_objective_ar: OFFICIAL_NBE_STRATEGIC_OBJECTIVES[3],
      risk_title_ar: 'أعطال الأجهزة والبرمجيات وانقطاع الربط الشبكي لأجهزة نقاط البيع POS',
      description_ar:
        'توقف أو انقطاع الاتصال بأجهزة نقاط البيع لدى التجار بسبب عطل في شبكة الاتصالات أو توقف البرمجيات التشغيلية، مما يؤدي إلى التعطل التشغيلي وشكاوى التجار وتأثر السمعة.',
      single_incident_max_loss: financialLoss2,
      financial_impact_amount: financialLoss2,
      financial_impact_justification: `قيمة مرجعية معيارية وفق منهجية البنك الأهلي المصري (${financialLoss2.toLocaleString()} ج.م)`,
      inherent_frequency_text: 'مرة واحدة كل ربع سنة',
      frequency_multiplier: 4,
      frequency_justification: 'تقدير تكرار ربع سنوي نظراً لتوزع الأجهزة ميدانياً واعتمادها على شبكات الاتصالات.',
      expected_annual_loss: financialLoss2 * 4,
      clarification_status: 'CONFIRMED',
      taxonomy_l1_id: 'L1-07',
      taxonomy_l1_ar: '_7_تعطل العمل وفشل النظام',
      taxonomy_l2_id: 'L2-07-01',
      taxonomy_l2_ar: 'نظم العمل الإلكترونية ووسائل الاتصال',
      taxonomy_l3_id: 'L3-07-01-01',
      taxonomy_l3_ar: 'أعطال الأجهزة أو البرمجيات أو الشبكات',
      taxonomy_rationale_ar:
        'التصنيف المعتمد وفق منهجية البنك (_7_تعطل العمل وفشل النظام) لانقطاع الاتصالات وتعطل الماكينات.',
      nfi_service_level: 3,
      nfi_reputation_level: 2,
      nfi_regulatory_level: 1,
      nfi_legal_level: 1,
      nfi_composite_score: 'H (كبير)',
      esg_pillar: 'E (الاستدامة البيئية والمناخية)',
      esg_pathway_ar: '[18] توقف الأنظمة أثناء التحول لبنية تحتية موفرة للطاقة أو أنظمة جديدة (L1-07)',
      acceptance_class: 1,
      corrective_action_ar: '',
      phase2c_inputs: {
        nfi: {
          service: { rating: 'H', evidence: 'انقطاع خدمة الدفع الإلكتروني لدى التجار عند تعطل الماكينات.' },
          reputation: { rating: 'M', evidence: 'تأثر قصير الأجل لرضا التجار وحاملي البطاقات.' },
          regulatory: { rating: 'L', evidence: 'ملاحظات رقابية منخفضة.' },
          legal: { rating: 'L', evidence: 'مغطى باتفاقيات الصيانة SLA مع الشركات الموردة.' },
        },
        esg: {
          status: 'ASSESSED',
          pillars: ['E'],
          catalogue_ids: [18],
          evidence: { E: 'استمرارية الأنظمة والبنية التحتية الرقمية (مرجع CBE #18).' },
        },
        acceptance_class: 1,
        acceptance_rationale: '',
        corrective_action: '',
      },
      model_generated_by: modelProfile,
      confidence_score_pct: 85,
      confidence_level: 'CONFIRMED',
      confidence_reason_ar: 'مخاطرة مؤكدة (85%): موثقة مباشرة في بنود أعطال وصيانة واختبارات UAT لأجهزة نقاط البيع.',
      controls: [
        {
          control_id: `CTL-${session.unit.code}-02-01`,
          control_name_ar: 'المراقبة اللحظية الموحدة لحالة أجهزة نقاط البيع وتصعيد الأعطال',
          control_type_label_ar: 'ضوابط كاشفة Detective',
          control_method_label_ar: 'Automated',
          description_ar: 'مراقبة حالة اتصال ماكينات POS لحظياً وإصدار تنبيهات تلقائية عند انقطاع الشبكة لتوجيه الدعم الفني فوراً.',
          control_frequency_raw: 'Multiple times a day\nعدة مرات في اليوم',
          control_owner: 'إدارة عمليات نقاط البيع',
          design_classification: 'DETECTIVE',
          automation_level: 'AUTOMATED',
          effectiveness_raw: 'ضابط رقابي فعال',
          implementation_status: 'IMPLEMENTED',
          scope_relevance: 'ELIGIBLE',
        },
        {
          control_id: `CTL-${session.unit.code}-02-02`,
          control_name_ar: 'اختبارات القبول الميداني للتطبيقات وتفعيل جزاءات عقود الصيانة',
          control_type_label_ar: 'ضوابط مانعة Preventive',
          control_method_label_ar: 'Manual',
          description_ar: 'إجراء اختبارات UAT على عينة من التجار قبل تعميم التحديثات وتفعيل بنود الجزاءات عند تجاوز مهل الصيانة.',
          control_frequency_raw: 'Ad-hoc\nوفقاً والحالة',
          control_owner: 'السلطة الإشرافية',
          design_classification: 'PREVENTIVE',
          automation_level: 'MANUAL',
          effectiveness_raw: 'ضابط رقابي فعال',
          implementation_status: 'IMPLEMENTED',
          scope_relevance: 'ELIGIBLE',
        },
      ],
    });

    generatedProposals.push({
      type: 'RISK',
      data: rawPos2,
      citations: chunk2
        ? [
            {
              document_id: docAudit.id,
              chunk_id: chunk2.id,
              title_ar: docAudit.title_ar,
              file_name: docAudit.file_name,
              section_title: chunk2.section_title || 'فحص الجاهزية الفنية لأجهزة POS',
              quote_text: chunk2.content_text.slice(0, 220),
              doc_type: docAudit.doc_type,
            },
          ]
        : [],
    });

    return generatedProposals;
  }

  // Helper to find the best supporting citation chunk in session_documents for a given risk pattern
  const findBestCitationForText = (keywordsText: string) => {
    const normKw = normalizeTextForRag(keywordsText);
    const words = normKw.split(/\s+/).filter(w => w.length >= 4).slice(0, 14);
    let bestDoc: any = ragBundle.session_documents[0];
    let bestChunk: any = bestDoc?.chunks?.[0];
    let bestScore = -1;
    for (const doc of ragBundle.session_documents) {
      for (const ch of doc.chunks) {
        if (!ch.content_text || isBoilerplateOrCoverChunk(ch.content_text, doc.chunks.length)) continue;
        const cNorm = normalizeTextForRag(ch.content_text);
        let sc = 0;
        for (const w of words) {
          if (cNorm.includes(w)) sc += 2;
        }
        if (sc > bestScore) {
          bestScore = sc;
          bestDoc = doc;
          bestChunk = ch;
        }
      }
    }
    if (!bestDoc || !bestChunk) return [];
    return [
      {
        document_id: bestDoc.id,
        chunk_id: bestChunk.id,
        title_ar: bestDoc.title_ar,
        file_name: bestDoc.file_name,
        section_title: bestChunk.section_title || 'مقطع مرجعي',
        quote_text: bestChunk.content_text.trim().slice(0, 240),
        page_number: bestChunk.page_number || 1,
        doc_type: bestDoc.doc_type,
      },
    ];
  };

  // Phase 1: LLM-First Structured Extraction + Self-Critique Pass on Uploaded Chunks
  const learnedPreferencesSummary = getLearnedPreferencesForUnit(session.unit_id);
  const rawLlmItems =
    unindexedDocChunks.length > 0
      ? await generateStructuredRcsaProposalsWithLlm({
          unitNameAr: session.unit?.name_ar || 'الوحدة التنظيمية',
          chunks: unindexedDocChunks.slice(0, maxProposalsToGenerate + 2).map(({ doc, chunk }) => ({
            chunk_id: chunk.id,
            doc_title_ar: doc.title_ar,
            content_text: chunk.content_text.trim(),
          })),
          maxItems: maxProposalsToGenerate,
          modelProfile,
          learnedPreferencesSummary,
        })
      : null;

  const llmExtractedItems =
    Array.isArray(rawLlmItems) && rawLlmItems.length > 0
      ? await runLlmSelfCritiquePass({
          unitNameAr: session.unit?.name_ar || 'الوحدة التنظيمية',
          items: rawLlmItems,
          modelProfile,
        })
      : rawLlmItems;

  const llmItemsByChunkId = new Map<string, any[]>();
  if (Array.isArray(llmExtractedItems)) {
    for (const item of llmExtractedItems) {
      if (item && item.chunk_id) {
        const list = llmItemsByChunkId.get(item.chunk_id) || [];
        list.push(item);
        llmItemsByChunkId.set(item.chunk_id, list);
      }
    }
  }
  const processedExtractionUnitIds = new Set<string>();

  const computeProposalConfidence = (opts: {
    docType: string;
    chunkText: string;
    chunkKind?: string;
    hasDetectedAmount: boolean;
    hasPatternMatch: boolean;
    llmConfidencePct?: number;
    llmConfidenceLevel?: string;
    llmConfidenceReason?: string;
  }): {
    confidence_score_pct: number;
    confidence_level: 'CONFIRMED' | 'SUSPECTED';
    confidence_reason_ar: string;
  } => {
    const nChunk = normalizeTextForRag(opts.chunkText);
    const hasExplicitControlOrRule = Boolean(
      nChunk.match(/ضابط|رقاب|فحص|تحقق|مطابقه|حظر|يمنع|الزام|اعتماد|مراجعه|تقرير|maker|checker|تجميد|تفتيش|حادث/)
    );
    const isTableOrVision =
      opts.chunkKind === 'TABLE' ||
      opts.chunkKind === 'VISION_OCR' ||
      opts.chunkText.includes('| --- |');
    const isCorroboratedDoc =
      opts.docType === 'INCIDENT_LOG' || opts.docType === 'AUDIT_REPORT' || opts.hasDetectedAmount;

    let score = 80;
    if (isCorroboratedDoc) score = 93;
    else if (opts.hasPatternMatch && hasExplicitControlOrRule) score = 90;
    else if (isTableOrVision) score = 88;
    else if (hasExplicitControlOrRule && opts.chunkText.trim().length >= 90) score = 84;
    else if (opts.chunkText.trim().length >= 90) score = 76;
    else score = 67;

    if (typeof opts.llmConfidencePct === 'number' && Number.isFinite(opts.llmConfidencePct)) {
      const llmPct = Math.max(45, Math.min(98, Math.round(opts.llmConfidencePct)));
      if (String(opts.llmConfidenceLevel || '').toUpperCase() === 'SUSPECTED' && !isCorroboratedDoc) {
        score = Math.min(74, Math.max(48, llmPct));
      } else {
        score = Math.round(score * 0.4 + llmPct * 0.6);
      }
    } else if (String(opts.llmConfidenceLevel || '').toUpperCase() === 'SUSPECTED' && !isCorroboratedDoc) {
      score = 68;
    }

    score = Math.max(45, Math.min(98, score));
    const level: 'CONFIRMED' | 'SUSPECTED' = score >= 75 ? 'CONFIRMED' : 'SUSPECTED';
    const defaultReason =
      level === 'CONFIRMED'
        ? isCorroboratedDoc
          ? `مخاطرة مؤكدة (${score}%): موثقة في المستندات المرفوعة ومدعومة بأدلة رقمية/ملاحظات مراجعة.`
          : isTableOrVision
            ? `مخاطرة مؤكدة (${score}%): مستخلصة مباشرة من بنود وجداول دليل الإجراءات المرفوع.`
            : `مخاطرة مؤكدة (${score}%): مذكورة صراحةً ضمن الإجراءات والضوابط في الملف المرفوع.`
        : `مخاطرة مشتبه بها (${score}%): مستنبطة من إشارة تشغيلية غير مكتملة الضوابط وتحتاج تأكيد المراجع.`;

    return {
      confidence_score_pct: score,
      confidence_level: level,
      confidence_reason_ar: stripLocationMarkers(opts.llmConfidenceReason) || defaultReason,
    };
  };

  // Helper to process a single chunk/clause (either LLM-enriched or deterministic semantic extraction)
  const processSingleChunkToProposal = (doc: any, chunk: any, explicitLlmItem?: any) => {
    if (generatedProposals.length >= maxProposalsToGenerate) return;
    const llmItem = explicitLlmItem || (llmItemsByChunkId.get(chunk.id)?.[0] ?? null);

    const chunkText = chunk.content_text.trim();
    const cleanSectionHint = stripLocationMarkers(chunk.section_title || '');
    const chunkAllowsTransfers =
      docIsTransfersDomain || isTransfersDomainText(`${doc.title_ar || ''} ${chunkText}`);

    // Post-LLM Domain Grounding Guard: reject any LLM output that hallucinates Transfers/SWIFT/Nostro
    // when neither the uploaded document/chunk nor the selected Business Unit belongs to Transfers.
    const llmRawJoined = `${llmItem?.process_name_ar || ''} ${llmItem?.risk_title_ar || ''} ${llmItem?.risk_description_ar || ''}`;
    const llmHallucinatedTransfers = Boolean(
      llmItem && !chunkAllowsTransfers && containsTransfersHallucination(llmRawJoined)
    );
    const safeLlmItem = llmHallucinatedTransfers ? null : llmItem;

    const taxEsg = matchBestTaxonomyAndEsg(`${doc.title_ar} ${cleanSectionHint} ${chunkText}`, ragBundle);
    const detectedAmounts = extractMonetaryAmountsFromText(chunkText);

    const semanticControl = extractControlDetailsFromText(
      chunkText,
      cleanSectionHint,
      chunkAllowsTransfers
    );
    const semanticRisk = extractRiskDetailsFromText(
      chunkText,
      session.unit?.name_ar || 'الوحدة التنظيمية',
      semanticControl,
      cleanSectionHint,
      chunkAllowsTransfers
    );

    const estLoss =
      detectedAmounts[0] ||
      (maxUnitIncidentLoss > 0 ? maxUnitIncidentLoss : 0) ||
      (safeLlmItem?.estimated_loss_egp && safeLlmItem.estimated_loss_egp >= 1000
        ? snapToOfficialReferenceAnchor(safeLlmItem.estimated_loss_egp)
        : 0) ||
      semanticRisk.reference_anchor_egp ||
      OFFICIAL_FINANCIAL_ANCHORS_EGP.M;

    const normChunk = normalizeTextForRag(chunkText);
    let freqText = semanticRisk.inherent_frequency_text || 'مرة واحدة كل سنة';
    let freqMult = semanticRisk.frequency_multiplier || 1;
    const llmFreqRaw = normalizeTextForRag(safeLlmItem?.inherent_frequency_ar || '');
    if (llmFreqRaw.includes('شهر') || normChunk.match(/شهريا|كل شهر|monthly/)) {
      freqText = 'مرة واحدة كل شهر';
      freqMult = 12;
    } else if (llmFreqRaw.includes('ربع') || normChunk.match(/ربع سنوي|كل ربع|quarterly/)) {
      freqText = 'مرة واحدة كل ربع سنة';
      freqMult = 4;
    } else if (llmFreqRaw.includes('نصف') || normChunk.match(/نصف سنوي|مرتين في العام|semi/)) {
      freqText = 'مرة واحدة كل نصف سنة';
      freqMult = 2;
    } else if (llmFreqRaw.includes('سنت') || normChunk.match(/كل سنتان|كل سنتين/)) {
      freqText = 'مرة كل سنتان';
      freqMult = 0.5;
    }

    const cleanLlmProcess = stripLocationMarkers(safeLlmItem?.process_name_ar);
    const cleanLlmRiskTitle = stripLocationMarkers(safeLlmItem?.risk_title_ar);
    const cleanLlmRiskDesc = stripLocationMarkers(safeLlmItem?.risk_description_ar);
    const cleanLlmObjective = normalizeOfficialStrategicObjective(
      safeLlmItem?.strategic_objective_ar || semanticRisk.strategic_objective_ar
    );

    const finalProcessName = cleanLlmProcess || semanticRisk.process_name_ar;
    const finalRiskTitle = cleanLlmRiskTitle || semanticRisk.risk_title_ar;
    const finalRiskDesc =
      cleanLlmRiskDesc && !cleanLlmRiskDesc.includes('مخاطرة مستنبطة من تحليل المستند')
        ? cleanLlmRiskDesc.replace(/^احتمال\s+/, '')
        : semanticRisk.description_ar;

    if (existingTitles.has(finalRiskTitle)) return;
    existingTitles.add(finalRiskTitle);
    if (semanticRisk.pattern_id) {
      coveredPatternIds.add(semanticRisk.pattern_id);
    }
    processedExtractionUnitIds.add(chunk.id);
    existingChunkIds.add(chunk.parent_chunk_id || chunk.id);

    const confidenceMeta = computeProposalConfidence({
      docType: doc.doc_type,
      chunkText,
      chunkKind: chunk.chunk_kind,
      hasDetectedAmount: detectedAmounts.length > 0 || maxUnitIncidentLoss > 0,
      hasPatternMatch: Boolean(semanticRisk.pattern_id),
      llmConfidencePct: safeLlmItem?.confidence_score_pct,
      llmConfidenceLevel: safeLlmItem?.confidence_level,
      llmConfidenceReason: safeLlmItem?.confidence_reason_ar,
    });

    const riskId = `RSK-${session.unit.code}-${String(nextRiskSeq).padStart(2, '0')}`;
    const seqStr = String(nextRiskSeq).padStart(2, '0');
    nextRiskSeq++;

    const rawLlmControls =
      Array.isArray(safeLlmItem?.controls) && safeLlmItem.controls.length > 0
        ? safeLlmItem.controls
        : safeLlmItem?.control_description_ar
          ? [
              {
                control_name_ar: safeLlmItem.control_name_ar,
                control_type: safeLlmItem.control_type,
                automation_level: safeLlmItem.automation_level,
                control_frequency_ar: safeLlmItem.control_frequency_ar,
                control_owner_ar: 'السلطة الإشرافية',
                control_description_ar: safeLlmItem.control_description_ar,
              },
            ]
          : null;

    const filteredLlmControls = rawLlmControls
      ? rawLlmControls.filter(
          (lc: any) =>
            chunkAllowsTransfers ||
            !containsTransfersHallucination(`${lc?.control_name_ar || ''} ${lc?.control_description_ar || ''}`)
        )
      : null;

    const llmControlsList =
      filteredLlmControls && filteredLlmControls.length > 0 ? filteredLlmControls : null;

    const builtControls = llmControlsList
      ? llmControlsList.map((lc: any, cIdx: number) => {
          const dType =
            lc.control_type === 'DETECTIVE' || lc.control_type === 'CORRECTIVE' || lc.control_type === 'PREVENTIVE'
              ? lc.control_type
              : semanticControl.design_classification;
          const aLevel =
            lc.automation_level === 'AUTOMATED' || lc.automation_level === 'SEMI_AUTOMATED' || lc.automation_level === 'MANUAL'
              ? lc.automation_level
              : semanticControl.automation_level;
          return {
            control_id: `CTL-${session.unit.code}-${seqStr}-0${cIdx + 1}`,
            control_name_ar: stripLocationMarkers(lc.control_name_ar) || semanticControl.control_name_ar,
            control_type_label_ar:
              dType === 'DETECTIVE'
                ? 'ضوابط كاشفة Detective'
                : dType === 'CORRECTIVE'
                  ? 'ضوابط تصحيحية Corrective'
                  : 'ضوابط مانعة Preventive',
            control_method_label_ar:
              aLevel === 'AUTOMATED' ? 'Automated' : aLevel === 'SEMI_AUTOMATED' ? 'Semi-Automated' : 'Manual',
            description_ar:
              stripControlMechanismFromDescription(lc.control_description_ar) || semanticControl.description_ar,
            control_owner: stripLocationMarkers(lc.control_owner_ar) || 'السلطة الإشرافية',
            control_frequency_raw: normalizeOfficialControlFrequency(
              lc.control_frequency_ar || semanticControl.control_frequency_raw
            ),
            design_classification: dType,
            automation_level: aLevel,
            effectiveness_raw: 'ضابط رقابي فعال',
            implementation_status: 'IMPLEMENTED',
            scope_relevance: 'ELIGIBLE',
            flagged_for_reviewer_reassessment:
              session.workflow_mode === 'UPDATE' || doc.doc_type === 'INCIDENT_LOG' || doc.doc_type === 'AUDIT_REPORT',
          };
        })
      : semanticRisk.controls.map((sc, cIdx) => ({
          control_id: `CTL-${session.unit.code}-${seqStr}-0${cIdx + 1}`,
          control_name_ar: sc.control_name_ar,
          control_type_label_ar: sc.control_type_label_ar,
          control_method_label_ar: sc.control_method_label_ar,
          description_ar: sc.description_ar,
          control_owner: sc.control_owner_ar,
          control_frequency_raw: sc.control_frequency_raw,
          design_classification: sc.design_classification,
          automation_level: sc.automation_level,
          effectiveness_raw: sc.effectiveness_raw,
          implementation_status: 'IMPLEMENTED',
          scope_relevance: 'ELIGIBLE',
          flagged_for_reviewer_reassessment:
            session.workflow_mode === 'UPDATE' || doc.doc_type === 'INCIDENT_LOG' || doc.doc_type === 'AUDIT_REPORT',
        }));

    const matchedBaselineRisk =
      session.workflow_mode === 'UPDATE' && ragBundle.baseline_risks.length > 0
        ? ragBundle.baseline_risks[0]
        : null;

    const resolvedTaxL1Id = semanticRisk.pattern_id ? semanticRisk.taxonomy_l1_id : taxEsg.taxonomy_l1_id;
    const resolvedTaxL1Ar = semanticRisk.pattern_id ? semanticRisk.taxonomy_l1_ar : taxEsg.taxonomy_l1_ar;
    const resolvedTaxL2Id = semanticRisk.pattern_id ? semanticRisk.taxonomy_l2_id : taxEsg.taxonomy_l2_id;
    const resolvedTaxL2Ar = semanticRisk.pattern_id ? semanticRisk.taxonomy_l2_ar : taxEsg.taxonomy_l2_ar;
    const resolvedTaxL3Id = semanticRisk.pattern_id ? semanticRisk.taxonomy_l3_id : taxEsg.taxonomy_l3_id;
    const resolvedTaxL3Ar = semanticRisk.pattern_id ? semanticRisk.taxonomy_l3_ar : taxEsg.taxonomy_l3_ar;
    const taxEsgCatalogueId = (taxEsg as any).esg_catalogue_id || 32;
    const useSemanticEsg =
      semanticRisk.esg.status === 'ASSESSED' &&
      (semanticRisk.pattern_id || resolvedTaxL1Id === semanticRisk.taxonomy_l1_id);
    const resolvedEsgConfig = useSemanticEsg
      ? {
          status: 'ASSESSED',
          pillars: semanticRisk.esg.pillars,
          catalogue_ids: semanticRisk.esg.catalogue_ids,
          evidence: semanticRisk.esg.evidence,
          ...(semanticRisk.esg.taxonomy_mismatch_reason
            ? { taxonomy_mismatch_reason: semanticRisk.esg.taxonomy_mismatch_reason }
            : {}),
        }
      : {
          status: 'ASSESSED',
          pillars: [taxEsg.esg_code || 'G'],
          catalogue_ids: [taxEsgCatalogueId],
          evidence: {
            [taxEsg.esg_code || 'G']: `${taxEsg.esg_pathway_ar} (مرجع CBE #${taxEsgCatalogueId})`,
          },
          ...(taxEsg.esg_mismatch_reason ? { taxonomy_mismatch_reason: taxEsg.esg_mismatch_reason } : {}),
        };

    const rawProposalData = enrichProposalWithPythonCalculation(session.unit_id, {
      risk_id: matchedBaselineRisk?.risk_id || riskId,
      linked_baseline_risk_id: matchedBaselineRisk?.risk_id || undefined,
      reassessment_flag_br:
        session.workflow_mode === 'UPDATE' || doc.doc_type === 'INCIDENT_LOG' || doc.doc_type === 'AUDIT_REPORT'
          ? 'BR-007/BR-008/BR-009'
          : undefined,
      requires_reviewer_reassessment:
        session.workflow_mode === 'UPDATE' || doc.doc_type === 'INCIDENT_LOG' || doc.doc_type === 'AUDIT_REPORT',
      process_name_ar: finalProcessName,
      strategic_objective_ar: cleanLlmObjective,
      risk_library_name_ar: `${resolvedTaxL3Ar || resolvedTaxL2Ar}`,
      risk_title_ar: finalRiskTitle,
      description_ar: finalRiskDesc,
      single_incident_max_loss: estLoss,
      financial_impact_amount: estLoss,
      has_documented_incident: detectedAmounts.length > 0 || maxUnitIncidentLoss > 0,
      documented_incident_loss_egp: detectedAmounts[0] || (maxUnitIncidentLoss > 0 ? maxUnitIncidentLoss : undefined),
      financial_impact_justification:
        detectedAmounts.length > 0
          ? `قيمة مستخرجة مباشرة من نص المستند المرفوع (${doc.title_ar}): ${estLoss.toLocaleString()} ج.م`
          : `قيمة مرجعية معيارية معتمدة وفق منهجية البنك الأهلي المصري (${estLoss.toLocaleString()} ج.م)`,
      inherent_frequency_text: freqText,
      frequency_multiplier: freqMult,
      frequency_justification: semanticRisk.frequency_justification_ar,
      expected_annual_loss: estLoss * freqMult,
      clarification_status: detectedAmounts.length > 0 ? 'CONFIRMED' : 'NEEDS_CONFIRMATION',
      ...taxEsg,
      taxonomy_l1_id: resolvedTaxL1Id,
      taxonomy_l1_ar: resolvedTaxL1Ar,
      taxonomy_l2_id: resolvedTaxL2Id,
      taxonomy_l2_ar: resolvedTaxL2Ar,
      taxonomy_l3_id: resolvedTaxL3Id,
      taxonomy_l3_ar: resolvedTaxL3Ar,
      taxonomy_rationale_ar: `التصنيف المعتمد وفق منهجية البنك (${resolvedTaxL1Ar} ← ${resolvedTaxL2Ar} ← ${resolvedTaxL3Ar}).`,
      esg_pillar: semanticRisk.esg.status === 'ASSESSED' ? semanticRisk.esg.pillar_label_ar : taxEsg.esg_pillar,
      esg_code: semanticRisk.esg.status === 'ASSESSED' ? semanticRisk.esg.pillars[0] : taxEsg.esg_code,
      esg_pathway_ar: semanticRisk.esg.status === 'ASSESSED' ? semanticRisk.esg.pathway_ar : taxEsg.esg_pathway_ar,
      nfi_service_level: semanticRisk.nfi_service === 'C' ? 5 : semanticRisk.nfi_service === 'VH' ? 4 : semanticRisk.nfi_service === 'H' ? 3 : semanticRisk.nfi_service === 'M' ? 2 : semanticRisk.nfi_service === '-' ? 0 : 1,
      nfi_reputation_level: semanticRisk.nfi_reputation === 'C' ? 5 : semanticRisk.nfi_reputation === 'VH' ? 4 : semanticRisk.nfi_reputation === 'H' ? 3 : semanticRisk.nfi_reputation === 'M' ? 2 : semanticRisk.nfi_reputation === '-' ? 0 : 1,
      nfi_regulatory_level: semanticRisk.nfi_regulatory === 'C' ? 5 : semanticRisk.nfi_regulatory === 'VH' ? 4 : semanticRisk.nfi_regulatory === 'H' ? 3 : semanticRisk.nfi_regulatory === 'M' ? 2 : semanticRisk.nfi_regulatory === '-' ? 0 : 1,
      nfi_legal_level: semanticRisk.nfi_legal === 'C' ? 5 : semanticRisk.nfi_legal === 'VH' ? 4 : semanticRisk.nfi_legal === 'H' ? 3 : semanticRisk.nfi_legal === 'M' ? 2 : semanticRisk.nfi_legal === '-' ? 0 : 1,
      nfi_composite_score: (() => {
        const order: Record<string, number> = { '-': 0, L: 1, M: 2, H: 3, VH: 4, C: 5 };
        const labels: Record<string, string> = { '-': '- (لا يوجد)', L: 'L (منخفض)', M: 'M (متوسط)', H: 'H (كبير)', VH: 'VH (كبير جداً)', C: 'C (كارثي)' };
        const best = [semanticRisk.nfi_service, semanticRisk.nfi_reputation, semanticRisk.nfi_regulatory, semanticRisk.nfi_legal].reduce(
          (acc, cur) => ((order[cur] || 0) > (order[acc] || 0) ? cur : acc),
          '-'
        );
        return labels[best] || 'M (متوسط)';
      })(),
      acceptance_rationale_ar: semanticRisk.acceptance_rationale_ar,
      corrective_action_ar: semanticRisk.acceptance_class === 1 ? '' : semanticRisk.corrective_action_ar,
      columns_populated_count: 29,
      phase2c_inputs: {
        nfi: {
          service: { rating: semanticRisk.nfi_service, evidence: semanticRisk.service_impact_evidence_ar },
          reputation: { rating: semanticRisk.nfi_reputation, evidence: semanticRisk.reputation_impact_evidence_ar },
          regulatory: { rating: semanticRisk.nfi_regulatory, evidence: semanticRisk.regulatory_impact_evidence_ar },
          legal: { rating: semanticRisk.nfi_legal, evidence: semanticRisk.legal_impact_evidence_ar },
        },
        esg: resolvedEsgConfig,
        acceptance_class: semanticRisk.acceptance_class,
        acceptance_rationale: semanticRisk.acceptance_rationale_ar,
        corrective_action: semanticRisk.acceptance_class === 1 ? '' : semanticRisk.corrective_action_ar,
      },
      model_generated_by: modelProfile,
      confidence_score_pct: confidenceMeta.confidence_score_pct,
      confidence_level: confidenceMeta.confidence_level,
      confidence_reason_ar: confidenceMeta.confidence_reason_ar,
      controls: builtControls,
    });

    generatedProposals.push({
      type: session.workflow_mode === 'UPDATE' && matchedBaselineRisk ? 'CHANGE_RECOMMENDATION' : 'RISK',
      data: rawProposalData,
      citations: [
        {
          document_id: doc.id,
          chunk_id: chunk.parent_chunk_id || chunk.id,
          title_ar: doc.title_ar,
          file_name: doc.file_name,
          section_title: chunk.section_title || 'مقطع مرجعي',
          quote_text: chunkText.slice(0, 600),
          page_number: chunk.page_number || 1,
          doc_type: doc.doc_type,
        },
      ],
    });
  };

  // Priority 1A: Process any chunks/clauses that the LLM explicitly extracted first (including multiple items per chunk)
  if (llmItemsByChunkId.size > 0) {
    for (const { doc, chunk } of unindexedDocChunks) {
      if (generatedProposals.length >= maxProposalsToGenerate) break;
      const items = llmItemsByChunkId.get(chunk.id) || [];
      for (const item of items) {
        if (generatedProposals.length >= maxProposalsToGenerate) break;
        processSingleChunkToProposal(doc, chunk, item);
      }
    }
  }

  // Priority 1B: Full-Document Core Pattern Coverage — strictly gated to genuine Transfers/SWIFT documents
  if (docIsTransfersDomain && generatedProposals.length < maxProposalsToGenerate && combinedDocumentText.trim().length >= 8) {
    const matchedCoreRisks = extractMatchedPatternsFromFullDocument(
      combinedDocumentText,
      maxProposalsToGenerate,
      docIsTransfersDomain
    );
    const levelNumMap: Record<string, number> = { '-': 0, L: 1, M: 2, H: 3, VH: 4, C: 5 };
    const compLabelMap: Record<string, string> = {
      L: 'L (منخفض)',
      M: 'M (متوسط)',
      H: 'H (كبير)',
      VH: 'VH (كبير جداً)',
      C: 'C (كارثي)',
    };

    for (const coreRisk of matchedCoreRisks) {
      if (generatedProposals.length >= maxProposalsToGenerate) break;
      if (coreRisk.pattern_id && coveredPatternIds.has(coreRisk.pattern_id)) continue;
      if (existingTitles.has(coreRisk.risk_title_ar)) continue;
      existingTitles.add(coreRisk.risk_title_ar);
      if (coreRisk.pattern_id) coveredPatternIds.add(coreRisk.pattern_id);

      const riskId = `RSK-${session.unit.code}-${String(nextRiskSeq).padStart(2, '0')}`;
      const seqStr = String(nextRiskSeq).padStart(2, '0');
      nextRiskSeq++;

      const estLoss = coreRisk.reference_anchor_egp;
      const nfiAll = [coreRisk.nfi_service, coreRisk.nfi_reputation, coreRisk.nfi_regulatory, coreRisk.nfi_legal];
      const nfiMax = nfiAll.reduce((b, cur) => (levelNumMap[cur] > levelNumMap[b] ? cur : b), 'L');
      const citations = findBestCitationForText(`${coreRisk.process_name_ar} ${coreRisk.risk_title_ar} ${coreRisk.description_ar}`);

      const matchedBaselineRisk =
        session.workflow_mode === 'UPDATE' && ragBundle.baseline_risks.length > 0
          ? ragBundle.baseline_risks[0]
          : null;

      const rawProposalData = enrichProposalWithPythonCalculation(session.unit_id, {
        risk_id: matchedBaselineRisk?.risk_id || riskId,
        pattern_id: coreRisk.pattern_id,
        linked_baseline_risk_id: matchedBaselineRisk?.risk_id || undefined,
        reassessment_flag_br:
          session.workflow_mode === 'UPDATE' ? 'BR-007/BR-008/BR-009' : undefined,
        requires_reviewer_reassessment: session.workflow_mode === 'UPDATE',
        process_name_ar: coreRisk.process_name_ar,
        strategic_objective_ar: coreRisk.strategic_objective_ar,
        risk_library_name_ar: coreRisk.taxonomy_l3_ar || coreRisk.taxonomy_l2_ar,
        risk_title_ar: coreRisk.risk_title_ar,
        description_ar: coreRisk.description_ar,
        single_incident_max_loss: estLoss,
        financial_impact_amount: estLoss,
        financial_impact_justification: `قيمة مرجعية معيارية معتمدة وفق منهجية البنك الأهلي المصري (${estLoss.toLocaleString()} ج.م — شريحة EI880:EI884) لعدم توفر خسائر تاريخية مسجلة`,
        inherent_frequency_text: coreRisk.inherent_frequency_text,
        frequency_multiplier: coreRisk.frequency_multiplier,
        frequency_justification: coreRisk.frequency_justification_ar,
        expected_annual_loss: estLoss * coreRisk.frequency_multiplier,
        clarification_status: 'NEEDS_CONFIRMATION',
        taxonomy_l1_id: coreRisk.taxonomy_l1_id,
        taxonomy_l1_ar: coreRisk.taxonomy_l1_ar,
        taxonomy_l2_id: coreRisk.taxonomy_l2_id,
        taxonomy_l2_ar: coreRisk.taxonomy_l2_ar,
        taxonomy_l3_id: coreRisk.taxonomy_l3_id,
        taxonomy_l3_ar: coreRisk.taxonomy_l3_ar,
        taxonomy_rationale_ar: `التصنيف المعتمد وفق منهجية البنك (${coreRisk.taxonomy_l1_ar} ← ${coreRisk.taxonomy_l2_ar} ← ${coreRisk.taxonomy_l3_ar}).`,
        esg_pillar: coreRisk.esg.pillar_label_ar,
        esg_code: coreRisk.esg.pillars[0] || undefined,
        esg_pathway_ar: coreRisk.esg.pathway_ar,
        nfi_service_level: levelNumMap[coreRisk.nfi_service] || 1,
        nfi_reputation_level: levelNumMap[coreRisk.nfi_reputation] || 1,
        nfi_regulatory_level: levelNumMap[coreRisk.nfi_regulatory] || 1,
        nfi_legal_level: levelNumMap[coreRisk.nfi_legal] || 1,
        nfi_composite_score: compLabelMap[nfiMax] || 'M (متوسط)',
        acceptance_rationale_ar: coreRisk.acceptance_rationale_ar,
        corrective_action_ar: coreRisk.corrective_action_ar,
        columns_populated_count: 29,
        phase2c_inputs: {
          nfi: {
            service: { rating: coreRisk.nfi_service, evidence: coreRisk.service_impact_evidence_ar },
            reputation: { rating: coreRisk.nfi_reputation, evidence: coreRisk.reputation_impact_evidence_ar },
            regulatory: { rating: coreRisk.nfi_regulatory, evidence: coreRisk.regulatory_impact_evidence_ar },
            legal: { rating: coreRisk.nfi_legal, evidence: coreRisk.legal_impact_evidence_ar },
          },
          esg:
            coreRisk.esg.status === 'ASSESSED'
              ? {
                  status: 'ASSESSED',
                  pillars: coreRisk.esg.pillars,
                  catalogue_ids: coreRisk.esg.catalogue_ids,
                  evidence: coreRisk.esg.evidence,
                  ...(coreRisk.esg.taxonomy_mismatch_reason
                    ? { taxonomy_mismatch_reason: coreRisk.esg.taxonomy_mismatch_reason }
                    : {}),
                }
              : {
                  status: 'NO_DOCUMENTED_LINK',
                  pillars: [],
                  evidence: {},
                  justification:
                    coreRisk.esg.justification ||
                    'لا توجد صلة موثقة بأبعاد ESG وفق كتالوج البنك المركزي المصري.',
                },
          acceptance_class: coreRisk.acceptance_class,
          acceptance_rationale: coreRisk.acceptance_rationale_ar,
          corrective_action: coreRisk.acceptance_class === 1 ? '' : coreRisk.corrective_action_ar,
        },
        model_generated_by: modelProfile,
        confidence_score_pct: coreRisk.confidence_score_pct ?? 88,
        confidence_level: coreRisk.confidence_level ?? 'CONFIRMED',
        confidence_reason_ar:
          coreRisk.confidence_reason_ar ??
          'مخاطرة مؤكدة ومطابقة مباشرة لإجراءات وضوابط موثقة في المستندات المرفوعة.',
        controls: coreRisk.controls.map((ctrl, cIdx) => ({
          control_id: `CTL-${session.unit.code}-${seqStr}-0${cIdx + 1}`,
          control_name_ar: ctrl.control_name_ar,
          control_type_label_ar: ctrl.control_type_label_ar,
          control_method_label_ar: ctrl.control_method_label_ar,
          description_ar: ctrl.description_ar,
          control_owner: ctrl.control_owner_ar,
          control_frequency_raw: ctrl.control_frequency_raw,
          design_classification: ctrl.design_classification,
          automation_level: ctrl.automation_level,
          effectiveness_raw: ctrl.effectiveness_raw,
          implementation_status: 'IMPLEMENTED',
          scope_relevance: 'ELIGIBLE',
          flagged_for_reviewer_reassessment: session.workflow_mode === 'UPDATE',
        })),
      });

      generatedProposals.push({
        type: session.workflow_mode === 'UPDATE' && matchedBaselineRisk ? 'CHANGE_RECOMMENDATION' : 'RISK',
        data: rawProposalData,
        citations,
      });
    }
  }

  // Priority 2: Universal Semantic Chunk Extraction for any remaining slots strictly from uploaded files
  for (const { doc, chunk } of unindexedDocChunks) {
    if (generatedProposals.length >= maxProposalsToGenerate) break;
    if (processedExtractionUnitIds.has(chunk.id)) continue;
    processSingleChunkToProposal(doc, chunk);
  }

  // Priority 3: Secondary Suspected Operational & Control-Gap Risk Extraction strictly from uploaded documents
  if (generatedProposals.length < maxProposalsToGenerate && combinedDocumentText.trim().length > 60) {
    const suspectedGaps = extractSuspectedGapRisksFromDocument({
      unitNameAr: session.unit?.name_ar || 'الوحدة التنظيمية',
      fullDocumentText: combinedDocumentText,
      existingTitles,
      maxSuspected: Math.min(3, maxProposalsToGenerate - generatedProposals.length),
    });

    const levelNumMap: Record<string, number> = { '-': 0, L: 1, M: 2, H: 3, VH: 4, C: 5 };
    const compLabelMap: Record<string, string> = {
      L: 'L (منخفض)',
      M: 'M (متوسط)',
      H: 'H (كبير)',
      VH: 'VH (كبير جداً)',
      C: 'C (كارثي)',
    };

    for (const gapRisk of suspectedGaps) {
      if (generatedProposals.length >= maxProposalsToGenerate) break;
      if (existingTitles.has(gapRisk.risk_title_ar)) continue;
      existingTitles.add(gapRisk.risk_title_ar);

      const riskId = `RSK-${session.unit.code}-${String(nextRiskSeq).padStart(2, '0')}`;
      const seqStr = String(nextRiskSeq).padStart(2, '0');
      nextRiskSeq++;

      const estLoss = gapRisk.reference_anchor_egp;
      const nfiAll = [gapRisk.nfi_service, gapRisk.nfi_reputation, gapRisk.nfi_regulatory, gapRisk.nfi_legal];
      const nfiMax = nfiAll.reduce((b, cur) => (levelNumMap[cur] > levelNumMap[b] ? cur : b), 'L');
      const citations = findBestCitationForText(`${gapRisk.process_name_ar} ${gapRisk.risk_title_ar} ${gapRisk.description_ar}`);

      const rawGapProposal = enrichProposalWithPythonCalculation(session.unit_id, {
        risk_id: riskId,
        process_name_ar: gapRisk.process_name_ar,
        strategic_objective_ar: gapRisk.strategic_objective_ar,
        risk_library_name_ar: gapRisk.taxonomy_l3_ar || gapRisk.taxonomy_l2_ar,
        risk_title_ar: gapRisk.risk_title_ar,
        description_ar: gapRisk.description_ar,
        single_incident_max_loss: estLoss,
        financial_impact_amount: estLoss,
        financial_impact_justification: `تقدير تحوطي مرجعي وفق منهجية البنك (${estLoss.toLocaleString()} ج.م) لمخاطرة مشتبه بها تستلزم المراجعة.`,
        inherent_frequency_text: gapRisk.inherent_frequency_text,
        frequency_multiplier: gapRisk.frequency_multiplier,
        frequency_justification: gapRisk.frequency_justification_ar,
        expected_annual_loss: estLoss * gapRisk.frequency_multiplier,
        clarification_status: 'NEEDS_CONFIRMATION',
        taxonomy_l1_id: gapRisk.taxonomy_l1_id,
        taxonomy_l1_ar: gapRisk.taxonomy_l1_ar,
        taxonomy_l2_id: gapRisk.taxonomy_l2_id,
        taxonomy_l2_ar: gapRisk.taxonomy_l2_ar,
        taxonomy_l3_id: gapRisk.taxonomy_l3_id,
        taxonomy_l3_ar: gapRisk.taxonomy_l3_ar,
        taxonomy_rationale_ar: `التصنيف المعتمد وفق منهجية البنك (${gapRisk.taxonomy_l1_ar} ← ${gapRisk.taxonomy_l2_ar} ← ${gapRisk.taxonomy_l3_ar}).`,
        esg_pillar: gapRisk.esg.pillar_label_ar,
        esg_code: gapRisk.esg.pillars[0] || undefined,
        esg_pathway_ar: gapRisk.esg.pathway_ar,
        nfi_service_level: levelNumMap[gapRisk.nfi_service] || 1,
        nfi_reputation_level: levelNumMap[gapRisk.nfi_reputation] || 1,
        nfi_regulatory_level: levelNumMap[gapRisk.nfi_regulatory] || 1,
        nfi_legal_level: levelNumMap[gapRisk.nfi_legal] || 1,
        nfi_composite_score: compLabelMap[nfiMax] || 'M (متوسط)',
        acceptance_rationale_ar: gapRisk.acceptance_rationale_ar,
        corrective_action_ar: gapRisk.corrective_action_ar,
        columns_populated_count: 29,
        phase2c_inputs: {
          nfi: {
            service: { rating: gapRisk.nfi_service, evidence: gapRisk.service_impact_evidence_ar },
            reputation: { rating: gapRisk.nfi_reputation, evidence: gapRisk.reputation_impact_evidence_ar },
            regulatory: { rating: gapRisk.nfi_regulatory, evidence: gapRisk.regulatory_impact_evidence_ar },
            legal: { rating: gapRisk.nfi_legal, evidence: gapRisk.legal_impact_evidence_ar },
          },
          esg: {
            status: 'ASSESSED',
            pillars: gapRisk.esg.pillars,
            catalogue_ids: gapRisk.esg.catalogue_ids,
            evidence: gapRisk.esg.evidence,
            ...(gapRisk.esg.taxonomy_mismatch_reason
              ? { taxonomy_mismatch_reason: gapRisk.esg.taxonomy_mismatch_reason }
              : {}),
          },
          acceptance_class: gapRisk.acceptance_class,
          acceptance_rationale: gapRisk.acceptance_rationale_ar,
          corrective_action: gapRisk.corrective_action_ar,
        },
        model_generated_by: modelProfile,
        confidence_score_pct: gapRisk.confidence_score_pct ?? 64,
        confidence_level: 'SUSPECTED',
        confidence_reason_ar: gapRisk.confidence_reason_ar,
        controls: gapRisk.controls.map((ctrl, cIdx) => ({
          control_id: `CTL-${session.unit.code}-${seqStr}-0${cIdx + 1}`,
          control_name_ar: ctrl.control_name_ar,
          control_type_label_ar: ctrl.control_type_label_ar,
          control_method_label_ar: ctrl.control_method_label_ar,
          description_ar: ctrl.description_ar,
          control_owner: ctrl.control_owner_ar,
          control_frequency_raw: ctrl.control_frequency_raw,
          design_classification: ctrl.design_classification,
          automation_level: ctrl.automation_level,
          effectiveness_raw: ctrl.effectiveness_raw,
          implementation_status: 'IMPLEMENTED',
          scope_relevance: 'ELIGIBLE',
          flagged_for_reviewer_reassessment: true,
        })),
      });

      generatedProposals.push({
        type: 'RISK',
        data: rawGapProposal,
        citations,
      });
    }
  }

  // Final Self-Critique QA Evaluator Pass across all generated proposals (NBE 8-Page compliance + Loss Calibration)
  const topIncident = ragBundle.incidents[0];
  return generatedProposals.map((prop) => ({
    ...prop,
    data: evaluateAndRefineRcsaProposalQa(prop.data, {
      historicalMaxLossEgp: maxUnitIncidentLoss,
      incidentSummaryAr: topIncident?.event_type || undefined,
    }),
  }));
}

export interface ConversationalEditResult {
  handled: boolean;
  applied: boolean;
  reply_text_ar: string;
  updated_proposal_id?: string;
}

const OFFICIAL_FINANCIAL_ANCHORS_LIST = [50000, 151000, 501000, 1501000, 3001000];

const GENERIC_EDIT_STOP_WORDS = new Set([
  'عدل', 'عدلي', 'تعدل', 'تعديل', 'نعدل', 'اعدل', 'غير', 'غيري', 'تغير', 'تغيير', 'نغير', 'اغير',
  'بدل', 'اجعل', 'اجعلي', 'تجعل', 'خلي', 'خل', 'تخلي', 'اخلي', 'حدث', 'تحديث', 'ارفع', 'خفض', 'قلل', 'زود',
  'اضف', 'ضيف', 'اضافه', 'احذف', 'حذف', 'شيل', 'امسح', 'الغي', 'صحح', 'صغ', 'اكتب', 'حول',
  'ممكن', 'تقدر', 'عايز', 'عاوز', 'اريد', 'نريد', 'محتاج', 'ابغي', 'سمحت', 'فضلك', 'يرجي', 'برجاء',
  'مخاطره', 'المخاطره', 'توصيه', 'التوصيه', 'التوصيات', 'بند', 'رقم', 'ضابط', 'الضابط', 'ضوابط',
  'عنوان', 'العنوان', 'وصف', 'الوصف', 'عمليه', 'العمليه', 'اثر', 'الاثر', 'مالي', 'المالي', 'تكرار', 'التكرار',
  'سمعه', 'السمعه', 'خدمه', 'الخدمه', 'رقابي', 'قانوني', 'تصحيحي', 'الاجراء', 'اجراء', 'خطه', 'عمل',
  'الي', 'علي', 'في', 'من', 'عن', 'ليكون', 'لتكون', 'ليصبح', 'لتصبح', 'بسبب', 'عشان', 'لانه',
  'change', 'update', 'modify', 'edit', 'set', 'make', 'add', 'remove', 'delete', 'risk', 'proposal', 'control',
]);

export function detectConversationalEditIntent(userMessageText: string): boolean {
  const text = (userMessageText || '').trim();
  const norm = normalizeTextForRag(text);
  if (!norm) return false;

  // Never hijack full RCSA generation requests
  if (
    norm.match(/تحليل المستند|تحليل كافه|توليد توصيات|استخراج|بناء مصفوف|مصفوفه rcsa|المخاطر والضوابط المقترح|اقتراح قائمه المخاطر/)
  ) {
    return false;
  }

  // Exclude pure explanatory questions unless they contain explicit assignment markers
  const hasExplicitAssignment = Boolean(
    text.match(/(?:إلى|الى|لـ|ليكون|لتكون|ليصبح|لتصبح|خليه|خليها|اجعله|اجعلها|\bto\b|\bas\b|:|=)/i)
  );
  if (
    !hasExplicitAssignment &&
    norm.match(/^(?:ما هي|ما هو|ما معني|كيف|ازاي|متي|لماذا|ليه|اشرح|وضح|لخص لي الملف|هل يوجد)/)
  ) {
    return false;
  }

  // Guard: require at least one RCSA/proposal/control/financial domain cue so general text editing
  // (e.g. "rewrite this email", "صحح هذه الجملة الإنجليزية") is answered directly by the LLM.
  const hasRcsaEditTarget = Boolean(
    norm.match(
      /توصي|مخاطر|مخاطره|خطر|ضابط|ضوابط|عنوان|وصف|صياغ|صيغ|عمليه|هدف|اثر|مبلغ|خسار|خساير|تكرار|سمع|خدم|رقابي|قانوني|تصحيحي|اجراء|خطه|متبقي|كامن|رئيسي|اسبوعي|شهري|يومي|ربع|سنوي|يدوي|الي|وقائي|مانع|كاشف|فعال|تطوير|استدام|بند|esg|rrf|nfi|rcsa|risk|control|proposal|impact|frequency|rating|title|description|process|mitigation|rsk-|ctl-|ctrl-/
    ) ||
      /\b(?:VH|H|M|L|C)\b/.test(text) ||
      /\d+\s*(?:الف|ألف|مليون|جنيه|ج\.?م|egp)|\b\d{4,}\b/.test(norm)
  );
  if (!hasRcsaEditTarget) {
    return false;
  }

  // Imperative at start
  if (
    norm.match(
      /^(?:عدل|عدلي|تعديل|غير|غيري|تغيير|اجعل|اجعلي|خلي|خل|حدث|تحديث|حدثي|ارفع|خفض|اخفض|قلل|زود|بدل|اضف|ضيف|اضافه|احذف|حذف|شيل|امسح|الغي|الغاء|صحح|تصحيح|صغ|اعد صياغ|حول|change|update|modify|set|edit|replace|add|remove|delete|rewrite|fix)(?=\s|$)/i
    )
  ) {
    return true;
  }

  // Polite/natural conversational prefix + edit action anywhere in prompt
  if (
    norm.match(
      /(?:عايز|عاوز|عايزك|اريد|نريد|ممكن|تقدر|ينفع|محتاج|محتاجين|ابغي|لو سمحت|من فضلك|يرجي|برجاء|يا ريت|في التوصيات|في التوصيه|في المخاطره|بخصوص)\s+.*?(?:تعدل|تعديل|اعدل|نعدل|عدل|تغير|تغيير|اغير|نغير|غير|تخلي|اخلي|نخلي|خلي|تجعل|اجعل|تحدث|تحديث|حدث|ترفع|ارفع|تخفض|خفض|تقلل|قلل|تزود|زود|تضيف|اضف|ضيف|تحذف|احذف|تشيل|شيل|تلغي|الغي|تصحح|صحح|تصيغ|صغ|تبدل|بدل|تكتب)/
    )
  ) {
    return true;
  }

  // Direct English edit commands anywhere
  if (norm.match(/\b(?:please\s+|can you\s+|could you\s+)?(?:change|update|modify|edit|set|replace|rewrite|add control|remove control|delete control)\b/i)) {
    return true;
  }

  // Direct Arabic field-assignment patterns even without leading verb ("عنوان المخاطرة خليه ...", "في التوصية الثانية غير ...")
  if (
    norm.match(
      /(?:تعدل|تعديل|غير|تغيير|خلي|تخلي|اجعل|اضف|ضيف|احذف|شيل|الغي)\s+(?:ال)?(?:عنوان|وصف|صياغ|عمليه|هدف|اثر|مبلغ|خسار|تكرار|سمع|خدم|رقابي|قانوني|ضابط|ضوابط|مالك|دوري|تصحيحي|اجراء|خطه|توصي|مخاطر|استدام|esg|مخاطره رئيسي|تقييم)/
    )
  ) {
    return true;
  }

  return false;
}

export function resolveTargetProposal(
  userMessageText: string,
  existingProposals: AgentProposalRecord[]
): AgentProposalRecord {
  const text = userMessageText || '';
  const norm = normalizeTextForRag(text);

  // 1. Exact Risk ID match (e.g., RSK-POS-01)
  const rskMatch = text.match(/RSK-[A-Z0-9-]+/i);
  if (rskMatch) {
    const found = existingProposals.find(
      (p) => String(p.proposal_data?.risk_id || '').toUpperCase() === rskMatch[0].toUpperCase()
    );
    if (found) return found;
  }

  // 2. Explicit numeric reference to risk/proposal (must NOT match "الضابط رقم 2")
  const idxMatch = text.match(/(?:مخاطر[ةه]|توصي[ةه]|بند|مقترح|risk|proposal)\s*(?:رقم)?\s*#?(\d+)/i);
  if (idxMatch) {
    const idx = parseInt(idxMatch[1], 10) - 1;
    if (idx >= 0 && idx < existingProposals.length) {
      return existingProposals[idx];
    }
  }

  // 3. Arabic/English ordinal attached to risk/proposal (not control)
  const ordinalSpecs: Array<{ re: RegExp; idx: number }> = [
    { re: /^(?:ال)?(?:اولي|اول|first)$/, idx: 0 },
    { re: /^(?:ال)?(?:ثانيه|ثاني|تانيه|تاني|second)$/, idx: 1 },
    { re: /^(?:ال)?(?:ثالثه|ثالث|تالته|تالت|third)$/, idx: 2 },
    { re: /^(?:ال)?(?:رابعه|رابع|fourth)$/, idx: 3 },
    { re: /^(?:ال)?(?:خامسه|خامس|fifth)$/, idx: 4 },
    { re: /^(?:ال)?(?:سادسه|سادس|sixth)$/, idx: 5 },
    { re: /^(?:ال)?(?:سابعه|سابع|seventh)$/, idx: 6 },
    { re: /^(?:ال)?(?:ثامنه|ثامن|تامنه|تامن|eighth)$/, idx: 7 },
    { re: /^(?:ال)?(?:اخيره|اخير|last)$/, idx: existingProposals.length - 1 },
  ];
  const proposalOrdinalMatch = norm.match(
    /(?:مخاطره|توصيه|بند|مقترح|risk|proposal)\s+((?:ال)?(?:اولي|اول|ثانيه|ثاني|تانيه|تاني|ثالثه|ثالث|تالته|تالت|رابعه|رابع|خامسه|خامس|سادسه|سادس|سابعه|سابع|ثامنه|ثامن|تامنه|تامن|اخيره|اخير|first|second|third|fourth|fifth|sixth|seventh|eighth|last))(?=\s|$|[.,،:؛])/
  );
  if (proposalOrdinalMatch) {
    const ordToken = proposalOrdinalMatch[1];
    const spec = ordinalSpecs.find((s) => s.re.test(ordToken));
    if (spec && spec.idx >= 0 && spec.idx < existingProposals.length) {
      return existingProposals[spec.idx];
    }
  }

  // 4. Semantic keyword overlap against proposal title / process / description (when multiple proposals exist)
  if (existingProposals.length > 1) {
    const queryTokens = norm
      .split(/\s+/)
      .filter((tok) => tok.length >= 3 && !GENERIC_EDIT_STOP_WORDS.has(tok));
    if (queryTokens.length > 0) {
      let bestScore = 0;
      let bestProp: AgentProposalRecord | null = null;
      let tieCount = 0;

      for (const prop of existingProposals) {
        const d = prop.proposal_data || {};
        const haystack = normalizeTextForRag(
          [
            d.risk_id,
            d.risk_title_ar,
            d.process_name_ar,
            d.description_ar || d.risk_description_ar,
            ...(Array.isArray(d.controls) ? d.controls.map((c: any) => `${c.control_name_ar || ''} ${c.description_ar || ''}`) : []),
          ]
            .filter(Boolean)
            .join(' ')
        );
        let score = 0;
        for (const tok of queryTokens) {
          if (haystack.includes(tok)) score += tok.length >= 5 ? 2 : 1;
        }
        if (score > bestScore) {
          bestScore = score;
          bestProp = prop;
          tieCount = 1;
        } else if (score > 0 && score === bestScore) {
          tieCount++;
        }
      }

      if (bestProp && bestScore >= 2 && tieCount === 1) {
        return bestProp;
      }
    }
  }

  return existingProposals[0];
}

function resolveTargetControlIndex(text: string, norm: string, controls: any[]): number {
  if (!Array.isArray(controls) || controls.length === 0) return 0;

  const numMatch = text.match(/(?:ضابط|control)\s*(?:رقم)?\s*#?(\d+)/i);
  if (numMatch) {
    const idx = parseInt(numMatch[1], 10) - 1;
    if (idx >= 0 && idx < controls.length) return idx;
  }

  const ctrlOrdMatch = norm.match(
    /(?:ضابط|control)\s+((?:ال)?(?:اولي|اول|ثانيه|ثاني|تانيه|تاني|ثالثه|ثالث|تالته|تالت|رابعه|رابع|اخير|last|first|second|third))/
  );
  if (ctrlOrdMatch) {
    const tok = ctrlOrdMatch[1];
    if (/اول/.test(tok) || /first/.test(tok)) return 0;
    if (/ثان|تان/.test(tok) || /second/.test(tok)) return Math.min(1, controls.length - 1);
    if (/ثالث|تالت/.test(tok) || /third/.test(tok)) return Math.min(2, controls.length - 1);
    if (/رابع/.test(tok)) return Math.min(3, controls.length - 1);
    if (/اخير|last/.test(tok)) return controls.length - 1;
  }

  if (controls.length > 1) {
    const tokens = norm.split(/\s+/).filter((t) => t.length >= 3 && !GENERIC_EDIT_STOP_WORDS.has(t));
    let bestIdx = 0;
    let bestScore = 0;
    for (let i = 0; i < controls.length; i++) {
      const ch = normalizeTextForRag(`${controls[i].control_name_ar || ''} ${controls[i].description_ar || ''} ${controls[i].control_id || ''}`);
      let sc = 0;
      for (const tok of tokens) {
        if (ch.includes(tok)) sc++;
      }
      if (sc > bestScore) {
        bestScore = sc;
        bestIdx = i;
      }
    }
    if (bestScore > 0) return bestIdx;
  }

  return 0;
}

function parseArabicOrNumericAmount(text: string, norm: string): number | null {
  const cleanText = text.replace(/,/g, '');

  // Million patterns (e.g., "1.5 مليون", "3 مليون", "نصف مليون", "مليون ونصف")
  if (norm.includes('نصف مليون') || norm.includes('نص مليون')) return 500000;
  if (norm.includes('مليون ونصف') || norm.includes('مليون ونص')) return 1500000;
  const milMatch = cleanText.match(/(\d+(?:\.\d+)?)\s*(?:مليون|ملايين|million|m\b)/i);
  if (milMatch) {
    return Math.round(parseFloat(milMatch[1]) * 1_000_000);
  }

  // Thousand patterns (e.g., "50 الف", "151 ألف", "50k")
  const thouMatch = cleanText.match(/(\d+(?:\.\d+)?)\s*(?:ألف|الف|الاف|آلاف|k\b)/i);
  if (thouMatch) {
    return Math.round(parseFloat(thouMatch[1]) * 1_000);
  }

  // Standard 4-9 digit EGP number
  const digitMatch = cleanText.match(/(\d{4,9})\s*(?:ج\.?م|جنيه|جم|egp)?/i);
  if (digitMatch) {
    return parseInt(digitMatch[1], 10);
  }

  // Explicit tier label when editing financial impact
  if (norm.match(/اثر مالي|خسار|مبلغ|شريح/)) {
    if (norm.match(/كارثي/)) return OFFICIAL_FINANCIAL_ANCHORS_EGP.C;
    if (norm.match(/كبير جدا/)) return OFFICIAL_FINANCIAL_ANCHORS_EGP.VH;
    if (norm.match(/كبير|مرتفع|عالي/)) return OFFICIAL_FINANCIAL_ANCHORS_EGP.H;
    if (norm.match(/متوسط/)) return OFFICIAL_FINANCIAL_ANCHORS_EGP.M;
    if (norm.match(/منخفض|بسيط/)) return OFFICIAL_FINANCIAL_ANCHORS_EGP.L;
  }

  return null;
}

function parseNfiLevelToken(text: string, norm: string): 'L' | 'M' | 'H' | 'VH' | 'C' | '-' | null {
  const enMatch = text.match(/(?:\b(VH|C|H|M|L)\b|(?:^|\s)(-)(?=\s|$|[.,،]))/i);
  if (enMatch) {
    return (enMatch[1] || enMatch[2]).toUpperCase() as 'L' | 'M' | 'H' | 'VH' | 'C' | '-';
  }
  if (norm.match(/لا يوجد|بدون|غير منطبق|معدوم/)) return '-';
  if (norm.match(/كارثي/)) return 'C';
  if (norm.match(/كبير جدا/)) return 'VH';
  if (norm.match(/كبير|مرتفع|مرتفعه|عالي|عاليه/)) return 'H';
  if (norm.match(/متوسط|متوسطه/)) return 'M';
  if (norm.match(/منخفض|منخفضه|بسيط|بسيطه/)) return 'L';
  return null;
}

function extractFieldClauseValue(rawText: string, anchorRegex: RegExp): string | null {
  const anchorMatch = anchorRegex.exec(rawText);
  if (!anchorMatch) return null;
  let tail = rawText.slice(anchorMatch.index + anchorMatch[0].length).trim();

  // Strip an optional target-proposal reference between the field label and the assignment connector
  // (e.g., "في التوصية التانية إلى ...", "للتوصية رقم 2: ...", "للمخاطرة الأولى خليه ...")
  tail = tail
    .replace(
      /^(?:(?:في|من|بـ|لل|لـ|ل)?\s*(?:ال)?(?:مخاطر[ةه]|توصي[ةه]|بند|مقترح|خطر)\s*(?:(?:ال)?(?:[أإآا]ول[ىي]?|ثاني[ةه]?|تاني[ةه]?|ثالث[ةه]?|تالت[ةه]?|رابع[ةه]?|خامس[ةه]?|سادس[ةه]?|سابع[ةه]?|ثامن[ةه]?|تامن[ةه]?|[أإآا]خير[ةه]?)|رقم\s*#?\d+|#?\d+|RSK-[A-Z0-9-]+)?\s*)+(?=(?:إلى|الى|لـ|ل\s+|ليكون|لتكون|ليصبح|لتصبح|بـ|خليه|خليها|خلي|اجعله|اجعلها|يكون|تكون|يبقى|تبقى|:|=|to|as|into))/i,
      ''
    )
    .trim();

  // Strip connector word right after the field label (إلى / لـ / خليه / ليكون / : / to / as)
  tail = tail
    .replace(
      /^(?:إلى|الى|لـ|ل\s+|ليكون|لتكون|ليصبح|لتصبح|بـ|به|بها|خليه|خليها|خلي|اجعله|اجعلها|يكون|تكون|يبقى|تبقى|:|=|to|as|into)\s*/i,
      ''
    )
    .trim();
  tail = tail.replace(/^لـ\s*/, '').trim();

  // Stop before a secondary edit clause in the same message (e.g. "... وغير الأثر المالي إلى ...")
  const secondaryClause = tail.search(
    /\s+(?:و|ثم)\s*(?:عدل|غير|اجعل|خلي|حدث|ارفع|خفض|اخفض|قلل|زود|[أإا]ضف|ضيف|[أإا]حذف|شيل|امسح|[أإا]لغي|صحح|بدل|and\s+(?:change|update|set|add))(?=\s|$)/i
  );
  if (secondaryClause > 0) {
    tail = tail.slice(0, secondaryClause).trim();
  }

  // Strip surrounding quotes
  tail = tail.replace(/^["'«»“”]+|["'«»“”]+$/g, '').trim();
  if (tail.length < 2) return null;
  return tail;
}

function persistAndSummarizeProposalUpdate(params: {
  session: any;
  user: User;
  targetProp: AgentProposalRecord;
  updatedData: any;
  changesSummary: string[];
}): ConversationalEditResult {
  const { session, user, targetProp, updatedData, changesSummary } = params;
  const riskLabel = updatedData.risk_id || targetProp.id;
  const ragBundle = assembleRagContextBundle(session.id, session.unit_id);
  const maxUnitIncidentLoss = ragBundle.incidents.reduce(
    (max: number, inc: any) => Math.max(max, Number(inc.loss_amount_egp || 0)),
    0
  );
  const topIncident = ragBundle.incidents[0];

  const recalculatedRaw = enrichProposalWithPythonCalculation(session.unit_id, updatedData);
  const recalculated = evaluateAndRefineRcsaProposalQa(recalculatedRaw, {
    historicalMaxLossEgp: maxUnitIncidentLoss,
    incidentSummaryAr: topIncident?.event_type || undefined,
  });

  runInTransaction(() => {
    db.prepare('UPDATE rcsa_agent_proposals SET proposal_data_json = ? WHERE id = ?').run(
      JSON.stringify(recalculated),
      targetProp.id
    );
    if (targetProp.status === 'ACCEPTED' || targetProp.status === 'MODIFIED_ACCEPTED') {
      const nextCandidates = [...(session.candidate_risks || [])];
      const idx = nextCandidates.findIndex((r) => r.risk_id === recalculated.risk_id);
      if (idx >= 0) {
        nextCandidates[idx] = recalculated;
        updateWorkflowSession(session.id, user, { candidate_risks: nextCandidates });
      }
    }
  });

  const keyRiskWord = recalculated.key_risk === 'YES' ? 'yes' : 'no';
  return {
    handled: true,
    applied: true,
    updated_proposal_id: targetProp.id,
    reply_text_ar:
      `تم تطبيق التعديل على التوصية (**${riskLabel}**: ${recalculated.risk_title_ar || recalculated.process_name_ar || ''}) وتحديثها في قائمة التوصيات وإعادة الاحتساب تلقائياً:\n` +
      changesSummary.map((c) => `- ${c}`).join('\n') +
      `\n\n**النتائج المحدّثة بعد إعادة الحساب:**\n` +
      `- التقييم الكامن: \`${recalculated.inherent_rating || '-'}\` | معامل الخفض RRF: \`${Math.round(Number(recalculated.effective_max_rrf || 0) * 100)}%\` | التقييم المتبقي: \`${recalculated.residual_rating || '-'}\` | النتيجة غير المالية (NFI): \`${recalculated.nfi_overall || '-'}\` | المخاطرة الرئيسية: \`${keyRiskWord}\``,
  };
}

/**
 * Validates and applies user-requested edits sent via chat:
 * 1) Blocks arbitrary direct edits on derived fields (Key Risk, Inherent Rating, Residual, RRF, NFI Overall)
 *    and instructs the user which upstream input(s) must be edited first so the engine recalculates them.
 * 2) Enforces NBE methodology & evidence/justification rules on ALL editable fields
 *    (title, description, process, strategic objective, financial impact, frequency, NFI dims,
 *     controls edit/add/remove, corrective action, ESG).
 * 3) Persists field-level edits to `agent_edit_feedback` so the agent learns from user corrections.
 */
export function handleConversationalEditRequest(params: {
  session: any;
  user: User;
  userMessageText: string;
  existingProposals: AgentProposalRecord[];
  ragBundle: RagContextBundle;
}): ConversationalEditResult {
  const { session, user, userMessageText, existingProposals, ragBundle } = params;
  const text = userMessageText.trim();
  const norm = normalizeTextForRag(text);

  if (!detectConversationalEditIntent(text)) {
    return { handled: false, applied: false, reply_text_ar: '' };
  }

  if (existingProposals.length === 0) {
    return {
      handled: true,
      applied: false,
      reply_text_ar:
        'لا توجد توصيات مخاطر في هذه الجلسة حالياً للتعديل عليها. يمكنك أولاً الضغط على «توليد مصفوفة RCSA» لاستخراج التوصيات ثم طلب تعديل أي بند فيها.',
    };
  }

  const targetProp = resolveTargetProposal(text, existingProposals);
  const data: any = { ...(targetProp.proposal_data || {}) };
  const riskLabel = data.risk_id || targetProp.id;
  const hasExplicitEvidence = Boolean(
    ragBundle.incidents.length > 0 ||
    ragBundle.session_documents.some((d) => (d.detected_amounts_egp || []).length > 0) ||
    norm.match(/دليل|مستند|وثيق|حادث|تقرير|تفتيش|بسبب|لان|لأن|وفق|اثبات|حسب|عشان|شكاو|غرامة|غرامه|evidence|document|incident|complaint/)
  );

  // Check 1: Dependency enforcement on derived/computed fields
  const mentionsDirectKeyRiskEdit = Boolean(
    norm.match(/(?:ال)?مخاطر[هة]?\s*(?:ال)?ر[ئي]يسي[هة]?|key\s*risk/) &&
    !norm.match(/اثر مالي|ضابط|ضوابط|سمع|خدم|رقابي|قانوني|nfi|متبقي|عنوان|وصف/)
  );
  if (mentionsDirectKeyRiskEdit) {
    return {
      handled: true,
      applied: false,
      reply_text_ar:
        `لا يمكن تعديل حقل **المخاطر الرئيسية (Key Risk)** للمخاطرة (${riskLabel}) مباشرة لأنه يُحسب تلقائياً وفق معايير البنك الثلاثة:\n` +
        `1. وقوع المخاطرة في **المنطقة الحرجة** بمصفوفة المخاطر 5×5.\n` +
        `2. كون المخاطرة من **المخاطر الأكثر تكرارية** أو ذات **التأثير المالي الكبير** (\`H\` أو \`VH\` أو \`C\`).\n` +
        `3. أن يؤدي فشل أو عدم تطبيق الضوابط الرئيسية (**Key Controls**) إلى خسائر مالية كبيرة (**High Severity** / متبقي أو غير مالي \`H\`/\`VH\`/\`C\`).\n\n` +
        `لتغيير حالة المخاطرة الرئيسية، يلزم تعديل المدخل الأساسي أولاً (الأثر المالي الفردي أو التكرار أو كفاءة/آلية الضوابط الرئيسية أو أحد أبعاد الأثر غير المالي مع المبرر)، وبناءً عليه سيُحدّث النظام قيمة **Key Risk** تلقائياً.`,
    };
  }

  const mentionsDirectInherentEdit = Boolean(
    norm.match(/(?:ال)?تقييم\s*(?:ال)?كامن|(?:ال)?مخاطر[هة]?\s*(?:ال)?كامن[هة]?|inherent\s*rating|خسار[هة]\s*سنوي|expected\s*annual/) &&
    !norm.match(/اثر فردي|اثر مالي|مبلغ فردي|تكرار|عدد مرات/)
  );
  if (mentionsDirectInherentEdit) {
    return {
      handled: true,
      applied: false,
      reply_text_ar:
        `حقل **التقييم الكامن / الخسارة السنوية المتوقعة** للمخاطرة (${riskLabel}) قيمة مشتقة لا تُعدّل يدوياً.\n` +
        `لتعديلها، حدد لي أولاً القيمة الجديدة لـ **الأثر المالي الفردي** (أو **عدد مرات الحدوث المتوقعة**) مع السبب أو الدليل، وسأعيد احتساب التقييم الكامن فوراً.`,
    };
  }

  const mentionsDirectResidualOrRrfEdit = Boolean(
    norm.match(/(?:ال)?تقييم\s*(?:ال)?متبقي|(?:ال)?مخاطر[هة]?\s*(?:ال)?متبقي[هة]?|residual|معامل\s*الخفض|rrf/) &&
    !(norm.match(/ضابط|ضوابط|يدوي|وقا[ئي]ي|كاشف|فعال|يحتاج تطوير|تجويد/) || /آل[يي]/i.test(text))
  );
  if (mentionsDirectResidualOrRrfEdit) {
    return {
      handled: true,
      applied: false,
      reply_text_ar:
        `لا يمكن تعديل **المخاطرة المتبقية (Residual)** أو **معامل الخفض (RRF)** للمخاطرة (${riskLabel}) مباشرة؛ لأنها تُحسب من الضوابط الرقابية المطبقة.\n` +
        `لتعديلها، اطلب أولاً تعديل **آلية الضابط** (آلي / شبه آلي / يدوي) أو **تصنيفه** (مانع / كاشف) أو **فعاليته**، وسيعيد المحرك احتساب RRF والمتبقي تلقائياً.`,
    };
  }

  const mentionsDirectNfiOverallEdit = Boolean(
    norm.match(/التاثير\s*(?:ال)?غير\s*(?:ال)?مالي\s*(?:ال)?كلي|اجمالي\s*(?:التاثير\s*)?غير\s*(?:ال)?مالي|nfi\s*overall/) &&
    !norm.match(/خدم|سمع|رقابي|قانوني/)
  );
  if (mentionsDirectNfiOverallEdit) {
    return {
      handled: true,
      applied: false,
      reply_text_ar:
        `إجمالي **التأثير غير المالي (NFI)** يأخذ تلقائياً أعلى درجة من الأبعاد الأربعة (مبدأ الأكثر تحوطاً). لتعديله للمخاطرة (${riskLabel})، يرجى تحديد البُعد المراد تعديله أولاً (**تقديم الخدمة** أو **السمعة** أو **الجهات الرقابية** أو **القانوني**) مع ذكر المبرر.`,
    };
  }

  // Check 2: Editable fields with NBE rules + evidence validation
  const changesSummary: string[] = [];
  let changed = false;

  // A) Risk Title
  if (
    norm.match(/(?:عنوان|اسم|مسمي)\s*(?:ال)?(?:مخاطره|توصيه|خطر)|risk\s*title/) ||
    (/(?:^|\s)(?:ال)?عنوان(?=\s|$|[.,،:])/.test(norm) && !norm.match(/ضابط/))
  ) {
    const newTitle = extractFieldClauseValue(
      text,
      /(?:عنوان|اسم|مسمي)(?:\s*(?:في|لـ|بتاع)?\s*(?:ال)?(?:مخاطر[ةه]|توصي[ةه]|بند|مقترح|خطر)(?:\s*(?:ال)?(?:[أإآا]ول[ىي]?|ثاني[ةه]?|تاني[ةه]?|ثالث[ةه]?|تالت[ةه]?|رابع[ةه]?|خامس[ةه]?|سادس[ةه]?|سابع[ةه]?|ثامن[ةه]?|[أإآا]خير[ةه]?|رقم\s*\d+|#?\d+|RSK-[A-Z0-9-]+))?)?|risk\s*title/i
    );
    if (newTitle) {
      const oldTitle = data.risk_title_ar;
      data.risk_title_ar = newTitle;
      recordAgentEditFeedback({
        unitId: session.unit_id,
        sessionId: session.id,
        proposalId: targetProp.id,
        riskId: riskLabel,
        fieldName: 'risk_title_ar',
        aiOriginalValue: oldTitle,
        userCorrectedValue: newTitle,
        rationaleAr: text.slice(0, 200),
        createdBy: user.employee_id,
      });
      changesSummary.push(`عنوان المخاطرة: "${newTitle}"`);
      changed = true;
    }
  }

  // B) Process Name
  if (norm.match(/(?:اسم\s*)?(?:ال)?عملي[هة]|process\s*name/)) {
    const newProc = extractFieldClauseValue(
      text,
      /(?:اسم\s*)?(?:ال)?عملي[ةه](?:\s*(?:في|لـ|للمخاطر[ةه]|للتوصي[ةه])(?:\s*(?:ال)?(?:[أإآا]ول[ىي]?|ثاني[ةه]?|تاني[ةه]?|ثالث[ةه]?|تالت[ةه]?|رقم\s*\d+|#?\d+|RSK-[A-Z0-9-]+))?)?|process\s*name/i
    );
    if (newProc) {
      const oldProc = data.process_name_ar;
      data.process_name_ar = newProc;
      recordAgentEditFeedback({
        unitId: session.unit_id,
        sessionId: session.id,
        proposalId: targetProp.id,
        riskId: riskLabel,
        fieldName: 'process_name_ar',
        aiOriginalValue: oldProc,
        userCorrectedValue: newProc,
        rationaleAr: text.slice(0, 200),
        createdBy: user.employee_id,
      });
      changesSummary.push(`اسم العملية: "${newProc}"`);
      changed = true;
    }
  }

  // C) Risk Description (ensuring we don't confuse "وصف الضابط" with "وصف المخاطرة")
  if (
    (norm.match(/(?:وصف|صياغ[هة]|نص)\s*(?:ال)?(?:مخاطره|توصيه|خطر)|risk\s*description/) ||
      (/(?:^|\s)(?:ال)?(?:وصف|صياغ[هة])(?=\s|$|[.,،:])/.test(norm) && !norm.match(/ضابط/)))
  ) {
    const newDescRaw = extractFieldClauseValue(
      text,
      /(?:ال)?(?:وصف|صياغ[ةه]|نص)(?:\s*(?:في|لـ|بتاع)?\s*(?:ال)?(?:مخاطر[ةه]|توصي[ةه]|بند|مقترح|خطر)(?:\s*(?:ال)?(?:[أإآا]ول[ىي]?|ثاني[ةه]?|تاني[ةه]?|ثالث[ةه]?|تالت[ةه]?|رابع[ةه]?|خامس[ةه]?|[أإآا]خير[ةه]?|رقم\s*\d+|#?\d+|RSK-[A-Z0-9-]+))?)?|risk\s*description/i
    );
    if (newDescRaw) {
      const cleanedDesc = newDescRaw.replace(/^(?:احتمال|احتمالية)\s+/i, '').trim();
      const oldDesc = data.description_ar || data.risk_description_ar;
      data.description_ar = cleanedDesc;
      data.risk_description_ar = cleanedDesc;
      recordAgentEditFeedback({
        unitId: session.unit_id,
        sessionId: session.id,
        proposalId: targetProp.id,
        riskId: riskLabel,
        fieldName: 'risk_description',
        aiOriginalValue: oldDesc,
        userCorrectedValue: cleanedDesc,
        rationaleAr: text.slice(0, 200),
        createdBy: user.employee_id,
      });
      changesSummary.push(`وصف المخاطرة: "${cleanedDesc.slice(0, 120)}${cleanedDesc.length > 120 ? '...' : ''}"`);
      changed = true;
    }
  }

  // D) Strategic Objective (must match 1 of 5 official NBE objectives)
  if (norm.match(/(?:ال)?هدف\s*(?:ال)?استراتيجي|strategic\s*objective/)) {
    const rawObj = extractFieldClauseValue(
      text,
      /(?:ال)?هدف\s*(?:ال)?استراتيجي|strategic\s*objective/i
    );
    if (rawObj) {
      const normalizedObj = normalizeOfficialStrategicObjective(rawObj);
      const oldObj = data.strategic_objective_ar;
      data.strategic_objective_ar = normalizedObj;
      recordAgentEditFeedback({
        unitId: session.unit_id,
        sessionId: session.id,
        proposalId: targetProp.id,
        riskId: riskLabel,
        fieldName: 'strategic_objective_ar',
        aiOriginalValue: oldObj,
        userCorrectedValue: normalizedObj,
        rationaleAr: text.slice(0, 200),
        createdBy: user.employee_id,
      });
      changesSummary.push(`الهدف الاستراتيجي (معتمد وفق المنهجية): "${normalizedObj}"`);
      changed = true;
    }
  }

  // E) Financial impact amount update (supports EGP numbers, ألف, مليون, and tier words)
  const parsedAmount = parseArabicOrNumericAmount(text, norm);
  if (
    parsedAmount !== null &&
    (norm.match(/اثر مالي|اثر فردي|خسار|مبلغ|قيمه|شريح|impact|loss|amount/) ||
      text.match(/ج\.?م|جنيه|egp|ألف|الف|مليون/i))
  ) {
    const isOfficialAnchor = OFFICIAL_FINANCIAL_ANCHORS_LIST.includes(parsedAmount);
    if (!isOfficialAnchor && !hasExplicitEvidence) {
      const nearest = snapToOfficialReferenceAnchor(parsedAmount);
      return {
        handled: true,
        applied: false,
        reply_text_ar:
          `الرقم (${parsedAmount.toLocaleString()} ج.م) لا يطابق إحدى الشرائح المرجعية المعتمدة بمنهجية البنك (${OFFICIAL_FINANCIAL_ANCHORS_LIST.map((a) => a.toLocaleString()).join(' / ')})، ولم يُذكر دليل أو حادث موثق يبرر هذا الرقم.\n` +
          `يمكنك إما تأكيد أقرب شريحة معيارية (**${nearest.toLocaleString()} ج.م**) أو إعادة إرسال الطلب مع ذكر الدليل/رقم الحادث المؤيد لهذا المبلغ.`,
      };
    }

    const oldAmt = data.financial_impact_amount;
    data.financial_impact_amount = parsedAmount;
    data.single_incident_max_loss = parsedAmount;
    data.financial_impact_justification = hasExplicitEvidence
      ? `تم التعديل بناءً على طلب المستخدم ودليل/مرجع موثق: ${text.slice(0, 160)}`
      : `شريحة مرجعية معتمدة وفق منهجية البنك (${parsedAmount.toLocaleString()} ج.م)`;
    data.clarification_status = 'CONFIRMED';
    recordAgentEditFeedback({
      unitId: session.unit_id,
      sessionId: session.id,
      proposalId: targetProp.id,
      riskId: riskLabel,
      fieldName: 'financial_impact_amount',
      aiOriginalValue: oldAmt,
      userCorrectedValue: parsedAmount,
      rationaleAr: text.slice(0, 200),
      createdBy: user.employee_id,
    });
    changesSummary.push(`الأثر المالي الفردي: من ${Number(oldAmt || 0).toLocaleString()} إلى ${parsedAmount.toLocaleString()} ج.م`);
    changed = true;
  }

  // F) Inherent Frequency update
  if (norm.match(/تكرار|عدد مرات|حدوث|سنتين|سنتان|سنوي|نصف سن|6 شهور|سته شهور|ربع سن|3 شهور|ثلاثه شهور|شهري|اسبوعي/)) {
    let newFreq: string | null = null;
    if (norm.match(/سنتين|سنتان/)) newFreq = 'مرة كل سنتين';
    else if (norm.match(/نصف سن|6 شهور|سته شهور/)) newFreq = 'مرة واحدة كل نصف سنة';
    else if (norm.match(/ربع سن|3 شهور|ثلاثه شهور/)) newFreq = 'مرة واحدة كل ربع سنة';
    else if (norm.match(/شهري|كل شهر/) && !norm.match(/ضابط/)) newFreq = 'مرة واحدة كل شهر';
    else if (norm.match(/اسبوعي|كل اسبوع/) && !norm.match(/ضابط/)) newFreq = 'مرة واحدة كل أسبوع';
    else if (norm.match(/سنوي|كل سنه/) && !norm.match(/ضابط/)) newFreq = 'مرة واحدة كل سنة';

    if (newFreq) {
      const oldFreq = data.inherent_frequency_text;
      data.inherent_frequency_text = newFreq;
      recordAgentEditFeedback({
        unitId: session.unit_id,
        sessionId: session.id,
        proposalId: targetProp.id,
        riskId: riskLabel,
        fieldName: 'inherent_frequency_text',
        aiOriginalValue: oldFreq,
        userCorrectedValue: newFreq,
        rationaleAr: text.slice(0, 200),
        createdBy: user.employee_id,
      });
      changesSummary.push(`التكرار المتوقع: من "${oldFreq || '-'}" إلى "${newFreq}"`);
      changed = true;
    }
  }

  // G) NFI individual dimension edits (supports English letters + Arabic level words; requires evidence for H/VH/C)
  const dimTargets: Array<{ key: 'service' | 'reputation' | 'regulatory' | 'legal'; labelAr: string; re: RegExp }> = [
    { key: 'service', labelAr: 'تقديم الخدمة', re: /تقديم الخدم|الخدمه|service/ },
    { key: 'reputation', labelAr: 'السمعة والعملاء', re: /سمع|عملاء|reputation/ },
    { key: 'regulatory', labelAr: 'الجهات الرقابية', re: /رقابي|المركزي|regulatory/ },
    { key: 'legal', labelAr: 'الإجراءات القضائية', re: /قضا[ئي]ي|قانوني|legal/ },
  ];
  const matchedDim = dimTargets.find((d) => d.re.test(norm));
  if (matchedDim) {
    const newLevel = parseNfiLevelToken(text, norm);
    if (newLevel) {
      if (['H', 'VH', 'C'].includes(newLevel) && !hasExplicitEvidence) {
        return {
          handled: true,
          applied: false,
          reply_text_ar:
            `رفع تقييم بُعد **${matchedDim.labelAr}** إلى درجة (${newLevel}) يتطلب إثباتاً أو مبرراً واضحاً وفق قواعد التقييم (لأنه سيحول المخاطرة تلقائياً إلى مخاطرة رئيسية). يرجى إعادة الطلب مع ذكر السبب أو المستند المؤيد.`,
        };
      }
      data.phase2c_inputs = data.phase2c_inputs || {
        nfi: {
          service: { rating: 'L', evidence: '' },
          reputation: { rating: 'L', evidence: '' },
          regulatory: { rating: 'L', evidence: '' },
          legal: { rating: '-', evidence: '' },
        },
        esg: { status: 'NO_DOCUMENTED_LINK', pillars: [], evidence: {} },
        acceptance_class: 1,
        acceptance_rationale: '',
        corrective_action: '',
      };
      const oldRating = data.phase2c_inputs.nfi?.[matchedDim.key]?.rating || '-';
      data.phase2c_inputs.nfi[matchedDim.key] = {
        rating: newLevel,
        evidence: text.slice(0, 220),
      };
      recordAgentEditFeedback({
        unitId: session.unit_id,
        sessionId: session.id,
        proposalId: targetProp.id,
        riskId: riskLabel,
        fieldName: `nfi_${matchedDim.key}`,
        aiOriginalValue: oldRating,
        userCorrectedValue: newLevel,
        rationaleAr: text.slice(0, 200),
        createdBy: user.employee_id,
      });
      changesSummary.push(`تقييم (${matchedDim.labelAr}): من ${oldRating} إلى ${newLevel}`);
      changed = true;
    }
  }

  // H) Controls: Add / Remove / Edit specific control (effectiveness, method, type, frequency, owner, description)
  const controlsList: any[] = Array.isArray(data.controls) ? data.controls.map((c: any) => ({ ...c })) : [];
  const wantsAddControl = Boolean(norm.match(/(?:اضف|ضيف|اضافه|زود|add)\s+(?:ال)?ضابط/));
  const wantsRemoveControl = Boolean(norm.match(/(?:احذف|حذف|شيل|امسح|الغي|ازل|remove|delete)\s+(?:ال)?ضابط/));

  if (wantsAddControl) {
    const newCtrlDescRaw =
      extractFieldClauseValue(
        text,
        /(?:اضف|ضيف|اضافة|زود)\s+(?:ال)?ضابط(?:\s+(?:رقابي|مانع|وقائي|كاشف|تصحيحي|آلي|الي|شبه آلي|يدوي|جديد|يومي|شهري|اسبوعي))*|add\s+control/i
      ) || 'ضابط رقابي إضافي للمراجعة والتحقق المستقل';
    const cleanedNewCtrlDesc = stripControlMechanismFromDescription(newCtrlDescRaw);
    const isDetective = Boolean(norm.match(/كاشف|مراجعه|استثناء|تسويه|detective/));
    const isCorrective = Boolean(norm.match(/تصحيحي|معالجه|corrective/));
    const isSemi = Boolean(norm.match(/شبه الي|نصف الي|semi/) || /شبه\s*آل[يي]|نصف\s*آل[يي]/i.test(text));
    const isManual = Boolean(norm.match(/يدوي|manual/));
    const isAuto = Boolean(!isSemi && !isManual && (/آل[يي]/i.test(text) || norm.match(/automated|اوتوماتيك/)));

    const designClass = isCorrective ? 'CORRECTIVE' : isDetective ? 'DETECTIVE' : 'PREVENTIVE';
    const typeLabel = isCorrective ? 'ضوابط تصحيحية Corrective' : isDetective ? 'ضوابط كاشفة Detective' : 'ضوابط مانعة Preventive';
    const autoLevel = isSemi ? 'SEMI_AUTOMATED' : isAuto ? 'AUTOMATED' : 'MANUAL';
    const methodRaw = isSemi ? 'Semi-Automated' : isAuto ? 'Automated' : 'Manual';
    const freqRaw = normalizeOfficialControlFrequency(
      norm.match(/عدة مرات|عده مرات/) ? 'Multiple times a day'
        : norm.match(/يومي/) ? 'Daily'
        : norm.match(/اسبوعي/) ? 'Weekly'
        : norm.match(/شهري/) ? 'Monthly'
        : norm.match(/ربع سن/) ? 'Quarterly'
        : norm.match(/سنوي/) ? 'Annually'
        : 'Daily'
    );
    const newCtlId = `CTL-${String(riskLabel).replace(/^RSK-/, '')}-0${controlsList.length + 1}`;
    controlsList.push({
      control_id: newCtlId,
      control_name_ar: cleanedNewCtrlDesc.slice(0, 70),
      description_ar: cleanedNewCtrlDesc,
      control_type_raw: typeLabel,
      control_type_label_ar: typeLabel,
      design_classification: designClass,
      control_method_raw: methodRaw,
      control_method_label_ar: methodRaw,
      automation_level: autoLevel,
      control_frequency_raw: freqRaw,
      control_owner: isAuto ? 'النظام المصرفي الأساسي' : 'السلطة الإشرافية',
      effectiveness_raw: 'ضابط رقابي فعال',
      implementation_status: 'IMPLEMENTED',
      scope_relevance: 'ELIGIBLE',
    });
    data.controls = controlsList;
    recordAgentEditFeedback({
      unitId: session.unit_id,
      sessionId: session.id,
      proposalId: targetProp.id,
      riskId: riskLabel,
      fieldName: 'controls_add',
      aiOriginalValue: controlsList.length - 1,
      userCorrectedValue: cleanedNewCtrlDesc,
      rationaleAr: text.slice(0, 200),
      createdBy: user.employee_id,
    });
    changesSummary.push(`إضافة ضابط جديد (${newCtlId}): "${cleanedNewCtrlDesc}"`);
    changed = true;
  } else if (wantsRemoveControl && controlsList.length > 0) {
    const removeIdx = resolveTargetControlIndex(text, norm, controlsList);
    const removed = controlsList.splice(removeIdx, 1)[0];
    data.controls = controlsList;
    recordAgentEditFeedback({
      unitId: session.unit_id,
      sessionId: session.id,
      proposalId: targetProp.id,
      riskId: riskLabel,
      fieldName: 'controls_remove',
      aiOriginalValue: removed?.control_id || removeIdx,
      userCorrectedValue: 'REMOVED',
      rationaleAr: text.slice(0, 200),
      createdBy: user.employee_id,
    });
    changesSummary.push(`حذف الضابط (${removed?.control_id || `#${removeIdx + 1}`})`);
    changed = true;
  } else if (
    controlsList.length > 0 &&
    (norm.match(/ضابط|فعال|تطوير|تجويد|يدوي|شبه الي|نصف الي|مانع|وقايي|كاشف|تصحيحي|مالك الضابط|دوري|يومي|اسبوعي|شهري|automated|semi|manual|preventive|detective|corrective|owner/) ||
      /آل[يي]/i.test(text))
  ) {
    const targetCtrlIdx = resolveTargetControlIndex(text, norm, controlsList);
    const cTarget = { ...controlsList[targetCtrlIdx] };
    const ctrlTag = `الضابط ${targetCtrlIdx + 1} (${cTarget.control_id || `#${targetCtrlIdx + 1}`})`;
    let ctrlChanged = false;

    // Effectiveness
    if (norm.match(/غير فعال|لا يوجد ضابط/)) {
      const prev = cTarget.effectiveness_raw;
      cTarget.effectiveness_raw = 'ضابط رقابي غير فعال';
      recordAgentEditFeedback({
        unitId: session.unit_id,
        sessionId: session.id,
        proposalId: targetProp.id,
        riskId: riskLabel,
        fieldName: 'control_effectiveness_raw',
        aiOriginalValue: prev,
        userCorrectedValue: cTarget.effectiveness_raw,
        rationaleAr: text.slice(0, 200),
        createdBy: user.employee_id,
      });
      changesSummary.push(`فعالية ${ctrlTag}: "ضابط رقابي غير فعال"`);
      ctrlChanged = true;
    } else if (norm.match(/يحتاج الي تطوير|يحتاج تطوير|تطوير|تجويد/)) {
      const prev = cTarget.effectiveness_raw;
      cTarget.effectiveness_raw = 'ضابط رقابي يحتاج الى التطوير';
      recordAgentEditFeedback({
        unitId: session.unit_id,
        sessionId: session.id,
        proposalId: targetProp.id,
        riskId: riskLabel,
        fieldName: 'control_effectiveness_raw',
        aiOriginalValue: prev,
        userCorrectedValue: cTarget.effectiveness_raw,
        rationaleAr: text.slice(0, 200),
        createdBy: user.employee_id,
      });
      changesSummary.push(`فعالية ${ctrlTag}: "ضابط رقابي يحتاج الى التطوير"`);
      ctrlChanged = true;
    } else if (norm.match(/فعال/)) {
      const prev = cTarget.effectiveness_raw;
      cTarget.effectiveness_raw = 'ضابط رقابي فعال';
      recordAgentEditFeedback({
        unitId: session.unit_id,
        sessionId: session.id,
        proposalId: targetProp.id,
        riskId: riskLabel,
        fieldName: 'control_effectiveness_raw',
        aiOriginalValue: prev,
        userCorrectedValue: cTarget.effectiveness_raw,
        rationaleAr: text.slice(0, 200),
        createdBy: user.employee_id,
      });
      changesSummary.push(`فعالية ${ctrlTag}: "ضابط رقابي فعال"`);
      ctrlChanged = true;
    }

    // Method / Automation (English-only per Col O audit note)
    if (norm.match(/شبه الي|نصف الي|semi/) || /شبه\s*آل[يي]|نصف\s*آل[يي]/i.test(text)) {
      cTarget.control_method_raw = 'Semi-Automated';
      cTarget.control_method_label_ar = 'Semi-Automated';
      cTarget.automation_level = 'SEMI_AUTOMATED';
      changesSummary.push(`آلية ${ctrlTag}: Semi-Automated`);
      ctrlChanged = true;
    } else if (norm.match(/يدوي|manual/)) {
      cTarget.control_method_raw = 'Manual';
      cTarget.control_method_label_ar = 'Manual';
      cTarget.automation_level = 'MANUAL';
      changesSummary.push(`آلية ${ctrlTag}: Manual`);
      ctrlChanged = true;
    } else if (/آل[يي]/i.test(text) || norm.match(/(?:ضابط|تنفيذ|فحص|بشكل)\s*الي|automated/)) {
      cTarget.control_method_raw = 'Automated';
      cTarget.control_method_label_ar = 'Automated';
      cTarget.automation_level = 'AUTOMATED';
      changesSummary.push(`آلية ${ctrlTag}: Automated`);
      ctrlChanged = true;
    }

    // Control Type (Bilingual per Col R audit note)
    if (norm.match(/كاشف|detective/)) {
      cTarget.control_type_raw = 'ضوابط كاشفة Detective';
      cTarget.control_type_label_ar = 'ضوابط كاشفة Detective';
      cTarget.design_classification = 'DETECTIVE';
      changesSummary.push(`نوع ${ctrlTag}: ضوابط كاشفة Detective`);
      ctrlChanged = true;
    } else if (norm.match(/تصحيحي|corrective/) && !norm.match(/اجراء تصحيحي/)) {
      cTarget.control_type_raw = 'ضوابط تصحيحية Corrective';
      cTarget.control_type_label_ar = 'ضوابط تصحيحية Corrective';
      cTarget.design_classification = 'CORRECTIVE';
      changesSummary.push(`نوع ${ctrlTag}: ضوابط تصحيحية Corrective`);
      ctrlChanged = true;
    } else if (norm.match(/مانع|وقايي|preventive/)) {
      cTarget.control_type_raw = 'ضوابط مانعة Preventive';
      cTarget.control_type_label_ar = 'ضوابط مانعة Preventive';
      cTarget.design_classification = 'PREVENTIVE';
      changesSummary.push(`نوع ${ctrlTag}: ضوابط مانعة Preventive`);
      ctrlChanged = true;
    }

    // Control Frequency
    if (norm.match(/دوري[هة]\s*(?:ال)?ضابط|عده مرات في اليوم|عدة مرات|يوميا|يومي|اسبوعيا|اسبوعي|شهريا|شهري|ربع سنوي|حسب الحاله|وفقا والحاله/) && norm.match(/ضابط/)) {
      let rawFreq = '';
      if (norm.match(/عده مرات|عدة مرات/)) rawFreq = 'Multiple times a day';
      else if (norm.match(/يومي/)) rawFreq = 'Daily';
      else if (norm.match(/اسبوعي/)) rawFreq = 'Weekly';
      else if (norm.match(/شهري/)) rawFreq = 'Monthly';
      else if (norm.match(/ربع سن/)) rawFreq = 'Quarterly';
      else if (norm.match(/سنوي/)) rawFreq = 'Annually';
      else if (norm.match(/وفقا|حسب الحاله/)) rawFreq = 'Ad-hoc';
      if (rawFreq) {
        cTarget.control_frequency_raw = normalizeOfficialControlFrequency(rawFreq);
        changesSummary.push(`دورية ${ctrlTag}: ${cTarget.control_frequency_raw.replace('\n', ' / ')}`);
        ctrlChanged = true;
      }
    }

    // Control Owner
    if (norm.match(/مالك\s*(?:ال)?ضابط|مسوول\s*(?:ال)?ضابط|control\s*owner/)) {
      const newOwner = extractFieldClauseValue(
        text,
        /(?:مالك|مسؤول|مسوول)\s*(?:ال)?ضابط(?:\s*(?:ال)?(?:[أإآا]ول[ىي]?|ثاني[ةه]?|تاني[ةه]?|ثالث[ةه]?|تالت[ةه]?|رقم\s*\d+))?|control\s*owner/i
      );
      if (newOwner) {
        cTarget.control_owner = newOwner;
        changesSummary.push(`مالك ${ctrlTag}: "${newOwner}"`);
        ctrlChanged = true;
      }
    }

    // Control Description or Name
    if (norm.match(/(?:وصف|نص|اسم|عنوان)\s*(?:ال)?ضابط|control\s*description/)) {
      const newCtrlDesc = extractFieldClauseValue(
        text,
        /(?:وصف|نص|اسم|عنوان)\s*(?:ال)?ضابط(?:\s*(?:ال)?(?:[أإآا]ول[ىي]?|ثاني[ةه]?|تاني[ةه]?|ثالث[ةه]?|تالت[ةه]?|رقم\s*\d+))?|control\s*description/i
      );
      if (newCtrlDesc) {
        const cleaned = stripControlMechanismFromDescription(newCtrlDesc);
        if (norm.match(/اسم|عنوان/)) {
          cTarget.control_name_ar = cleaned;
        } else {
          cTarget.description_ar = cleaned;
        }
        recordAgentEditFeedback({
          unitId: session.unit_id,
          sessionId: session.id,
          proposalId: targetProp.id,
          riskId: riskLabel,
          fieldName: 'control_description',
          aiOriginalValue: controlsList[targetCtrlIdx]?.description_ar,
          userCorrectedValue: cleaned,
          rationaleAr: text.slice(0, 200),
          createdBy: user.employee_id,
        });
        changesSummary.push(`وصف ${ctrlTag}: "${cleaned}"`);
        ctrlChanged = true;
      }
    }

    if (ctrlChanged) {
      controlsList[targetCtrlIdx] = cTarget;
      data.controls = controlsList;
      changed = true;
    }
  }

  // I) Corrective Action / Action Plan (enforcing NBE Class 1 rule)
  if (norm.match(/(?:اجراء|إجراء)\s*(?:ال)?تصحيحي|خطه\s*(?:ال)?عمل|توصيه تصحيحيه|corrective\s*action/)) {
    const newCorrective = extractFieldClauseValue(
      text,
      /(?:ال)?(?:إجراء|اجراء)\s*(?:ال)?تصحيحي|خط[ةه]\s*(?:ال)?عمل|توصي[ةه]\s*تصحيحي[ةه]|corrective\s*action/i
    );
    if (newCorrective) {
      const hasControlWeakness = (data.controls || []).some((c: any) => {
        const eff = String(c.effectiveness_raw || '');
        return eff.includes('يحتاج') || eff.includes('تطوير') || eff.includes('تجويد') || eff.includes('لا يوجد') || eff.includes('غير فعال');
      });
      const resRating = String(data.residual_rating || 'L');
      const nfiVals = [
        data.phase2c_inputs?.nfi?.service?.rating,
        data.phase2c_inputs?.nfi?.reputation?.rating,
        data.phase2c_inputs?.nfi?.regulatory?.rating,
        data.phase2c_inputs?.nfi?.legal?.rating,
      ];
      const hasHighNfi = nfiVals.some((r) => r === 'H' || r === 'VH' || r === 'C');

      if (!hasControlWeakness && (resRating === 'L' || resRating === 'M') && !hasHighNfi && !changed) {
        return {
          handled: true,
          applied: false,
          reply_text_ar:
            `وفق قواعد التقييم المعتمدة، المخاطرة (${riskLabel}) مصنفة حالياً **فئة (1) مقبولة** لأن جميع ضوابطها فعالة وأثرها المتبقي (${resRating}) منخفض/متوسط، وبالتالي لا تحمل إجراءً تصحيحياً إلزامياً.\n` +
            `إذا أردت إضافة خطة عمل/إجراء تصحيحي، اطلب أولاً تعديل فعالية الضابط إلى **"يحتاج إلى تطوير"** (أو تعديلها معاً في نفس الرسالة).`,
        };
      }

      data.corrective_action_ar = newCorrective;
      data.phase2c_inputs = data.phase2c_inputs || { acceptance_class: 2 };
      if (data.phase2c_inputs.acceptance_class === 1) {
        data.phase2c_inputs.acceptance_class = 2;
      }
      data.phase2c_inputs.corrective_action = newCorrective;
      recordAgentEditFeedback({
        unitId: session.unit_id,
        sessionId: session.id,
        proposalId: targetProp.id,
        riskId: riskLabel,
        fieldName: 'corrective_action_ar',
        aiOriginalValue: targetProp.proposal_data?.corrective_action_ar,
        userCorrectedValue: newCorrective,
        rationaleAr: text.slice(0, 200),
        createdBy: user.employee_id,
      });
      changesSummary.push(`الإجراء التصحيحي: "${newCorrective}"`);
      changed = true;
    }
  }

  // J) ESG Pillar explicit edit
  if (norm.match(/esg|استدام/)) {
    const esgLetterMatch = text.match(/\b([ESG])\b/i);
    let pillarLetter: 'E' | 'S' | 'G' | null = esgLetterMatch ? (esgLetterMatch[1].toUpperCase() as 'E' | 'S' | 'G') : null;
    if (!pillarLetter) {
      if (norm.includes('بيئ')) pillarLetter = 'E';
      else if (norm.includes('اجتماع')) pillarLetter = 'S';
      else if (norm.includes('حوكم')) pillarLetter = 'G';
    }
    if (pillarLetter) {
      const pillarDesc =
        pillarLetter === 'E'
          ? 'E (الاستدامة البيئية والمناخية)'
          : pillarLetter === 'S'
            ? 'S (المسؤولية الاجتماعية وحماية العملاء والعاملين)'
            : 'G (حوكمة العمليات المصرفية والرقابة الداخلية)';
      data.esg_pillar = pillarDesc;
      data.phase2c_inputs = data.phase2c_inputs || {};
      data.phase2c_inputs.esg = {
        status: 'ASSESSED',
        pillars: [pillarLetter],
        catalogue_ids: [pillarLetter === 'E' ? 18 : pillarLetter === 'S' ? 24 : 32],
        evidence: { [pillarLetter]: text.slice(0, 200) },
      };
      changesSummary.push(`تصنيف الاستدامة (ESG): ${pillarDesc}`);
      changed = true;
    }
  }

  if (!changed) {
    return { handled: false, applied: false, reply_text_ar: '' };
  }

  return persistAndSummarizeProposalUpdate({
    session,
    user,
    targetProp,
    updatedData: data,
    changesSummary,
  });
}

async function handleLlmAssistedProposalEdit(params: {
  session: any;
  user: User;
  userMessageText: string;
  existingProposals: AgentProposalRecord[];
  ragBundle: RagContextBundle;
  modelProfile: QwenModelProfileId;
}): Promise<ConversationalEditResult> {
  const { session, user, userMessageText, existingProposals, ragBundle, modelProfile } = params;
  const norm = normalizeTextForRag(userMessageText);

  const proposalsSummary = existingProposals.slice(0, 10).map((p, idx) => {
    const d = p.proposal_data || {};
    return {
      index: idx + 1,
      risk_id: String(d.risk_id || p.id),
      risk_title_ar: String(d.risk_title_ar || ''),
      process_name_ar: String(d.process_name_ar || ''),
      description_ar: String(d.description_ar || d.risk_description_ar || ''),
      financial_impact_amount: Number(d.financial_impact_amount || 0),
      inherent_frequency_text: String(d.inherent_frequency_text || ''),
      corrective_action_ar: String(d.corrective_action_ar || ''),
      controls: Array.isArray(d.controls)
        ? d.controls.map((c: any, cIdx: number) => ({
            index: cIdx,
            control_id: String(c.control_id || ''),
            control_name_ar: String(c.control_name_ar || ''),
            description_ar: String(c.description_ar || ''),
            control_type_raw: String(c.control_type_raw || ''),
            control_method_raw: String(c.control_method_raw || ''),
            control_frequency_raw: String(c.control_frequency_raw || ''),
            effectiveness_raw: String(c.effectiveness_raw || ''),
            control_owner: String(c.control_owner || ''),
          }))
        : [],
    };
  });

  const plan: LlmConversationalProposalEditPlan | null = await extractConversationalProposalEditWithLlm({
    userMessageText,
    proposalsSummary,
    modelProfile,
  });

  if (!plan) {
    return { handled: false, applied: false, reply_text_ar: '' };
  }

  if (plan.blocked_derived_field) {
    return {
      handled: true,
      applied: false,
      reply_text_ar:
        plan.blocked_reason_ar ||
        'لا يمكن تعديل القيم المحسوبة آلياً مباشرة. يرجى تحديد المدخل الأساسي المطلوب تعديله أولاً (مثل الأثر المالي الفردي، أو آلية/فعالية الضابط، أو أحد أبعاد الأثر غير المالي مع المبرر).',
    };
  }

  if (!plan.updates || typeof plan.updates !== 'object') {
    return { handled: false, applied: false, reply_text_ar: '' };
  }

  const targetProp =
    (plan.target_risk_id
      ? existingProposals.find(
          (p) => String(p.proposal_data?.risk_id || '').toUpperCase() === plan.target_risk_id!.toUpperCase()
        )
      : undefined) || resolveTargetProposal(userMessageText, existingProposals);

  const data: any = { ...(targetProp.proposal_data || {}) };
  const riskLabel = data.risk_id || targetProp.id;
  const u = plan.updates;
  const changesSummary: string[] = [];
  const hasExplicitEvidence = Boolean(
    ragBundle.incidents.length > 0 ||
    ragBundle.session_documents.some((d) => (d.detected_amounts_egp || []).length > 0) ||
    u.financial_impact_evidence_ar ||
    u.nfi_updates?.evidence_ar ||
    norm.match(/دليل|مستند|وثيق|حادث|تقرير|تفتيش|بسبب|لان|لأن|وفق|اثبات|حسب|عشان|شكاو/)
  );

  if (u.risk_title_ar && u.risk_title_ar.trim().length > 2) {
    recordAgentEditFeedback({
      unitId: session.unit_id,
      sessionId: session.id,
      proposalId: targetProp.id,
      riskId: riskLabel,
      fieldName: 'risk_title_ar',
      aiOriginalValue: data.risk_title_ar,
      userCorrectedValue: u.risk_title_ar.trim(),
      rationaleAr: userMessageText.slice(0, 200),
      createdBy: user.employee_id,
    });
    data.risk_title_ar = u.risk_title_ar.trim();
    changesSummary.push(`عنوان المخاطرة: "${data.risk_title_ar}"`);
  }

  if (u.process_name_ar && u.process_name_ar.trim().length > 2) {
    recordAgentEditFeedback({
      unitId: session.unit_id,
      sessionId: session.id,
      proposalId: targetProp.id,
      riskId: riskLabel,
      fieldName: 'process_name_ar',
      aiOriginalValue: data.process_name_ar,
      userCorrectedValue: u.process_name_ar.trim(),
      rationaleAr: userMessageText.slice(0, 200),
      createdBy: user.employee_id,
    });
    data.process_name_ar = u.process_name_ar.trim();
    changesSummary.push(`اسم العملية: "${data.process_name_ar}"`);
  }

  if (u.description_ar && u.description_ar.trim().length > 4) {
    const cleaned = u.description_ar.trim().replace(/^(?:احتمال|احتمالية)\s+/i, '').trim();
    recordAgentEditFeedback({
      unitId: session.unit_id,
      sessionId: session.id,
      proposalId: targetProp.id,
      riskId: riskLabel,
      fieldName: 'risk_description',
      aiOriginalValue: data.description_ar,
      userCorrectedValue: cleaned,
      rationaleAr: userMessageText.slice(0, 200),
      createdBy: user.employee_id,
    });
    data.description_ar = cleaned;
    data.risk_description_ar = cleaned;
    changesSummary.push(`وصف المخاطرة: "${cleaned.slice(0, 120)}${cleaned.length > 120 ? '...' : ''}"`);
  }

  if (u.strategic_objective_ar && u.strategic_objective_ar.trim().length > 2) {
    const normalizedObj = normalizeOfficialStrategicObjective(u.strategic_objective_ar.trim());
    data.strategic_objective_ar = normalizedObj;
    changesSummary.push(`الهدف الاستراتيجي: "${normalizedObj}"`);
  }

  if (typeof u.financial_impact_amount === 'number' && u.financial_impact_amount > 0) {
    const amt = Math.round(u.financial_impact_amount);
    if (!OFFICIAL_FINANCIAL_ANCHORS_LIST.includes(amt) && !hasExplicitEvidence) {
      const nearest = snapToOfficialReferenceAnchor(amt);
      return {
        handled: true,
        applied: false,
        reply_text_ar:
          `الرقم (${amt.toLocaleString()} ج.م) لا يطابق إحدى الشرائح المرجعية المعتمدة بمنهجية البنك (${OFFICIAL_FINANCIAL_ANCHORS_LIST.map((a) => a.toLocaleString()).join(' / ')})، ولم يُذكر دليل أو حادث موثق يبرر هذا الرقم.\n` +
          `يمكنك تأكيد أقرب شريحة معيارية (**${nearest.toLocaleString()} ج.م**) أو ذكر المرجع المؤيد للمبلغ.`,
      };
    }
    const oldAmt = data.financial_impact_amount;
    data.financial_impact_amount = amt;
    data.single_incident_max_loss = amt;
    data.financial_impact_justification = u.financial_impact_evidence_ar || `تعديل معتمد: ${userMessageText.slice(0, 160)}`;
    data.clarification_status = 'CONFIRMED';
    recordAgentEditFeedback({
      unitId: session.unit_id,
      sessionId: session.id,
      proposalId: targetProp.id,
      riskId: riskLabel,
      fieldName: 'financial_impact_amount',
      aiOriginalValue: oldAmt,
      userCorrectedValue: amt,
      rationaleAr: userMessageText.slice(0, 200),
      createdBy: user.employee_id,
    });
    changesSummary.push(`الأثر المالي الفردي: ${amt.toLocaleString()} ج.م`);
  }

  if (u.inherent_frequency_text && u.inherent_frequency_text.trim()) {
    data.inherent_frequency_text = u.inherent_frequency_text.trim();
    changesSummary.push(`التكرار المتوقع: "${data.inherent_frequency_text}"`);
  }

  if (u.nfi_updates && typeof u.nfi_updates === 'object') {
    data.phase2c_inputs = data.phase2c_inputs || {
      nfi: {
        service: { rating: 'L', evidence: '' },
        reputation: { rating: 'L', evidence: '' },
        regulatory: { rating: 'L', evidence: '' },
        legal: { rating: '-', evidence: '' },
      },
      esg: { status: 'NO_DOCUMENTED_LINK', pillars: [], evidence: {} },
      acceptance_class: 1,
    };
    const dims: Array<['service' | 'reputation' | 'regulatory' | 'legal', string]> = [
      ['service', 'تقديم الخدمة'],
      ['reputation', 'السمعة'],
      ['regulatory', 'الجهات الرقابية'],
      ['legal', 'الإجراءات القضائية'],
    ];
    for (const [k, label] of dims) {
      const val = u.nfi_updates[k];
      if (val) {
        if (['H', 'VH', 'C'].includes(val) && !hasExplicitEvidence) {
          return {
            handled: true,
            applied: false,
            reply_text_ar:
              `رفع تقييم بُعد **${label}** إلى درجة (${val}) يتطلب إثباتاً أو مبرراً واضحاً وفق قواعد التقييم (لأنه سيحول المخاطرة تلقائياً إلى مخاطرة رئيسية). يرجى إعادة الطلب مع ذكر السبب أو المستند المؤيد.`,
          };
        }
        const prev = data.phase2c_inputs.nfi?.[k]?.rating || '-';
        data.phase2c_inputs.nfi[k] = { rating: val, evidence: u.nfi_updates.evidence_ar || userMessageText.slice(0, 200) };
        recordAgentEditFeedback({
          unitId: session.unit_id,
          sessionId: session.id,
          proposalId: targetProp.id,
          riskId: riskLabel,
          fieldName: `nfi_${k}`,
          aiOriginalValue: prev,
          userCorrectedValue: val,
          rationaleAr: userMessageText.slice(0, 200),
          createdBy: user.employee_id,
        });
        changesSummary.push(`تقييم (${label}): إلى ${val}`);
      }
    }
  }

  const controlsList: any[] = Array.isArray(data.controls) ? data.controls.map((c: any) => ({ ...c })) : [];
  if (Array.isArray(u.control_updates) && controlsList.length > 0) {
    for (const cu of u.control_updates) {
      const idx = typeof cu.control_index === 'number' && cu.control_index >= 0 && cu.control_index < controlsList.length
        ? cu.control_index
        : 0;
      const cTarget = { ...controlsList[idx] };
      if (cu.control_name_ar) cTarget.control_name_ar = stripControlMechanismFromDescription(cu.control_name_ar);
      if (cu.description_ar) cTarget.description_ar = stripControlMechanismFromDescription(cu.description_ar);
      if (cu.control_owner) cTarget.control_owner = cu.control_owner;
      if (cu.control_frequency_raw) cTarget.control_frequency_raw = normalizeOfficialControlFrequency(cu.control_frequency_raw);
      if (cu.effectiveness_raw) {
        cTarget.effectiveness_raw = cu.effectiveness_raw.includes('تطوير') || cu.effectiveness_raw.includes('يحتاج')
          ? 'ضابط رقابي يحتاج الى التطوير'
          : cu.effectiveness_raw;
      }
      if (cu.design_classification) {
        cTarget.design_classification = cu.design_classification;
        cTarget.control_type_raw =
          cu.design_classification === 'DETECTIVE'
            ? 'ضوابط كاشفة Detective'
            : cu.design_classification === 'CORRECTIVE'
              ? 'ضوابط تصحيحية Corrective'
              : 'ضوابط مانعة Preventive';
        cTarget.control_type_label_ar = cTarget.control_type_raw;
      }
      if (cu.automation_level) {
        cTarget.automation_level = cu.automation_level;
        cTarget.control_method_raw =
          cu.automation_level === 'AUTOMATED' ? 'Automated' : cu.automation_level === 'SEMI_AUTOMATED' ? 'Semi-Automated' : 'Manual';
        cTarget.control_method_label_ar = cTarget.control_method_raw;
      }
      controlsList[idx] = cTarget;
      changesSummary.push(`تحديث الضابط ${idx + 1} (${cTarget.control_id || `#${idx + 1}`})`);
    }
    data.controls = controlsList;
  }

  if (u.add_control && u.add_control.description_ar) {
    const newId = `CTL-${String(riskLabel).replace(/^RSK-/, '')}-0${controlsList.length + 1}`;
    const cleanedDesc = stripControlMechanismFromDescription(u.add_control.description_ar);
    const designClass = u.add_control.design_classification || 'DETECTIVE';
    const autoLvl = u.add_control.automation_level || 'SEMI_AUTOMATED';
    const typeLabelBilingual = designClass === 'DETECTIVE' ? 'ضوابط كاشفة Detective' : designClass === 'CORRECTIVE' ? 'ضوابط تصحيحية Corrective' : 'ضوابط مانعة Preventive';
    const methodLabelEn = autoLvl === 'AUTOMATED' ? 'Automated' : autoLvl === 'SEMI_AUTOMATED' ? 'Semi-Automated' : 'Manual';
    controlsList.push({
      control_id: newId,
      control_name_ar: stripControlMechanismFromDescription(u.add_control.control_name_ar || cleanedDesc.slice(0, 60)),
      description_ar: cleanedDesc,
      design_classification: designClass,
      control_type_raw: typeLabelBilingual,
      control_type_label_ar: typeLabelBilingual,
      automation_level: autoLvl,
      control_method_raw: methodLabelEn,
      control_method_label_ar: methodLabelEn,
      control_frequency_raw: normalizeOfficialControlFrequency(u.add_control.control_frequency_raw || 'Daily'),
      control_owner: u.add_control.control_owner || 'السلطة الإشرافية',
      effectiveness_raw:
        u.add_control.effectiveness_raw && u.add_control.effectiveness_raw.includes('تطوير')
          ? 'ضابط رقابي يحتاج الى التطوير'
          : u.add_control.effectiveness_raw || 'ضابط رقابي فعال',
      implementation_status: 'IMPLEMENTED',
      scope_relevance: 'ELIGIBLE',
    });
    data.controls = controlsList;
    changesSummary.push(`إضافة ضابط جديد (${newId}): "${cleanedDesc}"`);
  }

  if (typeof u.remove_control_index === 'number' && u.remove_control_index >= 0 && u.remove_control_index < controlsList.length) {
    const removed = controlsList.splice(u.remove_control_index, 1)[0];
    data.controls = controlsList;
    changesSummary.push(`حذف الضابط (${removed?.control_id || `#${u.remove_control_index + 1}`})`);
  }

  if (u.corrective_action_ar && u.corrective_action_ar.trim()) {
    data.corrective_action_ar = u.corrective_action_ar.trim();
    data.phase2c_inputs = data.phase2c_inputs || { acceptance_class: 2 };
    if (data.phase2c_inputs.acceptance_class === 1) data.phase2c_inputs.acceptance_class = 2;
    data.phase2c_inputs.corrective_action = u.corrective_action_ar.trim();
    changesSummary.push(`الإجراء التصحيحي: "${data.corrective_action_ar}"`);
  }

  if (changesSummary.length === 0) {
    return { handled: false, applied: false, reply_text_ar: '' };
  }

  return persistAndSummarizeProposalUpdate({
    session,
    user,
    targetProp,
    updatedData: data,
    changesSummary,
  });
}

/**
 * Determines whether a user prompt relates to the session's uploaded documents, incidents, audit findings,
 * RCSA assessment/proposals, or banking risk methodology — vs. a general non-RAG question that should go
 * strictly to the LLM with zero RAG/session context injection or document citations.
 */
export function isQueryRelatedToRagOrSession(params: {
  userMessageText: string;
  citations: CitationReference[];
  existingProposals: AgentProposalRecord[];
  ragBundle: RagContextBundle;
}): boolean {
  const { userMessageText, citations, existingProposals, ragBundle } = params;
  if (citations && citations.length > 0) return true;

  const text = (userMessageText || '').trim();
  const norm = normalizeTextForRag(text);
  if (!norm) return false;

  // Explicit code identifiers (RSK-01, CTL-02, MT103, AUD-12, L1-08, etc.)
  if (/\b(?:RSK|CTL|CTRL|AUD|MT|INC|L1|L2|L3)[-_]?\d+\b/i.test(text)) {
    return true;
  }

  // Explicit document/file/RCSA/operational-risk terminology
  const hasDocumentOrRcsaCue = Boolean(
    norm.match(
      /ملف|مستند|وثيق|صوره|صور|جدول|مرفوع|داتا|بيانات|مصفوف|توصي|تقييم|مخاطر|مخاطره|خطر|ضابط|ضوابط|رقاب[يه]|اجراء تصحيحي|خطه عمل|حادث|حوادث|خسار|خساير|خساره|تفتيش|فجوه|فجوات|التكرار|الاثر المالي|الاثر غير المالي|تقييم كامن|تقييم متبقي|متبقي|كامن|مخاطره رئيسي|المخاطره الرئيسي|تصنيف|المعايير|منهجيه|بازل|خطوط الدفاع|مؤشر انذار|مؤشرات|شهي[ه]? المخاطر|نوسترو|سويفت|قروض|تحويلات|اعتماد مستندي|شيكات|مقاصه|بطاقات ائتمان|خزينه|تزوير|احتيال|غسل اموال|حظر|عقوبات|سجل الخساير|توضيح البند|نسب التقييم|\brcsa\b|\brrf\b|\bnfi\b|\besg\b|\bkri\b|\bkey risk\b|\bbasel\b|\bswift\b|\bnostro\b|\baml\b|\bkyc\b|\bcontrol\b|\brisk\b|\bmitigation\b|\bassessment\b|\bsop\b/
    )
  );
  if (hasDocumentOrRcsaCue) return true;

  // Explicit unit mention
  const unitCodeNorm = normalizeTextForRag(ragBundle.unit?.code || '');
  const unitNameNorm = normalizeTextForRag(ragBundle.unit?.name_ar || '');
  if ((unitCodeNorm.length >= 3 && norm.includes(unitCodeNorm)) || (unitNameNorm.length >= 5 && norm.includes(unitNameNorm))) {
    return true;
  }

  // Explicit overlap with an existing session proposal's title or process
  for (const prop of existingProposals || []) {
    const data = prop.proposal_data || {};
    const riskId = String(data.risk_id || '').trim().toLowerCase();
    if (riskId && text.toLowerCase().includes(riskId)) return true;

    const candidatePhrase = normalizeTextForRag(`${data.risk_title_ar || ''} ${data.process_name_ar || ''}`);
    const words = candidatePhrase.split(/\s+/).filter((w) => w.length >= 4);
    if (words.length >= 2) {
      let overlap = 0;
      for (const w of words) {
        if (norm.includes(w)) overlap++;
      }
      if (overlap >= 2) return true;
    }
  }

  return false;
}

export async function sendAgentMessage(
  sessionId: string,
  user: User,
  userMessageText: string,
  requestedModelProfile?: QwenModelProfileId | string
) {
  let session = getWorkflowSession(sessionId, user);
  if (!isUserAuthorizedForBU(user, session.unit_id, ['MAKER', 'RISK_ADMIN'])) {
    const err: any = new Error('غير مصرح: يلزم توفر صلاحية معد تقييم لإرسال توجيهات لوكيل الذكاء الاصطناعي.');
    err.statusCode = 403;
    throw err;
  }

  // Update session model profile if explicitly passed
  const activeProfile: QwenModelProfileId = requestedModelProfile
    ? resolveQwenModelProfile(requestedModelProfile).id
    : session.selected_model_profile === 'qwen-0.5b'
      ? 'qwen-0.5b'
      : 'qwen-4b';

  if (requestedModelProfile && activeProfile !== session.selected_model_profile) {
    session = updateWorkflowSession(sessionId, user, { selected_model_profile: activeProfile });
  }

  const qOption = resolveQwenModelProfile(activeProfile);

  // Fetch recent conversation history (last 8 messages BEFORE saving the new message) for Multi-Turn Memory
  const priorHistoryRows = db
    .prepare(`
      SELECT sender_role, message_text_ar
      FROM rcsa_agent_conversations
      WHERE session_id = ? AND sender_role IN ('USER', 'AGENT')
      ORDER BY created_at DESC, rowid DESC
      LIMIT 8
    `)
    .all(sessionId) as Array<{ sender_role: string; message_text_ar: string }>;

  const multiTurnHistory = priorHistoryRows.reverse().map(row => ({
    role: (row.sender_role === 'AGENT' ? 'assistant' : 'user') as 'user' | 'assistant',
    content: row.message_text_ar.slice(0, 1400),
  }));

  // 1. Save User Message
  const userMsgId = `MSG-U-${Date.now()}`;
  db.prepare(`
    INSERT INTO rcsa_agent_conversations (id, session_id, unit_id, sender_role, message_text_ar, model_profile, created_at)
    VALUES (?, ?, ?, 'USER', ?, ?, datetime('now'))
  `).run(userMsgId, sessionId, session.unit_id, userMessageText, activeProfile);

  // 2. Quietly retrieve background context & citations (never exposed as technical RAG jargon)
  const citations = await searchRelevantCitationsHybrid(sessionId, session.unit_id, userMessageText, qOption.rag_top_k);
  const ragBundle = assembleRagContextBundle(sessionId, session.unit_id);
  const existingState = getAgentSessionState(sessionId, user);
  const learnedPreferences = getLearnedPreferencesForUnit(session.unit_id);

  // 3A. Rule-checked conversational edit & dependency enforcement handler (Deterministic first, then LLM-structured fallback)
  let editOutcome = handleConversationalEditRequest({
    session,
    user,
    userMessageText,
    existingProposals: existingState.proposals,
    ragBundle,
  });

  if (!editOutcome.handled && detectConversationalEditIntent(userMessageText) && existingState.proposals.length > 0) {
    const llmEditOutcome = await handleLlmAssistedProposalEdit({
      session,
      user,
      userMessageText,
      existingProposals: existingState.proposals,
      ragBundle,
      modelProfile: activeProfile,
    });
    if (llmEditOutcome.handled) {
      editOutcome = llmEditOutcome;
    } else {
      editOutcome = {
        handled: true,
        applied: false,
        reply_text_ar:
          `فهمت رغبتك في التعديل، لكن لم يتم تحديد الحقل أو القيمة الجديدة بوضوح لتطبيقها على التوصيات.\n` +
          `يمكنك ذكر الحقل والقيمة الجديدة مباشرة، مثل:\n` +
          `- **عنوان أو وصف المخاطرة:** "عدل عنوان المخاطرة الأولى إلى ..."\n` +
          `- **الأثر المالي أو التكرار:** "غير الأثر المالي إلى 151,000" أو "التكرار كل ربع سنة"\n` +
          `- **الضوابط:** "غير الضابط الأول إلى يدوي ويحتاج إلى تطوير" أو "أضف ضابط كاشف شهري: مراجعة الاستثناءات"\n` +
          `- **الأثر غير المالي:** "عدل السمعة إلى H بسبب شكاوى العملاء"`,
      };
    }
  }

  // 3B. Determine whether query relates to RAG/session vs pure general LLM conversation
  const ragRelevant = isQueryRelatedToRagOrSession({
    userMessageText,
    citations,
    existingProposals: existingState.proposals,
    ragBundle,
  });

  const normMsgPre = normalizeTextForRag(userMessageText);
  const userRequestedRcsaGenerationPre = Boolean(
    !editOutcome.handled &&
      normMsgPre.match(
        /تحليل المستند|تحليل الملف|تحليل كافه|حلل المستند|حلل الملف|حلل ال? ?sop|توليد|استخراج|استخرج|بناء مصفوف|مصفوفه rcsa|اعمل rcsa|المخاطر والضوابط المقترح|اقتراح قائمه المخاطر|اقترح المخاطر|طلع المخاطر|طلع الريسك|المخاطر من الملف|المخاطر من المستند|\b(?:extract|generate|build|create|identify|propose)\s+(?:the\s+)?(?:rcsa|risks?|controls?)\b|\b(?:analyze|analyse)\s+(?:the\s+)?(?:uploaded\s+)?(?:sop|file|files|document|documents)\b|\bgenerate\s+rcsa\b/i
      )
  );
  const totalSessionDocReadableChunksPre = ragBundle.session_documents.reduce(
    (sum, d) => sum + d.chunks.filter((c) => c.content_text && c.content_text.trim().length >= 8).length,
    0
  );

  let agentReplyText = '';
  let effectiveCitations = ragRelevant ? citations : [];

  if (editOutcome.handled) {
    agentReplyText = editOutcome.reply_text_ar;
    effectiveCitations = [];
  } else if (userRequestedRcsaGenerationPre && totalSessionDocReadableChunksPre > 0) {
    // Proposal extraction step below generates the structured reply directly; skip redundant chat LLM call to conserve quota.
    agentReplyText = '';
  } else if (!ragRelevant) {
    // Route 1: Unrelated / General Question -> Pure LLM ONLY (zero RAG excerpts, zero unit/incident/proposal injection)
    const pureLlmSystemPrompt =
      `أنت مساعد ذكي ودود ومتعدد المعارف تجيب على أسئلة المستخدم العامة والعملية مباشرة وبوضوح.\n` +
      `قواعد الإجابة:\n` +
      `1) هذا السؤال خارج نطاق الملفات المرفوعة وبنود التقييم، لذا أجب عليه مباشرة من معرفتك العامة كمساعد ذكي دون محاولة ربطه قسراً بالمخاطر التشغيلية أو تصنيفات البنك.\n` +
      `2) تحدث بأسلوب طبيعي وبسيط ومباشر وبنفس لغة سؤال المستخدم (العربية أو الإنجليزية).\n` +
      `3) لا تذكر إطلاقاً أي مصطلحات تقنية داخلية.`;

    const recentGeneralHistory = multiTurnHistory
      .filter(
        (m) =>
          !m.content.includes('إليك الجزء المتعلق بسؤالك مباشرة من المستندات المرفوعة') &&
          !m.content.includes('تشهد خدمة المحادثة الذكية ضغطاً مؤقتاً') &&
          !m.content.includes('هذا السؤال عام ولا يتعلق بالملفات المرفوعة') &&
          !m.content.includes('The AI chat service is experiencing temporary high demand') &&
          !m.content.includes('This question is outside the uploaded documents')
      )
      .slice(-6);

    const llmRes = await generateAgentAutonomousCompletion(
      [
        { role: 'system', content: pureLlmSystemPrompt },
        ...recentGeneralHistory,
        { role: 'user', content: userMessageText },
      ],
      { modelProfile: activeProfile, fastGeneralChat: true }
    );

    if (llmRes.success) {
      agentReplyText = llmRes.content.trim();
    } else {
      agentReplyText = synthesizeOpenDomainExpertAnswer({
        userQuestion: userMessageText,
        modelProfile: activeProfile,
        ragBundle,
        llmFailureCode: llmRes.code,
      });
    }
    effectiveCitations = [];
  } else {
    // Determine if query needs session-specific context (files/incidents/audits/proposals) or is open-domain methodology
    const normQueryForScope = normalizeTextForRag(userMessageText);
    const needsSessionDataContext = Boolean(
      citations.length > 0 ||
        normQueryForScope.match(
          /ملف|مستند|وثيق|صوره|صور|جدول|مرفوع|داتا|بيانات|توصي|مصفوف|حادث|حوادث|خسار|خساير|تفتيش|فجوه|فجوات|مقارن|سابق|وحد[هة]|\bRSK-|\bCTL-/i
        ) ||
        existingState.proposals.some((p) => {
          const rid = String(p.proposal_data?.risk_id || '').toLowerCase();
          return rid && userMessageText.toLowerCase().includes(rid);
        })
    );

    if (!needsSessionDataContext) {
      // Route 2: Open-domain banking / risk methodology question (0 RAG hits, no session data dump)
      const bankingLlmPrompt =
        `أنت مساعد مصرفي ذكي متخصص في حوكمة وإدارة المخاطر التشغيلية بالبنك الأهلي المصري.\n` +
        `1) أجب بشكل مباشر وبسيط وودود دون جداول ضخمة إلا إذا طلبها المستخدم.\n` +
        `2) لا تذكر إطلاقاً أي مصطلحات تقنية مثل RAG أو BM25 أو RRF.\n` +
        `3) سلّم الأثر المالي الرسمي في البنك مكوّن دائماً من 5 درجات منفصلة (ولا تدمج VH وC أبداً): L (منخفض: حتى 150,000 ج.م)، M (متوسط: 150,001–500,000 ج.م)، H (كبير: 500,001–1,500,000 ج.م)، VH (كبير جداً: 1,500,001–3,000,000 ج.م)، C (كارثي: أكثر من 3,000,000 ج.م).\n` +
        `4) المخاطرة الرئيسية (Key Risk) تكون (yes) إذا تحقّق أحد المعايير الثلاثة: (أ) وقوعها في المنطقة الحرجة بمصفوفة المخاطر 5×5 أو أثر متبقي ضمن H أو VH أو C، (ب) كونها من المخاطر الأكثر تكرارية أو ذات تأثير مالي كبير (أكثر من 500,000 ج.م: H أو VH أو C)، (ج) إخفاق الضوابط الرئيسية المؤدي لخسائر مالية كبيرة (High Severity) أو أثر غير مالي H أو VH أو C.\n` +
        `5) أجب بنفس لغة سؤال المستخدم.`;

      const llmRes = await generateAgentAutonomousCompletion(
        [
          { role: 'system', content: bankingLlmPrompt },
          ...multiTurnHistory,
          { role: 'user', content: userMessageText },
        ],
        { modelProfile: activeProfile }
      );

      if (llmRes.success) {
        agentReplyText = llmRes.content.trim();
      } else {
        agentReplyText = synthesizeOpenDomainExpertAnswer({
          userQuestion: userMessageText,
          modelProfile: activeProfile,
          ragBundle,
          llmFailureCode: llmRes.code,
        });
      }
      effectiveCitations = [];
    } else {
      // Route 3: Grounded RAG / Session Data Q&A
      const activeProposalsSummary =
        existingState.proposals.length > 0
          ? `\nالتوصيات الحالية بالجلسة (${existingState.proposals.length}):\n` +
            existingState.proposals
              .slice(0, 8)
              .map(
                (p, idx) =>
                  `${idx + 1}. [${p.proposal_data?.risk_id || p.id}] ${p.proposal_data?.risk_title_ar || ''}: الأثر الفردي=${Number(p.proposal_data?.financial_impact_amount || 0).toLocaleString()} ج.م | RRF=${Math.round(Number(p.proposal_data?.effective_max_rrf || 0) * 100)}% | المتبقي=${p.proposal_data?.residual_rating || '-'} | KeyRisk=${p.proposal_data?.key_risk === 'YES' ? 'yes' : 'no'}`
              )
              .join('\n')
          : '';

      const promptContextText = `
الوحدة التنظيمية: ${session.unit.name_ar} (${session.unit.code})
نمط التقييم: ${session.workflow_mode === 'NEW' ? 'تقييم جديد' : 'تحديث تقييم قائم'}${activeProposalsSummary}${learnedPreferences ? `\n\nتفضيلات وتعديلات سابقة من المستخدمين لهذه الوحدة:\n${learnedPreferences}` : ''}
${
  citations.length > 0
    ? `\nمقتطفات ذات صلة من ملفات الجلسة (استخرج منها الجزء المطلوب فقط):\n${citations.slice(0, 4).map((c, idx) => `[${idx + 1}] ${c.title_ar} (${c.section_title || 'مقطع'}):\n"${c.quote_text}"`).join('\n\n')}`
    : ''
}
${ragBundle.incidents.length > 0 ? `\nأبرز الحوادث التاريخية:\n${ragBundle.incidents.slice(0, 3).map(inc => `- [${inc.id}] ${inc.description}: ${Number(inc.loss_amount_egp || 0).toLocaleString()} ج.م`).join('\n')}` : ''}
${ragBundle.audit_findings.length > 0 ? `\nأبرز ملاحظات التفتيش:\n${ragBundle.audit_findings.slice(0, 3).map(af => `- ${af.title_ar}: ${af.details_ar}`).join('\n')}` : ''}
      `.trim();

      const systemPrompt =
        `أنت مساعد مصرفي ذكي لإدارة المخاطر التشغيلية بالبنك الأهلي المصري.\n` +
        `قواعد الأسلوب الإلزامية:\n` +
        `1) تحدث بشكل طبيعي وودود وبسيط مثل أي شات بوت احترافي، ولا تذكر إطلاقاً مصطلحات تقنية مثل "RAG" أو "فهرس RAG" أو "BM25" أو "RRF k=60" أو "الاستدلال المفتوح" في ردك للمستخدم.\n` +
        `2) عندما يسأل المستخدم سؤالاً أو يطلب توضيحاً، أجب باختصار ووضوح في نقاط بسيطة أو فقرة مباشرة، ولا تعرض جداول ضخمة أبداً إلا إذا طلب المستخدم جدولاً صراحةً.\n` +
        `3) عند الإجابة من الملفات المرفوعة، اجلب الجزء أو الرقم المحدد الذي يحتاجه السؤال فقط دون سرد الملفات كلها.\n` +
        `4) سلّم الأثر المالي الرسمي مكوّن من 5 درجات منفصلة دائماً (ولا تدمج VH مع C أبداً): L (منخفض: حتى 150,000 ج.م)، M (متوسط: 150,001–500,000 ج.م)، H (كبير: 500,001–1,500,000 ج.م)، VH (كبير جداً: 1,500,001–3,000,000 ج.م)، C (كارثي: أكثر من 3,000,000 ج.م).\n` +
        `5) المخاطرة الرئيسية (Key Risk) تُحتسب دائماً كـ (yes) إذا تحقّق أحد المعايير الثلاثة: (أ) وقوعها في المنطقة الحرجة بمصفوفة المخاطر 5×5 أو أثر متبقي ضمن H أو VH أو C، (ب) كونها من المخاطر الأكثر تكرارية أو ذات تأثير مالي كبير (أكثر من 500,000 ج.م: H أو VH أو C)، (ج) إخفاق الضوابط الرئيسية المؤدي لخسائر مالية كبيرة (High Severity) أو أثر غير مالي H أو VH أو C، و(no) فيما عدا ذلك.\n` +
        `6) أجب بنفس لغة سؤال المستخدم (العربية أو الإنجليزية).\n` +
        `7) التزم التزاماً صارماً بمجال وحدة (${session.unit.name_ar}) ومستنداتها المرفوعة فقط، ويُمنع ذكر أي مخاطر تخص التحويلات أو السويفت أو وحدات أخرى ما لم ترد صراحةً في مستندات هذه الوحدة.`;

      const llmRes = await generateAgentAutonomousCompletion(
        [
          { role: 'system', content: systemPrompt },
          ...multiTurnHistory,
          { role: 'user', content: `${promptContextText ? `البيانات المتاحة:\n${promptContextText}\n\n` : ''}سؤال المستخدم: ${userMessageText}` },
        ],
        { modelProfile: activeProfile }
      );

      if (llmRes.success) {
        agentReplyText = llmRes.content.trim();
      } else {
        agentReplyText = synthesizeQwenGroundedRagAnswer({
          userQuestion: userMessageText,
          modelProfile: activeProfile,
          ragBundle,
          citations,
          workflowMode: session.workflow_mode,
        });
      }
    }
  }

  // 4. Generate High-Accuracy RCSA Proposals strictly from the selected Business Unit's uploaded files
  const normMsg = normalizeTextForRag(userMessageText);
  const userIsEnglishMsg =
    /[a-zA-Z]{4,}/.test(userMessageText) && !/[\u0600-\u06FF]/.test(userMessageText);
  const userRequestedRcsaGeneration = Boolean(
    !editOutcome.handled &&
      normMsg.match(
        /تحليل المستند|تحليل الملف|تحليل كافه|حلل المستند|حلل الملف|حلل ال? ?sop|توليد|استخراج|استخرج|بناء مصفوف|مصفوفه rcsa|اعمل rcsa|المخاطر والضوابط المقترح|اقتراح قائمه المخاطر|اقترح المخاطر|طلع المخاطر|طلع الريسك|المخاطر من الملف|المخاطر من المستند|\b(?:extract|generate|build|create|identify|propose)\s+(?:the\s+)?(?:rcsa|risks?|controls?)\b|\b(?:analyze|analyse)\s+(?:the\s+)?(?:uploaded\s+)?(?:sop|file|files|document|documents)\b|\bgenerate\s+rcsa\b/i
      )
  );
  const totalSessionDocReadableChunks = ragBundle.session_documents.reduce(
    (sum, d) => sum + d.chunks.filter((c) => c.content_text && c.content_text.trim().length >= 8).length,
    0
  );
  const hasNonMethodologyCitation = citations.some((c) => c.doc_type !== 'BANK_METHODOLOGY');
  const isPureQuestion = Boolean(
    !userRequestedRcsaGeneration &&
      (/[؟?]/.test(userMessageText) ||
        normMsg.match(/^(?:ما|ماذا|هل|كيف|لماذا|ليه|ايه|إيه|ممكن توضح|اشرح|وضح|تصنيف|معايير|مؤشرات|what|which|who|where|when|why|how|explain|clarify|summarize)\b/i))
  );

  let generatedProposals: Array<{
    type: 'RISK' | 'CONTROL' | 'CLARIFICATION' | 'CHANGE_RECOMMENDATION';
    data: any;
    citations: CitationReference[];
  }> = [];

  if (!editOutcome.handled && userRequestedRcsaGeneration && totalSessionDocReadableChunks === 0) {
    agentReplyText = userIsEnglishMsg
      ? `No readable files have been uploaded yet for **${session.unit.name_ar}**. Please upload this unit's SOP or supporting document (PDF, Word, Excel, TXT, or image) first, and I will extract risks and controls strictly from the uploaded files only.`
      : `لا توجد ملفات أو نصوص مقروءة مرفوعة حالياً لوحدة **${session.unit.name_ar}** لاستخراج المخاطر منها.\nيرجى رفع مستندات هذه الوحدة (PDF أو Word أو Excel أو صورة) أولاً، وسأستخرج المخاطر والضوابط من ملفات هذه الوحدة فقط.`;
    effectiveCitations = [];
  } else if (
    !editOutcome.handled &&
    totalSessionDocReadableChunks > 0 &&
    (userRequestedRcsaGeneration || (ragRelevant && existingState.proposals.length === 0 && hasNonMethodologyCitation && !isPureQuestion))
  ) {
    generatedProposals = await buildHighPrecisionRcsaProposals({
      session,
      ragBundle,
      modelProfile: activeProfile,
      existingProposals: existingState.proposals,
    });
    if (generatedProposals.length > 0 && userRequestedRcsaGeneration) {
      const fileNames = ragBundle.session_documents.map((d) => d.title_ar).join(userIsEnglishMsg ? ', ' : '، ');
      const confirmedCount = generatedProposals.filter((p) => (p.data?.confidence_level || 'CONFIRMED') === 'CONFIRMED').length;
      const suspectedCount = generatedProposals.length - confirmedCount;
      agentReplyText = userIsEnglishMsg
        ? `Extracted **${generatedProposals.length}** operational risks (**${confirmedCount} Confirmed** · **${suspectedCount} Suspected**) strictly from the uploaded file(s) for **${session.unit.name_ar}** (${fileNames}):\n` +
          generatedProposals
            .map((p, i) => {
              const pct = Number(p.data?.confidence_score_pct ?? 85);
              const lvl = p.data?.confidence_level === 'SUSPECTED' ? 'Suspected' : 'Confirmed';
              return `${i + 1}. **${p.data.risk_title_ar || p.data.process_name_ar}** (${p.data.risk_id}) — ${lvl} (${pct}%)`;
            })
            .join('\n')
        : `تم استخراج **${generatedProposals.length}** مخاطر تشغيلية وضوابطها الرقابية (**${confirmedCount} مؤكدة** · **${suspectedCount} مشتبه بها**) من ملفات وحدة **${session.unit.name_ar}** (${fileNames}) فقط:\n` +
          generatedProposals
            .map((p, i) => {
              const pct = Number(p.data?.confidence_score_pct ?? 85);
              const lvl = p.data?.confidence_level === 'SUSPECTED' ? 'مشتبه فيها' : 'مؤكدة';
              return `${i + 1}. **${p.data.risk_title_ar || p.data.process_name_ar}** (${p.data.risk_id}) — ${lvl} (نسبة التأكد: ${pct}%)`;
            })
            .join('\n');
    } else if (!agentReplyText && userRequestedRcsaGeneration) {
      agentReplyText = userIsEnglishMsg
        ? existingState.proposals.length > 0
          ? `All readable sections from the current files for **${session.unit.name_ar}** have already been extracted into **${existingState.proposals.length}** existing proposals. Upload additional files or request edits to any existing proposal.`
          : `No new operational risks could be extracted from the current files for **${session.unit.name_ar}**. Please ensure the uploaded documents contain clear process steps or controls.`
        : existingState.proposals.length > 0
          ? `تم استخراج كافة المخاطر المتاحة من الملفات الحالية لوحدة **${session.unit.name_ar}** مسبقاً (**${existingState.proposals.length}** توصيات قائمة). يمكنك رفع ملفات إضافية أو طلب تعديل أي توصية مباشرة.`
          : `لم يتم العثور على مخاطر إضافية قابلة للاستخراج من الملفات الحالية لوحدة **${session.unit.name_ar}**. يرجى التأكد من احتواء المستندات على إجراءات أو ضوابط واضحة.`;
    }
  }

  // 5. Save Agent Reply Message into Conversation
  const agentMsgId = `MSG-A-${Date.now()}`;
  db.prepare(`
    INSERT INTO rcsa_agent_conversations (id, session_id, unit_id, sender_role, message_text_ar, model_profile, citations_json, created_at)
    VALUES (?, ?, ?, 'AGENT', ?, ?, ?, datetime('now'))
  `).run(
    agentMsgId,
    sessionId,
    session.unit_id,
    agentReplyText,
    activeProfile,
    JSON.stringify(effectiveCitations)
  );

  // 6. Save Proposals and Insert Explicit Financial Input Clarifications Directly into Conversation
  if (generatedProposals.length > 0) {
    runInTransaction(() => {
      for (const prop of generatedProposals) {
        const propId = `PROP-${Date.now()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
        db.prepare(`
          INSERT INTO rcsa_agent_proposals (id, session_id, unit_id, proposal_type, proposal_data_json, citations_json, status, created_at)
          VALUES (?, ?, ?, ?, ?, ?, 'PROPOSED', datetime('now'))
        `).run(
          propId,
          sessionId,
          session.unit_id,
          prop.type,
          JSON.stringify(prop.data),
          JSON.stringify(prop.citations)
        );

        const clarifId = `CLAR-${Date.now()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
        const questionText = `يرجى اختيار أو تأكيد قيمة الأثر المالي الفردي التقديري بالجنيه المصري (EGP) للمخاطرة المقترحة (${prop.data.risk_id}: ${prop.data.risk_title_ar})، مع المبرر المرجعي:`;
        const optionsList = [
          `تأكيد ${Number(prop.data.financial_impact_amount || OFFICIAL_FINANCIAL_ANCHORS_EGP.M).toLocaleString()} ج.م (القيمة المرجعية المعتمدة)`,
          '50,000 ج.م (تأثير مالي منخفض — شريحة L)',
          '151,000 ج.م (تأثير مالي متوسط — شريحة M)',
          '501,000 ج.م (تأثير مالي كبير — شريحة H)',
          '1,501,000 ج.م (تأثير مالي كبير جداً — شريحة VH)',
        ];

        db.prepare(`
          INSERT INTO rcsa_agent_clarifications (id, session_id, proposal_id, field_name, question_ar, options_json, created_at)
          VALUES (?, ?, ?, 'financial_impact_amount', ?, ?, datetime('now'))
        `).run(clarifId, sessionId, propId, questionText, JSON.stringify(optionsList));

        const clarifMsgId = `MSG-A-CLAR-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`;
        db.prepare(`
          INSERT INTO rcsa_agent_conversations (id, session_id, unit_id, sender_role, message_text_ar, model_profile, citations_json, created_at)
          VALUES (?, ?, ?, 'AGENT', ?, ?, ?, datetime('now'))
        `).run(
          clarifMsgId,
          sessionId,
          session.unit_id,
          questionText,
          activeProfile,
          JSON.stringify(prop.citations)
        );
      }
    });
  }

  return getAgentSessionState(sessionId, user);
}

export function decideAgentProposal(
  sessionId: string,
  proposalId: string,
  user: User,
  decision: 'ACCEPT' | 'REJECT' | 'MODIFIED_ACCEPTED',
  modifiedData?: any,
  notes?: string
) {
  const session = getWorkflowSession(sessionId, user);
  if (!isUserAuthorizedForBU(user, session.unit_id, ['MAKER', 'RISK_ADMIN'])) {
    const err: any = new Error('غير مصرح: يلزم توفر صلاحية معد تقييم لاتخاذ قرارات القبول والرفض.');
    err.statusCode = 403;
    throw err;
  }

  const propRow = db
    .prepare('SELECT * FROM rcsa_agent_proposals WHERE id = ? AND session_id = ?')
    .get(proposalId, sessionId) as any;
  if (!propRow) {
    const err: any = new Error('المقترح المحدد غير موجود بالجلسة.');
    err.statusCode = 404;
    throw err;
  }

  let originalData: any = {};
  try {
    originalData = JSON.parse(propRow.proposal_data_json || '{}');
  } catch {
    originalData = {};
  }
  let finalData: any = { ...originalData };
  if (modifiedData && typeof modifiedData === 'object') {
    for (const field of ['risk_title_ar', 'description_ar', 'financial_impact_amount', 'inherent_frequency_text', 'process_name_ar', 'strategic_objective_ar', 'corrective_action_ar']) {
      if (modifiedData[field] !== undefined && String(modifiedData[field]) !== String(originalData[field] ?? '')) {
        recordAgentEditFeedback({
          unitId: session.unit_id,
          sessionId,
          proposalId,
          riskId: originalData.risk_id,
          fieldName: field,
          aiOriginalValue: originalData[field],
          userCorrectedValue: modifiedData[field],
          rationaleAr: notes || 'تعديل مباشر من بطاقة التوصية',
          createdBy: user.employee_id,
        });
      }
    }
    const mergedData: any = {
      ...originalData,
      ...modifiedData,
    };
    if (modifiedData.description_ar !== undefined) {
      mergedData.risk_description_ar = modifiedData.description_ar;
    }
    if (modifiedData.corrective_action_ar !== undefined) {
      mergedData.phase2c_inputs = {
        ...(originalData.phase2c_inputs || {}),
        corrective_action: modifiedData.corrective_action_ar,
      };
    }
    finalData = enrichProposalWithPythonCalculation(session.unit_id, mergedData);
  }

  const decStr = String(decision);
  let dbStatus: 'ACCEPTED' | 'REJECTED' | 'MODIFIED_ACCEPTED' = 'ACCEPTED';
  if (decStr === 'ACCEPT' || decStr === 'ACCEPTED') dbStatus = 'ACCEPTED';
  else if (decStr === 'REJECT' || decStr === 'REJECTED') dbStatus = 'REJECTED';
  else if (decStr === 'MODIFIED_ACCEPTED') dbStatus = 'MODIFIED_ACCEPTED';

  runInTransaction(() => {
    db.prepare(`
      UPDATE rcsa_agent_proposals 
      SET status = ?, proposal_data_json = ?, user_decision_notes = ?, decided_by = ?, decided_at = datetime('now')
      WHERE id = ?
    `).run(dbStatus, JSON.stringify(finalData), notes || null, user.employee_id, proposalId);

    if (dbStatus === 'ACCEPTED' || dbStatus === 'MODIFIED_ACCEPTED') {
      const currentCandidates = [...(session.candidate_risks || [])];
      const existingIdx = currentCandidates.findIndex(r => r.risk_id === finalData.risk_id);

      if (existingIdx >= 0) {
        currentCandidates[existingIdx] = finalData;
      } else {
        currentCandidates.push(finalData);
      }

      updateWorkflowSession(sessionId, user, {
        candidate_risks: currentCandidates,
      });

      logAuditEvent({
        userId: user.employee_id,
        userRole: user.roles[0]?.role || 'MAKER',
        unitId: session.unit_id,
        entityType: 'AGENT_PROPOSAL',
        entityId: proposalId,
        action: 'ACCEPT_AGENT_PROPOSAL',
        afterState: finalData,
        changeSummary: `قبول توصية الذكاء الاصطناعي للمخاطرة ${finalData.risk_id || proposalId} وإدراجها في مسودة الجلسة`,
      });
    }
  });

  return getAgentSessionState(sessionId, user);
}

export function acceptAllPendingProposals(sessionId: string, user: User) {
  const session = getWorkflowSession(sessionId, user);
  if (!isUserAuthorizedForBU(user, session.unit_id, ['MAKER', 'RISK_ADMIN'])) {
    const err: any = new Error('غير مصرح: يلزم توفر صلاحية معد تقييم لاتخاذ قرارات القبول.');
    err.statusCode = 403;
    throw err;
  }

  const pendingRows = db
    .prepare("SELECT * FROM rcsa_agent_proposals WHERE session_id = ? AND status = 'PROPOSED'")
    .all(sessionId) as any[];

  for (const row of pendingRows) {
    decideAgentProposal(sessionId, row.id, user, 'ACCEPT');
  }

  return getAgentSessionState(sessionId, user);
}

export function answerAgentClarification(
  sessionId: string,
  clarificationId: string,
  user: User,
  answerText: string
) {
  const session = getWorkflowSession(sessionId, user);
  if (!isUserAuthorizedForBU(user, session.unit_id, ['MAKER', 'RISK_ADMIN'])) {
    const err: any = new Error('غير مصرح: يلزم توفر صلاحية معد تقييم لاستيفاء استفسارات الذكاء الاصطناعي.');
    err.statusCode = 403;
    throw err;
  }

  const clarif = db
    .prepare('SELECT * FROM rcsa_agent_clarifications WHERE id = ? AND session_id = ?')
    .get(clarificationId, sessionId) as any;
  if (!clarif) {
    const err: any = new Error('الاستفسار المحدد غير موجود.');
    err.statusCode = 404;
    throw err;
  }

  runInTransaction(() => {
    db.prepare(`
      UPDATE rcsa_agent_clarifications 
      SET user_answer_ar = ?, answered_by = ?, answered_at = datetime('now') 
      WHERE id = ?
    `).run(answerText, user.employee_id, clarificationId);

    const userMsgId = `MSG-U-CLAR-${Date.now()}`;
    db.prepare(`
      INSERT INTO rcsa_agent_conversations (id, session_id, unit_id, sender_role, message_text_ar, model_profile, created_at)
      VALUES (?, ?, ?, 'USER', ?, ?, datetime('now'))
    `).run(userMsgId, sessionId, session.unit_id, `إجابة الاستفسار: ${answerText}`, session.selected_model_profile);

    if (clarif.proposal_id) {
      const prop = db
        .prepare('SELECT * FROM rcsa_agent_proposals WHERE id = ?')
        .get(clarif.proposal_id) as any;
      if (prop) {
        let pData: any = {};
        try {
          pData = JSON.parse(prop.proposal_data_json || '{}');
        } catch {
          pData = {};
        }

        if (
          clarif.field_name === 'financial_impact_amount' ||
          clarif.field_name === 'individual_financial_impact'
        ) {
          const cleanDigits = answerText.replace(/[^\d]/g, '');
          let parsedVal = cleanDigits ? parseInt(cleanDigits, 10) : 0;

          if (!parsedVal || parsedVal <= 0) {
            if (answerText.includes('منخفض') || answerText.includes('L')) parsedVal = OFFICIAL_FINANCIAL_ANCHORS_EGP.L;
            else if (answerText.includes('متوسط') || answerText.includes('M')) parsedVal = OFFICIAL_FINANCIAL_ANCHORS_EGP.M;
            else if (answerText.includes('كبير جداً') || answerText.includes('VH')) parsedVal = OFFICIAL_FINANCIAL_ANCHORS_EGP.VH;
            else if (answerText.includes('كبير') || answerText.includes('مرتفع') || answerText.includes('H')) parsedVal = OFFICIAL_FINANCIAL_ANCHORS_EGP.H;
            else parsedVal = pData.financial_impact_amount || OFFICIAL_FINANCIAL_ANCHORS_EGP.M;
          }

          pData.financial_impact_amount = parsedVal;
          pData.single_incident_max_loss = parsedVal;
          pData.financial_impact_justification = `تم الاعتماد وتأكيد القيمة الموثقة من قِبل الموظف المصرفي: ${Number(parsedVal).toLocaleString()} ج.م`;
          pData.expected_annual_loss = parsedVal * (pData.frequency_multiplier || 1);
          pData.expected_loss_egp = pData.expected_annual_loss;
          pData.clarification_status = 'CONFIRMED';

          pData = enrichProposalWithPythonCalculation(session.unit_id, pData);
        }

        db.prepare('UPDATE rcsa_agent_proposals SET proposal_data_json = ? WHERE id = ?').run(
          JSON.stringify(pData),
          clarif.proposal_id
        );

        if (prop.status === 'ACCEPTED' || prop.status === 'MODIFIED_ACCEPTED') {
          const currentCandidates = [...(session.candidate_risks || [])];
          const cIdx = currentCandidates.findIndex(r => r.risk_id === pData.risk_id);
          if (cIdx >= 0) {
            currentCandidates[cIdx] = pData;
            updateWorkflowSession(sessionId, user, { candidate_risks: currentCandidates });
          }
        }
      }
    }

    const agentConfirmId = `MSG-A-CONF-${Date.now()}`;
    const confirmText = `شكرًا لك. تم تسجيل إجابتك ("${answerText}") وإعادة احتساب الأثر المالي والرقابي وتحديث التقييم المقترح بنجاح.`;
    db.prepare(`
      INSERT INTO rcsa_agent_conversations (id, session_id, unit_id, sender_role, message_text_ar, model_profile, created_at)
      VALUES (?, ?, ?, 'AGENT', ?, ?, datetime('now'))
    `).run(agentConfirmId, sessionId, session.unit_id, confirmText, session.selected_model_profile);
  });

  return getAgentSessionState(sessionId, user);
}

export function clearAgentSessionMessages(sessionId: string, user: User) {
  const session = getWorkflowSession(sessionId, user);
  if (!isUserAuthorizedForBU(user, session.unit_id, ['MAKER', 'CHECKER', 'RISK_ADMIN', 'AUDITOR'])) {
    const err: any = new Error('غير مصرح: لا تملك صلاحية مسح محادثات هذه الوحدة.');
    err.statusCode = 403;
    throw err;
  }

  runInTransaction(() => {
    db.prepare('DELETE FROM rcsa_agent_conversations WHERE session_id = ?').run(sessionId);
    db.prepare('DELETE FROM rcsa_agent_clarifications WHERE session_id = ?').run(sessionId);
    db.prepare('DELETE FROM rcsa_agent_proposals WHERE session_id = ?').run(sessionId);
    db.prepare("UPDATE rcsa_workflow_sessions SET candidate_risks_json = '[]' WHERE id = ?").run(sessionId);
    logAuditEvent({
      userId: user.employee_id,
      userRole: user.roles[0]?.role || 'MAKER',
      unitId: session.unit_id,
      entityType: 'AGENT_SESSION',
      entityId: sessionId,
      action: 'CLEAR_MESSAGES',
      beforeState: null,
      afterState: null,
      changeSummary: `مسح محادثات ورسائل وتوصيات الجلسة ${sessionId} بواسطة ${user.full_name}`,
    });
  });

  return getAgentSessionState(sessionId, user);
}

export function clearAllAgentMessages(user: User, unitId?: string) {
  if (unitId && !isUserAuthorizedForBU(user, unitId, ['MAKER', 'CHECKER', 'RISK_ADMIN', 'AUDITOR'])) {
    const err: any = new Error('غير مصرح: لا تملك صلاحية مسح محادثات هذه الوحدة.');
    err.statusCode = 403;
    throw err;
  }

  runInTransaction(() => {
    if (unitId) {
      db.prepare(`
        DELETE FROM rcsa_agent_conversations 
        WHERE session_id IN (SELECT id FROM rcsa_workflow_sessions WHERE unit_id = ?)
      `).run(unitId);
      db.prepare(`
        DELETE FROM rcsa_agent_clarifications 
        WHERE session_id IN (SELECT id FROM rcsa_workflow_sessions WHERE unit_id = ?)
      `).run(unitId);
      db.prepare(`
        DELETE FROM rcsa_agent_proposals 
        WHERE session_id IN (SELECT id FROM rcsa_workflow_sessions WHERE unit_id = ?)
      `).run(unitId);
      db.prepare(`
        UPDATE rcsa_workflow_sessions SET candidate_risks_json = '[]' WHERE unit_id = ?
      `).run(unitId);
    } else {
      db.prepare('DELETE FROM rcsa_agent_conversations').run();
      db.prepare('DELETE FROM rcsa_agent_clarifications').run();
      db.prepare('DELETE FROM rcsa_agent_proposals').run();
      db.prepare("UPDATE rcsa_workflow_sessions SET candidate_risks_json = '[]'").run();
    }
    logAuditEvent({
      userId: user.employee_id,
      userRole: user.roles[0]?.role || 'MAKER',
      unitId: unitId || 'GLOBAL',
      entityType: 'AGENT_SESSION',
      entityId: 'ALL',
      action: 'CLEAR_ALL_CHAT',
      beforeState: null,
      afterState: null,
      changeSummary: `مسح سجل كافة المحادثات القديمة في المنصة بواسطة ${user.full_name}`,
    });
  });

  return { success: true, message: 'تم مسح كافة سجلات المحادثات القديمة بنجاح.' };
}

export function applyAllAcceptedProposalsToDraft(sessionId: string, user: User) {
  const session = getWorkflowSession(sessionId, user);
  if (!isUserAuthorizedForBU(user, session.unit_id, ['MAKER', 'RISK_ADMIN'])) {
    const err: any = new Error('غير مصرح: يلزم توفر صلاحية معد تقييم لحفظ واعتماد مسودة التقييم.');
    err.statusCode = 403;
    throw err;
  }

  if ((session.candidate_risks || []).length === 0) {
    const err: any = new Error('لا توجد مخاطر مقبولة في مسودة الجلسة لإنشاء التقييم.');
    err.statusCode = 400;
    throw err;
  }

  const state = createGuidedAssessmentDraft({
    unitId: session.unit_id,
    user,
    title: session.session_title,
    candidateRisks: session.candidate_risks,
  });

  updateWorkflowSession(sessionId, user, {
    draft_assessment_id: state.assessment?.id,
    current_step: 6,
  });

  return {
    success: true,
    assessment: state.assessment,
    state,
  };
}

/**
 * Extract candidate risks and controls directly from uploaded session/unit documents (e.g. a single SOP file)
 * for Guided Assessment Setup (Steps 3-4) without requiring historical baseline data.
 */
export async function extractGuidedCandidateRisksFromDocuments(params: {
  unitId: string;
  user: User;
  sessionId?: string | null;
  modelProfile?: string;
}): Promise<{
  success: boolean;
  extracted_count: number;
  documents_count: number;
  candidate_risks: any[];
  message_ar: string;
}> {
  const { unitId, user, sessionId, modelProfile } = params;
  if (!isUserAuthorizedForBU(user, unitId, ['MAKER', 'RISK_ADMIN'])) {
    const err: any = new Error('غير مصرح باستخراج المخاطر لهذه الوحدة التنظيمية.');
    err.statusCode = 403;
    throw err;
  }

  const unitRow = db.prepare('SELECT id, code, name_ar, name_en FROM business_units WHERE id = ?').get(unitId) as any;
  if (!unitRow) {
    const err: any = new Error(`الوحدة التنظيمية (${unitId}) غير موجودة.`);
    err.statusCode = 404;
    throw err;
  }

  const activeProfile: QwenModelProfileId = modelProfile
    ? resolveQwenModelProfile(modelProfile).id
    : 'qwen-4b';

  let sessionObj: any;
  if (sessionId) {
    sessionObj = getWorkflowSession(sessionId, user);
    if (sessionObj.unit_id !== unitId) {
      const err: any = new Error('الجلسة المحددة لا تتبع هذه الوحدة التنظيمية.');
      err.statusCode = 403;
      throw err;
    }
  } else {
    sessionObj = {
      id: '',
      unit_id: unitId,
      workflow_mode: 'NEW',
      selected_model_profile: activeProfile,
      unit: {
        id: unitRow.id,
        code: unitRow.code,
        name_ar: unitRow.name_ar,
      },
    };
  }

  const ragBundle = assembleRagContextBundle(sessionObj.id || '', unitId);
  const totalReadableChunks = ragBundle.session_documents.reduce(
    (sum, doc) => sum + doc.chunks.filter((c) => c.content_text && c.content_text.trim().length >= 8).length,
    0
  );

  if (totalReadableChunks === 0) {
    return {
      success: true,
      extracted_count: 0,
      documents_count: ragBundle.session_documents.length,
      candidate_risks: [],
      message_ar: `لا توجد نصوص مقروءة في ملفات وحدة (${unitRow.name_ar}) حالياً. يرجى رفع ملف SOP أو مستند داعم قابل للقراءة أولاً.`,
    };
  }

  const proposals = await buildHighPrecisionRcsaProposals({
    session: sessionObj,
    ragBundle,
    modelProfile: activeProfile,
    existingProposals: [],
  });

  const designUiMap: Record<string, string> = {
    PREVENTIVE: 'Preventive',
    DETECTIVE: 'Detective',
    CORRECTIVE: 'Corrective',
  };
  const autoUiMap: Record<string, string> = {
    AUTOMATED: 'Automated',
    SEMI_AUTOMATED: 'Semi-Automated',
    MANUAL: 'Manual',
  };
  const freqMultToScore = (mult?: number, freqText?: string): number => {
    if (mult !== undefined && mult !== null) {
      if (mult <= 0.5) return 1;
      if (mult <= 1) return 2;
      if (mult <= 2) return 3;
      if (mult <= 4) return 4;
      return 5;
    }
    const ft = String(freqText || '');
    if (ft.includes('سنتان')) return 1;
    if (ft.includes('نصف')) return 3;
    if (ft.includes('ربع')) return 4;
    if (ft.includes('شهر')) return 5;
    return 2;
  };

  const candidateRisks = proposals.map((prop) => {
    const d = prop.data || {};
    const controlsUi = (Array.isArray(d.controls) ? d.controls : []).map((c: any) => ({
      control_id: c.control_id,
      control_name_ar: c.control_name_ar,
      description_ar: c.description_ar || '',
      design_classification:
        designUiMap[String(c.design_classification || '').toUpperCase()] || c.design_classification || 'Preventive',
      automation_level:
        autoUiMap[String(c.automation_level || '').toUpperCase()] || c.automation_level || 'Manual',
      implementation_status: c.implementation_status || 'IMPLEMENTED',
      scope_relevance: c.scope_relevance || 'ELIGIBLE',
      effectiveness_raw: c.effectiveness_raw || 'ضابط رقابي فعال',
      control_owner: c.control_owner || 'السلطة الإشرافية',
      control_frequency_raw: c.control_frequency_raw || 'Daily\nيومياً',
    }));

    return {
      risk_id: d.risk_id,
      process_name_ar: d.process_name_ar || unitRow.name_ar,
      subprocess_name_ar: d.risk_library_name_ar || d.risk_title_ar || '',
      risk_title_ar: d.risk_title_ar || d.process_name_ar || d.risk_id,
      description_ar: d.description_ar || '',
      strategic_objective_ar: d.strategic_objective_ar || OFFICIAL_NBE_STRATEGIC_OBJECTIVES[3],
      expected_loss_egp: d.financial_impact_amount ?? d.single_incident_max_loss ?? OFFICIAL_FINANCIAL_ANCHORS_EGP.M,
      frequency_score: freqMultToScore(d.frequency_multiplier, d.inherent_frequency_text),
      inherent_frequency_text: d.inherent_frequency_text || 'مرة واحدة كل سنة',
      loss_Notes_ar: d.financial_impact_justification || '',
      frequency_notes_ar: d.frequency_justification || '',
      taxonomy_l1_id: d.taxonomy_l1_id,
      taxonomy_l1_ar: d.taxonomy_l1_ar,
      taxonomy_l2_id: d.taxonomy_l2_id,
      taxonomy_l2_ar: d.taxonomy_l2_ar,
      taxonomy_l3_id: d.taxonomy_l3_id,
      taxonomy_l3_ar: d.taxonomy_l3_ar,
      taxonomy_rationale_ar: d.taxonomy_rationale_ar,
      acceptance_rationale_ar: d.acceptance_rationale_ar || '',
      corrective_action_ar: d.corrective_action_ar || '',
      confidence_score_pct: d.confidence_score_pct ?? 85,
      confidence_level: d.confidence_level || 'CONFIRMED',
      confidence_reason_ar: d.confidence_reason_ar || '',
      phase2c_inputs: d.phase2c_inputs,
      citations: prop.citations || [],
      controls: controlsUi,
    };
  });

  if (sessionId && candidateRisks.length > 0) {
    updateWorkflowSession(sessionId, user, {
      candidate_risks: candidateRisks,
    });
  }

  const confirmedCount = candidateRisks.filter((r) => (r.confidence_level || 'CONFIRMED') === 'CONFIRMED').length;
  const suspectedCount = candidateRisks.length - confirmedCount;

  return {
    success: true,
    extracted_count: candidateRisks.length,
    documents_count: ragBundle.session_documents.length,
    candidate_risks: candidateRisks,
    message_ar:
      candidateRisks.length > 0
        ? `تم استخراج ${candidateRisks.length} مخاطر تشغيلية (${confirmedCount} مؤكدة · ${suspectedCount} مشتبه بها) وضوابطها الرقابية من ملفات وحدة (${unitRow.name_ar}) المرفوعة بنجاح.`
        : `تعذر استخراج مخاطر مهيكلة من الملفات الحالية لوحدة (${unitRow.name_ar}).`,
  };
}

