import { useEffect, useMemo, useRef, useState } from 'react';

import type { Core, StylesheetJson } from 'cytoscape';

import AccountPill from '@apps/runway/components/AccountPill';

import { ROUTE_WORDS } from '@apps/runway/constants';
import type { MoneyRoute } from '@apps/runway/types';
import {
  getRouteMapHeight,
  layoutRoutes,
} from '@apps/runway/utils/routeLayout';

export interface RouteMapAccount {
  id: string;
  name: string;
  institution: string;
  lastFour: string | null;
  linkId: string | null;
}

interface MoneyRoutesMapProps {
  accounts: readonly RouteMapAccount[];
  routes: readonly MoneyRoute[];
  selectedId: string | null;
  onTapAccount: (accountId: string) => void;
  onTapEmpty: () => void;
  onTapRoute: (route: MoneyRoute) => void;
}

interface MapColours {
  foreground: string;
  mutedForeground: string;
  muted: string;
  primary: string;
  border: string;
  card: string;
}

const TOKENS: Record<keyof MapColours, string> = {
  foreground: '--color-foreground',
  mutedForeground: '--color-muted-foreground',
  muted: '--color-muted',
  primary: '--color-primary',
  border: '--color-border',
  card: '--color-card',
};

const FALLBACK_RGB = 'rgb(100, 116, 139)';

// The graph library parses only hex, rgb and hsl, and the theme's tokens are oklch, so each is painted and read back.
const toRgb = (context: CanvasRenderingContext2D | null, colour: string) => {
  if (!context || colour === '') return FALLBACK_RGB;
  context.clearRect(0, 0, 1, 1);
  context.fillStyle = FALLBACK_RGB;
  context.fillStyle = colour;
  context.fillRect(0, 0, 1, 1);
  const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
  return `rgb(${red}, ${green}, ${blue})`;
};

const readColours = (): MapColours => {
  const style = getComputedStyle(document.documentElement);
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  return Object.fromEntries(
    Object.entries(TOKENS).map(([key, token]) => [
      key,
      toRgb(context, style.getPropertyValue(token).trim()),
    ]),
  ) as unknown as MapColours;
};

const WIDE_FROM_PX = 560;
const PILL_WIDTH = 184;
const PILL_HEIGHT = 48;
const PAD_X = 100;
const PAD_Y = 48;
const MAX_ZOOM = 1.1;
const ANIMATION_MS = 260;

const buildStyle = (colours: MapColours): StylesheetJson => [
  {
    selector: 'node',
    style: {
      width: PILL_WIDTH,
      height: PILL_HEIGHT,
      shape: 'round-rectangle',
      'corner-radius': String(PILL_HEIGHT / 2),
      'background-opacity': 0,
      'border-width': 0,
    },
  },
  {
    selector: 'edge',
    style: {
      width: 2.5,
      'curve-style': 'bezier',
      'line-color': colours.mutedForeground,
      'target-arrow-color': colours.mutedForeground,
      'target-arrow-shape': 'triangle',
      'arrow-scale': 1.3,
      'target-distance-from-node': 3,
      'source-distance-from-node': 3,
    },
  },
];

const prefersReducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Draws each open account as a pill and each route as an arrow; the parent owns what a tap means. */
function MoneyRoutesMap({
  accounts,
  routes,
  selectedId,
  onTapAccount,
  onTapEmpty,
  onTapRoute,
}: MoneyRoutesMapProps) {
  const container = useRef<HTMLDivElement>(null);
  const [cy, setCy] = useState<Core | null>(null);
  const [isFailed, setIsFailed] = useState(false);
  const [width, setWidth] = useState(0);
  const [spots, setSpots] = useState<{
    zoom: number;
    points: Record<string, { x: number; y: number }>;
  }>({ zoom: 1, points: {} });
  const [colourSignature, setColourSignature] = useState(() =>
    JSON.stringify(readColours()),
  );
  const handlers = useRef({ onTapAccount, onTapEmpty, onTapRoute });
  const drawn = useRef<string | null>(null);

  const isHorizontal = width >= WIDE_FROM_PX;
  const ids = useMemo(() => accounts.map((account) => account.id), [accounts]);
  const layout = useMemo(
    () => layoutRoutes(ids, routes, isHorizontal),
    [ids, routes, isHorizontal],
  );
  const height = getRouteMapHeight(layout, isHorizontal);
  const signature = JSON.stringify([
    accounts.map((account) => [account.id, account.name]),
    routes.map((route) => [route.fromAccountId, route.toAccountId]),
    isHorizontal,
  ]);

  useEffect(() => {
    handlers.current = { onTapAccount, onTapEmpty, onTapRoute };
  });

  useEffect(() => {
    const node = container.current;
    if (!node) return;
    const observer = new ResizeObserver(() => setWidth(node.clientWidth));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const observer = new MutationObserver(() =>
      setColourSignature(JSON.stringify(readColours())),
    );
    observer.observe(document.documentElement, { attributes: true });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let isCancelled = false;
    let made: Core | null = null;
    import('cytoscape')
      .then(({ default: cytoscape }) => {
        if (isCancelled || !container.current) return;
        made = cytoscape({
          container: container.current,
          elements: [],
          style: buildStyle(readColours()),
          userPanningEnabled: false,
          userZoomingEnabled: false,
          boxSelectionEnabled: false,
          autoungrabify: true,
        });
        const reportSpots = () => {
          const next = Object.fromEntries(
            made?.nodes().map((node) => [node.id(), node.renderedPosition()]) ??
              [],
          );
          const zoom = made?.zoom() ?? 1;
          setSpots((current) =>
            current.zoom === zoom &&
            Object.keys(next).length === Object.keys(current.points).length &&
            Object.entries(next).every(
              ([id, point]) =>
                current.points[id]?.x === point.x &&
                current.points[id]?.y === point.y,
            )
              ? current
              : { zoom, points: next },
          );
        };
        made.on('render viewport position add remove', reportSpots);
        made.on('tap', (event) => {
          if (event.target === made) handlers.current.onTapEmpty();
          else if (event.target.isNode()) return;
          else
            handlers.current.onTapRoute({
              fromAccountId: event.target.data('source') as string,
              toAccountId: event.target.data('target') as string,
            });
        });
        drawn.current = null;
        setCy(made);
      })
      .catch((error: unknown) => {
        console.error('The routes map did not load', error);
        if (!isCancelled) setIsFailed(true);
      });
    return () => {
      isCancelled = true;
      made?.destroy();
      setCy(null);
    };
  }, []);

  useEffect(() => {
    cy?.style(buildStyle(JSON.parse(colourSignature) as MapColours));
  }, [cy, colourSignature]);

  useEffect(() => {
    if (!cy || width === 0) return;
    const isFirst = drawn.current === null;
    const isAnimated = !isFirst && !prefersReducedMotion();
    cy.resize();
    if (drawn.current !== signature) {
      cy.batch(() => {
        cy.elements().remove();
        cy.add([
          ...accounts.map((account) => ({
            group: 'nodes' as const,
            data: { id: account.id, label: account.name },
            position: layout.positions[account.id] ?? { x: 0, y: 0 },
          })),
          ...routes.map((route) => ({
            group: 'edges' as const,
            data: {
              id: `${route.fromAccountId}>${route.toAccountId}`,
              source: route.fromAccountId,
              target: route.toAccountId,
            },
          })),
        ]);
      });
      drawn.current = signature;
    }
    const points = Object.values(layout.positions);
    const xs = points.map((point) => point.x);
    const ys = points.map((point) => point.y);
    const box = {
      left: Math.min(...xs) - PAD_X,
      right: Math.max(...xs) + PAD_X,
      top: Math.min(...ys) - PAD_Y,
      bottom: Math.max(...ys) + PAD_Y,
    };
    const boxWidth = box.right - box.left;
    const boxHeight = box.bottom - box.top;
    const zoom = Math.min(MAX_ZOOM, width / boxWidth, cy.height() / boxHeight);
    const pan = {
      x: width / 2 - zoom * ((box.left + box.right) / 2),
      y: cy.height() / 2 - zoom * ((box.top + box.bottom) / 2),
    };
    if (!isAnimated) {
      cy.nodes().forEach((node) => {
        node.position(layout.positions[node.id()] ?? node.position());
      });
      cy.viewport({ zoom, pan });
      return;
    }
    cy.layout({
      name: 'preset',
      positions: layout.positions,
      animate: true,
      animationDuration: ANIMATION_MS,
      fit: false,
    }).run();
    cy.animate({ zoom, pan, duration: ANIMATION_MS });
  }, [cy, accounts, routes, layout, signature, width, height]);

  if (isFailed) {
    return (
      <p className='text-muted-foreground text-sm'>{ROUTE_WORDS.loadFailed}</p>
    );
  }

  return (
    <div
      className='border-border bg-card relative w-full touch-pan-y overflow-hidden rounded-2xl border'
      style={{ height }}
      aria-label={ROUTE_WORDS.mapLabel}
      role='group'
    >
      <div ref={container} className='h-full w-full' />
      {accounts.map((account) => {
        const spot = spots.points[account.id];
        if (!spot) return null;
        return (
          <div
            key={account.id}
            className='absolute top-0 left-0'
            style={{
              transform: `translate(${spot.x}px, ${spot.y}px) translate(-50%, -50%) scale(${spots.zoom})`,
            }}
          >
            <AccountPill
              account={account}
              isPicked={account.id === selectedId}
              onClick={() => onTapAccount(account.id)}
              className='w-46'
            />
          </div>
        );
      })}
    </div>
  );
}

export default MoneyRoutesMap;
