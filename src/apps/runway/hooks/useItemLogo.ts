import { useAppSelector } from '@/store';
import { selectItemLogos } from '@apps/runway/store/selectors/runwaySelectors';

/** The logo a bill or horizon cost wears in place of its first letter, or null (an envelope, a goal, an item with an emoji of its own, or no logo known). */
export function useItemLogo(itemId: string | null | undefined) {
  return useAppSelector((state) =>
    itemId ? (selectItemLogos(state).get(itemId) ?? null) : null,
  );
}
