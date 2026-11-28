import type { DemoSlide, MethodologySlide, RoleSummaryItem } from './demoSlides.js';

export const DEMO_SLIDES_EN: DemoSlide[] = [
  {
    id: 'cover',
    number: 1,
    indexLabel: '01',
    section: 'Executive Overview · 2026',
    title: 'Operational Risk & Control Self-Assessment Platform (RCSA)',
    subtitle:
      'An integrated banking platform at the National Bank of Egypt combining approved calculation rules, image & document reading, colorful executive analytics, direct data entry & file management, and 1:1 official report previews.',
    layout: 'cover',
    jumpTarget: { label: 'Open Executive Dashboard', page: 'dashboard' },
    presenterNotes:
      'Welcome reviewers and highlight that this updated executive edition is built in clear banking language: reading screenshots & documents, simplified rule-checked assistance, NBE 6-chart analytics, direct data entry & database control, and instant Light/Dark + Arabic/English switching.',
    keyQuestion: 'What are the key highlights in this updated release of the platform?',
    keyAnswer:
      'Multimodal image & table reading (up to 16 MB), simplified Q&A with dependency & rule guards, the new 6-chart NBE executive dashboard, direct data entry with file & database record editing, 1:1 official report previews, and bilingual Light/Dark presentation.',
  },
  {
    id: 'before-after',
    number: 2,
    indexLabel: '02',
    section: 'Bank Business Value',
    title: 'Why Did We Need the Platform? Before vs. After Comparison',
    subtitle:
      'Moving from scattered manual spreadsheets to a centralized banking system that cuts preparation time, reads tables from images, and guarantees calculation consistency.',
    layout: 'comparison',
    presenterNotes:
      'Focus on four points that matter to every non-technical reviewer: standardized banking calculations, direct image & spreadsheet ingestion, rule-checked guidance, and 1:1 alignment with the official NBE template.',
    keyQuestion: 'Do business units have to abandon their existing Excel files or screenshots?',
    keyAnswer:
      'No. The platform accepts Excel, PDF, Word, and screenshots of tables (up to 16 MB), supports direct structured data entry, and exports the exact official NBE Excel workbook and green committee PDF.',
  },
  {
    id: 'end-to-end-workflow',
    number: 3,
    indexLabel: '03',
    section: 'End-to-End Journey',
    title: 'The Complete RCSA Lifecycle in 5 Governed Steps',
    subtitle:
      'A unified journey starting from selecting the business unit and uploading files or entering data directly, through automated scoring and independent Checker approval, to 1:1 official export.',
    layout: 'workflow',
    jumpTarget: { label: 'Open New Guided Assessment', page: 'backend-rcsa' },
    presenterNotes:
      'Walk left to right as a practical story: select the unit and data source, upload policy documents/images or enter records directly, review proposals with rule protection, compute official ratings automatically, and submit for independent Checker sign-off.',
  },
  {
    id: 'roles-governance',
    number: 4,
    indexLabel: '04',
    section: 'Governance & Segregation of Duties',
    title: 'Four Platform Roles: Who Can Do What?',
    subtitle:
      'Strict enforcement of Maker – Checker – Auditor – Risk Admin segregation of duties across every business unit.',
    layout: 'roles',
    jumpTarget: { label: 'Open User & Role Management', page: 'admin' },
    presenterNotes:
      'Clarify that a user may act as Maker in one unit and Checker in another as assigned, yet self-approval is strictly blocked across the entire platform—even for central Risk Admins.',
    keyQuestion: 'Can an Internal Auditor edit figures, files, or database records?',
    keyAnswer:
      'Strictly prohibited. The Auditor role has full read-only visibility into all units, approved cycles, and the complete before/after audit trail.',
  },
  {
    id: 'executive-dashboard',
    number: 5,
    indexLabel: '05',
    section: 'Executive Oversight & Visuals',
    title: 'NBE Visual Executive Dashboard: 5 KPIs, 6 Analytics Charts & 5×5 Heatmap',
    subtitle:
      'Real-time bank-wide oversight featuring Corrective Actions, Controls, Key Risks, Total Risks, Risk Profiles, ESG & Control Effectiveness donuts, NFI & Control bars, and historical loss alerts.',
    layout: 'dashboard',
    jumpTarget: { label: 'Open Executive Dashboard', page: 'dashboard' },
    presenterNotes:
      'Showcase the upgraded NBE dashboard matching executive reporting standards: 5 crisp KPI cards, 6 vibrant charts (Control Method, ESG Risks, Control Rating, Non-Financial Impact, Overall Control Effectiveness, Control Types), the 5x5 Inherent vs. Residual heatmap, and Light/Dark + AR/EN responsiveness.',
  },
  {
    id: 'assessment-setup-sources',
    number: 6,
    indexLabel: '06',
    section: 'Flexible Assessment & Data Management',
    title: 'New Assessment Sources + Direct Data Entry & Database Console',
    subtitle:
      'Start from new documents/images, continue an approved cycle in a separate draft, combine both sources, or use the Data Entry & Database Manager to add records and remove outdated files.',
    layout: 'sources',
    jumpTarget: { label: 'Open Data Entry & DB Manager', page: 'data-manager' },
    presenterNotes:
      'Explain how operational teams stay flexible: either launch the 6-step guided wizard from documents/baselines, or open the dedicated Data Entry & DB Manager to upload or delete files and add, edit, or clean up draft risks, controls, incidents, and units safely.',
  },
  {
    id: 'ai-copilot-rag',
    number: 7,
    indexLabel: '07',
    section: 'ORIS AI, Images & Rule Guards',
    title: 'ORIS AI — Operational Risk Intelligence System: Clear Explanations, Image Reading & Rule Protection',
    subtitle:
      'Reads screenshots and scanned files up to 16 MB, explains policies in plain banking language, enforces Key Risk and dependency rules on edits, and improves from your choices.',
    layout: 'agent',
    jumpTarget: { label: 'Open ORIS AI', page: 'agent' },
    presenterNotes:
      'Highlight four practical breakthroughs: (1) reads uploaded images and table screenshots alongside policy PDFs, (2) answers clarification questions cleanly without clutter, (3) rejects unsupported rule violations (especially Residual-only Key Risk) and asks to edit source drivers first, and (4) adapts continuously from approved edits.',
    keyQuestion: 'What happens if someone asks the assistant to make an unsupported change or bypass a dependency?',
    keyAnswer:
      'It politely explains that bank rules require verified evidence before changing derived ratings, and guides the user to update the underlying driver (such as impact or control effectiveness) so the system recalculates automatically.',
  },
  {
    id: 'deterministic-calculations',
    number: 8,
    indexLabel: '08',
    section: 'Calculation Precision',
    title: 'How Are Financial Losses & Control Reductions Calculated? Clear Fixed Rules',
    subtitle:
      'Staff and the assistant describe operational facts, while approved NBE banking formulas calculate every EGP amount and rating with zero guesswork.',
    layout: 'calculations',
    jumpTarget: { label: 'Open RCSA Matrix Table', page: 'rcsa-table' },
    presenterNotes:
      'Walk through the simple banking example: 200,000 EGP single loss × 3 times per year = 600,000 EGP inherent annual loss. With an implemented automated/semi-automated preventive control achieving 90% RRF, residual loss drops to 60,000 EGP. Proposed future controls receive 0% credit until implemented.',
  },
  {
    id: 'nfi-esg-keyrisk',
    number: 9,
    indexLabel: '09',
    section: 'Bank & Central Bank Compliance',
    title: 'Non-Financial Impact (NFI 4×5), Sustainability (ESG) & Residual Key Risk Rule',
    subtitle:
      'Full coverage of NBE Slide 4 NFI dimensions (with "-" option), the 34 CBE sustainable finance ESG cases, and the strict Residual-only Key Risk classification.',
    layout: 'nfi_esg',
    jumpTarget: { label: 'Review NFI & ESG in Matrix', page: 'rcsa-table' },
    presenterNotes:
      'Address key audit calibration points directly: (1) "-" (Not Applicable) is available per NFI dimension with written justification, (2) Worst-case prudence applies the highest active dimension score, and (3) Key Risk triggers strictly from Residual financial impact or NFI >= High—never Inherent ratings.',
  },
  {
    id: 'rcsa-matrix-workbench',
    number: 10,
    indexLabel: '10',
    section: 'Daily Review Workbench',
    title: '29-Column RCSA Matrix (C–AE) & Cell-Level Source Badges',
    subtitle:
      'Complete workspace for Makers and Checkers: visual provenance badges on every cell, stale-calculation export protection, and flexible "Other" options across dropdowns.',
    layout: 'matrix',
    jumpTarget: { label: 'Open 29-Column Matrix', page: 'rcsa-table' },
    presenterNotes:
      'Point out the 5 provenance badges answering "Where did this figure come from?": Original Baseline, Smart Proposal, Draft Edit, Auto-Calculated, and Checker Approved. Any uncalculated edit flags the row and pauses submission/export until recalculated.',
  },
  {
    id: 'reviews-units-audit',
    number: 11,
    indexLabel: '11',
    section: 'Review, Versioning & Audit',
    title: 'Independent Approval, Version Comparison & Complete Audit Trail',
    subtitle:
      'A unified governance loop giving Checkers side-by-side comparisons, mandatory return reasons, historical cycle tracking per unit, and immutable before/after audit records.',
    layout: 'governance',
    jumpTarget: { label: 'Open Checker Reviews', page: 'reviews' },
    presenterNotes:
      'Show how the three governance screens reinforce each other: Checker Reviews compares baseline vs. edited values and requires a written reason when returning a draft; Business Units compares historical versions safely; and Audit Trail captures every field change and file/database update.',
  },
  {
    id: 'official-outputs-ux',
    number: 12,
    indexLabel: '12',
    section: 'Outputs & User Experience',
    title: '1:1 Official Report Preview (with English Standard Values) + Light/Dark & Bilingual UI',
    subtitle:
      'Live preview matching the official green NBE report layout and standardized English column values, paired with instant Light/Dark themes, AR/EN switching, and (?) hover guides.',
    layout: 'outputs',
    jumpTarget: { label: 'Preview Exports in Matrix', page: 'rcsa-table' },
    presenterNotes:
      'Highlight UX & output polish: (1) exact 1:1 visual parity with exported PDF and Excel reports, (2) English standardized rating codes rendered cleanly alongside Arabic narratives, (3) top-bar instant Light/Dark & AR/EN toggles with persistent user preferences and (?) glossary tooltips.',
  },
  {
    id: 'live-demo-walkthrough',
    number: 13,
    indexLabel: '13',
    section: 'Live Demo Plan',
    title: '10-Minute Live Walkthrough & Top Reviewer Q&A',
    subtitle:
      'A practical step-by-step guide to demonstrate every role, the updated dashboard, file & database management, and official exports using ready demo accounts.',
    layout: 'walkthrough',
    jumpTarget: { label: 'Open Live Audit Trail', page: 'audit' },
    presenterNotes:
      'Conclude with the 10-minute agenda: 2 mins Executive Dashboard & Light/Dark + AR/EN with Tarek (EMP-9009), 3 mins image upload + Data Entry & File Manager with Ahmed (EMP-1001), 3 mins 29-column Matrix & 1:1 Preview, and 2 mins independent approval by Sara (EMP-2002) & audit inspection by Hoda (EMP-8008).',
  },
];

