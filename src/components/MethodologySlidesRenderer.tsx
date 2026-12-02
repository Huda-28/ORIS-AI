import React from 'react';
import {
  Cpu,
  ShieldCheck,
  Database,
  Calculator,
  GitBranch,
  Sparkles,
  Lock,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ArrowLeft,
  Layers,
  TrendingUp,
  Search,
  FileCode2,
  BookOpen,
} from 'lucide-react';
import {
  MethodologySlide,
  FINANCIAL_BANDS_TABLE,
  RRF_MATRIX_ROWS,
  MODEL_EVOLUTION_MILESTONES,
  METHODOLOGY_REFERENCES,
} from '../data/demoSlides.js';
import {
  FINANCIAL_BANDS_TABLE_AR,
  RRF_MATRIX_ROWS_AR,
  MODEL_EVOLUTION_MILESTONES_AR,
  METHODOLOGY_REFERENCES_AR,
} from '../data/demoSlidesLocalized.js';

const stagger = (index: number): React.CSSProperties =>
  ({ '--stagger-i': index } as React.CSSProperties);

export const MethodologySlideBody: React.FC<{
  slide: MethodologySlide;
  lang?: 'en' | 'ar';
}> = ({ slide, lang = 'en' }) => {
  const isAr = lang === 'ar';
  const dir = isAr ? 'rtl' : 'ltr';
  const alignCls = isAr ? 'text-right' : 'text-left';
  const FlowArrow = isAr ? ArrowLeft : ArrowRight;

  switch (slide.layout) {
    case 'deep_cover': {
      const stats = isAr
        ? [
            { num: '5.8x', unit: 'توسيع السياق', desc: 'توسيع المقطع من 240 إلى 1,400 حرف (تداخل 250)' },
            { num: '4,096', unit: 'ميزانية الرموز', desc: 'استخلاص مهيكل متعدد الضوابط وفق مخطط JSON' },
            { num: '8', unit: 'قواعد نقد ذاتي', desc: 'تقييم وتنقيح جودة آلي قبل عرض المقترح للمعد' },
            { num: '190+', unit: 'اختبار مؤتمت', desc: 'أكثر من 100 اختبار Node.js + 90 فحص بايثون Decimal' },
          ]
        : [
            { num: '5.8x', unit: 'Context Expansion', desc: 'Grew from 240 to 1,400 chars per retrieved chunk (250-char overlap)' },
            { num: '4,096', unit: 'Token Output Budget', desc: 'Structured multi-control extraction with schema enforcement' },
            { num: '8', unit: 'Self-Critique QA Rules', desc: 'Automated quality scoring & repair pass prior to Maker sign-off' },
            { num: '190+', unit: 'Automated Tests', desc: '100+ Node.js tests + 90 Python checks + V4→V5 P@1/MRR benchmark' },
          ];

      const cards = isAr
        ? [
            {
              title: '1. محرك كمي حتمي (Python Decimal)',
              body: 'تعمل كافة معادلات الخسارة السنوية EAL ومصفوفة RRF 3×3 وأبعاد NFI وتصنيف Key Risk بدقة Decimal دون تدخل النموذج اللغوي.',
            },
            {
              title: '2. استرجاع متعدد الوسائط (Hybrid RAG V5)',
              body: 'يجمع قراءة الصور ViT/Swin وتقسيم الجداول الحافظ للعناوين مع BM25 والمتجهات الكثيفة عبر RRF (k=60) وإعادة الترتيب المرحلية.',
            },
            {
              title: '3. تطور موثق من V1 حتى 2026 وإدارة القاعدة',
              body: 'يتتبع كل ترقية من خط الأساس وحتى لوحة الـ 6 رسوم التنفيذية ووحدة إدخال البيانات وحذف الملفات وتعديل السجلات.',
            },
          ]
        : [
            {
              title: '1. Deterministic Quantitative Engine',
              body: 'All EAL formulas, 3x3 RRF lookups, NFI aggregation, and Key Risk classification run inside Python Decimal with zero LLM involvement.',
            },
            {
              title: '2. Industry Best-Practice Multimodal RAG',
              body: 'Combines ViT/Swin Vision parsing, table-aware Markdown chunking, BM25 + 192-dim dense vectors via RRF (k=60), and Stage-2 precision reranking.',
            },
            {
              title: '3. Documented V1-to-V5 Evolution & DB Control',
              body: 'Traces every upgrade through V4 NBE calibration, V5 multimodal Vision, 6-chart NBE analytics, and governed Data Entry & DB Manager.',
            },
          ];

      return (
        <div className={`space-y-6 ${alignCls}`} dir={dir}>
          <div
            style={stagger(0)}
            className="nbe-stagger-item bg-[#09331F] text-white rounded-2xl p-6 sm:p-9 border border-[#006547] relative overflow-hidden"
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="space-y-4 max-w-2xl">
                <div className="inline-flex items-center gap-2 text-xs font-bold text-[#F79C1E] tracking-wide">
                  <Cpu className="w-4 h-4 shrink-0" />
                  <span>
                    {isAr
                      ? 'المنهجية الكمية وهندسة النماذج ومسار التطور (عرض معمق)'
                      : 'Methodology, Model Engineering & Performance Evolution (Deep Dive)'}
                  </span>
                </div>
                <h2 className="text-2xl sm:text-3xl font-extrabold leading-snug text-white">
                  {slide.title}
                </h2>
                <p className="text-sm sm:text-base text-emerald-100/90 leading-relaxed">
                  {slide.subtitle}
                </p>
              </div>

              <div className="shrink-0 bg-[#074723] border border-white/15 rounded-2xl p-5 flex flex-col items-center justify-center min-w-[230px]">
                <img
                  src="/assets/aistudio/WhatsApp_Image_2026-11-29_at_19.20.26_c7618600.jpeg"
                  alt="ORCA AI Platform"
                  className="h-16 w-auto aspect-[16/9] object-contain rounded-lg mb-3"
                />
                <div className="text-xs font-bold text-emerald-100">
                  {isAr ? 'ORCA AI Platform · تدقيق المنهجية والنماذج' : 'ORCA AI Platform · Methodology & Model Audit'}
                </div>
                <div className="text-[11px] text-[#F79C1E] mt-0.5 font-mono tabular-nums">
                  Hybrid RAG · Python Decimal
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-7 pt-6 border-t border-white/15">
              {stats.map((stat, idx) => (
                <div
                  key={stat.unit}
                  style={stagger(idx + 1)}
                  className="nbe-stagger-item bg-[#062315]/75 border border-white/15 rounded-xl p-3.5"
                >
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl font-extrabold font-mono tabular-nums text-[#F79C1E]">
                      {stat.num}
                    </span>
                    <span className="text-xs font-bold text-white">{stat.unit}</span>
                  </div>
                  <p className="text-[11px] text-emerald-100/80 mt-1 leading-relaxed">
                    {stat.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {cards.map((card, idx) => (
              <div
                key={card.title}
                style={stagger(idx + 5)}
                className="nbe-stagger-item bg-[#F8F8F6] border border-[#DCDAD5] rounded-xl p-4"
              >
                <div className="text-sm font-extrabold text-[#09331F]">{card.title}</div>
                <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{card.body}</p>
              </div>
            ))}
          </div>
        </div>
      );
    }

    case 'dual_architecture':
      return (
        <div className={`space-y-5 ${alignCls}`} dir={dir}>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
            <div style={stagger(0)} className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-[#EFECE6] pb-2.5">
                <div className="flex items-center gap-2 text-sm font-extrabold text-[#09331F]">
                  <Database className="w-4 h-4 text-[#006547]" />
                  <span>{isAr ? 'المرحلة 1: الذكاء الاستشاري (Hybrid RAG)' : 'Stage 1: Advisory AI & Hybrid RAG'}</span>
                </div>
                <span className="text-[11px] font-mono text-[#006547] font-bold">TypeScript</span>
              </div>
              <ul className="space-y-2 text-xs text-slate-700 leading-relaxed">
                {isAr ? (
                  <>
                    <li>• تحليل المستندات والصور (PDF/DOCX/XLSX/PPTX/PNG/JPG) وإعادة بناء جداول Markdown.</li>
                    <li>• استرجاع مرحلتين: BM25 + متجهات 192-dim/gemini عبر RRF (k=60) + إعادة ترتيب Stage-2.</li>
                    <li>• استخلاص Few-Shot مقيد بكتالوجات بازل (84) والاستدامة بالمركزي (34).</li>
                    <li>• إسناد الأدلة: إلزامية الاقتباس الحرفي واسم الملف ورقم الصفحة لكل صف.</li>
                  </>
                ) : (
                  <>
                    <li>• Universal document &amp; Vision parsing (PDF/DOCX/XLSX/PPTX/PNG/JPG) + Markdown table reconstruction.</li>
                    <li>• Two-stage retrieval: BM25 + 192-dim/gemini vectors via RRF (k=60) + Stage-2 Precision Reranker.</li>
                    <li>• Gold-standard few-shot extraction bounded by Basel (84) and CBE ESG (34) catalogues.</li>
                    <li>• Evidence attribution: mandatory verbatim quote, file name, and page number per row.</li>
                  </>
                )}
              </ul>
            </div>

            <div style={stagger(1)} className="nbe-stagger-item bg-amber-50/70 border border-amber-300 rounded-2xl p-5 space-y-3 flex flex-col justify-between">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between border-b border-amber-200 pb-2.5">
                  <div className="flex items-center gap-2 text-sm font-extrabold text-amber-950">
                    <ShieldCheck className="w-4 h-4 text-amber-700" />
                    <span>{isAr ? 'المرحلة 2: محيط التنقية الأمني' : 'Stage 2: Sanitization Perimeter'}</span>
                  </div>
                  <span className="text-[11px] font-mono text-amber-800 font-bold">Guardrails</span>
                </div>
                <p className="text-xs text-slate-800 leading-relaxed">
                  <strong>stripForbiddenLlmFields()</strong>{' '}
                  {isAr
                    ? 'تحذف قسراً أي تصنيف أو نسبة خفض أو اعتماد يخرجه النموذج:'
                    : 'forcibly drops any unauthorized score, RRF, or approval key an LLM emits:'}
                </p>
                <div className="bg-white border border-amber-200 rounded-xl p-2.5 font-mono text-[11px] text-rose-900 leading-relaxed" dir="ltr">
                  inherent_eal · inherent_rating · rrf_applied · residual_eal · residual_rating ·
                  overall_nfi_score · is_key_risk · approval_status · approved_by (15 fields)
                </div>
              </div>
              <div className="text-[11px] font-bold text-amber-900 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isAr
                    ? 'الذكاء الاصطناعي لا يحسب التصنيفات ولا يعتمد الصفوف مطلقاً'
                    : 'AI never calculates ratings and never approves rows'}
                </span>
              </div>
            </div>

            <div style={stagger(2)} className="nbe-stagger-item bg-[#09331F] text-white rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-white/15 pb-2.5">
                <div className="flex items-center gap-2 text-sm font-extrabold text-white">
                  <Calculator className="w-4 h-4 text-[#F79C1E]" />
                  <span>{isAr ? 'المرحلة 3: المحرك الحتمي' : 'Stage 3: Deterministic Engine'}</span>
                </div>
                <span className="text-[11px] font-mono text-[#F79C1E] font-bold">Python Decimal</span>
              </div>
              <ul className="space-y-2 text-xs text-emerald-100/90 leading-relaxed">
                {isAr ? (
                  <>
                    <li>• حسابات Decimal ثابتة الدقة خالية من انحرافات IEEE-754.</li>
                    <li>• Phase 2A: الخسارة الكامنة EAL + مصفوفة 5×5 + مرتكزات EI880:EI884.</li>
                    <li>• Phase 2B: مصفوفة RRF 3×3 (قاعدة MAX) + الخسارة المتبقية والمقبولية.</li>
                    <li>• Phase 2C: أبعاد NFI 4×5 الحالة الأسوأ، تبرير "-"، ومؤشر Key Risk من المتبقي.</li>
                  </>
                ) : (
                  <>
                    <li>• Fixed-precision Decimal arithmetic avoiding IEEE-754 floating-point drift.</li>
                    <li>• Phase 2A: Inherent EAL + 5x5 matrix rating + EI880:EI884 reference anchors.</li>
                    <li>• Phase 2B: Official 3x3 RRF lookup (MAX rule) + residual exposure &amp; acceptability.</li>
                    <li>• Phase 2C: NFI 4x5 worst-case aggregation, &quot;-&quot; justification, and residual-only Key Risk.</li>
                  </>
                )}
              </ul>
            </div>
          </div>

          <div style={stagger(3)} className="nbe-stagger-item bg-[#F8F8F6] border border-[#DCDAD5] rounded-xl p-3.5 flex flex-wrap items-center justify-center gap-3 text-xs font-bold text-[#09331F]">
            <span>{isAr ? 'ملفات السياسات والتدقيق والحوادث' : 'Bank Policy / Audit / Incident Files'}</span>
            <FlowArrow className="w-4 h-4 text-[#006547]" />
            <span>{isAr ? 'مسودة Hybrid RAG + LLM' : 'Hybrid RAG + LLM Draft'}</span>
            <FlowArrow className="w-4 h-4 text-[#006547]" />
            <span>{isAr ? '8 قواعد QA + حذف 15 حقلاً' : '8-Rule QA + 15-Field Strip'}</span>
            <FlowArrow className="w-4 h-4 text-[#006547]" />
            <span>{isAr ? 'قبول / تعديل بشري' : 'Human Accept / Edit'}</span>
            <FlowArrow className="w-4 h-4 text-[#006547]" />
            <span className="text-[#006547]">{isAr ? 'احتساب Python Decimal + قفل Checker' : 'Python Decimal Compute + Checker Lock'}</span>
          </div>
        </div>
      );

    case 'phase2a_financial':
      return (
        <div className={`space-y-4 ${alignCls}`} dir={dir}>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div style={stagger(0)} className="nbe-stagger-item lg:col-span-7 bg-white border border-[#DCDAD5] rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-[#EFECE6] pb-2">
                <h3 className="text-sm font-extrabold text-[#09331F]">
                  {isAr
                    ? 'شرائح الأثر المالي الرسمية بالجنيه ومرتكزات EI880:EI884'
                    : 'Official EGP Impact Bands & EI880:EI884 Reference Anchors'}
                </h3>
                <span className="text-[11px] font-mono text-[#006547] font-bold">Phase 2A</span>
              </div>
              <div className="overflow-x-auto">
                <table className={`w-full text-xs ${alignCls}`}>
                  <thead>
                    <tr className="bg-[#09331F] text-white">
                      <th className="py-2 px-3">{isAr ? 'الرمز' : 'Band'}</th>
                      <th className="py-2 px-3">{isAr ? 'التصنيف' : 'Rating'}</th>
                      <th className="py-2 px-3">{isAr ? 'النطاق الرسمي (جم)' : 'Official Range (EGP)'}</th>
                      <th className="py-2 px-3">{isAr ? 'المرتكز (EI880:EI884)' : 'Anchor (EI880:EI884)'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFECE6]">
                    {(isAr ? FINANCIAL_BANDS_TABLE_AR : FINANCIAL_BANDS_TABLE).map((row: any) => (
                      <tr key={row.code} className="hover:bg-[#F8F8F6]">
                        <td className="py-2 px-3 font-mono font-extrabold text-[#006547]">
                          {row.code}
                        </td>
                        <td className="py-2 px-3 font-bold text-[#09331F]">
                          {isAr ? row.labelAr : row.labelEn}
                        </td>
                        <td className="py-2 px-3 font-mono tabular-nums text-slate-700">
                          {isAr ? row.rangeAr : row.rangeEn}
                        </td>
                        <td className="py-2 px-3 font-mono tabular-nums font-extrabold text-[#9A5B00]">
                          {row.anchorEgp}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="lg:col-span-5 space-y-3">
              <div style={stagger(1)} className="nbe-stagger-item bg-[#09331F] text-white rounded-2xl p-4 space-y-2.5">
                <div className="text-xs font-bold text-[#F79C1E]">
                  {isAr ? 'معادلات الخسارة الكامنة الحتمية' : 'Deterministic Inherent Loss Formulas'}
                </div>
                <div className="bg-white/10 border border-white/15 rounded-xl p-3 font-mono text-xs space-y-1.5" dir="ltr">
                  <div>Inherent_EAL = Avg_Impact_EGP × Freq_Multiplier</div>
                  <div>Residual_EAL = Inherent_EAL × (1 - MAX_RRF)</div>
                </div>
                <div className="text-[11px] text-emerald-100/90 leading-relaxed">
                  {isAr ? (
                    <>
                      <strong>معاملات التكرار المعتمدة:</strong> سنوي <span className="font-mono">1</span> ·
                      نصف سنوي <span className="font-mono">2</span> · ربع سنوي <span className="font-mono">4</span> ·
                      شهري <span className="font-mono">12</span> · أسبوعي <span className="font-mono">52</span> · يومي{' '}
                      <span className="font-mono">250</span>.
                    </>
                  ) : (
                    <>
                      <strong>Official Frequency Multipliers:</strong> Yearly <span className="font-mono">1</span> ·
                      Semi-Annually <span className="font-mono">2</span> · Quarterly <span className="font-mono">4</span> ·
                      Monthly <span className="font-mono">12</span> · Weekly <span className="font-mono">52</span> · Daily{' '}
                      <span className="font-mono">250</span>.
                    </>
                  )}
                </div>
              </div>

              <div style={stagger(2)} className="nbe-stagger-item bg-amber-50 border border-amber-300 rounded-2xl p-4 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-extrabold text-amber-950">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    {isAr
                      ? 'فحص معايرة الخسائر التاريخية (عتبة < 75%)'
                      : 'Historical Loss Calibration Check (< 75% Threshold)'}
                  </span>
                </div>
                <p className="text-xs text-slate-700 leading-relaxed">
                  {isAr
                    ? 'مطابقة تلقائية مع قاعدة الخسائر التاريخية: متى قلّت الخسارة الكامنة المقدرة عن 75% من خسائر الوحدة الفعلية خلال عامين يرفع النظام تنبيهاً للمراجع.'
                    : "Automatic cross-check against the Historical Loss DB: whenever an assessment's Inherent EAL falls below 75% of actual unit losses over the past 2 years, an under-estimation alert is raised for the Checker."}
                </p>
              </div>
            </div>
          </div>
        </div>
      );

    case 'phase2b_controls':
      return (
        <div className={`space-y-4 ${alignCls}`} dir={dir}>
          <div style={stagger(0)} className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#EFECE6] pb-2.5">
              <h3 className="text-sm font-extrabold text-[#09331F]">
                {isAr
                  ? 'مصفوفة معامل خفض المخاطر 3×3 الرسمية (OFFICIAL_RRF_MATRIX · EG889:EI897)'
                  : 'Official 3×3 Risk Reduction Factor Matrix (OFFICIAL_RRF_MATRIX · EG889:EI897)'}
              </h3>
              <span className="text-xs font-mono font-bold text-[#006547]">RRF Lookup</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-center">
                <thead>
                  <tr className="bg-[#09331F] text-white">
                    <th className={`py-2.5 px-4 ${alignCls}`}>{isAr ? 'آلية التنفيذ' : 'Execution Mechanism'}</th>
                    <th className="py-2.5 px-4">{isAr ? 'وقائي (Preventive)' : 'Preventive'}</th>
                    <th className="py-2.5 px-4">{isAr ? 'كاشف (Detective)' : 'Detective'}</th>
                    <th className="py-2.5 px-4">{isAr ? 'تصحيحي (Corrective)' : 'Corrective'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE6]">
                  {(isAr ? RRF_MATRIX_ROWS_AR : RRF_MATRIX_ROWS).map((row: any) => (
                    <tr key={row.methodEn || row.methodAr}>
                      <td className={`py-2.5 px-4 ${alignCls} font-extrabold text-[#09331F] bg-[#F8F8F6]`}>
                        {isAr ? row.methodAr : row.methodEn}
                      </td>
                      <td className="py-2.5 px-4 font-mono font-extrabold text-emerald-900 tabular-nums">
                        {row.preventive}
                      </td>
                      <td className="py-2.5 px-4 font-mono font-extrabold text-[#006547] tabular-nums">
                        {row.detective}
                      </td>
                      <td className="py-2.5 px-4 font-mono font-extrabold text-amber-900 tabular-nums">
                        {row.corrective}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 text-xs">
            <div style={stagger(1)} className="nbe-stagger-item bg-emerald-50/70 border border-emerald-200 rounded-xl p-4 space-y-1.5">
              <div className="font-extrabold text-[#09331F]">
                {isAr ? '1. قاعدة MAX RRF التحوطية' : '1. Conservative MAX RRF Rule'}
              </div>
              <p className="text-slate-700 leading-relaxed">
                {isAr
                  ? 'يختار المحرك أعلى ضابط واحد مؤهل بدلاً من جمع النسب معاً لمنع التقليل المصطنع لحجم الخطر.'
                  : 'The engine selects the highest single eligible control rather than adding control percentages together, preventing artificial risk understatement.'}
              </p>
            </div>
            <div style={stagger(2)} className="nbe-stagger-item bg-rose-50/70 border border-rose-200 rounded-xl p-4 space-y-1.5">
              <div className="font-extrabold text-rose-950">
                {isAr ? '2. رصيد 0% للضوابط المقترحة' : '2. Zero Credit for Proposed Controls'}
              </div>
              <p className="text-slate-700 leading-relaxed">
                {isAr
                  ? 'أي ضابط حالته PROPOSED أو غير مرتبط بالخطر يحصل على 0% خفض حتى يتم التحقق من تنفيذه.'
                  : 'Any control marked PROPOSED or unrelated to the specific threat receives exactly 0% credit until verified as implemented.'}
              </p>
            </div>
            <div style={stagger(3)} className="nbe-stagger-item bg-[#F8F8F6] border border-[#DCDAD5] rounded-xl p-4 space-y-1.5">
              <div className="font-extrabold text-[#09331F]">
                {isAr ? '3. تنظيف النص والدوريات السبع' : '3. Clean Text & 7 Official Cadences'}
              </div>
              <p className="text-slate-700 leading-relaxed">
                {isAr
                  ? 'تنقية العمود M من بادئات التنفيذ المكررة وفرض الدوريات السبع الرسمية المعتمدة في البنك.'
                  : 'Strips redundant mechanism tags from Column M control text and enforces the 7 official cadences (blocking invalid labels such as Per Transaction).'}
              </p>
            </div>
          </div>
        </div>
      );

    case 'phase2c_nfi_esg':
      return (
        <div className={`grid grid-cols-1 lg:grid-cols-3 gap-4 ${alignCls}`} dir={dir}>
          <div style={stagger(0)} className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-5 space-y-3">
            <div className="text-xs font-mono font-bold text-[#006547]">
              {isAr ? 'الشريحة 4 · مصفوفة NFI (4×5)' : 'Slide 4 · NFI Matrix (4×5)'}
            </div>
            <h3 className="text-sm font-extrabold text-[#09331F]">
              {isAr ? 'الأثر غير المالي وتبرير "-"' : 'Non-Financial Impact & "-" Justification'}
            </h3>
            <ul className="space-y-2 text-xs text-slate-700 leading-relaxed">
              {isAr ? (
                <>
                  <li>• أربعة أبعاد مستقلة (1–5): تقديم الخدمة، السمعة والعملاء، الجهات الرقابية، الإجراءات القانونية.</li>
                  <li>• اختيار "-" (غير منطبق) يلزم بتسجيل مبرر كتابي ويستبعد البُعد بدلاً من افتراض درجة 1.</li>
                  <li>• مبدأ الأكثر تحوطاً: النتيجة الإجمالية تساوي أعلى درجة عبر الأبعاد المنطبقة.</li>
                </>
              ) : (
                <>
                  <li>• Four independent dimensions rated <span className="font-mono">1–5</span>: Service/Customer Disruption, Reputation, Regulatory/CBE, Legal/Judicial.</li>
                  <li>• Selecting <strong>&quot;-&quot; (Not Applicable)</strong> requires a written rationale and excludes the dimension rather than defaulting to 1.</li>
                  <li>• <strong>Worst-Case Principle:</strong> Overall NFI equals the highest severity score across applicable dimensions, paired with mandatory dimension evidence.</li>
                </>
              )}
            </ul>
          </div>

          <div style={stagger(1)} className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-5 space-y-3">
            <div className="text-xs font-mono font-bold text-[#006547]">Basel L1–L3 &amp; CBE ESG</div>
            <h3 className="text-sm font-extrabold text-[#09331F]">
              {isAr ? 'الربط التصنيفي وقواعد المقبولية 1–4' : 'Taxonomic Binding & 1–4 Acceptability Rules'}
            </h3>
            <ul className="space-y-2 text-xs text-slate-700 leading-relaxed">
              {isAr ? (
                <>
                  <li>• تحقق هرمي عبر 84 عقدة بازل (7 فئات رئيسية L1 حتى L3) مع دعم خيار "أخرى".</li>
                  <li>• ربط إلزامي مع 34 حالة استدامة بالبنك المركزي (البيئة E، المجتمع S، الحوكمة G).</li>
                  <li>• منع اختيار فئة المقبولية (1) مقبول متى توفرت خطة معالجة نشطة للخطر.</li>
                </>
              ) : (
                <>
                  <li>• Strict hierarchical validation across <strong>84 Basel nodes</strong> (7 L1 event categories down to L3) plus an &quot;Other&quot; option with custom specification.</li>
                  <li>• Mandatory mapping against the <strong>34 CBE ESG cases</strong> across Environmental (E), Social (S), and Governance (G) pillars.</li>
                  <li>• Blocks selecting Acceptability Category <span className="font-mono">(1) Acceptable</span> whenever a remediation Action Plan is present.</li>
                </>
              )}
            </ul>
          </div>

          <div style={stagger(2)} className="nbe-stagger-item bg-[#09331F] text-white rounded-2xl p-5 flex flex-col justify-between space-y-3">
            <div className="space-y-2">
              <div className="text-xs font-mono font-bold text-[#F79C1E]">
                {isAr ? 'قاعدة المخاطرة الرئيسية الصارمة' : 'Strict NBE Key Risk Rule'}
              </div>
              <h3 className="text-base font-extrabold">
                {isAr ? 'التصنيف من المتبقي حصرياً' : 'Residual-Only Classification'}
              </h3>
              <p className="text-xs text-emerald-100/90 leading-relaxed">
                {isAr
                  ? 'لا تؤدي الدرجات الكامنة مطلقاً لتصنيف Key Risk. تتحقق الحالة فقط عندما:'
                  : 'Inherent ratings never trigger Key Risk status. Following NBE audit calibration, is_key_risk = "Yes" holds if and only if:'}
              </p>
            </div>
            <div className="space-y-2 font-mono text-xs" dir="ltr">
              <div className="bg-white/10 border border-white/15 rounded-xl p-3">
                residual_financial_rating IN (H, VH, C)
              </div>
              <div className="text-center text-[#F79C1E] font-bold">{isAr ? 'أو (OR)' : 'OR'}</div>
              <div className="bg-white/10 border border-white/15 rounded-xl p-3">
                any_applicable_nfi_dimension IN (H, VH, C)
              </div>
            </div>
          </div>
        </div>
      );

    case 'evolution_timeline': {
      const milestones = isAr ? MODEL_EVOLUTION_MILESTONES_AR : MODEL_EVOLUTION_MILESTONES;
      return (
        <div className={`space-y-4 ${alignCls}`} dir={dir}>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {milestones.map((step, idx) => {
              const isLatest = idx === milestones.length - 1;
              return (
                <div
                  key={step.stage}
                  style={stagger(idx)}
                  className={`nbe-stagger-item rounded-2xl p-4 border flex flex-col justify-between space-y-3 ${
                    isLatest
                      ? 'bg-[#09331F] text-white border-[#09331F] md:col-span-2 lg:col-span-2'
                      : 'bg-white text-slate-800 border-[#DCDAD5]'
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-current/15">
                      <span className={`text-xs font-extrabold ${isLatest ? 'text-[#F79C1E]' : 'text-[#09331F]'}`}>
                        {step.stage}
                      </span>
                      <span
                        className={`text-[10px] font-mono px-2 py-0.5 rounded-md border ${
                          isLatest
                            ? 'bg-white/10 border-white/20 text-emerald-100'
                            : 'bg-[#F8F8F6] border-[#DCDAD5] text-[#006547]'
                        }`}
                      >
                        {step.commitRef}
                      </span>
                    </div>

                    <div className="text-[11.5px] space-y-2 leading-relaxed">
                      <div>
                        <strong className={isLatest ? 'text-[#F79C1E]' : 'text-[#006547]'}>
                          {isAr ? 'الاسترجاع: ' : 'Retrieval: '}
                        </strong>
                        <span>{step.retrieval}</span>
                      </div>
                      <div>
                        <strong className={isLatest ? 'text-[#F79C1E]' : 'text-[#006547]'}>
                          {isAr ? 'السياق والنموذج: ' : 'Context & Model: '}
                        </strong>
                        <span>{step.contextAndTokens}</span>
                      </div>
                      <div>
                        <strong className={isLatest ? 'text-[#F79C1E]' : 'text-[#006547]'}>
                          {isAr ? 'الجودة والحوكمة: ' : 'QA & Governance: '}
                        </strong>
                        <span>{step.qaAndCompliance}</span>
                      </div>
                    </div>
                  </div>

                  <div
                    className={`rounded-xl p-2.5 text-[11px] font-bold leading-relaxed ${
                      isLatest
                        ? 'bg-white/10 text-emerald-100'
                        : 'bg-[#F8F8F6] text-[#09331F] border border-[#EFECE6]'
                    }`}
                  >
                    {isAr ? `الأثر: ${step.outcome}` : `Impact: ${step.outcome}`}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    case 'rag_hybrid_rrf':
      return (
        <div className={`space-y-4 ${alignCls}`} dir={dir}>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div style={stagger(0)} className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-5 space-y-2.5">
              <div className="flex items-center gap-2 text-sm font-extrabold text-[#09331F]">
                <Search className="w-4 h-4 text-[#006547]" />
                <span>{isAr ? 'المسار 1: تطبيع العربية + BM25' : 'Leg 1: Arabic Normalization + BM25'}</span>
              </div>
              <ul className="space-y-2 text-xs text-slate-700 leading-relaxed">
                {isAr ? (
                  <>
                    <li>• إصلاح أكثر من 30 تشوهاً في خطوط PDF العربية (لام-ألف Identity-H) قبل الفهرسة.</li>
                    <li>• تجذيع الكلمات العربية + 9 مجموعات مرادفات مصرفية (السيبرانية، الاحتيال، غسل الأموال، ESG).</li>
                    <li>• مقاطع متداخلة بطول 1,400 حرف وتداخل 250 حرفاً.</li>
                  </>
                ) : (
                  <>
                    <li>• Repairs <strong>30+ PDF Identity-H Lam-Alef ligature distortions</strong> prior to chunk indexing.</li>
                    <li>• Arabic root stemming + <strong>9 banking synonym clusters</strong> (cyber, fraud, AML, SLA, third-party, reconciliation, credit, liquidity, ESG).</li>
                    <li>• Overlapping sliding chunks: <span className="font-mono font-bold">1,400 chars / 250 overlap</span>.</li>
                  </>
                )}
              </ul>
            </div>

            <div style={stagger(1)} className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-5 space-y-2.5">
              <div className="flex items-center gap-2 text-sm font-extrabold text-[#09331F]">
                <Layers className="w-4 h-4 text-[#006547]" />
                <span>{isAr ? 'المسار 2: المتجهات الدلالية الكثيفة' : 'Leg 2: Dense Semantic Vectors'}</span>
              </div>
              <ul className="space-y-2 text-xs text-slate-700 leading-relaxed">
                {isAr ? (
                  <>
                    <li>• حساب المتجهات الدلالية عبر gemini-embedding-2 أو إسقاط محلي من 192 بُعداً.</li>
                    <li>• تخزين دائم في SQLite (<span className="font-mono">embedding_json</span>) لتفادي إعادة الفهرسة.</li>
                    <li>• مطابقة الاستفسارات الإنجليزية مع نصوص السياسات العربية بسلاسة.</li>
                  </>
                ) : (
                  <>
                    <li>• Computes semantic embeddings via <span className="font-mono font-bold">gemini-embedding-2</span> or local <strong>192-dim</strong> feature projection fallback.</li>
                    <li>• Stored persistently in SQLite (<span className="font-mono">embedding_json</span>) to avoid re-indexing overhead.</li>
                    <li>• Resolves English risk prompts against Arabic banking SOP clauses cleanly.</li>
                  </>
                )}
              </ul>
            </div>

            <div style={stagger(2)} className="nbe-stagger-item bg-[#09331F] text-white rounded-2xl p-5 space-y-3 flex flex-col justify-between">
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-sm font-extrabold text-[#F79C1E]">
                  <GitBranch className="w-4 h-4 shrink-0" />
                  <span>{isAr ? 'دمج المرحلة 1 RRF + إعادة الترتيب Stage-2' : 'Stage-1 RRF (k=60) + Stage-2 Reranker'}</span>
                </div>
                <div className="bg-white/10 border border-white/15 rounded-xl p-3 font-mono text-[11px]" dir="ltr">
                  stage2 = rrf + multi_concept + bigram + code_match + table_bonus
                </div>
                <p className="text-xs text-emerald-100/90 leading-relaxed">
                  {isAr
                    ? 'يطبق دمج Cormack (2009) بثابت k=60 ثم rerankCandidatesWithStage2 لرفع أولوية صفوف الجداول والأكواد الدقيقة.'
                    : 'Applies Cormack et al. (2009) RRF (k = 60) followed by rerankCandidatesWithStage2 to elevate exact table rows and codes.'}
                </p>
              </div>
            </div>
          </div>

          <div style={stagger(3)} className="nbe-stagger-item bg-emerald-50/70 border border-[#006547]/30 rounded-xl p-3.5 text-xs text-slate-800 flex items-center gap-2.5">
            <Sparkles className="w-4 h-4 text-[#006547] shrink-0" />
            <span>
              {isAr
                ? 'حارس الرؤية والجداول V5: الملفات الممسوحة والصور تشغل المحلل البصري ViT/Swin (vision-document-parser.ts) بينما يحافظ table-chunker.ts على رؤوس أعمدة الجداول عند التجزئة.'
                : 'V5 Vision & Table-Aware Guard: Scanned PDFs & images trigger ViT/Swin multimodal OCR (vision-document-parser.ts) while table-chunker.ts preserves Markdown column headers across row splits.'}
            </span>
          </div>
        </div>
      );

    case 'llm_profiles_prompting':
      return (
        <div className={`space-y-4 ${alignCls}`} dir={dir}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div style={stagger(0)} className="nbe-stagger-item bg-[#F8F8F6] border border-[#DCDAD5] rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-[#DCDAD5] pb-2">
                <span className="text-sm font-extrabold text-[#09331F]">
                  {isAr ? 'الوضع السريع (الأسئلة والملخصات)' : 'Fast Mode (Q&A & Summaries)'}
                </span>
                <span className="font-mono text-xs font-bold text-[#006547]" dir="ltr">qwen3:1.7b / LOW</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs font-mono" dir="ltr">
                <div className="bg-white border border-[#DCDAD5] rounded-lg p-2.5">rag_top_k: <strong>8</strong></div>
                <div className="bg-white border border-[#DCDAD5] rounded-lg p-2.5">temperature: <strong>0.15</strong></div>
                <div className="bg-white border border-[#DCDAD5] rounded-lg p-2.5">max_tokens: <strong>2,560</strong></div>
                <div className="bg-white border border-[#DCDAD5] rounded-lg p-2.5">timeout: <strong>25s</strong></div>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                {isAr
                  ? 'معاير للاستجابة السريعة أثناء الحوار وتوضيح بنود السياسات المرفوعة.'
                  : 'Tuned for low-latency interactive questions across uploaded policy manuals during assessment drafting.'}
              </p>
            </div>

            <div style={stagger(1)} className="nbe-stagger-item bg-emerald-50/60 border border-[#006547]/40 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-[#006547]/20 pb-2">
                <span className="text-sm font-extrabold text-[#09331F]">
                  {isAr ? 'الوضع الدقيق (استخلاص المصفوفة)' : 'Accurate Mode (Deep Matrix Extraction)'}
                </span>
                <span className="font-mono text-xs font-bold text-[#006547]" dir="ltr">qwen3.5:4b / HIGH</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs font-mono" dir="ltr">
                <div className="bg-white border border-emerald-200 rounded-lg p-2.5">rag_top_k: <strong>16</strong></div>
                <div className="bg-white border border-emerald-200 rounded-lg p-2.5">temperature: <strong>0.10</strong></div>
                <div className="bg-white border border-emerald-200 rounded-lg p-2.5">max_tokens: <strong>4,096</strong></div>
                <div className="bg-white border border-emerald-200 rounded-lg p-2.5">timeout: <strong>45s</strong></div>
              </div>
              <p className="text-xs text-slate-700 leading-relaxed">
                {isAr
                  ? 'يفعّل للاستخلاص المهيكل للمخاطر والضوابط مع تمرير النقد الذاتي الإلزامي.'
                  : 'Activated for full structured risk/control extraction alongside the mandatory self-refinement QA pass.'}
              </p>
            </div>
          </div>

          <div style={stagger(2)} className="nbe-stagger-item bg-[#09331F] text-white rounded-2xl p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="space-y-1.5">
              <div className="font-extrabold text-[#F79C1E]">
                {isAr ? 'توجيه Few-Shot بأمثلة بنكية معتمدة' : 'Gold-Standard Few-Shot Anchoring'}
              </div>
              <p className="text-emerald-100/90 leading-relaxed">
                {isAr
                  ? 'تربط القوالب القياسية بنية السبب ← الحدث ← الأثر مع أكواد بازل دون أي تخمين رقمي.'
                  : 'System prompts embed a calibrated RCSA template enforcing Cause → Event → Impact structure, valid Basel L1–L3 codes, and zero calculation guesses.'}
              </p>
            </div>
            <div className="space-y-1.5">
              <div className="font-extrabold text-[#F79C1E] font-mono" dir="ltr">parseResilientLlmJson()</div>
              <p className="text-emerald-100/90 leading-relaxed">
                {isAr
                  ? 'تزيل تلقائياً كتل التفكير المضمنة <think> وتصلح الفواصل وعلامات JSON لمنع فشل الاستخلاص.'
                  : 'Automatically strips <think>...</think> blocks, markdown fences, and trailing commas so structured extraction never fails on reasoning tokens.'}
              </p>
            </div>
          </div>
        </div>
      );

    case 'qa_self_critique': {
      const rules = isAr
        ? [
            { code: 'QA-01', title: 'منع البدايات المائعة', desc: 'إزالة عبارات "احتمالية..." أو "خطر..." والبدء بوصف الإخفاق التشغيلي مباشرة.' },
            { code: 'QA-02', title: 'بنية السبب-الحدث-الأثر', desc: 'التحقق من اكتمال السرد السببي بدلاً من النقاط المبتورة.' },
            { code: 'QA-03', title: 'إسناد الاقتباس والصفحة', desc: 'إلزامية النص الحرفي المقتبس واسم الملف ورقم الصفحة.' },
            { code: 'QA-04', title: 'الأهداف الاستراتيجية الخمسة', desc: 'الربط الدقيق بأهداف إدارة المخاطر المعتمدة بالبنك الأهلي.' },
            { code: 'QA-05', title: 'تنقية وصف الضابط', desc: 'إزالة بادئات آلية التنفيذ المكررة من نص العمود M.' },
            { code: 'QA-06', title: 'الدوريات السبع الرسمية', desc: 'استبدال المسميات غير المعتمدة بدورية رسمية (يومي/شهري/سنوي).' },
            { code: 'QA-07', title: 'بازل (84) وESG (34)', desc: 'التحقق من صحة معرفات التصنيف وربط محور الاستدامة.' },
            { code: 'QA-08', title: 'النقد الذاتي الدقيق', desc: 'تشغيل runLlmSelfCritiquePass المستند إلى Self-Refine.' },
          ]
        : [
            { code: 'QA-01', title: 'No Hedged Openers', desc: 'Strips weak "Probability..." / "Risk of..." openers; starts with direct operational failure.' },
            { code: 'QA-02', title: 'Cause-Event-Impact', desc: 'Verifies complete structural narrative rather than fragmented bullet labels.' },
            { code: 'QA-03', title: 'Evidence & Page Citation', desc: 'Requires verbatim quote (evidence_quote), file name, and page number.' },
            { code: 'QA-04', title: '5 Strategic Objectives', desc: 'Maps strictly to NBE approved strategic risk objectives without drift.' },
            { code: 'QA-05', title: 'Clean Control Narrative', desc: 'Removes execution method prefixes from Column M control descriptions.' },
            { code: 'QA-06', title: '7 Official Cadences', desc: 'Replaces invalid phrases like "Per Transaction" with Daily/Monthly/Yearly cadence.' },
            { code: 'QA-07', title: 'Basel (84) & CBE ESG (34)', desc: 'Validates valid taxonomy IDs and consistent E/S/G pillar linkage.' },
            { code: 'QA-08', title: 'Accurate Self-Critique', desc: 'In Accurate mode, runs runLlmSelfCritiquePass (Madaan et al. Self-Refine).' },
          ];
      return (
        <div className={`space-y-4 ${alignCls}`} dir={dir}>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            {rules.map((rule, idx) => (
              <div key={rule.code} style={stagger(idx)} className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-xl p-3.5 space-y-1">
                <div className="font-mono font-extrabold text-[#006547]">{rule.code}</div>
                <div className="font-extrabold text-[#09331F]">{rule.title}</div>
                <p className="text-[11px] text-slate-600 leading-relaxed">{rule.desc}</p>
              </div>
            ))}
          </div>

          <div style={stagger(8)} className="nbe-stagger-item bg-emerald-50/70 border border-[#006547]/30 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="space-y-1">
              <div className="font-extrabold text-[#09331F] flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#F79C1E]" />
                <span>
                  {isAr
                    ? 'تقييم الجودة الآلي (0–100) + معايرة الخسائر التاريخية (<75%)'
                    : 'Automated Quality Score (0–100) + Historical Loss Calibration (<75%)'}
                </span>
              </div>
              <p className="text-slate-700">
                {isAr
                  ? 'يظهر مؤشر qa_score وأي تنبيه للخسائر التاريخية مباشرة في البطاقة قبل اعتماد مُعد التقييم.'
                  : 'Every proposal surfaces its qa_score and any historical loss warnings directly in the card before Maker acceptance into the official matrix.'}
              </p>
            </div>
            <span className="font-mono font-extrabold text-[#006547] bg-white border border-[#DCDAD5] px-3 py-1.5 rounded-lg shrink-0">
              {isAr ? 'قبول / تعديل / رفض' : 'Accept / Edit / Reject'}
            </span>
          </div>
        </div>
      );
    }

    case 'ai_security_lineage':
      return (
        <div className={`grid grid-cols-1 lg:grid-cols-2 gap-4 ${alignCls}`} dir={dir}>
          <div style={stagger(0)} className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-extrabold text-[#09331F] border-b border-[#EFECE6] pb-2">
              <Lock className="w-4 h-4 text-[#006547]" />
              <span>
                {isAr
                  ? 'الدفاع المصرفي متعدد الطبقات (OWASP LLM & NIST AI RMF)'
                  : 'Layered Banking AI Defense (OWASP LLM & NIST AI RMF)'}
              </span>
            </div>
            <div className="space-y-2.5 text-xs">
              <div className="bg-[#F8F8F6] border border-[#DCDAD5] rounded-xl p-3">
                <div className="font-extrabold text-[#09331F] font-mono" dir="ltr">1. redactBankingPii()</div>
                <p className="text-slate-600 mt-1">
                  {isAr
                    ? 'إخفاء أرقام IBAN المصرية والرقم القومي (14 رقماً) وأرقام البطاقات (16 رقماً) تلقائياً قبل إرسال النص للنموذج.'
                    : 'Automatically redacts Egyptian IBANs (EG...), 14-digit National IDs, and 16-digit PAN card numbers prior to prompt assembly.'}
                </p>
              </div>
              <div className="bg-[#F8F8F6] border border-[#DCDAD5] rounded-xl p-3">
                <div className="font-extrabold text-[#09331F] font-mono" dir="ltr">2. quarantinePromptInjection()</div>
                <p className="text-slate-600 mt-1">
                  {isAr
                    ? 'رصد وعزل أي تعليمات حقن أوامر خبيثة داخل الملفات أو الصور المرفوعة داخل حدود بيانات غير تنفيذية.'
                    : 'Detects and neutralizes embedded override directives inside uploaded SOP/audit files and sandboxes untrusted text inside non-executable delimiters (OWASP LLM01).'}
                </p>
              </div>
              <div className="bg-rose-50/70 border border-rose-200 rounded-xl p-3">
                <div className="font-extrabold text-rose-950 font-mono" dir="ltr">3. stripForbiddenLlmFields()</div>
                <p className="text-rose-900 mt-1">
                  {isAr
                    ? 'إسقاط 15 حقلاً مقيداً للتصنيف والاعتماد ومعاملات RRF حتى لا تؤثر هلوسات النموذج في الحسابات أو الصلاحيات.'
                    : 'Drops 15 restricted rating, RRF, and approval fields from LLM output so model hallucinations can never alter financial calculations or workflow authority.'}
                </p>
              </div>
            </div>
          </div>

          <div style={stagger(1)} className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-5 space-y-3 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-extrabold text-[#09331F] border-b border-[#EFECE6] pb-2">
                <FileCode2 className="w-4 h-4 text-[#006547]" />
                <span>
                  {isAr
                    ? 'شارات تتبع مصدر البيانات الخمس (سجل التدقيق)'
                    : 'Five Cell-Level Data Provenance Badges (Audit Trail)'}
                </span>
              </div>
              <div className="space-y-2 text-xs">
                {(isAr
                  ? [
                      { badge: 'مصدر أصلي', desc: 'منقول مباشرة من دورة RCSA المعتمدة السابقة.' },
                      { badge: 'مقترح ذكي', desc: 'مستخلص بدليل موثق من الملفات ومعتمد من المعد.' },
                      { badge: 'تعديل مسودة', desc: 'معدّل يدوياً من المعد أو إدارة القاعدة ويبرز للمراجع.' },
                      { badge: 'محسوب ببايثون', desc: 'ناتج محرك Python Decimal الحتمي (للقراءة فقط).' },
                      { badge: 'معتمد نهائياً', desc: 'مختوم ومقفل داخل دورة مراجعة مستقلة من Checker.' },
                    ]
                  : [
                      { badge: 'Original Baseline', desc: 'Imported directly from prior approved RCSA baseline.' },
                      { badge: 'AI Proposed', desc: 'Extracted with document evidence and explicitly approved by Maker.' },
                      { badge: 'Draft Edit', desc: 'Manually modified by Maker; highlighted before/after for Checker.' },
                      { badge: 'Python Calculated', desc: 'Deterministic Python Decimal engine result (read-only).' },
                      { badge: 'Checker Approved', desc: 'Locked in an immutable audited cycle by an independent Checker.' },
                    ]
                ).map((item) => (
                  <div key={item.badge} className="bg-[#F8F8F6] border border-[#DCDAD5] rounded-lg px-3 py-2 flex items-center justify-between gap-2">
                    <span className="font-extrabold text-[#09331F] shrink-0">{item.badge}</span>
                    <span className="text-slate-600 text-[11px]">{item.desc}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      );

    case 'before_after_metrics': {
      const rows = isAr
        ? [
            {
              axis: 'نافذة السياق وميزانية المخرجات',
              before: '240 حرفاً للمقطع · نموذج 0.5B محدود',
              after: '1,400 حرف (5.8x) · 4,096 رمزاً · جداول حافظة للعناوين',
            },
            {
              axis: 'الصور والملفات الممسوحة والجداول',
              before: 'حفظ الصور دون استخلاص (0 مقاطع) وتكسر الجداول',
              after: 'قراءة بصرية ViT/Swin + استخراج صور PDF + إعادة بناء Markdown',
            },
            {
              axis: 'البحث وإعادة الترتيب المرحلية',
              before: 'بحث نصي مباشر LIKE يتأثر بعيوب خطوط PDF العربية',
              after: 'إصلاح 30+ تشوه لام-ألف + BM25 + متجهات RRF + Stage-2 Reranker',
            },
            {
              axis: 'ملفات النماذج وتعافي JSON',
              before: 'نموذج وحيد عرضة لأخطاء <think> وكسر JSON',
              after: 'ملفان (qwen3:1.7b / qwen3.5:4b) + Few-Shot + تعافٍ مرن',
            },
            {
              axis: 'بوابة الجودة والمحيط الأمني',
              before: 'مخرجات خام دون تنقيح PII أو تجريد الحقول',
              after: '8 قواعد QA + Self-Refine + تنقيح PII + حذف 15 حقلاً',
            },
            {
              axis: 'التغطية التحليلية وإدارة القاعدة',
              before: 'إحصاءات عامة دون تحكم مباشر في الملفات أو القاعدة',
              after: 'لوحة 6 رسوم NBE + إدخال بيانات مباشر وحذف ملفات وتعديل السجلات',
            },
          ]
        : [
            {
              axis: 'Context Window & Output Tokens',
              before: '240 chars per snippet · constrained 0.5B generation',
              after: '1,400 chars per snippet (5.8x) · 4,096 token output budget · header-preserved tables',
            },
            {
              axis: 'Images, Scanned PDFs & Tables',
              before: 'Image/scan files stored unparsed (0 chunks); tables flattened into broken text',
              after: 'ViT/Swin Vision OCR + embedded PDF image extractor + Markdown table reconstruction',
            },
            {
              axis: 'Search & Two-Stage Ranking',
              before: 'Exact substring lookup (LIKE); sensitive to Arabic PDF font breaks',
              after: '30+ Lam-Alef fixes + BM25 + Vectors via RRF (k=60) + Stage-2 Precision Reranker',
            },
            {
              axis: 'Model Profiles & JSON Recovery',
              before: 'Single small model; prone to broken JSON & <think> parse failures',
              after: 'Dual profiles (qwen3:1.7b / qwen3.5:4b) + gold few-shot + resilient JSON parser',
            },
            {
              axis: 'Quality Gate & Security Perimeter',
              before: 'Unchecked raw output; no PII masking or strict field stripping',
              after: '8 deterministic NBE QA rules + Self-Refine + PII redaction + 15 fields stripped',
            },
            {
              axis: 'Analytics & Governed DB Control',
              before: 'Basic overview without direct file deletion or database editing console',
              after: '6-Chart NBE Dashboard + Governed Data Entry, File Cleanup & Draft CRUD',
            },
          ];
      return (
        <div style={stagger(0)} className={`nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-4 sm:p-5 space-y-3 ${alignCls}`} dir={dir}>
          <div className="flex items-center justify-between border-b border-[#EFECE6] pb-2.5">
            <div className="flex items-center gap-2 text-sm font-extrabold text-[#09331F]">
              <TrendingUp className="w-4 h-4 text-[#006547]" />
              <span>
                {isAr
                  ? 'مقارنة القدرات الموثقة بالكود: خط الأساس V1 مقابل المعمارية V5 (2026)'
                  : 'Repository-Verified Architectural Uplift: V1 Baseline vs. V5 Multimodal Architecture'}
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className={`w-full text-xs ${alignCls}`}>
              <thead>
                <tr className="bg-[#09331F] text-white">
                  <th className="py-2.5 px-3">{isAr ? 'البُعد الهندسي' : 'Engineering Dimension'}</th>
                  <th className="py-2.5 px-3">{isAr ? 'خط الأساس V1' : 'V1 Weak Baseline (4301a33)'}</th>
                  <th className="py-2.5 px-3">{isAr ? 'المعمارية المحدثة V5' : 'V5 Multimodal & Reranked Architecture'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE6]">
                {rows.map((row) => (
                  <tr key={row.axis} className="hover:bg-[#F8F8F6]">
                    <td className="py-2.5 px-3 font-extrabold text-[#09331F]">{row.axis}</td>
                    <td className="py-2.5 px-3 text-rose-900 bg-rose-50/40">{row.before}</td>
                    <td className="py-2.5 px-3 text-emerald-950 font-bold bg-emerald-50/40">
                      {row.after}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    case 'testing_roadmap':
      return (
        <div className={`grid grid-cols-1 lg:grid-cols-2 gap-4 ${alignCls}`} dir={dir}>
          <div style={stagger(0)} className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-extrabold text-[#09331F] border-b border-[#EFECE6] pb-2">
              <CheckCircle2 className="w-4 h-4 text-[#006547]" />
              <span>
                {isAr
                  ? 'حزمة التحقق المؤتمتة المنفذة فعلياً'
                  : 'Continuous Verification Suite (Actually Executed)'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3 text-center">
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                <div className="text-2xl font-extrabold font-mono text-[#006547] tabular-nums">100+</div>
                <div className="text-[11px] font-bold text-[#09331F]">
                  {isAr ? 'اختبارات Node.js / TypeScript' : 'Node.js / TypeScript Tests'}
                </div>
              </div>
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                <div className="text-2xl font-extrabold font-mono text-[#006547] tabular-nums">90</div>
                <div className="text-[11px] font-bold text-[#09331F]">
                  {isAr ? 'اختبارات Python Decimal والاستخلاص' : 'Python Decimal & Extractor Tests'}
                </div>
              </div>
            </div>
            <ul className="space-y-1.5 text-xs text-slate-700 leading-relaxed">
              {isAr ? (
                <>
                  <li>• <strong>الرؤية وإعادة الترتيب V5:</strong> التحقق من تحليل صور PNG/PDF والجداول وتحسن Precision@1 من 0% إلى 100%.</li>
                  <li>• <strong>لوحة 6 رسوم وإدارة القاعدة:</strong> فحص حسابات KPIs وحذف الملفات وتعديلات القاعدة وحماية النسخ المعتمدة.</li>
                  <li>• <strong>التصدير الرسمي 1:1:</strong> مصنف Excel بـ 29 عموداً وتقرير PDF الأخضر وعروض PPTX المتحركة بالعربية والإنجليزية.</li>
                  <li>• <strong>الفحص الحي بالمتصفح:</strong> التحقق البصري في الوضعين الفاتح والداكن دون أي أخطاء وحدة تحكم.</li>
                </>
              ) : (
                <>
                  <li>• <strong>V5 Multimodal &amp; Rerank:</strong> Verified PNG/PDF Vision parsing, Markdown table chunking, and Stage-2 Reranker uplift (P@1: 0% → 100%, MRR: 0.400 → 1.000).</li>
                  <li>• <strong>6-Chart Dashboard &amp; DB Manager:</strong> Verified KPIs, ESG/NFI/Control distributions, file deletion, and audited CRUD with APPROVED immutability.</li>
                  <li>• <strong>Official 1:1 Exports:</strong> 29-column Excel (C–AE), green Committee PDF, bilingual animated PPTX decks, and RBAC isolation.</li>
                  <li>• <strong>Live Playwright Browser Checks:</strong> Visual inspection across Light/Dark &amp; AR/EN viewports with zero console errors.</li>
                </>
              )}
            </ul>
          </div>

          <div style={stagger(1)} className="nbe-stagger-item bg-[#09331F] text-white rounded-2xl p-5 space-y-3 flex flex-col justify-between">
            <div className="space-y-2.5">
              <div className="text-xs font-mono font-bold text-[#F79C1E]">
                {isAr ? 'خارطة طريق النشر المؤسسي بالبنك' : 'Enterprise Bank Deployment Roadmap'}
              </div>
              <h3 className="text-base font-extrabold">
                {isAr ? 'التوسع داخل البنية التحتية للبنك الأهلي المصري' : 'Scaling Inside NBE Infrastructure'}
              </h3>
              <ul className="space-y-2 text-xs text-emerald-100/90 leading-relaxed">
                {isAr ? (
                  <>
                    <li>• <strong>تشغيل داخلي معزول (Air-Gapped):</strong> ربط خوادم Ollama الداخلية (qwen3 / qwen3.5) لضمان بقاء كافة المستندات داخل شبكة البنك.</li>
                    <li>• <strong>التكامل مع Active Directory / LDAP:</strong> تسجيل الدخول الموحد ومزامنة قاعدة حوادث الخسائر التشغيلية تلقائياً.</li>
                    <li>• <strong>أرشفة WORM ومسح ضوئي مخصص:</strong> حفظ غير قابل للتعديل للدورات المعتمدة وخط OCR مؤسسي للوائح الورقية.</li>
                  </>
                ) : (
                  <>
                    <li>• <strong>Air-Gapped On-Premises LLM:</strong> Connect local GPU-backed Ollama cluster (<span className="font-mono">qwen3 / qwen3.5</span>) so zero policy data ever leaves NBE networks.</li>
                    <li>• <strong>Active Directory / LDAP SSO &amp; Loss DB Sync:</strong> Seamless corporate authentication and automated operational loss feed ingestion.</li>
                    <li>• <strong>WORM Audit Archiving &amp; OCR Pipeline:</strong> Immutable storage for approved cycles plus dedicated OCR ingestion for scanned legacy directives.</li>
                  </>
                )}
              </ul>
            </div>
          </div>
        </div>
      );

    case 'references': {
      const refGroups = isAr ? METHODOLOGY_REFERENCES_AR : METHODOLOGY_REFERENCES;
      return (
        <div className={`grid grid-cols-1 lg:grid-cols-3 gap-4 ${alignCls}`} dir={dir}>
          {refGroups.map((group, idx) => (
            <div
              key={group.category}
              style={stagger(idx)}
              className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-4 sm:p-5 space-y-3 flex flex-col justify-between"
            >
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-extrabold text-[#006547] border-b border-[#EFECE6] pb-2">
                  <BookOpen className="w-4 h-4 shrink-0" />
                  <span>{group.category}</span>
                </div>
                <div className="space-y-2.5">
                  {group.items.map((ref) => (
                    <div
                      key={ref.title}
                      className="bg-[#F8F8F6] border border-[#DCDAD5] rounded-xl p-3 space-y-1"
                    >
                      <div className="text-[11px] font-bold text-[#9A5B00]">{ref.citation}</div>
                      <div className="text-xs font-extrabold text-[#09331F] leading-snug">
                        {ref.title}
                      </div>
                      <p className="text-[11px] text-slate-600 leading-relaxed">
                        <strong>{isAr ? 'التطبيق في المنصة: ' : 'Applied in Platform: '}</strong>
                        {ref.roleInSystem}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      );
    }

    default:
      return null;
  }
};
