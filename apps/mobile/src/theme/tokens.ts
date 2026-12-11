import type { ThemeMode } from '@roomorah/shared-types';

export interface MobilePalette {
  mode: ThemeMode;
  canvas: string;
  surface: string;
  subtle: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  primary: string;
  primaryText: string;
  secondary: string;
  warningBg: string;
  warningText: string;
  errorBg: string;
  errorText: string;
  successBg: string;
  successText: string;
}

export const mobileTokens: Record<ThemeMode, MobilePalette> = {
  light: {
    mode: 'light',
    canvas: '#F8FAFC',
    surface: '#FFFFFF',
    subtle: '#F1F5F9',
    textPrimary: '#0F172A',
    textSecondary: '#475569',
    textMuted: '#64748B',
    border: '#E2E8F0',
    primary: '#4F46E5',
    primaryText: '#FFFFFF',
    secondary: '#0D9488',
    warningBg: '#FFFBEB',
    warningText: '#B45309',
    errorBg: '#FEF2F2',
    errorText: '#B91C1C',
    successBg: '#ECFDF5',
    successText: '#047857',
  },
  dark: {
    mode: 'dark',
    canvas: '#0B1120',
    surface: '#111827',
    subtle: '#1E293B',
    textPrimary: '#F8FAFC',
    textSecondary: '#CBD5E1',
    textMuted: '#94A3B8',
    border: '#1E293B',
    primary: '#6366F1',
    primaryText: '#FFFFFF',
    secondary: '#14B8A6',
    warningBg: 'rgba(245, 158, 11, 0.16)',
    warningText: '#FCD34D',
    errorBg: 'rgba(239, 68, 68, 0.16)',
    errorText: '#FCA5A5',
    successBg: 'rgba(16, 185, 129, 0.16)',
    successText: '#6EE7B7',
  },
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
} as const;

export const radius = {
  md: 12,
  lg: 16,
  full: 999,
} as const;
