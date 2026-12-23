import { useState } from 'react';

import { Bell, Smartphone } from 'lucide-react';
import { Button } from '@moondreamsdev/dreamer-ui/components';
import AppSelect from '@/components/AppSelect';
import { useQuery } from '@tanstack/react-query';

import ActionRow from '@/components/ActionRow';
import AppToggle from '@/components/AppToggle';
import InlineNotice from '@/components/InlineNotice';
import SettingsGroup from '@/components/SettingsGroup';
import SettingsRow from '@/components/SettingsRow';
import Subview from '@/components/Subview';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { useAuth } from '@/hooks/useAuth';
import { useNow } from '@/hooks/useNow';
import { getDeviceNotificationsText } from '@/lib/notifications/deviceText';
import { devicePushQueryOptions } from '@/lib/notifications/notificationsQueries';
import { useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import {
  ALERT_WORDS,
  DEFAULT_NOTIFY_HOUR,
  NOTIFY_FIRST_HOUR,
  NOTIFY_LAST_HOUR,
  NOTIFY_WORDS,
} from '@apps/runway/constants';
import { ActionSection } from '@apps/runway/components/ActionSection';
import FreeToSpendAlerts from '@apps/runway/components/FreeToSpendAlerts';
import LevelGate from '@apps/runway/components/LevelGate';
import { useCanLinkBank } from '@apps/runway/hooks/useCanLinkBank';
import { useTurnOnDevice } from '@apps/runway/hooks/useTurnOnDevice';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { setNotify } from '@apps/runway/store/actions/planActions';
import {
  formatNotifyHour,
  getDeviceTimeZone,
  getZoneAbbreviation,
} from '@apps/runway/utils/notifyTime';

const HOUR_MS = 60 * 60_000;
const HOUR_OPTIONS = Array.from(
  { length: NOTIFY_LAST_HOUR - NOTIFY_FIRST_HOUR + 1 },
  (_, index) => ({
    text: formatNotifyHour(NOTIFY_FIRST_HOUR + index),
    value: String(NOTIFY_FIRST_HOUR + index),
  }),
);

interface NotificationsScreenProps {
  onClose: () => void;
}

/** The once-a-day "Purchases waiting for a home" push: its switch, and the hour it comes. Turning it on asks this device for notifications on that tap. */
function NotificationsScreen({ onClose }: NotificationsScreenProps) {
  const { user } = useAuth();
  const plan = useAppSelector((state) => state.runway.plan);
  const canLink = useCanLinkBank();
  const uid = user?.uid ?? null;
  const device = useQuery({
    ...devicePushQueryOptions(uid ?? ''),
    enabled: uid !== null,
  }).data;
  const now = useNow(HOUR_MS);
  const [isSwitching, setIsSwitching] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const isOn = canLink && (plan?.notify?.needsHome ?? false);
  const hour = plan?.notifyHour ?? DEFAULT_NOTIFY_HOUR;
  const deviceZone = getDeviceTimeZone();
  const zone = plan?.notifyTimeZone ?? deviceZone;
  const zoneName = getZoneAbbreviation(zone, now);
  const deviceZoneName = getZoneAbbreviation(deviceZone, now);
  const isZoneElsewhere =
    deviceZone !== null && zone !== deviceZone && deviceZoneName !== '';
  const stuckState =
    device === 'blocked' || device === 'unsupported' ? device : null;

  const save = async (patch: Parameters<typeof setNotify>[2]) => {
    if (!uid) return false;
    try {
      await setNotify(uid, await getRunwayEncryption(uid), patch);
      return true;
    } catch (error) {
      setMessage(getErrorMessage(error, NOTIFY_WORDS.saveFailed));
      return false;
    }
  };

  const turnOnDevice = useTurnOnDevice(uid);
  const askDevice = async () => {
    if (!uid) return false;
    const failure = await turnOnDevice();
    if (failure !== null) setMessage(failure);
    return failure === null;
  };

  const handleSwitch = async (isChecked: boolean) => {
    if (isSwitching || (isChecked && stuckState !== null)) return;
    setIsSwitching(true);
    setMessage(null);
    try {
      if (isChecked && device !== 'on' && !(await askDevice())) return;
      await save({
        needsHome: isChecked,
        ...(isChecked && plan?.notifyHour == null ? { hour } : {}),
        ...(isChecked && plan?.notifyTimeZone == null
          ? { timeZone: getDeviceTimeZone() }
          : {}),
      });
    } finally {
      setIsSwitching(false);
    }
  };

  return (
    <Subview
      overlay
      title={NOTIFY_WORDS.rowLabel}
      onClose={onClose}
      headerAction={<ValuesEyeButton />}
    >
      <div className='space-y-4'>
        {canLink && (
          <SettingsGroup title={NOTIFY_WORDS.group}>
            <SettingsRow
              icon={<Bell className='size-5' />}
              title={NOTIFY_WORDS.switchLabel}
              description={
                <>
                  {NOTIFY_WORDS.switchHelp}
                  {message && (
                    <span className='text-destructive mt-1 block' role='alert'>
                      {message}
                    </span>
                  )}
                </>
              }
              control={
                <AppToggle
                  aria-label={NOTIFY_WORDS.switchLabel}
                  checked={isOn}
                  onCheckedChange={(isChecked) => void handleSwitch(isChecked)}
                />
              }
            >
              {(stuckState !== null || isOn) && (
                <>
                  {stuckState !== null && (
                    <InlineNotice tone='warning'>
                      {getDeviceNotificationsText(stuckState)}
                    </InlineNotice>
                  )}
                  {isOn && (
                    <div className='space-y-2'>
                      <div className='flex flex-wrap items-center justify-between gap-2'>
                        <div className='min-w-0'>
                          <p className='text-sm font-medium'>
                            {NOTIFY_WORDS.hourLabel}
                          </p>
                          {zoneName !== '' && (
                            <p className='text-muted-foreground text-xs'>
                              {isZoneElsewhere
                                ? NOTIFY_WORDS.zoneSaved(zoneName)
                                : NOTIFY_WORDS.zone(zoneName)}
                            </p>
                          )}
                        </div>
                        <AppSelect
                          className='w-32 shrink-0'
                          options={HOUR_OPTIONS}
                          value={String(hour)}
                          onChange={(next) =>
                            void save({
                              hour: Number(next),
                              timeZone: getDeviceTimeZone(),
                            })
                          }
                        />
                      </div>
                      {isZoneElsewhere && (
                        <Button
                          variant='tertiary'
                          size='sm'
                          className="relative after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-['']"
                          onClick={() => void save({ timeZone: deviceZone })}
                        >
                          {NOTIFY_WORDS.switchZone(deviceZoneName)}
                        </Button>
                      )}
                    </div>
                  )}
                </>
              )}
            </SettingsRow>
          </SettingsGroup>
        )}
        {isOn && device === 'off' && (
          <ActionRow
            icon={<Smartphone />}
            label={NOTIFY_WORDS.deviceOffSub}
            subtitle={NOTIFY_WORDS.deviceOff}
            onClick={() => {
              setMessage(null);
              void askDevice();
            }}
          />
        )}
        <LevelGate level='track'>
          <ActionSection
            caption={ALERT_WORDS.freeTitle}
            action={
              <p className='text-muted-foreground text-right text-xs'>
                {ALERT_WORDS.freeNudge}
              </p>
            }
          >
            <FreeToSpendAlerts
              isStuckShownAbove={canLink}
              isOffShownAbove={isOn}
              isHelpShownAbove
            />
          </ActionSection>
        </LevelGate>
      </div>
    </Subview>
  );
}

export default NotificationsScreen;
