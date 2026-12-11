import { useEffect, useRef } from 'react';

import { syncConnections } from '@/lib/connections/connectionCalls';
import { useConnections } from '@/lib/connections/useConnections';
import { setSiteNotice } from '@/hooks/useSiteNotice';
import { useAppDispatch, useAppSelector } from '@/store';
import { shiftDayKeyBy } from '@/utils/cadenceUtils';
import { formatDateShort, formatTime } from '@/utils/formatUtils';
import { unlockSealedFormDrafts } from '@lib/app/formDrafts';
import { createSealedReader } from '@lib/security';
import { isKeyRefusal } from '@lib/security/trustedKey';
import {
  clearHelmKey,
  getHelmEncryption,
  openHelmEncryption,
  getHelmServerKey,
  isKeptKey,
  readServerReachedAt,
} from '@apps/helm/queries/helmKeyQueries';
import {
  createDraftSealer,
  HELM_DRAFT_PREFIX,
  openJson,
} from '@apps/helm/security';
import { useHabitJudgement } from '@apps/helm/hooks/useHabitJudgement';
import { useDailyPatternCheck } from '@apps/helm/hooks/useDailyPatternCheck';
import { useStartCheck } from '@apps/helm/hooks/useStartCheck';
import { useStyleLearning } from '@apps/helm/queries/styleLearning';
import {
  ensureHelmProfile,
  forgetHelmOnDevice,
  reopenHelmToFirstRun,
} from '@apps/helm/store/actions/settingsActions';
import { ensureSelfWho } from '@apps/helm/store/actions/whoActions';
import {
  clearHelm,
  retryKey,
  setFacts,
  setFactsFailed,
  setSeenAs,
  setSeenAsFailed,
  setStyle,
  setStyleFailed,
  setAssistants,
  setAssistantsFailed,
  setProfileFailed,
  setKeyDateIndex,
  setKeyDateIndexFailed,
  setKeyFailure,
  setKeyStatus,
  setPlaces,
  setPlacesFailed,
  setProjectTasks,
  setProjectTasksFailed,
  setProjects,
  setProjectsFailed,
  setNotes,
  setNotesFailed,
  setTopics,
  setTopicsFailed,
  setProcedures,
  setProceduresFailed,
  setOpenRuns,
  setOpenRunsFailed,
  setMedia,
  setMediaFailed,
  setWho,
  setWhoFailed,
  setConnections,
  setConnectionsFailed,
  setScheduledActions,
  setScheduledActionsFailed,
  setResearch,
  setResearchFailed,
  setLearnLater,
  setLearnLaterFailed,
  setHabits,
  setHabitsFailed,
  setHabitDays,
  setHabitDaysFailed,
  setObservations,
  setOpenTasks,
  setOpenTasksFailed,
  setPatterns,
  setPatternsFailed,
  setGroupings,
  setGroupingsFailed,
  setObservationsFailed,
  setUnseenReflections,
  setUnseenReflectionsFailed,
  setPlanDays,
  setPlanDaysFailed,
  setDayAims,
  setDayAimsFailed,
  setProfile,
  setRecentCaptures,
  setRecentCapturesFailed,
  setRecentExecutions,
  setRecentExecutionsFailed,
  setSynced,
  setSyncedFailed,
  setUnseenCaptures,
  setUnseenCapturesFailed,
  setWaitingCaptures,
  setWaitingCapturesFailed,
  setOutsideCaptures,
  setOutsideCapturesFailed,
} from '@apps/helm/store/helmSlice';
import {
  startOutsideCapturesListener,
  startRecentCapturesListener,
  startUnseenCapturesListener,
  startWaitingCapturesListener,
} from '@apps/helm/store/listeners/captureListener';
import { startGroupingsListener } from '@apps/helm/store/listeners/groupingListener';
import { startRecentExecutionsListener } from '@apps/helm/store/listeners/executionListener';
import { startSeenAsListener } from '@apps/helm/store/listeners/seenAsListener';
import { startStyleListener } from '@apps/helm/store/listeners/styleListener';
import { startPatternsListener } from '@apps/helm/store/listeners/patternListener';
import { startObservationsListener } from '@apps/helm/store/listeners/observationListener';
import { startReflectionsListener } from '@apps/helm/store/listeners/reflectionListener';
import { startFactsListener } from '@apps/helm/store/listeners/factListener';
import { startKeyDateIndexListener } from '@apps/helm/store/listeners/keyDateIndexListener';
import { sweepExpiredMedia } from '@apps/helm/store/actions/mediaActions';
import { startMediaListener } from '@apps/helm/store/listeners/mediaListener';
import { startPlacesListener } from '@apps/helm/store/listeners/placeListener';
import { startNotesListener } from '@apps/helm/store/listeners/noteListener';
import { startProjectsListener } from '@apps/helm/store/listeners/projectListener';
import { startProceduresListener } from '@apps/helm/store/listeners/procedureListener';
import { startOpenRunsListener } from '@apps/helm/store/listeners/runListener';
import { startTopicsListener } from '@apps/helm/store/listeners/topicListener';
import { stampWaitingScheduledActions } from '@apps/helm/store/actions/scheduledActionWrites';
import {
  startLearnLaterListener,
  startResearchListener,
} from '@apps/helm/store/listeners/researchListener';
import { startScheduledActionsListener } from '@apps/helm/store/listeners/scheduledActionListener';
import { startConnectionsListener } from '@apps/helm/store/listeners/connectionListener';
import { startHabitsListener } from '@apps/helm/store/listeners/habitListener';
import {
  getHabitDaysWindow,
  startHabitDaysListener,
} from '@apps/helm/store/listeners/habitDayListener';
import { startWhoListener } from '@apps/helm/store/listeners/whoListener';
import { startSyncedListener } from '@apps/helm/store/listeners/syncedListener';
import { startPlanDaysListener } from '@apps/helm/store/listeners/planDayListener';
import { startDayAimsListener } from '@apps/helm/store/listeners/dayAimsListener';
import { startAssistantsListener } from '@apps/helm/store/listeners/assistantListener';
import { startProfileListener } from '@apps/helm/store/listeners/profileListener';
import {
  startOpenTasksListener,
  startProjectTasksListener,
} from '@apps/helm/store/listeners/taskListener';
import { useHabitClock } from '@apps/helm/hooks/useHabitClock';
import { useCaptureOutbox } from '@apps/helm/hooks/useCaptureOutbox';
import { useCaptureSweep } from '@apps/helm/hooks/useCaptureSweep';
import { useKeyDateRepair } from '@apps/helm/hooks/useKeyDateRepair';
import { usePlanOnCapture } from '@apps/helm/hooks/usePlanDays';
import { HELM_COPY, SYNC_REFRESH_MS } from '@apps/helm/constants';
import { getRecentWindowStart } from '@apps/helm/utils/sessions';
import { getPlanDaysWindow } from '@apps/helm/utils/planDays';
import { isDueForRefresh } from '@apps/helm/utils/synced';

