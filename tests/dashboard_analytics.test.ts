import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyMonetaryBandLevel,
  getHeatmapCellTone,
  buildHeatmap5x5,
  computePortfolioAnalytics,
  DashboardRiskRecord,
  DashboardControlRecord,
  DashboardIncidentRecord,
  DashboardActionPlanRecord,
} from '../src/utils/dashboardAnalytics.js';

test('1. Monetary band classification matches NBE Financial Impact Bands', () => {
  assert.equal(classifyMonetaryBandLevel(50_000), 1);
  assert.equal(classifyMonetaryBandLevel(150_000), 1);
  assert.equal(classifyMonetaryBandLevel(151_000), 2);
  assert.equal(classifyMonetaryBandLevel(501_000), 3);
  assert.equal(classifyMonetaryBandLevel(1_501_000), 4);
  assert.equal(classifyMonetaryBandLevel(3_001_000), 5);
});

test('2. 5x5 Heatmap tones match NBE Page 5 Matrix', () => {
  assert.equal(getHeatmapCellTone(1, 1), 'L');
  assert.equal(getHeatmapCellTone(3, 3), 'M');
  assert.equal(getHeatmapCellTone(4, 3), 'H');
  assert.equal(getHeatmapCellTone(5, 4), 'VH');
  assert.equal(getHeatmapCellTone(5, 1), 'M');
});

test('3. Inherent vs Residual 5x5 Heatmap shifts risks after RRF control reduction', () => {
  const sampleRisks: DashboardRiskRecord[] = [
    {
      risk_id: 'R-1',
      risk_code: 'RSK-SWF-01',
      unit_id: 'BU-SWIFT',
      unit_name_ar: 'الحوالات',
      unit_code: 'SWIFT',
      assessment_id: 'ASM-1',
      assessment_status: 'APPROVED',
      process_name: 'تنفيذ التحويلات الصادرة',
      risk_description: 'أخطاء تمرير رسائل سويفت',
      taxonomy_l1_id: 'L1-08',
      taxonomy_l1_ar: '8_تنفيذ العمليات المصرفية',
      financial_impact_level: 4, // >1.5M <=3M
      inherent_frequency_level: 3, // Semi-annual
      financial_impact_amount: 2_000_000,
      expected_annual_loss: 4_000_000,
      inherent_risk_rating: 'H',
      residual_loss_amount: 400_000, // Drops from Band 4 (<=3M) to Band 2 (<=500k)
      residual_risk_rating: 'M',
      applied_max_rrf: 0.9,
      controls_count: 2,
      action_plans_count: 0,
    },
  ];

  const inhGrid = buildHeatmap5x5(sampleRisks, 'INHERENT');
  const resGrid = buildHeatmap5x5(sampleRisks, 'RESIDUAL');

  // Row index for freqLevel=3 is 5 - 3 = 2. Col index for impact=4 is 3; impact=2 is 1.
  assert.equal(inhGrid[2][3].risks.length, 1);
  assert.equal(resGrid[2][1].risks.length, 1);
  assert.equal(resGrid[2][3].risks.length, 0);
});

