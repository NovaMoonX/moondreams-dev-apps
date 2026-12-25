import { dayInZone, DAY_MS } from '@apps/runway/engine/dates';
import { buildRecap, pickSnapshot } from '@apps/runway/recap/buildRecap';
import type { RecapInput } from '@apps/runway/recap/types';
import type { OpenPurchase } from '@apps/runway/types';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';

import type { AskSince } from './types';

type SinceInput = Pick<
  RecapInput,
  'now' | 'figures' | 'snapshots' | 'loadedFrom' | 'level'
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
      envelopeIds: [],
      isPay: purchase.incomeDayId !== null,
    }));
  // Ask reads no plan history, so it gives the recap no Free to Spend to name a cause for.
  const readLines = (areAmountsHidden: boolean) =>
    buildRecap({
      ...input,
      figures: { ...input.figures, freeCents: null },
      purchases: listed,
      planChanges: [],
      pays: [],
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
    }).changed.map((change) => change.title);
  const { freeCents } = input.figures;
  const freeLine =
    freeCents === null ||
    before.freeCents === null ||
    freeCents === before.freeCents
      ? []
      : [
          `Free to Spend went from ${money(before.freeCents)} to ${money(freeCents)}.`,
        ];
  return {
    label:
      before.on >= today - DAY_MS
        ? 'Since yesterday'
        : `Since ${formatDateOrdinalUTC(before.on)}`,
    lines: [...freeLine, ...readLines(false)],
    hiddenLines: readLines(true),
    freeCents: before.freeCents,
  };
}
