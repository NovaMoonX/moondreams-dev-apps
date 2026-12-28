import { pictureFromName } from '../../../native/waybi/src/circles/pictureModel.ts';
import { formatAge, formatClock } from '../../../native/waybi/src/data/freshness.ts';
import { whereLine, type WhereInput } from '../../../native/waybi/src/map/whereLine.ts';
import { CIRCLE_PICTURES } from '../../../packages/shared/src/waybi/art/index.ts';
import { WAYBI_LEVELS } from '../../../packages/shared/src/waybi/copy/index.ts';
import type { Piece, Type } from './kit.ts';
import {
  at,
  box,
  button,
  circle,
  drawing,
  icon,
  line,
  lineHeight,
  padded,
  paragraph,
  pipDisc,
  stack,
  textWidth,
} from './kit.ts';
import { PHONE_MAP } from './maps.ts';
import type { Colours, Mode } from './sources.ts';
import { coloursFor, fromApp, labelFrom, visibleTabs } from './sources.ts';
import systemWords from './systemWords.json' with { type: 'json' };

// The app's screens as the store pictures show them, laid out as the app lays them out, in its points. Every word is
// in the shared copy, worded by the app's own functions, or read from the app's own file (`fromApp`, `labelFrom`);
// people, places and times are made up.

export type Phone = { width: number; height: number; top: number; bottom: number; kind: 'android' | 'iphone' };
/** Where a part sits on the screen, for a picture that lifts it off. */
export type Area = { x: number; y: number; width: number; height: number };
export type Screen = { svg: string; phone: Phone; mode: Mode; areas: Record<string, Area> };

/** The iPhone's size with Android's bars, so both stores' pictures lay out the same. */
export const ANDROID: Phone = { width: 390, height: 844, top: 50, bottom: 24, kind: 'android' };
export const IPHONE: Phone = { width: 390, height: 844, top: 50, bottom: 34, kind: 'iphone' };

const TITLE: Type = { face: 'title', size: 30, line: 35 };
// A page's title beside Back, as PageHeader draws it (src/circles/parts.tsx).
const PAGE_TITLE: Type = { face: 'title', size: 26, line: 31 };
const BODY: Type = { face: 'regular', size: 16, line: 24 };
const SMALL: Type = { face: 'regular', size: 14, line: 20 };
const NAME: Type = { face: 'extrabold', size: 16, line: 24 };
const HEADING: Type = { face: 'extrabold', size: 13 };

/** The picture a circle starts with, worked out from its name as the app does (src/circles/CirclePicture.tsx). */
const circlePicture = (name: string, size: number, mode: Mode): Piece =>
  drawing(CIRCLE_PICTURES[pictureFromName(name)], size, mode, size / 2);

function systemBars({ width, height, kind }: Phone, colours: Colours): string {
  const ink = colours('foreground');
  const grey = colours('muted-foreground');
  const time = systemWords['9:41'];
  if (kind === 'android')
    return [
      `<g transform="translate(28 31)"><path d="${time.d}" fill="${grey}"/></g>`,
      `<path transform="translate(${width - 57} 19)" d="M0 3.4a10.6 10.6 0 0 1 14 0L7 12Z" fill="${grey}"/>`,
      `<path transform="translate(${width - 36} 19)" d="M2.5 0h3v1.5H7a1 1 0 0 1 1 1V11a1 1 0 0 1-1 1H1a1 1 0 0 1-1-1V2.5a1 1 0 0 1 1-1h1.5Z" fill="${grey}"/>`,
      box({ x: width / 2 - 36, y: height - 14, width: 72, height: 4, radius: 2, fill: grey }),
    ].join('');
  return [
    `<g transform="translate(36 34) scale(1.08)"><path d="${time.d}" fill="${ink}"/></g>`,
    ...[4, 6.5, 9, 11.5].map((tall, index) =>
      box({ x: width - 96 + index * 5, y: 34 - tall, width: 3.2, height: tall, radius: 1, fill: ink }),
    ),
    `<path transform="translate(${width - 71} 23)" d="M0 3.2a11 11 0 0 1 15 0L7.5 11.5Z" fill="${ink}"/>`,
    box({ x: width - 51, y: 22.5, width: 23, height: 11.5, radius: 3.5, border: ink, borderWidth: 1 }),
    box({ x: width - 49, y: 24.5, width: 19, height: 7.5, radius: 2, fill: ink }),
    box({ x: width - 27, y: 26.2, width: 1.6, height: 4, radius: 0.8, fill: ink }),
    box({ x: width / 2 - 67, y: height - 13, width: 134, height: 5, radius: 3, fill: ink }),
  ].join('');
}

