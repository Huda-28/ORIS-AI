import fs from 'fs';
import path from 'path';

const RANK: Record<string, number> = { L: 1, M: 2, H: 3, VH: 4, C: 5 };
const NFI_DIMENSIONS = ['service', 'reputation', 'regulatory', 'legal'] as const;

const ACCEPTANCE_LABELS: Record<number, string> = {
  1: 'مخاطرة مقبولة / ضوابط رقابية كافية',
  2: 'مخاطرة مقبولة / ضوابط رقابية كافية ولكن يمكن تجويد الضوابط مستقبلا بغرض تحسين الخدمة/ الأعمال',
  3: 'مخاطرة غير مقبولة حيث أن الضوابط الرقابية تحتاج تطوير',
  4: 'مخاطرة غير مقبولة حيث لا يوجد ضوابط رقابية',
};

const BANDS: Array<{
  level: number;
  code: 'L' | 'M' | 'H' | 'VH' | 'C';
  ar: string;
  minExclusive: number;
  maxInclusive: number | null;
}> = [
  { level: 1, code: 'L', ar: 'تأثير مالي منخفض', minExclusive: 0, maxInclusive: 150000 },
  { level: 2, code: 'M', ar: 'تأثير مالي متوسط', minExclusive: 150000, maxInclusive: 500000 },
  { level: 3, code: 'H', ar: 'تأثير مالي كبير', minExclusive: 500000, maxInclusive: 1500000 },
  { level: 4, code: 'VH', ar: 'تأثير مالي كبير جدا', minExclusive: 1500000, maxInclusive: 3000000 },
  { level: 5, code: 'C', ar: 'تأثير مالي كارثي', minExclusive: 3000000, maxInclusive: null },
];

const FREQUENCY_DEFS: Array<{
  level: number;
  ar: string;
  multiplier: number;
  aliases: string[];
}> = [
  {
    level: 1,
    ar: 'مرة كل سنتان',
    multiplier: 0.5,
    aliases: ['سنتان', 'سنتين', '2 years', 'two years', 'per 2 years', 'every two years'],
  },
  {
    level: 2,
    ar: 'مرة واحدة كل سنة',
    multiplier: 1,
    aliases: ['مرة كل سنة', 'مرة كل سنه', 'مرة واحدة كل سنة', 'سنوياً', 'سنويا', 'سنوي', 'annual', 'annually', 'سنة'],
  },
  {
    level: 3,
    ar: 'مرة واحدة كل نصف سنة',
    multiplier: 2,
    aliases: ['نصف سنة', 'نصف سنه', 'نصف سنو', '6 شهور', '٦ شهور', 'مرتين', 'half yearly', 'semi-annually', 'semi annually', 'semiannually'],
  },
  {
    level: 4,
    ar: 'مرة واحدة كل ربع سنة',
    multiplier: 4,
    aliases: ['ربع سنة', 'ربع سنه', 'ربع سنو', '3 شهور', '٣ شهور', 'quarterly'],
  },
  {
    level: 5,
    ar: 'مرة واحدة كل شهر',
    multiplier: 12,
    aliases: ['كل شهر', 'شهري', 'شهرياً', 'شهريا', 'شهر أو أقل', 'شهر او اقل', 'monthly', 'يوميا', 'يومياً', 'daily'],
  },
];

const RRF_MATRIX: Record<string, Record<string, { rrf: number; key: string }>> = {
  AUTOMATED: {
    PREVENTIVE: { rrf: 0.95, key: 'Auto / preventive' },
    DETECTIVE: { rrf: 0.85, key: 'Auto / detective' },
    CORRECTIVE: { rrf: 0.5, key: 'Auto / corrective' },
  },
  SEMI_AUTOMATED: {
    PREVENTIVE: { rrf: 0.9, key: 'Semi Auto / preventive' },
    DETECTIVE: { rrf: 0.8, key: 'Semi Auto / detective' },
    CORRECTIVE: { rrf: 0.4, key: 'Semi Auto / corrective' },
  },
  MANUAL: {
    PREVENTIVE: { rrf: 0.75, key: 'Manual / preventive' },
    DETECTIVE: { rrf: 0.6, key: 'Manual / detective' },
    CORRECTIVE: { rrf: 0.3, key: 'Manual / corrective' },
  },
};

