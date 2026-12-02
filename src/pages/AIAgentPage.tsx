import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext.js';
import { usePreferences } from '../context/PreferencesContext.js';
import { PageId } from '../components/Sidebar.js';
import { AppNavigationState } from '../App.js';
import { CreateBusinessUnitModal } from '../components/CreateBusinessUnitModal.js';
import { HoverTooltip, InfoHint } from '../components/HoverTooltip.js';
import { RichChunkContent } from '../components/RichChunkContent.js';
import { fetchWithRetry, isAbortError } from '../utils/apiFetch.js';
import {
  Bot as BotIcon,
  Cpu as CpuIcon,
  FileText as FileTextIcon,
  Layers as LayersIcon,
  ArrowRight as ArrowRightIcon,
  TableProperties as TablePropertiesIcon,
  FileUp as FileUpIcon,
  AlertCircle as AlertCircleIcon,
  CheckCircle2 as CheckCircle2Icon,
  FolderOpen as FolderOpenIcon,
  Send as SendIcon,
  Check as CheckIcon,
  X as XIcon,
  Edit3 as Edit3Icon,
  HelpCircle as HelpCircleIcon,
  Sparkles as SparklesIcon,
  Trash2 as Trash2Icon,
  PlusCircle as PlusCircleIcon,
  RefreshCcw as RefreshCcwIcon,
  ChevronDown,
  ChevronUp,
  Zap as ZapIcon,
  Target as TargetIcon,
  Database as DatabaseIcon,
  Eye as EyeIcon,
  ClipboardPaste as ClipboardPasteIcon,
  ShieldCheck as ShieldCheckIcon,
  Pencil as PencilIcon,
  Maximize2 as Maximize2Icon,
  Minimize2 as Minimize2Icon,
  AlertTriangle as AlertTriangleIcon,
} from 'lucide-react';

interface AIAgentPageProps {
  initialUnitId?: string;
  initialSessionId?: string;
  initialMode?: 'NEW' | 'UPDATE';
  onNavigate?: (next: Partial<AppNavigationState> & { page: PageId }, replace?: boolean) => void;
}

