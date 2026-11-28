import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.js';
import { usePreferences } from '../context/PreferencesContext.js';
import { PageId } from '../components/Sidebar.js';
import { AppNavigationState } from '../App.js';
import { formatWorkflowStatusAr } from '../utils/dateFormat.js';
import {
  CheckCircle,
  XCircle,
  AlertCircle,
  Send,
  UserCheck,
  ShieldAlert,
  TableProperties,
  Calendar,
  Lock,
} from 'lucide-react';

interface ReviewsPageProps {
  onNavigate?: (next: Partial<AppNavigationState> & { page: PageId }) => void;
}

export const ReviewsPage: React.FC<ReviewsPageProps> = ({ onNavigate }) => {
  const { token } = useAuth();
  const { dir, t } = usePreferences();
  const [assessments, setAssessments] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'IN_REVIEW' | 'DRAFT' | 'RETURNED' | 'APPROVED'>('ALL');
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [actionMessage, setActionMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [, setIsLoading] = useState(true);

  const fetchAssessments = () => {
    fetch('/api/assessments', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => res.json())
      .then((data) => setAssessments(data.assessments || []))
      .catch((err) => console.error(err))
      .finally(() => setIsLoading(false));
  };

  useEffect(() => {
    fetchAssessments();
  }, [token]);

  const handleApprove = async (id: string) => {
    setActionMessage(null);
    try {
      const res = await fetch(`/api/assessments/${id}/approve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      const data = await res.json();
      if (!res.ok) {
        setActionMessage({ type: 'error', text: data.error || 'فشل اعتماد التقييم.' });
      } else {
        setActionMessage({ type: 'success', text: data.message || 'تم الاعتماد الرسمي وتجميد التقييم.' });
        fetchAssessments();
      }
    } catch {
      setActionMessage({ type: 'error', text: 'خطأ في الاتصال بالخادم.' });
    }
  };

  const handleReject = async (id: string) => {
    if (!rejectionReason.trim()) {
      setActionMessage({ type: 'error', text: 'سبب الرفض إلزامي رقابياً لتوجيه معد التقييم (Maker).' });
      return;
    }

    try {
      const res = await fetch(`/api/assessments/${id}/reject`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ rejection_reason: rejectionReason.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionMessage({ type: 'error', text: data.error || 'فشل رفض التقييم.' });
      } else {
        setActionMessage({ type: 'success', text: data.message || 'تم رفض التقييم وإعادته للمراجعة.' });
        setRejectingId(null);
        setRejectionReason('');
        fetchAssessments();
      }
    } catch {
      setActionMessage({ type: 'error', text: 'خطأ في الاتصال بالخادم.' });
    }
  };

  const handleSubmitForReview = async (id: string) => {
    setActionMessage(null);
    try {
      const res = await fetch(`/api/assessments/${id}/submit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      const data = await res.json();
      if (!res.ok) {
        setActionMessage({ type: 'error', text: data.error || 'فشل إرسال التقييم للمراجعة.' });
      } else {
        setActionMessage({ type: 'success', text: data.message || 'تم إرسال التقييم للمراجعة بنجاح.' });
        fetchAssessments();
      }
    } catch {
      setActionMessage({ type: 'error', text: 'خطأ في الاتصال بالخادم.' });
    }
  };

  const filteredAssessments = assessments.filter((a) => {
    const wf = a.workflow_status || '';
    if (statusFilter === 'ALL') return true;
    if (statusFilter === 'IN_REVIEW') return wf === 'IN_REVIEW' || a.status === 'SUBMITTED';
    if (statusFilter === 'APPROVED') return wf === 'APPROVED' || a.status === 'APPROVED';
    if (statusFilter === 'RETURNED') return wf === 'RETURNED_FOR_CHANGES' || a.status === 'REJECTED';
    if (statusFilter === 'DRAFT')
      return (
        (wf === 'DRAFT' || a.status === 'INCOMPLETE_DRAFT' || a.status === 'READY_DRAFT') &&
        wf !== 'RETURNED_FOR_CHANGES'
      );
    return true;
  });

  return (
    <div dir={dir} className="space-y-5 sm:space-y-6 animate-in fade-in duration-300 font-['Cairo']">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-[#DCDAD5] dark:border-slate-700 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg sm:text-xl font-extrabold text-[#09331F] dark:text-emerald-200">
            {t('المراجعة والاعتماد وحوكمة التقييمات (Maker-Checker)', 'Reviews, Approvals & Maker-Checker Governance')}
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
            {t(
              'إنفاذ معايير الرقابة الثنائية: الفصل التام بين منشئ المسودة (Maker) والمراجع المستقل (Checker) مع فحص كامل للمخاطر والضوابط قبل الاعتماد.',
              'Dual-control enforcement separating Maker drafting from independent Checker review across all risks and controls prior to freeze.'
            )}
          </p>
        </div>

        {/* Workflow Status Queue Tabs */}
        <div className="flex flex-wrap bg-[#F8F8F6] dark:bg-slate-800 border border-[#E5E3DE] dark:border-slate-700 p-1 rounded-xl text-xs font-bold gap-1">
          {[
            { id: 'ALL', label: t(`كافة التقييمات (${assessments.length})`, `All (${assessments.length})`) },
            { id: 'IN_REVIEW', label: t('بانتظار اعتماد المراجع', 'Pending Checker') },
            { id: 'DRAFT', label: t('مسودات قيد الإعداد', 'Drafts') },
            { id: 'RETURNED', label: t('معادة للتصحيح', 'Returned') },
            { id: 'APPROVED', label: t('معتمدة ومجمدة', 'Approved') },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id as any)}
              className={`min-h-9 px-3 py-1.5 rounded-lg transition-all cursor-pointer tabular-nums whitespace-nowrap ${
                statusFilter === tab.id
                  ? 'bg-[#006547] text-white shadow-xs'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-[#EFECE6] dark:hover:bg-slate-700 hover:text-[#09331F] dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Action Notification Banner */}
      {actionMessage && (
        <div
          className={`p-4 rounded-xl text-xs flex items-center gap-2.5 animate-in slide-in-from-top-2 ${
            actionMessage.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-950 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-950 dark:text-rose-200'
          }`}
        >
          {actionMessage.type === 'success' ? (
            <CheckCircle className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="w-5 h-5 text-rose-700 dark:text-rose-400 shrink-0" />
          )}
          <span className="font-semibold">{actionMessage.text}</span>
        </div>
      )}

      {/* Rejection Modal / Prompt */}
      {rejectingId && (
        <div className="bg-amber-50/90 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 p-4 rounded-2xl text-amber-950 dark:text-amber-200 space-y-3 shadow-xs">
          <div className="font-bold text-xs flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-800 dark:text-amber-400 shrink-0" />
            <span>{t('تسجيل أسباب الرفض وإعادة التقييم للتصحيح:', 'Record rejection feedback and return assessment to Maker:')}</span>
          </div>
          <textarea
            rows={2}
            value={rejectionReason}
            onChange={(e) => setRejectionReason(e.target.value)}
            placeholder={t('اكتب الملاحظات الرقابية الإلزامية التي تستوجب التصحيح قبل الموافقة...', 'Enter mandatory review notes required before approval...')}
            className="w-full p-2.5 text-xs bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 rounded-xl text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#006547]"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setRejectingId(null);
                setRejectionReason('');
              }}
              className="min-h-9 px-3.5 py-1.5 text-xs rounded-xl border border-[#DCDAD5] dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-[#F8F8F6] dark:hover:bg-slate-700 font-bold cursor-pointer"
            >
              {t('إلغاء', 'Cancel')}
            </button>
            <button
              type="button"
              onClick={() => handleReject(rejectingId)}
              className="min-h-9 px-3.5 py-1.5 text-xs rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer"
            >
              {t('تأكيد الرفض والإرجاع', 'Confirm Return')}
            </button>
          </div>
        </div>
      )}

      {/* Assessments List */}
      <div className="space-y-4">
        {filteredAssessments.map((a) => {
          const isSubmitted = a.workflow_status === 'IN_REVIEW' || a.status === 'SUBMITTED';
          const isApproved = a.workflow_status === 'APPROVED' || a.status === 'APPROVED';
          const isReturned = a.workflow_status === 'RETURNED_FOR_CHANGES' || a.status === 'REJECTED';
          const isDraft = !isSubmitted && !isApproved;
          const ts = a.timestamps || {};

          return (
            <div
              key={a.id}
              className="bg-white dark:bg-slate-900 rounded-2xl border border-[#DCDAD5] dark:border-slate-700 p-4 sm:p-5 shadow-xs space-y-4"
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-[#E5E3DE] dark:border-slate-700">
                <div className="flex items-start gap-3">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-sm shrink-0 border ${
                      isApproved
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 text-[#006547] dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                        : isSubmitted
                          ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                          : 'bg-[#F8F8F6] dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-[#DCDAD5] dark:border-slate-700'
                    }`}
                  >
                    {isApproved ? <Lock className="w-4 h-4" /> : <Calendar className="w-4 h-4 text-[#006547] dark:text-emerald-400" />}
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-extrabold text-[#09331F] dark:text-emerald-200">
                        {a.clean_title_ar || a.title_ar || a.title}
                      </h3>
                      <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                      <span
                        className={`text-xs font-bold ${
                          isApproved
                            ? 'text-[#006547] dark:text-emerald-400'
                            : isSubmitted
                              ? 'text-amber-800 dark:text-amber-300'
                              : isReturned
                                ? 'text-rose-700 dark:text-rose-400'
                                : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {formatWorkflowStatusAr(a.workflow_status, a.status)}
                      </span>
                      {ts.primary_date_badge_ar && (
                        <>
                          <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                          <span className="text-xs font-bold text-[#09331F] dark:text-emerald-200 tabular-nums">
                            {ts.primary_date_badge_ar}
                          </span>
                        </>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400 flex flex-wrap items-center gap-1.5 mt-1 tabular-nums">
                      <span>{t('الإدارة:', 'Unit:')} {a.unit_name_ar}</span>
                      <span className="text-slate-300 dark:text-slate-600">·</span>
                      <span>{t('أنشئ بواسطة:', 'Created by:')} {a.creator_name || a.created_by}</span>
                      <span className="text-slate-300 dark:text-slate-600">·</span>
                      <span>{ts.created_at_ar}</span>
                    </div>
                  </div>
                </div>

                {/* Workflow & Inspection Action Buttons */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate?.({
                        page: 'rcsa-table',
                        unitId: a.unit_id,
                        assessmentId: a.id,
                      })
                    }
                    className="min-h-9 px-3.5 py-1.5 rounded-xl bg-[#F8F8F6] dark:bg-slate-800 hover:bg-[#EFECE6] dark:hover:bg-slate-700 text-[#09331F] dark:text-emerald-200 border border-[#DCDAD5] dark:border-slate-600 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <TableProperties className="w-3.5 h-3.5 text-[#006547] dark:text-emerald-400" />
                    <span>{t('فحص ومراجعة تفاصيل المخاطر والضوابط', 'Inspect Risks & Controls')}</span>
                  </button>

                  {/* Maker Submit Action */}
                  {isDraft && (
                    <button
                      type="button"
                      onClick={() => handleSubmitForReview(a.id)}
                      className="min-h-9 px-3.5 py-1.5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer whitespace-nowrap"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{t('إرسال للمراجعة (Maker)', 'Submit for Review (Maker)')}</span>
                    </button>
                  )}

                  {/* Checker Approval & Rejection Actions */}
                  {isSubmitted && (
                    <>
                      <button
                        type="button"
                        onClick={() => setRejectingId(a.id)}
                        className="min-h-9 px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-800 dark:text-rose-200 border border-rose-200 dark:border-rose-800 text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>{t('إعادة للتعديل', 'Return for Changes')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleApprove(a.id)}
                        className="min-h-9 px-3.5 py-1.5 rounded-xl bg-[#006547] hover:bg-[#09331F] text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer whitespace-nowrap"
                      >
                        <UserCheck className="w-3.5 h-3.5 text-[#F79C1E]" />
                        <span>{t('اعتماد رسمي (Checker)', 'Approve (Checker)')}</span>
                      </button>
                    </>
                  )}

                  {isApproved && (
                    <div className="text-xs text-[#006547] dark:text-emerald-300 font-bold flex items-center gap-1.5 bg-emerald-50/70 dark:bg-emerald-950/50 px-3 py-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800 whitespace-nowrap">
                      <CheckCircle className="w-4 h-4 text-[#006547] dark:text-emerald-400" />
                      <span>{t('معتمد بواسطة:', 'Approved by:')} {a.approver_name || a.approved_by}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Assessment Sub-Details */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-[#F8F8F6] dark:bg-slate-800/80 p-3.5 rounded-xl border border-[#E5E3DE] dark:border-slate-700">
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block text-[10px]">{t('تاريخ آخر نشاط مسجل:', 'Last Activity:')}</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">{ts.updated_at_ar}</span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block text-[10px]">{t('عدد المخاطر المدرجة:', 'Risks Count:')}</span>
                  <span className="font-mono font-bold text-[#09331F] dark:text-emerald-300 tabular-nums">
                    {a.risks_count || 0} {t('خطر', 'risks')}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block text-[10px]">{t('حالة الاعتماد والحفظ:', 'Approval State:')}</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                    {isApproved
                      ? `${t('معتمد رسمياً', 'Approved')} (${ts.approved_at_ar})`
                      : formatWorkflowStatusAr(a.workflow_status, a.status)}
                  </span>
                </div>
              </div>

              {(a.return_reason || a.rejection_reason) && (
                <div className="p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl text-xs text-rose-950 dark:text-rose-200">
                  <div className="font-bold text-[11px] mb-1">
                    {t('ملاحظات المراجع المستقل (أسباب الإرجاع للتصحيح):', 'Independent Checker Return Notes:')}
                  </div>
                  <p>{a.return_reason || a.rejection_reason}</p>
                </div>
              )}
            </div>
          );
        })}

        {filteredAssessments.length === 0 && (
          <div className="p-8 text-center text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 rounded-2xl border border-[#DCDAD5] dark:border-slate-700">
            {t('لا توجد تقييمات مسجلة ضمن قائمة التصفية المختارة حالياً.', 'No assessments found for the selected filter.')}
          </div>
        )}
      </div>
    </div>
  );
};
