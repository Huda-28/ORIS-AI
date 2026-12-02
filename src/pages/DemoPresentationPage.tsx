import React, { useState, useEffect, useCallback } from 'react';
import {
  ChevronRight,
  ChevronLeft,
  LayoutGrid,
  FileDown,
  MessageSquareText,
  ArrowUpLeft,
  CheckCircle2,
  XCircle,
  ShieldCheck,
  Calculator,
  Bot,
  FileSpreadsheet,
  FileText,
  Building2,
  History,
  UserCheck,
  Maximize2,
  Minimize2,
  Layers,
  Clock,
  Sparkles,
  AlertTriangle,
  Play,
  Pause,
  RotateCcw,
  Presentation,
  Video,
  X,
} from 'lucide-react';
import {
  DEMO_SLIDES,
  ROLE_MATRIX_SUMMARY,
  DemoSlide,
  METHODOLOGY_SLIDES,
  MethodologySlide,
} from '../data/demoSlides.js';
import {
  DEMO_SLIDES_EN,
  METHODOLOGY_SLIDES_AR,
} from '../data/demoSlidesLocalized.js';
import type { PageId } from '../components/Sidebar.js';
import type { AppNavigationState } from '../App.js';
import { HoverTooltip } from '../components/HoverTooltip.js';
import { MethodologySlideBody } from '../components/MethodologySlidesRenderer.js';
import { ExecutiveSlidesEnBody } from '../components/ExecutiveSlidesEnBody.js';

export type DemoDeckKind = 'executive' | 'methodology';

interface DemoPresentationPageProps {
  onNavigate?: (next: Partial<AppNavigationState> & { page: PageId }) => void;
}

