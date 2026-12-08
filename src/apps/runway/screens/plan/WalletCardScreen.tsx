import { useEffect, useState } from 'react';

import { LoaderCircle, Wallet } from 'lucide-react';
import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useActionModal } from '@moondreamsdev/dreamer-ui/hooks';

import ActionRow from '@/components/ActionRow';
import DebugDetails from '@/components/DebugDetails';
import InlineNotice from '@/components/InlineNotice';
import ModalFooterActions from '@/components/ModalFooterActions';
import Subview from '@/components/Subview';
import { useNow } from '@/hooks/useNow';
import { useSteadyBusy } from '@/hooks/useSteadyBusy';
import { useWaitUntilShown } from '@/hooks/useWaitUntilShown';
import { useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { WALLET_CARD_WORDS } from '@apps/runway/constants';
import { ActionSection } from '@apps/runway/components/ActionSection';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { isTrackingLevel } from '@apps/runway/engine/level';
import { useHomePins } from '@apps/runway/hooks/useHomePins';
import {
  addWalletCard,
  removeWalletCard,
} from '@apps/runway/store/actions/walletActions';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import { selectEnvelopes } from '@apps/runway/store/selectors/runwaySelectors';

const CARD_WAIT_MS = 10_000;

interface WalletCardScreenProps {
  onClose: () => void;
}

/** What the Google Wallet card shows and its switch: adding it opens Google's save page, turning it off blanks it. */
function WalletCardScreen({ onClose }: WalletCardScreenProps) {
  const { confirm } = useActionModal();
  const today = todayAsUtcDate(useNow(60_000));
  const { pins } = useHomePins(today);
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const level = useAppSelector(selectLevel);
  const walletCardAt = useAppSelector(
    (state) => state.runway.plan?.walletCardAt ?? null,
  );
  const waitUntilShown = useWaitUntilShown(walletCardAt);
  const [isBusy, setIsBusy] = useState(false);
  const isTracking = isTrackingLevel(level);
  // Back from Google's save page can restore this page from the cache with the button still working.
  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) setIsBusy(false);
    };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);
  const [failure, setFailure] = useState<{
    message: string;
    raw: Error | null;
  } | null>(null);
  const isSpinnerShown = useSteadyBusy(isBusy) || isBusy;
  const isOn = walletCardAt !== null;

  const pinned = pins.flatMap((id) => {
    const entry = envelopes.find(({ item }) => item.id === id);
    return entry ? [{ id, name: entry.version.payload.name }] : [];
  });

  const fail = (error: unknown, fallback: string) =>
    setFailure({
      message: getErrorMessage(error, fallback),
      raw: error instanceof Error ? error : null,
    });

  const add = async () => {
    if (isBusy) return;
    setIsBusy(true);
    setFailure(null);
    try {
      window.location.assign(await addWalletCard());
    } catch (error) {
      fail(error, WALLET_CARD_WORDS.addFailed);
      setIsBusy(false);
    }
  };

  const turnOff = async () => {
    if (isBusy) return;
    const isConfirmed = await confirm({
      title: WALLET_CARD_WORDS.confirmTitle,
      message: WALLET_CARD_WORDS.confirmMessage,
      confirmText: WALLET_CARD_WORDS.confirmText,
      destructive: true,
    });
    if (!isConfirmed) return;
    setIsBusy(true);
    setFailure(null);
    try {
      await removeWalletCard();
      await waitUntilShown((current) => current === null, {
        timeoutMs: CARD_WAIT_MS,
      });
    } catch (error) {
      fail(error, WALLET_CARD_WORDS.removeFailed);
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <Subview overlay title={WALLET_CARD_WORDS.rowLabel} onClose={onClose}>
      <div className='space-y-4'>
        <p className='text-muted-foreground text-sm'>
          {WALLET_CARD_WORDS.intro}
        </p>
        <ActionSection caption={WALLET_CARD_WORDS.frontCaption}>
          <ul className='border-border divide-border divide-y rounded-2xl border text-sm'>
            <li className='px-3 py-3'>{WALLET_CARD_WORDS.frontFreeToSpend}</li>
            <li className='px-3 py-3'>
              {isTracking
                ? WALLET_CARD_WORDS.frontNeeds
                : WALLET_CARD_WORDS.frontNeedsPlan}
            </li>
            {pinned.map(({ id, name }) => (
              <li key={id} className='px-3 py-3 break-words'>
                {name}
              </li>
            ))}
          </ul>
          {pinned.length === 0 && (
            <p className='text-muted-foreground text-sm'>
              {WALLET_CARD_WORDS.noPins}
            </p>
          )}
        </ActionSection>
        <ActionSection caption={WALLET_CARD_WORDS.backCaption}>
          <ul className='border-border divide-border divide-y rounded-2xl border text-sm'>
            <li className='px-3 py-3'>
              {isTracking
                ? WALLET_CARD_WORDS.backNeedLinks
                : WALLET_CARD_WORDS.backNeedLinksPlan}
            </li>
            <li className='px-3 py-3'>
              {WALLET_CARD_WORDS.backOtherEnvelopes}
            </li>
            <li className='px-3 py-3'>{WALLET_CARD_WORDS.backNextMoney}</li>
            <li className='px-3 py-3'>{WALLET_CARD_WORDS.backAllMoney}</li>
            {isTracking && (
              <li className='px-3 py-3'>{WALLET_CARD_WORDS.backRecent}</li>
            )}
          </ul>
        </ActionSection>
        <p className='text-muted-foreground text-sm'>
          {WALLET_CARD_WORDS.changeFront}
        </p>
        <InlineNotice tone='info'>{WALLET_CARD_WORDS.privacy}</InlineNotice>
        <p className='text-muted-foreground text-xs'>
          {WALLET_CARD_WORDS.androidOnly}
        </p>
        {failure && (
          <div className='space-y-2'>
            <p className='text-destructive text-sm text-pretty' role='alert'>
              {failure.message}
            </p>
            <DebugDetails
              message={failure.raw?.message ?? failure.message}
              trace={
                failure.raw?.stack
                  ? { label: 'Stack trace', text: failure.raw.stack }
                  : null
              }
            />
          </div>
        )}
        {isOn && (
          <ActionRow
            isDestructive
            icon={<Wallet />}
            label={WALLET_CARD_WORDS.turnOff}
            subtitle={WALLET_CARD_WORDS.turnOffSub}
            isDisabled={isBusy}
            onClick={() => void turnOff()}
          />
        )}
      </div>
      <ModalFooterActions
        rightActions={
          <Button
            type='button'
            className='gap-2'
            disabled={isBusy}
            onClick={() => void add()}
          >
            {isSpinnerShown ? (
              <LoaderCircle
                className='size-4 animate-spin motion-reduce:[animation-duration:2.5s]'
                aria-hidden='true'
              />
            ) : (
              <Wallet className='size-4' aria-hidden='true' />
            )}
            <span>
              {isSpinnerShown
                ? WALLET_CARD_WORDS.working
                : isOn
                  ? WALLET_CARD_WORDS.open
                  : WALLET_CARD_WORDS.add}
            </span>
          </Button>
        }
      />
    </Subview>
  );
}

export default WalletCardScreen;
