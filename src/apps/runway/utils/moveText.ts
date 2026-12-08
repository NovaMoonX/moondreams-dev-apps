import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import { ACCOUNT_MOVE_WORDS } from '@apps/runway/constants';
import type { PayTransfer } from '@apps/runway/engine/payTransfers';
import type {
  DateOnly,
  MoveNote,
  MoveNoteDraft,
  OpenAccount,
} from '@apps/runway/types';
import { getAccountMoveName } from '@apps/runway/utils/accountText';

/** A transfer as the checklist draws it, whether it is read from the live plan or from the note sealed when it was ticked. */
export interface HopView {
  lineId: string;
  code: string;
  fromName: string | null;
  toName: string;
  cents: number;
  /** Null for a hop that only sets money aside, and for one read from its note. */
  byOn: DateOnly | null;
  isUnrouted: boolean;
  parts: {
    name: string;
    cents: number;
    finalName: string;
    dueOn: DateOnly | null;
  }[];
}

const makeNamer = (accounts: readonly OpenAccount[]) => (id: string | null) => {
  const found = accounts.find((account) => account.id === id);
  return found ? getAccountMoveName(found, accounts) : null;
};

export const toHopView = (
  transfer: PayTransfer,
  accounts: readonly OpenAccount[],
): HopView => {
  const nameOf = makeNamer(accounts);
  return {
    lineId: transfer.lineId,
    code: transfer.code,
    fromName: nameOf(transfer.fromAccountId),
    toName: nameOf(transfer.toAccountId) ?? '',
    cents: transfer.cents,
    byOn: transfer.byOn,
    isUnrouted: transfer.isUnrouted,
    parts: transfer.parts.map((part) => ({
      name: part.name,
      cents: part.cents,
      finalName: nameOf(part.finalAccountId) ?? '',
      dueOn: part.dueOn,
    })),
  };
};

export const toNoteView = (lineId: string, note: MoveNote): HopView => ({
  lineId,
  code: note.code,
  fromName: note.fromName,
  toName: note.toName,
  cents: note.cents,
  byOn: null,
  isUnrouted: false,
  parts: note.parts.map((part) => ({ ...part, dueOn: null })),
});

/** What each transfer is now, by line id, for the note sealed when it is ticked. */
export const toMoveNotes = (
  transfers: readonly PayTransfer[],
  accounts: readonly OpenAccount[],
): Record<string, MoveNoteDraft> =>
  Object.fromEntries(
    transfers.map((transfer): [string, MoveNoteDraft] => {
      const view = toHopView(transfer, accounts);
      return [
        transfer.lineId,
        {
          code: transfer.code,
          fromAccountId: transfer.fromAccountId,
          toAccountId: transfer.toAccountId,
          fromName: view.fromName,
          toName: view.toName,
          cents: transfer.cents,
          parts: view.parts.map(({ name, cents, finalName }) => ({
            name,
            cents,
            finalName,
          })),
        },
      ];
    }),
  );

/** "Move $1,240.00 from Capital One A to Capital One B". */
export const describeHopTitle = (view: HopView) =>
  ACCOUNT_MOVE_WORDS.title(formatCents(view.cents), view.toName, view.fromName);

/** "Move $1,240.00 to Capital One B": a Things to fix row's name. */
export const describeHopShort = (view: HopView) =>
  ACCOUNT_MOVE_WORDS.short(formatCents(view.cents), view.toName);

/** "Move $1,240.00 from Capital One A to Capital One B by Nov 12th", for Home's one-line summary. */
export const describeHopSummary = (view: HopView) =>
  view.byOn === null
    ? describeHopTitle(view)
    : ACCOUNT_MOVE_WORDS.summary(
        formatCents(view.cents),
        view.toName,
        view.fromName,
        formatDateOrdinalUTC(view.byOn),
      );

/** "By Nov 12th · RW-K7P2". */
export const describeHopHomeNote = (view: HopView) =>
  ACCOUNT_MOVE_WORDS.homeNote(
    view.byOn === null ? null : formatDateOrdinalUTC(view.byOn),
    view.code,
  );

/** What the hop is for, in two parts: the names of what ends here, with their sum when some goes on so the parts add up to the hop ("$172.99 for Discover it"), and what goes on to other accounts ("$600.00 goes on to Wealthfront"). */
export const describeHopFor = (view: HopView) => {
  const here = view.parts.filter((part) => part.finalName === view.toName);
  const onward = view.parts
    .filter((part) => part.finalName !== view.toName)
    .reduce<{ name: string; cents: number }[]>(
      (list, part) =>
        list.some((entry) => entry.name === part.finalName)
          ? list.map((entry) =>
              entry.name === part.finalName
                ? { ...entry, cents: entry.cents + part.cents }
                : entry,
            )
          : [...list, { name: part.finalName, cents: part.cents }],
      [],
    );
  const hereNames = ACCOUNT_MOVE_WORDS.names(here.map((part) => part.name));
  const hereText =
    onward.length > 0 && hereNames !== ''
      ? ACCOUNT_MOVE_WORDS.forHere(
          formatCents(here.reduce((sum, part) => sum + part.cents, 0)),
          hereNames,
        )
      : hereNames;
  return [
    hereText,
    ...onward.map((entry) =>
      ACCOUNT_MOVE_WORDS.goesOn(formatCents(entry.cents), entry.name),
    ),
  ]
    .filter((text) => text !== '')
    .join(' · ');
};
