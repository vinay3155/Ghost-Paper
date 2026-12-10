import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export type ThemeId = 'astra' | 'cyber' | 'crimson' | 'daylight';

export interface ThemeMeta {
  id: ThemeId;
  label: string;
  tagline: string;
  particleColor: string;
  secondaryColor: string;
  bgGradient: [string, string];
  isLight: boolean;
}

export const THEMES: Record<ThemeId, ThemeMeta> = {
  astra: {
    id: 'astra',
    label: 'Astra Cosmic',
    tagline: 'VertechX Starfield',
    particleColor: '#38bdf8',
    secondaryColor: '#f59e0b',
    bgGradient: ['#060914', '#0f172a'],
    isLight: false,
  },
  cyber: {
    id: 'cyber',
    label: 'Cyber Matrix',
    tagline: 'Encrypted Ops',
    particleColor: '#10b981',
    secondaryColor: '#22d3ee',
    bgGradient: ['#030b09', '#06201a'],
    isLight: false,
  },
  crimson: {
    id: 'crimson',
    label: 'Quantum Crimson',
    tagline: 'Forensic Red-Team',
    particleColor: '#fb7185',
    secondaryColor: '#c084fc',
    bgGradient: ['#0c0512', '#1d0b28'],
    isLight: false,
  },
  daylight: {
    id: 'daylight',
    label: 'Executive Light',
    tagline: 'High-Contrast Stage',
    particleColor: '#0284c7',
    secondaryColor: '#7c3aed',
    bgGradient: ['#f1f5f9', '#e2e8f0'],
    isLight: true,
  },
};

interface ThemeContextValue {
  theme: ThemeId;
  themeMeta: ThemeMeta;
  setTheme: (id: ThemeId) => void;
  animationsEnabled: boolean;
  setAnimationsEnabled: (enabled: boolean) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<ThemeId>('astra');
  const [animationsEnabled, setAnimationsEnabled] = useState(true);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  return (
    <ThemeContext.Provider
      value={{
        theme,
        themeMeta: THEMES[theme],
        setTheme,
        animationsEnabled,
        setAnimationsEnabled,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
