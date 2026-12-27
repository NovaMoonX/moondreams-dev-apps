import type { FallbackCause } from '@/lib/fallbacks/fallbacks';
import type { CloudHeldReason } from '@/lib/speech/voice/types';

/** The fallback every cloud listener reports under, so one notice covers them. */
export const CLOUD_LISTEN_FALLBACK_KEY = 'speech:cloud-listening';

export const CLOUD_LISTEN_STAGES = {
  tokenRequest: 'token request',
  tokenRefused: 'token refused by the server',
  tokenTimeout: 'token wait timed out',
  tokenHeld: 'token held by a limit',
  microphoneOpen: 'microphone open',
  microphoneCapture: 'microphone capture',
  socketConstruct: 'socket construct',
  listenStart: 'listening did not start',
  socketOpenTimeout: 'socket open timed out',
  socketError: 'socket error before open',
  socketClosed: 'socket closed before open',
  socketDropError: 'socket error while open',
  socketDropped: 'socket dropped while open',
} as const;

/** Never holds a token or the person's words. */
export interface CloudListenCause extends FallbackCause {
  facts: string[];
}

/** Why the cloud listener stood aside, in words for a fallback notice. */
export const toCloudListenReason = (
  heldReason: CloudHeldReason | null,
  stage: string,
) => {
  if (heldReason !== null)
    return "today's cloud listening allowance is used up";
  if (stage === CLOUD_LISTEN_STAGES.tokenRequest) {
    return "the cloud listener couldn't get its token: the request failed";
  }
  if (stage === CLOUD_LISTEN_STAGES.tokenRefused) {
    return "the cloud listener couldn't get its token: the server said it was unavailable";
  }
  if (stage === CLOUD_LISTEN_STAGES.tokenTimeout) {
    return "the cloud listener couldn't get its token in time";
  }
  if (
    stage === CLOUD_LISTEN_STAGES.microphoneOpen ||
    stage === CLOUD_LISTEN_STAGES.microphoneCapture
  ) {
    return "the cloud listener couldn't use the microphone";
  }
  if (
    stage === CLOUD_LISTEN_STAGES.socketDropped ||
    stage === CLOUD_LISTEN_STAGES.socketDropError
  ) {
    return "the cloud listener's connection dropped mid-listen";
  }
  return `the cloud listener couldn't connect (${stage})`;
};
