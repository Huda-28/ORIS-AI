import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext.js';
import { usePreferences } from '../context/PreferencesContext.js';
import { Lock, AlertCircle, ShieldCheck, Sun, Moon, Languages } from 'lucide-react';

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const { isDark, isRtl, lang, dir, toggleTheme, toggleLang, t } = usePreferences();
  const [employeeId, setEmployeeId] = useState('EMP-1001');
  const [password, setPassword] = useState('NBE@2026!');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    const result = await login(employeeId, password);
    setIsLoading(false);

    if (!result.success) {
      setError(
        result.error ||
          t(
            'فشل تسجيل الدخول. تحقق من الرقم الوظيفي وكلمة المرور.',
            'Sign in failed. Verify your employee ID and password.'
          )
      );
    }
  };

  const setDemoUser = (id: string) => {
    setEmployeeId(id);
    setPassword('NBE@2026!');
    setError(null);
  };

  return (
    <div
      dir={dir}
      className="min-h-screen nbe-login-surface flex flex-col justify-center items-center p-3.5 sm:p-5 relative isolate overflow-hidden font-['Cairo']"
    >
      {/* Layered NBE Ambient Lighting & Subtle Architectural Curves */}
      <div className="pointer-events-none absolute inset-0 nbe-login-brushed -z-10" />
      <div className="pointer-events-none absolute inset-0 nbe-login-grain mix-blend-multiply dark:opacity-20 -z-10" />
      <div className="pointer-events-none absolute -top-40 -right-40 w-[36rem] h-[36rem] rounded-full bg-white/80 dark:bg-emerald-950/25 blur-3xl -z-10" />
      <div className="pointer-events-none absolute -bottom-48 -left-40 w-[36rem] h-[36rem] rounded-full bg-[#006547]/10 dark:bg-[#006547]/20 blur-3xl -z-10" />

      {/* Top Quick Theme & Language Switcher Bar */}
      <div className="w-full max-w-md flex items-center justify-end gap-2 mb-3">
        <button
          type="button"
          data-testid="login-theme-toggle-btn"
          onClick={toggleTheme}
          className="px-3 py-1.5 rounded-xl bg-white/90 dark:bg-[#13201B] border border-[#DCDAD5] dark:border-emerald-900/60 text-xs font-bold text-[#09331F] dark:text-emerald-100 flex items-center gap-1.5 shadow-2xs cursor-pointer hover:border-[#006547]"
        >
          {isDark ? <Sun className="w-3.5 h-3.5 text-[#F79C1E]" /> : <Moon className="w-3.5 h-3.5 text-[#006547]" />}
          <span>{isDark ? t('فاتح', 'Light') : t('داكن', 'Dark')}</span>
        </button>
        <button
          type="button"
          data-testid="login-lang-toggle-btn"
          onClick={toggleLang}
          className="px-3 py-1.5 rounded-xl bg-white/90 dark:bg-[#13201B] border border-[#DCDAD5] dark:border-emerald-900/60 text-xs font-bold text-[#09331F] dark:text-emerald-100 flex items-center gap-1.5 shadow-2xs cursor-pointer hover:border-[#006547] font-mono"
        >
          <Languages className="w-3.5 h-3.5 text-[#006547] dark:text-[#F79C1E]" />
          <span>{lang === 'ar' ? 'EN' : 'عربي'}</span>
        </button>
      </div>

      {/* Main Executive Card */}
      <div
        className={`w-full max-w-md bg-white dark:bg-[#13201B] rounded-2xl shadow-lg border border-[#DCDAD5] dark:border-emerald-900/60 overflow-hidden ${
          isRtl ? 'text-right' : 'text-left'
        }`}
      >
        {/* Header with ORCA AI Platform Logo */}
        <div className="bg-[#074723] px-5 py-6 sm:p-7 text-white text-center relative border-b-2 border-[#F79C1E]">
          <div className="w-56 sm:w-64 mx-auto mb-3 rounded-xl overflow-hidden shadow-md border border-[#F79C1E]/40 bg-[#074723]">
            <img
              src="/assets/aistudio/WhatsApp_Image_2026-11-29_at_19.20.26_c7618600.jpeg"
              alt="ORCA AI Platform"
              referrerPolicy="no-referrer"
              className="w-full h-auto object-contain block"
            />
          </div>
          <h1 className="text-base sm:text-lg font-extrabold tracking-tight">
            {t('ORCA AI Platform — بوابة تقييم المخاطر والرقابة', 'ORCA AI Platform — Operational Risk & Control Portal')}
          </h1>
          <p className="text-[11px] sm:text-xs text-emerald-100/90 mt-1 flex items-center justify-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#F79C1E] shrink-0" />
            <span>
              {t(
                'منظومة RCSA المركزية وفق معايير الحوكمة والرقابة المصرفية',
                'Centralized RCSA Platform aligned with Banking Governance Standards'
              )}
            </span>
          </p>
        </div>

        {/* Login Form */}
        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4">
          {error && (
            <div className="bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-xl p-3 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-[#09331F] dark:text-emerald-100 mb-1.5">
              {t('الرقم الوظيفي المصرفي (Employee ID):', 'Employee ID:')}
            </label>
            <input
              type="text"
              required
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
              className="w-full min-h-11 px-3.5 py-2.5 text-sm bg-[#F8F8F6] dark:bg-[#0D1613] border border-[#DCDAD5] dark:border-emerald-900/60 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-[#101C18] focus:ring-2 focus:ring-[#006547] text-left font-mono tabular-nums text-slate-900 dark:text-slate-100"
              placeholder="EMP-XXXX"
              dir="ltr"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#09331F] dark:text-emerald-100 mb-1.5">
              {t('كلمة المرور:', 'Password:')}
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full min-h-11 px-3.5 py-2.5 text-sm bg-[#F8F8F6] dark:bg-[#0D1613] border border-[#DCDAD5] dark:border-emerald-900/60 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-[#101C18] focus:ring-2 focus:ring-[#006547] text-left font-mono text-slate-900 dark:text-slate-100"
              placeholder="••••••••"
              dir="ltr"
            />
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full min-h-11 py-2.5 px-4 bg-[#006547] hover:bg-[#09331F] text-white font-bold rounded-xl text-sm transition-all shadow-xs disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
          >
            {isLoading
              ? t('جارٍ التحقق والمصادقة...', 'Authenticating...')
              : t('تسجيل الدخول للمنظومة', 'Sign In to Platform')}
            <Lock className="w-4 h-4 text-[#F79C1E]" />
          </button>
        </form>

        {/* Quick Demo Accounts Selection - DEV ONLY */}
        {import.meta.env.DEV && (
          <div className="p-4 sm:p-5 bg-[#F8F8F6] dark:bg-[#0E1814] border-t border-[#E5E3DE] dark:border-emerald-900/40">
            <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-2.5 flex items-center justify-between gap-2">
              <span className="text-[#09331F] dark:text-emerald-100">
                {t('حسابات تجريبية لاختبار الصلاحيات', 'Demo Accounts')}{' '}
                <span className="text-slate-400">·</span>{' '}
                <span className="font-mono text-[10px] text-amber-800 dark:text-amber-300">DEV</span>
              </span>
              <span className="text-[10px] text-[#006547] dark:text-emerald-400 font-mono font-bold tabular-nums">
                NBE@2026!
              </span>
            </div>
            <div className={`grid grid-cols-1 sm:grid-cols-2 gap-2 ${isRtl ? 'text-right' : 'text-left'}`}>
              <button
                type="button"
                onClick={() => setDemoUser('EMP-1001')}
                className={`p-2.5 rounded-xl border transition-all cursor-pointer ${
                  isRtl ? 'text-right' : 'text-left'
                } ${
                  employeeId === 'EMP-1001'
                    ? 'border-[#006547] bg-emerald-50/80 dark:bg-emerald-950/60 text-[#09331F] dark:text-emerald-100 font-bold ring-1 ring-[#006547]/30'
                    : 'border-[#DCDAD5] dark:border-emerald-900/50 bg-white dark:bg-[#13201B] text-slate-700 dark:text-slate-200 hover:border-[#006547]/50'
                }`}
              >
                <div className="text-[11px] font-bold">{t('أحمد محمود · Maker', 'Ahmed Mahmoud · Maker')}</div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {t('القروض المشتركة / الحسابات / نقاط البيع', 'Syndicated / Accounts / POS')}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setDemoUser('EMP-2002')}
                className={`p-2.5 rounded-xl border transition-all cursor-pointer ${
                  isRtl ? 'text-right' : 'text-left'
                } ${
                  employeeId === 'EMP-2002'
                    ? 'border-[#006547] bg-emerald-50/80 dark:bg-emerald-950/60 text-[#09331F] dark:text-emerald-100 font-bold ring-1 ring-[#006547]/30'
                    : 'border-[#DCDAD5] dark:border-emerald-900/50 bg-white dark:bg-[#13201B] text-slate-700 dark:text-slate-200 hover:border-[#006547]/50'
                }`}
              >
                <div className="text-[11px] font-bold">{t('سارة إبراهيم · Checker', 'Sara Ibrahim · Checker')}</div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {t('مراجعة واعتماد (القروض/الحسابات/POS)', 'Review & Approve (Loans/Acct/POS)')}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setDemoUser('EMP-3003')}
                className={`p-2.5 rounded-xl border transition-all cursor-pointer ${
                  isRtl ? 'text-right' : 'text-left'
                } ${
                  employeeId === 'EMP-3003'
                    ? 'border-[#006547] bg-emerald-50/80 dark:bg-emerald-950/60 text-[#09331F] dark:text-emerald-100 font-bold ring-1 ring-[#006547]/30'
                    : 'border-[#DCDAD5] dark:border-emerald-900/50 bg-white dark:bg-[#13201B] text-slate-700 dark:text-slate-200 hover:border-[#006547]/50'
                }`}
              >
                <div className="text-[11px] font-bold">{t('كريم حسام · Maker', 'Karim Hossam · Maker')}</div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {t('عمليات نقاط البيع (POS)', 'POS Operations')}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setDemoUser('EMP-4004')}
                className={`p-2.5 rounded-xl border transition-all cursor-pointer ${
                  isRtl ? 'text-right' : 'text-left'
                } ${
                  employeeId === 'EMP-4004'
                    ? 'border-[#006547] bg-emerald-50/80 dark:bg-emerald-950/60 text-[#09331F] dark:text-emerald-100 font-bold ring-1 ring-[#006547]/30'
                    : 'border-[#DCDAD5] dark:border-emerald-900/50 bg-white dark:bg-[#13201B] text-slate-700 dark:text-slate-200 hover:border-[#006547]/50'
                }`}
              >
                <div className="text-[11px] font-bold">{t('منى كمال · Checker', 'Mona Kamal · Checker')}</div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {t('مراجعة نقاط البيع (POS)', 'POS Checker')}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setDemoUser('EMP-9009')}
                className={`p-2.5 rounded-xl border transition-all cursor-pointer ${
                  isRtl ? 'text-right' : 'text-left'
                } ${
                  employeeId === 'EMP-9009'
                    ? 'border-[#006547] bg-emerald-50/80 dark:bg-emerald-950/60 text-[#09331F] dark:text-emerald-100 font-bold ring-1 ring-[#006547]/30'
                    : 'border-[#DCDAD5] dark:border-emerald-900/50 bg-white dark:bg-[#13201B] text-slate-700 dark:text-slate-200 hover:border-[#006547]/50'
                }`}
              >
                <div className="text-[11px] font-bold">{t('طارق رضوان · Admin', 'Tarek Radwan · Admin')}</div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {t('مدير المخاطر المركزية', 'Central Risk Admin')}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setDemoUser('EMP-8008')}
                className={`p-2.5 rounded-xl border transition-all cursor-pointer ${
                  isRtl ? 'text-right' : 'text-left'
                } ${
                  employeeId === 'EMP-8008'
                    ? 'border-[#006547] bg-emerald-50/80 dark:bg-emerald-950/60 text-[#09331F] dark:text-emerald-100 font-bold ring-1 ring-[#006547]/30'
                    : 'border-[#DCDAD5] dark:border-emerald-900/50 bg-white dark:bg-[#13201B] text-slate-700 dark:text-slate-200 hover:border-[#006547]/50'
                }`}
              >
                <div className="text-[11px] font-bold">{t('هدى سامي · Auditor', 'Huda Sami · Auditor')}</div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {t('التفتيش والرقابة الداخلية', 'Internal Audit & Inspection')}
                </div>
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="text-center text-[11px] text-slate-600 dark:text-slate-400 mt-4 max-w-md font-medium px-2">
        {t(
          'ORCA AI Platform © 2026. يخضع الدخول لسياسات الرقابة الداخلية وسجلات التدقيق المعتمدة.',
          'ORCA AI Platform © 2026. Access subject to internal audit & security governance.'
        )}
      </div>
    </div>
  );
};
