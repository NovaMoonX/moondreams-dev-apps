import { useAuth } from '@/hooks/useAuth';
import { useLocalStoragePreference } from '@/hooks/useLocalStoragePreference';
import { useAppSelector } from '@/store';
import {
  selectAccounts,
  selectClosedCardIds,
  selectMainAccountId,
} from '@apps/runway/store/selectors/runwaySelectors';

const DISMISSED_KEY_PREFIX = 'runway.mainAccountNudgeDismissed.';

/** Whether Home asks for the main account: two or more open accounts, none can be worked out, and not put off on this device. Home holds it so the rows that wait on the answer read the same state. */
export function useMainAccountAsk() {
  const uid = useAuth().user?.uid ?? '';
  const [isDismissed, setIsDismissed] = useLocalStoragePreference(
    `${DISMISSED_KEY_PREFIX}${uid}`,
    false,
  );
  const isClosed = useAppSelector((state) =>
    (selectClosedCardIds(state) ?? []).includes('mainAccount'),
  );
  const openCount = useAppSelector((state) => selectAccounts(state).length);
  const hasMain = useAppSelector(
    (state) => selectMainAccountId(state) !== null,
  );
  return {
    isAsked: !isDismissed && !isClosed && !hasMain && openCount >= 2,
    dismiss: () => setIsDismissed(true),
  };
}
