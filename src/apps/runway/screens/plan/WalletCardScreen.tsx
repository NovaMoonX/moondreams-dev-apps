import { useEffect, useState, type ReactNode } from 'react';

import { LoaderCircle, Wallet } from 'lucide-react';
import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useActionModal } from '@moondreamsdev/dreamer-ui/hooks';

import ActionRow from '@/components/ActionRow';
import AppLogo from '@/components/AppLogo';
import DebugDetails from '@/components/DebugDetails';
import InlineNotice from '@/components/InlineNotice';
import ModalFooterActions from '@/components/ModalFooterActions';
import SegmentedControl from '@/components/SegmentedControl';
import SensitiveValue from '@/components/SensitiveValue';
import Subview from '@/components/Subview';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import {
  WalletPassBack,
  WalletPassFront,
} from '@/components/WalletPassPreview';
import { useNow } from '@/hooks/useNow';
import { useSteadyBusy } from '@/hooks/useSteadyBusy';
import { useWaitUntilShown } from '@/hooks/useWaitUntilShown';
import { useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import { CARD_DUE_WARN_DAYS, WALLET_CARD_WORDS } from '@apps/runway/constants';
import { MaskedText } from '@apps/runway/components/MaskedText';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { getDueCards } from '@apps/runway/engine/cards';
import { isTrackingLevel } from '@apps/runway/engine/level';
import { getListedCards } from '@apps/runway/engine/moveTick';
import { getWalletCardName } from '@apps/runway/engine/needsYou';
import {
  describeNeedWhen,
  getWalletAccountLines,
  getWalletCardLines,
} from '@apps/runway/engine/walletLines';
import { useDueBillEntries } from '@apps/runway/hooks/useDueBillEntries';
import { useHomePins } from '@apps/runway/hooks/useHomePins';
import { useLiveEmojiResolver } from '@apps/runway/hooks/useItemEmoji';
import { useDeferredLookahead } from '@apps/runway/useDeferredLookahead';
import {
  addWalletCard,
  removeWalletCard,
} from '@apps/runway/store/actions/walletActions';
import {
  selectBankDueByCard,
  selectCardsWithBankDue,
} from '@apps/runway/store/selectors/cardStatementSelectors';
import {
  selectBalances,
  selectFreeToSpend,
} from '@apps/runway/store/selectors/billCoverSelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import {
  selectAccounts,
  selectAllCards,
  selectEnvelopes,
  selectIsLedgerReady,
} from '@apps/runway/store/selectors/runwaySelectors';

const CARD_WAIT_MS = 10_000;
const MAX_FRONT_ROWS = 4;
const MAX_NEEDS = 3;
const MAX_OTHER_ENVELOPES = 8;
const MAX_PAY_LINKS = 5;

const asLines = (lines: readonly ReactNode[]) =>
  lines.map((line, index) => (
    <span key={index} className='block'>
      {line}
    </span>
  ));

// The card drops whole-dollar cents, as Google shows it.
const short = (cents: number) => formatCents(cents).replace(/\.00(?=\D*$)/, '');