export const ROLE_MATRIX_SUMMARY_EN: RoleSummaryItem[] = [
  {
    roleAr: 'Maker (Assessment Preparer)',
    roleEn: 'Maker',
    demoUser: 'Ahmed Mahmoud / Karim Hossam',
    employeeId: 'EMP-1001 / EMP-3003',
    scope: 'Assigned Business Units Only',
    permissions: [
      'Create new drafts or clone approved cycles for update',
      'Upload documents/images, use ORIS AI & Data Entry',
      'Edit draft records, remove unit files, run calculations & submit',
    ],
    restriction: 'Blocked from approving assessments or reviewing own drafts',
  },
  {
    roleAr: 'Independent Checker',
    roleEn: 'Checker',
    demoUser: 'Sara Ibrahim / Mariam Fouad',
    employeeId: 'EMP-2002 / EMP-4004',
    scope: 'Submitted Drafts in Assigned Units',
    permissions: [
      'Inspect full matrix & compare original vs. edited cells',
      'Verify supporting evidence, NFI justifications & ESG tags',
      'Grant final approval or return with mandatory written reason',
    ],
    restriction: 'Read & decision authority only—cannot modify draft data or files',
  },
  {
    roleAr: 'Internal Auditor',
    roleEn: 'Auditor',
    demoUser: 'Hoda Samy',
    employeeId: 'EMP-8008',
    scope: 'Authorized Bank Audit Scope',
    permissions: [
      'View all assessments, approved baselines & historical cycles',
      'Search full before/after Audit Trail across users & actions',
      'Export official committee PDFs & Excel workbooks for inspection',
    ],
    restriction: 'Strictly read-only access—zero edit, delete, or approval rights',
  },
  {
    roleAr: 'Central Risk Administrator',
    roleEn: 'Risk Admin',
    demoUser: 'Tarek Radwan',
    employeeId: 'EMP-9009',
    scope: 'All Bank Business Units',
    permissions: [
      'Manage users, RBAC permissions, business units & database records',
      'Enter direct risk/incident/control data & manage uploaded files',
      'Monitor bank-wide KPIs, loss alerts & central audit logs',
    ],
    restriction: 'Still bound by strict self-approval prevention rules',
  },
];

