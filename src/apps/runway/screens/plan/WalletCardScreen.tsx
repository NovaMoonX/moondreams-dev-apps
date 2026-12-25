import { useEffect, useState } from 'react';

import {
  Bell,
  CalendarDays,
  CreditCard,
  LayoutGrid,
  Link,
  LoaderCircle,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useActionModal } from '@moondreamsdev/dreamer-ui/hooks';

import ActionRow from '@/components/ActionRow';
import DebugDetails from '@/components/DebugDetails';
import HelpTip from '@/components/HelpTip';
import ModalFooterActions from '@/components/ModalFooterActions';
import Subview from '@/components/Subview';
import { useSteadyBusy } from '@/hooks/useSteadyBusy';
import { useWaitUntilShown } from '@/hooks/useWaitUntilShown';
import { useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { WALLET_CARD_WORDS } from '@apps/runway/constants';
import { ActionSection } from '@apps/runway/components/ActionSection';
import { isTrackingLevel } from '@apps/runway/engine/level';
import {
  addWalletCard,
  removeWalletCard,
} from '@apps/runway/store/actions/walletActions';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';

const CARD_WAIT_MS = 10_000;

interface CardLine {
  text: string;
  icon: LucideIcon;
}

const ListCard = ({ lines }: { lines: readonly CardLine[] }) => (
  <ul className='border-border divide-border bg-card divide-y rounded-2xl border text-sm'>
    {lines.map(({ text, icon: Icon }) => (
      <li key={text} className='flex items-center gap-3 p-3'>
        <span
          className='bg-accent text-accent-foreground grid size-10 shrink-0 place-items-center rounded-xl'
          aria-hidden='true'
        >
          <Icon className='size-5' />
        </span>
        <span className='min-w-0 font-medium break-words'>{text}</span>
      </li>
    ))}
  </ul>
);

interface WalletCardScreenProps {
  onClose: () => void;
}

/** What the Google Wallet card holds, in general terms, and its switch: adding it opens Google's save page, turning it off blanks it. */
function WalletCardScreen({ onClose }: WalletCardScreenProps) {
  const { confirm } = useActionModal();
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

  const frontLines = [
    { text: WALLET_CARD_WORDS.frontFreeToSpend, icon: Wallet },
    { text: WALLET_CARD_WORDS.frontPins, icon: LayoutGrid },
    {
      text: isTracking
        ? WALLET_CARD_WORDS.frontNeeds
        : WALLET_CARD_WORDS.frontNeedsPlan,
      icon: Bell,
    },
  ];
  const backLines = [
    ...(isTracking
      ? [{ text: WALLET_CARD_WORDS.backCards, icon: CreditCard }]
      : []),
    { text: WALLET_CARD_WORDS.backAllMoney, icon: Wallet },
    { text: WALLET_CARD_WORDS.backOtherEnvelopes, icon: LayoutGrid },
    { text: WALLET_CARD_WORDS.backNextMoney, icon: CalendarDays },
    { text: WALLET_CARD_WORDS.backLink, icon: Link },
  ];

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
        <p className='text-lg font-medium text-pretty'>
          {isTracking ? WALLET_CARD_WORDS.intro : WALLET_CARD_WORDS.introPlan}
        </p>
        <ActionSection caption={WALLET_CARD_WORDS.frontCaption}>
          <ListCard lines={frontLines} />
          <p className='text-muted-foreground text-sm'>
            {WALLET_CARD_WORDS.changeFront}
          </p>
        </ActionSection>
        <ActionSection caption={WALLET_CARD_WORDS.backCaption}>
          <ListCard lines={backLines} />
          <p className='text-muted-foreground text-sm'>
            {WALLET_CARD_WORDS.updateTiming}
          </p>
        </ActionSection>
        <HelpTip
          title={WALLET_CARD_WORDS.privacyTitle}
          infoLabel={WALLET_CARD_WORDS.privacyLabel}
        >
          {WALLET_CARD_WORDS.privacy}
        </HelpTip>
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