test('4. Portfolio analytics computes Basel concentration, SPOF controls, RRF % savings, and Loss Calibration alerts', () => {
  const risks: DashboardRiskRecord[] = [
    {
      risk_id: 'R-1',
      risk_code: 'RSK-01',
      unit_id: 'BU-SYNDICATED',
      unit_name_ar: 'القروض المشتركة',
      unit_code: 'SYNDICATED',
      assessment_id: 'ASM-1',
      assessment_status: 'APPROVED',
      process_name: 'توثيق الضمانات',
      risk_description: 'قصور مراجعة المستندات',
      taxonomy_l1_id: 'L1-02',
      taxonomy_l1_ar: '2_ احتيال خارجي',
      financial_impact_level: 2,
      inherent_frequency_level: 2,
      financial_impact_amount: 100_000, // Below historical incident 300,000 * 0.75 = 225,000
      expected_annual_loss: 200_000,
      inherent_risk_rating: 'M',
      residual_loss_amount: 40_000,
      residual_risk_rating: 'L',
      applied_max_rrf: 0.8,
      controls_count: 2,
      action_plans_count: 1,
    },
    {
      risk_id: 'R-2',
      risk_code: 'RSK-02',
      unit_id: 'BU-SYNDICATED',
      unit_name_ar: 'القروض المشتركة',
      unit_code: 'SYNDICATED',
      assessment_id: 'ASM-1',
      assessment_status: 'APPROVED',
      process_name: 'صرف التسهيل',
      risk_description: 'أخطاء قيد التسهيلات',
      taxonomy_l1_id: 'L1-08',
      taxonomy_l1_ar: '8_ تنفيذ العمليات المصرفية',
      financial_impact_level: 3,
      inherent_frequency_level: 3,
      financial_impact_amount: 600_000,
      expected_annual_loss: 1_200_000,
      inherent_risk_rating: 'M',
      residual_loss_amount: 360_000,
      residual_risk_rating: 'M',
      applied_max_rrf: 0.7,
      controls_count: 1,
      action_plans_count: 0,
    },
  ];

  const controls: DashboardControlRecord[] = [
    {
      control_id: 'C-1',
      control_code: 'CTL-CORE-01',
      control_description: 'المراجعة المزدوجة على النظام الأساسي',
      control_type: 'PREVENTIVE',
      control_method: 'AUTOMATED',
      control_frequency: 'Daily',
      raw_efficiency_rating: 'ضابط رقابي فعال',
      rrf_value: 0.8,
      unit_id: 'BU-SYNDICATED',
      unit_name_ar: 'القروض المشتركة',
      linked_risk_ids: ['R-1', 'R-2'],
      linked_risk_codes: ['RSK-01', 'RSK-02'],
    },
  ];

  const incidents: DashboardIncidentRecord[] = [
    {
      unit_id: 'BU-SYNDICATED',
      incident_code: 'INC-106',
      event_summary_ar: 'تقديم مستندات مزورة',
      net_loss_amount: 300_000,
      mapped_l1_id: 'L1-02',
    },
  ];

  const actionPlans: DashboardActionPlanRecord[] = [
    {
      id: 'AP-1',
      risk_id: 'R-1',
      risk_code: 'RSK-01',
      risk_description: 'قصور مراجعة المستندات',
      unit_id: 'BU-SYNDICATED',
      unit_name_ar: 'القروض المشتركة',
      assessment_id: 'ASM-1',
      title: 'تفعيل التحقق الرقمي من الهوية',
      assigned_owner: 'مدير العمليات',
      target_completion_date: '2026-12-31',
      current_status: 'IN_PROGRESS',
    },
  ];

  const res = computePortfolioAnalytics({
    risks,
    controls,
    incidents,
    actionPlans,
    selectedUnitId: null,
  });

  assert.equal(res.financialTotals.total_inherent_eal, 1_400_000);
  assert.equal(res.financialTotals.total_residual_eal, 400_000);
  assert.ok(res.financialTotals.risk_reduction_pct > 70);
  assert.equal(res.baselDistribution.length, 2);
  assert.equal(res.controlAnalytics.spof_controls[0].risk_coverage_count, 2);
  assert.equal(res.lossCalibrationAlerts.length, 1);
  assert.equal(res.lossCalibrationAlerts[0].incident_code, 'INC-106');
  assert.equal(res.actionPlansSummary.in_progress, 1);
});

