/** An SVG wider or taller than this is a drawing, not an icon. */
export const ICON_MAX = 64;

/** The SVG boxes in a file whose viewBox is bigger than an icon's, or is worked out rather than written. */
export function illustrationBoxes(source: string): string[] {
  const written = Array.from(
    source.matchAll(/viewBox=\{?['"`]\s*-?[\d.]+[\s,]+-?[\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)\s*['"`]\}?/g),
  )
    .filter((match) => Number(match[1]) > ICON_MAX || Number(match[2]) > ICON_MAX)
    .map((match) => match[0]);
  const computed = Array.from(
    source.matchAll(/viewBox=\{(?!['"`]\s*-?[\d.]+[\s,]+-?[\d.]+[\s,]+[\d.]+[\s,]+[\d.]+\s*['"`]\})[^}]*\}/g),
    (match) => match[0],
  );
  return [...written, ...computed];
}