export const FINANCIAL_BANDS_TABLE_AR = [
  { code: 'L', labelAr: 'منخفض (Low)', rangeAr: 'حتى 150,000 جم', anchorEgp: '50,000' },
  { code: 'M', labelAr: 'متوسط (Medium)', rangeAr: '150,001 – 500,000 جم', anchorEgp: '151,000' },
  { code: 'H', labelAr: 'مرتفع (High)', rangeAr: '500,001 – 1,500,000 جم', anchorEgp: '501,000' },
  { code: 'VH', labelAr: 'مرتفع جداً (Very High)', rangeAr: '1,500,001 – 3,000,000 جم', anchorEgp: '1,501,000' },
  { code: 'C', labelAr: 'حرج (Critical)', rangeAr: 'أكثر من 3,000,000 جم', anchorEgp: '3,001,000' },
] as const;

export const RRF_MATRIX_ROWS_AR = [
  { methodAr: 'ضابط آلي (Automated)', preventive: '95%', detective: '85%', corrective: '50%' },
  { methodAr: 'ضابط نصف آلي (Semi-Automated)', preventive: '90%', detective: '80%', corrective: '40%' },
  { methodAr: 'ضابط يدوي (Manual)', preventive: '75%', detective: '60%', corrective: '30%' },
] as const;

