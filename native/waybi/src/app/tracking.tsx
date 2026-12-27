import { Button, Input, Label, Screen, useToast } from '@moondreams/native-ui';
import * as Application from 'expo-application';
import { File, Paths } from 'expo-file-system';
import { router } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useCallback, useEffect, useState } from 'react';
import { Alert, PermissionsAndroid, Platform, Text, View } from 'react-native';

import {
  type BatteryReading,
  clearTrackingData,
  getBatteryLog,
  getPointsBetween,
  getRecentPoints,
  getTrackingStatus,
  isTrackingAvailable,
  markBattery,
  requestIosLocationPermission,
  setTrackingDemand,
  startTracking,
  stopTracking,
  type TrackedPoint,
  type TrackingStatus,
} from '../../modules/waybi-tracking';
import { APP_VERSION } from '@/constants/version';
import { DebugOnly } from '@/debug/DebugBlock';
import { useShowError } from '@/debug/DebugDetails';
import { formatAccuracy } from '@/lib/units';
import { useUnits } from '@/lib/useUnits';
import {
  type BatteryDrain,
  batteryDrain,
  buildRunExport,
  formatDuration,
  pathDistanceM,
  runRates,
  type Trip,
  type TripMark,
  MAX_NOTE_LENGTH,
  tripDiff,
  withTripNote,
} from '@/tracking/runLog';
import { forgetLookTracking } from '@/look/lookTracking';
import { buildReceivedExport } from '@/tracking/receivedLog';
import { clearReceived, loadReceived } from '@/tracking/receivedStore';
import { loadTrips, saveTrips } from '@/tracking/trips';

// The tracking prototype's test screen (#1595, doc v0.4 §15): start and stop, where tracking stands, the counters
// the battery runs compare with Life360, and the latest kept points. It reads the native side every two seconds
// while it's open; nothing reaches JavaScript while the app is closed. The real location ask comes in #1600.

const REFRESH_MS = 2_000;
// The battery log changes every 15 minutes at most, so it's read less often than the status.
const LOG_REFRESH_MS = 30_000;
const LOG_ROWS_FOR_RATES = 3_000;
const POINTS_TO_SHARE = 500;

/** Asks for what background tracking needs, in the order Android requires: location, then "all the time". */
async function askForPermissions(): Promise<
  'granted' | 'foreground-only' | 'denied'
> {
  // iOS asks When In Use, then Always, in its own dialogs; motion is asked the first time tracking reads it.
  if (Platform.OS === 'ios') return requestIosLocationPermission();
  if (Platform.OS !== 'android') return 'denied';
  const P = PermissionsAndroid.PERMISSIONS;
  const location = await PermissionsAndroid.requestMultiple([
    P.ACCESS_FINE_LOCATION,
    P.ACCESS_COARSE_LOCATION,
  ]);
  const anyLocation =
    location[P.ACCESS_FINE_LOCATION] === 'granted' ||
    location[P.ACCESS_COARSE_LOCATION] === 'granted';
  if (!anyLocation) return 'denied';
  const version = Number(Platform.Version);
  // Optional: the ongoing notification (Android 13+) and the activity sensor (Android 10+).
  if (version >= 33) await PermissionsAndroid.request(P.POST_NOTIFICATIONS);
  if (version >= 29) await PermissionsAndroid.request(P.ACTIVITY_RECOGNITION);
  if (version < 29) return 'granted';
  // Android opens its settings page for "Allow all the time"; it can't be granted in a dialog.
  const background = await PermissionsAndroid.request(
    P.ACCESS_BACKGROUND_LOCATION,
  );
  return background === 'granted' ? 'granted' : 'foreground-only';
}

