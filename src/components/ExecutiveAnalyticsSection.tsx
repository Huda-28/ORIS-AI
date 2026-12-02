import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Grid,
  Layers,
  Shield,
  TrendingDown,
} from 'lucide-react';
import { PageId } from './Sidebar.js';
import { AppNavigationState } from '../App.js';
import {
  computePortfolioAnalytics,
  DashboardRiskRecord,
  DashboardControlRecord,
  DashboardIncidentRecord,
  DashboardActionPlanRecord,
  FREQUENCY_BAND_LABELS_AR,
  HeatmapCell,
  HeatmapMode,
  IMPACT_BAND_LABELS_AR,
  SeverityTone,
} from '../utils/dashboardAnalytics.js';
import { usePreferences } from '../context/PreferencesContext.js';
import { HoverTooltip, InfoHint } from './HoverTooltip.js';

interface ExecutiveAnalyticsSectionProps {
  units: Array<{ id: string; name_ar: string; code: string }>;
  selectedUnitId: string | null;
  onSelectUnitFilter: (unitId: string | null) => void;
  analyticsData: {
    risk_records: DashboardRiskRecord[];
    control_records: DashboardControlRecord[];
    incident_records: DashboardIncidentRecord[];
    action_plan_records: DashboardActionPlanRecord[];
  };
  onNavigate?: (next: Partial<AppNavigationState> & { page: PageId }) => void;
}

function formatCompactEgp(value: number, isRtl = true): string {
  const num = Number(value || 0);
  if (num >= 1_000_000) {
    return `${(num / 1_000_000).toFixed(2)} ${isRtl ? 'مليون' : 'M'}`;
  }
  if (num >= 1_000) {
    return `${Math.round(num / 1_000).toLocaleString()} ${isRtl ? 'ألف' : 'K'}`;
  }
  return num.toLocaleString();
}

const BASEL_PALETTE = [
  '#006547',
  '#0EA5E9',
  '#6366F1',
  '#F59E0B',
  '#EC4899',
  '#8B5CF6',
  '#14B8A6',
  '#F43F5E',
];

const IMPACT_BAND_LABELS_EN: Record<1 | 2 | 3 | 4 | 5, { short: string; range: string }> = {
  1: { short: 'Low', range: '≤ 150K' },
  2: { short: 'Medium', range: '≤ 500K' },
  3: { short: 'High', range: '≤ 1.5M' },
  4: { short: 'Very High', range: '≤ 3M' },
  5: { short: 'Critical', range: '> 3M' },
};

const FREQUENCY_BAND_LABELS_EN: Record<1 | 2 | 3 | 4 | 5, { short: string; detail: string }> = {
  5: { short: 'Monthly+', detail: '12× / yr' },
  4: { short: 'Quarterly', detail: '4× / yr' },
  3: { short: 'Semi-Annual', detail: '2× / yr' },
  2: { short: 'Annual', detail: '1× / yr' },
  1: { short: 'Every 2+ Yrs', detail: '0.5× / yr' },
};

const HEATMAP_CELL_TONE_CLASSES: Record<
  SeverityTone,
  { bg: string; activeBg: string; text: string; border: string; labelAr: string; labelEn: string }
> = {
  L: {
    bg: 'bg-[#E9F5EF] hover:bg-[#D5ECE0] dark:bg-emerald-950/60 dark:hover:bg-emerald-900/70',
    activeBg: 'bg-[#006547] text-white',
    text: 'text-[#09331F] dark:text-emerald-300',
    border: 'border-[#B6DAC8] dark:border-emerald-700',
    labelAr: 'منخفض',
    labelEn: 'Low',
  },
  M: {
    bg: 'bg-[#FEF6E6] hover:bg-[#FDEBC8] dark:bg-amber-950/60 dark:hover:bg-amber-900/70',
    activeBg: 'bg-[#B45309] text-white',
    text: 'text-[#78350F] dark:text-amber-300',
    border: 'border-[#F5D38E] dark:border-amber-700',
    labelAr: 'متوسط',
    labelEn: 'Medium',
  },
  H: {
    bg: 'bg-[#FFF0E6] hover:bg-[#FEDBC4] dark:bg-orange-950/60 dark:hover:bg-orange-900/70',
    activeBg: 'bg-[#C2410C] text-white',
    text: 'text-[#7C2D12] dark:text-orange-300',
    border: 'border-[#FDBA8C] dark:border-orange-700',
    labelAr: 'مرتفع',
    labelEn: 'High',
  },
  VH: {
    bg: 'bg-[#FFE4E6] hover:bg-[#FECDD3] dark:bg-rose-950/60 dark:hover:bg-rose-900/70',
    activeBg: 'bg-[#E11D48] text-white',
    text: 'text-[#9F1239] dark:text-rose-300',
    border: 'border-[#FDA4AF] dark:border-rose-700',
    labelAr: 'كبير جداً',
    labelEn: 'Very High',
  },
  C: {
    bg: 'bg-[#FEE2E2] hover:bg-[#FECACA] dark:bg-red-950/70 dark:hover:bg-red-900/80',
    activeBg: 'bg-[#991B1B] text-white',
    text: 'text-[#7F1D1D] dark:text-red-300',
    border: 'border-[#F87171] dark:border-red-700',
    labelAr: 'كارثي',
    labelEn: 'Critical',
  },
};

interface DonutSegment {
  label: string;
  value: number;
  color: string;
}

function buildSvgDonutArcs(segments: DonutSegment[], radius: number) {
  const total = segments.reduce((sum, s) => sum + Math.max(0, s.value), 0);
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  return segments.map((seg) => {
    const val = Math.max(0, seg.value);
    const len = total > 0 ? (val / total) * circumference : 0;
    const arc = {
      ...seg,
      pct: total > 0 ? Math.round((val / total) * 100) : 0,
      dasharray: `${len} ${Math.max(0, circumference - len)}`,
      dashoffset: -offset,
    };
    offset += len;
    return arc;
  });
}