type Page = {
  phone: Phone;
  mode: Mode;
  padX?: number;
  padTop: number;
  content: Piece;
  footer?: Piece;
  isScrolled?: boolean;
  areas?: Record<string, Area>;
};

/** A full screen: its content from the top, and its footer on the bottom edge with the page behind it. */
function page({ phone, mode, padX = 20, padTop, content, footer, isScrolled = false, areas = {} }: Page): Screen {
  const colours = coloursFor(mode);
  const foot = footer ? footer.height + 12 + phone.bottom : 0;
  const footY = phone.height - foot;
  return {
    phone,
    mode,
    areas,
    svg: [
      box({ width: phone.width, height: phone.height, fill: colours('background') }),
      at(padX, phone.top + padTop, content.svg),
      footer
        ? box({ y: footY, width: phone.width, height: foot, fill: colours('background') }) +
          at(20, footY + 12, footer.svg)
        : '',
      isScrolled ? box({ width: phone.width, height: phone.top, fill: colours('background') }) : '',
      systemBars(phone, colours),
    ].join(''),
  };
}

const heading = (text: string, colours: Colours, topGap = 8): Piece => {
  const words = line(text.toUpperCase(), HEADING, colours('muted-foreground'));
  return { svg: at(0, topGap, words.svg), height: words.height + topGap };
};

const backButton = (colours: Colours): Piece => ({
  svg: circle(22, 22, 22, colours('muted')) + icon('back', 22, 22, 22, colours('foreground'), 2.5),
  height: 44,
});

/** A page title the app sets through PageHeader, looked up so a changed title stops the picture being built. */
const titleFrom = (file: string, title: string): string => {
  fromApp(file, `<PageHeader title='${title}' />`);
  return title;
};

/** Back and the page's title on one row, as PageHeader draws it (src/circles/parts.tsx). */
const pageHeader = (title: string, colours: Colours): Piece => {
  const words = line(title, PAGE_TITLE, colours('foreground'));
  return { svg: backButton(colours).svg + at(56, (44 - words.height) / 2, words.svg), height: 44 };
};

/** A tappable row on the soft ground: a bold line, a quieter one under it, and what sits at its end. */
function summaryRow({
  title,
  under,
  width,
  colours,
  end,
}: {
  title: string;
  under: string;
  width: number;
  colours: Colours;
  end: string;
}): Piece {
  const height = 68;
  return {
    svg:
      box({ width, height, radius: 18, fill: colours('muted') }) +
      at(16, 12, line(title, NAME, colours('foreground')).svg) +
      at(16, 36, line(under, SMALL, colours('muted-foreground')).svg) +
      end,
    height,
  };
}

// ---- The map ------------------------------------------------------------------------------------------------------

type Freshness = 'live' | 'recent' | 'gettingOld' | 'break';
type Person = {
  initial: string;
  name: string;
  tone: number;
  where: string;
  badge: string;
  freshness: Freshness;
  pin?: [number, number];
};

// 2 PM, so a break until 6 PM reads as the app words a time today.
const NOW = new Date(2026, 0, 6, 14).getTime();
const seen = (minutesAgo: number) => formatAge(NOW - minutesAgo * 60 * 1000, NOW);
const SPOT = { lat: 0, lon: 0 };
/** The line under a name, as the app words it (src/map/whereLine.ts). */
const where = (input: Partial<WhereInput>) =>
  whereLine({
    access: 'street',
    spot: SPOT,
    freshness: 'recent',
    moving: false,
    speedMps: null,
    names: null,
    viewer: { spot: null, town: null },
    units: 'imperial',
    distance: () => null,
    ...input,
  }) ?? '';
const placed = (name: string) => [{ name, lat: SPOT.lat, lng: SPOT.lon, radiusM: 50 }];
const onRoad = (road: string) => ({ road, spot: null, town: null });

const PEOPLE: Person[] = [
  {
    initial: 'K',
    name: 'Kai',
    tone: 1,
    where: where({ freshness: 'live', moving: true, speedMps: 1.4, names: onRoad('Oak Street') }),
    badge: 'Live',
    freshness: 'live',
    pin: [168, 156],
  },
  {
    initial: 'M',
    name: 'Mom',
    tone: 2,
    where: where({ names: onRoad('Maple Avenue') }),
    badge: seen(4),
    freshness: 'recent',
    pin: [284, 114],
  },
  {
    initial: 'T',
    name: 'Theo',
    tone: 3,
    where: where({ freshness: 'gettingOld', places: placed('Gym') }),
    badge: seen(60),
    freshness: 'gettingOld',
    pin: [46, 219],
  },
  {
    initial: 'J',
    name: 'Jo',
    tone: 4,
    // Node's clock words put a narrow space before PM, which the app's font has no letter for.
    where: `Taking a break until ${formatClock(new Date(2026, 0, 6, 18).getTime(), NOW).replace(/\u202f/g, ' ')}`,
    badge: 'Break',
    freshness: 'break',
  },
];
// The app's own words for the rest (src/components).
fromApp('person/personLine.ts', 'Taking a break until ');
fromApp('components/FreshnessBadge.tsx', '>Live</Text>');
fromApp('components/FreshnessBadge.tsx', '>Break</Text>');

