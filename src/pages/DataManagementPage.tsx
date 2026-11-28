import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Database,
  FileText,
  PlusCircle,
  Pencil,
  Trash2,
  Upload,
  Lock,
  Unlock,
  RefreshCw,
  Search,
  AlertTriangle,
  CheckCircle2,
  Building2,
  ShieldCheck,
  ClipboardList,
  History,
  FolderOpen,
  ExternalLink,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.js';
import { usePreferences } from '../context/PreferencesContext.js';
import type { AppNavigationState } from '../App.js';
import type { PageId } from '../components/Sidebar.js';

interface DataManagementPageProps {
  initialUnitId?: string;
  onNavigate?: (next: Partial<AppNavigationState> & { page: PageId }) => void;
}

type MainTab = 'entry' | 'files' | 'records';
type EntryKind = 'risk' | 'control' | 'action_plan' | 'incident' | 'unit';
type RecordSubTab = 'risks' | 'controls' | 'action_plans' | 'incidents' | 'assessments' | 'units';

interface ConfirmActionState {
  title: string;
  description: string;
  confirmLabel: string;
  endpoint: string;
  method: 'DELETE';
}

type EditModalState =
  | { kind: 'risk'; item: any }
  | { kind: 'control'; item: any }
  | { kind: 'action_plan'; item: any }
  | { kind: 'incident'; item: any }
  | { kind: 'assessment'; item: any }
  | { kind: 'unit'; item: any }
  | { kind: 'file'; item: any };

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      const comma = res.indexOf(',');
      resolve(comma >= 0 ? res.slice(comma + 1) : res);
    };
    reader.onerror = () => reject(new Error('تعذر قراءة الملف المحدد.'));
    reader.readAsDataURL(file);
  });
}

