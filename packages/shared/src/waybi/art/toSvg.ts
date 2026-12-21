import { ART_PALETTE } from './palette';
import type { Art, ArtNode, Paint } from './types';

// A drawing written out as an SVG file's text, for the files that ship as images (the site's Waybi logo, store
// art): `npm run make:waybi-art` writes them and `npm run check:waybi-art` fails when one differs from this.

const FONT_FAMILY = {
  label: 'Nunito, sans-serif',
  title: 'Fredoka, sans-serif',
} as const;
const FONT_WEIGHT = { label: 800, title: 600 } as const;

const escape = (text: string) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
const kebab = (name: string) =>
  name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

function attributes(values: Record<string, string | number | undefined>) {
  return Object.entries(values)
    .filter(([, value]) => value !== undefined)
    .map(([name, value]) => ` ${kebab(name)}="${escape(String(value))}"`)
    .join('');
}

function node(
  item: ArtNode,
  paint: (value: Paint | undefined) => string | undefined,
): string {
  const common = {
    fill: paint(item.fill),
    stroke: paint(item.stroke),
    strokeWidth: item.strokeWidth,
    strokeLinecap: item.strokeLinecap,
    strokeLinejoin: item.strokeLinejoin,
    strokeDasharray: item.strokeDasharray,
    opacity: item.opacity,
    transform: item.transform,
  };
  switch (item.kind) {
    case 'rect':
      return `<rect${attributes({ x: item.x, y: item.y, width: item.width, height: item.height, rx: item.rx, ...common })}/>`;
    case 'circle':
      return `<circle${attributes({ cx: item.cx, cy: item.cy, r: item.r, ...common })}/>`;
    case 'ellipse':
      return `<ellipse${attributes({ cx: item.cx, cy: item.cy, rx: item.rx, ry: item.ry, ...common })}/>`;
    case 'path':
      return `<path${attributes({ d: item.d, ...common })}/>`;
    case 'text':
      return `<text${attributes({
        x: item.x,
        y: item.y,
        fontFamily: FONT_FAMILY[item.font],
        fontWeight: FONT_WEIGHT[item.font],
        fontSize: item.fontSize,
        textAnchor: item.textAnchor,
        ...common,
      })}>${escape(item.text)}</text>`;
    case 'group':
      return `<g${attributes({ opacity: item.opacity, transform: item.transform })}>${item.children.map((child) => node(child, paint)).join('')}</g>`;
  }
}

/**
 * The drawing as SVG text in the light palette, `size` wide. `background` fills the whole box first (a square app
 * icon) and `inset` shrinks the drawing toward the middle, as a fraction of the box (0.62 for an icon's mark).
 */
export function artToSvg(
  art: Art,
  {
    size,
    background,
    inset = 1,
  }: { size: number; background?: string; inset?: number },
) {
  const palette = ART_PALETTE.light;
  const paint = (value: Paint | undefined) =>
    value === undefined || value === 'none' || value.startsWith('#')
      ? value
      : palette[value as keyof typeof palette];
  const height = Math.round((size * art.height) / art.width);
  const scale = (size * inset) / art.width;
  const offsetX = (size - art.width * scale) / 2;
  const offsetY = (height - art.height * scale) / 2;
  const body = art.nodes.map((item) => node(item, paint)).join('');
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${height}" viewBox="0 0 ${size} ${height}">`,
    background
      ? `<rect width="${size}" height="${height}" fill="${background}"/>`
      : '',
    `<g transform="translate(${offsetX} ${offsetY}) scale(${scale})">${body}</g>`,
    '</svg>',
    '',
  ].join('');
}
