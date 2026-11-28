async page => {
  const VIDEO_OUT = '/app/applet/.aistudio/artifacts/computer_use/nbe_rcsa_platform_demo.webm';

  // Clean localStorage & enforce Light Green NBE Theme + Arabic RTL before recording
  await page.addInitScript(() => {
    try {
      localStorage.setItem('nbe_theme', 'light');
      localStorage.setItem('nbe_lang', 'ar');
      localStorage.removeItem('nbe_rcsa_token');
    } catch {}
  });

  await page.setViewportSize({ width: 1280, height: 800 });

  await page.screencast.start({
    path: VIDEO_OUT,
    size: { width: 1280, height: 800 },
    fps: 30,
  });

  await page.screencast.showActions({
    cursor: 'pointer',
    duration: 550,
    position: 'bottom-right',
    style: {
      point: 'width: 22px; height: 22px; border-radius: 50%; background: rgba(247, 156, 30, 0.85); border: 2px solid #09331F; box-shadow: 0 0 12px rgba(247, 156, 30, 0.75);',
      highlight: 'outline: 2.5px solid #006547; outline-offset: 2px; background: rgba(0, 101, 71, 0.08); border-radius: 8px;',
      title: 'display: none;',
    },
  });

  let activeGuidance = null;
  let activeSpotlight = null;
  let activeToast = null;

  async function clearGuidance() {
    if (activeGuidance) {
      try { await activeGuidance.dispose(); } catch {}
      activeGuidance = null;
    }
  }

  async function clearSpotlight() {
    if (activeSpotlight) {
      try { await activeSpotlight.dispose(); } catch {}
      activeSpotlight = null;
    }
  }

  async function setGuidance(stepBadge, title, body, roleColor = '#006547') {
    await clearGuidance();
    activeGuidance = await page.screencast.showOverlay(`
      <div dir="rtl" style="
        position: fixed;
        bottom: 18px;
        left: 18px;
        max-width: 440px;
        background: rgba(9, 51, 31, 0.94);
        color: #FFFFFF;
        border: 1.5px solid #F79C1E;
        border-right: 6px solid ${roleColor === '#006547' ? '#F79C1E' : roleColor};
        border-radius: 14px;
        padding: 12px 16px;
        box-shadow: 0 14px 36px rgba(0, 0, 0, 0.35);
        font-family: 'Cairo', 'Noto Sans Arabic', system-ui, sans-serif;
        z-index: 999999;
        backdrop-filter: blur(8px);
      ">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:4px;">
          <span style="
            background: #F79C1E;
            color: #09331F;
            font-size: 10.5px;
            font-weight: 800;
            padding: 2px 9px;
            border-radius: 999px;
            letter-spacing: 0.2px;
          ">${stepBadge}</span>
          <span style="font-size:10px; color:#A7F3D0; font-weight:700;">الدليل الاسترشادي · NBE RCSA</span>
        </div>
        <div style="font-size:14px; font-weight:800; color:#FFFFFF; margin-bottom:3px; line-height:1.35;">
          ${title}
        </div>
        <div style="font-size:11.5px; color:#E2E8F0; line-height:1.5; font-weight:500;">
          ${body}
        </div>
      </div>
    `);
  }

  async function showDownloadToast(text) {
    if (activeToast) {
      try { await activeToast.dispose(); } catch {}
      activeToast = null;
    }
    activeToast = await page.screencast.showOverlay(`
      <div dir="rtl" style="
        position: fixed;
        top: 76px;
        left: 18px;
        background: #064E3B;
        color: #FFFFFF;
        border: 2px solid #34D399;
        border-radius: 12px;
        padding: 10px 16px;
        font-family: 'Cairo', 'Noto Sans Arabic', system-ui, sans-serif;
        font-size: 12.5px;
        font-weight: 800;
        box-shadow: 0 12px 28px rgba(0,0,0,0.3);
        display: flex;
        align-items: center;
        gap: 8px;
        z-index: 999999;
      ">
        <span style="color:#34D399; font-size:15px;">✓</span>
        <span>${text}</span>
      </div>
    `, { duration: 2400 });
  }

  async function spotlight(locator, label = '') {
    await clearSpotlight();
    try {
      await locator.scrollIntoViewIfNeeded();
      await page.waitForTimeout(220);
      const box = await locator.boundingBox();
      if (!box) return;
      const pad = 5;
      activeSpotlight = await page.screencast.showOverlay(`
        <div style="
          position: fixed;
          top: ${Math.max(2, box.y - pad)}px;
          left: ${Math.max(2, box.x - pad)}px;
          width: ${box.width + pad * 2}px;
          height: ${box.height + pad * 2}px;
          border: 2.5px solid #F79C1E;
          border-radius: 10px;
          box-shadow: 0 0 0 4px rgba(0, 101, 71, 0.22), 0 0 22px rgba(247, 156, 30, 0.55);
          background: rgba(247, 156, 30, 0.05);
          z-index: 999998;
        ">
          ${label ? `<div dir="rtl" style="
            position: absolute;
            top: -26px;
            right: 0;
            background: #09331F;
            color: #F79C1E;
            border: 1px solid #F79C1E;
            border-radius: 6px;
            padding: 2px 8px;
            font-family: 'Cairo', 'Noto Sans Arabic', sans-serif;
            font-size: 10.5px;
            font-weight: 800;
            white-space: nowrap;
            box-shadow: 0 4px 12px rgba(0,0,0,0.25);
          ">${label}</div>` : ''}
        </div>
      `);
    } catch {}
  }

  async function showChapterCard(badge, title, subtitle, duration = 2600) {
    await clearGuidance();
    await clearSpotlight();
    await page.screencast.showOverlay(`
      <div dir="rtl" style="
        position: fixed;
        inset: 0;
        background: radial-gradient(circle at 20% 20%, rgba(0, 101, 71, 0.92), rgba(9, 51, 31, 0.97));
        backdrop-filter: blur(10px);
        display: flex;
        align-items: center;
        justify-content: center;
        z-index: 999999;
        font-family: 'Cairo', 'Noto Sans Arabic', system-ui, sans-serif;
      ">
        <div style="
          max-width: 720px;
          width: 88%;
          background: rgba(255, 255, 255, 0.06);
          border: 1.5px solid rgba(247, 156, 30, 0.65);
          border-radius: 22px;
          padding: 36px 42px;
          text-align: center;
          box-shadow: 0 28px 64px rgba(0, 0, 0, 0.45);
        ">
          <div style="
            display: inline-block;
            background: #F79C1E;
            color: #09331F;
            font-size: 12.5px;
            font-weight: 900;
            padding: 5px 16px;
            border-radius: 999px;
            margin-bottom: 16px;
          ">${badge}</div>
          <div style="font-size: 28px; font-weight: 900; color: #FFFFFF; line-height: 1.35; margin-bottom: 12px;">
            ${title}
          </div>
          <div style="font-size: 15px; color: #D1FAE5; line-height: 1.65; font-weight: 600;">
            ${subtitle}
          </div>
        </div>
      </div>
    `, { duration });
    await page.waitForTimeout(duration + 150);
  }

  async function clickSidebar(label) {
    const btn = page.locator('aside nav button', { hasText: label }).first();
    await spotlight(btn, label);
    await page.waitForTimeout(350);
    await btn.click();
    await clearSpotlight();
    await page.waitForTimeout(700);
  }

  async function loginAs(buttonText, roleBadge, roleTitle) {
    await page.waitForSelector('button:has-text("تسجيل الدخول للمنظومة")', { timeout: 15000 });
    const cardBtn = page.locator('button', { hasText: buttonText }).first();
    await spotlight(cardBtn, roleBadge);
    await page.waitForTimeout(550);
    await cardBtn.click();
    await page.waitForTimeout(400);
    const submitBtn = page.locator('button:has-text("تسجيل الدخول للمنظومة")');
    await spotlight(submitBtn, `دخول: ${roleTitle}`);
    await page.waitForTimeout(350);
    await submitBtn.click();
    await clearSpotlight();
    await page.waitForSelector('header button:has-text("خروج")', { timeout: 15000 });
    await page.waitForTimeout(900);
  }

  async function logout() {
    await clearSpotlight();
    await clearGuidance();
    const outBtn = page.locator('header button:has-text("خروج")');
    await spotlight(outBtn, 'تسجيل الخروج والانتقال للدور التالي');
    await page.waitForTimeout(450);
    await outBtn.click();
    await clearSpotlight();
    await page.waitForSelector('button:has-text("تسجيل الدخول للمنظومة")', { timeout: 15000 });
    await page.waitForTimeout(600);
  }

  // =========================================================================
  // OPEN APP & INTRO CHAPTER
  // =========================================================================
  await page.goto('http://localhost:3000', { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);

  await showChapterCard(
    'الدليل الاسترشادي الرسمي · 2026',
    'منصة التقييم الذاتي للمخاطر التشغيلية والرقابة (RCSA)',
    'جولة تدريبية شاملة بالنسق الأخضر المعتمد عبر 3 أدوار فقط (مُعد التقييم · المُراجع المستقل · مدير المخاطر المركزية)',
    2800
  );

  // =========================================================================
  // ROLE 1: MAKER (EMP-1001 — أحمد محمود سليمان)
  // =========================================================================
  await setGuidance(
    'الخطوة 1 · الدخول',
    'تسجيل الدخول بحساب مُعد التقييم (Maker)',
    'نختار حساباً واحداً لكل دور. نبدأ بحساب المُعد (أحمد محمود) لإعداد تقييم RCSA وعرض المسودات.'
  );
  await loginAs('أحمد محمود · Maker', 'حساب المُعد (Maker)', 'أحمد محمود سليمان');

  // --- CHAPTER 1: EXECUTIVE DASHBOARD & EXISTING RCSAs ---
  await showChapterCard(
    'المحور الأول · لوحة المعلومات التنفيذية',
    'مؤشرات الأداء والتقييمات المسجلة مسبقاً بالمنصة',
    'استعراض التقييمات المعتمدة والمسودات القائمة، الرسوم التحليلية، وخريطة المخاطر التفاعلية 5×5.',
    2200
  );

  await setGuidance(
    'لوحة المعلومات · نظرة عامة',
    'متابعة التقييمات القائمة ومؤشرات الخطر',
    'توضح اللوحة أن المنصة تحتوي بالفعل على تقييمات RCSA معتمدة ومسودات جارية مع حساب فوري للخسائر ومعاملات الخفض.'
  );
  const kpiStrip = page.getByTestId('portfolio-kpi-strip');
  if (await kpiStrip.isVisible().catch(() => false)) {
    await spotlight(kpiStrip, 'مؤشرات المحفظة والتقييمات القائمة');
    await page.waitForTimeout(1600);
  }

  const chartsGrid = page.getByTestId('dashboard-visual-charts-grid');
  if (await chartsGrid.isVisible().catch(() => false)) {
    await chartsGrid.scrollIntoViewIfNeeded();
    await spotlight(chartsGrid, 'توزيع فاعلية الضوابط وأبعاد NFI و ESG');
    await page.waitForTimeout(1800);
  }

  await setGuidance(
    'خريطة المخاطر 5×5',
    'استعراض الخطر الكامن والمتبقي التفاعلي',
    'يمكن الضغط على أي خلية في مصفوفة 5×5 لعرض المخاطر الواقعة ضمنها والتنقل إليها مباشرة.'
  );
  const heatmapTab = page.getByTestId('analytics-tab-heatmap');
  if (await heatmapTab.isVisible().catch(() => false)) {
    await heatmapTab.scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    const residualBtn = page.getByTestId('heatmap-toggle-residual');
    if (await residualBtn.isVisible().catch(() => false)) {
      await spotlight(residualBtn, 'التبديل بين الخطر الكامن والمتبقي');
      await residualBtn.click();
      await page.waitForTimeout(700);
      await page.getByTestId('heatmap-toggle-inherent').click().catch(() => {});
      await page.waitForTimeout(500);
    }
    const cell = page.locator('[data-testid^="heatmap-cell-"]').filter({ hasText: /[1-9]/ }).first();
    if (await cell.isVisible().catch(() => false)) {
      await spotlight(cell, 'نقر خلية لعرض تفاصيل المخاطر');
      await cell.click();
      await page.waitForTimeout(1200);
    }
  }
  await clearSpotlight();

  // --- CHAPTER 2: AI RISK ASSISTANT ---
  await showChapterCard(
    'المحور الثاني · المساعد الذكي للمخاطر (AI Assistant)',
    'إدارة نوعي الوحدات، تحليل المستندات، وتوليد المقترحات بنسب التأكد',
    'التمييز بين وحدات الملفات المحفوظة والوحدات التي يلزم رفع ملفاتها، وطرح الأسئلة وتوليد المخاطر المؤكدة والمشتبه بها.',
    2400
  );

  await clickSidebar('المساعد الذكي للمخاطر');

  // Show Unit Types (Type 1 vs Type 2 if available, or + Unit modal)
  const buSelect = page.locator('#agent-bu-select');
  await setGuidance(
    'المساعد الذكي · أنواع الوحدات',
    'الفرق بين نوعي الوحدات التنظيمية في المنصة',
    'النوع الأول (مثل القروض المشتركة) لديه ملفات محفوظة جاهزة؛ أما النوع الثاني فيلزم المستخدم برفع ملفاته أو إضافة وحدة جديدة.'
  );

  // Check if any option switches to Type 2 banner, otherwise highlight Type 1 + Add Unit button
  const addUnitBtn = page.getByTestId('agent-add-unit-btn');
  await spotlight(page.getByTestId('agent-unit-type-badge'), 'شارة نوع الوحدة التنظيمية');
  await page.waitForTimeout(1200);

  // Select BU-SYNDICATED explicitly
  await buSelect.selectOption('BU-SYNDICATED').catch(() => {});
  await page.waitForTimeout(700);

  const type1Banner = page.getByTestId('agent-type1-stored-banner');
  if (await type1Banner.isVisible().catch(() => false)) {
    await spotlight(type1Banner, 'وحدة بملفات محفوظة (النوع الأول)');
    await page.waitForTimeout(1100);
    const attachStored = page.getByTestId('agent-attach-stored-btn');
    if (await attachStored.isVisible().catch(() => false)) {
      await spotlight(attachStored, 'إرفاق الملفات المحفوظة للجلسة');
      await attachStored.click();
      await page.waitForTimeout(900);
    }
  }

  // Also briefly spotlight "+ وحدة" to show Type 2 creation capability
  await spotlight(addUnitBtn, 'إضافة وحدة جديدة (بدون ملفات محفوظة)');
  await page.waitForTimeout(1000);

  // Demonstrate Upload + Paste Text/Table buttons cleanly
  await setGuidance(
    'إضافة المستندات والنصوص',
    'رفع الملفات أو لصق نص/جدول مباشر بجانب الإضافة',
    'يمكن رفع PDF / Word / Excel / صور أو استخدام زر «لصق نص / جدول» لإدخال بيانات مباشرة دون حفظها كملف.'
  );
  const pasteBtn = page.locator('button:has-text("لصق نص / جدول")').first();
  if (await pasteBtn.isVisible().catch(() => false)) {
    await spotlight(pasteBtn, 'زر لصق نص أو جدول مباشر');
    await pasteBtn.click();
    await page.waitForTimeout(1200);
    const cancelPaste = page.locator('button:has-text("إلغاء")').first();
    if (await cancelPaste.isVisible().catch(() => false)) {
      await cancelPaste.click();
      await page.waitForTimeout(450);
    }
  }

  // Ask a simple question
  await setGuidance(
    'المحادثة والتلخيص البسيط',
    'طرح الأسئلة والحصول على إجابات موثقة من الملفات',
    'نضغط «تلخيص الملفات ببساطة» لقراءة أبرز النقاط والأرقام مع ذكر المرجع الدقيق لكل معلومة.'
  );
  const summarizeBtn = page.locator('button:has-text("تلخيص الملفات ببساطة")').first();
  const prevBubbles = await page.getByTestId('agent-chat-bubble').count();
  await spotlight(summarizeBtn, 'تلخيص الملفات ببساطة');
  await summarizeBtn.click();
  await clearSpotlight();
  await page.waitForFunction(
    (prev) => document.querySelectorAll('[data-testid="agent-chat-bubble"]').length > prev + 1,
    prevBubbles,
    { timeout: 25000 }
  ).catch(() => {});
  await page.waitForTimeout(1200);
  const lastBubble = page.getByTestId('agent-chat-bubble').last();
  await spotlight(lastBubble, 'إجابة ذكية مبسطة وموثقة بالمصادر');
  await page.waitForTimeout(1300);

  // Generate high-precision RCSA proposals with Confirmed + Suspected + Confidence %
  await setGuidance(
    'توليد مصفوفة RCSA ذكياً',
    'استخراج كافة المخاطر المؤكدة والمشتبه بها مع نسبة التأكد',
    'يقوم المساعد باستخراج كافة المخاطر (المؤكدة ≥75% والمشتبه بها مع التبرير) والضوابط وتصنيفات L1-L3 وESG.'
  );
  const genBtn = page.locator('button:has-text("توليد مصفوفة RCSA بدقة عالية")').first();
  await spotlight(genBtn, 'توليد مصفوفة RCSA بدقة عالية');
  await genBtn.click();
  await clearSpotlight();
  await page.waitForSelector('[data-testid="proposal-card-1"]', { timeout: 30000 });
  await page.waitForTimeout(1100);

  const confSummary = page.getByTestId('proposals-confidence-summary');
  if (await confSummary.isVisible().catch(() => false)) {
    await spotlight(confSummary, 'ملخص المخاطر المؤكدة والمشتبه بها');
    await page.waitForTimeout(1200);
  }
  const propCard1 = page.getByTestId('proposal-card-1');
  await spotlight(propCard1, 'بطاقة خطر مقترح بنسبة التأكد وتبريرها');
  await page.waitForTimeout(1300);

  const acceptAllBtn = page.locator('button:has-text("قبول الكل")').first();
  if (await acceptAllBtn.isVisible().catch(() => false)) {
    await spotlight(acceptAllBtn, 'قبول جميع المقترحات المعتمدة');
    await acceptAllBtn.click();
    await page.waitForTimeout(900);
  }
  await clearSpotlight();

  // --- CHAPTER 3: GUIDED 6-STEP RCSA WIZARD ---
  await showChapterCard(
    'المحور الثالث · خطوات إنتاج التقييم الموجّه (Steps 1 → 6)',
    'إعداد تقييم RCSA جديد خطوة بخطوة حتى حفظ المسودة',
    'توضيح تفصيلي لكل خطوة من خطوات إنتاج الـ RCSA: اختيار الوحدة والمصدر، المستندات، المقاطع، المخاطر ونسب التأكد، الحساب الكمي 5×5، ثم حفظ المسودة.',
    2600
  );

  await clickSidebar('إعداد تقييم جديد');

  // STEP 1
  await setGuidance(
    'إنتاج RCSA · الخطوة 1 من 6',
    'اختيار الوحدة التنظيمية ونمط المصدر المزدوج',
    'نختار «إدارة عمليات القروض المشتركة» ونحدد «المصدر المزدوج» لدمج المستندات الجديدة مع التقييمات والحوادث السابقة.'
  );
  const buSyndLabel = page.locator('label:has-text("القروض المشتركة")').first();
  await spotlight(buSyndLabel, 'اختيار الوحدة التنظيمية');
  await buSyndLabel.click();
  await page.waitForTimeout(700);

  const combinedCard = page.getByTestId('card-mode-combined');
  await spotlight(combinedCard, 'تفعيل المصدر المزدوج (جديد + سابق)');
  await combinedCard.click();
  await page.waitForTimeout(800);

  const nextStepBtn = page.locator('button:has-text("الخطوة التالية")').first();
  await spotlight(nextStepBtn, 'الانتقال للخطوة 2');
  await nextStepBtn.click();
  await clearSpotlight();
  await page.waitForSelector('h3:has-text("الخطوة 2:")', { timeout: 15000 });
  await page.waitForTimeout(900);

  // STEP 2
  await setGuidance(
    'إنتاج RCSA · الخطوة 2 من 6',
    'إدارة المستندات الداعمة (رفع / تحديث / حذف)',
    'تظهر الملفات المحفوظة للوحدة (دليل الإجراءات، تقارير التفتيش، سجل الحوادث) مع إمكانية رفع ملفات إضافية أو تحديثها.'
  );
  const step2Heading = page.locator('h3:has-text("الخطوة 2:")');
  await spotlight(step2Heading, 'مستندات الجلسة والملفات المرفوعة');
  await page.waitForTimeout(1600);
  await spotlight(nextStepBtn, 'الانتقال للخطوة 3');
  await nextStepBtn.click();
  await clearSpotlight();
  await page.waitForSelector('h3:has-text("الخطوة 3:")', { timeout: 15000 });
  await page.waitForTimeout(900);

  // STEP 3
  await setGuidance(
    'إنتاج RCSA · الخطوة 3 من 6',
    'استعراض المقاطع المستخرجة واستخراج المخاطر',
    'نعرض مقاطع دليل الإجراءات وسجلات الحوادث والتفتيش، ثم نضغط «استخراج المخاطر من الملفات» لتحويلها لمخاطر مهيكلة.'
  );
  const extractStep3Btn = page.getByTestId('extract-from-docs-step3-btn');
  await spotlight(extractStep3Btn, 'تشغيل الاستخراج الذكي للمخاطر والضوابط');
  await page.waitForTimeout(700);
  await extractStep3Btn.click();
  await clearSpotlight();
  await page.waitForSelector('h3:has-text("الخطوة 4:")', { timeout: 30000 });
  await page.waitForSelector('[data-testid="guided-candidate-card-1"]', { timeout: 30000 });
  await page.waitForTimeout(1100);

  // STEP 4
  await setGuidance(
    'إنتاج RCSA · الخطوة 4 من 6',
    'مراجعة المخاطر المرشحة ونسب التأكد والمدخلات المالية',
    'يعرض النظام 12 مخاطرة (مؤكدة ومشتبه بها مع نسبة التأكد % والتبرير)، ويمكن تعديل الخسارة الفردية والتكرار والضوابط.'
  );
  const cand1 = page.getByTestId('guided-candidate-card-1');
  await spotlight(cand1, 'المخاطرة الأولى + نسبة التأكد + الضوابط');
  await page.waitForTimeout(1500);
  const conf1 = page.getByTestId('guided-confidence-1');
  if (await conf1.isVisible().catch(() => false)) {
    await spotlight(conf1, 'شارة نسبة التأكد (مؤكد / مشتبه فيه)');
    await page.waitForTimeout(1000);
  }
  await page.evaluate(() => window.scrollBy({ top: 260, behavior: 'smooth' }));
  await page.waitForTimeout(900);
  await spotlight(nextStepBtn, 'تشغيل محرك الحساب المنهجي (الخطوة 5)');
  await nextStepBtn.click();
  await clearSpotlight();
  await page.waitForSelector('h3:has-text("الخطوة 5:")', { timeout: 25000 });
  await page.waitForSelector('text=إجمالي المخاطر المحسوبة:', { timeout: 25000 });
  await page.waitForTimeout(1100);

  // STEP 5
  await setGuidance(
    'إنتاج RCSA · الخطوة 5 من 6',
    'معاينة الحسابات الكمية (5×5 و MAX RRF والخطر المتبقي)',
    'يحسب المحرك المعتمد الخسارة السنوية المتوقعة، التقييم الكامن 5×5، أعلى معامل خفض مؤهل MAX RRF، وصافي الخطر المتبقي.'
  );
  const summaryTotal = page.locator('text=إجمالي المخاطر المحسوبة:').locator('..').locator('..');
  await spotlight(summaryTotal, 'ملخص جاهزية واكتمال الاحتساب المالي');
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.scrollBy({ top: 240, behavior: 'smooth' }));
  await page.waitForTimeout(900);
  await spotlight(nextStepBtn, 'الانتقال للخطوة 6: حفظ المسودة');
  await nextStepBtn.click();
  await clearSpotlight();
  await page.waitForSelector('h3:has-text("الخطوة 6:")', { timeout: 15000 });
  await page.waitForTimeout(900);

  // STEP 6
  await setGuidance(
    'إنتاج RCSA · الخطوة 6 من 6',
    'حفظ مسودة التقييم الجديدة وفتحها في الجدول الأخضر',
    'نعتمد عنوان التقييم ونحفظ المسودة كاملة بـ 29 عموداً في قاعدة البيانات للانتقال فوراً لمصفوفة تقييم المخاطر.'
  );
  const saveOpenBtn = page.locator('button:has-text("حفظ المسودة وفتحها في مصفوفة")').first();
  await spotlight(saveOpenBtn, 'حفظ المسودة وفتحها في مصفوفة RCSA');
  await page.waitForTimeout(700);
  await saveOpenBtn.click();
  await clearSpotlight();

  // Wait for either auto-navigation to rcsa-table or click "فتح المسودة الآن"
  await page.waitForFunction(
    () =>
      Boolean(document.querySelector('[data-testid="assessment-selector"]')) ||
      Array.from(document.querySelectorAll('button')).some((b) =>
        b.textContent?.includes('فتح المسودة الآن في مساحة المراجعة')
      ),
    { timeout: 30000 }
  );
  const manualOpenBtn = page.locator('button:has-text("فتح المسودة الآن في مساحة المراجعة")');
  if (await manualOpenBtn.isVisible().catch(() => false)) {
    await manualOpenBtn.click();
  }
  await page.waitForSelector('[data-testid="assessment-selector"]', { timeout: 20000 });
  await page.waitForSelector('thead.bg-\\[\\#09331F\\]', { timeout: 20000 });
  await page.waitForTimeout(1100);

  // Capture created draft assessment ID from selector
  const newDraftId = await page.getByTestId('assessment-selector').inputValue();

  // --- CHAPTER 4: MAKER RCSA MATRIX (GREEN TABLE ONLY), EXISTING DRAFTS, TABS, DOWNLOAD & SUBMIT ---
  await showChapterCard(
    'المحور الرابع · عرض RCSA بالجدول الأخضر وتنزيل المسودة',
    'استعراض التقييمات القائمة والمسودة الجديدة في الجدول الأخضر فقط',
    'يعرض المُعد مصفوفة RCSA بالجدول الأخضر المعتمد، يتنقل بين الـ 4 تبويبات السفلية، ينزّل ملفات المسودة (PDF و Excel)، ثم يرسلها للمراجع.',
    2600
  );

  await setGuidance(
    'المصفوفة · التقييمات والمسودات القائمة',
    'قائمة التقييمات السابقة والمسودة الجديدة الجاهزة',
    'تضم القائمة النسخ المعتمدة مسبقاً والمسودات السابقة بالإضافة إلى المسودة الجديدة التي تم إنتاجها الآن.'
  );
  const asmSelector = page.getByTestId('assessment-selector');
  await spotlight(asmSelector, 'التبديل بين التقييمات المعتمدة والمسودات');
  await page.waitForTimeout(1000);

  // Briefly show the pre-seeded existing Draft (`ASM-SYND-2026-V2-DRAFT`), then switch back to our newly generated Draft
  const hasSeededDraft = await asmSelector.locator('option[value="ASM-SYND-2026-V2-DRAFT"]').count();
  if (hasSeededDraft > 0) {
    await asmSelector.selectOption('ASM-SYND-2026-V2-DRAFT');
    await page.waitForTimeout(1300);
    await asmSelector.selectOption(newDraftId);
    await page.waitForTimeout(1000);
  }

  // Highlight ONLY the Green Table
  await setGuidance(
    'الجدول الأخضر الرسمي (29 عموداً)',
    'استعراض كافة المخاطر والضوابط في الجدول الأخضر فقط',
    'يعرض الجدول الأخضر التوصيف، الأثر المالي الكامن، معامل الخفض MAX RRF، الخطر المتبقي، NFI، وESG بوضوح كامل.'
  );
  const greenTableHead = page.locator('thead.bg-\\[\\#09331F\\]').first();
  await spotlight(greenTableHead, 'الجدول الأخضر لمصفوفة RCSA (النسق المعتمد)');
  await page.waitForTimeout(1400);

  // Gentle horizontal scroll inside table wrapper to show columns clearly
  await page.evaluate(() => {
    const tbl = document.querySelector('thead.bg-\\[\\#09331F\\]')?.closest('.overflow-x-auto');
    if (tbl) tbl.scrollBy({ left: -420, behavior: 'smooth' });
  });
  await page.waitForTimeout(900);
  await page.evaluate(() => {
    const tbl = document.querySelector('thead.bg-\\[\\#09331F\\]')?.closest('.overflow-x-auto');
    if (tbl) tbl.scrollTo({ left: 0, behavior: 'smooth' });
  });
  await page.waitForTimeout(700);

  // Walk through all 4 lower workspace tabs
  await setGuidance(
    'مساحة العمل التفصيلية للمخاطرة',
    'فحص التبويبات الأربعة لكل مخاطرة في المسودة',
    'نتنقل بين: 1. المدخلات والحساب المالي ← 2. الضوابط الرقابية ← 3. مقترحات الذكاء ← 4. الأدلة وسجل التدقيق.'
  );
  for (const tabInfo of [
    { id: 'inputs_and_calc', label: '1. المدخلات والحساب المالي' },
    { id: 'controls', label: '2. الضوابط الرقابية وMAX RRF' },
    { id: 'ai_suggestions', label: '3. مقترحات التحسين الذكية' },
    { id: 'evidence_and_audit', label: '4. الأدلة وسجل التدقيق وNFI/ESG' },
  ]) {
    const tabBtn = page.getByTestId(`workspace-tab-${tabInfo.id}`);
    if (await tabBtn.isVisible().catch(() => false)) {
      await spotlight(tabBtn, tabInfo.label);
      await tabBtn.click();
      await page.waitForTimeout(1050);
    }
  }

  // Maker downloads Draft PDF & Draft Excel
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
  await page.waitForTimeout(500);

  await setGuidance(
    'تنزيل مسودة RCSA (Maker)',
    'تصدير المسودة بصيغتي PDF و Excel للمراجعة أو الأرشفة',
    'يستطيع المُعد تنزيل مسودة الـ RCSA قبل الإرسال للمراجع: نضغط «PDF مسودة» ثم «Excel مسودة».'
  );

  const exportPdfBtn = page.getByTestId('export-pdf-btn');
  await spotlight(exportPdfBtn, 'تنزيل مسودة PDF');
  const [pdfDl1] = await Promise.all([
    page.waitForEvent('download', { timeout: 25000 }).catch(() => null),
    exportPdfBtn.click(),
  ]);
  if (pdfDl1) await showDownloadToast(`تم تنزيل مسودة PDF: ${pdfDl1.suggestedFilename()}`);
  await page.waitForTimeout(1200);

  const exportExcelBtn = page.getByTestId('export-excel-btn');
  await spotlight(exportExcelBtn, 'تنزيل مسودة Excel (29 عموداً)');
  const [xlsxDl1] = await Promise.all([
    page.waitForEvent('download', { timeout: 25000 }).catch(() => null),
    exportExcelBtn.click(),
  ]);
  if (xlsxDl1) await showDownloadToast(`تم تنزيل مسودة Excel: ${xlsxDl1.suggestedFilename()}`);
  await page.waitForTimeout(1200);

  // Maker submits for Checker review
  await setGuidance(
    'إرسال المسودة للمراجع المستقل',
    'تجميد المسودة وتحويلها لحالة «قيد المراجعة» (Maker → Checker)',
    'بعد استيفاء المدخلات والتأكد من الجاهزية، يرسل المُعد التقييم للمراجع المستقل للاعتماد الرسمي.'
  );
  const submitReviewBtn = page.getByTestId('submit-for-review-btn');
  await spotlight(submitReviewBtn, 'إرسال للمراجعة (Submit to Checker)');
  await submitReviewBtn.click();
  await clearSpotlight();
  await page.waitForSelector('text=قيد المراجعة', { timeout: 15000 });
  await page.waitForTimeout(1300);

  // =========================================================================
  // ROLE 2: CHECKER (EMP-2002 — سارة إبراهيم خليل)
  // =========================================================================
  await logout();

  await showChapterCard(
    'المحور الخامس · دور المُراجع المستقل (Checker)',
    'فحص التقييم المرسل بالجدول الأخضر، الاعتماد الرسمي، وتنزيل المعتمد',
    'تسجيل الدخول بحساب المُراجع (سارة إبراهيم)، عرض الـ RCSA في الجدول الأخضر، الاعتماد النهائي بختم التجميد، وتنزيل ملفات Excel و PDF المعتمدة.',
    2600
  );

  await setGuidance(
    'الدخول بحساب المُراجع (Checker)',
    'حساب واحد للمُراجع المستقل (سارة إبراهيم)',
    'نفصل الصلاحيات تماماً: لا يمكن للمُعد اعتماد تقييمه، بل يتولاه المُراجع المستقل لفحصه واعتماده.'
  );
  await loginAs('سارة إبراهيم · Checker', 'حساب المُراجع (Checker)', 'سارة إبراهيم خليل');

  await clickSidebar('المراجعة والاعتماد');

  await setGuidance(
    'صندوق المراجعة والاعتماد',
    'تصفية التقييمات المعلقة وفتح التقييم المرسل',
    'نختار تبويب «بانتظار اعتماد المراجع» للوصول للتقييم المرسل من المُعد وفتحه في الجدول الأخضر.'
  );
  const pendingQueueBtn = page.locator('button:has-text("بانتظار اعتماد المراجع")').first();
  await spotlight(pendingQueueBtn, 'تصفية التقييمات بانتظار المراجعة');
  await pendingQueueBtn.click();
  await page.waitForTimeout(900);

  const inspectRisksBtn = page.locator('button:has-text("فحص ومراجعة تفاصيل المخاطر والضوابط")').first();
  await spotlight(inspectRisksBtn, 'فتح الـ RCSA في الجدول الأخضر للفحص');
  await inspectRisksBtn.click();
  await clearSpotlight();
  await page.waitForSelector('thead.bg-\\[\\#09331F\\]', { timeout: 20000 });
  await page.waitForTimeout(1200);

  // Inspect Green Table as Checker
  await setGuidance(
    'مراجعة المُراجع في الجدول الأخضر',
    'استعراض كافة المخاطر والضوابط ومؤشر الجاهزية (جاهز ✓)',
    'يتحقق المُراجع من اكتمال الـ 12 مخاطرة، الضوابط الرقابية، الأثر غير المالي NFI، وESG قبل الضغط على «اعتماد رسمي».'
  );
  const checkerGreenHead = page.locator('thead.bg-\\[\\#09331F\\]').first();
  await spotlight(checkerGreenHead, 'الجدول الأخضر — مراجعة المُراجع المستقل');
  await page.waitForTimeout(1400);

  const readyCheck = page.locator('text=جاهز ✓').first();
  if (await readyCheck.isVisible().catch(() => false)) {
    await spotlight(readyCheck, 'استيفاء كامل شروط الجاهزية للاعتماد');
    await page.waitForTimeout(900);
  }

  // Click Official Approve
  await setGuidance(
    'الاعتماد الرسمي وتجميد النسخة',
    'اعتماد التقييم رسمياً وإصدار الختم الرقمي (SHA-256)',
    'بالضغط على «اعتماد رسمي»، يتجمد التقييم نهائياً في حالة (معتمد رسمياً) ويُحفظ في السجل غير القابل للتعديل.'
  );
  const approveBtn = page.getByTestId('checker-approve-btn');
  await spotlight(approveBtn, 'الاعتماد الرسمي (Official Approve)');
  await approveBtn.click();
  await clearSpotlight();
  await page.waitForSelector('text=معتمد رسمياً', { timeout: 20000 });
  await page.waitForTimeout(1300);

  const sealBadge = page.locator('text=ختم الاعتماد:').first();
  if (await sealBadge.isVisible().catch(() => false)) {
    await spotlight(sealBadge, 'ختم الاعتماد المشفر (Immutable Seal)');
    await page.waitForTimeout(1100);
  }

  // Checker downloads Approved Excel & Approved PDF!
  await setGuidance(
    'تنزيل ملفات RCSA المعتمدة (Checker)',
    'تصدير التقييم المعتمد بصيغتي Excel المعتمد و PDF المعتمد',
    'بعد الاعتماد الرسمي تتوفر أزرار التصدير المعتمدة: «Excel المعتمد» (29 عموداً بالصيغ) و«PDF المعتمد».'
  );

  const approvedExcelBtn = page.getByTestId('export-excel-btn');
  await spotlight(approvedExcelBtn, 'تنزيل Excel المعتمد');
  const [xlsxApproved] = await Promise.all([
    page.waitForEvent('download', { timeout: 25000 }).catch(() => null),
    approvedExcelBtn.click(),
  ]);
  if (xlsxApproved) await showDownloadToast(`تم تنزيل Excel المعتمد: ${xlsxApproved.suggestedFilename()}`);
  await page.waitForTimeout(1200);

  const approvedPdfBtn = page.getByTestId('export-pdf-btn');
  await spotlight(approvedPdfBtn, 'تنزيل PDF المعتمد');
  const [pdfApproved] = await Promise.all([
    page.waitForEvent('download', { timeout: 25000 }).catch(() => null),
    approvedPdfBtn.click(),
  ]);
  if (pdfApproved) await showDownloadToast(`تم تنزيل PDF المعتمد: ${pdfApproved.suggestedFilename()}`);
  await page.waitForTimeout(1300);

  // =========================================================================
  // ROLE 3: CENTRAL RISK ADMIN (EMP-9009 — طارق عبد العزيز رضوان) — NO AUDITOR
  // =========================================================================
  await logout();

  await showChapterCard(
    'المحور السادس · مدير المخاطر المركزية (Risk Admin)',
    'جولة شاملة في باقي أقسام المنصة (دون حساب الأوديتور)',
    'إدخال البيانات وإدارة القاعدة، الوحدات التنظيمية، سجل التعديلات الفوري، إدارة المستخدمين، والعرض التقديمي.',
    2400
  );

  await setGuidance(
    'الدخول بحساب مدير المخاطر المركزية',
    'حساب واحد لمدير المخاطر المركزية (طارق رضوان)',
    'نختتم الجولة بدور مدير المخاطر لاستعراض حوكمة المنصة، إدارة القاعدة والملفات، وسجل التعديلات.'
  );
  await loginAs('طارق رضوان · Admin', 'مدير المخاطر المركزية', 'طارق عبد العزيز رضوان');

  // 1. Data Entry & DB Manager
  await clickSidebar('إدخال البيانات وإدارة القاعدة');
  await setGuidance(
    'إدارة قاعدة البيانات والملفات',
    'إدخال مباشر، تحديث السجلات، وحذف أو تعديل الملفات',
    'تتيح الصفحة إدخال مخاطر وضوابط مباشرة، إدارة الملفات المرفوعة للوحدات، وتحديث أو حذف السجلات غير المعتمدة.'
  );
  const filesTabBtn = page.locator('button:has-text("إدارة الملفات")').first();
  if (await filesTabBtn.isVisible().catch(() => false)) {
    await spotlight(filesTabBtn, 'إدارة وحذف وتحديث ملفات الوحدات');
    await filesTabBtn.click();
    await page.waitForTimeout(1000);
  }
  const recordsTabBtn = page.locator('button:has-text("سجلات القاعدة")').first();
  if (await recordsTabBtn.isVisible().catch(() => false)) {
    await spotlight(recordsTabBtn, 'عرض وتعديل سجلات المخاطر والضوابط');
    await recordsTabBtn.click();
    await page.waitForTimeout(1000);
  }
  await clearSpotlight();

  // 2. Business Units
  await clickSidebar('الوحدات التنظيمية');
  await setGuidance(
    'إدارة الوحدات التنظيمية والمقارنات',
    'ملفات الوحدات، النسخ المعتمدة، والمقارنة بين الدورات',
    'استعراض كافة الإدارات المصرفية، نوع كل وحدة (ملفات محفوظة / يلزم رفع)، وإدارة الملفات والوحدات.'
  );
  await page.evaluate(() => window.scrollBy({ top: 220, behavior: 'smooth' }));
  await page.waitForTimeout(1300);

  // 3. Audit Trail
  await clickSidebar('سجل التعديلات');
  await setGuidance(
    'سجل التعديلات والتدقيق غير القابل للتعديل',
    'تتبع كل خطوة (الإنشاء، التصدير، الإرسال، الاعتماد الرسمي)',
    'يسجل النظام آلياً كل عملية تمت للتو مع اسم المستخدم، الصلاحية، التوقيت، وتفاصيل الحالة قبل وبعد.'
  );
  await page.waitForTimeout(1700);

  // 4. User Management
  await clickSidebar('إدارة المستخدمين');
  await setGuidance(
    'إدارة المستخدمين ومصفوفة الصلاحيات (RBAC)',
    'ضبط الأدوار والصلاحيات على مستوى كل وحدة تنظيمية',
    'تحديد صلاحيات المُعد والمُراجع ومدير المخاطر والمفتش على مستوى الوحدات لضمان الحوكمة والرقابة الثنائية.'
  );
  await page.waitForTimeout(1500);

  // 5. Demo Presentation Decks
  await clickSidebar('العرض التقديمي');
  await setGuidance(
    'العرض التقديمي والتصدير التنفيذي',
    'العرض التنفيذي وعرض المنهجية باللغتين مع التصدير وفيديو الدليل',
    'يحتوي على عرضين تفاعليين (13 شريحة لكل عرض)، التصدير لـ PPTX و PDF، وزر تشغيل فيديو الدليل الاسترشادي.'
  );
  const videoBtn = page.getByTestId('demo-video-modal-open');
  if (await videoBtn.isVisible().catch(() => false)) {
    await spotlight(videoBtn, 'تشغيل وتنزيل الفيديو الإرشادي من داخل المنصة');
    await page.waitForTimeout(1200);
  }
  await clearSpotlight();

  // Closing card
  await showChapterCard(
    'نهاية الدليل الاسترشادي · البنك الأهلي المصري',
    'اكتملت رحلة منصة تقييم المخاطر التشغيلية (RCSA)',
    'لوحة المعلومات · المساعد الذكي · خطوات إنتاج RCSA الـ 6 · الجدول الأخضر فقط · تنزيل المسودة · اعتماد المراجع والتنزيل المعتمد · الإدارة المركزية',
    2800
  );

  await clearGuidance();
  await clearSpotlight();
  await page.screencast.stop();
}
