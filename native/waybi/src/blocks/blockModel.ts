// Blocking someone, reporting them, taking someone out of a circle and what each looks like: the words of the approved drawings and
// the rules behind them. Pure, with type imports only, so scripts/checkBlocks.mjs runs it (`npm run blocks:check`).
// Why it works this way: docs/decisions/2026-12-28-waybi-blocking.md.

import type { CircleMember } from '../data/sharing';

/** `waybi/blocks/{me}/{person}`: when I blocked them, and the name they had then. Only I can read it. */
export type Block = { at: number; name: string | null };
export type Blocks = Record<string, Block>;

export const BLOCK_NAME_LIMIT = 60;

export function readBlocks(value: unknown): Blocks {
  if (typeof value !== 'object' || value === null) return {};
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).flatMap(([uid, record]) => {
      const { at, name } = (typeof record === 'object' && record !== null ? record : {}) as Record<string, unknown>;
      return typeof at === 'number' ? [[uid, { at, name: typeof name === 'string' ? name : null }]] : [];
    }),
  );
}

/**
 * The one update, under `waybi`, that blocks someone: the block, and the end of what I share just with them. Their
 * name is kept so **People you blocked** can say who it is once we share no circle.
 */
export const blockWrites = (me: string, them: string, name: string | null, stamp: unknown): Record<string, unknown> => ({
  [`blocks/${me}/${them}`]: { at: stamp, ...(name?.trim() ? { name: name.trim().slice(0, BLOCK_NAME_LIMIT) } : {}) },
  [`direct/${me}/${them}`]: null,
});

/**
 * A member as I may see them. With no grant from them there is nothing to read, whatever their record says, so they
 * show as Hidden does: the same line, with no break, no failed read and no error first. That is also how someone who
 * blocked me looks, so nothing on my phone tells the two apart. Someone who shares keeps a grant during a break, so
 * theirs still shows. Until the grant is read (`undefined`) everyone is a spot on its way, the Hidden included, so
 * nobody's own level shows for a moment first.
 */
export function asSeen<M extends Pick<CircleMember, 'level' | 'goLive' | 'breakUntil'>>(
  member: M,
  granted: boolean | undefined,
): M {
  if (granted) return member;
  return { ...member, level: granted === undefined ? 'live' : 'nothing', goLive: null, breakUntil: null };
}

/** The members I see as usual, and the ones I blocked, who go last. */
export function splitBlocked<M extends { uid: string }>(members: M[], blocks: Blocks): { seen: M[]; blocked: M[] } {
  return {
    seen: members.filter(({ uid }) => !Object.hasOwn(blocks, uid)),
    blocked: members.filter(({ uid }) => Object.hasOwn(blocks, uid)),
  };
}

export type SheetPerson = { uid: string; name: string | null; blocked: boolean };
/** The circle the sheet was opened from; null on **People you blocked**, which isn't about one circle. */
export type SheetCircle = { cid: string; name: string; canRemove: boolean };

export type Step = 'choices' | 'block' | 'unblock' | 'remove';
export type SheetIcon =
  | 'ban'
  | 'eye'
  | 'eyeOff'
  | 'flag'
  | 'userX'
  | 'userMinus'
  | 'users'
  | 'bellOff'
  | 'pinOff'
  | 'ticketX'
  | 'message';
export type SheetLine = { icon: SheetIcon; text: string };
/** `report` opens its own screen (src/app/report/person.tsx); the others are the sheet's next step. */
export type SheetChoice = { step: Exclude<Step, 'choices'> | 'report'; icon: SheetIcon; title: string; spoken: string; line: string };

const who = (name: string | null) => name?.trim() || 'this person';
const Who = (name: string | null) => name?.trim() || 'This person';

/**
 * What I can do about someone, from their page or a circle's list. Remove is only for whoever made the circle. Under
 * someone's own name a button doesn't repeat it (owner, Dec 28); `spoken` keeps it for a screen reader.
 */
