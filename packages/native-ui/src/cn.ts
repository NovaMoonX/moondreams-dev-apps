/** Joins class names, dropping the empty ones: `cn('px-6', isOpen && 'pb-2')`. */
export function cn(...names: (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(' ');
}
