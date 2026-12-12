/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://unistyl.es/), etc.
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#000000',
    background: '#ffffff',
    backgroundElement: '#F0F0F3',
    backgroundSelected: '#E0E1E6',
    textSecondary: '#60646C',
  },
  dark: {
    text: '#ffffff',
    background: '#000000',
    backgroundElement: '#212225',
    backgroundSelected: '#2E3135',
    textSecondary: '#B0B4BA',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;

/** Na web as abas ficam no topo, por cima do conteúdo: espaço extra para não cobrir. */
export const TopoAbasWeb = Platform.OS === 'web' ? 64 : 0;

/** Cores dos níveis de risco (as mesmas no tema claro e escuro). */
export const NivelCores = {
  baixo: '#2E9D5B',
  atencao: '#E6A100',
  alerta: '#D64541',
  semDados: '#8A8F98',
} as const;
export const MaxContentWidth = 800;

/**
 * Paleta das telas (Buscar, Meu local, Seguidas, Cidade): o mesmo azul-escuro translúcido
 * dos painéis do mapa, com acento ciano do radar. Fixa, independente do tema do aparelho.
 */
export const Painel = {
  fundo: '#070d1a',
  cartao: '#0f172a',
  cartaoAlto: '#16213a',
  borda: 'rgba(148, 163, 184, 0.16)',
  texto: '#e2e8f0',
  textoForte: '#f8fafc',
  textoSecundario: '#94a3b8',
  textoFraco: '#64748b',
  acento: '#22d3ee',
  acentoForte: '#0ea5e9',
} as const;
