import {
  describeThrown,
  recordSpeechEvent,
} from '@/lib/speech/speechDiagnostics';

const holder: { context: AudioContext | null; isArmed: boolean } = {
  context: null,
  isArmed: false,
};

/** The one `AudioContext` the page's speech sounds share, or null where the browser has none. */
export const getAudioContext = () => {
  try {
    if (typeof AudioContext === 'undefined') return null;
    holder.context ??= new AudioContext();
    return holder.context;
  } catch (error) {
    console.error('Audio is not available', error);
    recordSpeechEvent(`Audio could not start: ${describeThrown(error)}`);
    return null;
  }
};

/** Resumes the shared context; browsers allow it only from a tap, so call it inside the tap that turns a sound feature on. */
export const unlockAudio = () => {
  getAudioContext()
    ?.resume()
    .catch((error: unknown) => {
      recordSpeechEvent(`Audio could not resume: ${describeThrown(error)}`);
    });
};

const UNLOCK_EVENTS = ['pointerdown', 'keydown', 'touchend'] as const;

/** Unlocks the shared context on the next tap or key anywhere, for a feature that starts without its own tap (a mic that opens with its screen). */
export const unlockAudioOnNextTap = () => {
  if (typeof document === 'undefined' || holder.isArmed) return;
  holder.isArmed = true;
  const unlock = () => {
    holder.isArmed = false;
    UNLOCK_EVENTS.forEach((name) =>
      document.removeEventListener(name, unlock, true),
    );
    unlockAudio();
  };
  UNLOCK_EVENTS.forEach((name) =>
    document.addEventListener(name, unlock, true),
  );
};

// Phone speakers and Bluetooth headphones sleep after a few seconds of silence and drop up to a few seconds of the
// sound that wakes them, and no browser says when they are awake again. So a hiss too quiet to hear (about -70 dB, not
// digital zero, which some headphones ignore) wakes them before a first line and keeps them awake a minute after each.
const WAKE_SECONDS = 2.5;
const KEEP_AWAKE_MS = 60_000;
const HISS_SECONDS = 2;
const HISS_LEVEL = 0.0003;
// A hold that is never released (a suspended page whose sound never ends) lapses, so the hiss always stops.
const HOLD_MAX_MS = 120_000;

// Releasing the microphone moves a phone's audio from its call route to its media route, and a sound that starts
// during the move loses its first syllable, so a line said straight after listening waits this long.
export const MICROPHONE_SETTLE_MS = 350;

const output = {
  holds: new Map<object, number>(),
  keeps: new Set<object>(),
  context: null as AudioContext | null,
  isWatching: false,
  hiss: null as AudioBufferSourceNode | null,
  wokenAt: 0,
  microphoneReleasedAt: 0,
  stopId: 0 as ReturnType<typeof setTimeout> | 0,
};

const dropLapsedHolds = (now: number) =>
  output.holds.forEach((until, hold) => {
    if (until <= now) output.holds.delete(hold);
  });

const startHiss = (context: AudioContext) => {
  const length = Math.round(context.sampleRate * HISS_SECONDS);
  const buffer = context.createBuffer(1, length, context.sampleRate);
  buffer.copyToChannel(
    Float32Array.from({ length }, () => (Math.random() * 2 - 1) * HISS_LEVEL),
    0,
  );
  const node = context.createBufferSource();
  node.buffer = buffer;
  node.loop = true;
  node.connect(context.destination);
  node.start();
  return node;
};

const stopHissLater = () => {
  clearTimeout(output.stopId);
  output.stopId = setTimeout(() => {
    dropLapsedHolds(Date.now());
    if (output.holds.size > 0 || output.keeps.size > 0) {
      stopHissLater();
      return;
    }
    stopHiss();
  }, KEEP_AWAKE_MS);
  // In Node (the checks) the timer must not hold the process open.
  (output.stopId as { unref?: () => void }).unref?.();
};

/** Notes that speech recognition just let go of the microphone, so the next first sound waits for the audio to settle. */
export const noteMicrophoneReleased = () => {
  output.microphoneReleasedAt = Date.now();
};

/** How long a line starting now should wait for the audio to settle after the microphone was released; 0 once it has. */
export const getMicrophoneSettleMs = () =>
  Math.max(0, output.microphoneReleasedAt + MICROPHONE_SETTLE_MS - Date.now());

const isPageHidden = () =>
  typeof document !== 'undefined' && document.visibilityState === 'hidden';

const stopHiss = () => {
  try {
    output.hiss?.stop();
  } catch {
    // Already stopped.
  }
  output.hiss = null;
};

const ensureHiss = (context: AudioContext) => {
  // A suspended or interrupted context (a call, a route change) lets the speakers sleep under a hiss that isn't playing.
  if (output.hiss !== null && context.state !== 'running') stopHiss();
  if (output.hiss !== null) return;
  if (isPageHidden() && output.holds.size === 0) return;
  try {
    output.hiss = startHiss(context);
    output.wokenAt = context.currentTime;
    recordSpeechEvent('Speakers were quiet; woke them before speaking');
  } catch (error) {
    recordSpeechEvent(`Speakers could not be woken: ${describeThrown(error)}`);
  }
};

const watchPageVisibility = () => {
  if (output.isWatching || typeof document === 'undefined') return;
  output.isWatching = true;
  document.addEventListener('visibilitychange', () => {
    if (isPageHidden()) {
      stopHiss();
      return;
    }
    if (output.keeps.size > 0 && output.context !== null) {
      output.context.resume().catch(() => undefined);
      ensureHiss(output.context);
      stopHissLater();
    }
  });
};

/** Keeps the speakers awake, with no quiet limit, until `release` is called; the hiss pauses while the page is hidden and resumes when it is shown again. The context must have been unlocked by a tap for the hiss to sound. */
export const keepAudioAwake = (context = getAudioContext()) => {
  watchPageVisibility();
  const keep = {};
  output.keeps.add(keep);
  if (context !== null) {
    output.context = context;
    if (!isPageHidden()) ensureHiss(context);
  }
  stopHissLater();
  return {
    release: () => {
      if (output.keeps.delete(keep)) stopHissLater();
    },
  };
};

/** Keeps the speakers awake for one spoken line: its first sound starts no earlier than `readyAt`, and `release` ends the hold. */
export const wakeAudioOutput = (context: AudioContext) => {
  const now = Date.now();
  dropLapsedHolds(now);
  output.context = context;
  const hold = {};
  output.holds.set(hold, now + HOLD_MAX_MS);
  ensureHiss(context);
  stopHissLater();
  return {
    readyAt: Math.max(
      output.wokenAt + WAKE_SECONDS,
      context.currentTime + getMicrophoneSettleMs() / 1000,
    ),
    release: () => {
      if (!output.holds.delete(hold)) return;
      if (isPageHidden() && output.holds.size === 0) stopHiss();
      stopHissLater();
    },
  };
};