const OBSERVATION_DAYS = 14;

const OFFLINE_CODES = ['functions/unavailable', 'functions/deadline-exceeded'];

const isOfflineError = (error: unknown) =>
  !navigator.onLine ||
  (error instanceof Error &&
    'code' in error &&
    OFFLINE_CODES.includes(String(error.code)));

/** A run held for the person's limits tries again when they open Helm: stamps the profile once per open, after the actions have loaded. */
function useWaitingActionsStamp(uid: string | null) {
  const isLoaded = useAppSelector(
    (state) => state.helm.scheduledActions.isLoaded,
  );
  const isStamped = useRef<string | null>(null);

  useEffect(() => {
    if (!uid || !isLoaded || isStamped.current === uid) return;
    isStamped.current = uid;
    stampWaitingScheduledActions(uid, Date.now()).catch((error: unknown) =>
      console.error('Helm waiting actions were not stamped', error),
    );
  }, [uid, isLoaded]);
}

/** Asks the platform to update the connections that are due, on open and on coming back to the tab, at most once per window; never offline. */
function useConnectionsRefresh(uid: string | null) {
  const { grants, isKnown } = useConnections({ readerAppId: 'helm' });
  const lastAskedAt = useRef(0);
  const isAsking = useRef(false);

  useEffect(() => {
    if (!uid || !isKnown) return;
    const ask = () => {
      const now = Date.now();
      if (
        document.visibilityState !== 'visible' ||
        !navigator.onLine ||
        isAsking.current ||
        now - lastAskedAt.current < SYNC_REFRESH_MS ||
        !grants.some((grant) => isDueForRefresh(grant, now))
      )
        return;
      isAsking.current = true;
      syncConnections({})
        .then(() => {
          lastAskedAt.current = now;
        })
        .catch((error: unknown) =>
          console.error('Helm connections were not updated', error),
        )
        .finally(() => {
          isAsking.current = false;
        });
    };
    ask();
    document.addEventListener('visibilitychange', ask);
    window.addEventListener('online', ask);
    return () => {
      document.removeEventListener('visibilitychange', ask);
      window.removeEventListener('online', ask);
    };
  }, [uid, isKnown, grants]);
}

