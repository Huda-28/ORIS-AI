import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.js';
import { usePreferences } from '../context/PreferencesContext.js';
import { formatAuditActionAr, formatArabicDateTime } from '../utils/dateFormat.js';
import {
  Search,
  Filter,
  ShieldAlert,
  FileCode2,
  X,
} from 'lucide-react';

interface AuditTrailPageProps {
  initialUnitId?: string;
}

export const AuditTrailPage: React.FC<AuditTrailPageProps> = ({ initialUnitId }) => {
  const { token } = useAuth();
  const { dir, isRtl, t } = usePreferences();
  const [logs, setLogs] = useState<any[]>([]);
  const [selectedLog, setSelectedLog] = useState<any | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [actionFilter, setActionFilter] = useState('ALL');
  const [unitFilter] = useState(initialUnitId || 'ALL');
  const [, setIsLoading] = useState(true);

  useEffect(() => {
    fetch('/api/audit-trail?limit=200', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => res.json())
      .then((data) => setLogs(data.audit_logs || []))
      .catch((err) => console.error(err))
      .finally(() => setIsLoading(false));
  }, [token]);

  const filteredLogs = logs.filter((l) => {
    const meta = l.action_meta || formatAuditActionAr(l.action);
    const matchesSearch =
      l.user_id.toLowerCase().includes(searchQuery.toLowerCase()) ||
      l.change_summary.toLowerCase().includes(searchQuery.toLowerCase()) ||
      l.entity_id.toLowerCase().includes(searchQuery.toLowerCase()) ||
      l.action.toLowerCase().includes(searchQuery.toLowerCase()) ||
      meta.label_ar.includes(searchQuery);

    const matchesAction = actionFilter === 'ALL' || l.action === actionFilter;
    const matchesUnit = unitFilter === 'ALL' || l.unit_id === unitFilter;

    return matchesSearch && matchesAction && matchesUnit;
  });

  const distinctActions = Array.from(new Set(logs.map((l) => l.action)));

  return (
    <div dir={dir} className="space-y-5 sm:space-y-6 animate-in fade-in duration-300 font-['Cairo'] relative">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-[#DCDAD5] dark:border-slate-700 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg sm:text-xl font-extrabold text-[#09331F] dark:text-emerald-200">{t('سجل التعديلات', 'Audit Trail')}</h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
            {t('تاريخ التعديلات والحسابات وقرارات المراجعة والاعتماد.', 'Complete log of changes, calculations, and review/approval decisions.')}
          </p>
        </div>

        <div className="text-xs font-mono font-bold text-[#09331F] dark:text-emerald-300 tabular-nums">
          {t('إجمالي السجلات المعروضة:', 'Displayed logs:')} {filteredLogs.length} / {logs.length}
        </div>
      </div>

      {/* Mandatory Banking Audit Disclaimer Banner */}
      <div className="bg-amber-50/80 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 p-4 rounded-2xl text-amber-950 dark:text-amber-200 text-xs flex items-start gap-3 shadow-xs">
        <ShieldAlert className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <strong className="text-sm font-bold block">
            {t('إفصاح الحوكمة المصرفية وحفظ السجلات:', 'Banking Governance & Record Retention Notice:')}
          </strong>
          <p className="leading-relaxed">
            {t(
              'تُحفظ السجلات الحالية في بيئة التشغيل المخصصة للتقييم والاختبار المحلي، وتُرحَّل في البيئة الإنتاجية للبنك إلى أرشيف التدقيق المركزي المعتمد غير القابل للتعديل وفق ضوابط الرقابة الداخلية.',
              'Current records are stored in the local evaluation environment; in live banking production they integrate with the bank’s immutable central audit archive.'
            )}
          </p>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-[#DCDAD5] dark:border-slate-700 shadow-xs flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        <div className="relative w-full lg:w-80">
          <Search className={`w-4 h-4 text-slate-500 dark:text-slate-400 absolute ${isRtl ? 'right-3' : 'left-3'} top-2.5`} />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('بحث بالموظف، الإجراء، المخاطرة، أو الملخص...', 'Search by user, action, risk, or summary...')}
            className={`w-full min-h-10 ${isRtl ? 'pr-9 pl-3' : 'pl-9 pr-3'} py-2 text-xs bg-[#F8F8F6] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-[#006547]`}
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <Filter className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
            <span className="text-xs text-slate-700 dark:text-slate-300 font-bold shrink-0">{t('نوع الإجراء:', 'Action Type:')}</span>
            <select
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value === 'OTHER' ? 'ALL' : e.target.value)}
              className="w-full sm:w-auto min-h-10 px-3 py-1.5 text-xs font-bold border border-[#DCDAD5] dark:border-slate-700 rounded-xl bg-[#F8F8F6] dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#006547]"
            >
              <option value="ALL">{t('كافة الإجراءات الرقابية والتدقيقية', 'All Audit Actions')}</option>
              {[
                'HITL_RISK_RECALCULATE',
                'HITL_SAVE_DRAFT',
                'HITL_SUGGESTION_DECISION',
                'HITL_RISK_REVIEW_STATUS',
                'SUBMIT_FOR_REVIEW',
                'APPROVE',
                'REJECT',
                'CREATE_DRAFT_FROM_APPROVED',
                'CREATE_MANUAL_DRAFT',
                'CREATE_GUIDED_DRAFT',
                'UPLOAD_SUPPORTING_DOCUMENT',
                'IMMUTABLE_EDIT_BLOCKED',
                'CREATE',
                'LOGIN',
                'RESET_PASSWORD',
                ...distinctActions,
              ]
                .filter((v, idx, arr) => arr.indexOf(v) === idx)
                .map((act) => {
                  const meta = formatAuditActionAr(act);
                  return (
                    <option key={act} value={act}>
                      {meta.label_ar} ({act})
                    </option>
                  );
                })}
              <option value="OTHER">أخرى</option>
            </select>
          </div>
        </div>
      </div>

      {/* Audit Log Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#DCDAD5] dark:border-slate-700 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className={`w-full ${isRtl ? 'text-right' : 'text-left'} text-xs`}>
            <thead className="bg-[#09331F] text-white">
              <tr>
                <th className="p-3.5 font-bold whitespace-nowrap">#</th>
                <th className="p-3.5 font-bold whitespace-nowrap">{t('التاريخ والوقت', 'Timestamp')}</th>
                <th className="p-3.5 font-bold whitespace-nowrap">{t('الموظف (User ID)', 'User ID')}</th>
                <th className="p-3.5 font-bold whitespace-nowrap">{t('الدور', 'Role')}</th>
                <th className="p-3.5 font-bold whitespace-nowrap">{t('الوحدة التنظيمية', 'Business Unit')}</th>
                <th className="p-3.5 font-bold whitespace-nowrap">{t('نوع الكيان', 'Entity Type')}</th>
                <th className="p-3.5 font-bold whitespace-nowrap">{t('الإجراء (عربي / تقني)', 'Action')}</th>
                <th className="p-3.5 font-bold whitespace-nowrap">{t('ملخص العملية', 'Summary')}</th>
                <th className="p-3.5 font-bold text-center whitespace-nowrap">{t('الفروق (Diff)', 'Diff')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E3DE] dark:divide-slate-700">
              {filteredLogs.map((log) => {
                const meta = log.action_meta || formatAuditActionAr(log.action);
                return (
                  <tr key={log.id} className="hover:bg-[#F8F8F6] dark:hover:bg-slate-800/70 transition-colors">
                    <td className="p-3.5 font-mono text-slate-600 dark:text-slate-400 tabular-nums">{log.id}</td>
                    <td className="p-3.5 text-slate-800 dark:text-slate-200 whitespace-nowrap tabular-nums">
                      <div className="font-bold text-[11px]">{log.ts_ar || formatArabicDateTime(log.ts)}</div>
                      <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400">{log.ts}</div>
                    </td>
                    <td className="p-3.5 font-bold text-slate-900 dark:text-slate-100 font-mono tabular-nums whitespace-nowrap">
                      {log.user_id}
                    </td>
                    <td className="p-3.5 whitespace-nowrap">
                      <span className="text-[11px] font-bold text-[#09331F] dark:text-emerald-300 font-mono">
                        {log.user_role}
                      </span>
                    </td>
                    <td className="p-3.5 text-slate-700 dark:text-slate-300 whitespace-nowrap">{log.unit_name_ar || '-'}</td>
                    <td className="p-3.5 font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">{log.entity_type}</td>
                    <td className="p-3.5 whitespace-nowrap">
                      <div className="font-bold text-slate-900 dark:text-slate-100 text-[11px]">{meta.label_ar}</div>
                      <span
                        className={`inline-block mt-0.5 text-[10px] font-mono font-bold ${
                          log.action === 'APPROVE'
                            ? 'text-[#006547] dark:text-emerald-400'
                            : log.action === 'REJECT' || log.action === 'IMMUTABLE_EDIT_BLOCKED'
                              ? 'text-rose-700 dark:text-rose-400'
                              : log.action.startsWith('HITL_')
                                ? 'text-amber-800 dark:text-amber-300'
                                : log.action === 'LOGIN'
                                  ? 'text-sky-700 dark:text-sky-400'
                                  : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {log.action}
                      </span>
                    </td>
                    <td className="p-3.5 text-slate-800 dark:text-slate-200 max-w-md truncate" title={log.change_summary}>
                      {log.change_summary}
                    </td>
                    <td className="p-3.5 text-center whitespace-nowrap">
                      {log.before_state || log.after_state ? (
                        <button
                          type="button"
                          onClick={() => setSelectedLog(log)}
                          className="min-h-8 px-2.5 py-1 rounded-lg bg-[#F8F8F6] dark:bg-slate-800 hover:bg-[#006547] text-[#09331F] dark:text-emerald-200 hover:text-white border border-[#DCDAD5] dark:border-slate-600 text-[11px] font-bold transition-colors cursor-pointer"
                        >
                          {t('عرض الفروق', 'View Diff')}
                        </button>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Structured Field-Level Diff Modal */}
      {selectedLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3.5 sm:p-4">
          <div className={`w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-[#DCDAD5] dark:border-slate-700 overflow-hidden ${isRtl ? 'text-right' : 'text-left'}`}>
            <div className="bg-[#09331F] text-white p-4 border-b-2 border-[#F79C1E] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <FileCode2 className="w-5 h-5 text-[#F79C1E] shrink-0" />
                <h3 className="text-xs sm:text-sm font-bold truncate tabular-nums">
                  {t(`الفروق المهيكلة للعملية #${selectedLog.id}`, `Structured Diff for #${selectedLog.id}`)} —{' '}
                  {(selectedLog.action_meta || formatAuditActionAr(selectedLog.action)).label_ar} (
                  {selectedLog.action})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-4 max-h-[75vh] overflow-y-auto">
              <div className="text-xs text-slate-800 dark:text-slate-200 bg-[#F8F8F6] dark:bg-slate-800 p-3 rounded-xl border border-[#E5E3DE] dark:border-slate-700">
                <strong>{t('الملخص:', 'Summary:')}</strong> {selectedLog.change_summary}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs font-mono">
                {/* Before State */}
                <div className="space-y-1.5">
                  <div className="font-bold text-rose-800 dark:text-rose-300 flex items-center gap-1 font-['Cairo']">
                    <span>{t('الحالة السابقة (Before):', 'Before State:')}</span>
                  </div>
                  <pre className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-[11px] text-rose-950 dark:text-rose-200 overflow-x-auto h-48" dir="ltr">
                    {selectedLog.before_state
                      ? JSON.stringify(selectedLog.before_state, null, 2)
                      : t('(لا توجد حالة سابقة - إنشاء جديد)', '(No prior state - created)')}
                  </pre>
                </div>

                {/* After State */}
                <div className="space-y-1.5">
                  <div className="font-bold text-[#006547] dark:text-emerald-300 flex items-center gap-1 font-['Cairo']">
                    <span>{t('الحالة اللاحقة (After):', 'After State:')}</span>
                  </div>
                  <pre className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-[11px] text-emerald-950 dark:text-emerald-200 overflow-x-auto h-48" dir="ltr">
                    {selectedLog.after_state
                      ? JSON.stringify(selectedLog.after_state, null, 2)
                      : t('(تم الحذف)', '(Deleted)')}
                  </pre>
                </div>
              </div>
            </div>

            <div className="p-4 border-t border-[#E5E3DE] dark:border-slate-700 bg-[#F8F8F6] dark:bg-slate-800 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="min-h-9 px-4 py-1.5 bg-white dark:bg-slate-900 hover:bg-[#EFECE6] dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 border border-[#DCDAD5] dark:border-slate-600 text-xs font-bold rounded-xl cursor-pointer"
              >
                {t('إغلاق', 'Close')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
