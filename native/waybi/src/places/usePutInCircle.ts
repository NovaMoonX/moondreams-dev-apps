import { useToast } from '@moondreams/native-ui';
import { useEffect, useRef } from 'react';

import { useAuth } from '@/auth/AuthProvider';
import { memberName, OFFLINE_LINE, OfflineError } from '@/data/circles';
import { savePlace } from '@/data/places';
import { useShowError } from '@/debug/DebugDetails';

import { circlesWithOwnCopy, type VisiblePlace } from './placeModel';
import type { PlacesView } from './usePlaces';

const failureLine = (failure: unknown, fallback: string) =>
  failure instanceof OfflineError ? OFFLINE_LINE : fallback;

/**
 * Puts one of the person's own places in a circle or takes it out, as the place's page and **Your places** both do:
 * one update for every copy, a toast with **Undo** when it comes out, and `useShowError` when it fails.
 */
export function usePutInCircle(view: PlacesView, uid: string) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const showError = useShowError();
  // Undo runs later, from a toast: it reads the circles and copies as they are then, not as they were at the tap.
  const latest = useRef(view);
  useEffect(() => {
    latest.current = view;
  }, [view]);

  const putIn = (
    place: VisiblePlace,
    circleIds: string[],
    { copyGoneFrom }: { copyGoneFrom?: string } = {},
  ) => {
    const { byCircle, myCircleIds } = latest.current;
    return savePlace({
      uid,
      pid: place.pid,
      fields: place,
      circlesBefore: place.circleIds,
      circlesAfter: circleIds,
      myCircleIds,
      // A copy just removed may still be in the last read; it has to be written whole again.
      circlesWithCopy: circlesWithOwnCopy(
        byCircle,
        myCircleIds,
        place.pid,
        uid,
        copyGoneFrom,
      ),
      addedByName: (user && memberName(user)) ?? 'Someone',
      isNew: false,
    });
  };

  return async (place: VisiblePlace, cid: string, isOn: boolean) => {
    const before = place.circleIds;
    const after = isOn
      ? [...before, cid]
      : before.filter((each) => each !== cid);
    const circleName =
      view.circles.find((circle) => circle.cid === cid)?.name ?? '';
    try {
      await putIn(place, after);
      if (!isOn)
        addToast({
          title: `${place.name} is out of ${circleName}`,
          description: "People there don't see it any more.",
          action: {
            label: 'Undo',
            // Undo puts back what it was, against the place as it is now (its circles are `after`).
            onClick: () => {
              if (!latest.current.myCircleIds.includes(cid)) {
                showError(
                  `You're no longer in ${circleName}, so ${place.name} can't go back there.`,
                  new Error(`Undo into ${cid}, which the person has left`),
                );
                return;
              }
              putIn({ ...place, circleIds: after }, before, {
                copyGoneFrom: cid,
              }).catch((failure: unknown) =>
                showError(
                  failureLine(failure, `Couldn't put ${place.name} back.`),
                  failure,
                ),
              );
            },
          },
        });
    } catch (failure) {
      showError(
        failureLine(
          failure,
          isOn
            ? `Couldn't add ${place.name} to ${circleName}. Try again.`
            : `Couldn't take ${place.name} out of ${circleName}. Try again.`,
        ),
        failure,
      );
    }
  };
}
