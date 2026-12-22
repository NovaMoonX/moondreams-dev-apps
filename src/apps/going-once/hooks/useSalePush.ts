import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  turnOnDevicePush,
  type DevicePushState,
  type TurnOnResult,
} from '@/lib/notifications/devicePush';
import { getTurnOnFailureText } from '@/lib/notifications/deviceText';
import {
  devicePushQueryOptions,
  notificationsQueryKeys,
} from '@/lib/notifications/notificationsQueries';
import { useAppSelector } from '@/store';
import { selectIsInquiryPushOff } from '@apps/going-once/store/selectors';

interface TurnOnAttempt {
  isAsking: boolean;
  result: TurnOnResult | null;
}

const NO_ATTEMPT: TurnOnAttempt = { isAsking: false, result: null };

const getStuckNote = (device: DevicePushState | null) =>
  device === 'blocked'
    ? "This device won't get them: allow notifications for this site in your browser's settings."
    : device === 'unsupported'
      ? "This browser can't show notifications."
      : null;

const attemptKey = (uid: string) => ['going-once', 'push-attempt', uid];

/** Whether this person wants this sale's pushes, whether this device can show them, and the one Turn on that asks the browser. The attempt is shared by every place that offers it, and `stuckNote` is why no tap can help. `isDeviceMissing` is wanted here but not reaching this device. */
export function useSalePush(uid: string, saleId: string) {
  const queryClient = useQueryClient();
  const device = useQuery(devicePushQueryOptions(uid)).data ?? null;
  const isOff = useAppSelector((state) =>
    selectIsInquiryPushOff(state, saleId),
  );
  const { isAsking, result } =
    useQuery<TurnOnAttempt>({
      queryKey: attemptKey(uid),
      queryFn: skipToken,
      staleTime: Infinity,
      gcTime: Infinity,
    }).data ?? NO_ATTEMPT;
  const setAttempt = (attempt: TurnOnAttempt) =>
    queryClient.setQueryData(attemptKey(uid), attempt);

  const turnOn = async () => {
    setAttempt({ isAsking: true, result: null });
    const next = await turnOnDevicePush(uid).catch(() => 'failed' as const);
    await queryClient.invalidateQueries({
      queryKey: notificationsQueryKeys.device(uid),
    });
    setAttempt({ isAsking: false, result: next });
  };

  const hasFailed = result === 'failed';

  return {
    device,
    isOff,
    stuckNote: getStuckNote(device),
    // The browser can allow pushes while registering the device failed, so "on" alone doesn't mean it is reachable.
    isDeviceMissing:
      isOff === false && device !== null && (device !== 'on' || hasFailed),
    isAsking,
    failure:
      result === 'dismissed'
        ? 'Nothing changed. Tap Turn on when you are ready.'
        : result === null
          ? null
          : getTurnOnFailureText(result),
    turnOn,
  };
}
