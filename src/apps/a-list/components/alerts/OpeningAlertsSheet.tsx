import AppToggle from '@/components/AppToggle';
import FormSheet from '@/components/FormSheet';
import { getDeviceTimeZone } from '@/utils/timezoneUtils';
import OpeningAlertsDebugRow from '@apps/a-list/components/alerts/OpeningAlertsDebugRow';
import OpeningAlertsOptIn from '@apps/a-list/components/alerts/OpeningAlertsOptIn';
import type { MembershipEditableFields } from '@apps/a-list/store/actions/membershipActions';
import type { MembershipProfile } from '@apps/a-list/types';

interface OpeningAlertsSheetProps {
  membership: MembershipProfile;
  onSave: (fields: Partial<MembershipEditableFields>) => Promise<void>;
  onClose: () => void;
}

/** Turns the Thursday notification on or off, and offers this device when it can't get it yet. */
function OpeningAlertsSheet({
  membership,
  onSave,
  onClose,
}: OpeningAlertsSheetProps) {
  const isOn = membership.openingAlerts?.isOn === true;

  return (
    <FormSheet isOpen isDrawerWhenShort title='Opening soon' onClose={onClose}>
      <div className='space-y-3 pb-4'>
        <div className='flex items-center justify-between gap-4'>
          <p className='font-medium text-pretty'>
            Tell me when my movies are about to open
          </p>
          <AppToggle
            aria-label='Tell me when my movies are about to open'
            checked={isOn}
            onCheckedChange={(isTurnedOn) =>
              void onSave({
                openingAlerts: {
                  isOn: isTurnedOn,
                  timeZone: getDeviceTimeZone(),
                },
              })
            }
          />
        </div>
        <p className='text-muted-foreground text-sm text-pretty'>
          {isOn
            ? 'One notification on Thursday mornings, for movies opening in the seven days from Friday that you haven’t seen or planned.'
            : 'No notifications. The Watchlist still shows what’s opening soon.'}
        </p>
        {isOn && (
          <OpeningAlertsOptIn
            membership={membership}
            title='This device won’t get it yet'
          />
        )}
        <OpeningAlertsDebugRow uid={membership.uid} />
      </div>
    </FormSheet>
  );
}

export default OpeningAlertsSheet;
