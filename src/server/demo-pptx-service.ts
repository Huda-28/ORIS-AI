import fs from 'fs';
import path from 'path';
import PptxGenJS from 'pptxgenjs';
import JSZip from 'jszip';
import {
  DEMO_SLIDES,
  ROLE_MATRIX_SUMMARY,
  METHODOLOGY_SLIDES,
  FINANCIAL_BANDS_TABLE,
  RRF_MATRIX_ROWS,
  MODEL_EVOLUTION_MILESTONES,
  METHODOLOGY_REFERENCES,
} from '../data/demoSlides.js';
import {
  DEMO_SLIDES_EN,
  ROLE_MATRIX_SUMMARY_EN,
  FINANCIAL_BANDS_TABLE_AR,
  RRF_MATRIX_ROWS_AR,
  MODEL_EVOLUTION_MILESTONES_AR,
  METHODOLOGY_REFERENCES_AR,
  METHODOLOGY_SLIDES_AR,
} from '../data/demoSlidesLocalized.js';

export type PptxDeckKind = 'executive' | 'methodology';
export type PptxDeckLang = 'ar' | 'en';

const NBE_COLORS = {
  darkGreen: '09331F',
  deepForest: '062315',
  leafGreen: '006547',
  gold: 'F79C1E',
  goldSoft: 'FEF5E7',
  alabaster: 'F8F8F6',
  border: 'DCDAD5',
  white: 'FFFFFF',
  slate900: '0F172A',
  slate700: '334155',
  slate500: '64748B',
  emeraldBg: 'ECFDF5',
  emeraldBorder: 'A7F3D0',
  roseBg: 'FFF1F2',
  roseBorder: 'FDA4AF',
  roseText: '9F1239',
  amberBg: 'FFFBEB',
  amberBorder: 'FCD34D',
  amberText: '92400E',
  skyBg: 'F0F9FF',
  skyBorder: '7DD3FC',
  skyText: '075985',
};

function resolveWhiteLogoBase64(): string | null {
  const orcaCandidates = [
    path.resolve(process.cwd(), 'public', 'assets', 'aistudio', 'WhatsApp_Image_2026-11-29_at_19.20.26_c7618600.jpeg'),
    path.resolve(process.cwd(), 'dist', 'assets', 'aistudio', 'WhatsApp_Image_2026-11-29_at_19.20.26_c7618600.jpeg'),
  ];
  for (const p of orcaCandidates) {
    if (fs.existsSync(p)) {
      const buf = fs.readFileSync(p);
      return `image/jpeg;base64,${buf.toString('base64')}`;
    }
  }
  const candidates = [
    path.resolve(process.cwd(), 'public', 'assets', 'nbe-logo-white.png'),
    path.resolve(process.cwd(), 'dist', 'assets', 'nbe-logo-white.png'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      const buf = fs.readFileSync(p);
      return `image/png;base64,${buf.toString('base64')}`;
    }
  }
  return null;
}

/**
 * Extract all top-level presentation shape IDs (cNvPr id >= 2) from a slide XML
 * in visual addition order so PowerPoint animates each card/block sequentially.
 */
function extractSlideShapeIds(slideXml: string): string[] {
  const spTreeMatch = slideXml.match(/<p:spTree>([\s\S]*?)<\/p:spTree>/);
  if (!spTreeMatch) return [];
  const treeContent = spTreeMatch[1];
  const matches = [...treeContent.matchAll(/<p:(?:nvSpPr|nvPicPr|nvGraphicFramePr|nvGrpSpPr)>\s*<p:cNvPr\s+id="(\d+)"/g)];
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const m of matches) {
    const id = m[1];
    if (id !== '1' && !seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  }
  return ids;
}

/**
 * Inject standard OOXML PowerPoint slide transitions (<p:transition>) and
 * staggered auto-playing entrance animations (<p:timing> + <p:bldLst>)
 * into every slide in a generated PPTX buffer.
 */
