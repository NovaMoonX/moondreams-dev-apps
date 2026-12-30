import { Button, cn, FormSheet, Input, useActionModal, useToast } from '@moondreams/native-ui';
import { Minus, Plus } from 'lucide-react-native';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { GroupHeading } from '@/circles/parts';
import { clockAt, shortHour } from '@/data/clock';
import { LATEST_PICK_MS, nextLocalMidnight, type ShareChoice, shareEnd } from '@/data/shareTimes';
import { startShare } from '@/data/shares';
import { MAX_GO_LIVE_NOTE_LENGTH } from '@/data/sharing';
import { useShowError } from '@/debug/DebugDetails';

import type { Person } from './useSharing';

// The canvas board ScreenSharing ("Share with Sam for a while"): pick a person you share a circle with, then 1 hour,
// Rest of today or Until a time I pick, an optional note, and Start. Closing it with anything picked asks first.

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const MINUTES: { minute: number; label: string }[] = [
  { minute: 0, label: 'On the hour' },
  { minute: 15, label: '15 past' },
  { minute: 30, label: 'Half past' },
  { minute: 45, label: '45 past' },
];

type Kind = ShareChoice['kind'];

/** Midnight of the phone's day `dayOffset` days after `nowMs`. */
const dayStart = (nowMs: number, dayOffset: number) => {
  const d = new Date(nowMs);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + dayOffset).getTime();
};

/** The time the picker starts on: two hours out, on the next quarter hour. */
function firstPick(nowMs: number): { day: number; minute: number } {
  const at = new Date(nowMs + 2 * HOUR);
  const minute = Math.ceil((at.getHours() * 60 + at.getMinutes()) / 15) * 15;
  const day = Math.round((dayStart(at.getTime(), 0) - dayStart(nowMs, 0)) / DAY);
  return minute >= 24 * 60 ? { day: day + 1, minute: 0 } : { day, minute };
}

const pickedAt = (nowMs: number, day: number, minute: number) => {
  const start = new Date(dayStart(nowMs, day));
  return new Date(start.getFullYear(), start.getMonth(), start.getDate(), 0, minute).getTime();
};

const dayName = (nowMs: number, day: number) =>
  day === 0
    ? 'Today'
    : day === 1
      ? 'Tomorrow'
      : new Date(dayStart(nowMs, day)).toLocaleDateString([], { weekday: 'short' });

/** The phone's clock in the server's time, read again as the sheet opens and every half minute while it is up. */
function useServerNow(offsetMs: number, running: boolean): number {
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const first = setTimeout(() => setClock(Date.now()), 0);
    const timer = setInterval(() => setClock(Date.now()), 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [running]);
  return clock + offsetMs;
}

export type ShareSheetProps = {
  isOpen: boolean;
  /** Called once the sheet has closed for good: after Start, after Discard, or closed with nothing picked. */
  onDone: () => void;
  ownerUid: string;
  people: Person[];
  /** How far the server's clock is ahead of the phone's (`watchServerTimeOffset`). */
  offsetMs: number;
};

