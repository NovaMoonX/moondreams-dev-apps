import { useEffect, useState, useSyncExternalStore } from 'react';

import {
  readTextModelFit,
  type TextModelFit,
} from '@/lib/onDeviceText/capability';
import { findTextModel, type TextModelId } from '@/lib/onDeviceText/config';
import {
  cancelTextModelDownload,
  downloadTextModel,
  getTextModelState,
  refreshTextModelStored,
  removeTextModel,
  subscribeTextModel,
} from '@/lib/onDeviceText/modelStore';
import {
  generate,
  testTextModel,
  unloadTextModel,
} from '@/lib/onDeviceText/textModel';
import {
  getVerdictsSnapshot,
  subscribeVerdicts,
} from '@/lib/onDeviceText/verdicts';

/**
 * The opt-in for a small text model that runs on this device, needing no connection and sending nothing anywhere.
 * `download` fetches it once from this site; while `isReady`, `generate` answers with it, and otherwise returns null.
 */
export function useOnDeviceText() {
  const model = useSyncExternalStore(subscribeTextModel, getTextModelState);
  const verdicts = useSyncExternalStore(subscribeVerdicts, getVerdictsSnapshot);
  const [fit, setFit] = useState<TextModelFit | null>(null);

  useEffect(() => {
    void refreshTextModelStored();
  }, []);

  useEffect(() => {
    if (model.isStored === null) return;
    let isStale = false;
    const storedId = model.isStored ? model.versionId : null;
    readTextModelFit(storedId)
      .then((next) => {
        if (!isStale) setFit(next);
      })
      .catch((error: unknown) =>
        console.error('The device could not be read', error),
      );
    return () => {
      isStale = true;
    };
  }, [model.isStored, model.versionId, verdicts]);

  const version = findTextModel(model.versionId);
  const isUsable =
    fit !== null &&
    [fit.best, ...fit.others].some((option) => option?.id === model.versionId);

  const download = (id: TextModelId) => {
    downloadTextModel(id)
      .then(testTextModel)
      .catch((error: unknown) =>
        console.error('The on-device model could not be set up', error),
      );
  };

  const remove = () => {
    unloadTextModel();
    removeTextModel().catch((error: unknown) =>
      console.error('The on-device model could not be removed', error),
    );
  };

  return {
    ...model,
    /** What this device can run; null until looked at. */
    fit,
    /** The version kept or downloading. */
    version,
    /** Downloaded and able to answer here. */
    isReady: model.isStored === true && isUsable,
    download,
    cancel: cancelTextModelDownload,
    remove,
    generate,
  };
}

export type OnDeviceText = ReturnType<typeof useOnDeviceText>;
