import { Button, Modal } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Ear,
  Hand,
  Lock,
  Mic,
  MicOff,
} from 'lucide-react';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react';

import LatestWordsLine from '@/components/LatestWordsLine';
import AssistantOrb, {
  type AssistantOrbState,
} from '@/components/AssistantOrb';
import MicrophoneAccess from '@/components/MicrophoneAccess';
import ModalFooterActions from '@/components/ModalFooterActions';
import { NaturalVoiceOption } from '@/components/NaturalVoiceOption';
import { PillGroup } from '@/components/PillGroup';
import LandingNotice from '@/components/LandingNotice';
import { ViewOptionSwitch } from '@/components/ViewOptions';
import { useSheetHistory } from '@/hooks/useBackHistory';
import { useIsGateOpen } from '@/hooks/useFeatureGates';
import { useMicrophonePermission } from '@/hooks/useMicrophonePermission';
import { useNow } from '@/hooks/useNow';
import { recordTurn } from '@/lib/speech/turnLog';
import { formatClock } from '@/utils/durationUtils';
import {
  COOK_LOCK_MS,
  COOK_WAKE_IDLE_MS,
  COOK_WAKE_PHRASE,
  COOK_WAKE_TIMER_GRACE_MS,
  COOK_WINDOW_MS,
  PEPPER_LOOKS,
} from '@apps/pinch/constants';
import PepperFace from '@apps/pinch/components/cooking/PepperFace';
import PepperLookView, {
  PepperLookMark,
} from '@apps/pinch/components/cooking/PepperLookView';
import {
  CookTurnLogRow,
  CookTurnLogView,
} from '@apps/pinch/components/cooking/CookTurnLog';
import type { CookVoice } from '@apps/pinch/hooks/useCookVoice';
import type { VoiceMode, VoiceStop } from '@apps/pinch/utils/cookVoiceMode';

const WINDOW_SECONDS = COOK_WINDOW_MS / 1000;
const WAIT_MINUTES = COOK_WAKE_IDLE_MS / 60_000;
const LOCK_MINUTES = COOK_LOCK_MS / 60_000;
const TIMER_GRACE_MINUTES = COOK_WAKE_TIMER_GRACE_MS / 60_000;

/** Why voice control stopped by itself: one line for the footer, and the whole cause with what to do for the explainer that a tap on the mic opens (none where a tap simply starts it again). */
const STOP_TEXT: Record<VoiceStop, { line: string; detail: string | null }> = {
  denied: {
    line: 'The microphone is blocked. Tap the mic to fix it.',
    detail: 'Your browser blocked the microphone.',
  },
  service: {
    line: 'Your browser’s speech service is off.',
    detail:
      'Your browser’s speech service is off. In Safari, turn on Siri or Dictation in the device’s settings.',
  },
  'no-microphone': {
    line: 'No microphone found.',
    detail: 'No microphone was found. Connect one, then tap Turn on.',
  },
  unavailable: {
    line: 'Voice control stopped: no answer.',
    detail:
      'Your browser’s speech service stopped answering. Some browsers have none; others need a connection.',
  },
  language: {
    line: 'Voice control can’t listen in English here.',
    detail: 'Your browser can’t listen in English here.',
  },
  'wake-idle': {
    line: `Mic turned off after ${WAIT_MINUTES} quiet minutes.`,
    detail: null,
  },
  'lock-ended': {
    line: `Mic turned off after ${LOCK_MINUTES} minutes.`,
    detail: null,
  },
};

type ListenChoice = VoiceMode | 'LOCK';

interface ListenRow {
  choice: ListenChoice;
  icon: ReactNode;
  title: string;
  hint: string;
}

const LISTEN_ROWS: ListenRow[] = [
  {
    choice: 'TAP',
    icon: <Hand aria-hidden='true' />,
    title: 'Tap to talk',
    hint: 'Tap the mic, then speak.',
  },
  {
    choice: 'WAKE',
    icon: <Ear aria-hidden='true' />,
    title: `Say “${COOK_WAKE_PHRASE}”`,
    hint: 'Waits while this screen is open.',
  },
  {
    choice: 'LOCK',
    icon: <Lock aria-hidden='true' />,
    title: `Keep listening ${LOCK_MINUTES} min`,
    hint: 'No phrase. The mic stays on.',
  },
];

/** What a way of listening means for the mic, in one sentence under the choice: the two that keep it open say who hears the room. */
const LISTEN_NOTES: Record<ListenChoice, string> = {
  TAP: `It closes by itself after ${WINDOW_SECONDS} quiet seconds.`,
  WAKE: `It starts waiting when cooking opens, once your browser has allowed the microphone. While it waits, the mic is on and your browser’s speech service hears the room. It keeps waiting while you cook and turns off after ${WAIT_MINUTES} quiet minutes.`,
  LOCK: `The mic is on and your browser’s speech service hears the room until the ${LOCK_MINUTES} minutes are up.`,
};

const DEVICE_LISTENING_TEXT = {
  label: 'Keep listening on this device',
  off: 'When Pepper waits for you to ask something (after “Hey Pepper” on its own, a tap, or a question of its own), what you say goes to Deepgram, our speech service, which hears kitchen noise better. The rest stays with your browser.',
  on: 'Only your browser listens: Chrome sends the audio to Google, Safari to Apple, Edge to Microsoft. Pepper may mishear more over kitchen noise.',
};