function ago(ms: number | null | undefined, now: number) {
  if (!ms) return 'never';
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 60) return `${s} s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return `${(s / 3600).toFixed(1)} h ago`;
}

const clock = (ms: number) =>
  new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

const mAh = (uah: number) => `${Math.round(uah / 1000).toLocaleString()} mAh`;

function describeBattery(b: BatteryReading | null | undefined) {
  if (!b) return 'not read on this phone';
  const counter = b.chargeUah != null ? `, ${mAh(b.chargeUah)}` : '';
  return `${Math.round(b.levelPct)}%${counter}, ${b.charging ? `charging${b.plugged ? ` (${b.plugged})` : ''}` : 'on battery'}`;
}

const perHour = (value: number | null, digits = 1) =>
  value == null ? 'needs 10 min' : `${value.toFixed(digits)}/h`;

function describeDrain(drain: BatteryDrain | null) {
  if (!drain) return 'clear the test data to start';
  if (drain.chargingNow) return 'charging now';
  if (drain.pctPerHour == null) return 'needs 10 min on battery';
  const counter =
    drain.uahPerHour == null ? '' : `, ${mAh(drain.uahPerHour)}/h`;
  const span =
    drain.fromMs != null && drain.toMs != null
      ? ` over ${formatDuration(drain.toMs - drain.fromMs)}`
      : '';
  return `${drain.pctPerHour.toFixed(2)}%/h${counter}${span}${drain.chargedInBetween ? ' since unplugged' : ''}`;
}

/** A trip's start or end: the counters and the battery right now, the battery also written to the log. */
async function markNow(reason: 'trip-start' | 'trip-end'): Promise<TripMark> {
  const battery = await markBattery(reason);
  const status = getTrackingStatus();
  return {
    atMs: Date.now(),
    counters: status.counters,
    countersSinceMs: status.countersSinceMs ?? null,
    battery: battery ?? status.battery ?? null,
  };
}

function tripSummary(trip: Trip, now: number) {
  if (!trip.end) return `Running for ${formatDuration(now - trip.start.atMs)}`;
  const d = tripDiff(trip.start, trip.end, trip.distanceM ?? null);
  const distance =
    d.distanceM == null
      ? 'distance not known'
      : `${(d.distanceM / 1000).toFixed(2)} km`;
  const counted = d.clearedDuring
    ? 'counters cleared during the trip'
    : `${d.pointsKept} points kept, ${d.requested} fixes asked, ${(d.highAccuracyMin ?? 0).toFixed(1)} min high accuracy`;
  const battery = d.chargedDuring
    ? 'charged during the trip'
    : [
        d.batteryPct == null ? null : `${d.batteryPct.toFixed(0)}%`,
        d.batteryUah == null ? null : mAh(d.batteryUah),
      ]
        .filter(Boolean)
        .join(', ') || 'battery not read';
  return `${formatDuration(d.durationMs)} · ${distance} · ${counted} · battery used ${battery}`;
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View className='flex-row justify-between gap-4 py-1'>
      <Text className='text-muted-foreground font-sans text-sm'>{label}</Text>
      <Text className='font-sans-semibold text-foreground text-sm' selectable>
        {value}
      </Text>
    </View>
  );
}

function TrackingTest() {
  const units = useUnits();
  const { addToast } = useToast();
  const showError = useShowError();
  // One read of the native side: the status, the latest points and when they were read.
  const [snapshot, setSnapshot] = useState<{
    status: TrackingStatus;
    points: TrackedPoint[];
    readAt: number;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [batteryLog, setBatteryLog] = useState<BatteryReading[]>([]);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [tripBusy, setTripBusy] = useState(false);
  const [note, setNote] = useState('');
  const [sharing, setSharing] = useState(false);

  const refresh = useCallback(() => {
    if (!isTrackingAvailable) return;
    setSnapshot({
      status: getTrackingStatus(),
      points: getRecentPoints(10),
      readAt: Date.now(),
    });
  }, []);

  const refreshLog = useCallback(() => {
    if (!isTrackingAvailable) return;
    const since =
      getTrackingStatus().countersSinceMs ?? Date.now() - 7 * 24 * 3_600_000;
    setBatteryLog(getBatteryLog(since, LOG_ROWS_FOR_RATES));
  }, []);

  useEffect(() => {
    const first = setTimeout(() => {
      refresh();
      refreshLog();
    }, 0);
    const timer = setInterval(refresh, REFRESH_MS);
    const logTimer = setInterval(refreshLog, LOG_REFRESH_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      clearInterval(logTimer);
    };
  }, [refresh, refreshLog]);

  useEffect(() => {
    let live = true;
    loadTrips()
      .then((saved) => {
        if (live) setTrips(saved);
      })
      .catch((error) =>
        showError("Couldn't read the trips kept on this phone.", error),
      );
    return () => {
      live = false;
    };
  }, [showError]);

  const status = snapshot?.status ?? null;
  const points = snapshot?.points ?? [];
  const readAt = snapshot?.readAt ?? 0;
  const activeTrip = trips[0]?.end === null ? trips[0] : null;

  if (!isTrackingAvailable) {
    return (
      <Screen className='gap-3 pt-6'>
        <Text className='font-title text-foreground text-3xl'>
          Tracking test
        </Text>
        <Text className='text-muted-foreground font-sans text-base'>
          Tracking is not built into this version of the app.
        </Text>
      </Screen>
    );
  }

  const tracking = status != null && status.mode !== 'STOPPED';

  const start = async () => {
    setBusy(true);
    try {
      const allowed = await askForPermissions();
      if (allowed === 'denied') {
        addToast({
          title: 'Waybi needs your location to track.',
          type: 'error',
        });
        return;
      }
      if (allowed === 'foreground-only') {
        addToast({
          title:
            'Pick "Allow all the time" so tracking keeps going when the app is closed.',
          type: 'info',
        });
      }
      await startTracking();
      // Started by hand: it stays on after any Look that was running ends.
      await forgetLookTracking();
      addToast({ title: 'Tracking started', type: 'success' });
    } catch (error) {
      showError("Couldn't start tracking. Try again.", error);
    } finally {
      setBusy(false);
      refresh();
    }
  };

  const stop = async () => {
    await stopTracking();
    refresh();
  };

  const look = async (minutes: number) => {
    await setTrackingDemand(Date.now() + minutes * 60_000);
    addToast({
      title: `Looking for ${minutes} min, as a viewer would`,
      type: 'info',
    });
    refresh();
  };

  const startTrip = async () => {
    setTripBusy(true);
    try {
      const start = await markNow('trip-start');
      // Read from storage, not the screen's copy: the screen may not have finished reading it yet.
      const saved = await loadTrips();
      const id = String(start.atMs);
      const next = withTripNote([{ id, start, end: null }, ...saved], id, note, start.atMs);
      await saveTrips(next);
      setTrips(next);
      setNote('');
      addToast({
        title: 'Trip started. Add a note any time, and tap End trip when you arrive.',
        type: 'success',
      });
    } catch (error) {
      showError("Couldn't start the trip. Try again.", error);
    } finally {
      setTripBusy(false);
      refreshLog();
    }
  };

  const endTrip = async () => {
    if (!activeTrip) return;
    setTripBusy(true);
    try {
      const end = await markNow('trip-end');
      const distanceM = pathDistanceM(
        getPointsBetween(activeTrip.start.atMs, end.atMs),
        activeTrip.start.atMs,
        end.atMs,
      );
      const saved = await loadTrips();
      // A note typed but not added yet goes in at the end, so it isn't lost.
      const next = withTripNote(saved, activeTrip.id, note, end.atMs).map((t) =>
        t.id === activeTrip.id ? { ...t, end, distanceM } : t,
      );
      await saveTrips(next);
      setTrips(next);
      setNote('');
      addToast({
        title: 'Trip ended. Tap Share the run log to send it.',
        type: 'success',
      });
    } catch (error) {
      showError("Couldn't end the trip. Try again.", error);
    } finally {
      setTripBusy(false);
      refreshLog();
    }
  };

  const addNote = async () => {
    if (!activeTrip) return;
    setTripBusy(true);
    try {
      const saved = await loadTrips();
      const next = withTripNote(saved, activeTrip.id, note, Date.now());
      await saveTrips(next);
      setTrips(next);
      setNote('');
      addToast({ title: 'Note added to the trip.', type: 'success' });
    } catch (error) {
      showError("Couldn't add the note. Try again.", error);
    } finally {
      setTripBusy(false);
    }
  };

  const shareLog = async () => {
    setSharing(true);
    try {
      if (!(await Sharing.isAvailableAsync()))
        throw new Error(
          'Sharing.isAvailableAsync() said no share sheet is available',
        );
      const now = Date.now();
      const current = getTrackingStatus();
      const since = current.countersSinceMs ?? now - 7 * 24 * 3_600_000;
      const file = buildRunExport({
        exportedAtMs: now,
        app: {
          version: APP_VERSION,
          build: Application.nativeBuildVersion,
          platform: `${Platform.OS} ${String(Platform.Version)}`,
        },
        status: {
          mode: current.mode,
          profile: current.profile,
          freshness: current.freshness,
          keptPoints: current.keptPoints,
          waitingPoints: current.waitingPoints,
          counters: current.counters,
          countersSinceMs: current.countersSinceMs ?? null,
          battery: current.battery ?? null,
          serviceRunning: current.serviceRunning,
          powerSave: current.powerSave,
          locationAccess: current.locationAccess,
        },
        batteryLog: getBatteryLog(since, LOG_ROWS_FOR_RATES),
        trips,
        points: getRecentPoints(POINTS_TO_SHARE),
      });
      const withReceived = { ...file, received: buildReceivedExport(await loadReceived()) };
      const stamp = new Date(now)
        .toISOString()
        .slice(0, 16)
        .replace(/[:T]/g, '-');
      const out = new File(Paths.cache, `waybi-run-${stamp}.json`);
      out.create({ overwrite: true });
      await out.write(JSON.stringify(withReceived, null, 1));
      await Sharing.shareAsync(out.uri, {
        mimeType: 'application/json',
        dialogTitle: 'Share the run log',
      });
    } catch (error) {
      showError("Couldn't share the run log. Try again.", error);
    } finally {
      setSharing(false);
    }
  };

  const clear = async () => {
    // The system's own dialog, not the shared confirm sheet: on the owner's OnePlus 12 the sheet never opened from
    // this screen (Dec 21), and this test tool must always work.
    const yes = await new Promise<boolean>((resolve) =>
      Alert.alert(
        'Clear the test data?',
        'Deletes the points kept on this phone and resets the counters, to start a run fresh. The battery log and trips stay.',
        [
          { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
          { text: 'Clear', style: 'destructive', onPress: () => resolve(true) },
        ],
        { cancelable: true, onDismiss: () => resolve(false) },
      ),
    );
    if (!yes) return;
    try {
      await clearTrackingData();
      await clearReceived();
      addToast({ title: 'Cleared the test data', type: 'success' });
    } catch (error) {
      showError("Couldn't clear the test data. Try again.", error);
    }
    refresh();
    refreshLog();
  };

  const counters = Object.entries(status?.counters ?? {}).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  const last = status?.lastPoint;
  const since = status?.countersSinceMs ?? null;
  const rates =
    since == null || !status ? null : runRates(status.counters, since, readAt);
  // The live reading is the newest point of the drain, so it's current between the log's rows.
  const drain =
    since == null
      ? null
      : batteryDrain(
          status?.battery ? [status.battery, ...batteryLog] : batteryLog,
          since,
        );
  const drainText = describeDrain(drain);

  return (
    <Screen
      className='gap-6 pt-6'
      footer={
        tracking ? (
          <Button size='full' variant='outline' onPress={stop}>
            Stop tracking
          </Button>
        ) : (
          <Button size='full' loading={busy} onPress={start}>
            Start tracking
          </Button>
        )
      }
    >
      <Text className='font-title text-foreground text-3xl'>Tracking test</Text>

      <View>
        <Label description="Worked out on the phone, so a run never depends on the phone's own battery page refreshing.">
          Since the last clear
        </Label>
        <Row
          label='Counting for'
          value={
            Platform.OS === 'ios'
              ? 'not kept on iPhone yet'
              : since == null
                ? 'not known: clear the test data to start'
                : `${formatDuration(readAt - since)} (from ${clock(since)})`
          }
        />
        <Row label='Battery now' value={describeBattery(status?.battery)} />
        <Row label='Battery used' value={drainText} />
        <Row label='Points kept' value={perHour(rates?.keptPerHour ?? null)} />
        <Row
          label='Fixes asked for'
          value={perHour(rates?.requestedPerHour ?? null)}
        />
        <Row
          label='Free fixes from other apps'
          value={perHour(rates?.passivePerHour ?? null)}
        />
      </View>

      <View className='gap-2'>
        <Label
          description={
            activeTrip
              ? `Started ${clock(activeTrip.start.atMs)}. Tap End trip as soon as you arrive.`
              : 'Tap Start trip before you set off, and End trip when you arrive.'
          }
        >
          Trip
        </Label>
        <Input
          testID='trip-note'
          label={activeTrip ? 'Note' : 'Note (optional)'}
          placeholder={activeTrip ? 'Stopping for gas' : 'Starting a 14-hour drive'}
          value={note}
          onChangeText={setNote}
          maxLength={MAX_NOTE_LENGTH}
          description={
            activeTrip
              ? 'Each note keeps the time you add it, and goes in the run log with the trip.'
              : 'Goes in the run log with the trip, with the time you start.'
          }
        />
        {activeTrip ? (
          <>
            <Button
              size='full'
              variant='outline'
              loading={tripBusy}
              disabled={note.trim() === ''}
              onPress={addNote}
            >
              Add note
            </Button>
            <Button
              size='full'
              variant='secondary'
              loading={tripBusy}
              onPress={endTrip}
            >
              End trip
            </Button>
          </>
        ) : (
          <Button
            size='full'
            variant='secondary'
            loading={tripBusy}
            disabled={!tracking}
            onPress={startTrip}
          >
            {tracking ? 'Start trip' : 'Start tracking to time a trip'}
          </Button>
        )}
        {trips.slice(0, 3).map((trip) => (
          <View key={trip.id} className='gap-0.5 py-1'>
            <Text className='font-sans-semibold text-foreground text-sm'>
              {new Date(trip.start.atMs).toLocaleDateString([], {
                month: 'short',
                day: 'numeric',
              })}
              , {clock(trip.start.atMs)}
              {trip.end ? ` to ${clock(trip.end.atMs)}` : ''}
            </Text>
            <Text
              className='text-muted-foreground font-sans text-sm'
              selectable
            >
              {tripSummary(trip, readAt)}
            </Text>
            {(trip.notes ?? []).slice(-3).map((n) => (
              <Text
                key={n.atMs}
                className='text-muted-foreground font-sans text-sm'
                selectable
              >
                {`${clock(n.atMs)} · ${n.text}`}
              </Text>
            ))}
            {(trip.notes?.length ?? 0) > 3 ? (
              <Text className='text-muted-foreground font-sans text-sm'>
                {`${(trip.notes?.length ?? 0) - 3} earlier notes are in the run log`}
              </Text>
            ) : null}
          </View>
        ))}
      </View>

      <View className='gap-2'>
        <Label description='Sends one file with the counters, the battery log, every trip with its notes and the latest 500 points: their times and accuracies, with spots rounded to about 100 meters. That still shows roughly where you spend the night, so send it only to people you trust.'>
          Run log
        </Label>
        <Button
          size='full'
          variant='secondary'
          loading={sharing}
          onPress={shareLog}
        >
          Share the run log
        </Button>
      </View>

      <View>
        <Label>Where tracking stands</Label>
        <Row label='State' value={status?.mode ?? 'reading'} />
        <Row
          label='Effort'
          value={
            status
              ? `${status.profile}${status.intervalMs ? `, every ${status.intervalMs / 1000} s` : ''}`
              : ''
          }
        />
        <Row label='Freshness' value={status?.freshness ?? ''} />
        <Row
          label='Last fix'
          value={
            last
              ? `${ago(last.atMs, readAt)}, ${formatAccuracy(last.accuracyM, units)?.toLowerCase() ?? 'accuracy unknown'}, ${last.source}`
              : 'none yet'
          }
        />
        <Row
          label='Someone looking'
          value={
            status?.demandUntilMs && status.demandUntilMs > readAt
              ? `until ${new Date(status.demandUntilMs).toLocaleTimeString()}`
              : 'no'
          }
        />
        <Row
          label='Kept on the phone'
          value={`${status?.keptPoints ?? 0} (${status?.waitingPoints ?? 0} waiting to upload)`}
        />
      </View>

      <View className='gap-2'>
        <Label description='Tries for fresher spots, as when someone opens your page.'>
          Viewer demand
        </Label>
        <View className='flex-row gap-2'>
          <Button
            className='flex-1'
            variant='secondary'
            disabled={!tracking}
            onPress={() => look(1)}
          >
            Look 1 min
          </Button>
          <Button
            className='flex-1'
            variant='secondary'
            disabled={!tracking}
            onPress={() => look(5)}
          >
            Look 5 min
          </Button>
        </View>
      </View>

      <View>
        <Label description='Written about every 15 minutes while tracking, and whenever tracking changes pace. The last few:'>
          Battery log
        </Label>
        {batteryLog.length === 0 ? (
          <Text className='text-muted-foreground font-sans text-sm'>
            {Platform.OS === 'ios'
              ? 'Not kept on iPhone yet.'
              : 'Nothing logged since the last clear yet.'}
          </Text>
        ) : (
          batteryLog
            .slice(0, 6)
            .map((b) => (
              <Row
                key={`${b.atMs}-${b.reason ?? ''}`}
                label={`${clock(b.atMs)} · ${b.reason ?? ''}${b.mode ? ` · ${b.mode.toLowerCase()}` : ''}`}
                value={describeBattery(b)}
              />
            ))
        )}
      </View>

      <View>
        <Label description='Counted on the phone since the last clear, for the battery runs.'>
          Counters
        </Label>
        {counters.length === 0 ? (
          <Text className='text-muted-foreground font-sans text-sm'>
            Nothing counted yet.
          </Text>
        ) : (
          counters.map(([name, value]) => (
            <Row
              key={name}
              label={name}
              value={
                /Ms(\.|$)/.test(name)
                  ? `${(value / 60_000).toFixed(1)} min`
                  : String(value)
              }
            />
          ))
        )}
      </View>

      <View>
        <Label>Latest kept points</Label>
        {points.length === 0 ? (
          <Text className='text-muted-foreground font-sans text-sm'>
            None yet.
          </Text>
        ) : (
          points.map((p) => (
            <Row
              key={p.atMs}
              label={`${new Date(p.atMs).toLocaleTimeString()} · ${p.reason ?? ''}`}
              value={`${p.lat.toFixed(5)}, ${p.lon.toFixed(5)} ${formatAccuracy(p.accuracyM, units)?.toLowerCase() ?? 'accuracy unknown'}${p.uploaded ? ' ✓' : ''}`}
            />
          ))
        )}
      </View>

      <Button size='full' variant='tertiary' onPress={clear}>
        Clear the test data
      </Button>
    </Screen>
  );
}

/** The tracking test is for debug users only (owner, Dec 22): anyone else who reaches it by a link sees a way back. */
export default function TrackingRoute() {
  return (
    <DebugOnly fallback={<NotForYou />}>
      <TrackingTest />
    </DebugOnly>
  );
}

function NotForYou() {
  return (
    <Screen className='gap-4 pt-6'>
      <Text className='font-title text-foreground text-3xl'>Nothing to see here</Text>
      <Text className='font-sans text-muted-foreground text-base'>This page is only for testing Waybi.</Text>
      <Button size='full' onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}>
        Back
      </Button>
    </Screen>
  );
}
