import type { SaleHousehold } from '@apps/going-once/types';

const petsPart = (
  hasCats: boolean | null,
  hasDogs: boolean | null,
): string[] => {
  if (hasCats === true || hasDogs === true)
    return [
      hasCats === null ? null : hasCats ? 'Cats in the home' : 'No cats',
      hasDogs === null ? null : hasDogs ? 'Dogs in the home' : 'No dogs',
    ].filter((part): part is string => part !== null);
  if (hasCats === false && hasDogs === false) return ['No pets'];
  if (hasCats === false) return ['No cats'];
  if (hasDogs === false) return ['No dogs'];
  return [];
};

const smokePart = (isSmokeFree: boolean | null): string[] => {
  if (isSmokeFree === null) return [];
  return [isSmokeFree ? 'Smoke-free home' : 'Not a smoke-free home'];
};

/** The household answers as one line for buyers ("No pets · Smoke-free home"); `null` when nothing was answered. */
export function formatHousehold(h: SaleHousehold | null): string | null {
  if (h === null) return null;
  const parts = [
    ...petsPart(h.hasCats, h.hasDogs),
    ...smokePart(h.isSmokeFree),
  ];
  return parts.length === 0 ? null : parts.join(' · ');
}

/** Whether any of the three questions has an answer. */
export const hasHouseholdAnswer = (h: SaleHousehold | null): boolean =>
  h !== null &&
  (h.hasCats !== null || h.hasDogs !== null || h.isSmokeFree !== null);

export const isSameHousehold = (
  a: SaleHousehold | null,
  b: SaleHousehold | null,
): boolean =>
  (a?.hasCats ?? null) === (b?.hasCats ?? null) &&
  (a?.hasDogs ?? null) === (b?.hasDogs ?? null) &&
  (a?.isSmokeFree ?? null) === (b?.isSmokeFree ?? null);

export const EMPTY_HOUSEHOLD: SaleHousehold = {
  hasCats: null,
  hasDogs: null,
  isSmokeFree: null,
};