const LISTEN_PILLS: { value: VoiceMode; label: string }[] = [
  { value: 'TAP', label: 'Tap to talk' },
  { value: 'WAKE', label: `Say “${COOK_WAKE_PHRASE}”` },
];

/** The time left on the lock, counting down on its own so only this text redraws each second. */
function LockCountdown({ endsAt }: { endsAt: number }) {
  const now = useNow(1000);
  return (
    <span aria-hidden='true' className='tabular-nums'>
      {formatClock(endsAt - now)}
    </span>
  );
}

/** A ring round the mic that empties over the lock's fifteen minutes, drawn by CSS from the time that has already passed. */
function LockRing({ endsAt }: { endsAt: number }) {
  const [elapsedMs] = useState(() => COOK_LOCK_MS - (endsAt - Date.now()));
  const style = {
    animationDuration: `${COOK_LOCK_MS}ms`,
    animationDelay: `${-elapsedMs}ms`,
  } satisfies CSSProperties;

  return (
    <svg
      aria-hidden='true'
      viewBox='0 0 40 40'
      className='pointer-events-none absolute -inset-1 size-10 -rotate-90'
    >
      <circle
        cx='20'
        cy='20'
        r='18'
        pathLength='100'
        fill='none'
        strokeWidth='2.5'
        strokeLinecap='round'
        className='pinch-voice-ring stroke-[var(--pinch-drizzle)]'
        style={style}
      />
    </svg>
  );
}

interface CookVoiceButtonProps {
  voice: CookVoice;
}

/** The microphone at the end of the cooking screen's title row: one tap opens a command window, or ends whatever is open (a window, the wait for the wake phrase, the fifteen minutes). */
export function CookVoiceButton({ voice }: CookVoiceButtonProps) {
  const { phase } = voice;
  const isWaiting = phase === 'WAITING';
  const isHearing = voice.status === 'listening' && phase === 'WINDOW';

  return (
    <Button
      type='button'
      variant='secondary'
      size='icon'
      rounded='full'
      aria-label='Voice control'
      aria-pressed={voice.isOn}
      className={join(
        "relative size-8 shrink-0 after:absolute after:-inset-[5px] after:content-['']",
        voice.isOn &&
          'border border-[var(--pinch-drizzle)]! bg-[var(--pinch-drizzle-soft)]! text-[var(--pinch-drizzle)]!',
      )}
      onClick={voice.toggle}
    >
      {isHearing && (
        <span
          aria-hidden='true'
          className='pointer-events-none absolute -inset-1 animate-pulse rounded-full border-2 border-[var(--pinch-drizzle)] motion-reduce:animate-none'
        />
      )}
      {phase === 'LOCKED' && voice.lockEndsAt !== null && (
        <LockRing key={voice.lockEndsAt} endsAt={voice.lockEndsAt} />
      )}
      {isWaiting && (
        <span
          aria-hidden='true'
          className='ring-background pointer-events-none absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-[var(--pinch-drizzle)] ring-2'
        />
      )}
      <Mic
        className={join(
          'h-4 w-4',
          phase !== 'OFF' && !isWaiting && 'fill-current',
        )}
        aria-hidden='true'
      />
    </Button>
  );
}

interface DisclosureLineProps {
  label: string;
  isOpen: boolean;
  onToggle: () => void;
}

/** A quiet line that opens more in place, under what matters first. */
function DisclosureLine({ label, isOpen, onToggle }: DisclosureLineProps) {
  return (
    <Button
      type='button'
      variant='tertiary'
      className='text-muted-foreground! h-10 w-full justify-between gap-2 px-0! text-left text-sm font-normal'
      aria-expanded={isOpen}
      onClick={onToggle}
    >
      <span className='min-w-0 flex-1 truncate'>{label}</span>
      <ChevronDown
        className={join(
          'h-4 w-4 shrink-0 transition-transform',
          isOpen && 'rotate-180',
        )}
        aria-hidden='true'
      />
    </Button>
  );
}

/** Puts focus on `target` once a modal has opened, after the modal's own focus lands on its first control (the disclosure line, which isn't the place to start). */
const useFocusOnOpen = (
  isOpen: boolean,
  target: RefObject<HTMLButtonElement | null>,
) =>
  useEffect(() => {
    if (!isOpen) return;
    const timeoutId = window.setTimeout(() => target.current?.focus(), 80);
    return () => window.clearTimeout(timeoutId);
  }, [isOpen, target]);

interface ListenRowsProps {
  voice: CookVoice;
  onChoose: (choice: ListenChoice) => void;
  selected: ListenChoice;
  /** Pepper's face is the thing to tap, so no row points at a mic. */
  isPepperOn: boolean;
}

