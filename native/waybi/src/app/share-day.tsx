import { Button, Screen, useToast } from '@moondreams/native-ui';
import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { useAuth } from '@/auth/AuthProvider';
import { BackButton, Copy, goBack } from '@/circles/parts';
import { LEVEL_CHOICES, useCircle, useMyCircleIds } from '@/data/circles';
import type { SharingLevel } from '@/data/sharing';
import { useShowError } from '@/debug/DebugDetails';
import {
  startSharingMyDay,
  useHistoryOff,
  useShareStart,
} from '@/history/dayChoices';
import { dayKeyIn } from '@/history/dayRows';
import { useHistoryZone, useNow } from '@/history/days';
import { setHistoryOffForCircle } from '@/history/historySharing';

// "Share your day too?" (owner, Dec 25, day history drawings 3b and 5): who would see the person's day, what they'd
// see and for how long, with day sharing off until they say yes. Opened from the map's card, from **Your day**, and
// after location sharing starts. Once they've said yes, the same screen changes who sees it, circle by circle.
//
// No lines between the groups: space sets them apart (owner, Dec 25: "remove the horizontal dividers").
//
// What each circle sees of the day goes by what it sees on the map (plan.md, the owner's yes on Dec 31): Live and On the
// map see stops, trips and routes; Arrive & leave sees only its own places; Hidden sees nothing, so it has no switch.

const SHARES_DAY: readonly SharingLevel[] = ['stream', 'live', 'places'];
const chipFor = (level: SharingLevel) =>
  LEVEL_CHOICES.find((choice) => choice.level === level)?.chip ?? '';

export default function ShareDayScreen() {
  // From onboarding: where to go once they answer (their photo, then their phone number).
  const { next } = useLocalSearchParams<{ next?: string }>();
  const leave = () => (next ? router.replace(next as Href) : goBack());
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const { cids } = useMyCircleIds(uid);
  const start = useShareStart(uid);
  const off = useHistoryOff(uid);
  const zone = useHistoryZone(uid);
  const now = useNow();
  const showError = useShowError();
  const { addToast } = useToast();
  const started = start.value != null;

  // Before the first yes every circle that can get a day starts ticked: the person unticks the ones they don't want.
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [levels, setLevels] = useState<Record<string, SharingLevel | null>>({});
  const [saving, setSaving] = useState(false);
  const isOn = (cid: string) =>
    picked[cid] ?? (started ? !(off.value?.circles ?? []).includes(cid) : true);
  const list = cids ?? [];
  const eligible = list.filter((cid) =>
    SHARES_DAY.includes(levels[cid] ?? 'nothing'),
  );
  const chosen = eligible.filter(isOn);

  const shareMyDay = async () => {
    if (!uid || !zone.value) return;
    setSaving(true);
    try {
      const today = dayKeyIn(now, zone.value);
      await startSharingMyDay(
        uid,
        today,
        list.filter((cid) => !isOn(cid)),
        list.filter(isOn),
      );
      addToast({
        title: 'Your day is shared',
        description: 'From today on. Earlier days stay private.',
      });
      leave();
    } catch (error) {
      showError("Couldn't share your day. Try again.", error);
    } finally {
      setSaving(false);
    }
  };

  // After the first yes a switch writes at once, like every other choice in Sharing.
  const flip = (cid: string, next: boolean) => {
    setPicked((now) => ({ ...now, [cid]: next }));
    if (!started || !uid) return;
    setHistoryOffForCircle(uid, cid, !next).catch((error) => {
      setPicked((now) => ({ ...now, [cid]: !next }));
      showError("Couldn't change who sees your day. Try again.", error);
    });
  };

  return (
    <Screen className='gap-7 pt-14'>
      <View testID='share-day-screen' className='gap-7'>
        <BackButton />
        <Text
          accessibilityRole='header'
          className='font-title text-foreground text-[30px] leading-[35px]'
        >
          {started ? 'Who sees your day' : 'Share your day too?'}
        </Text>

        <View className='gap-3'>
          <Text className='font-sans-extrabold text-foreground text-lg'>
            Who sees it
          </Text>
          {list.length === 0 ? (
            <Text className='text-muted-foreground font-sans text-[15px]'>
              Once you&apos;re in a circle, you can choose who sees your day.
            </Text>
          ) : (
            list.map((cid) => (
              <CircleChoice
                key={cid}
                cid={cid}
                uid={uid ?? ''}
                value={isOn(cid)}
                onLevel={(level) =>
                  setLevels((now) =>
                    now[cid] === level ? now : { ...now, [cid]: level },
                  )
                }
                onChange={(next) => flip(cid, next)}
              />
            ))
          )}
        </View>

        <View className='gap-1'>
          <Text className='font-sans-extrabold text-foreground text-lg'>
            What they see
          </Text>
          <Text className='text-muted-foreground font-sans text-[15px] leading-[21px]'>
            Only what each circle could see of you at the time. Live and On the
            map see where you stopped and the way you went. Arrive &amp; leave
            sees only its places. A break or Hidden shows as just that.
          </Text>
        </View>

        <View className='gap-1'>
          <Text className='font-sans-extrabold text-foreground text-lg'>
            How long
          </Text>
          <Text className='text-muted-foreground font-sans text-[15px] leading-[21px]'>
            {started
              ? `30 days, from ${start.value?.day === dayKeyIn(now, zone.value ?? 'UTC') ? 'today' : 'the day you said yes'} on. Earlier days stay private.`
              : '30 days, from today on. Earlier days stay private.'}
          </Text>
        </View>

        {started ? null : (
          <View className='gap-3 pt-2'>
            <Button
              testID='share-my-day'
              size='full'
              loading={saving}
              disabled={saving || chosen.length === 0 || !zone.value}
              onPress={shareMyDay}
            >
              Share my day
            </Button>
            <Button
              testID='share-day-not-now'
              size='full'
              variant='outline'
              onPress={leave}
            >
              Not now
            </Button>
          </View>
        )}
        <Text className='text-muted-foreground font-sans text-[13px]'>
          <Copy text='You can change this anytime in **Sharing**.' />
        </Text>
      </View>
    </Screen>
  );
}

