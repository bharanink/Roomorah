import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ThemeMode } from '@roomorah/shared-types';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { Appearance } from 'react-native';
import { mobileTokens, type MobilePalette } from '../theme/tokens';

const MOBILE_THEME_KEY = 'roomorah-mobile-theme';

interface MobileThemeContextValue {
  theme: ThemeMode;
  palette: MobilePalette;
  setTheme: (next: ThemeMode) => void;
  toggleTheme: () => void;
}

const MobileThemeContext = createContext<MobileThemeContextValue | null>(null);

export function MobileThemeProvider({
  children,
  initialTheme,
}: {
  children: ReactNode;
  initialTheme?: ThemeMode;
}) {
  const systemScheme = Appearance.getColorScheme() === 'dark' ? 'dark' : 'light';
  const [theme, setThemeState] = useState<ThemeMode>(initialTheme ?? systemScheme);

  useEffect(() => {
    if (initialTheme) return;
    let active = true;
    AsyncStorage.getItem(MOBILE_THEME_KEY)
      .then((saved) => {
        if (active && (saved === 'light' || saved === 'dark')) {
          setThemeState(saved);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [initialTheme]);

  const setTheme = useCallback((next: ThemeMode) => {
    const safeMode: ThemeMode = next === 'dark' ? 'dark' : 'light';
    setThemeState(safeMode);
    AsyncStorage.setItem(MOBILE_THEME_KEY, safeMode).catch(() => {});
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      AsyncStorage.setItem(MOBILE_THEME_KEY, next).catch(() => {});
      return next;
    });
  }, []);

  return (
    <MobileThemeContext.Provider
      value={{
        theme,
        palette: mobileTokens[theme],
        setTheme,
        toggleTheme,
      }}
    >
      {children}
    </MobileThemeContext.Provider>
  );
}

export function useMobileTheme(): MobileThemeContextValue {
  const ctx = useContext(MobileThemeContext);
  if (!ctx) {
    throw new Error('useMobileTheme must be used within MobileThemeProvider');
  }
  return ctx;
}