const withMore = (lines: readonly string[], max: number) =>
  lines.length > max
    ? [...lines.slice(0, max), WALLET_CARD_WORDS.andMore(lines.length - max)]
    : [...lines];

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
  const [side, setSide] = useState<'front' | 'back'>('front');
  const balances = useAppSelector(selectBalances);
  const freeToSpendCents = useAppSelector(selectFreeToSpend);
  const isLedgerReady = useAppSelector(selectIsLedgerReady);
  const lookahead = useDeferredLookahead(today, isLedgerReady);
  const dueBills = useDueBillEntries(lookahead, today);
  const allCards = useAppSelector(selectAllCards);
  const bankDueCards = useAppSelector(selectCardsWithBankDue);
  const bankDue = useAppSelector(selectBankDueByCard);
  const moves = useAppSelector((state) => state.runway.moves);
  const startDate = useAppSelector(
    (state) => state.runway.plan?.startDate ?? 0,
  );
  const cardStatements = useAppSelector((state) => state.runway.cardStatements);
  const links = useAppSelector((state) => state.runway.links);
  const accounts = useAppSelector(selectAccounts);
  const getEmoji = useLiveEmojiResolver();

  const envelopeFigure = (cents: number) =>
    isTracking && cents < 0
      ? WALLET_CARD_WORDS.over(short(-cents))
      : short(cents);
  const toEntry = ({ item, version }: (typeof envelopes)[number]) => ({
    id: item.id,
    name: version.payload.name,
    label:
      `${getEmoji(version.payload.emoji, version.payload.groupId) ?? ''} ${version.payload.name}`.trim(),
    figure: envelopeFigure(balances.assignedByItem[item.id] ?? 0),
  });
  const pinned = pins.flatMap((id) => {
    const entry = envelopes.find(({ item }) => item.id === id);
    return entry ? [toEntry(entry)] : [];
  });
  const others = envelopes
    .filter(({ item }) => !pins.includes(item.id))
    .map(toEntry);

  const dueCards =
    isTracking && isLedgerReady
      ? getDueCards(
          getListedCards(bankDueCards, balances.reserveByCard),
          balances.reserveByCard,
          moves,
          today,
          CARD_DUE_WARN_DAYS,
          startDate,
          bankDue,
        )
      : [];
  const needs = [
    ...dueBills.map((due) => ({
      name: due.name,
      dueOn: due.dueOn,
      isOverdue: due.isOverdue,
    })),
    ...dueCards.map((due) => ({
      name: getWalletCardName(
        due.card,
        allCards.filter((card) => card.archivedAt === null),
      ),
      dueOn: due.dueOn,
      isOverdue: due.isPastDue,
    })),
  ].sort((a, b) => a.dueOn - b.dueOn);
  const needLine = (need: (typeof needs)[number]) =>
    `${need.name} ${describeNeedWhen(need.dueOn, today, need.isOverdue)}`;
  const needsText = withMore(needs.map(needLine), MAX_NEEDS).join(' · ');

  const cardLines = isTracking
    ? getWalletCardLines({
        cards: allCards,
        reserveByCard: balances.reserveByCard,
        runway: { cardStatements, links },
        today,
      })
    : [];
  const accountLines = getWalletAccountLines(accounts);
  const backSections = [
    {
      header: WALLET_CARD_WORDS.otherEnvelopes,
      lines: withMore(
        others.map(({ name, figure }) => `${name} · ${figure}`),
        MAX_OTHER_ENVELOPES,
      ),
    },
    {
      header: WALLET_CARD_WORDS.cards,
      lines: cardLines.map((card) =>
        WALLET_CARD_WORDS.cardLine(
          card.name,
          short(card.owedCents),
          card.dueOn === null ? null : formatDateOrdinalUTC(card.dueOn),
        ),
      ),
    },
    {
      header: WALLET_CARD_WORDS.accounts,
      lines: accountLines.map(
        (account) => `${account.name} · ${short(account.cents)}`,
      ),
    },
    {
      header: WALLET_CARD_WORDS.allMoney,
      lines: [formatCents(balances.moneyOnHandCents)],
    },
  ]
    .filter(({ lines }) => lines.length > 0)
    .map(({ header, lines }) => ({
      header,
      body: asLines(lines.map((line) => <MaskedText>{line}</MaskedText>)),
    }));
  const backLinks = [
    ...needs
      .slice(0, MAX_PAY_LINKS)
      .map(({ name }) => WALLET_CARD_WORDS.payLink(name)),
    ...(isTracking ? [WALLET_CARD_WORDS.recentPurchases] : []),
    WALLET_CARD_WORDS.freeToSpend,
    ...pinned.map(({ name }) => name),
    WALLET_CARD_WORDS.openRunway,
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
    <Subview
      overlay
      title={WALLET_CARD_WORDS.rowLabel}
      onClose={onClose}
      headerAction={<ValuesEyeButton />}
    >
      <div className='space-y-4'>
        <p className='text-muted-foreground text-sm'>
          {WALLET_CARD_WORDS.intro}
        </p>
        <div className='space-y-3'>
          <div className='flex justify-center'>
            <SegmentedControl
              isCompact
              label={WALLET_CARD_WORDS.switchLabel}
              options={[
                { value: 'front', label: WALLET_CARD_WORDS.front },
                { value: 'back', label: WALLET_CARD_WORDS.back },
              ]}
              value={side}
              onChange={setSide}
            />
          </div>
          {side === 'front' ? (
            <WalletPassFront
              color={WALLET_CARD_WORDS.color}
              logo={<AppLogo appId='runway' className='size-8' />}
              title={WALLET_CARD_WORDS.title}
              subheader={WALLET_CARD_WORDS.freeToSpend}
              header={
                <SensitiveValue>
                  {freeToSpendCents < 0
                    ? WALLET_CARD_WORDS.overBy(formatCents(-freeToSpendCents))
                    : formatCents(freeToSpendCents)}
                </SensitiveValue>
              }
              rows={pinned
                .slice(0, MAX_FRONT_ROWS)
                .map(({ label, figure }) => ({
                  label,
                  value: <SensitiveValue>{figure}</SensitiveValue>,
                }))}
              detail={
                needs.length > 0
                  ? { label: WALLET_CARD_WORDS.needsYou, value: needsText }
                  : null
              }
              footer={WALLET_CARD_WORDS.frontFooter}
            />
          ) : (
            <WalletPassBack sections={backSections} links={backLinks} />
          )}
          {side === 'front' && (
            <p className='text-muted-foreground text-center text-sm'>
              {pinned.length === 0
                ? WALLET_CARD_WORDS.noPins
                : WALLET_CARD_WORDS.changeFront}
            </p>
          )}
        </div>
        <InlineNotice tone='info'>{WALLET_CARD_WORDS.privacy}</InlineNotice>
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