const WORKBOOK_KEY_TO_RRF: Record<string, number> = {
  'auto / preventive': 0.95,
  'semi auto / preventive': 0.9,
  'manual / preventive': 0.75,
  'auto / detective': 0.85,
  'semi auto / detective': 0.8,
  'manual / detective': 0.6,
  'auto / corrective': 0.5,
  'semi auto / corrective': 0.4,
  'manual / corrective': 0.3,
};

const PAGE5_MATRIX: Record<number, Record<number, { rating: 'L' | 'M' | 'H' | 'VH'; color: 'GREEN' | 'YELLOW' | 'ORANGE' | 'RED' }>> = {
  1: {
    1: { rating: 'L', color: 'GREEN' },
    2: { rating: 'L', color: 'GREEN' },
    3: { rating: 'L', color: 'GREEN' },
    4: { rating: 'M', color: 'YELLOW' },
    5: { rating: 'M', color: 'YELLOW' },
  },
  2: {
    1: { rating: 'L', color: 'GREEN' },
    2: { rating: 'L', color: 'GREEN' },
    3: { rating: 'M', color: 'YELLOW' },
    4: { rating: 'M', color: 'YELLOW' },
    5: { rating: 'H', color: 'ORANGE' },
  },
  3: {
    1: { rating: 'L', color: 'GREEN' },
    2: { rating: 'M', color: 'YELLOW' },
    3: { rating: 'M', color: 'YELLOW' },
    4: { rating: 'H', color: 'ORANGE' },
    5: { rating: 'VH', color: 'RED' },
  },
  4: {
    1: { rating: 'M', color: 'YELLOW' },
    2: { rating: 'M', color: 'YELLOW' },
    3: { rating: 'H', color: 'ORANGE' },
    4: { rating: 'VH', color: 'RED' },
    5: { rating: 'VH', color: 'RED' },
  },
  5: {
    1: { rating: 'M', color: 'YELLOW' },
    2: { rating: 'H', color: 'ORANGE' },
    3: { rating: 'VH', color: 'RED' },
    4: { rating: 'VH', color: 'RED' },
    5: { rating: 'VH', color: 'RED' },
  },
};

function classifyFinancialAmount(amount: number) {
  for (const band of BANDS) {
    if (band.maxInclusive === null) {
      if (amount > band.minExclusive) return band;
    } else if (amount > band.minExclusive && amount <= band.maxInclusive) {
      return band;
    }
  }
  return BANDS[0];
}

function normalizeFrequency(raw: string | null | undefined) {
  const cleaned = String(raw || '').trim().toLowerCase();
  if (!cleaned) return null;
  // Check semi-annual before annual to prevent 'سنة' matching half-year phrases
  for (const idx of [0, 2, 3, 4, 1]) {
    const def = FREQUENCY_DEFS[idx];
    if (def.aliases.some((alias) => cleaned.includes(alias))) {
      return def;
    }
  }
  return FREQUENCY_DEFS[1]; // Default annual if non-empty custom text
}

function normalizeControlMethod(raw: string | null | undefined): {
  code: 'AUTOMATED' | 'SEMI_AUTOMATED' | 'MANUAL';
  ar: string;
} {
  const s = String(raw || '').trim().toLowerCase();
  if (
    s.includes('semi') ||
    s.includes('شبه') ||
    s.includes('نصف')
  ) {
    return { code: 'SEMI_AUTOMATED', ar: 'ضابط رقابي شبه آلي' };
  }
  if (s.includes('manual') || s.includes('يدو')) {
    return { code: 'MANUAL', ar: 'ضابط رقابي يدوي' };
  }
  if (s.includes('auto') || s.includes('آل') || s.includes('ال')) {
    return { code: 'AUTOMATED', ar: 'ضابط رقابي آلي' };
  }
  return { code: 'MANUAL', ar: 'ضابط رقابي يدوي' };
}

function normalizeControlType(raw: string | null | undefined): {
  code: 'PREVENTIVE' | 'DETECTIVE' | 'CORRECTIVE';
  ar: string;
} {
  const s = String(raw || '').trim().toLowerCase();
  if (s.includes('corrective') || s.includes('تصحيح')) {
    return { code: 'CORRECTIVE', ar: 'ضوابط رقابية تصحيحية' };
  }
  if (s.includes('detective') || s.includes('كاشف')) {
    return { code: 'DETECTIVE', ar: 'ضوابط رقابية كاشفة' };
  }
  return { code: 'PREVENTIVE', ar: 'ضوابط رقابية مانعة' };
}

