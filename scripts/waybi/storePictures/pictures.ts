import { person } from '../../../packages/shared/src/waybi/art/parts.ts';
import type { Art, ArtRole } from '../../../packages/shared/src/waybi/art/index.ts';
import { PIP, PIP_ART, SKIN } from '../../../packages/shared/src/waybi/art/index.ts';
import { WAYBI_LEVELS, WAYBI_TAGLINE } from '../../../packages/shared/src/waybi/copy/index.ts';
import type { Type } from './kit.ts';
import { at, box, circle, drawing, line, paragraph, pipDisc, textWidth } from './kit.ts';
import { CARD_MAP } from './maps.ts';
import type { Screen } from './screens.ts';
import {
  accountScreen,
  ANDROID,
  avatar,
  BIG_ANDROID,
  breakScreen,
  circlesScreen,
  eachCircleScreen,
  inviteScreen,
  IPHONE,
  levelsScreen,
  mapScreen,
  MOM_HOME,
  personNamed,
  signInScreen,
  welcomeScreen,
  youPin,
} from './screens.ts';
import { coloursFor, fromApp } from './sources.ts';

// Every picture in Waybi's store listings that shows the app: Google Play's four phone screenshots, the App Store's
// frames in its two phone sizes, and the App Store's search picture. `npm run make:waybi-store-pictures`.

export type StorePicture = { file: string; width: number; height: number; svg: string };

const wrap = (width: number, height: number, scale: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width / scale} ${height / scale}">${body}</svg>\n`;

// ---- Google Play: the screens as they are ----------------------------------------------------------------------------

const PLAY: [string, Screen][] = [
  ['waybi-play-1-welcome', welcomeScreen(ANDROID, 'light')],
  ['waybi-play-2-each-circle', eachCircleScreen(ANDROID, 'light')],
  ['waybi-play-3-sign-in', signInScreen(ANDROID, 'light')],
  ['waybi-play-4-your-account', accountScreen(BIG_ANDROID, 'light')],
];
const playPictures: StorePicture[] = PLAY.map(([name, { svg, phone }]) => ({
  file: `google-play/${name}.png`,
  width: 1080,
  height: 2160,
  svg: wrap(1080, 2160, 1080 / phone.width, svg),
}));

// ---- The App Store's frames: one benefit each, on Waybi's plum ---------------------------------------------------------

type Frame = {
  name: string;
  screen: Screen;
  title: string;
  under: string;
  /** The part of the screen lifted off it, the rest dimmed. */
  lifts?: string;
  hasPip?: boolean;
  chip?: string;
  notified?: { title: string; body: string; time: string };
  /** Shows something the app doesn't do yet: kept here and not made, until this is live. */
  waitsFor?: string;
};

