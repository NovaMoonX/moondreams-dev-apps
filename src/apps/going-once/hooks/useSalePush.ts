import { useState } from 'react';

import { useQuery, useQueryClient } from '@tanstack/react-query';

import { turnOnDevicePush } from '@/lib/notifications/devicePush';
import { getTurnOnFailureText } from '@/lib/notifications/deviceText';
import {
  devicePushQueryOptions,
  notificationsQueryKeys,
} from '@/lib/notifications/notificationsQueries';
import { useAppSelector } from '@/store';
import { selectIsInquiryPushOff } from '@apps/going-once/store/selectors';

/** Whether this person wants this sale's pushes, whether this device can show them, and the one Turn on that asks the browser. `isDeviceMissing` is wanted here but not reaching this device. */
export function useSalePush(uid: string, saleId: string) {
  const queryClient = useQueryClient();
  const device = useQuery(devicePushQueryOptions(uid)).data ?? null;
  const isOff = useAppSelector((state) =>
    selectIsInquiryPushOff(state, saleId),
  );
  const [isAsking, setIsAsking] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const turnOn = async () => {
    setFailure(null);
    setIsAsking(true);
    try {
      const result = await turnOnDevicePush(uid);
      setFailure(
        result === 'dismissed'
          ? 'Nothing changed. Tap Turn on when you are ready.'
          : getTurnOnFailureText(result),
      );
    } finally {
      setIsAsking(false);
      await queryClient.invalidateQueries({
        queryKey: notificationsQueryKeys.device(uid),
      });
    }
  };

  return {
    device,
    isOff,
    isDeviceMissing:
      isOff === false &&
      device !== null &&
      (device !== 'on' || failure !== null),
    isAsking,
    failure,
    turnOn,
  };
}
