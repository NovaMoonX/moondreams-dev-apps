import {
  Button,
  Label,
  Screen,
  useToast,
} from '@moondreams/native-ui';
import { useCallback, useEffect, useState } from 'react';
import { Alert, PermissionsAndroid, Platform, Text, View } from 'react-native';

import {
  clearTrackingData,
  getRecentPoints,
  getTrackingStatus,
  isTrackingAvailable,
  requestIosLocationPermission,
  setTrackingDemand,
  startTracking,
  stopTracking,
  type TrackedPoint,
  type TrackingStatus,
} from '../../modules/waybi-tracking';
import { useShowError } from '@/debug/DebugDetails';

// The tracking prototype's test screen (#1595, doc v0.4 §15): start and stop, where tracking stands, the counters
// the battery runs compare with Life360, and the latest kept points. It reads the native side every two seconds
// while it's open; nothing reaches JavaScript while the app is closed. The real location ask comes in #1600.

const REFRESH_MS = 2_000;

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

export default function TrackingTest() {
  const { addToast } = useToast();
  const showError = useShowError();
  // One read of the native side: the status, the latest points and when they were read.
  const [snapshot, setSnapshot] = useState<{
    status: TrackingStatus;
    points: TrackedPoint[];
    readAt: number;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(() => {
    if (!isTrackingAvailable) return;
    setSnapshot({
      status: getTrackingStatus(),
      points: getRecentPoints(10),
      readAt: Date.now(),
    });
  }, []);

  useEffect(() => {
    const first = setTimeout(refresh, 0);
    const timer = setInterval(refresh, REFRESH_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [refresh]);

  const status = snapshot?.status ?? null;
  const points = snapshot?.points ?? [];
  const readAt = snapshot?.readAt ?? 0;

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

  const clear = async () => {
    // The system's own dialog, not the shared confirm sheet: on the owner's OnePlus 12 the sheet never opened from
    // this screen (Dec 21), and this test tool must always work.
    const yes = await new Promise<boolean>((resolve) =>
      Alert.alert(
        'Clear the test data?',
        'Deletes the points kept on this phone and resets the counters, to start a run fresh.',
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
      addToast({ title: 'Cleared the test data', type: 'success' });
    } catch (error) {
      showError("Couldn't clear the test data. Try again.", error);
    }
    refresh();
  };

  const counters = Object.entries(status?.counters ?? {}).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  const last = status?.lastPoint;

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
              ? `${ago(last.atMs, readAt)}, ±${Math.round(last.accuracyM)} m, ${last.source}`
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
                name.startsWith('profileMs.')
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
              value={`${p.lat.toFixed(5)}, ${p.lon.toFixed(5)} ±${Math.round(p.accuracyM)} m${p.uploaded ? ' ✓' : ''}`}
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