export async function injectPptxAnimations(
  rawBuffer: Buffer,
  options: { rtl?: boolean } = {}
): Promise<Buffer> {
  const zip = await JSZip.loadAsync(rawBuffer);
  const slidePaths = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    .sort((a, b) => {
      const numA = Number(a.match(/slide(\d+)\.xml/)?.[1] || 0);
      const numB = Number(b.match(/slide(\d+)\.xml/)?.[1] || 0);
      return numA - numB;
    });

  const pushDir = options.rtl ? 'r' : 'l';

  for (let sIdx = 0; sIdx < slidePaths.length; sIdx++) {
    const slidePath = slidePaths[sIdx];
    const file = zip.file(slidePath);
    if (!file) continue;
    let xml = await file.async('string');
    const shapeIds = extractSlideShapeIds(xml);

    const transitionXml =
      sIdx === 0
        ? `<p:transition spd="med" advClick="1"><p:fade/></p:transition>`
        : `<p:transition spd="med" advClick="1"><p:push dir="${pushDir}"/></p:transition>`;

    let timingXml = '';
    if (shapeIds.length > 0) {
      let nextCtnId = 4;
      const animPars: string[] = [];
      const bldEntries: string[] = [];

      shapeIds.forEach((spid, idx) => {
        const outerParId = nextCtnId++;
        const effectCtnId = nextCtnId++;
        const setCtnId = nextCtnId++;
        const fadeCtnId = nextCtnId++;
        const glideCtnId = nextCtnId++;
        // First 2 header shapes appear immediately; remaining cards cascade smoothly.
        const delayMs = idx < 2 ? 0 : Math.min((idx - 1) * 75, 975);

        animPars.push(
          `<p:par>` +
            `<p:cTn id="${outerParId}" fill="hold">` +
              `<p:stCondLst><p:cond delay="${delayMs}"/></p:stCondLst>` +
              `<p:childTnLst>` +
                `<p:par>` +
                  `<p:cTn id="${effectCtnId}" presetID="10" presetClass="entr" presetSubtype="0" fill="hold" grpId="0" nodeType="withEffect">` +
                    `<p:stCondLst><p:cond delay="0"/></p:stCondLst>` +
                    `<p:childTnLst>` +
                      `<p:set>` +
                        `<p:cBhvr>` +
                          `<p:cTn id="${setCtnId}" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn>` +
                          `<p:tgtEl><p:spTgt spid="${spid}"/></p:tgtEl>` +
                          `<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst>` +
                        `</p:cBhvr>` +
                        `<p:to><p:strVal val="visible"/></p:to>` +
                      `</p:set>` +
                      `<p:animEffect transition="in" filter="fade">` +
                        `<p:cBhvr>` +
                          `<p:cTn id="${fadeCtnId}" dur="360" fill="hold"/>` +
                          `<p:tgtEl><p:spTgt spid="${spid}"/></p:tgtEl>` +
                        `</p:cBhvr>` +
                      `</p:animEffect>` +
                      `<p:anim calcmode="lin" valueType="num">` +
                        `<p:cBhvr additive="base">` +
                          `<p:cTn id="${glideCtnId}" dur="360" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn>` +
                          `<p:tgtEl><p:spTgt spid="${spid}"/></p:tgtEl>` +
                          `<p:attrNameLst><p:attrName>ppt_y</p:attrName></p:attrNameLst>` +
                        `</p:cBhvr>` +
                        `<p:tavLst>` +
                          `<p:tav tm="0"><p:val><p:strVal val="#ppt_y+0.032"/></p:val></p:tav>` +
                          `<p:tav tm="100000"><p:val><p:strVal val="#ppt_y"/></p:val></p:tav>` +
                        `</p:tavLst>` +
                      `</p:anim>` +
                    `</p:childTnLst>` +
                  `</p:cTn>` +
                `</p:par>` +
              `</p:childTnLst>` +
            `</p:cTn>` +
          `</p:par>`
        );

        bldEntries.push(`<p:bldP spid="${spid}" grpId="0"/>`);
      });

      timingXml =
        `<p:timing>` +
          `<p:tnLst>` +
            `<p:par>` +
              `<p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot">` +
                `<p:childTnLst>` +
                  `<p:seq concurrent="1" nextAc="seek">` +
                    `<p:cTn id="2" dur="indefinite" nodeType="mainSeq">` +
                      `<p:childTnLst>` +
                        `<p:par>` +
                          `<p:cTn id="3" fill="hold">` +
                            `<p:stCondLst><p:cond delay="0"/></p:stCondLst>` +
                            `<p:childTnLst>${animPars.join('')}</p:childTnLst>` +
                          `</p:cTn>` +
                        `</p:par>` +
                      `</p:childTnLst>` +
                    `</p:cTn>` +
                    `<p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst>` +
                    `<p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst>` +
                  `</p:seq>` +
                `</p:childTnLst>` +
              `</p:cTn>` +
            `</p:par>` +
          `</p:tnLst>` +
          `<p:bldLst>${bldEntries.join('')}</p:bldLst>` +
        `</p:timing>`;
    }

    // Strip any existing transition/timing before cleanly inserting right before </p:sld>
    xml = xml
      .replace(/<p:transition[\s\S]*?<\/p:transition>/g, '')
      .replace(/<p:timing[\s\S]*?<\/p:timing>/g, '')
      .replace(/<\/p:sld>\s*$/, `${transitionXml}${timingXml}</p:sld>`);

    zip.file(slidePath, xml);
  }

  return await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

function addExecutiveHeader(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  meta: { indexLabel: string; section: string; title: string; subtitle: string; total: number }
) {
  slide.background = { color: NBE_COLORS.white };

  // Subtle top accent bar
  slide.addShape(pptx.ShapeType.rect, {
    x: 0,
    y: 0,
    w: 13.333,
    h: 0.09,
    fill: { color: NBE_COLORS.darkGreen },
    line: { color: NBE_COLORS.darkGreen, pt: 0 },
  });

  // Left brand chip (RTL balanced)
  slide.addShape(pptx.ShapeType.roundRect, {
    x: 0.55,
    y: 0.25,
    w: 2.35,
    h: 0.62,
    rectRadius: 0.08,
    fill: { color: NBE_COLORS.darkGreen },
    line: { color: NBE_COLORS.leafGreen, pt: 1 },
  });
  slide.addText(`البنك الأهلي المصري\n${meta.indexLabel} / ${String(meta.total).padStart(2, '0')}`, {
    x: 0.6,
    y: 0.28,
    w: 2.25,
    h: 0.56,
    fontFace: 'Cairo',
    fontSize: 10.5,
    bold: true,
    color: NBE_COLORS.gold,
    align: 'center',
    valign: 'middle',
    rtlMode: true,
  });

  // Kicker + Title + Subtitle on right
  slide.addText(`${meta.section} · النسخة المحدثة 2026`, {
    x: 3.15,
    y: 0.2,
    w: 9.63,
    h: 0.26,
    fontFace: 'Cairo',
    fontSize: 10.5,
    bold: true,
    color: NBE_COLORS.leafGreen,
    align: 'right',
    rtlMode: true,
  });

  slide.addText(meta.title, {
    x: 3.15,
    y: 0.44,
    w: 9.63,
    h: 0.45,
    fontFace: 'Cairo',
    fontSize: 19,
    bold: true,
    color: NBE_COLORS.darkGreen,
    align: 'right',
    rtlMode: true,
  });

  slide.addText(meta.subtitle, {
    x: 0.55,
    y: 0.94,
    w: 12.23,
    h: 0.34,
    fontFace: 'Cairo',
    fontSize: 11,
    color: NBE_COLORS.slate500,
    align: 'right',
    rtlMode: true,
  });

  // Divider line
  slide.addShape(pptx.ShapeType.rect, {
    x: 0.55,
    y: 1.32,
    w: 12.23,
    h: 0.015,
    fill: { color: NBE_COLORS.border },
    line: { color: NBE_COLORS.border, pt: 0 },
  });
}

function addExecutiveFooter(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  footerText: string,
  slideNum: number,
  total: number,
  dark = false
) {
  slide.addShape(pptx.ShapeType.rect, {
    x: 0.55,
    y: 6.95,
    w: 12.23,
    h: 0.012,
    fill: { color: dark ? '2A5B43' : NBE_COLORS.border },
    line: { color: dark ? '2A5B43' : NBE_COLORS.border, pt: 0 },
  });
  slide.addText(footerText, {
    x: 2.0,
    y: 7.02,
    w: 10.78,
    h: 0.32,
    fontFace: 'Cairo',
    fontSize: 9.5,
    color: dark ? 'A7F3D0' : NBE_COLORS.slate500,
    align: 'right',
    rtlMode: true,
  });
  slide.addText(`${String(slideNum).padStart(2, '0')} / ${total}`, {
    x: 0.55,
    y: 7.02,
    w: 1.3,
    h: 0.32,
    fontFace: 'Cairo',
    fontSize: 9.5,
    bold: true,
    color: dark ? NBE_COLORS.gold : NBE_COLORS.darkGreen,
    align: 'left',
  });
}

function addCardBox(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  opts: {
    x: number;
    y: number;
    w: number;
    h: number;
    title: string;
    body: string;
    badge?: string;
    bg?: string;
    border?: string;
    titleColor?: string;
    bodyColor?: string;
    badgeColor?: string;
  }
) {
  slide.addShape(pptx.ShapeType.roundRect, {
    x: opts.x,
    y: opts.y,
    w: opts.w,
    h: opts.h,
    rectRadius: 0.1,
    fill: { color: opts.bg || NBE_COLORS.alabaster },
    line: { color: opts.border || NBE_COLORS.border, pt: 1 },
  });

  let titleY = opts.y + 0.14;
  if (opts.badge) {
    slide.addText(opts.badge, {
      x: opts.x + 0.14,
      y: opts.y + 0.12,
      w: opts.w - 0.28,
      h: 0.25,
      fontFace: 'Cairo',
      fontSize: 9.5,
      bold: true,
      color: opts.badgeColor || NBE_COLORS.leafGreen,
      align: 'right',
      rtlMode: true,
    });
    titleY = opts.y + 0.38;
  }

  slide.addText(opts.title, {
    x: opts.x + 0.14,
    y: titleY,
    w: opts.w - 0.28,
    h: 0.36,
    fontFace: 'Cairo',
    fontSize: 12.5,
    bold: true,
    color: opts.titleColor || NBE_COLORS.darkGreen,
    align: 'right',
    valign: 'top',
    rtlMode: true,
  });

  slide.addText(opts.body, {
    x: opts.x + 0.14,
    y: titleY + 0.38,
    w: opts.w - 0.28,
    h: Math.max(0.4, opts.h - (titleY - opts.y) - 0.46),
    fontFace: 'Cairo',
    fontSize: 10.5,
    color: opts.bodyColor || NBE_COLORS.slate700,
    align: 'right',
    valign: 'top',
    rtlMode: true,
  });
}

function buildExecutiveSlides(pptx: PptxGenJS, whiteLogoData: string | null) {
  const total = DEMO_SLIDES.length;

  // Slide 1: Cover
  {
    const meta = DEMO_SLIDES[0];
    const slide = pptx.addSlide();
    slide.background = { color: NBE_COLORS.darkGreen };

    slide.addShape(pptx.ShapeType.roundRect, {
      x: 0.55,
      y: 0.45,
      w: 2.9,
      h: 2.2,
      rectRadius: 0.12,
      fill: { color: NBE_COLORS.deepForest },
      line: { color: NBE_COLORS.leafGreen, pt: 1.2 },
    });
    if (whiteLogoData) {
      slide.addImage({
        data: whiteLogoData,
        x: 0.9,
        y: 0.65,
        w: 2.2,
        h: 0.8,
        sizing: { type: 'contain', w: 2.2, h: 0.8 },
      });
    }
    slide.addText('قطاع المخاطر التشغيلية\nNBE RCSA · الإصدار المحدث 2026', {
      x: 0.65,
      y: 1.62,
      w: 2.7,
      h: 0.82,
      fontFace: 'Cairo',
      fontSize: 11,
      bold: true,
      color: NBE_COLORS.gold,
      align: 'center',
      rtlMode: true,
    });

    slide.addText('العرض التعريفي التنفيذي المحدث · لغير التقنيين', {
      x: 3.7,
      y: 0.5,
      w: 9.05,
      h: 0.32,
      fontFace: 'Cairo',
      fontSize: 12,
      bold: true,
      color: NBE_COLORS.gold,
      align: 'right',
      rtlMode: true,
    });
    slide.addText(meta.title, {
      x: 3.7,
      y: 0.88,
      w: 9.05,
      h: 1.0,
      fontFace: 'Cairo',
      fontSize: 25,
      bold: true,
      color: NBE_COLORS.white,
      align: 'right',
      rtlMode: true,
    });
    slide.addText(meta.subtitle, {
      x: 3.7,
      y: 1.95,
      w: 9.05,
      h: 0.72,
      fontFace: 'Cairo',
      fontSize: 12.5,
      color: 'D1FAE5',
      align: 'right',
      rtlMode: true,
    });

    const stats = [
      { num: '29', unit: 'عموداً معتمداً', desc: 'نموذج البنك الرسمي (C إلى AE)' },
      { num: '84', unit: 'تصنيف بازل', desc: 'تغطية L1 / L2 / L3 المعتمدة' },
      { num: '34', unit: 'معيار استدامة', desc: 'كتالوج البنك المركزي المصري' },
      { num: '16 MB', unit: 'قراءة صور ومستندات', desc: 'PDF · Word · Excel · PNG/JPG' },
    ];
    stats.forEach((st, i) => {
      const x = 12.78 - (i + 1) * 2.98 - i * 0.1;
      slide.addShape(pptx.ShapeType.roundRect, {
        x,
        y: 3.0,
        w: 2.98,
        h: 1.48,
        rectRadius: 0.1,
        fill: { color: NBE_COLORS.deepForest },
        line: { color: NBE_COLORS.leafGreen, pt: 1 },
      });
      slide.addText(st.num, {
        x: x + 0.15,
        y: 3.12,
        w: 2.68,
        h: 0.48,
        fontFace: 'Cairo',
        fontSize: 24,
        bold: true,
        color: NBE_COLORS.gold,
        align: 'right',
      });
      slide.addText(`${st.unit}\n${st.desc}`, {
        x: x + 0.15,
        y: 3.62,
        w: 2.68,
        h: 0.74,
        fontFace: 'Cairo',
        fontSize: 10.5,
        color: NBE_COLORS.white,
        align: 'right',
        rtlMode: true,
      });
    });

    const highlights = [
      {
        title: 'حوار مصرفي مبسط وتعلّم مستمر',
        body: 'مساعد يوضح ببساطة من الملفات، يتحقق من القواعد والاعتماديات عند طلب التعديل، ويتعلم من قراراتك.',
      },
      {
        title: 'لوحة تحليلات بصرية ومظهران للعرض',
        body: 'رسوم بيانية متعددة الأشكال والألوان، مع تبديل فوري بين الوضع الفاتح والداكن واللغتين العربية والإنجليزية.',
      },
      {
        title: 'معاينة مطابقة 1:1 للتقرير الرسمي',
        body: 'نفس ألوان وتنسيق التقرير الأخضر المعتمد مع إظهار القيم الإنجليزية الموحدة في أعمدتها الرسمية.',
      },
    ];
    highlights.forEach((h, i) => {
      const x = 12.78 - (i + 1) * 3.96 - i * 0.175;
      addCardBox(pptx, slide, {
        x,
        y: 4.78,
        w: 3.96,
        h: 1.85,
        title: h.title,
        body: h.body,
        bg: '0D4229',
        border: NBE_COLORS.leafGreen,
        titleColor: NBE_COLORS.gold,
        bodyColor: 'E2F7EC',
      });
    });

    addExecutiveFooter(
      pptx,
      slide,
      'منصة التقييم الذاتي للمخاطر والضوابط الرقابية (RCSA) · البنك الأهلي المصري · العرض التنفيذي المحدث',
      1,
      total,
      true
    );
  }

  // Slide 2: Before vs After
  {
    const meta = DEMO_SLIDES[1];
    const slide = pptx.addSlide();
    addExecutiveHeader(pptx, slide, { ...meta, total });

    addCardBox(pptx, slide, {
      x: 6.8,
      y: 1.5,
      w: 5.98,
      h: 5.2,
      badge: 'الوضع التقليدي السابق',
      badgeColor: NBE_COLORS.roseText,
      title: 'العمل اليدوي بملفات Excel المتفرقة',
      body:
        '• احتمالية أخطاء المعادلات: أي تعديل غير مقصود في خلية أو صيغة قد يغيّر تصنيف الخطر دون تنبيه.\n\n' +
        '• صعوبة قراءة الصور والجداول الممسوحة: استخراج المخاطر من اللقطات والملفات المصورة كان يتم يدوياً.\n\n' +
        '• ضياع تسلسل الملاحظات: تداول النسخ بالبريد يفقد توثيق من عدّل ماذا ولماذا.\n\n' +
        '• تجميع يدوي للتقارير: إعداد الخرائط الحرارية 5×5 ومطابقة القالب الرسمي يستغرق أياماً.',
      bg: NBE_COLORS.roseBg,
      border: NBE_COLORS.roseBorder,
      titleColor: NBE_COLORS.roseText,
    });

    addCardBox(pptx, slide, {
      x: 0.55,
      y: 1.5,
      w: 5.98,
      h: 5.2,
      badge: 'المنظومة المحدثة الآن',
      badgeColor: NBE_COLORS.leafGreen,
      title: 'منصة RCSA المركزية بالبنك الأهلي المصري',
      body:
        '• قواعد احتساب بنكية حتمية موحدة: تضمن دقة الخسارة الكامنة والضوابط والمتبقي وKey Risk بنسبة 100%.\n\n' +
        '• فهم الصور والملفات ولقطات الشاشة: رفع صور حتى 16 ميجابايت وقراءة جداولها تلقائياً.\n\n' +
        '• مساعد يتحقق من القواعد ويتعلم منك: يشرح ببساطة ويمنع مخالفة القواعد المعتمدة عند التعديل.\n\n' +
        '• لوحة رسوم جذابة ومعاينة 1:1: تحليلات ملونة وتصدير فوري لـ Excel وPDF المعتمد باللغتين والمظهرين.',
      bg: NBE_COLORS.emeraldBg,
      border: NBE_COLORS.emeraldBorder,
      titleColor: NBE_COLORS.darkGreen,
    });

    addExecutiveFooter(pptx, slide, 'تستوعب المنصة ملفات الإدارات الحالية وتُخرج نفس القالب المعتمد للبنك', 2, total);
  }

  // Slide 3: 5-step Workflow
  {
    const meta = DEMO_SLIDES[2];
    const slide = pptx.addSlide();
    addExecutiveHeader(pptx, slide, { ...meta, total });

    const steps = [
      { n: '01', role: 'مُعد التقييم (Maker)', t: 'تحديد الإدارة والمصدر', d: 'بدء التقييم من مستندات أو صور جديدة، أو استكمال دورة سابقة معتمدة، أو الجمع بينهما.' },
      { n: '02', role: 'المساعد + الموظف', t: 'قراءة الوثائق والصور', d: 'فهم السياسات ولقطات الجداول، واقتراح الصفوف بالأدلة ليقبلها الموظف أو يعدلها وفق القواعد.' },
      { n: '03', role: 'قواعد البنك المعتمدة', t: 'الضوابط وNFI والحساب', d: 'حساب الخسارة الكامنة وفاعلية الضوابط 3×3 وأبعاد NFI والبنك المركزي ESG وKey Risk آلياً.' },
      { n: '04', role: 'المراجع المستقل (Checker)', t: 'المراجعة والاعتماد', d: 'مقارنة القيم الأصلية والمعدلة وخطط المعالجة، ثم الاعتماد النهائي أو الإعادة بسبب موثق.' },
      { n: '05', role: 'المخرجات والرقابة', t: 'الإقفال والتصدير 1:1', d: 'تجميد النسخة المعتمدة تاريخياً مع معاينة مطابقة 1:1 وتصدير Excel الرسمي وPDF الأخضر.' },
    ];
    steps.forEach((s, i) => {
      const w = 2.3;
      const gap = 0.18;
      const x = 12.78 - (i + 1) * w - i * gap;
      addCardBox(pptx, slide, {
        x,
        y: 1.55,
        w,
        h: 4.15,
        badge: `${s.n} · ${s.role}`,
        badgeColor: NBE_COLORS.leafGreen,
        title: s.t,
        body: s.d,
        bg: NBE_COLORS.alabaster,
        border: NBE_COLORS.border,
      });
    });

    addCardBox(pptx, slide, {
      x: 0.55,
      y: 5.9,
      w: 12.23,
      h: 0.85,
      title: 'قاعدة حوكمة ثابتة: DRAFT → IN_REVIEW → APPROVED (نسخة مقفلة تاريخياً)',
      body: 'لا يمكن تغيير أي نسخة بعد اعتمادها؛ وعند تحديثها في دورة لاحقة تنشأ مسودة مستقلة تحفظ المرجع المعتمد دون مساس.',
      bg: NBE_COLORS.darkGreen,
      border: NBE_COLORS.leafGreen,
      titleColor: NBE_COLORS.gold,
      bodyColor: NBE_COLORS.white,
    });

    addExecutiveFooter(pptx, slide, 'دورة عمل مترابطة لا تسمح بتجاوز خطوة أو تصدير بيانات غير مكتملة الاحتساب', 3, total);
  }

  // Slide 4: 4 Governance Roles
  {
    const meta = DEMO_SLIDES[3];
    const slide = pptx.addSlide();
    addExecutiveHeader(pptx, slide, { ...meta, total });

    ROLE_MATRIX_SUMMARY.forEach((role, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const x = col === 0 ? 6.8 : 0.55;
      const y = row === 0 ? 1.5 : 4.22;
      addCardBox(pptx, slide, {
        x,
        y,
        w: 5.98,
        h: 2.52,
        badge: `${role.roleEn} · ${role.employeeId} (${role.demoUser})`,
        badgeColor: NBE_COLORS.leafGreen,
        title: `${role.roleAr} — النطاق: ${role.scope}`,
        body:
          role.permissions.map((p) => `✓ ${p}`).join('\n') +
          `\n\nقيد الحوكمة: ${role.restriction}`,
        bg: NBE_COLORS.alabaster,
        border: NBE_COLORS.border,
      });
    });

    addExecutiveFooter(pptx, slide, 'تطبيق صارم لمبدأ الفصل بين الإعداد والمراجعة والتدقيق على مستوى كل وحدة تنظيمية', 4, total);
  }

  // Slide 5: Varied Colorful Dashboard
  {
    const meta = DEMO_SLIDES[4];
    const slide = pptx.addSlide();
    addExecutiveHeader(pptx, slide, { ...meta, total });

    const kpis = [
      'إجمالي المخاطر المرصودة\nعبر الإدارات المصرح بها',
      'المخاطر الرئيسية Key Risk\nالأثر المتبقي أو NFI ≥ H',
      'الخسارة الكامنة EAL\nالتعرض قبل الضوابط',
      'الخسارة المتبقية\nبعد خصم الضوابط المنفذة',
      'نسبة خفض المخاطرة\nالوفر المحقق بالضوابط',
    ];
    kpis.forEach((k, i) => {
      const w = 2.3;
      const gap = 0.18;
      const x = 12.78 - (i + 1) * w - i * gap;
      addCardBox(pptx, slide, {
        x,
        y: 1.5,
        w,
        h: 1.55,
        badge: `KPI 0${i + 1}`,
        title: k.split('\n')[0],
        body: k.split('\n')[1],
        bg: NBE_COLORS.alabaster,
        border: NBE_COLORS.border,
      });
    });

    addCardBox(pptx, slide, {
      x: 5.2,
      y: 3.25,
      w: 7.58,
      h: 3.45,
      badge: '6 مخططات تنفيذية تفاعلية مطابقة لقالب البنك',
      title: 'آلية الضوابط + الاستدامة ESG + فاعلية الضوابط + NFI + التقييم النهائي + خريطة 5×5',
      body:
        '• مخططات الضوابط والاستدامة: توزيع آليات الضوابط (آلي/نصف آلي/يدوي)، مخاطر ESG، وفاعلية الضوابط الرقابية.\n\n' +
        '• مخططات الأثر والتصنيف: الأثر غير المالي (NFI)، التقييم النهائي للمخاطرة، وتصنيف الضوابط (منع/كشف/تصحيح).\n\n' +
        '• الخريطة الحرارية التفاعلية 5×5: ترصد انتقال المخاطر من المنطقة الحمراء إلى الخضراء بعد الضوابط.\n\n' +
        '• فلترة لحظية وتبديل سلس بين الوضع الفاتح والداكن واللغتين العربية والإنجليزية.',
      bg: NBE_COLORS.white,
      border: NBE_COLORS.leafGreen,
    });

    addCardBox(pptx, slide, {
      x: 0.55,
      y: 3.25,
      w: 4.4,
      h: 3.45,
      badge: 'معايرة الخسائر التاريخية',
      badgeColor: NBE_COLORS.amberText,
      title: 'رصد فوري لفجوات التقدير',
      body:
        'يقارن النظام تلقائياً التقدير السنوي للوحدة مع سجل الخسائر الفعلية التاريخية بالبنك.\n\n' +
        'إذا كان التقدير أقل من 75% من الخسائر التاريخية الفعلية، يظهر تنبيه بصري واضح للمراجع قبل الاعتماد.',
      bg: NBE_COLORS.amberBg,
      border: NBE_COLORS.amberBorder,
      titleColor: NBE_COLORS.amberText,
    });

    addExecutiveFooter(pptx, slide, 'لوحة تنفيذية متعددة الأشكال والألوان تمنح الإدارة رؤية لحظية واضحة', 5, total);
  }

  // Slide 6: 3 Sources + Data Entry & DB Console
  {
    const meta = DEMO_SLIDES[5];
    const slide = pptx.addSlide();
    addExecutiveHeader(pptx, slide, { ...meta, total });

    const sources = [
      {
        badge: 'الخيار الأول',
        t: 'مستندات وصور جديدة فقط',
        b: 'عند تقييم سياسة أو منتج جديد؛ يرفع المعد الملفات والصور ولقطات الجداول فيبني النظام المسودة من الصفر.',
      },
      {
        badge: 'الخيار الثاني',
        t: 'استكمال دورة سابقة أو مصدر مزدوج',
        b: 'تُفتح آخر دورة معتمدة في مسودة مستقلة قابلة للتعديل، أو تُدمج مع تقارير التدقيق والحوادث الجديدة لاكتشاف المستجدات.',
      },
      {
        badge: 'الخيار الثالث · محدث 2026',
        t: 'شاشة إدخال البيانات وإدارة الملفات والقاعدة',
        b: 'إضافة مخاطر وضوابط وخطط عمل وحوادث مباشرة، حذف الملفات المرفوعة القديمة، وتعديل السجلات غير المقفلة بأمان تام.',
      },
    ];
    sources.forEach((src, i) => {
      const x = 12.78 - (i + 1) * 3.92 - i * 0.23;
      addCardBox(pptx, slide, {
        x,
        y: 1.52,
        w: 3.92,
        h: 3.1,
        badge: src.badge,
        title: src.t,
        body: src.b,
        bg: i === 2 ? NBE_COLORS.emeraldBg : NBE_COLORS.white,
        border: i === 2 ? NBE_COLORS.leafGreen : NBE_COLORS.border,
      });
    });

    const wiz = [
      '1. الوحدة والمصدر',
      '2. رفع أو حذف الملفات',
      '3. إدخال ومراجعة السجلات',
      '4. استيفاء الحقول الناقصة',
      '5. الاحتساب الآلي المعتمد',
      '6. مصفوفة 29 عموداً',
    ];
    addCardBox(pptx, slide, {
      x: 0.55,
      y: 4.88,
      w: 12.23,
      h: 1.82,
      badge: 'المعالج الموجه ووحدة إدارة البيانات (تحديث آلي وسجل تدقيق كامل)',
      badgeColor: NBE_COLORS.gold,
      title: wiz.join('  ◀  '),
      body: 'يحفظ النظام تقدمك تلقائياً مع حماية كاملة للنسخ المعتمدة المقفلة وتوثيق كل إضافة أو حذف ملف أو تعديل سجل في سجل التدقيق.',
      bg: NBE_COLORS.darkGreen,
      border: NBE_COLORS.leafGreen,
      titleColor: NBE_COLORS.white,
      bodyColor: 'D1FAE5',
    });

    addExecutiveFooter(pptx, slide, 'مرونة كاملة لبداية التقييم من الصفر أو تحديث الدورات وإدارة الملفات والقاعدة', 6, total);
  }

  // Slide 7: Smart Conversational Assistant + Images + Rule Guards + Learning
  {
    const meta = DEMO_SLIDES[6];
    const slide = pptx.addSlide();
    addExecutiveHeader(pptx, slide, { ...meta, total });

    addCardBox(pptx, slide, {
      x: 8.85,
      y: 1.5,
      w: 3.93,
      h: 5.2,
      badge: '1 · استيعاب الملفات والصور',
      title: 'قبول الصور والجداول المصورة (حتى 16 MB)',
      body:
        '• يدعم الآن رفع الصور ولقطات الشاشة (PNG · JPG · WebP) بجانب PDF وWord وExcel وPowerPoint.\n\n' +
        '• يقرأ الجداول والمستندات الممسوحة ضوئياً بدقة عالية ويستخرج صفوفها مباشرة.\n\n' +
        '• عند الحاجة لمراجعة بشرية إضافية ينبّه النظام الموظف فوراً بوضوح.',
      bg: NBE_COLORS.white,
      border: NBE_COLORS.border,
    });

    addCardBox(pptx, slide, {
      x: 4.7,
      y: 1.5,
      w: 3.93,
      h: 5.2,
      badge: '2 · حوار مصرفي طبيعي بدون تعقيد',
      title: 'إجابات واضحة ومباشرة من الملفات فقط',
      body:
        '• عند طلب التوضيح يجيب المساعد بلغة مصرفية سلسة ومبسطة دون إغراق المستخدم في جداول معقدة.\n\n' +
        '• يستخرج فقط الجزء المطلوب من المستندات المرفوعة ويذكر المرجع ورقم الصفحة بشكل طبيعي.\n\n' +
        '• وضعان للعمل: الوضع السريع للاستفسارات والوضع الدقيق لاستخلاص صفوف التقييم.',
      bg: NBE_COLORS.emeraldBg,
      border: NBE_COLORS.emeraldBorder,
    });

    addCardBox(pptx, slide, {
      x: 0.55,
      y: 1.5,
      w: 3.93,
      h: 5.2,
      badge: '3 · حماية القواعد والتعلّم المستمر',
      badgeColor: NBE_COLORS.gold,
      title: 'فحص التعديلات والاعتماديات قبل التنفيذ',
      body:
        '• التحقق من القواعد: يرفض أي تعديل يخالف قواعد البنك المعتمدة (مثل قاعدة Key Risk من المتبقي فقط) ما لم يتوفر دليل موثق.\n\n' +
        '• احترام الاعتماديات: إذا طلبت تعديل نتيجة مبنية على قيمة أخرى، يطلب تعديل الأصل أولاً ثم يعيد الاحتساب تلقائياً.\n\n' +
        '• يتعلم المساعد باستمرار من تعديلاتك وقراراتك لتحسين دقة المقترحات القادمة.',
      bg: NBE_COLORS.darkGreen,
      border: NBE_COLORS.leafGreen,
      titleColor: NBE_COLORS.gold,
      bodyColor: NBE_COLORS.white,
    });

    addExecutiveFooter(pptx, slide, 'مساعد أمين يتحاور ببساطة ويحمي قواعد البنك، والقرار النهائي للموظف دائماً', 7, total);
  }

  // Slide 8: Deterministic Bank Calculation Rules (NO Python word!)
  {
    const meta = DEMO_SLIDES[7];
    const slide = pptx.addSlide();
    addExecutiveHeader(pptx, slide, { ...meta, total });

    const phases = [
      {
        badge: 'المرحلة 1 · الخطر الكامن',
        t: 'الخسارة السنوية الكامنة (EAL)',
        b: 'الخسارة الكامنة = متوسط الأثر المالي × معدل التكرار السنوي\n\nيُصنّف الناتج تلقائياً على مصفوفة 5×5 (من L حتى C) وفق حدود البنك المالية المعتمدة.',
      },
      {
        badge: 'المرحلة 2 · الضوابط الرقابية 3×3',
        t: 'أعلى معامل خفض مؤهل (MAX RRF)',
        b: 'تقاطع كفاءة التصميم × الالتزام بالتنفيذ يحدد نسبة الخفض مع أخذ أعلى ضابط منفذ فعلياً.\n\nقاعدة صارمة: أي ضابط حالته "مقترح" (Proposed) يُمنح 0% خفض حالياً.',
      },
      {
        badge: 'المرحلة 3 · الخطر المتبقي',
        t: 'الخسارة والتصنيف المتبقي',
        b: 'الخسارة المتبقية = الخسارة الكامنة × (1 − نسبة الخفض)\n\nإذا بقي الخطر مرتفعاً عن حد التحمل البنكي، يطلب النظام خطة معالجة (Action Plan).',
      },
    ];
    phases.forEach((p, i) => {
      const x = 12.78 - (i + 1) * 3.92 - i * 0.23;
      addCardBox(pptx, slide, {
        x,
        y: 1.5,
        w: 3.92,
        h: 3.25,
        badge: p.badge,
        title: p.t,
        body: p.b,
        bg: NBE_COLORS.white,
        border: NBE_COLORS.border,
      });
    });

    const ex = [
      { l: '1. المعطيات', v: 'أثر 200,000 جم × تكرار 3/سنة', bg: '0D4229', c: NBE_COLORS.white },
      { l: '2. الخسارة الكامنة', v: '600,000 جم/سنة', bg: '0D4229', c: NBE_COLORS.gold },
      { l: '3. ضابط منفذ فعّال', v: 'تصميم وتنفيذ فعّالان = 90% RRF', bg: '0D4229', c: NBE_COLORS.white },
      { l: '4. الخسارة المتبقية', v: '60,000 جم/سنة فقط', bg: NBE_COLORS.leafGreen, c: NBE_COLORS.white },
    ];
    ex.forEach((item, i) => {
      const x = 12.78 - (i + 1) * 2.95 - i * 0.14;
      addCardBox(pptx, slide, {
        x,
        y: 5.0,
        w: 2.95,
        h: 1.7,
        badge: item.l,
        badgeColor: 'A7F3D0',
        title: item.v,
        body: i === 3 ? 'نتيجة موحدة وآلية 100%' : 'وفق معادلات البنك المعتمدة',
        bg: item.bg,
        border: NBE_COLORS.gold,
        titleColor: item.c,
        bodyColor: 'D1FAE5',
      });
    });

    addExecutiveFooter(pptx, slide, 'أي تعديل في المدخلات المالية أو الضوابط يعيد احتساب الأرقام فوراً وفق القواعد المعتمدة', 8, total);
  }

  // Slide 9: NFI, ESG & Key Risk
  {
    const meta = DEMO_SLIDES[8];
    const slide = pptx.addSlide();
    addExecutiveHeader(pptx, slide, { ...meta, total });

    addCardBox(pptx, slide, {
      x: 8.85,
      y: 1.5,
      w: 3.93,
      h: 5.2,
      badge: '1 · مصفوفة الشريحة الرابعة للبنك',
      title: 'الأثر غير المالي (NFI · 4 أبعاد × 5 درجات)',
      body:
        'تقييم مستقل من 1 إلى 5 مع خيار "-" عند عدم الانطباق في كل بُعد:\n\n' +
        '• توقف الخدمة والعملاء\n' +
        '• السمعة والثقة العامة\n' +
        '• الرقابي والبنك المركزي\n' +
        '• القانوني والتشريعي\n\n' +
        'مبدأ الأكثر تحوطاً: الدرجة النهائية هي أعلى درجة مسجلة بين الأبعاد الأربعة.',
      bg: NBE_COLORS.white,
      border: NBE_COLORS.border,
    });

    addCardBox(pptx, slide, {
      x: 4.7,
      y: 1.5,
      w: 3.93,
      h: 5.2,
      badge: '2 · كتالوج البنك المركزي المصري',
      title: 'مخاطر الاستدامة (ESG · 34 بنداً)',
      body:
        'ربط كل مخاطرة تشغيلية بأحد المحاور الثلاثة واختيار الحالة المرجعية من قائمة البنك المركزي:\n\n' +
        '• المحور البيئي (E): مخاطر المناخ، كفاءة الموارد، والتمويل الأخضر.\n\n' +
        '• المحور الاجتماعي (S): حقوق العملاء، الشمول المالي، وبيئة العمل.\n\n' +
        '• محور الحوكمة (G): الشفافية، النزاهة، والامتثال المؤسسي.',
      bg: NBE_COLORS.alabaster,
      border: NBE_COLORS.border,
    });

    addCardBox(pptx, slide, {
      x: 0.55,
      y: 1.5,
      w: 3.93,
      h: 5.2,
      badge: '3 · التزام صارم بقاعدة المخاطرة الرئيسية',
      badgeColor: NBE_COLORS.gold,
      title: 'Key Risk من المتبقي حصرياً (Residual Only)',
      body:
        'لا تُحسب المخاطرة الرئيسية أبداً من الخطر الكامن قبل الضوابط.\n\n' +
        'تكون الإجابة "نعم" فقط إذا تحقق أحد الشرطين:\n\n' +
        '1) الأثر المالي المتبقي بعد الضوابط = H أو VH أو C\n\n' +
        '2) أو أي بُعد غير مالي (NFI) = H أو VH أو C\n\n' +
        'ويُلتزم بهذه القاعدة تلقائياً في الاحتساب والمساعد الذكي.',
      bg: NBE_COLORS.darkGreen,
      border: NBE_COLORS.leafGreen,
      titleColor: NBE_COLORS.gold,
      bodyColor: NBE_COLORS.white,
    });

    addExecutiveFooter(pptx, slide, 'امتثال كامل لتعليمات مراجعي البنك الأهلي المصري والبنك المركزي في كل خطوة', 9, total);
  }

  // Slide 10: 29-Col Matrix & 5 Source Badges (NO محرك بايثون!)
  {
    const meta = DEMO_SLIDES[9];
    const slide = pptx.addSlide();
    addExecutiveHeader(pptx, slide, { ...meta, total });

    const badges = [
      { t: 'مصدر أصلي', d: 'منقول من ملف Excel أو الدورة المعتمدة السابقة.', bg: 'F1F5F9', bd: 'CBD5E1', tc: NBE_COLORS.slate900 },
      { t: 'مقترح ذكي', d: 'مستخلص من السياسات والصور بعد موافقة الموظف.', bg: NBE_COLORS.amberBg, bd: NBE_COLORS.amberBorder, tc: NBE_COLORS.amberText },
      { t: 'تعديل مسودة', d: 'عدّله مُعد التقييم يدوياً ويبرز بوضوح للمراجع.', bg: NBE_COLORS.skyBg, bd: NBE_COLORS.skyBorder, tc: NBE_COLORS.skyText },
      { t: 'محسوب آلياً', d: 'نتيجة مالية أو تصنيفية وفق قواعد الاحتساب المعتمدة.', bg: NBE_COLORS.emeraldBg, bd: NBE_COLORS.emeraldBorder, tc: NBE_COLORS.leafGreen },
      { t: 'معتمد نهائياً', d: 'نسخة مقفلة وموثقة باعتماد المراجع المستقل.', bg: NBE_COLORS.darkGreen, bd: NBE_COLORS.darkGreen, tc: NBE_COLORS.white },
    ];
    badges.forEach((b, i) => {
      const w = 2.3;
      const gap = 0.18;
      const x = 12.78 - (i + 1) * w - i * gap;
      addCardBox(pptx, slide, {
        x,
        y: 1.55,
        w,
        h: 2.55,
        badge: `علامة مصدر #${i + 1}`,
        badgeColor: i === 4 ? NBE_COLORS.gold : NBE_COLORS.leafGreen,
        title: b.t,
        body: b.d,
        bg: b.bg,
        border: b.bd,
        titleColor: b.tc,
        bodyColor: i === 4 ? 'E2F7EC' : NBE_COLORS.slate700,
      });
    });

    addCardBox(pptx, slide, {
      x: 6.8,
      y: 4.4,
      w: 5.98,
      h: 2.3,
      title: 'حماية سلامة الحسابات أثناء التعديل',
      body: 'إذا عدّل الموظف أي قيمة مالية أو ضابطاً رقابياً في صف محسوب مسبقاً، يتغير وضع الصف تلقائياً إلى "بانتظار إعادة الاحتساب" ويُمنع التصدير أو الإرسال حتى تتحدث النتائج.',
      bg: NBE_COLORS.alabaster,
      border: NBE_COLORS.border,
    });

    addCardBox(pptx, slide, {
      x: 0.55,
      y: 4.4,
      w: 5.98,
      h: 2.3,
      title: 'مرونة كاملة بخيار "أخرى" في كل القوائم',
      body: 'جميع القوائم المنسدلة (تصنيف بازل، نوع الضابط، حالة التنفيذ، الأبعاد، والاستدامة) تدعم خيار "أخرى" مع حقل كتابة مخصص لأي حالة مصرفية مستجدة.',
      bg: NBE_COLORS.alabaster,
      border: NBE_COLORS.border,
    });

    addExecutiveFooter(pptx, slide, 'تغطي المصفوفة جميع الأعمدة الـ 29 (C–AE) بشفافية مصدر كل معلومة', 10, total);
  }

  // Slide 11: Reviews, Units & Audit Trail
  {
    const meta = DEMO_SLIDES[10];
    const slide = pptx.addSlide();
    addExecutiveHeader(pptx, slide, { ...meta, total });

    const cols = [
      {
        t: '1. صندوق المراجعة والاعتماد (Checker)',
        b: '• عرض كافة المسودات الجاهزة للمراجعة مرتبة حسب الإدارة.\n\n• مقارنة مرئية بين القيمة الأصلية وأي تعديل أو مقترح ذكي.\n\n• إلزام المراجع بكتابة سبب واضح عند الإعادة للمعد.',
      },
      {
        t: '2. الوحدات التنظيمية والمقارنة التاريخية',
        b: '• استعراض كل إدارة مصرفية (القروض المشتركة، الحسابات، نقاط البيع).\n\n• عرض الدورات السابقة المعتمدة مع آخر معد وآخر معدل.\n\n• مقارنة تاريخية لرصد المخاطر المستحدثة أو المتغيرة.',
      },
      {
        t: '3. سجل التدقيق الشامل (Audit Trail)',
        b: '• توثيق فوري للإنشاء والتعديل والحساب والإرسال والاعتماد والرفض.\n\n• حفظ القيمة قبل التعديل وبعده لكل حقل تغيّر.\n\n• بحث وتصفية فورية لإدارة التفتيش والرقابة الداخلية.',
      },
    ];
    cols.forEach((c, i) => {
      const x = 12.78 - (i + 1) * 3.92 - i * 0.23;
      addCardBox(pptx, slide, {
        x,
        y: 1.55,
        w: 3.92,
        h: 5.15,
        title: c.t,
        body: c.b,
        bg: NBE_COLORS.white,
        border: NBE_COLORS.border,
      });
    });

    addExecutiveFooter(pptx, slide, 'لا تُمحى أي نسخة أو تعديل من الذاكرة التاريخية للوحدة بعد اعتمادها', 11, total);
  }

  // Slide 12: Exact 1:1 Official Reports & Light/Dark + AR/EN Experience
  {
    const meta = DEMO_SLIDES[11];
    const slide = pptx.addSlide();
    addExecutiveHeader(pptx, slide, { ...meta, total });

    addCardBox(pptx, slide, {
      x: 8.85,
      y: 1.5,
      w: 3.93,
      h: 5.2,
      badge: '1 · التقرير الرسمي الأخضر 1:1',
      title: 'معاينة مطابقة تماماً للتقرير الصادر (PDF & Excel)',
      body:
        '• تظهر المعاينة الحية بنفس ألوان وهوية وتوزيع التقرير الرسمي الأخضر للبنك قبل التصدير.\n\n' +
        '• الأعمدة ذات القيم الإنجليزية الموحدة تظهر بالإنجليزية بدقة تامة في المعاينة والملف المُصدّر.\n\n' +
        '• تصدير فوري لمصنف Excel الرسمي الكامل (29 عموداً C–AE).',
      bg: NBE_COLORS.emeraldBg,
      border: NBE_COLORS.leafGreen,
    });

    addCardBox(pptx, slide, {
      x: 4.7,
      y: 1.5,
      w: 3.93,
      h: 5.2,
      badge: '2 · تفضيلات العرض واللغة',
      title: 'تبديل فوري: فاتح / داكن وعربي / إنجليزي',
      body:
        '• خيار مدمج في الشريط العلوي للتحويل اللحظي بين المظهر الفاتح المريح والمظهر الداكن العصري.\n\n' +
        '• تبديل سلس بين اللغة العربية (RTL) واللغة الإنجليزية (LTR) في كل شاشات المنصة.\n\n' +
        '• تحفظ المنصة تفضيلات كل مستخدم تلقائياً.',
      bg: NBE_COLORS.white,
      border: NBE_COLORS.border,
    });

    addCardBox(pptx, slide, {
      x: 0.55,
      y: 1.5,
      w: 3.93,
      h: 5.2,
      badge: '3 · واجهة هادئة وتلميحات (؟)',
      title: 'تبسيط الشاشات وشرح كل مصطلح بالهوفر',
      body:
        '• تم تقليل الازدحام البصري وترتيب الحقول حسب أولوية عمل المراجع.\n\n' +
        '• أيقونة (؟) وتلميحات تشرح أي مصطلح (EAL، RRF، NFI، Key Risk) بمجرد تمرير المؤشر.\n\n' +
        '• خالية تماماً من المصطلحات التقنية المعقدة.',
      bg: NBE_COLORS.alabaster,
      border: NBE_COLORS.border,
    });

    addExecutiveFooter(pptx, slide, 'مخرجات مطابقة 100% لقالب البنك مع تجربة استخدام سلسة باللغتين والمظهرين', 12, total);
  }

  // Slide 13: 10-Minute Live Demo Walkthrough
  {
    const meta = DEMO_SLIDES[12];
    const slide = pptx.addSlide();
    addExecutiveHeader(pptx, slide, { ...meta, total });

    addCardBox(pptx, slide, {
      x: 5.45,
      y: 1.5,
      w: 7.33,
      h: 5.2,
      badge: 'جدول العرض المباشر في 10 دقائق',
      title: 'خطوات التجربة الحية بحسابات العرض الرسمية (كلمة المرور: NBE@2026!)',
      body:
        '• الدقائق 1–2 · طارق رضوان (EMP-9009 · مدير المخاطر):\n' +
        '  استعراض لوحة الرسوم البيانية الملونة، الخريطة 5×5، وتجربة التبديل بين الفاتح والداكن والعربي والإنجليزي.\n\n' +
        '• الدقائق 3–5 · أحمد محمود (EMP-1001 · مُعد التقييم):\n' +
        '  رفع صورة جدول أو ملف سياسة للمساعد الذكي، طلب توضيح مبسط، وتجربة حماية القواعد عند طلب التعديل.\n\n' +
        '• الدقائق 6–8 · مصفوفة الـ 29 عموداً:\n' +
        '  تعديل ضابط أو NFI، الاحتساب الآلي، وفحص المعاينة المطابقة 1:1 للتقرير الأخضر وقيمه الإنجليزية.\n\n' +
        '• الدقائق 9–10 · سارة إبراهيم (EMP-2002) ثم هدى سامي (EMP-8008):\n' +
        '  الاعتماد المستقل في صندوق المراجعة، ثم فحص سجل التدقيق الشامل (قبل / بعد).',
      bg: NBE_COLORS.white,
      border: NBE_COLORS.border,
    });

    addCardBox(pptx, slide, {
      x: 0.55,
      y: 1.5,
      w: 4.65,
      h: 5.2,
      badge: 'أكثر أسئلة المراجعين شيوعاً',
      badgeColor: NBE_COLORS.gold,
      title: 'خلاصة جاهزية الجودة والحوكمة',
      body:
        'س: هل يعتمد المساعد أي رقم أو يخالف القواعد؟\n' +
        'ج: لا؛ يقترح بالأدلة ويرفض أي تعديل مخالف للقواعد دون إثبات، والاعتماد للمراجع البشري.\n\n' +
        'س: هل تطابق المعاينة التقرير الرسمي تماماً؟\n' +
        'ج: نعم؛ 1:1 بنفس الألوان الخضراء والقيم الإنجليزية الموحدة.\n\n' +
        'س: هل تظل النسخ المعتمدة السابقة محمية؟\n' +
        'ج: نعم؛ تقفل بالكامل وأي دورة جديدة تنشأ في مسودة مستقلة.',
      bg: NBE_COLORS.darkGreen,
      border: NBE_COLORS.leafGreen,
      titleColor: NBE_COLORS.gold,
      bodyColor: NBE_COLORS.white,
    });

    addExecutiveFooter(pptx, slide, 'شكراً لحضوركم · فريق منصة RCSA — البنك الأهلي المصري (النسخة المحدثة 2026)', 13, total);
  }
}

function addExecutiveHeaderEn(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  meta: { indexLabel: string; section: string; title: string; subtitle: string; total: number }
) {
  slide.background = { color: NBE_COLORS.white };

  slide.addShape(pptx.ShapeType.rect, {
    x: 0,
    y: 0,
    w: 13.333,
    h: 0.09,
    fill: { color: NBE_COLORS.darkGreen },
    line: { color: NBE_COLORS.darkGreen, pt: 0 },
  });

  slide.addShape(pptx.ShapeType.roundRect, {
    x: 10.43,
    y: 0.25,
    w: 2.35,
    h: 0.62,
    rectRadius: 0.08,
    fill: { color: NBE_COLORS.darkGreen },
    line: { color: NBE_COLORS.leafGreen, pt: 1 },
  });
  slide.addText(`National Bank of Egypt\n${meta.indexLabel} / ${String(meta.total).padStart(2, '0')}`, {
    x: 10.48,
    y: 0.28,
    w: 2.25,
    h: 0.56,
    fontFace: 'Cairo',
    fontSize: 10,
    bold: true,
    color: NBE_COLORS.gold,
    align: 'center',
    valign: 'middle',
  });

  slide.addText(`${meta.section} · Updated 2026 Edition`, {
    x: 0.55,
    y: 0.2,
    w: 9.63,
    h: 0.26,
    fontFace: 'Cairo',
    fontSize: 10.5,
    bold: true,
    color: NBE_COLORS.leafGreen,
    align: 'left',
  });

  slide.addText(meta.title, {
    x: 0.55,
    y: 0.44,
    w: 9.63,
    h: 0.45,
    fontFace: 'Cairo',
    fontSize: 18,
    bold: true,
    color: NBE_COLORS.darkGreen,
    align: 'left',
  });

  slide.addText(meta.subtitle, {
    x: 0.55,
    y: 0.94,
    w: 12.23,
    h: 0.34,
    fontFace: 'Cairo',
    fontSize: 10.5,
    color: NBE_COLORS.slate500,
    align: 'left',
  });

  slide.addShape(pptx.ShapeType.rect, {
    x: 0.55,
    y: 1.32,
    w: 12.23,
    h: 0.015,
    fill: { color: NBE_COLORS.border },
    line: { color: NBE_COLORS.border, pt: 0 },
  });
}

function addExecutiveFooterEn(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  footerText: string,
  slideNum: number,
  total: number,
  dark = false
) {
  slide.addShape(pptx.ShapeType.rect, {
    x: 0.55,
    y: 6.95,
    w: 12.23,
    h: 0.012,
    fill: { color: dark ? '2A5B43' : NBE_COLORS.border },
    line: { color: dark ? '2A5B43' : NBE_COLORS.border, pt: 0 },
  });
  slide.addText(footerText, {
    x: 0.55,
    y: 7.02,
    w: 10.78,
    h: 0.32,
    fontFace: 'Cairo',
    fontSize: 9.5,
    color: dark ? 'A7F3D0' : NBE_COLORS.slate500,
    align: 'left',
  });
  slide.addText(`${String(slideNum).padStart(2, '0')} / ${total}`, {
    x: 11.48,
    y: 7.02,
    w: 1.3,
    h: 0.32,
    fontFace: 'Cairo',
    fontSize: 9.5,
    bold: true,
    color: dark ? NBE_COLORS.gold : NBE_COLORS.darkGreen,
    align: 'right',
  });
}

function addCardBoxEn(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  opts: {
    x: number;
    y: number;
    w: number;
    h: number;
    title: string;
    body: string;
    badge?: string;
    bg?: string;
    border?: string;
    titleColor?: string;
    bodyColor?: string;
    badgeColor?: string;
  }
) {
  slide.addShape(pptx.ShapeType.roundRect, {
    x: opts.x,
    y: opts.y,
    w: opts.w,
    h: opts.h,
    rectRadius: 0.1,
    fill: { color: opts.bg || NBE_COLORS.alabaster },
    line: { color: opts.border || NBE_COLORS.border, pt: 1 },
  });

  let titleY = opts.y + 0.14;
  if (opts.badge) {
    slide.addText(opts.badge, {
      x: opts.x + 0.14,
      y: opts.y + 0.12,
      w: opts.w - 0.28,
      h: 0.25,
      fontFace: 'Cairo',
      fontSize: 9.5,
      bold: true,
      color: opts.badgeColor || NBE_COLORS.leafGreen,
      align: 'left',
    });
    titleY = opts.y + 0.38;
  }

  slide.addText(opts.title, {
    x: opts.x + 0.14,
    y: titleY,
    w: opts.w - 0.28,
    h: 0.36,
    fontFace: 'Cairo',
    fontSize: 12,
    bold: true,
    color: opts.titleColor || NBE_COLORS.darkGreen,
    align: 'left',
    valign: 'top',
  });

  slide.addText(opts.body, {
    x: opts.x + 0.14,
    y: titleY + 0.38,
    w: opts.w - 0.28,
    h: Math.max(0.4, opts.h - (titleY - opts.y) - 0.46),
    fontFace: 'Cairo',
    fontSize: 10,
    color: opts.bodyColor || NBE_COLORS.slate700,
    align: 'left',
    valign: 'top',
  });
}

function buildExecutiveSlidesEn(pptx: PptxGenJS, whiteLogoData: string | null) {
  const total = DEMO_SLIDES_EN.length;

  // Slide 1: Cover
  {
    const meta = DEMO_SLIDES_EN[0];
    const slide = pptx.addSlide();
    slide.background = { color: NBE_COLORS.darkGreen };

    slide.addShape(pptx.ShapeType.roundRect, {
      x: 9.88,
      y: 0.45,
      w: 2.9,
      h: 2.2,
      rectRadius: 0.12,
      fill: { color: NBE_COLORS.deepForest },
      line: { color: NBE_COLORS.leafGreen, pt: 1.2 },
    });
    if (whiteLogoData) {
      slide.addImage({
        data: whiteLogoData,
        x: 10.23,
        y: 0.65,
        w: 2.2,
        h: 0.8,
        sizing: { type: 'contain', w: 2.2, h: 0.8 },
      });
    }
    slide.addText('Operational Risk Division\nNBE RCSA · 2026 Edition', {
      x: 9.98,
      y: 1.62,
      w: 2.7,
      h: 0.82,
      fontFace: 'Cairo',
      fontSize: 11,
      bold: true,
      color: NBE_COLORS.gold,
      align: 'center',
    });

    slide.addText('UPDATED EXECUTIVE BRIEFING · NON-TECHNICAL EDITION', {
      x: 0.55,
      y: 0.5,
      w: 9.05,
      h: 0.32,
      fontFace: 'Cairo',
      fontSize: 11.5,
      bold: true,
      color: NBE_COLORS.gold,
      align: 'left',
    });
    slide.addText(meta.title, {
      x: 0.55,
      y: 0.88,
      w: 9.05,
      h: 1.0,
      fontFace: 'Cairo',
      fontSize: 23,
      bold: true,
      color: NBE_COLORS.white,
      align: 'left',
    });
    slide.addText(meta.subtitle, {
      x: 0.55,
      y: 1.95,
      w: 9.05,
      h: 0.72,
      fontFace: 'Cairo',
      fontSize: 12,
      color: 'D1FAE5',
      align: 'left',
    });

    const stats = [
      { num: '29', unit: 'Official Columns', desc: 'Approved Bank Matrix (C to AE)' },
      { num: '84', unit: 'Basel Categories', desc: 'Verified L1 / L2 / L3 Taxonomy' },
      { num: '34', unit: 'ESG Criteria', desc: 'Central Bank of Egypt Catalogue' },
      { num: '16 MB', unit: 'Images & Files', desc: 'PDF · Word · Excel · PNG/JPG' },
    ];
    stats.forEach((st, i) => {
      const x = 0.55 + i * 3.08;
      slide.addShape(pptx.ShapeType.roundRect, {
        x,
        y: 3.0,
        w: 2.98,
        h: 1.48,
        rectRadius: 0.1,
        fill: { color: NBE_COLORS.deepForest },
        line: { color: NBE_COLORS.leafGreen, pt: 1 },
      });
      slide.addText(st.num, {
        x: x + 0.15,
        y: 3.12,
        w: 2.68,
        h: 0.48,
        fontFace: 'Cairo',
        fontSize: 23,
        bold: true,
        color: NBE_COLORS.gold,
        align: 'left',
      });
      slide.addText(`${st.unit}\n${st.desc}`, {
        x: x + 0.15,
        y: 3.62,
        w: 2.68,
        h: 0.74,
        fontFace: 'Cairo',
        fontSize: 10.5,
        color: NBE_COLORS.white,
        align: 'left',
      });
    });

    const highlights = [
      {
        title: 'NBE 6-Chart Visual Dashboard',
        body: '5 headline KPIs, 6 rich analytics charts (ESG, Controls, NFI), 5×5 heatmap, and Light/Dark + AR/EN switching.',
      },
      {
        title: 'Data Entry, File Delete & DB Console',
        body: 'Dedicated workspace to enter risks, controls, plans, and incidents directly, remove outdated files, and edit draft records.',
      },
      {
        title: '1:1 Official Report Parity',
        body: 'Live preview matches the approved green NBE committee report layout and standardized English column codes.',
      },
    ];
    highlights.forEach((h, i) => {
      const x = 0.55 + i * 4.135;
      addCardBoxEn(pptx, slide, {
        x,
        y: 4.78,
        w: 3.96,
        h: 1.85,
        title: h.title,
        body: h.body,
        bg: '0D4229',
        border: NBE_COLORS.leafGreen,
        titleColor: NBE_COLORS.gold,
        bodyColor: 'E2F7EC',
      });
    });

    addExecutiveFooterEn(
      pptx,
      slide,
      'NBE Operational Risk & Control Self-Assessment Platform (RCSA) · Updated Executive Briefing',
      1,
      total,
      true
    );
  }

  // Slide 2: Before vs After
  {
    const meta = DEMO_SLIDES_EN[1];
    const slide = pptx.addSlide();
    addExecutiveHeaderEn(pptx, slide, { ...meta, total });

    addCardBoxEn(pptx, slide, {
      x: 0.55,
      y: 1.5,
      w: 5.98,
      h: 5.2,
      badge: 'Previous Manual Process',
      badgeColor: NBE_COLORS.roseText,
      title: 'Scattered Spreadsheets & Manual Consolidation',
      body:
        '• Formula Drift Risk: Any accidental edit to a spreadsheet cell could silently distort a risk rating.\n\n' +
        '• Hard-to-Parse Scanned Tables: Extracting risks from screenshots and policy scans required manual retyping.\n\n' +
        '• Lost Change History: Emailing workbook drafts obscured who changed what and why.\n\n' +
        '• Slow Report Assembly: Building 5×5 heatmaps and matching the official template took days.',
      bg: NBE_COLORS.roseBg,
      border: NBE_COLORS.roseBorder,
      titleColor: NBE_COLORS.roseText,
    });

    addCardBoxEn(pptx, slide, {
      x: 6.8,
      y: 1.5,
      w: 5.98,
      h: 5.2,
      badge: 'Updated NBE Platform',
      badgeColor: NBE_COLORS.leafGreen,
      title: 'Centralized NBE RCSA Platform',
      body:
        '• Standardized Banking Formulas: 100% deterministic calculation of Inherent Loss, Controls, Residual Loss, and Key Risk.\n\n' +
        '• Multimodal Reading + Direct Entry: Upload spreadsheets, PDFs, or screenshots (up to 16 MB), or enter/edit records directly.\n\n' +
        '• Rule-Guarded Assistant: Explains policies simply and prevents unsupported edits to derived ratings.\n\n' +
        '• 1:1 Official Preview & Export: Instant Light/Dark + AR/EN UI with official NBE Excel and green PDF output.',
      bg: NBE_COLORS.emeraldBg,
      border: NBE_COLORS.emeraldBorder,
      titleColor: NBE_COLORS.darkGreen,
    });

    addExecutiveFooterEn(pptx, slide, 'Seamless transition from existing department files to the official NBE workbook', 2, total);
  }

  // Slide 3: 5-step Workflow
  {
    const meta = DEMO_SLIDES_EN[2];
    const slide = pptx.addSlide();
    addExecutiveHeaderEn(pptx, slide, { ...meta, total });

    const steps = [
      { n: '01', role: 'Maker', t: 'Select Unit & Source', d: 'Start from new documents/images, continue an approved baseline, or enter structured records directly.' },
      { n: '02', role: 'Assistant + Maker', t: 'Extract & Review', d: 'Read policy PDFs and table screenshots, review evidence-backed suggestions, or edit records in Data Manager.' },
      { n: '03', role: 'Bank Rules Engine', t: 'Controls, NFI & Score', d: 'Automatically score Inherent EAL, 3×3 RRF reduction, NFI dimensions, CBE ESG tags, and Key Risk.' },
      { n: '04', role: 'Checker', t: 'Independent Review', d: 'Compare original vs. edited cells and remediation plans, then approve or return with written feedback.' },
      { n: '05', role: 'Outputs & Audit', t: 'Lock & Export 1:1', d: 'Freeze the approved historical cycle with 1:1 official report preview and Excel/PDF export.' },
    ];
    steps.forEach((s, i) => {
      const w = 2.3;
      const gap = 0.18;
      const x = 0.55 + i * (w + gap);
      addCardBoxEn(pptx, slide, {
        x,
        y: 1.55,
        w,
        h: 4.15,
        badge: `${s.n} · ${s.role}`,
        badgeColor: NBE_COLORS.leafGreen,
        title: s.t,
        body: s.d,
        bg: NBE_COLORS.alabaster,
        border: NBE_COLORS.border,
      });
    });

    addCardBoxEn(pptx, slide, {
      x: 0.55,
      y: 5.9,
      w: 12.23,
      h: 0.85,
      title: 'Core Governance Rule: DRAFT → IN_REVIEW → APPROVED (Historically Locked)',
      body: 'Approved versions cannot be modified or deleted. Future updates always open in an isolated new draft while keeping the baseline intact.',
      bg: NBE_COLORS.darkGreen,
      border: NBE_COLORS.leafGreen,
      titleColor: NBE_COLORS.gold,
      bodyColor: NBE_COLORS.white,
    });

    addExecutiveFooterEn(pptx, slide, 'End-to-end governed workflow preventing incomplete or uncalculated exports', 3, total);
  }

  // Slide 4: 4 Governance Roles
  {
    const meta = DEMO_SLIDES_EN[3];
    const slide = pptx.addSlide();
    addExecutiveHeaderEn(pptx, slide, { ...meta, total });

    ROLE_MATRIX_SUMMARY_EN.forEach((role, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const x = col === 0 ? 0.55 : 6.8;
      const y = row === 0 ? 1.5 : 4.22;
      addCardBoxEn(pptx, slide, {
        x,
        y,
        w: 5.98,
        h: 2.52,
        badge: `${role.roleEn} · ${role.employeeId} (${role.demoUser})`,
        badgeColor: NBE_COLORS.leafGreen,
        title: `${role.roleAr} — Scope: ${role.scope}`,
        body:
          role.permissions.map((p) => `✓ ${p}`).join('\n') +
          `\n\nGovernance Guard: ${role.restriction}`,
        bg: NBE_COLORS.alabaster,
        border: NBE_COLORS.border,
      });
    });

    addExecutiveFooterEn(pptx, slide, 'Strict segregation of duties across Makers, Checkers, Auditors, and Risk Admins', 4, total);
  }

  // Slide 5: Executive Dashboard (5 KPIs & 6 Visual Charts)
  {
    const meta = DEMO_SLIDES_EN[4];
    const slide = pptx.addSlide();
    addExecutiveHeaderEn(pptx, slide, { ...meta, total });

    const kpis = [
      'Corrective Actions\nMandatory Remediation Plans',
      'Total Controls\nMapped Control Inventory',
      'Key Risks\nResidual or NFI >= High',
      'Total Risks\nObserved Across Units',
      'Risk Profiles\nDistinct Process Categories',
    ];
    kpis.forEach((k, i) => {
      const w = 2.3;
      const gap = 0.18;
      const x = 0.55 + i * (w + gap);
      addCardBoxEn(pptx, slide, {
        x,
        y: 1.5,
        w,
        h: 1.55,
        badge: `KPI 0${i + 1}`,
        title: k.split('\n')[0],
        body: k.split('\n')[1],
        bg: NBE_COLORS.alabaster,
        border: NBE_COLORS.border,
      });
    });

    addCardBoxEn(pptx, slide, {
      x: 0.55,
      y: 3.25,
      w: 7.58,
      h: 3.45,
      badge: '6 Interactive NBE Analytics Charts',
      title: 'Control Method · ESG Risks · Control Rating · NFI · Overall Control · Control Types',
      body:
        '• Donut Charts: Control Method (Automated / Semi-Auto / Manual), Sustainability ESG Risks (E/S/G), and Control Effectiveness Rating (Effective / Needs Development / No Controls).\n\n' +
        '• Horizontal Bar Charts: Non-Financial Impact across the 4 NBE dimensions, Overall Control Effectiveness (4 Tiers), and Control Types (Preventive / Detective / Corrective).\n\n' +
        '• 5×5 Inherent vs. Residual Heatmap + Instant Light/Dark & AR/EN switching.',
      bg: NBE_COLORS.white,
      border: NBE_COLORS.leafGreen,
    });

    addCardBoxEn(pptx, slide, {
      x: 8.38,
      y: 3.25,
      w: 4.4,
      h: 3.45,
      badge: 'Historical Loss Calibration',
      badgeColor: NBE_COLORS.amberText,
      title: 'Instant Estimation Gap Alerts',
      body:
        'Automatically benchmarks each unit’s estimated annual exposure against verified historical loss incidents.\n\n' +
        'Whenever an estimate falls below 75% of historical net losses, a clear warning alerts reviewers before approval.',
      bg: NBE_COLORS.amberBg,
      border: NBE_COLORS.amberBorder,
      titleColor: NBE_COLORS.amberText,
    });

    addExecutiveFooterEn(pptx, slide, 'Executive analytics tailored to NBE operational risk governance standards', 5, total);
  }

  // Slide 6: 3 Sources + Data Entry & DB Manager
  {
    const meta = DEMO_SLIDES_EN[5];
    const slide = pptx.addSlide();
    addExecutiveHeaderEn(pptx, slide, { ...meta, total });

    const sources = [
      {
        badge: 'Option 1',
        t: 'New Documents & Screenshots',
        b: 'Upload policy PDFs, Excel, Word, or table images (up to 16 MB) to generate a fresh draft from scratch.',
      },
      {
        badge: 'Option 2',
        t: 'Continue Cycle or Dual Source',
        b: 'Clone the latest approved cycle into an editable draft, or combine it with new audit & incident reports.',
      },
      {
        badge: 'Option 3 · New in 2026',
        t: 'Data Entry, File Delete & DB Console',
        b: 'Directly add risks, controls, action plans, incidents & units, delete obsolete files, and edit unlocked database records.',
      },
    ];
    sources.forEach((src, i) => {
      const x = 0.55 + i * 4.15;
      addCardBoxEn(pptx, slide, {
        x,
        y: 1.52,
        w: 3.92,
        h: 3.1,
        badge: src.badge,
        title: src.t,
        body: src.b,
        bg: i === 2 ? NBE_COLORS.emeraldBg : NBE_COLORS.white,
        border: i === 2 ? NBE_COLORS.leafGreen : NBE_COLORS.border,
      });
    });

    const wiz = [
      '1. Unit & Source',
      '2. Upload / Delete Files',
      '3. Data Entry & Edits',
      '4. Complete Missing Fields',
      '5. Auto Scoring',
      '6. 29-Col Matrix',
    ];
    addCardBoxEn(pptx, slide, {
      x: 0.55,
      y: 4.88,
      w: 12.23,
      h: 1.82,
      badge: 'Guided 6-Step Wizard + Governed Database Console',
      badgeColor: NBE_COLORS.gold,
      title: wiz.join('  ▶  '),
      body: 'Every upload, file deletion, direct risk/control entry, and draft update is validated against unit permissions, preserves approved locks, and writes to the Audit Trail.',
      bg: NBE_COLORS.darkGreen,
      border: NBE_COLORS.leafGreen,
      titleColor: NBE_COLORS.white,
      bodyColor: 'D1FAE5',
    });

    addExecutiveFooterEn(pptx, slide, 'Total flexibility across guided extraction and direct structured data entry', 6, total);
  }

  // Slide 7: Smart Assistant + Images + Rule Guards
  {
    const meta = DEMO_SLIDES_EN[6];
    const slide = pptx.addSlide();
    addExecutiveHeaderEn(pptx, slide, { ...meta, total });

    addCardBoxEn(pptx, slide, {
      x: 0.55,
      y: 1.5,
      w: 3.93,
      h: 5.2,
      badge: '1 · Documents & Images',
      title: 'Accepts Images & Scans (up to 16 MB)',
      body:
        '• Supports screenshots and photos (PNG · JPG · WebP) alongside PDF, Word, Excel, and PowerPoint.\n\n' +
        '• Accurately extracts structured tables from scanned files directly into assessment rows.\n\n' +
        '• Immediately flags low-clarity scans for targeted human verification.',
      bg: NBE_COLORS.white,
      border: NBE_COLORS.border,
    });

    addCardBoxEn(pptx, slide, {
      x: 4.7,
      y: 1.5,
      w: 3.93,
      h: 5.2,
      badge: '2 · Clear Banking Dialogue',
      title: 'Direct Answers Grounded in Files',
      body:
        '• Answers policy questions in concise, plain banking language without overwhelming table clutter.\n\n' +
        '• Cites the exact supporting document and page reference naturally.\n\n' +
        '• Two tuned modes: Fast Mode for Q&A and Accurate Mode for full row extraction.',
      bg: NBE_COLORS.emeraldBg,
      border: NBE_COLORS.emeraldBorder,
    });

    addCardBoxEn(pptx, slide, {
      x: 8.85,
      y: 1.5,
      w: 3.93,
      h: 5.2,
      badge: '3 · Rule Guards & Learning',
      badgeColor: NBE_COLORS.gold,
      title: 'Checks Rules & Dependencies First',
      body:
        '• Rule Validation: Blocks unsupported overrides (such as Residual-only Key Risk rules) unless evidence is provided.\n\n' +
        '• Dependency Integrity: Prompts to adjust root inputs (impact or control) first, then recalculates automatically.\n\n' +
        '• Learns continuously from accepted staff edits.',
      bg: NBE_COLORS.darkGreen,
      border: NBE_COLORS.leafGreen,
      titleColor: NBE_COLORS.gold,
      bodyColor: NBE_COLORS.white,
    });

    addExecutiveFooterEn(pptx, slide, 'Helpful assistant respecting NBE rules—human staff always hold final authority', 7, total);
  }

  // Slide 8: Deterministic Bank Rules
  {
    const meta = DEMO_SLIDES_EN[7];
    const slide = pptx.addSlide();
    addExecutiveHeaderEn(pptx, slide, { ...meta, total });

    const phases = [
      {
        badge: 'Stage 1 · Inherent Risk',
        t: 'Expected Annual Loss (EAL)',
        b: 'Inherent EAL = Financial Impact × Annual Frequency\n\nAutomatically mapped onto the 5×5 matrix (L to C) using official NBE EGP bands.',
      },
      {
        badge: 'Stage 2 · 3×3 Controls Matrix',
        t: 'Highest Eligible Reduction (MAX RRF)',
        b: 'Design efficiency × Execution compliance sets the reduction factor using only the highest implemented control.\n\nStrict rule: Proposed future controls get 0% credit.',
      },
      {
        badge: 'Stage 3 · Residual Risk',
        t: 'Residual Exposure & Rating',
        b: 'Residual Loss = Inherent EAL × (1 − MAX RRF)\n\nWhen residual risk exceeds bank tolerance, a corrective Action Plan becomes mandatory.',
      },
    ];
    phases.forEach((p, i) => {
      const x = 0.55 + i * 4.15;
      addCardBoxEn(pptx, slide, {
        x,
        y: 1.5,
        w: 3.92,
        h: 3.25,
        badge: p.badge,
        title: p.t,
        body: p.b,
        bg: NBE_COLORS.white,
        border: NBE_COLORS.border,
      });
    });

    const ex = [
      { l: '1. Inputs', v: '200,000 EGP × 3 events/yr', bg: '0D4229', c: NBE_COLORS.white },
      { l: '2. Inherent EAL', v: '600,000 EGP / year', bg: '0D4229', c: NBE_COLORS.gold },
      { l: '3. Implemented Control', v: 'Semi-Auto Preventive = 90% RRF', bg: '0D4229', c: NBE_COLORS.white },
      { l: '4. Residual Loss', v: '60,000 EGP / year only', bg: NBE_COLORS.leafGreen, c: NBE_COLORS.white },
    ];
    ex.forEach((item, i) => {
      const x = 0.55 + i * 3.09;
      addCardBoxEn(pptx, slide, {
        x,
        y: 5.0,
        w: 2.95,
        h: 1.7,
        badge: item.l,
        badgeColor: 'A7F3D0',
        title: item.v,
        body: i === 3 ? '100% standardized output' : 'Official NBE formula',
        bg: item.bg,
        border: NBE_COLORS.gold,
        titleColor: item.c,
        bodyColor: 'D1FAE5',
      });
    });

    addExecutiveFooterEn(pptx, slide, 'Any input or control update automatically recalculates downstream figures', 8, total);
  }

  // Slide 9: NFI, ESG & Key Risk
  {
    const meta = DEMO_SLIDES_EN[8];
    const slide = pptx.addSlide();
    addExecutiveHeaderEn(pptx, slide, { ...meta, total });

    addCardBoxEn(pptx, slide, {
      x: 0.55,
      y: 1.5,
      w: 3.93,
      h: 5.2,
      badge: '1 · Bank Slide 4 Matrix',
      title: 'Non-Financial Impact (NFI · 4×5)',
      body:
        'Scored 1 to 5 (plus "-" Not Applicable with rationale) across four dimensions:\n\n' +
        '• Service Delivery & Operations\n' +
        '• Reputation & Customers\n' +
        '• Regulatory & Central Bank\n' +
        '• Legal & Compliance\n\n' +
        'Worst-Case Prudence: Final NFI equals the highest active dimension rating.',
      bg: NBE_COLORS.white,
      border: NBE_COLORS.border,
    });

    addCardBoxEn(pptx, slide, {
      x: 4.7,
      y: 1.5,
      w: 3.93,
      h: 5.2,
      badge: '2 · CBE Sustainability Catalogue',
      title: 'ESG Operational Risk (34 Cases)',
      body:
        'Links each risk to its sustainability driver and official CBE reference case:\n\n' +
        '• Environmental (E): Climate, physical hazards, resource efficiency.\n\n' +
        '• Social (S): Customer rights, inclusion, workforce safety.\n\n' +
        '• Governance (G): Transparency, conduct, anti-fraud, compliance.',
      bg: NBE_COLORS.alabaster,
      border: NBE_COLORS.border,
    });

    addCardBoxEn(pptx, slide, {
      x: 8.85,
      y: 1.5,
      w: 3.93,
      h: 5.2,
      badge: '3 · Strict Key Risk Calibration',
      badgeColor: NBE_COLORS.gold,
      title: 'Key Risk: Residual Only',
      body:
        'Key Risk is NEVER triggered solely by pre-control Inherent ratings.\n\n' +
        'It flags "Yes" strictly when:\n\n' +
        '1) Residual Financial Rating (after controls) = H, VH, or C\n\n' +
        '2) OR any NFI dimension = H, VH, or C\n\n' +
        'Enforced identically across calculations and the assistant.',
      bg: NBE_COLORS.darkGreen,
      border: NBE_COLORS.leafGreen,
      titleColor: NBE_COLORS.gold,
      bodyColor: NBE_COLORS.white,
    });

    addExecutiveFooterEn(pptx, slide, 'Full compliance with NBE operational risk reviewers and CBE directives', 9, total);
  }

  // Slide 10: 29-Col Matrix & Source Badges
  {
    const meta = DEMO_SLIDES_EN[9];
    const slide = pptx.addSlide();
    addExecutiveHeaderEn(pptx, slide, { ...meta, total });

    const badges = [
      { t: 'Original Baseline', d: 'Imported from approved workbook or prior cycle.', bg: 'F1F5F9', bd: 'CBD5E1', tc: NBE_COLORS.slate900 },
      { t: 'Smart Proposal', d: 'Extracted from uploaded policies or scans upon acceptance.', bg: NBE_COLORS.amberBg, bd: NBE_COLORS.amberBorder, tc: NBE_COLORS.amberText },
      { t: 'Draft Edit', d: 'Modified by the Maker/Admin and highlighted for Checker.', bg: NBE_COLORS.skyBg, bd: NBE_COLORS.skyBorder, tc: NBE_COLORS.skyText },
      { t: 'Auto-Calculated', d: 'Computed automatically by verified banking formulas.', bg: NBE_COLORS.emeraldBg, bd: NBE_COLORS.emeraldBorder, tc: NBE_COLORS.leafGreen },
      { t: 'Final Approved', d: 'Locked permanently upon independent Checker sign-off.', bg: NBE_COLORS.darkGreen, bd: NBE_COLORS.darkGreen, tc: NBE_COLORS.white },
    ];
    badges.forEach((b, i) => {
      const w = 2.3;
      const gap = 0.18;
      const x = 0.55 + i * (w + gap);
      addCardBoxEn(pptx, slide, {
        x,
        y: 1.55,
        w,
        h: 2.55,
        badge: `Provenance #${i + 1}`,
        badgeColor: i === 4 ? NBE_COLORS.gold : NBE_COLORS.leafGreen,
        title: b.t,
        body: b.d,
        bg: b.bg,
        border: b.bd,
        titleColor: b.tc,
        bodyColor: i === 4 ? 'E2F7EC' : NBE_COLORS.slate700,
      });
    });

    addCardBoxEn(pptx, slide, {
      x: 0.55,
      y: 4.4,
      w: 5.98,
      h: 2.3,
      title: 'Stale-Calculation Export Protection',
      body: 'If staff edit any financial driver or control efficiency on a scored row, it switches to "Pending Recalculation" and blocks submission/export until updated.',
      bg: NBE_COLORS.alabaster,
      border: NBE_COLORS.border,
    });

    addCardBoxEn(pptx, slide, {
      x: 6.8,
      y: 4.4,
      w: 5.98,
      h: 2.3,
      title: 'Flexible "Other" Entry Across Lists',
      body: 'All key dropdown menus (Basel taxonomy, control type, implementation status, NFI, and ESG) support custom "Other" text entry for emerging scenarios.',
      bg: NBE_COLORS.alabaster,
      border: NBE_COLORS.border,
    });

    addExecutiveFooterEn(pptx, slide, 'Full 29-column (C–AE) matrix with complete cell-level data lineage', 10, total);
  }

  // Slide 11: Reviews, Units & Audit Trail
  {
    const meta = DEMO_SLIDES_EN[10];
    const slide = pptx.addSlide();
    addExecutiveHeaderEn(pptx, slide, { ...meta, total });

    const cols = [
      {
        t: '1. Checker Review Queue',
        b: '• Centralized list of submitted drafts organized by business unit.\n\n• Side-by-side comparison highlighting every edited or AI-suggested cell.\n\n• Mandatory written explanation whenever returning a draft to the Maker.',
      },
      {
        t: '2. Business Units & History',
        b: '• Dedicated overview of every NBE unit (Syndicated Loans, Accounts, POS).\n\n• Version timeline showing creator, modifier, and approval timestamps.\n\n• Non-destructive historical comparison across assessment cycles.',
      },
      {
        t: '3. Comprehensive Audit Trail',
        b: '• Immediate recording of creations, edits, file uploads/deletions, recalculations, and approvals.\n\n• Captures before/after JSON snapshots for every modified field.\n\n• Real-time search and filtering for Internal Audit inspection.',
      },
    ];
    cols.forEach((c, i) => {
      const x = 0.55 + i * 4.15;
      addCardBoxEn(pptx, slide, {
        x,
        y: 1.55,
        w: 3.92,
        h: 5.15,
        title: c.t,
        body: c.b,
        bg: NBE_COLORS.white,
        border: NBE_COLORS.border,
      });
    });

    addExecutiveFooterEn(pptx, slide, 'Approved versions remain permanently preserved in institutional memory', 11, total);
  }

  // Slide 12: 1:1 Official Reports & Light/Dark + Bilingual UX
  {
    const meta = DEMO_SLIDES_EN[11];
    const slide = pptx.addSlide();
    addExecutiveHeaderEn(pptx, slide, { ...meta, total });

    addCardBoxEn(pptx, slide, {
      x: 0.55,
      y: 1.5,
      w: 3.93,
      h: 5.2,
      badge: '1 · 1:1 Green Official Report',
      title: 'Exact Preview Parity with Excel & PDF',
      body:
        '• Live preview renders with the exact colors, typography, and layout of the official green NBE PDF.\n\n' +
        '• Standardized English codes remain crisp and accurate in their official columns.\n\n' +
        '• One-click export to the 29-column (C–AE) bank Excel workbook.',
      bg: NBE_COLORS.emeraldBg,
      border: NBE_COLORS.leafGreen,
    });

    addCardBoxEn(pptx, slide, {
      x: 4.7,
      y: 1.5,
      w: 3.93,
      h: 5.2,
      badge: '2 · Theme & Language Controls',
      title: 'Instant Light/Dark & AR/EN Switching',
      body:
        '• Always-visible top bar toggles smoothly between bright Light Mode and refined Dark Mode.\n\n' +
        '• Seamless Arabic (RTL) and English (LTR) switching across every page and presentation deck.\n\n' +
        '• User display preferences persist automatically.',
      bg: NBE_COLORS.white,
      border: NBE_COLORS.border,
    });

    addCardBoxEn(pptx, slide, {
      x: 8.85,
      y: 1.5,
      w: 3.93,
      h: 5.2,
      badge: '3 · Guided (?) Tooltips',
      title: 'Calm Workspace & Instant Glossary',
      body:
        '• Reduced visual clutter with fields ordered to match reviewer priorities.\n\n' +
        '• Hover (?) icons explain banking terms (EAL, RRF, NFI, Key Risk) inline.\n\n' +
        '• Zero technical jargon in front-line workflows.',
      bg: NBE_COLORS.alabaster,
      border: NBE_COLORS.border,
    });

    addExecutiveFooterEn(pptx, slide, '100% official output parity paired with intuitive bilingual usability', 12, total);
  }

  // Slide 13: 10-Minute Live Demo Walkthrough
  {
    const meta = DEMO_SLIDES_EN[12];
    const slide = pptx.addSlide();
    addExecutiveHeaderEn(pptx, slide, { ...meta, total });

    addCardBoxEn(pptx, slide, {
      x: 0.55,
      y: 1.5,
      w: 7.33,
      h: 5.2,
      badge: '10-Minute Live Demo Agenda',
      title: 'Step-by-Step Walkthrough with Official Demo Accounts (Pass: NBE@2026!)',
      body:
        '• Mins 1–2 · Tarek Radwan (EMP-9009 · Risk Admin):\n' +
        '  Explore the 5-KPI & 6-chart dashboard, 5×5 heatmap, and instant Light/Dark + AR/EN switching.\n\n' +
        '• Mins 3–5 · Ahmed Mahmoud (EMP-1001 · Maker):\n' +
        '  Use Data Entry & File Manager to add a risk or delete a test file, and upload a table image to the assistant.\n\n' +
        '• Mins 6–8 · 29-Column Matrix:\n' +
        '  Edit a control or NFI rating, run auto-scoring, and open the 1:1 official report preview.\n\n' +
        '• Mins 9–10 · Sara Ibrahim (EMP-2002) & Hoda Samy (EMP-8008):\n' +
        '  Perform independent Checker sign-off, then verify every before/after record in the Audit Trail.',
      bg: NBE_COLORS.white,
      border: NBE_COLORS.border,
    });

    addCardBoxEn(pptx, slide, {
      x: 8.13,
      y: 1.5,
      w: 4.65,
      h: 5.2,
      badge: 'Top Reviewer Q&A',
      badgeColor: NBE_COLORS.gold,
      title: 'Quality & Governance Summary',
      body:
        'Q: Can the assistant bypass bank rules or approve figures?\n' +
        'A: No—it proposes with citations, blocks unsupported rule overrides, and leaves approval to Checkers.\n\n' +
        'Q: Does the preview match the official report 1:1?\n' +
        'A: Yes—identical green styling and standardized English values.\n\n' +
        'Q: Are approved cycles protected from edits or deletion?\n' +
        'A: Yes—permanently locked across the entire platform and Data Manager.',
      bg: NBE_COLORS.darkGreen,
      border: NBE_COLORS.leafGreen,
      titleColor: NBE_COLORS.gold,
      bodyColor: NBE_COLORS.white,
    });

    addExecutiveFooterEn(pptx, slide, 'Thank You · NBE RCSA Platform Team (Updated 2026 Edition)', 13, total);
  }
}

function buildMethodologySlides(pptx: PptxGenJS, whiteLogoData: string | null, lang: PptxDeckLang = 'en') {
  const isAr = lang === 'ar';
  const slidesList = isAr ? METHODOLOGY_SLIDES_AR : METHODOLOGY_SLIDES;
  const bandsTable = isAr ? FINANCIAL_BANDS_TABLE_AR : FINANCIAL_BANDS_TABLE;
  const rrfRows = isAr ? RRF_MATRIX_ROWS_AR : RRF_MATRIX_ROWS;
  const milestones = isAr ? MODEL_EVOLUTION_MILESTONES_AR : MODEL_EVOLUTION_MILESTONES;
  const references = isAr ? METHODOLOGY_REFERENCES_AR : METHODOLOGY_REFERENCES;
  const total = slidesList.length;
  const textAlign = isAr ? 'right' : 'left';

  slidesList.forEach((meta, idx) => {
    const slide = pptx.addSlide();
    const isCover = idx === 0;

    if (isCover) {
      slide.background = { color: NBE_COLORS.darkGreen };
      if (whiteLogoData) {
        slide.addImage({
          data: whiteLogoData,
          x: isAr ? 10.48 : 0.65,
          y: 0.5,
          w: 2.2,
          h: 0.75,
          sizing: { type: 'contain', w: 2.2, h: 0.75 },
        });
      }
      slide.addText(meta.section.toUpperCase(), {
        x: 0.65,
        y: 1.4,
        w: 12.0,
        h: 0.3,
        fontFace: 'Cairo',
        fontSize: 11,
        bold: true,
        color: NBE_COLORS.gold,
        align: textAlign,
        rtlMode: isAr,
      });
      slide.addText(meta.title, {
        x: 0.65,
        y: 1.75,
        w: 12.0,
        h: 0.95,
        fontFace: 'Cairo',
        fontSize: 23,
        bold: true,
        color: NBE_COLORS.white,
        align: textAlign,
        rtlMode: isAr,
      });
      slide.addText(meta.subtitle, {
        x: 0.65,
        y: 2.8,
        w: 12.0,
        h: 0.7,
        fontFace: 'Cairo',
        fontSize: 12,
        color: 'D1FAE5',
        align: textAlign,
        rtlMode: isAr,
      });
      slide.addShape(pptx.ShapeType.roundRect, {
        x: 0.65,
        y: 3.85,
        w: 12.0,
        h: 2.55,
        rectRadius: 0.1,
        fill: { color: NBE_COLORS.deepForest },
        line: { color: NBE_COLORS.leafGreen, pt: 1 },
      });
      const coverBoxText = isAr
        ? `السؤال المعماري الجوهري: ${meta.keyQuestion}\n\n${meta.keyAnswer}\n\nملاحظات العرض: ${meta.presenterNotes}`
        : `Core Architecture Question: ${meta.keyQuestion}\n\n${meta.keyAnswer}\n\nPresenter Context: ${meta.presenterNotes}`;
      slide.addText(coverBoxText, {
        x: 0.85,
        y: 4.02,
        w: 11.6,
        h: 2.2,
        fontFace: 'Cairo',
        fontSize: 11,
        color: NBE_COLORS.white,
        valign: 'top',
        align: textAlign,
        rtlMode: isAr,
      });
      slide.addText(
        isAr
          ? `منصة RCSA بالبنك الأهلي المصري · المنهجية الكمية والنماذج (${meta.indexLabel} / ${total})`
          : `NBE RCSA Platform · Quantitative Methodology & Models (${meta.indexLabel} / ${total})`,
        {
          x: 0.65,
          y: 7.0,
          w: 12.0,
          h: 0.3,
          fontFace: 'Cairo',
          fontSize: 9.5,
          color: NBE_COLORS.gold,
          align: textAlign,
          rtlMode: isAr,
        }
      );
      return;
    }

    slide.background = { color: NBE_COLORS.white };
    slide.addShape(pptx.ShapeType.rect, {
      x: 0,
      y: 0,
      w: 13.333,
      h: 0.09,
      fill: { color: NBE_COLORS.darkGreen },
      line: { color: NBE_COLORS.darkGreen, pt: 0 },
    });
    slide.addText(`${meta.indexLabel} / ${total}  ·  ${meta.section}`, {
      x: 0.6,
      y: 0.22,
      w: 12.1,
      h: 0.28,
      fontFace: 'Cairo',
      fontSize: 10.5,
      bold: true,
      color: NBE_COLORS.leafGreen,
      align: textAlign,
      rtlMode: isAr,
    });
    slide.addText(meta.title, {
      x: 0.6,
      y: 0.5,
      w: 12.1,
      h: 0.45,
      fontFace: 'Cairo',
      fontSize: 18,
      bold: true,
      color: NBE_COLORS.darkGreen,
      align: textAlign,
      rtlMode: isAr,
    });
    slide.addText(meta.subtitle, {
      x: 0.6,
      y: 0.98,
      w: 12.1,
      h: 0.36,
      fontFace: 'Cairo',
      fontSize: 10.8,
      color: NBE_COLORS.slate500,
      align: textAlign,
      rtlMode: isAr,
    });
    slide.addShape(pptx.ShapeType.rect, {
      x: 0.6,
      y: 1.38,
      w: 12.13,
      h: 0.015,
      fill: { color: NBE_COLORS.border },
      line: { color: NBE_COLORS.border, pt: 0 },
    });

    if (meta.layout === 'phase2a_financial') {
      const headerRow: PptxGenJS.TableRow = isAr
        ? [
            { text: 'المرتكز (جم)', options: { bold: true, color: NBE_COLORS.white, fill: { color: NBE_COLORS.darkGreen }, align: 'right' as const } },
            { text: 'النطاق المالي الرسمي', options: { bold: true, color: NBE_COLORS.white, fill: { color: NBE_COLORS.darkGreen }, align: 'right' as const } },
            { text: 'التصنيف', options: { bold: true, color: NBE_COLORS.white, fill: { color: NBE_COLORS.darkGreen }, align: 'right' as const } },
            { text: 'الرمز', options: { bold: true, color: NBE_COLORS.white, fill: { color: NBE_COLORS.darkGreen }, align: 'center' as const } },
          ]
        : [
            { text: 'Band Code', options: { bold: true, color: NBE_COLORS.white, fill: { color: NBE_COLORS.darkGreen } } },
            { text: 'Rating Label', options: { bold: true, color: NBE_COLORS.white, fill: { color: NBE_COLORS.darkGreen } } },
            { text: 'Official EGP Range', options: { bold: true, color: NBE_COLORS.white, fill: { color: NBE_COLORS.darkGreen } } },
            { text: 'EI880:EI884 Anchor (EGP)', options: { bold: true, color: NBE_COLORS.white, fill: { color: NBE_COLORS.darkGreen } } },
          ];
      const bodyRows: PptxGenJS.TableRow[] = bandsTable.map((b: any): PptxGenJS.TableRow =>
        isAr
          ? [
              { text: b.anchorEgp, options: { bold: true, align: 'right' as const } },
              { text: b.rangeAr, options: { align: 'right' as const } },
              { text: b.labelAr, options: { align: 'right' as const } },
              { text: b.code, options: { bold: true, color: NBE_COLORS.leafGreen, align: 'center' as const } },
            ]
          : [
              { text: b.code, options: { bold: true, color: NBE_COLORS.leafGreen } },
              { text: b.labelEn },
              { text: b.rangeEn },
              { text: b.anchorEgp, options: { bold: true } },
            ]
      );
      const rows: PptxGenJS.TableRow[] = [headerRow, ...bodyRows];
      slide.addTable(rows, {
        x: 0.6,
        y: 1.65,
        w: 12.13,
        rowH: 0.5,
        fontFace: 'Cairo',
        fontSize: 11,
        border: { pt: 1, color: NBE_COLORS.border },
      });
      slide.addShape(pptx.ShapeType.roundRect, {
        x: 0.6,
        y: 4.9,
        w: 12.13,
        h: 1.65,
        rectRadius: 0.08,
        fill: { color: NBE_COLORS.alabaster },
        line: { color: NBE_COLORS.border, pt: 1 },
      });
      slide.addText(meta.presenterNotes, {
        x: 0.8,
        y: 5.05,
        w: 11.73,
        h: 1.35,
        fontFace: 'Cairo',
        fontSize: 11.5,
        color: NBE_COLORS.slate700,
        align: textAlign,
        rtlMode: isAr,
      });
    } else if (meta.layout === 'phase2b_controls') {
      const headerRow: PptxGenJS.TableRow = isAr
        ? [
            { text: 'تصحيحي RRF', options: { bold: true, color: NBE_COLORS.white, fill: { color: NBE_COLORS.darkGreen }, align: 'center' as const } },
            { text: 'كاشف RRF', options: { bold: true, color: NBE_COLORS.white, fill: { color: NBE_COLORS.darkGreen }, align: 'center' as const } },
            { text: 'وقائي RRF', options: { bold: true, color: NBE_COLORS.white, fill: { color: NBE_COLORS.darkGreen }, align: 'center' as const } },
            { text: 'آلية الضابط الرقابي', options: { bold: true, color: NBE_COLORS.white, fill: { color: NBE_COLORS.darkGreen }, align: 'right' as const } },
          ]
        : [
            { text: 'Control Method', options: { bold: true, color: NBE_COLORS.white, fill: { color: NBE_COLORS.darkGreen } } },
            { text: 'Preventive RRF', options: { bold: true, color: NBE_COLORS.white, fill: { color: NBE_COLORS.darkGreen } } },
            { text: 'Detective RRF', options: { bold: true, color: NBE_COLORS.white, fill: { color: NBE_COLORS.darkGreen } } },
            { text: 'Corrective RRF', options: { bold: true, color: NBE_COLORS.white, fill: { color: NBE_COLORS.darkGreen } } },
          ];
      const bodyRows: PptxGenJS.TableRow[] = rrfRows.map((r: any): PptxGenJS.TableRow =>
        isAr
          ? [
              { text: r.corrective, options: { align: 'center' as const } },
              { text: r.detective, options: { align: 'center' as const } },
              { text: r.preventive, options: { color: NBE_COLORS.leafGreen, bold: true, align: 'center' as const } },
              { text: r.methodAr, options: { bold: true, align: 'right' as const } },
            ]
          : [
              { text: r.methodEn, options: { bold: true } },
              { text: r.preventive, options: { color: NBE_COLORS.leafGreen, bold: true } },
              { text: r.detective },
              { text: r.corrective },
            ]
      );
      const rows: PptxGenJS.TableRow[] = [headerRow, ...bodyRows];
      slide.addTable(rows, {
        x: 0.6,
        y: 1.65,
        w: 12.13,
        rowH: 0.62,
        fontFace: 'Cairo',
        fontSize: 11.5,
        border: { pt: 1, color: NBE_COLORS.border },
      });
      slide.addShape(pptx.ShapeType.roundRect, {
        x: 0.6,
        y: 4.45,
        w: 12.13,
        h: 2.1,
        rectRadius: 0.08,
        fill: { color: NBE_COLORS.alabaster },
        line: { color: NBE_COLORS.border, pt: 1 },
      });
      slide.addText(meta.presenterNotes, {
        x: 0.8,
        y: 4.65,
        w: 11.73,
        h: 1.7,
        fontFace: 'Cairo',
        fontSize: 11.5,
        color: NBE_COLORS.slate700,
        align: textAlign,
        rtlMode: isAr,
      });
    } else if (meta.layout === 'evolution_timeline') {
      milestones.forEach((m: any, mIdx: number) => {
        const y = 1.55 + mIdx * 1.03;
        slide.addShape(pptx.ShapeType.roundRect, {
          x: 0.6,
          y,
          w: 12.13,
          h: 0.92,
          rectRadius: 0.06,
          fill: { color: mIdx === 4 ? NBE_COLORS.emeraldBg : NBE_COLORS.alabaster },
          line: { color: mIdx === 4 ? NBE_COLORS.leafGreen : NBE_COLORS.border, pt: 1 },
        });
        slide.addText(`${m.stage} (${m.commitRef})\n${m.retrieval} | ${m.outcome}`, {
          x: 0.78,
          y: y + 0.08,
          w: 11.77,
          h: 0.76,
          fontFace: 'Cairo',
          fontSize: 10,
          color: NBE_COLORS.slate900,
          align: textAlign,
          rtlMode: isAr,
        });
      });
    } else if (meta.layout === 'references') {
      references.forEach((group: any, gIdx: number) => {
        const y = 1.55 + gIdx * 1.72;
        slide.addShape(pptx.ShapeType.roundRect, {
          x: 0.6,
          y,
          w: 12.13,
          h: 1.58,
          rectRadius: 0.08,
          fill: { color: NBE_COLORS.alabaster },
          line: { color: NBE_COLORS.border, pt: 1 },
        });
        const text =
          `${group.category}\n` +
          group.items.map((it: any) => `• ${it.citation} — ${it.title} (${it.roleInSystem})`).join('\n');
        slide.addText(text, {
          x: 0.78,
          y: y + 0.08,
          w: 11.77,
          h: 1.42,
          fontFace: 'Cairo',
          fontSize: 9.5,
          color: NBE_COLORS.slate900,
          align: textAlign,
          rtlMode: isAr,
        });
      });
    } else {
      slide.addShape(pptx.ShapeType.roundRect, {
        x: 0.6,
        y: 1.65,
        w: 12.13,
        h: 3.1,
        rectRadius: 0.1,
        fill: { color: NBE_COLORS.alabaster },
        line: { color: NBE_COLORS.border, pt: 1 },
      });
      slide.addText(`${isAr ? 'ملخص المنهجية والتنفيذ' : 'Methodology Notes'}\n\n${meta.presenterNotes}`, {
        x: 0.85,
        y: 1.85,
        w: 11.63,
        h: 2.7,
        fontFace: 'Cairo',
        fontSize: 12,
        color: NBE_COLORS.slate900,
        align: textAlign,
        rtlMode: isAr,
      });
      if (meta.keyQuestion && meta.keyAnswer) {
        slide.addShape(pptx.ShapeType.roundRect, {
          x: 0.6,
          y: 4.95,
          w: 12.13,
          h: 1.7,
          rectRadius: 0.1,
          fill: { color: NBE_COLORS.darkGreen },
          line: { color: NBE_COLORS.leafGreen, pt: 1 },
        });
        const qaText = isAr
          ? `س: ${meta.keyQuestion}\nج: ${meta.keyAnswer}`
          : `Q: ${meta.keyQuestion}\nA: ${meta.keyAnswer}`;
        slide.addText(qaText, {
          x: 0.85,
          y: 5.1,
          w: 11.63,
          h: 1.4,
          fontFace: 'Cairo',
          fontSize: 11.2,
          color: NBE_COLORS.white,
          align: textAlign,
          rtlMode: isAr,
        });
      }
    }

    slide.addText(
      isAr
        ? `عرض المنهجية الكمية RCSA · ${meta.section} (${meta.indexLabel} / ${total})`
        : `NBE RCSA Methodology Deck · ${meta.section} (${meta.indexLabel} / ${total})`,
      {
        x: 0.6,
        y: 7.0,
        w: 12.13,
        h: 0.3,
        fontFace: 'Cairo',
        fontSize: 9.5,
        color: NBE_COLORS.slate500,
        align: textAlign,
        rtlMode: isAr,
      }
    );
  });
}

export async function generateAnimatedPptxBuffer(
  deck: PptxDeckKind,
  lang?: PptxDeckLang
): Promise<{
  buffer: Buffer;
  filename: string;
}> {
  const resolvedLang: PptxDeckLang = lang === 'ar' || lang === 'en' ? lang : deck === 'executive' ? 'ar' : 'en';
  const isRtl = resolvedLang === 'ar';

  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.author = 'National Bank of Egypt — Operational Risk RCSA Platform';
  pptx.company = 'National Bank of Egypt';
  pptx.rtlMode = isRtl;

  const whiteLogo = resolveWhiteLogoBase64();

  if (deck === 'executive') {
    if (isRtl) {
      pptx.title = 'منصة التقييم الذاتي للمخاطر والضوابط الرقابية (RCSA) — العرض التنفيذي المحدث';
      pptx.subject = 'العرض التعريفي التنفيذي لغير التقنيين (13 شريحة متحركة)';
      buildExecutiveSlides(pptx, whiteLogo);
    } else {
      pptx.title = 'NBE Operational Risk RCSA Platform — Updated Executive Briefing';
      pptx.subject = 'Non-Technical Executive Overview (13 Animated Slides)';
      buildExecutiveSlidesEn(pptx, whiteLogo);
    }
  } else {
    if (isRtl) {
      pptx.title = 'منهجية RCSA الكمية والنماذج وتطور المعمارية — البنك الأهلي المصري';
      pptx.subject = 'العرض المنهجي والتقني (13 شريحة متحركة)';
    } else {
      pptx.title = 'NBE RCSA Quantitative Methodology, Models & Evolution';
      pptx.subject = 'Technical & Methodological Overview (13 Animated Slides)';
    }
    buildMethodologySlides(pptx, whiteLogo, resolvedLang);
  }

  const rawOut = await pptx.write({ outputType: 'nodebuffer' });
  const rawBuffer = Buffer.isBuffer(rawOut) ? rawOut : Buffer.from(rawOut as Uint8Array);
  const animatedBuffer = await injectPptxAnimations(rawBuffer, { rtl: isRtl });

  const filename =
    deck === 'executive'
      ? isRtl
        ? 'NBE_RCSA_Executive_Demo_Updated_AR.pptx'
        : 'NBE_RCSA_Executive_Demo_Updated_EN.pptx'
      : isRtl
        ? 'NBE_RCSA_Methodology_Models_Journey_AR.pptx'
        : 'NBE_RCSA_Methodology_Models_Journey.pptx';

  return { buffer: animatedBuffer, filename };
}
