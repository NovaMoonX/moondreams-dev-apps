import { Button, Sheet, useToast } from '@moondreams/native-ui';
import {
  Ban,
  BellOff,
  ChevronRight,
  Eye,
  EyeOff,
  Flag,
  type LucideIcon,
  MapPinOff,
  MessageCircle,
  TicketX,
  UserMinus,
  Users,
  UserX,
} from 'lucide-react-native';
import { router, useFocusEffect } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { UNNAMED } from '@/components/PersonRow';
import { blockPerson, NOT_CONFIRMED_LINE, NotConfirmedError, removeFromCircle, unblockPerson } from '@/data/blocks';
import { OFFLINE_LINE, OfflineError } from '@/data/circles';
import { watchCirclePlaces } from '@/data/places';
import { useShowError } from '@/debug/DebugDetails';
import { CallableError } from '@/lib/firebase/callable';
import { startPersonDraft } from '@/reports/personDraft';

import {
  choicesFor,
  type SheetChoice,
  type SheetCircle,
  type SheetIcon,
  type SheetPerson,
  type Step,
  stepWords,
} from './blockModel';

// The one sheet for blocking, reporting, unblocking and taking someone out of a circle (drawings approved by Nova, Dec 28), opened
// from their page on the map, a circle's list and **People you blocked**. It says what each does before the tap.

const ICONS: Record<SheetIcon, LucideIcon> = {
  ban: Ban,
  eye: Eye,
  eyeOff: EyeOff,
  flag: Flag,
  userX: UserX,
  userMinus: UserMinus,
  users: Users,
  bellOff: BellOff,
  pinOff: MapPinOff,
  ticketX: TicketX,
  message: MessageCircle,
};

type Shown = { person: SheetPerson; circle: SheetCircle | null; step: Step };
type Open = (person: SheetPerson, circle: SheetCircle | null, step?: Step) => void;

/** The server couldn't be reached, whichever way the act went. */
const offline = (error: unknown) =>
  error instanceof OfflineError ||
  (error instanceof CallableError && ['functions/unavailable', 'functions/deadline-exceeded'].includes(error.code));

