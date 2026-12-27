import type { LucideIcon } from 'lucide-react-native';
import { useCSSVariable } from 'uniwind';

/** The icon before a debug trigger's label: 16, muted, hidden from the screen reader since the label says it. */
export function DebugIcon({ icon: Shape }: { icon: LucideIcon }) {
  const color = String(useCSSVariable('--color-muted-foreground') ?? '');
  return <Shape size={16} color={color} strokeWidth={2} accessibilityElementsHidden importantForAccessibility='no' />;
}
