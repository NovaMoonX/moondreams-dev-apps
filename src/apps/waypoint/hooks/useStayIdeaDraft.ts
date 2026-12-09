import { useState } from 'react';

import type { ComparePlace, ComparePricePeriod } from '@/lib/compare/types';
import { centsToInputValue, parseMoneyToCents } from '@/utils/moneyUtils';
import type { StayIdeaDetails, TripIdea, TripSpace } from '@apps/waypoint/types';
import {
  applyTypedFacts,
  emptyStay,
  getStayFactValue,
  getStayPriceRows,
  getTripNightCount,
  STAY_FACT_KEYS,
  type StayFactKey,
} from '@apps/waypoint/utils/stayCandidate';

export const FACT_PATTERN = /^\d{1,2}$/;

type NightsChoice = 'ALL' | 'SOME';

interface StayFormValues {
  nights: NightsChoice;
  firstNight: number;
  lastNight: number;
  price: string;
  period: ComparePricePeriod;
  area: string;
  location: ComparePlace | null;
  facts: Record<StayFactKey, string>;
  notes: string;
}

const getInitialValues = (
  trip: TripSpace,
  idea: TripIdea | null,
): StayFormValues => {
  const nightCount = getTripNightCount(trip);
  const stay = idea?.stay ?? null;
  const first = stay?.firstNightIndex ?? 0;
  const last = stay?.lastNightIndex ?? nightCount - 1;
  const isSome =
    stay !== null &&
    (stay.firstNightIndex !== null || stay.lastNightIndex !== null);
  return {
    nights: isSome ? 'SOME' : 'ALL',
    firstNight: Math.min(first, nightCount - 1),
    lastNight: Math.min(Math.max(last, first), nightCount - 1),
    price: centsToInputValue(stay?.candidate.priceMinor ?? null),
    period: stay?.candidate.pricePeriod ?? 'TOTAL',
    area: stay?.candidate.location?.label ?? '',
    location: stay?.candidate.location ?? null,
    facts: Object.fromEntries(
      STAY_FACT_KEYS.map((key) => [
        key,
        String(
          stay === null ? '' : (getStayFactValue(stay.candidate, key) ?? ''),
        ),
      ]),
    ) as Record<StayFactKey, string>,
    notes: (idea?.ideaType === 'STAY' ? idea.notes : null) ?? '',
  };
};

/** A stay idea's own answers (nights, price, area, facts, note); the sheet holds the link and the name. */
export function useStayIdeaDraft(
  trip: TripSpace,
  idea: TripIdea | null,
  currentUserId: string,
  link: string | null,
) {
  const [initial] = useState(() => getInitialValues(trip, idea));
  const [values, setValues] = useState(initial);
  const nightCount = getTripNightCount(trip);

  const patch = (next: Partial<StayFormValues>) =>
    setValues((current) => ({ ...current, ...next }));
  const priceMinor =
    values.price.trim() === '' ? null : parseMoneyToCents(values.price);
  const isPriceValid = values.price.trim() === '' || priceMinor !== null;
  const areFactsValid = STAY_FACT_KEYS.every(
    (key) => values.facts[key] === '' || FACT_PATTERN.test(values.facts[key]),
  );

  const base = idea?.stay ?? emptyStay(link);
  const isSome = values.nights === 'SOME' && nightCount > 1;
  const pricedStay: StayIdeaDetails = {
    candidate: {
      ...base.candidate,
      linkUrl: link,
      priceMinor,
      pricePeriod: priceMinor === null ? null : values.period,
      currency: base.candidate.currency ?? trip.defaultCurrency ?? 'USD',
      location: values.location,
    },
    firstNightIndex: isSome ? values.firstNight : null,
    lastNightIndex: isSome ? values.lastNight : null,
  };
  const toStay = (now: number): StayIdeaDetails => ({
    ...pricedStay,
    candidate: {
      ...pricedStay.candidate,
      facts: applyTypedFacts(
        base.candidate.facts,
        Object.fromEntries(
          STAY_FACT_KEYS.map((key) => [
            key,
            values.facts[key] === '' ? null : Number(values.facts[key]),
          ]),
        ) as Record<StayFactKey, number | null>,
        currentUserId,
        now,
      ),
    },
  });

  return {
    values,
    patch,
    isDirty: JSON.stringify(values) !== JSON.stringify(initial),
    isValid: isPriceValid && areFactsValid,
    priceRows:
      priceMinor === null || priceMinor === 0
        ? []
        : getStayPriceRows(trip, pricedStay),
    notes: values.notes.trim() || null,
    toStay,
  };
}

export type StayIdeaDraft = ReturnType<typeof useStayIdeaDraft>;
