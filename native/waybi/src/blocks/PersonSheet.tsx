import { Button, Sheet, useToast } from '@moondreams/native-ui';
import {
  Ban,
  BellOff,
  ChevronRight,
  Eye,
  EyeOff,
  type LucideIcon,
  MapPinOff,
  MessageCircle,
  TicketX,
  UserMinus,
  Users,
  UserX,
} from 'lucide-react-native';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { UNNAMED } from '@/components/PersonRow';
import { blockPerson, removeFromCircle, unblockPerson } from '@/data/blocks';
import { OFFLINE_LINE, OfflineError } from '@/data/circles';
import { watchCirclePlaces } from '@/data/places';
import { useShowError } from '@/debug/DebugDetails';
import { CallableError } from '@/lib/firebase/callable';

import {
  choicesFor,
  type SheetCircle,
  type SheetIcon,
  type SheetPerson,
  type Step,
  stepWords,
} from './blockModel';

// The one sheet for blocking, unblocking and taking someone out of a circle (drawings approved by Nova, Dec 28), opened
// from their page on the map, a circle's list and **People you blocked**. It says what each does before the tap.

const ICONS: Record<SheetIcon, LucideIcon> = {
  ban: Ban,
  eye: Eye,
  eyeOff: EyeOff,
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
/** Someone else took them out, or they left, while the sheet was open: what was asked for is already so. */
const alreadyGone = (error: unknown) => error instanceof CallableError && error.details?.reason === 'not-in-circle';

/** `open` shows the sheet for someone; `sheet` goes at the end of the screen. `onDone` runs once an act has worked. */
export function usePersonSheet(uid: string, onDone?: (step: Exclude<Step, 'choices'>) => void): { open: Open; sheet: ReactNode } {
  const [shown, setShown] = useState<Shown | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const { addToast } = useToast();
  const showError = useShowError();
  const ink = String(useCSSVariable('--color-popover-foreground') ?? '');
  const muted = String(useCSSVariable('--color-muted-foreground') ?? '');

  const open = useCallback<Open>((person, circle, step = 'choices') => {
    setShown({ person, circle, step });
    setIsOpen(true);
  }, []);
  const close = useCallback(() => setIsOpen(false), []);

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

  const act = async (step: Exclude<Step, 'choices'>, { person, circle }: Shown) => {
    const words = stepWords(step, person, circle);
    setBusy(true);
    try {
      if (step === 'block') await blockPerson(uid, person.uid, person.name);
      else if (step === 'unblock') await unblockPerson(uid, person.uid);
      else if (circle) {
        await removeFromCircle(circle.cid, person.uid).catch((error: unknown) => {
          if (!alreadyGone(error)) throw error;
        });
      }
      addToast({ title: words.done, type: 'success' });
      onDone?.(step);
    } catch (error) {
      showError(offline(error) ? OFFLINE_LINE : words.failed, error);
    } finally {
      setBusy(false);
      close();
    }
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
              size='full'
              variant={step === 'unblock' ? 'primary' : 'destructive'}
              loading={busy}
              onPress={() => void act(step, shown)}
            >
              {words.button}
            </Button>
            <Button variant='tertiary' className='w-full' disabled={busy} onPress={close}>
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
                accessibilityLabel={`${choice.title}. ${choice.line}`}
                onPress={() => setShown({ ...shown, step: choice.step })}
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
