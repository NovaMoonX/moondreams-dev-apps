import { useEffect, useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { FirebaseError } from 'firebase/app';
import { httpsCallable } from 'firebase/functions';
import { Loader2, Wallet } from 'lucide-react';

import DebugDetails from '@/components/DebugDetails';
import DetailSheet from '@/components/DetailSheet';
import LockedButton from '@/components/LockedButton';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { functions } from '@/lib/firebase/config';
import type {
  WalletCardRequest,
  WalletCardResponse,
  WalletKind,
} from '@/lib/wallet/walletCard';
import WalletPassPreview from '@apps/waypoint/components/WalletPassPreview';

const FALLBACK_ERROR =
  'We couldn’t get your card just now. Check your connection and try again.';

const WALLET_NAMES: Record<WalletKind, string> = {
  APPLE: 'Apple Wallet',
  GOOGLE: 'Google Wallet',
};

/** Which wallet the device has; `null` when it can't be told, and both are offered. */
function getDeviceWallet(): WalletKind | null {
  if (typeof navigator === 'undefined') return null;
  if (/Android/.test(navigator.userAgent)) return 'GOOGLE';
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
  const isIPadOS =
    navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  return isIOS || isIPadOS ? 'APPLE' : null;
}

const getDebugMessage = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

const getReadableMessage = (error: unknown) =>
  error instanceof FirebaseError &&
  (error.code === 'functions/permission-denied' ||
    error.code === 'functions/not-found')
    ? error.message
    : FALLBACK_ERROR;

const callWalletCard = async (request: WalletCardRequest) =>
  (
    await httpsCallable<WalletCardRequest, WalletCardResponse>(
      functions,
      'getWaypointWalletCard',
    )(request)
  ).data;

type PreviewState =
  | { kind: 'LOADING' }
  | { kind: 'READY'; response: WalletCardResponse }
  | { kind: 'FAILED'; debug: string };

interface AddToWalletProps {
  tripId: string;
  /** Set when the sheet was opened from the Needs you offer: adds Not now. */
  onNotNow?: () => void;
  onClose: () => void;
}

function AddToWallet({ tripId, onNotNow, onClose }: AddToWalletProps) {
  const { isBelow } = useMediaQuery();
  const deviceWallet = getDeviceWallet();
  const isComputer =
    deviceWallet === null && navigator.maxTouchPoints === 0 && !isBelow('lg');
  const previewWallet = deviceWallet ?? 'APPLE';
  const [attempt, setAttempt] = useState(0);
  const [preview, setPreview] = useState<PreviewState>({ kind: 'LOADING' });
  const [isAdding, setIsAdding] = useState(false);
  const [addError, setAddError] = useState<{
    message: string;
    debug: string;
  } | null>(null);

  useEffect(() => {
    let isCurrent = true;
    callWalletCard({ tripId, wallet: previewWallet, intent: 'PREVIEW' })
      .then((response) => {
        if (isCurrent) setPreview({ kind: 'READY', response });
      })
      .catch((error: unknown) => {
        if (isCurrent)
          setPreview({ kind: 'FAILED', debug: getDebugMessage(error) });
      });
    return () => {
      isCurrent = false;
    };
  }, [tripId, previewWallet, attempt]);

  const retry = () => {
    setPreview({ kind: 'LOADING' });
    setAttempt((count) => count + 1);
  };

  const handleAdd = (wallet: WalletKind) => {
    setIsAdding(true);
    setAddError(null);
    callWalletCard({ tripId, wallet, intent: 'ADD' })
      .then((response) => {
        if (response.status === 'READY' && response.downloadUrl !== null) {
          window.location.assign(response.downloadUrl);
          return;
        }
        setAddError({
          message: `${WALLET_NAMES[wallet]} isn’t available right now.`,
          debug: `status ${response.status}`,
        });
      })
      .catch((error: unknown) =>
        setAddError({
          message: getReadableMessage(error),
          debug: getDebugMessage(error),
        }),
      )
      .finally(() => setIsAdding(false));
  };

  const status = preview.kind === 'READY' ? preview.response.status : null;

  const lockedReason = (wallet: WalletKind) =>
    wallet === 'APPLE'
      ? 'Apple Wallet isn’t set up yet'
      : 'Google Wallet is coming soon';

  const addButton = (wallet: WalletKind, isPrimary: boolean) => {
    const label = `Add to ${WALLET_NAMES[wallet]}`;
    const isReady = wallet === previewWallet && status === 'READY';
    return isReady ? (
      <Button
        key={wallet}
        size='lg'
        variant={isPrimary ? 'primary' : 'secondary'}
        className='w-full gap-2'
        onClick={() => handleAdd(wallet)}
      >
        {isAdding ? (
          <Loader2 className='h-4 w-4 animate-spin' aria-hidden='true' />
        ) : (
          <Wallet className='h-4 w-4' aria-hidden='true' />
        )}
        {label}
      </Button>
    ) : (
      <LockedButton
        key={wallet}
        label={label}
        title={lockedReason(wallet)}
        className='w-full'
      >
        <p>
          {wallet === 'APPLE'
            ? 'Your card will be ready to add as soon as Apple Wallet is set up for Waypoint.'
            : 'Google Wallet cards are on the way. Until then, Apple Wallet has this card.'}
        </p>
      </LockedButton>
    );
  };

  const wallets: WalletKind[] =
    deviceWallet === null ? ['APPLE', 'GOOGLE'] : [deviceWallet];

  const footer =
    preview.kind === 'READY' ? (
      <div className='flex flex-col gap-2'>
        {isComputer ? (
          <p className='text-muted-foreground text-center text-sm'>
            Add it from your phone: open this trip in Waypoint there and choose
            Add to Wallet.
          </p>
        ) : (
          wallets.map((wallet, index) => addButton(wallet, index === 0))
        )}
        {status !== 'READY' && !isComputer && (
          <p className='text-muted-foreground text-center text-xs'>
            {lockedReason(previewWallet)}.
          </p>
        )}
        {onNotNow && (
          <Button variant='tertiary' onClick={onNotNow}>
            Not now
          </Button>
        )}
      </div>
    ) : undefined;

  return (
    <DetailSheet isOpen onClose={onClose} title='Add to Wallet' footer={footer}>
      <div className='space-y-4'>
        <p className='text-muted-foreground text-sm'>
          Keep what’s next on your lock screen.
        </p>
        {preview.kind === 'LOADING' && (
          <div className='flex justify-center py-10' role='status'>
            <Loader2
              className='text-muted-foreground h-6 w-6 animate-spin'
              aria-label='Getting your card'
            />
          </div>
        )}
        {preview.kind === 'FAILED' && (
          <div className='space-y-3'>
            <p className='text-sm'>{FALLBACK_ERROR}</p>
            <Button variant='secondary' size='sm' onClick={retry}>
              Try again
            </Button>
            <DebugDetails message={preview.debug} />
          </div>
        )}
        {preview.kind === 'READY' && (
          <>
            <WalletPassPreview card={preview.response.card} />
            <div className='text-muted-foreground space-y-0.5 text-xs'>
              <p>Shown as it would look today.</p>
              <p>
                <span className='font-medium'>What’s never on it:</span> no
                money, codes or emails.
              </p>
            </div>
            {status === 'NOT_SET_UP' && (
              <DebugDetails
                message='Wallet signing keys are not configured'
                facts={[`wallet: ${previewWallet}`, `status: ${status}`]}
              />
            )}
          </>
        )}
        {addError && (
          <div className='space-y-2'>
            <p className='text-sm' role='alert'>
              {addError.message}
            </p>
            <DebugDetails message={addError.debug} />
          </div>
        )}
      </div>
    </DetailSheet>
  );
}

export default AddToWallet;
