import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '../context/AuthContext.js';
import { usePreferences } from '../context/PreferencesContext.js';
import { PageId } from '../components/Sidebar.js';
import { AppNavigationState } from '../App.js';
import { CreateBusinessUnitModal } from '../components/CreateBusinessUnitModal.js';
import { HoverTooltip, InfoHint } from '../components/HoverTooltip.js';
import { RichChunkContent } from '../components/RichChunkContent.js';
import { fetchWithRetry, isAbortError } from '../utils/apiFetch.js';
import {
  FileUp,
  HelpCircle,
  Calculator,
  ArrowRight,
  ArrowLeft,
  UploadCloud,
  FileText,
  AlertTriangle,
  Plus,
  TableProperties,
  CheckCircle2,
  ShieldCheck,
  Bot,
  Sparkles,
  Pencil,
  Trash2,
  FolderOpen,
  X,
} from 'lucide-react';

interface BackendRCSAPageProps {
  initialUnitId?: string;
  initialSessionId?: string;
  initialMode?: 'NEW' | 'UPDATE';
  onNavigate?: (next: Partial<AppNavigationState> & { page: PageId }, replace?: boolean) => void;
}

export const BackendRCSAPage: React.FC<BackendRCSAPageProps> = ({
  initialUnitId,
  initialSessionId,
  initialMode,
  onNavigate,
}) => {
  const { token } = useAuth();
  const { dir, isRtl, t } = usePreferences();
  const [currentStep, setCurrentStep] = useState(1);
  const [units, setUnits] = useState<any[]>([]);
  const [unitsLoading, setUnitsLoading] = useState(true);
  const [selectedBU, setSelectedBU] = useState<string>(initialUnitId || '');
  const [showAddUnitModal, setShowAddUnitModal] = useState<boolean>(false);
  const hasSwitchedUnitRef = useRef<boolean>(false);
  const hasManualDocEditRef = useRef<boolean>(false);
  const latestContextReqRef = useRef<number>(0);

  // Unit & File Edit / Delete modals
  const [unitFileCrudNotice, setUnitFileCrudNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [editUnitModal, setEditUnitModal] = useState<any | null>(null);
  const [editUnitDraft, setEditUnitDraft] = useState({ name_ar: '', name_en: '', code: '', description: '' });
  const [deleteUnitConfirm, setDeleteUnitConfirm] = useState<any | null>(null);
  const [editFileModal, setEditFileModal] = useState<any | null>(null);
  const [editFileDraft, setEditFileDraft] = useState({ filename: '', file_type: 'SOP', unit_id: '' });
  const [deleteFileConfirm, setDeleteFileConfirm] = useState<any | null>(null);
  const [crudBusy, setCrudBusy] = useState(false);

  // Unified Workflow Session State (Phase 3A)
  const [sessionId, setSessionId] = useState<string | null>(initialSessionId || null);
  const [workflowMode, setWorkflowMode] = useState<'NEW' | 'UPDATE'>(initialMode || 'NEW');
  const [baseAssessmentId, setBaseAssessmentId] = useState<string>('');
  const [unitApprovedAssessments, setUnitApprovedAssessments] = useState<any[]>([]);
  const [activeSession, setActiveSession] = useState<any | null>(null);
  const [, setSessionLoading] = useState<boolean>(false);

  // Fresh assessment is the default. Historical sources or dual-source combined mode are explicit choices.
  const [sourceMode, setSourceMode] = useState<'NEW_DOCS' | 'HISTORICAL' | 'COMBINED'>('NEW_DOCS');
  const [useHistoricalSources, setUseHistoricalSources] = useState(false);
  const [customDocTypeLabel, setCustomDocTypeLabel] = useState('');
  const [uploadedInSession, setUploadedInSession] = useState<string[]>([]);

  // Unit context for steps 2-6
  const [unitContext, setUnitContext] = useState<any | null>(null);
  const [, setContextLoading] = useState(false);
  const [, setContextError] = useState<string | null>(null);

  // Step 2: Document upload state
  const [docType, setDocType] = useState<string>('SOP');
  const [docTitleAr, setDocTitleAr] = useState<string>('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [reanalyzingDocId, setReanalyzingDocId] = useState<string | null>(null);
  const [uploadNotice, setUploadNotice] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  // Step 4: Editable candidate risks & controls
  const [candidateRisks, setCandidateRisks] = useState<any[]>([]);
  const [extractingFromDocs, setExtractingFromDocs] = useState(false);
  const [extractNotice, setExtractNotice] = useState<{ type: 'success' | 'warning' | 'error'; text: string } | null>(null);

  // Step 5: Python engine calculation preview
  const [calcPreview, setCalcPreview] = useState<any | null>(null);
  const [calcLoading, setCalcLoading] = useState(false);
  const [calcError, setCalcError] = useState<string | null>(null);

  // Step 6: Save draft
  const [draftTitleAr, setDraftTitleAr] = useState<string>('');
  const [savingDraft, setSavingDraft] = useState(false);
  const [createdDraftState, setCreatedDraftState] = useState<any | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const steps = [
    { num: 1, title: t('اختيار الوحدة', 'Select Unit'), desc: t('تحديد الإدارة المصرفية', 'Choose banking department') },
    { num: 2, title: t('المستندات والصور', 'Docs & Images'), desc: t('SOPs، التفتيش، والصور', 'SOPs, Audit & Images') },
    { num: 3, title: t('معاينة الأدلة والاستخراج', 'Preview Evidence'), desc: t('المقاطع والمرجعيات المسجلة', 'Extracted chunks & logs') },
    { num: 4, title: t('استيفاء المدخلات الناقصة', 'Complete Inputs'), desc: t('استكمال الأثر والتكرار والضوابط', 'Impact, frequency & controls') },
    { num: 5, title: t('الحساب المنهجي', 'Calculate'), desc: t('تشغيل محرك الحساب المعتمد', 'Run deterministic engine') },
    { num: 6, title: t('حفظ المسودة والمراجعة', 'Save & Review'), desc: t('حفظ وفتح في مصفوفة RCSA', 'Save & open RCSA matrix') },
  ];

  const reloadBusinessUnits = useCallback((signal?: AbortSignal) => {
    if (!token) return;
    setUnitsLoading(true);
    fetchWithRetry('/api/business-units', {
      headers: { Authorization: `Bearer ${token}` },
      signal,
    })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((data) => {
        if (signal?.aborted) return;
        const list = data.business_units || [];
        setUnits(list);
        if (!hasSwitchedUnitRef.current && initialUnitId && list.some((u: any) => u.id === initialUnitId)) {
          setSelectedBU(initialUnitId);
        } else if ((!selectedBU || !list.some((u: any) => u.id === selectedBU)) && list.length > 0) {
          setSelectedBU(list[0].id);
        }
      })
      .catch((err) => {
        if (isAbortError(err) || signal?.aborted) return;
        setContextError(t('تعذر تحميل قائمة الوحدات التنظيمية حالياً.', 'Unable to load authorized business units right now.'));
      })
      .finally(() => {
        if (!signal?.aborted) setUnitsLoading(false);
      });
  }, [token, initialUnitId, selectedBU]);

  // Load authorized Business Units
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    reloadBusinessUnits(controller.signal);
    return () => controller.abort();
  }, [token, initialUnitId]);

  const loadGuidedContext = useCallback(
    (unitId: string, preserveCandidates = false) => {
      if (!token || !unitId) return;
      const reqId = ++latestContextReqRef.current;
      setContextLoading(true);
      setContextError(null);
      fetch(`/api/guided-rcsa/units/${encodeURIComponent(unitId)}/context`, {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then(async (res) => {
          const body = await res.json();
          if (!res.ok) throw new Error(body.error || 'تعذر تحميل سياق الوحدة التنظيمية.');
          return body;
        })
        .then((ctx) => {
          if (reqId !== latestContextReqRef.current) return;
          setUnitContext(ctx);
          setDraftTitleAr(`تقييم المخاطر والرقابة الذاتية - ${ctx.unit.name_ar}`);
          if (!preserveCandidates && !sessionId) {
            setCandidateRisks(
              useHistoricalSources ? JSON.parse(JSON.stringify(ctx.candidate_risks || [])) : []
            );
            setCalcPreview(null);
            setCreatedDraftState(null);
          }
        })
        .catch((err: any) => {
          if (reqId !== latestContextReqRef.current) return;
          setContextError(err.message);
        })
        .finally(() => {
          if (reqId === latestContextReqRef.current) setContextLoading(false);
        });
    },
    [token, sessionId, useHistoricalSources]
  );

  const handleSelectUnit = useCallback(
    (newUnitId: string) => {
      if (!newUnitId || newUnitId === selectedBU) return;
      hasSwitchedUnitRef.current = true;
      hasManualDocEditRef.current = false;
      latestContextReqRef.current++;
      setSelectedBU(newUnitId);
      setSessionId(null);
      setActiveSession(null);
      setBaseAssessmentId('');
      setUnitApprovedAssessments([]);
      setCandidateRisks([]);
      setCalcPreview(null);
      setCreatedDraftState(null);
      setUploadedInSession([]);
      setUploadNotice(null);
      setExtractNotice(null);
      setUnitFileCrudNotice(null);
      setUseHistoricalSources(false);
      setSourceMode('NEW_DOCS');
      setWorkflowMode('NEW');
      onNavigate?.({ page: 'backend-rcsa', unitId: newUnitId, sessionId: '', mode: 'NEW' }, true);
    },
    [selectedBU, onNavigate]
  );

  // Fetch approved assessments for selectedBU to populate UPDATE baseline dropdown
  useEffect(() => {
    if (!token || !selectedBU) return;
    let cancelled = false;
    fetch(`/api/units/${encodeURIComponent(selectedBU)}/assessments-history`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        const approved = (data.assessments || []).filter((a: any) => a.status === 'APPROVED');
        setUnitApprovedAssessments(approved);
        if (approved.length > 0 && !baseAssessmentId) {
          setBaseAssessmentId(approved[0].id);
        }
      })
      .catch((err) => console.error('Failed to load approved assessments:', err));
    return () => {
      cancelled = true;
    };
  }, [token, selectedBU, baseAssessmentId]);

  // Load Session details by ID or check for active session for selectedBU
  useEffect(() => {
    if (!token || !selectedBU) return;
    let cancelled = false;
    const effectiveInitSession = hasSwitchedUnitRef.current ? undefined : initialSessionId;
    if (effectiveInitSession) {
      setSessionLoading(true);
      fetch(`/api/workflow/sessions/${encodeURIComponent(effectiveInitSession)}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then((res) => res.json())
        .then((data) => {
          if (cancelled) return;
          if (data.session && data.session.unit_id === selectedBU) {
            const sess = data.session;
            setSessionId(sess.id);
            setActiveSession(sess);
            setWorkflowMode(sess.workflow_mode);
            if (sess.base_assessment_id) setBaseAssessmentId(sess.base_assessment_id);
            if (sess.current_step) setCurrentStep(sess.current_step);
            if (sess.candidate_risks && sess.candidate_risks.length > 0) {
              setCandidateRisks(sess.candidate_risks);
            }
            if (sess.calc_preview) setCalcPreview(sess.calc_preview);
            if (sess.uploaded_document_ids) setUploadedInSession(sess.uploaded_document_ids);
            const useHist = Boolean(sess.use_historical_sources);
            setUseHistoricalSources(useHist);
            setSourceMode(sess.workflow_mode === 'UPDATE' ? 'HISTORICAL' : useHist ? 'COMBINED' : 'NEW_DOCS');
          }
        })
        .catch((err) => console.error('Failed to load initial session:', err))
        .finally(() => {
          if (!cancelled) setSessionLoading(false);
        });
    } else {
      fetch(`/api/workflow/sessions/active?unit_id=${encodeURIComponent(selectedBU)}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then((res) => res.json())
        .then((data) => {
          if (cancelled) return;
          if (data.session && data.session.unit_id === selectedBU) {
            setActiveSession(data.session);
          } else {
            setActiveSession(null);
          }
        })
        .catch((err) => console.error('Failed to check active session:', err));
    }
    return () => {
      cancelled = true;
    };
  }, [token, selectedBU, initialSessionId]);

  useEffect(() => {
    if (selectedBU) {
      setUploadedInSession([]);
      loadGuidedContext(selectedBU, false);
    }
  }, [selectedBU, loadGuidedContext]);

  // Start new persistent workflow session (NEW_DOCS, HISTORICAL/UPDATE, or COMBINED dual-source)
  const handleStartSession = async (
    mode: 'NEW' | 'UPDATE',
    baseId?: string,
    nextSourceMode?: 'NEW_DOCS' | 'HISTORICAL' | 'COMBINED'
  ) => {
    if (!token || !selectedBU) return;
    setSessionLoading(true);
    const resolvedSourceMode = nextSourceMode || (mode === 'UPDATE' ? 'HISTORICAL' : 'NEW_DOCS');
    const useHist = resolvedSourceMode === 'HISTORICAL' || resolvedSourceMode === 'COMBINED';
    try {
      const chosenBase = useHist ? baseId || baseAssessmentId || undefined : undefined;
      const res = await fetch('/api/workflow/sessions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          unit_id: selectedBU,
          workflow_mode: mode,
          base_assessment_id: chosenBase,
          session_title:
            resolvedSourceMode === 'COMBINED'
              ? `تقييم جديد (مستندات جديدة + بيانات الوحدة السابقة) - ${unitContext?.unit?.name_ar || selectedBU}`
              : `${mode === 'NEW' ? 'تقييم جديد' : 'تحديث تقييم معتمد'} - ${unitContext?.unit?.name_ar || selectedBU}`,
          use_historical_sources: useHist,
          preload_baseline_risks: resolvedSourceMode === 'COMBINED' || mode === 'UPDATE',
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'تعذر بدء جلسة التقييم.');
      const sess = body.session;
      setSessionId(sess.id);
      setActiveSession(sess);
      setWorkflowMode(sess.workflow_mode);
      setSourceMode(resolvedSourceMode);
      if (sess.base_assessment_id) setBaseAssessmentId(sess.base_assessment_id);
      setCandidateRisks(sess.candidate_risks || []);
      setCalcPreview(null);
      setUploadedInSession([]);
      setUseHistoricalSources(Boolean(sess.use_historical_sources));
      onNavigate?.(
        {
          page: 'backend-rcsa',
          unitId: selectedBU,
          sessionId: sess.id,
          mode: sess.workflow_mode,
        },
        true
      );
      return sess;
    } catch (err: any) {
      setContextError(err.message);
      return null;
    } finally {
      setSessionLoading(false);
    }
  };

  // Resume an active session
  const handleResumeActiveSession = (sess: any) => {
    setSessionId(sess.id);
    setActiveSession(sess);
    setWorkflowMode(sess.workflow_mode);
    if (sess.base_assessment_id) setBaseAssessmentId(sess.base_assessment_id);
    if (sess.current_step) setCurrentStep(sess.current_step);
    setCandidateRisks(sess.candidate_risks || []);
    if (sess.calc_preview) setCalcPreview(sess.calc_preview);
    setUploadedInSession(sess.uploaded_document_ids || []);
    const useHist = Boolean(sess.use_historical_sources);
    setUseHistoricalSources(useHist);
    setSourceMode(sess.workflow_mode === 'UPDATE' ? 'HISTORICAL' : useHist ? 'COMBINED' : 'NEW_DOCS');
    onNavigate?.(
      {
        page: 'backend-rcsa',
        unitId: selectedBU,
        sessionId: sess.id,
        mode: sess.workflow_mode,
      },
      true
    );
  };

  // Auto-sync candidate risks and step to SQLite session
  const syncSessionToServer = async (risks: any[], step: number, preview?: any) => {
    if (!token || !sessionId) return;
    try {
      await fetch(`/api/workflow/sessions/${sessionId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          current_step: step,
          candidate_risks: risks,
          calc_preview: preview !== undefined ? preview : calcPreview,
        }),
      });
    } catch (err) {
      console.warn('[Workflow Session] Auto-sync failed:', err);
    }
  };

  const syncUploadedDocsToSession = useCallback(
    async (docIds: string[], targetSessId?: string | null) => {
      const sid = targetSessId || sessionId;
      setUploadedInSession(docIds);
      if (!token || !sid) return;
      try {
        await fetch(`/api/workflow/sessions/${encodeURIComponent(sid)}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ uploaded_document_ids: docIds }),
        });
      } catch (err) {
        console.warn('[Workflow Session] Failed to sync uploaded_document_ids:', err);
      }
    },
    [token, sessionId]
  );

  const allUnitDocs = unitContext?.registered_documents || [];
  const selectedBuObj = units.find((u) => u.id === selectedBU);
  const isType1Unit = allUnitDocs.length > 0 || Boolean(selectedBuObj?.has_stored_files);

  // Auto-attach Type 1 unit's stored documents when entering Step 2 on a fresh Type 1 session
  useEffect(() => {
    if (
      currentStep >= 2 &&
      isType1Unit &&
      allUnitDocs.length > 0 &&
      uploadedInSession.length === 0 &&
      !hasManualDocEditRef.current
    ) {
      const storedIds = allUnitDocs.map((d: any) => d.id);
      syncUploadedDocsToSession(storedIds);
    }
  }, [currentStep, isType1Unit, allUnitDocs, uploadedInSession.length, syncUploadedDocsToSession]);

  const currentSessionDocuments = allUnitDocs.filter(
    (d: any) =>
      uploadedInSession.includes(d.id) || (activeSession?.uploaded_document_ids || []).includes(d.id)
  );
  const visibleSourceChunks = (unitContext?.sop_chunks || []).filter(
    (c: any) => useHistoricalSources || uploadedInSession.includes(c.document_id)
  );
  const visibleIncidents = useHistoricalSources ? unitContext?.incidents || [] : [];
  const visibleFindings = useHistoricalSources ? unitContext?.audit_findings || [] : [];

  const handleToggleUnitDocInSession = async (docId: string) => {
    hasManualDocEditRef.current = true;
    const isSelected = uploadedInSession.includes(docId);
    const nextIds = isSelected
      ? uploadedInSession.filter((id) => id !== docId)
      : [...uploadedInSession, docId];
    let activeSid = sessionId;
    if (!activeSid) {
      const started = await handleStartSession(workflowMode, undefined, sourceMode);
      activeSid = started?.id || null;
    }
    await syncUploadedDocsToSession(nextIds, activeSid);
  };

  const handleSaveUnitEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !editUnitModal) return;
    setCrudBusy(true);
    setUnitFileCrudNotice(null);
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
      setUnitFileCrudNotice({ type: 'success', text: t('تم تحديث بيانات الوحدة بنجاح.', 'Business unit updated.') });
      reloadBusinessUnits();
      if (selectedBU === editUnitModal.id) loadGuidedContext(editUnitModal.id, true);
    } catch (err: any) {
      setUnitFileCrudNotice({ type: 'error', text: err.message });
    } finally {
      setCrudBusy(false);
    }
  };

  const handleConfirmDeleteUnit = async () => {
    if (!token || !deleteUnitConfirm) return;
    setCrudBusy(true);
    setUnitFileCrudNotice(null);
    const deletedId = deleteUnitConfirm.id;
    try {
      const res = await fetch(`/api/data-manager/units/${encodeURIComponent(deletedId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || t('تعذر حذف الوحدة التنظيمية.', 'Failed to delete unit.'));
      setDeleteUnitConfirm(null);
      setUnitFileCrudNotice({ type: 'success', text: body.message || t('تم حذف الوحدة بنجاح.', 'Unit deleted.') });
      if (selectedBU === deletedId) {
        const nextUnit = units.find((u) => u.id !== deletedId);
        if (nextUnit) handleSelectUnit(nextUnit.id);
      }
      reloadBusinessUnits();
    } catch (err: any) {
      setDeleteUnitConfirm(null);
      setUnitFileCrudNotice({ type: 'error', text: err.message });
    } finally {
      setCrudBusy(false);
    }
  };

  const handleSaveFileEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !editFileModal) return;
    setCrudBusy(true);
    setUnitFileCrudNotice(null);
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
      setUnitFileCrudNotice({ type: 'success', text: body.message || t('تم تحديث بيانات الملف بنجاح.', 'File updated.') });
      if (selectedBU) loadGuidedContext(selectedBU, true);
      reloadBusinessUnits();
    } catch (err: any) {
      setUnitFileCrudNotice({ type: 'error', text: err.message });
    } finally {
      setCrudBusy(false);
    }
  };

  const handleConfirmDeleteFile = async () => {
    if (!token || !deleteFileConfirm) return;
    setCrudBusy(true);
    setUnitFileCrudNotice(null);
    const deletedDocId = deleteFileConfirm.id;
    try {
      const res = await fetch(`/api/data-manager/files/${encodeURIComponent(deletedDocId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || t('تعذر حذف الملف.', 'Failed to delete file.'));
      setDeleteFileConfirm(null);
      setUploadedInSession((prev) => prev.filter((id) => id !== deletedDocId));
      setUnitFileCrudNotice({ type: 'success', text: body.message || t('تم حذف الملف بنجاح.', 'File deleted.') });
      if (selectedBU) loadGuidedContext(selectedBU, true);
      reloadBusinessUnits();
    } catch (err: any) {
      setDeleteFileConfirm(null);
      setUnitFileCrudNotice({ type: 'error', text: err.message });
    } finally {
      setCrudBusy(false);
    }
  };

  const handleFileSelection = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setSelectedFile(file);
    if (file && !docTitleAr.trim()) {
      setDocTitleAr(file.name.replace(/\.[^/.]+$/, ''));
    }
  };

  const handleUploadSupportingDocument = async () => {
    if (!token || !selectedBU || !selectedFile) return;
    setUploadingDoc(true);
    setUploadNotice(null);
    setExtractNotice(null);

    try {
      let activeSessionId = sessionId;
      if (!activeSessionId) {
        const started = await handleStartSession(workflowMode, undefined, sourceMode);
        activeSessionId = started?.id || null;
      }

      const ext = selectedFile.name.split('.').pop()?.toLowerCase() || '';
      let textContent: string | undefined = undefined;
      let base64Content: string | undefined = undefined;

      const isImageFile =
        selectedFile.type.startsWith('image/') ||
        ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'tif', 'tiff', 'gif', 'jfif', 'avif', 'heic', 'heif'].includes(ext);
      const maxAllowedBytes = isImageFile ? 16 * 1024 * 1024 : 6 * 1024 * 1024;
      if (selectedFile.size > maxAllowedBytes) {
        throw new Error(
          isImageFile
            ? t('الحد الأقصى لحجم الصورة 16 ميجابايت.', 'Maximum image file size is 16 MB.')
            : t('الحد الأقصى لحجم المستند 6 ميجابايت.', 'Maximum document size is 6 MB.')
        );
      }
      if (ext === 'txt' || ext === 'csv' || selectedFile.type.startsWith('text/')) {
        textContent = await selectedFile.text();
      } else {
        const bytes = new Uint8Array(await selectedFile.arrayBuffer());
        const blocks: string[] = [];
        for (let i = 0; i < bytes.length; i += 32768) {
          blocks.push(String.fromCharCode(...bytes.subarray(i, i + 32768)));
        }
        base64Content = btoa(blocks.join(''));
      }

      const res = await fetch(`/api/guided-rcsa/units/${selectedBU}/documents`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          doc_type: docType === 'OTHER' ? 'SOP' : docType,
          title_ar:
            (docType === 'OTHER' && customDocTypeLabel.trim() ? `[${customDocTypeLabel.trim()}] ` : '') +
            (docTitleAr.trim() || selectedFile.name),
          file_name: selectedFile.name,
          mime_type: selectedFile.type || `application/${ext || 'octet-stream'}`,
          text_content: textContent,
          base64_content: base64Content,
          file_size_bytes: selectedFile.size,
          session_id: activeSessionId,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'فشل رفع المستند الداعم.');

      const isManualRequired = body.document?.parse_status?.includes('MANUAL_EXTRACT_REQUIRED');
      setUploadNotice({
        type: isManualRequired ? 'warning' : 'success',
        text: body.document?.extraction_notice_ar || 'تم تسجيل المستند بنجاح.',
      });
      if (body.document?.id) {
        setUploadedInSession((prev) => [...prev, body.document.id]);
      }
      setSelectedFile(null);
      setDocTitleAr('');
      loadGuidedContext(selectedBU, true);
    } catch (err: any) {
      setUploadNotice({ type: 'error', text: err.message });
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleExtractRisksFromUploadedDocs = async (options?: { navigateToStep4?: boolean }) => {
    if (!token || !selectedBU || extractingFromDocs) return;
    setExtractingFromDocs(true);
    setExtractNotice(null);
    try {
      const res = await fetch(`/api/guided-rcsa/units/${encodeURIComponent(selectedBU)}/extract-from-documents`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          session_id: sessionId,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'تعذر استخراج المخاطر والضوابط من الملفات المرفوعة.');
      const extracted = Array.isArray(body.candidate_risks) ? body.candidate_risks : [];
      if (extracted.length > 0) {
        setCandidateRisks(extracted);
        setCalcPreview(null);
        setExtractNotice({
          type: 'success',
          text: body.message_ar || t(`تم استخراج ${extracted.length} مخاطر من الملفات المرفوعة.`, `Extracted ${extracted.length} risks from uploaded files.`),
        });
        if (sessionId) syncSessionToServer(extracted, options?.navigateToStep4 ? 4 : currentStep, null);
      } else {
        setExtractNotice({
          type: 'warning',
          text: body.message_ar || t('لم يتم العثور على مخاطر مقروءة في الملفات المرفوعة.', 'No readable risks found in uploaded files.'),
        });
      }
      if (options?.navigateToStep4) {
        setCurrentStep(4);
      }
    } catch (err: any) {
      setExtractNotice({ type: 'error', text: err.message });
    } finally {
      setExtractingFromDocs(false);
    }
  };

  const handleReanalyzeDocumentVision = async (documentId: string, docTitle?: string) => {
    if (!token || !selectedBU || reanalyzingDocId) return;
    setReanalyzingDocId(documentId);
    setUploadNotice(null);
    try {
      const res = await fetch(`/api/guided-rcsa/documents/${documentId}/reanalyze-vision`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'تعذر إعادة التحليل البصري للمستند.');
      setUploadNotice({
        type: body.extraction_status === 'EXTRACTED_TEXT_CHUNKS' ? 'success' : 'warning',
        text:
          body.message_ar ||
          `تم تحديث التحليل البصري للمستند (${docTitle || documentId}).`,
      });
      loadGuidedContext(selectedBU, true);
    } catch (err: any) {
      setUploadNotice({ type: 'error', text: err.message });
    } finally {
      setReanalyzingDocId(null);
    }
  };

  // Step 4 helpers: update candidate risk or control with persistent auto-sync
  const handleUpdateCandidateRisk = (riskIdx: number, field: string, value: any) => {
    setCandidateRisks((prev) => {
      const next = [...prev];
      const item = { ...next[riskIdx], [field]: value };
      next[riskIdx] = item;
      if (sessionId) syncSessionToServer(next, 4);
      return next;
    });
  };

  const handleUpdateCandidateControl = (
    riskIdx: number,
    ctrlIdx: number,
    field: string,
    value: any
  ) => {
    setCandidateRisks((prev) => {
      const next = [...prev];
      const risk = { ...next[riskIdx] };
      const controls = [...(risk.controls || [])];
      controls[ctrlIdx] = { ...controls[ctrlIdx], [field]: value };
      risk.controls = controls;
      next[riskIdx] = risk;
      if (sessionId) syncSessionToServer(next, 4);
      return next;
    });
  };

  const handleAddCandidateRisk = () => {
    const unitCode = unitContext?.unit?.code?.split('-')[0] || 'UNIT';
    const nextNum = candidateRisks.length + 1;
    const nextList = [
      ...candidateRisks,
      {
        risk_id: `RSK-${unitCode}-NEW-${Date.now()}-${nextNum}`,
        process_name_ar: '',
        risk_title_ar: '',
        description_ar: '',
        expected_loss_egp: null,
        frequency_score: null,
        loss_Notes_ar: '',
        frequency_notes_ar: '',
        controls: [],
        missing_fields: [
          'risk_description',
          'individual_financial_impact',
          'expected_frequency',
          'control_evidence',
        ],
      },
    ];
    setCandidateRisks(nextList);
    setCalcPreview(null);
    if (sessionId) syncSessionToServer(nextList, 4, null);
  };

  const handleAddControlToCandidateRisk = (riskIdx: number) => {
    setCandidateRisks((prev) => {
      const next = [...prev];
      const risk = { ...next[riskIdx] };
      const controls = [...(risk.controls || [])];
      const newCtrlId = `${risk.risk_id}-CTL-${controls.length + 1}`;
      controls.push({
        control_id: newCtrlId,
        description_ar: '',
        design_classification: null,
        automation_level: null,
        effectiveness_raw: 'PENDING_REVIEW',
        implementation_status: 'PROPOSED',
        scope_relevance: 'EXCLUDED',
      });
      risk.controls = controls;
      next[riskIdx] = risk;
      if (sessionId) syncSessionToServer(next, 4);
      return next;
    });
  };

  // Step 5: Execute authoritative Python RCSA calculation
  const handleRunPythonPreview = async () => {
    if (!token || !selectedBU) return;
    setCalcLoading(true);
    setCalcError(null);
    try {
      const res = await fetch(`/api/guided-rcsa/units/${selectedBU}/preview-calculate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ candidate_risks: candidateRisks }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'تعذر تشغيل الحساب المنهجي الآلي للمخاطر.');
      setCalcPreview(body);
      if (sessionId) syncSessionToServer(candidateRisks, 5, body);
    } catch (err: any) {
      setCalcError(err.message);
    } finally {
      setCalcLoading(false);
    }
  };

  // Step 6: Save as real SQLite draft and open in RCSATablePage
  const handleSaveGuidedDraft = async (openImmediately = true) => {
    if (!token || !selectedBU) return;
    setSavingDraft(true);
    setSaveError(null);
    try {
      const res = await fetch(`/api/guided-rcsa/units/${selectedBU}/create-draft`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title_ar: draftTitleAr,
          candidate_risks: candidateRisks,
          session_id: sessionId,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'تعذر حفظ مسودة التقييم في قاعدة البيانات.');
      setCreatedDraftState(body.state);
      const newId = body.state?.assessment?.id;
      if (openImmediately && newId && onNavigate) {
        onNavigate({
          page: 'rcsa-table',
          unitId: selectedBU,
          assessmentId: newId,
          sessionId: sessionId || undefined,
          mode: workflowMode,
        });
      }
    } catch (err: any) {
      setSaveError(err.message);
    } finally {
      setSavingDraft(false);
    }
  };

  return (
    <div dir={dir} className="space-y-5 sm:space-y-6 animate-in fade-in duration-300 font-['Cairo']">
      {/* Page Header */}
      <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-[#DCDAD5] dark:border-slate-700 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#09331F] text-[#F79C1E] flex items-center justify-center shrink-0 border border-[#006547]">
            <FileUp className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg sm:text-xl font-extrabold text-[#09331F] dark:text-emerald-300">
                {t('إعداد تقييم جديد', 'New Assessment Setup')}
              </h2>
              <span className="text-slate-300 dark:text-slate-600">·</span>
              <span className="text-xs font-bold text-[#006547] dark:text-emerald-400">
                {t('الحفظ والمراجعة متاحان', 'Save & Review Enabled')}
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              {t(
                'ارفع مستنداتك أو صورك، واستكمل المخاطر والضوابط، ثم راجع النتائج واحفظ المسودة.',
                'Upload documents or images, complete risks and controls, then review results and save draft.'
              )}
            </p>
          </div>
        </div>
      </div>

      {/* Stepper Progress Bar */}
      <div className="bg-white dark:bg-slate-900 p-4 sm:p-6 rounded-2xl border border-[#DCDAD5] dark:border-slate-700 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center gap-4 rounded-xl border border-[#E5E3DE] dark:border-slate-700 bg-[#F8F8F6] dark:bg-slate-800/80 p-3 text-xs text-slate-900 dark:text-slate-100" data-testid="assessment-source-mode-bar">
          <span className="font-bold text-[#09331F] dark:text-emerald-300 flex items-center gap-1">
            <span>{t('مصدر التقييم:', 'Assessment Source:')}</span>
            <InfoHint
              title={t('اختيار مصدر بيانات التقييم', 'Select Assessment Data Source')}
              description="حدد ما إذا كنت تبدأ من مستندات جديدة فقط، أو تحديثاً لدورة سابقة معتمدة، أو الجمع بينهما معاً."
            />
          </span>
          <HoverTooltip title="مستندات جديدة فقط" description="بدء تقييم نظيف اعتماداً على الأدلة والملفات المرفوعة في هذه الجلسة دون استيراد مخاطر سابقة." side="bottom">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                data-testid="source-mode-new-docs"
                checked={sourceMode === 'NEW_DOCS'}
                onChange={() => {
                  setSourceMode('NEW_DOCS');
                  setWorkflowMode('NEW');
                  setUseHistoricalSources(false);
                  setCandidateRisks([]);
                  setCalcPreview(null);
                  setUploadedInSession([]);
                }}
              />
              مستندات جديدة فقط
            </label>
          </HoverTooltip>
          <HoverTooltip title="بيانات الوحدة السابقة" description="استيراد المخاطر والضوابط من آخر نسخة معتمدة للوحدة مع الحفاظ على النسخة الأصلية دون تعديل." side="bottom">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                data-testid="source-mode-historical"
                checked={sourceMode === 'HISTORICAL'}
                onChange={() => {
                  setSourceMode('HISTORICAL');
                  setWorkflowMode('UPDATE');
                  setUseHistoricalSources(true);
                  setCandidateRisks(JSON.parse(JSON.stringify(unitContext?.candidate_risks || [])));
                  setCalcPreview(null);
                }}
              />
              بيانات الوحدة السابقة
            </label>
          </HoverTooltip>
          <HoverTooltip title="المصدر المزدوج معاً" description="دمج المخاطر السابقة وسجلات الحوادث والتفتيش مع المستندات المرفوعة حديثاً في تقييم واحد متكامل." side="bottom">
            <label className="flex items-center gap-2 cursor-pointer font-bold text-[#006547]">
              <input
                type="radio"
                data-testid="source-mode-combined"
                checked={sourceMode === 'COMBINED'}
                onChange={() => {
                  setSourceMode('COMBINED');
                  setWorkflowMode('NEW');
                  setUseHistoricalSources(true);
                  setCandidateRisks(JSON.parse(JSON.stringify(unitContext?.candidate_risks || [])));
                  setCalcPreview(null);
                }}
              />
              مستندات جديدة + بيانات سابقة معاً
            </label>
          </HoverTooltip>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2">
          {steps.map((s) => {
            const isCompleted = s.num < currentStep;
            const isCurrent = s.num === currentStep;

            return (
              <HoverTooltip key={s.num} title={`الخطوة ${s.num}: ${s.title}`} description={s.desc} className="block w-full">
                <div
                  onClick={() => {
                    setCurrentStep(s.num);
                    if (
                      s.num === 4 &&
                      candidateRisks.length === 0 &&
                      (currentSessionDocuments.length > 0 || visibleSourceChunks.length > 0) &&
                      !extractingFromDocs
                    ) {
                      handleExtractRisksFromUploadedDocs();
                    }
                    if (s.num === 5 && !calcPreview) {
                      handleRunPythonPreview();
                    }
                  }}
                  className={`p-3 rounded-xl border cursor-pointer transition-all h-full ${
                    isCurrent
                      ? 'border-[#006547] bg-emerald-50/70 dark:bg-emerald-950/50 shadow-xs'
                      : isCompleted
                        ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/30 dark:bg-emerald-950/20 text-emerald-950 dark:text-emerald-200'
                        : 'border-[#E5E3DE] dark:border-slate-700 bg-[#F8F8F6] dark:bg-slate-800 hover:border-[#006547]/40'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <div
                      className={`w-6 h-6 rounded-lg flex items-center justify-center text-xs font-bold tabular-nums shrink-0 ${
                        isCurrent
                          ? 'bg-[#006547] text-white'
                          : isCompleted
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {s.num}
                    </div>
                    <div className="text-xs font-bold text-[#09331F] dark:text-emerald-200 truncate">{s.title}</div>
                  </div>
                </div>
              </HoverTooltip>
            );
          })}
        </div>

        {/* Step Body */}
        <div className="mt-6 sm:mt-8 border-t border-[#E5E3DE] dark:border-slate-700 pt-5 sm:pt-6">
          {/* STEP 1: SELECT AUTHORIZED BUSINESS UNIT */}
          {currentStep === 1 && (
            <div className="space-y-4 max-w-2xl mx-auto">
              <CreateBusinessUnitModal
                isOpen={showAddUnitModal}
                onClose={() => setShowAddUnitModal(false)}
                existingUnitCodes={units.map((u) => u.code)}
                onUnitCreated={(newUnit) => {
                  setUnits((prev) => {
                    if (prev.some((u) => u.id === newUnit.id)) return prev;
                    return [...prev, newUnit];
                  });
                  handleSelectUnit(newUnit.id);
                }}
              />
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#F8F8F6] dark:bg-slate-800 p-3.5 rounded-xl border border-[#E5E3DE] dark:border-slate-700">
                <div className="flex items-center gap-1.5">
                  <h3 className="text-sm font-extrabold text-[#09331F] dark:text-emerald-200">
                    {t('الخطوة 1: حدد الوحدة التنظيمية المستهدفة', 'Step 1: Select Target Business Unit')}
                  </h3>
                  <InfoHint
                    title={t('اختيار وحدة العمل', 'Business Unit Selection')}
                    description="اختر من الإدارات المصرح بها أدناه أو أضف وحدة تنظيمية جديدة لبدء دورة التقييم."
                  />
                </div>
                <HoverTooltip title="إضافة وحدة جديدة" description="تسجيل وحدة تنظيمية أو إدارة جديدة وإتاحتها فوراً لإعداد التقييم.">
                  <button
                    type="button"
                    data-testid="wizard-add-unit-btn"
                    onClick={() => setShowAddUnitModal(true)}
                    className="min-h-9 px-3.5 py-1.5 rounded-xl bg-[#006547] hover:bg-[#09331F] text-white text-xs font-bold flex items-center gap-1.5 shadow-xs shrink-0 cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4 text-[#F79C1E]" />
                    <span>+ {t('وحدة أخرى', 'Add Unit')}</span>
                  </button>
                </HoverTooltip>
              </div>

              {unitFileCrudNotice && (
                <div
                  className={`p-3 rounded-xl border text-xs font-bold flex items-center justify-between ${
                    unitFileCrudNotice.type === 'success'
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                      : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200'
                  }`}
                >
                  <span>{unitFileCrudNotice.text}</span>
                  <button type="button" onClick={() => setUnitFileCrudNotice(null)} className="text-[11px] underline cursor-pointer">
                    {t('إغلاق', 'Close')}
                  </button>
                </div>
              )}

              {unitsLoading ? (
                <div className="p-6 text-center text-xs text-slate-600 dark:text-slate-300">
                  {t('جارٍ تحميل الوحدات المصرح بها...', 'Loading authorized business units...')}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {units.map((bu) => (
                    <label
                      key={bu.id}
                      className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border cursor-pointer transition-all ${
                        selectedBU === bu.id
                          ? 'border-[#006547] bg-emerald-50/60 dark:bg-emerald-950/40 ring-1 ring-[#006547]/40'
                          : 'border-[#DCDAD5] dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:border-[#006547]/40'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <input
                          type="radio"
                          name="bu"
                          checked={selectedBU === bu.id}
                          onChange={() => handleSelectUnit(bu.id)}
                          className="mt-1 text-[#006547] focus:ring-[#006547]"
                        />
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-extrabold text-[#09331F] dark:text-emerald-200">{bu.name_ar}</span>
                            {(bu.has_stored_files || (bu.documents_count ?? 0) > 0) ? (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-[#006547] dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                {t(`ملفات محفوظة (${bu.documents_count ?? 0})`, `Stored Files (${bu.documents_count ?? 0})`)}
                              </span>
                            ) : (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                                {t('يلزم رفع ملفات', 'Upload Required')}
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                            {bu.code} · {bu.id}
                          </div>
                          <div className="text-[11px] text-slate-700 dark:text-slate-300 mt-1">{bu.description}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right sm:text-left space-y-0.5 tabular-nums">
                          <span className="inline-block text-[11px] font-bold text-[#006547] dark:text-emerald-400">
                            {t('المخاطر المسجلة:', 'Risks:')} {bu.total_risks_count || 0}
                          </span>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400">
                            {bu.latest_version_badge_ar}
                          </div>
                        </div>
                        <div
                          className="flex items-center gap-1"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                          }}
                        >
                          <button
                            type="button"
                            data-testid={`wizard-edit-unit-${bu.id}`}
                            title={t('تعديل بيانات الوحدة', 'Edit unit')}
                            onClick={() => {
                              setEditUnitDraft({
                                name_ar: bu.name_ar || '',
                                name_en: bu.name_en || '',
                                code: bu.code || '',
                                description: bu.description || '',
                              });
                              setEditUnitModal(bu);
                            }}
                            className="p-1.5 rounded-lg bg-[#F8F8F6] dark:bg-slate-900 hover:bg-[#006547] text-[#09331F] dark:text-emerald-300 hover:text-white border border-[#DCDAD5] dark:border-slate-600 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            data-testid={`wizard-delete-unit-${bu.id}`}
                            title={t('حذف الوحدة', 'Delete unit')}
                            onClick={() => setDeleteUnitConfirm(bu)}
                            className="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-600 text-rose-700 dark:text-rose-300 hover:text-white border border-rose-200 dark:border-rose-800 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </label>
                  ))}
                </div>
              )}

              {/* Workflow Mode Selection Cards (Phase 3A) */}
              <div className="bg-[#F8F8F6] dark:bg-slate-800/80 p-4 sm:p-5 rounded-2xl border border-[#E5E3DE] dark:border-slate-700 space-y-4 mt-6">
                <div className="text-xs font-bold text-[#09331F] dark:text-emerald-200 flex items-center justify-between flex-wrap gap-2">
                  <span>{t('اختر نمط جلسة التقييم (Workflow Mode):', 'Select Workflow Mode:')}</span>
                  {sessionId && (
                    <span className="text-[11px] text-[#006547] dark:text-emerald-400 font-mono tabular-nums">
                      {t('جلسة جارية:', 'Active session:')} {sessionId} ({workflowMode === 'NEW' ? t('تقييم جديد', 'New') : t('تحديث معتمد', 'Update')})
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {/* Option 1: New RCSA (New Docs Only) */}
                  <HoverTooltip
                    title="تقييم جديد من الصفر"
                    description="بدء تقييم جديد اعتماداً على المستندات والأدلة المرفوعة حديثاً دون استيراد مخاطر سابقة."
                    className="block w-full"
                  >
                    <div
                      data-testid="card-mode-new-docs"
                      onClick={() => {
                        setWorkflowMode('NEW');
                        setSourceMode('NEW_DOCS');
                        setUseHistoricalSources(false);
                        handleStartSession('NEW', undefined, 'NEW_DOCS');
                      }}
                      className={`p-3.5 rounded-xl border cursor-pointer transition-all h-full ${
                        sourceMode === 'NEW_DOCS'
                          ? 'border-[#006547] bg-white dark:bg-slate-900 ring-1 ring-[#006547]/40 shadow-xs'
                          : 'border-[#DCDAD5] dark:border-slate-700 bg-white dark:bg-slate-900/70 hover:border-[#006547]/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div className="w-4 h-4 rounded-full border-2 border-[#006547] flex items-center justify-center shrink-0">
                            {sourceMode === 'NEW_DOCS' && (
                              <div className="w-2 h-2 rounded-full bg-[#006547]" />
                            )}
                          </div>
                          <span className="text-xs font-bold text-[#09331F] dark:text-emerald-200">
                            {t('مستندات جديدة فقط', 'New Documents Only')}
                          </span>
                        </div>
                        <span className="text-[10px] text-sky-800 dark:text-sky-400 font-bold shrink-0">{t('بداية نظيفة', 'Clean Start')}</span>
                      </div>
                    </div>
                  </HoverTooltip>

                  {/* Option 2: Update Existing Approved RCSA */}
                  <HoverTooltip
                    title="تحديث تقييم سابق معتمد"
                    description="استيراد مخاطر وضوابط النسخة المعتمدة وسجل الحوادث والتفتيش مع إبقاء النسخة الأصلية غير قابلة للتغيير."
                    className="block w-full"
                  >
                    <div
                      data-testid="card-mode-historical"
                      onClick={() => {
                        setWorkflowMode('UPDATE');
                        setSourceMode('HISTORICAL');
                        setUseHistoricalSources(true);
                        handleStartSession('UPDATE', undefined, 'HISTORICAL');
                      }}
                      className={`p-3.5 rounded-xl border cursor-pointer transition-all h-full ${
                        sourceMode === 'HISTORICAL'
                          ? 'border-[#006547] bg-white dark:bg-slate-900 ring-1 ring-[#006547]/40 shadow-xs'
                          : 'border-[#DCDAD5] dark:border-slate-700 bg-white dark:bg-slate-900/70 hover:border-[#006547]/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div className="w-4 h-4 rounded-full border-2 border-[#006547] flex items-center justify-center shrink-0">
                            {sourceMode === 'HISTORICAL' && (
                              <div className="w-2 h-2 rounded-full bg-[#006547]" />
                            )}
                          </div>
                          <span className="text-xs font-bold text-[#09331F] dark:text-emerald-200">
                            {t('الاستعانة ببيانات سابقة', 'Historical Data')}
                          </span>
                        </div>
                        <span className="text-[10px] text-[#006547] dark:text-emerald-400 font-bold shrink-0">{t('تحديث دوري', 'Periodic Update')}</span>
                      </div>

                      {(sourceMode === 'HISTORICAL' || sourceMode === 'COMBINED') && unitApprovedAssessments.length > 0 && (
                        <div
                          className="mt-3 pt-2.5 border-t border-[#E5E3DE] dark:border-slate-700"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <label className="block text-[10px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                            {t('التقييم المعتمد المرجعي:', 'Reference Approved Assessment:')}
                          </label>
                          <select
                            value={baseAssessmentId}
                            onChange={(e) => {
                              if (e.target.value === 'OTHER') return;
                              const newBaseId = e.target.value;
                              setBaseAssessmentId(newBaseId);
                              handleStartSession(sourceMode === 'COMBINED' ? 'NEW' : 'UPDATE', newBaseId, sourceMode);
                            }}
                            className="w-full min-h-9 px-2.5 py-1 text-xs font-bold border border-[#DCDAD5] dark:border-slate-700 rounded-xl bg-[#F8F8F6] dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#006547]"
                          >
                            {unitApprovedAssessments.map((a: any) => (
                              <option key={a.id} value={a.id}>
                                {a.timestamps?.primary_version_label_ar || a.title_ar || a.title} ({a.version_number})
                              </option>
                            ))}
                            <option value="OTHER">{t('أخرى', 'Other')}</option>
                          </select>
                        </div>
                      )}
                    </div>
                  </HoverTooltip>

                  {/* Option 3: Combined Dual-Source (New Documents + Historical Unit Data Together) */}
                  <HoverTooltip
                    title="مصدر مزدوج (جديد + سابق)"
                    description="الجمع بين رفع مستندات جديدة والاستعانة بمخاطر الوحدة السابقة وسجلات الحوادث والتفتيش في تقييم واحد متكامل."
                    className="block w-full"
                  >
                    <div
                      data-testid="card-mode-combined"
                      onClick={() => {
                        setWorkflowMode('NEW');
                        setSourceMode('COMBINED');
                        setUseHistoricalSources(true);
                        handleStartSession('NEW', undefined, 'COMBINED');
                      }}
                      className={`p-3.5 rounded-xl border cursor-pointer transition-all h-full ${
                        sourceMode === 'COMBINED'
                          ? 'border-[#006547] bg-white dark:bg-slate-900 ring-1 ring-[#006547]/40 shadow-xs'
                          : 'border-[#DCDAD5] dark:border-slate-700 bg-white dark:bg-slate-900/70 hover:border-[#006547]/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div className="w-4 h-4 rounded-full border-2 border-[#006547] flex items-center justify-center shrink-0">
                            {sourceMode === 'COMBINED' && (
                              <div className="w-2 h-2 rounded-full bg-[#006547]" />
                            )}
                          </div>
                          <span className="text-xs font-bold text-[#09331F] dark:text-emerald-200">
                            {t('جديد + بيانات سابقة معاً', 'Combined Sources')}
                          </span>
                        </div>
                        <span className="text-[10px] text-amber-800 dark:text-amber-300 font-bold shrink-0">{t('مصدر مزدوج', 'Dual-Source')}</span>
                      </div>
                    </div>
                  </HoverTooltip>
                </div>

                {/* Active session resumption banner if exists and not currently selected */}
                {activeSession && activeSession.id !== sessionId && (
                  <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 rounded-xl text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-amber-950 dark:text-amber-200">
                    <div className="flex items-center gap-2">
                      <HelpCircle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                      <span>
                        {t('توجد جلسة عمل نشطة سابقة لهذه الوحدة:', 'An active previous session exists:')}{' '}
                        <strong>{activeSession.session_title}</strong>
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleResumeActiveSession(activeSession)}
                      className="min-h-8 px-3 py-1 bg-amber-700 hover:bg-amber-800 text-white rounded-lg text-xs font-bold cursor-pointer"
                    >
                      {t('استئناف الجلسة السابقة', 'Resume Previous Session')}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* STEP 2: SUPPORTING DOCUMENTS & REAL UPLOAD */}
          {currentStep === 2 && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-extrabold text-[#09331F] dark:text-emerald-200">
                    {t('الخطوة 2: المستندات والأدلة الداعمة لوحدة', 'Step 2: Supporting Documents & Evidence for')} (
                    {unitContext?.unit?.name_ar || selectedBU})
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    {t('استعرض المستندات المرجعية المسجلة للوحدة أو ارفع ملفات أو صور داعمة جديدة (SOP، تقارير تفتيش، سجلات حوادث، صور جداول).', 'Review registered references or upload new documents/images (SOPs, audit reports, incident logs, table screenshots).')}
                  </p>
                </div>
              </div>

              {/* Two-Unit-Type Guidance Banner */}
              {isType1Unit ? (
                <div
                  data-testid="type1-stored-files-banner"
                  className="p-3.5 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-emerald-950 dark:text-emerald-200"
                >
                  <div className="flex items-center gap-2 font-bold">
                    <FolderOpen className="w-4 h-4 text-[#006547] dark:text-emerald-400 shrink-0" />
                    <span>
                      {t(
                        `وحدة بملفات محفوظة (${allUnitDocs.length}): يمكنك العمل بالملفات المخزنة للوحدة مباشرة أو رفع ملفات إضافية معها.`,
                        `Stored-Files Unit (${allUnitDocs.length}): Work directly with stored files or upload additional files alongside them.`
                      )}
                    </span>
                  </div>
                  {allUnitDocs.some((d: any) => !uploadedInSession.includes(d.id)) && (
                    <button
                      type="button"
                      onClick={() => {
                        hasManualDocEditRef.current = false;
                        syncUploadedDocsToSession(allUnitDocs.map((d: any) => d.id));
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#006547] text-white text-[11px] font-bold hover:bg-[#09331F] cursor-pointer shrink-0"
                    >
                      {t(`تضمين كافة الملفات المحفوظة (${allUnitDocs.length})`, `Include All Stored Files (${allUnitDocs.length})`)}
                    </button>
                  )}
                </div>
              ) : (
                <div
                  data-testid="type2-upload-required-banner"
                  className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-xs flex items-center gap-2 font-bold text-amber-950 dark:text-amber-200"
                >
                  <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                  <span>
                    {t(
                      'وحدة بدون ملفات محفوظة مسبقاً — يلزم رفع الملفات الداعمة (SOP أو مستندات تشغيلية) التي سيتم الاعتماد عليها لاستخراج المخاطر.',
                      'Unit without stored files — you must upload supporting files (SOP or operational documents) to base risk extraction on.'
                    )}
                  </span>
                </div>
              )}

              {unitFileCrudNotice && (
                <div
                  className={`p-3 rounded-xl border text-xs font-bold flex items-center justify-between ${
                    unitFileCrudNotice.type === 'success'
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                      : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200'
                  }`}
                >
                  <span>{unitFileCrudNotice.text}</span>
                  <button type="button" onClick={() => setUnitFileCrudNotice(null)} className="text-[11px] underline cursor-pointer">
                    {t('إغلاق', 'Close')}
                  </button>
                </div>
              )}

              {/* AI Agent Cross-Workflow Bridge Banner (Phase 3A) */}
              <div className="bg-emerald-50/70 dark:bg-emerald-950/40 p-4 rounded-2xl border border-[#006547]/30 dark:border-emerald-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-[#006547] text-[#F79C1E] flex items-center justify-center shrink-0">
                    <Bot className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-[#09331F] dark:text-emerald-200">
                      {t('ORIS AI — نظام الذكاء الاصطناعي لتحليل وتقييم المخاطر التشغيلية والضوابط الرقابية', 'ORIS AI — Operational Risk Intelligence System')}
                    </div>
                    <div className="text-[11px] text-slate-700 dark:text-slate-300">
                      {t('يمكنك الانتقال لفحص ومطابقة المستندات المرفوعة مع كشف ESG وقاعدة الحوادث ضمن نفس الجلسة والعودة دون فقدان أي بيانات.', 'Analyze uploaded files against ESG and incident logs in the same session without losing state.')}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (sessionId) {
                      syncSessionToServer(candidateRisks, currentStep);
                    }
                    onNavigate?.({
                      page: 'agent',
                      unitId: selectedBU,
                      sessionId: sessionId || undefined,
                      mode: workflowMode,
                    });
                  }}
                  className="min-h-10 px-4 py-2 rounded-xl bg-[#006547] text-white hover:bg-[#09331F] text-xs font-bold flex items-center gap-1.5 shadow-xs shrink-0 cursor-pointer whitespace-nowrap"
                >
                  <span>{t('الانتقال إلى ORIS AI', 'Open ORIS AI')}</span>
                  {isRtl ? <ArrowLeft className="w-3.5 h-3.5" /> : <ArrowRight className="w-3.5 h-3.5" />}
                </button>
              </div>

              {/* Upload New Supporting Document Card (with Image Drag-and-Drop) */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const file = e.dataTransfer.files?.[0];
                  if (file) {
                    setSelectedFile(file);
                    if (!docTitleAr.trim()) setDocTitleAr(file.name.replace(/\.[^/.]+$/, ''));
                  }
                }}
                className="bg-[#F8F8F6] dark:bg-slate-800/80 p-4 sm:p-5 rounded-2xl border border-[#E5E3DE] dark:border-slate-700 space-y-4"
              >
                <div className="text-xs font-bold text-[#09331F] dark:text-emerald-300 flex items-center gap-2">
                  <UploadCloud className="w-4 h-4 text-[#006547] dark:text-emerald-400" />
                  <span>
                    {t(
                      'رفع مستند أو صورة جديدة (أو اسحب وأفلت الملف هنا) وربطه بالوحدة',
                      'Upload a new document or image (or drag & drop here)'
                    )}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-800 dark:text-slate-200 mb-1">
                      {t('تصنيف المستند:', 'Document Type:')}
                    </label>
                    <select
                      value={docType}
                      onChange={(e) => setDocType(e.target.value)}
                      className="w-full min-h-10 rounded-xl bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-700 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
                    >
                      <option value="SOP">إجراءات العمل القياسية (SOP)</option>
                      <option value="AUDIT_REPORT">تقرير التفتيش والمراجعة الداخلية</option>
                      <option value="INCIDENT_LOG">سجل أحداث الخسائر والحوادث التشغيلية</option>
                      <option value="PREVIOUS_RCSA">سجل تقييم مخاطر سابق (RCSA)</option>
                      <option value="OTHER">أخرى</option>
                    </select>
                    {docType === 'OTHER' && (
                      <input
                        type="text"
                        value={customDocTypeLabel}
                        onChange={(e) => setCustomDocTypeLabel(e.target.value)}
                        placeholder="حدد نوع المستند (أخرى)..."
                        className="w-full min-h-9 mt-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 px-2.5 py-1 text-xs text-slate-900 dark:text-slate-100"
                      />
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-800 dark:text-slate-200 mb-1">
                      {t('عنوان المستند (بالعربية):', 'Document Title:')}
                    </label>
                    <input
                      type="text"
                      value={docTitleAr}
                      onChange={(e) => setDocTitleAr(e.target.value)}
                      placeholder={t('مثال: دليل إجراءات المراجعة المستندية المحدث', 'e.g. Updated Operations Procedure')}
                      className="w-full min-h-10 rounded-xl bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-700 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-800 dark:text-slate-200 mb-1">
                      {t(
                        'اختر الملف أو الصورة (PNG, JPG, WEBP, GIF, HEIC, PDF, Word, Excel):',
                        'Select File or Image (PNG, JPG, WEBP, GIF, HEIC, PDF, Word, Excel):'
                      )}
                    </label>
                    <input
                      type="file"
                      accept="image/*,.png,.jpg,.jpeg,.webp,.bmp,.tif,.tiff,.gif,.jfif,.avif,.heic,.heif,.txt,.csv,.pdf,.docx,.xlsx,.pptx,.json,.xml"
                      onChange={handleFileSelection}
                      className="w-full min-h-10 rounded-xl bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-700 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-200 file:me-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:bg-[#006547] file:text-white file:text-[11px] file:font-bold"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="text-[11px] text-slate-600 dark:text-slate-400">
                    {t(
                      'يدعم الصور حتى 16 ميجابايت والمستندات حتى 6 ميجابايت مع استخراج النصوص والجداول تلقائياً.',
                      'Supports images up to 16 MB and documents up to 6 MB with automatic text & table extraction.'
                    )}
                  </span>
                  <button
                    type="button"
                    disabled={!selectedFile || uploadingDoc}
                    onClick={handleUploadSupportingDocument}
                    className="min-h-10 px-4 py-2 rounded-xl bg-[#006547] hover:bg-[#09331F] text-white text-xs font-bold disabled:opacity-40 flex items-center gap-1.5 cursor-pointer"
                  >
                    <UploadCloud className="w-4 h-4 text-[#F79C1E]" />
                    <span>
                      {uploadingDoc
                        ? 'جارٍ حفظ المستند...'
                        : 'رفع وتسجيل المستند في قاعدة البيانات'}
                    </span>
                  </button>
                </div>

                {uploadNotice && (
                  <div
                    className={`p-3 rounded-xl border text-xs font-bold ${
                      uploadNotice.type === 'success'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : uploadNotice.type === 'warning'
                          ? 'bg-amber-50 border-amber-200 text-amber-900'
                          : 'bg-rose-50 border-rose-200 text-rose-900'
                    }`}
                  >
                    {uploadNotice.text}
                  </div>
                )}
              </div>

              {/* Registered & Uploaded Unit Documents (Select, Edit, Delete) */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="text-xs font-bold text-[#09331F] dark:text-emerald-200 tabular-nums">
                    {t('ملفات الوحدة المرفوعة والمحفوظة', 'Unit Stored & Uploaded Documents')} ({allUnitDocs.length} · {t('المختار للتقييم:', 'Active in Session:')} {currentSessionDocuments.length})
                  </div>
                </div>
                {allUnitDocs.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {allUnitDocs.map((doc: any) => {
                      const isVisionProcessed =
                        doc.extraction_method === 'VISION_MULTIMODAL' ||
                        doc.extraction_method === 'HYBRID_TEXT_PLUS_VISION';
                      const isReanalyzing = reanalyzingDocId === doc.id;
                      const isIncluded = uploadedInSession.includes(doc.id) || (activeSession?.uploaded_document_ids || []).includes(doc.id);
                      return (
                        <div
                          key={doc.id}
                          className={`p-3.5 rounded-xl border flex flex-col justify-between gap-2.5 transition-colors ${
                            isIncluded
                              ? 'bg-emerald-50/50 dark:bg-emerald-950/30 border-[#006547]/60'
                              : 'bg-[#F8F8F6] dark:bg-slate-800 border-[#E5E3DE] dark:border-slate-700'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="space-y-1 min-w-0">
                              <div className="flex items-center gap-2">
                                <input
                                  type="checkbox"
                                  checked={isIncluded}
                                  onChange={() => handleToggleUnitDocInSession(doc.id)}
                                  aria-label={t(`تضمين الملف ${doc.title_ar}`, `Include ${doc.title_ar}`)}
                                  className="rounded border-slate-400 text-[#006547] focus:ring-[#006547] cursor-pointer"
                                />
                                <FileText className="w-4 h-4 text-[#006547] dark:text-emerald-400 shrink-0" />
                                <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">{doc.title_ar}</span>
                              </div>
                              <div className="text-[10px] text-slate-600 dark:text-slate-400 font-mono truncate">
                                {doc.doc_type} · {doc.original_filename}
                              </div>
                              <div className="text-[10px] text-slate-600 dark:text-slate-400 tabular-nums flex items-center gap-1.5 flex-wrap">
                                <span>{doc.uploaded_at_ar}</span>
                                <span>· {t('المقاطع:', 'Chunks:')} {doc.chunks_count}</span>
                                {Number(doc.table_count || 0) > 0 && (
                                  <span className="font-bold text-[#006547] dark:text-emerald-400">· {t('جداول:', 'Tables:')} {doc.table_count}</span>
                                )}
                                {isVisionProcessed && (
                                  <span className="font-bold text-[#9A5B00] dark:text-amber-300">· {t('قراءة بصرية', 'Visual Read')}</span>
                                )}
                              </div>
                            </div>
                            <span
                              className={`text-[11px] font-bold shrink-0 ${
                                doc.parse_status?.includes('MANUAL_EXTRACT_REQUIRED')
                                  ? 'text-amber-800 dark:text-amber-300'
                                  : isIncluded
                                    ? 'text-[#006547] dark:text-emerald-400'
                                    : 'text-slate-500'
                              }`}
                            >
                              {doc.parse_status?.includes('MANUAL_EXTRACT_REQUIRED')
                                ? t('يتطلب فحص بصري', 'Needs Inspection')
                                : isIncluded
                                  ? t('مشمول بالتقييم', 'Included')
                                  : t('غير مشمول', 'Excluded')}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-[#E5E3DE] dark:border-slate-700 flex-wrap">
                            <button
                              type="button"
                              disabled={isReanalyzing}
                              onClick={() => handleReanalyzeDocumentVision(doc.id, doc.title_ar)}
                              className="px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/50 border border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-200 font-bold text-[10px] flex items-center gap-1 cursor-pointer disabled:opacity-40"
                            >
                              <Sparkles className="w-3 h-3 text-amber-700 dark:text-amber-400" />
                              <span>{isReanalyzing ? t('جارٍ المسح...', 'Scanning...') : t('تحليل بصري', 'Vision Scan')}</span>
                            </button>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                data-testid={`wizard-edit-file-${doc.id}`}
                                onClick={() => {
                                  setEditFileDraft({
                                    filename: doc.original_filename || doc.title_ar || '',
                                    file_type: doc.doc_type || 'SOP',
                                    unit_id: selectedBU,
                                  });
                                  setEditFileModal(doc);
                                }}
                                className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 hover:bg-[#006547] text-[#09331F] dark:text-emerald-200 hover:text-white border border-[#DCDAD5] dark:border-slate-600 font-bold text-[10px] inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>{t('تعديل', 'Edit')}</span>
                              </button>
                              <button
                                type="button"
                                data-testid={`wizard-delete-file-${doc.id}`}
                                onClick={() => setDeleteFileConfirm(doc)}
                                className="px-2 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-600 text-rose-700 dark:text-rose-200 hover:text-white border border-rose-200 dark:border-rose-800 font-bold text-[10px] inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>{t('حذف', 'Delete')}</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs font-bold text-amber-900 dark:text-amber-200">
                    {t('لا توجد ملفات محفوظة لهذه الوحدة — يرجى رفع ملف من النموذج أعلاه للبدء.', 'No files stored for this unit — please upload a file above to continue.')}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* STEP 3: SOURCE & EXTRACTION PREVIEW */}
          {currentStep === 3 && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-extrabold text-[#09331F] dark:text-emerald-200">
                    {t('الخطوة 3: معاينة المقاطع النصية المستخرجة والسجلات المرجعية', 'Step 3: Extracted Chunks & Reference Logs')} (
                    {unitContext?.unit?.name_ar})
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    {t('تمييز واضح بين المقاطع النصية الخام المستخرجة من المستندات وبين سجلات الحوادث والتفتيش والمخاطر المهيكلة.', 'Extracted document text segments alongside structured incidents and audit findings.')}
                  </p>
                </div>
                {unitContext?.source_coverage && (
                  <span className="text-xs font-bold text-[#006547] dark:text-emerald-400">
                    {t('تغطية المصادر:', 'Source coverage:')}{' '}
                    {unitContext.source_coverage.status === 'complete'
                      ? t('مكتملة', 'Complete')
                      : unitContext.source_coverage.status === 'partial'
                        ? t('جزئية', 'Partial')
                        : t('غير مسجلة', 'None')}
                  </span>
                )}
              </div>

              {useHistoricalSources && unitContext?.source_coverage?.notes_ar && (
                <div className="p-3.5 rounded-xl bg-[#F8F8F6] dark:bg-slate-800 border border-[#E5E3DE] dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200">
                  <span className="font-bold text-[#09331F] dark:text-emerald-300">{t('ملاحظة التغطية المرجعية:', 'Coverage Note:')} </span>
                  {unitContext.source_coverage.notes_ar}
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Raw Extracted SOP & Document Chunks */}
                <div className="bg-[#F8F8F6] dark:bg-slate-800 p-4 rounded-2xl border border-[#E5E3DE] dark:border-slate-700 space-y-3">
                  <div className="text-xs font-bold text-[#09331F] dark:text-emerald-200 flex items-center justify-between flex-wrap gap-2">
                    <span>{t('المقاطع المستخرجة من الملفات المختارة', 'Extracted File Segments')}</span>
                    <div className="flex items-center gap-2">
                      {(currentSessionDocuments.length > 0 || visibleSourceChunks.length > 0) && (
                        <button
                          type="button"
                          data-testid="extract-from-docs-step3-btn"
                          disabled={extractingFromDocs}
                          onClick={() => handleExtractRisksFromUploadedDocs({ navigateToStep4: true })}
                          className="min-h-8 px-3 py-1 rounded-lg bg-[#006547] hover:bg-[#09331F] text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-[#F79C1E]" />
                          <span>
                            {extractingFromDocs
                              ? t('جارٍ الاستخراج...', 'Extracting...')
                              : t('استخراج المخاطر من الملفات', 'Extract Risks from Files')}
                          </span>
                        </button>
                      )}
                      <span className="font-mono text-[11px] text-[#006547] dark:text-emerald-400 tabular-nums">
                        {visibleSourceChunks.length}
                      </span>
                    </div>
                  </div>
                  <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                    {visibleSourceChunks.map((chunk: any) => (
                      <div
                        key={chunk.chunk_id}
                        className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-700 text-xs space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2 text-[10px] font-bold text-[#006547] dark:text-emerald-400 flex-wrap">
                          <span>
                            {chunk.sop_title_ar} — ({chunk.section_ref})
                          </span>
                          <div className="flex items-center gap-1.5">
                            {chunk.chunk_kind === 'TABLE' && (
                              <span className="text-[10px] font-extrabold text-[#09331F] dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-1.5 py-0.5 rounded">
                                {t('جدول مهيكل', 'Table')}
                              </span>
                            )}
                            {chunk.chunk_kind === 'VISION_OCR' && (
                              <span className="text-[10px] font-extrabold text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 px-1.5 py-0.5 rounded">
                                {t('قراءة بصرية', 'Visual Read')}
                              </span>
                            )}
                            <span className="font-mono tabular-nums">{chunk.chunk_id}</span>
                          </div>
                        </div>
                        <RichChunkContent text={chunk.text_ar} />
                      </div>
                    ))}
                    {visibleSourceChunks.length === 0 && (
                      <div className="text-xs text-slate-600 dark:text-slate-400 p-3">
                        {t('لا توجد مقاطع نصية مستخرجة لهذه الوحدة حالياً.', 'No extracted chunks available yet.')}
                      </div>
                    )}
                  </div>
                </div>

                {/* Historical Incidents & Audit Findings */}
                <div className="bg-[#F8F8F6] dark:bg-slate-800 p-4 rounded-2xl border border-[#E5E3DE] dark:border-slate-700 space-y-3">
                  <div className="text-xs font-bold text-[#09331F] dark:text-emerald-200 flex items-center justify-between">
                    <span>{t('سجلات الحوادث والتفتيش السابقة', 'Incidents & Audit Findings')}</span>
                    <span className="font-mono text-[11px] text-slate-700 dark:text-slate-300 tabular-nums">
                      {visibleIncidents.length} · {visibleFindings.length}
                    </span>
                  </div>
                  <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                    {visibleIncidents.map((inc: any) => (
                      <div
                        key={inc.incident_id}
                        className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-700 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between text-[10px] font-bold text-rose-800 dark:text-rose-400">
                          <span>
                            ({inc.incident_id}): {inc.title_ar}
                          </span>
                          <span className="font-mono tabular-nums">
                            {inc.financial_loss_egp !== null
                              ? `${Number(inc.financial_loss_egp).toLocaleString()} ج.م`
                              : t('بدون خسارة مباشرة', 'No direct loss')}
                          </span>
                        </div>
                        <p className="text-slate-700 dark:text-slate-300 text-[11px]">{inc.cause_ar}</p>
                      </div>
                    ))}
                    {visibleFindings.map((af: any) => (
                      <div
                        key={af.finding_id}
                        className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-700 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between text-[10px] font-bold text-amber-900 dark:text-amber-300">
                          <span>
                            ({af.finding_id}): {af.title_ar}
                          </span>
                          <span className="font-mono">{af.severity}</span>
                        </div>
                        <p className="text-slate-700 dark:text-slate-300 text-[11px]">{af.finding_ar}</p>
                      </div>
                    ))}
                    {visibleIncidents.length + visibleFindings.length === 0 && (
                      <div className="text-xs text-slate-600 dark:text-slate-400 p-3">
                        {t('لا توجد حوادث أو ملاحظات تفتيش مسجلة لهذه الوحدة.', 'No incidents or audit findings recorded.')}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 4: MISSING-DATA COMPLETION & CANDIDATE RISK EDITING */}
          {currentStep === 4 && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-extrabold text-[#09331F] dark:text-emerald-200 tabular-nums">
                    {t(`الخطوة 4: استيفاء المدخلات الناقصة ومراجعة المخاطر والضوابط المرشحة (${candidateRisks.length})`, `Step 4: Complete Missing Inputs & Review Candidate Risks (${candidateRisks.length})`)}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    {t('يتم تمييز الحقول المفقودة التي تمنع الحساب المنهجي، ويمكنك استيفاؤها أو إضافة مخاطرة جديدة قبل تشغيل محرك الحساب.', 'Complete missing financial or control fields before running the calculation engine.')}
                  </p>
                </div>

                <div className="flex items-center gap-2 flex-wrap shrink-0">
                  {(currentSessionDocuments.length > 0 || visibleSourceChunks.length > 0) && (
                    <button
                      type="button"
                      data-testid="extract-from-docs-step4-btn"
                      disabled={extractingFromDocs}
                      onClick={() => handleExtractRisksFromUploadedDocs()}
                      className="min-h-10 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>
                        {extractingFromDocs
                          ? t('جارٍ الاستخراج من الملفات...', 'Extracting...')
                          : t('استخراج من الملفات المرفوعة', 'Extract from Uploaded Files')}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleAddCandidateRisk}
                    className="min-h-10 px-3.5 py-2 rounded-xl bg-[#006547] hover:bg-[#09331F] text-white text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4 text-[#F79C1E]" />
                    <span>{t('إضافة مخاطرة جديدة للوحدة', 'Add New Risk')}</span>
                  </button>
                </div>
              </div>

              {extractNotice && (
                <div
                  className={`p-3 rounded-xl border text-xs font-bold ${
                    extractNotice.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-200'
                      : extractNotice.type === 'warning'
                        ? 'bg-amber-50 border-amber-200 text-amber-900 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-200'
                        : 'bg-rose-50 border-rose-200 text-rose-900 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-200'
                  }`}
                >
                  {extractNotice.text}
                </div>
              )}

              {extractingFromDocs && candidateRisks.length === 0 ? (
                <div className="p-8 rounded-2xl bg-[#F8F8F6] dark:bg-slate-800 border border-[#E5E3DE] dark:border-slate-700 text-center space-y-2 text-xs text-slate-700 dark:text-slate-200">
                  <div className="w-7 h-7 border-3 border-[#006547] border-t-transparent rounded-full animate-spin mx-auto" />
                  <div className="font-bold">
                    {t('جارٍ تحليل الملفات المرفوعة واستخراج المخاطر والضوابط الرقابية...', 'Analyzing uploaded files and extracting risks & controls...')}
                  </div>
                </div>
              ) : candidateRisks.length === 0 ? (
                <div className="p-6 rounded-2xl bg-[#F8F8F6] dark:bg-slate-800 border border-[#E5E3DE] dark:border-slate-700 text-center space-y-3">
                  <AlertTriangle className="w-7 h-7 text-amber-700 dark:text-amber-400 mx-auto" />
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    {currentSessionDocuments.length > 0 || visibleSourceChunks.length > 0
                      ? t('الملفات المرفوعة جاهزة لاستخراج المخاطر والضوابط تلقائياً.', 'Uploaded files are ready for automatic risk & control extraction.')
                      : t('لا توجد مخاطر مرجعية مسجلة مسبقاً لوحدة', 'No prior risks recorded for') + ` (${unitContext?.unit?.name_ar}).`}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    {currentSessionDocuments.length > 0 || visibleSourceChunks.length > 0
                      ? t('اضغط على «استخراج من الملفات المرفوعة» لتوليد المخاطر والضوابط من ملف الـ SOP فقط، أو أضف مخاطرة يدوياً.', 'Click "Extract from Uploaded Files" to extract risks & controls strictly from your uploaded SOP, or add a risk manually.')
                      : t('اضغط على «إضافة مخاطرة جديدة للوحدة» لإدراج مخاطرة وضوابطها واستيفاء قيم الخسارة الفردية والتكرار.', 'Click "Add New Risk" to insert a risk and complete its financial inputs.')}
                  </p>
                  <div className="flex items-center justify-center gap-2 flex-wrap">
                    {(currentSessionDocuments.length > 0 || visibleSourceChunks.length > 0) && (
                      <button
                        type="button"
                        data-testid="extract-from-docs-empty-btn"
                        disabled={extractingFromDocs}
                        onClick={() => handleExtractRisksFromUploadedDocs()}
                        className="min-h-10 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Sparkles className="w-4 h-4" />
                        <span>{t('استخراج المخاطر والضوابط من الملفات المرفوعة', 'Extract Risks & Controls from Uploaded Files')}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleAddCandidateRisk}
                      className="min-h-10 px-4 py-2 rounded-xl bg-[#006547] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-4 h-4 text-[#F79C1E]" />
                      <span>{t('إضافة مخاطرة أولى الآن', 'Add First Risk')}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {candidateRisks.map((risk, rIdx) => {
                    const isLossMissing =
                      risk.expected_loss_egp === null ||
                      risk.expected_loss_egp === undefined ||
                      risk.expected_loss_egp === '';
                    const isFreqMissing =
                      risk.frequency_score === null ||
                      risk.frequency_score === undefined ||
                      risk.frequency_score === '';
                    const confidencePct = risk.confidence_score_pct !== undefined && risk.confidence_score_pct !== null
                      ? Math.max(40, Math.min(99, Math.round(Number(risk.confidence_score_pct))))
                      : null;
                    const isSuspected =
                      risk.confidence_level === 'SUSPECTED' || (confidencePct !== null && confidencePct < 75);

                    return (
                      <div
                        key={risk.risk_id}
                        data-testid={`guided-candidate-card-${rIdx + 1}`}
                        className="p-4 rounded-2xl bg-[#F8F8F6] dark:bg-slate-800 border border-[#E5E3DE] dark:border-slate-700 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E5E3DE] dark:border-slate-700">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-xs font-bold text-[#09331F] dark:text-emerald-200 bg-white dark:bg-slate-900 px-2.5 py-0.5 rounded border border-[#DCDAD5] dark:border-slate-700 tabular-nums">
                              {risk.risk_id}
                            </span>
                            {confidencePct !== null && (
                              <span
                                data-testid={`guided-confidence-${rIdx + 1}`}
                                className={`text-[11px] font-extrabold px-2 py-0.5 rounded border tabular-nums ${
                                  isSuspected
                                    ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 border-amber-300 dark:border-amber-700'
                                    : 'bg-emerald-50 dark:bg-emerald-950/60 text-[#006547] dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                                }`}
                              >
                                {isSuspected ? t('مشتبه فيه', 'Suspected') : t('مؤكد', 'Confirmed')} · {confidencePct}%
                              </span>
                            )}
                            <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                              {risk.process_name_ar}
                            </span>
                          </div>
                          {isLossMissing || isFreqMissing ? (
                            <span className="text-xs text-amber-800 dark:text-amber-300 font-bold">
                              {t('يتطلب استيفاء مدخلات مفقودة قبل اكتمال الاحتساب', 'Missing required inputs')}
                            </span>
                          ) : (
                            <span className="text-xs text-[#006547] dark:text-emerald-400 font-bold">
                              {t('المدخلات المالية للمخاطرة مستوفاة', 'Financial inputs complete')}
                            </span>
                          )}
                        </div>

                        {risk.confidence_reason_ar && (
                          <div
                            className={`text-[11px] px-3 py-1.5 rounded-lg border ${
                              isSuspected
                                ? 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-950 dark:text-amber-200'
                                : 'bg-emerald-50/60 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-[#09331F] dark:text-emerald-200'
                            }`}
                          >
                            <span className="font-bold">{t('تبرير التأكد:', 'Confidence Basis:')} </span>
                            <span>{risk.confidence_reason_ar}</span>
                          </div>
                        )}

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                          <div className="md:col-span-1">
                            <label className="block text-[11px] font-bold text-slate-800 dark:text-slate-200 mb-1">
                              {t('وصف المخاطرة (بالعربية):', 'Risk Description:')}
                            </label>
                            <textarea
                              rows={2}
                              value={risk.description_ar || ''}
                              onChange={(e) =>
                                handleUpdateCandidateRisk(rIdx, 'description_ar', e.target.value)
                              }
                              className="w-full rounded-xl bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-700 p-2 text-xs text-slate-900 dark:text-slate-100"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-800 dark:text-slate-200 mb-1">
                              {t('الخسارة الفردية المتوقعة (ج.م):', 'Single Financial Impact (EGP):')}
                              {isLossMissing && (
                                <span className="text-rose-700 dark:text-rose-400 mr-1">
                                  ({t('مفقود — يمنع احتساب الخسارة السنوية والخطر المتبقي', 'Missing')})
                                </span>
                              )}
                            </label>
                            <input
                              type="number"
                              min={0}
                              step={1000}
                              value={risk.expected_loss_egp ?? ''}
                              placeholder={t('أدخل القيمة بالجنيه المصري (أو 0 المؤكد)', 'Enter EGP amount')}
                              onChange={(e) =>
                                handleUpdateCandidateRisk(
                                  rIdx,
                                  'expected_loss_egp',
                                  e.target.value === '' ? null : Number(e.target.value)
                                )
                              }
                              className={`w-full min-h-10 rounded-xl px-3 py-2 text-xs font-mono font-bold tabular-nums ${
                                isLossMissing
                                  ? 'bg-amber-50 dark:bg-amber-950/40 border-2 border-amber-500 text-amber-950 dark:text-amber-200'
                                  : 'bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-700 text-slate-900 dark:text-slate-100'
                              }`}
                            />
                            {risk.loss_Notes_ar && (
                              <div className="text-[10px] text-slate-600 dark:text-slate-400 mt-1">
                                {risk.loss_Notes_ar}
                              </div>
                            )}
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-800 dark:text-slate-200 mb-1">
                              {t('درجة التكرار (1 إلى 5):', 'Frequency Score (1-5):')}
                              {isFreqMissing && (
                                <span className="text-rose-700 dark:text-rose-400 mr-1">
                                  ({t('مفقود — يمنع احتساب الخسارة السنوية', 'Missing')})
                                </span>
                              )}
                            </label>
                            <select
                              value={risk.frequency_score ?? ''}
                              onChange={(e) => {
                                if (e.target.value === 'OTHER') {
                                  handleUpdateCandidateRisk(rIdx, 'frequency_score', risk.frequency_score ?? 2);
                                  return;
                                }
                                handleUpdateCandidateRisk(
                                  rIdx,
                                  'frequency_score',
                                  e.target.value === '' ? null : Number(e.target.value)
                                );
                              }}
                              className="w-full min-h-10 rounded-xl bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-700 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
                            >
                              <option value="">{t('-- اختر درجة التكرار --', '-- Select Frequency --')}</option>
                              <option value={1}>1 — نادر جداً (معامل 0.5 سنوياً)</option>
                              <option value={2}>2 — نادر / سنوي (معامل 1 سنوياً)</option>
                              <option value={3}>3 — محتمل / نصف سنوي (معامل 2 سنوياً)</option>
                              <option value={4}>4 — متكرر / ربع سنوي (معامل 4 سنوياً)</option>
                              <option value={5}>5 — متكرر جداً / شهري (معامل 12 سنوياً)</option>
                              <option value="OTHER">{t('أخرى', 'Other')}</option>
                            </select>
                          </div>
                        </div>

                        {/* Controls for this candidate risk */}
                        <div className="pt-2 border-t border-[#E5E3DE] dark:border-slate-700 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold text-slate-800 dark:text-slate-200 tabular-nums">
                              {t('الضوابط الرقابية المرتبطة', 'Linked Controls')} ({risk.controls?.length || 0}):
                            </span>
                            <button
                              type="button"
                              onClick={() => handleAddControlToCandidateRisk(rIdx)}
                              className="text-[11px] font-bold text-[#006547] dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>{t('إضافة ضابط رقابي', 'Add Control')}</span>
                            </button>
                          </div>

                          {(risk.controls || []).map((ctrl: any, cIdx: number) => {
                            const missingDesign = !ctrl.design_classification;
                            const missingAuto = !ctrl.automation_level;

                            return (
                              <div
                                key={ctrl.control_id}
                                className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-700 grid grid-cols-1 md:grid-cols-4 gap-2.5 text-xs"
                              >
                                <div className="md:col-span-2">
                                  <div className="font-mono text-[10px] font-bold text-[#09331F] dark:text-emerald-300 tabular-nums">
                                    {ctrl.control_id}
                                  </div>
                                  <input
                                    type="text"
                                    value={ctrl.description_ar || ''}
                                    onChange={(e) =>
                                      handleUpdateCandidateControl(
                                        rIdx,
                                        cIdx,
                                        'description_ar',
                                        e.target.value
                                      )
                                    }
                                    className="w-full min-h-9 mt-1 rounded-lg bg-[#F8F8F6] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-700 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                                  />
                                </div>

                                <div>
                                  <label className="block text-[10px] font-bold text-slate-700 dark:text-slate-300">
                                    {t('تصنيف التصميم:', 'Design:')}{' '}
                                    {missingDesign && (
                                      <span className="text-rose-700 dark:text-rose-400">({t('مفقود — يمنع RRF', 'Missing')})</span>
                                    )}
                                  </label>
                                  <select
                                    value={ctrl.design_classification || ''}
                                    onChange={(e) =>
                                      handleUpdateCandidateControl(
                                        rIdx,
                                        cIdx,
                                        'design_classification',
                                        e.target.value === 'OTHER' ? 'Preventive' : (e.target.value || null)
                                      )
                                    }
                                    className={`w-full min-h-9 mt-1 rounded-lg px-2 py-1.5 text-xs font-bold ${
                                      missingDesign
                                        ? 'bg-amber-50 dark:bg-amber-950/40 border-2 border-amber-500 text-amber-950 dark:text-amber-200'
                                        : 'bg-[#F8F8F6] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-700 text-slate-900 dark:text-slate-100'
                                    }`}
                                  >
                                    <option value="">-- {t('غير محدد (معلق)', 'Pending')} --</option>
                                    <option value="Preventive">وقائي (Preventive)</option>
                                    <option value="Detective">كاشف (Detective)</option>
                                    <option value="Corrective">تصحيحي (Corrective)</option>
                                    <option value="OTHER">{t('أخرى', 'Other')}</option>
                                  </select>
                                </div>

                                <div>
                                  <label className="block text-[10px] font-bold text-slate-700 dark:text-slate-300">
                                    {t('مستوى الأتمتة:', 'Automation:')}{' '}
                                    {missingAuto && (
                                      <span className="text-rose-700 dark:text-rose-400">({t('مفقود — يمنع RRF', 'Missing')})</span>
                                    )}
                                  </label>
                                  <select
                                    value={ctrl.automation_level || ''}
                                    onChange={(e) =>
                                      handleUpdateCandidateControl(
                                        rIdx,
                                        cIdx,
                                        'automation_level',
                                        e.target.value === 'OTHER' ? 'Manual' : (e.target.value || null)
                                      )
                                    }
                                    className={`w-full min-h-9 mt-1 rounded-lg px-2 py-1.5 text-xs font-bold ${
                                      missingAuto
                                        ? 'bg-amber-50 dark:bg-amber-950/40 border-2 border-amber-500 text-amber-950 dark:text-amber-200'
                                        : 'bg-[#F8F8F6] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-700 text-slate-900 dark:text-slate-100'
                                    }`}
                                  >
                                    <option value="">-- {t('غير محدد (معلق)', 'Pending')} --</option>
                                    <option value="Automated">Automated</option>
                                    <option value="Semi-Automated">Semi-Automated</option>
                                    <option value="Manual">Manual</option>
                                    <option value="OTHER">{t('أخرى', 'Other')}</option>
                                  </select>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* STEP 5: AUTHORITATIVE PYTHON ENGINE CALCULATION PREVIEW */}
          {currentStep === 5 && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-extrabold text-[#09331F] dark:text-emerald-200">
                    {t('الخطوة 5: نتائج الحساب المنهجي عبر محرك الحساب المعتمد', 'Step 5: Deterministic Calculation Results')}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    {t('يتم احتساب الخسارة السنوية المتوقعة، مصفوفة 5×5، مصفوفة معامل الخفض (3×3 RRF)، وأعلى معامل خفض مؤهل (MAX RRF) والخطر المتبقي.', 'Calculates EAL, 5x5 matrix, 3x3 MAX RRF, and residual risk ratings.')}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={calcLoading}
                  onClick={handleRunPythonPreview}
                  className="min-h-10 px-4 py-2 rounded-xl bg-[#006547] hover:bg-[#09331F] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <Calculator className="w-4 h-4 text-[#F79C1E]" />
                  <span>
                    {calcLoading ? t('جارٍ تشغيل الحسابات...', 'Calculating...') : t('إعادة تشغيل الحساب المنهجي', 'Recalculate')}
                  </span>
                </button>
              </div>

              {calcError && (
                <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200 text-xs font-bold">
                  {calcError}
                </div>
              )}

              {calcLoading ? (
                <div className="p-8 text-center text-xs text-slate-700 dark:text-slate-300">
                  <div className="w-7 h-7 border-3 border-[#006547] border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                  <div>{t('جارٍ احتساب المخاطر والضوابط...', 'Calculating risks and controls...')}</div>
                </div>
              ) : calcPreview ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="p-3.5 rounded-xl bg-[#F8F8F6] dark:bg-slate-800 border border-[#E5E3DE] dark:border-slate-700">
                      <div className="text-[11px] font-bold text-slate-600 dark:text-slate-400">
                        {t('إجمالي المخاطر المحسوبة:', 'Total Calculated Risks:')}
                      </div>
                      <div className="text-xl font-black text-[#09331F] dark:text-emerald-200 font-mono tabular-nums mt-1">
                        {calcPreview.summary.total_risks}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800">
                      <div className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                        {t('مخاطر مكتملة الاحتساب:', 'Complete Risks:')}
                      </div>
                      <div className="text-xl font-black text-[#006547] dark:text-emerald-400 font-mono tabular-nums mt-1">
                        {calcPreview.summary.complete_risks}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800">
                      <div className="text-[11px] font-bold text-amber-800 dark:text-amber-300">
                        {t('مخاطر بانتظار استيفاء مدخلات:', 'Pending Inputs:')}
                      </div>
                      <div className="text-xl font-black text-amber-900 dark:text-amber-200 font-mono tabular-nums mt-1">
                        {calcPreview.summary.pending_risks}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-3">
                    {(calcPreview.calculated_risks || []).map((item: any) => {
                      const out = item.calculated_output || {};
                      const isComplete = out.status === 'COMPLETE';
                      return (
                        <div
                          key={item.risk_id}
                          className="p-4 rounded-2xl bg-[#F8F8F6] dark:bg-slate-800 border border-[#E5E3DE] dark:border-slate-700 space-y-2.5 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E5E3DE] dark:border-slate-700">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-[#09331F] dark:text-emerald-200 bg-white dark:bg-slate-900 px-2 py-0.5 rounded border border-[#DCDAD5] dark:border-slate-700 tabular-nums">
                                {item.risk_id}
                              </span>
                              <span className="font-bold text-slate-900 dark:text-slate-100">
                                {item.draft_input.description_ar}
                              </span>
                            </div>
                            <span
                              className={`text-xs font-bold ${
                                isComplete ? 'text-[#006547] dark:text-emerald-400' : 'text-amber-800 dark:text-amber-300'
                              }`}
                            >
                              {isComplete
                                ? t('مكتمل الاحتساب (COMPLETE)', 'COMPLETE')
                                : t('معلق لاستيفاء المدخلات (PENDING_INPUT)', 'PENDING_INPUT')}
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                            <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-700">
                              <div className="text-[10px] text-slate-600 dark:text-slate-400 font-bold">
                                {t('الخسارة السنوية المتوقعة:', 'Expected Annual Loss:')}
                              </div>
                              <div className="font-mono font-bold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
                                {out.annual_expected_loss_egp !== null &&
                                out.annual_expected_loss_egp !== undefined
                                  ? `${Number(out.annual_expected_loss_egp).toLocaleString()} ج.م`
                                  : t('معلق', 'Pending')}
                              </div>
                            </div>

                            <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-700">
                              <div className="text-[10px] text-slate-600 dark:text-slate-400 font-bold">
                                {t('تصنيف الخطر الكامن (5×5):', 'Inherent Rating (5x5):')}
                              </div>
                              <div className="font-mono font-bold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
                                {out.inherent_rating || t('معلق', 'Pending')} ({out.inherent_level_ar || '-'})
                              </div>
                            </div>

                            <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-700">
                              <div className="text-[10px] text-slate-600 dark:text-slate-400 font-bold">
                                {t('أعلى معامل خفض مؤهل (MAX RRF):', 'MAX RRF:')}
                              </div>
                              <div className="font-mono font-bold text-[#006547] dark:text-emerald-400 mt-1 tabular-nums">
                                {out.max_eligible_rrf !== null &&
                                out.max_eligible_rrf !== undefined
                                  ? `${(Number(out.max_eligible_rrf) * 100).toFixed(0)}% (${
                                      out.winning_control_id || '-'
                                    })`
                                  : t('معلق', 'Pending')}
                              </div>
                            </div>

                            <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-700">
                              <div className="text-[10px] text-slate-600 dark:text-slate-400 font-bold">
                                {t('الخطر المتبقي وتصنيفه:', 'Residual Loss & Rating:')}
                              </div>
                              <div className="font-mono font-bold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
                                {out.residual_value_egp !== null &&
                                out.residual_value_egp !== undefined
                                  ? `${Number(out.residual_value_egp).toLocaleString()} ج.م (${
                                      out.residual_rating
                                    })`
                                  : t('معلق', 'Pending')}
                              </div>
                            </div>
                          </div>

                          {out.pending_reasons && out.pending_reasons.length > 0 && (
                            <div className="text-[11px] text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 p-2.5 rounded-xl border border-amber-200 dark:border-amber-800">
                              <span className="font-bold">{t('أسباب التعليق:', 'Pending Reasons:')} </span>
                              {out.pending_reasons.join(' · ')}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>
          )}

          {/* STEP 6: SAVE DRAFT & OPEN IN RCSA TABLE WORKSPACE */}
          {currentStep === 6 && (
            <div className="space-y-5 max-w-2xl mx-auto">
              <div className="text-center space-y-1">
                <h3 className="text-sm font-extrabold text-[#09331F] dark:text-emerald-200">
                  {t('الخطوة 6: حفظ مسودة التقييم في قاعدة البيانات وفتحها في مساحة المراجعة', 'Step 6: Save Draft & Open RCSA Matrix')}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {t(`سيتم إنشاء سجل تقييم جديد في قاعدة البيانات لوحدة (${unitContext?.unit?.name_ar}) بجميع المخاطر والضوابط والحسابات، وفتحه مباشرة للمراجعة والاعتماد.`, `Saves the draft assessment for (${unitContext?.unit?.name_en || unitContext?.unit?.name_ar}) and opens the RCSA Matrix.`)}
                </p>
              </div>

              <div className="bg-[#F8F8F6] dark:bg-slate-800 p-4 sm:p-5 rounded-2xl border border-[#E5E3DE] dark:border-slate-700 space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-900 dark:text-slate-100 mb-1.5">
                    {t('عنوان التقييم:', 'Assessment Title:')}
                  </label>
                  <input
                    type="text"
                    value={draftTitleAr}
                    onChange={(e) => setDraftTitleAr(e.target.value)}
                    className="w-full min-h-10 rounded-xl bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-700 px-3.5 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-700">
                    <div className="text-[10px] text-slate-600 dark:text-slate-400 font-bold">{t('الوحدة التنظيمية:', 'Business Unit:')}</div>
                    <div className="font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                      {unitContext?.unit?.name_ar}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-700">
                    <div className="text-[10px] text-slate-600 dark:text-slate-400 font-bold">
                      {t('عدد المخاطر المدرجة في المسودة:', 'Risks Count:')}
                    </div>
                    <div className="font-bold text-[#09331F] dark:text-emerald-300 font-mono tabular-nums mt-0.5">
                      {candidateRisks.length}
                    </div>
                  </div>
                </div>

                {saveError && (
                  <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200 text-xs font-bold">
                    {saveError}
                  </div>
                )}

                {createdDraftState ? (
                  <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-950 dark:text-emerald-200 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-bold">
                      <CheckCircle2 className="w-4 h-4 text-[#006547] dark:text-emerald-400" />
                      <span>{t('تم حفظ المسودة بنجاح في قاعدة البيانات!', 'Draft saved successfully!')}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onNavigate?.({
                          page: 'rcsa-table',
                          unitId: selectedBU,
                          assessmentId: createdDraftState.assessment.id,
                        })
                      }
                      className="w-full min-h-11 px-4 py-2.5 rounded-xl bg-[#006547] hover:bg-[#09331F] text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <TableProperties className="w-4 h-4 text-[#F79C1E]" />
                      <span>{t('فتح المسودة الآن في مساحة المراجعة والتعديل (RCSA)', 'Open Draft in RCSA Workspace')}</span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={savingDraft || candidateRisks.length === 0}
                    onClick={() => handleSaveGuidedDraft(true)}
                    className="w-full min-h-11 px-5 py-3 rounded-xl bg-[#006547] hover:bg-[#09331F] text-white text-xs font-bold flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer disabled:opacity-40"
                  >
                    <ShieldCheck className="w-4 h-4 text-[#F79C1E]" />
                    <span>
                      {savingDraft
                        ? t('جارٍ حفظ المسودة والتحقق من الحسابات...', 'Saving draft...')
                        : t('حفظ المسودة وفتحها في مصفوفة المخاطر والرقابة الذاتية', 'Save & Open RCSA Matrix')}
                    </span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Stepper Navigation Buttons */}
          <div className="flex justify-between items-center mt-6 pt-4 border-t border-[#E5E3DE] dark:border-slate-700">
            <button
              type="button"
              disabled={currentStep === 1}
              onClick={() => setCurrentStep((prev) => Math.max(1, prev - 1))}
              className="min-h-10 px-4 py-2 rounded-xl border border-[#DCDAD5] dark:border-slate-600 bg-[#F8F8F6] dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-100 hover:bg-[#EFECE6] dark:hover:bg-slate-700 disabled:opacity-30 flex items-center gap-1.5 cursor-pointer"
            >
              {isRtl ? <ArrowRight className="w-3.5 h-3.5" /> : <ArrowLeft className="w-3.5 h-3.5" />}
              <span>{t('الخطوة السابقة', 'Previous Step')}</span>
            </button>

            <button
              type="button"
              disabled={currentStep === steps.length}
              onClick={async () => {
                if (currentStep === 1 && !sessionId) {
                  await handleStartSession(workflowMode);
                }
                const next = Math.min(steps.length, currentStep + 1);
                setCurrentStep(next);
                if (
                  next === 4 &&
                  candidateRisks.length === 0 &&
                  (currentSessionDocuments.length > 0 || visibleSourceChunks.length > 0) &&
                  !extractingFromDocs
                ) {
                  handleExtractRisksFromUploadedDocs();
                }
                if (next === 5) {
                  handleRunPythonPreview();
                }
              }}
              className="min-h-10 px-4 py-2 rounded-xl bg-[#006547] hover:bg-[#09331F] text-white text-xs font-bold disabled:opacity-30 flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <span>{t('الخطوة التالية', 'Next Step')}</span>
              {isRtl ? <ArrowLeft className="w-3.5 h-3.5" /> : <ArrowRight className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Edit Unit Modal */}
      {editUnitModal && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleSaveUnitEdit} className="bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-700 rounded-2xl max-w-lg w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E5E3DE] dark:border-slate-700 pb-3">
              <div className="flex items-center gap-2 text-sm font-extrabold text-[#09331F] dark:text-emerald-200">
                <Pencil className="w-4 h-4 text-[#006547]" />
                <span>{t('تحديث بيانات الوحدة التنظيمية', 'Update Business Unit')}</span>
              </div>
              <button type="button" onClick={() => setEditUnitModal(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold mb-1">{t('الاسم بالعربية', 'Arabic Name')}</label>
                <input type="text" required value={editUnitDraft.name_ar} onChange={(e) => setEditUnitDraft((p) => ({ ...p, name_ar: e.target.value }))} className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-700" />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">{t('الاسم بالإنجليزية', 'English Name')}</label>
                <input type="text" required value={editUnitDraft.name_en} onChange={(e) => setEditUnitDraft((p) => ({ ...p, name_en: e.target.value }))} className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-700" />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">{t('رمز الوحدة', 'Code')}</label>
                <input type="text" required dir="ltr" value={editUnitDraft.code} onChange={(e) => setEditUnitDraft((p) => ({ ...p, code: e.target.value.toUpperCase() }))} className="w-full px-3 py-2 rounded-xl text-xs font-mono bg-[#F8F8F6] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-700" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold mb-1">{t('الوصف', 'Description')}</label>
                <textarea rows={2} value={editUnitDraft.description} onChange={(e) => setEditUnitDraft((p) => ({ ...p, description: e.target.value }))} className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-700" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditUnitModal(null)} className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 cursor-pointer">{t('إلغاء', 'Cancel')}</button>
              <button type="submit" disabled={crudBusy} className="px-5 py-2 rounded-xl text-xs font-extrabold bg-[#006547] hover:bg-[#09331F] text-white cursor-pointer disabled:opacity-50">{t('حفظ التحديث', 'Save Update')}</button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Unit Confirmation Modal */}
      {deleteUnitConfirm && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-800 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center gap-2 text-rose-700 dark:text-rose-300 font-extrabold text-sm">
              <AlertTriangle className="w-5 h-5" />
              <span>{t('تأكيد حذف الوحدة التنظيمية', 'Confirm Unit Deletion')}</span>
            </div>
            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              {t(`سيتم حذف الوحدة "${deleteUnitConfirm.name_ar}" وكافة ملفاتها ومسوداتها غير المعتمدة. (لا يمكن حذف وحدة تحتوي على تقييمات معتمدة).`, `Delete "${deleteUnitConfirm.name_en || deleteUnitConfirm.name_ar}" and its unapproved drafts/files?`)}
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteUnitConfirm(null)} className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 cursor-pointer">{t('إلغاء', 'Cancel')}</button>
              <button type="button" disabled={crudBusy} onClick={handleConfirmDeleteUnit} className="px-4 py-2 rounded-xl text-xs font-extrabold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer disabled:opacity-50">
                {crudBusy ? t('جارٍ الحذف...', 'Deleting...') : t('نعم، احذف الوحدة', 'Yes, Delete Unit')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit File Modal */}
      {editFileModal && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleSaveFileEdit} className="bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-700 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E5E3DE] dark:border-slate-700 pb-3">
              <div className="flex items-center gap-2 text-sm font-extrabold text-[#09331F] dark:text-emerald-200">
                <Pencil className="w-4 h-4 text-[#006547]" />
                <span>{t('تحديث بيانات الملف', 'Update File Details')}</span>
              </div>
              <button type="button" onClick={() => setEditFileModal(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold mb-1">{t('اسم الملف', 'Filename')}</label>
                <input type="text" required value={editFileDraft.filename} onChange={(e) => setEditFileDraft((p) => ({ ...p, filename: e.target.value }))} className="w-full px-3 py-2 rounded-xl text-xs bg-[#F8F8F6] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-700" />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">{t('تصنيف الملف', 'File Type')}</label>
                <select value={editFileDraft.file_type} onChange={(e) => setEditFileDraft((p) => ({ ...p, file_type: e.target.value }))} className="w-full px-3 py-2 rounded-xl text-xs font-bold bg-[#F8F8F6] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-700">
                  <option value="SOP">SOP</option>
                  <option value="AUDIT_REPORT">AUDIT_REPORT</option>
                  <option value="INCIDENT_LOG">INCIDENT_LOG</option>
                  <option value="PREVIOUS_RCSA">PREVIOUS_RCSA</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">{t('الوحدة التنظيمية', 'Business Unit')}</label>
                <select value={editFileDraft.unit_id} onChange={(e) => setEditFileDraft((p) => ({ ...p, unit_id: e.target.value }))} className="w-full px-3 py-2 rounded-xl text-xs font-bold bg-[#F8F8F6] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-700">
                  {units.map((u) => <option key={u.id} value={u.id}>{isRtl ? u.name_ar : (u.name_en || u.name_ar)} ({u.code})</option>)}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditFileModal(null)} className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 cursor-pointer">{t('إلغاء', 'Cancel')}</button>
              <button type="submit" disabled={crudBusy} className="px-5 py-2 rounded-xl text-xs font-extrabold bg-[#006547] hover:bg-[#09331F] text-white cursor-pointer disabled:opacity-50">{t('حفظ التحديث', 'Save Update')}</button>
            </div>
          </form>
        </div>
      )}

      {/* Delete File Confirmation Modal */}
      {deleteFileConfirm && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-800 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center gap-2 text-rose-700 dark:text-rose-300 font-extrabold text-sm">
              <AlertTriangle className="w-5 h-5" />
              <span>{t('تأكيد حذف الملف', 'Confirm File Deletion')}</span>
            </div>
            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              {t(`سيتم حذف الملف "${deleteFileConfirm.title_ar || deleteFileConfirm.original_filename}" نهائياً من الوحدة وقاعدة البيانات.`, `Permanently delete "${deleteFileConfirm.title_ar || deleteFileConfirm.original_filename}" from this unit?`)}
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteFileConfirm(null)} className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 cursor-pointer">{t('إلغاء', 'Cancel')}</button>
              <button type="button" disabled={crudBusy} onClick={handleConfirmDeleteFile} className="px-4 py-2 rounded-xl text-xs font-extrabold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer disabled:opacity-50">
                {crudBusy ? t('جارٍ الحذف...', 'Deleting...') : t('نعم، احذف الملف', 'Yes, Delete File')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
