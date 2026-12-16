import { useEffect, useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { FirebaseError } from 'firebase/app';
import { httpsCallable } from 'firebase/functions';
import { Loader2, WalletCards } from 'lucide-react';

import DebugDetails from '@/components/DebugDetails';
import DetailSheet from '@/components/DetailSheet';
import LockedButton from '@/components/LockedButton';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { functions } from '@/lib/firebase/config';
import { useAppSelector } from '@/store';
import type {
  WalletCardRequest,
  WalletCardResponse,
  WalletKind,
} from '@/lib/wallet/walletCard';
import WalletPassPreview from '@apps/waypoint/components/WalletPassPreview';
import { getDeviceWallet } from '@apps/waypoint/utils/walletDevice';

const FALLBACK_ERROR =
  'We couldn’t get your card just now. Check your connection and try again.';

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
  const wallet: WalletKind = getDeviceWallet() ?? 'APPLE';
  const walletName = wallet === 'GOOGLE' ? 'Google Wallet' : 'Apple Wallet';
  const isComputer =
    getDeviceWallet() === null &&
    navigator.maxTouchPoints === 0 &&
    !isBelow('lg');
  const isAlreadyAdded = useAppSelector((state) => {
    const { tripId: prefsTripId, prefs } = state.waypoint.tripPrefs;
    return (
      prefsTripId === tripId && (prefs?.walletCardAddedAt ?? null) !== null
    );
  });
  const [attempt, setAttempt] = useState(0);
  const [preview, setPreview] = useState<PreviewState>({ kind: 'LOADING' });
  const [isAdding, setIsAdding] = useState(false);
  const [addError, setAddError] = useState<{
    message: string;
    debug: string;
  } | null>(null);

  useEffect(() => {
    let isCurrent = true;
    callWalletCard({ tripId, wallet, intent: 'PREVIEW' })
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
  }, [tripId, wallet, attempt]);

  const retry = () => {
    setPreview({ kind: 'LOADING' });
    setAttempt((count) => count + 1);
  };

  const handleAdd = () => {
    if (isAdding) return;
    setIsAdding(true);
    setAddError(null);
    callWalletCard({ tripId, wallet, intent: 'ADD' })
      .then((response) => {
        if (response.status === 'READY' && response.downloadUrl !== null) {
          window.location.assign(response.downloadUrl);
          return;
        }
        setAddError({
          message: `${walletName} isn’t available right now.`,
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

  const renderPrimary = () => {
    if (preview.kind === 'LOADING') {
      return (
        <Button size='lg' className='w-full gap-2' aria-busy='true'>
          <Loader2 className='h-4 w-4 animate-spin' aria-hidden='true' />
          Getting your card
        </Button>
      );
    }
    if (preview.kind === 'FAILED') return null;
    if (isComputer) {
      return (
        <p className='text-muted-foreground text-center text-sm'>
          Add it from your phone: open this trip in Waypoint there and choose
          Add to Wallet.
        </p>
      );
    }
    if (status !== 'READY') {
      return (
        <LockedButton
          label={`Add to ${walletName}`}
          title={`${walletName} cards aren’t available yet`}
          className='w-full'
        >
          <p>We’ll turn this on soon.</p>
        </LockedButton>
      );
    }
    return (
      <Button size='lg' className='w-full gap-2' onClick={handleAdd}>
        {isAdding ? (
          <Loader2 className='h-4 w-4 animate-spin' aria-hidden='true' />
        ) : (
          <WalletCards className='h-4 w-4' aria-hidden='true' />
        )}
        Add to {walletName}
      </Button>
    );
  };

  const canAdd = preview.kind === 'READY' && !isComputer && status === 'READY';

  const footer = (
    <div className='flex flex-col gap-2'>
      {isAlreadyAdded && canAdd && (
        <p className='text-muted-foreground text-center text-xs'>
          {wallet === 'GOOGLE'
            ? 'You’ve added this before. If it isn’t in Google Wallet, add it again.'
            : 'Already in your Wallet. You can remove it there anytime.'}
        </p>
      )}
      {renderPrimary()}
      {onNotNow && (
        <>
          <Button variant='tertiary' onClick={onNotNow}>
            Not now
          </Button>
          <p className='text-muted-foreground text-center text-xs'>
            You can still add it from the trip menu.
          </p>
        </>
      )}
    </div>
  );

  return (
    <DetailSheet isOpen onClose={onClose} title='Add to Wallet' footer={footer}>
      <div className='space-y-4'>
        <p className='text-muted-foreground text-sm'>
          Your trip on your lock screen. It updates when the plan changes.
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
            {status === 'NOT_SET_UP' && (
              <DebugDetails
                message='Wallet signing keys are not configured'
                facts={[`wallet: ${wallet}`, `status: ${status}`]}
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
