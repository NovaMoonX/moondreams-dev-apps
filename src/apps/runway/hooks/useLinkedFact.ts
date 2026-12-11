import { formatDateOrdinal } from '@/utils/formatUtils';
import { useAppSelector } from '@/store';
import { LINK_WORDS } from '@apps/runway/constants';

/** "Linked Nov 5th · signed in again Dec 4th" for a sheet's balance caption; null while the card or account is not linked. */
export function useLinkedFact(linkId: string | null) {
  const link = useAppSelector((state) =>
    linkId === null
      ? null
      : (state.runway.links.find((entry) => entry.id === linkId) ?? null),
  );
  if (linkId === null) return null;
  if (link?.status === 'revoked') return LINK_WORDS.unlinkedFact;
  if (!link) return LINK_WORDS.done;
  return LINK_WORDS.linkedOn(
    formatDateOrdinal(link.createdAt),
    link.reconnectedAt === null ? null : formatDateOrdinal(link.reconnectedAt),
  );
}
