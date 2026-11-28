import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.js';
import { usePreferences } from '../context/PreferencesContext.js';
import { DashboardSummary } from '../types/index.js';
import { PageId } from '../components/Sidebar.js';
import { AppNavigationState } from '../App.js';
import { formatArabicDateTime, formatWorkflowStatusAr } from '../utils/dateFormat.js';
import { fetchWithRetry, isAbortError } from '../utils/apiFetch.js';
import {
  Building2,
  ShieldCheck,
  AlertTriangle,
  Clock,
  FileEdit,
  CheckCircle2,
  ArrowUpRight,
  Info,
  Calendar,
  User as UserIcon,
  Sparkles,
  History,
  TableProperties,
  FilePlus2,
  Bot,
  Plus,
} from 'lucide-react';
import { CreateBusinessUnitModal } from '../components/CreateBusinessUnitModal.js';
import { ExecutiveAnalyticsSection } from '../components/ExecutiveAnalyticsSection.js';
import { HoverTooltip, InfoHint } from '../components/HoverTooltip.js';

interface DashboardPageProps {
  onNavigate?: (next: Partial<AppNavigationState> & { page: PageId }) => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({ onNavigate }) => {
  const { token, user } = useAuth();
  const { t, isRtl } = usePreferences();
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedBU, setSelectedBU] = useState<string | null>(null);
  const [showAddUnitModal, setShowAddUnitModal] = useState(false);

  const loadDashboard = (signal?: AbortSignal) => {
    if (!token || user?.must_reset_password) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setLoadError(null);
    fetchWithRetry('/api/dashboard', {
      headers: { Authorization: `Bearer ${token}` },
      signal,
    })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((d) => {
        if (signal?.aborted) return;
        if (d && Array.isArray(d.bu_summaries)) {
          setData(d);
          setSelectedBU((prev) => prev || (d.bu_summaries[0]?.unit?.id ?? null));
        }
      })
      .catch((err) => {
        if (isAbortError(err) || signal?.aborted) return;
        setLoadError(t('تعذر تحميل بيانات لوحة القيادة حالياً. يرجى المحاولة مرة أخرى.', 'Unable to load dashboard data right now. Please try again.'));
      })
      .finally(() => {
        if (!signal?.aborted) setIsLoading(false);
      });
  };

  useEffect(() => {
    const controller = new AbortController();
    loadDashboard(controller.signal);
    return () => controller.abort();
  }, [token, user?.must_reset_password]);

  if (isLoading) {
    return (
      <div className="p-10 text-center text-slate-600 dark:text-slate-300 font-['Cairo'] bg-white dark:bg-slate-900 rounded-2xl border border-[#DCDAD5] dark:border-slate-700 shadow-xs">
        <div className="w-8 h-8 border-4 border-[#006547] border-t-[#F79C1E] rounded-full animate-spin mx-auto mb-3" />
        <div className="text-sm font-bold text-[#09331F] dark:text-emerald-300">
          {t(
            'جارٍ تحميل مؤشرات لوحة القيادة المركزية لتقييم المخاطر التشغيلية...',
            'Loading central operational risk dashboard metrics...'
          )}
        </div>
      </div>
    );
  }

  if (user?.must_reset_password) {
    return (
      <div className="p-8 text-center text-slate-700 dark:text-slate-200 font-['Cairo'] bg-white dark:bg-slate-900 rounded-2xl border border-[#DCDAD5] dark:border-slate-700">
        {t(
          'يرجى إتمام تعيين كلمة المرور الجديدة لتفعيل جلسة العمل المصرفية.',
          'Please complete setting your new password to activate your banking session.'
        )}
      </div>
    );
  }