function classifyControlEffectiveness(raw: string | null | undefined): string {
  const s = String(raw || '').trim();
  if (!s || s.toUpperCase() === 'PENDING_REVIEW') return 'PENDING_REVIEW';
  if (s.includes('غير فعال') || s.includes('لا يوجد') || s.toUpperCase() === 'INEFFECTIVE') {
    return 'INEFFECTIVE';
  }
  if (
    s.includes('تطوير') ||
    s.includes('يحتاج') ||
    s.includes('تجويد') ||
    s.includes('جزئ') ||
    s.includes('ضعيف') ||
    s.toUpperCase() === 'PARTIALLY_EFFECTIVE'
  ) {
    return 'EFFECTIVE_NEEDS_ENHANCEMENT';
  }
  return 'EFFECTIVE';
}

export function evaluatePhase2CInNode(data: Record<string, any>): Record<string, any> {
  const nfi = (data.nfi || {}) as Record<string, any>;
  if (typeof nfi !== 'object' || Array.isArray(nfi)) {
    throw new Error('nfi must be an object');
  }
  const nfiValues: Record<string, string> = {};
  const pending: string[] = [];

  for (const dim of NFI_DIMENSIONS) {
    const item = nfi[dim] && typeof nfi[dim] === 'object' ? nfi[dim] : {};
    let val = item.rating ?? 'PENDING';
    if (val === null || val === '') val = 'PENDING';
    if (!(val in RANK) && val !== '-' && val !== 'PENDING') {
      throw new Error(`invalid ${dim} rating: ${val}`);
    }
    const evidence = String(item.evidence || '').trim();
    if (val in RANK && !evidence) {
      throw new Error(`${dim} requires source evidence`);
    }
    if (val === '-' && !evidence) {
      throw new Error(`${dim} requires justification that it is unaffected`);
    }
    nfiValues[dim] = val;
    if (val === 'PENDING') pending.push(`nfi.${dim}`);
  }

  const assessed = Object.values(nfiValues).filter((v) => v in RANK);
  let overall = assessed.length
    ? assessed.reduce((best, cur) => (RANK[cur] > RANK[best] ? cur : best), assessed[0])
    : '-';
  if (pending.length > 0) overall = 'PENDING';

  const financial = data.financial_rating ?? null;
  const residualFin =
    data.residual_financial_rating && data.residual_financial_rating in RANK
      ? data.residual_financial_rating
      : null;

  const effectiveFin = residualFin || financial;
  const keyRiskBasis = residualFin ? 'RESIDUAL_FINANCIAL_AND_NFI' : 'FINANCIAL_AND_NFI';

  const inCriticalZone =
    data.inherent_red_zone === 'RED_ESCALATION_ZONE' ||
    ['H', 'VH', 'C'].includes(String(residualFin || ''));
  const repetitiveOrHighFin =
    Boolean(data.is_repetitive) || ['H', 'VH', 'C'].includes(String(financial || ''));
  const highSeverityOrNfi =
    Boolean(data.has_key_control_high_severity) ||
    [effectiveFin, overall, ...Object.values(nfiValues)].some((v) =>
      ['H', 'VH', 'C'].includes(String(v || ''))
    );

  let keyRisk: 'YES' | 'NO' | 'PENDING';
  if (inCriticalZone || repetitiveOrHighFin || highSeverityOrNfi) {
    keyRisk = 'YES';
  } else if (!effectiveFin || effectiveFin === 'PENDING' || overall === 'PENDING') {
    keyRisk = 'PENDING';
  } else {
    keyRisk = 'NO';
  }

  const esg = (data.esg || {}) as Record<string, any>;
  const pillars: string[] = Array.isArray(esg.pillars) ? esg.pillars : [];
  if (new Set(pillars).size !== pillars.length || pillars.some((x) => !['E', 'S', 'G'].includes(x))) {
    throw new Error('esg.pillars must contain distinct E/S/G values');
  }
  const esgEvidence = (esg.evidence || {}) as Record<string, any>;
  if (pillars.some((p) => !String(esgEvidence[p] || '').trim())) {
    throw new Error('each selected ESG pillar requires evidence');
  }
  const esgStatus = esg.status || 'PENDING';
  if (!['PENDING', 'ASSESSED', 'NO_DOCUMENTED_LINK'].includes(esgStatus)) {
    throw new Error('invalid ESG status');
  }
  if (esgStatus === 'ASSESSED' && !pillars.length) {
    throw new Error('ASSESSED requires at least one evidenced ESG pillar');
  }
  if (esgStatus === 'NO_DOCUMENTED_LINK' && (pillars.length > 0 || !String(esg.justification || '').trim())) {
    throw new Error('NO_DOCUMENTED_LINK requires a justification and no selected pillars');
  }
  if (esgStatus === 'PENDING') pending.push('esg');

  const esgMatches =
    esgStatus === 'ASSESSED'
      ? pillars.map((p) => ({
          pillar: p,
          catalogue_ids: Array.isArray(esg.catalogue_ids) ? esg.catalogue_ids : [],
          taxonomy_mismatch: false,
        }))
      : [];

  const rawChoice: unknown = data.acceptance_class;
  let choice: number | null;
  if (rawChoice === null || rawChoice === undefined || rawChoice === '' || rawChoice === 'PENDING') {
    choice = null;
    pending.push('acceptance_class');
  } else if (typeof rawChoice !== 'number' || !ACCEPTANCE_LABELS[rawChoice]) {
    throw new Error('acceptance_class must be one of 1, 2, 3, 4');
  } else {
    choice = rawChoice;
  }

  const rationale = String(data.acceptance_rationale || '').trim();
  if (choice !== null && !rationale) {
    throw new Error('acceptance decision requires a documented reviewer rationale');
  }
  const corrective = String(data.corrective_action || '').trim();
  if ((choice === 3 || choice === 4) && !corrective) {
    pending.push('corrective_action');
  }
  if (choice === 1 && corrective) {
    throw new Error('mandatory corrective action must be empty for an adequate-control accepted risk');
  }

  let matrixAlignmentWarningAr: string | null = null;
  if ((choice === 3 || choice === 4) && effectiveFin === 'L' && ['-', 'L', 'M'].includes(overall)) {
    matrixAlignmentWarningAr =
      'تنبيه توافق مصفوفة المخاطر: الأثر المالي المتبقي منخفض (L) والأثر غير المالي لا يتجاوز (M)؛ وفق مصفوفة المخاطر المعتمدة يُرجى التحقق من تصنيف القبول (الفئة 1 أو 2 مقبولة ما لم يوجد قصور جوهري غير مغطى).';
  }

  return {
    status: pending.length === 0 ? 'COMPLETE' : 'PENDING_INPUT',
    nfi_dimensions: nfiValues,
    nfi_overall: overall,
    key_risk: keyRisk,
    key_risk_basis: keyRiskBasis,
    key_risk_rule_ar:
      'تُحدّد المخاطرة كـ Key Risk (yes) إذا تحقّق أحد المعايير الثلاثة المعتمدة: (1) وقوعها في المنطقة الحرجة بمصفوفة المخاطر أو أثر مالي متبقي H/VH/C، أو (2) كونها من المخاطر الأكثر تكرارية أو ذات تأثير مالي كبير (H/VH/C)، أو (3) وجود ضوابط رئيسية قد يؤدي إخفاقها إلى خسائر مالية كبيرة أو أثر غير مالي H/VH/C.',
    esg_status: esgStatus,
    esg_pillars: pillars,
    esg_catalogue_matches: esgMatches,
    esg_taxonomy_override_required: false,
    acceptance_class: choice,
    acceptance_label_ar: choice !== null ? ACCEPTANCE_LABELS[choice] : null,
    matrix_alignment_warning_ar: matrixAlignmentWarningAr,
    pending_inputs: pending,
    ready_for_export:
      pending.length === 0 && Boolean(financial && financial in RANK) && (keyRisk === 'YES' || keyRisk === 'NO'),
  };
}