test('5. Executive KPI strip, ESG, NFI 4 dimensions, effectiveness %, and overall control tiers compute accurately', () => {
  const risks: DashboardRiskRecord[] = [
    {
      risk_id: 'R-10',
      risk_code: 'RSK-10',
      unit_id: 'BU-1',
      unit_name_ar: 'وحدة 1',
      unit_code: 'U1',
      assessment_id: 'A-1',
      assessment_status: 'APPROVED',
      process_name: 'تسوية الحسابات',
      risk_description: 'مخاطرة رقابية',
      taxonomy_l1_id: 'L1-08',
      taxonomy_l1_ar: '8_ تنفيذ العمليات المصرفية',
      financial_impact_level: 3,
      inherent_frequency_level: 3,
      financial_impact_amount: 600_000,
      expected_annual_loss: 1_200_000,
      inherent_risk_rating: 'H',
      residual_loss_amount: 120_000,
      residual_risk_rating: 'L',
      applied_max_rrf: 0.9,
      controls_count: 2,
      action_plans_count: 0,
      is_key_risk: true,
      esg_pillars: ['G', 'S'],
      nfi_service_level: 2,
      nfi_reputation_level: 3,
      nfi_regulatory_level: 2,
      nfi_legal_level: 1,
      overall_control_tier: 'ACCEPTABLE_ADEQUATE',
    },
    {
      risk_id: 'R-11',
      risk_code: 'RSK-11',
      unit_id: 'BU-2',
      unit_name_ar: 'وحدة 2',
      unit_code: 'U2',
      assessment_id: 'A-2',
      assessment_status: 'INCOMPLETE_DRAFT',
      process_name: 'تشغيل الأنظمة',
      risk_description: 'انقطاع الخدمة',
      taxonomy_l1_id: 'L1-07',
      taxonomy_l1_ar: '7_ تعطل العمل',
      financial_impact_level: 2,
      inherent_frequency_level: 2,
      financial_impact_amount: 200_000,
      expected_annual_loss: 200_000,
      inherent_risk_rating: 'M',
      residual_loss_amount: 200_000,
      residual_risk_rating: 'M',
      applied_max_rrf: 0,
      controls_count: 0,
      action_plans_count: 1,
      is_key_risk: false,
      esg_pillars: ['E'],
      nfi_service_level: 3,
      nfi_reputation_level: 1,
      nfi_regulatory_level: 1,
      nfi_legal_level: 2,
      overall_control_tier: 'UNACCEPTABLE_NO_CONTROLS',
    },
    {
      risk_id: 'R-12',
      risk_code: 'RSK-12',
      unit_id: 'BU-2',
      unit_name_ar: 'وحدة 2',
      unit_code: 'U2',
      assessment_id: 'A-2',
      assessment_status: 'INCOMPLETE_DRAFT',
      process_name: 'الشكاوى',
      risk_description: 'تأخر الرد',
      taxonomy_l1_id: 'L1-05',
      taxonomy_l1_ar: '5_ عملاء',
      financial_impact_level: 4,
      inherent_frequency_level: 4,
      financial_impact_amount: 1_600_000,
      expected_annual_loss: 6_400_000,
      inherent_risk_rating: 'VH',
      residual_loss_amount: 800_000,
      residual_risk_rating: 'H',
      applied_max_rrf: 0.5,
      controls_count: 1,
      action_plans_count: 1,
      is_key_risk: true,
      esg_pillars: ['G'],
      nfi_service_level: 2,
      nfi_reputation_level: 2,
      nfi_regulatory_level: 3,
      nfi_legal_level: 1,
      overall_control_tier: 'UNACCEPTABLE_NEEDS_DEV',
    },
  ];

  const controls: DashboardControlRecord[] = [
    {
      control_id: 'C-1',
      control_code: 'CTL-1',
      control_description: 'ضابط فعال آلي',
      control_type: 'PREVENTIVE',
      control_method: 'AUTOMATED',
      control_frequency: 'Daily',
      raw_efficiency_rating: 'ضابط رقابي فعال',
      rrf_value: 0.9,
      unit_id: 'BU-1',
      unit_name_ar: 'وحدة 1',
      linked_risk_ids: ['R-10'],
      linked_risk_codes: ['RSK-10'],
    },
    {
      control_id: 'C-2',
      control_code: 'CTL-2',
      control_description: 'ضابط يحتاج لتطوير',
      control_type: 'DETECTIVE',
      control_method: 'MANUAL',
      control_frequency: 'Monthly',
      raw_efficiency_rating: 'ضابط رقابي يحتاج إلى تطوير',
      rrf_value: 0.5,
      unit_id: 'BU-2',
      unit_name_ar: 'وحدة 2',
      linked_risk_ids: ['R-12'],
      linked_risk_codes: ['RSK-12'],
    },
  ];

  const actionPlans: DashboardActionPlanRecord[] = [
    {
      id: 'AP-10',
      risk_id: 'R-11',
      risk_code: 'RSK-11',
      risk_description: 'انقطاع الخدمة',
      unit_id: 'BU-2',
      unit_name_ar: 'وحدة 2',
      assessment_id: 'A-2',
      title: 'خطة استمرارية',
      assigned_owner: 'IT',
      target_completion_date: '2026-12-31',
      current_status: 'PENDING',
    },
  ];

  const all = computePortfolioAnalytics({
    risks,
    controls,
    incidents: [],
    actionPlans,
    selectedUnitId: null,
  });

  assert.equal(all.portfolioCounts.risk_profiles, 2);
  assert.equal(all.portfolioCounts.total_risks, 3);
  assert.equal(all.portfolioCounts.key_risks, 2);
  assert.equal(all.portfolioCounts.total_controls, 2);
  assert.equal(all.portfolioCounts.corrective_actions, 1);

  assert.equal(all.esgDistribution.E, 1);
  assert.equal(all.esgDistribution.S, 1);
  assert.equal(all.esgDistribution.G, 2);
  assert.equal(all.esgDistribution.total_tags, 4);
  assert.equal(all.esgDistribution.pct_E, 25);
  assert.equal(all.esgDistribution.pct_S, 25);
  assert.equal(all.esgDistribution.pct_G, 50);

  assert.equal(all.nfiDimensions.service, 3);
  assert.equal(all.nfiDimensions.reputation, 2);
  assert.equal(all.nfiDimensions.regulatory, 2);
  assert.equal(all.nfiDimensions.legal, 1);

  assert.equal(all.overallControlEffectiveness.acceptable_adequate, 1);
  assert.equal(all.overallControlEffectiveness.unacceptable_no_controls, 1);
  assert.equal(all.overallControlEffectiveness.unacceptable_needs_dev, 1);

  // 1 effective ctrl, 1 needs dev ctrl, 1 risk with 0 controls => 33% / 33% / 34%
  assert.equal(all.controlAnalytics.effectiveness_pcts.effective, 33);
  assert.equal(all.controlAnalytics.effectiveness_pcts.needs_improvement, 33);
  assert.equal(all.controlAnalytics.effectiveness_pcts.no_controls, 34);

  // Filter to BU-1 updates counts dynamically
  const bu1 = computePortfolioAnalytics({
    risks,
    controls,
    incidents: [],
    actionPlans,
    selectedUnitId: 'BU-1',
  });
  assert.equal(bu1.portfolioCounts.risk_profiles, 1);
  assert.equal(bu1.portfolioCounts.total_risks, 1);
  assert.equal(bu1.portfolioCounts.key_risks, 1);
  assert.equal(bu1.portfolioCounts.corrective_actions, 0);
});