export const DemoPresentationPage: React.FC<DemoPresentationPageProps> = ({ onNavigate }) => {
  const [activeDeck, setActiveDeck] = useState<DemoDeckKind>(() => {
    if (typeof window !== 'undefined') {
      const deckParam = new URLSearchParams(window.location.search).get('deck');
      if (deckParam === 'methodology') return 'methodology';
    }
    return 'executive';
  });
  const [deckLang, setDeckLang] = useState<'ar' | 'en'>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const langParam = params.get('lang');
      if (langParam === 'ar' || langParam === 'en') return langParam;
      if (params.get('deck') === 'methodology') return 'en';
    }
    return 'ar';
  });
  const [currentIndex, setCurrentIndex] = useState(0);
  const [transitionDir, setTransitionDir] = useState<'next' | 'prev'>('next');
  const [animSeed, setAnimSeed] = useState(0);
  const [isAutoPlaying, setIsAutoPlaying] = useState(false);
  const [showNotes, setShowNotes] = useState(true);
  const [showOverview, setShowOverview] = useState(false);
  const [showVideoModal, setShowVideoModal] = useState(false);
  const [isFocusMode, setIsFocusMode] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [downloadingPptx, setDownloadingPptx] = useState(false);
  const [downloadNotice, setDownloadNotice] = useState<{
    type: 'success' | 'error';
    message: string;
    fallbackUrl: string;
    fallbackLabelAr?: string;
    fallbackLabelEn?: string;
  } | null>(null);

  const isSlideAr = deckLang === 'ar';
  const activeSlides: Array<DemoSlide | MethodologySlide> =
    activeDeck === 'executive'
      ? isSlideAr
        ? DEMO_SLIDES
        : DEMO_SLIDES_EN
      : isSlideAr
        ? METHODOLOGY_SLIDES_AR
        : METHODOLOGY_SLIDES;
  const slide = activeSlides[currentIndex] || activeSlides[0];
  const totalSlides = activeSlides.length;

  const stagger = (index: number): React.CSSProperties =>
    ({ '--stagger-i': index } as React.CSSProperties);

  const handleSelectDeck = useCallback((deck: DemoDeckKind) => {
    const defaultLang = deck === 'methodology' ? 'en' : 'ar';
    setActiveDeck(deck);
    setDeckLang(defaultLang);
    setCurrentIndex(0);
    setTransitionDir('next');
    setIsAutoPlaying(false);
    setShowOverview(false);
    setDownloadNotice(null);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (deck === 'methodology') {
        url.searchParams.set('deck', 'methodology');
      } else {
        url.searchParams.delete('deck');
      }
      url.searchParams.set('lang', defaultLang);
      window.history.replaceState({}, '', url.toString());
    }
  }, []);

  const handleSelectDeckLang = useCallback((lang: 'ar' | 'en') => {
    setDeckLang(lang);
    setAnimSeed((prev) => prev + 1);
    setDownloadNotice(null);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('lang', lang);
      window.history.replaceState({}, '', url.toString());
    }
  }, []);

  const handleDownloadDeckPdf = useCallback(async () => {
    const filename =
      activeDeck === 'executive'
        ? 'NBE_RCSA_Executive_Demo_AR.pdf'
        : 'NBE_RCSA_Methodology_Models_Journey.pdf';
    const apiUrl = `/api/demo/deck-pdf/${activeDeck}`;
    const staticUrl = `/${filename}`;

    setDownloadingPdf(true);
    setDownloadNotice(null);
    try {
      let response = await fetch(apiUrl, { cache: 'no-store' });
      const contentType = response.headers.get('content-type') || '';
      if (!response.ok || !contentType.includes('pdf')) {
        response = await fetch(staticUrl, { cache: 'no-store' });
      }
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const rawBlob = await response.blob();
      if (!rawBlob || rawBlob.size < 1024) {
        throw new Error('Invalid PDF payload');
      }
      const headerSlice = await rawBlob.slice(0, 5).text();
      if (!headerSlice.startsWith('%PDF-')) {
        throw new Error('Response is not a PDF document');
      }

      const pdfBlob =
        rawBlob.type === 'application/pdf'
          ? rawBlob
          : new Blob([rawBlob], { type: 'application/pdf' });
      const blobUrl = URL.createObjectURL(pdfBlob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = filename;
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 4000);

      const sizeKb = Math.round(pdfBlob.size / 1024);
      setDownloadNotice({
        type: 'success',
        message: isSlideAr
          ? `تم بدء تنزيل العرض التقديمي (${filename} · ${sizeKb} كيلوبايت).`
          : `PDF download started (${filename} · ${sizeKb} KB).`,
        fallbackUrl: `${apiUrl}?inline=1`,
      });
    } catch {
      setDownloadNotice({
        type: 'error',
        message: isSlideAr
          ? 'تعذر التنزيل التلقائي من المتصفح. يمكنك فتح ملف الـ PDF مباشرة أو استخدام نسخة الطباعة.'
          : 'Automatic download was blocked by the browser. Open the PDF directly or use Print View.',
        fallbackUrl: `${apiUrl}?inline=1`,
      });
    } finally {
      setDownloadingPdf(false);
    }
  }, [activeDeck, isSlideAr]);

  const handleDownloadDeckPptx = useCallback(async () => {
    const filename =
      activeDeck === 'executive'
        ? isSlideAr
          ? 'NBE_RCSA_Executive_Demo_Updated_AR.pptx'
          : 'NBE_RCSA_Executive_Demo_Updated_EN.pptx'
        : isSlideAr
          ? 'NBE_RCSA_Methodology_Models_Journey_AR.pptx'
          : 'NBE_RCSA_Methodology_Models_Journey.pptx';
    const apiUrl = `/api/demo/deck-pptx/${activeDeck}?lang=${deckLang}`;

    setDownloadingPptx(true);
    setDownloadNotice(null);
    try {
      const response = await fetch(apiUrl, { cache: 'no-store' });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const rawBlob = await response.blob();
      if (!rawBlob || rawBlob.size < 4096) {
        throw new Error('Invalid PPTX payload');
      }
      const sigBytes = new Uint8Array(await rawBlob.slice(0, 2).arrayBuffer());
      if (sigBytes[0] !== 0x50 || sigBytes[1] !== 0x4b) {
        throw new Error('Response is not a valid PowerPoint archive');
      }

      const pptxMime =
        'application/vnd.openxmlformats-officedocument.presentationml.presentation';
      const pptxBlob =
        rawBlob.type === pptxMime ? rawBlob : new Blob([rawBlob], { type: pptxMime });
      const blobUrl = URL.createObjectURL(pptxBlob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = filename;
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 4000);

      const sizeKb = Math.round(pptxBlob.size / 1024);
      setDownloadNotice({
        type: 'success',
        message: isSlideAr
          ? `تم تنزيل عرض PowerPoint المتحرك (${filename} · ${sizeKb} كيلوبايت).`
          : `Animated PowerPoint download started (${filename} · ${sizeKb} KB).`,
        fallbackUrl: apiUrl,
        fallbackLabelAr: 'إعادة تنزيل ملف PowerPoint',
        fallbackLabelEn: 'Download PowerPoint Again',
      });
    } catch {
      setDownloadNotice({
        type: 'error',
        message: isSlideAr
          ? 'تعذر التنزيل التلقائي لملف PowerPoint. يمكنك تنزيله مباشرة من الرابط المجاور.'
          : 'Automatic PowerPoint download was blocked. Use the direct download link.',
        fallbackUrl: apiUrl,
        fallbackLabelAr: 'تنزيل ملف PowerPoint مباشرة',
        fallbackLabelEn: 'Download PowerPoint Directly',
      });
    } finally {
      setDownloadingPptx(false);
    }
  }, [activeDeck, deckLang, isSlideAr]);

  const goNext = useCallback(() => {
    setTransitionDir('next');
    setCurrentIndex((prev) => Math.min(totalSlides - 1, prev + 1));
  }, [totalSlides]);

  const goPrev = useCallback(() => {
    setTransitionDir('prev');
    setCurrentIndex((prev) => Math.max(0, prev - 1));
  }, []);

  const jumpToSlide = useCallback(
    (idx: number) => {
      setTransitionDir(idx >= currentIndex ? 'next' : 'prev');
      setCurrentIndex(idx);
    },
    [currentIndex]
  );

  const replayAnimation = useCallback(() => {
    setAnimSeed((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (!isAutoPlaying) return;
    if (currentIndex >= totalSlides - 1) {
      setIsAutoPlaying(false);
      return;
    }
    const timer = window.setInterval(() => {
      setTransitionDir('next');
      setCurrentIndex((prev) => {
        if (prev >= totalSlides - 1) {
          setIsAutoPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 6500);
    return () => window.clearInterval(timer);
  }, [isAutoPlaying, currentIndex, totalSlides]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;

      const isLtrDeck = !isSlideAr;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setIsAutoPlaying(false);
        if (isLtrDeck) goPrev();
        else goNext();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setIsAutoPlaying(false);
        if (isLtrDeck) goNext();
        else goPrev();
      } else if (e.key === 'g' || e.key === 'G') {
        setShowOverview((prev) => !prev);
      } else if (e.key === 'n' || e.key === 'N') {
        setShowNotes((prev) => !prev);
      } else if (e.key === 'Escape') {
        setShowOverview(false);
        setIsFocusMode(false);
        setIsAutoPlaying(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSlideAr, goNext, goPrev]);

  const renderSlideBody = (activeSlide: DemoSlide) => {
    switch (activeSlide.layout) {
      case 'cover':
        return (
          <div className="space-y-6">
            <div className="nbe-stagger-item bg-[#09331F] text-white rounded-2xl p-6 sm:p-9 border border-[#006547] relative overflow-hidden" style={stagger(0)}>
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="space-y-4 max-w-2xl">
                  <div className="inline-flex items-center gap-2 text-xs font-bold text-[#F79C1E] tracking-wide">
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span>العرض التعريفي التنفيذي المحدث · لغير التقنيين</span>
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-extrabold leading-snug text-white">
                    {activeSlide.title}
                  </h2>
                  <p className="text-sm sm:text-base text-emerald-100/90 leading-relaxed">
                    {activeSlide.subtitle}
                  </p>
                </div>

                <div className="shrink-0 bg-[#074723] border border-white/15 rounded-2xl p-5 flex flex-col items-center justify-center min-w-[210px]">
                  <img
                    src="/assets/aistudio/WhatsApp_Image_2026-11-29_at_19.20.26_c7618600.jpeg"
                    alt="ORCA AI Platform"
                    className="h-16 w-auto aspect-[16/9] object-contain rounded-lg mb-3"
                  />
                  <div className="text-xs font-bold text-emerald-100">ORCA AI Platform</div>
                  <div className="text-[11px] text-[#F79C1E] mt-0.5 font-mono tabular-nums">
                    RCSA · 2026
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-7 pt-6 border-t border-white/15">
                {[
                  { num: '29', unit: 'عموداً معتمداً', desc: 'نموذج البنك الرسمي من C إلى AE' },
                  { num: '84', unit: 'تصنيف بازل', desc: 'تغطية كاملة للمستويات L1 / L2 / L3' },
                  { num: '34', unit: 'معيار استدامة', desc: 'كتالوج المخاطر البيئية والاجتماعية CBE' },
                  { num: '16 MB', unit: 'صور ومستندات', desc: 'PDF · Word · Excel · لقطات شاشة' },
                ].map((stat, idx) => (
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
              {[
                {
                  title: 'حوار مصرفي مبسط وحماية القواعد',
                  body: 'مساعد يوضح ببساطة من الملفات والصور، يتحقق من القواعد والاعتماديات عند التعديل، ويتعلم من قراراتك.',
                },
                {
                  title: 'لوحة رسوم جذابة ومظهران للعرض',
                  body: 'مخططات ملونة متعددة الأشكال، مع تبديل فوري بين الوضع الفاتح والداكن واللغتين العربية والإنجليزية.',
                },
                {
                  title: 'معاينة مطابقة 1:1 للتقرير الرسمي',
                  body: 'تظهر المعاينة بنفس ألوان وتصميم التقرير الرسمي الأخضر مع القيم الإنجليزية الموحدة في أعمدتها.',
                },
              ].map((card, idx) => (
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

      case 'comparison':
        return (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div style={stagger(0)} className="nbe-stagger-item bg-rose-50/50 border border-rose-200 rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-rose-200 pb-3">
                <div>
                  <div className="text-[11px] font-bold text-rose-700">الوضع التقليدي السابق</div>
                  <h3 className="text-base font-extrabold text-rose-950 mt-0.5">
                    العمل اليدوي بملفات Excel المتفرقة
                  </h3>
                </div>
                <XCircle className="w-6 h-6 text-rose-600 shrink-0" />
              </div>
              <ul className="space-y-3 text-xs text-slate-800">
                {[
                  {
                    head: 'احتمالية أخطاء المعادلات',
                    text: 'أي تعديل غير مقصود في خلية أو صيغة داخل Excel قد يغيّر تصنيف الخطر دون تنبيه.',
                  },
                  {
                    head: 'صعوبة استخلاص الجداول من الصور',
                    text: 'نقل البيانات من لقطات الشاشة والملفات المصورة كان يستهلك ساعات من الإدخال اليدوي.',
                  },
                  {
                    head: 'اختلاف تصنيف الإدارات للمخاطر المتشابهة',
                    text: 'صعوبة توحيد تصنيف بازل (L1–L3) وبنود الاستدامة (ESG) بين عشرات الإدارات يدوياً.',
                  },
                  {
                    head: 'مجهود مضاعف في تجميع تقارير الإدارة العليا',
                    text: 'إعداد خريطة المخاطر الإجمالية 5×5 ومقارنة الدورات السابقة يستغرق أياماً من التجميع.',
                  },
                ].map((item) => (
                  <li key={item.head} className="bg-white border border-rose-100 rounded-xl p-3">
                    <div className="font-bold text-rose-900">{item.head}</div>
                    <div className="text-slate-600 mt-1 leading-relaxed">{item.text}</div>
                  </li>
                ))}
              </ul>
            </div>

            <div style={stagger(1)} className="nbe-stagger-item bg-emerald-50/50 border border-[#006547]/30 rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[#006547]/20 pb-3">
                <div>
                  <div className="text-[11px] font-bold text-[#006547]">المنظومة المحدثة الآن</div>
                  <h3 className="text-base font-extrabold text-[#09331F] mt-0.5">
                    منصة RCSA المركزية بالبنك الأهلي المصري
                  </h3>
                </div>
                <CheckCircle2 className="w-6 h-6 text-[#006547] shrink-0" />
              </div>
              <ul className="space-y-3 text-xs text-slate-800">
                {[
                  {
                    head: 'قواعد احتساب بنكية حتمية موحدة',
                    text: 'تحسب الخسارة الكامنة ومعامل الضوابط والمتبقي ومؤشر Key Risk بدقة 100% دون تدخل عشوائي.',
                  },
                  {
                    head: 'قراءة الصور ولقطات الشاشة والملفات',
                    text: 'استقبال الصور (حتى 16 ميجابايت) بجانب مستندات البنك مع حوار مبسط يتحقق من القواعد.',
                  },
                  {
                    head: 'تعلّم مستمر وفحص للاعتماديات',
                    text: 'يتحسن المساعد من تعديلاتك ويرشدك لتعديل المدخل الأساسي أولاً قبل أي نتيجة مبنية عليه.',
                  },
                  {
                    head: 'لوحة رسوم جذابة ومعاينة 1:1 رسمية',
                    text: 'مخططات ملونة متعددة الأشكال، تبديل فاتح/داكن وعربي/إنجليزي، ومعاينة مطابقة تماماً للتقرير.',
                  },
                ].map((item) => (
                  <li
                    key={item.head}
                    className="bg-white border border-emerald-200/80 rounded-xl p-3"
                  >
                    <div className="font-bold text-[#09331F]">{item.head}</div>
                    <div className="text-slate-600 mt-1 leading-relaxed">{item.text}</div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        );

      case 'workflow':
        return (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
              {[
                {
                  step: '01',
                  title: 'تحديد الوحدة ومصدر البيانات',
                  role: 'مُعد التقييم (Maker)',
                  desc: 'اختيار الإدارة المعنية وبدء التقييم إما من مستندات وصور جديدة أو استكمال دورة سابقة أو الدمج.',
                },
                {
                  step: '02',
                  title: 'قراءة الصور والملفات والحوار',
                  role: 'ORCA AI + الموظف',
                  desc: 'رفع السياسات وصور الجداول؛ يجيب المساعد ببساطة ويتحقق من القواعد ويتعلم من اختياراتك.',
                },
                {
                  step: '03',
                  title: 'الضوابط وNFI والحساب الآلي',
                  role: 'قواعد البنك المعتمدة',
                  desc: 'استيفاء الأثر المالي، تقييم فاعلية الضوابط 3×3، الأثر غير المالي NFI، ومعيار ESG ثم الحساب الآلي.',
                },
                {
                  step: '04',
                  title: 'المراجعة والاعتماد المستقل',
                  role: 'المراجع المستقل (Checker)',
                  desc: 'فحص التعديلات وخطط المعالجة، ثم الاعتماد النهائي أو الإعادة للمعد بملاحظات موثقة إلزامياً.',
                },
                {
                  step: '05',
                  title: 'القفل والمعاينة 1:1 والتصدير',
                  role: 'المخرجات والرقابة',
                  desc: 'حفظ النسخة كمرجع مقفل مع معاينة مطابقة 1:1 للتقرير الرسمي وتصدير Excel وPDF المعتمد.',
                },
              ].map((item, idx) => (
                <div
                  key={item.step}
                  style={stagger(idx)}
                  className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-4 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between mb-3 pb-2 border-b border-[#EFECE6]">
                      <span className="text-xl font-extrabold font-mono tabular-nums text-[#006547]">
                        {item.step}
                      </span>
                      <span className="text-[11px] font-bold text-[#9A5B00]">
                        {item.role}
                      </span>
                    </div>
                    <h4 className="text-sm font-extrabold text-[#09331F] leading-snug">
                      {item.title}
                    </h4>
                    <p className="text-xs text-slate-600 mt-2 leading-relaxed">{item.desc}</p>
                  </div>
                </div>
              ))}
            </div>

            <div style={stagger(5)} className="nbe-stagger-item bg-[#F8F8F6] border border-[#DCDAD5] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-slate-700 leading-relaxed">
                <strong className="text-[#09331F]">نقطة حوكمة مهمة للمراجع:</strong> لا يمكن
                لأي نسخة معتمدة أن تتغير لاحقاً؛ بل عند بدء دورة جديدة تُنشأ{' '}
                <strong>نسخة مسودة مستقلة</strong> مرتبطة بالنسخة السابقة كمرجع تاريخي.
              </div>
              <div className="text-xs font-bold font-mono tabular-nums text-[#006547] shrink-0">
                DRAFT → IN_REVIEW → APPROVED (مقفل)
              </div>
            </div>
          </div>
        );

      case 'roles':
        return (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {ROLE_MATRIX_SUMMARY.map((role, idx) => (
                <div
                  key={role.roleEn}
                  style={stagger(idx)}
                  className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-4 sm:p-5 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#EFECE6]">
                      <div>
                        <h3 className="text-base font-extrabold text-[#09331F]">{role.roleAr}</h3>
                        <div className="text-xs text-slate-500 mt-0.5">
                          حساب العرض: <strong className="text-slate-800">{role.demoUser}</strong> ·{' '}
                          <span className="font-mono tabular-nums text-[#006547]">
                            {role.employeeId}
                          </span>
                        </div>
                      </div>
                      <span className="text-xs font-mono font-bold text-[#09331F] bg-[#F8F8F6] border border-[#DCDAD5] px-2.5 py-1 rounded-lg shrink-0">
                        {role.roleEn}
                      </span>
                    </div>

                    <div className="text-xs text-[#006547] font-bold mt-3">
                      النطاق: {role.scope}
                    </div>

                    <ul className="mt-2.5 space-y-1.5 text-xs text-slate-700">
                      {role.permissions.map((perm) => (
                        <li key={perm} className="flex items-start gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#006547] shrink-0 mt-0.5" />
                          <span>{perm}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-4 pt-2.5 border-t border-rose-100 text-[11px] font-bold text-rose-800 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-rose-700 shrink-0" />
                    <span>قيد الحوكمة: {role.restriction}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        );

      case 'dashboard':
        return (
          <div className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              {[
                { label: 'إجمالي المخاطر المرصودة', desc: 'عدد المخاطر التشغيلية عبر الوحدات المصرح بها للمستخدم.', color: 'border-[#006547]/40 bg-emerald-50/50' },
                { label: 'المخاطر الرئيسية (Key Risks)', desc: 'فقط المخاطر التي يظل أثرها المتبقي أو غير المالي مرتفعاً (H / VH / C).', color: 'border-rose-300 bg-rose-50/50' },
                { label: 'الخسارة السنوية الكامنة (EAL)', desc: 'إجمالي الخسائر المالية المتوقعة قبل تطبيق أي ضوابط رقابية.', color: 'border-amber-300 bg-amber-50/50' },
                { label: 'الخسارة المتبقية بعد الضوابط', desc: 'التعرض المالي المتبقي فعلياً بعد خصم فاعلية الضوابط المنفذة.', color: 'border-sky-300 bg-sky-50/50' },
                { label: 'نسبة خفض المخاطرة', desc: 'النسبة المئوية للوفر المالي الذي حققته الضوابط القائمة للبنك.', color: 'border-[#F79C1E]/50 bg-[#FEF5E7]' },
              ].map((kpi, idx) => (
                <div
                  key={kpi.label}
                  style={stagger(idx)}
                  className={`nbe-stagger-item border rounded-xl p-3.5 ${kpi.color}`}
                >
                  <div className="text-[11px] font-mono font-bold text-[#006547] tabular-nums">
                    KPI 0{idx + 1}
                  </div>
                  <div className="text-xs font-extrabold text-[#09331F] mt-1 leading-snug">
                    {kpi.label}
                  </div>
                  <p className="text-[11px] text-slate-600 mt-1.5 leading-relaxed">{kpi.desc}</p>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div style={stagger(5)} className="nbe-stagger-item lg:col-span-2 bg-white border border-[#DCDAD5] rounded-2xl p-5 space-y-3">
                <h3 className="text-sm font-extrabold text-[#09331F]">
                  رسوم بيانية متنوعة وجذابة + الخريطة الحرارية التفاعلية 5×5
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  أشكال بصرية متعددة تخطف العين (مخططات أعمدة مقارنة للكامن مقابل المتبقي، دوائر توزيع حسب الإدارات وفئات بازل، وأشرطة قياس الضوابط) إلى جانب خريطة 5×5.
                </p>
                <div className="grid grid-cols-5 gap-1.5 pt-1 text-center text-[11px] font-bold">
                  {[
                    { code: 'L', color: 'bg-emerald-50 border-emerald-200 text-emerald-900', label: 'منخفض' },
                    { code: 'M', color: 'bg-amber-50 border-amber-300 text-amber-950', label: 'متوسط' },
                    { code: 'H', color: 'bg-orange-100 border-orange-300 text-orange-950', label: 'كبير' },
                    { code: 'VH', color: 'bg-rose-100 border-rose-300 text-rose-950', label: 'كبير جداً' },
                    { code: 'C', color: 'bg-red-100 border-red-400 text-red-950', label: 'كارثي' },
                  ].map((cell) => (
                    <div key={cell.code} className={`rounded-lg border p-2.5 ${cell.color}`}>
                      <div className="font-mono">{cell.code}</div>
                      <div className="text-[10px] font-semibold mt-0.5">{cell.label}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div style={stagger(6)} className="nbe-stagger-item bg-amber-50/60 border border-amber-300 rounded-2xl p-5 flex flex-col justify-between space-y-3">
                <div>
                  <div className="flex items-center gap-2 text-amber-900 font-extrabold text-sm">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>تنبيهات معايرة الخسائر التاريخية</span>
                  </div>
                  <p className="text-xs text-slate-700 mt-2 leading-relaxed">
                    تقارن اللوحة تلقائياً بين التقدير السنوي الذي أدخلته الوحدة وبين سجل الخسائر الفعلية التاريخية للبنك.
                  </p>
                </div>
                <div className="bg-white border border-amber-200 rounded-xl p-3 text-xs text-slate-700 leading-relaxed">
                  <strong>فائدة عملية:</strong> إذا وُجد خطر قُدّرت خسارته بأقل مما حدث فعلياً في التاريخ المصرفي،
                  يرفع النظام تنبيهاً فورياً للمراجع.
                </div>
              </div>
            </div>
          </div>
        );

      case 'sources':
        return (
          <div className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[
                {
                  badge: 'الخيار الأول',
                  title: 'مستندات وصور جديدة فقط',
                  when: 'عند تقييم منتج جديد أو سياسة مستحدثة أو صورة جدول لا يوجد له تقييم سابق.',
                  steps: 'يرفع المعد المستندات والصور ولقطات الشاشة، فيبني النظام مسودة التقييم من الصفر.',
                },
                {
                  badge: 'الخيار الثاني',
                  title: 'استكمال وتحديث تقييم الوحدة السابق',
                  when: 'في الدورات الدورية السنوية أو ربع السنوية لنفس الإدارة.',
                  steps: 'تُستورد آخر نسخة معتمدة أو مسودة كنسخة جديدة قابلة للتحديث مع بقاء الأصل المعتَمد مقفلاً.',
                },
                {
                  badge: 'الخيار الثالث · الأحدث',
                  title: 'المصدر المزدوج (مستندات + بيانات سابقة)',
                  when: 'عند تحديث تقييم العام الماضي مع ظهور تقارير تدقيق أو حوادث جديدة.',
                  steps: 'يدمج النظام التقييم السابق مع المستندات والصور المرفوعة ليكتشف المخاطر المستجدة ويقارنها.',
                },
              ].map((mode, idx) => (
                <div
                  key={mode.title}
                  style={stagger(idx)}
                  className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-5 flex flex-col justify-between space-y-3"
                >
                  <div>
                    <div className="text-xs font-extrabold text-[#006547]">{mode.badge}</div>
                    <h3 className="text-base font-extrabold text-[#09331F] mt-1">{mode.title}</h3>
                    <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                      <strong className="text-slate-800">متى نستخدمه؟ </strong>
                      {mode.when}
                    </p>
                  </div>
                  <div className="bg-[#F8F8F6] border border-[#EFECE6] rounded-xl p-3 text-xs text-slate-700 leading-relaxed">
                    {mode.steps}
                  </div>
                </div>
              ))}
            </div>

            <div style={stagger(3)} className="nbe-stagger-item bg-[#09331F] text-white rounded-2xl p-4 sm:p-5">
              <div className="text-xs font-bold text-[#F79C1E] mb-3">
                خطوات المعالج الموجه (Guided Wizard · 6 خطوات لا تترك حقلاً منسياً):
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-center text-xs">
                {[
                  '1. الوحدة ومصدر البيانات',
                  '2. رفع المستندات والصور',
                  '3. مراجعة المخاطر والضوابط',
                  '4. استيفاء الحقول المفقودة',
                  '5. الحساب المنهجي الآلي',
                  '6. فتح مصفوفة الـ 29 عموداً',
                ].map((step) => (
                  <div
                    key={step}
                    className="bg-white/10 border border-white/15 rounded-xl px-2.5 py-2.5 font-bold"
                  >
                    {step}
                  </div>
                ))}
              </div>
            </div>
          </div>
        );

      case 'agent':
        return (
          <div className="space-y-5">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div style={stagger(0)} className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-5 space-y-3">
                <div className="flex items-center gap-2 text-[#09331F] font-extrabold text-sm">
                  <FileText className="w-4 h-4 text-[#006547]" />
                  <span>1. قراءة الصور والملفات (حتى 16 ميجابايت)</span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  يقبل رفع المستندات والصور ولقطات شاشة الجداول المستخدمة في البنك يومياً:
                </p>
                <div className="text-xs font-bold text-[#09331F] bg-[#F8F8F6] border border-[#DCDAD5] rounded-xl p-3 leading-relaxed">
                  PDF · Word · Excel · PowerPoint · صور ولقطات شاشة (PNG · JPG · WebP)
                </div>
                <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-2.5 leading-relaxed">
                  <strong>حماية الدقة:</strong> يقرأ الجداول المصورة والملفات الممسوحة ضوئياً، وينبه الموظف فوراً متى لزم مراجعة بشرية إضافية.
                </p>
              </div>

              <div style={stagger(1)} className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-5 space-y-3">
                <div className="flex items-center gap-2 text-[#09331F] font-extrabold text-sm">
                  <Bot className="w-4 h-4 text-[#006547]" />
                  <span>2. حوار مبسط من الملفات + تعلّم مستمر</span>
                </div>
                <div className="space-y-2.5 text-xs">
                  <div className="bg-[#F8F8F6] border border-[#DCDAD5] rounded-xl p-3">
                    <div className="font-extrabold text-[#09331F]">توضيحات سلسة بدون جداول معقدة</div>
                    <div className="text-slate-600 mt-1">
                      عند طلب شرح، يجيب المساعد بعبارات مصرفية واضحة من الجزء المطلوب في الملفات فقط.
                    </div>
                  </div>
                  <div className="bg-emerald-50/70 border border-[#006547]/30 rounded-xl p-3">
                    <div className="font-extrabold text-[#09331F]">التزام بالقواعد وتعلّم من تعديلاتك</div>
                    <div className="text-slate-600 mt-1">
                      يتطور أداؤه تلقائياً من تعديلاتك، ويطبق قواعد{' '}
                      <strong>84 بند بازل</strong> و<strong>34 حالة ESG</strong> وتصنيف Key Risk.
                    </div>
                  </div>
                </div>
              </div>

              <div style={stagger(2)} className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-5 space-y-3 flex flex-col justify-between">
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2 text-[#09331F] font-extrabold text-sm">
                    <UserCheck className="w-4 h-4 text-[#006547]" />
                    <span>3. فحص التعديلات والاعتماديات (القرار لك)</span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    يرفض أي تعديل مخالف لقواعد البنك دون دليل، وإذا طُلب تعديل نتيجة مبنية على قيمة أخرى يوجّهك لتعديل الأصل أولاً، ولا يُضاف شيء للمسودة إلا بقرارك:
                  </p>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center text-xs font-extrabold">
                  <div className="bg-emerald-50 border border-emerald-300 text-emerald-900 rounded-xl py-2.5">
                    قبول
                  </div>
                  <div className="bg-amber-50 border border-amber-300 text-amber-900 rounded-xl py-2.5">
                    تعديل
                  </div>
                  <div className="bg-rose-50 border border-rose-300 text-rose-900 rounded-xl py-2.5">
                    رفض
                  </div>
                </div>
              </div>
            </div>
          </div>
        );

      case 'calculations':
        return (
          <div className="space-y-5">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div style={stagger(0)} className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-5 space-y-2.5">
                <div className="text-xs font-mono font-bold text-[#006547]">المرحلة 1 · الخطر الكامن</div>
                <h3 className="text-sm font-extrabold text-[#09331F]">الخسارة السنوية الكامنة (EAL)</h3>
                <div className="bg-[#F8F8F6] border border-[#DCDAD5] rounded-xl p-3 text-xs font-bold text-[#09331F]">
                  الخسارة الكامنة = متوسط الأثر المالي × معدل التكرار السنوي
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  يُصنّف النظام الناتج تلقائياً على مصفوفة <strong>5×5</strong> لتحديد درجة الخطر الكامن
                  (<span className="font-mono">L, M, H, VH, C</span>).
                </p>
              </div>

              <div style={stagger(1)} className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-5 space-y-2.5">
                <div className="text-xs font-mono font-bold text-[#006547]">المرحلة 2 · الضوابط الرقابية 3×3</div>
                <h3 className="text-sm font-extrabold text-[#09331F]">أعلى معامل خفض مؤهل (MAX RRF)</h3>
                <div className="bg-[#F8F8F6] border border-[#DCDAD5] rounded-xl p-3 text-xs text-slate-700 leading-relaxed">
                  تقاطع <strong>كفاءة التصميم × الالتزام بالتنفيذ</strong> يحدد نسبة الخفض، مع أخذ{' '}
                  <strong>أعلى ضابط منفذ فعلياً</strong> يغطي الخطر.
                </div>
                <p className="text-xs text-rose-800 font-bold leading-relaxed">
                  قاعدة صارمة: أي ضابط حالته &quot;مقترح&quot; (Proposed) أو خارج النطاق يُمنح 0% خفض حالياً.
                </p>
              </div>

              <div style={stagger(2)} className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-5 space-y-2.5">
                <div className="text-xs font-mono font-bold text-[#006547]">المرحلة 3 · الخطر المتبقي</div>
                <h3 className="text-sm font-extrabold text-[#09331F]">الخسارة والتصنيف المتبقي</h3>
                <div className="bg-emerald-50 border border-[#006547]/30 rounded-xl p-3 text-xs font-bold text-[#09331F]">
                  الخسارة المتبقية = الخسارة الكامنة × (1 − نسبة الخفض)
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  إذا بقي الخطر مرتفعاً عن حد التحمل البنكي، يطلب النظام تلقائياً إدراج{' '}
                  <strong>خطة معالجة (Action Plan)</strong>.
                </p>
              </div>
            </div>

            <div style={stagger(3)} className="nbe-stagger-item bg-[#09331F] text-white rounded-2xl p-5">
              <div className="text-xs font-bold text-[#F79C1E] mb-3">
                مثال رقمي مبسط من بيئة البنك (بدون أي تعقيد برمجي):
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                <div className="bg-white/10 border border-white/15 rounded-xl p-3">
                  <div className="text-emerald-200">1. المعطيات</div>
                  <div className="font-bold mt-1 font-mono tabular-nums">
                    أثر 200,000 جم × تكرار 3/سنة
                  </div>
                </div>
                <div className="bg-white/10 border border-white/15 rounded-xl p-3">
                  <div className="text-emerald-200">2. الخسارة الكامنة</div>
                  <div className="font-bold mt-1 font-mono tabular-nums text-[#F79C1E]">
                    600,000 جم/سنة
                  </div>
                </div>
                <div className="bg-white/10 border border-white/15 rounded-xl p-3">
                  <div className="text-emerald-200">3. ضابط منفذ فعّال</div>
                  <div className="font-bold mt-1 font-mono tabular-nums">
                    تصميم وتنفيذ فعّالان = 90% RRF
                  </div>
                </div>
                <div className="bg-[#006547] border border-[#F79C1E]/60 rounded-xl p-3">
                  <div className="text-emerald-100">4. الخسارة المتبقية</div>
                  <div className="font-extrabold mt-1 font-mono tabular-nums text-white">
                    60,000 جم/سنة فقط
                  </div>
                </div>
              </div>
            </div>
          </div>
        );

      case 'nfi_esg':
        return (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div style={stagger(0)} className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-extrabold text-[#09331F]">
                1. مصفوفة الأثر غير المالي (NFI · الشريحة 4)
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                يُقيّم كل خطر عبر <strong>4 أبعاد مستقلة</strong> بدرجات من <span className="font-mono">1</span> إلى{' '}
                <span className="font-mono">5</span>، مع خيار <strong>&quot;-&quot;</strong> إذا لم ينطبق البُعد:
              </p>
              <div className="grid grid-cols-2 gap-2 text-xs font-bold text-[#09331F]">
                <div className="bg-[#F8F8F6] border border-[#DCDAD5] rounded-lg p-2.5">توقف الخدمة والعملاء</div>
                <div className="bg-[#F8F8F6] border border-[#DCDAD5] rounded-lg p-2.5">السمعة والثقة العامة</div>
                <div className="bg-[#F8F8F6] border border-[#DCDAD5] rounded-lg p-2.5">الرقابي والبنك المركزي</div>
                <div className="bg-[#F8F8F6] border border-[#DCDAD5] rounded-lg p-2.5">القانوني والتشريعي</div>
              </div>
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs text-emerald-950 leading-relaxed">
                <strong>مبدأ الأكثر تحوطاً:</strong> الدرجة النهائية للأثر غير المالي هي أعلى درجة مسجلة بين الأبعاد الأربعة.
              </div>
            </div>

            <div style={stagger(1)} className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-extrabold text-[#09331F]">
                2. مخاطر الاستدامة (ESG · كتالوج المركزي)
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                ربط كل مخاطرة تشغيلية بأحد المحاور الثلاثة واختيار الحالة المرجعية من قائمة البنك المركزي المصري (34 بنداً):
              </p>
              <div className="space-y-2 text-xs">
                <div className="bg-[#F8F8F6] border border-[#DCDAD5] rounded-xl p-2.5">
                  <strong className="text-[#006547]">البيئي (E):</strong> مخاطر المناخ، كفاءة الطاقة، والتمويل الأخضر.
                </div>
                <div className="bg-[#F8F8F6] border border-[#DCDAD5] rounded-xl p-2.5">
                  <strong className="text-[#006547]">الاجتماعي (S):</strong> حقوق العملاء، الشمول المالي، وبيئة العمل.
                </div>
                <div className="bg-[#F8F8F6] border border-[#DCDAD5] rounded-xl p-2.5">
                  <strong className="text-[#006547]">الحوكمة (G):</strong> الشفافية، النزاهة، والامتثال المؤسسي.
                </div>
              </div>
            </div>

            <div style={stagger(2)} className="nbe-stagger-item bg-[#09331F] text-white rounded-2xl p-5 flex flex-col justify-between space-y-4">
              <div className="space-y-2.5">
                <div className="text-xs font-bold text-[#F79C1E]">
                  3. القاعدة الصارمة لتحديد المخاطرة الرئيسية (Key Risk)
                </div>
                <h3 className="text-base font-extrabold leading-snug">
                  تُحسب حصرياً من الأثر المتبقي بعد الضوابط (Residual Only)
                </h3>
                <p className="text-xs text-emerald-100/90 leading-relaxed">
                  استجابةً لملاحظات مراجعي البنك، لا يُنظر للخطر الكامن في تحديد المخاطرة الرئيسية؛ بل يكون الجواب{' '}
                  <strong>&quot;نعم&quot;</strong> فقط إذا تحقق أحد الشرطين:
                </p>
              </div>
              <div className="space-y-2 text-xs">
                <div className="bg-white/10 border border-white/15 rounded-xl p-3 font-bold">
                  1) الأثر المالي المتبقي = H أو VH أو C
                </div>
                <div className="bg-white/10 border border-white/15 rounded-xl p-3 font-bold">
                  2) أو أي بُعد غير مالي (NFI) = H أو VH أو C
                </div>
              </div>
            </div>
          </div>
        );

      case 'matrix':
        return (
          <div className="space-y-5">
            <div className="bg-white border border-[#DCDAD5] rounded-2xl p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#EFECE6]">
                <h3 className="text-sm font-extrabold text-[#09331F]">
                  خمس علامات توضح للمراجع مصدر كل رقم ونص داخل مصفوفة الـ 29 عموداً
                </h3>
                <span className="text-xs font-mono font-bold text-[#006547]">Columns C → AE</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
                {[
                  {
                    badge: 'مصدر أصلي',
                    tone: 'bg-slate-100 border-slate-300 text-slate-900',
                    desc: 'بيان منقول مباشرة من ملف Excel أو التقييم المعتمد السابق للوحدة.',
                  },
                  {
                    badge: 'مقترح ذكي',
                    tone: 'bg-amber-50 border-amber-300 text-amber-900',
                    desc: 'توصية مستخلصة من مستندات السياسة والتدقيق بعد موافقة المعد عليها.',
                  },
                  {
                    badge: 'تعديل مسودة',
                    tone: 'bg-sky-50 border-sky-300 text-sky-900',
                    desc: 'حقل عدّله مُعد التقييم يدوياً خلال العمل ويخضع لفحص المراجع.',
                  },
                  {
                    badge: 'محسوب آلياً',
                    tone: 'bg-emerald-50 border-emerald-300 text-emerald-950',
                    desc: 'نتيجة مالية أو تصنيفية محسوبة آلياً وفق قواعد البنك المعتمدة.',
                  },
                  {
                    badge: 'معتمد نهائياً',
                    tone: 'bg-[#09331F] border-[#09331F] text-white',
                    desc: 'نسخة مغلقة وموثقة باعتماد المراجع المستقل (Checker).',
                  },
                ].map((tag, idx) => (
                  <div key={tag.badge} style={stagger(idx)} className="nbe-stagger-item bg-[#F8F8F6] border border-[#DCDAD5] rounded-xl p-3 space-y-2">
                    <div className={`inline-block px-2.5 py-1 rounded-md border font-bold text-[11px] ${tag.tone}`}>
                      {tag.badge}
                    </div>
                    <p className="text-[11px] text-slate-600 leading-relaxed">{tag.desc}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="bg-[#F8F8F6] border border-[#DCDAD5] rounded-xl p-4">
                <div className="font-extrabold text-[#09331F]">ضمان سلامة الحسابات أثناء التعديل</div>
                <p className="text-slate-600 mt-1.5 leading-relaxed">
                  إذا عدّل الموظف أي قيمة مالية أو ضابطاً رقابياً في صف تم حسابه مسبقاً، يتغير وضع الصف تلقائياً
                  إلى <strong>&quot;بانتظار إعادة الاحتساب&quot;</strong> ولا يُسمح بالإرسال أو التصدير قبل التحديث.
                </p>
              </div>
              <div className="bg-[#F8F8F6] border border-[#DCDAD5] rounded-xl p-4">
                <div className="font-extrabold text-[#09331F]">مرونة كاملة بخيار &quot;أخرى&quot; في جميع القوائم</div>
                <p className="text-slate-600 mt-1.5 leading-relaxed">
                  كل قوائم الاختيار (تصنيف بازل، نوع الضابط، حالة الضابط، الأبعاد، والاستدامة) تتيح خيار{' '}
                  <strong>&quot;أخرى&quot;</strong> مع حقل كتابة مخصص لتغطية أي حالة مستجدة في العمل المصرفي.
                </p>
              </div>
            </div>
          </div>
        );

      case 'governance':
        return (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div style={stagger(0)} className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-[#09331F] font-extrabold text-sm">
                <UserCheck className="w-4 h-4 text-[#006547]" />
                <span>صندوق المراجعة والاعتماد (Checker)</span>
              </div>
              <ul className="space-y-2 text-xs text-slate-700 leading-relaxed">
                <li>• يرى المراجع كل المسودات المرسلة له مرتبة حسب الوحدة.</li>
                <li>• يقارن تلقائياً القيمة الأصلية بأي تعديل أو مقترح ذكي أُدخل على الصف.</li>
                <li>• عند الإعادة للمعد، <strong>يلزم النظام كتابة سبب واضح</strong> يظهر في السجل.</li>
              </ul>
            </div>

            <div style={stagger(1)} className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-[#09331F] font-extrabold text-sm">
                <Building2 className="w-4 h-4 text-[#006547]" />
                <span>الوحدات التنظيمية والمقارنة التاريخية</span>
              </div>
              <ul className="space-y-2 text-xs text-slate-700 leading-relaxed">
                <li>• استعراض كل إدارة مصرفية (مثل القروض المشتركة، الحسابات، نقاط البيع POS).</li>
                <li>• عرض تاريخ الدورات السابقة والمعتمدة مع آخر معد وآخر معدل وتاريخ الاعتماد.</li>
                <li>• <strong>مقارنة دورات التقييم</strong> لرصد المخاطر المستحدثة أو التي تغير تقييمها.</li>
              </ul>
            </div>

            <div style={stagger(2)} className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-[#09331F] font-extrabold text-sm">
                <History className="w-4 h-4 text-[#006547]" />
                <span>سجل التعديلات والتدقيق (Audit Trail)</span>
              </div>
              <ul className="space-y-2 text-xs text-slate-700 leading-relaxed">
                <li>• توثيق فوري لعمليات الإنشاء، التعديل، الحساب، الإرسال، الاعتماد، والرفض.</li>
                <li>• يعرض القيمة <strong>قبل التعديل وبعده</strong> لكل حقل تغيّر.</li>
                <li>• متاح للبحث والتصفية حسب الموظف أو نوع الإجراء لإدارة التفتيش (Auditor).</li>
              </ul>
            </div>
          </div>
        );

      case 'outputs':
        return (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div style={stagger(0)} className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-[#09331F] font-extrabold text-sm">
                <FileSpreadsheet className="w-5 h-5 text-[#006547]" />
                <span>المعاينة 1:1 للتقرير الرسمي وقيمه الإنجليزية</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                تظهر المعاينة الحية بنفس ألوان وتنسيق التقرير الأخضر الرسمي الصادر تماماً مع الحفاظ على{' '}
                <strong>القيم الإنجليزية الموحدة</strong> في أعمدتها، بجانب تصدير مصنف Excel الكامل (<span className="font-mono font-bold">C–AE</span>).
              </p>
            </div>

            <div style={stagger(1)} className="nbe-stagger-item bg-white border border-[#DCDAD5] rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-[#09331F] font-extrabold text-sm">
                <FileText className="w-5 h-5 text-[#006547]" />
                <span>المظهر الفاتح/الداكن واللغة العربية/الإنجليزية</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                خيار مدمج في الشريط العلوي يحول المنصة لحظياً بين <strong>الوضع الفاتح والوضع الداكن</strong>، وكذلك بين{' '}
                <strong>العربية والإنجليزية</strong> مع حفظ تفضيلات كل موظف.
              </p>
            </div>

            <div style={stagger(2)} className="nbe-stagger-item bg-emerald-50/60 border border-[#006547]/30 rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-[#09331F] font-extrabold text-sm">
                <Sparkles className="w-5 h-5 text-[#F79C1E]" />
                <span>واجهة هادئة + شرح فوري بالهوفر (؟)</span>
              </div>
              <p className="text-xs text-slate-700 leading-relaxed">
                تم تقليل الازدحام البصري داخل كل الشاشات وإضافة أيقونة <strong>(؟)</strong> وتلميحات تشرح أي زر
                أو مصطلح (مثل EAL / RRF / NFI / Key Risk) بلغة مصرفية بسيطة فور الوقوف عليه.
              </p>
            </div>
          </div>
        );

      case 'walkthrough':
        return (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div style={stagger(0)} className="nbe-stagger-item lg:col-span-7 bg-white border border-[#DCDAD5] rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-[#09331F] font-extrabold text-sm pb-2 border-b border-[#EFECE6]">
                <Clock className="w-4 h-4 text-[#006547]" />
                <span>جدول العرض المباشر في 10 دقائق (أثناء الجلسة)</span>
              </div>
              <div className="space-y-2.5 text-xs">
                {[
                  {
                    time: 'الدقائق 1–2',
                    account: 'طارق رضوان (EMP-9009 · مدير المخاطر)',
                    action: 'استعراض لوحة الرسوم الملونة والخريطة 5×5 وتجربة تبديل الفاتح/الداكن والعربي/الإنجليزي.',
                  },
                  {
                    time: 'الدقائق 3–5',
                    account: 'أحمد محمود (EMP-1001 · مُعد التقييم)',
                    action: 'رفع صورة جدول أو ملف سياسة للمساعد، طلب توضيح مبسط، وتجربة حماية القواعد عند التعديل.',
                  },
                  {
                    time: 'الدقائق 6–8',
                    account: 'مصفوفة الـ 29 عموداً',
                    action: 'تعديل NFI أو ضابط رقابي، الاحتساب الآلي، وفحص المعاينة 1:1 للتقرير الأخضر وقيمه الإنجليزية.',
                  },
                  {
                    time: 'الدقائق 9–10',
                    account: 'سارة إبراهيم (EMP-2002) ثم هدى سامي (EMP-8008)',
                    action: 'اعتماد المسودة كمراجع مستقل، ثم فحص سجل التدقيق الشامل (قبل / بعد) كمدقق داخلي.',
                  },
                ].map((step) => (
                  <div
                    key={step.time}
                    className="bg-[#F8F8F6] border border-[#DCDAD5] rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="space-y-0.5">
                      <div className="font-extrabold text-[#09331F]">
                        {step.time} · <span className="text-[#006547]">{step.account}</span>
                      </div>
                      <div className="text-slate-600 leading-relaxed">{step.action}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div style={stagger(1)} className="nbe-stagger-item lg:col-span-5 bg-[#09331F] text-white rounded-2xl p-5 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="text-xs font-bold text-[#F79C1E]">
                  إجابات مختصرة لأكثر أسئلة المراجعين شيوعاً
                </div>
                <div className="space-y-2.5 text-xs">
                  <div className="bg-white/10 border border-white/15 rounded-xl p-3">
                    <div className="font-bold text-white">هل يعتمد المساعد الأرقام أو يخالف القواعد؟</div>
                    <div className="text-emerald-100/85 mt-1">
                      لا؛ يقترح فقط بالدليل، ويرفض أي تعديل مخالف لقواعد البنك دون إثبات، والاعتماد للمراجع البشري.
                    </div>
                  </div>
                  <div className="bg-white/10 border border-white/15 rounded-xl p-3">
                    <div className="font-bold text-white">هل تطابق المعاينة التقرير الرسمي تماماً؟</div>
                    <div className="text-emerald-100/85 mt-1">
                      نعم؛ تظهر 1:1 بنفس ألوان التقرير الأخضر وتُظهر الأعمدة ذات القيم الإنجليزية بالإنجليزية.
                    </div>
                  </div>
                  <div className="bg-white/10 border border-white/15 rounded-xl p-3">
                    <div className="font-bold text-white">هل تظل النسخ المعتمدة السابقة محمية؟</div>
                    <div className="text-emerald-100/85 mt-1">
                      نعم؛ كل نسخة معتمدة مقفلة تماماً، وأي تحديث يتم في مسودة دورة جديدة مستقلة.
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-white/15 text-[11px] text-emerald-100/90 flex items-center justify-between">
                <span>كلمة مرور جميع حسابات العرض التجريبية:</span>
                <span className="font-mono font-bold text-[#F79C1E]" dir="ltr">
                  NBE@2026!
                </span>
              </div>
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div
      className={`${
        isFocusMode
          ? 'fixed inset-0 z-50 bg-[#F4F5F3] dark:bg-slate-950 p-4 sm:p-6 overflow-y-auto'
          : 'space-y-4'
      } font-['Cairo']`}
      dir="rtl"
      data-testid="demo-presentation-page"
    >
      {/* Deck Switcher Bar + Bilingual Deck Language Selector */}
      <div
        className="bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-700 rounded-2xl p-2 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-2 shadow-xs"
        role="tablist"
        aria-label={isSlideAr ? 'اختيار العرض التقديمي' : 'Select Presentation Deck'}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 flex-1">
          <button
            type="button"
            role="tab"
            aria-selected={activeDeck === 'executive'}
            onClick={() => handleSelectDeck('executive')}
            data-testid="deck-tab-executive"
            dir={isSlideAr ? 'rtl' : 'ltr'}
            className={`px-4 py-2.5 rounded-xl border text-start transition-all cursor-pointer flex items-center justify-between gap-3 ${
              activeDeck === 'executive'
                ? 'bg-[#09331F] text-white border-[#09331F] shadow-xs'
                : 'bg-[#F8F8F6] dark:bg-slate-800 hover:bg-[#EFECE6] dark:hover:bg-slate-700 text-[#09331F] dark:text-slate-100 border-[#DCDAD5] dark:border-slate-700'
            }`}
          >
            <div>
              <div className="text-xs sm:text-sm font-extrabold">
                {isSlideAr
                  ? 'العرض التنفيذي المحدث (عربي / إنجليزي · 13 شريحة)'
                  : 'Updated Executive Deck (AR / EN · 13 Slides)'}
              </div>
              <div
                className={`text-[11px] mt-0.5 ${
                  activeDeck === 'executive' ? 'text-emerald-100/90' : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {isSlideAr
                  ? 'لوحة 6 مخططات، الصور، إدخال البيانات والقاعدة، والمعاينة 1:1'
                  : '6-Chart Dashboard, Images, Data Entry & DB Control, and 1:1 Preview'}
              </div>
            </div>
            <span
              className={`font-mono font-extrabold text-xs px-2 py-0.5 rounded-md tabular-nums shrink-0 ${
                activeDeck === 'executive'
                  ? 'bg-white/15 text-[#F79C1E]'
                  : 'bg-white dark:bg-slate-900 text-[#006547] dark:text-emerald-300 border border-[#DCDAD5] dark:border-slate-700'
              }`}
            >
              13
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeDeck === 'methodology'}
            onClick={() => handleSelectDeck('methodology')}
            data-testid="deck-tab-methodology"
            dir="ltr"
            className={`px-4 py-2.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${
              activeDeck === 'methodology'
                ? 'bg-[#09331F] text-white border-[#09331F] shadow-xs'
                : 'bg-[#F8F8F6] dark:bg-slate-800 hover:bg-[#EFECE6] dark:hover:bg-slate-700 text-[#09331F] dark:text-slate-100 border-[#DCDAD5] dark:border-slate-700'
            }`}
          >
            <div>
              <div className="text-xs sm:text-sm font-extrabold">
                {isSlideAr
                  ? 'عرض المنهجية والنماذج والتطور (عربي / إنجليزي · 13 شريحة)'
                  : 'Methodology, Models & Evolution (EN / AR · 13 Slides)'}
              </div>
              <div
                className={`text-[11px] mt-0.5 ${
                  activeDeck === 'methodology' ? 'text-emerald-100/90' : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Quantitative Bank Rules + Dual-Stage Knowledge Evolution &amp; Academic References
              </div>
            </div>
            <span
              className={`font-mono font-extrabold text-xs px-2 py-0.5 rounded-md tabular-nums shrink-0 ${
                activeDeck === 'methodology'
                  ? 'bg-white/15 text-[#F79C1E]'
                  : 'bg-white dark:bg-slate-900 text-[#006547] dark:text-emerald-300 border border-[#DCDAD5] dark:border-slate-700'
              }`}
            >
              13
            </span>
          </button>
        </div>

        {/* Deck Language Switcher (AR / EN for BOTH decks) */}
        <div
          className="flex items-center justify-center gap-1 bg-[#F8F8F6] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-700 rounded-xl p-1 shrink-0"
          role="group"
          aria-label={isSlideAr ? 'لغة العرض التقديمي' : 'Presentation Deck Language'}
        >
          <button
            type="button"
            onClick={() => handleSelectDeckLang('ar')}
            data-testid="deck-lang-ar"
            aria-pressed={deckLang === 'ar'}
            className={`min-h-9 px-3 py-1.5 rounded-lg text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
              deckLang === 'ar'
                ? 'bg-[#006547] text-white shadow-xs'
                : 'text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-700'
            }`}
          >
            العربية (AR)
          </button>
          <button
            type="button"
            onClick={() => handleSelectDeckLang('en')}
            data-testid="deck-lang-en"
            aria-pressed={deckLang === 'en'}
            className={`min-h-9 px-3 py-1.5 rounded-lg text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
              deckLang === 'en'
                ? 'bg-[#006547] text-white shadow-xs'
                : 'text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-700'
            }`}
          >
            English (EN)
          </button>
        </div>
      </div>

      {/* Top Executive Presenter Bar */}
      <div
        dir={isSlideAr ? 'rtl' : 'ltr'}
        className={`bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-700 rounded-2xl p-3.5 sm:px-5 sm:py-4 shadow-xs flex flex-col gap-3 ${
          isSlideAr ? 'text-right' : 'text-left'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#09331F] text-[#F79C1E] flex items-center justify-center font-mono font-extrabold text-sm shrink-0 tabular-nums">
            {slide.indexLabel}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-bold text-[#006547] dark:text-emerald-400 flex flex-wrap items-center gap-2">
              <span>
                {activeDeck === 'executive'
                  ? isSlideAr
                    ? 'العرض التعريفي المحدث للمنصة (غير تقني)'
                    : 'Updated Executive Platform Walkthrough (Non-Technical)'
                  : isSlideAr
                    ? 'عرض المنهجية الكمية والنماذج وتطورها (تعمق تقني)'
                    : 'Methodology, Quantitative Rules & Evolution (Deep Dive)'}
              </span>
              <span className="text-slate-300 dark:text-slate-600">·</span>
              <span>{slide.section}</span>
            </div>
            <h1 className="text-sm sm:text-base font-extrabold text-[#09331F] dark:text-emerald-200 leading-snug">
              {isSlideAr
                ? `شريحة ${slide.number} من ${totalSlides}: ${slide.title}`
                : `Slide ${slide.number} of ${totalSlides}: ${slide.title}`}
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[#EFECE6] dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <HoverTooltip
              description={
                isSlideAr
                  ? 'فتح فهرس كل الشرائح للقفز السريع لأي موضوع'
                  : 'Toggle full 13-slide overview index to jump to any section'
              }
              side="bottom"
            >
              <button
                type="button"
                onClick={() => setShowOverview((prev) => !prev)}
                aria-expanded={showOverview}
                data-testid="demo-overview-toggle"
                className={`min-h-9 px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                  showOverview
                    ? 'bg-[#09331F] text-white border-[#09331F]'
                    : 'bg-[#F8F8F6] dark:bg-slate-800 hover:bg-[#EFECE6] dark:hover:bg-slate-700 text-[#09331F] dark:text-slate-100 border-[#DCDAD5] dark:border-slate-600'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>{isSlideAr ? 'فهرس الشرائح' : 'Slide Overview'}</span>
              </button>
            </HoverTooltip>

            <HoverTooltip
              description={
                isSlideAr
                  ? 'إظهار أو إخفاء نقاط الحديث وإجابات أسئلة المراجعين'
                  : 'Show or hide presenter notes and committee Q&A talking points'
              }
              side="bottom"
            >
              <button
                type="button"
                onClick={() => setShowNotes((prev) => !prev)}
                aria-expanded={showNotes}
                data-testid="demo-notes-toggle"
                className={`min-h-9 px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                  showNotes
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 text-[#09331F] dark:text-emerald-200 border-[#006547]/40 dark:border-emerald-700'
                    : 'bg-[#F8F8F6] dark:bg-slate-800 hover:bg-[#EFECE6] dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border-[#DCDAD5] dark:border-slate-600'
                }`}
              >
                <MessageSquareText className="w-3.5 h-3.5 text-[#006547] dark:text-emerald-400" />
                <span>{isSlideAr ? 'ملاحظات المُقدّم' : 'Presenter Notes'}</span>
              </button>
            </HoverTooltip>

            <HoverTooltip
              description={
                isSlideAr
                  ? 'تكبير مساحة العرض التقديمي وإخفاء القوائم الجانبية'
                  : 'Expand slide view to full-screen focus mode'
              }
              side="bottom"
            >
              <button
                type="button"
                onClick={() => setIsFocusMode((prev) => !prev)}
                aria-label={
                  isSlideAr
                    ? isFocusMode
                      ? 'إنهاء وضع التركيز'
                      : 'وضع التركيز الكامل'
                    : isFocusMode
                      ? 'Exit focus mode'
                      : 'Enter focus mode'
                }
                className="min-h-9 px-3 py-1.5 rounded-xl bg-[#F8F8F6] dark:bg-slate-800 hover:bg-[#EFECE6] dark:hover:bg-slate-700 text-[#09331F] dark:text-slate-100 border border-[#DCDAD5] dark:border-slate-600 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                {isFocusMode ? (
                  <>
                    <Minimize2 className="w-3.5 h-3.5 text-[#006547]" />
                    <span>{isSlideAr ? 'خروج' : 'Exit'}</span>
                  </>
                ) : (
                  <>
                    <Maximize2 className="w-3.5 h-3.5 text-[#006547]" />
                    <span>{isSlideAr ? 'تركيز' : 'Focus'}</span>
                  </>
                )}
              </button>
            </HoverTooltip>

            <HoverTooltip
              description={
                isSlideAr
                  ? 'إعادة تشغيل حركة دخول البطاقات والشريحة الحالية'
                  : 'Replay entrance animation on the current slide'
              }
              side="bottom"
            >
              <button
                type="button"
                onClick={replayAnimation}
                data-testid="demo-replay-anim"
                className="min-h-9 px-3 py-1.5 rounded-xl bg-[#F8F8F6] dark:bg-slate-800 hover:bg-[#EFECE6] dark:hover:bg-slate-700 text-[#09331F] dark:text-slate-100 border border-[#DCDAD5] dark:border-slate-600 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5 text-[#006547] dark:text-emerald-400" />
                <span>{isSlideAr ? 'إعادة الحركة' : 'Replay'}</span>
              </button>
            </HoverTooltip>

            <HoverTooltip
              description={
                isSlideAr
                  ? 'تشغيل العرض التلقائي للشرائح بالترتيب مع الحركة'
                  : 'Toggle automatic slide show playback'
              }
              side="bottom"
            >
              <button
                type="button"
                onClick={() => setIsAutoPlaying((prev) => !prev)}
                aria-pressed={isAutoPlaying}
                data-testid="demo-autoplay-toggle"
                className={`min-h-9 px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                  isAutoPlaying
                    ? 'bg-[#FEF5E7] dark:bg-amber-950/60 text-[#9A5B00] dark:text-amber-300 border-[#F79C1E]'
                    : 'bg-[#F8F8F6] dark:bg-slate-800 hover:bg-[#EFECE6] dark:hover:bg-slate-700 text-[#09331F] dark:text-slate-100 border-[#DCDAD5] dark:border-slate-600'
                }`}
              >
                {isAutoPlaying ? (
                  <Pause className="w-3.5 h-3.5 text-[#9A5B00] dark:text-amber-300" />
                ) : (
                  <Play className="w-3.5 h-3.5 text-[#006547] dark:text-emerald-400" />
                )}
                <span>
                  {isSlideAr
                    ? isAutoPlaying
                      ? 'إيقاف التشغيل'
                      : 'تشغيل تلقائي'
                    : isAutoPlaying
                      ? 'Pause'
                      : 'Auto-Play'}
                </span>
              </button>
            </HoverTooltip>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <HoverTooltip
              description={
                isSlideAr
                  ? 'تنزيل عرض PowerPoint (.pptx) كامل بحركات الانتقال وظهور البطاقات'
                  : 'Download animated PowerPoint (.pptx) deck with slide transitions and entrance animations'
              }
              side="bottom"
            >
              <button
                type="button"
                onClick={handleDownloadDeckPptx}
                disabled={downloadingPptx}
                data-testid="demo-download-pptx"
                className="min-h-9 px-3.5 py-1.5 rounded-xl bg-[#09331F] hover:bg-[#006547] disabled:opacity-60 text-white border border-[#F79C1E]/70 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                <Presentation className="w-3.5 h-3.5 text-[#F79C1E]" />
                <span>
                  {downloadingPptx
                    ? isSlideAr
                      ? 'جاري تجهيز PowerPoint...'
                      : 'Preparing PPTX...'
                    : isSlideAr
                      ? 'تنزيل PowerPoint متحرك'
                      : 'Download Animated PPTX'}
                </span>
              </button>
            </HoverTooltip>

            <HoverTooltip
              description={
                isSlideAr
                  ? 'تنزيل نسخة PDF جاهزة للطباعة أو الإرسال للمراجعين (13 شريحة)'
                  : 'Download 13-slide 16:9 PDF deck (Methodology, Models & References)'
              }
              side="bottom"
            >
              <button
                type="button"
                onClick={handleDownloadDeckPdf}
                disabled={downloadingPdf}
                data-testid="demo-download-pdf"
                className="min-h-9 px-3.5 py-1.5 rounded-xl bg-[#006547] hover:bg-[#09331F] disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                <FileDown className="w-3.5 h-3.5 text-[#F79C1E]" />
                <span>
                  {downloadingPdf
                    ? isSlideAr
                      ? 'جاري تجهيز الـ PDF...'
                      : 'Preparing PDF...'
                    : isSlideAr
                      ? 'تنزيل PDF للعرض'
                      : 'Download Deck PDF'}
                </span>
              </button>
            </HoverTooltip>

            <HoverTooltip
              description={
                isSlideAr
                  ? 'مشاهدة وتنزيل فيديو الديمو بالأنميشن لاستخدام المنصة عبر حسابات المُعد والمُعد لنقاط البيع والمُراجع ومدير المخاطر'
                  : 'Watch and download the animated platform walkthrough video across Maker, POS Maker, Checkers & Risk Admin'
              }
              side="bottom"
            >
              <button
                type="button"
                onClick={() => setShowVideoModal(true)}
                data-testid="demo-video-modal-open"
                className="min-h-9 px-3.5 py-1.5 rounded-xl bg-[#FEF5E7] hover:bg-[#FDE8C8] dark:bg-amber-950/60 dark:hover:bg-amber-900/60 text-[#09331F] dark:text-amber-200 border border-[#F79C1E] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                <Video className="w-3.5 h-3.5 text-[#006547] dark:text-[#F79C1E]" />
                <span>{isSlideAr ? 'فيديو الديمو التفاعلي' : 'Animated Demo Video'}</span>
              </button>
            </HoverTooltip>
          </div>
        </div>
      </div>

      {downloadNotice && (
        <div
          dir={isSlideAr ? 'rtl' : 'ltr'}
          data-testid="demo-download-notice"
          className={`rounded-xl border px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-3 ${
            downloadNotice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-[#09331F]'
              : 'bg-amber-50 border-amber-300 text-amber-950'
          }`}
        >
          <span className="font-bold">{downloadNotice.message}</span>
          <div className="flex items-center gap-3">
            <a
              href={downloadNotice.fallbackUrl}
              className="font-extrabold text-[#006547] underline hover:text-[#09331F]"
            >
              {isSlideAr
                ? downloadNotice.fallbackLabelAr || 'فتح ملف PDF مباشرة'
                : downloadNotice.fallbackLabelEn || 'Open PDF Directly'}
            </a>
            <button
              type="button"
              onClick={() => setDownloadNotice(null)}
              className="text-slate-500 hover:text-slate-800 font-bold cursor-pointer"
            >
              {isSlideAr ? 'إغلاق' : 'Dismiss'}
            </button>
          </div>
        </div>
      )}

      {/* Slide Overview Grid Drawer */}
      {showOverview && (
        <div
          dir={isSlideAr ? 'rtl' : 'ltr'}
          className={`bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-700 rounded-2xl p-4 shadow-sm ${
            isSlideAr ? 'text-right' : 'text-left'
          }`}
          data-testid="demo-overview-grid"
        >
          <div className="flex items-center justify-between mb-3 pb-2 border-b border-[#EFECE6] dark:border-slate-700">
            <div className="flex items-center gap-2 text-xs font-extrabold text-[#09331F] dark:text-emerald-200">
              <Layers className="w-4 h-4 text-[#006547] dark:text-emerald-400" />
              <span>
                {isSlideAr
                  ? `فهرس العرض الكامل (${totalSlides} شريحة) — اضغط للانتقال الفوري`
                  : `Full Slide Index (${totalSlides} Slides) — Click any card to jump`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowOverview(false)}
              className="text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-[#09331F] dark:hover:text-white cursor-pointer"
            >
              {isSlideAr ? 'إغلاق' : 'Close'}
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {activeSlides.map((s, idx) => {
              const isSelected = idx === currentIndex;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    jumpToSlide(idx);
                    setShowOverview(false);
                  }}
                  className={`${
                    isSlideAr ? 'text-right' : 'text-left'
                  } p-3 rounded-xl border transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-[#09331F] text-white border-[#09331F]'
                      : 'bg-[#F8F8F6] dark:bg-slate-800 hover:bg-[#EFECE6] dark:hover:bg-slate-700 text-[#09331F] dark:text-slate-100 border-[#DCDAD5] dark:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px] font-bold">
                    <span className="font-mono tabular-nums text-[#F79C1E]">{s.indexLabel}</span>
                    <span className={isSelected ? 'text-emerald-200' : 'text-[#006547] dark:text-emerald-400'}>
                      {s.section}
                    </span>
                  </div>
                  <div className="text-xs font-extrabold mt-1 line-clamp-2 leading-snug">
                    {s.title}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Slide Stage */}
      <section
        dir={isSlideAr ? 'rtl' : 'ltr'}
        aria-label={
          isSlideAr
            ? `الشريحة ${slide.number}: ${slide.title}`
            : `Slide ${slide.number}: ${slide.title}`
        }
        className={`bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-700 rounded-2xl p-5 sm:p-7 shadow-xs space-y-5 overflow-hidden ${
          isSlideAr ? 'text-right' : 'text-left'
        }`}
      >
        <div
          key={`${activeDeck}-${deckLang}-${slide.id}-${animSeed}`}
          className={`space-y-5 ${
            transitionDir === 'next' ? 'nbe-slide-enter-next' : 'nbe-slide-enter-prev'
          }`}
          data-testid="demo-slide-animated-stage"
        >
          {(activeDeck === 'executive'
            ? (slide as DemoSlide).layout !== 'cover'
            : (slide as MethodologySlide).layout !== 'deep_cover') && (
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 pb-4 border-b border-[#EFECE6] dark:border-slate-700">
              <div className="space-y-1 max-w-4xl">
                <div className="text-xs font-bold text-[#006547] dark:text-emerald-400 flex items-center gap-2">
                  <span className="font-mono tabular-nums text-[#9A5B00] dark:text-[#F79C1E]">
                    {slide.indexLabel} / {String(totalSlides).padStart(2, '0')}
                  </span>
                  <span className="text-slate-300 dark:text-slate-600">·</span>
                  <span>{slide.section}</span>
                </div>
                <h2 className="text-lg sm:text-2xl font-extrabold text-[#09331F] dark:text-emerald-200 leading-snug">
                  {slide.title}
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{slide.subtitle}</p>
              </div>

              {slide.jumpTarget && onNavigate && (
                <HoverTooltip
                  description={
                    isSlideAr
                      ? 'الانتقال فوراً إلى هذه الشاشة داخل المنصة الحية لتجربتها أمام الحضور'
                      : 'Jump straight to this live screen in the running platform'
                  }
                  side="bottom"
                >
                  <button
                    type="button"
                    onClick={() => onNavigate({ page: slide.jumpTarget!.page })}
                    data-testid="demo-live-jump-btn"
                    className="min-h-10 px-4 py-2 rounded-xl bg-[#FEF5E7] dark:bg-amber-950/50 hover:bg-[#FDE8C8] dark:hover:bg-amber-900/50 text-[#09331F] dark:text-amber-200 border border-[#F79C1E]/50 text-xs font-extrabold flex items-center gap-2 shrink-0 cursor-pointer transition-colors"
                  >
                    <span>{slide.jumpTarget.label}</span>
                    <ArrowUpLeft className="w-4 h-4 text-[#006547] dark:text-emerald-400" />
                  </button>
                </HoverTooltip>
              )}
            </div>
          )}

          <div className="dark:text-slate-900">
            {activeDeck === 'executive' ? (
              isSlideAr ? (
                renderSlideBody(slide as DemoSlide)
              ) : (
                <ExecutiveSlidesEnBody slide={slide as DemoSlide} />
              )
            ) : (
              <MethodologySlideBody slide={slide as MethodologySlide} lang={deckLang} />
            )}
          </div>
        </div>

        {/* Bottom Slide Controls & Progress */}
        <div className="pt-4 border-t border-[#EFECE6] dark:border-slate-700 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2 w-full sm:w-auto justify-between sm:justify-start">
            <button
              type="button"
              onClick={() => {
                setIsAutoPlaying(false);
                goPrev();
              }}
              disabled={currentIndex === 0}
              data-testid="demo-prev-slide"
              className="min-h-10 px-4 py-2 rounded-xl border border-[#DCDAD5] dark:border-slate-600 bg-[#F8F8F6] dark:bg-slate-800 hover:bg-[#EFECE6] dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-[#09331F] dark:text-slate-100 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              {!isSlideAr ? (
                <ChevronLeft className="w-4 h-4 text-[#006547] dark:text-emerald-400" />
              ) : (
                <ChevronRight className="w-4 h-4 text-[#006547] dark:text-emerald-400" />
              )}
              <span>{isSlideAr ? 'الشريحة السابقة' : 'Previous Slide'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setIsAutoPlaying(false);
                goNext();
              }}
              disabled={currentIndex === totalSlides - 1}
              data-testid="demo-next-slide"
              className="min-h-10 px-4 py-2 rounded-xl bg-[#006547] hover:bg-[#09331F] disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <span>{isSlideAr ? 'الشريحة التالية' : 'Next Slide'}</span>
              {!isSlideAr ? (
                <ChevronRight className="w-4 h-4 text-[#F79C1E]" />
              ) : (
                <ChevronLeft className="w-4 h-4 text-[#F79C1E]" />
              )}
            </button>
          </div>

          {/* Minimal step bar */}
          <div className="flex items-center gap-1.5 flex-wrap justify-center">
            {activeSlides.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setIsAutoPlaying(false);
                  jumpToSlide(idx);
                }}
                aria-label={
                  isSlideAr
                    ? `الانتقال إلى الشريحة ${s.number}: ${s.title}`
                    : `Jump to Slide ${s.number}: ${s.title}`
                }
                className={`h-2 rounded-full transition-all cursor-pointer ${
                  idx === currentIndex
                    ? 'w-7 bg-[#006547] dark:bg-emerald-400'
                    : idx < currentIndex
                      ? 'w-3 bg-[#F79C1E]/75 hover:bg-[#F79C1E]'
                      : 'w-3 bg-[#DCDAD5] dark:bg-slate-600 hover:bg-slate-400'
                }`}
              />
            ))}
          </div>

          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-3 shrink-0">
            <span className="font-mono tabular-nums font-bold text-[#09331F] dark:text-emerald-200">
              {slide.number} / {totalSlides}
            </span>
            <a
              href={
                activeDeck === 'executive'
                  ? '/demo-presentation.html'
                  : '/methodology-models-presentation.html'
              }
              className="text-[#006547] dark:text-emerald-400 hover:underline font-bold"
            >
              {isSlideAr
                ? 'عرض جميع الشرائح للطباعة ↗'
                : 'Open All 13 Slides (Print View) ↗'}
            </a>
          </div>
        </div>
      </section>

      {/* Presenter Talking Points & Anticipated Bank Reviewer Question */}
      {showNotes && (
        <aside
          dir={isSlideAr ? 'rtl' : 'ltr'}
          className={`bg-[#FAF9F6] dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-700 rounded-2xl p-4 sm:p-5 space-y-3 ${
            isSlideAr ? 'text-right' : 'text-left'
          }`}
          data-testid="demo-presenter-notes"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold text-[#09331F] dark:text-emerald-200">
              <MessageSquareText className="w-4 h-4 text-[#006547] dark:text-emerald-400" />
              <span>
                {activeDeck === 'executive'
                  ? isSlideAr
                    ? 'دليل الشرح للمُقدّم (بلغة مصرفية غير تقنية)'
                    : 'Executive Presenter Guide (Plain Banking Language)'
                  : isSlideAr
                    ? 'ملاحظات المنهجية والنماذج للمُقدّم'
                    : 'Methodology & Technical Presenter Notes'}
              </span>
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {isSlideAr
                ? 'اختصارات لوحة المفاتيح: الأسهم للتنقل · G للفهرس · N للملاحظات'
                : 'Shortcuts: Arrow Keys to Navigate · G Overview · N Notes'}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">{slide.presenterNotes}</p>
          {slide.keyQuestion && slide.keyAnswer && (
            <div className="bg-white dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-700 rounded-xl p-3.5 text-xs space-y-1">
              <div className="font-extrabold text-[#006547] dark:text-emerald-400">
                {isSlideAr
                  ? `سؤال متوقع من المراجع: ${slide.keyQuestion}`
                  : `Anticipated Reviewer Question: ${slide.keyQuestion}`}
              </div>
              <div className="text-slate-700 dark:text-slate-200 leading-relaxed">
                <strong>{isSlideAr ? 'الإجابة:' : 'Answer:'}</strong>{' '}
                {slide.keyAnswer}
              </div>
            </div>
          )}
        </aside>
      )}

      {showVideoModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="demo-video-modal-title"
          data-testid="demo-video-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowVideoModal(false);
          }}
        >
          <div
            dir={isSlideAr ? 'rtl' : 'ltr'}
            className="w-full max-w-4xl bg-white dark:bg-slate-900 border border-[#DCDAD5] dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden"
          >
            <div className="bg-[#09331F] text-white px-5 py-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Video className="w-4 h-4 text-[#F79C1E] shrink-0" />
                <div className="min-w-0">
                  <h2 id="demo-video-modal-title" className="text-sm font-extrabold truncate">
                    {isSlideAr
                      ? 'فيديو الديمو التفاعلي بالأنميشن — منصة RCSA البنك الأهلي المصري'
                      : 'Animated Platform Walkthrough Video — NBE RCSA'}
                  </h2>
                  <p className="text-[11px] text-emerald-100/90 truncate">
                    {isSlideAr
                      ? 'دليل استرشادي شامل عبر حساب واحد لكل دور: المُعد · المُراجع · مدير المخاطر المركزية (دون الأوديتور)'
                      : 'Complete guided walkthrough across one account per role: Maker · Checker · Central Risk Admin (excluding Auditor)'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowVideoModal(false)}
                data-testid="demo-video-modal-close"
                aria-label={isSlideAr ? 'إغلاق الفيديو' : 'Close Video'}
                className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer transition-colors shrink-0"
              >
                <X className="w-4 h-4 text-white" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-3 bg-[#F8F8F6] dark:bg-slate-950">
              <video
                controls
                autoPlay
                playsInline
                preload="metadata"
                src="/assets/demo/nbe_rcsa_platform_demo.mp4"
                data-testid="demo-video-player"
                className="w-full rounded-xl bg-black aspect-video border border-[#DCDAD5] dark:border-slate-700 shadow-sm"
              />

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  {isSlideAr
                    ? 'يستعرض الفيديو لوحة المعلومات، نظام ORCA AI، التقييم الموجّه، مصفوفة 29 عموداً، الاعتماد، وإدارة القاعدة والوحدات.'
                    : 'Covers Executive Dashboard, ORCA AI, Guided 6-Step Wizard, 29-Column Matrix, Approvals, and Admin Controls.'}
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href="/assets/demo/nbe_rcsa_platform_demo.mp4"
                    download="NBE_RCSA_Animated_Demo.mp4"
                    data-testid="demo-video-download-link"
                    className="min-h-9 px-4 py-1.5 rounded-xl bg-[#006547] hover:bg-[#09331F] text-white text-xs font-bold flex items-center gap-1.5 transition-colors"
                  >
                    <FileDown className="w-3.5 h-3.5 text-[#F79C1E]" />
                    <span>{isSlideAr ? 'تنزيل الفيديو (MP4)' : 'Download Video (MP4)'}</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setShowVideoModal(false)}
                    className="min-h-9 px-3.5 py-1.5 rounded-xl border border-[#DCDAD5] dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-[#EFECE6] text-xs font-bold text-[#09331F] dark:text-slate-100 cursor-pointer transition-colors"
                  >
                    {isSlideAr ? 'إغلاق' : 'Close'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
