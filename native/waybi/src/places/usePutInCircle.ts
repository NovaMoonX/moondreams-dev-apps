import { useToast } from '@moondreams/native-ui';

import { useAuth } from '@/auth/AuthProvider';
import { memberName, OFFLINE_LINE, OfflineError } from '@/data/circles';
import { savePlace } from '@/data/places';
import { useShowError } from '@/debug/DebugDetails';

import type { VisiblePlace } from './placeModel';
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
  const { circles, byCircle, myCircleIds } = view;

  const putIn = (place: VisiblePlace, circleIds: string[]) =>
    savePlace({
      uid,
      pid: place.pid,
      fields: place,
      circlesBefore: place.circleIds,
      circlesAfter: circleIds,
      myCircleIds,
      circlesWithCopy: myCircleIds.filter((each) =>
        (byCircle[each] ?? []).some(
          (copy) => copy.pid === place.pid && copy.createdBy === uid,
        ),
      ),
      addedByName: (user && memberName(user)) ?? 'Someone',
      isNew: false,
    });

  return async (place: VisiblePlace, cid: string, isOn: boolean) => {
    const before = place.circleIds;
    const after = isOn
      ? [...before, cid]
      : before.filter((each) => each !== cid);
    const circleName = circles.find((circle) => circle.cid === cid)?.name ?? '';
    try {
      await putIn(place, after);
      if (!isOn)
        addToast({
          title: `${place.name} is out of ${circleName}`,
          description: "People there don't see it any more.",
          action: {
            label: 'Undo',
            // Undo puts back what it was, against the place as it is now (its circles are `after`).
            onClick: () =>
              putIn({ ...place, circleIds: after }, before).catch(
                (failure: unknown) =>
                  showError(
                    failureLine(failure, `Couldn't put ${place.name} back.`),
                    failure,
                  ),
              ),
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