/** One circle: its name, what it sees, and whether it sees your day. */
function CircleChoice({
  cid,
  uid,
  value,
  onLevel,
  onChange,
}: {
  cid: string;
  uid: string;
  value: boolean;
  onLevel: (level: SharingLevel | null) => void;
  onChange: (next: boolean) => void;
}) {
  const { meta, members } = useCircle(cid);
  const level = members?.find((member) => member.uid === uid)?.level ?? null;
  useEffect(() => onLevel(level), [level, onLevel]);
  const sharesDay = level !== null && SHARES_DAY.includes(level);
  const [primary, off, thumb] = [
    String(useCSSVariable('--color-primary') ?? ''),
    String(useCSSVariable('--color-border') ?? ''),
    String(useCSSVariable('--color-background') ?? ''),
  ];
  const line = useMemo(() => {
    if (level === null) return '';
    if (level === 'places')
      return `${chipFor(level)} · ${value ? 'Sees your day at its places' : "Doesn't see your day"}`;
    if (level === 'nothing') return `${chipFor(level)} · sees nothing of you`;
    return `${chipFor(level)} · ${value ? 'Sees your day' : "Doesn't see your day"}`;
  }, [level, value]);
  if (!meta) return null;
  return (
    <View
      className='flex-row items-center gap-3'
      testID={`share-day-circle-${cid}`}
    >
      <View className='min-w-0 flex-1'>
        <Text className='font-sans-extrabold text-foreground text-base'>
          {meta.name}
        </Text>
        <Text className='text-muted-foreground font-sans text-[13px]'>
          {line}
        </Text>
      </View>
      {sharesDay ? (
        <Switch
          accessibilityLabel={`${meta.name} sees your day`}
          value={value}
          onValueChange={onChange}
          trackColor={{ false: off, true: primary }}
          thumbColor={thumb}
          ios_backgroundColor={off}
        />
      ) : null}
    </View>
  );
}
