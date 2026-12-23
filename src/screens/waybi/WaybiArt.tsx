import { Fragment } from 'react';

import {
  type Art,
  type ArtFont,
  type ArtNode,
  type Paint,
  PIP_ART,
  WAYBI_ART,
  type WaybiArtId,
} from '@shared/waybi/art';

import { join } from '@moondreamsdev/dreamer-ui/utils';

import { roleVariable } from './waybiArtCss';

// The one place the site draws a Waybi illustration: the shapes come from packages/shared/src/waybi/art, the copy
// the app's intro draws too, so the page and the app can't drift apart (owner, Dec 21). Each colour role is a CSS
// variable that `WAYBI_ART_CSS` sets for light and dark. `npm run check:waybi-art` refuses drawing anywhere else in
// the Waybi pages, and any art id it doesn't know.

const FONTS: Record<ArtFont, { family: string; weight: number }> = {
  label: { family: 'Nunito, system-ui, sans-serif', weight: 800 },
  title: { family: 'Fredoka, Nunito, sans-serif', weight: 600 },
};

function paint(value: Paint | undefined) {
  if (value === undefined || value === 'none' || value.startsWith('#'))
    return value;
  return `var(${roleVariable(value)})`;
}

function Shape({ node }: { node: ArtNode }) {
  const shared = {
    fill: paint(node.fill),
    stroke: paint(node.stroke),
    strokeWidth: node.strokeWidth,
    strokeLinecap: node.strokeLinecap,
    strokeLinejoin: node.strokeLinejoin,
    strokeDasharray: node.strokeDasharray,
    opacity: node.opacity,
    transform: node.transform,
  };
  switch (node.kind) {
    case 'rect':
      return (
        <rect
          {...shared}
          x={node.x}
          y={node.y}
          width={node.width}
          height={node.height}
          rx={node.rx}
        />
      );
    case 'circle':
      return <circle {...shared} cx={node.cx} cy={node.cy} r={node.r} />;
    case 'ellipse':
      return (
        <ellipse
          {...shared}
          cx={node.cx}
          cy={node.cy}
          rx={node.rx}
          ry={node.ry}
        />
      );
    case 'path':
      return <path {...shared} d={node.d} />;
    case 'text':
      return (
        <text
          {...shared}
          x={node.x}
          y={node.y}
          fontFamily={FONTS[node.font].family}
          fontWeight={FONTS[node.font].weight}
          fontSize={node.fontSize}
          textAnchor={node.textAnchor}
        >
          {node.text}
        </text>
      );
    case 'group':
      return (
        <g opacity={node.opacity} transform={node.transform}>
          <Shapes nodes={node.children} />
        </g>
      );
  }
}

function Shapes({ nodes }: { nodes: ArtNode[] }) {
  return (
    <>
      {nodes.map((node, index) => (
        <Fragment key={index}>
          <Shape node={node} />
        </Fragment>
      ))}
    </>
  );
}

function ArtSvg({ art, className }: { art: Art; className?: string }) {
  return (
    <svg
      viewBox={`0 0 ${art.width} ${art.height}`}
      className={join('block h-auto w-full', className)}
      aria-hidden='true'
      focusable='false'
    >
      <Shapes nodes={art.nodes} />
    </svg>
  );
}

/** One of Waybi's illustrations at the width it's given, on its tinted card where it has one. Decoration only. */
export function WaybiArt({
  id,
  className,
}: {
  id: WaybiArtId;
  className?: string;
}) {
  const art: Art = WAYBI_ART[id];
  if (art.card === 'none') return <ArtSvg art={art} className={className} />;
  return (
    <div
      className={join('overflow-hidden rounded-[28px]', className)}
      style={{ background: `var(${roleVariable(art.card)})` }}
    >
      <ArtSvg art={art} />
    </div>
  );
}

/** Pip on its own, as in the header. */
export function WaybiPip({ className }: { className?: string }) {
  return <ArtSvg art={PIP_ART} className={className} />;
}
