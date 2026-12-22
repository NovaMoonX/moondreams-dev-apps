import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import PushOptInRow from '@/components/PushOptInRow';
import { useAppDispatch } from '@/store';
import { getDeviceTimeZone } from '@/utils/timezoneUtils';
import { updateMembership } from '@apps/a-list/store/actions/membershipActions';
import type { MembershipProfile } from '@apps/a-list/types';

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
  const { addToast } = useToast();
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

  const decline = async () => {
    if (await save(false)) {
      addToast({
        title: 'Okay, no notifications',
        description: 'Turn them on any time in Membership.',
      });
    }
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
