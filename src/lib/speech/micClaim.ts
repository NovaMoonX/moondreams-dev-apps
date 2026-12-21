import { generateUuid } from '@/utils/idUtils';

export interface BroadcastChannelLike {
  postMessage: (message: unknown) => void;
  onmessage: ((event: { data: unknown }) => void) | null;
  close: () => void;
}

type ClaimMessage =
  { type: 'claim'; id: string; at: number } | { type: 'release'; id: string };

const CHANNEL_NAME = 'speech-microphone';

export const openMicChannel = (): BroadcastChannelLike | null => {
  if (typeof BroadcastChannel === 'undefined') return null;
  try {
    return new BroadcastChannel(CHANNEL_NAME) as BroadcastChannelLike;
  } catch {
    return null;
  }
};

const readMessage = (data: unknown): ClaimMessage | null => {
  if (typeof data !== 'object' || data === null) return null;
  const message = data as Partial<ClaimMessage> & { at?: unknown };
  if (typeof message.id !== 'string') return null;
  if (message.type === 'release') return { type: 'release', id: message.id };
  return message.type === 'claim' && typeof message.at === 'number'
    ? { type: 'claim', id: message.id, at: message.at }
    : null;
};

/**
 * Lets one browser tab at a time hold the microphone: a tab that claims it makes any tab holding an older claim yield,
 * and a yielding tab is told to reclaim when the holder lets go. Does nothing where `BroadcastChannel` is missing.
 */
export const createMicClaim = (
  {
    onYield,
    onReclaim,
  }: {
    onYield: () => void;
    onReclaim: () => void;
  },
  openChannel: () => BroadcastChannelLike | null = openMicChannel,
) => {
  const id = generateUuid();
  const state = {
    channel: null as BroadcastChannelLike | null,
    heldAt: 0,
    isHolding: false,
    isYielding: false,
  };

  const handleMessage = (event: { data: unknown }) => {
    const message = readMessage(event.data);
    if (message === null || message.id === id) return;
    if (message.type === 'claim') {
      const isNewer =
        message.at > state.heldAt ||
        (message.at === state.heldAt && message.id > id);
      if (!state.isHolding || !isNewer) return;
      state.isHolding = false;
      state.isYielding = true;
      onYield();
      return;
    }
    if (!state.isYielding || document.visibilityState === 'hidden') return;
    state.isYielding = false;
    onReclaim();
  };

  const getChannel = () => {
    if (state.channel === null) {
      state.channel = openChannel();
      if (state.channel !== null) state.channel.onmessage = handleMessage;
    }
    return state.channel;
  };

  return {
    claim: () => {
      const channel = getChannel();
      if (channel === null) return;
      state.heldAt = Date.now();
      state.isHolding = true;
      state.isYielding = false;
      channel.postMessage({ type: 'claim', id, at: state.heldAt });
    },
    release: () => {
      const wasHolding = state.isHolding;
      state.isHolding = false;
      state.isYielding = false;
      if (wasHolding) state.channel?.postMessage({ type: 'release', id });
    },
    close: () => {
      state.isHolding = false;
      state.isYielding = false;
      state.channel?.close();
      state.channel = null;
    },
  };
};