export function recalculateSingleRiskInNode(payload: Record<string, any>): Record<string, any> {
  const unitId = String(payload.unit_id || '');
  const riskId = String(payload.risk_id || '');
  const draft = { ...(payload.current_draft_input || {}) };
  const excelRow: number | null = draft.excel_row ?? null;
  const workbookCells: Record<string, string> = draft.workbook_cells || {};

  const rawImpactNum = Number(String(draft.individual_financial_impact ?? '').replace(/,/g, '').trim());
  const hasValidImpact = Number.isFinite(rawImpactNum) && rawImpactNum > 0;
  const freqDef = normalizeFrequency(draft.expected_frequency_text);
  const controls: Array<Record<string, any>> = Array.isArray(draft.controls) ? draft.controls : [];

  const indivBand = hasValidImpact ? classifyFinancialAmount(rawImpactNum) : null;
  const expectedAnnualLoss =
    hasValidImpact && freqDef ? Number((rawImpactNum * freqDef.multiplier).toFixed(2)) : null;
  const annualBand =
    expectedAnnualLoss !== null && expectedAnnualLoss > 0
      ? classifyFinancialAmount(expectedAnnualLoss)
      : null;

  const p5 =
    indivBand && freqDef
      ? PAGE5_MATRIX[indivBand.level]?.[freqDef.level] || { rating: 'M', color: 'YELLOW' }
      : { rating: 'L', color: 'GREEN' };
  const page6Zone =
    indivBand && freqDef && indivBand.level + freqDef.level >= 7
      ? 'RED_ESCALATION_ZONE'
      : 'STANDARD_ZONE';

  const controlsCalculated = controls.map((c, idx) => {
    const cId = String(c.control_id || `CTL-${idx + 1}`);
    const implStatus = String(c.implementation_status || 'IMPLEMENTED').toUpperCase();
    const effClass = classifyControlEffectiveness(
      c.effectiveness_raw || c.effectiveness_classification
    );
    const methodInfo = normalizeControlMethod(c.control_method_raw || c.control_method);
    const typeInfo = normalizeControlType(c.control_type_raw || c.control_type);
    const matrixEntry = RRF_MATRIX[methodInfo.code][typeInfo.code];

    const scopeStr = String(c.scope_relevance || '').toUpperCase();
    const scopeOverride = c.eligible_for_scope_override;
    const scopeExcluded =
      scopeOverride === false || (scopeStr.includes('PARTIAL') && scopeOverride === false);

    const eligible =
      implStatus === 'IMPLEMENTED' &&
      effClass !== 'INEFFECTIVE' &&
      effClass !== 'PENDING_REVIEW' &&
      !scopeExcluded;

    return {
      control_id: cId,
      control_type: typeInfo.code,
      control_type_label_ar: typeInfo.ar,
      control_method: methodInfo.code,
      control_method_label_ar: methodInfo.ar,
      effectiveness_classification: effClass,
      implementation_status: implStatus,
      applicable_rrf: eligible ? matrixEntry.rrf : 0,
      workbook_rrf_key: matrixEntry.key,
      is_eligible_for_residual_reduction: eligible,
      eligibility_reason: eligible
        ? `ضابط مطبق وفعال (${matrixEntry.key} = ${(matrixEntry.rrf * 100).toFixed(0)}%)`
        : effClass === 'PENDING_REVIEW'
          ? 'قيد مراجعة الفاعلية (PENDING_REVIEW)'
          : 'غير مؤهل لتخفيض المخاطرة المتبقية',
      scope_requires_human_review: scopeStr.includes('PARTIAL') && scopeOverride == null,
      assessment_status: effClass === 'PENDING_REVIEW' ? 'PENDING_REVIEW' : 'COMPLETED',
    };
  });

  const eligibleControls = controlsCalculated.filter((c) => c.is_eligible_for_residual_reduction);
  let bestCtrl: (typeof controlsCalculated)[number] | null = null;
  for (const ec of eligibleControls) {
    if (!bestCtrl || ec.applicable_rrf > bestCtrl.applicable_rrf) {
      bestCtrl = ec;
    }
  }

  const effectiveMaxRrf = bestCtrl ? bestCtrl.applicable_rrf : 0;
  const residualFactor = Number((1 - effectiveMaxRrf).toFixed(4));
  const residualAmount =
    expectedAnnualLoss !== null
      ? Number((expectedAnnualLoss * residualFactor).toFixed(2))
      : null;
  const residualBand =
    residualAmount !== null && residualAmount > 0
      ? classifyFinancialAmount(residualAmount)
      : null;

  const rStr = excelRow !== null ? String(excelRow) : '';
  const wbSKey = rStr ? (workbookCells[`S${rStr}`] || '').trim() || null : null;
  const wbRrf = wbSKey ? WORKBOOK_KEY_TO_RRF[wbSKey.toLowerCase()] ?? null : null;
  const wbTRaw = rStr ? (workbookCells[`T${rStr}`] || '').trim() : '';
  const wbT = wbTRaw && /^\d+(?:\.\d+)?$/.test(wbTRaw) ? Number(wbTRaw) : null;
  const wbU = rStr ? (workbookCells[`U${rStr}`] || '').trim() || null : null;

  const proposedRationale =
    hasValidImpact && expectedAnnualLoss !== null && residualAmount !== null
      ? `تم تقييم الخسارة السنوية المتوقعة الكامنة بمبلغ ${expectedAnnualLoss.toLocaleString('en-US')} جم (${annualBand?.code || 'L'}) بناءً على أثر فردي ${rawImpactNum.toLocaleString('en-US')} جم وتكرار ${freqDef?.ar || ''} (×${freqDef?.multiplier || 1}). بعد تطبيق أعلى معامل خفض رقابي (${bestCtrl ? `${bestCtrl.workbook_rrf_key} = ${(effectiveMaxRrf * 100).toFixed(0)}%` : '0%'}) يصبح الخطر المتبقي ${residualAmount.toLocaleString('en-US')} جم (${residualBand?.code || 'L'}).`
      : String(draft.active_rationale_ar || 'يتطلب استكمال مدخلات الأثر المالي والتكرار لإصدار التقدير النهائي.');

  if (!payload.preserve_custom_rationale || !draft.active_rationale_ar) {
    draft.active_rationale_ar = proposedRationale;
  }

  const calculatedOutput = {
    phase2a_status: hasValidImpact && freqDef ? 'COMPLETE' : 'PENDING_INPUT',
    phase2b_status: controlsCalculated.length > 0 ? 'COMPLETE' : 'PENDING_INPUT',
    individual_financial_impact_egp: hasValidImpact ? rawImpactNum : null,
    individual_impact_level: indivBand?.level ?? null,
    individual_impact_rating: indivBand?.code ?? 'PENDING',
    individual_impact_label_ar: indivBand?.ar ?? null,
    financial_value_origin: draft.financial_value_origin || (hasValidImpact ? 'EXPLICIT_HUMAN_ESTIMATE' : 'MISSING_OR_UNSUPPORTED'),
    proposed_evidence_impact_egp: null,
    linked_incident_ids: Array.isArray(draft.explicit_linked_incident_ids) ? draft.explicit_linked_incident_ids : [],
    normalized_frequency_level: freqDef?.level ?? null,
    normalized_frequency_label_ar: freqDef?.ar ?? null,
    annual_frequency_multiplier: freqDef?.multiplier ?? null,
    expected_annual_loss_egp: expectedAnnualLoss,
    annualized_financial_level: annualBand?.level ?? null,
    annualized_financial_rating: annualBand?.code ?? 'PENDING',
    annualized_financial_label_ar: annualBand?.ar ?? null,
    workbook_formatted_l_rating: annualBand ? `${annualBand.code} ` : '',
    page5_matrix_rating: p5.rating,
    page5_matrix_color: p5.color,
    page6_inherent_zone: page6Zone,
    effective_max_rrf: effectiveMaxRrf,
    residual_factor: residualFactor,
    selected_max_rrf_control_id: bestCtrl?.control_id ?? null,
    selected_workbook_rrf_key: bestCtrl?.workbook_rrf_key ?? null,
    max_rrf_selection_rationale: bestCtrl
      ? `تم اختيار أعلى معامل خفض مؤهل: ${bestCtrl.control_id} (${bestCtrl.workbook_rrf_key} = ${effectiveMaxRrf})`
      : 'لا توجد ضوابط مؤهلة لتخفيض الخطر المتبقي.',
    residual_financial_amount_egp: residualAmount,
    continuous_residual_level: residualBand?.level ?? null,
    continuous_residual_rating: residualBand?.code ?? 'PENDING',
    continuous_residual_label_ar: residualBand?.ar ?? null,
    excel_u_column_rating: residualBand?.code ?? 'PENDING',
    workbook_reference_s_key: wbSKey,
    workbook_reference_rrf: wbRrf,
    workbook_reference_t_residual_egp: wbT,
    workbook_reference_u_rating: wbU,
    controls_calculated: controlsCalculated,
    nfi_assessment_status: 'NOT_IMPLEMENTED',
    esg_assessment_status: 'NOT_IMPLEMENTED',
    final_risk_acceptance_status: 'NOT_IMPLEMENTED',
  };

  return {
    risk_id: riskId,
    unit_id: unitId,
    excel_row: excelRow,
    current_draft_input: draft,
    calculated_output: calculatedOutput,
    source_discrepancies: [],
    package: {
      risk_id: riskId,
      unit_id: unitId,
      active_rationale_ar: draft.active_rationale_ar,
      active_corrective_action_ar: draft.active_corrective_action_ar || '',
      active_risk_description_ar: draft.risk_description || '',
      rationale_proposal: { proposed_rationale_ar: proposedRationale },
      template_preview_row: {
        G_risk_description_ar: draft.risk_description || '',
        AB_corrective_action_ar: draft.active_corrective_action_ar || '',
        AC_assessment_rationale_ar: draft.active_rationale_ar || '',
      },
      maker_checker_status: 'MODIFIED_BY_MAKER_PENDING_CHECKER_APPROVAL',
    },
  };
}