/** The same people once Mom is home. */
export const MOM_HOME: Person[] = PEOPLE.map((person) =>
  person.name === 'Mom' ? { ...person, where: where({ places: placed('Home') }), badge: seen(0) } : person,
);

/** A person's round initial (src/components/PersonRow.tsx `PersonAvatar`), centred on a point. */
export function avatar(
  person: Person,
  x: number,
  y: number,
  colours: Colours,
  { onMap = false, scale = 1 } = {},
): string {
  const { freshness } = person;
  const isBreak = freshness === 'break';
  const ring = !onMap
    ? ''
    : freshness === 'live'
      ? circle(0, 0, 30, colours('live-ring')) + circle(0, 0, 25, colours('live'))
      : freshness === 'recent'
        ? circle(0, 0, 25, colours('primary'))
        : '';
  const stale =
    freshness === 'gettingOld'
      ? circle(0, 0, 20.5, 'none', ` stroke="${colours('stale')}" stroke-width="3" stroke-dasharray="6.4 4.33"`)
      : '';
  const letter = line(
    person.initial,
    NAME,
    isBreak ? colours('muted-foreground') : colours('avatar-foreground'),
    0,
    'center',
  );
  const face =
    circle(0, 0, 22, isBreak ? colours('paused') : colours(`avatar-${person.tone}`)) + stale + at(0, -12, letter.svg);
  return `<g transform="translate(${x} ${y}) scale(${scale})"${freshness === 'gettingOld' ? ' opacity="0.8"' : ''}>${ring}${face}</g>`;
}
export const personNamed = (name: string): Person => {
  const person = PEOPLE.find((each) => each.name === name);
  if (!person) throw new Error(`nobody called ${name} in the store pictures`);
  return person;
};
export const youPin = (x: number, y: number, colours: Colours, scale = 1) =>
  `<g transform="translate(${x} ${y}) scale(${scale})">${circle(0, 0, 18, colours('popover'))}${pipDisc(0, 0, 15, 26)}</g>`;

function personRow(person: Person, width: number, colours: Colours): Piece {
  const badgeType: Type = {
    face: person.freshness === 'live' || person.freshness === 'gettingOld' ? 'extrabold' : 'bold',
    size: 13,
  };
  const badgeColour = colours(
    person.freshness === 'live' ? 'live' : person.freshness === 'gettingOld' ? 'stale' : 'muted-foreground',
  );
  const badgeRight = person.pin ? width - 48 : width;
  const badge = line(person.badge, badgeType, badgeColour, badgeRight, 'right');
  const dot =
    person.freshness === 'live' ? circle(badgeRight - textWidth(person.badge, badgeType) - 10, 32, 4, badgeColour) : '';
  const room = badgeRight - textWidth(person.badge, badgeType) - 14 - 58;
  // The app cuts a line that doesn't fit, so the pictures only use ones that do.
  if (textWidth(person.where, SMALL) > room) throw new Error(`"${person.where}" is too long for ${person.name}'s row`);
  return {
    svg: [
      avatar(person, 22, 32, colours),
      at(58, 10, line(person.name, NAME, colours('foreground')).svg),
      at(58, 34, line(person.where, SMALL, colours('muted-foreground')).svg),
      dot,
      at(0, 32 - badge.height / 2, badge.svg),
      person.pin ? icon('openMap', width - 14, 32, 20, colours('muted-foreground')) : '',
    ].join(''),
    height: 64,
  };
}

const TABS = [
  ['Map', 'mapTab'],
  ['Places', 'placesTab'],
  ['Sharing', 'sharingTab'],
] as const;

