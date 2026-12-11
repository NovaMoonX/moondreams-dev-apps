import { useState } from 'react';
import { Landmark, RefreshCw } from 'lucide-react';

import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import ActionRow from '@/components/ActionRow';
import { useAppSelector } from '@/store';
import { LINK_WORDS } from '@apps/runway/constants';
import ReconnectRow from '@apps/runway/components/ReconnectRow';
import { useCanLinkBank } from '@apps/runway/hooks/useCanLinkBank';
import { useReconnectLink } from '@apps/runway/hooks/useReconnectLink';
import { syncLinks } from '@apps/runway/store/actions/linkActions';

interface LinkToBankRowProps {
  /** The card's or account's `linkId`; null while it is typed by hand. */
  linkId: string | null;
  onOpen: () => void;
  /** The bank stopped sharing it: asking for what is new cannot help, so the row stays out. */
  isNotShared?: boolean;
}

/** A sheet's door to linking this card or account, or once linked to asking the bank for what is new (the sheet's balance line says when it last answered). Nothing while the switch is off or the plan is at Plan. */
function LinkToBankRow({
  linkId,
  onOpen,
  isNotShared = false,
}: LinkToBankRowProps) {
  const { addToast } = useToast();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const canLink = useCanLinkBank();
  const { reconnect, busyId } = useReconnectLink();
  const link = useAppSelector(
    (state) => state.runway.links.find((entry) => entry.id === linkId) ?? null,
  );
  const isUnlinked = link?.status === 'revoked';
  if (!canLink) return null;

  if (linkId !== null && link?.status === 'needsAttention') {
    return (
      <ReconnectRow
        isGrouped
        busyId={busyId}
        onReconnect={(id, bank) => void reconnect(id, bank)}
        linkId={linkId}
        bank={link.institutionName || LINK_WORDS.yourBank}
      />
    );
  }

  if (linkId === null || isUnlinked) {
    return (
      <ActionRow
        isGrouped
        hasChevron
        icon={<Landmark />}
        label={LINK_WORDS.rowLabel}
        subtitle={LINK_WORDS.rowHelp}
        onClick={onOpen}
      />
    );
  }

  if (isNotShared) return null;

  const refresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      const results = await syncLinks({ fresh: true });
      const mine = results.find((entry) => entry.linkId === linkId);
      addToast(
        mine?.state === 'needsAttention'
          ? { title: LINK_WORDS.needsAttention, type: 'warning' }
          : mine?.state === 'failed'
            ? { title: LINK_WORDS.refreshFailed, type: 'error' }
            : mine?.state === 'ok'
              ? {
                  title:
                    mine.created > 0
                      ? LINK_WORDS.newInNeedsHome(mine.created)
                      : LINK_WORDS.refreshed,
                  type: 'success',
                }
              : { title: LINK_WORDS.refreshNothing, type: 'info' },
      );
    } catch {
      addToast({ title: LINK_WORDS.refreshFailed, type: 'error' });
    }
    setIsRefreshing(false);
  };

  return (
    <ActionRow
      isGrouped
      icon={<RefreshCw />}
      label={isRefreshing ? LINK_WORDS.refreshing : LINK_WORDS.refresh}
      subtitle={LINK_WORDS.refreshHelp}
      isDisabled={isRefreshing}
      onClick={() => void refresh()}
    />
  );
}

export default LinkToBankRow;