export function initializeUnitPackagesInNode(payload: Record<string, any>): Record<string, any> {
  const unitId = String(payload.unit_id || '');
  const riskItems: Array<Record<string, any>> = [];

  if (unitId === 'BU-SYNDICATED') {
    const wbPath = path.resolve(
      payload.workbook_json_path || 'reference_data/Official_RCSA_Template__1_Risk_Profile.json'
    );
    if (fs.existsSync(wbPath)) {
      try {
        const raw = JSON.parse(fs.readFileSync(wbPath, 'utf-8'));
        const rows: Record<string, string> = {};
        if (Array.isArray(raw?.cells)) {
          for (const entry of raw.cells) {
            if (entry && entry.cell && entry.value !== undefined && entry.value !== null) {
              rows[String(entry.cell)] = String(entry.value);
            }
          }
        } else if (raw?.cells && typeof raw.cells === 'object') {
          for (const [k, v] of Object.entries(raw.cells)) {
            if (v !== undefined && v !== null) rows[k] = String(v);
          }
        }
        // Group rows 8..27 by numeric index in column C
        const blocks: Array<{ startRow: number; ctrlRows: number[] }> = [];
        for (let r = 8; r <= 27; r++) {
          const cVal = String(rows[`C${r}`] || '').trim();
          if (/^\d+$/.test(cVal)) {
            blocks.push({ startRow: r, ctrlRows: [r] });
          } else if (blocks.length > 0 && (rows[`M${r}`] || rows[`P${r}`])) {
            blocks[blocks.length - 1].ctrlRows.push(r);
          }
        }
        blocks.forEach((b, idx) => {
          const r = b.startRow;
          const riskId = `RSK-SYND-${String(idx + 1).padStart(2, '0')}`;
          const ctrls = b.ctrlRows.map((cr, cIdx) => ({
            control_id: `CTL-SYND-R${cr}`,
            control_description: String(rows[`M${cr}`] || '').trim(),
            control_owner: String(rows[`N${cr}`] || 'السلطة الاشرافية').trim(),
            control_method_raw: String(rows[`O${cr}`] || 'Manual').trim(),
            effectiveness_raw: String(rows[`P${cr}`] || 'PENDING_REVIEW').trim(),
            control_frequency_raw: String(rows[`Q${cr}`] || 'Daily').trim(),
            control_type_raw: String(rows[`R${cr}`] || 'Preventive').trim(),
            implementation_status: 'IMPLEMENTED',
            control_index: cIdx + 1,
          }));
          const relevantCells: Record<string, string> = {};
          for (const col of ['C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z', 'AA', 'AB', 'AC', 'AD', 'AE']) {
            if (rows[`${col}${r}`] !== undefined) relevantCells[`${col}${r}`] = rows[`${col}${r}`];
          }
          for (const cr of b.ctrlRows) {
            for (const col of ['M', 'N', 'O', 'P', 'Q', 'R']) {
              if (rows[`${col}${cr}`] !== undefined) relevantCells[`${col}${cr}`] = rows[`${col}${cr}`];
            }
          }
          if (rows.H5 !== undefined) relevantCells.H5 = rows.H5;

          const draftInput = {
            risk_id: riskId,
            unit_id: unitId,
            excel_row: r,
            control_rows: b.ctrlRows,
            workbook_cells: relevantCells,
            process_name: String(rows[`D${r}`] || rows[`F${r}`] || '').trim(),
            risk_library_name: String(rows[`F${r}`] || '').trim(),
            strategic_objective: String(rows[`E${r}`] || rows.H5 || '').trim(),
            risk_description: String(rows[`G${r}`] || '').trim(),
            individual_financial_impact: Number(String(rows[`J${r}`] || '0').replace(/,/g, '')) || null,
            expected_frequency_text: String(rows[`I${r}`] || '').trim(),
            active_rationale_ar: String(rows[`AC${r}`] || '').trim(),
            active_corrective_action_ar: String(rows[`AB${r}`] || '').trim(),
            taxonomy_l1_ar: String(rows[`AD${r}`] || '').trim(),
            controls: ctrls,
          };
          const calc = recalculateSingleRiskInNode({
            unit_id: unitId,
            risk_id: riskId,
            current_draft_input: draftInput,
            preserve_custom_rationale: true,
          });
          riskItems.push({
            ...calc,
            display_order: idx + 1,
            original_source: {
              risk_id: riskId,
              risk_number: String(rows[`C${r}`] || idx + 1).trim(),
              excel_row: r,
              control_rows: b.ctrlRows,
              workbook_cells: relevantCells,
              controls: ctrls,
            },
          });
        });
      } catch {
        // Fall through cleanly if reference JSON cannot be parsed
      }
    }
  } else {
    const suffix = unitId.replace(/^BU-/, '') || 'CUSTOM';
    const rId = unitId === 'BU-ACCOUNT' ? 'RSK-ACCT-01' : `RSK-${suffix}-01`;
    const procName =
      unitId === 'BU-ACCOUNT'
        ? 'فتح حسابات العملاء الجدد والتحقق من الهوية'
        : `العمليات التشغيلية لوحدة ${unitId}`;
    const draftInput = {
      risk_id: rId,
      unit_id: unitId,
      excel_row: null,
      control_rows: [],
      workbook_cells: {},
      process_name: procName,
      risk_library_name: 'قصور التحقق والمراجعة التشغيلية',
      strategic_objective: 'تحسين الكفاءة التشغيلية والالتزام بالضوابط الرقابية',
      risk_description: `قصور تشغيلي محتمل أثناء تنفيذ ${procName}`,
      individual_financial_impact: unitId === 'BU-ACCOUNT' ? 201000 : null,
      financial_value_origin: unitId === 'BU-ACCOUNT' ? 'EXPLICIT_HUMAN_ESTIMATE' : 'MISSING_OR_UNSUPPORTED',
      expected_frequency_text: null,
      frequency_origin: 'MISSING_FREQUENCY',
      active_rationale_ar: 'يتطلب استيفاء البيانات التكميلية واعتماد المراجع.',
      active_corrective_action_ar: '',
      taxonomy_l1_ar: '_8_تنفيذ وتوصيل وإدارة العمليات',
      controls: [
        {
          control_id: unitId === 'BU-ACCOUNT' ? 'CTL-ACCT-01' : `CTL-${suffix}-01`,
          control_description: `مراجعة واعتماد العمليات التشغيلية وفق دليل الإجراءات المعتمد (${procName})`,
          control_owner: 'السلطة الإشرافية المختصة',
          control_type_raw: 'Preventive',
          control_method_raw: 'Manual',
          control_frequency_raw: 'Daily',
          effectiveness_raw: 'PENDING_REVIEW',
          implementation_status: 'IMPLEMENTED',
        },
      ],
    };
    const calc = recalculateSingleRiskInNode({
      unit_id: unitId,
      risk_id: rId,
      current_draft_input: draftInput,
      preserve_custom_rationale: true,
    });
    riskItems.push({
      ...calc,
      display_order: 1,
      original_source: {
        risk_id: rId,
        risk_number: '1',
        excel_row: null,
        control_rows: [],
        workbook_cells: {},
        controls: draftInput.controls,
      },
    });
  }

  return {
    unit_id: unitId,
    evidence_bundle: { unit_id: unitId, incidents: [], audit_findings: [], sop_steps: [] },
    risk_items: riskItems,
  };
}

export function invokeNodeRcsaFallback(payload: Record<string, any>): any {
  const action = String(payload?.action || '');
  if (action === 'evaluate_phase2c') {
    return evaluatePhase2CInNode(payload.inputs || {});
  }
  if (action === 'recalculate_single_risk') {
    return recalculateSingleRiskInNode(payload);
  }
  if (action === 'initialize_unit_packages') {
    return initializeUnitPackagesInNode(payload);
  }
  throw new Error(`Unsupported RCSA engine action: ${action}`);
}
