import { dayInZone, DAY_MS } from '@apps/runway/engine/dates';
import { buildRecap, pickSnapshot } from '@apps/runway/recap/buildRecap';
import type { RecapChange, RecapInput } from '@apps/runway/recap/types';
import { RECAP_WORDS } from '@apps/runway/constants';
import type { OpenPurchase } from '@apps/runway/types';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';

import type { AskSince } from './types';

type SinceInput = Pick<
  RecapInput,
  'now' | 'figures' | 'snapshots' | 'loadedFrom' | 'level' | 'movements'
> & { purchases: readonly OpenPurchase[] };

const money = (cents: number) =>
  cents < 0 ? `−${formatCents(-cents)}` : formatCents(cents);

/** What the recap would say changed since the last day it kept; null with nothing to compare. */
export function toAskSince({
  purchases,
  ...input
}: SinceInput): AskSince | null {
  const today = dayInZone(input.now, null);
  const before = pickSnapshot(input.snapshots, today);
  if (before === null) return null;
  const listed = purchases
    .filter(
      (purchase) =>
        purchase.pairKind === null &&
        (purchase.amountCents < 0 ||
          (!purchase.billRef && purchase.incomeDayId === null)),
    )
    .map((purchase) => ({
      name: purchase.merchant ?? purchase.label ?? 'another place',
      cents: purchase.amountCents,
      createdAt: purchase.createdAt,
      on: purchase.date,
      holderId: purchase.paidByCardId ?? purchase.accountId,
      id: purchase.id,
      lines: purchase.lines,
    }));
  const readChanges = (areAmountsHidden: boolean) =>
    buildRecap({
      ...input,
      purchases: listed,
      areAmountsHidden,
      timeZone: null,
      cards: [],
      behind: [],
      isOn: true,
      startDate: null,
      seenOn: null,
      openedOn: null,
      isLoaded: true,
      maxNeeds: 1,
    }).changed;
  // The recap's Free to Spend line names no figures, so Ask says them and keeps its reason.
  const readLine = ({ title, detail }: RecapChange) => {
    const { freeCents } = input.figures;
    const isFree =
      title === RECAP_WORDS.freeWent(true) ||
      title === RECAP_WORDS.freeWent(false);
    if (!isFree || freeCents === null || before.freeCents === null)
      return [title];
    const figures = `Free to Spend went from ${money(before.freeCents)} to ${money(freeCents)}.`;
    return detail === null ? [figures] : [figures, `${detail}.`];
  };
  return {
    label:
      before.on >= today - DAY_MS
        ? 'Since yesterday'
        : `Since ${formatDateOrdinalUTC(before.on)}`,
    lines: readChanges(false).flatMap(readLine),
    hiddenLines: readChanges(true).flatMap(readLine),
    freeCents: before.freeCents,
  };
}
