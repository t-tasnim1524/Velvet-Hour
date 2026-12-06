'use client';

import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { getThemeConfig } from '@/lib/themes';
import type { ThemeId } from '@/types/database';

interface ThemeContextValue {
  theme: ThemeId;
  mode: 'light' | 'dark';
  setTheme: (theme: ThemeId) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'deep-burgundy',
  mode: 'light',
  setTheme: () => {},
});

export function useVelvetTheme() {
  return useContext(ThemeContext);
}

function hexToRgbChannels(hex: string): string | null {
  const clean = hex.trim().replace('#', '');
  if (clean.length !== 6) return null;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
  return `${r} ${g} ${b}`;
}

export function ThemeProvider({
  initialTheme,
  children,
}: {
  initialTheme: ThemeId;
  children: React.ReactNode;
}) {
  const [theme, setThemeState] = useState<ThemeId>(initialTheme);
  const appliedThemeRef = useRef<ThemeId | null>(null);

  useEffect(() => {
    try {
      const localOverride = window.localStorage.getItem('vh_custom_theme_override') as ThemeId | null;
      if (localOverride && initialTheme === 'deep-burgundy') {
        setThemeState(localOverride);
        return;
      }
    } catch {
      // ignore storage unavailability
    }
    setThemeState(initialTheme);
  }, [initialTheme]);

  const setTheme = (next: ThemeId) => {
    setThemeState(next);
  };

  const config = useMemo(() => getThemeConfig(theme), [theme]);

  useEffect(() => {
    if (appliedThemeRef.current === theme) return;
    appliedThemeRef.current = theme;

    const root = document.documentElement;
    root.style.colorScheme = config.mode;
    root.dataset.themeMode = config.mode;
    if (config.mode === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }

    Object.entries(config.cssVars).forEach(([key, value]) => {
      root.style.setProperty(key, value);
      const rgb = hexToRgbChannels(value);
      if (rgb) {
        root.style.setProperty(`${key}-rgb`, rgb);
      }
    });
  }, [theme, config]);

  const contextValue = useMemo(
    () => ({ theme, mode: config.mode, setTheme }),
    [theme, config.mode]
  );

  return (
    <ThemeContext.Provider value={contextValue}>
      {children}
    </ThemeContext.Provider>
  );
}