/** `open` shows the sheet for someone; `sheet` goes at the end of the screen. `onDone` runs once an act has worked. */
export function usePersonSheet(uid: string, onDone?: (step: Exclude<Step, 'choices'>) => void): { open: Open; sheet: ReactNode } {
  const [shown, setShown] = useState<Shown | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  // The act on its way, by the question it answered; another one opened meanwhile is left alone.
  const [busy, setBusy] = useState<Shown | null>(null);
  const latest = useRef<Shown | null>(null);
  const { addToast } = useToast();
  const showError = useShowError();
  const ink = String(useCSSVariable('--color-popover-foreground') ?? '');
  const muted = String(useCSSVariable('--color-muted-foreground') ?? '');

  const open = useCallback<Open>((person, circle, step = 'choices') => {
    const next = { person, circle, step };
    latest.current = next;
    setShown(next);
    setIsOpen(true);
  }, []);
  const close = useCallback(() => setIsOpen(false), []);
  // A sheet goes when its screen is left without telling anyone, so it is closed here too, or the next tap on the same
  // row would change nothing.
  useFocusEffect(useCallback(() => close, [close]));

  // Removing someone takes the places they added too, so the question names them. Until they're read, or if they
  // can't be, it leaves that line out.
  const [places, setPlaces] = useState<{ key: string; names: string[] } | null>(null);
  const removable = isOpen && shown?.circle?.canRemove ? { cid: shown.circle.cid, them: shown.person.uid } : null;
  const cid = removable?.cid ?? null;
  const them = removable?.them ?? null;
  useEffect(() => {
    if (cid === null || them === null) return undefined;
    return watchCirclePlaces(
      cid,
      (all) =>
        setPlaces({ key: `${cid}/${them}`, names: all.filter((place) => place.createdBy === them).map((place) => place.name) }),
      (error) => console.warn("Waybi couldn't read the places they added", error),
    );
  }, [cid, them]);

  const act = async (step: Exclude<Step, 'choices'>, asked: Shown) => {
    const { person, circle } = asked;
    const words = stepWords(step, person, circle);
    setBusy(asked);
    try {
      if (step === 'block') await blockPerson(uid, person.uid, person.name);
      else if (step === 'unblock') await unblockPerson(uid, person.uid);
      else if (circle) await removeFromCircle(circle.cid, person.uid);
      addToast({ title: words.done, type: 'success' });
      onDone?.(step);
    } catch (error) {
      showError(
        error instanceof NotConfirmedError ? NOT_CONFIRMED_LINE : offline(error) ? OFFLINE_LINE : words.failed,
        error,
      );
    } finally {
      setBusy((now) => (now === asked ? null : now));
      if (latest.current === asked) close();
    }
  };

  const pick = (choice: SheetChoice['step'], { person, circle }: Shown) => {
    if (choice !== 'report') return open(person, circle, choice);
    close();
    startPersonDraft(person, circle);
    router.push('/report/person');
  };

  const step = shown?.step ?? 'choices';
  const placeNames = shown?.circle && places?.key === `${shown.circle.cid}/${shown.person.uid}` ? places.names : [];
  const words = shown && step !== 'choices' ? stepWords(step, shown.person, shown.circle, placeNames) : null;

  const sheet = (
    <Sheet
      isOpen={isOpen}
      onClose={close}
      scroll
      title={words ? words.title : (shown?.person.name ?? UNNAMED)}
      footer={
        words && shown && step !== 'choices' ? (
          <View className='gap-2'>
            <Button
              testID={`person-sheet-${step}`}
              accessibilityLabel={words.spoken}
              size='full'
              variant={step === 'unblock' ? 'primary' : 'destructive'}
              loading={busy !== null && busy === shown}
              onPress={() => void act(step, shown)}
            >
              {words.button}
            </Button>
            <Button variant='tertiary' className='w-full' disabled={busy !== null && busy === shown} onPress={close}>
              Not now
            </Button>
          </View>
        ) : (
          <Button variant='tertiary' className='w-full' onPress={close}>
            Close
          </Button>
        )
      }
    >
      {words ? (
        <View testID='person-sheet-lines' className='gap-3 pb-2'>
          {words.lines.map(({ icon, text }) => {
            const Icon = ICONS[icon];
            return (
              <View key={text} className='flex-row items-start gap-3.5'>
                <Icon size={20} color={ink} strokeWidth={2} style={{ marginTop: 1 }} />
                <Text className='text-popover-foreground min-w-0 flex-1 font-sans text-[15px] leading-[21px]'>{text}</Text>
              </View>
            );
          })}
        </View>
      ) : shown ? (
        <View testID='person-sheet-choices' className='gap-2 pb-2'>
          {choicesFor(shown.person, shown.circle).map((choice) => {
            const Icon = ICONS[choice.icon];
            return (
              <Pressable
                key={choice.step}
                testID={`person-choice-${choice.step}`}
                accessibilityRole='button'
                accessibilityLabel={`${choice.spoken}. ${choice.line}`}
                onPress={() => pick(choice.step, shown)}
                className='bg-muted min-h-[62px] flex-row items-center gap-3.5 rounded-[18px] px-4 py-3 active:opacity-80'
              >
                <Icon size={22} color={ink} strokeWidth={2} />
                <View className='min-w-0 flex-1'>
                  <Text className='font-sans-extrabold text-foreground text-base'>{choice.title}</Text>
                  <Text className='text-muted-foreground font-sans text-sm'>{choice.line}</Text>
                </View>
                <ChevronRight size={16} color={muted} strokeWidth={2.5} />
              </Pressable>
            );
          })}
        </View>
      ) : (
        <View />
      )}
    </Sheet>
  );
  return { open, sheet };
}
