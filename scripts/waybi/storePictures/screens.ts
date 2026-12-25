import { WAYBI_ART } from '../../../packages/shared/src/waybi/art/index.ts';
import { WAYBI_LEVELS, WAYBI_PRIVACY_PROMISE } from '../../../packages/shared/src/waybi/copy/index.ts';
import { formatDistance, type Units } from '../../../native/waybi/src/lib/units.ts';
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
import { coloursFor, fromApp } from './sources.ts';
import systemWords from './systemWords.json' with { type: 'json' };

// The app's screens as the store pictures show them, laid out as the app lays them out, in its points. Every word is
// either in the shared copy or read from the app's own file with `fromApp`; people, places and times are made up.

export type Phone = { width: number; height: number; top: number; bottom: number; kind: 'android' | 'iphone' };
/** Where a part sits on the screen, for a picture that lifts it off. */
export type Area = { x: number; y: number; width: number; height: number };
export type Screen = { svg: string; phone: Phone; mode: Mode; areas: Record<string, Area> };

export const ANDROID: Phone = { width: 1080 / 2.625, height: 2160 / 2.625, top: 51, bottom: 24, kind: 'android' };
/** The same picture size on a phone with a bigger screen, for a page with more on it. */
export const BIG_ANDROID: Phone = { width: 1080 / 2.35, height: 2160 / 2.35, top: 52, bottom: 24, kind: 'android' };
export const IPHONE: Phone = { width: 390, height: 844, top: 50, bottom: 34, kind: 'iphone' };

const TITLE: Type = { face: 'title', size: 30, line: 35 };
const PLAIN_TITLE: Type = { face: 'title', size: 30, line: 36 };
const BODY: Type = { face: 'regular', size: 16, line: 24 };
const SMALL: Type = { face: 'regular', size: 14, line: 20 };
const NAME: Type = { face: 'extrabold', size: 16, line: 24 };
const HEADING: Type = { face: 'extrabold', size: 13 };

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

const PEOPLE: Person[] = [
  {
    initial: 'K',
    name: 'Kai',
    tone: 1,
    where: 'On Oak Street · 3 mph',
    badge: 'Live',
    freshness: 'live',
    pin: [168, 156],
  },
  {
    initial: 'M',
    name: 'Mom',
    tone: 2,
    where: 'Near Maple Avenue',
    badge: '4 min ago',
    freshness: 'recent',
    pin: [284, 114],
  },
  {
    initial: 'T',
    name: 'Theo',
    tone: 3,
    where: 'Last seen at Gym',
    badge: '1 hr ago',
    freshness: 'gettingOld',
    pin: [46, 219],
  },
  { initial: 'J', name: 'Jo', tone: 4, where: 'Taking a break until 6 PM', badge: 'Break', freshness: 'break' },
];
// The app's own words for the lines above (src/map/whereLine.ts, src/components).
fromApp('map/whereLine.ts', "input.freshness === 'lastKnown' || input.freshness === 'gettingOld'");
fromApp('map/whereLine.ts', '`Last seen ${around(words)');
fromApp('map/whereLine.ts', ' mph`');
fromApp('components/PersonRow.tsx', 'Taking a break until ');
fromApp('components/FreshnessBadge.tsx', '>Live</Text>');
fromApp('components/FreshnessBadge.tsx', '>Break</Text>');

