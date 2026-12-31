import { BREAK_ICON } from '@shared/waybi/art';
import { createLucideIcon } from 'lucide-react-native';

const { head, lines } = BREAK_ICON;

/**
 * Taking a break, everywhere it shows: someone with their feet up (owner's pick, Dec 31: a break is "me time"). It means
 * nothing else, and nothing else may mean a break: a cup is a cafe, a pause sign is pausing sharing, a crossed-out eye is
 * Hidden, a battery is power saving and a clock is Last seen (docs/conventions/app-look.md; `npm run levels:check`).
 * Fewer lines than the drawing he picked, so it stays clear at 16 points.
 */
export const BreakIcon = createLucideIcon('TakingABreak', [
  ['circle', { cx: `${head.cx}`, cy: `${head.cy}`, r: `${head.r}`, key: 'head' }],
  ...lines.map((d) => ['path', { d, key: d }] as ['path', { d: string; key: string }]),
]);