export function ShareSheet({ isOpen, onDone, ownerUid, people, offsetMs }: ShareSheetProps) {
  const { confirm } = useActionModal();
  const { addToast } = useToast();
  const showError = useShowError();
  const nowMs = useServerNow(offsetMs, isOpen);
  const [who, setWho] = useState<string | null>(null);
  const [kind, setKind] = useState<Kind>('restOfToday');
  // Null until the person changes it: the picker then starts two hours from whenever the sheet is open.
  const [picked, setPicked] = useState<{ day: number; minute: number } | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const finishing = useRef(false);
  const ink = String(useCSSVariable('--color-foreground') ?? '');

  const pick = picked ?? firstPick(nowMs);
  const setPick = (change: (p: { day: number; minute: number }) => { day: number; minute: number }) =>
    setPicked(change(pick));
  const person = people.find((p) => p.uid === who) ?? null;
  const trimmed = note.trim();
  const dirty = who !== null || kind !== 'restOfToday' || trimmed.length > 0;
  const choice: ShareChoice = kind === 'until' ? { kind, atMs: pickedAt(nowMs, pick.day, pick.minute) } : { kind };
  const end = shareEnd(choice, nowMs, nextLocalMidnight(nowMs));

  const reset = useCallback(() => {
    setWho(null);
    setKind('restOfToday');
    setPicked(null);
    setNote('');
  }, []);

  // The sheet calls this whenever it has closed: by a drag, Back or a tap outside, and after Start.
  const closed = useCallback(() => {
    if (finishing.current || !dirty) {
      finishing.current = false;
      reset();
      onDone();
      return;
    }
    // Kept closed while the question is up; Keep editing brings it back as it was.
    setAsking(true);
    void confirm({
      title: 'Leave without sharing?',
      message: person ? `Nothing changes for ${person.name}.` : 'Nothing you picked here is kept.',
      confirmText: 'Discard',
      cancelText: 'Keep editing',
      destructive: true,
    }).then((discard) => {
      setAsking(false);
      if (!discard) return;
      reset();
      onDone();
    });
  }, [confirm, dirty, onDone, person, reset]);

  const start = async () => {
    if (!person || busy) return;
    const now = Date.now() + offsetMs;
    const ends = shareEnd(choice, now, nextLocalMidnight(now));
    if (!ends.ok) {
      showError(
        ends.reason === 'tooSoon' ? 'Pick a time at least 5 minutes from now.' : 'Pick a time within the next 7 days.',
        new Error(`shareEnd refused ${JSON.stringify(choice)} at ${now}: ${ends.reason}`),
      );
      return;
    }
    setBusy(true);
    try {
      await startShare(ownerUid, person.uid, ends.untilMs, trimmed || undefined);
      addToast({ title: `Sharing with ${person.name} until ${clockAt(ends.untilMs, now)}`, type: 'success' });
      finishing.current = true;
      onDone();
    } catch (failure) {
      showError(`Couldn't start sharing with ${person.name}. Try again.`, failure);
    } finally {
      setBusy(false);
    }
  };

  const options: { kind: Kind; title: string; until: string | null }[] = [
    { kind: 'hour', title: '1 hour', until: `until ${clockAt(nowMs + HOUR, nowMs)}` },
    { kind: 'restOfToday', title: 'Rest of today', until: 'until midnight' },
    {
      kind: 'until',
      title: 'Until a time I pick',
      until: kind === 'until' ? clockAt(pickedAt(nowMs, pick.day, pick.minute), nowMs) : null,
    },
  ];
  const lastDay = Math.round((dayStart(nowMs + LATEST_PICK_MS, 0) - dayStart(nowMs, 0)) / DAY);
  const days = Array.from({ length: lastDay + 1 }, (_, day) => day);
  const hourOf = (minute: number) => shortHour(clockAt(pickedAt(nowMs, 0, minute - (minute % 60)), nowMs));
  const stepHour = (by: number) =>
    setPick((p) => ({
      ...p,
      minute: Math.min(Math.max(p.minute + by * 60, p.minute % 60), 23 * 60 + (p.minute % 60)),
    }));

  return (
    <FormSheet
      isOpen={isOpen && !asking}
      onClose={closed}
      title={person ? `Share with ${person.name} for a while` : 'Share with someone for a while'}
      // A running one-to-one share lets its viewer read the Live record (the rules, and `whoSeesMe`, list it as Live).
      description={
        person
          ? `${person.name} sees you move live until then. You can stop sooner any time.`
          : 'Pick who sees you move live until the time you choose. You can stop sooner any time.'
      }
      submit={
        <Button testID='share-start' size='full' disabled={!person || !end.ok} loading={busy} onPress={start}>
          {person ? `Start sharing with ${person.name}` : 'Start sharing'}
        </Button>
      }
    >
      <View testID='share-for-a-while-sheet' className='gap-4 pb-2'>
        <View className='gap-2'>
          <GroupHeading>Who</GroupHeading>
          <View accessibilityRole='radiogroup' className='flex-row flex-wrap gap-2'>
            {people.map((p) => {
              const chosen = p.uid === who;
              return (
                <Pressable
                  key={p.uid}
                  testID={`share-person-${p.uid}`}
                  accessibilityRole='radio'
                  accessibilityState={{ checked: chosen }}
                  onPress={() => setWho(p.uid)}
                  className={cn(
                    'min-h-11 justify-center rounded-full px-4',
                    chosen ? 'bg-secondary border-primary border-2' : 'bg-muted',
                  )}
                >
                  <Text className='font-sans-extrabold text-foreground text-[15px]'>{p.name}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View accessibilityRole='radiogroup' className='gap-2'>
          {options.map((option) => {
            const chosen = option.kind === kind;
            return (
              <Pressable
                key={option.kind}
                testID={`share-${option.kind}`}
                accessibilityRole='radio'
                accessibilityState={{ checked: chosen }}
                onPress={() => setKind(option.kind)}
                className={cn(
                  'min-h-[58px] flex-row items-center gap-[14px] rounded-2xl px-4',
                  chosen ? 'bg-secondary border-primary border-2 px-[14px]' : 'bg-muted',
                )}
              >
                <View
                  className={cn(
                    'size-[22px] rounded-full',
                    chosen ? 'border-primary border-[7px]' : 'border-muted-foreground border-2',
                  )}
                />
                <Text className='font-sans-extrabold text-foreground flex-1 text-base'>{option.title}</Text>
                {option.until ? (
                  <Text
                    className={cn(
                      'text-sm',
                      chosen ? 'font-sans-bold text-secondary-foreground' : 'text-muted-foreground font-sans',
                    )}
                  >
                    {option.until}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>

        {kind === 'until' ? (
          <View className='gap-3'>
            <View accessibilityRole='radiogroup' accessibilityLabel='Day' className='flex-row flex-wrap gap-2'>
              {days.map((day) => (
                <Chip key={day} picked={pick.day === day} onPress={() => setPick((p) => ({ ...p, day }))}>
                  {dayName(nowMs, day)}
                </Chip>
              ))}
            </View>
            <View className='flex-row items-center gap-3'>
              <Round label='An hour earlier' onPress={() => stepHour(-1)}>
                <Minus size={20} color={ink} strokeWidth={2.5} />
              </Round>
              <Text
                accessibilityLiveRegion='polite'
                className='font-sans-extrabold text-foreground min-w-16 text-center text-base'
              >
                {hourOf(pick.minute)}
              </Text>
              <Round label='An hour later' onPress={() => stepHour(1)}>
                <Plus size={20} color={ink} strokeWidth={2.5} />
              </Round>
              <View
                accessibilityRole='radiogroup'
                accessibilityLabel='Minutes past the hour'
                className='flex-1 flex-row flex-wrap justify-end gap-1.5'
              >
                {MINUTES.map(({ minute: m, label }) => (
                  <Chip
                    key={m}
                    label={label}
                    picked={pick.minute % 60 === m}
                    onPress={() => setPick((p) => ({ ...p, minute: p.minute - (p.minute % 60) + m }))}
                  >
                    {`:${String(m).padStart(2, '0')}`}
                  </Chip>
                ))}
              </View>
            </View>
            {!end.ok ? (
              <Text className='font-sans-bold text-destructive text-sm'>
                {end.reason === 'tooSoon'
                  ? 'Pick a time at least 5 minutes from now.'
                  : 'Pick a time within the next 7 days.'}
              </Text>
            ) : null}
          </View>
        ) : null}

        <Input
          testID='share-note'
          label={person ? `Note for ${person.name}` : 'Note'}
          description={`Optional, up to ${MAX_GO_LIVE_NOTE_LENGTH} characters.`}
          placeholder='On my way home'
          value={note}
          onChangeText={setNote}
          maxLength={MAX_GO_LIVE_NOTE_LENGTH}
        />
      </View>
    </FormSheet>
  );
}

function Chip({
  picked,
  onPress,
  label,
  children,
}: {
  picked: boolean;
  onPress: () => void;
  /** What a screen reader says in place of the chip's text, when that text is a short form (":15"). */
  label?: string;
  children: string;
}) {
  return (
    <Pressable
      accessibilityRole='radio'
      accessibilityLabel={label}
      accessibilityState={{ checked: picked }}
      onPress={onPress}
      className={cn(
        'min-h-11 justify-center rounded-full px-3.5',
        picked ? 'bg-secondary border-primary border-2' : 'bg-muted',
      )}
    >
      <Text className='font-sans-extrabold text-foreground text-sm'>{children}</Text>
    </Pressable>
  );
}

function Round({ label, onPress, children }: { label: string; onPress: () => void; children: ReactNode }) {
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={label}
      onPress={onPress}
      className='bg-muted size-11 items-center justify-center rounded-full'
    >
      {children}
    </Pressable>
  );
}