export const MODEL_EVOLUTION_MILESTONES_AR = [
  {
    stage: 'V1 · خط الأساس الأولي',
    commitRef: 'Baseline (4301a33)',
    retrieval: 'بحث نصي مباشر (LIKE) بدون معالجة مورفولوجية للعربية أو متجهات دلالية.',
    contextAndTokens: 'نافذة استرجاع محدودة بـ 240 حرفاً ونموذج صغير 0.5B.',
    qaAndCompliance: 'استخلاص استدلالي أولي؛ عرضة لظهور علامات الصفحات وصياغات ضعيفة.',
    outcome: 'استدعاء منخفض في لوائح السياسات الطويلة وتفاوت في صياغة الضوابط.',
  },
  {
    stage: 'V2 · ترقية الاسترجاع والذاكرة',
    commitRef: 'Upgrade (8c5c335)',
    retrieval: 'إضافة محرك BM25 مع تجذيع العربية و9 مجموعات مرادفات مصرفية ثنائية اللغة.',
    contextAndTokens: 'توسيع نافذة السياق إلى 1,400 حرف (5.8x) وميزانية التوليد إلى 4,096 رمزاً.',
    qaAndCompliance: 'التحول للاستخلاص المهيكل المعتمد على النموذج مع ذاكرة حوار متعددة الأدوار.',
    outcome: 'قفزة واضحة في فهم الفقرات التنظيمية وتماسك التحليل عبر الأسئلة المتتابعة.',
  },
  {
    stage: 'V3 · البحث الهجين وفحص الجودة الذاتي',
    commitRef: 'Hybrid RAG + QA (13160f5)',
    retrieval: 'دمج المتجهات الكثيفة (192-dim + gemini-embedding-2) مع BM25 عبر RRF (k=60).',
    contextAndTokens: 'ملفان معايران: السريع (qwen3:1.7b) والدقيق (qwen3.5:4b) مع فرض المخطط JSON.',
    qaAndCompliance: 'فحص جودة ثنائي المرحلة (8 قواعد مصرفية حتمية + تمرير نقد ذاتي) وفحص الخسائر.',
    outcome: 'انضباط صياغة المخاطر والضوابط وتوثيق الاقتباسات وتراجع أخطاء البنية.',
  },
  {
    stage: 'V4 · المعايرة المنهجية للبنك الأهلي',
    commitRef: 'Bank Calibration (d8379bd)',
    retrieval: 'ربط مباشر بـ 84 تصنيف بازل L1–L3 و34 حالة ESG بالمركزي + نمط المصدر المزدوج.',
    contextAndTokens: 'محيط أمني كامل: تنقيح PII، عزل حقن الأوامر، وتجريد 15 حقلاً محظوراً.',
    qaAndCompliance: 'Key Risk من المتبقي حصرياً، تبرير "-" لـ NFI، قواعد المقبولية 1–4، وتنبيهات المسح الضوئي.',
    outcome: 'تطابق تام مع ملاحظات مراجعي البنك الأهلي المصري ومدعوم بأكثر من 185 اختباراً.',
  },
  {
    stage: 'V5 · الرؤية متعددة الوسائط وإعادة الترتيب + إدارة البيانات',
    commitRef: 'Vision + Rerank + DB Console (2026)',
    retrieval: 'إعادة ترتيب مرحلية ثانية (Stage-2 Precision Reranker) فوق تجميعة RRF (k=60).',
    contextAndTokens: 'محلل بصري ViT/Swin للصور والملفات الممسوحة + تقسيم الجداول الحافظ للعناوين + وحدة إدخال وتعديل القاعدة.',
    qaAndCompliance: 'تحويل الجداول المصورة لصفوف 29 عموداً + لوحة 6 رسوم تنفيذية + حذف ملفات وتعديل سجلات بمراجعة التدقيق.',
    outcome: 'فهم دقيق للجداول المصورة والملفات الممسوحة مع تحسن قياسي في Precision@1 وMRR ومرونة كاملة في إدارة البيانات.',
  },
] as const;