/** Makes the person's own who once the key is here and the profile has loaded without one; offline it is tried again when the device is back. */
function useSelfWho(uid: string | null, displayName: string | null) {
  const keyStatus = useAppSelector((state) => state.helm.keyStatus);
  const hasNoSelf = useAppSelector(
    (state) =>
      state.helm.uid === uid &&
      state.helm.profile !== null &&
      state.helm.profile.selfWhoId === null,
  );
  const isMaking = useRef(false);
  const trimmed = displayName?.trim() ?? '';
  const name =
    trimmed && !trimmed.includes('@') ? trimmed : HELM_COPY.selfFallbackName;

  useEffect(() => {
    if (!uid || keyStatus !== 'ready' || !hasNoSelf) return;
    const make = () => {
      if (isMaking.current) return;
      isMaking.current = true;
      getHelmEncryption(uid)
        .then((encryption) =>
          (isKeptKey(encryption)
            ? getHelmServerKey(uid)
            : Promise.resolve(encryption)
          ).then((serverKey) => ensureSelfWho(uid, serverKey, name)),
        )
        .catch((error: unknown) =>
          console.error('Helm could not make the person', error),
        )
        .finally(() => {
          isMaking.current = false;
        });
    };
    make();
    window.addEventListener('online', make);
    return () => window.removeEventListener('online', make);
  }, [uid, keyStatus, hasNoSelf, name]);
}

const formatKeptAt = (at: number | null) => {
  if (at === null) return null;
  const isToday = new Date(at).toDateString() === new Date().toDateString();
  return isToday ? formatTime(at) : formatDateShort(at);
};