/** The tab bar (src/app/(tabs)/_layout.tsx). */
function tabBar(phone: Phone, colours: Colours, selected: (typeof TABS)[number][0]): { svg: string; y: number } {
  const y = phone.height - phone.bottom - 66;
  const cell = phone.width / TABS.length;
  const drawnTabs = TABS.map(([name]) => name).join(', ');
  if (visibleTabs().join(', ') !== drawnTabs)
    throw new Error(`The app's tabs are ${visibleTabs().join(', ')}, and the store pictures draw ${drawnTabs}.`);
  const items = TABS.map(([name, drawn], index) => {
    const x = cell * (index + 0.5);
    const isOn = name === selected;
    const colour = colours(isOn ? 'secondary-foreground' : 'muted-foreground');
    return [
      isOn ? box({ x: x - 28, y: 12, width: 56, height: 30, radius: 15, fill: colours('secondary') }) : '',
      icon(drawn, x, 27, 22, colour),
      at(0, 42, line(name, { face: 'extrabold', size: 12, line: 16 }, colour, x, 'center').svg),
    ].join('');
  });
  return {
    y,
    svg: at(
      0,
      y,
      box({ width: phone.width, height: phone.height - y, fill: colours('popover') }) +
        box({ width: phone.width, height: 1, fill: colours('border') }) +
        items.join(''),
    ),
  };
}

/** Everyone on the map, with the list under it (src/app/(tabs)/map.tsx). */
export function mapScreen(
  phone: Phone,
  mode: Mode,
  { people = PEOPLE, sees = WAYBI_LEVELS.onMap.chip }: { people?: Person[]; sees?: string } = {},
): Screen {
  const colours = coloursFor(mode);
  const { width, top } = phone;
  const bar = tabBar(phone, colours, 'Map');
  const area = bar.y - top;
  const sheetY = top + area * 0.48;
  // In the drawings' map colours, a step brighter than the app's own map, so its streets read at a store picture's size.
  const map = drawing(PHONE_MAP, width, mode);
  const circleName = 'Family';
  // The circle button: its picture, its name and a badge with what that circle sees of you (src/map/CircleSwitcher.tsx).
  const badge: Type = { face: 'extrabold', size: 12 };
  const badgeHeight = lineHeight(badge) + 4;
  const wordsWidth = Math.max(textWidth(circleName, NAME), textWidth(sees, badge) + 16);
  const buttonHeight = 1 + 6 + 20 + 2 + badgeHeight + 6 + 1;
  const inner = width - 40;
  const credit = fromApp('app/(tabs)/map.tsx', '© OpenStreetMap · OpenMapTiles · OpenFreeMap');
  const creditType: Type = { face: 'regular', size: 11 };
  const rowsY = sheetY + 24 + 50;
  const rows = people.map((person, index) => ({ y: rowsY + index * 65, piece: personRow(person, inner, colours) }));
  const title: Type = { face: 'title', size: 24, line: 32 };
  fromApp('app/(tabs)/map.tsx', "others.length === 1 ? 'person' : 'people'");
  return {
    phone,
    mode,
    areas: {
      ages: { x: 8, y: rows[1].y - 2, width: width - 16, height: 65 * 2 + 2 },
    },
    svg: [
      box({ width, height: phone.height, fill: colours('background') }),
      `<clipPath id="map-area"><rect y="${top}" width="${width}" height="${area}"/></clipPath><g clip-path="url(#map-area)">`,
      at(0, top, map.svg),
      ...people.map((person) =>
        person.pin ? avatar(person, person.pin[0], top + person.pin[1], colours, { onMap: true }) : '',
      ),
      youPin(168, top + 224, colours),
      '</g>',
      box({
        x: 16,
        y: top + 12,
        width: 11 + 34 + 8 + wordsWidth + 8 + 16 + 17,
        height: buttonHeight,
        radius: 26,
        fill: colours('popover'),
        border: colours('border'),
      }),
      at(27, top + 12 + (buttonHeight - 34) / 2, circlePicture(circleName, 34, mode).svg),
      at(69, top + 19, line(circleName, { ...NAME, line: 20 }, colours('foreground')).svg),
      box({
        x: 69,
        y: top + 41,
        width: textWidth(sees, badge) + 16,
        height: badgeHeight,
        radius: badgeHeight,
        fill: colours('secondary'),
      }),
      at(77, top + 43, line(sees, badge, colours('secondary-foreground')).svg),
      icon('down', 69 + wordsWidth + 16, top + 12 + buttonHeight / 2, 16, colours('muted-foreground'), 2.5),
      circle(width - 38, top + 34, 21.5, colours('popover'), ` stroke="${colours('border')}"`),
      icon('addPerson', width - 38, top + 34, 22, colours('foreground')),
      box({
        x: 16,
        y: sheetY - 35,
        width: textWidth(credit, creditType) + 16,
        height: 23,
        radius: 12,
        fill: colours('popover'),
      }),
      at(24, sheetY - 31, line(credit, creditType, colours('muted-foreground')).svg),
      circle(width - 38, sheetY - 34, 21.5, colours('popover'), ` stroke="${colours('border')}"`),
      icon('center', width - 38, sheetY - 34, 22, colours('foreground')),
      `<path d="M0 ${phone.height}V${sheetY + 28}a28 28 0 0 1 28-28H${width - 28}a28 28 0 0 1 28 28V${phone.height}Z" fill="${colours('popover')}"/>`,
      box({ x: width / 2 - 20, y: sheetY + 10, width: 40, height: 5, radius: 3, fill: colours('handle') }),
      at(20, sheetY + 36, line(circleName, title, colours('foreground')).svg),
      at(20, sheetY + 44, line(`${people.length} people`, SMALL, colours('muted-foreground'), inner, 'right').svg),
      ...rows.map(({ y, piece }) => at(20, y, piece.svg)),
      ...rows.slice(1).map(({ y }) => box({ x: 78, y: y - 1, width: inner - 58, height: 1, fill: colours('border') })),
      bar.svg,
      systemBars(phone, colours),
    ].join(''),
  };
}

