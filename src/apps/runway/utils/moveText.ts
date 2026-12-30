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
  /** Null for a hop between two banks, which takes no memo. */
  code: string | null;
  fromAccountId: string | null;
  toAccountId: string;
  fromName: string | null;
  toName: string;
  cents: number;
  /** Null for a hop that only sets money aside, and for one read from its note. */
  byOn: DateOnly | null;
  isUnrouted: boolean;
  parts: {
    itemId: string | null;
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
    fromAccountId: transfer.fromAccountId,
    toAccountId: transfer.toAccountId,
    fromName: nameOf(transfer.fromAccountId),
    toName: nameOf(transfer.toAccountId) ?? '',
    cents: transfer.cents,
    byOn: transfer.byOn,
    isUnrouted: transfer.isUnrouted,
    parts: transfer.parts.map((part) => ({
      itemId: part.itemId,
      name: part.name,
      cents: part.cents,
      finalName: nameOf(part.finalAccountId) ?? '',
      dueOn: part.dueOn,
    })),
  };
};

/** Which item a noted name stands for, or null when two of the transfer's items share the name. */
const findPartItemId = (live: PayTransfer | undefined, name: string) => {
  const ids = new Set(
    live?.parts.filter((part) => part.name === name).map((part) => part.itemId),
  );
  return ids.size === 1 ? ([...ids][0] ?? null) : null;
};

/** A ticked transfer as its note recorded it; the transfer as it is now, when it still exists, only says which item each part is for. */
export const toNoteView = (
  lineId: string,
  note: MoveNote,
  live?: PayTransfer,
): HopView => ({
  lineId,
  code: note.code,
  fromAccountId: note.fromAccountId,
  toAccountId: note.toAccountId,
  fromName: note.fromName,
  toName: note.toName,
  cents: note.cents,
  byOn: null,
  isUnrouted: false,
  parts: note.parts.map((part) => ({
    ...part,
    itemId: findPartItemId(live, part.name),
    dueOn: null,
  })),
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

/** "By Nov 12th · RW-K7P2"; without a code, "By Nov 12th" or nothing. */
export const describeHopHomeNote = (view: HopView) =>
  ACCOUNT_MOVE_WORDS.homeNote(
    view.byOn === null ? null : formatDateOrdinalUTC(view.byOn),
    view.code,
  );