/** The same people once Mom is home. */
export const MOM_HOME: Person[] = PEOPLE.map((person) =>
  person.name === 'Mom' ? { ...person, where: 'At Home', badge: fromApp('data/freshness.ts', 'Just now') } : person,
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
  TABS.forEach(([name]) => fromApp('app/(tabs)/_layout.tsx', `title: '${name}', tabBarIcon`));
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
export function mapScreen(phone: Phone, mode: Mode, people: Person[] = PEOPLE): Screen {
  const colours = coloursFor(mode);
  const { width, top } = phone;
  const bar = tabBar(phone, colours, 'Map');
  const area = bar.y - top;
  const sheetY = top + area * 0.48;
  const map = drawing(PHONE_MAP, width, mode);
  const circleName = 'Family';
  const nameWidth = textWidth(circleName, NAME);
  const inner = width - 40;
  const credit = fromApp('app/(tabs)/map.tsx', '© OpenStreetMap · OpenMapTiles · OpenFreeMap');
  const creditType: Type = { face: 'regular', size: 11 };
  const rowsY = sheetY + 24 + 50;
  const rows = people.map((person, index) => ({ y: rowsY + index * 65, piece: personRow(person, inner, colours) }));
  const title: Type = { face: 'title', size: 24, line: 32 };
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
        width: 8 + 30 + 8 + nameWidth + 8 + 16 + 16,
        height: 44,
        radius: 22,
        fill: colours('popover'),
        border: colours('border'),
      }),
      pipDisc(39, top + 34, 15, 24),
      at(62, top + 22, line(circleName, NAME, colours('foreground')).svg),
      icon('down', 62 + nameWidth + 16, top + 34, 16, colours('muted-foreground'), 2.5),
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
  backButton(colours),
  stack(
    [
      line(name, TITLE, colours('foreground')),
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
  const top = stack(circleTop('Family', 5, width, colours, SMALL), 16);
  const choices = stack(
    [
      heading('What Family can see', colours),
      stack([levelSummary(WAYBI_LEVELS.onMap.chip, true, width, colours), options], 8),
    ],
    16,
  );
  fromApp('app/circles/[cid].tsx', '`What ${name} can see`');
  // Scrolled until all four show above the footer, as someone choosing would have it.
  const scrolled = 56 - 112;
  const choicesY = phone.top + scrolled + top.height + 16;
  return page({
    phone,
    mode,
    padTop: scrolled,
    isScrolled: true,
    content: stack([top, choices], 16),
    footer: stack(
      [
        button(fromApp('app/circles/[cid].tsx', 'Invite people'), { width, colours }),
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
  fromApp('circles/breakCopy.ts', "'still sees you on the map'");
  fromApp(file, '`Places ${name} hears about`');
  const done = button(fromApp(file, "I'm back"), { width: width - 32, colours });
  const card: Piece = {
    svg:
      box({ width, height: 116, radius: 18, fill: colours('secondary') }) +
      at(16, 14, line("You're on a break until 7 AM", NAME, ink).svg) +
      at(16, 50, done.svg),
    height: 116,
  };
  const why = paragraph(
    'People only in **Family** see **Taking a break** instead of where you are. **Us two** still sees you on the map.',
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
  const breakY = phone.top + 56 + above.height + 14;
  return page({
    phone,
    mode,
    padTop: 56,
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

/** Your circles, each with what it sees of you (src/app/circles/index.tsx). */
export function circlesScreen(phone: Phone, mode: Mode): Screen {
  const colours = coloursFor(mode);
  const width = phone.width - 40;
  const file = 'app/circles/index.tsx';
  const chipType: Type = { face: 'extrabold', size: 13 };
  const rows = [
    ['Us two', 'You and Ash', WAYBI_LEVELS.live.chip],
    ['Family', '5 people', WAYBI_LEVELS.onMap.chip],
    ['Friends', '7 people', WAYBI_LEVELS.arriveLeave.chip],
    ['Book club', '6 people', WAYBI_LEVELS.nothing.chip],
  ].map(([name, who, chip], index) => {
    const chipWidth = textWidth(chip, chipType) + 24;
    const chipHeight = lineHeight(chipType) + 12;
    return at(
      0,
      index * 69,
      [
        index > 0 ? box({ x: 16, y: -1, width: width - 32, height: 1, fill: colours('border') }) : '',
        at(16, 12, line(name, NAME, colours('foreground')).svg),
        at(16, 36, line(who, SMALL, colours('muted-foreground')).svg),
        box({
          x: width - 16 - chipWidth,
          y: 34 - chipHeight / 2,
          width: chipWidth,
          height: chipHeight,
          radius: 20,
          fill: colours('secondary'),
        }),
        at(0, 34 - chipHeight / 2 + 6, line(chip, chipType, colours('secondary-foreground'), width - 28, 'right').svg),
      ].join(''),
    );
  });
  const list: Piece = {
    svg: box({ width, height: 69 * 4 - 1, radius: 20, fill: colours('muted') }) + rows.join(''),
    height: 69 * 4 - 1,
  };
  const choice = (mark: 'plus' | 'ticket', title: string, under: string): Piece => ({
    svg: [
      box({ width, height: 76, radius: 20, fill: colours('muted') }),
      box({ x: 16, y: 15, width: 46, height: 46, radius: 14, fill: colours('secondary') }),
      icon(mark, 39, 38, 24, colours('secondary-foreground'), mark === 'plus' ? 2.5 : 2),
      at(76, 16, line(title, { face: 'extrabold', size: 17 }, colours('foreground')).svg),
      at(76, 39, line(under, SMALL, colours('muted-foreground')).svg),
      icon('next', width - 24, 38, 16, colours('muted-foreground'), 2.5),
    ].join(''),
    height: 76,
  });
  return page({
    phone,
    mode,
    padTop: 56,
    content: stack(
      [
        backButton(colours),
        line(fromApp(file, 'Your circles </Text>').replace(' </Text>', ''), TITLE, colours('foreground')),
        list,
        stack(
          [
            choice('plus', fromApp(file, 'Start a circle'), fromApp(file, 'Name it, then invite people')),
            choice('ticket', fromApp(file, 'Join with an invite'), fromApp(file, 'Use a link or a code')),
          ],
          10,
        ),
      ],
      16,
    ),
  });
}

/** A new circle with its invite code (src/app/onboarding/ready.tsx). */
export function inviteScreen(phone: Phone, mode: Mode): Screen {
  const colours = coloursFor(mode);
  const file = 'app/onboarding/ready.tsx';
  const width = phone.width - 48;
  const pip = drawing(WAYBI_ART.readyPip, 220, mode);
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
        button(fromApp(file, 'Share code'), { variant: 'secondary', width: shareWidth, height: 44, size: 14, colours })
          .svg,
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
        padded(pip, (width - 220) / 2),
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
        button(fromApp(file, 'Share invite link'), { width: wide, colours }),
        button(fromApp(file, 'Go to the map'), { variant: 'tertiary', width: wide, height: 48, size: 15, colours }),
      ],
      8,
    ),
  });
}

// ---- Before you're in, and your account -----------------------------------------------------------------------------

/** The welcome (src/app/welcome.tsx, step 0). */
export function welcomeScreen(phone: Phone, mode: Mode): Screen {
  const colours = coloursFor(mode);
  const file = 'app/welcome.tsx';
  const width = phone.width - 48;
  const wide = phone.width - 40;
  const footer = stack(
    [
      button(fromApp(file, 'Get started'), { width: wide, colours }),
      button(fromApp(file, 'I already have an account'), {
        variant: 'tertiary',
        width: wide,
        height: 48,
        size: 15,
        colours,
      }),
    ],
    8,
  );
  const words = stack(
    [
      line(
        fromApp(file, 'Welcome to Waybi'),
        { face: 'title', size: 36, line: 40 },
        colours('foreground'),
        width / 2,
        'center',
      ),
      paragraph(
        fromApp(file, "Hi, I'm Pip. I help you and your people know where each other are, only when you want."),
        { face: 'regular', size: 17, line: 25 },
        { fill: colours('muted-foreground'), width, align: 'center' },
      ),
    ],
    10,
  );
  return page({
    phone,
    mode,
    padX: 24,
    padTop: 64,
    content: stack([padded(drawing(WAYBI_ART.welcome, 300, mode), (width - 300) / 2), words], 26),
    footer,
  });
}

/** Page 3 of the intro, what each circle sees (src/app/welcome.tsx). */
export function eachCircleScreen(phone: Phone, mode: Mode): Screen {
  const colours = coloursFor(mode);
  const file = 'app/welcome.tsx';
  const width = phone.width - 48;
  const rowType: Type = { face: 'bold', size: 15 };
  const rowHeight = 24 + 22;
  const row = (text: string, mark: string, isPicked: boolean): Piece => {
    const words = paragraph(text, rowType, {
      fill: colours(isPicked ? 'secondary-foreground' : 'foreground'),
      width: width - 66,
    });
    return {
      svg:
        box({
          width,
          height: rowHeight,
          radius: 16,
          fill: colours(isPicked ? 'secondary' : 'muted'),
          ...(isPicked ? { border: colours('primary'), borderWidth: 2 } : {}),
        }) +
        mark +
        at(50, (rowHeight - words.height) / 2, words.svg),
      height: rowHeight,
    };
  };
  const live = colours('live');
  const seen = circle(27, 23, 3.7, live) + circle(27, 23, 7.8, 'none', ` stroke="${live}" stroke-width="2"`);
  const dots = [0, 1, 2, 3].map((index) => ({ isOn: index === 2, x: index * 14 + (index > 2 ? 14 : 0) }));
  const wide = phone.width - 40;
  const dotRow: Piece = {
    svg: at(
      (wide - 64) / 2,
      0,
      dots
        .map(({ isOn, x }) =>
          box({ x, width: isOn ? 22 : 8, height: 8, radius: 4, fill: colours(isOn ? 'primary' : 'dot') }),
        )
        .join(''),
    ),
    height: 8,
  };
  const skip = line(
    fromApp(file, '>Skip</Text>').replace(/<\/Text>|>/g, ''),
    { face: 'extrabold', size: 15 },
    colours('muted-foreground'),
    width - 16,
    'right',
  );
  return page({
    phone,
    mode,
    padX: 24,
    padTop: 4,
    content: stack(
      [
        { svg: at(0, 22 - skip.height / 2, skip.svg), height: 44 },
        drawing(WAYBI_ART.whoSeesWhat, width, mode, 28),
        padded(
          stack(
            [
              paragraph(fromApp(file, 'Each circle sees only what you choose'), TITLE, {
                fill: colours('foreground'),
                width: width - 8,
                align: 'center',
              }),
              paragraph(
                fromApp(
                  file,
                  '**Us two** can see your dot on the map, while **Family** is just notified when you get home. You can change it any time.',
                ),
                BODY,
                {
                  fill: colours('muted-foreground'),
                  boldFill: colours('foreground'),
                  width: width - 8,
                  align: 'center',
                },
              ),
            ],
            10,
          ),
          4,
        ),
        stack(
          [
            row(fromApp(file, '**Us two** sees your dot on the map'), seen, false),
            row(
              fromApp(file, '**Family** hears when you get home'),
              icon('bell', 27, 23, 22, colours('secondary-foreground')),
              true,
            ),
          ],
          8,
        ),
      ],
      18,
    ),
    footer: stack([dotRow, button(fromApp(file, "'Next'").replace(/'/g, ''), { width: wide, colours })], 18),
  });
}

const GOOGLE = `<path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>`;
const APPLE =
  'M14.1 10.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9-1.7 0-3.3 1-4.2 2.6-1.8 3.1-.5 7.7 1.3 10.2.9 1.2 1.9 2.6 3.2 2.6 1.3-.1 1.8-.8 3.3-.8 1.6 0 2 .8 3.4.8 1.4 0 2.3-1.3 3.1-2.5 1-1.4 1.4-2.8 1.4-2.9-.1 0-2.7-1-2.7-4.1zM11.5 3c.7-.9 1.2-2 1-3.2-1 0-2.3.7-3 1.6-.7.8-1.2 2-1.1 3.1 1.2.1 2.3-.6 3.1-1.5z';
/** A company's logo at a size, its middle left on a point. */
const googleLogo = (x: number, y: number, size: number) =>
  `<g transform="translate(${x} ${y - size / 2}) scale(${size / 48})">${GOOGLE}</g>`;
const appleLogo = (x: number, y: number, size: number, colour: string) =>
  `<path transform="translate(${x} ${y - size / 2}) scale(${size / 20})" fill="${colour}" d="${APPLE}"/>`;

/** Sign in, as an Android phone shows it (src/app/sign-in.tsx). */
export function signInScreen(phone: Phone, mode: Mode): Screen {
  const colours = coloursFor(mode);
  const file = 'app/sign-in.tsx';
  const wide = phone.width - 40;
  const ink = colours('foreground');
  const muted = colours('muted-foreground');
  const label = systemWords['Continue with Google'];
  fromApp('auth/ProviderButtons.tsx', 'Continue with Google');
  const googleX = (wide - (20 + 12 + label.width)) / 2;
  const google: Piece = {
    svg:
      box({ width: wide, height: 52, radius: 26, fill: '#FFFFFF', border: '#747775' }) +
      googleLogo(googleX, 26, 20) +
      `<path transform="translate(${googleX + 32} 31.6)" fill="#1F1F1F" d="${label.d}"/>`,
    height: 52,
  };
  const question = fromApp('auth/ProviderButtons.tsx', 'Signed up on an iPhone?');
  const appleWords = fromApp('auth/ProviderButtons.tsx', 'Continue with Apple');
  const appleType: Type = { face: 'bold', size: 14, line: 20 };
  const appleX = (wide - (textWidth(question, SMALL) + 6 + 12 + 6 + textWidth(appleWords, appleType))) / 2;
  const afterQuestion = appleX + textWidth(question, SMALL) + 6;
  const apple: Piece = {
    svg:
      at(0, 12, line(question, SMALL, muted, appleX).svg) +
      appleLogo(afterQuestion, 21, 14, ink) +
      at(0, 12, line(appleWords, appleType, ink, afterQuestion + 18).svg),
    height: 44,
  };
  const footer = stack(
    [
      google,
      apple,
      button(fromApp(file, 'Use my phone number'), {
        variant: 'tertiary',
        width: wide,
        height: 44,
        size: 14,
        mark: 'phone',
        colours,
      }),
      padded(paragraph(WAYBI_PRIVACY_PROMISE, SMALL, { fill: muted, width: wide - 40, align: 'center' }), 20),
    ],
    12,
  );
  const middle = wide / 2;
  const content = stack(
    [
      { svg: pipDisc(middle, 72, 72, 89), height: 144 },
      stack(
        [
          { svg: '', height: 8 },
          line('waybi', { face: 'title', size: 48, line: 48 }, colours('primary'), middle, 'center'),
        ],
        0,
      ),
      line(fromApp(file, 'Keep an eye out for your people, privately.'), BODY, muted, middle, 'center'),
    ],
    12,
  );
  const room = phone.height - phone.top - (footer.height + 12 + phone.bottom);
  return page({ phone, mode, padTop: (room - content.height) / 2, content, footer });
}

/** Your account (src/app/account.tsx). */
export function accountScreen(phone: Phone, mode: Mode): Screen {
  const colours = coloursFor(mode);
  const file = 'app/account.tsx';
  const width = phone.width - 40;
  const ink = colours('foreground');
  const muted = colours('muted-foreground');
  const small: Type = { face: 'extrabold', size: 12, line: 16 };
  const label = (text: string): Piece => {
    const letters = Array.from(fromApp(file, text));
    return {
      svg: letters.reduce(
        ({ svg, x }, letter) => ({
          svg: svg + line(letter, small, muted, x).svg,
          x: x + textWidth(letter, small) + 0.3,
        }),
        { svg: '', x: 0 },
      ).svg,
      height: 16,
    };
  };
  const row = (mark: string, title: string, value: string | null, action: string): Piece => {
    const height = value ? 68 : 68;
    return {
      svg: [
        box({ width, height, radius: 16, fill: colours('muted') }),
        circle(36, height / 2, 20, colours('background')),
        mark,
        value
          ? at(68, 12, line(title, { face: 'bold', size: 16, line: 24 }, ink).svg) +
            at(68, 36, line(value, SMALL, muted).svg)
          : at(68, height / 2 - 12, line(title, { face: 'bold', size: 16, line: 24 }, ink).svg),
        action,
      ].join(''),
      height,
    };
  };
  const add = button('Add', { variant: 'outline', width: 60, height: 44, size: 14, colours });
  fromApp(file, "addLink('Add'");
  const photo: Piece = {
    svg:
      box({ width, height: 80, radius: 16, fill: colours('muted') }) +
      pipDisc(44, 40, 28, 45) +
      at(
        88,
        18,
        button(fromApp('photos/YourPhoto.tsx', 'Add a photo'), {
          variant: 'secondary',
          width: width - 104,
          height: 44,
          size: 14,
          colours,
        }).svg,
      ),
    height: 80,
  };
  fromApp(file, '`Up close ${formatDistance(90, choice)}, farther off ${formatDistance(3900, choice)}`');
  const upClose = (choice: Units) =>
    `Up close ${formatDistance(90, choice)}, farther off ${formatDistance(3900, choice)}`;
  const unit = (title: string, under: string, isPicked: boolean): Piece => {
    const colour = colours(isPicked ? 'secondary-foreground' : 'foreground');
    return {
      svg: [
        box({ width, height: 68, radius: 16, fill: colours(isPicked ? 'secondary' : 'muted') }),
        at(16, 12, line(title, { face: 'bold', size: 16, line: 24 }, colour).svg),
        at(16, 36, line(under, SMALL, isPicked ? colour : muted).svg),
        box({ x: width - 36, y: 24, width: 20, height: 20, radius: 10, border: colours('primary'), borderWidth: 2 }),
        isPicked ? circle(width - 26, 34, 5, colours('primary')) : '',
      ].join(''),
      height: 68,
    };
  };
  return page({
    phone,
    mode,
    padTop: 24,
    content: stack(
      [
        stack([line(fromApp(file, 'Your account'), PLAIN_TITLE, ink), line('Sam Rivera', BODY, muted)], 4),
        stack(
          [
            label('YOUR PHOTO'),
            photo,
            paragraph(
              fromApp(
                file,
                "Your circles see it on your pin. Without one, you're Pip on your own map and your initial to others.",
              ),
              SMALL,
              { fill: muted, width },
            ),
          ],
          8,
        ),
        stack(
          [
            label('WAYS TO SIGN IN'),
            row(googleLogo(26, 34, 20), 'Google', 'sam.rivera@example.com', ''),
            row(appleLogo(27.5, 33, 20, ink), 'Apple', null, at(width - 76, 12, add.svg)),
            row(icon('phone', 36, 34, 20, ink), 'Phone number', '(650) 555-0123', ''),
          ],
          8,
        ),
        stack(
          [
            label('DISTANCES'),
            unit(fromApp(file, 'Miles and feet'), upClose('imperial'), true),
            unit(fromApp(file, 'Kilometers and meters'), upClose('metric'), false),
          ],
          8,
        ),
      ],
      20,
    ),
    footer: stack(
      [
        button(fromApp(file, 'Sign out'), { variant: 'outline', width, colours }),
        button(fromApp(file, 'Done'), { variant: 'tertiary', width, colours }),
      ],
      8,
    ),
  });
}