export const METHODOLOGY_REFERENCES_AR = [
  {
    category: 'استرجاع المعلومات، إعادة الترتيب، والرؤية الحاسوبية',
    items: [
      {
        citation: 'Cormack, G. V., Clarke, C. L. A., & Buettcher, S. (2009)',
        title: 'Reciprocal Rank Fusion outperforms Condorcet and individual Rank Learning Methods (SIGIR ’09)',
        roleInSystem: 'يحكم دمج الترتيب المرحلي الأول في rag-service.ts باستخدام الثابت k = 60 بين المتجهات وBM25.',
      },
      {
        citation: 'Robertson, S., & Zaragoza, H. (2009) & Nogueira, R., & Cho, K. (2019)',
        title: 'BM25 Probabilistic Relevance & Two-Stage Passage Reranking (FnTIR ’09 / arXiv:1901.04085)',
        roleInSystem: 'المرحلة الأولى اللفظية مقرونة بإعادة الترتيب الدقيق في المرحلة الثانية (rerankCandidatesWithStage2).',
      },
      {
        citation: 'Dosovitskiy, A., et al. (ICLR 2021) & Liu, Z., et al. (ICCV 2021)',
        title: 'Vision Transformer (ViT) & Swin Transformer + Lewis et al. (NeurIPS 2020) RAG',
        roleInSystem: 'استخلاص المستندات والصور والجداول بصرياً (vision-document-parser.ts) مع الاسترجاع الموثق بالأدلة.',
      },
    ],
  },
  {
    category: 'استدلال النماذج، النقد الذاتي، وأمن الذكاء الاصطناعي',
    items: [
      {
        citation: 'Madaan, A., Tandon, N., Gupta, P., et al. (2023)',
        title: 'Self-Refine: Iterative Refinement with Self-Feedback (NeurIPS 2023)',
        roleInSystem: 'أساس تمرير النقد الذاتي runLlmSelfCritiquePass لفحص قواعد جودة RCSA الثماني قبل عرض المقترح.',
      },
      {
        citation: 'Qwen Team (2025) & Google Gemini Developer Docs (2025)',
        title: 'Qwen3 Technical Report (arXiv:2505.09388) & gemini-embedding-2 / Multimodal Vision',
        roleInSystem: 'تشغيل ملفي qwen3:1.7b وqwen3.5:4b، قراءة الجداول المصورة، والمتجهات الدلالية 192 بُعداً.',
      },
      {
        citation: 'OWASP Foundation (2025) & NIST (2023)',
        title: 'OWASP Top 10 for LLM Applications (LLM01 / LLM02) & NIST AI RMF (AI 100-1)',
        roleInSystem: 'تنقيح أرقام IBAN والبطاقات والرقم القومي، عزل حقن الأوامر، والفصل الصارم Maker/Checker.',
      },
    ],
  },
  {
    category: 'التنظيم المصرفي ومنهجية البنك الأهلي المصري',
    items: [
      {
        citation: 'لجنة بازل للرقابة المصرفية (BCBS)',
        title: 'مبادئ الإدارة السليمة لتقييم المخاطر التشغيلية وتصنيف الأحداث (L1/L2/L3)',
        roleInSystem: 'يحدد 7 فئات رئيسية و84 عقدة هرمية معتمدة في تصنيف كافة المخاطر.',
      },
      {
        citation: 'البنك المركزي المصري (CBE)',
        title: 'إطار التمويل المستدام وكتالوج مخاطر الاستدامة (ESG · 34 حالة)',
        roleInSystem: 'يوفر 34 حالة مرجعية عبر محاور البيئة والمجتمع والحوكمة مرتبطة بالتصدير الرسمي.',
      },
      {
        citation: 'البنك الأهلي المصري (NBE) — قطاع المخاطر التشغيلية',
        title: 'شرائح منهجية RCSA (3–6)، مصفوفة الـ 29 عموداً الرسمية (C–AE)، وملاحظات المراجعة',
        roleInSystem: 'المرجع الملزم لمرتكزات EI880:EI884، مصفوفة RRF 3×3، أبعاد NFI 4×5، وقاعدة Key Risk من المتبقي.',
      },
    ],
  },
] as const;

