'use client';

import React, { createContext, useContext, useEffect, useSyncExternalStore } from 'react';

type Theme = 'dark' | 'bright';

interface ThemeContextType {
  theme: Theme;
  isBright: boolean;
  toggleTheme: () => void;
  setTheme: (theme: Theme) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);
const THEME_EVENT = 'mentora-theme-change';

function getThemeSnapshot(): Theme {
  if (typeof window === 'undefined') return 'dark';
  try {
    const saved = localStorage.getItem('mentora_theme');
    if (saved === 'bright' || saved === 'dark') return saved;
  } catch {}
  return 'dark';
}

function getServerThemeSnapshot(): Theme {
  return 'dark';
}

function subscribeTheme(onStoreChange: () => void) {
  if (typeof window === 'undefined') return () => {};
  const handler = () => onStoreChange();
  window.addEventListener('storage', handler);
  window.addEventListener(THEME_EVENT, handler);
  return () => {
    window.removeEventListener('storage', handler);
    window.removeEventListener(THEME_EVENT, handler);
  };
}

function applyTheme(targetTheme: Theme) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (targetTheme === 'bright') {
    root.classList.add('bright');
    root.classList.remove('dark');
    root.setAttribute('data-theme', 'bright');
    root.style.colorScheme = 'light';
  } else {
    root.classList.remove('bright');
    root.classList.add('dark');
    root.setAttribute('data-theme', 'dark');
    root.style.colorScheme = 'dark';
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  // useSyncExternalStore returns 'dark' for SSR/hydration and syncs localStorage on client
  // with zero hydration mismatch and no synchronous setState inside an effect.
  const theme = useSyncExternalStore(
    subscribeTheme,
    getThemeSnapshot,
    getServerThemeSnapshot
  );

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const setTheme = (newTheme: Theme) => {
    try {
      localStorage.setItem('mentora_theme', newTheme);
    } catch {}
    applyTheme(newTheme);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(THEME_EVENT));
    }
  };

  const toggleTheme = () => {
    const nextTheme: Theme = theme === 'bright' ? 'dark' : 'bright';
    setTheme(nextTheme);
  };

  return (
    <ThemeContext.Provider
      value={{
        theme,
        isBright: theme === 'bright',
        toggleTheme,
        setTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    // Return fallback if used outside provider
    return {
      theme: 'dark' as Theme,
      isBright: false,
      toggleTheme: () => {},
      setTheme: () => {},
    };
  }
  return context;
}
