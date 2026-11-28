import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';

export type AppTheme = 'light' | 'dark';
export type AppLanguage = 'ar' | 'en';

interface PreferencesContextType {
  theme: AppTheme;
  lang: AppLanguage;
  dir: 'rtl' | 'ltr';
  isDark: boolean;
  isRtl: boolean;
  setTheme: (theme: AppTheme) => void;
  toggleTheme: () => void;
  setLang: (lang: AppLanguage) => void;
  toggleLang: () => void;
  t: (arText: string, enText: string) => string;
}

const PreferencesContext = createContext<PreferencesContextType | undefined>(undefined);

const THEME_STORAGE_KEY = 'rcsa_theme';
const LANG_STORAGE_KEY = 'rcsa_lang';

function getInitialTheme(): AppTheme {
  if (typeof window === 'undefined') return 'light';
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore storage errors
  }
  return 'light';
}

function getInitialLang(): AppLanguage {
  if (typeof window === 'undefined') return 'ar';
  try {
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'en' || saved === 'ar') return saved;
  } catch {
    // ignore storage errors
  }
  return 'ar';
}

export const PreferencesProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setThemeState] = useState<AppTheme>(getInitialTheme);
  const [lang, setLangState] = useState<AppLanguage>(getInitialLang);

  const dir: 'rtl' | 'ltr' = lang === 'ar' ? 'rtl' : 'ltr';
  const isDark = theme === 'dark';
  const isRtl = lang === 'ar';

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.dir = dir;
    root.lang = lang;
    root.style.colorScheme = theme;
  }, [theme, lang, dir]);

  const setTheme = useCallback((nextTheme: AppTheme) => {
    setThemeState(nextTheme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => {
      const next: AppTheme = prev === 'dark' ? 'light' : 'dark';
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const setLang = useCallback((nextLang: AppLanguage) => {
    setLangState(nextLang);
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, nextLang);
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleLang = useCallback(() => {
    setLangState((prev) => {
      const next: AppLanguage = prev === 'ar' ? 'en' : 'ar';
      try {
        window.localStorage.setItem(LANG_STORAGE_KEY, next);
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const t = useCallback(
    (arText: string, enText: string) => (lang === 'en' ? enText : arText),
    [lang]
  );

  return (
    <PreferencesContext.Provider
      value={{
        theme,
        lang,
        dir,
        isDark,
        isRtl,
        setTheme,
        toggleTheme,
        setLang,
        toggleLang,
        t,
      }}
    >
      {children}
    </PreferencesContext.Provider>
  );
};

export function usePreferences(): PreferencesContextType {
  const ctx = useContext(PreferencesContext);
  if (!ctx) {
    throw new Error('usePreferences must be used within a PreferencesProvider');
  }
  return ctx;
}
