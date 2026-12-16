import { useEffect, useRef } from 'react';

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

const MAX_CHANNEL_LOOKUPS = 5;

/** Background work on the person's sources once Pinch has loaded: a video channel's picture is looked up once for each source that is a channel (a few a visit, one at a time), and recipes an outside assistant added earlier are given that assistant as their source once per kitchen. */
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

  const pending = sources.find(
    (source) =>
      source.imagePath === null &&
      source.channelImageUrl === null &&
      source.channelCheckedAt === null &&
      sites.get(source.id)?.videoId != null,
  );
  const pendingKey = pending
    ? `${pending.id}:${sites.get(pending.id)?.videoId}`
    : null;

  useEffect(() => {
    if (!uid || !isLoaded || pendingKey === null) return;
    const [id, videoId] = pendingKey.split(':');
    if (
      lookedUp.current.has(id) ||
      lookedUp.current.size >= MAX_CHANNEL_LOOKUPS
    )
      return;

    lookedUp.current.add(id);
    void getVideoChannel(videoId)
      .then((channel) =>
        dispatch(
          saveSourceChannel({ uid, id, imageUrl: channel?.imageUrl ?? null }),
        ),
      )
      .catch((error) => console.error('Pinch channel lookup failed', error));
  }, [dispatch, isLoaded, pendingKey, uid]);

  useEffect(() => {
    if (!uid || !isLoaded || !hasChangesLoaded || isFilled) return;
    if (hasFilled.current) return;

    hasFilled.current = true;
    void dispatch(fillAssistantSources(uid));
  }, [dispatch, hasChangesLoaded, isFilled, isLoaded, uid]);
}