  if (!data || !Array.isArray(data.bu_summaries) || data.bu_summaries.length === 0) {
    return (
      <div className="p-8 text-center space-y-3 text-rose-700 dark:text-rose-300 bg-white dark:bg-slate-900 rounded-2xl border border-rose-200 dark:border-rose-800">
        <div className="text-sm font-bold">
          {loadError || t('تعذر تحميل بيانات لوحة القيادة.', 'Unable to load dashboard data.')}
        </div>
        <button
          type="button"
          onClick={() => loadDashboard()}
          className="px-4 py-2 rounded-xl bg-[#006547] hover:bg-[#09331F] text-white text-xs font-bold cursor-pointer"
        >
          {t('إعادة التحميل', 'Retry')}
        </button>
      </div>
    );
  }

  const selectedSummary = (data.bu_summaries.find((b) => b.unit.id === selectedBU) ||
    data.bu_summaries[0]) as any;

  return (
    <div className="space-y-5 sm:space-y-6 animate-in fade-in duration-300">
      {/* Executive Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-[#DCDAD5] dark:border-slate-700 shadow-xs">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-gradient-to-br from-[#09331F] to-[#006547] text-[#F79C1E] flex items-center justify-center shrink-0 border border-[#006547]">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg sm:text-xl font-extrabold text-[#09331F] dark:text-emerald-300 font-['Cairo']">
                {t('لوحة المعلومات التنفيذية', 'Executive Risk Dashboard')}
              </h2>
              <span className="hidden sm:inline text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
              <span className="text-xs font-bold text-[#006547] dark:text-emerald-400 flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5" />
                <span className="tabular-nums">{t('دورة تقييم عام 2026', '2026 Assessment Cycle')}</span>
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
              {t(
                'تعرض مؤشرات اللوحة والرسوم البيانية المخاطر والضوابط المعتمدة من المراجع المستقل (Checker) فقط، مع تتبع عداد المسودات والمراجعات المعلقة.',
                'Dashboard metrics and charts reflect Checker-approved assessments only, while tracking active drafts and pending reviews.'
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <HoverTooltip
            title={t('إضافة وحدة تنظيمية', 'Add Business Unit')}
            description={t(
              'إنشاء إدارة أو قطاع مصرفي جديد لبدء تقييم مخاطره التشغيلية بشكل مستقل.',
              'Create a new banking department or unit to start its independent RCSA cycle.'
            )}
            side="bottom"
          >
            <button
              type="button"
              data-testid="dashboard-add-unit-btn"
              onClick={() => setShowAddUnitModal(true)}
              className="min-h-10 px-3.5 py-2 rounded-xl bg-[#F8F8F6] dark:bg-slate-800 hover:bg-[#EFECE6] dark:hover:bg-slate-700 text-[#09331F] dark:text-slate-100 border border-[#006547]/40 dark:border-slate-600 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4 text-[#006547] dark:text-emerald-400" />
              <span>{t('وحدة جديدة', 'New Unit')}</span>
            </button>
          </HoverTooltip>

          <HoverTooltip
            title={t('ORIS AI · نظام الذكاء الاصطناعي للمخاطر', 'ORIS AI · Operational Risk Intelligence System')}
            description={t(
              'نظام الذكاء الاصطناعي لتحليل وتقييم المخاطر التشغيلية والضوابط الرقابية.',
              'Operational Risk Intelligence System to analyze documents and propose risks and controls.'
            )}
            side="bottom"
          >
            <button
              type="button"
              onClick={() =>
                onNavigate?.({
                  page: 'agent',
                  unitId: selectedBU || undefined,
                })
              }
              className="min-h-10 px-3.5 py-2 rounded-xl bg-[#006547] hover:bg-[#09331F] text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition-all cursor-pointer whitespace-nowrap"
            >
              <Bot className="w-4 h-4 text-[#F79C1E]" />
              <span>ORIS AI</span>
            </button>
          </HoverTooltip>
        </div>
      </div>

      <CreateBusinessUnitModal
        isOpen={showAddUnitModal}
        onClose={() => setShowAddUnitModal(false)}
        existingUnitCodes={data.bu_summaries.map((s: any) => s.unit?.code)}
        onUnitCreated={(newUnit) => {
          setSelectedBU(newUnit.id);
          loadDashboard();
        }}
      />

      {/* Top Executive KPI Strip — Vibrant Top Accents + Tinted Icon Badges */}
      <div className={`bg-white dark:bg-slate-900 rounded-2xl border border-[#DCDAD5] dark:border-slate-700 overflow-hidden grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x ${isRtl ? 'lg:divide-x-reverse' : ''} divide-[#E5E3DE] dark:divide-slate-700 shadow-xs`}>
        <div className="relative p-4 flex flex-col justify-between overflow-hidden">
          <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-[#006547] to-[#10B981]" />
          <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center justify-between gap-1.5 pt-0.5">
            <span className="flex items-center gap-1">
              <span>{t('المخاطر المعتمدة', 'Approved Risks')}</span>
              <InfoHint
                title={t('المخاطر المعتمدة', 'Approved Risks')}
                description={t(
                  'إجمالي المخاطر المدرجة في النسخ الرسمية المعتمدة والمجمدة من المراجع المستقل.',
                  'Total risks inside official checker-approved and frozen RCSA versions.'
                )}
              />
            </span>
            <span className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4 text-[#006547] dark:text-emerald-400" />
            </span>
          </div>
          <div className="text-2xl font-black text-[#09331F] dark:text-emerald-300 mt-2 font-mono tabular-nums">
            {data.overall_kpis.total_approved_risks}
          </div>
        </div>

        <div className="relative p-4 flex flex-col justify-between overflow-hidden">
          <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-sky-500 to-cyan-400" />
          <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center justify-between gap-1.5 pt-0.5">
            <span className="flex items-center gap-1">
              <span>{t('المسودات النشطة', 'Active Drafts')}</span>
              <InfoHint
                title={t('المسودات النشطة', 'Active Drafts')}
                description={t(
                  'التقييمات الجارية حالياً قيد الإعداد أو استيفاء المدخلات من معد التقييم (Maker).',
                  'Assessments currently being prepared or completed by the Maker.'
                )}
              />
            </span>
            <span className="w-7 h-7 rounded-lg bg-sky-50 dark:bg-sky-950/60 flex items-center justify-center shrink-0">
              <FileEdit className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            </span>
          </div>
          <div className="text-2xl font-black text-sky-800 dark:text-sky-300 mt-2 font-mono tabular-nums">
            {data.overall_kpis.total_active_drafts}
          </div>
        </div>

        <div className="relative p-4 flex flex-col justify-between overflow-hidden">
          <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-rose-500 to-orange-500" />
          <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center justify-between gap-1.5 pt-0.5">
            <span className="flex items-center gap-1">
              <span>{t('مخاطر عالية وحرجة', 'High & Critical Risks')}</span>
              <InfoHint
                title={t('المخاطر الرئيسية / الحرجة', 'Key / Critical Risks')}
                description={t(
                  'المخاطر التي يبلغ فيها الأثر المتبقي (Residual) أو أي بُعد غير مالي (NFI) درجة H أو VH أو C.',
                  'Risks where Residual Financial rating or any NFI dimension reaches H, VH, or C.'
                )}
              />
            </span>
            <span className="w-7 h-7 rounded-lg bg-rose-50 dark:bg-rose-950/60 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
            </span>
          </div>
          <div className="text-2xl font-black text-rose-700 dark:text-rose-400 mt-2 font-mono tabular-nums">
            {data.overall_kpis.high_critical_risks}
          </div>
        </div>

        <div className="relative p-4 flex flex-col justify-between overflow-hidden">
          <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-amber-500 to-[#F79C1E]" />
          <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center justify-between gap-1.5 pt-0.5">
            <span className="flex items-center gap-1">
              <span>{t('بانتظار الاعتماد', 'Pending Approval')}</span>
              <InfoHint
                title={t('بانتظار اعتماد المراجع (Checker)', 'Pending Checker Review')}
                description={t(
                  'المسودات المكتملة والمرسلة التي تنتظر الفحص المستقل والاعتماد النهائي.',
                  'Submitted complete drafts awaiting independent checker review and approval.'
                )}
              />
            </span>
            <span className="w-7 h-7 rounded-lg bg-amber-50 dark:bg-amber-950/60 flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            </span>
          </div>
          <div className="text-2xl font-black text-amber-700 dark:text-amber-300 mt-2 font-mono tabular-nums">
            {data.overall_kpis.pending_checker_reviews}
          </div>
        </div>

        <div className="relative p-4 flex flex-col justify-between col-span-2 lg:col-span-1 overflow-hidden">
          <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-indigo-500 to-violet-500" />
          <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center justify-between gap-1.5 pt-0.5">
            <span className="flex items-center gap-1">
              <span>{t('خطط العمل التصحيحية', 'Action Plans')}</span>
              <InfoHint
                title={t('الإجراءات التصحيحية المفتوحة', 'Open Remediation Plans')}
                description={t(
                  'خطط التطوير الإلزامية المسجلة للمخاطر من فئة القبول 3 أو 4 أو الضوابط المحتاجة لتحسين.',
                  'Mandatory remediation action plans logged for acceptance class 3/4 risks or controls needing improvement.'
                )}
              />
            </span>
            <span className="w-7 h-7 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            </span>
          </div>
          <div className="text-2xl font-black text-indigo-700 dark:text-indigo-300 mt-2 font-mono tabular-nums">
            {data.overall_kpis.open_remediation_actions}
          </div>
        </div>
      </div>

      {/* Interactive Executive Analytics & 5x5 NBE Risk Heatmap */}
      {data.executive_analytics && (
        <ExecutiveAnalyticsSection
          units={data.bu_summaries.map((s) => s.unit)}
          selectedUnitId={selectedBU}
          onSelectUnitFilter={(id) => setSelectedBU(id)}
          analyticsData={data.executive_analytics}
          onNavigate={onNavigate}
        />
      )}

      {/* Business Units Comparison Grid */}
      <div
        className={`grid grid-cols-1 md:grid-cols-2 ${
          data.bu_summaries.length === 4 || data.bu_summaries.length === 2 ? 'lg:grid-cols-2' : 'lg:grid-cols-3'
        } gap-4 sm:gap-5`}
      >
        {data.bu_summaries.map((rawSummary) => {
          const summary = rawSummary as any;
          const isSelected = selectedBU === summary.unit.id;
          const bu = summary.unit;
          const approvedAsm = summary.latest_approved;
          const draftAsm = summary.latest_draft;
          const activeAsm = approvedAsm || draftAsm;

          return (
            <div
              key={bu.id}
              className={`rounded-2xl border transition-all p-4 sm:p-5 flex flex-col justify-between ${
                isSelected
                  ? 'bg-white dark:bg-slate-900 border-[#006547] ring-2 ring-[#006547]/25 shadow-md'
                  : 'bg-white dark:bg-slate-900 border-[#DCDAD5] dark:border-slate-700 hover:border-[#006547]/50 shadow-xs'
              }`}
            >
              <div>
                {/* BU Header */}
                <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#E5E3DE] dark:border-slate-700">
                  <HoverTooltip
                    description={t(
                      'اضغط لتحديد هذه الوحدة وعرض رؤاها الرقابية أسفل الصفحة',
                      'Click to select this unit and view its governance insights below'
                    )}
                    side="top"
                    className="min-w-0 flex-1"
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedBU(bu.id)}
                      aria-pressed={isSelected}
                      className={`flex items-center gap-2.5 min-w-0 w-full ${isRtl ? 'text-right' : 'text-left'} cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#006547] rounded-xl`}
                    >
                      <div
                        className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 transition-colors ${
                          isSelected
                            ? 'bg-[#09331F] border-[#006547] text-[#F79C1E]'
                            : 'bg-[#F8F8F6] dark:bg-slate-800 border-[#DCDAD5] dark:border-slate-700 text-[#006547] dark:text-emerald-400'
                        }`}
                      >
                        <Building2 className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-extrabold text-[#09331F] dark:text-emerald-300 truncate">{bu.name_ar}</h3>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">{bu.code}</div>
                      </div>
                    </button>
                  </HoverTooltip>
                  <span
                    className={`text-[11px] font-bold shrink-0 ${
                      approvedAsm
                        ? 'text-[#006547] dark:text-emerald-400'
                        : draftAsm
                          ? draftAsm.status === 'INCOMPLETE_DRAFT'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-sky-700 dark:text-sky-400'
                          : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {approvedAsm
                      ? t('معتمد رسمياً', 'Approved')
                      : draftAsm
                        ? formatWorkflowStatusAr(draftAsm.workflow_status, draftAsm.status)
                        : t('بدون تقييم', 'No Assessment')}
                  </span>
                </div>

                {/* Approved vs Draft Clean Typographic Rows */}
                <div className={`grid grid-cols-2 divide-x ${isRtl ? 'divide-x-reverse' : ''} divide-[#E5E3DE] dark:divide-slate-700 my-3 py-1`}>
                  <div className={isRtl ? 'pl-2.5' : 'pr-2.5'}>
                    <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3 text-[#006547] dark:text-emerald-400 shrink-0" />
                      <span>{t('آخر معتمد', 'Last Approved')}</span>
                    </div>
                    {approvedAsm ? (
                      <div className="text-[11px] font-bold text-[#09331F] dark:text-slate-200 mt-0.5 tabular-nums truncate">
                        {approvedAsm.timestamps?.approved_at_ar ||
                          formatArabicDateTime(approvedAsm.approved_at)}
                      </div>
                    ) : (
                      <div className="text-[10px] text-slate-400 mt-0.5 font-semibold">{t('لا يوجد', 'None')}</div>
                    )}
                  </div>

                  <div className={isRtl ? 'pr-2.5' : 'pl-2.5'}>
                    <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                      <FileEdit className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
                      <span>{t('المسودة الجارية', 'Active Draft')}</span>
                    </div>
                    {draftAsm ? (
                      <div className="text-[11px] font-bold text-slate-800 dark:text-slate-200 mt-0.5 tabular-nums truncate">
                        {draftAsm.timestamps?.updated_at_ar ||
                          draftAsm.timestamps?.created_at_ar ||
                          formatArabicDateTime(draftAsm.updated_at)}
                      </div>
                    ) : (
                      <div className="text-[10px] text-slate-400 mt-0.5 font-semibold">{t('لا توجد', 'None')}</div>
                    )}
                  </div>
                </div>

                {/* Residual Risk Distribution Breakdown with 5 NBE Tiers (L, M, H, VH, C) */}
                <HoverTooltip
                  title={t('توزيع الأثر المتبقي (Residual) للمعتمد', 'Approved Residual Risk Distribution')}
                  description={`L: ${summary.distribution.low} · M: ${summary.distribution.medium} · H: ${summary.distribution.high} · VH: ${summary.distribution.very_high} · C: ${summary.distribution.critical ?? 0}`}
                  side="top"
                  className="block w-full"
                >
                  <div className="space-y-1.5 my-2.5 w-full">
                    <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex justify-between">
                      <span>{t('الخطر المتبقي المعتمد', 'Approved Residual Risk')}</span>
                      <span className="font-mono tabular-nums text-[#09331F] dark:text-emerald-300 font-extrabold">
                        {summary.risks_count} {t('خطر', 'risks')}
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-[#ECEEE9] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-700 overflow-hidden flex">
                      <div
                        style={{
                          width: `${
                            summary.risks_count
                              ? (summary.distribution.low / summary.risks_count) * 100
                              : 0
                          }%`,
                        }}
                        className="bg-emerald-500 h-full"
                      />
                      <div
                        style={{
                          width: `${
                            summary.risks_count
                              ? (summary.distribution.medium / summary.risks_count) * 100
                              : 0
                          }%`,
                        }}
                        className="bg-amber-400 h-full"
                      />
                      <div
                        style={{
                          width: `${
                            summary.risks_count
                              ? (summary.distribution.high / summary.risks_count) * 100
                              : 0
                          }%`,
                        }}
                        className="bg-orange-500 h-full"
                      />
                      <div
                        style={{
                          width: `${
                            summary.risks_count
                              ? (summary.distribution.very_high / summary.risks_count) * 100
                              : 0
                          }%`,
                        }}
                        className="bg-rose-500 h-full"
                      />
                      <div
                        style={{
                          width: `${
                            summary.risks_count
                              ? ((summary.distribution.critical ?? 0) / summary.risks_count) * 100
                              : 0
                          }%`,
                        }}
                        className="bg-red-800 h-full"
                      />
                    </div>
                    <div className="flex justify-between text-[10px] text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                      <span className="text-emerald-700 dark:text-emerald-400 font-bold">L:{summary.distribution.low}</span>
                      <span className="text-amber-700 dark:text-amber-400 font-bold">M:{summary.distribution.medium}</span>
                      <span className="text-orange-700 dark:text-orange-400 font-bold">H:{summary.distribution.high}</span>
                      <span className="text-rose-700 dark:text-rose-400 font-bold">VH:{summary.distribution.very_high}</span>
                      <span className="text-red-900 dark:text-red-300 font-bold">C:{summary.distribution.critical ?? 0}</span>
                    </div>
                  </div>
                </HoverTooltip>
              </div>

              {/* Action Buttons & Last change metadata */}
              <div className="mt-2 pt-2.5 border-t border-[#E5E3DE] dark:border-slate-700 space-y-2">
                {summary.last_change && (
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1 truncate">
                      <UserIcon className="w-3 h-3 shrink-0" />
                      <span className="truncate">{summary.last_change.author}</span>
                    </div>
                    <span className="text-[10px] shrink-0 tabular-nums">
                      {summary.last_change.ts_ar || formatArabicDateTime(summary.last_change.ts)}
                    </span>
                  </div>
                )}

                <div
                  className="flex items-center gap-1.5 pt-1"
                  onClick={(e) => e.stopPropagation()}
                >
                  <HoverTooltip
                    description={t(
                      'عرض السجل التاريخي للدورات والمقارنة بين النسخ المعتمدة لهذه الوحدة',
                      'View historical assessment versions and comparisons for this unit'
                    )}
                    side="top"
                    className="flex-1"
                  >
                    <button
                      type="button"
                      onClick={() => onNavigate?.({ page: 'business-units', unitId: bu.id })}
                      className="w-full min-h-9 px-2.5 py-1.5 rounded-lg bg-[#F8F8F6] dark:bg-slate-800 hover:bg-[#EFECE6] dark:hover:bg-slate-700 text-[#09331F] dark:text-slate-100 border border-[#DCDAD5] dark:border-slate-600 text-[11px] font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer tabular-nums whitespace-nowrap"
                    >
                      <History className="w-3.5 h-3.5 text-[#006547] dark:text-emerald-400" />
                      <span>{t('السجل', 'History')} ({summary.total_assessments_count ?? 0})</span>
                    </button>
                  </HoverTooltip>

                  {activeAsm ? (
                    <HoverTooltip
                      description={t(
                        'فتح مصفوفة المخاطر والضوابط (29 عموداً) لهذه الوحدة',
                        'Open the 29-column RCSA matrix for this unit'
                      )}
                      side="top"
                      className="flex-1"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate?.({
                            page: 'rcsa-table',
                            unitId: bu.id,
                            assessmentId: activeAsm.id,
                          })
                        }
                        className="w-full min-h-9 px-2.5 py-1.5 rounded-lg bg-[#006547] hover:bg-[#09331F] text-white text-[11px] font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <TableProperties className="w-3.5 h-3.5 text-[#F79C1E]" />
                        <span>{t('فتح التقييم', 'Open Matrix')}</span>
                      </button>
                    </HoverTooltip>
                  ) : (
                    <HoverTooltip
                      description={t(
                        'بدء معالج إعداد تقييم مخاطر جديد لهذه الوحدة',
                        'Launch guided assessment wizard for this unit'
                      )}
                      side="top"
                      className="flex-1"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate?.({
                            page: 'backend-rcsa',
                            unitId: bu.id,
                          })
                        }
                        className="w-full min-h-9 px-2.5 py-1.5 rounded-lg bg-[#09331F] hover:bg-[#006547] text-white text-[11px] font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <FilePlus2 className="w-3.5 h-3.5 text-[#F79C1E]" />
                        <span>{t('إعداد تقييم', 'Setup RCSA')}</span>
                      </button>
                    </HoverTooltip>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Selected BU Deep-Dive Insights */}
      {selectedSummary && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#DCDAD5] dark:border-slate-700 p-4 sm:p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-[#E5E3DE] dark:border-slate-700">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#09331F] text-[#F79C1E] flex items-center justify-center font-bold border border-[#006547] shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-[#09331F] dark:text-emerald-300">
                  {t('ملخص الحوكمة للوحدة:', 'Governance Summary:')} {selectedSummary.unit.name_ar}
                </h3>
              </div>
            </div>
          </div>

          <div className={`grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x ${isRtl ? 'md:divide-x-reverse' : ''} divide-[#E5E3DE] dark:divide-slate-700 mt-3`}>
            <div className={`py-3 ${isRtl ? 'md:pl-4' : 'md:pr-4'}`}>
              <div className="text-xs font-extrabold text-[#09331F] dark:text-emerald-300 mb-1 flex items-center gap-1.5">
                <Info className="w-3.5 h-3.5 text-[#006547] dark:text-emerald-400" />
                <span>{t('الوضعية الرقابية', 'Control Posture')}</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {selectedSummary.unit.description}
              </p>
            </div>

            <div className="py-3 md:px-4">
              <div className="text-xs font-extrabold text-[#09331F] dark:text-emerald-300 mb-1 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#006547] dark:text-emerald-400" />
                <span>{t('حالة الاعتماد والحوكمة', 'Approval Status')}</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {selectedSummary.latest_approved
                  ? t(
                      `التقييم معتمد رسمياً (${
                        selectedSummary.latest_approved.timestamps?.primary_date_badge_ar ||
                        formatArabicDateTime(selectedSummary.latest_approved.approved_at)
                      }) ومجمد.`,
                      `Officially approved (${
                        selectedSummary.latest_approved.timestamps?.primary_date_badge_ar ||
                        formatArabicDateTime(selectedSummary.latest_approved.approved_at)
                      }) and frozen.`
                    )
                  : t(
                      'لا يوجد تقييم معتمد حتى الآن؛ يلزم استكمال المسودة.',
                      'No approved assessment yet; draft completion required.'
                    )}
              </p>
            </div>

            <div className={`py-3 ${isRtl ? 'md:pr-4' : 'md:pl-4'}`}>
              <div className="text-xs font-extrabold text-[#09331F] dark:text-emerald-300 mb-1 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-[#F79C1E]" />
                <span>{t('التوصية المنهجية', 'Methodology Note')}</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {selectedSummary.mandatory_actions_count > 0
                  ? t(
                      `يوجد (${selectedSummary.mandatory_actions_count}) إجراء تصحيحي إلزامي مسجل.`,
                      `${selectedSummary.mandatory_actions_count} mandatory remediation action(s) logged.`
                    )
                  : t(
                      'الضوابط المقترحة مستبعدة من خفض الخطر المتبقي حتى تمام تطبيقها.',
                      'Proposed controls are excluded from residual risk reduction until implemented.'
                    )}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