const arrived = fromApp('functions/src/apps/waybi/visitAlerts.ts', '`${who} arrived at ${placeName}`')
  .replace(/`/g, '')
  .replace('${who}', 'Mom')
  .replace('${placeName}', 'Home');
const onIphone = { map: mapScreen(IPHONE, 'light'), mapDark: mapScreen(IPHONE, 'dark') };
const FRAMES: Frame[] = [
  { name: '1-hero', screen: onIphone.map, title: WAYBI_TAGLINE, under: 'See your people on one map.', hasPip: true },
  {
    name: '2-share-levels',
    screen: levelsScreen(IPHONE, 'light'),
    title: 'Share more with some, less with others',
    under: `**${WAYBI_LEVELS.onMap.chip}** for family, **${WAYBI_LEVELS.arriveLeave.chip}** for friends.`,
    lifts: 'levels',
  },
  {
    name: '3-hidden',
    screen: onIphone.mapDark,
    title: 'Still see where your family is',
    under: 'While your own location stays with you.',
    chip: `You picked **${WAYBI_LEVELS.nothing.chip}** for Family`,
  },
  {
    name: '4-fresh-spots',
    screen: onIphone.map,
    title: 'Always know how fresh a spot is',
    under: 'An hour-old spot never looks like right now.',
    lifts: 'ages',
  },
  {
    name: '5-break',
    screen: breakScreen(IPHONE, 'dark'),
    title: 'Take a break whenever you need one',
    under: "Your circle sees you're on a break.",
    lifts: 'pause',
  },
  {
    name: '6-arrive-alerts',
    waitsFor: 'arrival notifications (#1707, #1708 and #1723)',
    screen: mapScreen(IPHONE, 'light', MOM_HOME),
    title: 'Know when they get home',
    under: "You're notified when they come and go.",
    notified: {
      title: arrived,
      body: fromApp('functions/src/apps/waybi/visitAlerts.ts', 'Tap to see them on the map.'),
      time: 'now',
    },
  },
  {
    name: '7-invite',
    screen: inviteScreen(IPHONE, 'light'),
    title: 'Make a circle for your people',
    under: 'Invite them with a link or a short code.',
  },
  {
    name: '8-privacy',
    screen: circlesScreen(IPHONE, 'light'),
    title: 'Only the people you add see you',
    under: 'Your circles, your call.',
  },
];
const SIZES = [
  { suffix: '', width: 1320, height: 2868 },
  { suffix: '-6.3in', width: 1206, height: 2622 },
];

const shadow = (id: string, down: number, soft: number, strength: number) =>
  `<filter id="${id}" x="-50%" y="-150%" width="200%" height="450%"><feDropShadow dx="0" dy="${down}" stdDeviation="${soft}" flood-color="#0F0A19" flood-opacity="${strength}"/></filter>`;

const PLUM = coloursFor('light')('primary');
const WIDE = 720;

function frameSvg(frame: Frame, width: number, height: number): string {
  const { screen } = frame;
  const tall = (WIDE * height) / width;
  const shownWidth = Math.min(560, ((tall - 302) * screen.phone.width) / screen.phone.height);
  const scale = shownWidth / screen.phone.width;
  const shownHeight = screen.phone.height * scale;
  const left = (WIDE - shownWidth) / 2;
  const top = tall - shownHeight - 36;
  const isDark = screen.mode === 'dark';
  const ring = isDark ? 0.32 : 0.16;
  const words = {
    width: frame.hasPip ? WIDE - 56 - 150 : WIDE - 112,
    align: frame.hasPip ? 'left' : 'center',
  } as const;
  const title: Type = { face: 'title', size: 50, line: 54 };
  const headline = paragraph(frame.title, title, { fill: '#FFFFFF', balanced: true, ...words });
  const under = paragraph(
    frame.under,
    { face: 'bold', size: 25, line: 32.5 },
    { fill: '#ECE6F5', boldFill: '#FFFFFF', balanced: true, ...words },
  );
  const lifted = frame.lifts ? screen.areas[frame.lifts] : undefined;
  if (frame.lifts && !lifted) throw new Error(`${frame.name}: its screen has no part called ${frame.lifts}`);
  const lift = (area: NonNullable<typeof lifted>) => {
    // Lifted parts grow a little, a tall one less, so it doesn't run over the words above it.
    const grown = Math.min(1.07, 1 + 24 / area.height);
    const [w, h] = [area.width * scale * grown, area.height * scale * grown];
    const x = left + (area.x + area.width / 2) * scale - w / 2;
    const y = top + (area.y + area.height / 2) * scale - h / 2;
    return [
      box({ x: left, y: top, width: shownWidth, height: shownHeight, radius: 42, fill: 'rgba(24,18,36,.30)' }),
      `<g filter="url(#lifted)">${box({ x, y, width: w, height: h, radius: 24, fill: coloursFor(screen.mode)('background') })}</g>`,
      `<clipPath id="lift">${box({ x, y, width: w, height: h, radius: 24, fill: '#000' })}</clipPath>`,
      `<g clip-path="url(#lift)"><g transform="translate(${x - area.x * scale * grown} ${y - area.y * scale * grown}) scale(${scale * grown})">${screen.svg.replace(/map-area|clip-/g, 'lift-$&')}</g></g>`,
      isDark ? box({ x, y, width: w, height: h, radius: 24, border: 'rgba(255,255,255,.3)', borderWidth: 1.5 }) : '',
    ].join('');
  };
  const chip = (text: string) => {
    const type: Type = { face: 'bold', size: 20, line: 28 };
    const wide = textWidth(text.replace(/\*\*/g, ''), { ...type, face: 'extrabold' }) + 44;
    const words = paragraph(text, type, { fill: '#1E1A26', boldFill: PLUM, width: wide, align: 'center' });
    return at(
      left + 16 * scale,
      top + 114 * scale,
      `<g filter="url(#lifted)">${box({ width: wide, height: 52, radius: 26, fill: '#FFFFFF' })}</g>${at(0, 12, words.svg)}`,
    );
  };
  const notified = ({ title: said, body, time }: NonNullable<Frame['notified']>) => {
    const wide = shownWidth + 44;
    return at(
      left - 22,
      top + 62,
      [
        `<g filter="url(#lifted)">${box({ width: wide, height: 104, radius: 26, fill: '#FFFFFF' })}</g>`,
        box({ x: 22, y: 22, width: 60, height: 60, radius: 15, fill: PIP.backdrop }),
        at(29, 29, drawing(PIP_ART, 46, 'light').svg),
        at(100, 18, line(said, { face: 'extrabold', size: 24, line: 34 }, '#1E1A26').svg),
        at(100, 54, line(body, { face: 'regular', size: 21, line: 30 }, '#625C6E').svg),
        at(0, 20, line(time, { face: 'bold', size: 17, line: 28 }, '#625C6E', wide - 24, 'right').svg),
      ].join(''),
    );
  };
  return wrap(
    width,
    height,
    width / WIDE,
    [
      `<defs><radialGradient id="plum" cx=".5" cy="0" r="1" gradientTransform="translate(.5 0) scale(1.2 .7) translate(-.5 0)"><stop offset="0" stop-color="#5B4D7A"/><stop offset=".6" stop-color="${PLUM}"/></radialGradient>`,
      `<radialGradient id="glow"><stop offset="0" stop-color="${PIP.backdrop}" stop-opacity=".2"/><stop offset=".65" stop-color="${PIP.backdrop}" stop-opacity="0"/></radialGradient>`,
      shadow('screen', 30, 28, 0.45),
      shadow('lifted', 18, 20, 0.38),
      `<clipPath id="phone">${box({ x: left, y: top, width: shownWidth, height: shownHeight, radius: 42, fill: '#000' })}</clipPath></defs>`,
      `<rect width="${WIDE}" height="${tall}" fill="url(#plum)"/>`,
      circle(360, tall * 0.42 + 450, 450, 'url(#glow)'),
      at(56, 58, headline.svg),
      at(56, 58 + headline.height + 14, under.svg),
      frame.hasPip ? at(left + shownWidth - 156, top - 138, drawing(PIP_ART, 156, 'light').svg) : '',
      `<g filter="url(#screen)">${box({ x: left - 5, y: top - 5, width: shownWidth + 10, height: shownHeight + 10, radius: 47, fill: `rgba(255,255,255,${ring})` })}</g>`,
      `<g clip-path="url(#phone)"><g transform="translate(${left} ${top}) scale(${scale})">${screen.svg}</g></g>`,
      lifted ? lift(lifted) : '',
      frame.chip ? chip(frame.chip) : '',
      frame.notified ? notified(frame.notified) : '',
    ].join(''),
  );
}

const framePictures: StorePicture[] = SIZES.flatMap(({ suffix, width, height }) =>
  FRAMES.filter((frame) => frame.waitsFor === undefined).map((frame) => ({
    file: `app-store/waybi-appstore-${frame.name}${suffix}.png`,
    width,
    height,
    svg: frameSvg(frame, width, height),
  })),
);

// ---- The App Store's search picture ------------------------------------------------------------------------------------

const GROUP_FLOOR: Pick<Art, 'width' | 'height' | 'card'> = { width: 160, height: 160, card: 'none' };
const groupArt = (about: string, people: [number, number, ArtRole, string][]): Art => ({
  ...GROUP_FLOOR,
  about,
  nodes: people.map(([x, scale, body, skin]) =>
    person({ x, y: 132, scale, body, skin: skin as `#${string}`, fig: 'fig' }),
  ),
});
/** The people in the card's two circles, drawn as the intro draws them. */
const FAMILY = groupArt('Three people.', [
  [42, 0.78, 'figSoft', SKIN.medium],
  [80, 0.9, 'first', SKIN.light],
  [118, 0.72, 'second', SKIN.deep],
]);
const US_TWO = groupArt('Two people.', [
  [58, 0.88, 'first', SKIN.deep],
  [102, 0.84, 'second', SKIN.light],
]);

