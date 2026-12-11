import type { ReactNode } from 'react';

import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { Check, MapPin } from 'lucide-react';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import { GoogleMapsMark, WazeMark } from '@/components/BrandMarks';
import DetailSheet from '@/components/DetailSheet';
import { useAuth } from '@/hooks/useAuth';
import { useAppDispatch, useAppSelector } from '@/store';
import {
  canOpenAppleMaps,
  openMapDirections,
  openMapNavigation,
  type MapsApp,
} from '@/utils/mapUrlUtils';
import { MAPS_APP_LABELS } from '@apps/waypoint/constants';
import { setMapsApp } from '@apps/waypoint/store/actions/tripPrefsActions';
import { closeMapsSheet } from '@apps/waypoint/store/slices/tripPrefsSlice';

const markDisc = (mark: ReactNode) => (
  <span className='grid size-10 place-items-center rounded-full bg-white'>
    {mark}
  </span>
);

const OPTIONS: { app: MapsApp; icon: ReactNode; subtitle: string }[] = [
  {
    app: 'GOOGLE',
    icon: markDisc(<GoogleMapsMark />),
    subtitle: 'Drive, walk, bike or transit',
  },
  { app: 'APPLE', icon: <MapPin />, subtitle: 'On your iPhone, iPad or Mac' },
  {
    app: 'WAZE',
    icon: markDisc(<WazeMark />),
    subtitle: 'Turn by turn for driving',
  },
];

const SAVE_WAIT_MS = 500;

const wait = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/** The one host for "Open directions in": opens for a Navigate tap with no maps app chosen yet, or from My Trips to change the choice. */
function MapsAppSheet() {
  const { user } = useAuth();
  const dispatch = useAppDispatch();
  const { addToast } = useToast();
  const sheet = useAppSelector((state) => state.waypoint.tripPrefs.mapsSheet);
  const chosen = useAppSelector(
    (state) => state.waypoint.tripPrefs.personPrefs?.mapsApp ?? null,
  );

  const handleClose = () => dispatch(closeMapsSheet());

  const handlePick = async (app: MapsApp) => {
    const target = sheet?.target ?? null;
    dispatch(closeMapsSheet());
    if (user?.uid) {
      const save = dispatch(setMapsApp({ uid: user.uid, mapsApp: app }))
        .unwrap()
        .catch(() => {
          addToast({
            title: 'Couldn’t remember that choice',
            description: 'We’ll ask again next time.',
            type: 'error',
          });
        });
      // Opening a maps link can leave the page, which would drop a save still in flight.
      await Promise.race([save, wait(SAVE_WAIT_MS)]);
    }
    if (target?.kind === 'NAVIGATE') {
      openMapNavigation(target.location, app);
    } else if (target?.kind === 'DIRECTIONS') {
      openMapDirections(target.from, target.to, target.mode, app);
    }
  };

  return (
    <DetailSheet
      isOpen={sheet !== null}
      onClose={handleClose}
      title='Open directions in'
    >
      <div className='space-y-3'>
        <ActionGroup isRoomy>
          {OPTIONS.filter(
            ({ app }) => app !== 'APPLE' || canOpenAppleMaps(),
          ).map(({ app, icon, subtitle }) => (
            <ActionRow
              key={app}
              isGrouped
              isRoomy
              icon={icon}
              label={MAPS_APP_LABELS[app]}
              subtitle={subtitle}
              trailing={
                chosen === app ? (
                  <Check
                    className='text-primary size-5'
                    aria-label='Your choice'
                  />
                ) : undefined
              }
              onClick={() => void handlePick(app)}
            />
          ))}
        </ActionGroup>
        <p className='text-muted-foreground text-center text-sm'>
          We’ll remember this. Change it anytime on My Trips.
        </p>
      </div>
    </DetailSheet>
  );
}

export default MapsAppSheet;
