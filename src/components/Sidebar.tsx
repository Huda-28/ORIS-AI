import React, { useState } from 'react';
import {
  LayoutDashboard,
  Bot,
  FileUp,
  Building2,
  TableProperties,
  FileCheck2,
  History,
  UserCog,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  PanelRightClose,
  PanelRightOpen,
  Presentation,
  Database,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.js';
import { usePreferences } from '../context/PreferencesContext.js';
import { HoverTooltip } from './HoverTooltip.js';

export type PageId =
  | 'dashboard'
  | 'agent'
  | 'backend-rcsa'
  | 'business-units'
  | 'rcsa-table'
  | 'reviews'
  | 'audit'
  | 'admin'
  | 'data-manager'
  | 'demo';

interface SidebarProps {
  currentPage: PageId;
  onSelectPage: (page: PageId) => void;
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentPage,
  onSelectPage,
  isMobileOpen = false,
  onCloseMobile,
}) => {
  const { user } = useAuth();
  const { isRtl, t } = usePreferences();
  const [isCollapsed, setIsCollapsed] = useState(false);

  const navItems = [
    {
      id: 'dashboard' as PageId,
      label: t('لوحة المعلومات', 'Executive Dashboard'),
      tooltip: t(
        'عرض مؤشرات الأداء المركزية، خريطة المخاطر 5×5، ومقارنة الوحدات التنظيمية.',
        'View bank-wide KPIs, 5x5 risk heatmap, and business unit comparisons.'
      ),
      icon: LayoutDashboard,
      group: 'core',
    },
    {
      id: 'agent' as PageId,
      label: t('ORCA AI · نظام المخاطر', 'ORCA AI'),
      tooltip: t(
        'ORCA AI — نظام الذكاء الاصطناعي لتحليل وتقييم المخاطر التشغيلية والضوابط الرقابية.',
        'ORCA AI — Operational Risk Intelligence System for analyzing and assessing operational risks and controls.'
      ),
      icon: Bot,
      group: 'core',
    },
    {
      id: 'backend-rcsa' as PageId,
      label: t('إعداد تقييم جديد', 'New Guided RCSA'),
      tooltip: t(
        'بدء جلسة تقييم موجهة خطوة بخطوة: مستندات جديدة، بيانات سابقة، أو مصدر مزدوج.',
        'Start a guided assessment from new documents, baseline RCSA, or both.'
      ),
      icon: FileUp,
      requiresRole: ['MAKER', 'BU_MAKER', 'RISK_ADMIN'],
      group: 'core',
    },
    {
      id: 'rcsa-table' as PageId,
      label: t('مصفوفة تقييم المخاطر', 'RCSA Matrix Table'),
      tooltip: t(
        'مراجعة وتعديل سجل المخاطر والضوابط (29 عموداً)، الأثر غير المالي، وتصدير PDF/Excel.',
        'Review and edit the 29-column RCSA matrix, NFI ratings, and official PDF/Excel exports.'
      ),
      icon: TableProperties,
      group: 'core',
    },
    {
      id: 'data-manager' as PageId,
      label: t('إدخال البيانات وإدارة القاعدة', 'Data Entry & DB Manager'),
      tooltip: t(
        'إدخال المخاطر والضوابط والحوادث مباشرة، وحذف الملفات المرفوعة، وتعديل سجلات قاعدة البيانات.',
        'Direct data entry for risks, controls & incidents, delete uploaded files, and edit database records.'
      ),
      icon: Database,
      requiresRole: ['MAKER', 'BU_MAKER', 'RISK_ADMIN'],
      group: 'core',
    },
    {
      id: 'business-units' as PageId,
      label: t('الوحدات التنظيمية', 'Business Units'),
      tooltip: t(
        'استعراض الإدارات المصرفية، النسخ المعتمدة، والمقارنة التاريخية بين الدورات.',
        'Inspect banking business units, approved baselines, and version comparisons.'
      ),
      icon: Building2,
      group: 'governance',
    },
    {
      id: 'reviews' as PageId,
      label: t('المراجعة والاعتماد', 'Checker Reviews'),
      tooltip: t(
        'صندوق المراجع المستقل (Checker) لفحص المسودات المرسلة والاعتماد أو الإعادة للتعديل.',
        'Independent Checker inbox for reviewing submitted drafts, approving, or returning for edits.'
      ),
      icon: FileCheck2,
      requiresRole: ['MAKER', 'BU_MAKER', 'CHECKER', 'BU_CHECKER', 'RISK_ADMIN'],
      group: 'governance',
    },
    {
      id: 'audit' as PageId,
      label: t('سجل التعديلات', 'Audit Trail'),
      requiresRole: ['RISK_ADMIN', 'AUDITOR'],
      tooltip: t(
        'تتبع كافة عمليات الإنشاء، التعديل، والاعتماد مع الطوابع الزمنية والمستخدمين.',
        'Immutable audit log tracking creation, edits, approvals, and user actions.'
      ),
      icon: History,
      group: 'governance',
    },
    {
      id: 'admin' as PageId,
      label: t('إدارة المستخدمين', 'User Management'),
      tooltip: t(
        'تعيين الصلاحيات والأدوار (Maker / Checker / Auditor / Admin) على الوحدات.',
        'Manage platform users and RBAC role assignments across business units.'
      ),
      icon: UserCog,
      requiresRole: ['RISK_ADMIN'],
      group: 'governance',
    },
    {
      id: 'demo' as PageId,
      label: t('العرض التقديمي', 'Presentation Decks'),
      tooltip: t(
        'يضم عرضين: العرض التنفيذي (13 شريحة) وعرض المنهجية والنماذج بالإنجليزية والمصادر (13 شريحة) مع PDF.',
        'Includes the Executive Deck and the AI Methodology & Performance Deck with PDF export.'
      ),
      icon: Presentation,
      badge: '2',
      group: 'governance',
    },
  ];

  const visibleItems = navItems.filter((item) => {
    if (item.requiresRole && user) {
      return user.roles.some((r) => item.requiresRole!.includes(r.role));
    }
    return true;
  });

  const coreItems = visibleItems.filter((i) => i.group === 'core');
  const governanceItems = visibleItems.filter((i) => i.group === 'governance');
  const ActiveChevron = isRtl ? ChevronLeft : ChevronRight;

  const renderNavItem = (item: (typeof navItems)[number], collapsedMode = false) => {
    const isActive = currentPage === item.id;
    const Icon = item.icon;

    return (
      <HoverTooltip
        key={item.id}
        title={item.label}
        description={item.tooltip}
        side={isRtl ? 'left' : 'right'}
        className="block w-full"
      >
        <button
          type="button"
          onClick={() => {
            onSelectPage(item.id);
            onCloseMobile?.();
          }}
          aria-label={item.label}
          aria-current={isActive ? 'page' : undefined}
          className={`w-full min-h-11 flex items-center ${
            collapsedMode ? 'justify-center px-2 py-2.5' : 'justify-between px-3 py-2.5'
          } rounded-xl text-xs font-bold transition-all group relative cursor-pointer whitespace-nowrap ${
            isActive
              ? 'bg-[#006547] text-white shadow-xs'
              : 'text-slate-700 dark:text-slate-200 hover:bg-[#EFECE6] dark:hover:bg-emerald-950/60 hover:text-[#09331F] dark:hover:text-white'
          }`}
        >
          <div className={`flex items-center ${collapsedMode ? 'justify-center' : 'gap-2.5 min-w-0'}`}>
            <Icon
              className={`w-4 h-4 shrink-0 transition-transform group-hover:scale-105 ${
                isActive
                  ? 'text-[#F79C1E]'
                  : 'text-[#006547] dark:text-emerald-400 group-hover:text-[#09331F] dark:group-hover:text-[#F79C1E]'
              }`}
            />
            {!collapsedMode && <span className="truncate">{item.label}</span>}
          </div>

          {!collapsedMode ? (
            <div className="flex items-center gap-1.5 shrink-0">
              {item.badge && (
                <span
                  className={`text-[10px] font-mono font-bold tracking-wider ${
                    isActive ? 'text-[#F79C1E]' : 'text-[#006547] dark:text-emerald-400'
                  }`}
                >
                  {item.badge}
                </span>
              )}
              {isActive && <ActiveChevron className="w-3.5 h-3.5 text-[#F79C1E]" />}
            </div>
          ) : (
            isActive && (
              <span
                aria-hidden="true"
                className={`w-1.5 h-1.5 rounded-xs bg-[#F79C1E] absolute ${
                  isRtl ? 'left-1.5' : 'right-1.5'
                } top-1/2 -translate-y-1/2`}
              />
            )
          )}
        </button>
      </HoverTooltip>
    );
  };

  return (
    <>
      {/* Desktop Collapsible Sidebar Rail */}
      <aside
        aria-label={t('القائمة الجانبية', 'Sidebar Navigation')}
        className={`hidden lg:flex ${
          isCollapsed ? 'w-18' : 'w-60'
        } nbe-sidebar-surface sticky top-16 self-start z-30 isolate ${
          isRtl ? 'border-l' : 'border-r'
        } border-[#DCDAD5] dark:border-emerald-900/50 flex-col shrink-0 h-[calc(100vh-4rem)] transition-all duration-300 ease-in-out select-none`}
      >
        <div
          className={`px-3.5 pt-3.5 pb-3 border-b border-[#E5E3DEC0] dark:border-emerald-900/40 flex items-center shrink-0 ${
            isCollapsed ? 'justify-center' : 'justify-between'
          }`}
        >
          {!isCollapsed && (
            <span className="text-[11px] font-extrabold text-[#09331F] dark:text-emerald-100 tracking-tight px-1">
              {t('القائمة الرئيسية', 'Main Menu')}
            </span>
          )}
          <HoverTooltip
            description={
              isCollapsed
                ? t('توسيع القائمة الجانبية لعرض مسميات الصفحات', 'Expand sidebar navigation')
                : t('طي القائمة الجانبية لتوسيع مساحة العمل', 'Collapse sidebar navigation')
            }
            side={isRtl ? 'left' : 'right'}
          >
            <button
              type="button"
              onClick={() => setIsCollapsed((prev) => !prev)}
              aria-label={
                isCollapsed
                  ? t('توسيع القائمة الجانبية', 'Expand sidebar')
                  : t('طي القائمة الجانبية', 'Collapse sidebar')
              }
              aria-expanded={!isCollapsed}
              className="w-8 h-8 rounded-lg bg-[#F3F2EE] dark:bg-emerald-950/60 hover:bg-[#E7E5DF] dark:hover:bg-emerald-900/60 text-[#09331F] dark:text-emerald-200 border border-[#D5D3CD] dark:border-emerald-800/60 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#006547] cursor-pointer flex items-center justify-center"
            >
              {isCollapsed ? (
                <PanelRightOpen className="w-4 h-4 text-[#006547] dark:text-[#F79C1E]" />
              ) : (
                <PanelRightClose className="w-4 h-4 text-[#006547] dark:text-[#F79C1E]" />
              )}
            </button>
          </HoverTooltip>
        </div>

        <nav className="p-3 space-y-4 flex-1 overflow-y-auto overflow-x-hidden">
          <div className="space-y-1">
            {!isCollapsed && (
              <div className="px-2 pb-1 text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                {t('التقييم والذكاء الاصطناعي', 'Assessment & AI')}
              </div>
            )}
            {coreItems.map((item) => renderNavItem(item, isCollapsed))}
          </div>

          {governanceItems.length > 0 && (
            <div className="space-y-1 pt-2 border-t border-[#E5E3DE] dark:border-emerald-900/40">
              {!isCollapsed && (
                <div className="px-2 pb-1 text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  {t('الحوكمة والرقابة والتدقيق', 'Governance & Audit')}
                </div>
              )}
              {governanceItems.map((item) => renderNavItem(item, isCollapsed))}
            </div>
          )}
        </nav>

        {!isCollapsed && (
          <div className="px-4 py-3 border-t border-[#E5E3DE] dark:border-emerald-900/40 text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between shrink-0">
            <HoverTooltip
              title={t('إطار الحوكمة المعتمد', 'Governance Framework')}
              description={t(
                'مصفوفة 29 عموداً معتمدة وفق محرك الاحتساب الحتمي وضوابط البنك المركزي المصري.',
                '29-column RCSA matrix aligned with deterministic calculations and CBE standards.'
              )}
              side="top"
            >
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#09331F] dark:text-emerald-200 cursor-help">
                <ShieldCheck className="w-3.5 h-3.5 text-[#006547] dark:text-emerald-400 shrink-0" />
                <span>{t('منهجية RCSA · 29 عموداً', 'RCSA · 29 Columns')}</span>
              </span>
            </HoverTooltip>
          </div>
        )}
      </aside>

      {/* Mobile Slide-Out Navigation Drawer */}
      {isMobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label={t('القائمة الجانبية للجوال', 'Mobile Navigation')}
        >
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs transition-opacity"
            onClick={onCloseMobile}
            aria-hidden="true"
          />

          <aside
            className={`relative z-10 w-72 max-w-[85vw] h-full nbe-sidebar-surface ${
              isRtl ? 'border-l' : 'border-r'
            } border-[#DCDAD5] dark:border-emerald-900/50 shadow-2xl flex flex-col justify-between overflow-y-auto`}
          >
            <div>
              <div className="px-4 py-3.5 border-b border-[#DCDAD5] dark:border-emerald-900/50 bg-[#09331F] text-white flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#F79C1E]" />
                  <span className="text-xs font-extrabold tracking-tight">
                    {t('القائمة الرئيسية للمنظومة', 'Main Navigation')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onCloseMobile}
                  data-testid="mobile-drawer-close-btn"
                  aria-label={t('إغلاق القائمة', 'Close Menu')}
                  className="w-9 h-9 rounded-lg bg-[#0d4229] hover:bg-[#006547] text-white border border-emerald-700/60 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4 text-[#F79C1E]" />
                </button>
              </div>

              <nav className="p-3.5 space-y-4">
                <div className="space-y-1">
                  <div className="px-2 pb-1 text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    {t('التقييم والذكاء الاصطناعي', 'Assessment & AI')}
                  </div>
                  {coreItems.map((item) => renderNavItem(item, false))}
                </div>

                {governanceItems.length > 0 && (
                  <div className="space-y-1 pt-2 border-t border-[#E5E3DE] dark:border-emerald-900/40">
                    <div className="px-2 pb-1 text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                      {t('الحوكمة والرقابة والتدقيق', 'Governance & Audit')}
                    </div>
                    {governanceItems.map((item) => renderNavItem(item, false))}
                  </div>
                )}
              </nav>
            </div>

            <div className="p-3.5 m-3.5 rounded-xl bg-[#F4F5F3] dark:bg-emerald-950/50 border border-[#DCDAD5] dark:border-emerald-900/50 space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#09331F] dark:text-emerald-200">
                <ShieldCheck className="w-3.5 h-3.5 text-[#006547] dark:text-emerald-400 shrink-0" />
                <span>{t('حوكمة المخاطر التشغيلية', 'Operational Risk Governance')}</span>
              </div>
              <p className="text-[10px] text-slate-600 dark:text-slate-300 leading-relaxed">
                {t(
                  'مصفوفة 29 عموداً معتمدة وفق محرك الاحتساب الحتمي وضوابط البنك المركزي المصري.',
                  '29-column RCSA matrix aligned with deterministic scoring and regulatory controls.'
                )}
              </p>
            </div>
          </aside>
        </div>
      )}
    </>
  );
};
