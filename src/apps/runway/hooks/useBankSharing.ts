import { useAppSelector } from '@/store';
import { isNotShared } from '@apps/runway/utils/bankSharing';

/** What the bank says about one linked card or account: whether it still shares it, since when, and the sign-in it is on. */
export function useBankSharing(targetId: string, linkId: string | null) {
  const sharing = useAppSelector(
    (state) => state.runway.bankSharing[targetId] ?? null,
  );
  const link = useAppSelector((state) =>
    linkId === null
      ? null
      : (state.runway.links.find((entry) => entry.id === linkId) ?? null),
  );
  return {
    sharing,
    link,
    isNotShared: isNotShared(sharing, linkId, link),
  };
}
