export interface ThemeColors {
  background: string;
  surface: string;
  surfaceStrong: string;
  text: string;
  textMuted: string;
  border: string;
  teal: string;
  tealSoft: string;
  coral: string;
  coralSoft: string;
  indigo: string;
  indigoSoft: string;
  orange: string;
  orangeSoft: string;
  lime: string;
  danger: string;
  shadow: string;
}

export const lightColors: ThemeColors = {
  background: '#FAF3E1',
  surface: '#FFFDF7',
  surfaceStrong: '#FFFFFF',
  text: '#173B3A',
  textMuted: '#5F706D',
  border: '#DFD7C5',
  teal: '#0A7A70',
  tealSoft: '#D9F0EA',
  coral: '#E95A4F',
  coralSoft: '#FBE2DC',
  indigo: '#3B3F8C',
  indigoSoft: '#E5E6F6',
  orange: '#EA8235',
  orangeSoft: '#FBE7D2',
  lime: '#9ACB3C',
  danger: '#B43A34',
  shadow: '#173B3A',
};

export const darkColors: ThemeColors = {
  background: '#101C1C',
  surface: '#172827',
  surfaceStrong: '#203332',
  text: '#F9F3E6',
  textMuted: '#B3C3BF',
  border: '#35504D',
  teal: '#4EC0B2',
  tealSoft: '#193E3A',
  coral: '#FF8579',
  coralSoft: '#472A28',
  indigo: '#AEB2FF',
  indigoSoft: '#292C52',
  orange: '#FFAA66',
  orangeSoft: '#4A3425',
  lime: '#B6DD68',
  danger: '#FF9389',
  shadow: '#000000',
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  huge: 48,
} as const;