export const DataManagementPage: React.FC<DataManagementPageProps> = ({
  initialUnitId,
  onNavigate,
}) => {
  const { user, token } = useAuth();
  const { dir, isRtl, t } = usePreferences();

  const canWriteData = Boolean(
    user?.roles?.some((r) => ['RISK_ADMIN', 'MAKER', 'BU_MAKER'].includes(r.role))
  );

  const [activeTab, setActiveTab] = useState<MainTab>('entry');
  const [entryKind, setEntryKind] = useState<EntryKind>('risk');
  const [recordSubTab, setRecordSubTab] = useState<RecordSubTab>('risks');
  const [filterUnitId, setFilterUnitId] = useState<string>(initialUnitId || '');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [overview, setOverview] = useState<any>({
    units: [],
    documents: [],
    assessments: [],
    risks: [],
    controls: [],
    action_plans: [],
    historical_incidents: [],
    taxonomy_l1: [],
    esg_catalogue: [],
  });
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isMutating, setIsMutating] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [confirmState, setConfirmState] = useState<ConfirmActionState | null>(null);
  const [editModal, setEditModal] = useState<EditModalState | null>(null);

  // File upload form state
  const [uploadUnitId, setUploadUnitId] = useState<string>(initialUnitId || '');
  const [uploadDocType, setUploadDocType] = useState<string>('SOP');
  const [uploadTitleAr, setUploadTitleAr] = useState<string>('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadTextFallback, setUploadTextFallback] = useState<string>('');

  // Quick Entry: Risk (+ optional control)
  const [riskForm, setRiskForm] = useState({
    unit_id: initialUnitId || '',
    assessment_id: '',
    process_name: '',
    risk_description: '',
    taxonomy_l1_id: 'L1-08',
    financial_impact_amount: '200000',
    inherent_frequency_level: '2',
    nfi_service_level: '2',
    nfi_reputation_level: '2',
    nfi_regulatory_level: '2',
    nfi_legal_level: '',
    rational_text: '',
    include_control: true,
    control_description: '',
    control_type: 'PREVENTIVE',
    control_method: 'SEMI_AUTOMATED',
    control_frequency: 'يومياً / Daily',
    control_owner: 'مدير العمليات',
    rrf_value: '0.90',
    control_status: 'IMPLEMENTED',
  });

  // Quick Entry: Standalone Control
  const [ctrlForm, setCtrlForm] = useState({
    risk_id: '',
    control_description: '',
    control_type: 'PREVENTIVE',
    control_method: 'SEMI_AUTOMATED',
    control_frequency: 'شهرياً / Monthly',
    control_owner: 'إدارة العمليات',
    raw_efficiency_rating: 'فعال / Effective',
    rrf_value: '0.90',
    control_status: 'IMPLEMENTED',
  });

  // Quick Entry: Action Plan
  const [planForm, setPlanForm] = useState({
    risk_id: '',
    title: '',
    assigned_owner: '',
    target_completion_date: '2026-09-30',
    current_status: 'PENDING',
  });

  // Quick Entry: Historical Incident
  const [incidentForm, setIncidentForm] = useState({
    unit_id: initialUnitId || '',
    incident_code: '',
    event_summary_ar: '',
    incident_detail_ar: '',
    net_loss_amount: '50000',
    mapped_l1_id: 'L1-08',
  });

  // Quick Entry: New Business Unit
  const [unitForm, setUnitForm] = useState({
    name_ar: '',
    name_en: '',
    code: '',
    description: '',
  });

  // Edit modal working fields
  const [editDraft, setEditDraft] = useState<Record<string, any>>({});

  const loadOverview = useCallback(async () => {
    if (!token || !canWriteData) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const qs = filterUnitId ? `?unit_id=${encodeURIComponent(filterUnitId)}` : '';
      const res = await fetch(`/api/data-manager/overview${qs}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t('تعذر تحميل بيانات القاعدة.', 'Failed to load database records.'));
      setOverview(data);

      const firstUnit = filterUnitId || data.units?.[0]?.id || '';
      setUploadUnitId((prev) => prev || firstUnit);
      setRiskForm((prev) => ({ ...prev, unit_id: prev.unit_id || firstUnit }));
      setIncidentForm((prev) => ({ ...prev, unit_id: prev.unit_id || firstUnit }));
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setIsLoading(false);
    }
  }, [token, canWriteData, filterUnitId, t]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const editableRisks = useMemo(
    () => (overview.risks || []).filter((r: any) => !r.is_locked),
    [overview.risks]
  );

  const editableAssessmentsForRiskUnit = useMemo(
    () =>
      (overview.assessments || []).filter(
        (a: any) => !a.is_locked && (!riskForm.unit_id || a.unit_id === riskForm.unit_id)
      ),
    [overview.assessments, riskForm.unit_id]
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredDocuments = useMemo(() => {
    return (overview.documents || []).filter((d: any) => {
      if (!normalizedQuery) return true;
      return `${d.display_name} ${d.filename} ${d.file_type} ${d.unit_name_ar} ${d.unit_name_en}`
        .toLowerCase()
        .includes(normalizedQuery);
    });
  }, [overview.documents, normalizedQuery]);

  const filteredRisks = useMemo(() => {
    return (overview.risks || []).filter((r: any) => {
      if (!normalizedQuery) return true;
      return `${r.risk_code} ${r.process_name} ${r.risk_description} ${r.unit_name_ar} ${r.assessment_title}`
        .toLowerCase()
        .includes(normalizedQuery);
    });
  }, [overview.risks, normalizedQuery]);

  const filteredControls = useMemo(() => {
    return (overview.controls || []).filter((c: any) => {
      if (!normalizedQuery) return true;
      return `${c.control_code} ${c.control_description} ${c.control_owner} ${c.risk_code} ${c.unit_name_ar}`
        .toLowerCase()
        .includes(normalizedQuery);
    });
  }, [overview.controls, normalizedQuery]);

  const filteredPlans = useMemo(() => {
    return (overview.action_plans || []).filter((ap: any) => {
      if (!normalizedQuery) return true;
      return `${ap.title} ${ap.assigned_owner} ${ap.risk_code} ${ap.unit_name_ar}`
        .toLowerCase()
        .includes(normalizedQuery);
    });
  }, [overview.action_plans, normalizedQuery]);

  const filteredIncidents = useMemo(() => {
    return (overview.historical_incidents || []).filter((inc: any) => {
      if (!normalizedQuery) return true;
      return `${inc.incident_code} ${inc.event_summary_ar} ${inc.unit_name_ar}`
        .toLowerCase()
        .includes(normalizedQuery);
    });
  }, [overview.historical_incidents, normalizedQuery]);

  const openEditModal = (state: EditModalState) => {
    setEditModal(state);
    if (state.kind === 'risk') {
      setEditDraft({
        process_name: state.item.process_name || '',
        risk_description: state.item.risk_description || '',
        taxonomy_l1_id: state.item.taxonomy_l1_id || 'L1-08',
        financial_impact_amount: String(state.item.financial_impact_amount ?? 151000),
        inherent_frequency_level: String(state.item.inherent_frequency_level ?? 2),
        nfi_service_level: state.item.nfi_service_level ? String(state.item.nfi_service_level) : '',
        nfi_reputation_level: state.item.nfi_reputation_level ? String(state.item.nfi_reputation_level) : '',
        nfi_regulatory_level: state.item.nfi_regulatory_level ? String(state.item.nfi_regulatory_level) : '',
        nfi_legal_level: state.item.nfi_legal_level ? String(state.item.nfi_legal_level) : '',
        rational_text: state.item.rational_text || '',
      });
    } else if (state.kind === 'control') {
      setEditDraft({
        control_description: state.item.control_description || '',
        control_type: state.item.control_type || 'PREVENTIVE',
        control_method: state.item.control_method || 'SEMI_AUTOMATED',
        control_frequency: state.item.control_frequency || '',
        control_owner: state.item.control_owner || '',
        raw_efficiency_rating: state.item.raw_efficiency_rating || '',
        rrf_value: String(state.item.rrf_value ?? 0.9),
        control_status: state.item.control_status || 'IMPLEMENTED',
      });
    } else if (state.kind === 'action_plan') {
      setEditDraft({
        title: state.item.title || '',
        assigned_owner: state.item.assigned_owner || '',
        target_completion_date: state.item.target_completion_date || '',
        current_status: state.item.current_status || 'PENDING',
      });
    } else if (state.kind === 'incident') {
      setEditDraft({
        event_summary_ar: state.item.event_summary_ar || '',
        incident_detail_ar: state.item.incident_detail_ar || '',
        net_loss_amount: String(state.item.net_loss_amount ?? 0),
        mapped_l1_id: state.item.mapped_l1_id || 'L1-08',
      });
    } else if (state.kind === 'assessment') {
      setEditDraft({
        title: state.item.title || '',
        cycle_year: String(state.item.cycle_year ?? 2026),
      });
    } else if (state.kind === 'unit') {
      setEditDraft({
        name_ar: state.item.name_ar || '',
        name_en: state.item.name_en || '',
        code: state.item.code || '',
        description: state.item.description || '',
      });
    } else if (state.kind === 'file') {
      setEditDraft({
        filename: state.item.display_name || '',
        file_type: state.item.file_type || 'SOP',
        unit_id: state.item.unit_id || '',
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmState || !token) return;
    setIsMutating(true);
    setFeedback(null);
    try {
      const res = await fetch(confirmState.endpoint, {
        method: confirmState.method,
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t('تعذر تنفيذ الحذف.', 'Delete failed.'));
      setConfirmState(null);
      setFeedback({
        type: 'success',
        text: data.message || t('تم حذف السجل وتحديث قاعدة البيانات بنجاح.', 'Record deleted and database updated.'),
      });
      await loadOverview();
    } catch (err: any) {
      setConfirmState(null);
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setIsMutating(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editModal || !token) return;
    setIsMutating(true);
    setFeedback(null);

    try {
      let url = '';
      let bodyPayload: any = editDraft;
      if (editModal.kind === 'risk') {
        url = `/api/data-manager/risks/${encodeURIComponent(editModal.item.id)}`;
        bodyPayload = {
          ...editDraft,
          financial_impact_amount: Number(editDraft.financial_impact_amount),
          inherent_frequency_level: Number(editDraft.inherent_frequency_level),
          nfi_service_level: editDraft.nfi_service_level ? Number(editDraft.nfi_service_level) : null,
          nfi_reputation_level: editDraft.nfi_reputation_level ? Number(editDraft.nfi_reputation_level) : null,
          nfi_regulatory_level: editDraft.nfi_regulatory_level ? Number(editDraft.nfi_regulatory_level) : null,
          nfi_legal_level: editDraft.nfi_legal_level ? Number(editDraft.nfi_legal_level) : null,
        };
      } else if (editModal.kind === 'control') {
        url = `/api/data-manager/controls/${encodeURIComponent(editModal.item.id)}`;
        bodyPayload = {
          ...editDraft,
          rrf_value: Number(editDraft.rrf_value),
        };
      } else if (editModal.kind === 'action_plan') {
        url = `/api/data-manager/action-plans/${encodeURIComponent(editModal.item.id)}`;
      } else if (editModal.kind === 'incident') {
        url = `/api/data-manager/incidents/${encodeURIComponent(editModal.item.id)}`;
        bodyPayload = {
          ...editDraft,
          net_loss_amount: Number(editDraft.net_loss_amount),
        };
      } else if (editModal.kind === 'assessment') {
        url = `/api/data-manager/assessments/${encodeURIComponent(editModal.item.id)}`;
        bodyPayload = {
          title: editDraft.title,
          cycle_year: Number(editDraft.cycle_year),
        };
      } else if (editModal.kind === 'unit') {
        url = `/api/data-manager/units/${encodeURIComponent(editModal.item.id)}`;
      } else if (editModal.kind === 'file') {
        url = `/api/data-manager/files/${encodeURIComponent(editModal.item.id)}`;
        bodyPayload = {
          filename: editDraft.filename,
          file_type: editDraft.file_type,
          unit_id: editDraft.unit_id,
        };
      }

      const res = await fetch(url, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(bodyPayload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t('تعذر حفظ التعديلات.', 'Failed to save changes.'));

      setEditModal(null);
      setFeedback({
        type: 'success',
        text: t('تم حفظ التعديلات على قاعدة البيانات وتوثيقها في سجل التدقيق.', 'Changes saved and logged in Audit Trail.'),
      });
      await loadOverview();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setIsMutating(false);
    }
  };

  const handleUploadFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !uploadUnitId) return;
    if (!selectedFile && !uploadTextFallback.trim()) {
      setFeedback({
        type: 'error',
        text: t('اختر ملفاً للرفع أو أدخل نص المستند مباشرة.', 'Select a file to upload or enter document text.'),
      });
      return;
    }

    setIsMutating(true);
    setFeedback(null);
    try {
      let payload: Record<string, any> = {
        unit_id: uploadUnitId,
        doc_type: uploadDocType,
        title_ar: uploadTitleAr.trim() || selectedFile?.name || 'مستند تشغيلي مرفوع',
      };

      if (selectedFile) {
        const isPlainText =
          selectedFile.type.startsWith('text/') ||
          /\.(txt|md|csv)$/i.test(selectedFile.name);
        if (isPlainText) {
          const textVal = await selectedFile.text();
          payload.text_content = textVal;
          payload.file_size_bytes = new TextEncoder().encode(textVal).length;
        } else {
          payload.base64_content = await fileToBase64(selectedFile);
          payload.file_size_bytes = selectedFile.size;
        }
        payload.file_name = selectedFile.name;
        payload.mime_type = selectedFile.type || 'application/octet-stream';
      } else {
        const textVal = uploadTextFallback.trim();
        payload.file_name = `${(uploadTitleAr.trim() || 'manual-doc').replace(/\s+/g, '_')}.txt`;
        payload.mime_type = 'text/plain';
        payload.text_content = textVal;
        payload.file_size_bytes = new TextEncoder().encode(textVal).length;
      }

      const res = await fetch('/api/data-manager/files/upload', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t('تعذر رفع الملف.', 'File upload failed.'));

      setSelectedFile(null);
      setUploadTitleAr('');
      setUploadTextFallback('');
      setFeedback({
        type: 'success',
        text: data.message || t('تم رفع الملف وفهرسته في قاعدة البيانات بنجاح.', 'File uploaded and indexed successfully.'),
      });
      await loadOverview();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setIsMutating(false);
    }
  };

  const handleCreateRiskSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setIsMutating(true);
    setFeedback(null);
    try {
      const payload: any = {
        unit_id: riskForm.unit_id,
        assessment_id: riskForm.assessment_id || undefined,
        process_name: riskForm.process_name,
        risk_description: riskForm.risk_description,
        taxonomy_l1_id: riskForm.taxonomy_l1_id,
        financial_impact_amount: Number(riskForm.financial_impact_amount),
        inherent_frequency_level: Number(riskForm.inherent_frequency_level),
        nfi_service_level: riskForm.nfi_service_level ? Number(riskForm.nfi_service_level) : null,
        nfi_reputation_level: riskForm.nfi_reputation_level ? Number(riskForm.nfi_reputation_level) : null,
        nfi_regulatory_level: riskForm.nfi_regulatory_level ? Number(riskForm.nfi_regulatory_level) : null,
        nfi_legal_level: riskForm.nfi_legal_level ? Number(riskForm.nfi_legal_level) : null,
        rational_text: riskForm.rational_text,
      };
      if (riskForm.include_control && riskForm.control_description.trim()) {
        payload.initial_control = {
          control_description: riskForm.control_description,
          control_type: riskForm.control_type,
          control_method: riskForm.control_method,
          control_frequency: riskForm.control_frequency,
          control_owner: riskForm.control_owner,
          rrf_value: Number(riskForm.rrf_value),
          control_status: riskForm.control_status,
        };
      }

      const res = await fetch('/api/data-manager/risks', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t('تعذر حفظ المخاطرة.', 'Failed to create risk.'));

      setRiskForm((prev) => ({
        ...prev,
        process_name: '',
        risk_description: '',
        rational_text: '',
        control_description: '',
      }));
      setFeedback({
        type: 'success',
        text: t(
          `تم إدخال المخاطرة (${data.risk?.risk_code || ''}) وحفظها في قاعدة البيانات.`,
          `Risk (${data.risk?.risk_code || ''}) saved to database.`
        ),
      });
      await loadOverview();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setIsMutating(false);
    }
  };

  const handleCreateControlSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setIsMutating(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/data-manager/controls', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...ctrlForm,
          rrf_value: Number(ctrlForm.rrf_value),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t('تعذر إضافة الضابط الرقابي.', 'Failed to add control.'));
      setCtrlForm((prev) => ({ ...prev, control_description: '' }));
      setFeedback({
        type: 'success',
        text: t('تم حفظ الضابط الرقابي وإعادة احتساب الخطر المتبقي للمخاطرة المرتبطة.', 'Control added and residual risk recalculated.'),
      });
      await loadOverview();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setIsMutating(false);
    }
  };

  const handleCreateActionPlanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setIsMutating(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/data-manager/action-plans', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(planForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t('تعذر إضافة خطة المعالجة.', 'Failed to add action plan.'));
      setPlanForm((prev) => ({ ...prev, title: '', assigned_owner: '' }));
      setFeedback({ type: 'success', text: t('تمت إضافة خطة المعالجة وحفظها بنجاح.', 'Action plan created.') });
      await loadOverview();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setIsMutating(false);
    }
  };

  const handleCreateIncidentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setIsMutating(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/data-manager/incidents', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...incidentForm,
          net_loss_amount: Number(incidentForm.net_loss_amount),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t('تعذر تسجيل الحادثة.', 'Failed to record incident.'));
      setIncidentForm((prev) => ({ ...prev, incident_code: '', event_summary_ar: '', incident_detail_ar: '' }));
      setFeedback({ type: 'success', text: t('تم تسجيل الحادثة التاريخية في القاعدة بنجاح.', 'Historical incident recorded.') });
      await loadOverview();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setIsMutating(false);
    }
  };

  const handleCreateUnitSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setIsMutating(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/business-units', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(unitForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t('تعذر إنشاء الوحدة التنظيمية.', 'Failed to create unit.'));
      setUnitForm({ name_ar: '', name_en: '', code: '', description: '' });
      setFeedback({ type: 'success', text: t('تم إنشاء الوحدة التنظيمية وتفعيل صلاحياتها بنجاح.', 'Business unit created.') });
      await loadOverview();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setIsMutating(false);
    }
  };

  if (!canWriteData) {
    return (
      <div dir={dir} className="max-w-3xl mx-auto mt-10 bg-white dark:bg-[#13201B] border border-[#DCDAD5] dark:border-emerald-900/60 rounded-2xl p-6 shadow-sm space-y-3">
        <div className="flex items-center gap-3 text-[#09331F] dark:text-emerald-200">
          <Lock className="w-6 h-6 text-[#F79C1E]" />
          <h2 className="text-lg font-extrabold">
            {t('صلاحية إدارة البيانات والملفات مقصورة على مُعد التقييم ومدير المخاطر', 'Data Entry & Database Console Restricted')}
          </h2>
        </div>
        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          {t(
            'حفاظاً على مبدأ الفصل بين الصلاحيات (Maker / Checker / Auditor)، لا يمكن لحسابات المراجعة المستقلة أو التفتيش الداخلي تعديل السجلات أو حذف الملفات المرفوعة.',
            'To enforce Maker–Checker–Auditor segregation of duties, Checker and Internal Auditor accounts cannot modify database records or delete uploaded files.'
          )}
        </p>
      </div>
    );
  }

  return (
    <div dir={dir} className={`space-y-5 font-['Cairo'] ${isRtl ? 'text-right' : 'text-left'}`}>
      {/* Page Header */}
      <div className="bg-[#09331F] dark:bg-[#071F14] text-white rounded-2xl border border-[#006547] p-5 shadow-md">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <div className="text-[11px] font-bold tracking-wide text-[#F79C1E] uppercase flex items-center gap-2">
              <Database className="w-4 h-4" />
              <span>{t('وحدة التحكم في البيانات والملفات', 'Direct Data Entry & Database Management')}</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold mt-1">
              {t('إدخال البيانات المباشر وإدارة الملفات وتعديل قاعدة البيانات', 'Data Entry, Uploaded Files & Database Editor')}
            </h2>
            <p className="text-xs sm:text-sm text-emerald-100/90 mt-1 max-w-3xl">
              {t(
                'أضف مخاطر وضوابط وخطط معالجة وحوادث تاريخية مباشرة، أو احذف الملفات المرفوعة غير المرغوب فيها، أو عدّل السجلات غير المقفلة مع حفظ تلقائي في سجل التدقيق.',
                'Enter new risks, controls, action plans, incidents, and units directly, delete outdated uploaded files, and edit unlocked records with full Audit Trail logging.'
              )}
            </p>
          </div>

          {/* Numeric Summary Counters */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 shrink-0">
            <div className="bg-[#062315]/80 border border-emerald-700/60 rounded-xl px-3 py-2 text-center">
              <div className="text-lg font-extrabold font-mono tabular-nums text-[#F79C1E]">
                {(overview.documents || []).length}
              </div>
              <div className="text-[11px] text-emerald-100">{t('ملف مرفوع', 'Files')}</div>
            </div>
            <div className="bg-[#062315]/80 border border-emerald-700/60 rounded-xl px-3 py-2 text-center">
              <div className="text-lg font-extrabold font-mono tabular-nums text-white">
                {(overview.risks || []).length}
              </div>
              <div className="text-[11px] text-emerald-100">{t('مخاطرة', 'Risks')}</div>
            </div>
            <div className="bg-[#062315]/80 border border-emerald-700/60 rounded-xl px-3 py-2 text-center">
              <div className="text-lg font-extrabold font-mono tabular-nums text-emerald-300">
                {(overview.controls || []).length}
              </div>
              <div className="text-[11px] text-emerald-100">{t('ضابط رقابي', 'Controls')}</div>
            </div>
            <div className="bg-[#062315]/80 border border-emerald-700/60 rounded-xl px-3 py-2 text-center">
              <div className="text-lg font-extrabold font-mono tabular-nums text-amber-300">
                {(overview.historical_incidents || []).length}
              </div>
              <div className="text-[11px] text-emerald-100">{t('حادثة مسجلة', 'Incidents')}</div>
            </div>
          </div>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          role="status"
          className={`rounded-xl px-4 py-3 border flex items-center justify-between gap-3 text-sm font-semibold ${
            feedback.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-100'
              : 'bg-rose-50 dark:bg-rose-950/50 border-rose-300 dark:border-rose-700 text-rose-900 dark:text-rose-100'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label={t('إغلاق التنبيه', 'Dismiss notice')}
            className="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Navigation Tabs + Unit Filter + Search */}
      <div className="bg-white dark:bg-[#13201B] border border-[#DCDAD5] dark:border-emerald-900/60 rounded-2xl p-3.5 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label={t('أقسام إدارة البيانات', 'Data Management Tabs')}>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'entry'}
            data-testid="dm-tab-entry"
            onClick={() => setActiveTab('entry')}
            className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors cursor-pointer ${
              activeTab === 'entry'
                ? 'bg-[#09331F] text-white border border-[#F79C1E]'
                : 'bg-[#F8F8F6] dark:bg-[#0E1A15] text-slate-700 dark:text-slate-200 border border-[#DCDAD5] dark:border-emerald-900/50 hover:border-[#006547]'
            }`}
          >
            <PlusCircle className="w-4 h-4 text-[#F79C1E]" />
            <span>{t('إدخال البيانات السريع', 'Quick Data Entry')}</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'files'}
            data-testid="dm-tab-files"
            onClick={() => setActiveTab('files')}
            className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors cursor-pointer ${
              activeTab === 'files'
                ? 'bg-[#09331F] text-white border border-[#F79C1E]'
                : 'bg-[#F8F8F6] dark:bg-[#0E1A15] text-slate-700 dark:text-slate-200 border border-[#DCDAD5] dark:border-emerald-900/50 hover:border-[#006547]'
            }`}
          >
            <FolderOpen className="w-4 h-4 text-[#F79C1E]" />
            <span>{t('الملفات المرفوعة وحذفها', 'Files & Delete Manager')}</span>
            <span className="font-mono text-[11px] bg-white/15 px-1.5 py-0.5 rounded">
              {(overview.documents || []).length}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'records'}
            data-testid="dm-tab-records"
            onClick={() => setActiveTab('records')}
            className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors cursor-pointer ${
              activeTab === 'records'
                ? 'bg-[#09331F] text-white border border-[#F79C1E]'
                : 'bg-[#F8F8F6] dark:bg-[#0E1A15] text-slate-700 dark:text-slate-200 border border-[#DCDAD5] dark:border-emerald-900/50 hover:border-[#006547]'
            }`}
          >
            <Pencil className="w-4 h-4 text-[#F79C1E]" />
            <span>{t('تعديل وحذف سجلات القاعدة', 'Edit Database Records')}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <label htmlFor="dm-unit-filter" className="sr-only">
              {t('تصفية حسب الوحدة', 'Filter by Unit')}
            </label>
            <select
              id="dm-unit-filter"
              value={filterUnitId}
              onChange={(e) => setFilterUnitId(e.target.value)}
              className="px-3 py-2 rounded-xl text-xs font-bold bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60 text-slate-800 dark:text-slate-100"
            >
              <option value="">{t('كافة الوحدات المصرح بها', 'All Authorized Units')}</option>
              {(overview.units || []).map((u: any) => (
                <option key={u.id} value={u.id}>
                  {isRtl ? u.name_ar : `${u.name_en} (${u.code})`}
                </option>
              ))}
            </select>
          </div>

          <div className="relative">
            <Search className={`w-3.5 h-3.5 text-slate-400 absolute top-2.5 ${isRtl ? 'right-3' : 'left-3'}`} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('بحث في الملفات والسجلات...', 'Search files & records...')}
              className={`py-2 ${isRtl ? 'pr-8 pl-3' : 'pl-8 pr-3'} rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60 text-slate-800 dark:text-slate-100 w-52`}
            />
          </div>

          <button
            type="button"
            onClick={loadOverview}
            disabled={isLoading}
            aria-label={t('تحديث البيانات', 'Refresh Data')}
            className="px-3 py-2 rounded-xl text-xs font-bold bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60 hover:border-[#006547] text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>{t('تحديث', 'Refresh')}</span>
          </button>
        </div>
      </div>

      {/* ======================================================== */}
      {/* TAB 1: QUICK DATA ENTRY */}
      {/* ======================================================== */}
      {activeTab === 'entry' && (
        <div className="bg-white dark:bg-[#13201B] border border-[#DCDAD5] dark:border-emerald-900/60 rounded-2xl p-5 shadow-sm space-y-5">
          {/* Sub-selector for what entity to create */}
          <div className="flex flex-wrap items-center gap-2 border-b border-[#DCDAD5] dark:border-emerald-900/50 pb-4">
            {[
              { id: 'risk' as EntryKind, labelAr: 'إضافة مخاطرة (+ ضابط)', labelEn: 'New Risk (+ Control)', icon: AlertTriangle },
              { id: 'control' as EntryKind, labelAr: 'إضافة ضابط لمخاطرة', labelEn: 'New Control', icon: ShieldCheck },
              { id: 'action_plan' as EntryKind, labelAr: 'إضافة خطة معالجة', labelEn: 'New Action Plan', icon: ClipboardList },
              { id: 'incident' as EntryKind, labelAr: 'تسجيل حادثة تاريخية', labelEn: 'New Incident', icon: History },
              { id: 'unit' as EntryKind, labelAr: 'إضافة وحدة تنظيمية', labelEn: 'New Business Unit', icon: Building2 },
            ].map((item) => {
              const Icon = item.icon;
              const active = entryKind === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`dm-entry-kind-${item.id}`}
                  onClick={() => setEntryKind(item.id)}
                  className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#006547] text-white'
                      : 'bg-[#F8F8F6] dark:bg-[#0E1A15] text-slate-700 dark:text-slate-200 border border-[#DCDAD5] dark:border-emerald-900/50 hover:border-[#006547]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t(item.labelAr, item.labelEn)}</span>
                </button>
              );
            })}
          </div>

          {/* Entry Form: RISK */}
          {entryKind === 'risk' && (
            <form onSubmit={handleCreateRiskSubmit} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="entry-risk-unit" className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    {t('الوحدة التنظيمية *', 'Business Unit *')}
                  </label>
                  <select
                    id="entry-risk-unit"
                    required
                    value={riskForm.unit_id}
                    onChange={(e) => setRiskForm((p) => ({ ...p, unit_id: e.target.value, assessment_id: '' }))}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                  >
                    {(overview.units || []).map((u: any) => (
                      <option key={u.id} value={u.id}>
                        {isRtl ? u.name_ar : `${u.name_en} (${u.code})`}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="entry-risk-asm" className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    {t('المسودة المستهدفة (تلقائي إن تُركت فارغة)', 'Target Draft (auto if empty)')}
                  </label>
                  <select
                    id="entry-risk-asm"
                    value={riskForm.assessment_id}
                    onChange={(e) => setRiskForm((p) => ({ ...p, assessment_id: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                  >
                    <option value="">{t('أحدث مسودة مفتوحة أو إنشاء مسودة جديدة تلقائياً', 'Latest open draft or auto-create')}</option>
                    {editableAssessmentsForRiskUnit.map((a: any) => (
                      <option key={a.id} value={a.id}>
                        {a.title} (v{a.version_number})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="entry-risk-l1" className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    {t('تصنيف بازل الرئيسي (L1)', 'Basel Category (L1)')}
                  </label>
                  <select
                    id="entry-risk-l1"
                    value={riskForm.taxonomy_l1_id}
                    onChange={(e) => setRiskForm((p) => ({ ...p, taxonomy_l1_id: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                  >
                    {(overview.taxonomy_l1 || []).map((tx: any) => (
                      <option key={tx.taxonomy_id} value={tx.taxonomy_id}>
                        {tx.taxonomy_id} — {isRtl ? tx.name_ar : tx.name_en}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="entry-risk-process" className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    {t('اسم العملية / الإجراء *', 'Process Name *')}
                  </label>
                  <input
                    id="entry-risk-process"
                    type="text"
                    required
                    value={riskForm.process_name}
                    onChange={(e) => setRiskForm((p) => ({ ...p, process_name: e.target.value }))}
                    placeholder={t('مثال: تسوية التحويلات الدولية SWIFT', 'e.g. International Wire Reconciliation')}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="entry-risk-impact" className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                      {t('الأثر المالي للحادثة (جم)', 'Single Loss Impact (EGP)')}
                    </label>
                    <input
                      id="entry-risk-impact"
                      type="number"
                      min={0}
                      step={1000}
                      value={riskForm.financial_impact_amount}
                      onChange={(e) => setRiskForm((p) => ({ ...p, financial_impact_amount: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl text-xs font-mono tabular-nums bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                    />
                  </div>
                  <div>
                    <label htmlFor="entry-risk-freq" className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                      {t('معدل التكرار (1–5)', 'Frequency Level (1–5)')}
                    </label>
                    <select
                      id="entry-risk-freq"
                      value={riskForm.inherent_frequency_level}
                      onChange={(e) => setRiskForm((p) => ({ ...p, inherent_frequency_level: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                    >
                      <option value="1">1 — {t('نادر (0.5/سنة)', 'Rare (0.5/yr)')}</option>
                      <option value="2">2 — {t('سنوي (1/سنة)', 'Annual (1/yr)')}</option>
                      <option value="3">3 — {t('ربع سنوي (4/سنة)', 'Quarterly (4/yr)')}</option>
                      <option value="4">4 — {t('شهري (12/سنة)', 'Monthly (12/yr)')}</option>
                      <option value="5">5 — {t('أسبوعي/يومي (24/سنة)', 'Frequent (24/yr)')}</option>
                    </select>
                  </div>
                </div>
              </div>

              <div>
                <label htmlFor="entry-risk-desc" className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                  {t('وصف المخاطرة التشغيلية *', 'Operational Risk Description *')}
                </label>
                <textarea
                  id="entry-risk-desc"
                  required
                  rows={2}
                  value={riskForm.risk_description}
                  onChange={(e) => setRiskForm((p) => ({ ...p, risk_description: e.target.value }))}
                  placeholder={t('اشرح السبب والحدث والأثر المحتمل...', 'Describe cause, event, and potential impact...')}
                  className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                />
              </div>

              {/* NFI 4 dimensions */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#F8F8F6] dark:bg-[#0E1A15] p-3 rounded-xl border border-[#DCDAD5] dark:border-emerald-900/50">
                {[
                  { key: 'nfi_service_level', labelAr: 'توقف الخدمة (NFI)', labelEn: 'Service NFI' },
                  { key: 'nfi_reputation_level', labelAr: 'السمعة والعملاء (NFI)', labelEn: 'Reputation NFI' },
                  { key: 'nfi_regulatory_level', labelAr: 'الرقابي (NFI)', labelEn: 'Regulatory NFI' },
                  { key: 'nfi_legal_level', labelAr: 'القانوني (NFI)', labelEn: 'Legal NFI' },
                ].map((dim) => (
                  <div key={dim.key}>
                    <label htmlFor={`entry-${dim.key}`} className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      {t(dim.labelAr, dim.labelEn)}
                    </label>
                    <select
                      id={`entry-${dim.key}`}
                      value={(riskForm as any)[dim.key]}
                      onChange={(e) => setRiskForm((p) => ({ ...p, [dim.key]: e.target.value }))}
                      className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-white dark:bg-[#13201B] border border-[#DCDAD5] dark:border-emerald-900/60"
                    >
                      <option value="">- ({t('لا ينطبق', 'N/A')})</option>
                      <option value="1">1 (L)</option>
                      <option value="2">2 (M)</option>
                      <option value="3">3 (H)</option>
                      <option value="4">4 (VH)</option>
                      <option value="5">5 (C)</option>
                    </select>
                  </div>
                ))}
              </div>

              {/* Optional initial control */}
              <div className="border border-[#DCDAD5] dark:border-emerald-900/60 rounded-xl p-4 space-y-3">
                <label className="flex items-center gap-2 text-xs font-extrabold text-[#09331F] dark:text-emerald-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={riskForm.include_control}
                    onChange={(e) => setRiskForm((p) => ({ ...p, include_control: e.target.checked }))}
                    className="rounded border-slate-400"
                  />
                  <span>{t('إرفاق ضابط رقابي أساسي مع المخاطرة', 'Attach an initial control with this risk')}</span>
                </label>

                {riskForm.include_control && (
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-1">
                    <div className="md:col-span-2">
                      <label htmlFor="entry-init-ctrl-desc" className="block text-[11px] font-bold mb-1">
                        {t('وصف الضابط الرقابي', 'Control Description')}
                      </label>
                      <input
                        id="entry-init-ctrl-desc"
                        type="text"
                        value={riskForm.control_description}
                        onChange={(e) => setRiskForm((p) => ({ ...p, control_description: e.target.value }))}
                        placeholder={t('مثال: مطابقة آلية يومية مع اعتماد ثنائي', 'e.g. Automated daily reconciliation with dual sign-off')}
                        className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                      />
                    </div>
                    <div>
                      <label htmlFor="entry-init-ctrl-method" className="block text-[11px] font-bold mb-1">
                        {t('آلية الضابط', 'Method')}
                      </label>
                      <select
                        id="entry-init-ctrl-method"
                        value={riskForm.control_method}
                        onChange={(e) => setRiskForm((p) => ({ ...p, control_method: e.target.value }))}
                        className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                      >
                        <option value="AUTOMATED">{t('آلي (Automated)', 'Automated')}</option>
                        <option value="SEMI_AUTOMATED">{t('نصف آلي (Semi-Auto)', 'Semi-Automated')}</option>
                        <option value="MANUAL">{t('يدوي (Manual)', 'Manual')}</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="entry-init-ctrl-rrf" className="block text-[11px] font-bold mb-1">
                        {t('معامل الخفض RRF (0–0.95)', 'RRF (0–0.95)')}
                      </label>
                      <input
                        id="entry-init-ctrl-rrf"
                        type="number"
                        min={0}
                        max={0.99}
                        step={0.05}
                        value={riskForm.rrf_value}
                        onChange={(e) => setRiskForm((p) => ({ ...p, rrf_value: e.target.value }))}
                        className="w-full px-3 py-2 rounded-xl text-xs font-mono bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-3">
                <button
                  type="submit"
                  disabled={isMutating}
                  data-testid="dm-submit-risk-btn"
                  className="px-5 py-2.5 rounded-xl bg-[#006547] hover:bg-[#09331F] text-white text-xs sm:text-sm font-extrabold flex items-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <PlusCircle className="w-4 h-4 text-[#F79C1E]" />
                  <span>{t('حفظ المخاطرة في قاعدة البيانات', 'Save Risk to Database')}</span>
                </button>
              </div>
            </form>
          )}

          {/* Entry Form: STANDALONE CONTROL */}
          {entryKind === 'control' && (
            <form onSubmit={handleCreateControlSubmit} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="entry-ctrl-risk" className="block text-xs font-bold mb-1">
                    {t('ربط بمخاطرة (من المسودات المفتوحة) *', 'Link to Editable Risk *')}
                  </label>
                  <select
                    id="entry-ctrl-risk"
                    required
                    value={ctrlForm.risk_id}
                    onChange={(e) => setCtrlForm((p) => ({ ...p, risk_id: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                  >
                    <option value="">{t('-- اختر المخاطرة --', '-- Select Risk --')}</option>
                    {editableRisks.map((r: any) => (
                      <option key={r.id} value={r.id}>
                        {r.risk_code} · {r.process_name} ({isRtl ? r.unit_name_ar : r.unit_name_en})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="entry-ctrl-owner" className="block text-xs font-bold mb-1">
                    {t('مالك الضابط الرقابي', 'Control Owner')}
                  </label>
                  <input
                    id="entry-ctrl-owner"
                    type="text"
                    value={ctrlForm.control_owner}
                    onChange={(e) => setCtrlForm((p) => ({ ...p, control_owner: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="entry-ctrl-desc" className="block text-xs font-bold mb-1">
                  {t('وصف الضابط الرقابي *', 'Control Description *')}
                </label>
                <textarea
                  id="entry-ctrl-desc"
                  required
                  rows={2}
                  value={ctrlForm.control_description}
                  onChange={(e) => setCtrlForm((p) => ({ ...p, control_description: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                />
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="entry-ctrl-type" className="block text-xs font-bold mb-1">{t('النوع', 'Type')}</label>
                  <select
                    id="entry-ctrl-type"
                    value={ctrlForm.control_type}
                    onChange={(e) => setCtrlForm((p) => ({ ...p, control_type: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                  >
                    <option value="PREVENTIVE">{t('وقائي (Preventive)', 'Preventive')}</option>
                    <option value="DETECTIVE">{t('كاشف (Detective)', 'Detective')}</option>
                    <option value="CORRECTIVE">{t('تصحيحي (Corrective)', 'Corrective')}</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="entry-ctrl-method" className="block text-xs font-bold mb-1">{t('الآلية', 'Method')}</label>
                  <select
                    id="entry-ctrl-method"
                    value={ctrlForm.control_method}
                    onChange={(e) => setCtrlForm((p) => ({ ...p, control_method: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                  >
                    <option value="AUTOMATED">{t('آلي', 'Automated')}</option>
                    <option value="SEMI_AUTOMATED">{t('نصف آلي', 'Semi-Automated')}</option>
                    <option value="MANUAL">{t('يدوي', 'Manual')}</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="entry-ctrl-status" className="block text-xs font-bold mb-1">{t('حالة التنفيذ', 'Status')}</label>
                  <select
                    id="entry-ctrl-status"
                    value={ctrlForm.control_status}
                    onChange={(e) => setCtrlForm((p) => ({ ...p, control_status: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                  >
                    <option value="IMPLEMENTED">{t('منفذ فعلياً', 'Implemented')}</option>
                    <option value="PROPOSED">{t('مقترح (0% خفض)', 'Proposed (0% RRF)')}</option>
                    <option value="VERIFIED">{t('موثق ومختبر', 'Verified')}</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="entry-ctrl-rrf" className="block text-xs font-bold mb-1">{t('معامل الخفض RRF', 'RRF (0–0.99)')}</label>
                  <input
                    id="entry-ctrl-rrf"
                    type="number"
                    min={0}
                    max={0.99}
                    step={0.05}
                    value={ctrlForm.rrf_value}
                    onChange={(e) => setCtrlForm((p) => ({ ...p, rrf_value: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl text-xs font-mono bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={isMutating || !ctrlForm.risk_id}
                  className="px-5 py-2.5 rounded-xl bg-[#006547] hover:bg-[#09331F] text-white text-xs sm:text-sm font-extrabold flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <PlusCircle className="w-4 h-4 text-[#F79C1E]" />
                  <span>{t('إضافة الضابط وتحديث الخطر المتبقي', 'Add Control & Recalculate Residual')}</span>
                </button>
              </div>
            </form>
          )}

          {/* Entry Form: ACTION PLAN */}
          {entryKind === 'action_plan' && (
            <form onSubmit={handleCreateActionPlanSubmit} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="entry-ap-risk" className="block text-xs font-bold mb-1">
                    {t('المخاطرة المرتبطة (من المسودات المفتوحة) *', 'Target Editable Risk *')}
                  </label>
                  <select
                    id="entry-ap-risk"
                    required
                    value={planForm.risk_id}
                    onChange={(e) => setPlanForm((p) => ({ ...p, risk_id: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                  >
                    <option value="">{t('-- اختر المخاطرة --', '-- Select Risk --')}</option>
                    {editableRisks.map((r: any) => (
                      <option key={r.id} value={r.id}>
                        {r.risk_code} · {r.process_name} ({isRtl ? r.unit_name_ar : r.unit_name_en})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="entry-ap-title" className="block text-xs font-bold mb-1">
                    {t('عنوان الإجراء التصحيحي / خطة المعالجة *', 'Corrective Action Title *')}
                  </label>
                  <input
                    id="entry-ap-title"
                    type="text"
                    required
                    value={planForm.title}
                    onChange={(e) => setPlanForm((p) => ({ ...p, title: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="entry-ap-owner" className="block text-xs font-bold mb-1">{t('المسؤول عن التنفيذ *', 'Assigned Owner *')}</label>
                  <input
                    id="entry-ap-owner"
                    type="text"
                    required
                    value={planForm.assigned_owner}
                    onChange={(e) => setPlanForm((p) => ({ ...p, assigned_owner: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                  />
                </div>
                <div>
                  <label htmlFor="entry-ap-date" className="block text-xs font-bold mb-1">{t('تاريخ الإنجاز المستهدف *', 'Target Date *')}</label>
                  <input
                    id="entry-ap-date"
                    type="date"
                    required
                    value={planForm.target_completion_date}
                    onChange={(e) => setPlanForm((p) => ({ ...p, target_completion_date: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl text-xs font-mono bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                  />
                </div>
                <div>
                  <label htmlFor="entry-ap-status" className="block text-xs font-bold mb-1">{t('الحالة', 'Status')}</label>
                  <select
                    id="entry-ap-status"
                    value={planForm.current_status}
                    onChange={(e) => setPlanForm((p) => ({ ...p, current_status: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                  >
                    <option value="PENDING">{t('قيد الانتظار (PENDING)', 'PENDING')}</option>
                    <option value="IN_PROGRESS">{t('قيد التنفيذ (IN_PROGRESS)', 'IN_PROGRESS')}</option>
                    <option value="COMPLETED">{t('مكتمل (COMPLETED)', 'COMPLETED')}</option>
                    <option value="DELAYED">{t('متأخر (DELAYED)', 'DELAYED')}</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={isMutating || !planForm.risk_id}
                  className="px-5 py-2.5 rounded-xl bg-[#006547] hover:bg-[#09331F] text-white text-xs sm:text-sm font-extrabold flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <PlusCircle className="w-4 h-4 text-[#F79C1E]" />
                  <span>{t('حفظ خطة المعالجة', 'Save Action Plan')}</span>
                </button>
              </div>
            </form>
          )}

          {/* Entry Form: HISTORICAL INCIDENT */}
          {entryKind === 'incident' && (
            <form onSubmit={handleCreateIncidentSubmit} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="entry-inc-unit" className="block text-xs font-bold mb-1">{t('الوحدة التنظيمية *', 'Business Unit *')}</label>
                  <select
                    id="entry-inc-unit"
                    required
                    value={incidentForm.unit_id}
                    onChange={(e) => setIncidentForm((p) => ({ ...p, unit_id: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                  >
                    {(overview.units || []).map((u: any) => (
                      <option key={u.id} value={u.id}>
                        {isRtl ? u.name_ar : `${u.name_en} (${u.code})`}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="entry-inc-code" className="block text-xs font-bold mb-1">{t('رمز الحادثة (اختياري)', 'Incident Code (optional)')}</label>
                  <input
                    id="entry-inc-code"
                    type="text"
                    value={incidentForm.incident_code}
                    onChange={(e) => setIncidentForm((p) => ({ ...p, incident_code: e.target.value }))}
                    placeholder="INC-2026-001"
                    className="w-full px-3 py-2 rounded-xl text-xs font-mono bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                  />
                </div>
                <div>
                  <label htmlFor="entry-inc-loss" className="block text-xs font-bold mb-1">{t('صافي الخسارة الفعلية (جم) *', 'Net Loss Amount (EGP) *')}</label>
                  <input
                    id="entry-inc-loss"
                    type="number"
                    min={0}
                    required
                    value={incidentForm.net_loss_amount}
                    onChange={(e) => setIncidentForm((p) => ({ ...p, net_loss_amount: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl text-xs font-mono tabular-nums bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="entry-inc-summary" className="block text-xs font-bold mb-1">{t('ملخص الحادثة *', 'Event Summary *')}</label>
                  <input
                    id="entry-inc-summary"
                    type="text"
                    required
                    value={incidentForm.event_summary_ar}
                    onChange={(e) => setIncidentForm((p) => ({ ...p, event_summary_ar: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                  />
                </div>
                <div>
                  <label htmlFor="entry-inc-l1" className="block text-xs font-bold mb-1">{t('تصنيف بازل L1', 'Basel L1')}</label>
                  <select
                    id="entry-inc-l1"
                    value={incidentForm.mapped_l1_id}
                    onChange={(e) => setIncidentForm((p) => ({ ...p, mapped_l1_id: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                  >
                    {(overview.taxonomy_l1 || []).map((tx: any) => (
                      <option key={tx.taxonomy_id} value={tx.taxonomy_id}>
                        {tx.taxonomy_id} — {isRtl ? tx.name_ar : tx.name_en}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="entry-inc-detail" className="block text-xs font-bold mb-1">{t('تفاصيل الحادثة والإجراء المتخذ', 'Incident Details')}</label>
                <textarea
                  id="entry-inc-detail"
                  rows={2}
                  value={incidentForm.incident_detail_ar}
                  onChange={(e) => setIncidentForm((p) => ({ ...p, incident_detail_ar: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={isMutating}
                  className="px-5 py-2.5 rounded-xl bg-[#006547] hover:bg-[#09331F] text-white text-xs sm:text-sm font-extrabold flex items-center gap-2 cursor-pointer"
                >
                  <PlusCircle className="w-4 h-4 text-[#F79C1E]" />
                  <span>{t('تسجيل الحادثة التاريخية', 'Save Historical Incident')}</span>
                </button>
              </div>
            </form>
          )}

          {/* Entry Form: BUSINESS UNIT */}
          {entryKind === 'unit' && (
            <form onSubmit={handleCreateUnitSubmit} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="entry-unit-name-ar" className="block text-xs font-bold mb-1">{t('اسم الوحدة بالعربية *', 'Unit Name (Arabic) *')}</label>
                  <input
                    id="entry-unit-name-ar"
                    type="text"
                    required
                    value={unitForm.name_ar}
                    onChange={(e) => setUnitForm((p) => ({ ...p, name_ar: e.target.value }))}
                    placeholder={t('مثال: إدارة الخزانة والعمليات الدولية', 'e.g. Treasury Operations')}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                  />
                </div>
                <div>
                  <label htmlFor="entry-unit-name-en" className="block text-xs font-bold mb-1">{t('اسم الوحدة بالإنجليزية', 'Unit Name (English)')}</label>
                  <input
                    id="entry-unit-name-en"
                    type="text"
                    value={unitForm.name_en}
                    onChange={(e) => setUnitForm((p) => ({ ...p, name_en: e.target.value }))}
                    placeholder="Treasury Operations"
                    className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                  />
                </div>
                <div>
                  <label htmlFor="entry-unit-code" className="block text-xs font-bold mb-1">{t('رمز الوحدة (اختياري)', 'Unit Code (optional)')}</label>
                  <input
                    id="entry-unit-code"
                    type="text"
                    value={unitForm.code}
                    onChange={(e) => setUnitForm((p) => ({ ...p, code: e.target.value }))}
                    placeholder="TREASURY"
                    className="w-full px-3 py-2 rounded-xl text-xs font-mono uppercase bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="entry-unit-desc" className="block text-xs font-bold mb-1">{t('وصف الوحدة ونطاق العمل', 'Description')}</label>
                <input
                  id="entry-unit-desc"
                  type="text"
                  value={unitForm.description}
                  onChange={(e) => setUnitForm((p) => ({ ...p, description: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={isMutating}
                  className="px-5 py-2.5 rounded-xl bg-[#006547] hover:bg-[#09331F] text-white text-xs sm:text-sm font-extrabold flex items-center gap-2 cursor-pointer"
                >
                  <PlusCircle className="w-4 h-4 text-[#F79C1E]" />
                  <span>{t('إضافة وتفعيل الوحدة التنظيمية', 'Create Business Unit')}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* ======================================================== */}
      {/* TAB 2: UPLOADED FILES & DELETE MANAGER */}
      {/* ======================================================== */}
      {activeTab === 'files' && (
        <div className="space-y-4">
          {/* Upload New File Card */}
          <form
            onSubmit={handleUploadFile}
            className="bg-white dark:bg-[#13201B] border border-[#DCDAD5] dark:border-emerald-900/60 rounded-2xl p-5 shadow-sm space-y-4"
          >
            <div className="flex items-center gap-2 text-sm font-extrabold text-[#09331F] dark:text-emerald-200">
              <Upload className="w-4 h-4 text-[#F79C1E]" />
              <span>{t('رفع ملف أو صورة جديدة لقاعدة المعرفة', 'Upload New Document or Table Image')}</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <div>
                <label htmlFor="dm-upload-unit" className="block text-xs font-bold mb-1">{t('الوحدة *', 'Business Unit *')}</label>
                <select
                  id="dm-upload-unit"
                  required
                  value={uploadUnitId}
                  onChange={(e) => setUploadUnitId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                >
                  {(overview.units || []).map((u: any) => (
                    <option key={u.id} value={u.id}>
                      {isRtl ? u.name_ar : u.name_en}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="dm-upload-type" className="block text-xs font-bold mb-1">{t('تصنيف الملف', 'Document Type')}</label>
                <select
                  id="dm-upload-type"
                  value={uploadDocType}
                  onChange={(e) => setUploadDocType(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                >
                  <option value="SOP">{t('دليل إجراءات / سياسة (SOP)', 'Policy / SOP')}</option>
                  <option value="AUDIT_REPORT">{t('تقرير تدقيق ومراجعة', 'Audit Report')}</option>
                  <option value="INCIDENT_LOG">{t('سجل حوادث وخسائر', 'Incident Log')}</option>
                  <option value="PREVIOUS_RCSA">{t('تقييم RCSA سابق', 'Previous RCSA')}</option>
                </select>
              </div>

              <div>
                <label htmlFor="dm-upload-title" className="block text-xs font-bold mb-1">{t('عنوان وصفي (اختياري)', 'Title (optional)')}</label>
                <input
                  id="dm-upload-title"
                  type="text"
                  value={uploadTitleAr}
                  onChange={(e) => setUploadTitleAr(e.target.value)}
                  placeholder={t('سياسة التحويلات 2026', 'Wire Policy 2026')}
                  className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                />
              </div>

              <div>
                <label htmlFor="dm-upload-file" className="block text-xs font-bold mb-1">{t('اختر ملفاً أو صورة', 'Select File or Image')}</label>
                <input
                  id="dm-upload-file"
                  type="file"
                  accept=".pdf,.docx,.doc,.xlsx,.xls,.pptx,.txt,.md,.csv,.png,.jpg,.jpeg,.webp"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                  className="w-full text-xs text-slate-600 dark:text-slate-300 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-[#006547] file:text-white cursor-pointer"
                />
              </div>
            </div>

            {!selectedFile && (
              <div>
                <label htmlFor="dm-upload-text" className="block text-xs font-bold mb-1">
                  {t('أو لصق نص إجرائي مباشرة لإنشاء ملف نصي', 'Or paste policy text directly')}
                </label>
                <textarea
                  id="dm-upload-text"
                  rows={2}
                  value={uploadTextFallback}
                  onChange={(e) => setUploadTextFallback(e.target.value)}
                  placeholder={t('أدخل نص السياسة أو الملاحظات المراد فهرستها...', 'Paste SOP text or notes to index...')}
                  className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                />
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={isMutating}
                data-testid="dm-upload-submit-btn"
                className="px-4 py-2 rounded-xl bg-[#006547] hover:bg-[#09331F] text-white text-xs font-extrabold flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5 text-[#F79C1E]" />
                <span>{t('رفع وحفظ الملف', 'Upload & Save File')}</span>
              </button>
            </div>
          </form>

          {/* Existing Files Table with Delete */}
          <div className="bg-white dark:bg-[#13201B] border border-[#DCDAD5] dark:border-emerald-900/60 rounded-2xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#09331F] text-white">
                  <tr>
                    <th className="px-3 py-3 font-bold text-start">{t('اسم الملف / المسار', 'Filename')}</th>
                    <th className="px-3 py-3 font-bold text-start">{t('الوحدة', 'Unit')}</th>
                    <th className="px-3 py-3 font-bold text-start">{t('النوع', 'Type')}</th>
                    <th className="px-3 py-3 font-bold text-center">{t('المقاطع', 'Chunks')}</th>
                    <th className="px-3 py-3 font-bold text-start">{t('رافع الملف والتاريخ', 'Uploaded By')}</th>
                    <th className="px-3 py-3 font-bold text-center">{t('إجراء', 'Action')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCDAD5] dark:divide-emerald-900/40">
                  {filteredDocuments.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                        {t('لا توجد ملفات مطابقة للبحث الحالي.', 'No uploaded files match your filter.')}
                      </td>
                    </tr>
                  ) : (
                    filteredDocuments.map((doc: any) => (
                      <tr key={doc.id} className="hover:bg-[#F8F8F6] dark:hover:bg-[#0E1A15]/70">
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-2">
                            <FileText className="w-4 h-4 text-[#006547] dark:text-emerald-400 shrink-0" />
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 dark:text-white break-all">{doc.display_name}</div>
                              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">{doc.id}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3 font-semibold text-slate-700 dark:text-slate-200">
                          {isRtl ? doc.unit_name_ar : doc.unit_name_en}
                        </td>
                        <td className="px-3 py-3">
                          <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-100 dark:bg-emerald-950 text-slate-700 dark:text-emerald-200">
                            {doc.file_type}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-center font-mono tabular-nums font-bold">
                          {doc.chunks_count ?? 0}
                        </td>
                        <td className="px-3 py-3 text-slate-600 dark:text-slate-300">
                          <div>{doc.uploader_name || doc.uploaded_by}</div>
                          <div className="text-[11px] font-mono text-slate-400">{doc.uploaded_at}</div>
                        </td>
                        <td className="px-3 py-3 text-center">
                          <div className="inline-flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              aria-label={`${t('تعديل الملف', 'Edit file')} ${doc.display_name}`}
                              data-testid={`dm-edit-file-${doc.id}`}
                              onClick={() => openEditModal({ kind: 'file', item: doc })}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-[#006547] text-[#09331F] hover:text-white dark:bg-emerald-950/60 dark:text-emerald-200 dark:hover:bg-emerald-700 border border-emerald-200 dark:border-emerald-800 text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              <span>{t('تعديل', 'Edit')}</span>
                            </button>
                            <button
                              type="button"
                              aria-label={`${t('حذف الملف', 'Delete file')} ${doc.display_name}`}
                              data-testid={`dm-delete-file-${doc.id}`}
                              onClick={() =>
                                setConfirmState({
                                  title: t('تأكيد حذف الملف المرفوع', 'Confirm File Deletion'),
                                  description: t(
                                    `سيتم حذف الملف "${doc.display_name}" نهائياً مع (${doc.chunks_count || 0}) مقطعاً وفصله عن أي جلسات مفتوحة${
                                      doc.referenced_incidents_count > 0 || doc.referenced_findings_count > 0
                                        ? ` بالإضافة إلى (${doc.referenced_incidents_count + doc.referenced_findings_count}) سجلات مرجعية مرتبطة به.`
                                        : '.'
                                    }`,
                                    `This will permanently delete "${doc.display_name}" along with ${doc.chunks_count || 0} indexed chunks and unlink it from active sessions.`
                                  ),
                                  confirmLabel: t('نعم، احذف الملف', 'Yes, Delete File'),
                                  endpoint: `/api/data-manager/files/${encodeURIComponent(doc.id)}`,
                                  method: 'DELETE',
                                })
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white dark:bg-rose-950/60 dark:text-rose-200 dark:hover:bg-rose-700 border border-rose-200 dark:border-rose-800 text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>{t('حذف الملف', 'Delete')}</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* TAB 3: DATABASE RECORDS EDITOR */}
      {/* ======================================================== */}
      {activeTab === 'records' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'risks' as RecordSubTab, ar: 'المخاطر', en: 'Risks', count: (overview.risks || []).length },
              { id: 'controls' as RecordSubTab, ar: 'الضوابط الرقابية', en: 'Controls', count: (overview.controls || []).length },
              { id: 'action_plans' as RecordSubTab, ar: 'خطط المعالجة', en: 'Action Plans', count: (overview.action_plans || []).length },
              { id: 'incidents' as RecordSubTab, ar: 'الحوادث التاريخية', en: 'Incidents', count: (overview.historical_incidents || []).length },
              { id: 'assessments' as RecordSubTab, ar: 'التقييمات والمسودات', en: 'Assessments', count: (overview.assessments || []).length },
              { id: 'units' as RecordSubTab, ar: 'الوحدات التنظيمية', en: 'Business Units', count: (overview.units || []).length },
            ].map((sub) => (
              <button
                key={sub.id}
                type="button"
                data-testid={`dm-subtab-${sub.id}`}
                onClick={() => setRecordSubTab(sub.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                  recordSubTab === sub.id
                    ? 'bg-[#006547] text-white'
                    : 'bg-white dark:bg-[#13201B] border border-[#DCDAD5] dark:border-emerald-900/60 text-slate-700 dark:text-slate-200'
                }`}
              >
                <span>{t(sub.ar, sub.en)}</span>
                <span className="font-mono text-[10px] opacity-80">({sub.count})</span>
              </button>
            ))}
          </div>

          <div className="bg-white dark:bg-[#13201B] border border-[#DCDAD5] dark:border-emerald-900/60 rounded-2xl overflow-hidden shadow-sm">
            {/* RISKS TABLE */}
            {recordSubTab === 'risks' && (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-[#09331F] text-white">
                    <tr>
                      <th className="px-3 py-3 text-start">{t('الرمز والعملية', 'Risk')}</th>
                      <th className="px-3 py-3 text-start">{t('الوحدة والمسودة', 'Unit & Assessment')}</th>
                      <th className="px-3 py-3 text-center">{t('الكامن / المتبقي', 'Inherent / Residual')}</th>
                      <th className="px-3 py-3 text-center">{t('الحالة', 'Lock')}</th>
                      <th className="px-3 py-3 text-center">{t('تعديل / حذف', 'Actions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCDAD5] dark:divide-emerald-900/40">
                    {filteredRisks.map((r: any) => (
                      <tr key={r.id} className="hover:bg-[#F8F8F6] dark:hover:bg-[#0E1A15]/70">
                        <td className="px-3 py-3 max-w-md">
                          <div className="font-bold text-slate-900 dark:text-white">
                            <span className="font-mono text-[#006547] dark:text-emerald-400">{r.risk_code}</span> · {r.process_name}
                          </div>
                          <div className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2 mt-0.5">
                            {r.risk_description}
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-semibold">{isRtl ? r.unit_name_ar : r.unit_name_en}</div>
                          <div className="text-[11px] text-slate-500">{r.assessment_title}</div>
                        </td>
                        <td className="px-3 py-3 text-center font-mono tabular-nums">
                          <span className="font-bold">{r.inherent_risk_rating || '-'}</span> /{' '}
                          <span className="font-bold text-[#006547] dark:text-emerald-400">{r.residual_risk_rating || '-'}</span>
                          <div className="text-[10px] text-slate-500">
                            {Number(r.residual_loss_amount || 0).toLocaleString('en-US')} EGP
                          </div>
                        </td>
                        <td className="px-3 py-3 text-center">
                          {r.is_locked ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                              <Lock className="w-3 h-3" /> {t('مقفل', 'Locked')}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                              <Unlock className="w-3 h-3" /> {t('مسودة', 'Editable')}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-center">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={r.is_locked}
                              aria-label={`${t('تعديل المخاطرة', 'Edit risk')} ${r.risk_code}`}
                              onClick={() => openEditModal({ kind: 'risk', item: r })}
                              className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-[#006547] text-slate-800 hover:text-white dark:bg-emerald-950 dark:text-emerald-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer text-[11px] font-bold inline-flex items-center gap-1"
                            >
                              <Pencil className="w-3 h-3" /> {t('تعديل', 'Edit')}
                            </button>
                            <button
                              type="button"
                              disabled={r.is_locked}
                              aria-label={`${t('حذف المخاطرة', 'Delete risk')} ${r.risk_code}`}
                              onClick={() =>
                                setConfirmState({
                                  title: t('تأكيد حذف المخاطرة', 'Confirm Risk Deletion'),
                                  description: t(
                                    `سيتم حذف المخاطرة "${r.process_name}" (${r.risk_code}) وخططها وروابط ضوابطها من المسودة.`,
                                    `Delete risk "${r.process_name}" (${r.risk_code}) from this draft.`
                                  ),
                                  confirmLabel: t('حذف المخاطرة', 'Delete Risk'),
                                  endpoint: `/api/data-manager/risks/${encodeURIComponent(r.id)}`,
                                  method: 'DELETE',
                                })
                              }
                              className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white dark:bg-rose-950/60 dark:text-rose-200 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer text-[11px] font-bold inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3 h-3" /> {t('حذف', 'Delete')}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* CONTROLS TABLE */}
            {recordSubTab === 'controls' && (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-[#09331F] text-white">
                    <tr>
                      <th className="px-3 py-3 text-start">{t('الضابط الرقابي', 'Control')}</th>
                      <th className="px-3 py-3 text-start">{t('المخاطرة والوحدة', 'Risk & Unit')}</th>
                      <th className="px-3 py-3 text-center">{t('النوع والآلية / RRF', 'Type & RRF')}</th>
                      <th className="px-3 py-3 text-center">{t('الحالة', 'Lock')}</th>
                      <th className="px-3 py-3 text-center">{t('تعديل / حذف', 'Actions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCDAD5] dark:divide-emerald-900/40">
                    {filteredControls.map((c: any) => (
                      <tr key={c.risk_control_id} className="hover:bg-[#F8F8F6] dark:hover:bg-[#0E1A15]/70">
                        <td className="px-3 py-3 max-w-md">
                          <div className="font-bold text-slate-900 dark:text-white font-mono">{c.control_code}</div>
                          <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">{c.control_description}</div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-semibold">{c.risk_code} · {c.risk_process_name}</div>
                          <div className="text-[11px] text-slate-500">{isRtl ? c.unit_name_ar : c.unit_name_en}</div>
                        </td>
                        <td className="px-3 py-3 text-center font-mono">
                          <div>{c.control_type} · {c.control_method}</div>
                          <div className="font-bold text-[#006547] dark:text-emerald-400">
                            RRF {(Number(c.rrf_value || 0) * 100).toFixed(0)}% ({c.control_status})
                          </div>
                        </td>
                        <td className="px-3 py-3 text-center">
                          {c.is_locked ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                              <Lock className="w-3 h-3" /> {t('مقفل', 'Locked')}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                              <Unlock className="w-3 h-3" /> {t('مسودة', 'Editable')}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-center">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={c.is_locked}
                              aria-label={`${t('تعديل الضابط', 'Edit control')} ${c.control_code}`}
                              onClick={() => openEditModal({ kind: 'control', item: c })}
                              className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-[#006547] text-slate-800 hover:text-white dark:bg-emerald-950 dark:text-emerald-100 disabled:opacity-40 cursor-pointer text-[11px] font-bold inline-flex items-center gap-1"
                            >
                              <Pencil className="w-3 h-3" /> {t('تعديل', 'Edit')}
                            </button>
                            <button
                              type="button"
                              disabled={c.is_locked}
                              aria-label={`${t('حذف الضابط', 'Delete control')} ${c.control_code}`}
                              onClick={() =>
                                setConfirmState({
                                  title: t('تأكيد حذف الضابط الرقابي', 'Confirm Control Deletion'),
                                  description: t(
                                    `سيتم حذف الضابط (${c.control_code}) وإعادة احتساب الخطر المتبقي للمخاطرة المرتبطة.`,
                                    `Delete control (${c.control_code}) and recalculate linked residual risk.`
                                  ),
                                  confirmLabel: t('حذف الضابط', 'Delete Control'),
                                  endpoint: `/api/data-manager/controls/${encodeURIComponent(c.id)}`,
                                  method: 'DELETE',
                                })
                              }
                              className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white dark:bg-rose-950/60 dark:text-rose-200 disabled:opacity-40 cursor-pointer text-[11px] font-bold inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3 h-3" /> {t('حذف', 'Delete')}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* ACTION PLANS TABLE */}
            {recordSubTab === 'action_plans' && (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-[#09331F] text-white">
                    <tr>
                      <th className="px-3 py-3 text-start">{t('خطة المعالجة', 'Action Plan')}</th>
                      <th className="px-3 py-3 text-start">{t('المخاطرة والوحدة', 'Risk & Unit')}</th>
                      <th className="px-3 py-3 text-center">{t('المسؤول والموعد', 'Owner & Due')}</th>
                      <th className="px-3 py-3 text-center">{t('تعديل / حذف', 'Actions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCDAD5] dark:divide-emerald-900/40">
                    {filteredPlans.map((ap: any) => (
                      <tr key={ap.id}>
                        <td className="px-3 py-3 font-bold text-slate-900 dark:text-white">{ap.title}</td>
                        <td className="px-3 py-3">
                          <div>{ap.risk_code} · {ap.risk_process_name}</div>
                          <div className="text-[11px] text-slate-500">{isRtl ? ap.unit_name_ar : ap.unit_name_en}</div>
                        </td>
                        <td className="px-3 py-3 text-center">
                          <div>{ap.assigned_owner}</div>
                          <div className="font-mono text-[11px] text-slate-500">{ap.target_completion_date} · {ap.current_status}</div>
                        </td>
                        <td className="px-3 py-3 text-center">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={ap.is_locked}
                              onClick={() => openEditModal({ kind: 'action_plan', item: ap })}
                              className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-[#006547] text-slate-800 hover:text-white dark:bg-emerald-950 dark:text-emerald-100 disabled:opacity-40 cursor-pointer text-[11px] font-bold inline-flex items-center gap-1"
                            >
                              <Pencil className="w-3 h-3" /> {t('تعديل', 'Edit')}
                            </button>
                            <button
                              type="button"
                              disabled={ap.is_locked}
                              onClick={() =>
                                setConfirmState({
                                  title: t('حذف خطة المعالجة', 'Delete Action Plan'),
                                  description: ap.title,
                                  confirmLabel: t('حذف', 'Delete'),
                                  endpoint: `/api/data-manager/action-plans/${encodeURIComponent(ap.id)}`,
                                  method: 'DELETE',
                                })
                              }
                              className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white dark:bg-rose-950/60 dark:text-rose-200 disabled:opacity-40 cursor-pointer text-[11px] font-bold inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3 h-3" /> {t('حذف', 'Delete')}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* INCIDENTS TABLE */}
            {recordSubTab === 'incidents' && (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-[#09331F] text-white">
                    <tr>
                      <th className="px-3 py-3 text-start">{t('الحادثة', 'Incident')}</th>
                      <th className="px-3 py-3 text-start">{t('الوحدة', 'Unit')}</th>
                      <th className="px-3 py-3 text-center">{t('صافي الخسارة', 'Net Loss (EGP)')}</th>
                      <th className="px-3 py-3 text-center">{t('تعديل / حذف', 'Actions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCDAD5] dark:divide-emerald-900/40">
                    {filteredIncidents.map((inc: any) => (
                      <tr key={inc.id}>
                        <td className="px-3 py-3 max-w-md">
                          <div className="font-bold font-mono text-[#006547] dark:text-emerald-400">{inc.incident_code}</div>
                          <div className="font-semibold text-slate-900 dark:text-white">{inc.event_summary_ar}</div>
                        </td>
                        <td className="px-3 py-3">{isRtl ? inc.unit_name_ar : inc.unit_name_en}</td>
                        <td className="px-3 py-3 text-center font-mono tabular-nums font-bold">
                          {Number(inc.net_loss_amount || 0).toLocaleString('en-US')}
                        </td>
                        <td className="px-3 py-3 text-center">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal({ kind: 'incident', item: inc })}
                              className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-[#006547] text-slate-800 hover:text-white dark:bg-emerald-950 dark:text-emerald-100 cursor-pointer text-[11px] font-bold inline-flex items-center gap-1"
                            >
                              <Pencil className="w-3 h-3" /> {t('تعديل', 'Edit')}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmState({
                                  title: t('حذف الحادثة التاريخية', 'Delete Historical Incident'),
                                  description: `${inc.incident_code} — ${inc.event_summary_ar}`,
                                  confirmLabel: t('حذف', 'Delete'),
                                  endpoint: `/api/data-manager/incidents/${encodeURIComponent(inc.id)}`,
                                  method: 'DELETE',
                                })
                              }
                              className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white dark:bg-rose-950/60 dark:text-rose-200 cursor-pointer text-[11px] font-bold inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3 h-3" /> {t('حذف', 'Delete')}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* ASSESSMENTS TABLE */}
            {recordSubTab === 'assessments' && (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-[#09331F] text-white">
                    <tr>
                      <th className="px-3 py-3 text-start">{t('عنوان التقييم', 'Assessment Title')}</th>
                      <th className="px-3 py-3 text-start">{t('الوحدة', 'Unit')}</th>
                      <th className="px-3 py-3 text-center">{t('السنة / الحالة', 'Year & Status')}</th>
                      <th className="px-3 py-3 text-center">{t('إجراء', 'Actions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCDAD5] dark:divide-emerald-900/40">
                    {(overview.assessments || []).map((a: any) => (
                      <tr key={a.id}>
                        <td className="px-3 py-3">
                          <div className="font-bold text-slate-900 dark:text-white">{a.title}</div>
                          <div className="text-[11px] font-mono text-slate-500">v{a.version_number} · {a.risks_count} {t('مخاطر', 'risks')}</div>
                        </td>
                        <td className="px-3 py-3">{isRtl ? a.unit_name_ar : a.unit_name_en}</td>
                        <td className="px-3 py-3 text-center font-mono">
                          <div>{a.cycle_year}</div>
                          <div className="text-[11px] font-bold">{a.status}</div>
                        </td>
                        <td className="px-3 py-3 text-center">
                          <div className="inline-flex items-center gap-1.5">
                            {onNavigate && (
                              <button
                                type="button"
                                onClick={() => onNavigate({ page: 'rcsa-table', unitId: a.unit_id, assessmentId: a.id })}
                                className="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-[#006547] text-[#006547] hover:text-white dark:bg-emerald-950 dark:text-emerald-200 cursor-pointer text-[11px] font-bold inline-flex items-center gap-1"
                              >
                                <ExternalLink className="w-3 h-3" /> {t('فتح المصفوفة', 'Open')}
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={a.is_locked}
                              onClick={() => openEditModal({ kind: 'assessment', item: a })}
                              className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-[#006547] text-slate-800 hover:text-white dark:bg-emerald-950 dark:text-emerald-100 disabled:opacity-40 cursor-pointer text-[11px] font-bold inline-flex items-center gap-1"
                            >
                              <Pencil className="w-3 h-3" /> {t('تعديل', 'Edit')}
                            </button>
                            <button
                              type="button"
                              disabled={a.is_locked}
                              onClick={() =>
                                setConfirmState({
                                  title: t('حذف مسودة التقييم', 'Delete Draft Assessment'),
                                  description: t(
                                    `سيتم حذف المسودة "${a.title}" وكل مخاطرها غير المعتمدة.`,
                                    `Delete draft "${a.title}" and its unapproved risks.`
                                  ),
                                  confirmLabel: t('حذف المسودة', 'Delete Draft'),
                                  endpoint: `/api/data-manager/assessments/${encodeURIComponent(a.id)}`,
                                  method: 'DELETE',
                                })
                              }
                              className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white dark:bg-rose-950/60 dark:text-rose-200 disabled:opacity-40 cursor-pointer text-[11px] font-bold inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3 h-3" /> {t('حذف', 'Delete')}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* UNITS TABLE */}
            {recordSubTab === 'units' && (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-[#09331F] text-white">
                    <tr>
                      <th className="px-3 py-3 text-start">{t('الوحدة والرمز', 'Unit & Code')}</th>
                      <th className="px-3 py-3 text-start">{t('الوصف', 'Description')}</th>
                      <th className="px-3 py-3 text-center">{t('الإحصائيات', 'Counts')}</th>
                      <th className="px-3 py-3 text-center">{t('تعديل / حذف', 'Actions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCDAD5] dark:divide-emerald-900/40">
                    {(overview.units || []).map((u: any) => (
                      <tr key={u.id}>
                        <td className="px-3 py-3">
                          <div className="font-bold text-slate-900 dark:text-white">{u.name_ar}</div>
                          <div className="text-[11px] text-slate-500">{u.name_en} · <span className="font-mono">{u.code}</span></div>
                        </td>
                        <td className="px-3 py-3 max-w-md text-slate-600 dark:text-slate-300">{u.description}</td>
                        <td className="px-3 py-3 text-center font-mono text-[11px]">
                          {u.assessments_count} {t('تقييم', 'asm')} · {u.documents_count} {t('ملف', 'docs')}
                        </td>
                        <td className="px-3 py-3 text-center">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal({ kind: 'unit', item: u })}
                              className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-[#006547] text-slate-800 hover:text-white dark:bg-emerald-950 dark:text-emerald-100 cursor-pointer text-[11px] font-bold inline-flex items-center gap-1"
                            >
                              <Pencil className="w-3 h-3" /> {t('تعديل', 'Edit')}
                            </button>
                            <button
                              type="button"
                              disabled={Number(u.approved_count || 0) > 0}
                              onClick={() =>
                                setConfirmState({
                                  title: t('حذف الوحدة التنظيمية', 'Delete Business Unit'),
                                  description: t(
                                    `سيتم حذف الوحدة "${u.name_ar}" ومسوداتها وملفاتها (مسموح فقط للوحدات التي لا تحتوي تقييمات معتمدة).`,
                                    `Delete unit "${u.name_en}" and its drafts/files.`
                                  ),
                                  confirmLabel: t('حذف الوحدة', 'Delete Unit'),
                                  endpoint: `/api/data-manager/units/${encodeURIComponent(u.id)}`,
                                  method: 'DELETE',
                                })
                              }
                              className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white dark:bg-rose-950/60 dark:text-rose-200 disabled:opacity-40 cursor-pointer text-[11px] font-bold inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3 h-3" /> {t('حذف', 'Delete')}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* INLINE CONFIRMATION DIALOG */}
      {confirmState && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="dm-confirm-title"
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-[#13201B] border border-[#DCDAD5] dark:border-emerald-800 rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4">
            <div className="flex items-center gap-2.5 text-rose-700 dark:text-rose-300">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h3 id="dm-confirm-title" className="text-base font-extrabold">{confirmState.title}</h3>
            </div>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {confirmState.description}
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmState(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 dark:bg-emerald-950 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                {t('إلغاء', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={isMutating}
                data-testid="dm-confirm-delete-btn"
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl text-xs font-extrabold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer disabled:opacity-50"
              >
                {confirmState.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* INLINE EDIT RECORD DIALOG */}
      {editModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="dm-edit-title"
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSaveEdit}
            className="bg-white dark:bg-[#13201B] border border-[#DCDAD5] dark:border-emerald-800 rounded-2xl max-w-xl w-full p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-[#DCDAD5] dark:border-emerald-900/50 pb-3">
              <h3 id="dm-edit-title" className="text-base font-extrabold text-[#09331F] dark:text-emerald-200">
                {t('تعديل سجل قاعدة البيانات', 'Edit Database Record')}
              </h3>
              <button
                type="button"
                onClick={() => setEditModal(null)}
                aria-label={t('إغلاق', 'Close')}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-emerald-950 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {editModal.kind === 'risk' && (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold mb-1">{t('اسم العملية', 'Process Name')}</label>
                  <input
                    type="text"
                    required
                    value={editDraft.process_name || ''}
                    onChange={(e) => setEditDraft((p) => ({ ...p, process_name: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">{t('وصف المخاطرة', 'Risk Description')}</label>
                  <textarea
                    rows={3}
                    required
                    value={editDraft.risk_description || ''}
                    onChange={(e) => setEditDraft((p) => ({ ...p, risk_description: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold mb-1">{t('الأثر المالي (جم)', 'Impact (EGP)')}</label>
                    <input
                      type="number"
                      min={0}
                      value={editDraft.financial_impact_amount || '0'}
                      onChange={(e) => setEditDraft((p) => ({ ...p, financial_impact_amount: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl text-xs font-mono bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">{t('التكرار (1–5)', 'Frequency (1–5)')}</label>
                    <input
                      type="number"
                      min={1}
                      max={5}
                      value={editDraft.inherent_frequency_level || '2'}
                      onChange={(e) => setEditDraft((p) => ({ ...p, inherent_frequency_level: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl text-xs font-mono bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                    />
                  </div>
                </div>
              </div>
            )}

            {editModal.kind === 'control' && (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold mb-1">{t('وصف الضابط الرقابي', 'Control Description')}</label>
                  <textarea
                    rows={2}
                    required
                    value={editDraft.control_description || ''}
                    onChange={(e) => setEditDraft((p) => ({ ...p, control_description: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold mb-1">{t('معامل الخفض RRF', 'RRF')}</label>
                    <input
                      type="number"
                      min={0}
                      max={0.99}
                      step={0.05}
                      value={editDraft.rrf_value || '0'}
                      onChange={(e) => setEditDraft((p) => ({ ...p, rrf_value: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl text-xs font-mono bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">{t('حالة التنفيذ', 'Status')}</label>
                    <select
                      value={editDraft.control_status || 'IMPLEMENTED'}
                      onChange={(e) => setEditDraft((p) => ({ ...p, control_status: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                    >
                      <option value="IMPLEMENTED">{t('منفذ', 'IMPLEMENTED')}</option>
                      <option value="PROPOSED">{t('مقترح', 'PROPOSED')}</option>
                      <option value="VERIFIED">{t('موثق', 'VERIFIED')}</option>
                    </select>
                  </div>
                </div>
              </div>
            )}

            {editModal.kind === 'action_plan' && (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold mb-1">{t('عنوان الخطة', 'Title')}</label>
                  <input
                    type="text"
                    required
                    value={editDraft.title || ''}
                    onChange={(e) => setEditDraft((p) => ({ ...p, title: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold mb-1">{t('المسؤول', 'Owner')}</label>
                    <input
                      type="text"
                      value={editDraft.assigned_owner || ''}
                      onChange={(e) => setEditDraft((p) => ({ ...p, assigned_owner: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">{t('الحالة', 'Status')}</label>
                    <select
                      value={editDraft.current_status || 'PENDING'}
                      onChange={(e) => setEditDraft((p) => ({ ...p, current_status: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                    >
                      <option value="PENDING">PENDING</option>
                      <option value="IN_PROGRESS">IN_PROGRESS</option>
                      <option value="COMPLETED">COMPLETED</option>
                      <option value="DELAYED">DELAYED</option>
                    </select>
                  </div>
                </div>
              </div>
            )}

            {editModal.kind === 'incident' && (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold mb-1">{t('ملخص الحادثة', 'Summary')}</label>
                  <input
                    type="text"
                    required
                    value={editDraft.event_summary_ar || ''}
                    onChange={(e) => setEditDraft((p) => ({ ...p, event_summary_ar: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">{t('صافي الخسارة (جم)', 'Net Loss (EGP)')}</label>
                  <input
                    type="number"
                    min={0}
                    value={editDraft.net_loss_amount || '0'}
                    onChange={(e) => setEditDraft((p) => ({ ...p, net_loss_amount: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl text-xs font-mono bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                  />
                </div>
              </div>
            )}

            {editModal.kind === 'assessment' && (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold mb-1">{t('عنوان المسودة', 'Draft Title')}</label>
                  <input
                    type="text"
                    required
                    value={editDraft.title || ''}
                    onChange={(e) => setEditDraft((p) => ({ ...p, title: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">{t('سنة الدورة', 'Cycle Year')}</label>
                  <input
                    type="number"
                    min={2020}
                    max={2035}
                    value={editDraft.cycle_year || '2026'}
                    onChange={(e) => setEditDraft((p) => ({ ...p, cycle_year: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl text-xs font-mono bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                  />
                </div>
              </div>
            )}

            {editModal.kind === 'unit' && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold mb-1">{t('الاسم بالعربية', 'Arabic Name')}</label>
                    <input
                      type="text"
                      required
                      value={editDraft.name_ar || ''}
                      onChange={(e) => setEditDraft((p) => ({ ...p, name_ar: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">{t('الاسم بالإنجليزية', 'English Name')}</label>
                    <input
                      type="text"
                      required
                      value={editDraft.name_en || ''}
                      onChange={(e) => setEditDraft((p) => ({ ...p, name_en: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">{t('الوصف', 'Description')}</label>
                  <input
                    type="text"
                    value={editDraft.description || ''}
                    onChange={(e) => setEditDraft((p) => ({ ...p, description: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                  />
                </div>
              </div>
            )}

            {editModal.kind === 'file' && (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold mb-1">{t('اسم الملف', 'Filename')}</label>
                  <input
                    type="text"
                    required
                    data-testid="dm-edit-file-name-input"
                    value={editDraft.filename || ''}
                    onChange={(e) => setEditDraft((p) => ({ ...p, filename: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold mb-1">{t('تصنيف الملف', 'File Type')}</label>
                    <select
                      data-testid="dm-edit-file-type-select"
                      value={editDraft.file_type || 'SOP'}
                      onChange={(e) => setEditDraft((p) => ({ ...p, file_type: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl text-xs font-bold bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                    >
                      <option value="SOP">SOP</option>
                      <option value="AUDIT_REPORT">AUDIT_REPORT</option>
                      <option value="INCIDENT_LOG">INCIDENT_LOG</option>
                      <option value="PREVIOUS_RCSA">PREVIOUS_RCSA</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">{t('الوحدة التنظيمية المرتبطة', 'Assigned Business Unit')}</label>
                    <select
                      data-testid="dm-edit-file-unit-select"
                      value={editDraft.unit_id || ''}
                      onChange={(e) => setEditDraft((p) => ({ ...p, unit_id: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl text-xs font-bold bg-[#F8F8F6] dark:bg-[#0E1A15] border border-[#DCDAD5] dark:border-emerald-900/60"
                    >
                      {(overview.units || []).map((u: any) => (
                        <option key={u.id} value={u.id}>
                          {isRtl ? u.name_ar : (u.name_en || u.name_ar)} ({u.code})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditModal(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 dark:bg-emerald-950 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                {t('إلغاء', 'Cancel')}
              </button>
              <button
                type="submit"
                disabled={isMutating}
                data-testid="dm-save-edit-btn"
                className="px-5 py-2 rounded-xl text-xs font-extrabold bg-[#006547] hover:bg-[#09331F] text-white cursor-pointer disabled:opacity-50"
              >
                {t('حفظ التعديلات', 'Save Changes')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
