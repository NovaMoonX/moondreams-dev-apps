import { useNavigate } from 'react-router-dom';

import { useActionModal, useToast } from '@moondreamsdev/dreamer-ui/hooks';

import PushOptInRow from '@/components/PushOptInRow';
import { afterBackLayersClose } from '@/hooks/useBackHistory';
import { asksBeforeLeaving } from '@/lib/app/unsavedWork';
import { useAppDispatch } from '@/store';
import { getDeviceTimeZone } from '@/utils/timezoneUtils';
import { useAListOverlay } from '@apps/a-list/hooks/useAListOverlay';
import { updateMembership } from '@apps/a-list/store/actions/membershipActions';
import type { MembershipProfile } from '@apps/a-list/types';

const SETTINGS_PATH = '/a-list?view=settings-notifications';

interface OpeningAlertsOptInProps {
  membership: MembershipProfile;
  title: string;
  /** Not now puts the offer away for good; settings keeps the way back. */
  canDecline?: boolean;
}

/** Offers the Thursday notification about watchlist movies about to open; it saves the choice only once this device can be reached. */
function OpeningAlertsOptIn({
  membership,
  title,
  canDecline = false,
}: OpeningAlertsOptInProps) {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const { addToast, removeToast } = useToast();
  const { confirm } = useActionModal();
  const { openOverlay } = useAListOverlay();
  const isOn = membership.openingAlerts?.isOn === true;

  const save = async (isTurnedOn: boolean) => {
    try {
      await dispatch(
        updateMembership({
          uid: membership.uid,
          fields: {
            openingAlerts: { isOn: isTurnedOn, timeZone: getDeviceTimeZone() },
          },
        }),
      ).unwrap();
      return true;
    } catch (error) {
      console.error('Openings notification choice was not saved', error);
      addToast({
        title: 'That didn’t save',
        description: 'Check your connection and try again.',
        type: 'error',
      });
      return false;
    }
  };

  // The message outlasts the Watchlist, so its button can be tapped in another app or over typed work.
  const showSettings = async () => {
    if (asksBeforeLeaving()) {
      const isLeaving = await confirm({
        title: 'Open Membership?',
        message: 'It closes what you were working on here.',
        confirmText: 'Open it',
        cancelText: 'Keep working',
      });
      if (isLeaving) window.location.assign(SETTINGS_PATH);
      return;
    }
    if (window.location.pathname === '/a-list') {
      openOverlay({ kind: 'membership', section: 'notifications' });
      return;
    }
    afterBackLayersClose(() => void navigate(SETTINGS_PATH));
  };

  const decline = async () => {
    const toastId = addToast({
      title: 'Okay, this stays off',
      description: 'Turn it on in Membership, under Notifications.',
      action: {
        label: 'Show me',
        onClick: () => void showSettings(),
      },
      duration: 10000,
    });
    if (!(await save(false))) removeToast(toastId);
  };

  return (
    <PushOptInRow
      uid={membership.uid}
      icon='📣'
      title={title}
      modalTitle='Know before they open'
      body={
        <>
          <p>
            Thursday mornings, we’ll tell you which movies on your watchlist
            open in the seven days from Friday.
          </p>
          <p>
            Only ones you haven’t seen or planned, and nothing at all when there
            are none.
          </p>
        </>
      }
      doneText='You’re set. We’ll tell you on a Thursday when something on your watchlist is about to open.'
      isSettingOn={isOn}
      onTurnedOn={() => save(true)}
      onDecline={canDecline ? () => void decline() : undefined}
    />
  );
}

export default OpeningAlertsOptIn;
