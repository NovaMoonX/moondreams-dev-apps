import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { Loader2, LocateFixed } from 'lucide-react';

import DebugDetails from '@/components/DebugDetails';
import { useSteadyBusy } from '@/hooks/useSteadyBusy';
import {
  getCurrentCoordinates,
  LOCATION_DENIED,
} from '@/utils/geolocationUtils';
import { askRouteFromHere } from '@apps/waypoint/queries/legRouteQueries';
import type { LegMode, TimelineEvent, TripSpace } from '@apps/waypoint/types';
import {
  formatLegLabel,
  getHaversineKm,
  type RouteMode,
} from '@apps/waypoint/utils/legs';

const WALK_KM_LIMIT = 1.2;
const LEG_MODES: Record<RouteMode, LegMode> = {
  DRIVE: 'DRIVE',
  WALK: 'WALK',
  BICYCLE: 'BIKE',
  TRANSIT: 'TRANSIT',
};

type Result =
  | { kind: 'IDLE' }
  | { kind: 'WORKING' }
  | { kind: 'ANSWER'; mode: RouteMode; minutes: number }
  | { kind: 'NOTE'; text: string; error: string | null };

const NOTES = {
  DENIED:
    'Location is off for this site. Allow it in your browser, then tap again.',
  NO_FIX: 'Couldn’t find where you are just now',
  PAUSED: 'Live times are paused for now',
  FAILED: 'Couldn’t get a time right now',
};

const toNote = (text: string, error: string | null = null): Result => ({
  kind: 'NOTE',
  text,
  error,
});

/** "How far is it from me?" for an event with a pinned place. The position is used for this one answer and kept nowhere. */
function HowFarFromMe({
  trip,
  event,
}: {
  trip: TripSpace;
  event: TimelineEvent;
}) {
  const [result, setResult] = useState<Result>({ kind: 'IDLE' });
  const isWorking = useSteadyBusy(result.kind === 'WORKING');
  const { latitude, longitude } = event;
  if (latitude === null || longitude === null) return null;

  const ask = async () => {
    setResult({ kind: 'WORKING' });
    const from = await getCurrentCoordinates({ isPrecise: true }).catch(
      (error: unknown) => {
        setResult(
          toNote(
            error instanceof Error && error.cause === LOCATION_DENIED
              ? NOTES.DENIED
              : NOTES.NO_FIX,
          ),
        );
        return null;
      },
    );
    if (from === null) return;
    const to = { placeId: event.place?.placeId ?? null, latitude, longitude };
    const mode: RouteMode =
      getHaversineKm({ placeId: null, ...from }, to) < WALK_KM_LIMIT
        ? 'WALK'
        : (trip.routeSettings?.usualMode ?? 'DRIVE');
    try {
      const { answer, skipped } = await askRouteFromHere({
        tripId: trip.id,
        fromHere: { mode, from, to },
      });
      if (skipped === 'MONTH_CAP' || skipped === 'PERSON_CAP') {
        setResult(toNote(NOTES.PAUSED));
      } else if (
        skipped !== null ||
        answer === null ||
        answer.minutes === null
      ) {
        setResult(toNote(NOTES.FAILED, skipped ?? 'No time came back'));
      } else {
        setResult({ kind: 'ANSWER', mode, minutes: answer.minutes });
      }
    } catch (error) {
      setResult(
        toNote(
          NOTES.FAILED,
          error instanceof Error ? error.message : 'The call failed',
        ),
      );
    }
  };

  const muted =
    result.kind === 'ANSWER'
      ? result.mode === 'DRIVE'
        ? 'With today’s traffic'
        : null
      : result.kind === 'NOTE'
        ? result.text
        : 'Uses your location once. It’s never saved.';

  return (
    <div className='flex items-start gap-1 text-sm'>
      {isWorking ? (
        <Loader2
          className='text-muted-foreground mt-0.75 h-3.5 w-3.5 shrink-0 animate-spin'
          aria-hidden='true'
        />
      ) : (
        <LocateFixed
          className='text-muted-foreground mt-0.75 h-3.5 w-3.5 shrink-0'
          aria-hidden='true'
        />
      )}
      <div className='min-w-0 flex-1 space-y-0.5'>
        {result.kind === 'ANSWER' ? (
          <p className='font-medium'>
            {formatLegLabel(LEG_MODES[result.mode], result.minutes)} from you
            now
          </p>
        ) : (
          <Button
            type='button'
            variant='link'
            size='sm'
            className='text-primary relative h-auto min-h-0 p-0! text-sm font-medium no-underline! before:absolute before:inset-x-0 before:-inset-y-2.5 hover:no-underline! focus:no-underline!'
            aria-busy={isWorking}
            onClick={() => {
              if (!isWorking) void ask();
            }}
          >
            How far is it from me?
          </Button>
        )}
        {muted && <p className='text-muted-foreground text-xs'>{muted}</p>}
        {result.kind === 'NOTE' && result.error !== null && (
          <DebugDetails message={result.error} />
        )}
      </div>
    </div>
  );
}

export default HowFarFromMe;
