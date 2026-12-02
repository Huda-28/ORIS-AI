import React from 'react';
import { useAuth } from '../context/AuthContext.js';
import { usePreferences } from '../context/PreferencesContext.js';
import { PageId } from './Sidebar.js';
import { HoverTooltip } from './HoverTooltip.js';
import { LogOut, ChevronLeft, ChevronRight, Menu, X, Sun, Moon, Languages } from 'lucide-react';

interface HeaderProps {
  currentPage?: PageId;
  onSelectPage?: (page: PageId) => void;
  onToggleMobileNav?: () => void;
  isMobileNavOpen?: boolean;
}

const PAGE_LABELS: Record<PageId, { ar: string; en: string }> = {
  dashboard: { ar: 'لوحة المعلومات التنفيذية', en: 'Executive Risk Dashboard' },
  agent: {
    ar: 'ORCA AI — نظام الذكاء الاصطناعي لتحليل وتقييم المخاطر التشغيلية والضوابط الرقابية',
    en: 'ORCA AI — Operational Risk Intelligence System',
  },
  'backend-rcsa': { ar: 'إعداد تقييم مخاطر موجه', en: 'Guided RCSA Assessment' },
  'business-units': { ar: 'الوحدات التنظيمية وسجل التقييمات', en: 'Business Units & History' },
  'rcsa-table': { ar: 'مصفوفة تقييم المخاطر والضوابط (29 عموداً)', en: 'RCSA Matrix (29 Columns)' },
  reviews: { ar: 'المراجعة المستقلة والاعتماد', en: 'Checker Reviews & Approval' },
  audit: { ar: 'سجل التدقيق والتعديلات', en: 'Audit Trail & Logs' },
  admin: { ar: 'إدارة المستخدمين والصلاحيات', en: 'User & Role Administration' },
  'data-manager': { ar: 'إدخال البيانات وإدارة القاعدة', en: 'Data Entry & DB Manager' },
  demo: { ar: 'العرض التعريفي للمنصة (Demo)', en: 'Executive & Methodology Deck' },
};

