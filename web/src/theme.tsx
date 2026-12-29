import React, { createContext, useContext, useEffect, useState } from 'react';

export type ThemeId = 'obsidian' | 'midnight' | 'oled' | 'carbon' | 'daylight';
export type CardDensity = 'comfortable' | 'compact';

export interface ThemePreferences {
  theme: ThemeId;
  accent: string;
  ambientGlow: boolean;
  reducedGlass: boolean;
  density: CardDensity;
}

export const THEME_OPTIONS: Array<{
  id: ThemeId;
  name: string;
  description: string;
  bg: string;
  surface: string;
  border: string;
  fg: string;
}> = [
  { id: 'obsidian', name: 'Obsidian', description: 'Rich charcoal smoked glass', bg: '#09090B', surface: '#14161B', border: '#2A2D36', fg: '#FAFAFA' },
  { id: 'midnight', name: 'Midnight Slate', description: 'Cool graphite-blue glass', bg: '#080B11', surface: '#111722', border: '#243047', fg: '#F4F7FB' },
  { id: 'oled', name: 'OLED Pure Black', description: 'True black crisp hairlines', bg: '#000000', surface: '#0C0C0C', border: '#2C2C2C', fg: '#FFFFFF' },
  { id: 'carbon', name: 'Carbon Warm', description: 'Warm espresso dark tones', bg: '#0F0D0C', surface: '#1D1916', border: '#38302A', fg: '#FAF6F1' },
  { id: 'daylight', name: 'Daylight', description: 'Clean soft stone light mode', bg: '#F5F5F7', surface: '#FFFFFF', border: '#DEDEE3', fg: '#111114' },
];

export const ACCENT_PRESETS: Array<{ name: string; hex: string }> = [
  { name: 'Amber Gold', hex: '#F59E0B' },
  { name: 'Emerald', hex: '#10B981' },
  { name: 'Cyan', hex: '#06B6D4' },
  { name: 'Crimson', hex: '#EF4444' },
  { name: 'Electric Blue', hex: '#3B82F6' },
  { name: 'Rose', hex: '#F43F5E' },
  { name: 'Mono White', hex: '#FAFAFA' },
];

const STORAGE_KEY = 'claimora.ui.theme.v1';

const DEFAULT_PREFS: ThemePreferences = {
  theme: 'obsidian',
  accent: '#F59E0B',
  ambientGlow: true,
  reducedGlass: false,
  density: 'comfortable',
};

function applyThemeToDom(prefs: ThemePreferences) {
  const root = document.documentElement;
  root.setAttribute('data-theme', prefs.theme);
  root.setAttribute('data-glow', prefs.ambientGlow ? 'on' : 'off');
  root.setAttribute('data-glass', prefs.reducedGlass ? 'solid' : 'glass');
  root.setAttribute('data-density', prefs.density);

  const hex = /^#[0-9a-fA-F]{6}$/.test(prefs.accent) ? prefs.accent : DEFAULT_PREFS.accent;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

  // Ensure Mono White stays readable when Daylight theme is active
  const effectiveHex = prefs.theme === 'daylight' && luma > 0.9 ? '#18181B' : hex;
  const er = parseInt(effectiveHex.slice(1, 3), 16);
  const eg = parseInt(effectiveHex.slice(3, 5), 16);
  const eb = parseInt(effectiveHex.slice(5, 7), 16);
  const eLuma = (0.299 * er + 0.587 * eg + 0.114 * eb) / 255;

  root.style.setProperty('--accent', effectiveHex);
  root.style.setProperty('--accent-rgb', `${er}, ${eg}, ${eb}`);
  root.style.setProperty('--accent-soft', `rgba(${er}, ${eg}, ${eb}, ${prefs.theme === 'daylight' ? 0.12 : 0.14})`);
  root.style.setProperty('--accent-border', `rgba(${er}, ${eg}, ${eb}, ${prefs.theme === 'daylight' ? 0.42 : 0.36})`);
  root.style.setProperty('--accent-glow', `rgba(${er}, ${eg}, ${eb}, ${prefs.theme === 'daylight' ? 0.15 : 0.24})`);
  root.style.setProperty('--accent-fg', eLuma > 0.6 ? '#09090B' : '#FAFAFA');
}

interface ThemeContextValue {
  prefs: ThemePreferences;
  updatePrefs: (patch: Partial<ThemePreferences>) => void;
  resetPrefs: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [prefs, setPrefs] = useState<ThemePreferences>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<ThemePreferences>;
        return { ...DEFAULT_PREFS, ...parsed };
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_PREFS;
  });

  useEffect(() => {
    applyThemeToDom(prefs);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // ignore storage errors
    }
  }, [prefs]);

  const updatePrefs = (patch: Partial<ThemePreferences>) => {
    setPrefs((prev) => ({ ...prev, ...patch }));
  };

  const resetPrefs = () => setPrefs(DEFAULT_PREFS);

  return (
    <ThemeContext.Provider value={{ prefs, updatePrefs, resetPrefs }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