/** The three ways the mic can listen, as rows with one chosen: a tap on a row changes it at once. The icon chip goes on the narrowest phones and on a phone held sideways, where the rows sit three across, so a row keeps a line for its title. */
function ListenRows({
  voice,
  onChoose,
  selected,
  isPepperOn,
}: ListenRowsProps) {
  return (
    <div
      role='group'
      aria-label='How it listens'
      className='grid gap-2 [@media(max-height:500px)]:grid-cols-3'
    >
      {LISTEN_ROWS.map((row) => {
        const isSelected = selected === row.choice;
        const hint =
          row.choice === 'LOCK' && isSelected && voice.lockEndsAt !== null ? (
            <>
              <LockCountdown endsAt={voice.lockEndsAt} /> left
            </>
          ) : row.choice === 'TAP' && isPepperOn ? (
            'Tap Pepper, then speak.'
          ) : (
            row.hint
          );
        return (
          <Button
            key={row.choice}
            type='button'
            variant='tertiary'
            size='stripped'
            rounded='lg'
            aria-pressed={isSelected}
            className={join(
              'text-foreground! min-h-14 w-full justify-start gap-3 border px-3 py-2 text-left font-normal whitespace-normal',
              isSelected
                ? 'border-[var(--pinch-drizzle)]! bg-[var(--pinch-drizzle-soft)]!'
                : 'border-border hover:bg-muted',
            )}
            onClick={() => onChoose(row.choice)}
          >
            <span
              aria-hidden='true'
              className='bg-accent text-accent-foreground grid size-8 shrink-0 place-items-center rounded-full max-[360px]:hidden [&_svg]:size-4 [@media(max-height:500px)]:hidden'
            >
              {row.icon}
            </span>
            <span className='min-w-0 flex-1'>
              <span className='block text-sm font-medium'>{row.title}</span>
              <span className='text-muted-foreground block text-xs'>
                {hint}
              </span>
            </span>
            <span
              aria-hidden='true'
              className={join(
                'grid size-5 shrink-0 place-items-center rounded-full border',
                isSelected
                  ? 'border-transparent bg-[var(--pinch-drizzle-fill)] text-[var(--pinch-drizzle-fill-foreground)]'
                  : 'border-muted-foreground/60',
              )}
            >
              {isSelected && <Check className='size-3' />}
            </span>
          </Button>
        );
      })}
    </div>
  );
}

/** The first commands as rows, what to say then what it does; two to a row on a phone held sideways, so they fit without scrolling. */
function CommandRows({ rows }: { rows: [string, string][] }) {
  return (
    <div className='grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-4 gap-y-1.5 [@media(max-height:500px)]:grid-cols-[auto_minmax(0,1fr)_auto_minmax(0,1fr)]'>
      {rows.map(([phrase, result]) => (
        <div key={phrase} className='contents'>
          <span className='font-medium whitespace-nowrap'>“{phrase}”</span>
          <span className='text-muted-foreground'>{result}</span>
        </div>
      ))}
    </div>
  );
}

/** The nearest ancestor that scrolls, which is the sheet's own scroller. */
const getScroller = (from: HTMLElement | null) => {
  for (let node = from?.parentElement; node; node = node.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(node).overflowY)) return node;
  }
  return null;
};

const PINNED_FOOTER =
  'bg-popover sticky bottom-0 -mx-6 -mb-6 rounded-b-lg px-6 pt-2 pb-4';

interface CookVoiceSheetProps {
  voice: CookVoice;
  /** An ingredient this step uses, for the "how much" example. */
  ingredientExample: string;
  /** Another dish on the plate, for the "switch to" example; null for one recipe. */
  dishExample: string | null;
}

