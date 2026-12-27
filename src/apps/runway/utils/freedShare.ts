import { DELETE_WORDS } from '@apps/runway/constants';
import type { PreviewDay } from '@apps/runway/store/selectors/previewSelectors';

/** Where the preview puts an item's share once it is gone, read on the first pay that gave it money. */
export const getShareGoesTo = (
  days: readonly PreviewDay[],
  itemId: string,
): string[] => {
  const gave = days.find((day) =>
    day.effect.lines.some(
      (line) => line.key === itemId && line.beforeCents > line.afterCents,
    ),
  );
  if (!gave) return [];
  const { lines, shortened, freeBeforeCents, freeAfterCents } = gave.effect;
  const gainers = [
    ...lines.filter((line) => line.afterCents > line.beforeCents),
    ...shortened.filter(
      (entry) => entry.afterShortCents < entry.beforeShortCents,
    ),
  ].flatMap(({ key }) => (key === itemId ? [] : (gave.names[key]?.name ?? [])));
  return [
    ...new Set([
      ...gainers,
      ...(freeAfterCents > freeBeforeCents ? [DELETE_WORDS.free] : []),
    ]),
  ];
};
