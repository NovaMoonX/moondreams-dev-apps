import { useCSSVariable } from 'uniwind';

// The onboarding scenes are the canvas's flat drawings; each canvas colour maps to one of the app's theme tokens
// (global.css), so the scenes follow light and dark like every screen.
const TOKENS = {
  bg: '--color-background',
  tint: '--color-secondary',
  onTint: '--color-secondary-foreground',
  surface: '--color-muted',
  // A sheet's surface: white in light, the raised gray in dark, as on the canvas.
  sheet: '--color-popover',
  ink: '--color-foreground',
  muted: '--color-muted-foreground',
  line: '--color-border',
  primary: '--color-primary',
  onPrimary: '--color-primary-foreground',
  // The canvas's "icon" colour is Pip's dusk purple, the same in light and dark.
  icon: '--color-dusk',
  live: '--color-live',
  fig: '--color-fig',
  figSoft: '--color-fig-soft',
  road: '--color-road',
  park: '--color-park',
} as const;

export type SceneColors = Record<keyof typeof TOKENS, string>;

const NAMES = Object.keys(TOKENS) as (keyof typeof TOKENS)[];
const VARIABLES = NAMES.map((name) => TOKENS[name]);

export function useSceneColors(): SceneColors {
  const values = useCSSVariable(VARIABLES);
  return Object.fromEntries(NAMES.map((name, index) => [name, String(values[index] ?? '')])) as SceneColors;
}