/** The sheet the status chip opens: how the mic listens (tap to talk, wait for the wake phrase, or stay open for fifteen minutes) with Read steps aloud, and what to say folded under them. */
function CookVoiceSheet({
  voice,
  ingredientExample,
  dishExample,
}: CookVoiceSheetProps) {
  const [isSayShown, setIsSayShown] = useState(false);
  const [isMoreShown, setIsMoreShown] = useState(false);
  const [isLookShown, setIsLookShown] = useState(false);
  const [isLogShown, setIsLogShown] = useState(false);
  const doneRef = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const keptScroll = useRef(0);
  const isSwapped = isLookShown || isLogShown;
  useLayoutEffect(() => {
    const scroller = getScroller(bodyRef.current);
    if (scroller) scroller.scrollTop = isSwapped ? 0 : keptScroll.current;
  }, [isSwapped]);
  const swapIn = (show: () => void) => {
    keptScroll.current = getScroller(bodyRef.current)?.scrollTop ?? 0;
    show();
  };
  const close = () => {
    setIsSayShown(false);
    setIsMoreShown(false);
    setIsLookShown(false);
    setIsLogShown(false);
    voice.closeSheet();
  };
  const { dialogId, onDialogClose } = useSheetHistory(voice.isSheetOpen, close);
  useFocusOnOpen(voice.isSheetOpen, doneRef);
  const permission = useMicrophonePermission();
  const isPepperOn = useIsGateOpen('pinch', 'pepper');
  const isBlocked = voice.error === 'denied' && permission !== 'granted';
  const getLastStop = () => {
    if (voice.error === null) return null;
    if (voice.error !== 'denied') return STOP_TEXT[voice.error].detail;
    return permission === 'granted' ? STOP_TEXT.service.detail : null;
  };
  const lastStop = getLastStop();
  const selected: ListenChoice = voice.phase === 'LOCKED' ? 'LOCK' : voice.mode;
  const wakeRows: [string, string][] =
    voice.mode === 'WAKE'
      ? [[COOK_WAKE_PHRASE.toLowerCase(), 'Then say a command']]
      : [];
  const firstRows: [string, string][] = [
    ...wakeRows,
    ['next', 'Next step'],
    ['back', 'Step before'],
    ['repeat', 'Reads the step aloud again'],
    ['read the tips', 'Reads this step’s tips'],
    ['start the timer', 'Starts its timer'],
    [`how much ${ingredientExample}`, 'Says the amount'],
  ];
  const moreGroups: { label: string; rows: [string, string][] }[] = [
    {
      label: 'Views',
      rows: [
        ['ingredients', 'Shows the ingredient list'],
        ['timers', 'Shows all your timers'],
        ['steps', 'Back to the steps'],
        ['scroll down', 'Moves the list down, or say “scroll up”'],
        ['scroll to the top', 'Or “scroll to the bottom”'],
      ],
    },
    {
      label: 'Tips and notes',
      rows: [
        [
          'ingredients for this step',
          'Opens what this step uses, and reads it',
        ],
        ['I added the flour', 'Ticks it off in this step’s amounts'],
        ['unmark the flour', 'Or say “added everything”'],
        ['note from last time', 'Opens it on the first step, and reads it'],
        ['show me the tips', 'Opens this step’s tips on screen'],
        ['show my notes', 'Opens your notes for this step'],
        ['show the changes', 'Opens the changes you planned'],
        ['close the note', 'Closes what is open'],
        ['read the tips', 'Opens them and reads them aloud'],
        ['read the notes', 'The same for your notes'],
        ['read the changes', 'The same for planned changes'],
        ['add a tip', 'Then say it, and it is saved to this step'],
        ['add a note', 'Same, as a note about this cook'],
        ['add a change', 'Same, as a change to make to the recipe'],
        ['undo that', 'Takes back what you just added'],
      ],
    },
    {
      label: 'Timers',
      rows: [
        ['set a timer for ten minutes', 'Starts one, even if no step has it'],
        ['set a pasta timer for ten minutes', 'Gives it a name'],
        ['start the ten minute timer', 'Starts a timer of that length'],
        ['pause', 'Pauses the timer on screen, or asks which'],
        ['pause the pasta timer', 'Pauses that one'],
        ['resume', 'Starts it again'],
        ['add two minutes', 'Adds time to the timer on screen'],
        ['add two minutes to the pasta timer', 'Adds time to that one'],
        ['dismiss', 'Silences a timer that rang'],
        ['stop the timer', 'Pauses it, then resets it'],
        ['stop all timers', 'Does the same to every timer'],
        ['rename the pasta timer to noodles', 'Gives it a new name'],
        ['how much time is left', 'Says the time left'],
        ['what timers are running', 'Says each one'],
      ],
    },
    {
      label: 'Before you start',
      rows: [
        ['got the butter', 'Ticks it off, or say “got everything”'],
        ['untick everything', 'Clears every tick, or “untick the butter”'],
        ['what’s left', 'Reads what you still need to get out'],
        ['what do I measure with', 'Reads the measuring tools'],
        ['all together', 'Lists the ingredients together, or say “by part”'],
        ['start cooking', 'Opens the first step'],
      ],
    },
    {
      label: 'Amounts',
      rows: [
        [
          `how much ${ingredientExample} in grams`,
          'Says the amount in that unit',
        ],
        ['what’s 200 ml in ounces', 'Changes a measure, no ingredient needed'],
      ],
    },
    {
      label: 'Servings',
      rows: [
        ['make six servings', 'Scales the amounts, or say “make it for six”'],
        ['one more serving', 'Adds one, or say “one less serving”'],
        ['double the recipe', 'Doubles the amounts, or say “halve the recipe”'],
        ['how many servings', 'Says how many you are making'],
      ],
    },
    {
      label: 'Dishes',
      rows: [
        ['also make the rice', 'Adds another dish, by any words of its name'],
        ['add the lime rice to the cook', 'Adds it without asking first'],
        ...(dishExample === null
          ? []
          : ([
              [`switch to ${dishExample}`, 'Shows that dish'],
              ['next dish', 'Shows the next dish'],
              ['what’s cooking', 'Says each dish and its step'],
            ] as [string, string][])),
      ],
    },
    {
      label: 'Voice control',
      rows: [
        ['stop listening', 'Stops listening for now'],
        ['turn off voice', 'Turns it off'],
      ],
    },
  ];

  return (
    <Modal
      id={dialogId}
      isOpen={voice.isSheetOpen}
      onClose={onDialogClose}
      title='Voice control'
      className='border-border border'
    >
      {isSwapped && (
        <div className='text-left text-sm'>
          {isLogShown ? (
            <CookTurnLogView
              voice={voice}
              onBack={() => setIsLogShown(false)}
            />
          ) : (
            <PepperLookView
              look={voice.look}
              onChoose={voice.setLook}
              onBack={() => setIsLookShown(false)}
            />
          )}
        </div>
      )}
      <div
        ref={bodyRef}
        className={join('space-y-3 text-left text-sm', isSwapped && 'hidden')}
      >
        {isBlocked && <MicrophoneAccess />}
        {lastStop !== null && (
          <p className='bg-muted/50 border-border rounded-xl border px-3 py-2'>
            Last time: {lastStop}
          </p>
        )}
        <ListenRows
          voice={voice}
          selected={selected}
          onChoose={voice.choose}
          isPepperOn={isPepperOn}
        />
        <p className='text-muted-foreground text-xs'>
          {LISTEN_NOTES[selected]}
        </p>
        {voice.listeningNote !== null && (
          <p className='text-muted-foreground text-xs'>{voice.listeningNote}</p>
        )}
        <div className='border-border grid border-t [@media(max-height:500px)]:grid-cols-2 [@media(max-height:500px)]:gap-x-6'>
          {isPepperOn && (
            <ViewOptionSwitch
              label={DEVICE_LISTENING_TEXT.label}
              description={
                voice.isDeviceListening
                  ? DEVICE_LISTENING_TEXT.on
                  : DEVICE_LISTENING_TEXT.off
              }
              checked={voice.isDeviceListening}
              onCheckedChange={voice.setIsDeviceListening}
            />
          )}
          <ViewOptionSwitch
            label='Read steps aloud'
            description={
              isPepperOn
                ? 'Reads each step as it appears, while Pepper is on.'
                : 'Reads each step as it appears, while the mic is on.'
            }
            checked={voice.isReadingAloud}
            onCheckedChange={voice.setIsReadingAloud}
          />
          <ViewOptionSwitch
            label='Read tips, notes and changes after each step'
            description='Once a step has been read, pauses a moment, then reads what you wrote for it.'
            checked={voice.isReadingNotes}
            isDisabled={!voice.isReadingAloud}
            onCheckedChange={voice.setIsReadingNotes}
          />
          {isPepperOn && (
            <Button
              type='button'
              variant='tertiary'
              className='h-auto! min-h-0! w-full justify-between gap-3 px-0! py-3! text-left font-normal'
              onClick={() => swapIn(() => setIsLookShown(true))}
            >
              <span className='min-w-0 flex-1'>
                <span className='block text-sm font-medium'>Pepper’s look</span>
                <span className='text-muted-foreground block text-xs'>
                  {
                    PEPPER_LOOKS.find((choice) => choice.value === voice.look)
                      ?.label
                  }
                </span>
              </span>
              <PepperLookMark look={voice.look} className='size-7' />
              <ChevronRight className='h-4 w-4 shrink-0' aria-hidden='true' />
            </Button>
          )}
          <NaturalVoiceOption
            voice={voice.natural}
            intro={
              isPepperOn
                ? 'Pepper’s own voice does the talking. This one steps in when it can’t load.'
                : undefined
            }
          />
          <DisclosureLine
            label='What to say'
            isOpen={isSayShown}
            onToggle={() => {
              setIsSayShown((current) => !current);
              setIsMoreShown(false);
            }}
          />
        </div>
        {isSayShown && (
          <>
            <CommandRows rows={firstRows} />
            <DisclosureLine
              label='More commands'
              isOpen={isMoreShown}
              onToggle={() => setIsMoreShown((current) => !current)}
            />
            {isMoreShown && (
              <div className='space-y-3'>
                {moreGroups.map((group) => (
                  <section key={group.label} className='space-y-1'>
                    <h3 className='text-muted-foreground text-xs'>
                      {group.label}
                    </h3>
                    <ul className='space-y-1'>
                      {group.rows.map(([phrase, result]) => (
                        <li key={phrase}>
                          <span className='font-medium'>“{phrase}”</span>{' '}
                          <span className='text-muted-foreground'>
                            · {result}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            )}
          </>
        )}
        <CookTurnLogRow onOpen={() => swapIn(() => setIsLogShown(true))} />
        <div
          className={join(
            PINNED_FOOTER,
            'flex items-center justify-between gap-2',
            isSayShown && 'border-border border-t',
          )}
        >
          {voice.isOn ? (
            <Button
              type='button'
              variant='tertiary'
              rounded='full'
              className="text-muted-foreground! relative gap-1.5 px-3! after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']"
              onClick={() => {
                recordTurn('action', 'tap: Stop listening');
                voice.stop();
                close();
              }}
            >
              <MicOff className='h-4 w-4' aria-hidden='true' />
              Stop listening
            </Button>
          ) : (
            <span />
          )}
          <Button ref={doneRef} type='button' rounded='full' onClick={close}>
            Done
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/** Listening for a command right now, so a tap opens the voice options; in any other state a tap listens. */
const isTakingCommands = (voice: CookVoice) =>
  voice.status === 'listening' &&
  (voice.phase === 'WINDOW' || voice.phase === 'LOCKED');

const getChipLabel = (voice: CookVoice): ReactNode => {
  if (voice.status === 'starting') return 'Starting…';
  if (voice.status === 'speaking') return 'Reading';
  if (voice.phase === 'WAITING') {
    return (
      <>
        Waiting<span className='sr-only'> for “{COOK_WAKE_PHRASE}”</span>
      </>
    );
  }
  if (voice.phase === 'LOCKED' && voice.lockEndsAt !== null) {
    return (
      <>
        <LockCountdown endsAt={voice.lockEndsAt} />
        <span className='sr-only'>Kept open</span>
      </>
    );
  }
  return 'Listening';
};

/** The state the mic is in, as a chip that listens on a tap (and opens the voice sheet once it is listening): a steady dot while it waits for the phrase, a pulsing one with a bar that empties while a command window is open, a lock and the time left while it is kept open. */
function StatusChip({ voice }: { voice: CookVoice }) {
  const { phase } = voice;
  const isWindowRunning = phase === 'WINDOW' && voice.status === 'listening';
  const isReady = voice.status === 'listening' || voice.status === 'speaking';
  const barStyle = {
    '--pinch-window-ms': `${COOK_WINDOW_MS}ms`,
  } as CSSProperties;

  return (
    <Button
      type='button'
      variant='secondary'
      size='sm'
      rounded='full'
      className={join(
        "text-foreground! relative h-6! min-h-0! shrink-0 gap-1.5 px-2.5 py-0! text-xs font-normal after:absolute after:inset-x-0 after:-inset-y-[9px] after:content-['']",
        isReady && phase !== 'WAITING'
          ? 'border border-[var(--pinch-drizzle)]! bg-[var(--pinch-drizzle-soft)]!'
          : 'border-border border',
      )}
      onClick={isTakingCommands(voice) ? voice.openSheet : voice.listenNow}
    >
      {isWindowRunning && (
        <span
          aria-hidden='true'
          className='pointer-events-none absolute inset-0 overflow-hidden rounded-full'
        >
          <span
            key={voice.windowKey}
            className='pinch-voice-bar absolute inset-0 bg-[var(--pinch-drizzle)]/20'
            style={barStyle}
          />
        </span>
      )}
      <span className='relative flex items-center gap-1.5'>
        {phase === 'LOCKED' ? (
          <Lock className='h-3 w-3' aria-hidden='true' />
        ) : (
          <span
            aria-hidden='true'
            className={join(
              'size-1.5 shrink-0 rounded-full bg-[var(--pinch-drizzle)]',
              isWindowRunning && 'animate-pulse motion-reduce:animate-none',
              !isReady && 'opacity-40',
            )}
          />
        )}
        {getChipLabel(voice)}
        <span className='sr-only'>, voice options</span>
        <ChevronDown
          className='text-muted-foreground h-3 w-3 max-[340px]:hidden'
          aria-hidden='true'
        />
      </span>
    </Button>
  );
}

interface CookVoiceLineProps extends CookVoiceSheetProps {
  /** Pepper is on: its pill in the header shows where it is, so the line carries no chip. */
  isPepperOn?: boolean;
  /** The footer has a Next that moves to another step, which cuts what is being said. */
  isNextShown?: boolean;
  /** Pepper's answer is on screen, so the line offers hearing it again or closing it. */
  isAnswerShown?: boolean;
  className?: string;
}

const ORB_WORDS: Record<Exclude<AssistantOrbState, 'off'>, string> = {
  waiting: `Say “${COOK_WAKE_PHRASE}”`,
  listening: 'Listening',
  thinking: 'Thinking',
  speaking: 'Speaking',
};

const WIDEST_ORB_WORD = [
  ...Object.values(ORB_WORDS),
  'Starting…',
  'Pepper',
].reduce((widest, word) => (word.length > widest.length ? word : widest));

/** Pepper's pill at the end of the title row, in the mic's place: resting while the voice is off (a tap turns it on, with the first-time explainer), and where Pepper is once it is on (a tap listens, cutting what it says; once it is listening, a tap opens the voice sheet). A phone sees the disc alone. */
export function PepperHeaderOrb({
  voice,
  state,
}: {
  voice: CookVoice;
  state: AssistantOrbState;
}) {
  const getWord = () => {
    if (state === 'off') return 'Pepper';
    return voice.status === 'starting' ? 'Starting…' : ORB_WORDS[state];
  };
  const getActionHint = () => {
    if (voice.isElsewhere) return 'Tap to listen here.';
    return isTakingCommands(voice) ? 'Tap for voice options.' : 'Tap to talk.';
  };
  return (
    <AssistantOrb
      state={state}
      placement='header'
      word={getWord()}
      reserveWord={WIDEST_ORB_WORD}
      name='Pepper'
      actionHint={getActionHint()}
      avatar={
        voice.look === 'ORB' ? undefined : <PepperFace look={voice.look} />
      }
      size='sm'
      className='shrink-0'
      onClick={
        !voice.isOn
          ? voice.toggle
          : isTakingCommands(voice)
            ? voice.openSheet
            : voice.listenNow
      }
    />
  );
}

/** One line over the cooking footer's buttons: while the mic is on, its state as a chip (which opens the voice sheet) and what to say, or what it last heard or answered; after it stops by itself, why, for a few seconds. */
export function CookVoiceLine({
  isPepperOn = false,
  isNextShown = false,
  isAnswerShown = false,
  className,
  ...props
}: CookVoiceLineProps) {
  const { voice, ingredientExample } = props;
  const permission = useMicrophonePermission();
  const sheet = <CookVoiceSheet {...props} />;
  const shownStop =
    voice.shownError === 'denied' && permission === 'granted'
      ? 'service'
      : voice.shownError;

  if (!voice.isOn) {
    return (
      <>
        {shownStop !== null && (
          <div
            className={join(
              'flex min-h-6 items-center [@media(max-height:500px)]:self-center',
              className,
            )}
          >
            <p
              role='status'
              className='text-muted-foreground min-w-0 flex-1 truncate text-sm [@media(max-height:500px)]:line-clamp-2 [@media(max-height:500px)]:whitespace-normal'
            >
              {STOP_TEXT[shownStop].line}
            </p>
          </div>
        )}
        {sheet}
      </>
    );
  }

  const { message, status, liveWords } = voice;
  const isHint = message === null && status === 'listening';
  const isHeardMessage =
    message !== null && (message.tone === 'HEARD' || message.tone === 'MISSED');
  const getText = () => {
    if (message !== null) return message.text;
    if (voice.isElsewhere) return 'Listening in your other tab';
    if (status === 'starting') return 'Allow the microphone if asked.';
    if (status === 'speaking') {
      const lead = isPepperOn ? 'Pepper is talking' : 'Reading aloud';
      return isNextShown ? `${lead}… tap Next to skip` : `${lead}…`;
    }
    if (voice.phase === 'WAITING') {
      return (
        <>
          <span className='sm:hidden'>Say “{COOK_WAKE_PHRASE}”</span>
          <span className='max-sm:hidden'>
            Say “{COOK_WAKE_PHRASE}”, then “next” or “how much{' '}
            {ingredientExample}”
          </span>
        </>
      );
    }
    if (isAnswerShown) return 'Say “repeat that” or “close that”';
    if (voice.isListeningNoteNew && voice.listeningNote !== null) {
      return voice.listeningNote;
    }
    return (
      <>
        <span className='text-xs sm:hidden'>
          Say “next” or “how much {ingredientExample}”
        </span>
        <span className='max-sm:hidden'>
          Say “next”, “repeat” or “how much {ingredientExample}”
        </span>
      </>
    );
  };

  return (
    <>
      <div
        role='status'
        className={join(
          'flex min-h-6 items-center gap-2 lg:min-h-8 [@media(max-height:500px)]:self-center',
          className,
        )}
      >
        {!isPepperOn && <StatusChip voice={voice} />}
        {isPepperOn &&
          voice.phase === 'LOCKED' &&
          voice.lockEndsAt !== null && (
            <span className='text-muted-foreground flex shrink-0 items-center gap-1 text-xs'>
              <Lock className='h-3 w-3' aria-hidden='true' />
              <LockCountdown endsAt={voice.lockEndsAt} />
              <span className='sr-only'>Kept open</span>
            </span>
          )}
        {liveWords !== null && (
          <LatestWordsLine
            text={liveWords}
            className='text-foreground text-base font-medium lg:text-xl'
          />
        )}
        {liveWords === null && isHeardMessage && (
          <LatestWordsLine
            text={message.text}
            className='text-muted-foreground text-sm sm:text-base lg:text-lg'
          />
        )}
        {liveWords === null && !isHeardMessage && (
          <p
            className={join(
              'min-w-0 flex-1 truncate text-sm sm:text-base lg:text-lg [@media(max-height:500px)]:line-clamp-2 [@media(max-height:500px)]:whitespace-normal',
              isHint && '[@media(max-height:500px)]:sr-only',
              message === null
                ? 'text-muted-foreground'
                : 'text-foreground font-medium',
            )}
          >
            {getText()}
          </p>
        )}
      </div>
      {sheet}
    </>
  );
}

interface CookVoiceExplainerProps {
  voice: CookVoice;
  ingredientExample: string;
}

const CLOUD_NOTICE_TEXT = {
  title: 'Pepper hears you more clearly now',
  intro:
    'When Pepper waits for you to ask something (after “Hey Pepper” on its own, a tap, or a question of its own), what you say now goes to Deepgram, our speech service, which copes better with music and kitchen noise.',
  introOnDevice: 'Pepper keeps listening with your browser, as before.',
  privacy:
    'Deepgram is asked not to use the sound to train its models, and Pinch keeps no audio.',
  keepOff: 'Keep every word with your browser, as before.',
  gotIt: 'Got it',
  failed: 'That didn’t save. Check your connection and try again.',
};

/** Tells someone who turned voice on before Pepper listened in the cloud that it now does, once, with the switch that keeps it on the device. */
export function CookCloudListenNotice({ voice }: { voice: CookVoice }) {
  return (
    <LandingNotice
      isDue={voice.isCloudListenNoticeDue}
      onSeen={voice.markCloudListenSeen}
      title={CLOUD_NOTICE_TEXT.title}
      confirmLabel={CLOUD_NOTICE_TEXT.gotIt}
      failedMessage={CLOUD_NOTICE_TEXT.failed}
    >
      <div className='space-y-3 text-sm'>
        <p>
          {voice.isDeviceListening
            ? CLOUD_NOTICE_TEXT.introOnDevice
            : CLOUD_NOTICE_TEXT.intro}
        </p>
        {!voice.isDeviceListening && (
          <p className='text-muted-foreground'>{CLOUD_NOTICE_TEXT.privacy}</p>
        )}
        <div className='border-border border-t'>
          <ViewOptionSwitch
            label={DEVICE_LISTENING_TEXT.label}
            description={
              voice.isDeviceListening
                ? DEVICE_LISTENING_TEXT.on
                : CLOUD_NOTICE_TEXT.keepOff
            }
            checked={voice.isDeviceListening}
            onCheckedChange={voice.setIsDeviceListening}
          />
        </div>
      </div>
    </LandingNotice>
  );
}

/** What voice control does and who hears it, before the browser asks for the microphone the first time, and again (with what went wrong) after it stopped by itself: the two things that matter first, how it listens, and the rest under How it works. */
export function CookVoiceExplainer({
  voice,
  ingredientExample,
}: CookVoiceExplainerProps) {
  const [isDetailShown, setIsDetailShown] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  useFocusOnOpen(voice.isExplainerOpen, cancelRef);
  const isPepperOn = useIsGateOpen('pinch', 'pepper');
  const { dialogId, onDialogClose } = useSheetHistory(
    voice.isExplainerOpen,
    () => {
      setIsDetailShown(false);
      voice.closeExplainer();
    },
  );
  const permission = useMicrophonePermission();
  const isBlocked = voice.error === 'denied' && permission !== 'granted';
  const getLastStop = () => {
    if (voice.error === null) return null;
    if (voice.error !== 'denied') return STOP_TEXT[voice.error].detail;
    return permission === 'granted' ? STOP_TEXT.service.detail : null;
  };
  const lastStop = getLastStop();

  return (
    <Modal
      id={dialogId}
      isOpen={voice.isExplainerOpen}
      onClose={onDialogClose}
      title='Voice control'
      className='border-border border'
    >
      <div
        className={join(
          '[&_.form-footer]:bg-popover space-y-3 text-sm [&_.form-footer]:sticky [&_.form-footer]:bottom-0 [&_.form-footer]:-mx-6 [&_.form-footer]:-mb-6 [&_.form-footer]:rounded-b-lg [&_.form-footer]:px-6 [&_.form-footer]:pt-2 [&_.form-footer]:pb-4',
          isDetailShown &&
            '[&_.form-footer]:border-border [&_.form-footer]:border-t',
        )}
      >
        {lastStop === null ? (
          <p>
            Say “next”, “back” or “how much {ingredientExample}” instead of
            tapping.
          </p>
        ) : (
          <p className='bg-muted/50 border-border rounded-xl border px-3 py-2'>
            Last time: {lastStop}
          </p>
        )}
        {isBlocked && <MicrophoneAccess />}
        <p>
          {voice.isCloudListening
            ? 'Your browser asks first. When Pepper waits for you to ask something, what you say goes to our speech service; the rest stays with your browser. Pinch keeps no audio.'
            : 'Your browser asks first, its speech service hears you, and Pinch keeps no audio.'}
          {isPepperOn &&
            ' Your conversation with Pepper stays in this browser until the cook ends (12 hours at most).'}
        </p>
        <div className='space-y-2'>
          <p className='text-muted-foreground text-xs'>How should it listen?</p>
          <PillGroup
            label='How should it listen?'
            options={LISTEN_PILLS}
            value={voice.mode}
            onChange={voice.chooseMode}
          />
          <p className='text-muted-foreground text-xs'>
            {LISTEN_NOTES[voice.mode]}
          </p>
        </div>
        <DisclosureLine
          label='How it works'
          isOpen={isDetailShown}
          onToggle={() => setIsDetailShown((current) => !current)}
        />
        {isDetailShown && (
          <ul className='marker:text-muted-foreground list-disc space-y-1.5 pl-4'>
            {voice.isCloudListening ? (
              <>
                <li>
                  When Pepper waits for you to ask something (after “Hey Pepper”
                  on its own, a tap, or a question of its own), what you say
                  goes to Deepgram, our speech service, to be turned into words.
                  Deepgram is asked not to use the sound to train its models.
                  The rest, “{COOK_WAKE_PHRASE}” included, stays with your
                  browser: Chrome sends that audio to Google, Safari to Apple,
                  Edge to Microsoft.
                </li>
                <li>
                  To keep every word with your browser, turn on “
                  {DEVICE_LISTENING_TEXT.label}” in Pepper’s sheet.
                </li>
              </>
            ) : (
              <li>
                Chrome sends the audio to Google, Safari to Apple, Edge to
                Microsoft.
              </li>
            )}
            <li>It hears everyone nearby, not only you.</li>
            <li>
              “{COOK_WAKE_PHRASE}” keeps the mic on while it waits, so the
              speech service hears the room until you turn it off. It listens
              only while this screen is open and awake. Pinch acts only after
              the phrase. It keeps waiting while you cook (each step, and each
              time you talk to it, starts the count again) and turns off after{' '}
              {WAIT_MINUTES} quiet minutes. It also waits while a timer runs and
              for {TIMER_GRACE_MINUTES} minutes after one rings.
            </li>
            <li>
              Once it is on, the chip above the buttons can keep it listening
              for {LOCK_MINUTES} minutes.
            </li>
            <li>Answers are read aloud.</li>
            <li>
              Read steps aloud, in that chip’s sheet, reads each step while the
              mic is on.
            </li>
            <li>
              Some browser voices work online, so what they read is sent too.
            </li>
            <li>It turns off when you leave this screen.</li>
            <li>It never finishes the cook: you tap Finish.</li>
            <li>Commands are in English for now.</li>
          </ul>
        )}
        <ModalFooterActions
          cancelAction={
            <Button
              ref={cancelRef}
              type='button'
              variant='secondary'
              onClick={() => {
                setIsDetailShown(false);
                voice.closeExplainer();
              }}
            >
              Not now
            </Button>
          }
          rightActions={
            <Button
              type='button'
              onClick={() => {
                setIsDetailShown(false);
                voice.turnOn();
              }}
            >
              Turn on
            </Button>
          }
        />
      </div>
    </Modal>
  );
}
