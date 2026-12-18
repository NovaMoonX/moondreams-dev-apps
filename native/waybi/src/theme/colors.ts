import { useColorScheme } from 'react-native';

// Pip's own colours never change with the theme: the owl reads the same on light and dark.
export const PIP = {
  backdrop: '#B4A8CC',
  feather: '#8A5E40',
  wing: '#6E4A32',
  tuft: '#5E3F2C',
  face: '#EAD4B5',
  belly: '#F3E6D2',
  eye: '#F2B544',
  pupil: '#241D30',
  beak: '#E59A3C',
} as const;

export type WaybiColors = {
  background: string;
  surface: string;
  line: string;
  text: string;
  textMuted: string;
  primary: string;
  onPrimary: string;
  tint: string;
  onTint: string;
  live: string;
  liveRing: string;
  stale: string;
  paused: string;
};

const LIGHT: WaybiColors = {
  background: '#FFFFFF',
  surface: '#F6F5F8',
  line: '#E4E1EA',
  text: '#1E1A26',
  textMuted: '#625C6E',
  primary: '#463A5E',
  onPrimary: '#FFFFFF',
  tint: '#ECE8F3',
  onTint: '#463A5E',
  live: '#1F7A52',
  liveRing: '#D5EDE1',
  stale: '#9A6212',
  paused: '#E4E1EA',
};

const DARK: WaybiColors = {
  background: '#16131D',
  surface: '#211C2B',
  line: '#342D41',
  text: '#EEEBF3',
  textMuted: '#A49EB0',
  primary: '#C8BCE0',
  onPrimary: '#1C1726',
  tint: '#2F2840',
  onTint: '#C8BCE0',
  live: '#5FCB97',
  liveRing: '#1E3A2D',
  stale: '#E8B65A',
  paused: '#3A3347',
};

/** Waybi's colours for the system's light or dark appearance. App-level until the shared mobile tokens exist. */
export function useWaybiColors(): WaybiColors {
  return useColorScheme() === 'dark' ? DARK : LIGHT;
}
