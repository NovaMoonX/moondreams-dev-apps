import { dayInZone, DAY_MS } from '@apps/runway/engine/dates';
import { buildRecap, pickSnapshot } from '@apps/runway/recap/buildRecap';
import type { RecapInput } from '@apps/runway/recap/types';
import type { OpenPurchase } from '@apps/runway/types';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';

import type { AskSince } from './types';

type SinceInput = Pick<
  RecapInput,
  'now' | 'figures' | 'snapshots' | 'loadedFrom' | 'level'
> & { purchases: readonly OpenPurchase[] };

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
    }));
  const readLines = (areAmountsHidden: boolean) =>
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
  return {
    label:
      before.on >= today - DAY_MS
        ? 'Since yesterday'
        : `Since ${formatDateOrdinalUTC(before.on)}`,
    lines: readLines(false),
    hiddenLines: readLines(true),
    freeCents: before.freeCents,
  };
}