function searchSvg(): string {
  const ink = '#2A2140';
  const plain = coloursFor('light');
  const card = { x: 975, y: 225, side: 800 };
  const unit = card.side / 400;
  const on = (x: number, y: number) => ({ x: card.x + x * unit, y: card.y + y * unit });
  const PIN = 2.7;
  const pinned = (name: string, x: number, y: number) =>
    avatar(personNamed(name), on(x, y).x, on(x, y).y, plain, { onMap: true, scale: PIN });
  const label = (name: string, when: string, colour: string, x: number, y: number, side: 'left' | 'right') => {
    const type: Type = { face: 'extrabold', size: 50, line: 68 };
    const nameWidth = textWidth(`${name} `, type);
    const wide = 58 + nameWidth + textWidth(when, type) + 30;
    const from = on(x, y);
    const startX = side === 'right' ? from.x : from.x - wide;
    return at(
      startX,
      from.y - 46,
      [
        `<g filter="url(#lifted)">${box({ width: wide, height: 92, radius: 46, fill: '#FFFFFF', border: plain('art-edge'), borderWidth: 3 })}</g>`,
        circle(35, 46, 11, colour),
        at(58, 12, line(name, type, plain('foreground')).svg),
        at(58 + nameWidth, 12, line(when, type, colour).svg),
      ].join(''),
    );
  };
  const group = (x: number, y: number, name: string, people: Art) => {
    const type: Type = { face: 'extrabold', size: 30, line: 40 };
    const wide = textWidth(name, type) + 48;
    return [
      circle(x, y, 122, '#FFFFFF', ' stroke="#D6D1DF" stroke-width="3"'),
      at(x - 110, y - 100, drawing(people, 220, 'light').svg),
      at(
        x - wide / 2,
        y - 150,
        box({ width: wide, height: 52, radius: 26, fill: PLUM }) + at(24, 6, line(name, type, '#FFFFFF').svg),
      ),
    ].join('');
  };
  const pip = { x: card.x + card.side - 44, y: card.y + 34, r: 108 };
  return wrap(
    3840,
    2560,
    2,
    [
      '<defs><linearGradient id="day" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FBF7EF"/><stop offset=".6" stop-color="#F1EAF8"/><stop offset="1" stop-color="#E6DCF3"/></linearGradient>',
      '<radialGradient id="sun"><stop offset="0" stop-color="#F2B544" stop-opacity=".3"/><stop offset="1" stop-color="#F2B544" stop-opacity="0"/></radialGradient>',
      shadow('screen', 30, 28, 0.32),
      shadow('lifted', 8, 11, 0.2),
      `<clipPath id="card">${box({ x: card.x, y: card.y, width: card.side, height: card.side, radius: 64, fill: '#000' })}</clipPath></defs>`,
      '<rect width="1920" height="1280" fill="url(#day)"/><ellipse cx="960" cy="640" rx="900" ry="700" fill="url(#sun)"/>',
      paragraph(WAYBI_TAGLINE, { face: 'title', size: 100, line: 100 }, { fill: ink, width: 800 }).svg.replace(
        /^/,
        '<g transform="translate(130 265)">',
      ) + '</g>',
      at(
        130,
        493,
        line('See your people.', { face: 'extrabold', size: 48, line: 59 }, '#5B4D7A').svg +
          at(0, 59, line('Pick what each circle sees.', { face: 'extrabold', size: 48, line: 59 }, '#5B4D7A').svg),
      ),
      group(252, 920, 'Family', FAMILY),
      group(552, 920, 'Us two', US_TWO),
      `<g filter="url(#screen)">${box({ x: card.x - 8, y: card.y - 8, width: card.side + 16, height: card.side + 16, radius: 72, fill: '#D9D1E4' })}</g>`,
      `<g clip-path="url(#card)">${at(card.x, card.y, drawing(CARD_MAP, card.side, 'light').svg)}</g>`,
      pinned('Kai', 204, 120),
      label('Kai', 'now', plain('live'), 250, 120, 'right'),
      pinned('Mom', 350, 248),
      label('Mom', '4 min', plain('muted-foreground'), 310, 248, 'left'),
      pinned('Theo', 56, 350),
      label('Theo', '1 hr', plain('stale'), 94, 350, 'right'),
      youPin(on(300, 350).x, on(300, 350).y, plain, 2.6),
      `<g filter="url(#screen)"><path transform="translate(${pip.x - pip.r} ${pip.y - pip.r}) scale(${pip.r / 100})" d="M100 225C70 180 6 150 6 98A94 94 0 1 1 194 98C194 150 130 180 100 225Z" fill="${PLUM}"/></g>`,
      pipDisc(pip.x, pip.y - 2, pip.r * 0.8, pip.r * 1.4),
    ].join(''),
  );
}

export const STORE_PICTURES: StorePicture[] = [
  ...playPictures,
  ...framePictures,
  { file: 'app-store/waybi-appstore-search-results-3840x2560.png', width: 3840, height: 2560, svg: searchSvg() },
];
