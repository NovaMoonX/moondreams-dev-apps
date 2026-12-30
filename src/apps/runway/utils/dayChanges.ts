import {
  DAY_CHANGES_WORDS,
  DRAFT_WORDS,
  joinNames,
} from '@apps/runway/constants';
import type { DraftLine } from '@apps/runway/engine/draft';
import { getCostNameKey, getCostShareKey } from '@apps/runway/engine/parts';
import type { DraftView } from '@apps/runway/store/selectors/runwaySelectors';
import type { DayOverrideSealed, Pairing } from '@apps/runway/types';

export interface DayChange {
  key: string;
  itemId: string | null;
  name: string;
  emoji: string | null;
  /** What it asks of this pay now and once the change is undone (not what the pay could give it); null for a change that is not an amount. */
  cents: { now: number; plan: number } | null;
  /** The muted line when the change is not an amount. */
  text: string | null;
}

const getShareKey = (line: DraftLine) =>
  line.costId ? getCostShareKey(line.itemId, line.costId) : line.itemId;

const sumCents = (
  view: DraftView | null,
  isMatch: (line: DraftLine) => boolean,
) =>
  (view?.draft.lines ?? [])
    .filter(isMatch)
    .reduce((total, line) => total + line.demandCents, 0);

const HOLD_WORDS = {
  topUp: DRAFT_WORDS.topUp,
  leaveShort: DRAFT_WORDS.leaveShort,
} as const;

/** Every change the person made for one income day, each with its figure now and once it goes back to the plan. */
export function listDayChanges(
  override: DayOverrideSealed,
  now: DraftView,
  plan: DraftView | null,
  inheritedPairings: readonly Pairing[],
): DayChange[] {
  const { items } = now;
  const nameOf = (nameKey: string, itemId: string) => {
    const found = Object.hasOwn(items, nameKey)
      ? items[nameKey]
      : Object.hasOwn(items, itemId)
        ? items[itemId]
        : null;
    return {
      itemId,
      name: found?.name || DRAFT_WORDS.billFallback,
      emoji: found?.emoji ?? null,
    };
  };
  const amountChange = (
    key: string,
    nameKey: string,
    itemId: string,
    isMatch: (line: DraftLine) => boolean,
  ): DayChange => ({
    key,
    ...nameOf(nameKey, itemId),
    cents: { now: sumCents(now, isMatch), plan: sumCents(plan, isMatch) },
    text: null,
  });

  const payloads = Object.keys(override.payloads).map((itemId) =>
    amountChange(
      `payload:${itemId}`,
      itemId,
      itemId,
      (line) => line.itemId === itemId && !line.costId,
    ),
  );
  const bills = Object.keys(override.billCents).map((shareKey) => {
    const line =
      [...(now.draft.lines ?? [])].find(
        (entry) => getShareKey(entry) === shareKey,
      ) ?? null;
    const itemId = line?.itemId ?? shareKey.split(':')[0];
    const nameKey =
      line?.costId != null ? getCostNameKey(line.itemId, line.costId) : itemId;
    return amountChange(
      `bill:${shareKey}`,
      nameKey,
      itemId,
      (entry) => getShareKey(entry) === shareKey,
    );
  });
  const horizon = Object.keys(override.horizonCents ?? {}).map((itemId) =>
    amountChange(
      `horizon:${itemId}`,
      itemId,
      itemId,
      (line) =>
        line.itemId === itemId && line.reason.cadence === 'horizonExtra',
    ),
  );
  const holds = Object.entries(override.holdResolutions).map(
    ([itemId, choice]): DayChange => ({
      key: `hold:${itemId}`,
      ...nameOf(itemId, itemId),
      cents: null,
      text: DAY_CHANGES_WORDS.hold(HOLD_WORDS[choice]),
    }),
  );
  const pairingNames = (pairings: readonly Pairing[]) =>
    pairings.length === 0
      ? DAY_CHANGES_WORDS.pairingsNone
      : joinNames(
          pairings.map(
            ({ targetItemId }) => nameOf(targetItemId, targetItemId).name,
          ),
        );
  const pairings: DayChange[] =
    override.pairings === null ||
    JSON.stringify(override.pairings) === JSON.stringify(inheritedPairings)
      ? []
      : [
          {
            key: 'pairings',
            itemId: null,
            name: DAY_CHANGES_WORDS.pairingsName,
            emoji: null,
            cents: null,
            text: DAY_CHANGES_WORDS.pairings(
              pairingNames(override.pairings),
              pairingNames(inheritedPairings),
            ),
          },
        ];
  return [...bills, ...payloads, ...horizon, ...holds, ...pairings];
}