export const AIAgentPage: React.FC<AIAgentPageProps> = ({
  initialUnitId,
  initialSessionId,
  initialMode,
  onNavigate,
}) => {
  const { token } = useAuth();
  const { t, isRtl, dir } = usePreferences();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const chatBottomRef = useRef<HTMLDivElement | null>(null);
  const latestLoadReqRef = useRef<number>(0);
  const hasSwitchedUnitRef = useRef<boolean>(false);
  const autoAttachedSessionIdsRef = useRef<Set<string>>(new Set());
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);

  const [businessUnits, setBusinessUnits] = useState<any[]>([]);
  const [selectedUnitId, setSelectedUnitId] = useState<string>(initialUnitId || '');
  const [sessionId, setSessionId] = useState<string | null>(initialSessionId || null);
  const [workflowMode, setWorkflowMode] = useState<'NEW' | 'UPDATE'>(initialMode || 'NEW');
  const [selectedModelProfile, setSelectedModelProfile] = useState<'qwen-0.5b' | 'qwen-4b'>(() => {
    try {
      const saved = window.localStorage.getItem('rcsa_selected_qwen_model');
      if (saved === 'qwen-0.5b' || saved === 'qwen2.5:0.5b' || saved === 'سريع') return 'qwen-0.5b';
      if (saved === 'qwen-4b' || saved === 'qwen3.5:4b' || saved === 'qwen3:4b' || saved === 'دقيق') return 'qwen-4b';
    } catch {
      // ignore storage errors
    }
    return 'qwen-4b';
  });

  // Agent session state
  const [session, setSession] = useState<any | null>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [proposals, setProposals] = useState<any[]>([]);
  const [clarifications, setClarifications] = useState<any[]>([]);
  const [llmStatus, setLlmStatus] = useState<any | null>(null);
  const [ragStats, setRagStats] = useState<any | null>(null);
  const [unitStoredDocuments, setUnitStoredDocuments] = useState<any[]>([]);
  const [unitHasStoredFiles, setUnitHasStoredFiles] = useState<boolean>(false);

  const [loadingState, setLoadingState] = useState<boolean>(true);
  const [sendingMsg, setSendingMsg] = useState<boolean>(false);
  const [uploadingDocs, setUploadingDocs] = useState<boolean>(false);
  const [reanalyzingDocId, setReanalyzingDocId] = useState<string | null>(null);
  const [switchingModel, setSwitchingModel] = useState<boolean>(false);
  const [userPromptText, setUserPromptText] = useState<string>('');
  const [actionNotice, setActionNotice] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  // UI Toggles & Modals
  const [showDocsPanel, setShowDocsPanel] = useState<boolean>(true);
  const [showProposalsPanel, setShowProposalsPanel] = useState<boolean>(true);
  const [isChatExpanded, setIsChatExpanded] = useState<boolean>(false);
  const [confirmClearAllChat, setConfirmClearAllChat] = useState<boolean>(false);
  const [inspectedDocId, setInspectedDocId] = useState<string | null>(null);
  const [showPasteModal, setShowPasteModal] = useState<boolean>(false);
  const [showAddUnitModal, setShowAddUnitModal] = useState<boolean>(false);
  const [pasteTitle, setPasteTitle] = useState<string>('');
  const [pasteDocType, setPasteDocType] = useState<string>('SOP');
  const [pasteContent, setPasteContent] = useState<string>('');

  // Unit & File CRUD Modals
  const [crudBusy, setCrudBusy] = useState<boolean>(false);
  const [editUnitModal, setEditUnitModal] = useState<any | null>(null);
  const [editUnitDraft, setEditUnitDraft] = useState<{ name_ar: string; name_en: string; code: string; description: string }>({
    name_ar: '',
    name_en: '',
    code: '',
    description: '',
  });
  const [deleteUnitConfirm, setDeleteUnitConfirm] = useState<any | null>(null);
  const [editFileModal, setEditFileModal] = useState<any | null>(null);
  const [editFileDraft, setEditFileDraft] = useState<{ filename: string; file_type: string; unit_id: string }>({
    filename: '',
    file_type: 'SOP',
    unit_id: '',
  });
  const [deleteFileConfirm, setDeleteFileConfirm] = useState<any | null>(null);

  // Inline Proposal Editing
  const [editingProposalId, setEditingProposalId] = useState<string | null>(null);
  const [editFormData, setEditFormData] = useState<any>({});

  // Load authorized Business Units
  const reloadBusinessUnits = async (signal?: AbortSignal): Promise<any[]> => {
    if (!token) return [];
    const res = await fetchWithRetry('/api/business-units', {
      headers: { Authorization: `Bearer ${token}` },
      signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (signal?.aborted) return [];
    const list = data.business_units || [];
    setBusinessUnits(list);
    if (!hasSwitchedUnitRef.current && initialUnitId && list.some((u: any) => u.id === initialUnitId)) {
      setSelectedUnitId(initialUnitId);
    } else if ((!selectedUnitId || !list.some((u: any) => u.id === selectedUnitId)) && list.length > 0) {
      const defaultBu = list.find((u: any) => u.id === 'BU-SWIFT-SETTLE') || list[0];
      setSelectedUnitId(defaultBu.id);
    }
    return list;
  };

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    reloadBusinessUnits(controller.signal).catch((err) => {
      if (isAbortError(err) || controller.signal.aborted) return;
      setActionNotice({
        type: 'error',
        text: t(
          'تعذر تحميل قائمة الوحدات المصرفية حالياً، يرجى تحديث الصفحة.',
          'Unable to load authorized business units right now. Please refresh.'
        ),
      });
    });
    return () => controller.abort();
  }, [token, initialUnitId]);

  const applyStateResponse = (stateData: any, fallbackMode?: 'NEW' | 'UPDATE') => {
    if (stateData.session) {
      setSession(stateData.session);
      setWorkflowMode(stateData.session.workflow_mode || fallbackMode || 'NEW');
      let savedBrowserPref: string | null = null;
      try {
        savedBrowserPref = window.localStorage.getItem('rcsa_selected_qwen_model');
      } catch {
        savedBrowserPref = null;
      }
      if (savedBrowserPref === 'qwen-0.5b' || savedBrowserPref === 'qwen-4b') {
        setSelectedModelProfile(savedBrowserPref);
      } else if (stateData.session.selected_model_profile) {
        setSelectedModelProfile(
          stateData.session.selected_model_profile === 'qwen-0.5b' ? 'qwen-0.5b' : 'qwen-4b'
        );
      }
    }
    setMessages(stateData.messages || []);
    setProposals(stateData.proposals || []);
    setClarifications(stateData.clarifications || []);
    setLlmStatus(stateData.llm_status || null);
    setRagStats(stateData.rag_stats || null);
    if (Array.isArray(stateData.unit_stored_documents)) {
      setUnitStoredDocuments(stateData.unit_stored_documents);
      setUnitHasStoredFiles(Boolean(stateData.unit_has_stored_files));
    }
  };

  // Load Agent Session details by ID or active session for selected unit
  const loadAgentState = async (targetSessionId?: string, targetUnitId?: string, modeToUse?: 'NEW' | 'UPDATE') => {
    if (!token) return;
    const reqId = ++latestLoadReqRef.current;
    setLoadingState(true);
    try {
      const unitIdToUse = targetUnitId || selectedUnitId;
      const effectiveMode = modeToUse || workflowMode;
      // Do not reuse a sessionId if it belongs to a different business unit
      let sid = targetSessionId;
      if (!sid && sessionId && session && session.unit_id === unitIdToUse) {
        sid = sessionId;
      }

      if (!sid) {
        const activeRes = await fetch(`/api/workflow/sessions/active?unit_id=${encodeURIComponent(unitIdToUse)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (reqId !== latestLoadReqRef.current) return;
        const activeBody = await activeRes.json();
        if (reqId !== latestLoadReqRef.current) return;
        if (
          activeBody.session &&
          activeBody.session.unit_id === unitIdToUse &&
          activeBody.session.workflow_mode === effectiveMode
        ) {
          sid = activeBody.session.id;
        } else {
          const createRes = await fetch('/api/workflow/sessions', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              unit_id: unitIdToUse,
              workflow_mode: effectiveMode,
              session_title:
                effectiveMode === 'UPDATE'
                  ? `تحديث تقييم المخاطر التشغيلية - ${unitIdToUse}`
                  : `جلسة جديدة لتقييم المخاطر التشغيلية - ${unitIdToUse}`,
            }),
          });
          if (reqId !== latestLoadReqRef.current) return;
          const createBody = await createRes.json();
          if (reqId !== latestLoadReqRef.current) return;
          sid = createBody.session?.id;
        }
      }

      if (sid) {
        if (reqId !== latestLoadReqRef.current) return;
        const stateRes = await fetchWithRetry(`/api/agent/sessions/${encodeURIComponent(sid)}/state`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (reqId !== latestLoadReqRef.current) return;
        const stateData = await stateRes.json();
        if (reqId !== latestLoadReqRef.current) return;
        if (stateRes.ok && (!stateData?.session?.unit_id || stateData.session.unit_id === unitIdToUse)) {
          const storedDocs: any[] = Array.isArray(stateData.unit_stored_documents) ? stateData.unit_stored_documents : [];
          const currentSessionDocs: any[] = Array.isArray(stateData.session?.session_documents) ? stateData.session.session_documents : [];
          const currentMsgs: any[] = Array.isArray(stateData.messages) ? stateData.messages : [];
          const sessionMode = stateData.session?.workflow_mode || effectiveMode;

          if (
            stateData.unit_has_stored_files &&
            storedDocs.length > 0 &&
            currentSessionDocs.length === 0 &&
            currentMsgs.length === 0 &&
            sessionMode === 'NEW' &&
            !autoAttachedSessionIdsRef.current.has(sid)
          ) {
            autoAttachedSessionIdsRef.current.add(sid);
            await fetch(`/api/workflow/sessions/${encodeURIComponent(sid)}`, {
              method: 'PATCH',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({
                uploaded_document_ids: storedDocs.map((d: any) => d.id),
              }),
            });
            if (reqId !== latestLoadReqRef.current) return;
            const refreshedRes = await fetchWithRetry(`/api/agent/sessions/${encodeURIComponent(sid)}/state`, {
              headers: { Authorization: `Bearer ${token}` },
            });
            if (reqId !== latestLoadReqRef.current) return;
            const refreshedData = await refreshedRes.json();
            if (reqId !== latestLoadReqRef.current) return;
            if (refreshedRes.ok) {
              setSessionId(sid);
              applyStateResponse(refreshedData, effectiveMode);
              return;
            }
          }

          setSessionId(sid);
          applyStateResponse(stateData, effectiveMode);
        }
      }
    } catch (err: any) {
      if (isAbortError(err) || reqId !== latestLoadReqRef.current) return;
      setActionNotice({
        type: 'error',
        text: t('تعذر تحميل جلسة ORCA AI حالياً، يرجى المحاولة مجدداً.', 'Failed to load ORCA AI session right now.'),
      });
    } finally {
      if (reqId === latestLoadReqRef.current) {
        setLoadingState(false);
      }
    }
  };

  useEffect(() => {
    if (token && selectedUnitId) {
      const targetSid = hasSwitchedUnitRef.current ? undefined : initialSessionId;
      loadAgentState(targetSid, selectedUnitId, initialMode);
    }
  }, [token, selectedUnitId, initialSessionId]);

  const handleUnitChange = (newUnitId: string) => {
    if (!newUnitId || newUnitId === selectedUnitId) return;
    hasSwitchedUnitRef.current = true;
    latestLoadReqRef.current++;
    setSelectedUnitId(newUnitId);
    setSessionId(null);
    setSession(null);
    setMessages([]);
    setProposals([]);
    setClarifications([]);
    setRagStats(null);
    setInspectedDocId(null);
    setEditingProposalId(null);
    setActionNotice(null);
    onNavigate?.({ page: 'agent', unitId: newUnitId, sessionId: '', mode: workflowMode }, true);
  };

  const handleSwitchWorkflowMode = async (newMode: 'NEW' | 'UPDATE') => {
    if (newMode === workflowMode && session) return;
    setWorkflowMode(newMode);
    setLoadingState(true);
    setActionNotice(null);
    try {
      const createRes = await fetch('/api/workflow/sessions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          unit_id: selectedUnitId,
          workflow_mode: newMode,
          session_title:
            newMode === 'UPDATE'
              ? `تحديث تقييم المخاطر التشغيلية - ${selectedUnitId}`
              : `جلسة جديدة لتقييم المخاطر التشغيلية - ${selectedUnitId}`,
        }),
      });
      const createBody = await createRes.json();
      if (!createRes.ok) throw new Error(createBody.error || 'تعذر تغيير نمط التقييم.');

      const newSid = createBody.session?.id;
      if (newSid) {
        setSessionId(newSid);
        onNavigate?.({ page: 'agent', unitId: selectedUnitId, sessionId: newSid, mode: newMode }, true);
        await loadAgentState(newSid, selectedUnitId, newMode);
        setActionNotice({
          type: 'info',
          text:
            newMode === 'NEW'
              ? 'تم البدء في جلسة تقييم جديد مستقلة بدون نسخ مخاطر تاريخية.'
              : 'تم البدء في جلسة تحديث تقييم وتحميل بيانات التقييم المرجعي السابق للمقارنة.',
        });
      }
    } catch (err: any) {
      setActionNotice({ type: 'error', text: err.message });
      setLoadingState(false);
    }
  };

  // Switch between Qwen 2.5 0.5B (Fast) and Qwen 3 4B (Accurate) and remember in browser
  const handleSwitchQwenModel = async (newProfile: 'qwen-0.5b' | 'qwen-4b') => {
    setSelectedModelProfile(newProfile);
    try {
      window.localStorage.setItem('rcsa_selected_qwen_model', newProfile);
    } catch {
      // ignore storage errors
    }
    if (!token || !sessionId) return;
    setSwitchingModel(true);
    try {
      const res = await fetch(`/api/agent/sessions/${sessionId}/model`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ model_profile: newProfile }),
      });
      const data = await res.json();
      if (res.ok) {
        applyStateResponse(data);
        setActionNotice({
          type: 'info',
          text:
            newProfile === 'qwen-0.5b'
              ? '⚡ تم التبديل إلى الوضع (سريع) وحفظ الاختيار.'
              : '🎯 تم التبديل إلى الوضع (دقيق) وحفظ الاختيار.',
        });
      }
    } catch (err: any) {
      console.error('Failed to switch Qwen model:', err);
    } finally {
      setSwitchingModel(false);
    }
  };

  // Upload any document or image format directly from file picker, drag-drop, or clipboard paste
  const uploadFilesList = async (filesInput: FileList | File[]) => {
    const files = Array.from(filesInput || []);
    if (files.length === 0 || !token || !sessionId) return;

    setUploadingDocs(true);
    setActionNotice(null);
    let successCount = 0;
    let totalExtractedChunks = 0;
    const failMessages: string[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      try {
        const lowerName = (file.name || `image_${Date.now()}.png`).toLowerCase();
        const isTextLike =
          lowerName.endsWith('.txt') ||
          lowerName.endsWith('.csv') ||
          lowerName.endsWith('.tsv') ||
          lowerName.endsWith('.json') ||
          lowerName.endsWith('.md') ||
          lowerName.endsWith('.xml') ||
          lowerName.endsWith('.html') ||
          lowerName.endsWith('.htm') ||
          lowerName.endsWith('.yaml') ||
          lowerName.endsWith('.yml') ||
          lowerName.endsWith('.log') ||
          lowerName.endsWith('.rtf');

        let contentBase64: string | undefined = undefined;
        let contentText: string | undefined = undefined;

        if (isTextLike) {
          contentText = await file.text();
        } else {
          const buffer = await file.arrayBuffer();
          const bytes = new Uint8Array(buffer);
          let binary = '';
          const chunkSize = 8192;
          for (let j = 0; j < bytes.length; j += chunkSize) {
            binary += String.fromCharCode(...bytes.subarray(j, j + chunkSize));
          }
          contentBase64 = btoa(binary);
        }

        // Infer document classification
        let fileType = 'SOP';
        if (lowerName.includes('incident') || lowerName.includes('حادث') || lowerName.includes('خسار')) {
          fileType = 'INCIDENT_LOG';
        } else if (lowerName.includes('audit') || lowerName.includes('تفتيش') || lowerName.includes('مراجعة')) {
          fileType = 'AUDIT_REPORT';
        } else if (lowerName.includes('rcsa') || lowerName.includes('تقييم')) {
          fileType = 'PREVIOUS_RCSA';
        }

        const safeFileName =
          file.name && file.name.trim()
            ? file.name
            : `screenshot_${Date.now()}.${(file.type?.split('/')[1] || 'png').replace('jpeg', 'jpg')}`;

        const uploadRes = await fetch(`/api/guided-rcsa/units/${selectedUnitId}/documents`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            session_id: sessionId,
            fileType,
            doc_type: fileType,
            filename: safeFileName,
            file_name: safeFileName,
            mimeType: file.type || 'application/octet-stream',
            base64_content: contentBase64,
            text_content: contentText,
            file_size_bytes: contentBase64 ? file.size : undefined,
            title_ar: safeFileName,
          }),
        });

        const uploadData = await uploadRes.json();
        if (!uploadRes.ok) throw new Error(uploadData.error || `فشل رفع الملف ${safeFileName}`);
        successCount++;
        totalExtractedChunks += Number(uploadData.extracted_chunks_count || 0);
      } catch (err: any) {
        failMessages.push(`${file.name || 'image'}: ${err.message}`);
      }
    }

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }

    await loadAgentState(sessionId, selectedUnitId);
    setUploadingDocs(false);

    if (successCount > 0 && failMessages.length === 0) {
      setActionNotice({
        type: 'success',
        text: t(
          `تم رفع وفهرسة (${successCount}) ملفات/صور بنجاح واستخلاص (${totalExtractedChunks}) مقطعاً مرجعياً جاهزاً للأسئلة وبناء RCSA.`,
          `Uploaded and indexed ${successCount} file(s)/image(s) (${totalExtractedChunks} reference sections extracted).`
        ),
      });
    } else if (failMessages.length > 0) {
      setActionNotice({
        type: 'error',
        text: t(
          `تم رفع (${successCount}) ملفات وتعذر معالجة: ${failMessages.join(' | ')}`,
          `Uploaded ${successCount} file(s); failed: ${failMessages.join(' | ')}`
        ),
      });
    }
  };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    if (!event.target.files) return;
    await uploadFilesList(event.target.files);
  };

  // Paste direct text / table / CSV / JSON as a document in the session
  const handlePasteDataSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !sessionId || !pasteContent.trim()) return;

    setUploadingDocs(true);
    setActionNotice(null);
    const cleanTitle = (pasteTitle.trim() || `بيانات_مدخلة_${Date.now()}.txt`).replace(/\s+/g, '_');
    const filenameWithExt = cleanTitle.includes('.') ? cleanTitle : `${cleanTitle}.txt`;

    try {
      const uploadRes = await fetch(`/api/guided-rcsa/units/${selectedUnitId}/documents`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          session_id: sessionId,
          fileType: pasteDocType,
          doc_type: pasteDocType,
          filename: filenameWithExt,
          file_name: filenameWithExt,
          mimeType: 'text/plain',
          text_content: pasteContent.trim(),
          title_ar: pasteTitle.trim() || filenameWithExt,
        }),
      });
      const uploadData = await resJsonSafe(uploadRes);
      if (!uploadRes.ok) throw new Error(uploadData.error || 'تعذر حفظ البيانات النصية.');

      setShowPasteModal(false);
      setPasteTitle('');
      setPasteContent('');
      await loadAgentState(sessionId, selectedUnitId);
      setActionNotice({
        type: 'success',
        text: t(
          `تم حفظ وفهرسة البيانات المضافة (${uploadData.extracted_chunks_count || 1} مقطع) بنجاح وإتاحتها للمساعد الذكي.`,
          `Saved and indexed pasted content (${uploadData.extracted_chunks_count || 1} sections) for the AI assistant.`
        ),
      });
    } catch (err: any) {
      setActionNotice({ type: 'error', text: err.message });
    } finally {
      setUploadingDocs(false);
    }
  };

  const resJsonSafe = async (res: Response) => {
    try {
      return await res.json();
    } catch {
      return {};
    }
  };

  // Unlink/Detach document from session
  const handleUnlinkDocument = async (documentId: string) => {
    if (!token || !sessionId) return;
    try {
      const res = await fetch(`/api/workflow/sessions/${sessionId}/documents/${documentId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر إلغاء إرفاق المستند.');
      if (inspectedDocId === documentId) setInspectedDocId(null);
      await loadAgentState(sessionId, selectedUnitId);
      setActionNotice({
        type: 'success',
        text: 'تم إلغاء إرفاق المستند من هذه الجلسة بنجاح دون حذف الملف المخزن.',
      });
    } catch (err: any) {
      setActionNotice({ type: 'error', text: err.message });
    }
  };

  // Attach all stored files belonging to this Type 1 Business Unit
  const handleAttachStoredUnitFiles = async () => {
    if (!token || !sessionId || unitStoredDocuments.length === 0) return;
    setActionNotice(null);
    try {
      const mergedIds = Array.from(
        new Set([
          ...unitStoredDocuments.map((d: any) => d.id),
          ...((session?.session_documents || []).map((d: any) => d.id)),
        ])
      );
      const res = await fetch(`/api/workflow/sessions/${encodeURIComponent(sessionId)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ uploaded_document_ids: mergedIds }),
      });
      const data = await resJsonSafe(res);
      if (!res.ok) throw new Error(data.error || 'تعذر إرفاق ملفات الوحدة المحفوظة.');
      await loadAgentState(sessionId, selectedUnitId);
      setActionNotice({
        type: 'success',
        text: t(
          `تم إرفاق ملفات الوحدة المحفوظة (${unitStoredDocuments.length}) بالجلسة بنجاح.`,
          `Attached ${unitStoredDocuments.length} stored unit file(s) to this session.`
        ),
      });
    } catch (err: any) {
      setActionNotice({ type: 'error', text: err.message });
    }
  };

  // Unit Edit & Delete handlers
  const openEditUnitModal = (bu: any) => {
    if (!bu) return;
    setEditUnitModal(bu);
    setEditUnitDraft({
      name_ar: bu.name_ar || '',
      name_en: bu.name_en || '',
      code: bu.code || '',
      description: bu.description || '',
    });
  };

  const handleSaveUnitEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !editUnitModal) return;
    setCrudBusy(true);
    setActionNotice(null);
    try {
      const res = await fetch(`/api/data-manager/units/${encodeURIComponent(editUnitModal.id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(editUnitDraft),
      });
      const data = await resJsonSafe(res);
      if (!res.ok) throw new Error(data.error || 'تعذر تحديث بيانات الوحدة.');
      setEditUnitModal(null);
      await reloadBusinessUnits();
      if (sessionId) await loadAgentState(sessionId, selectedUnitId);
      setActionNotice({
        type: 'success',
        text: t('تم تحديث بيانات الوحدة المصرفية بنجاح.', 'Business unit updated successfully.'),
      });
    } catch (err: any) {
      setActionNotice({ type: 'error', text: err.message });
    } finally {
      setCrudBusy(false);
    }
  };

  const handleConfirmDeleteUnit = async () => {
    if (!token || !deleteUnitConfirm) return;
    setCrudBusy(true);
    setActionNotice(null);
    try {
      const deletingId = deleteUnitConfirm.id;
      const res = await fetch(`/api/data-manager/units/${encodeURIComponent(deletingId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await resJsonSafe(res);
      if (!res.ok) throw new Error(data.error || 'تعذر حذف الوحدة.');
      setDeleteUnitConfirm(null);
      const updatedList = await reloadBusinessUnits();
      if (selectedUnitId === deletingId && updatedList.length > 0) {
        const nextBu = updatedList[0];
        hasSwitchedUnitRef.current = true;
        setSelectedUnitId(nextBu.id);
        setSessionId(null);
        setSession(null);
        setMessages([]);
        setProposals([]);
        setClarifications([]);
        onNavigate?.({ page: 'agent', unitId: nextBu.id, sessionId: '', mode: workflowMode }, true);
      }
      setActionNotice({
        type: 'success',
        text: t(`تم حذف الوحدة (${deleteUnitConfirm.name_ar}) وملفاتها بنجاح.`, `Deleted unit (${deleteUnitConfirm.name_ar}).`),
      });
    } catch (err: any) {
      setDeleteUnitConfirm(null);
      setActionNotice({ type: 'error', text: err.message });
    } finally {
      setCrudBusy(false);
    }
  };

  // File Edit & Permanent Delete handlers
  const openEditFileModal = (doc: any) => {
    if (!doc) return;
    setEditFileModal(doc);
    setEditFileDraft({
      filename: doc.filename || doc.title_ar || '',
      file_type: doc.doc_type || doc.file_type || 'SOP',
      unit_id: doc.unit_id || selectedUnitId,
    });
  };

  const handleSaveFileEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !editFileModal) return;
    setCrudBusy(true);
    setActionNotice(null);
    try {
      const res = await fetch(`/api/data-manager/files/${encodeURIComponent(editFileModal.id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(editFileDraft),
      });
      const data = await resJsonSafe(res);
      if (!res.ok) throw new Error(data.error || 'تعذر تحديث بيانات الملف.');
      setEditFileModal(null);
      await reloadBusinessUnits();
      if (sessionId) await loadAgentState(sessionId, selectedUnitId);
      setActionNotice({
        type: 'success',
        text: t('تم تحديث بيانات الملف بنجاح.', 'File metadata updated successfully.'),
      });
    } catch (err: any) {
      setActionNotice({ type: 'error', text: err.message });
    } finally {
      setCrudBusy(false);
    }
  };

  const handleConfirmDeleteFile = async () => {
    if (!token || !deleteFileConfirm) return;
    setCrudBusy(true);
    setActionNotice(null);
    try {
      const fileId = deleteFileConfirm.id;
      const res = await fetch(`/api/data-manager/files/${encodeURIComponent(fileId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await resJsonSafe(res);
      if (!res.ok) throw new Error(data.error || 'تعذر حذف الملف.');
      if (inspectedDocId === fileId) setInspectedDocId(null);
      setDeleteFileConfirm(null);
      await reloadBusinessUnits();
      if (sessionId) await loadAgentState(sessionId, selectedUnitId);
      setActionNotice({
        type: 'success',
        text: t(
          `تم حذف الملف (${deleteFileConfirm.title_ar || deleteFileConfirm.filename}) نهائياً من قاعدة البيانات.`,
          `Permanently deleted file (${deleteFileConfirm.title_ar || deleteFileConfirm.filename}).`
        ),
      });
    } catch (err: any) {
      setDeleteFileConfirm(null);
      setActionNotice({ type: 'error', text: err.message });
    } finally {
      setCrudBusy(false);
    }
  };

  // V5: Trigger on-demand ViT / VLM multimodal analysis on any existing or uploaded document
  const handleReanalyzeDocumentVision = async (documentId: string, docTitle?: string) => {
    if (!token || !sessionId || reanalyzingDocId) return;
    setReanalyzingDocId(documentId);
    setActionNotice(null);
    try {
      const res = await fetch(`/api/guided-rcsa/documents/${documentId}/reanalyze-vision`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تشغيل التحليل البصري للمستند.');
      await loadAgentState(sessionId, selectedUnitId);
      if (data.extraction_status === 'EXTRACTED_TEXT_CHUNKS') {
        setInspectedDocId(documentId);
        setActionNotice({
          type: 'success',
          text:
            data.message_ar ||
            `تم التحليل البصري للمستند (${docTitle || documentId}) واستخراج الجداول والنصوص بنجاح.`,
        });
      } else {
        setActionNotice({
          type: 'info',
          text:
            data.message_ar ||
            'خدمة القراءة البصرية للصور غير مفعّلة في هذه البيئة حالياً؛ تم الاحتفاظ بالنصوص المستخلصة الحالية.',
        });
      }
    } catch (err: any) {
      setActionNotice({ type: 'error', text: err.message });
    } finally {
      setReanalyzingDocId(null);
    }
  };

  const handleSendMessage = async (customPrompt?: string) => {
    if (!token || !sessionId || sendingMsg) return;
    const textToSubmit = (customPrompt || userPromptText).trim();
    if (!textToSubmit) return;

    setSendingMsg(true);
    setActionNotice(null);
    if (!customPrompt) setUserPromptText('');

    try {
      const res = await fetch(`/api/agent/sessions/${sessionId}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          message_text_ar: textToSubmit,
          model_profile: selectedModelProfile,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'فشل إرسال التوجيه للوكيل.');
      applyStateResponse(data);
      setTimeout(() => {
        chatBottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 100);
    } catch (err: any) {
      setActionNotice({ type: 'error', text: err.message });
    } finally {
      setSendingMsg(false);
    }
  };

  const handleProposalDecision = async (
    proposalId: string,
    decision: 'ACCEPT' | 'REJECT' | 'MODIFIED_ACCEPTED',
    modifiedData?: any
  ) => {
    if (!token || !sessionId) return;
    setActionNotice(null);
    try {
      const res = await fetch(`/api/agent/sessions/${sessionId}/proposals/${proposalId}/decide`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          decision,
          modified_data: modifiedData,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تسجيل قرار القبول/الرفض.');
      applyStateResponse(data);
      setEditingProposalId(null);
      setActionNotice({
        type: 'success',
        text:
          decision === 'REJECT'
            ? 'تم استبعاد المقترح من التقييم.'
            : 'تم قبول المقترح وإعادة احتسابه آلياً وإدراجه في مسودة التقييم.',
      });
    } catch (err: any) {
      setActionNotice({ type: 'error', text: err.message });
    }
  };

  const handleAcceptAllProposals = async () => {
    if (!token || !sessionId) return;
    setActionNotice(null);
    try {
      const res = await fetch(`/api/agent/sessions/${sessionId}/proposals/accept-all`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر قبول كافة التوصيات.');
      applyStateResponse(data);
      setActionNotice({
        type: 'success',
        text: 'تم قبول جميع التوصيات المقترحة وإدراجها في مسودة التقييم الجاهزة للمراجعة.',
      });
    } catch (err: any) {
      setActionNotice({ type: 'error', text: err.message });
    }
  };

  const handleAnswerClarification = async (clarificationId: string, answerText: string) => {
    if (!token || !sessionId) return;
    try {
      const res = await fetch(`/api/agent/sessions/${sessionId}/clarifications/${clarificationId}/answer`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ answer_text_ar: answerText }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تسليم الإجابة.');
      applyStateResponse(data);
      setActionNotice({ type: 'success', text: 'تم تسجيل إجابتك وإعادة احتساب الأثر المالي وتحديث التوصية.' });
    } catch (err: any) {
      setActionNotice({ type: 'error', text: err.message });
    }
  };

  const handleCreateDraftAndOpenReview = async () => {
    if (!token || !sessionId) return;
    try {
      const res = await fetch(`/api/agent/sessions/${sessionId}/create-draft`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'تعذر إنشاء مسودة التقييم المعتمدة.');
      const draftId = body.assessment?.id;
      if (draftId && onNavigate) {
        onNavigate({
          page: 'rcsa-table',
          unitId: selectedUnitId,
          assessmentId: draftId,
          sessionId,
          mode: session?.workflow_mode,
        });
      }
    } catch (err: any) {
      setActionNotice({ type: 'error', text: err.message });
    }
  };

  const handleClearCurrentChat = async () => {
    if (!token || !sessionId) return;
    try {
      const res = await fetch(`/api/agent/sessions/${sessionId}/messages`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر مسح المحادثة.');
      applyStateResponse(data);
      setActionNotice({ type: 'success', text: 'تم مسح سجل المحادثة والتوصيات القديمة للجلسة بنجاح.' });
    } catch (err: any) {
      setActionNotice({ type: 'error', text: err.message });
    }
  };

  const handleClearAllPlatformChat = async () => {
    if (!token) return;
    try {
      const res = await fetch('/api/agent/messages', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر مسح سجل المحادثات.');
      setMessages([]);
      setProposals([]);
      setClarifications([]);
      setActionNotice({ type: 'success', text: 'تم مسح كافة سجلات المحادثات والتوصيات القديمة في المنصة بنجاح.' });
    } catch (err: any) {
      setActionNotice({ type: 'error', text: err.message });
    }
  };

  const docsList = session?.session_documents || [];
  const inspectedDoc = docsList.find((d: any) => d.id === inspectedDocId) || null;
  const pendingProposalsCount = proposals.filter((p) => p.status === 'PROPOSED').length;
  const acceptedProposalsCount = proposals.filter(
    (p) => p.status === 'ACCEPTED' || p.status === 'MODIFIED_ACCEPTED'
  ).length;
  const confirmedProposalsCount = proposals.filter((p) => {
    const d = p.proposal_data || {};
    const pct = Number(d.confidence_score_pct ?? 85);
    return d.confidence_level ? d.confidence_level === 'CONFIRMED' : pct >= 75;
  }).length;
  const suspectedProposalsCount = proposals.length - confirmedProposalsCount;

  const formatDocTitle = (raw?: string): string => {
    if (!raw) return 'مستند مرجعي';
    const base = raw.split('/').pop() || raw;
    if (/^_+/.test(base)) {
      const cleanTail = base.replace(/^_+/, '').replace(/_+/g, '_');
      return `دليل إجراءات الوحدة المعتمد (${cleanTail})`;
    }
    return base.replace(/^\d{10,}_/, '');
  };

  const formatMessageDisplay = (rawText?: string): string => {
    if (!rawText) return '';
    return rawText
      .replace(/public\/assets\/aistudio\/[^\s\n)]+/g, (match) => formatDocTitle(match))
      .replace(/_{4,}[^\s\n)\]]+/g, (match) => formatDocTitle(match))
      .replace(/Qwen\s*(?:2\.5|3(?:\.5)?)\s*(?:0\.5B|4B)\s*\((سريع|دقيق)\)/gi, '$1')
      .replace(/Qwen\s*(?:0\.5B|4B)\s*\((سريع|دقيق)\)/gi, '$1');
  };

  const renderInlineMarkdown = (text: string, isUser = false): React.ReactNode => {
    if (!text) return null;
    // Match **bold**, `code`, or _italic_
    const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*|_[^_\n]+_)/g;
    const parts = text.split(tokenRegex);

    return parts.map((part, idx) => {
      if (!part) return null;
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        const inner = part.slice(2, -2).replace(/\*\*/g, '');
        return (
          <strong
            key={idx}
            className={isUser ? 'font-extrabold text-white' : 'font-extrabold text-[#09331F] dark:text-emerald-300'}
          >
            {inner}
          </strong>
        );
      }
      if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
        const inner = part.slice(1, -1);
        return (
          <code
            key={idx}
            className={
              isUser
                ? 'px-1.5 py-0.5 rounded bg-white/20 text-white font-mono text-sm font-bold mx-0.5'
                : 'px-1.5 py-0.5 rounded bg-[#006547]/15 dark:bg-emerald-900/50 text-[#09331F] dark:text-emerald-200 font-mono text-sm font-bold mx-0.5'
            }
          >
            {inner}
          </code>
        );
      }
      if (
        ((part.startsWith('*') && part.endsWith('*')) ||
          (part.startsWith('_') && part.endsWith('_'))) &&
        part.length > 2
      ) {
        const inner = part.slice(1, -1).replace(/\*\*/g, '');
        return (
          <em key={idx} className={isUser ? 'italic text-emerald-100' : 'italic text-slate-700 dark:text-slate-300'}>
            {inner}
          </em>
        );
      }
      // Strip any stray unpaired ** markers
      return <React.Fragment key={idx}>{part.replace(/\*\*/g, '')}</React.Fragment>;
    });
  };

  const renderFormattedMarkdown = (rawText?: string, isUser = false): React.ReactNode => {
    const cleaned = formatMessageDisplay(rawText);
    if (!cleaned) return null;

    const lines = cleaned.split('\n');
    const elements: React.ReactNode[] = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();

      // 1. Empty line spacer
      if (!trimmed) {
        elements.push(<div key={`sp-${i}`} className="h-1.5" />);
        i++;
        continue;
      }

      // 2. Markdown Table block (consecutive lines containing |)
      if (trimmed.startsWith('|') && trimmed.endsWith('|') && trimmed.split('|').length >= 3) {
        const tableLines: string[] = [];
        while (
          i < lines.length &&
          lines[i].trim().startsWith('|') &&
          lines[i].trim().includes('|')
        ) {
          tableLines.push(lines[i].trim());
          i++;
        }

        const parsedRows = tableLines
          .filter((tLine) => !/^\|[\s\-:|]+\|$/.test(tLine))
          .map((tLine) =>
            tLine
              .replace(/^\|/, '')
              .replace(/\|$/, '')
              .split('|')
              .map((cell) => cell.trim())
          );

        if (parsedRows.length > 0) {
          const headerRow = parsedRows[0];
          const bodyRows = parsedRows.slice(1);
          elements.push(
            <div
              key={`tbl-${i}`}
              className="overflow-x-auto my-2 rounded-xl border border-[#B8B6B2] dark:border-slate-700 shadow-2xs"
            >
              <table className={`w-full text-xs sm:text-sm ${isRtl ? 'text-right' : 'text-left'} border-collapse`}>
                <thead className="bg-[#09331F] text-white">
                  <tr>
                    {headerRow.map((hCell, cIdx) => (
                      <th
                        key={cIdx}
                        className={`px-2.5 py-2 font-bold border-b border-[#006547] ${isRtl ? 'text-right' : 'text-left'}`}
                      >
                        {renderInlineMarkdown(hCell, true)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#CECCC9] dark:divide-slate-700 bg-[#F4F3F0] dark:bg-slate-800 text-slate-900 dark:text-slate-100">
                  {bodyRows.map((bRow, rIdx) => (
                    <tr key={rIdx} className="hover:bg-[#ECEBE8] dark:hover:bg-slate-700/70">
                      {bRow.map((bCell, cIdx) => (
                        <td key={cIdx} className="px-2.5 py-1.5 align-top leading-relaxed">
                          {renderInlineMarkdown(bCell, false)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
          continue;
        }
      }

      // 3. Horizontal rule
      if (/^[-*_]{3,}$/.test(trimmed)) {
        elements.push(<hr key={`hr-${i}`} className="border-[#CECCC9] dark:border-slate-700 my-2" />);
        i++;
        continue;
      }

      // 4. Headings (#, ##, ###, ####)
      const headingMatch = trimmed.match(/^(#{1,4})\s+(.*)$/);
      if (headingMatch) {
        const level = headingMatch[1].length;
        const headingText = headingMatch[2];
        elements.push(
          <div
            key={`hd-${i}`}
            className={`font-extrabold ${
              level <= 2 ? 'text-lg sm:text-xl' : 'text-base sm:text-lg'
            } ${
              isUser
                ? 'text-white'
                : 'text-[#09331F] dark:text-emerald-300'
            } mt-2.5 mb-1 leading-snug`}
          >
            {renderInlineMarkdown(headingText, isUser)}
          </div>
        );
        i++;
        continue;
      }

      // 5. Bullet list item (-, *, •)
      const bulletMatch = line.match(/^(\s*)[-*•]\s+(.*)$/);
      if (bulletMatch) {
        const indent = bulletMatch[1].length >= 2 ? (isRtl ? 'mr-3' : 'ml-3') : '';
        const itemText = bulletMatch[2];
        elements.push(
          <div key={`ul-${i}`} className={`flex items-start gap-2 ${isRtl ? 'pr-1' : 'pl-1'} my-0.5 ${indent}`}>
            <span
              className={`font-extrabold select-none mt-0.5 ${
                isUser ? 'text-[#F79C1E]' : 'text-[#006547] dark:text-emerald-400'
              }`}
            >
              •
            </span>
            <div className="flex-1 leading-relaxed">{renderInlineMarkdown(itemText, isUser)}</div>
          </div>
        );
        i++;
        continue;
      }

      // 6. Numbered list item (1., 2), etc.)
      const numMatch = line.match(/^(\s*)(\d+[\.\)])\s+(.*)$/);
      if (numMatch) {
        const indent = numMatch[1].length >= 2 ? (isRtl ? 'mr-3' : 'ml-3') : '';
        const numLabel = numMatch[2].replace(/[\.\)]$/, '');
        const itemText = numMatch[3];
        elements.push(
          <div key={`ol-${i}`} className={`flex items-start gap-2 ${isRtl ? 'pr-1' : 'pl-1'} my-1 ${indent}`}>
            <span
              className={`px-2 py-0.5 rounded font-extrabold text-xs shrink-0 mt-0.5 ${
                isUser
                  ? 'bg-white/20 text-white'
                  : 'bg-[#006547]/15 dark:bg-emerald-900/50 text-[#09331F] dark:text-emerald-300'
              }`}
            >
              {numLabel}
            </span>
            <div className="flex-1 leading-relaxed">{renderInlineMarkdown(itemText, isUser)}</div>
          </div>
        );
        i++;
        continue;
      }

      // 7. Standard paragraph line
      elements.push(
        <div key={`p-${i}`} className="leading-relaxed">
          {renderInlineMarkdown(line, isUser)}
        </div>
      );
      i++;
    }

    return <div className="space-y-0.5">{elements}</div>;
  };

  return (
    <div
      className={`space-y-5 animate-in fade-in duration-300 font-['Cairo'] ${isRtl ? 'text-right' : 'text-left'}`}
      dir={dir}
    >
      <CreateBusinessUnitModal
        isOpen={showAddUnitModal}
        onClose={() => setShowAddUnitModal(false)}
        existingUnitCodes={businessUnits.map((b) => b.code)}
        onUnitCreated={(newUnit) => {
          setBusinessUnits((prev) => {
            if (prev.some((b) => b.id === newUnit.id)) return prev;
            return [...prev, newUnit];
          });
          handleUnitChange(newUnit.id);
        }}
      />
      {/* Hidden File Input for Universal Multimodal Document & Image Upload */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileUpload}
        multiple
        accept="image/*,.png,.jpg,.jpeg,.webp,.bmp,.tif,.tiff,.gif,.jfif,.avif,.heic,.heif,.pdf,.docx,.doc,.xlsx,.xls,.pptx,.ppt,.csv,.tsv,.txt,.md,.json,.xml,.html,.htm,.rtf,.yaml,.yml,.log,.zip"
        className="hidden"
      />

      {/* Main Executive Page Header */}
      <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-[#DCDAD5] dark:border-slate-700 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#09331F] text-[#F79C1E] flex items-center justify-center shrink-0 border border-[#006547]">
            <BotIcon className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg sm:text-xl font-extrabold text-[#09331F] dark:text-white flex items-center gap-2 flex-wrap">
                <span dir="ltr" className="text-[#006547] dark:text-emerald-400 font-black tracking-tight">
                  ORCA AI
                </span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-600 font-normal">
                  ·
                </span>
                <span dir="ltr" className="text-sm sm:text-base font-extrabold text-[#09331F] dark:text-emerald-200">
                  Operational Risk Intelligence System
                </span>
              </h2>
              <InfoHint
                title={t('قدرات ORCA AI متعدد الوسائط', 'ORCA AI Multimodal Capabilities')}
                description={t(
                  'يقرأ المستندات (PDF/Word/Excel/CSV) والصور والجداول المصورة ويجيب على استفساراتك ببساطة ويقترح مصفوفة RCSA وفق قواعد البنك.',
                  'Reads documents (PDF/Word/Excel/CSV) and images, answers questions simply, and prepares rule-checked RCSA proposals.'
                )}
              />
            </div>
            <p className="text-xs sm:text-[13px] font-semibold text-slate-700 dark:text-slate-300 mt-0.5">
              {t(
                'نظام الذكاء الاصطناعي لتحليل وتقييم المخاطر التشغيلية والضوابط الرقابية.',
                'Operational Risk Intelligence System for analyzing and assessing operational risks and controls.'
              )}
            </p>
          </div>
        </div>
      </div>

      {/* Read-Only 3-Stage RCSA Lifecycle Progress Indicator */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-white dark:bg-slate-900 p-3 rounded-2xl border border-[#DCDAD5] dark:border-slate-700 shadow-xs">
        <div
          className={`p-3 rounded-xl border flex items-center gap-2.5 ${
            docsList.length > 0
              ? 'bg-emerald-50/50 dark:bg-emerald-950/30 border-[#006547]/40'
              : 'bg-[#F8F8F6] dark:bg-slate-800 border-[#E5E3DE] dark:border-slate-700'
          }`}
        >
          <span className="w-7 h-7 rounded-lg bg-[#09331F] text-[#F79C1E] font-mono font-bold text-xs flex items-center justify-center shrink-0">
            1
          </span>
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-[#09331F] dark:text-emerald-300 truncate">
              {t('تجهيز الملفات والصور', 'Attach Files & Images')}
            </div>
            <div className="text-[10px] text-slate-600 dark:text-slate-400 tabular-nums truncate">
              {docsList.length > 0
                ? t(`${docsList.length} ملفات مرفقة`, `${docsList.length} attached files`)
                : t('بانتظار إرفاق ملفات أو صور', 'Waiting for files or images')}
            </div>
          </div>
        </div>

        <div
          className={`p-3 rounded-xl border flex items-center gap-2.5 ${
            proposals.length > 0
              ? 'bg-emerald-50/50 dark:bg-emerald-950/30 border-[#006547]/40'
              : 'bg-[#F8F8F6] dark:bg-slate-800 border-[#E5E3DE] dark:border-slate-700'
          }`}
        >
          <span className="w-7 h-7 rounded-lg bg-[#006547] text-white font-mono font-bold text-xs flex items-center justify-center shrink-0">
            2
          </span>
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-[#09331F] dark:text-emerald-300 truncate">
              {t('تحليل واستنباط التوصيات', 'Analyze & Propose Risks')}
            </div>
            <div className="text-[10px] text-slate-600 dark:text-slate-400 tabular-nums truncate">
              {proposals.length > 0
                ? t(
                    `${proposals.length} توصية · ${acceptedProposalsCount} مقبولة`,
                    `${proposals.length} proposals · ${acceptedProposalsCount} accepted`
                  )
                : docsList.length === 0
                  ? t('يتبع مرحلة إرفاق المستندات', 'Follows document attachment')
                  : t('جاهز لتوليد التوصيات من المحادثة', 'Ready to generate from chat')}
            </div>
          </div>
        </div>

        <div
          className={`p-3 rounded-xl border flex items-center gap-2.5 ${
            acceptedProposalsCount > 0
              ? 'bg-emerald-50/70 dark:bg-emerald-950/40 border-[#006547]/50'
              : 'bg-[#F8F8F6] dark:bg-slate-800 border-[#E5E3DE] dark:border-slate-700'
          }`}
        >
          <span className="w-7 h-7 rounded-lg bg-[#F79C1E] text-[#09331F] font-mono font-bold text-xs flex items-center justify-center shrink-0">
            3
          </span>
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-[#09331F] dark:text-emerald-200 truncate">
              {t('تجهيز المصفوفة والاعتماد', 'Prepare Matrix & Submit')}
            </div>
            <div className="text-[10px] text-[#006547] dark:text-emerald-400 font-semibold truncate">
              {t('29 عموداً رسمياً (C إلى AE)', '29 Official Columns (C to AE)')}
            </div>
          </div>
        </div>
      </div>

      {/* Mode Selector (سريع / دقيق) & Knowledge Stats Bar */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-[#DCDAD5] dark:border-slate-700 shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Selector: سريع vs دقيق */}
          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#09331F] dark:text-emerald-300 shrink-0">
              <CpuIcon className="w-4 h-4 text-[#006547] dark:text-emerald-400" />
              <span>{t('وضع الاستجابة:', 'Response Mode:')}</span>
            </div>

            <div
              className="inline-flex items-center gap-1 bg-[#F3F4F2] dark:bg-slate-800 p-1 rounded-xl border border-[#DCDAD5] dark:border-slate-700"
              role="group"
              aria-label={t('اختيار وضع الاستجابة', 'Select response mode')}
            >
              <HoverTooltip
                title={t('الوضع السريع', 'Fast Mode')}
                description={t('استجابة فورية للأسئلة المباشرة والملخصات البسيطة.', 'Instant concise answers.')}
                side="bottom"
              >
                <button
                  type="button"
                  disabled={switchingModel}
                  onClick={() => handleSwitchQwenModel('qwen-0.5b')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    selectedModelProfile === 'qwen-0.5b'
                      ? 'bg-[#006547] text-white shadow-xs'
                      : 'text-slate-700 dark:text-slate-300 hover:text-[#09331F] dark:hover:text-white'
                  }`}
                >
                  <ZapIcon
                    className={`w-3.5 h-3.5 shrink-0 ${
                      selectedModelProfile === 'qwen-0.5b' ? 'text-[#F79C1E]' : 'text-amber-600'
                    }`}
                  />
                  <span>{t('سريع', 'Fast')}</span>
                </button>
              </HoverTooltip>

              <HoverTooltip
                title={t('الوضع الدقيق', 'Accurate Mode')}
                description={t(
                  'دقة فائقة لتحليل الملفات المعقدة واستنباط مصفوفة RCSA الشاملة وتصنيفات L1/L2/L3.',
                  'Deep analysis for RCSA proposals and rule verification.'
                )}
                side="bottom"
              >
                <button
                  type="button"
                  disabled={switchingModel}
                  onClick={() => handleSwitchQwenModel('qwen-4b')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    selectedModelProfile === 'qwen-4b'
                      ? 'bg-[#09331F] text-white shadow-xs'
                      : 'text-slate-700 dark:text-slate-300 hover:text-[#09331F] dark:hover:text-white'
                  }`}
                >
                  <TargetIcon
                    className={`w-3.5 h-3.5 shrink-0 ${
                      selectedModelProfile === 'qwen-4b' ? 'text-[#F79C1E]' : 'text-[#006547] dark:text-emerald-400'
                    }`}
                  />
                  <span>{t('دقيق', 'Accurate')}</span>
                </button>
              </HoverTooltip>
            </div>
          </div>

          {/* Live Document Stats without RAG Jargon */}
          <div className="flex items-center gap-2 flex-wrap text-[11px] tabular-nums">
            <HoverTooltip
              title={t('الملفات المرجعية للجلسة', 'Session Reference Files')}
              description={t(
                'عدد الملفات والصور والجداول الجاهزة للاسترجاع التلقائي أثناء المحادثة.',
                'Files, images, and tables indexed quietly for assistant answers.'
              )}
              side="bottom"
            >
              <div className="px-3 py-1.5 rounded-xl bg-[#F8F8F6] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-700 text-slate-800 dark:text-slate-200 flex items-center gap-1.5 cursor-help flex-wrap">
                <DatabaseIcon className="w-3.5 h-3.5 text-[#006547] dark:text-emerald-400" />
                <span>{t('الملفات المرفقة:', 'Files Ready:')}</span>
                <strong className="text-[#09331F] dark:text-emerald-300">
                  {ragStats?.documents_count ?? docsList.length} {t('ملفات', 'files')}
                </strong>
                <span className="text-slate-400">·</span>
                <strong className="text-[#09331F] dark:text-emerald-300">
                  {ragStats?.total_chunks_count ?? 0} {t('مقطع', 'sections')}
                </strong>
                {(ragStats?.tables_detected_count ?? 0) > 0 && (
                  <>
                    <span className="text-slate-400">·</span>
                    <strong className="text-[#006547] dark:text-emerald-400">
                      {ragStats.tables_detected_count} {t('جداول', 'tables')}
                    </strong>
                  </>
                )}
              </div>
            </HoverTooltip>
            <HoverTooltip
              title={t('مرجعية التصنيف المعتمدة', 'Approved Taxonomy')}
              description={t(
                'إجمالي عقد تصنيف بازل (L1-L3) وحالات الاستدامة المرجعية (ESG CBE) المتاحة للمطابقة.',
                'Official Basel L1-L3 and CBE ESG reference nodes.'
              )}
              side="bottom"
            >
              <div className="px-3 py-1.5 rounded-xl bg-[#F8F8F6] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-700 text-slate-800 dark:text-slate-200 flex items-center gap-1.5 cursor-help">
                <ShieldCheckIcon className="w-3.5 h-3.5 text-[#006547] dark:text-emerald-400" />
                <span>{t('المرجع:', 'Ref:')}</span>
                <strong className="text-[#09331F] dark:text-emerald-300">{ragStats?.taxonomy_nodes_count ?? 84} L1-L3</strong>
                <span className="text-slate-400">·</span>
                <strong className="text-[#09331F] dark:text-emerald-300">{ragStats?.esg_items_count ?? 34} ESG</strong>
              </div>
            </HoverTooltip>
          </div>
        </div>

        {/* Business Unit Selector & Workflow Mode Switcher Row */}
        <div className="pt-2.5 border-t border-[#E5E3DE] dark:border-slate-700 flex flex-col md:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <LayersIcon className="w-4 h-4 text-[#006547] dark:text-emerald-400" />
            <label htmlFor="agent-bu-select" className="text-xs font-bold text-[#09331F] dark:text-emerald-300">
              {t('الوحدة:', 'Unit:')}
            </label>
            <select
              id="agent-bu-select"
              value={selectedUnitId}
              onChange={(e) => {
                if (e.target.value === 'OTHER') {
                  setShowAddUnitModal(true);
                  return;
                }
                handleUnitChange(e.target.value);
              }}
              className="px-3 py-1.5 text-xs font-bold border border-[#DCDAD5] dark:border-slate-600 rounded-xl bg-[#F8F8F6] dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-[#006547]"
            >
              {businessUnits.map((bu) => (
                <option key={bu.id} value={bu.id}>
                  {bu.name_ar} ({bu.code})
                </option>
              ))}
              <option value="OTHER">{t('أخرى', 'Other')}</option>
            </select>
            <HoverTooltip title={t('إضافة وحدة جديدة', 'Add Unit')} description={t('إنشاء وحدة أو إدارة جديدة للعمل عليها.', 'Create a new business unit.')}>
              <button
                type="button"
                data-testid="agent-add-unit-btn"
                onClick={() => setShowAddUnitModal(true)}
                className="px-2.5 py-1.5 rounded-xl bg-[#006547] hover:bg-[#09331F] text-white text-xs font-bold flex items-center gap-1 shadow-2xs cursor-pointer transition-colors"
              >
                <PlusCircleIcon className="w-3.5 h-3.5 text-[#F79C1E]" />
                <span>{t('+ وحدة', '+ Unit')}</span>
              </button>
            </HoverTooltip>

            {(() => {
              const selectedBu = businessUnits.find((u) => u.id === selectedUnitId);
              if (!selectedBu) return null;
              const isStoredType =
                unitHasStoredFiles ||
                unitStoredDocuments.length > 0 ||
                Boolean(selectedBu.has_stored_files) ||
                Number(selectedBu.documents_count || 0) > 0;
              return (
                <>
                  <span
                    data-testid="agent-unit-type-badge"
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                      isStoredType
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 text-[#006547] dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                        : 'bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 border-amber-300 dark:border-amber-700'
                    }`}
                  >
                    {isStoredType
                      ? t(`ملفات محفوظة (${unitStoredDocuments.length || selectedBu.documents_count || 0})`, `Stored Files`)
                      : t('يلزم رفع ملفات', 'Upload Required')}
                  </span>

                  <button
                    type="button"
                    data-testid="agent-edit-unit-btn"
                    onClick={() => openEditUnitModal(selectedBu)}
                    title={t('تعديل بيانات الوحدة', 'Edit Unit')}
                    className="px-2.5 py-1.5 rounded-xl bg-[#F8F8F6] dark:bg-slate-800 hover:bg-[#EFECE6] dark:hover:bg-slate-700 border border-[#DCDAD5] dark:border-slate-600 text-[#09331F] dark:text-slate-100 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <PencilIcon className="w-3.5 h-3.5 text-[#006547] dark:text-emerald-400" />
                    <span>{t('تعديل الوحدة', 'Edit Unit')}</span>
                  </button>

                  <button
                    type="button"
                    data-testid="agent-delete-unit-btn"
                    onClick={() => setDeleteUnitConfirm(selectedBu)}
                    title={t('حذف الوحدة الحالية', 'Delete Unit')}
                    className="px-2.5 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 border border-rose-300 dark:border-rose-700 text-rose-800 dark:text-rose-200 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Trash2Icon className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                    <span>{t('حذف الوحدة', 'Delete Unit')}</span>
                  </button>
                </>
              );
            })()}
          </div>

          {/* Workflow Mode Selector Buttons */}
          <div className="flex items-center gap-1 bg-[#F3F4F2] dark:bg-slate-800 p-1 rounded-xl border border-[#DCDAD5] dark:border-slate-700">
            <HoverTooltip title={t('تقييم RCSA جديد', 'New RCSA')} description={t('إنشاء مصفوفة مخاطر جديدة لهذه الوحدة من الصفر.', 'Create a fresh RCSA matrix.')}>
              <button
                type="button"
                onClick={() => handleSwitchWorkflowMode('NEW')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  workflowMode === 'NEW'
                    ? 'bg-[#006547] text-white shadow-2xs'
                    : 'text-slate-700 dark:text-slate-300 hover:text-[#09331F] dark:hover:text-white'
                }`}
              >
                <PlusCircleIcon className="w-3.5 h-3.5 text-[#F79C1E]" />
                <span>{t('RCSA جديدة', 'New RCSA')}</span>
              </button>
            </HoverTooltip>

            <HoverTooltip title={t('تحديث تقييم سابق', 'Update Previous')} description={t('استيراد تقييم معتمد سابق للوحدة وتحديثه.', 'Import and update previous approved RCSA.')}>
              <button
                type="button"
                onClick={() => handleSwitchWorkflowMode('UPDATE')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  workflowMode === 'UPDATE'
                    ? 'bg-[#006547] text-white shadow-2xs'
                    : 'text-slate-700 dark:text-slate-300 hover:text-[#09331F] dark:hover:text-white'
                }`}
              >
                <RefreshCcwIcon className="w-3.5 h-3.5 text-[#F79C1E]" />
                <span>{t('تحديث سابقة', 'Update Existing')}</span>
              </button>
            </HoverTooltip>
          </div>

          {session && (
            <HoverTooltip title={t('معرف الجلسة النشطة', 'Active Session ID')} description={session.session_title} side="bottom">
              <div className="flex items-center gap-2 text-xs">
                <span className="px-2.5 py-0.5 rounded-md bg-[#09331F] text-[#F79C1E] font-mono tabular-nums font-bold text-[11px]">
                  {session.id}
                </span>
                <span className="font-bold text-slate-900 dark:text-slate-200 text-[11px] truncate max-w-[180px]">
                  {session.session_title}
                </span>
              </div>
            </HoverTooltip>
          )}
        </div>
      </div>

      {/* Paste Direct Text / Table Modal */}
      {showPasteModal && (
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border-2 border-[#006547] shadow-md space-y-4">
          <div className="flex items-center justify-between border-b border-[#E5E3DE] dark:border-slate-700 pb-2.5">
            <div className="flex items-center gap-2 text-sm font-bold text-[#09331F] dark:text-emerald-300">
              <ClipboardPasteIcon className="w-4 h-4 text-[#006547]" />
              <span>{t('إضافة نص أو جدول مباشر للمساعد الذكي', 'Paste Text or Table Directly')}</span>
            </div>
            <button
              type="button"
              onClick={() => setShowPasteModal(false)}
              className="text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white p-1 cursor-pointer"
              aria-label={t('إغلاق نافذة اللصق', 'Close paste modal')}
            >
              <XIcon className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handlePasteDataSubmit} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                  {t('اسم البيان أو المستند:', 'Document Title:')}
                </label>
                <input
                  type="text"
                  value={pasteTitle}
                  onChange={(e) => setPasteTitle(e.target.value)}
                  placeholder={t('مثال: دليل إجراءات التسويات أو جدول حوادث الربع الثالث', 'e.g. Settlement SOP or Q3 Incident Log')}
                  className="w-full px-3 py-2 text-xs bg-[#F8F8F6] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-600 rounded-xl text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                  {t('تصنيف البيانات:', 'Classification:')}
                </label>
                <select
                  value={pasteDocType}
                  onChange={(e) => setPasteDocType(e.target.value === 'OTHER' ? 'SOP' : e.target.value)}
                  className="w-full px-3 py-2 text-xs font-bold bg-[#F8F8F6] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-600 rounded-xl text-slate-900 dark:text-slate-100"
                >
                  <option value="SOP">{t('إجراءات عمل قياسية (SOP)', 'SOP')}</option>
                  <option value="INCIDENT_LOG">{t('سجل حوادث وخسائر تشغيلية', 'Incident Log')}</option>
                  <option value="AUDIT_REPORT">{t('تقرير تفتيش ومراجعة داخلية', 'Audit Report')}</option>
                  <option value="PREVIOUS_RCSA">{t('بيانات مصفوفة مخاطر', 'Previous RCSA')}</option>
                  <option value="OTHER">{t('أخرى', 'Other')}</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                {t('المحتوى النصي أو الجدول:', 'Text or Table Content:')}
              </label>
              <textarea
                rows={5}
                required
                value={pasteContent}
                onChange={(e) => setPasteContent(e.target.value)}
                placeholder={t(
                  'الصق هنا أي إجراءات أو جداول أو ملاحظات تفتيش أو بيانات ليقوم ORCA AI بفهمها والرد على أسئلتك حولها...',
                  'Paste procedures, tables, or audit findings here...'
                )}
                className="w-full p-3 text-xs bg-[#F8F8F6] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-600 rounded-xl text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPasteModal(false)}
                className="px-3.5 py-2 rounded-xl bg-[#F3F4F2] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-600 text-slate-800 dark:text-slate-200 text-xs font-bold cursor-pointer"
              >
                {t('إلغاء', 'Cancel')}
              </button>
              <button
                type="submit"
                disabled={uploadingDocs || !pasteContent.trim()}
                className="px-4 py-2 rounded-xl bg-[#006547] hover:bg-[#09331F] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <CheckIcon className="w-4 h-4 text-[#F79C1E]" />
                <span>{t('حفظ وإضافة للجلسة', 'Save to Session')}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Action Notification Banner */}
      {actionNotice && (
        <div
          className={`p-3.5 rounded-xl text-xs font-bold flex items-center justify-between border ${
            actionNotice.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700 text-emerald-950 dark:text-emerald-200'
              : actionNotice.type === 'error'
                ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-300 dark:border-rose-700 text-rose-950 dark:text-rose-200'
                : 'bg-sky-50 dark:bg-sky-950/60 border-sky-300 dark:border-sky-700 text-sky-950 dark:text-sky-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {actionNotice.type === 'success' ? (
              <CheckCircle2Icon className="w-4 h-4 text-[#006547] dark:text-emerald-400 shrink-0" />
            ) : actionNotice.type === 'error' ? (
              <AlertCircleIcon className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0" />
            ) : (
              <HelpCircleIcon className="w-4 h-4 text-sky-700 dark:text-sky-400 shrink-0" />
            )}
            <span>{actionNotice.text}</span>
          </div>
          <button
            onClick={() => setActionNotice(null)}
            className="text-slate-600 dark:text-slate-300 hover:text-slate-900 cursor-pointer"
            aria-label={t('إغلاق التنبيه', 'Close alert')}
          >
            <XIcon className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Attached Session Documents & Drag-Drop Upload Zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingFiles(true);
        }}
        onDragLeave={() => setIsDraggingFiles(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDraggingFiles(false);
          if (e.dataTransfer?.files?.length) {
            uploadFilesList(e.dataTransfer.files);
          }
        }}
        className={`bg-white dark:bg-slate-900 rounded-2xl border p-4 shadow-xs space-y-3 transition-colors ${
          isDraggingFiles
            ? 'border-[#006547] ring-2 ring-[#006547]/40 bg-emerald-50/40 dark:bg-emerald-950/30'
            : 'border-[#DCDAD5] dark:border-slate-700'
        }`}
      >
        <div className="flex items-center justify-between border-b border-[#E5E3DE] dark:border-slate-700 pb-2.5">
          <div className="flex items-center gap-2 text-xs font-bold text-[#09331F] dark:text-emerald-300">
            <FolderOpenIcon className="w-4 h-4 text-[#006547] dark:text-emerald-400" />
            <span>
              {t(
                `المستندات والصور المرفقة في الجلسة (${docsList.length})`,
                `Attached Files & Images (${docsList.length})`
              )}
            </span>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              disabled={uploadingDocs || !sessionId}
              onClick={() => fileInputRef.current?.click()}
              className="text-[11px] px-2.5 py-1 rounded-lg bg-[#006547] hover:bg-[#09331F] text-white font-bold flex items-center gap-1 cursor-pointer disabled:opacity-40 shadow-2xs whitespace-nowrap"
            >
              <FileUpIcon className="w-3.5 h-3.5 text-[#F79C1E]" />
              <span>
                {uploadingDocs
                  ? t('جاري التحميل...', 'Uploading...')
                  : t('إضافة ملفات أو صور +', 'Add Files / Images +')}
              </span>
            </button>
            <HoverTooltip
              title={t('لصق نص أو جدول مباشر', 'Paste Text or Table')}
              description={t(
                'إدخال نص أو جدول منسوخ من Word أو Excel مباشرة في الجلسة دون الحاجة لحفظه كملف.',
                'Paste text or tables copied from Word or Excel directly.'
              )}
              side="bottom"
            >
              <button
                type="button"
                disabled={uploadingDocs || !sessionId}
                onClick={() => setShowPasteModal(true)}
                className="text-[11px] px-2.5 py-1 rounded-lg bg-[#F8F8F6] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-600 text-[#09331F] dark:text-slate-100 font-bold hover:bg-[#EFECE6] dark:hover:bg-slate-700 flex items-center gap-1 cursor-pointer disabled:opacity-40 whitespace-nowrap"
              >
                <ClipboardPasteIcon className="w-3.5 h-3.5 text-[#006547] dark:text-emerald-400" />
                <span>{t('لصق نص / جدول', 'Paste Text / Table')}</span>
              </button>
            </HoverTooltip>
            <button
              type="button"
              onClick={() => setShowDocsPanel(!showDocsPanel)}
              className="text-slate-600 dark:text-slate-400 hover:text-slate-900 p-1 cursor-pointer"
              aria-label={showDocsPanel ? 'طي لوحة المستندات' : 'توسيع لوحة المستندات'}
            >
              {showDocsPanel ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {showDocsPanel && (
          <div className="space-y-3">
            {/* Two Unit Types Guidance Banner */}
            {(unitHasStoredFiles || unitStoredDocuments.length > 0) ? (
              <div
                data-testid="agent-type1-stored-banner"
                className="p-3 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2 text-[#09331F] dark:text-emerald-200 font-bold">
                  <CheckCircle2Icon className="w-4 h-4 text-[#006547] dark:text-emerald-400 shrink-0" />
                  <span>
                    {t(
                      `نوع الوحدة: وحدة بملفات محفوظة (${unitStoredDocuments.length}) — يمكنك العمل بهذه الملفات مباشرة أو رفع ملفات إضافية معها.`,
                      `Unit Type: Stored Files (${unitStoredDocuments.length}) — work directly with stored files or upload additional documents.`
                    )}
                  </span>
                </div>
                {unitStoredDocuments.some((sd: any) => !docsList.some((d: any) => d.id === sd.id)) && (
                  <button
                    type="button"
                    data-testid="agent-attach-stored-btn"
                    onClick={handleAttachStoredUnitFiles}
                    className="px-3 py-1.5 rounded-lg bg-[#006547] hover:bg-[#09331F] text-white font-bold text-[11px] shrink-0 cursor-pointer"
                  >
                    {t('استخدام ملفات الوحدة المحفوظة', 'Attach Stored Unit Files')}
                  </button>
                )}
              </div>
            ) : docsList.length === 0 ? (
              <div
                data-testid="agent-type2-upload-banner"
                className="p-3 rounded-xl bg-amber-50/90 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 flex items-center gap-2 text-xs text-amber-950 dark:text-amber-200 font-bold"
              >
                <AlertTriangleIcon className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                <span>
                  {t(
                    'وحدة بدون ملفات محفوظة — يرجى إرفاق ملفاتك أو لصق نص/جدول عبر الأزرار أعلاه قبل توليد مصفوفة المخاطر.',
                    'No stored files for this unit — please attach files or paste text/tables using the controls above before generating RCSA.'
                  )}
                </span>
              </div>
            ) : null}

            {docsList.length === 0 ? (
              <div className="p-5 text-center text-xs text-slate-700 dark:text-slate-300 bg-[#F8F8F6] dark:bg-slate-800/70 rounded-xl border border-dashed border-[#006547]/40 space-y-2">
                <p className="font-bold text-[#09331F] dark:text-emerald-300">
                  {t(
                    'اسحب الملفات أو الصور وأفلتها هنا، أو الصق لقطة شاشة مباشرة داخل مربع المحادثة.',
                    'Drag and drop files or images here, or paste a screenshot directly in the chat box.'
                  )}
                </p>
                <p className="text-slate-600 dark:text-slate-400">
                  {t(
                    'يدعم PDF وWord وExcel وCSV وجميع صيغ الصور (PNG / JPG / WEBP / GIF / TIFF / HEIC) لقراءة النصوص والجداول تلقائياً.',
                    'Supports PDF, Word, Excel, CSV and all image formats (PNG/JPG/WEBP/GIF/TIFF/HEIC).'
                  )}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {docsList.map((doc: any) => {
                  const isInspected = inspectedDocId === doc.id;
                  const isReanalyzing = reanalyzingDocId === doc.id;
                  const isVisionProcessed =
                    doc.extraction_method === 'VISION_MULTIMODAL' ||
                    doc.extraction_method === 'HYBRID_TEXT_PLUS_VISION';
                  return (
                    <div
                      key={doc.id}
                      className={`p-3 rounded-xl border transition-all flex flex-col justify-between gap-2 text-xs ${
                        isInspected
                          ? 'bg-emerald-50/70 dark:bg-emerald-950/50 border-[#006547] ring-1 ring-[#006547]'
                          : 'bg-[#F8F8F6] dark:bg-slate-800 border-[#DCDAD5] dark:border-slate-700'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1 truncate">
                          <div className="flex items-center gap-1.5">
                            <FileTextIcon className="w-3.5 h-3.5 text-[#006547] dark:text-emerald-400 shrink-0" />
                            <span className="font-bold text-slate-900 dark:text-slate-100 truncate" title={doc.title_ar || doc.filename}>
                              {doc.title_ar || doc.filename}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 text-[10px] text-slate-600 dark:text-slate-400 flex-wrap tabular-nums">
                            <span className="px-1.5 py-0.2 rounded bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-600 font-mono font-bold text-[#09331F] dark:text-emerald-300">
                              {doc.doc_type || 'SOP'}
                            </span>
                            <span>• {doc.chunks_count || 0} {t('مقاطع', 'sections')}</span>
                            {Number(doc.table_count || 0) > 0 && (
                              <span className="font-bold text-[#006547] dark:text-emerald-400">• {doc.table_count} {t('جداول', 'tables')}</span>
                            )}
                            {isVisionProcessed && (
                              <span className="font-bold text-[#9A5B00] dark:text-amber-300">• {t('قراءة بصرية', 'Visual Read')}</span>
                            )}
                            {doc.needs_vision && !isVisionProcessed && (
                              <span className="font-bold text-amber-700 dark:text-amber-400">• {t('يتطلب فحص بصري', 'Needs Vision')}</span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            data-testid={`agent-edit-file-${doc.id}`}
                            onClick={() => openEditFileModal(doc)}
                            className="text-[#006547] hover:text-[#09331F] p-1 rounded hover:bg-emerald-100 dark:hover:bg-emerald-950/60 cursor-pointer"
                            title={t('تعديل بيانات الملف', 'Edit file details')}
                            aria-label={`تعديل ${doc.title_ar || doc.filename}`}
                          >
                            <PencilIcon className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUnlinkDocument(doc.id)}
                            className="text-slate-600 hover:text-slate-900 p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                            title={t('إلغاء إرفاق المستند من الجلسة فقط', 'Detach from session only')}
                            aria-label={`إلغاء إرفاق ${doc.title_ar || doc.filename}`}
                          >
                            <XIcon className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            data-testid={`agent-delete-file-${doc.id}`}
                            onClick={() => setDeleteFileConfirm(doc)}
                            className="text-rose-600 hover:text-rose-900 p-1 rounded hover:bg-rose-100 dark:hover:bg-rose-950/60 cursor-pointer"
                            title={t('حذف الملف نهائياً', 'Delete file permanently')}
                            aria-label={`حذف نهائي ${doc.title_ar || doc.filename}`}
                          >
                            <Trash2Icon className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-[#E5E3DE] dark:border-slate-700 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setInspectedDocId(isInspected ? null : doc.id)}
                          className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 hover:bg-[#EFECE6] dark:hover:bg-slate-700 border border-[#DCDAD5] dark:border-slate-600 text-[#09331F] dark:text-slate-100 font-bold text-[10px] flex items-center gap-1 cursor-pointer"
                        >
                          <EyeIcon className="w-3 h-3 text-[#006547] dark:text-emerald-400" />
                          <span>{isInspected ? t('إخفاء', 'Hide') : t('فحص المقاطع', 'Inspect')}</span>
                        </button>

                        <button
                          type="button"
                          disabled={isReanalyzing}
                          onClick={() => handleReanalyzeDocumentVision(doc.id, doc.title_ar)}
                          title={t('تشغيل التحليل البصري لقراءة الصور والجداول داخل الملف', 'Run vision analysis')}
                          className="px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 border border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-200 font-bold text-[10px] flex items-center gap-1 cursor-pointer disabled:opacity-40"
                        >
                          <SparklesIcon className="w-3 h-3 text-amber-700 dark:text-amber-400" />
                          <span>{isReanalyzing ? t('جارٍ المسح...', 'Scanning...') : t('تحليل بصري', 'Vision Scan')}</span>
                        </button>

                        <button
                          type="button"
                          disabled={sendingMsg}
                          onClick={() =>
                            handleSendMessage(`اشرح لي ببساطة أهم ما ورد في الملف (${doc.title_ar}) مع ذكر النقاط والأرقام الأساسية فقط.`)
                          }
                          className="px-2 py-1 rounded-lg bg-[#006547]/10 dark:bg-emerald-900/40 hover:bg-[#006547]/20 text-[#006547] dark:text-emerald-300 font-bold text-[10px] cursor-pointer"
                        >
                          {t('اسأل المساعد', 'Ask AI')}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Document Chunks Inspector Drawer */}
            {inspectedDoc && (
              <div className="p-4 rounded-xl bg-[#F8F8F6] dark:bg-slate-800 border-2 border-[#006547] space-y-2.5">
                <div className="flex items-center justify-between border-b border-[#E5E3DE] dark:border-slate-700 pb-2">
                  <div className="text-xs font-bold text-[#09331F] dark:text-emerald-300 flex items-center gap-2">
                    <DatabaseIcon className="w-4 h-4 text-[#006547]" />
                    <span>
                      {t('معاينة المحتوى المستخرج من:', 'Extracted content from:')}{' '}
                      {inspectedDoc.title_ar} ({inspectedDoc.chunks?.length || 0})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setInspectedDocId(null)}
                    className="text-slate-600 dark:text-slate-300 hover:text-slate-900 text-xs font-bold cursor-pointer"
                  >
                    {t('إغلاق ✕', 'Close ✕')}
                  </button>
                </div>

                {(!inspectedDoc.chunks || inspectedDoc.chunks.length === 0) ? (
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {t('لا توجد مقاطع نصية مستخلصة لهذا الملف.', 'No extracted sections for this file.')}
                  </p>
                ) : (
                  <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
                    {inspectedDoc.chunks.map((ch: any) => (
                      <div key={ch.id} className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-700 text-[11px] space-y-1.5">
                        <div className="font-bold text-[#006547] dark:text-emerald-400 flex items-center justify-between gap-2">
                          <span>
                            {ch.section_title || `#${ch.chunk_index}`} ({t('صفحة', 'Page')} {ch.page_number || 1})
                          </span>
                          {ch.chunk_kind === 'TABLE' && (
                            <span className="text-[10px] font-extrabold text-[#09331F] dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-700 px-1.5 py-0.5 rounded">
                              {t('جدول مهيكل', 'Table')}
                            </span>
                          )}
                          {ch.chunk_kind === 'VISION_OCR' && (
                            <span className="text-[10px] font-extrabold text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-700 px-1.5 py-0.5 rounded">
                              {t('تحليل بصري', 'Vision')}
                            </span>
                          )}
                        </div>
                        <RichChunkContent text={ch.content_text} />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Main Grid: Enlarged Conversational Assistant Thread & RCSA Proposals */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Conversational Chat Thread (Expanded Width & Height + Larger Fonts) */}
        <div className={isChatExpanded ? 'lg:col-span-12 space-y-4' : 'lg:col-span-8 space-y-4'}>
          <div
            data-testid="agent-chat-container"
            className={`bg-white dark:bg-slate-900 rounded-2xl border border-[#DCDAD5] dark:border-slate-700 p-5 sm:p-6 shadow-xs space-y-4 flex flex-col ${
              isChatExpanded ? 'h-[720px] sm:h-[860px]' : 'h-[660px] sm:h-[780px]'
            }`}
          >
            <div className="flex items-center justify-between border-b border-[#E5E3DE] dark:border-slate-700 pb-3 flex-wrap gap-2">
              <div className="flex items-center gap-2.5">
                <BotIcon className="w-5 h-5 text-[#006547] dark:text-emerald-400" />
                <h3 className="text-base sm:text-lg font-extrabold text-[#09331F] dark:text-emerald-300">
                  {t('المحادثة مع ORCA AI', 'Chat with ORCA AI')} ({selectedModelProfile === 'qwen-0.5b' ? t('سريع', 'Fast') : t('دقيق', 'Accurate')})
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs px-2.5 py-1 rounded-md bg-[#F8F8F6] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-700 text-[#09331F] dark:text-slate-200 font-bold tabular-nums">
                  {messages.length} {t('رسالة', 'msgs')}
                </span>
                <button
                  type="button"
                  data-testid="toggle-chat-expand-btn"
                  onClick={() => setIsChatExpanded((prev) => !prev)}
                  title={isChatExpanded ? t('تصغير مساحة الشات', 'Restore chat size') : t('تكبير مساحة الشات', 'Expand chat area')}
                  className="px-2.5 py-1 rounded-lg bg-[#F8F8F6] dark:bg-slate-800 hover:bg-[#EFECE6] dark:hover:bg-slate-700 text-[#09331F] dark:text-slate-100 border border-[#DCDAD5] dark:border-slate-600 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                >
                  {isChatExpanded ? <Minimize2Icon className="w-3.5 h-3.5 text-[#006547]" /> : <Maximize2Icon className="w-3.5 h-3.5 text-[#006547]" />}
                  <span>{isChatExpanded ? t('تصغير الشات', 'Collapse') : t('تكبير الشات', 'Expand')}</span>
                </button>
                {confirmClearAllChat ? (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmClearAllChat(false);
                        handleClearAllPlatformChat();
                      }}
                      className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer transition-colors"
                    >
                      {t('تأكيد مسح الشات', 'Confirm Clear')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearAllChat(false)}
                      className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold cursor-pointer"
                    >
                      {t('إلغاء', 'Cancel')}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClearAllChat(true)}
                    title={t('مسح كل محادثات الشات في المنصة', 'Clear all platform chat history')}
                    className="px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-700 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Trash2Icon className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                    <span>{t('مسح كل الشات', 'Clear All')}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Quick Prompt Actions */}
            <div className="flex items-center gap-2 flex-wrap pb-1">
              <button
                type="button"
                disabled={sendingMsg}
                onClick={() => {
                  if (docsList.length === 0) {
                    setActionNotice({
                      type: 'error',
                      text: t(
                        'يرجى رفع ملفات الوحدة أولاً قبل طلب توليد مصفوفة RCSA.',
                        'Please upload unit files first before requesting RCSA matrix generation.'
                      ),
                    });
                    return;
                  }
                  handleSendMessage(
                    'قم بتحليل كافة المستندات المرفوعة بالجلسة، واقتراح قائمة المخاطر والضوابط بدقة عالية، وحساب الأثر المالي المقدر، والأثر غير المالي (NFI)، وركائز ESG، والتصنيف الهيكلي L1/L2/L3.'
                  );
                }}
                className={`px-3.5 py-2 rounded-lg bg-[#006547] text-white hover:bg-[#09331F] text-xs sm:text-[13px] font-bold shrink-0 cursor-pointer flex items-center gap-1.5 shadow-2xs ${
                  docsList.length === 0 ? 'opacity-65' : ''
                }`}
              >
                <TargetIcon className="w-4 h-4 text-[#F79C1E]" />
                <span>{t('توليد مصفوفة RCSA بدقة عالية', 'Generate RCSA Proposals')}</span>
              </button>
              <button
                type="button"
                disabled={sendingMsg}
                onClick={() =>
                  handleSendMessage('لخص لي ببساطة أهم النقاط والأرقام الواردة في الملفات المرفوعة.')
                }
                className="px-3.5 py-2 rounded-lg bg-[#F8F8F6] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-700 text-[#09331F] dark:text-slate-100 hover:bg-[#EFECE6] dark:hover:bg-slate-700 text-xs sm:text-[13px] font-bold shrink-0 cursor-pointer flex items-center gap-1.5"
              >
                <FileTextIcon className="w-4 h-4 text-[#006547] dark:text-emerald-400" />
                <span>{t('تلخيص الملفات ببساطة', 'Summarize Files Simply')}</span>
              </button>
              <button
                type="button"
                disabled={sendingMsg}
                onClick={() =>
                  handleSendMessage('ما هي الفجوات الرقابية مقارنة بسجل الحوادث وملاحظات التفتيش؟')
                }
                className="px-3.5 py-2 rounded-lg bg-[#F8F8F6] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-700 text-[#09331F] dark:text-slate-100 hover:bg-[#EFECE6] dark:hover:bg-slate-700 text-xs sm:text-[13px] font-bold shrink-0 cursor-pointer flex items-center gap-1.5"
              >
                <ShieldCheckIcon className="w-4 h-4 text-[#006547] dark:text-emerald-400" />
                <span>{t('فجوات الضوابط والحوادث', 'Control Gaps & Incidents')}</span>
              </button>
              <button
                type="button"
                disabled={sendingMsg}
                onClick={() =>
                  handleSendMessage('اشرح لي ببساطة كيفية حساب الخطر المتبقي وقاعدة المخاطر الرئيسية.')
                }
                className="px-3.5 py-2 rounded-lg bg-[#F8F8F6] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-700 text-[#09331F] dark:text-slate-100 hover:bg-[#EFECE6] dark:hover:bg-slate-700 text-xs sm:text-[13px] font-bold shrink-0 cursor-pointer flex items-center gap-1.5"
              >
                <CpuIcon className="w-4 h-4 text-[#006547] dark:text-emerald-400" />
                <span>{t('شرح القواعد ببساطة', 'Explain Rules Simply')}</span>
              </button>
            </div>

            {/* Chat Messages Log */}
            <div className="flex-1 overflow-y-auto space-y-4 pl-1.5 pr-1.5">
              {messages.length === 0 ? (
                <div className="p-10 text-center text-sm sm:text-base text-slate-600 dark:text-slate-400 space-y-3 my-auto">
                  <SparklesIcon className="w-10 h-10 text-[#F79C1E] mx-auto opacity-80" />
                  <p className="font-extrabold text-[#09331F] dark:text-emerald-300 text-base sm:text-lg">
                    {t('مرحباً بك في ORCA AI — نظام الذكاء الاصطناعي لتحليل وتقييم المخاطر التشغيلية والضوابط الرقابية', 'Welcome to ORCA AI — Operational Risk Intelligence System')}
                  </p>
                  <p className="max-w-lg mx-auto text-slate-600 dark:text-slate-400 leading-relaxed text-sm sm:text-[15px]">
                    {t(
                      'ارفع أي ملفات أو صور، واسألني أي سؤال أو اطلب توضيحاً أو تعديلاً على أي مخاطرة وسأرد عليك ببساطة ووضوح وفق قواعد البنك.',
                      'Upload any documents or images, ask questions naturally, or request risk edits aligned with bank rules.'
                    )}
                  </p>
                </div>
              ) : (
                messages.map((m) => {
                  const isUser = m.sender_role === 'USER';
                  const matchingClarif = !isUser
                    ? clarifications.find(
                        (c) =>
                          m.message_text_ar.includes(c.question_ar) ||
                          c.question_ar.includes(m.message_text_ar)
                      )
                    : null;

                  const msgModelBadge = m.model_profile === 'qwen-0.5b' ? t('سريع', 'Fast') : t('دقيق', 'Accurate');

                  return (
                    <div key={m.id} className={`flex flex-col ${isUser ? 'items-start' : 'items-end'}`}>
                      <div
                        data-testid="agent-chat-bubble"
                        className={`max-w-[94%] p-5 rounded-2xl text-[15px] sm:text-base space-y-3 shadow-2xs ${
                          isUser
                            ? 'bg-[#006547] text-white rounded-br-none'
                            : 'bg-[#F8F8F6] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-bl-none'
                        }`}
                      >
                        <div className="font-bold text-xs sm:text-[13px] opacity-95 flex items-center justify-between gap-2 pb-1.5 border-b border-current/10">
                          <span>{isUser ? t('المستخدم المصرفي', 'Banking User') : 'ORCA AI'}</span>
                          {!isUser && (
                            <span className="px-2.5 py-0.5 rounded bg-[#09331F] text-[#F79C1E] text-[11px] font-bold">
                              {msgModelBadge}
                            </span>
                          )}
                        </div>
                        <div className="leading-relaxed break-words [overflow-wrap:anywhere]">
                          {renderFormattedMarkdown(m.message_text_ar, isUser)}
                        </div>

                        {/* Inline Clarification Controls Inside Chat Bubble */}
                        {!isUser && matchingClarif && (
                          <div className="pt-2.5 border-t border-[#E5E3DE] dark:border-slate-700 space-y-2">
                            {matchingClarif.user_answer_ar ? (
                              <div className="text-xs sm:text-sm font-bold text-emerald-950 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 p-2.5 rounded-xl border border-emerald-300 dark:border-emerald-700 flex items-center gap-2">
                                <CheckCircle2Icon className="w-4 h-4 text-[#006547] dark:text-emerald-400 shrink-0" />
                                <span>{t('تم الإجابة وتأكيد المدخل:', 'Confirmed input:')} {matchingClarif.user_answer_ar}</span>
                              </div>
                            ) : (
                              <div className="bg-amber-50/90 dark:bg-amber-950/50 p-3.5 rounded-xl border border-amber-300 dark:border-amber-700 space-y-2.5">
                                <div className="text-xs sm:text-sm font-bold text-amber-950 dark:text-amber-200 flex items-center gap-1.5">
                                  <HelpCircleIcon className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                                  <span>{t('يرجى اختيار وتأكيد القيمة المناسبة:', 'Please select or enter a value:')}</span>
                                </div>
                                {matchingClarif.options && matchingClarif.options.length > 0 ? (
                                  <div className="flex flex-wrap gap-2">
                                    {matchingClarif.options.map((opt: string, oIdx: number) => (
                                      <button
                                        key={oIdx}
                                        type="button"
                                        onClick={() => handleAnswerClarification(matchingClarif.id, opt)}
                                        className="px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-amber-400 dark:border-amber-600 text-[#006547] dark:text-emerald-300 font-bold text-xs sm:text-sm hover:bg-amber-100 shadow-2xs transition-all cursor-pointer active:scale-98"
                                      >
                                        {opt}
                                      </button>
                                    ))}
                                  </div>
                                ) : (
                                  <div className="flex gap-2">
                                    <input
                                      type="text"
                                      placeholder={t('اكتب القيمة أو التبرير المعتمد...', 'Enter value or justification...')}
                                      className="flex-1 px-3 py-2 border border-amber-300 dark:border-amber-700 rounded-xl text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          handleAnswerClarification(
                                            matchingClarif.id,
                                            (e.target as HTMLInputElement).value
                                          );
                                        }
                                      }}
                                    />
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        )}

                        {/* Natural References under assistant reply (no RAG jargon) */}
                        {!isUser && m.citations && m.citations.length > 0 ? (
                          <div className="pt-2.5 border-t border-[#E5E3DE] dark:border-slate-700 space-y-2">
                            <div className="text-xs font-bold text-[#006547] dark:text-emerald-400 flex items-center gap-1.5">
                              <FileTextIcon className="w-3.5 h-3.5" />
                              <span>{t(`من ملفاتك المرجعية (${m.citations.length}):`, `From your files (${m.citations.length}):`)}</span>
                            </div>
                            <div className="space-y-1.5 max-h-40 overflow-y-auto">
                              {m.citations.map((c: any, cIdx: number) => (
                                <div
                                  key={cIdx}
                                  className="bg-white dark:bg-slate-900 p-2.5 rounded-lg text-xs text-slate-800 dark:text-slate-200 border border-[#DCDAD5] dark:border-slate-700 break-words [overflow-wrap:anywhere]"
                                >
                                  <div className="font-bold text-[#09331F] dark:text-emerald-300">
                                    {formatDocTitle(c.title_ar)} • {c.section_title}
                                  </div>
                                  <p className="italic text-slate-600 dark:text-slate-400 mt-0.5">"{c.quote_text}"</p>
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={chatBottomRef} />
            </div>

            {/* Prompt Input Footer (with Image Clipboard Paste + Paperclip Attach Button) */}
            <div className="border-t border-[#E5E3DE] dark:border-slate-700 pt-3.5 flex items-center gap-2.5">
              <HoverTooltip
                title={t('إرفاق ملف أو صورة', 'Attach File or Image')}
                description={t('رفع مستندات أو صور مباشرة أو لصق لقطة شاشة في المحادثة.', 'Upload documents or images directly, or paste a screenshot into chat.')}
                side="top"
              >
                <button
                  type="button"
                  disabled={uploadingDocs || !sessionId}
                  onClick={() => fileInputRef.current?.click()}
                  className="p-3 rounded-xl bg-[#F8F8F6] dark:bg-slate-800 hover:bg-[#EFECE6] dark:hover:bg-slate-700 border border-[#DCDAD5] dark:border-slate-600 text-[#006547] dark:text-emerald-400 cursor-pointer shrink-0 disabled:opacity-40"
                  aria-label={t('إرفاق ملف أو صورة', 'Attach file or image')}
                >
                  <FileUpIcon className="w-5 h-5" />
                </button>
              </HoverTooltip>
              <textarea
                rows={3}
                value={userPromptText}
                onChange={(e) => setUserPromptText(e.target.value)}
                onPaste={(e) => {
                  const items = e.clipboardData?.items;
                  if (items) {
                    const pastedImages: File[] = [];
                    for (let k = 0; k < items.length; k++) {
                      const it = items[k];
                      if (it.kind === 'file' && it.type.startsWith('image/')) {
                        const f = it.getAsFile();
                        if (f) pastedImages.push(f);
                      }
                    }
                    if (pastedImages.length > 0) {
                      e.preventDefault();
                      uploadFilesList(pastedImages);
                      return;
                    }
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendMessage();
                  }
                }}
                placeholder={t(
                  'اكتب سؤالك ببساطة أو اطلب تعديلاً (أو الصق لقطة شاشة هنا مباشرة)...',
                  'Ask a question simply, request a proposal edit, or paste a screenshot...'
                )}
                className="flex-1 p-3 text-sm sm:text-[15px] bg-[#F8F8F6] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-600 rounded-xl text-slate-900 dark:text-slate-100 focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-[#006547]"
              />
              <button
                type="button"
                disabled={sendingMsg || !userPromptText.trim()}
                onClick={() => handleSendMessage()}
                className="px-5 py-3.5 rounded-xl bg-[#006547] hover:bg-[#09331F] text-white text-sm font-bold flex items-center gap-2 shadow-xs disabled:opacity-40 shrink-0 cursor-pointer"
              >
                <SendIcon className="w-4 h-4 text-[#F79C1E]" />
                <span>{sendingMsg ? t('جاري الرد...', 'Thinking...') : t('إرسال', 'Send')}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right Column: Decision Cards & Session Actions */}
        <div className={isChatExpanded ? 'lg:col-span-12 space-y-4' : 'lg:col-span-4 space-y-4'}>
          {/* Proposals & Decision Cards Panel */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#DCDAD5] dark:border-slate-700 p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-[#E5E3DE] dark:border-slate-700 pb-3 flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <SparklesIcon className="w-4 h-4 text-[#F79C1E]" />
                <h3 className="text-sm font-extrabold text-[#09331F] dark:text-emerald-300">
                  {t('توصيات مصفوفة RCSA المستنبطة', 'Proposed RCSA Matrix Entries')}
                </h3>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {pendingProposalsCount > 0 && (
                  <button
                    type="button"
                    onClick={handleAcceptAllProposals}
                    className="text-[10px] px-2.5 py-1 rounded-lg bg-[#006547] hover:bg-[#09331F] text-white font-bold flex items-center gap-1 cursor-pointer shadow-2xs tabular-nums whitespace-nowrap shrink-0"
                  >
                    <CheckIcon className="w-3 h-3 text-[#F79C1E] shrink-0" />
                    <span>{t('قبول الكل', 'Accept All')} ({pendingProposalsCount})</span>
                  </button>
                )}
                <span className="text-[10px] px-2 py-0.5 bg-[#F8F8F6] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-700 rounded-md font-bold text-[#09331F] dark:text-slate-200 tabular-nums whitespace-nowrap shrink-0">
                  {proposals.length} ({acceptedProposalsCount} {t('مقبولة', 'accepted')})
                </span>
                {proposals.length > 0 && (
                  <span
                    data-testid="proposals-confidence-summary"
                    className="text-[10px] px-2 py-0.5 rounded-md border border-[#DCDAD5] dark:border-slate-700 bg-white dark:bg-slate-900 font-bold tabular-nums inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <span className="text-[#006547] dark:text-emerald-400">
                      {confirmedProposalsCount} {t('مؤكد', 'Confirmed')}
                    </span>
                    {suspectedProposalsCount > 0 && (
                      <>
                        <span className="text-slate-300 dark:text-slate-600">•</span>
                        <span className="text-amber-700 dark:text-amber-300">
                          {suspectedProposalsCount} {t('مشتبه فيه', 'Suspected')}
                        </span>
                      </>
                    )}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setShowProposalsPanel(!showProposalsPanel)}
                  className="text-slate-600 dark:text-slate-400 hover:text-slate-900 p-1 cursor-pointer shrink-0"
                  title={showProposalsPanel ? 'طي اللوحة' : 'توسيع اللوحة'}
                >
                  {showProposalsPanel ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {showProposalsPanel && (
              <div>
                {proposals.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-600 dark:text-slate-400 bg-[#F8F8F6] dark:bg-slate-800 rounded-xl border border-[#DCDAD5] dark:border-slate-700 space-y-2">
                    <p className="font-bold text-[#09331F] dark:text-emerald-300">
                      {t('لا توجد توصيات RCSA مولّدة بعد في هذه الجلسة.', 'No RCSA proposals generated in this session yet.')}
                    </p>
                    <p>
                      {t(
                        'اضغط على زر "توليد مصفوفة RCSA بدقة عالية" في نافذة المحادثة لاستخراج المخاطر والضوابط.',
                        'Click "Generate RCSA Proposals" in the chat pane to extract risks and controls.'
                      )}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3.5 max-h-[540px] overflow-y-auto pl-1 pr-1" data-testid="agent-proposals-list">
                    {proposals.map((p, propIdx) => {
                      const data = p.proposal_data || {};
                      const isAccepted = p.status === 'ACCEPTED' || p.status === 'MODIFIED_ACCEPTED';
                      const isRejected = p.status === 'REJECTED';
                      const isEditing = editingProposalId === p.id;
                      const keyRiskLabel = data.key_risk === 'YES' ? 'yes' : 'no';
                      const nfiOverall = data.nfi_overall || '-';
                      const nfiDims = data.phase2c_inputs?.nfi;
                      const confidencePct = Math.max(
                        40,
                        Math.min(99, Math.round(Number(data.confidence_score_pct ?? 85)))
                      );
                      const isSuspectedRisk =
                        data.confidence_level === 'SUSPECTED' || (!data.confidence_level && confidencePct < 75);

                      return (
                        <div
                          key={p.id}
                          data-testid={`proposal-card-${propIdx + 1}`}
                          className={`p-4 rounded-xl border space-y-3 transition-all ${
                            isAccepted
                              ? 'border-[#006547] bg-emerald-50/40 dark:bg-emerald-950/30'
                              : isRejected
                                ? 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 opacity-60'
                                : 'border-[#DCDAD5] dark:border-slate-700 bg-[#F8F8F6] dark:bg-slate-800'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="space-y-1.5 flex-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-[10px] font-extrabold px-2 py-0.5 rounded bg-[#F79C1E] text-[#09331F] font-mono tabular-nums">
                                  #{propIdx + 1}
                                </span>
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#09331F] text-[#F79C1E] font-mono tabular-nums">
                                  {data.risk_id || p.id}
                                </span>
                                <span
                                  data-testid={`proposal-confidence-${propIdx + 1}`}
                                  className={`text-[10px] font-extrabold px-2 py-0.5 rounded border tabular-nums ${
                                    isSuspectedRisk
                                      ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 border-amber-300 dark:border-amber-700'
                                      : 'bg-emerald-50 dark:bg-emerald-950/60 text-[#006547] dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                                  }`}
                                >
                                  {isSuspectedRisk ? t('مشتبه فيه', 'Suspected') : t('مؤكد', 'Confirmed')} · {confidencePct}%
                                </span>
                                <span
                                  className={`text-[10px] font-bold px-2 py-0.5 rounded border font-mono ${
                                    keyRiskLabel === 'yes'
                                      ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-900 dark:text-rose-200 border-rose-300 dark:border-rose-700'
                                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-[#DCDAD5] dark:border-slate-600'
                                  }`}
                                >
                                  Key Risk: {keyRiskLabel}
                                </span>
                                {(data.taxonomy_l1_ar || data.taxonomy_l2_ar) && (
                                  <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-[#006547] dark:text-emerald-300 border border-emerald-200 dark:border-emerald-700 font-semibold">
                                    {data.taxonomy_l1_id ? `[${data.taxonomy_l1_id}] ` : ''}
                                    {data.taxonomy_l1_ar || ''}
                                    {data.taxonomy_l2_ar
                                      ? ` ← ${data.taxonomy_l2_id ? `[${data.taxonomy_l2_id}] ` : ''}${data.taxonomy_l2_ar}`
                                      : ''}
                                  </span>
                                )}
                                {data.esg_pillar && (
                                  <span className="text-[10px] px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 border border-amber-200 dark:border-amber-700 font-semibold">
                                    ESG: {data.esg_pillar}
                                  </span>
                                )}
                              </div>
                              {data.process_name_ar && (
                                <div className="text-[10px] font-bold text-[#006547] dark:text-emerald-400">
                                  {t('العملية:', 'Process:')} {data.process_name_ar}
                                </div>
                              )}
                              {data.strategic_objective_ar && (
                                <div className="text-[10px] font-semibold text-slate-600 dark:text-slate-400">
                                  {t('الهدف الاستراتيجي:', 'Strategic Objective:')} {data.strategic_objective_ar}
                                </div>
                              )}
                              <h4 className="text-xs font-extrabold text-[#09331F] dark:text-slate-100">
                                {data.risk_title_ar || data.process_name_ar}
                              </h4>
                              <div className="text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed break-words [overflow-wrap:anywhere]">
                                {renderInlineMarkdown(formatMessageDisplay(data.description_ar || data.risk_description_ar), false)}
                              </div>
                              {data.confidence_reason_ar && (
                                <div
                                  className={`text-[10px] px-2.5 py-1.5 rounded-lg border leading-snug ${
                                    isSuspectedRisk
                                      ? 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-950 dark:text-amber-200'
                                      : 'bg-emerald-50/60 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-[#09331F] dark:text-emerald-200'
                                  }`}
                                >
                                  <span className="font-bold">{t('تبرير التأكد:', 'Confidence Basis:')} </span>
                                  <span>{data.confidence_reason_ar}</span>
                                </div>
                              )}

                              <div className="grid grid-cols-2 gap-2 text-[10px] pt-1 tabular-nums">
                                <div className="bg-white dark:bg-slate-900 p-2 rounded-lg border border-[#DCDAD5] dark:border-slate-700">
                                  <span className="font-bold text-[#006547] dark:text-emerald-400">{t('الأثر المالي الفردي:', 'Single Impact:')} </span>
                                  <span className="font-bold text-slate-900 dark:text-slate-100 font-mono">
                                    {Number(data.financial_impact_amount || data.expected_loss_egp || 0).toLocaleString()} {t('ج.م', 'EGP')}
                                  </span>
                                </div>
                                <div className="bg-white dark:bg-slate-900 p-2 rounded-lg border border-[#DCDAD5] dark:border-slate-700">
                                  <span className="font-bold text-[#006547] dark:text-emerald-400">{t('التكرار / المتلازم:', 'Freq / Inherent:')} </span>
                                  <span className="font-bold text-slate-900 dark:text-slate-100">
                                    {data.inherent_frequency_text || 'مرة واحدة كل سنة'} ({data.inherent_rating || '-'})
                                  </span>
                                </div>
                                {data.effective_max_rrf !== undefined && data.effective_max_rrf !== null && (
                                  <div className="bg-white dark:bg-slate-900 p-2 rounded-lg border border-[#DCDAD5] dark:border-slate-700">
                                    <span className="font-bold text-[#006547] dark:text-emerald-400">MAX RRF: </span>
                                    <span className="font-bold text-slate-900 dark:text-slate-100 font-mono">
                                      {Math.round(Number(data.effective_max_rrf || 0) * 100)}%
                                      {data.selected_workbook_rrf_key ? ` (${data.selected_workbook_rrf_key})` : ''}
                                    </span>
                                  </div>
                                )}
                                {data.residual_loss_amount !== undefined && data.residual_loss_amount !== null && (
                                  <div className="bg-white dark:bg-slate-900 p-2 rounded-lg border border-[#DCDAD5] dark:border-slate-700">
                                    <span className="font-bold text-[#006547] dark:text-emerald-400">{t('المتبقي', 'Residual')} ({data.residual_rating || '-'}): </span>
                                    <span className="font-bold text-slate-900 dark:text-slate-100 font-mono">
                                      {Number(data.residual_loss_amount || 0).toLocaleString()} {t('ج.م', 'EGP')}
                                    </span>
                                  </div>
                                )}
                                <div className="col-span-2 bg-white dark:bg-slate-900 p-2 rounded-lg border border-[#DCDAD5] dark:border-slate-700 flex items-center justify-between gap-2 flex-wrap">
                                  <div>
                                    <span className="font-bold text-[#006547] dark:text-emerald-400">{t('الأثر غير المالي (NFI):', 'Non-Financial Impact (NFI):')} </span>
                                    <span className="font-bold text-slate-900 dark:text-slate-100 font-mono">{nfiOverall}</span>
                                  </div>
                                  {nfiDims && (
                                    <span className="text-[9px] text-slate-600 dark:text-slate-400 font-mono">
                                      {t('خدمة', 'Svc')}:{nfiDims.service?.rating || '-'} | {t('سمعة', 'Rep')}:{nfiDims.reputation?.rating || '-'} | {t('رقابي', 'Reg')}:{nfiDims.regulatory?.rating || '-'} | {t('قانوني', 'Leg')}:{nfiDims.legal?.rating || '-'}
                                    </span>
                                  )}
                                </div>
                              </div>

                              {data.corrective_action_ar && (
                                <div className="p-2 rounded-lg bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-700 text-[10px] text-amber-950 dark:text-amber-200">
                                  <span className="font-bold">{t('الإجراء التصحيحي:', 'Corrective Action:')} </span>
                                  <span>{data.corrective_action_ar}</span>
                                </div>
                              )}
                            </div>

                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded shrink-0 ${
                                isAccepted
                                  ? 'bg-[#006547] text-white'
                                  : isRejected
                                    ? 'bg-slate-400 text-white'
                                    : 'bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-700'
                              }`}
                            >
                              {isAccepted ? t('تم القبول ✓', 'Accepted ✓') : isRejected ? t('تم الاستبعاد ✗', 'Rejected ✗') : t('بانتظار القرار', 'Pending')}
                            </span>
                          </div>

                          {/* Proposed Controls Preview */}
                          {Array.isArray(data.controls) && data.controls.length > 0 && (
                            <div className="space-y-1.5">
                              {data.controls.map((ctrl: any, ctrlIdx: number) => {
                                const ctrlTypeLabel =
                                  ctrl.control_type_label_ar ||
                                  ctrl.control_type_raw ||
                                  (ctrl.design_classification === 'DETECTIVE'
                                    ? 'ضوابط رقابية كاشفة'
                                    : ctrl.design_classification === 'CORRECTIVE'
                                      ? 'ضوابط رقابية تصحيحية'
                                      : 'ضوابط رقابية مانعة');
                                const ctrlAutoLabel =
                                  ctrl.control_method_label_ar ||
                                  ctrl.control_method_raw ||
                                  (ctrl.automation_level === 'AUTOMATED'
                                    ? 'آلي'
                                    : ctrl.automation_level === 'SEMI_AUTOMATED'
                                      ? 'شبه آلي'
                                      : 'يدوي');
                                const ctrlFreq = String(ctrl.control_frequency_raw || '').replace(/\n/g, ' / ');
                                return (
                                  <div
                                    key={ctrl.control_id || ctrlIdx}
                                    className="bg-white dark:bg-slate-900 p-2.5 rounded-lg border border-[#DCDAD5] dark:border-slate-700 text-[10px] space-y-1"
                                  >
                                    <div className="font-bold text-[#09331F] dark:text-emerald-300 flex items-center justify-between gap-2 flex-wrap">
                                      <span className="flex items-center gap-1">
                                        <ShieldCheckIcon className="w-3.5 h-3.5 text-[#006547] dark:text-emerald-400 shrink-0" />
                                        <span>
                                          {ctrl.control_name_ar
                                            ? `${ctrl.control_name_ar} (${ctrl.control_id})`
                                            : `الضابط الرقابي (${ctrl.control_id})`}
                                        </span>
                                      </span>
                                      <span className="text-[10px] font-bold text-[#006547] dark:text-emerald-400">
                                        {ctrlTypeLabel} • {ctrlAutoLabel}
                                      </span>
                                    </div>
                                    <div className="text-slate-700 dark:text-slate-300 leading-relaxed">{ctrl.description_ar}</div>
                                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[9px] text-slate-600 dark:text-slate-400 pt-0.5">
                                      {ctrl.effectiveness_raw && (
                                        <span className="font-bold text-[#09331F] dark:text-emerald-300">
                                          {t('الفعالية:', 'Effectiveness:')} {ctrl.effectiveness_raw}
                                        </span>
                                      )}
                                      {ctrlFreq && (
                                        <span>• {t('الدورية:', 'Freq:')} {ctrlFreq}</span>
                                      )}
                                      {ctrl.control_owner && (
                                        <span>• {t('المالك:', 'Owner:')} {ctrl.control_owner}</span>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {/* Self-Critique QA */}
                          {data.qa_critique && (
                            <div className="pt-1.5 border-t border-[#E5E3DE] dark:border-slate-700 text-[10px] space-y-1">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-slate-700 dark:text-slate-300 font-mono tabular-nums">
                                <span className="font-bold text-[#006547] dark:text-emerald-400">
                                  QA: {data.qa_critique.passed_rules_count}/{data.qa_critique.checked_rules_count} ({data.qa_critique.qa_score_pct}%)
                                </span>
                                {Array.isArray(data.qa_critique.auto_repaired_issues) && data.qa_critique.auto_repaired_issues.length > 0 && (
                                  <span className="text-slate-600 dark:text-slate-400">
                                    {t('تصحيح تلقائي', 'Auto-repaired')} ({data.qa_critique.auto_repaired_issues.length})
                                  </span>
                                )}
                              </div>
                              {data.qa_critique.loss_calibration_alert && (
                                <div className="p-2 rounded-lg bg-[#FEF6E6] dark:bg-amber-950/50 border border-[#F5D38E] dark:border-amber-700 text-[#78350F] dark:text-amber-200 leading-relaxed font-sans">
                                  {data.qa_critique.loss_calibration_alert}
                                </div>
                              )}
                            </div>
                          )}

                          {/* Inline Edit Form */}
                          {isEditing && (
                            <div className="p-3 bg-white dark:bg-slate-900 rounded-xl border border-[#006547] space-y-2.5 text-xs">
                              <div className="font-bold text-[#006547] dark:text-emerald-400">
                                {t('تعديل بيانات التوصية:', 'Edit proposal fields:')}
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold text-slate-700 dark:text-slate-300 mb-0.5">
                                  {t('اسم العملية:', 'Process Name:')}
                                </label>
                                <input
                                  type="text"
                                  value={editFormData.process_name_ar || ''}
                                  onChange={(e) =>
                                    setEditFormData({ ...editFormData, process_name_ar: e.target.value })
                                  }
                                  className="w-full px-2.5 py-1.5 border border-[#DCDAD5] dark:border-slate-600 rounded-lg text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold text-slate-700 dark:text-slate-300 mb-0.5">
                                  {t('عنوان المخاطرة:', 'Risk Title:')}
                                </label>
                                <input
                                  type="text"
                                  value={editFormData.risk_title_ar || ''}
                                  onChange={(e) =>
                                    setEditFormData({ ...editFormData, risk_title_ar: e.target.value })
                                  }
                                  className="w-full px-2.5 py-1.5 border border-[#DCDAD5] dark:border-slate-600 rounded-lg text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold text-slate-700 dark:text-slate-300 mb-0.5">
                                  {t('وصف المخاطرة:', 'Risk Description:')}
                                </label>
                                <textarea
                                  rows={2}
                                  value={editFormData.description_ar || ''}
                                  onChange={(e) =>
                                    setEditFormData({
                                      ...editFormData,
                                      description_ar: e.target.value,
                                      risk_description_ar: e.target.value,
                                    })
                                  }
                                  className="w-full px-2.5 py-1.5 border border-[#DCDAD5] dark:border-slate-600 rounded-lg text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                                />
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <div>
                                  <label className="block text-[10px] font-bold text-slate-700 dark:text-slate-300 mb-0.5">
                                    {t('الأثر المالي الفردي المقدر (ج.م):', 'Estimated Single Impact (EGP):')}
                                  </label>
                                  <input
                                    type="number"
                                    value={editFormData.financial_impact_amount || 0}
                                    onChange={(e) =>
                                      setEditFormData({
                                        ...editFormData,
                                        financial_impact_amount: Number(e.target.value),
                                        single_incident_max_loss: Number(e.target.value),
                                      })
                                    }
                                    className="w-full px-2.5 py-1.5 border border-[#DCDAD5] dark:border-slate-600 rounded-lg text-xs font-mono tabular-nums bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold text-slate-700 dark:text-slate-300 mb-0.5">
                                    {t('التكرار المتوقع:', 'Expected Frequency:')}
                                  </label>
                                  <select
                                    value={editFormData.inherent_frequency_text || 'مرة واحدة كل سنة'}
                                    onChange={(e) =>
                                      setEditFormData({ ...editFormData, inherent_frequency_text: e.target.value })
                                    }
                                    className="w-full px-2.5 py-1.5 border border-[#DCDAD5] dark:border-slate-600 rounded-lg text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                                  >
                                    <option value="مرة كل سنتين">مرة كل سنتين</option>
                                    <option value="مرة واحدة كل سنة">مرة واحدة كل سنة</option>
                                    <option value="مرة واحدة كل نصف سنة">مرة واحدة كل نصف سنة</option>
                                    <option value="مرة واحدة كل ربع سنة">مرة واحدة كل ربع سنة</option>
                                    <option value="مرة واحدة كل شهر">مرة واحدة كل شهر</option>
                                  </select>
                                </div>
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold text-slate-700 dark:text-slate-300 mb-0.5">
                                  {t('الإجراء التصحيحي (إن وجد):', 'Corrective Action (if needed):')}
                                </label>
                                <input
                                  type="text"
                                  value={editFormData.corrective_action_ar || ''}
                                  onChange={(e) =>
                                    setEditFormData({ ...editFormData, corrective_action_ar: e.target.value })
                                  }
                                  className="w-full px-2.5 py-1.5 border border-[#DCDAD5] dark:border-slate-600 rounded-lg text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                                />
                              </div>
                              <div className="flex justify-end gap-2 pt-1">
                                <button
                                  type="button"
                                  onClick={() => setEditingProposalId(null)}
                                  className="px-2.5 py-1 rounded-lg bg-[#F3F4F2] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-600 text-slate-800 dark:text-slate-200 text-[11px] font-bold cursor-pointer"
                                >
                                  {t('إلغاء', 'Cancel')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleProposalDecision(p.id, 'MODIFIED_ACCEPTED', editFormData)
                                  }
                                  className="px-3 py-1 rounded-lg bg-[#006547] text-white text-[11px] font-bold cursor-pointer"
                                >
                                  {t('حفظ وقبول التعديل ✓', 'Save & Accept ✓')}
                                </button>
                              </div>
                            </div>
                          )}

                          {/* Evidence Citations */}
                          {p.citations && p.citations.length > 0 && (
                            <div className="bg-white dark:bg-slate-900 p-2.5 rounded-lg border border-[#DCDAD5] dark:border-slate-700 text-[10px] text-slate-800 dark:text-slate-200 space-y-1 break-words [overflow-wrap:anywhere]">
                              <div className="font-bold text-[#006547] dark:text-emerald-400 flex items-center gap-1">
                                <FileTextIcon className="w-3.5 h-3.5 shrink-0" />
                                <span>{t('المرجع من ملفاتك:', 'Source Reference:')} ({formatDocTitle(p.citations[0].title_ar)})</span>
                              </div>
                              <p className="italic text-slate-600 dark:text-slate-400">"{p.citations[0].quote_text}"</p>
                            </div>
                          )}

                          {/* Decision Buttons */}
                          {!isRejected && !isEditing && (
                            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E5E3DE] dark:border-slate-700">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingProposalId(p.id);
                                  setEditFormData({
                                    process_name_ar: data.process_name_ar || '',
                                    risk_title_ar: data.risk_title_ar || data.process_name_ar,
                                    description_ar: data.description_ar || data.risk_description_ar || '',
                                    financial_impact_amount: data.financial_impact_amount || 151000,
                                    inherent_frequency_text: data.inherent_frequency_text || 'مرة واحدة كل سنة',
                                    corrective_action_ar: data.corrective_action_ar || '',
                                  });
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-600 text-slate-800 dark:text-slate-200 hover:bg-[#EFECE6] dark:hover:bg-slate-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <Edit3Icon className="w-3.5 h-3.5 text-[#006547] dark:text-emerald-400" />
                                <span>{t('تعديل', 'Edit')}</span>
                              </button>
                              {!isAccepted && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleProposalDecision(p.id, 'REJECT')}
                                    className="px-3 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-700 text-rose-900 dark:text-rose-200 hover:bg-rose-100 text-xs font-bold flex items-center gap-1 cursor-pointer"
                                  >
                                    <XIcon className="w-3.5 h-3.5 text-rose-700 dark:text-rose-400" />
                                    <span>{t('رفض', 'Reject')}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleProposalDecision(p.id, 'ACCEPT')}
                                    className="px-3.5 py-1.5 rounded-lg bg-[#006547] hover:bg-[#09331F] text-white text-xs font-bold flex items-center gap-1 shadow-xs cursor-pointer"
                                  >
                                    <CheckIcon className="w-3.5 h-3.5 text-[#F79C1E]" />
                                    <span>{t('قبول التوصية', 'Accept')}</span>
                                  </button>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Persistent Navigation Footer */}
          <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-[#DCDAD5] dark:border-slate-700 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                onNavigate?.({
                  page: 'backend-rcsa',
                  unitId: selectedUnitId,
                  sessionId: sessionId || undefined,
                  mode: session?.workflow_mode,
                });
              }}
              className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-[#F8F8F6] dark:bg-slate-800 hover:bg-[#EFECE6] dark:hover:bg-slate-700 text-[#09331F] dark:text-slate-100 border border-[#DCDAD5] dark:border-slate-600 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ArrowRightIcon className="w-4 h-4 text-[#006547] dark:text-emerald-400" />
              <span>{t('إعداد التقييم الموجه', 'Guided Assessment Wizard')}</span>
            </button>

            <button
              type="button"
              onClick={handleCreateDraftAndOpenReview}
              className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-[#006547] hover:bg-[#09331F] text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs cursor-pointer active:scale-98"
            >
              <TablePropertiesIcon className="w-4 h-4 text-[#F79C1E]" />
              <span>{t('المتابعة إلى مصفوفة التقييم والاعتماد', 'Continue to RCSA Matrix')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Inline Modal: Edit Business Unit */}
      {editUnitModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4" dir={dir}>
          <form
            onSubmit={handleSaveUnitEdit}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-[#DCDAD5] dark:border-slate-700 shadow-xl w-full max-w-lg p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#E5E3DE] dark:border-slate-700 pb-3">
              <h3 className="text-sm font-extrabold text-[#09331F] dark:text-emerald-300">
                {t('تعديل بيانات الوحدة المصرفية', 'Edit Business Unit')}
              </h3>
              <button
                type="button"
                onClick={() => setEditUnitModal(null)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="إغلاق"
              >
                <XIcon className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold mb-1 text-slate-800 dark:text-slate-200">{t('اسم الوحدة (عربي)', 'Unit Name (AR)')}</label>
                <input
                  type="text"
                  required
                  value={editUnitDraft.name_ar}
                  onChange={(e) => setEditUnitDraft({ ...editUnitDraft, name_ar: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-[#DCDAD5] dark:border-slate-600 bg-[#F8F8F6] dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1 text-slate-800 dark:text-slate-200">{t('الاسم الإنجليزي', 'Unit Name (EN)')}</label>
                  <input
                    type="text"
                    required
                    value={editUnitDraft.name_en}
                    onChange={(e) => setEditUnitDraft({ ...editUnitDraft, name_en: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DCDAD5] dark:border-slate-600 bg-[#F8F8F6] dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1 text-slate-800 dark:text-slate-200">{t('كود الوحدة', 'Unit Code')}</label>
                  <input
                    type="text"
                    required
                    value={editUnitDraft.code}
                    onChange={(e) => setEditUnitDraft({ ...editUnitDraft, code: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DCDAD5] dark:border-slate-600 bg-[#F8F8F6] dark:bg-slate-800 font-mono text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold mb-1 text-slate-800 dark:text-slate-200">{t('الوصف', 'Description')}</label>
                <textarea
                  rows={2}
                  value={editUnitDraft.description}
                  onChange={(e) => setEditUnitDraft({ ...editUnitDraft, description: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-[#DCDAD5] dark:border-slate-600 bg-[#F8F8F6] dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E5E3DE] dark:border-slate-700">
              <button
                type="button"
                onClick={() => setEditUnitModal(null)}
                className="px-3.5 py-2 rounded-xl bg-[#F3F4F2] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-600 text-xs font-bold cursor-pointer"
              >
                {t('إلغاء', 'Cancel')}
              </button>
              <button
                type="submit"
                disabled={crudBusy}
                data-testid="agent-save-unit-edit-btn"
                className="px-4 py-2 rounded-xl bg-[#006547] hover:bg-[#09331F] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {crudBusy ? t('جارٍ الحفظ...', 'Saving...') : t('حفظ التعديلات', 'Save Changes')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Inline Modal: Confirm Delete Business Unit */}
      {deleteUnitConfirm && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4" dir={dir}>
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-rose-300 dark:border-rose-700 shadow-xl w-full max-w-md p-5 space-y-4">
            <h3 className="text-sm font-extrabold text-rose-800 dark:text-rose-300">
              {t('تأكيد حذف الوحدة المصرفية', 'Confirm Unit Deletion')}
            </h3>
            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              {t(
                `هل أنت متأكد من حذف الوحدة "${deleteUnitConfirm.name_ar}" (${deleteUnitConfirm.code}) وجميع الملفات والمسودات المرتبطة بها؟`,
                `Are you sure you want to delete unit "${deleteUnitConfirm.name_en}" (${deleteUnitConfirm.code}) and its associated files and drafts?`
              )}
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteUnitConfirm(null)}
                className="px-3.5 py-2 rounded-xl bg-[#F3F4F2] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-600 text-xs font-bold cursor-pointer"
              >
                {t('إلغاء', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={crudBusy}
                data-testid="agent-confirm-delete-unit-btn"
                onClick={handleConfirmDeleteUnit}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {crudBusy ? t('جارٍ الحذف...', 'Deleting...') : t('حذف الوحدة نهائياً', 'Delete Unit Permanently')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Inline Modal: Edit File Metadata */}
      {editFileModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4" dir={dir}>
          <form
            onSubmit={handleSaveFileEdit}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-[#DCDAD5] dark:border-slate-700 shadow-xl w-full max-w-md p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#E5E3DE] dark:border-slate-700 pb-3">
              <h3 className="text-sm font-extrabold text-[#09331F] dark:text-emerald-300">
                {t('تعديل بيانات الملف', 'Edit File Metadata')}
              </h3>
              <button
                type="button"
                onClick={() => setEditFileModal(null)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="إغلاق"
              >
                <XIcon className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold mb-1 text-slate-800 dark:text-slate-200">{t('اسم الملف', 'Filename')}</label>
                <input
                  type="text"
                  required
                  value={editFileDraft.filename}
                  onChange={(e) => setEditFileDraft({ ...editFileDraft, filename: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-[#DCDAD5] dark:border-slate-600 bg-[#F8F8F6] dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block font-bold mb-1 text-slate-800 dark:text-slate-200">{t('تصنيف الملف', 'File Type')}</label>
                <select
                  value={editFileDraft.file_type}
                  onChange={(e) => setEditFileDraft({ ...editFileDraft, file_type: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-[#DCDAD5] dark:border-slate-600 bg-[#F8F8F6] dark:bg-slate-800 font-bold text-slate-900 dark:text-slate-100"
                >
                  <option value="SOP">SOP — دليل إجراءات</option>
                  <option value="INCIDENT_LOG">INCIDENT_LOG — سجل حوادث</option>
                  <option value="AUDIT_REPORT">AUDIT_REPORT — تقرير تفتيش</option>
                  <option value="PREVIOUS_RCSA">PREVIOUS_RCSA — تقييم سابق</option>
                  <option value="SUPPORTING">SUPPORTING — مستند داعم</option>
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1 text-slate-800 dark:text-slate-200">{t('الوحدة المرتبطة', 'Assigned Business Unit')}</label>
                <select
                  value={editFileDraft.unit_id}
                  onChange={(e) => setEditFileDraft({ ...editFileDraft, unit_id: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-[#DCDAD5] dark:border-slate-600 bg-[#F8F8F6] dark:bg-slate-800 font-bold text-slate-900 dark:text-slate-100"
                >
                  {businessUnits.map((bu) => (
                    <option key={bu.id} value={bu.id}>
                      {bu.name_ar} ({bu.code})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E5E3DE] dark:border-slate-700">
              <button
                type="button"
                onClick={() => setEditFileModal(null)}
                className="px-3.5 py-2 rounded-xl bg-[#F3F4F2] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-600 text-xs font-bold cursor-pointer"
              >
                {t('إلغاء', 'Cancel')}
              </button>
              <button
                type="submit"
                disabled={crudBusy}
                data-testid="agent-save-file-edit-btn"
                className="px-4 py-2 rounded-xl bg-[#006547] hover:bg-[#09331F] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {crudBusy ? t('جارٍ الحفظ...', 'Saving...') : t('حفظ التعديلات', 'Save Changes')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Inline Modal: Confirm Permanent Delete File */}
      {deleteFileConfirm && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4" dir={dir}>
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-rose-300 dark:border-rose-700 shadow-xl w-full max-w-md p-5 space-y-4">
            <h3 className="text-sm font-extrabold text-rose-800 dark:text-rose-300">
              {t('تأكيد حذف الملف نهائياً', 'Confirm Permanent File Deletion')}
            </h3>
            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              {t(
                `هل أنت متأكد من حذف الملف "${deleteFileConfirm.title_ar || deleteFileConfirm.filename}" نهائياً من قاعدة البيانات؟`,
                `Are you sure you want to permanently delete "${deleteFileConfirm.title_ar || deleteFileConfirm.filename}"?`
              )}
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteFileConfirm(null)}
                className="px-3.5 py-2 rounded-xl bg-[#F3F4F2] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-600 text-xs font-bold cursor-pointer"
              >
                {t('إلغاء', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={crudBusy}
                data-testid="agent-confirm-delete-file-btn"
                onClick={handleConfirmDeleteFile}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {crudBusy ? t('جارٍ الحذف...', 'Deleting...') : t('حذف نهائي', 'Delete Permanently')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