export const ExecutiveAnalyticsSection: React.FC<ExecutiveAnalyticsSectionProps> = ({
  units,
  selectedUnitId,
  onSelectUnitFilter,
  analyticsData,
  onNavigate,
}) => {
  const { t, isRtl } = usePreferences();
  const [scopeMode, setScopeMode] = useState<'ALL' | 'SELECTED'>('ALL');
  const [heatmapMode, setHeatmapMode] = useState<HeatmapMode>('INHERENT');
  const [activeTab, setActiveTab] = useState<'HEATMAP' | 'CONCENTRATION' | 'REMEDIATION' | 'ALL'>('HEATMAP');
  const [activeCellCoord, setActiveCellCoord] = useState<{ freq: number; impact: number } | null>(null);

  const effectiveUnitId = scopeMode === 'SELECTED' ? selectedUnitId : null;

  const analytics = useMemo(
    () =>
      computePortfolioAnalytics({
        risks: analyticsData.risk_records || [],
        controls: analyticsData.control_records || [],
        incidents: analyticsData.incident_records || [],
        actionPlans: analyticsData.action_plan_records || [],
        selectedUnitId: effectiveUnitId,
      }),
    [analyticsData, effectiveUnitId]
  );

  // Scoped risks for visual charts
  const scopedRisks = useMemo(() => {
    const list = analyticsData.risk_records || [];
    return effectiveUnitId ? list.filter((r) => r.unit_id === effectiveUnitId) : list;
  }, [analyticsData.risk_records, effectiveUnitId]);

  // Chart 1 data: Residual rating breakdown for Radial Donut (5 separate NBE tiers: L, M, H, VH, C)
  const residualDonutSegments = useMemo(() => {
    const counts = { L: 0, M: 0, H: 0, VH: 0, C: 0 };
    for (const r of scopedRisks) {
      const rating = (r.residual_risk_rating || r.inherent_risk_rating || 'M').toUpperCase();
      if (rating === 'L') counts.L++;
      else if (rating === 'M') counts.M++;
      else if (rating === 'H') counts.H++;
      else if (rating === 'VH') counts.VH++;
      else if (rating === 'C') counts.C++;
      else counts.M++;
    }
    return [
      { label: t('منخفض (L)', 'Low (L)'), value: counts.L, color: '#10B981' },
      { label: t('متوسط (M)', 'Medium (M)'), value: counts.M, color: '#F59E0B' },
      { label: t('كبير (H)', 'High (H)'), value: counts.H, color: '#F97316' },
      { label: t('كبير جداً (VH)', 'Very High (VH)'), value: counts.VH, color: '#F43F5E' },
      { label: t('كارثي (C)', 'Critical (C)'), value: counts.C, color: '#991B1B' },
    ];
  }, [scopedRisks, isRtl]);

  // Chart 2 data: Grouped Vertical Column Bars (Inherent vs Residual EAL by Unit or Severity)
  const groupedBars = useMemo(() => {
    if (!effectiveUnitId && units.length > 1) {
      const byUnit = new Map<string, { label: string; inherent: number; residual: number }>();
      for (const r of scopedRisks) {
        const entry = byUnit.get(r.unit_id) || {
          label: r.unit_code || r.unit_name_ar.slice(0, 10),
          inherent: 0,
          residual: 0,
        };
        entry.inherent += Number(r.expected_annual_loss || r.financial_impact_amount || 0);
        entry.residual += Number(r.residual_loss_amount || 0);
        byUnit.set(r.unit_id, entry);
      }
      return Array.from(byUnit.values())
        .sort((a, b) => b.inherent - a.inherent)
        .slice(0, 5);
    }
    const tiers = [
      { key: 'L', label: 'L', inherent: 0, residual: 0 },
      { key: 'M', label: 'M', inherent: 0, residual: 0 },
      { key: 'H', label: 'H', inherent: 0, residual: 0 },
      { key: 'VH', label: 'VH', inherent: 0, residual: 0 },
      { key: 'C', label: 'C', inherent: 0, residual: 0 },
    ];
    for (const r of scopedRisks) {
      const rating = (r.inherent_risk_rating || 'M').toUpperCase();
      const idx =
        rating === 'L' ? 0 : rating === 'M' ? 1 : rating === 'H' ? 2 : rating === 'VH' ? 3 : 4;
      tiers[idx].inherent += Number(r.expected_annual_loss || r.financial_impact_amount || 0);
      tiers[idx].residual += Number(r.residual_loss_amount || 0);
    }
    return tiers;
  }, [scopedRisks, units, effectiveUnitId]);

  const maxBarEal = Math.max(
    1,
    ...groupedBars.map((b) => Math.max(b.inherent, b.residual))
  );

  const activeHeatmapGrid =
    heatmapMode === 'INHERENT' ? analytics.heatmapInherent : analytics.heatmapResidual;

  // Automatically pick the highest-priority populated cell when no cell is manually selected
  const resolvedCell: HeatmapCell | null = useMemo(() => {
    const allCells = activeHeatmapGrid.flat();
    if (activeCellCoord) {
      const exact = allCells.find(
        (c) => c.freqLevel === activeCellCoord.freq && c.impactLevel === activeCellCoord.impact
      );
      if (exact) return exact;
    }
    const populated = allCells
      .filter((c) => c.risks.length > 0)
      .sort((a, b) => b.impactLevel + b.freqLevel - (a.impactLevel + a.freqLevel) || b.risks.length - a.risks.length);
    return populated[0] || null;
  }, [activeHeatmapGrid, activeCellCoord]);

  const maxBaselRisks = Math.max(1, ...analytics.baselDistribution.map((b) => b.total_risks));

  const activeUnitLabel =
    effectiveUnitId
      ? units.find((u) => u.id === effectiveUnitId)?.name_ar || t('الوحدة المحددة', 'Selected Unit')
      : t('كافة وحدات العمل المصرح بها', 'All Authorized Business Units');

  const residualArcs = buildSvgDonutArcs(residualDonutSegments, 54);
  const mitigationPct = Math.min(100, Math.max(0, analytics.financialTotals.risk_reduction_pct));
  const mitigationCirc = 2 * Math.PI * 36;
  const mitigationDash = `${(mitigationPct / 100) * mitigationCirc} ${mitigationCirc}`;

  const totalControlsRaw = analytics.controlAnalytics.total_controls;
  const totalControlsDenom = Math.max(1, totalControlsRaw);
  const autoCount = analytics.controlAnalytics.by_method.AUTOMATED;
  const semiCount = analytics.controlAnalytics.by_method.SEMI_AUTOMATED;
  const manualCount = analytics.controlAnalytics.by_method.MANUAL;

  const controlMethodArcs = buildSvgDonutArcs(
    [
      { label: t('آلي', 'Automated'), value: autoCount, color: '#006547' },
      { label: t('شبه آلي', 'Semi-auto'), value: semiCount, color: '#4B8B74' },
      { label: t('يدوي', 'Manual'), value: manualCount, color: '#EAB308' },
    ],
    44
  );

  const noControlTotal =
    analytics.controlAnalytics.by_effectiveness.ineffective +
    scopedRisks.filter((r) => r.controls_count === 0).length;
  const controlRatingArcs = buildSvgDonutArcs(
    [
      {
        label: t('فعالة', 'Effective'),
        value: analytics.controlAnalytics.by_effectiveness.effective,
        color: '#006547',
      },
      {
        label: t('تحتاج لتطوير', 'Need development'),
        value: analytics.controlAnalytics.by_effectiveness.needs_improvement,
        color: '#EAB308',
      },
      {
        label: t('لا توجد ضوابط / غير فعال', 'No controls'),
        value: noControlTotal,
        color: '#DC2626',
      },
    ],
    44
  );

  const esgArcs = buildSvgDonutArcs(
    [
      { label: t('بيئية (E)', 'Environmental'), value: analytics.esgDistribution.E, color: '#52B788' },
      { label: t('اجتماعية (S)', 'Social'), value: analytics.esgDistribution.S, color: '#D97706' },
      { label: t('حوكمة (G)', 'Governance'), value: analytics.esgDistribution.G, color: '#1B6B52' },
    ],
    44
  );

  const controlTypeBars = [
    {
      key: 'PREVENTIVE',
      labelAr: 'مانعة',
      labelEn: 'Preventive',
      count: analytics.controlAnalytics.by_type.PREVENTIVE,
      pct:
        totalControlsRaw > 0
          ? Math.round((analytics.controlAnalytics.by_type.PREVENTIVE / totalControlsDenom) * 100)
          : 0,
      color: '#006547',
    },
    {
      key: 'DETECTIVE',
      labelAr: 'كاشفة',
      labelEn: 'Detective',
      count: analytics.controlAnalytics.by_type.DETECTIVE,
      pct:
        totalControlsRaw > 0
          ? Math.round((analytics.controlAnalytics.by_type.DETECTIVE / totalControlsDenom) * 100)
          : 0,
      color: '#2D6A4F',
    },
    {
      key: 'CORRECTIVE',
      labelAr: 'تصحيحية',
      labelEn: 'Corrective',
      count: analytics.controlAnalytics.by_type.CORRECTIVE,
      pct:
        totalControlsRaw > 0
          ? Math.round((analytics.controlAnalytics.by_type.CORRECTIVE / totalControlsDenom) * 100)
          : 0,
      color: '#52B788',
    },
  ];

  const nfiDimensionBars = [
    {
      key: 'service',
      labelAr: 'تقديم الخدمة',
      labelEn: 'Service delivery',
      count: analytics.nfiDimensions.service,
      color: '#006547',
    },
    {
      key: 'reputation',
      labelAr: 'السمعة والعملاء',
      labelEn: 'Reputation & customers',
      count: analytics.nfiDimensions.reputation,
      color: '#1B4332',
    },
    {
      key: 'regulatory',
      labelAr: 'الجهات الرقابية',
      labelEn: "Regulators' observations",
      count: analytics.nfiDimensions.regulatory,
      color: '#2D6A4F',
    },
    {
      key: 'legal',
      labelAr: 'إجراءات قانونية',
      labelEn: 'Legal proceedings',
      count: analytics.nfiDimensions.legal,
      color: '#40916C',
    },
  ];
  const maxNfiCount = Math.max(1, ...nfiDimensionBars.map((d) => d.count));

  const overallEffectivenessCols = [
    {
      key: 'acceptable_adequate',
      count: analytics.overallControlEffectiveness.acceptable_adequate,
      color: '#006547',
      labelAr: 'مقبولة · كافية',
      labelEn: 'Acceptable · Adequate',
      fullAr: 'مخاطرة مقبولة / ضوابط رقابية كافية',
      fullEn: 'Acceptable Risk / adequate controls',
    },
    {
      key: 'acceptable_improvable',
      count: analytics.overallControlEffectiveness.acceptable_improvable,
      color: '#EAB308',
      labelAr: 'مقبولة · قابلة للتحسين',
      labelEn: 'Acceptable · Improvable',
      fullAr: 'مخاطرة مقبولة / ضوابط كافية ويمكن تحسينها',
      fullEn: 'Acceptable Risk / controls can be improved',
    },
    {
      key: 'unacceptable_needs_dev',
      count: analytics.overallControlEffectiveness.unacceptable_needs_dev,
      color: '#EA580C',
      labelAr: 'غير مقبولة · تطوير',
      labelEn: 'Unacceptable · Needs dev',
      fullAr: 'مخاطرة غير مقبولة / ضوابط تحتاج للتطوير',
      fullEn: 'Unacceptable Risk / controls need development',
    },
    {
      key: 'unacceptable_no_controls',
      count: analytics.overallControlEffectiveness.unacceptable_no_controls,
      color: '#DC2626',
      labelAr: 'غير مقبولة · بلا ضوابط',
      labelEn: 'Unacceptable · No controls',
      fullAr: 'مخاطرة غير مقبولة / لا توجد ضوابط',
      fullEn: 'Unacceptable Risk / no controls',
    },
  ];
  const maxOverallCol = Math.max(1, ...overallEffectivenessCols.map((c) => c.count));

  const portfolioKpis = [
    {
      key: 'profiles',
      value: analytics.portfolioCounts.risk_profiles,
      ar: 'عدد نماذج المخاطر',
      en: 'Risk Profiles',
    },
    {
      key: 'risks',
      value: analytics.portfolioCounts.total_risks,
      ar: 'عدد المخاطر',
      en: 'Risks',
    },
    {
      key: 'key_risks',
      value: analytics.portfolioCounts.key_risks,
      ar: 'عدد المخاطر الرئيسية',
      en: 'Key Risks',
    },
    {
      key: 'controls',
      value: analytics.portfolioCounts.total_controls,
      ar: 'عدد الضوابط الرقابية',
      en: 'Controls',
    },
    {
      key: 'actions',
      value: analytics.portfolioCounts.corrective_actions,
      ar: 'عدد الإجراءات التصحيحية',
      en: 'Corrective Actions',
    },
  ];

  return (
    <section
      aria-label={t('التحليلات التنفيذية والمصفوفة الحرارية للمخاطر', 'Executive Analytics and Risk Heatmap')}
      data-testid="executive-analytics-section"
      className="space-y-5 sm:space-y-6"
    >
      {/* Toolbar: Scope Filter + Portfolio KPI Strip + Financial Exposure Strip */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#DCDAD5] dark:border-slate-700 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3.5 border-b border-[#E5E3DE] dark:border-slate-700">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#09331F] to-[#006547] text-[#F79C1E] flex items-center justify-center shrink-0">
              <BarChart3 className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h3 className="text-base font-extrabold text-[#09331F] dark:text-emerald-300">
                  {t('تحليلات المحفظة والمصفوفة الحرارية', 'Portfolio Analytics & 5x5 Heatmap')}
                </h3>
                <InfoHint
                  title={t('مركز ذكاء المخاطر (Risk Intelligence)', 'Risk Intelligence Hub')}
                  description={t(
                    'لوحة تحليلية مجمّعة لقياس الخسائر المتوقعة قبل وبعد الضوابط على مستوى البنك أو وحدة واحدة وفق مصفوفة 5×5.',
                    'Consolidated analytics comparing inherent and residual loss exposure across the bank or a selected unit.'
                  )}
                />
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                {t('النطاق:', 'Scope:')}{' '}
                <span className="font-bold text-[#006547] dark:text-emerald-400">{activeUnitLabel}</span>
              </p>
            </div>
          </div>

          {/* Interactive Scope Segmented Filter */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center p-1 bg-[#F3F4F2] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-700 rounded-xl">
              <HoverTooltip
                title={t('نطاق المحفظة الكامل', 'Full Portfolio Scope')}
                description={t(
                  'عرض إحصاءات ومصفوفة المخاطر المجمعة لجميع وحدات العمل المصرح بها.',
                  'Display aggregated risk metrics and heatmap across all authorized units.'
                )}
                side="bottom"
              >
                <button
                  type="button"
                  data-testid="analytics-scope-all-btn"
                  onClick={() => {
                    setScopeMode('ALL');
                    setActiveCellCoord(null);
                  }}
                  className={`min-h-8 px-3 py-1 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    scopeMode === 'ALL'
                      ? 'bg-[#09331F] text-white'
                      : 'text-slate-700 dark:text-slate-300 hover:text-[#09331F] dark:hover:text-white'
                  }`}
                >
                  {t('كافة الوحدات', 'All Units')}
                </button>
              </HoverTooltip>
              <HoverTooltip
                title={t('تصفية بوحدة واحدة', 'Single Unit Filter')}
                description={t(
                  'حصر المصفوفة الحرارية ومؤشرات التعرض المالي في الوحدة المختارة فقط.',
                  'Filter heatmap and financial metrics to the selected unit only.'
                )}
                side="bottom"
              >
                <button
                  type="button"
                  data-testid="analytics-scope-selected-btn"
                  onClick={() => {
                    setScopeMode('SELECTED');
                    setActiveCellCoord(null);
                  }}
                  className={`min-h-8 px-3 py-1 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    scopeMode === 'SELECTED'
                      ? 'bg-[#09331F] text-white'
                      : 'text-slate-700 dark:text-slate-300 hover:text-[#09331F] dark:hover:text-white'
                  }`}
                >
                  {t('الوحدة المحددة', 'Selected Unit')}
                </button>
              </HoverTooltip>
            </div>

            {scopeMode === 'SELECTED' && units.length > 0 && (
              <select
                aria-label={t('تحديد وحدة العمل للتحليل', 'Select unit for analytics')}
                value={selectedUnitId || units[0].id}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === 'OTHER') {
                    setScopeMode('ALL');
                    setActiveCellCoord(null);
                    return;
                  }
                  onSelectUnitFilter(val);
                  setActiveCellCoord(null);
                }}
                className="min-h-9 px-3 py-1 text-xs font-bold bg-[#F8F8F6] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-600 rounded-xl text-[#09331F] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#006547]"
              >
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name_ar} ({u.code})
                  </option>
                ))}
                <option value="OTHER">{t('أخرى', 'All / Other')}</option>
              </select>
            )}
          </div>
        </div>

        {/* 5-Card NBE Portfolio Volume KPI Strip */}
        <div
          data-testid="portfolio-kpi-strip"
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3"
        >
          {portfolioKpis.map((kpi) => (
            <div
              key={kpi.key}
              className="rounded-xl border border-[#E5E3DE] dark:border-slate-700 bg-[#F8F8F6]/70 dark:bg-slate-800/60 px-3.5 py-3 flex flex-col justify-between"
            >
              <div className="text-2xl sm:text-3xl font-black font-mono tabular-nums text-[#09331F] dark:text-emerald-300 leading-none">
                {kpi.value}
              </div>
              <div className="mt-2">
                <div className="text-xs font-extrabold text-slate-800 dark:text-slate-100 leading-tight">
                  {t(kpi.ar, kpi.en)}
                </div>
                <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400 mt-0.5 leading-tight">
                  {t(kpi.en, kpi.ar)}
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Hairline Financial Exposure & Control Reduction Strip */}
        <div className={`grid grid-cols-1 sm:grid-cols-3 rounded-xl border border-[#E5E3DE] dark:border-slate-700 bg-[#F8F8F6]/70 dark:bg-slate-800/60 divide-y sm:divide-y-0 sm:divide-x ${isRtl ? 'sm:divide-x-reverse' : ''} divide-[#E5E3DE] dark:divide-slate-700`}>
          <div className="px-4 py-3">
            <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center justify-between gap-1">
              <span className="flex items-center gap-1">
                <span>{t('الخسارة السنوية الكامنة (IAL)', 'Inherent Annual Loss (IAL)')}</span>
                <InfoHint
                  title={t('IAL — الخسارة السنوية الكامنة', 'Inherent IAL')}
                  description={t(
                    'إجمالي التعرض المالي المتوقع سنوياً (الأثر الفردي × التكرار السنوي) قبل خصم أثر الضوابط الرقابية.',
                    'Expected annual loss before applying control risk reduction factors.'
                  )}
                />
              </span>
              <Activity className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            </div>
            <div className="text-lg sm:text-xl font-black text-amber-700 dark:text-amber-300 mt-1 font-mono tabular-nums">
              {formatCompactEgp(analytics.financialTotals.total_inherent_eal, isRtl)}{' '}
              <span className="text-xs font-bold">{t('ج.م', 'EGP')}</span>
            </div>
          </div>

          <div className="px-4 py-3">
            <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center justify-between gap-1">
              <span className="flex items-center gap-1">
                <span>{t('التعرض المتبقي (Residual)', 'Residual Exposure')}</span>
                <InfoHint
                  title={t('صافي التعرض المتبقي', 'Net Residual Exposure')}
                  description={t(
                    'الخسارة السنوية المتوقعة بعد تطبيق أعلى معامل خفض رقابي مؤهل (MAX RRF) وفق معادلة: الكامن × (1 - RRF).',
                    'Residual annual loss after applying MAX RRF = Inherent x (1 - RRF).'
                  )}
                />
              </span>
              <Shield className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
            </div>
            <div className="text-lg sm:text-xl font-black text-sky-700 dark:text-sky-300 mt-1 font-mono tabular-nums">
              {formatCompactEgp(analytics.financialTotals.total_residual_eal, isRtl)}{' '}
              <span className="text-xs font-bold">{t('ج.م', 'EGP')}</span>
            </div>
          </div>

          <div className="px-4 py-3">
            <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center justify-between gap-1">
              <span className="flex items-center gap-1">
                <span>{t('نسبة خفض الضوابط', 'Control Reduction %')}</span>
                <InfoHint
                  title={t('كفاءة الخفض بالضوابط', 'Mitigation Efficiency')}
                  description={t(
                    `وفر مالي مقدّر: ${formatCompactEgp(analytics.financialTotals.risk_reduction_amount, true)} ج.م بفضل الضوابط المطبقة والمؤهلة نطاقياً.`,
                    `Mitigated exposure: ${formatCompactEgp(analytics.financialTotals.risk_reduction_amount, false)} EGP.`
                  )}
                />
              </span>
              <TrendingDown className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            </div>
            <div className="text-lg sm:text-xl font-black text-emerald-700 dark:text-emerald-300 mt-1 font-mono tabular-nums">
              {analytics.financialTotals.risk_reduction_pct}%
            </div>
          </div>
        </div>

        {/* Visual Charts Showcase (Row 1: Exposure & Overall Rating | Row 2: 3 Donuts | Row 3: Horizontal Bars) */}
        <div
          data-testid="dashboard-visual-charts-grid"
          className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-1"
        >
          {/* Chart 1: Multi-Ring Radial Donut Gauge */}
          <div className="lg:col-span-4 rounded-2xl border border-[#E5E3DE] dark:border-slate-700 bg-[#F8F8F6]/70 dark:bg-slate-800/50 p-4 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div>
                <h4 className="text-xs font-extrabold text-[#09331F] dark:text-emerald-300">
                  {t('دائرة خفض المخاطر وتوزيع المتبقي', 'Mitigation Ring & Residual Mix')}
                </h4>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">
                  {t('الحلقة الخارجية: التوزيع · الداخلية: نسبة الخفض', 'Outer: Rating Mix · Inner: Mitigation')}
                </p>
              </div>
              <span className="text-[11px] font-mono font-black text-emerald-700 dark:text-emerald-300 tabular-nums">
                {scopedRisks.length} {t('مخاطر', 'risks')}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 my-auto py-1">
              <svg
                viewBox="0 0 150 150"
                className="w-28 h-28 shrink-0"
                role="img"
                aria-label={t('مؤشر خفض المخاطر وتوزيع المتبقي', 'Risk mitigation and residual donut chart')}
              >
                <circle
                  cx="75"
                  cy="75"
                  r="54"
                  fill="none"
                  stroke="currentColor"
                  className="text-slate-200 dark:text-slate-700"
                  strokeWidth="12"
                />
                {residualArcs.map((arc) =>
                  arc.value > 0 ? (
                    <circle
                      key={arc.label}
                      cx="75"
                      cy="75"
                      r="54"
                      fill="none"
                      stroke={arc.color}
                      strokeWidth="12"
                      strokeDasharray={arc.dasharray}
                      strokeDashoffset={arc.dashoffset}
                      transform="rotate(-90 75 75)"
                    />
                  ) : null
                )}
                <circle
                  cx="75"
                  cy="75"
                  r="36"
                  fill="none"
                  stroke="currentColor"
                  className="text-slate-200 dark:text-slate-700"
                  strokeWidth="8"
                />
                <circle
                  cx="75"
                  cy="75"
                  r="36"
                  fill="none"
                  stroke="#0EA5E9"
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={mitigationDash}
                  transform="rotate(-90 75 75)"
                />
                <text
                  x="75"
                  y="71"
                  textAnchor="middle"
                  className="fill-[#09331F] dark:fill-white font-mono font-black"
                  style={{ fontSize: '18px' }}
                >
                  {mitigationPct}%
                </text>
                <text
                  x="75"
                  y="88"
                  textAnchor="middle"
                  className="fill-slate-500 dark:fill-slate-300 font-bold"
                  style={{ fontSize: '9px' }}
                >
                  {t('خفض RRF', 'RRF Cut')}
                </text>
              </svg>

              <div className="flex-1 space-y-1.5 text-[11px]">
                {residualArcs.map((seg) => (
                  <div key={seg.label} className="flex items-center justify-between gap-1.5">
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: seg.color }}
                      />
                      <span className="truncate font-bold text-slate-700 dark:text-slate-200">{seg.label}</span>
                    </span>
                    <span className="font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums shrink-0">
                      {seg.value} ({seg.pct}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Chart 2: Grouped Vertical Bar Chart (Inherent vs Residual Exposure) */}
          <div className="lg:col-span-4 rounded-2xl border border-[#E5E3DE] dark:border-slate-700 bg-[#F8F8F6]/70 dark:bg-slate-800/50 p-4 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div>
                <h4 className="text-xs font-extrabold text-[#09331F] dark:text-emerald-300">
                  {t('مقارنة الكامن مقابل المتبقي', 'Inherent vs Residual Exposure')}
                </h4>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">
                  {t('أعمدة مجمّعة للتعرض المالي السنوي', 'Grouped annual financial loss columns')}
                </p>
              </div>
              <div className="flex items-center gap-2.5 text-[10px] font-bold">
                <span className="flex items-center gap-1 text-amber-700 dark:text-amber-300">
                  <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" />
                  {t('كامن', 'Inherent')}
                </span>
                <span className="flex items-center gap-1 text-sky-700 dark:text-sky-300">
                  <span className="w-2.5 h-2.5 rounded-xs bg-sky-500 inline-block" />
                  {t('متبقي', 'Residual')}
                </span>
              </div>
            </div>

            {groupedBars.length > 0 ? (
              <svg
                viewBox="0 0 320 148"
                className="w-full h-36 overflow-visible"
                role="img"
                aria-label={t('رسم بياني عمودي للتعرض المالي قبل وبعد الضوابط', 'Grouped bar chart comparing inherent vs residual IAL')}
              >
                <defs>
                  <linearGradient id="rcsaInherentGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#F59E0B" />
                    <stop offset="100%" stopColor="#EA580C" />
                  </linearGradient>
                  <linearGradient id="rcsaResidualGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#38BDF8" />
                    <stop offset="100%" stopColor="#0284C7" />
                  </linearGradient>
                </defs>
                {[20, 52, 84, 116].map((yPos) => (
                  <line
                    key={yPos}
                    x1="10"
                    y1={yPos}
                    x2="310"
                    y2={yPos}
                    stroke="currentColor"
                    className="text-slate-200 dark:text-slate-700"
                    strokeDasharray="3 3"
                    strokeWidth="1"
                  />
                ))}
                {groupedBars.map((bar, idx) => {
                  const slotWidth = 300 / groupedBars.length;
                  const cx = 10 + slotWidth * idx + slotWidth / 2;
                  const barW = Math.min(18, Math.max(10, slotWidth * 0.28));
                  const inhH = Math.max(4, Math.round((bar.inherent / maxBarEal) * 96));
                  const resH = Math.max(4, Math.round((bar.residual / maxBarEal) * 96));
                  return (
                    <g key={bar.label}>
                      <rect
                        x={cx - barW - 2}
                        y={116 - inhH}
                        width={barW}
                        height={inhH}
                        rx="3"
                        fill="url(#rcsaInherentGrad)"
                      />
                      <rect
                        x={cx + 2}
                        y={116 - resH}
                        width={barW}
                        height={resH}
                        rx="3"
                        fill="url(#rcsaResidualGrad)"
                      />
                      <text
                        x={cx}
                        y="134"
                        textAnchor="middle"
                        className="fill-slate-600 dark:fill-slate-300 font-mono font-bold"
                        style={{ fontSize: '9px' }}
                      >
                        {bar.label.length > 9 ? bar.label.slice(0, 9) : bar.label}
                      </text>
                    </g>
                  );
                })}
              </svg>
            ) : (
              <div className="py-8 text-center text-xs text-slate-500">
                {t('لا توجد بيانات كافية للعرض.', 'Insufficient exposure data.')}
              </div>
            )}
          </div>

          {/* Chart 3: Overall Control Effectiveness (4 Colored Vertical Columns) */}
          <div
            data-testid="chart-overall-effectiveness"
            className="lg:col-span-4 rounded-2xl border border-[#E5E3DE] dark:border-slate-700 bg-[#F8F8F6]/70 dark:bg-slate-800/50 p-4 flex flex-col justify-between space-y-3"
          >
            <div>
              <h4 className="text-xs font-extrabold text-[#09331F] dark:text-emerald-300">
                {t('التقييم النهائي للمخاطرة وفاعلية الضوابط', 'Risk assessment and control effectiveness')}
              </h4>
              <p className="text-[10px] text-slate-500 dark:text-slate-400">
                {t('توزيع المخاطر حسب كفاية الضوابط وقبول الخطر', 'Risk breakdown by control adequacy & risk acceptance')}
              </p>
            </div>

            <div className="grid grid-cols-4 gap-2 items-end h-28 pt-2">
              {overallEffectivenessCols.map((col) => {
                const heightPct = col.count > 0 ? Math.max(18, Math.round((col.count / maxOverallCol) * 100)) : 6;
                return (
                  <div
                    key={col.key}
                    className="flex flex-col items-center justify-end h-full gap-1"
                    title={t(col.fullAr, col.fullEn)}
                  >
                    <span className="text-xs font-black font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {col.count}
                    </span>
                    <div className="w-full flex items-end justify-center flex-1">
                      <div
                        style={{ height: `${heightPct}%`, backgroundColor: col.color }}
                        className="w-7 sm:w-8 rounded-t-md transition-all duration-300"
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[10px]">
              {overallEffectivenessCols.map((col) => (
                <div key={col.key} className="flex items-center gap-1.5 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: col.color }}
                  />
                  <span className="truncate font-bold text-slate-700 dark:text-slate-300">
                    {t(col.labelAr, col.labelEn)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Chart 4: Control Method Donut (Automated / Semi-Auto / Manual) */}
          <div
            data-testid="chart-control-method"
            className="lg:col-span-4 rounded-2xl border border-[#E5E3DE] dark:border-slate-700 bg-[#F8F8F6]/70 dark:bg-slate-800/50 p-4 flex flex-col justify-between space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-extrabold text-[#09331F] dark:text-emerald-300">
                  {t('آلية تطبيق الضوابط', 'Control Method')}
                </h4>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">
                  {t('توزيع الضوابط بين آلي وشبه آلي ويدوي', 'Automated vs semi-automated vs manual')}
                </p>
              </div>
              <span className="text-[11px] font-mono font-black text-[#006547] dark:text-emerald-300 tabular-nums">
                {totalControlsRaw} {t('ضابط', 'ctrls')}
              </span>
            </div>

            <div className="flex items-center gap-3 my-auto">
              <svg
                viewBox="0 0 116 116"
                className="w-24 h-24 shrink-0"
                role="img"
                aria-label={t('آلية تطبيق الضوابط', 'Control method donut chart')}
              >
                <circle
                  cx="58"
                  cy="58"
                  r="44"
                  fill="none"
                  stroke="currentColor"
                  className="text-slate-200 dark:text-slate-700"
                  strokeWidth="12"
                />
                {controlMethodArcs.map((arc) =>
                  arc.value > 0 ? (
                    <circle
                      key={arc.label}
                      cx="58"
                      cy="58"
                      r="44"
                      fill="none"
                      stroke={arc.color}
                      strokeWidth="12"
                      strokeDasharray={arc.dasharray}
                      strokeDashoffset={arc.dashoffset}
                      transform="rotate(-90 58 58)"
                    />
                  ) : null
                )}
                <text
                  x="58"
                  y="56"
                  textAnchor="middle"
                  className="fill-[#09331F] dark:fill-white font-mono font-black"
                  style={{ fontSize: '15px' }}
                >
                  {totalControlsRaw > 0 ? `${Math.round((autoCount / totalControlsDenom) * 100)}%` : '0%'}
                </text>
                <text
                  x="58"
                  y="70"
                  textAnchor="middle"
                  className="fill-slate-500 dark:fill-slate-300 font-bold"
                  style={{ fontSize: '8px' }}
                >
                  {t('آلي', 'Auto')}
                </text>
              </svg>

              <div className="flex-1 space-y-1.5 text-[11px]">
                {controlMethodArcs.map((seg) => (
                  <div key={seg.label} className="flex items-center justify-between gap-1.5">
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: seg.color }}
                      />
                      <span className="truncate font-bold text-slate-700 dark:text-slate-200">{seg.label}</span>
                    </span>
                    <span className="font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums shrink-0">
                      {seg.pct}% ({seg.value})
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Chart 5: Control Rating Donut (Effective % Center) */}
          <div
            data-testid="chart-control-rating"
            className="lg:col-span-4 rounded-2xl border border-[#E5E3DE] dark:border-slate-700 bg-[#F8F8F6]/70 dark:bg-slate-800/50 p-4 flex flex-col justify-between space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-extrabold text-[#09331F] dark:text-emerald-300">
                  {t('مدى فاعلية الضوابط الرقابية', 'Control Rating')}
                </h4>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">
                  {t('نسبة الفاعلية والحاجة للتطوير', 'Effective vs needs development vs missing')}
                </p>
              </div>
              <span className="text-[11px] font-mono font-black text-indigo-700 dark:text-indigo-300 tabular-nums">
                RRF {analytics.controlAnalytics.avg_rrf_pct}%
              </span>
            </div>

            <div className="flex items-center gap-3 my-auto">
              <svg
                viewBox="0 0 116 116"
                className="w-24 h-24 shrink-0"
                role="img"
                aria-label={t('مدى فاعلية الضوابط الرقابية', 'Control effectiveness rating donut chart')}
              >
                <circle
                  cx="58"
                  cy="58"
                  r="44"
                  fill="none"
                  stroke="currentColor"
                  className="text-slate-200 dark:text-slate-700"
                  strokeWidth="12"
                />
                {controlRatingArcs.map((arc) =>
                  arc.value > 0 ? (
                    <circle
                      key={arc.label}
                      cx="58"
                      cy="58"
                      r="44"
                      fill="none"
                      stroke={arc.color}
                      strokeWidth="12"
                      strokeDasharray={arc.dasharray}
                      strokeDashoffset={arc.dashoffset}
                      transform="rotate(-90 58 58)"
                    />
                  ) : null
                )}
                <text
                  x="58"
                  y="56"
                  textAnchor="middle"
                  className="fill-[#09331F] dark:fill-white font-mono font-black"
                  style={{ fontSize: '16px' }}
                >
                  {analytics.controlAnalytics.effectiveness_pcts.effective}%
                </text>
                <text
                  x="58"
                  y="70"
                  textAnchor="middle"
                  className="fill-slate-500 dark:fill-slate-300 font-bold"
                  style={{ fontSize: '8px' }}
                >
                  {t('فعالة', 'Effective')}
                </text>
              </svg>

              <div className="flex-1 space-y-1.5 text-[11px]">
                {controlRatingArcs.map((seg) => (
                  <div key={seg.label} className="flex items-center justify-between gap-1.5">
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: seg.color }}
                      />
                      <span className="truncate font-bold text-slate-700 dark:text-slate-200">{seg.label}</span>
                    </span>
                    <span className="font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums shrink-0">
                      {seg.pct}% ({seg.value})
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Chart 6: ESG Sustainability Risks Donut */}
          <div
            data-testid="chart-esg-risks"
            className="lg:col-span-4 rounded-2xl border border-[#E5E3DE] dark:border-slate-700 bg-[#F8F8F6]/70 dark:bg-slate-800/50 p-4 flex flex-col justify-between space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-extrabold text-[#09331F] dark:text-emerald-300">
                  {t('مخاطر الاستدامة (ESG Risks)', 'ESG Risks')}
                </h4>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">
                  {t('بيئية · اجتماعية · حوكمة', 'Environmental · Social · Governance')}
                </p>
              </div>
              <span className="text-[11px] font-mono font-black text-slate-700 dark:text-slate-300 tabular-nums">
                {analytics.esgDistribution.total_tags} {t('وسم', 'tags')}
              </span>
            </div>

            {analytics.esgDistribution.total_tags > 0 ? (
              <div className="flex items-center gap-3 my-auto">
                <svg
                  viewBox="0 0 116 116"
                  className="w-24 h-24 shrink-0"
                  role="img"
                  aria-label={t('توزيع مخاطر الاستدامة', 'ESG risks donut chart')}
                >
                  <circle
                    cx="58"
                    cy="58"
                    r="44"
                    fill="none"
                    stroke="currentColor"
                    className="text-slate-200 dark:text-slate-700"
                    strokeWidth="12"
                  />
                  {esgArcs.map((arc) =>
                    arc.value > 0 ? (
                      <circle
                        key={arc.label}
                        cx="58"
                        cy="58"
                        r="44"
                        fill="none"
                        stroke={arc.color}
                        strokeWidth="12"
                        strokeDasharray={arc.dasharray}
                        strokeDashoffset={arc.dashoffset}
                        transform="rotate(-90 58 58)"
                      />
                    ) : null
                  )}
                  <text
                    x="58"
                    y="56"
                    textAnchor="middle"
                    className="fill-[#09331F] dark:fill-white font-mono font-black"
                    style={{ fontSize: '15px' }}
                  >
                    {analytics.esgDistribution.pct_G}%
                  </text>
                  <text
                    x="58"
                    y="70"
                    textAnchor="middle"
                    className="fill-slate-500 dark:fill-slate-300 font-bold"
                    style={{ fontSize: '8px' }}
                  >
                    {t('حوكمة', 'Gov')}
                  </text>
                </svg>

                <div className="flex-1 space-y-1.5 text-[11px]">
                  {esgArcs.map((seg) => (
                    <div key={seg.label} className="flex items-center justify-between gap-1.5">
                      <span className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-xs shrink-0"
                          style={{ backgroundColor: seg.color }}
                        />
                        <span className="truncate font-bold text-slate-700 dark:text-slate-200">{seg.label}</span>
                      </span>
                      <span className="font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums shrink-0">
                        {seg.pct}% ({seg.value})
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                {t('لا توجد وسوم استدامة مصنفة في هذا النطاق.', 'No ESG risk tags classified in this scope.')}
              </div>
            )}
          </div>

          {/* Chart 7: Control Types Horizontal Bars (Preventive / Detective / Corrective) */}
          <div
            data-testid="chart-control-types"
            className="lg:col-span-6 rounded-2xl border border-[#E5E3DE] dark:border-slate-700 bg-[#F8F8F6]/70 dark:bg-slate-800/50 p-4 flex flex-col justify-between space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-extrabold text-[#09331F] dark:text-emerald-300">
                  {t('تصنيف الضوابط الرقابية', 'Control Types')}
                </h4>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">
                  {t('مانعة · كاشفة · تصحيحية (النسبة والعدد)', 'Preventive · Detective · Corrective share & count')}
                </p>
              </div>
              <span className="text-[11px] font-mono font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                {totalControlsRaw} {t('ضابط', 'total')}
              </span>
            </div>

            <div className="space-y-3">
              {controlTypeBars.map((bar) => (
                <div key={bar.key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-bold text-slate-800 dark:text-slate-100">
                      {t(bar.labelAr, bar.labelEn)}{' '}
                      <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                        ({t(bar.labelEn, bar.labelAr)})
                      </span>
                    </span>
                    <span className="font-mono font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                      {bar.pct}% ({bar.count})
                    </span>
                  </div>
                  <div className="h-3 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                    <div
                      style={{ width: `${bar.pct > 0 ? Math.max(4, bar.pct) : 0}%`, backgroundColor: bar.color }}
                      className="h-full rounded-full transition-all duration-300"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Chart 8: Non-Financial Impact 4-Dimension Horizontal Bars */}
          <div
            data-testid="chart-nfi-dimensions"
            className="lg:col-span-6 rounded-2xl border border-[#E5E3DE] dark:border-slate-700 bg-[#F8F8F6]/70 dark:bg-slate-800/50 p-4 flex flex-col justify-between space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-extrabold text-[#09331F] dark:text-emerald-300">
                  {t('الأثر غير المالي (Non-Financial Impact)', 'Non-Financial Impact')}
                </h4>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">
                  {t('توزيع المخاطر ذات الأثر غير المالي المتوسط فأعلى حسب البعد', 'Risks with Medium+ NFI severity across the 4 official dimensions')}
                </p>
              </div>
              <span className="text-[11px] font-mono font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                {scopedRisks.length} {t('مخاطر', 'risks')}
              </span>
            </div>

            <div className="space-y-2.5">
              {nfiDimensionBars.map((dim) => {
                const widthPct = dim.count > 0 ? Math.max(8, Math.round((dim.count / maxNfiCount) * 100)) : 0;
                return (
                  <div key={dim.key} className="space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="font-bold text-slate-800 dark:text-slate-100">
                        {t(dim.labelAr, dim.labelEn)}{' '}
                        <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                          ({t(dim.labelEn, dim.labelAr)})
                        </span>
                      </span>
                      <span className="font-mono font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                        {dim.count}
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                      <div
                        style={{ width: `${widthPct}%`, backgroundColor: dim.color }}
                        className="h-full rounded-full transition-all duration-300"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Clean Segmented View Switcher to keep UI uncrowded */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#F3F4F2] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-700 rounded-xl">
            <HoverTooltip
              title={t('المصفوفة الحرارية 5×5', '5x5 Risk Heatmap')}
              description={t(
                'خريطة تفاعلية لتوزيع المخاطر حسب التكرار والأثر مع نافذة فحص لكل خلية.',
                'Interactive 5x5 frequency vs. impact risk map with cell drill-down.'
              )}
              side="bottom"
            >
              <button
                type="button"
                data-testid="analytics-tab-heatmap"
                onClick={() => setActiveTab('HEATMAP')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  activeTab === 'HEATMAP'
                    ? 'bg-[#09331F] text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:text-[#09331F] dark:hover:text-white'
                }`}
              >
                {t('المصفوفة الحرارية 5×5', '5x5 Risk Heatmap')}
              </button>
            </HoverTooltip>
            <HoverTooltip
              title={t('تركز بازل وكفاءة الضوابط', 'Basel II & Controls')}
              description={t(
                'توزيع المخاطر عبر فئات بازل II الثمانية وتحليل الضوابط المحورية وأعلى RRF.',
                'Basel II L1 concentration and key control RRF breakdown.'
              )}
              side="bottom"
            >
              <button
                type="button"
                data-testid="analytics-tab-concentration"
                onClick={() => setActiveTab('CONCENTRATION')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  activeTab === 'CONCENTRATION'
                    ? 'bg-[#09331F] text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:text-[#09331F] dark:hover:text-white'
                }`}
              >
                {t('تصنيفات بازل والضوابط', 'Basel II & Controls')}
              </button>
            </HoverTooltip>
            <HoverTooltip
              title={t('خطط العمل التصحيحية', 'Action Plans Tracker')}
              description={t(
                'متابعة حالة ومواعيد تنفيذ الخطط التصحيحية المرتبطة بالمخاطر.',
                'Corrective action plans and SLA tracker.'
              )}
              side="bottom"
            >
              <button
                type="button"
                data-testid="analytics-tab-remediation"
                onClick={() => setActiveTab('REMEDIATION')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  activeTab === 'REMEDIATION'
                    ? 'bg-[#09331F] text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:text-[#09331F] dark:hover:text-white'
                }`}
              >
                {t('خطط العمل التصحيحية', 'Action Plans')} ({analytics.actionPlansSummary.total})
              </button>
            </HoverTooltip>
            <HoverTooltip
              title={t('عرض كافة اللوحات', 'Show All Views')}
              description={t('عرض جميع الألواح التحليلية معاً في نفس الصفحة.', 'Show all analytical views together.')}
              side="bottom"
            >
              <button
                type="button"
                data-testid="analytics-tab-all"
                onClick={() => setActiveTab('ALL')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  activeTab === 'ALL'
                    ? 'bg-[#006547] text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:text-[#09331F] dark:hover:text-white'
                }`}
              >
                {t('عرض الكل', 'Show All')}
              </button>
            </HoverTooltip>
          </div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {t('مرّر المؤشر على أي عنصر لمعرفة وظيفته', 'Hover any metric or cell for details')}
          </span>
        </div>
      </div>

      {/* Main Row 1: 5x5 Interactive Heatmap + Cell Drill-Down Inspector */}
      {(activeTab === 'HEATMAP' || activeTab === 'ALL') && (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* 5x5 NBE Risk Heatmap */}
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-[#DCDAD5] dark:border-slate-700 p-4 sm:p-5 flex flex-col justify-between">
          <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-[#E5E3DE] dark:border-slate-700">
              <div className="flex items-center gap-2">
                <Grid className="w-4 h-4 text-[#006547] dark:text-emerald-400 shrink-0" />
                <h4 className="text-sm font-extrabold text-[#09331F] dark:text-emerald-300">
                  {t('خريطة المخاطر الحرارية (NBE 5×5)', 'NBE 5x5 Risk Heatmap')}
                </h4>
                <InfoHint
                  title={t('المصفوفة الحرارية التفاعلية', 'Interactive 5x5 Heatmap')}
                  description={t(
                    'تموضع المخاطر وفق التكرار السنوي (محور عمودي) والأثر المالي (محور أفقي). انقر على أي خلية لفحص مخاطرها بالجانب.',
                    'Risks plotted by annual frequency vs. financial impact. Click any cell to inspect risks.'
                  )}
                />
              </div>

              <div className="inline-flex items-center p-1 bg-[#F3F4F2] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-700 rounded-xl self-start sm:self-auto">
                <HoverTooltip
                  title={t('الخطر الكامن (Inherent)', 'Inherent Risk')}
                  description={t('تقييم شدة المخاطرة قبل خصم أثر الضوابط الرقابية.', 'Severity before controls.')}
                  side="bottom"
                >
                  <button
                    type="button"
                    data-testid="heatmap-toggle-inherent"
                    onClick={() => {
                      setHeatmapMode('INHERENT');
                      setActiveCellCoord(null);
                    }}
                    className={`min-h-8 px-3 py-1 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      heatmapMode === 'INHERENT'
                        ? 'bg-[#09331F] text-white'
                        : 'text-slate-700 dark:text-slate-300 hover:text-[#09331F] dark:hover:text-white'
                    }`}
                  >
                    {t('الخطر الكامن', 'Inherent')}
                  </button>
                </HoverTooltip>
                <HoverTooltip
                  title={t('الخطر المتبقي (Residual)', 'Residual Risk')}
                  description={t('تقييم شدة المخاطرة بعد تطبيق معامل خفض الضوابط (MAX RRF).', 'Severity after MAX RRF.')}
                  side="bottom"
                >
                  <button
                    type="button"
                    data-testid="heatmap-toggle-residual"
                    onClick={() => {
                      setHeatmapMode('RESIDUAL');
                      setActiveCellCoord(null);
                    }}
                    className={`min-h-8 px-3 py-1 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      heatmapMode === 'RESIDUAL'
                        ? 'bg-[#006547] text-white'
                        : 'text-slate-700 dark:text-slate-300 hover:text-[#006547] dark:hover:text-emerald-300'
                    }`}
                  >
                    {t('الخطر المتبقي', 'Residual')}
                  </button>
                </HoverTooltip>
              </div>
            </div>

            {/* 5x5 Matrix Table */}
            <div className="mt-4 overflow-x-auto">
              <div className="min-w-[340px]">
                <div className="grid grid-cols-6 gap-1.5 items-stretch">
                  <div className="flex items-center justify-center text-[10px] font-bold text-slate-500 dark:text-slate-400 p-1">
                    {t('التكرار \\ الأثر', 'Freq \\ Impact')}
                  </div>
                  {([1, 2, 3, 4, 5] as const).map((imp) => {
                    const impLabel = isRtl ? IMPACT_BAND_LABELS_AR[imp] : IMPACT_BAND_LABELS_EN[imp];
                    return (
                      <div
                        key={`col-h-${imp}`}
                        className="text-center py-1.5 px-1 bg-[#F8F8F6] dark:bg-slate-800 border border-[#E5E3DE] dark:border-slate-700 rounded-lg"
                      >
                        <div className="text-[11px] font-extrabold text-[#09331F] dark:text-emerald-300">
                          {impLabel.short}
                        </div>
                        <div className="text-[9px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          {impLabel.range}
                        </div>
                      </div>
                    );
                  })}

                  {activeHeatmapGrid.map((row) => {
                    const freqLevel = row[0].freqLevel;
                    const freqLabel = isRtl
                      ? FREQUENCY_BAND_LABELS_AR[freqLevel]
                      : FREQUENCY_BAND_LABELS_EN[freqLevel];
                    return (
                      <React.Fragment key={`row-${freqLevel}`}>
                        <div className="flex flex-col items-center justify-center p-1.5 bg-[#F8F8F6] dark:bg-slate-800 border border-[#E5E3DE] dark:border-slate-700 rounded-lg text-center">
                          <span className="text-[11px] font-extrabold text-[#09331F] dark:text-emerald-300">
                            {freqLabel.short}
                          </span>
                          <span className="text-[9px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            {freqLabel.detail}
                          </span>
                        </div>
                        {row.map((cell) => {
                          const style = HEATMAP_CELL_TONE_CLASSES[cell.tone];
                          const isSelectedCell =
                            resolvedCell?.freqLevel === cell.freqLevel &&
                            resolvedCell?.impactLevel === cell.impactLevel;
                          const count = cell.risks.length;
                          const cellFreqShort = (isRtl
                            ? FREQUENCY_BAND_LABELS_AR[cell.freqLevel]
                            : FREQUENCY_BAND_LABELS_EN[cell.freqLevel]
                          ).short;
                          const cellImpShort = (isRtl
                            ? IMPACT_BAND_LABELS_AR[cell.impactLevel]
                            : IMPACT_BAND_LABELS_EN[cell.impactLevel]
                          ).short;

                          return (
                            <HoverTooltip
                              key={`cell-${cell.freqLevel}-${cell.impactLevel}`}
                              title={`${t('درجة', 'Level')} ${isRtl ? style.labelAr : style.labelEn} (${cell.tone})`}
                              description={`${cellFreqShort} · ${cellImpShort} — ${count}`}
                              className="block w-full"
                            >
                              <button
                                type="button"
                                data-testid={`heatmap-cell-${cell.freqLevel}-${cell.impactLevel}`}
                                aria-label={`${cellFreqShort} / ${cellImpShort}: ${count}`}
                                onClick={() =>
                                  setActiveCellCoord({ freq: cell.freqLevel, impact: cell.impactLevel })
                                }
                                className={`w-full min-h-12 sm:min-h-14 rounded-xl border transition-all flex flex-col items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#09331F] ${
                                  isSelectedCell
                                    ? `${style.activeBg} border-[#09331F] ring-2 ring-[#09331F]/30`
                                    : `${style.bg} ${style.text} ${style.border}`
                                }`}
                              >
                                <span
                                  className={`text-sm sm:text-base font-black font-mono tabular-nums ${
                                    count === 0 && !isSelectedCell ? 'opacity-35' : ''
                                  }`}
                                >
                                  {count}
                                </span>
                                <span className="text-[9px] font-bold opacity-85">
                                  {cell.tone}
                                </span>
                              </button>
                            </HoverTooltip>
                          );
                        })}
                      </React.Fragment>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-[#E5E3DE] dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-500" />{t('L منخفض', 'L Low')}</span>
              <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-400" />{t('M متوسط', 'M Med')}</span>
              <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-orange-500" />{t('H كبير', 'H High')}</span>
              <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-rose-500" />{t('VH كبير جداً', 'VH Very High')}</span>
              <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-red-800" />{t('C كارثي', 'C Critical')}</span>
            </div>
            <span className="font-mono tabular-nums text-[#09331F] dark:text-emerald-300 font-bold">
              {t('الوضع:', 'Mode:')}{' '}
              {heatmapMode === 'INHERENT'
                ? t('قبل الضوابط', 'Inherent')
                : t('بعد الضوابط (RRF)', 'Residual (RRF)')}
            </span>
          </div>
        </div>

        {/* Drill-Down Inspector for Selected Heatmap Cell */}
        <div
          data-testid="heatmap-drilldown-panel"
          className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-[#DCDAD5] dark:border-slate-700 p-4 sm:p-5 flex flex-col justify-between"
        >
          <div className="space-y-3">
            <div className="pb-3 border-b border-[#E5E3DE] dark:border-slate-700 flex items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-extrabold text-[#09331F] dark:text-emerald-300">
                  {t('تفاصيل الخلية المحددة', 'Selected Cell Details')}
                </h4>
                {resolvedCell ? (
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 tabular-nums">
                    {t('التكرار:', 'Freq:')}{' '}
                    {(isRtl ? FREQUENCY_BAND_LABELS_AR[resolvedCell.freqLevel] : FREQUENCY_BAND_LABELS_EN[resolvedCell.freqLevel]).short} ·{' '}
                    {t('الأثر:', 'Impact:')}{' '}
                    {(isRtl ? IMPACT_BAND_LABELS_AR[resolvedCell.impactLevel] : IMPACT_BAND_LABELS_EN[resolvedCell.impactLevel]).short} ·{' '}
                    <span className="font-bold text-[#09331F] dark:text-emerald-300">
                      {isRtl
                        ? HEATMAP_CELL_TONE_CLASSES[resolvedCell.tone].labelAr
                        : HEATMAP_CELL_TONE_CLASSES[resolvedCell.tone].labelEn}
                    </span>
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                    {t('لا توجد مخاطر مسجلة في النطاق المحدد', 'No risks recorded in selected scope')}
                  </p>
                )}
              </div>
              {resolvedCell && (
                <span className="text-xs font-mono font-bold text-[#006547] dark:text-emerald-400 tabular-nums">
                  {resolvedCell.risks.length} {t('مخاطر', 'risks')}
                </span>
              )}
            </div>

            {resolvedCell && resolvedCell.risks.length > 0 ? (
              <div className="space-y-2.5 max-h-[340px] overflow-y-auto pl-1">
                {resolvedCell.risks.map((risk) => (
                  <div
                    key={risk.risk_id}
                    className="p-3 rounded-xl bg-[#F8F8F6] dark:bg-slate-800 border border-[#E5E3DE] dark:border-slate-700 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[11px] font-bold text-[#006547] dark:text-emerald-400 flex flex-wrap items-center gap-1.5">
                          <span className="font-mono tabular-nums">{risk.risk_code}</span>
                          <span className="text-slate-400" aria-hidden="true">·</span>
                          <span className="truncate">{risk.unit_name_ar}</span>
                        </div>
                        <div className="text-xs font-extrabold text-[#09331F] dark:text-slate-100 mt-0.5 leading-snug">
                          {risk.process_name}
                        </div>
                      </div>
                      <HoverTooltip
                        title={t('انتقال مباشر للمخاطرة', 'Open Risk in Matrix')}
                        description={t(
                          'فتح هذه المخاطرة في جدول RCSA التفاعلي لتعديلها أو اعتماد ضوابطها.',
                          'Open this risk directly inside the RCSA matrix.'
                        )}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            onNavigate?.({
                              page: 'rcsa-table',
                              unitId: risk.unit_id,
                              assessmentId: risk.assessment_id,
                              riskId: risk.risk_id,
                            })
                          }
                          className="min-h-8 px-2.5 py-1 rounded-lg bg-[#006547] hover:bg-[#09331F] text-white text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer whitespace-nowrap"
                        >
                          <span>{t('عرض', 'View')}</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      </HoverTooltip>
                    </div>

                    <p className="text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed line-clamp-2">
                      {risk.risk_description}
                    </p>

                    <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                      <span>{t('الكامن:', 'Inherent:')} {risk.inherent_risk_rating || '-'}</span>
                      <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                      <span>{t('المتبقي:', 'Residual:')} {risk.residual_risk_rating || '-'}</span>
                      <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                      <span>RRF: {Math.round(Number(risk.applied_max_rrf || 0) * 100)}%</span>
                      <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                      <span>{t('الضوابط:', 'Controls:')} {risk.controls_count}</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400 bg-[#F8F8F6] dark:bg-slate-800 rounded-xl border border-[#E5E3DE] dark:border-slate-700">
                {t(
                  `هذه الخلية خالية من المخاطر في الوضع الحالي (${heatmapMode === 'INHERENT' ? 'الخطر الكامن' : 'الخطر المتبقي'}).`,
                  `No risks in this cell under ${heatmapMode.toLowerCase()} mode.`
                )}
              </div>
            )}
          </div>
        </div>
      </div>
      )}

      {/* Main Row 2: Basel II Category Concentration & Control Effectiveness */}
      {(activeTab === 'CONCENTRATION' || activeTab === 'ALL') && (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Basel II Category Breakdown — Multi-Color Bars */}
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 rounded-2xl border border-[#DCDAD5] dark:border-slate-700 p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E5E3DE] dark:border-slate-700">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#006547] dark:text-emerald-400 shrink-0" />
              <div>
                <h4 className="text-sm font-extrabold text-[#09331F] dark:text-emerald-300">
                  {t('تركز المخاطر حسب تصنيفات بازل (Basel II L1)', 'Basel II L1 Concentration')}
                </h4>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  {t('توزيع المخاطر والتعرض المتبقي عبر الفئات الثمانية المعتمدة', 'Risk count and residual exposure by Basel II category')}
                </p>
              </div>
            </div>
            <span className="text-xs font-mono font-bold text-[#09331F] dark:text-emerald-300 tabular-nums">
              {analytics.baselDistribution.length} {t('فئات', 'categories')}
            </span>
          </div>

          {analytics.baselDistribution.length > 0 ? (
            <div className="space-y-3">
              {analytics.baselDistribution.map((item, bIdx) => {
                const widthPct = Math.max(8, Math.round((item.total_risks / maxBaselRisks) * 100));
                const barColor = BASEL_PALETTE[bIdx % BASEL_PALETTE.length];
                return (
                  <div key={item.taxonomy_l1_id} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-[#09331F] dark:text-slate-100 truncate flex items-center gap-1.5">
                        <span
                          className="w-2.5 h-2.5 rounded-xs shrink-0"
                          style={{ backgroundColor: barColor }}
                        />
                        <span className="truncate">{item.label_ar}</span>
                      </span>
                      <span className="text-[11px] text-slate-600 dark:text-slate-400 font-mono tabular-nums shrink-0">
                        {item.total_risks} · {t('حرج/عالٍ:', 'H/C:')} {item.high_or_critical} ·{' '}
                        {formatCompactEgp(item.total_residual_eal, isRtl)}
                      </span>
                    </div>
                    <div className="h-2.5 bg-[#ECEEE9] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-700 rounded-full overflow-hidden">
                      <div
                        style={{ width: `${widthPct}%`, backgroundColor: barColor }}
                        className="h-full rounded-full transition-all duration-300"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              {t('لا توجد مخاطر مصنفة في النطاق المحدد.', 'No classified risks in selected scope.')}
            </div>
          )}
        </div>

        {/* Control Effectiveness & Single-Point-of-Failure Controls */}
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 rounded-2xl border border-[#DCDAD5] dark:border-slate-700 p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E5E3DE] dark:border-slate-700">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#006547] dark:text-emerald-400 shrink-0" />
              <div>
                <h4 className="text-sm font-extrabold text-[#09331F] dark:text-emerald-300">
                  {t('كفاءة الضوابط الرقابية والاعتماد الحرج', 'Control Effectiveness & Critical Reliance')}
                </h4>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  {t('النوع، آلية التنفيذ، ومتوسط معامل خفض المخاطر RRF', 'Type, execution method, and average RRF')}
                </p>
              </div>
            </div>
            <span className="text-xs font-mono font-bold text-[#006547] dark:text-emerald-400 tabular-nums">
              {t('متوسط RRF:', 'Avg RRF:')} {analytics.controlAnalytics.avg_rrf_pct}%
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="p-3 rounded-xl bg-[#F8F8F6] dark:bg-slate-800 border border-[#E5E3DE] dark:border-slate-700">
              <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400">{t('توزيع النوع الرقابي', 'Control Types')}</div>
              <div className="mt-1.5 space-y-1.5 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-700 dark:text-slate-300">{t('مانعة (Preventive)', 'Preventive')}</span>
                  <span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400 shrink-0">{analytics.controlAnalytics.by_type.PREVENTIVE}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-700 dark:text-slate-300">{t('كاشفة (Detective)', 'Detective')}</span>
                  <span className="font-mono tabular-nums font-bold text-indigo-700 dark:text-indigo-400 shrink-0">{analytics.controlAnalytics.by_type.DETECTIVE}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-700 dark:text-slate-300">{t('تصحيحية', 'Corrective')}</span>
                  <span className="font-mono tabular-nums font-bold text-amber-700 dark:text-amber-400 shrink-0">{analytics.controlAnalytics.by_type.CORRECTIVE}</span>
                </div>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#F8F8F6] dark:bg-slate-800 border border-[#E5E3DE] dark:border-slate-700">
              <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400">{t('آلية التنفيذ', 'Execution Method')}</div>
              <div className="mt-1.5 space-y-1.5 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-700 dark:text-slate-300">{t('آلي (Auto)', 'Automated')}</span>
                  <span className="font-mono tabular-nums font-bold text-sky-700 dark:text-sky-400 shrink-0">{analytics.controlAnalytics.by_method.AUTOMATED}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-700 dark:text-slate-300">{t('شبه آلي', 'Semi-Auto')}</span>
                  <span className="font-mono tabular-nums font-bold text-violet-700 dark:text-violet-400 shrink-0">{analytics.controlAnalytics.by_method.SEMI_AUTOMATED}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-700 dark:text-slate-300">{t('يدوي (Manual)', 'Manual')}</span>
                  <span className="font-mono tabular-nums font-bold text-orange-700 dark:text-orange-400 shrink-0">{analytics.controlAnalytics.by_method.MANUAL}</span>
                </div>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#F8F8F6] dark:bg-slate-800 border border-[#E5E3DE] dark:border-slate-700">
              <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400">{t('تقييم الكفاءة', 'Effectiveness')}</div>
              <div className="mt-1.5 space-y-1.5 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-700 dark:text-slate-300">{t('فعال', 'Effective')}</span>
                  <span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400 shrink-0">{analytics.controlAnalytics.by_effectiveness.effective}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-700 dark:text-slate-300">{t('يحتاج تطوير', 'Needs Impr.')}</span>
                  <span className="font-mono tabular-nums font-bold text-amber-700 dark:text-amber-400 shrink-0">{analytics.controlAnalytics.by_effectiveness.needs_improvement}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-700 dark:text-slate-300">{t('غير فعال', 'Ineffective')}</span>
                  <span className="font-mono tabular-nums font-bold text-rose-700 dark:text-rose-400 shrink-0">{analytics.controlAnalytics.by_effectiveness.ineffective}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Single Point of Failure / Highest RRF Controls */}
          <div className="space-y-2">
            <div className="text-xs font-extrabold text-[#09331F] dark:text-emerald-300">
              {t('أهم الضوابط المحورية (الأكثر ارتباطاً بالمخاطر أو الأعلى RRF)', 'Key Controls (Highest Risk Coverage / RRF)')}
            </div>
            {analytics.controlAnalytics.spof_controls.length > 0 ? (
              <div className="divide-y divide-[#E5E3DE] dark:divide-slate-700 border border-[#E5E3DE] dark:border-slate-700 rounded-xl overflow-hidden">
                {analytics.controlAnalytics.spof_controls.slice(0, 4).map((ctrl) => (
                  <div
                    key={`${ctrl.unit_id}-${ctrl.control_code}`}
                    className="px-3 py-2.5 bg-white dark:bg-slate-800/70 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-[#09331F] dark:text-slate-100 truncate">
                        {ctrl.control_description}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                        {ctrl.control_code} · {ctrl.unit_name_ar} · {ctrl.control_method}
                      </div>
                    </div>
                    <div className={`${isRtl ? 'text-left' : 'text-right'} shrink-0 font-mono tabular-nums`}>
                      <div className="text-xs font-extrabold text-[#006547] dark:text-emerald-400">
                        RRF {Math.round(ctrl.rrf_value * 100)}%
                      </div>
                      <div className="text-[10px] text-slate-600 dark:text-slate-400">
                        {t('يغطي', 'Covers')} {ctrl.risk_coverage_count} {t('خطر', 'risk(s)')}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-4 text-center text-xs text-slate-500 dark:text-slate-400 bg-[#F8F8F6] dark:bg-slate-800 rounded-xl">
                {t('لا توجد ضوابط مسجلة في النطاق المحدد.', 'No controls recorded in selected scope.')}
              </div>
            )}
          </div>
        </div>
      </div>
      )}

      {/* Main Row 3: Remediation Action Plans Tracker */}
      {(activeTab === 'REMEDIATION' || activeTab === 'ALL') && (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Remediation Action Plans & Governance Tracker */}
        <div className="lg:col-span-12 bg-white dark:bg-slate-900 rounded-2xl border border-[#DCDAD5] dark:border-slate-700 p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E5E3DE] dark:border-slate-700">
            <div className="flex items-center gap-2">
              <ClipboardList className="w-4 h-4 text-[#006547] dark:text-emerald-400 shrink-0" />
              <div>
                <h4 className="text-sm font-extrabold text-[#09331F] dark:text-emerald-300">
                  {t('متابعة خطط العمل التصحيحية (Action Plans & SLA)', 'Action Plans & SLA Tracker')}
                </h4>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                  {t('الإجمالي:', 'Total:')} {analytics.actionPlansSummary.total} · {t('قيد التنفيذ:', 'In Progress:')}{' '}
                  {analytics.actionPlansSummary.in_progress} · {t('متأخر:', 'Delayed:')}{' '}
                  {analytics.actionPlansSummary.delayed} · {t('مكتمل:', 'Completed:')}{' '}
                  {analytics.actionPlansSummary.completed}
                </p>
              </div>
            </div>
          </div>

          {analytics.actionPlansSummary.items.length > 0 ? (
            <div className="overflow-x-auto">
              <table className={`w-full ${isRtl ? 'text-right' : 'text-left'} text-xs border-collapse`}>
                <thead>
                  <tr className="border-b border-[#E5E3DE] dark:border-slate-700 text-[11px] text-slate-500 dark:text-slate-400">
                    <th className="py-2 pl-2 font-bold">{t('الخطر / الوحدة', 'Risk / Unit')}</th>
                    <th className="py-2 px-2 font-bold">{t('الإجراء التصحيحي والمسؤول', 'Action Plan & Owner')}</th>
                    <th className="py-2 px-2 font-bold">{t('الاستحقاق', 'Due Date')}</th>
                    <th className="py-2 pr-2 font-bold">{t('الحالة', 'Status')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E3DE] dark:divide-slate-700">
                  {analytics.actionPlansSummary.items.slice(0, 6).map((ap) => (
                    <tr key={ap.id} className="hover:bg-[#F8F8F6] dark:hover:bg-slate-800/70 transition-colors">
                      <td className="py-2.5 pl-2 font-mono tabular-nums whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() =>
                            onNavigate?.({
                              page: 'rcsa-table',
                              unitId: ap.unit_id,
                              assessmentId: ap.assessment_id,
                              riskId: ap.risk_id,
                            })
                          }
                          className="text-[#006547] dark:text-emerald-400 hover:underline font-bold cursor-pointer"
                        >
                          {ap.risk_code}
                        </button>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 font-sans truncate max-w-[130px]">{ap.unit_name_ar}</div>
                      </td>
                      <td className="py-2.5 px-2 text-slate-800 dark:text-slate-200 max-w-[240px]">
                        <div className="truncate font-semibold" title={ap.title}>
                          {ap.title}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {t('المسؤول:', 'Owner:')} {ap.assigned_owner}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {ap.target_completion_date}
                      </td>
                      <td className="py-2.5 pr-2 font-bold whitespace-nowrap">
                        <span
                          className={
                            ap.current_status === 'COMPLETED'
                              ? 'text-[#006547] dark:text-emerald-400'
                              : ap.current_status === 'DELAYED'
                                ? 'text-rose-700 dark:text-rose-400'
                                : 'text-amber-700 dark:text-amber-400'
                          }
                        >
                          {ap.current_status === 'COMPLETED'
                            ? t('مكتمل', 'Completed')
                            : ap.current_status === 'DELAYED'
                              ? t('متأخر', 'Delayed')
                              : ap.current_status === 'IN_PROGRESS'
                                ? t('جارٍ التنفيذ', 'In Progress')
                                : t('قيد الانتظار', 'Pending')}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400 bg-[#F8F8F6] dark:bg-slate-800 rounded-xl border border-[#E5E3DE] dark:border-slate-700">
              {t(
                'لا توجد خطط عمل تصحيحية مسجلة أو متأخرة في النطاق المحدد حالياً.',
                'No corrective action plans logged in selected scope.'
              )}
            </div>
          )}
        </div>
      </div>
      )}
    </section>
  );
};
