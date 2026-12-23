import { useState } from 'react';

import { useAuth } from '@/hooks/useAuth';
import { useAppSelector } from '@/store';
import type { AskScreen } from '@apps/runway/ask/types';
import AskSheet from '@apps/runway/components/ask/AskSheet';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { setAskSeen } from '@apps/runway/store/actions/planActions';

/** Opens Ask and marks it seen; place `sheet` once beside whatever calls `open`. */
export function useAskOpener(screen: AskScreen, isPayday = false) {
  const uid = useAuth().user?.uid ?? null;
  const isNew = useAppSelector(
    (state) =>
      state.runway.plan !== null && state.runway.plan.askSeenAt === null,
  );
  const [opened, setOpened] = useState<{ isFirst: boolean } | null>(null);

  const open = () => {
    setOpened({ isFirst: isNew });
    if (!isNew || uid === null) return;
    getRunwayEncryption(uid)
      .then((encryption) => setAskSeen(uid, encryption))
      .catch((error: unknown) =>
        console.error('Ask was not marked seen', error),
      );
  };

  const sheet = opened && (
    <AskSheet
      screen={screen}
      isPayday={isPayday}
      isFirst={opened.isFirst}
      onClose={() => setOpened(null)}
    />
  );

  return { open, sheet, isNew };
}