/** Keeps the signed-in person's Helm profile in the store and makes it the first time they open Helm; once the data key is here, keeps their turns there too. */
export function useHelmSync(uid: string | null, displayName: string | null) {
  const dispatch = useAppDispatch();

  useEffect(() => {
    if (!uid) return;

    let isCurrent = true;
    let hadProfile = false;
    const stops: (() => void)[] = [];
    stops.push(
      startProfileListener(
        uid,
        (profile, isFromServer) => {
          if (!isCurrent) return;
          // A profile that existed and is now gone from the server was deleted on another device; a first open never had one.
          if (profile === null && hadProfile && isFromServer) {
            isCurrent = false;
            void forgetHelmOnDevice(uid).finally(reopenHelmToFirstRun);
            return;
          }
          hadProfile = profile !== null;
          dispatch(setProfile({ uid, profile }));
        },
        (error) => {
          console.error('Helm profile listener failed', error);
          dispatch(setProfileFailed());
        },
      ),
      startAssistantsListener(
        uid,
        (assistants) => dispatch(setAssistants(assistants)),
        (error) => {
          console.error('Helm connected assistants listener failed', error);
          dispatch(setAssistantsFailed());
        },
      ),
    );
    return () => {
      isCurrent = false;
      stops.forEach((stop) => stop());
      dispatch(clearHelm());
    };
  }, [uid, dispatch]);

  useCaptureSweep(uid);
  useCaptureOutbox(uid);
  usePlanOnCapture(uid);
  useConnectionsRefresh(uid);
  useWaitingActionsStamp(uid);
  useSelfWho(uid, displayName);
  useKeyDateRepair(uid);
  useHabitJudgement(uid);
  useDailyPatternCheck(uid);
  useStartCheck(uid);
  useStyleLearning(uid);

  const keyAttempt = useAppSelector((state) => state.helm.keyAttempt);
  const keyStatus = useAppSelector((state) => state.helm.keyStatus);
  const { dayKey } = useHabitClock();

  // Its window follows the habit day, so it moves on at the day's turn instead of staying where the sync started.
  useEffect(() => {
    if (!uid || keyStatus !== 'ready') return;
    let isCurrent = true;
    let stop = () => {};
    openHelmEncryption(uid)
      .then((encryption) => {
        if (!isCurrent) return;
        stop = startHabitDaysListener(
          uid,
          createSealedReader(encryption, openJson),
          getHabitDaysWindow(Date.parse(`${dayKey}T00:00:00Z`)),
          (days) => dispatch(setHabitDays(days)),
          (error) => {
            console.error('Helm habit days listener failed', error);
            dispatch(setHabitDaysFailed());
          },
        );
      })
      .catch((error: unknown) =>
        console.error('Helm habit days listener did not start', error),
      );
    return () => {
      isCurrent = false;
      stop();
    };
  }, [uid, keyStatus, keyAttempt, dayKey, dispatch]);

  // Two weeks of what was said, following the habit day like the habit days do.
  useEffect(() => {
    if (!uid || keyStatus !== 'ready') return;
    let isCurrent = true;
    let stop = () => {};
    openHelmEncryption(uid)
      .then((encryption) => {
        if (!isCurrent) return;
        stop = startObservationsListener(
          uid,
          createSealedReader(encryption, openJson),
          shiftDayKeyBy(dayKey, -OBSERVATION_DAYS),
          (observations) => dispatch(setObservations(observations)),
          (error) => {
            console.error('Helm observations listener failed', error);
            dispatch(setObservationsFailed());
          },
        );
      })
      .catch((error: unknown) =>
        console.error('Helm observations listener did not start', error),
      );
    return () => {
      isCurrent = false;
      stop();
    };
  }, [uid, keyStatus, keyAttempt, dayKey, dispatch]);

  useEffect(() => {
    if (!uid) return;

    let isCurrent = true;
    const stops: (() => void)[] = [];
    const retryOnline = () => dispatch(retryKey());

    openHelmEncryption(uid)
      .then(async (encryption) => {
        if (!isCurrent) return;
        // Drafts open before the field mounts, so what was typed is there when it does.
        await unlockSealedFormDrafts(
          uid,
          HELM_DRAFT_PREFIX,
          createDraftSealer(encryption),
        );
        if (!isCurrent) return;
        // A kept copy opens at once while the server confirms it; only the server's key starts a profile.
        const isKept = isKeptKey(encryption);
        if (isKept) window.addEventListener('online', retryOnline);
        const serverKeyReady = isKept
          ? getHelmServerKey(uid)
          : Promise.resolve(encryption);
        void serverKeyReady.then(
          () =>
            ensureHelmProfile(uid).catch((error: unknown) =>
              console.error('Helm profile was not created', error),
            ),
          (error: unknown) => {
            if (!isCurrent || isKeyRefusal(error)) return;
            setSiteNotice({
              label: HELM_COPY.keptCopyNotice(
                formatKeptAt(readServerReachedAt(uid)),
              ),
              actionLabel: HELM_COPY.keptCopyRetry,
              onAction: retryOnline,
            });
          },
        );
        dispatch(setKeyStatus('ready'));
        const read = createSealedReader(encryption, openJson);
        stops.push(
          startRecentCapturesListener(
            uid,
            read,
            getRecentWindowStart(Date.now()),
            (captures) => dispatch(setRecentCaptures(captures)),
            (error) => {
              console.error('Helm turns listener failed', error);
              dispatch(setRecentCapturesFailed());
            },
          ),
          startUnseenCapturesListener(
            uid,
            read,
            (captures) => dispatch(setUnseenCaptures(captures)),
            (error) => {
              console.error('Helm unseen turns listener failed', error);
              dispatch(setUnseenCapturesFailed());
            },
          ),
          startWaitingCapturesListener(
            uid,
            read,
            (captures) => dispatch(setWaitingCaptures(captures)),
            (error) => {
              console.error('Helm waiting turns listener failed', error);
              dispatch(setWaitingCapturesFailed());
            },
          ),
          startOutsideCapturesListener(
            uid,
            read,
            (captures) => dispatch(setOutsideCaptures(captures)),
            (error) => {
              console.error('Helm outside turns listener failed', error);
              dispatch(setOutsideCapturesFailed());
            },
          ),
          startOpenTasksListener(
            uid,
            read,
            (tasks) => dispatch(setOpenTasks(tasks)),
            (error) => {
              console.error('Helm tasks listener failed', error);
              dispatch(setOpenTasksFailed());
            },
          ),
          startProjectTasksListener(
            uid,
            read,
            (tasks) => dispatch(setProjectTasks(tasks)),
            (error) => {
              console.error('Helm project tasks listener failed', error);
              dispatch(setProjectTasksFailed());
            },
          ),
          startPlanDaysListener(
            uid,
            read,
            getPlanDaysWindow(Date.now()),
            (days, isFromServer) =>
              dispatch(setPlanDays({ days, isFromServer })),
            (error) => {
              console.error('Helm plan days listener failed', error);
              dispatch(setPlanDaysFailed());
            },
          ),
          startDayAimsListener(
            uid,
            read,
            getPlanDaysWindow(Date.now()),
            (days) => dispatch(setDayAims(days)),
            (error) => {
              console.error('Helm day aims listener failed', error);
              dispatch(setDayAimsFailed());
            },
          ),
          startPatternsListener(
            uid,
            read,
            (patterns) => dispatch(setPatterns(patterns)),
            (error) => {
              console.error('Helm patterns listener failed', error);
              dispatch(setPatternsFailed());
            },
          ),
          startGroupingsListener(
            uid,
            read,
            (groupings) => dispatch(setGroupings(groupings)),
            (error) => {
              console.error('Helm groupings listener failed', error);
              dispatch(setGroupingsFailed());
            },
          ),
          startReflectionsListener(
            uid,
            read,
            (reflections) => dispatch(setUnseenReflections(reflections)),
            (error) => {
              console.error('Helm reflections listener failed', error);
              dispatch(setUnseenReflectionsFailed());
            },
          ),
          startFactsListener(
            uid,
            read,
            (facts) => dispatch(setFacts(facts)),
            (error) => {
              console.error('Helm facts listener failed', error);
              dispatch(setFactsFailed());
            },
          ),
          startSeenAsListener(
            uid,
            read,
            (lines) => dispatch(setSeenAs(lines)),
            (error) => {
              console.error('Helm seen-as listener failed', error);
              dispatch(setSeenAsFailed());
            },
          ),
          startStyleListener(
            uid,
            read,
            (style) => dispatch(setStyle(style)),
            (error) => {
              console.error('Helm writing style listener failed', error);
              dispatch(setStyleFailed());
            },
          ),
          startWhoListener(
            uid,
            read,
            (who) => dispatch(setWho(who)),
            (error) => {
              console.error('Helm people listener failed', error);
              dispatch(setWhoFailed());
            },
          ),
          startConnectionsListener(
            uid,
            read,
            (connections) => dispatch(setConnections(connections)),
            (error) => {
              console.error('Helm connections listener failed', error);
              dispatch(setConnectionsFailed());
            },
          ),
          startScheduledActionsListener(
            uid,
            read,
            (actions) => dispatch(setScheduledActions(actions)),
            (error) => {
              console.error('Helm scheduled actions listener failed', error);
              dispatch(setScheduledActionsFailed());
            },
          ),
          startResearchListener(
            uid,
            read,
            (items) => dispatch(setResearch(items)),
            (error) => {
              console.error('Helm research listener failed', error);
              dispatch(setResearchFailed());
            },
          ),
          startLearnLaterListener(
            uid,
            read,
            (items) => dispatch(setLearnLater(items)),
            (error) => {
              console.error('Helm learn later listener failed', error);
              dispatch(setLearnLaterFailed());
            },
          ),
          startHabitsListener(
            uid,
            read,
            (habits) => dispatch(setHabits(habits)),
            (error) => {
              console.error('Helm habits listener failed', error);
              dispatch(setHabitsFailed());
            },
          ),
          startKeyDateIndexListener(
            uid,
            read,
            (index) => dispatch(setKeyDateIndex(index)),
            (error) => {
              console.error('Helm dates listener failed', error);
              dispatch(setKeyDateIndexFailed());
            },
          ),
          startPlacesListener(
            uid,
            read,
            (places) => dispatch(setPlaces(places)),
            (error) => {
              console.error('Helm places listener failed', error);
              dispatch(setPlacesFailed());
            },
          ),
          startProjectsListener(
            uid,
            read,
            (projects) => dispatch(setProjects(projects)),
            (error) => {
              console.error('Helm projects listener failed', error);
              dispatch(setProjectsFailed());
            },
          ),
          startNotesListener(
            uid,
            read,
            (notes) => dispatch(setNotes(notes)),
            (error) => {
              console.error('Helm notes listener failed', error);
              dispatch(setNotesFailed());
            },
          ),
          startTopicsListener(
            uid,
            read,
            (topics) => dispatch(setTopics(topics)),
            (error) => {
              console.error('Helm topics listener failed', error);
              dispatch(setTopicsFailed());
            },
          ),
          startProceduresListener(
            uid,
            read,
            (procedures) => dispatch(setProcedures(procedures)),
            (error) => {
              console.error('Helm procedures listener failed', error);
              dispatch(setProceduresFailed());
            },
          ),
          startOpenRunsListener(
            uid,
            read,
            (runs) => dispatch(setOpenRuns(runs)),
            (error) => {
              console.error('Helm runs listener failed', error);
              dispatch(setOpenRunsFailed());
            },
          ),
          startMediaListener(
            uid,
            read,
            (media) => {
              dispatch(setMedia(media));
              void sweepExpiredMedia(uid, media, Date.now());
            },
            (error) => {
              console.error('Helm photos listener failed', error);
              dispatch(setMediaFailed());
            },
          ),
          startSyncedListener(
            uid,
            read,
            (records) => dispatch(setSynced(records)),
            (error) => {
              console.error('Helm synced things listener failed', error);
              dispatch(setSyncedFailed());
            },
          ),
          startRecentExecutionsListener(
            uid,
            read,
            getRecentWindowStart(Date.now()),
            (executions) => dispatch(setRecentExecutions(executions)),
            (error) => {
              console.error('Helm activity listener failed', error);
              dispatch(setRecentExecutionsFailed());
            },
          ),
        );
      })
      .catch((error: unknown) => {
        // A cleanup that clears the key cancels its fetch; that is not a failure.
        if (!isCurrent) return;
        console.error('Helm could not get its key', error);
        dispatch(
          setKeyFailure({
            message: error instanceof Error ? error.message : String(error),
            code:
              typeof (error as { code?: unknown } | null)?.code === 'string'
                ? (error as { code: string }).code
                : null,
          }),
        );
        dispatch(setKeyStatus(isOfflineError(error) ? 'offline' : 'failed'));
        // A dropped connection can read as a server failure, so both ask again once the device is back online.
        window.addEventListener('online', retryOnline);
      });

    return () => {
      isCurrent = false;
      window.removeEventListener('online', retryOnline);
      setSiteNotice(null);
      stops.forEach((stop) => stop());
      clearHelmKey();
    };
  }, [uid, keyAttempt, dispatch]);
}