export const Header: React.FC<HeaderProps> = ({
  currentPage = 'dashboard',
  onSelectPage,
  onToggleMobileNav,
  isMobileNavOpen = false,
}) => {
  const { user, logout } = useAuth();
  const { isDark, isRtl, lang, toggleTheme, toggleLang, t } = usePreferences();

  const roleOrder = ['RISK_ADMIN', 'AUDITOR', 'CHECKER', 'BU_CHECKER', 'MAKER', 'BU_MAKER'];
  const primaryRole = user?.roles
    .map((r) => r.role)
    .sort((a, b) => roleOrder.indexOf(a) - roleOrder.indexOf(b))[0];
  const roleLabel: Record<string, { ar: string; en: string }> = {
    RISK_ADMIN: { ar: 'مدير المخاطر المركزية', en: 'Central Risk Admin' },
    AUDITOR: { ar: 'مدقق داخلي', en: 'Internal Auditor' },
    CHECKER: { ar: 'مراجع مستقل', en: 'Independent Checker' },
    BU_CHECKER: { ar: 'مراجع وحدة العمل', en: 'BU Checker' },
    MAKER: { ar: 'مُعد التقييم', en: 'Assessment Maker' },
    BU_MAKER: { ar: 'مُعد وحدة العمل', en: 'BU Maker' },
  };

  const pageLabel = PAGE_LABELS[currentPage]
    ? t(PAGE_LABELS[currentPage].ar, PAGE_LABELS[currentPage].en)
    : t('لوحة المعلومات', 'Dashboard');

  const resolvedRoleLabel = roleLabel[primaryRole || '']
    ? t(roleLabel[primaryRole || ''].ar, roleLabel[primaryRole || ''].en)
    : t('موظف مصرفي', 'Bank Staff');

  const BreadcrumbChevron = isRtl ? ChevronLeft : ChevronRight;

  return (
    <header className="h-16 bg-[#09331F] dark:bg-[#071F14] text-white border-b-2 border-[#F79C1E] sticky top-0 z-40 shadow-sm shrink-0">
      <div className="w-full max-w-[1680px] mx-auto px-2.5 sm:px-6 h-full flex items-center justify-between gap-2 sm:gap-6">
        {/* Zone 1: Mobile Menu Trigger + NBE Brand Lockup & Contextual Breadcrumb */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          {onToggleMobileNav && (
            <button
              type="button"
              onClick={onToggleMobileNav}
              aria-label={
                isMobileNavOpen
                  ? t('إغلاق القائمة الرئيسية', 'Close Navigation Menu')
                  : t('فتح القائمة الرئيسية', 'Open Navigation Menu')
              }
              aria-expanded={isMobileNavOpen}
              data-testid="mobile-menu-toggle-btn"
              className="lg:hidden w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 flex items-center justify-center text-white transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F79C1E]"
            >
              {isMobileNavOpen ? (
                <X className="w-5 h-5 text-[#F79C1E]" />
              ) : (
                <Menu className="w-5 h-5 text-[#F79C1E]" />
              )}
            </button>
          )}

          <HoverTooltip description={t('العودة إلى لوحة المعلومات التنفيذية', 'Back to Executive Dashboard')} side="bottom">
            <button
              type="button"
              onClick={() => onSelectPage?.('dashboard')}
              className="h-10 sm:h-11 flex items-center shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F79C1E] rounded-lg overflow-hidden bg-[#074723] border border-white/15 group"
            >
              <img
                src="/assets/aistudio/WhatsApp_Image_2026-11-29_at_19.20.26_c7618600.jpeg"
                alt="ORCA AI Platform"
                referrerPolicy="no-referrer"
                className="h-full w-auto aspect-[16/9] object-contain transition-transform duration-150 group-hover:scale-[1.02]"
              />
            </button>
          </HoverTooltip>

          <div
            className={`hidden md:flex flex-col ${
              isRtl ? 'border-r border-white/15 pr-4' : 'border-l border-white/15 pl-4'
            } min-w-0`}
          >
            <h1 className="text-sm font-bold tracking-tight text-white font-['Cairo'] truncate">
              {t(
                'ORCA AI Platform — التقييم الذاتي للمخاطر والضوابط الرقابية (RCSA)',
                'ORCA AI Platform — Operational Risk & Control Self-Assessment (RCSA)'
              )}
            </h1>

            {/* Contextual Breadcrumb Trail */}
            <div className="flex items-center gap-1.5 text-[11px] text-emerald-200/85 mt-0.5 truncate">
              <button
                type="button"
                onClick={() => onSelectPage?.('dashboard')}
                className="hover:text-[#F79C1E] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {t('قطاع المخاطر التشغيلية', 'Operational Risk Sector')}
              </button>
              <BreadcrumbChevron className="w-3 h-3 text-[#F79C1E] shrink-0" />
              <span className="font-bold text-white truncate">{pageLabel}</span>
            </div>
          </div>
        </div>

        {/* Intermediate Tablet current page title */}
        <div className={`hidden sm:block md:hidden flex-1 min-w-0 ${isRtl ? 'text-right' : 'text-left'}`}>
          <div className="text-xs font-bold text-white truncate">{pageLabel}</div>
          <div className="text-[10px] text-emerald-200/80 truncate">
            {t('قطاع المخاطر التشغيلية · RCSA', 'Operational Risk · RCSA')}
          </div>
        </div>

        {/* Zone 3: Theme/Language Switchers + User Profile + Logout Action */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {/* Theme Mode Toggle (Light / Dark) */}
          <HoverTooltip
            description={
              isDark
                ? t('التبديل إلى الوضع النهاري الفاتح', 'Switch to Light Mode')
                : t('التبديل إلى الوضع الليلي الداكن', 'Switch to Dark Mode')
            }
            side="bottom"
          >
            <button
              type="button"
              data-testid="header-theme-toggle-btn"
              onClick={toggleTheme}
              aria-label={isDark ? t('الوضع الفاتح', 'Light Mode') : t('الوضع الداكن', 'Dark Mode')}
              className="min-h-9 px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 transition-colors flex items-center gap-1.5 text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
            >
              {isDark ? (
                <Sun className="w-4 h-4 text-[#F79C1E] shrink-0" />
              ) : (
                <Moon className="w-4 h-4 text-[#F79C1E] shrink-0" />
              )}
              <span className="hidden xl:inline">{isDark ? t('فاتح', 'Light') : t('داكن', 'Dark')}</span>
            </button>
          </HoverTooltip>

          {/* Language Toggle (AR / EN) */}
          <HoverTooltip
            description={
              lang === 'ar'
                ? 'Switch platform interface to English (LTR)'
                : 'تبديل واجهة المنصة إلى اللغة العربية (RTL)'
            }
            side="bottom"
          >
            <button
              type="button"
              data-testid="header-lang-toggle-btn"
              onClick={toggleLang}
              aria-label={lang === 'ar' ? 'Switch to English' : 'التبديل إلى العربية'}
              className="min-h-9 px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 transition-colors flex items-center gap-1.5 text-xs font-bold cursor-pointer whitespace-nowrap shrink-0 font-mono"
            >
              <Languages className="w-3.5 h-3.5 text-[#F79C1E] shrink-0" />
              <span>{lang === 'ar' ? 'EN' : 'عربي'}</span>
            </button>
          </HoverTooltip>

          {user && (
            <HoverTooltip
              title={user.full_name}
              description={`${t('الرقم الوظيفي:', 'Employee ID:')} ${user.employee_id} · ${t('الصلاحية:', 'Role:')} ${resolvedRoleLabel}`}
              side="bottom"
            >
              <div className="flex items-center gap-2.5 bg-[#062315]/75 px-2.5 sm:px-3 py-1.5 rounded-xl border border-white/15">
                <div className="w-8 h-8 rounded-lg bg-[#006547] border border-[#F79C1E]/60 flex items-center justify-center text-white font-bold text-xs shrink-0">
                  {primaryRole === 'RISK_ADMIN'
                    ? isRtl ? 'أ' : 'A'
                    : primaryRole === 'AUDITOR'
                      ? isRtl ? 'ت' : 'AU'
                      : primaryRole === 'CHECKER'
                        ? isRtl ? 'م' : 'C'
                        : isRtl ? 'ع' : 'M'}
                </div>
                <div className={`hidden sm:block ${isRtl ? 'text-right' : 'text-left'}`}>
                  <div className="text-xs font-bold leading-tight text-white whitespace-nowrap">
                    {user.full_name}
                  </div>
                  <div className="text-[10px] text-emerald-200/90 flex items-center gap-1.5 mt-0.5 whitespace-nowrap">
                    <span className="font-mono tabular-nums text-emerald-100">{user.employee_id}</span>
                    <span aria-hidden="true" className="text-white/40">·</span>
                    <span className="font-semibold text-[#F79C1E]">{resolvedRoleLabel}</span>
                  </div>
                </div>
              </div>
            </HoverTooltip>
          )}

          <HoverTooltip description={t('إنهاء جلسة العمل الحالية والعودة لشاشة الدخول', 'Sign out of current session')} side="bottom">
            <button
              type="button"
              onClick={logout}
              aria-label={t('تسجيل الخروج', 'Sign Out')}
              className="min-h-10 px-3 py-2 rounded-xl bg-white/10 hover:bg-rose-900/80 text-slate-100 hover:text-white border border-white/15 transition-colors duration-150 flex items-center gap-1.5 text-xs font-bold cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F79C1E]"
            >
              <LogOut className="w-4 h-4 text-rose-300 shrink-0" />
              <span className="hidden sm:inline">{t('خروج', 'Logout')}</span>
            </button>
          </HoverTooltip>
        </div>
      </div>
    </header>
  );
};