export const METHODOLOGY_SLIDES_AR: MethodologySlide[] = [
  {
    id: 'deep-cover',
    number: 1,
    indexLabel: '01',
    section: 'المنهجية وهندسة النماذج',
    title: 'منهجية RCSA الكمية، نماذج الذكاء الهجين، ومسار التطور الهندسي',
    subtitle:
      'عرض تقني ومنهجي معمق يوضح كيف تجمع المنصة بين محرك احتساب حتمي بدقة Python Decimal ومنظومة Hybrid RAG المتقدمة (متجهات + BM25 RRF + نقد ذاتي) ووحدة إدارة القاعدة والملفات.',
    layout: 'deep_cover',
    jumpTarget: { label: 'فتح ORIS AI', page: 'agent' },
    presenterNotes:
      'مصمم للجان مخاطر النماذج والتدقيق الداخلي ومراجعي المنهجية: يربط كل قاعدة بنكية وصيغة Excel بالتنفيذ الفعلي في الكود ويتتبع التطور من V1 حتى V5.',
    keyQuestion: 'ما المبدأ الهندسي الأساسي الذي تقوم عليه المنصة؟',
    keyAnswer:
      'الفصل الصارم للمهام: يختص الذكاء الهجين باستخلاص النصوص وتوثيق الأدلة، بينما يتحكم محرك Python Decimal والمراجع البشري بنسبة 100% في التصنيفات ومعاملات الخفض والاعتماد.',
  },
  {
    id: 'dual-architecture',
    number: 2,
    indexLabel: '02',
    section: 'المعمارية ثنائية المحرك',
    title: 'فصل صارم: محرك الاحتساب الحتمي (Python) مقابل الذكاء الاستشاري',
    subtitle:
      'لا يحسب النموذج اللغوي أية خسائر مالية أو نسب خفض RRF أو اعتمادات؛ تمر كل مخرجاته عبر مصفاة أمنية من 15 حقلاً قبل الحساب الحتمي.',
    layout: 'dual_architecture',
    jumpTarget: { label: 'استعراض مصفوفة 29 عموداً', page: 'rcsa-table' },
    presenterNotes:
      'تتدفق الوثائق عبر Hybrid RAG، ينشئ النموذج مسودة مقيدة بالمخطط وموثقة بالاقتباس، تزيل دالة stripForbiddenLlmFields أي حقول رقمية مقيدة، ثم يحسب Python Decimal النتائج الرسمية.',
    keyQuestion: 'ماذا يحدث إذا حاول النموذج اللغوي إخراج تصنيف High أو نسبة RRF 95%؟',
    keyAnswer:
      'تقوم دالة stripForbiddenLlmFields فوراً بحذف جميع الحقول المحظورة الـ 15 وتوثيق الحدث وإحالة الاحتساب لمحرك بايثون الحتمي.',
  },
  {
    id: 'phase2a-financial',
    number: 3,
    indexLabel: '03',
    section: 'محرك الحسابات (Phase 2A)',
    title: 'شرائح الأثر المالي، المرتكزات الرسمية (EI880:EI884) ومعايرة الخسائر',
    subtitle:
      'حسابات Decimal دقيقة خالية من أخطاء الفاصلة العائمة، مطبقةً لشرائح منهجية البنك الأهلي مع تنبيه الفجوة التاريخية (< 75%).',
    layout: 'phase2a_financial',
    jumpTarget: { label: 'عرض تنبيهات الخسائر باللوحة', page: 'dashboard' },
    presenterNotes:
      'توضح المصفوفة الشرائح الخمس الرسمية ومرتكزاتها المرجعية الدقيقة (50 ألف، 151 ألف، 501 ألف، 1.501 مليون، 3.001 مليون جم) لمنع الإدخالات العشوائية.',
  },
  {
    id: 'phase2b-controls',
    number: 4,
    indexLabel: '04',
    section: 'محرك الضوابط (Phase 2B)',
    title: 'تقييم الضوابط، مصفوفة RRF 3×3 الرسمية وحساب الخطر المتبقي',
    subtitle:
      'اختيار تحوطي لأعلى معامل خفض MAX RRF للضوابط المنفذة فقط، مع منح 0% للضوابط المقترحة والالتزام بالدوريات السبع الرسمية.',
    layout: 'phase2b_controls',
    jumpTarget: { label: 'مراجعة الضوابط في المصفوفة', page: 'rcsa-table' },
    presenterNotes:
      'يأخذ المحرك MAX RRF بدلاً من جمع الضوابط معاً لتجنب التقليل المصطنع للمخاطر، ولا يمنح أي رصيد للضوابط المقترحة مستقبلاً.',
  },
  {
    id: 'phase2c-nfi-esg',
    number: 5,
    indexLabel: '05',
    section: 'قواعد الحوكمة (Phase 2C)',
    title: 'أبعاد NFI (4×5 + "-")، تصنيف بازل (84)، ESG (34) وقاعدة Key Risk',
    subtitle:
      'تحقق حتمي من أدلة الأثر غير المالي، تطبيق مبدأ الحالة الأسوأ، وفرض قاعدة Key Risk من الأثر المتبقي حصرياً.',
    layout: 'phase2c_nfi_esg',
    jumpTarget: { label: 'فتح المعالج الموجه', page: 'backend-rcsa' },
    presenterNotes:
      'يتطلب اختيار "-" في أي بُعد NFI تبريراً مكتوباً، ويُحظر اختيار فئة المقبولية (1) مقبول عند وجود خطة معالجة نشطة.',
  },
  {
    id: 'evolution-timeline',
    number: 6,
    indexLabel: '06',
    section: 'رحلة تطور النماذج',
    title: 'التطور من خط الأساس V1 إلى المعمارية متعددة الوسائط V5 وإدارة القاعدة',
    subtitle:
      'كيف عالجت خمس مراحل هندسية موثقة ضعف الاستدعاء والصور الممسوحة وتكسر الجداول وأخطاء البنية حتى جاهزية 2026.',
    layout: 'evolution_timeline',
    jumpTarget: { label: 'اختبار ORIS AI المطور', page: 'agent' },
    presenterNotes:
      'توثق هذه الشريحة المسار الكامل من V1 (4301a33) مروراً بـ V2 وV3 Hybrid RAG وV4 معايرة البنك وصولاً إلى V5 الرؤية الحاسوبية وإعادة الترتيب المرحلية.',
  },
  {
    id: 'rag-hybrid-rrf',
    number: 7,
    indexLabel: '07',
    section: 'الاسترجاع الهجين وإعادة الترتيب',
    title: 'داخل منظومة Hybrid RAG ثنائية المراحل: الجداول + OCR + RRF + Reranker',
    subtitle:
      'كيف يدمج خط الاسترجاع تقسيم الجداول الحافظ للعناوين، قراءة الصور ViT/Swin، وBM25 + المتجهات الكثيفة عبر RRF (k=60) ثم إعادة الترتيب.',
    layout: 'rag_hybrid_rrf',
    jumpTarget: { label: 'فحص قاعدة المعرفة في المساعد', page: 'agent' },
    presenterNotes:
      'إصلاح أكثر من 30 تشوهاً في خطوط PDF العربية (لام-ألف Identity-H) قبل الفهرسة ثم دمج المتجهات الدلالية 192 بُعداً مع BM25.',
  },
  {
    id: 'llm-profiles-prompting',
    number: 8,
    indexLabel: '08',
    section: 'معايرة النماذج واستخلاص JSON',
    title: 'ملفان معايران للأداء (السريع والدقيق) ومحرك تعافي JSON المرن',
    subtitle:
      'استبدال النماذج المحدودة بملفي Qwen3 / Qwen3.5 المتوازنين مع أمثلة Few-Shot القياسية وإزالة آثار التفكير المضمنة.',
    layout: 'llm_profiles_prompting',
    jumpTarget: { label: 'مقارنة الوضع السريع والدقيق', page: 'agent' },
    presenterNotes:
      'يقارن بين الوضع السريع للاستفسارات الفورية والوضع الدقيق (4,096 رمزاً و16 مقطعاً) لاستخلاص مصفوفات المخاطر والضوابط.',
  },
  {
    id: 'qa-self-critique',
    number: 9,
    indexLabel: '09',
    section: 'ضمان جودة المخرجات',
    title: 'بوابة الجودة المزدوجة: 8 قواعد NBE حتمية + تمرير النقد الذاتي',
    subtitle:
      'يخضع كل مقترح ذكي لتقييم جودة آلي (0–100)، تحقق من القواعد الرقابية، وتنقيح ذاتي قبل وصوله إلى مُعد التقييم.',
    layout: 'qa_self_critique',
    jumpTarget: { label: 'مراجعة درجات الجودة في المساعد', page: 'agent' },
    presenterNotes:
      'تفحص الدالة evaluateAndRefineRcsaProposalQa ثماني قواعد تشمل منع البدايات المائعة، إلزامية الاقتباس الحرفي، وسلسلة السبب والحدث والأثر.',
  },
  {
    id: 'ai-security-lineage',
    number: 10,
    indexLabel: '10',
    section: 'أمن الذكاء ونسب البيانات',
    title: 'حواجز الأمن المصرفي: تنقيح PII، عزل حقن الأوامر، و5 شارات تتبع',
    subtitle:
      'دفاع متعدد الطبقات متوافق مع OWASP LLM Top 10 وNIST AI RMF لحماية بيانات العملاء ومراقبة أصل كل خلية.',
    layout: 'ai_security_lineage',
    jumpTarget: { label: 'فحص سجل التدقيق المركزي', page: 'audit' },
    presenterNotes:
      'تنقّح redactBankingPii أرقام IBAN المصرية والرقم القومي وبطاقات PAN قبل الاستدلال، وتحمي quarantinePromptInjection الملفات من الأوامر الخبيثة.',
  },
  {
    id: 'before-after-metrics',
    number: 11,
    indexLabel: '11',
    section: 'القفزة المعمارية الموثقة',
    title: 'مقارنة القدرات الموثقة بالكود: خط الأساس V1 مقابل المعمارية V5',
    subtitle:
      'مقارنة دقيقة عبر سياق الاسترجاع، قراءة الجداول المصورة، إعادة الترتيب المرحلية، الأمان، والامتثال المنهجي.',
    layout: 'before_after_metrics',
    presenterNotes:
      'تضاعف نافذة السياق 5.8x، دعم الصور والملفات الممسوحة، إعادة ترتيب Stage-2 الدقيقة، وحذف 15 حقلاً محظوراً من مخرجات النموذج.',
  },
  {
    id: 'testing-roadmap',
    number: 12,
    indexLabel: '12',
    section: 'التحقق وجاهزية الإنتاج',
    title: 'حزمة الاختبارات المؤتمتة (Node.js + Python) وخارطة النشر المؤسسي',
    subtitle:
      'اختبارات تكامل ووحدة مزدوجة تغطي الحسابات الحتمية، الاسترجاع البصري، لوحة 6 رسوم التنفيذية، وإدارة البيانات، مع خطة النشر الداخلي المعزول.',
    layout: 'testing_roadmap',
    jumpTarget: { label: 'إدارة البيانات والوحدات', page: 'data-manager' },
    presenterNotes:
      'تشمل أكثر من 98 اختبار Node.js/TypeScript و90 اختبار Python Decimal مع فحص حي في المتصفح عبر Playwright بدون أي أخطاء وحدة تحكم.',
  },
  {
    id: 'references',
    number: 13,
    indexLabel: '13',
    section: 'المراجع والمصادر العلمية',
    title: 'المراجع الأكاديمية ومعايير الأمن واللوائح المصرفية المعتمدة',
    subtitle:
      'كل مكون استرجاع أو نقد ذاتي أو أمان أو تقييم مالي موثق بمرجعه العلمي أو معيار البنك المركزي والبنك الأهلي المصري.',
    layout: 'references',
    presenterNotes:
      'المرجع الكامل للجان مراجعة النماذج والتفتيش لربط التصميم بـ Cormack (2009)، Robertson (2009)، Madaan (2023)، OWASP LLM، ولجنة بازل والبنك المركزي المصري.',
  },
];
