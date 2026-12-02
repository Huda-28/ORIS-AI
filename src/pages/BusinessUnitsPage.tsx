import React, { useEffect, useState, useCallback } from 'react';
import { useAuth } from '../context/AuthContext.js';
import { usePreferences } from '../context/PreferencesContext.js';
import { PageId } from '../components/Sidebar.js';
import { AppNavigationState } from '../App.js';
import { CreateBusinessUnitModal } from '../components/CreateBusinessUnitModal.js';
import { fetchWithRetry, isAbortError } from '../utils/apiFetch.js';
import {
  Building2,
  ArrowLeft,
  ArrowRight,
  History,
  GitCompare,
  TableProperties,
  FilePlus2,
  CopyPlus,
  Clock,
  FileText,
  Lock,
  Info,
  Plus,
  Pencil,
  Trash2,
  Upload,
  FolderOpen,
  AlertTriangle,
  X,
  CheckCircle2,
} from 'lucide-react';

interface BusinessUnitsPageProps {
  initialUnitId?: string;
  onNavigate?: (next: Partial<AppNavigationState> & { page: PageId }) => void;
}

export const BusinessUnitsPage: React.FC<BusinessUnitsPageProps> = ({
  initialUnitId,
  onNavigate,
}) => {
  const { token, user } = useAuth();
  const { dir, isRtl, t } = usePreferences();
  const [units, setUnits] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(initialUnitId || null);

  const canManageUnits = Boolean(
    user?.roles.some((r) => ['RISK_ADMIN', 'MAKER', 'BU_MAKER'].includes(r.role))
  );
  const [showCreateUnit, setShowCreateUnit] = useState(false);

  // Unit & File management state
  const [unitDocs, setUnitDocs] = useState<any[]>([]);
  const [unitDocsLoading, setUnitDocsLoading] = useState(false);
  const [editUnitModal, setEditUnitModal] = useState<any | null>(null);
  const [editUnitDraft, setEditUnitDraft] = useState({ name_ar: '', name_en: '', code: '', description: '' });
  const [deleteUnitConfirm, setDeleteUnitConfirm] = useState<any | null>(null);
  const [editFileModal, setEditFileModal] = useState<any | null>(null);
  const [editFileDraft, setEditFileDraft] = useState({ filename: '', file_type: 'SOP', unit_id: '' });
  const [deleteFileConfirm, setDeleteFileConfirm] = useState<any | null>(null);
  const [uploadFileObj, setUploadFileObj] = useState<File | null>(null);
  const [uploadFileType, setUploadFileType] = useState<string>('SOP');
  const [uploadFileTitle, setUploadFileTitle] = useState<string>('');
  const [crudBusy, setCrudBusy] = useState(false);

  // Unit assessment history state
  const [unitHistory, setUnitHistory] = useState<any | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Version Comparison state
  const [baseCompareId, setBaseCompareId] = useState<string>('');
  const [targetCompareId, setTargetCompareId] = useState<string>('');
  const [comparisonData, setComparisonData] = useState<any | null>(null);
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [showUnchangedInCompare, setShowUnchangedInCompare] = useState(false);

  const loadUnits = useCallback((signal?: AbortSignal) => {
    if (!token) return;
    setIsLoading(true);
    fetchWithRetry('/api/business-units', {
      headers: { Authorization: `Bearer ${token}` },
      signal,
    })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((data) => {
        if (signal?.aborted) return;
        const list = data.business_units || [];
        setUnits(list);
        setSelectedUnitId((current) => {
          if (current && list.some((u: any) => u.id === current)) return current;
          if (initialUnitId && list.some((u: any) => u.id === initialUnitId)) return initialUnitId;
          return list[0]?.id || null;
        });
      })
      .catch((err) => {
        if (isAbortError(err) || signal?.aborted) return;
        setHistoryError(t('تعذر تحميل الوحدات التنظيمية حالياً.', 'Unable to load business units right now.'));
      })
      .finally(() => {
        if (!signal?.aborted) setIsLoading(false);
      });
  }, [token, initialUnitId]);

  useEffect(() => {
    const controller = new AbortController();
    loadUnits(controller.signal);
    return () => controller.abort();
  }, [loadUnits]);

  useEffect(() => {
    if (initialUnitId && initialUnitId !== selectedUnitId) {
      setSelectedUnitId(initialUnitId);
    }
  }, [initialUnitId]);

  const loadUnitDocs = useCallback(
    (unitId: string) => {
      if (!token || !unitId) return;
      setUnitDocsLoading(true);
      fetch(`/api/guided-rcsa/units/${encodeURIComponent(unitId)}/context`, {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then((res) => (res.ok ? res.json() : Promise.resolve({ registered_documents: [] })))
        .then((data) => {
          setUnitDocs(Array.isArray(data.registered_documents) ? data.registered_documents : []);
        })
        .catch(() => setUnitDocs([]))
        .finally(() => setUnitDocsLoading(false));
    },
    [token]
  );

  const loadUnitHistory = useCallback(
    (unitId: string) => {
      if (!token || !unitId) return;
      setHistoryLoading(true);
      setHistoryError(null);
      setComparisonData(null);
      setCompareError(null);

      fetch(`/api/units/${unitId}/assessments-history`, {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then(async (res) => {
          const body = await res.json();
          if (!res.ok) throw new Error(body.error || 'تعذر تحميل السجل التاريخي للوحدة.');
          return body;
        })
        .then((data) => {
          setUnitHistory(data);
          const asms = data.assessments || [];
          if (asms.length >= 2) {
            const approvedOne =
              asms.find((a: any) => a.workflow_status === 'APPROVED') || asms[asms.length - 1];
            const otherOne = asms.find((a: any) => a.id !== approvedOne.id) || asms[0];
            setBaseCompareId(approvedOne.id);
            setTargetCompareId(otherOne.id);
          } else if (asms.length === 1) {
            setBaseCompareId(asms[0].id);
            setTargetCompareId('');
          } else {
            setBaseCompareId('');
            setTargetCompareId('');
          }
        })
        .catch((err: any) => {
          setHistoryError(err.message || 'تعذر تحميل السجل التاريخي للوحدة.');
        })
        .finally(() => setHistoryLoading(false));
    },
    [token]
  );

  useEffect(() => {
    if (selectedUnitId) {
      loadUnitHistory(selectedUnitId);
      loadUnitDocs(selectedUnitId);
    }
  }, [selectedUnitId, loadUnitHistory, loadUnitDocs]);

  const handleSelectUnit = (unitId: string) => {
    setSelectedUnitId(unitId);
    onNavigate?.({ page: 'business-units', unitId });
  };

  const handleCreateDraftFromApproved = async (approvedAssessmentId: string, unitId: string) => {
    if (!token) return;
    setActionBusyId(approvedAssessmentId);
    setActionBanner(null);
    try {
      const res = await fetch(
        `/api/hitl/assessments/${approvedAssessmentId}/create-draft-from-approved`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({}),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'تعذر اشتقاق مسودة جديدة.');
      }
      const newAssessmentId = data.state?.assessment?.id;
      setActionBanner({
        type: 'success',
        text: 'تم اشتقاق مسودة تقييم جديدة قابلة للتعديل مع الحفاظ على ثبات التقييم المعتمد.',
      });
      loadUnits();
      loadUnitHistory(unitId);
      if (newAssessmentId && onNavigate) {
        onNavigate({
          page: 'rcsa-table',
          unitId,
          assessmentId: newAssessmentId,
        });
      }
    } catch (err: any) {
      setActionBanner({ type: 'error', text: err.message });
    } finally {
      setActionBusyId(null);
    }
  };

  const handleRunComparison = async () => {
    if (!token || !selectedUnitId || !baseCompareId || !targetCompareId) return;
    if (baseCompareId === targetCompareId) {
      setCompareError('يرجى اختيار تقييمين مختلفين لإجراء المقارنة التاريخية.');
      return;
    }
    setCompareLoading(true);
    setCompareError(null);
    try {
      const res = await fetch(
        `/api/units/${selectedUnitId}/compare?baseId=${encodeURIComponent(baseCompareId)}&targetId=${encodeURIComponent(targetCompareId)}`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'تعذر إجراء المقارنة بين التقييمين.');
      setComparisonData(body);
    } catch (err: any) {
      setCompareError(err.message);
    } finally {
      setCompareLoading(false);
    }
  };

  const canUserCreateDraftInUnit = (unitId: string) => {
    if (!user) return false;
    return user.roles.some(
      (r) => r.role === 'RISK_ADMIN' || (r.unit_id === unitId && (r.role === 'MAKER' || (r.role as string) === 'BU_MAKER'))
    );
  };

  const handleSaveUnitEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !editUnitModal) return;
    setCrudBusy(true);
    setActionBanner(null);
    try {
      const res = await fetch(`/api/data-manager/units/${encodeURIComponent(editUnitModal.id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(editUnitDraft),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || t('تعذر تحديث بيانات الوحدة.', 'Failed to update unit.'));
      setEditUnitModal(null);
      setActionBanner({ type: 'success', text: t('تم تحديث بيانات الوحدة التنظيمية بنجاح.', 'Business unit updated successfully.') });
      loadUnits();
      if (selectedUnitId === editUnitModal.id) loadUnitHistory(editUnitModal.id);
    } catch (err: any) {
      setActionBanner({ type: 'error', text: err.message });
    } finally {
      setCrudBusy(false);
    }
  };

  const handleConfirmDeleteUnit = async () => {
    if (!token || !deleteUnitConfirm) return;
    setCrudBusy(true);
    setActionBanner(null);
    const deletedId = deleteUnitConfirm.id;
    try {
      const res = await fetch(`/api/data-manager/units/${encodeURIComponent(deletedId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || t('تعذر حذف الوحدة التنظيمية.', 'Failed to delete unit.'));
      setDeleteUnitConfirm(null);
      if (selectedUnitId === deletedId) {
        const nextUnit = units.find((u) => u.id !== deletedId);
        setSelectedUnitId(nextUnit?.id || null);
      }
      setActionBanner({ type: 'success', text: body.message || t('تم حذف الوحدة التنظيمية وكافة ملفاتها المرتبطة بنجاح.', 'Business unit deleted successfully.') });
      loadUnits();
    } catch (err: any) {
      setDeleteUnitConfirm(null);
      setActionBanner({ type: 'error', text: err.message });
    } finally {
      setCrudBusy(false);
    }
  };

  const handleUploadUnitFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !selectedUnitId || !uploadFileObj) return;
    setCrudBusy(true);
    setActionBanner(null);
    try {
      const ext = uploadFileObj.name.split('.').pop()?.toLowerCase() || '';
      const isText = ext === 'txt' || ext === 'csv' || uploadFileObj.type.startsWith('text/');
      let text_content: string | undefined;
      let base64_content: string | undefined;
      if (isText) {
        text_content = await uploadFileObj.text();
      } else {
        const bytes = new Uint8Array(await uploadFileObj.arrayBuffer());
        const blocks: string[] = [];
        for (let i = 0; i < bytes.length; i += 32768) {
          blocks.push(String.fromCharCode(...bytes.subarray(i, i + 32768)));
        }
        base64_content = btoa(blocks.join(''));
      }
      const res = await fetch('/api/data-manager/files/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          unit_id: selectedUnitId,
          doc_type: uploadFileType,
          title_ar: uploadFileTitle.trim() || uploadFileObj.name,
          file_name: uploadFileObj.name,
          mime_type: uploadFileObj.type || 'application/octet-stream',
          text_content,
          base64_content,
          file_size_bytes: uploadFileObj.size,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || t('تعذر رفع الملف للوحدة.', 'Failed to upload file.'));
      setUploadFileObj(null);
      setUploadFileTitle('');
      setActionBanner({ type: 'success', text: body.message || t('تم رفع الملف وفهرسته للوحدة بنجاح.', 'File uploaded and indexed for unit.') });
      loadUnitDocs(selectedUnitId);
      loadUnits();
    } catch (err: any) {
      setActionBanner({ type: 'error', text: err.message });
    } finally {
      setCrudBusy(false);
    }
  };

  const handleSaveFileEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !editFileModal) return;
    setCrudBusy(true);
    setActionBanner(null);
    try {
      const res = await fetch(`/api/data-manager/files/${encodeURIComponent(editFileModal.id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(editFileDraft),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || t('تعذر تحديث بيانات الملف.', 'Failed to update file.'));
      setEditFileModal(null);
      setActionBanner({ type: 'success', text: body.message || t('تم تحديث بيانات الملف بنجاح.', 'File updated successfully.') });
      if (selectedUnitId) loadUnitDocs(selectedUnitId);
      loadUnits();
    } catch (err: any) {
      setActionBanner({ type: 'error', text: err.message });
    } finally {
      setCrudBusy(false);
    }
  };

  const handleConfirmDeleteFile = async () => {
    if (!token || !deleteFileConfirm) return;
    setCrudBusy(true);
    setActionBanner(null);
    try {
      const res = await fetch(`/api/data-manager/files/${encodeURIComponent(deleteFileConfirm.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || t('تعذر حذف الملف.', 'Failed to delete file.'));
      setDeleteFileConfirm(null);
      setActionBanner({ type: 'success', text: body.message || t('تم حذف الملف من الوحدة بنجاح.', 'File deleted successfully.') });
      if (selectedUnitId) loadUnitDocs(selectedUnitId);
      loadUnits();
    } catch (err: any) {
      setDeleteFileConfirm(null);
      setActionBanner({ type: 'error', text: err.message });
    } finally {
      setCrudBusy(false);
    }
  };

  if (isLoading) {
    return (
      <div dir={dir} className="p-8 text-center text-slate-600 dark:text-slate-300 font-['Cairo'] bg-white dark:bg-slate-900 rounded-2xl border border-[#DCDAD5] dark:border-slate-700">
        <div className="w-8 h-8 border-4 border-[#006547] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <div>{t('جارٍ تحميل بيانات الوحدات التنظيمية المصرفية والسجل التاريخي...', 'Loading business units and historical registry...')}</div>
      </div>
    );
  }

  return (
    <div dir={dir} className="space-y-5 sm:space-y-6 animate-in fade-in duration-300 font-['Cairo']">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-[#DCDAD5] dark:border-slate-700 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-lg sm:text-xl font-extrabold text-[#09331F] dark:text-emerald-200">
              {t('الوحدات التنظيمية', 'Business Units')}
            </h2>
            <span className="text-slate-300 dark:text-slate-600">·</span>
            <span className="text-xs font-bold text-[#006547] dark:text-emerald-400 tabular-nums">
              {t('الوحدات المتاحة:', 'Available Units:')} {units.length}
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
            {t('اختر وحدة لعرض تقييماتها السابقة وسجل التعديلات والمقارنة بينها.', 'Select a business unit to view historical assessments, audit logs, and version comparisons.')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 items-center">
          {canManageUnits && (
            <button
              type="button"
              data-testid="bu-page-add-unit-btn"
              onClick={() => setShowCreateUnit(true)}
              className="min-h-10 flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#006547] text-white text-xs font-bold hover:bg-[#09331F] cursor-pointer shadow-xs whitespace-nowrap"
            >
              <Plus className="w-4 h-4 text-[#F79C1E]" /> {t('إضافة / تفعيل وحدة تنظيمية أخرى', 'Add / Enable Business Unit')}
            </button>
          )}
        </div>
      </div>

      <CreateBusinessUnitModal
        isOpen={showCreateUnit && canManageUnits}
        onClose={() => setShowCreateUnit(false)}
        existingUnitCodes={units.map((u) => u.code)}
        onUnitCreated={(created) => {
          setSelectedUnitId(created.id);
          loadUnits();
        }}
      />

      {/* Grid of Units */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
        {units.map((bu) => {
          const isSelected = selectedUnitId === bu.id;
          return (
            <div
              key={bu.id}
              onClick={() => handleSelectUnit(bu.id)}
              className={`rounded-2xl border p-4 sm:p-5 flex flex-col justify-between transition-all cursor-pointer ${
                isSelected
                  ? 'bg-white dark:bg-slate-900 border-[#006547] ring-2 ring-[#006547]/20 shadow-md'
                  : 'bg-white dark:bg-slate-900 border-[#DCDAD5] dark:border-slate-700 hover:border-[#006547]/50 shadow-xs'
              }`}
            >
              <div>
                <div className="flex items-start justify-between pb-3.5 border-b border-[#E5E3DE] dark:border-slate-700">
                  <div
                    className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 transition-colors ${
                      isSelected
                        ? 'bg-[#09331F] border-[#006547] text-[#F79C1E]'
                        : 'bg-[#F8F8F6] dark:bg-slate-800 border-[#DCDAD5] dark:border-slate-700 text-[#006547] dark:text-emerald-400'
                    }`}
                  >
                    <Building2 className="w-5 h-5" />
                  </div>
                  <div className={`flex flex-col items-end gap-0.5 ${isRtl ? 'text-left' : 'text-right'}`}>
                    <span className="text-xs text-[#09331F] dark:text-emerald-300 font-mono font-bold tabular-nums">
                      {bu.code}
                    </span>
                    <span className="text-[10px] font-bold text-[#006547] dark:text-emerald-400 tabular-nums">
                      {t('إجمالي التقييمات المسجلة:', 'Assessments:')} {bu.assessments_count ?? 0}
                    </span>
                  </div>
                </div>

                <div className="mt-3.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h3 className="text-base font-extrabold text-[#09331F] dark:text-emerald-200">{isRtl ? bu.name_ar : (bu.name_en || bu.name_ar)}</h3>
                    {(bu.has_stored_files || (bu.documents_count ?? 0) > 0) ? (
                      <span
                        data-testid={`bu-type-badge-${bu.id}`}
                        className="text-[10px] font-extrabold px-2 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-[#006547] dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 shrink-0"
                      >
                        {t(`ملفات محفوظة (${bu.documents_count ?? 0})`, `Stored Files (${bu.documents_count ?? 0})`)}
                      </span>
                    ) : (
                      <span
                        data-testid={`bu-type-badge-${bu.id}`}
                        className="text-[10px] font-extrabold px-2 py-0.5 rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 shrink-0"
                      >
                        {t('يلزم رفع ملفات', 'Upload Required')}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-sans">{isRtl ? bu.name_en : bu.name_ar}</div>
                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed mt-1.5">{bu.description}</p>
                </div>

                <div className="grid grid-cols-2 gap-2.5 mt-4 pt-3.5 border-t border-[#E5E3DE] dark:border-slate-700">
                  <div className="p-2.5 rounded-xl bg-[#F8F8F6] dark:bg-slate-800 border border-[#E5E3DE] dark:border-slate-700">
                    <div className="text-[10px] text-slate-600 dark:text-slate-400 font-bold">{t('المخاطر المسجلة:', 'Registered Risks:')}</div>
                    <div className="text-lg font-black text-[#09331F] dark:text-emerald-300 font-mono tabular-nums mt-0.5">
                      {bu.total_risks_count || 0}
                    </div>
                  </div>

                  <div className="p-2.5 rounded-xl bg-[#F8F8F6] dark:bg-slate-800 border border-[#E5E3DE] dark:border-slate-700">
                    <div className="text-[10px] text-slate-600 dark:text-slate-400 font-bold">
                      {t('تاريخ آخر اعتماد رسمي:', 'Last Official Approval:')}
                    </div>
                    <div className="text-[11px] font-bold text-slate-800 dark:text-slate-200 mt-1 leading-snug tabular-nums">
                      {bu.latest_approved_date_ar || t('لم يتم اعتماد تقييم بعد', 'Not approved yet')}
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-4 pt-3.5 border-t border-[#E5E3DE] dark:border-slate-700 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSelectUnit(bu.id);
                  }}
                  className="flex-1 flex items-center justify-between text-xs font-bold text-[#006547] dark:text-emerald-400 hover:text-[#09331F] dark:hover:text-emerald-200 cursor-pointer"
                >
                  <span>{t('إدارة الملفات والسجل', 'Manage Files & History')}</span>
                  {isRtl ? <ArrowLeft className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
                </button>
                {canUserCreateDraftInUnit(bu.id) && (
                  <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      data-testid={`bu-edit-unit-${bu.id}`}
                      title={t('تعديل بيانات الوحدة', 'Edit unit')}
                      aria-label={t('تعديل بيانات الوحدة', 'Edit unit')}
                      onClick={() => {
                        setEditUnitDraft({
                          name_ar: bu.name_ar || '',
                          name_en: bu.name_en || '',
                          code: bu.code || '',
                          description: bu.description || '',
                        });
                        setEditUnitModal(bu);
                      }}
                      className="p-1.5 rounded-lg bg-[#F8F8F6] dark:bg-slate-800 hover:bg-[#006547] text-[#09331F] dark:text-emerald-300 hover:text-white border border-[#DCDAD5] dark:border-slate-600 transition-colors cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      data-testid={`bu-delete-unit-${bu.id}`}
                      title={t('حذف الوحدة التنظيمية', 'Delete unit')}
                      aria-label={t('حذف الوحدة التنظيمية', 'Delete unit')}
                      onClick={() => setDeleteUnitConfirm(bu)}
                      className="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-600 text-rose-700 dark:text-rose-300 hover:text-white border border-rose-200 dark:border-rose-800 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Selected Business Unit Historical Registry & Version Comparison */}
      {selectedUnitId && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#DCDAD5] dark:border-slate-700 p-4 sm:p-6 shadow-xs space-y-6">
          {historyLoading ? (
            <div className="p-6 text-center text-slate-600 dark:text-slate-300">
              <div className="w-6 h-6 border-3 border-[#006547] border-t-transparent rounded-full animate-spin mx-auto mb-2" />
              <div className="text-xs font-bold">
                {t('جارٍ تحميل السجل التاريخي للتقييمات والمراجعات...', 'Loading historical assessments and reviews...')}
              </div>
            </div>
          ) : historyError ? (
            <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs font-bold">
              {historyError}
            </div>
          ) : unitHistory ? (
            <>
              {/* Registry Section Header */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[#E5E3DE] dark:border-slate-700">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-[#09331F] text-[#F79C1E] flex items-center justify-center shrink-0">
                    <History className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm sm:text-base font-extrabold text-[#09331F] dark:text-emerald-200">
                        {t('السجل التاريخي لتقييمات المخاطر والرقابة الذاتية:', 'Historical RCSA Registry:')} {unitHistory.unit.name_ar}
                      </h3>
                      <span className="text-slate-300 dark:text-slate-600">·</span>
                      <span className="text-xs font-bold text-[#006547] dark:text-emerald-400 tabular-nums">
                        {t('عدد التقييمات المسجلة:', 'Total Assessments:')} {unitHistory.assessments?.length || 0}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                      {t('جميع التقييمات المعتمدة والمسودات قيد الإعداد مرتبة ومميزة بتواريخها وأوقاتها الفعلية الموثقة في السجل التدقيقي.', 'All approved assessments and active drafts ordered by verified audit timestamps.')}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {canUserCreateDraftInUnit(unitHistory.unit.id) && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setEditUnitDraft({
                            name_ar: unitHistory.unit.name_ar || '',
                            name_en: unitHistory.unit.name_en || '',
                            code: unitHistory.unit.code || '',
                            description: unitHistory.unit.description || '',
                          });
                          setEditUnitModal(unitHistory.unit);
                        }}
                        className="min-h-10 px-3 py-2 rounded-xl bg-[#F8F8F6] dark:bg-slate-800 hover:bg-[#EFECE6] text-[#09331F] dark:text-emerald-200 border border-[#DCDAD5] dark:border-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Pencil className="w-3.5 h-3.5 text-[#006547]" />
                        <span>{t('تعديل الوحدة', 'Edit Unit')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteUnitConfirm(unitHistory.unit)}
                        className="min-h-10 px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-600 text-rose-700 dark:text-rose-200 hover:text-white border border-rose-200 dark:border-rose-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{t('حذف الوحدة', 'Delete Unit')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate?.({
                            page: 'backend-rcsa',
                            unitId: unitHistory.unit.id,
                          })
                        }
                        className="min-h-10 px-3.5 py-2 rounded-xl bg-[#006547] hover:bg-[#09331F] text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <FilePlus2 className="w-4 h-4 text-[#F79C1E]" />
                        <span>{t('إعداد تقييم جديد لهذه الوحدة', 'Create New Assessment')}</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {actionBanner && (
                <div
                  className={`p-3.5 rounded-xl border text-xs font-bold flex items-center justify-between ${
                    actionBanner.type === 'success'
                      ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                      : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200'
                  }`}
                >
                  <span>{actionBanner.text}</span>
                  <button
                    type="button"
                    onClick={() => setActionBanner(null)}
                    className="text-[11px] underline cursor-pointer"
                  >
                    {t('إغلاق', 'Close')}
                  </button>
                </div>
              )}

              {/* Unit Stored Files & Two-Type Management Panel */}
              <div className="rounded-2xl bg-[#F8F8F6] dark:bg-slate-800/70 border border-[#E5E3DE] dark:border-slate-700 p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FolderOpen className="w-4 h-4 text-[#006547] dark:text-emerald-400" />
                    <h4 className="text-xs sm:text-sm font-extrabold text-[#09331F] dark:text-emerald-200">
                      {t(`ملفات ومستندات الوحدة (${unitDocs.length})`, `Unit Stored Documents (${unitDocs.length})`)}
                    </h4>
                  </div>
                  <span
                    className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border ${
                      unitDocs.length > 0
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-[#006547] dark:text-emerald-300'
                        : 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                    }`}
                  >
                    {unitDocs.length > 0
                      ? t('وحدة بملفات محفوظة — يمكن استخدامها مباشرة أو إضافة ملفات جديدة', 'Stored-Files Unit — Ready to use directly or add more files')
                      : t('وحدة بدون ملفات محفوظة — يلزم رفع ملفات للاعتماد عليها في التقييم', 'Upload-Required Unit — Files must be uploaded for assessment')}
                  </span>
                </div>

                {unitDocsLoading ? (
                  <div className="text-xs text-slate-500 py-2">{t('جارٍ تحميل ملفات الوحدة...', 'Loading unit documents...')}</div>
                ) : unitDocs.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {unitDocs.map((doc: any) => (
                      <div
                        key={doc.id}
                        className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-700 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0 flex items-center gap-2">
                          <FileText className="w-4 h-4 text-[#006547] dark:text-emerald-400 shrink-0" />
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 dark:text-white truncate">{doc.title_ar || doc.original_filename}</div>
                            <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                              {doc.doc_type} · {doc.chunks_count ?? 0} {t('مقاطع', 'chunks')}
                            </div>
                          </div>
                        </div>
                        {canUserCreateDraftInUnit(unitHistory.unit.id) && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              data-testid={`bu-edit-file-${doc.id}`}
                              onClick={() => {
                                setEditFileDraft({
                                  filename: doc.original_filename || doc.title_ar || '',
                                  file_type: doc.doc_type || 'SOP',
                                  unit_id: unitHistory.unit.id,
                                });
                                setEditFileModal(doc);
                              }}
                              className="px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 hover:bg-[#006547] text-[#09331F] dark:text-emerald-200 hover:text-white border border-emerald-200 dark:border-emerald-800 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>{t('تعديل', 'Edit')}</span>
                            </button>
                            <button
                              type="button"
                              data-testid={`bu-delete-file-${doc.id}`}
                              onClick={() => setDeleteFileConfirm(doc)}
                              className="px-2 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-600 text-rose-700 dark:text-rose-200 hover:text-white border border-rose-200 dark:border-rose-800 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>{t('حذف', 'Delete')}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-xs text-slate-600 dark:text-slate-300 py-1">
                    {t('لا توجد ملفات محفوظة لهذه الوحدة حالياً.', 'No stored files for this unit yet.')}
                  </div>
                )}

                {canUserCreateDraftInUnit(unitHistory.unit.id) && (
                  <form onSubmit={handleUploadUnitFile} className="pt-2 border-t border-[#E5E3DE] dark:border-slate-700 grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                        {t('تصنيف الملف', 'File Type')}
                      </label>
                      <select
                        value={uploadFileType}
                        onChange={(e) => setUploadFileType(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-700"
                      >
                        <option value="SOP">SOP</option>
                        <option value="AUDIT_REPORT">AUDIT_REPORT</option>
                        <option value="INCIDENT_LOG">INCIDENT_LOG</option>
                        <option value="PREVIOUS_RCSA">PREVIOUS_RCSA</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                        {t('اسم/عنوان الملف', 'Title')}
                      </label>
                      <input
                        type="text"
                        value={uploadFileTitle}
                        onChange={(e) => setUploadFileTitle(e.target.value)}
                        placeholder={t('اختياري...', 'Optional...')}
                        className="w-full px-2.5 py-2 rounded-xl text-xs bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-700"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                        {t('اختر ملفاً لإضافته للوحدة', 'Select File')}
                      </label>
                      <input
                        type="file"
                        accept=".pdf,.docx,.doc,.xlsx,.xls,.csv,.txt,.png,.jpg,.jpeg,.webp"
                        onChange={(e) => setUploadFileObj(e.target.files?.[0] || null)}
                        className="w-full px-2 py-1.5 rounded-xl text-[11px] bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-700 file:me-2 file:px-2 file:py-0.5 file:rounded file:border-0 file:bg-[#006547] file:text-white file:text-[10px]"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={!uploadFileObj || crudBusy}
                      className="min-h-9 px-3 py-2 rounded-xl bg-[#006547] hover:bg-[#09331F] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                    >
                      <Upload className="w-3.5 h-3.5 text-[#F79C1E]" />
                      <span>{crudBusy ? t('جارٍ الرفع...', 'Uploading...') : t('إضافة ملف للوحدة', 'Upload to Unit')}</span>
                    </button>
                  </form>
                )}
              </div>

              {/* Assessments List */}
              {!unitHistory.assessments || unitHistory.assessments.length === 0 ? (
                <div className="p-8 rounded-2xl bg-[#F8F8F6] dark:bg-slate-800 border border-[#E5E3DE] dark:border-slate-700 text-center space-y-3">
                  <FileText className="w-8 h-8 text-slate-500 mx-auto" />
                  <div className="text-sm font-bold text-slate-800">
                    لا توجد تقييمات مسجلة حتى الآن لوحدة ({unitHistory.unit.name_ar})
                  </div>
                  <p className="text-xs text-slate-600 max-w-lg mx-auto">
                    يمكنك البدء بإعداد تقييم جديد لهذه الوحدة عبر معالج إعداد التقييم الموجه لرفع المستندات التشغيلية واستيفاء المدخلات واحتساب المخاطر.
                  </p>
                  {canUserCreateDraftInUnit(unitHistory.unit.id) && (
                    <button
                      type="button"
                      onClick={() =>
                        onNavigate?.({
                          page: 'backend-rcsa',
                          unitId: unitHistory.unit.id,
                        })
                      }
                      className="min-h-10 px-4 py-2 rounded-xl bg-[#006547] hover:bg-[#09331F] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
                    >
                      <FilePlus2 className="w-4 h-4 text-[#F79C1E]" />
                      <span>بدء إعداد تقييم جديد الآن</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  {unitHistory.assessments.map((asm: any) => {
                    const ts = asm.timestamps || {};
                    const isApproved =
                      asm.workflow_status === 'APPROVED' || asm.status === 'APPROVED';
                    const isInReview =
                      asm.workflow_status === 'IN_REVIEW' || asm.status === 'SUBMITTED';
                    const isReturned =
                      asm.workflow_status === 'RETURNED_FOR_CHANGES' || asm.status === 'REJECTED';

                    return (
                      <div
                        key={asm.id}
                        className="rounded-2xl bg-[#F8F8F6] dark:bg-slate-800/80 border border-[#E5E3DE] dark:border-slate-700 p-4 sm:p-5 space-y-4"
                      >
                        {/* Top row: Date-based title & status & action buttons */}
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-[#E5E3DE] dark:border-slate-700">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className={`text-xs font-bold flex items-center gap-1 ${
                                  isApproved
                                    ? 'text-[#006547] dark:text-emerald-400'
                                    : isInReview
                                      ? 'text-amber-800 dark:text-amber-300'
                                      : isReturned
                                        ? 'text-rose-700 dark:text-rose-400'
                                        : 'text-sky-800 dark:text-sky-400'
                                }`}
                              >
                                {isApproved ? (
                                  <Lock className="w-3.5 h-3.5 text-[#006547] dark:text-emerald-400" />
                                ) : (
                                  <Clock className="w-3.5 h-3.5" />
                                )}
                                <span>{ts.workflow_status_ar}</span>
                              </span>
                              <span className="text-slate-300 dark:text-slate-600">·</span>
                              <span className="text-xs font-bold text-[#09331F] dark:text-emerald-200 tabular-nums">
                                {ts.primary_date_badge_ar}
                              </span>
                            </div>

                            <h4 className="text-sm font-extrabold text-[#09331F] dark:text-emerald-200 pt-0.5">
                              {asm.clean_title_ar} — ({ts.primary_date_badge_ar})
                            </h4>
                          </div>

                          {/* Direct Workspace Actions */}
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                onNavigate?.({
                                  page: 'rcsa-table',
                                  unitId: unitHistory.unit.id,
                                  assessmentId: asm.id,
                                })
                              }
                              className="min-h-9 px-3.5 py-2 rounded-xl bg-[#006547] hover:bg-[#09331F] text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                            >
                              <TableProperties className="w-3.5 h-3.5 text-[#F79C1E]" />
                              <span>
                                {isApproved
                                  ? t('فتح للمعاينة (للقراءة فقط)', 'Open Read-Only')
                                  : t('فتح في مساحة المراجعة والتعديل', 'Open Review Workspace')}
                              </span>
                            </button>

                            {isApproved && canUserCreateDraftInUnit(unitHistory.unit.id) && (
                              <button
                                type="button"
                                disabled={actionBusyId === asm.id}
                                onClick={() =>
                                  handleCreateDraftFromApproved(asm.id, unitHistory.unit.id)
                                }
                                className="min-h-9 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 hover:bg-[#EFECE6] dark:hover:bg-slate-700 text-[#09331F] dark:text-emerald-200 border border-[#006547] text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                              >
                                <CopyPlus className="w-3.5 h-3.5 text-[#006547] dark:text-emerald-400" />
                                <span>
                                  {actionBusyId === asm.id
                                    ? t('جارٍ اشتقاق مسودة...', 'Creating draft...')
                                    : t('اشتقاق مسودة جديدة من هذا التقييم', 'Create Draft from Approved')}
                                </span>
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Metadata Grid: Dates, Creator, Editor, Approver, Counts */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                          <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-700">
                            <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                              {t('تاريخ التقييم / تاريخ الإنشاء:', 'Created Date:')}
                            </div>
                            <div className="font-bold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
                              {ts.created_at_ar || ts.original_assessment_date_ar}
                            </div>
                            <div className="text-[10px] text-slate-600 dark:text-slate-400 mt-0.5">
                              {ts.created_at_label_ar}
                            </div>
                          </div>

                          <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-700">
                            <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                              {t('تاريخ آخر تعديل موثق:', 'Last Modified:')}
                            </div>
                            <div className="font-bold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
                              {ts.updated_at_ar}
                            </div>
                            <div className="text-[10px] text-slate-600 dark:text-slate-400 mt-0.5">
                              {ts.updated_at_label_ar}
                            </div>
                          </div>

                          <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-700">
                            <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                              {t('تاريخ الإرسال وتاريخ الاعتماد:', 'Submission & Approval:')}
                            </div>
                            <div className="font-bold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
                              {isApproved
                                ? `${t('الاعتماد:', 'Approved:')} ${ts.approved_at_ar}`
                                : `${t('الإرسال:', 'Submitted:')} ${ts.submitted_at_ar}`}
                            </div>
                            {isApproved &&
                              ts.submitted_at_ar &&
                              ts.submitted_at_ar !== 'لم يُرسل للمراجعة بعد' && (
                                <div className="text-[10px] text-slate-600 dark:text-slate-400 mt-0.5 tabular-nums">
                                  {t('الإرسال:', 'Submitted:')} {ts.submitted_at_ar}
                                </div>
                              )}
                          </div>

                          <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-700">
                            <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                              {t('المسؤولون ونطاق التقييم:', 'Owners & Scope:')}
                            </div>
                            <div className="font-bold text-slate-900 dark:text-slate-100 mt-1">
                              {t('إعداد:', 'Maker:')} {asm.creator_name} · {t('آخر محرر:', 'Last editor:')} {asm.last_editor_name}
                            </div>
                            <div className="text-[10px] text-slate-700 dark:text-slate-300 mt-0.5 tabular-nums">
                              {asm.approver_name
                                ? `${t('المعتمد (Checker):', 'Checker:')} ${asm.approver_name}`
                                : t('لم يُعتمد بعد', 'Pending approval')}{' '}
                              · ({asm.risks_count} / {asm.controls_count})
                            </div>
                          </div>
                        </div>

                        {/* Factual Summary of Changes from Audit Trail */}
                        <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-700 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="flex items-start gap-2">
                            <Info className="w-4 h-4 text-[#006547] dark:text-emerald-400 shrink-0 mt-0.5" />
                            <div>
                              <span className="font-bold text-slate-900 dark:text-slate-100">
                                {t('ملخص التعديلات والسجل التدقيقي:', 'Audit Summary:')}{' '}
                              </span>
                              <span className="text-slate-700 dark:text-slate-300">{asm.changes_summary_ar}</span>
                            </div>
                          </div>
                          {ts.provenance_note_ar && (
                            <span className="text-[10px] text-slate-500 dark:text-slate-400 shrink-0">
                              {ts.provenance_note_ar}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Historical Version Comparison Section */}
              {unitHistory.assessments && unitHistory.assessments.length >= 2 && (
                <div className="pt-6 border-t border-[#E5E3DE] dark:border-slate-700 space-y-4">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-[#006547] text-white flex items-center justify-center shrink-0">
                        <GitCompare className="w-5 h-5 text-[#F79C1E]" />
                      </div>
                      <div>
                        <h4 className="text-sm font-extrabold text-[#09331F] dark:text-emerald-200">
                          {t(`مقارنة التقييمات التاريخية للوحدة (${unitHistory.unit.name_ar})`, `Historical Comparison (${unitHistory.unit.name_en || unitHistory.unit.name_ar})`)}
                        </h4>
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          {t('اختر أي تقييمين مسجلين لنفس الوحدة لمقارنة المخاطر، الضوابط، المدخلات المالية، أعلى معامل خفض مؤهل (MAX RRF)، والخطر المتبقي.', 'Select two versions to compare risks, controls, financial inputs, MAX RRF, and residual ratings.')}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Selectors */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-[#F8F8F6] dark:bg-slate-800 p-4 rounded-2xl border border-[#E5E3DE] dark:border-slate-700 items-end">
                    <div>
                      <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1.5">
                        {t('التقييم المرجعي الأول (الأساس):', 'Baseline Assessment:')}
                      </label>
                      <select
                        value={baseCompareId}
                        onChange={(e) => setBaseCompareId(e.target.value === 'OTHER' ? (unitHistory.assessments[0]?.id || '') : e.target.value)}
                        className="w-full min-h-10 rounded-xl bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-700 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#006547]"
                      >
                        {unitHistory.assessments.map((a: any) => (
                          <option key={a.id} value={a.id}>
                            {a.timestamps?.primary_version_label_ar || a.clean_title_ar}
                          </option>
                        ))}
                        <option value="OTHER">{t('أخرى', 'Other')}</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1.5">
                        {t('التقييم المقارن الثاني (الهدف):', 'Target Assessment:')}
                      </label>
                      <select
                        value={targetCompareId}
                        onChange={(e) => setTargetCompareId(e.target.value === 'OTHER' ? (unitHistory.assessments[unitHistory.assessments.length - 1]?.id || '') : e.target.value)}
                        className="w-full min-h-10 rounded-xl bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-700 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#006547]"
                      >
                        {unitHistory.assessments.map((a: any) => (
                          <option key={a.id} value={a.id}>
                            {a.timestamps?.primary_version_label_ar || a.clean_title_ar}
                          </option>
                        ))}
                        <option value="OTHER">{t('أخرى', 'Other')}</option>
                      </select>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleRunComparison}
                        disabled={compareLoading || !baseCompareId || !targetCompareId}
                        className="w-full min-h-10 px-4 py-2.5 rounded-xl bg-[#09331F] hover:bg-[#006547] text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <GitCompare className="w-4 h-4 text-[#F79C1E]" />
                        <span>
                          {compareLoading ? t('جارٍ تحليل الفروقات...', 'Analyzing diffs...') : t('عرض المقارنة التفصيلية', 'Compare Versions')}
                        </span>
                      </button>
                    </div>
                  </div>

                  {compareError && (
                    <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200 text-xs font-bold">
                      {compareError}
                    </div>
                  )}

                  {/* Comparison Results */}
                  {comparisonData && (
                    <div className="space-y-4 bg-[#F8F8F6] dark:bg-slate-800 p-4 sm:p-5 rounded-2xl border border-[#E5E3DE] dark:border-slate-700">
                      {/* Provenance & Summary Bar */}
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-[#E5E3DE] dark:border-slate-700">
                        <div className="space-y-1">
                          <div className="text-xs font-bold text-[#09331F] dark:text-emerald-200 tabular-nums">
                            {t('نتيجة المقارنة:', 'Comparison:')} (
                            {comparisonData.base_assessment.timestamps?.primary_date_badge_ar}) ⟵
                            {t('مقابل', 'vs')} ⟶ (
                            {comparisonData.target_assessment.timestamps?.primary_date_badge_ar})
                          </div>
                          <div className="text-[11px] text-slate-700 dark:text-slate-300">
                            {t('الأساس:', 'Base:')} {comparisonData.base_assessment.provenance_type_ar} · {t('المقارن:', 'Target:')}{' '}
                            {comparisonData.target_assessment.provenance_type_ar}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 text-xs font-bold tabular-nums">
                          <span className="text-[#006547] dark:text-emerald-400">
                            {t('مخاطر مضافة:', 'Added:')} {comparisonData.summary.added_risks_count}
                          </span>
                          <span className="text-slate-300 dark:text-slate-600">·</span>
                          <span className="text-rose-700 dark:text-rose-400">
                            {t('مخاطر محذوفة:', 'Removed:')} {comparisonData.summary.removed_risks_count}
                          </span>
                          <span className="text-slate-300 dark:text-slate-600">·</span>
                          <span className="text-amber-800 dark:text-amber-300">
                            {t('مخاطر معدلة:', 'Modified:')} {comparisonData.summary.modified_risks_count}
                          </span>
                          <span className="text-slate-300 dark:text-slate-600">·</span>
                          <span className="text-slate-600 dark:text-slate-400">
                            {t('دون تغيير:', 'Unchanged:')} {comparisonData.summary.unchanged_risks_count}
                          </span>
                          <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-800 dark:text-slate-200 mr-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={showUnchangedInCompare}
                              onChange={(e) => setShowUnchangedInCompare(e.target.checked)}
                              className="rounded border-slate-400"
                            />
                            <span>{t('إظهار المخاطر غير المعدلة', 'Show unchanged risks')}</span>
                          </label>
                        </div>
                      </div>

                      {/* Diff items */}
                      <div className="space-y-3">
                        {comparisonData.risk_diffs
                          .filter(
                            (d: any) => showUnchangedInCompare || d.change_type !== 'UNCHANGED'
                          )
                          .map((diff: any) => (
                            <div
                              key={diff.risk_code}
                              className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-700 space-y-3 text-xs"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E5E3DE] dark:border-slate-700">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono font-bold text-[#09331F] dark:text-emerald-200 bg-[#F8F8F6] dark:bg-slate-800 px-2 py-0.5 rounded border border-[#DCDAD5] dark:border-slate-700 tabular-nums">
                                    {diff.risk_code}
                                  </span>
                                  <span className="font-bold text-slate-900 dark:text-slate-100">
                                    {diff.target?.description_ar || diff.base?.description_ar}
                                  </span>
                                </div>
                                <span
                                  className={`text-xs font-bold ${
                                    diff.change_type === 'ADDED'
                                      ? 'text-[#006547] dark:text-emerald-400'
                                      : diff.change_type === 'REMOVED'
                                        ? 'text-rose-700 dark:text-rose-400'
                                        : diff.change_type === 'MODIFIED'
                                          ? 'text-amber-800 dark:text-amber-300'
                                          : 'text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  {diff.change_type_ar}
                                </span>
                              </div>

                              {/* Financial & Residual Metric Comparison Table */}
                              {diff.base && diff.target && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                                  <div
                                    className={`p-2.5 rounded-xl border ${
                                      diff.changes.financial_inputs_changed
                                        ? 'bg-amber-50/90 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700'
                                        : 'bg-[#F8F8F6] dark:bg-slate-800 border-[#E5E3DE] dark:border-slate-700'
                                    }`}
                                  >
                                    <div className="text-[10px] font-bold text-slate-600 dark:text-slate-400">
                                      {t('المدخلات المالية (الخسارة الفردية / التكرار):', 'Financial Inputs:')}
                                    </div>
                                    <div className="mt-1 font-mono text-[11px] text-slate-800 dark:text-slate-200 tabular-nums">
                                      {t('الأساس:', 'Base:')} {Number(diff.base.expected_loss_egp).toLocaleString()}{' '}
                                      ج.م ({diff.base.frequency_score})
                                    </div>
                                    <div className="font-mono text-[11px] font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                                      {t('المقارن:', 'Target:')}{' '}
                                      {Number(diff.target.expected_loss_egp).toLocaleString()} ج.م
                                      ({diff.target.frequency_score})
                                    </div>
                                  </div>

                                  <div
                                    className={`p-2.5 rounded-xl border ${
                                      diff.changes.annual_loss_changed
                                        ? 'bg-amber-50/90 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700'
                                        : 'bg-[#F8F8F6] dark:bg-slate-800 border-[#E5E3DE] dark:border-slate-700'
                                    }`}
                                  >
                                    <div className="text-[10px] font-bold text-slate-600 dark:text-slate-400">
                                      {t('الخسارة السنوية المتوقعة (الخطر الكامن - IAL):', 'Inherent IAL:')}
                                    </div>
                                    <div className="mt-1 font-mono text-[11px] text-slate-800 dark:text-slate-200 tabular-nums">
                                      {t('الأساس:', 'Base:')}{' '}
                                      {Number(diff.base.annual_expected_loss_egp).toLocaleString()}{' '}
                                      ج.م ({diff.base.inherent_rating})
                                    </div>
                                    <div className="font-mono text-[11px] font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                                      {t('المقارن:', 'Target:')}{' '}
                                      {Number(
                                        diff.target.annual_expected_loss_egp
                                      ).toLocaleString()}{' '}
                                      ج.م ({diff.target.inherent_rating})
                                    </div>
                                  </div>

                                  <div
                                    className={`p-2.5 rounded-xl border ${
                                      diff.changes.max_rrf_changed
                                        ? 'bg-amber-50/90 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700'
                                        : 'bg-[#F8F8F6] dark:bg-slate-800 border-[#E5E3DE] dark:border-slate-700'
                                    }`}
                                  >
                                    <div className="text-[10px] font-bold text-slate-600 dark:text-slate-400">
                                      {t('أعلى معامل خفض مؤهل (MAX RRF):', 'MAX RRF:')}
                                    </div>
                                    <div className="mt-1 font-mono text-[11px] text-slate-800 dark:text-slate-200 tabular-nums">
                                      {t('الأساس:', 'Base:')} {(Number(diff.base.max_eligible_rrf) * 100).toFixed(0)}
                                      % ({diff.base.winning_control_id || '-'})
                                    </div>
                                    <div className="font-mono text-[11px] font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                                      {t('المقارن:', 'Target:')}{' '}
                                      {(Number(diff.target.max_eligible_rrf) * 100).toFixed(0)}% (
                                      {diff.target.winning_control_id || '-'})
                                    </div>
                                  </div>

                                  <div
                                    className={`p-2.5 rounded-xl border ${
                                      diff.changes.residual_changed
                                        ? 'bg-amber-50/90 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700'
                                        : 'bg-[#F8F8F6] dark:bg-slate-800 border-[#E5E3DE] dark:border-slate-700'
                                    }`}
                                  >
                                    <div className="text-[10px] font-bold text-slate-600 dark:text-slate-400">
                                      {t('الخطر المتبقي وتصنيفه:', 'Residual Risk & Rating:')}
                                    </div>
                                    <div className="mt-1 font-mono text-[11px] text-slate-800 dark:text-slate-200 tabular-nums">
                                      {t('الأساس:', 'Base:')}{' '}
                                      {Number(diff.base.residual_value_egp).toLocaleString()} ج.م (
                                      {diff.base.residual_rating})
                                    </div>
                                    <div className="font-mono text-[11px] font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                                      {t('المقارن:', 'Target:')}{' '}
                                      {Number(diff.target.residual_value_egp).toLocaleString()} ج.م
                                      ({diff.target.residual_rating})
                                    </div>
                                  </div>
                                </div>
                              )}

                              {/* Control changes */}
                              {(diff.control_diffs?.added?.length > 0 ||
                                diff.control_diffs?.removed?.length > 0 ||
                                diff.control_diffs?.modified?.length > 0) && (
                                <div className="p-2.5 rounded-xl bg-[#F8F8F6] dark:bg-slate-800 border border-[#E5E3DE] dark:border-slate-700 space-y-1">
                                  <div className="text-[11px] font-bold text-slate-900 dark:text-slate-100">
                                    {t('فروقات الضوابط الرقابية المرتبطة:', 'Control Differences:')}
                                  </div>
                                  {diff.control_diffs.added.map((c: any) => (
                                    <div
                                      key={c.control_id}
                                      className="text-[11px] text-[#006547] dark:text-emerald-400 tabular-nums"
                                    >
                                      + {c.control_id}: {c.description_ar}
                                    </div>
                                  ))}
                                  {diff.control_diffs.removed.map((c: any) => (
                                    <div
                                      key={c.control_id}
                                      className="text-[11px] text-rose-800 dark:text-rose-400 tabular-nums"
                                    >
                                      - {c.control_id}: {c.description_ar}
                                    </div>
                                  ))}
                                  {diff.control_diffs.modified.map((m: any) => (
                                    <div
                                      key={m.control_id}
                                      className="text-[11px] text-amber-950 dark:text-amber-300 tabular-nums"
                                    >
                                      ~ {m.control_id}: {m.base.implementation_status} ⟵{' '}
                                      {m.target.implementation_status} ·{' '}
                                      {m.base.scope_relevance || 'ELIGIBLE'} ⟵{' '}
                                      {m.target.scope_relevance || 'ELIGIBLE'} · RRF{' '}
                                      {(Number(m.base.effective_rrf) * 100).toFixed(0)}% ⟵{' '}
                                      {(Number(m.target.effective_rrf) * 100).toFixed(0)}%
                                    </div>
                                  ))}
                                </div>
                              )}

                              {/* Audit Evidence */}
                              {diff.audit_evidence && diff.audit_evidence.length > 0 && (
                                <div className="text-[11px] text-slate-700 dark:text-slate-300 bg-[#F8F8F6] dark:bg-slate-800 px-3 py-2 rounded-xl border border-[#E5E3DE] dark:border-slate-700 tabular-nums">
                                  <span className="font-bold text-[#09331F] dark:text-emerald-300">
                                    {t('التوثيق التدقيقي للتعديلات:', 'Audit Evidence:')}{' '}
                                  </span>
                                  {diff.audit_evidence.map((ev: any, idx: number) => (
                                    <span key={idx}>
                                      [{ev.ts_ar}: {ev.reason_or_evidence || ev.field_name}]{' '}
                                      {idx < diff.audit_evidence.length - 1 ? ' · ' : ''}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          ) : null}
        </div>
      )}

      {/* Edit Unit Modal */}
      {editUnitModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSaveUnitEdit}
            className="bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-700 rounded-2xl max-w-lg w-full p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#E5E3DE] dark:border-slate-700 pb-3">
              <div className="flex items-center gap-2 text-sm font-extrabold text-[#09331F] dark:text-emerald-200">
                <Pencil className="w-4 h-4 text-[#006547]" />
                <span>{t('تحديث بيانات الوحدة التنظيمية', 'Update Business Unit')}</span>
              </div>
              <button type="button" onClick={() => setEditUnitModal(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold mb-1">{t('الاسم بالعربية', 'Arabic Name')}</label>
                <input
                  type="text"
                  required
                  value={editUnitDraft.name_ar}
                  onChange={(e) => setEditUnitDraft((p) => ({ ...p, name_ar: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-700"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">{t('الاسم بالإنجليزية', 'English Name')}</label>
                <input
                  type="text"
                  required
                  value={editUnitDraft.name_en}
                  onChange={(e) => setEditUnitDraft((p) => ({ ...p, name_en: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-700"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">{t('رمز الوحدة', 'Code')}</label>
                <input
                  type="text"
                  required
                  dir="ltr"
                  value={editUnitDraft.code}
                  onChange={(e) => setEditUnitDraft((p) => ({ ...p, code: e.target.value.toUpperCase() }))}
                  className="w-full px-3 py-2 rounded-xl text-xs font-mono bg-[#F8F8F6] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-700"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold mb-1">{t('الوصف', 'Description')}</label>
                <textarea
                  rows={2}
                  value={editUnitDraft.description}
                  onChange={(e) => setEditUnitDraft((p) => ({ ...p, description: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-700"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditUnitModal(null)} className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 cursor-pointer">
                {t('إلغاء', 'Cancel')}
              </button>
              <button type="submit" disabled={crudBusy} data-testid="bu-save-unit-edit-btn" className="px-5 py-2 rounded-xl text-xs font-extrabold bg-[#006547] hover:bg-[#09331F] text-white cursor-pointer disabled:opacity-50 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#F79C1E]" />
                <span>{t('حفظ التحديث', 'Save Update')}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Unit Confirmation Modal */}
      {deleteUnitConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-800 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center gap-2 text-rose-700 dark:text-rose-300 font-extrabold text-sm">
              <AlertTriangle className="w-5 h-5" />
              <span>{t('تأكيد حذف الوحدة التنظيمية', 'Confirm Unit Deletion')}</span>
            </div>
            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              {t(
                `هل أنت متأكد من حذف الوحدة "${deleteUnitConfirm.name_ar}" (${deleteUnitConfirm.code})؟ سيتم حذف كافة الملفات والمسودات غير المعتمدة المرتبطة بها. (لا يمكن حذف وحدة تحتوي على تقييمات معتمدة).`,
                `Delete "${deleteUnitConfirm.name_en || deleteUnitConfirm.name_ar}" (${deleteUnitConfirm.code}) and its unapproved drafts/files? Units with approved assessments cannot be deleted.`
              )}
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteUnitConfirm(null)} className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 cursor-pointer">
                {t('إلغاء', 'Cancel')}
              </button>
              <button type="button" disabled={crudBusy} onClick={handleConfirmDeleteUnit} data-testid="bu-confirm-delete-unit-btn" className="px-4 py-2 rounded-xl text-xs font-extrabold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer disabled:opacity-50">
                {crudBusy ? t('جارٍ الحذف...', 'Deleting...') : t('نعم، احذف الوحدة', 'Yes, Delete Unit')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit File Modal */}
      {editFileModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSaveFileEdit}
            className="bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-700 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#E5E3DE] dark:border-slate-700 pb-3">
              <div className="flex items-center gap-2 text-sm font-extrabold text-[#09331F] dark:text-emerald-200">
                <Pencil className="w-4 h-4 text-[#006547]" />
                <span>{t('تحديث بيانات الملف', 'Update File Details')}</span>
              </div>
              <button type="button" onClick={() => setEditFileModal(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold mb-1">{t('اسم الملف', 'Filename')}</label>
                <input
                  type="text"
                  required
                  value={editFileDraft.filename}
                  onChange={(e) => setEditFileDraft((p) => ({ ...p, filename: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-700"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">{t('تصنيف الملف', 'File Type')}</label>
                <select
                  value={editFileDraft.file_type}
                  onChange={(e) => setEditFileDraft((p) => ({ ...p, file_type: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl text-xs font-bold bg-[#F8F8F6] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-700"
                >
                  <option value="SOP">SOP</option>
                  <option value="AUDIT_REPORT">AUDIT_REPORT</option>
                  <option value="INCIDENT_LOG">INCIDENT_LOG</option>
                  <option value="PREVIOUS_RCSA">PREVIOUS_RCSA</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">{t('الوحدة التنظيمية', 'Business Unit')}</label>
                <select
                  value={editFileDraft.unit_id}
                  onChange={(e) => setEditFileDraft((p) => ({ ...p, unit_id: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl text-xs font-bold bg-[#F8F8F6] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-700"
                >
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {isRtl ? u.name_ar : (u.name_en || u.name_ar)} ({u.code})
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditFileModal(null)} className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 cursor-pointer">
                {t('إلغاء', 'Cancel')}
              </button>
              <button type="submit" disabled={crudBusy} className="px-5 py-2 rounded-xl text-xs font-extrabold bg-[#006547] hover:bg-[#09331F] text-white cursor-pointer disabled:opacity-50">
                {t('حفظ التحديث', 'Save Update')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete File Confirmation Modal */}
      {deleteFileConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-800 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center gap-2 text-rose-700 dark:text-rose-300 font-extrabold text-sm">
              <AlertTriangle className="w-5 h-5" />
              <span>{t('تأكيد حذف ملف الوحدة', 'Confirm File Deletion')}</span>
            </div>
            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              {t(
                `سيتم حذف الملف "${deleteFileConfirm.title_ar || deleteFileConfirm.original_filename}" نهائياً من قاعدة بيانات الوحدة وفصله عن أي جلسات مفتوحة.`,
                `Permanently delete "${deleteFileConfirm.title_ar || deleteFileConfirm.original_filename}" from this unit and unlink it from active sessions?`
              )}
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteFileConfirm(null)} className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 cursor-pointer">
                {t('إلغاء', 'Cancel')}
              </button>
              <button type="button" disabled={crudBusy} onClick={handleConfirmDeleteFile} data-testid="bu-confirm-delete-file-btn" className="px-4 py-2 rounded-xl text-xs font-extrabold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer disabled:opacity-50">
                {crudBusy ? t('جارٍ الحذف...', 'Deleting...') : t('نعم، احذف الملف', 'Yes, Delete File')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