// ---- A circle -----------------------------------------------------------------------------------------------------

const circleTop = (name: string, count: number, width: number, colours: Colours, under: Type): Piece[] => [
  stack(
    [
      pageHeader(name, colours),
      paragraph(
        `${count} people${fromApp('app/circles/[cid].tsx', ' · each person chooses what this circle sees of them')}`,
        under,
        {
          fill: colours('muted-foreground'),
          width,
        },
      ),
    ],
    4,
  ),
];

const CHOICES = [
  {
    chip: WAYBI_LEVELS.live.chip,
    title: 'They see you move, live',
    body: 'Your dot moves with you, every few seconds while you travel. Uses more battery.',
  },
  {
    chip: WAYBI_LEVELS.onMap.chip,
    title: 'They see you on the map',
    body: 'Your dot moves as you do, whenever they look.',
  },
  {
    chip: WAYBI_LEVELS.arriveLeave.chip,
    title: 'They hear when you come and go',
    body: 'No dot. They’re notified when you get to or leave places you share with Family.',
  },
  {
    chip: WAYBI_LEVELS.nothing.chip,
    title: "You see them, they don't see you",
    body: 'You stay in the circle and still see what they share with you, like their dot on the map.',
  },
].map((choice) => ({ ...choice, body: choice.body.replace('’', "'") }));
CHOICES.forEach(({ chip, title, body }) => {
  fromApp('data/circles.ts', `title: "${title}"`.includes("'") ? `title: "${title}"` : `title: '${title}'`);
  fromApp('data/circles.ts', `chip: '${chip}'`);
  if (body.endsWith('with Family.')) fromApp('circles/parts.tsx', body.replace('Family', '${circleName}'));
  else fromApp('data/circles.ts', body);
});

function levelRow(choice: (typeof CHOICES)[number], isPicked: boolean, width: number, colours: Colours): Piece {
  const body = paragraph(choice.body, SMALL, {
    fill: colours(isPicked ? 'secondary-foreground' : 'muted-foreground'),
    width: width - 16 * 2 - 36,
  });
  const height = 12 + 24 + body.height + 12;
  return {
    svg: [
      box({
        width,
        height,
        radius: 18,
        fill: colours(isPicked ? 'secondary' : 'muted'),
        ...(isPicked ? { border: colours('primary'), borderWidth: 2 } : {}),
      }),
      box({
        x: 16,
        y: 13,
        width: 22,
        height: 22,
        radius: 11,
        border: colours(isPicked ? 'primary' : 'muted-foreground'),
        borderWidth: isPicked ? 7 : 2,
      }),
      at(52, 12, line(choice.title, NAME, colours('foreground')).svg),
      at(52, 36, body.svg),
    ].join(''),
    height,
  };
}

const levelSummary = (chip: string, isOpen: boolean, width: number, colours: Colours): Piece => {
  const picked = CHOICES.find((choice) => choice.chip === chip) ?? CHOICES[0];
  const word = isOpen ? 'Close' : 'Change';
  fromApp('circles/LevelPicker.tsx', "{open ? 'Close' : 'Change'}");
  const muted = colours('muted-foreground');
  const type: Type = { face: 'bold', size: 14, line: 20 };
  return summaryRow({
    title: picked.chip,
    under: picked.title,
    width,
    colours,
    end:
      at(0, 24, line(word, type, muted, width - 42, 'right').svg) +
      icon(isOpen ? 'up' : 'down', width - 24, 34, 16, muted, 2.5),
  });
};

