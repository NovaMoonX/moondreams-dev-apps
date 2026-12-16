import { useEffect, useRef, useState } from 'react';

import { useAppDispatch, useAppSelector } from '@/store';
import { getVideoChannel } from '@/lib/videoSearch/videoChannel';
import {
  fillAssistantSources,
  saveSourceChannel,
} from '@apps/pinch/store/actions/sourceActions';
import {
  selectIsPinchLoaded,
  selectPinchLoadError,
  selectPinchSettings,
  selectSources,
  selectSourceSites,
} from '@apps/pinch/store/selectors';
import { isSameChannelName } from '@apps/pinch/utils/sources';

const MAX_CHANNEL_LOOKUPS = 5;

/** Background work on the person's sources once Pinch has loaded: a video channel's picture is looked up once for each source named after the channel of its recipes' video, and again after a rename (a few a visit, one at a time), and recipes an outside assistant added earlier are given that assistant as their source once per kitchen. */
export function useSourcePictures(uid: string | null) {
  const dispatch = useAppDispatch();
  const isReady = useAppSelector(selectIsPinchLoaded);
  const hasLoadError = useAppSelector(selectPinchLoadError) !== null;
  const isLoaded = isReady && !hasLoadError;
  const sources = useAppSelector(selectSources);
  const sites = useAppSelector(selectSourceSites);
  const hasChangesLoaded = useAppSelector(
    (state) =>
      state.pinch.outsideChanges.isLoaded &&
      state.pinch.outsideChanges.loadError === null &&
      state.pinch.notes.isLoaded,
  );
  const isFilled =
    useAppSelector(selectPinchSettings).assistantSourcesFilledAt !== null;
  const lookedUp = useRef(new Set<string>());
  const hasFilled = useRef(false);
  const isLooking = useRef(false);

  const [settledCount, setSettledCount] = useState(0);

  const pendingKeys = sources
    .filter(
      (source) =>
        source.imagePath === null &&
        sites.get(source.id)?.videoId != null &&
        (source.channelCheckedAt === null ||
          source.channelCheckedAt < source.updatedAt),
    )
    .map(
      (source) =>
        `${source.id}:${source.updatedAt}:${sites.get(source.id)?.videoId}`,
    )
    .join('\n');

  useEffect(() => {
    if (!uid || !isLoaded || pendingKeys === '' || isLooking.current) return;
    if (lookedUp.current.size >= MAX_CHANNEL_LOOKUPS) return;
    const pendingKey = pendingKeys
      .split('\n')
      .find((key) => !lookedUp.current.has(key));
    if (pendingKey === undefined) return;
    const [id, , videoId] = pendingKey.split(':');
    const label = sources.find((source) => source.id === id)?.label ?? '';

    lookedUp.current.add(pendingKey);
    isLooking.current = true;
    void getVideoChannel(videoId)
      .then((channel) =>
        dispatch(
          saveSourceChannel({
            uid,
            id,
            imageUrl:
              channel && isSameChannelName(channel.title, label)
                ? channel.imageUrl
                : null,
          }),
        ),
      )
      .catch((error) => console.error('Pinch channel lookup failed', error))
      .finally(() => {
        isLooking.current = false;
        setSettledCount((count) => count + 1);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a source's label is read at the lookup, which its key already follows
  }, [dispatch, isLoaded, pendingKeys, settledCount, uid]);

  useEffect(() => {
    if (!uid || !isLoaded || !hasChangesLoaded || isFilled) return;
    if (hasFilled.current) return;

    hasFilled.current = true;
    void dispatch(fillAssistantSources(uid));
  }, [dispatch, hasChangesLoaded, isFilled, isLoaded, uid]);
}