export function choicesFor(person: SheetPerson, circle: SheetCircle | null): SheetChoice[] {
  const them = who(person.name);
  const first: SheetChoice = person.blocked
    ? { step: 'unblock', icon: 'eye', title: 'Unblock', spoken: `Unblock ${them}`, line: 'You see what you each share again.' }
    : { step: 'block', icon: 'ban', title: 'Block', spoken: `Block ${them}`, line: 'You stop seeing each other in Waybi.' };
  const report: SheetChoice = {
    step: 'report',
    icon: 'flag',
    title: 'Report',
    spoken: `Report ${them}`,
    line: 'Tell us if something is wrong.',
  };
  if (!circle?.canRemove) return [first, report];
  return [
    first,
    report,
    {
      step: 'remove',
      icon: 'userMinus',
      title: `Remove from ${circle.name}`,
      spoken: `Remove ${them} from ${circle.name}`,
      line: `You can do this since you made ${circle.name}.`,
    },
  ];
}

/** The quiet last row on someone's page. */
export const pageRowLabel = (name: string | null) => ({ label: 'Block or report', spoken: `Block or report ${who(name)}` });

/** The question names them, so nobody blocks the wrong person; the button under it doesn't have to. */
export type StepWords = { title: string; lines: SheetLine[]; button: string; spoken: string; done: string; failed: string };

/** What each answer does, said before the tap. `placeNames` are the places they added to the circle. */
export function stepWords(
  step: Exclude<Step, 'choices'>,
  person: SheetPerson,
  circle: SheetCircle | null,
  placeNames: string[] = [],
): StepWords {
  const them = who(person.name);
  const They = Who(person.name);
  if (step === 'block') {
    return {
      title: `Block ${them}?`,
      lines: [
        { icon: 'eyeOff', text: "You won't see each other's spot or be notified about each other, in any circle." },
        { icon: 'userX', text: `What you share just with ${them} ends.` },
        {
          icon: 'users',
          text: circle
            ? `You both stay in ${circle.name}. ${They} still sees your name and picture there.`
            : `${They} still sees your name and picture in circles you're both in.`,
        },
        { icon: 'bellOff', text: `We don't tell ${them}. They may notice they can't see you.` },
      ],
      button: 'Block',
      spoken: `Block ${them}`,
      done: `You blocked ${them}.`,
      failed: `Couldn't block ${them}. Try again.`,
    };
  }
  if (step === 'unblock') {
    return {
      title: `Unblock ${them}?`,
      lines: [
        {
          icon: 'eye',
          text: circle
            ? `You each see what the other shares with ${circle.name} again.`
            : "You each see what the other shares again, in circles you're both in.",
        },
        { icon: 'userX', text: `What you shared just with ${them} stays off until you start it again.` },
        { icon: 'bellOff', text: `We don't tell ${them}.` },
      ],
      button: 'Unblock',
      spoken: `Unblock ${them}`,
      done: `You unblocked ${them}.`,
      failed: `Couldn't unblock ${them}. Try again.`,
    };
  }
  const circleName = circle?.name ?? 'this circle';
  return {
    title: `Remove ${them} from ${circleName}?`,
    lines: [
      { icon: 'eyeOff', text: `${They} and the people in ${circleName} stop seeing each other here.` },
      ...(placeNames.length > 0
        ? [{ icon: 'pinOff' as const, text: `Places ${them} added leave too: ${placeNames.join(', ')}.` }]
        : []),
      { icon: 'ticketX', text: 'The invite code you sent stops working. You can make a new one.' },
      { icon: 'message', text: `${They} sees that they're no longer in ${circleName}.` },
    ],
    button: 'Remove',
    spoken: `Remove ${them}`,
    done: `You removed ${them} from ${circleName}.`,
    failed: `Couldn't remove ${them}. Try again.`,
  };
}

const day = (ms: number, nowMs: number) =>
  new Date(ms).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(new Date(ms).getFullYear() === new Date(nowMs).getFullYear() ? {} : { year: 'numeric' }),
  });
const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();

/** "Blocked today", "Blocked Dec 20". */
export const blockedLine = (at: number, nowMs: number) => (sameDay(at, nowMs) ? 'Blocked today' : `Blocked ${day(at, nowMs)}`);

/** The line under a member on a circle's page. */
export function memberLine(member: { uid: string; joinedAt: number }, madeBy: string | null, myUid: string, nowMs: number) {
  if (member.uid === madeBy) return member.uid === myUid ? 'You made this circle' : 'Made this circle';
  return sameDay(member.joinedAt, nowMs) ? 'Joined today' : `Joined ${day(member.joinedAt, nowMs)}`;
}