/** A circle's page with the four levels open (src/app/circles/[cid].tsx). */
export function levelsScreen(phone: Phone, mode: Mode): Screen {
  const colours = coloursFor(mode);
  const width = phone.width - 40;
  const options = stack(
    CHOICES.map((choice) => levelRow(choice, choice.chip === WAYBI_LEVELS.onMap.chip, width, colours)),
    8,
  );
  // Someone else made this circle, so there's no **Change picture** here.
  const about = paragraph(
    `5 people${fromApp('app/circles/[cid].tsx', ' · each person chooses what this circle sees of them')}`,
    SMALL,
    { fill: colours('muted-foreground'), width: width - 96 },
  );
  const face = circlePicture('Family', 80, mode);
  const top = stack(
    [
      pageHeader('Family', colours),
      { svg: face.svg + at(96, (face.height - about.height) / 2, about.svg), height: face.height },
    ],
    16,
  );
  const choices = stack(
    [
      heading('What Family can see', colours),
      stack([levelSummary(WAYBI_LEVELS.onMap.chip, true, width, colours), options], 8),
    ],
    16,
  );
  fromApp('app/circles/[cid].tsx', '`What ${name} can see`');
  // Scrolled until all four show above the footer, as someone choosing would have it.
  const scrolled = 12 - 164;
  const choicesY = phone.top + scrolled + top.height + 16;
  return page({
    phone,
    mode,
    padTop: scrolled,
    isScrolled: true,
    content: stack([top, choices], 16),
    footer: stack(
      [
        button(labelFrom('app/circles/[cid].tsx', 'Invite people'), { width, colours }),
        button(fromApp('app/circles/[cid].tsx', '`Leave ${name}`').replace(/`/g, '').replace('${name}', 'Family'), {
          variant: 'tertiary',
          width,
          height: 48,
          size: 15,
          colours,
        }),
      ],
      8,
    ),
    areas: { levels: { x: 10, y: choicesY + 2, width: phone.width - 20, height: choices.height + 8 } },
  });
}

/** What a circle sees, while a break from it runs (src/app/circles/[cid]/sees.tsx). */
export function breakScreen(phone: Phone, mode: Mode): Screen {
  const colours = coloursFor(mode);
  const width = phone.width - 40;
  const ink = colours('foreground');
  const muted = colours('muted-foreground');
  const file = 'app/circles/[cid]/sees.tsx';
  fromApp(file, '`On a break from ${name}`');
  fromApp(file, "`You're on a break ${breakUntilLine(breakUntil, nowMs)}`");
  fromApp(file, '`People only in **${name}** see **Taking a break** instead of where you are.`');
  fromApp('circles/breakCopy.ts', "live: ['still sees you move live'");
  fromApp('circles/breakCopy.ts', ".replace(':00', '')");
  fromApp(file, '`${places.heard.length} of your ${places.total} ${');
  fromApp(file, '`Places ${name} hears about`');
  const done = button(labelFrom(file, "I'm back"), { width: width - 32, colours });
  const card: Piece = {
    svg:
      box({ width, height: 116, radius: 18, fill: colours('secondary') }) +
      at(16, 14, line("You're on a break until 7 AM", NAME, ink).svg) +
      at(16, 50, done.svg),
    height: 116,
  };
  const why = paragraph(
    'People only in **Family** see **Taking a break** instead of where you are. **Us two** still sees you move live.',
    SMALL,
    { fill: muted, boldFill: ink, width: width - 28 },
  );
  const info: Piece = { svg: icon('info', 9, 10, 18, muted) + at(28, 0, why.svg), height: why.height };
  const above = stack(
    [
      ...circleTop('Family', 5, width, colours, { face: 'regular', size: 15 }),
      heading('What Family can see', colours),
      levelSummary(WAYBI_LEVELS.onMap.chip, false, width, colours),
    ],
    14,
  );
  const pause = stack([heading('On a break from Family', colours), card, info], 14);
  const breakY = phone.top + 12 + above.height + 14;
  return page({
    phone,
    mode,
    padTop: 12,
    content: stack(
      [
        above,
        pause,
        heading('Places Family hears about', colours),
        summaryRow({
          title: '2 of your 4 places',
          under: 'Home, Work',
          width,
          colours,
          end: icon('next', width - 24, 34, 16, muted, 2.5),
        }),
      ],
      14,
    ),
    areas: { pause: { x: 8, y: breakY - 4, width: phone.width - 16, height: pause.height + 14 } },
  });
}

/** The top of a tab (src/reports/TabTop.tsx): its title, Report a problem and your picture, with the line under them. */
function tabTop(title: string, under: string, width: number, colours: Colours): Piece {
  const words = line(title, TITLE, colours('foreground'));
  const report = fromApp('reports/ReportButton.tsx', 'Report a problem');
  const small: Type = { face: 'extrabold', size: 14, line: 20 };
  const reportWidth = textWidth(report, small) + 46;
  const right = width - 44;
  const tag: Type = { face: 'extrabold', size: 11, line: 14 };
  const you = fromApp('components/YouTag.tsx', 'You');
  const tagWidth = textWidth(you, tag) + 12;
  const row: Piece = {
    svg: [
      at(0, (56 - words.height) / 2, words.svg),
      box({
        x: right - 8 - reportWidth,
        y: 4,
        width: reportWidth,
        height: 44,
        radius: 22,
        fill: colours('popover'),
        border: colours('border'),
      }),
      icon('bug', right - 8 - reportWidth + 20, 26, 18, colours('foreground')),
      at(right - 8 - reportWidth + 34, 16, line(report, small, colours('foreground')).svg),
      circle(width - 22, 26, 21.5, colours('popover'), ` stroke="${colours('border')}"`),
      circle(width - 22, 26, 19, colours('avatar-1')),
      at(
        0,
        16,
        line('S', { face: 'extrabold', size: 14, line: 20 }, colours('avatar-foreground'), width - 22, 'center').svg,
      ),
      box({
        x: width - 22 - tagWidth / 2 - 2,
        y: 36,
        width: tagWidth + 4,
        height: 20,
        radius: 10,
        fill: colours('background'),
      }),
      box({ x: width - 22 - tagWidth / 2, y: 38, width: tagWidth, height: 16, radius: 8, fill: colours('primary') }),
      at(0, 39, line(you, tag, colours('primary-foreground'), width - 22, 'center').svg),
    ].join(''),
    height: 56,
  };
  return stack([row, paragraph(under, BODY, { fill: colours('muted-foreground'), width })], 4);
}

/** The Sharing tab, circle by circle: each with what it sees of you (src/app/(tabs)/sharing.tsx). */
export function circlesScreen(phone: Phone, mode: Mode): Screen {
  const colours = coloursFor(mode);
  const width = phone.width - 40;
  const file = 'app/(tabs)/sharing.tsx';
  const strong: Type = { face: 'extrabold', size: 14, line: 20 };
  type Mark = Parameters<typeof icon>[0];
  type RowOf = { title: string; mark: (x: number, y: number) => string; under?: string; end?: string };
  const iconMark = (mark: Mark) => (x: number, y: number) =>
    circle(x, y, 20, colours('secondary')) + icon(mark, x, y, 20, colours('secondary-foreground'));
  const row = ({ title, mark, under = '', end = '' }: RowOf): Piece => ({
    svg: [
      mark(36, 30),
      at(70, under ? 9 : 18, line(title, NAME, colours('foreground')).svg),
      under ? at(70, 32, under) : '',
      end,
    ].join(''),
    height: 60,
  });
  const arrow = icon('next', width - 22, 30, 16, colours('muted-foreground'), 2.5);
  const quiet = (words: string) => line(words, SMALL, colours('muted-foreground')).svg;
  const group = (title: string, rows: Piece[]): Piece => {
    const inner = stack(rows, 0);
    const heading = line(title, strong, colours('muted-foreground'));
    return stack(
      [
        padded(heading, 4),
        {
          svg: box({ width, height: inner.height + 12, radius: 20, fill: colours('muted') }) + at(0, 6, inner.svg),
          height: inner.height + 12,
        },
      ],
      8,
    );
  };
  const circles = [
    ['Us two', 'You and Ash', WAYBI_LEVELS.live.chip],
    ['Family', '5 people', WAYBI_LEVELS.onMap.chip],
    ['Friends', '7 people', WAYBI_LEVELS.arriveLeave.chip],
    ['Book club', '6 people', WAYBI_LEVELS.nothing.chip],
  ].map(([name, who, chip]) => {
    const isLive = chip === WAYBI_LEVELS.live.chip;
    const colour = isLive ? 'live' : chip === WAYBI_LEVELS.nothing.chip ? 'muted-foreground' : 'primary';
    const start = isLive ? 14 : 0;
    return row({
      title: name,
      mark: (x, y) => at(x - 22, y - 22, circlePicture(name, 44, mode).svg),
      under:
        (isLive ? circle(4, 10, 4, colours('live')) : '') +
        at(start, 0, line(chip, strong, colours(colour)).svg) +
        at(start + textWidth(chip, strong), 0, quiet(` · ${who}`)),
      end: arrow,
    });
  });
  const bar = tabBar(phone, colours, 'Sharing');
  const screen = page({
    phone,
    mode,
    padTop: 20,
    content: stack(
      [
        tabTop('Sharing', fromApp(file, 'The map shows who you see. This is who sees you.'), width, colours),
        group(fromApp(file, 'What each circle sees'), [
          ...circles,
          row({ title: fromApp(file, 'Start or join a circle'), mark: iconMark('plus') }),
        ]),
        group(fromApp(file, 'Just one person'), [
          row({ title: fromApp(file, 'Share with someone for a while'), mark: iconMark('plus') }),
        ]),
        // Goes on under the tab bar, as it does on a phone this size.
        group(fromApp(file, 'Alerts about you'), [
          row({ title: fromApp('arrivals/ArrivalsRow.tsx', 'When you arrive or leave'), mark: iconMark('placesTab') }),
          row({ title: fromApp(file, 'Each place'), mark: iconMark('bell') }),
        ]),
      ],
      20,
    ),
  });
  return { ...screen, svg: screen.svg + bar.svg + systemBars(phone, colours) };
}

/** A new circle with its invite code (src/app/onboarding/ready.tsx). */
export function inviteScreen(phone: Phone, mode: Mode): Screen {
  const colours = coloursFor(mode);
  const file = 'app/onboarding/ready.tsx';
  const width = phone.width - 48;
  const change = labelFrom('circles/CirclePictureSheet.tsx', 'Change picture');
  const changeWidth = textWidth(change, { face: 'extrabold', size: 14 }) + 40;
  const picture = stack(
    [
      padded(circlePicture('Family', 120, mode), (width - 120) / 2),
      padded(
        button(change, { variant: 'secondary', width: changeWidth, height: 44, size: 14, colours }),
        (width - changeWidth) / 2,
      ),
    ],
    12,
  );
  const code = Array.from('K7Q4MD');
  const [boxWidth, boxHeight] = [42, (42 * 58) / 46];
  const codeWidth = boxWidth * 6 + 7 * 6 + 12;
  const left = (width - codeWidth) / 2;
  const boxes = code.map((letter, index) => {
    const x = left + index * (boxWidth + 7) + (index > 2 ? 19 : 0);
    return (
      box({ x, width: boxWidth, height: boxHeight, radius: 14, fill: colours('muted') }) +
      at(
        0,
        (boxHeight - 26 * 1.21) / 2,
        line(letter, { face: 'title', size: 26 }, colours('foreground'), x + boxWidth / 2, 'center').svg,
      )
    );
  });
  const shareWidth = 112;
  const heightOf = { top: 20, heading: lineHeight(HEADING), gap: 12, button: 44 };
  const codeY = heightOf.top + heightOf.heading + heightOf.gap;
  const buttonY = codeY + boxHeight + heightOf.gap;
  const card: Piece = {
    svg: [
      box({ width, height: buttonY + heightOf.button + 20, radius: 22, border: colours('border'), borderWidth: 1.5 }),
      at(
        0,
        heightOf.top,
        line(fromApp(file, 'INVITE CODE'), HEADING, colours('muted-foreground'), width / 2, 'center').svg,
      ),
      at(
        0,
        codeY,
        boxes.join('') +
          box({
            x: left + 3 * (boxWidth + 7),
            y: boxHeight / 2 - 1.5,
            width: 12,
            height: 3,
            radius: 1,
            fill: colours('muted-foreground'),
          }),
      ),
      at(
        (width - shareWidth) / 2,
        buttonY,
        button(labelFrom(file, 'Share code'), {
          variant: 'secondary',
          width: shareWidth,
          height: 44,
          size: 14,
          colours,
        }).svg,
      ),
    ].join(''),
    height: buttonY + heightOf.button + 20,
  };
  const wide = phone.width - 40;
  fromApp(file, '`${name} is ready`');
  return page({
    phone,
    mode,
    padX: 24,
    padTop: 92,
    content: stack(
      [
        picture,
        stack(
          [
            line('Family is ready', TITLE, colours('foreground'), width / 2, 'center'),
            paragraph(fromApp(file, 'Now invite your people. Send them the link, or read this code out.'), BODY, {
              fill: colours('muted-foreground'),
              width,
              align: 'center',
            }),
          ],
          10,
        ),
        card,
      ],
      20,
    ),
    footer: stack(
      [
        button(labelFrom(file, 'Share invite link'), { width: wide, colours }),
        button(labelFrom(file, 'Go to the map', 2), {
          variant: 'tertiary',
          width: wide,
          height: 48,
          size: 15,
          colours,
        }),
      ],
      8,
    ),
  });
}
