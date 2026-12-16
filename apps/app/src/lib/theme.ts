import { useColorScheme } from 'react-native';

const light = {
  bg: '#FAF8F5',
  card: '#FFFFFF',
  border: '#E7E2DA',
  text: '#1F1D1A',
  muted: '#6F6A62',
  accent: '#2F6B4F',
  accentText: '#FFFFFF',
  heart: '#C8413B',
  danger: '#B3261E',
  soft: '#EFEBE4',
};

const dark: typeof light = {
  bg: '#141311',
  card: '#1D1C19',
  border: '#2E2C28',
  text: '#F2EFEA',
  muted: '#A39E95',
  accent: '#6FBF95',
  accentText: '#0F1A14',
  heart: '#F07167',
  danger: '#F2B8B5',
  soft: '#26241F',
};

export type Palette = typeof light;

export function useColors(): Palette {
  return useColorScheme() === 'dark' ? dark : light;
}

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 16, pill: 999 } as const;
export const MAX_WIDTH = 640;
