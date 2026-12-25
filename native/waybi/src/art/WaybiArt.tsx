import {
  ART_TOKENS,
  type Art,
  type ArtFont,
  type ArtNode,
  type ArtPalette,
  type ArtRole,
  CIRCLE_PICTURES,
  type CirclePictureId,
  PIP_ART,
  type Paint,
  WAYBI_ART,
  type WaybiArtId,
} from '@shared/waybi/art';
import { Fragment } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect, Text } from 'react-native-svg';
import { useCSSVariable } from 'uniwind';

// The one place the app draws an illustration: the shapes come from packages/shared/src/waybi/art, the copy the
// Waybi web page draws too, and each colour role reads the app's own theme token, so light and dark follow the
// system. `npm run check:waybi-art` refuses drawing anywhere else in the intro, and any art id it doesn't know.

const ROLES = Object.keys(ART_TOKENS) as ArtRole[];
const VARIABLES = ROLES.map((role) => ART_TOKENS[role]);

/** The scenes' type: the canvas sets labels in Nunito 800 and codes in Fredoka 600, both loaded by the root layout. */
const FONTS: Record<ArtFont, string> = {
  label: 'Nunito_800ExtraBold',
  title: 'Fredoka_600SemiBold',
};

function useArtPalette(): ArtPalette {
  const values = useCSSVariable(VARIABLES);
  return Object.fromEntries(ROLES.map((role, index) => [role, String(values[index] ?? '')])) as ArtPalette;
}

function paint(value: Paint | undefined, palette: ArtPalette) {
  if (value === undefined || value === 'none' || value.startsWith('#')) return value;
  return palette[value as ArtRole];
}

function Shape({ node, palette }: { node: ArtNode; palette: ArtPalette }) {
  const shared = {
    fill: paint(node.fill, palette),
    stroke: paint(node.stroke, palette),
    strokeWidth: node.strokeWidth,
    strokeLinecap: node.strokeLinecap,
    strokeLinejoin: node.strokeLinejoin,
    strokeDasharray: node.strokeDasharray,
    opacity: node.opacity,
    transform: node.transform,
  };
  switch (node.kind) {
    case 'rect':
      return <Rect {...shared} x={node.x} y={node.y} width={node.width} height={node.height} rx={node.rx} />;
    case 'circle':
      return <Circle {...shared} cx={node.cx} cy={node.cy} r={node.r} />;
    case 'ellipse':
      return <Ellipse {...shared} cx={node.cx} cy={node.cy} rx={node.rx} ry={node.ry} />;
    case 'path':
      return <Path {...shared} d={node.d} />;
    case 'text':
      return (
        <Text
          {...shared}
          x={node.x}
          y={node.y}
          fontFamily={FONTS[node.font]}
          fontSize={node.fontSize}
          textAnchor={node.textAnchor}
        >
          {node.text}
        </Text>
      );
    case 'group':
      return (
        <G opacity={node.opacity} transform={node.transform}>
          <Shapes nodes={node.children} palette={palette} />
        </G>
      );
  }
}

function Shapes({ nodes, palette }: { nodes: ArtNode[]; palette: ArtPalette }) {
  return (
    <>
      {nodes.map((node, index) => (
        <Fragment key={index}>
          <Shape node={node} palette={palette} />
        </Fragment>
      ))}
    </>
  );
}

function ArtSvg({ art, palette, label }: { art: Art; palette: ArtPalette; label?: string }) {
  return (
    <Svg
      width='100%'
      height='100%'
      viewBox={`0 0 ${art.width} ${art.height}`}
      accessible={label !== undefined}
      accessibilityLabel={label}
      accessibilityRole={label === undefined ? undefined : 'image'}
    >
      <Shapes nodes={art.nodes} palette={palette} />
    </Svg>
  );
}

/**
 * One of Waybi's illustrations, scaled to the width it's given with its shape kept. A drawing with a card sits on
 * its tinted rounded card; the welcome's Pip has its own disc. Decoration: hidden from screen readers, since the
 * screen's words say the same.
 */
export function WaybiArt({ id, className }: { id: WaybiArtId; className?: string }) {
  const palette = useArtPalette();
  const art: Art = WAYBI_ART[id];
  const isCard = art.card !== 'none';
  return (
    <View
      className={className ?? (isCard ? 'w-full overflow-hidden rounded-[28px]' : 'w-full max-w-[300px] self-center')}
      style={{
        aspectRatio: art.width / art.height,
        backgroundColor: isCard ? palette[art.card as ArtRole] : undefined,
      }}
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
    >
      <ArtSvg art={art} palette={palette} />
    </View>
  );
}

/** Pip on its own, `size` points square. Hidden from screen readers unless given a label. */
export function Pip({ size, label }: { size: number; label?: string }) {
  const palette = useArtPalette();
  return (
    <View
      style={{ width: size, height: size }}
      accessibilityElementsHidden={label === undefined}
      importantForAccessibility={label === undefined ? 'no-hide-descendants' : 'yes'}
    >
      <ArtSvg art={PIP_ART} palette={palette} label={label} />
    </View>
  );
}

/** One of the ready-made circle pictures, filling its square (the disc around it cuts it round). Decoration. */
export function CirclePictureArt({ id }: { id: CirclePictureId }) {
  const palette = useArtPalette();
  return (
    <View className='h-full w-full' accessibilityElementsHidden importantForAccessibility='no-hide-descendants'>
      <ArtSvg art={CIRCLE_PICTURES[id]} palette={palette} />
    </View>
  );
}
