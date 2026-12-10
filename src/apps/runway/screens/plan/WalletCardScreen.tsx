import { useEffect, useState, type ReactNode } from 'react';

import { LoaderCircle, Wallet } from 'lucide-react';
import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useActionModal } from '@moondreamsdev/dreamer-ui/hooks';

import ActionRow from '@/components/ActionRow';
import AppLogo from '@/components/AppLogo';
import DebugDetails from '@/components/DebugDetails';
import HelpTip from '@/components/HelpTip';
import ModalFooterActions from '@/components/ModalFooterActions';
import SegmentedControl from '@/components/SegmentedControl';
import SensitiveValue from '@/components/SensitiveValue';
import { useValuesHidden } from '@/hooks/useValuesHidden';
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
import { formatCents } from '@/utils/moneyUtils';
import { CARD_DUE_WARN_DAYS, WALLET_CARD_WORDS } from '@apps/runway/constants';
import { MaskedText } from '@apps/runway/components/MaskedText';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { getFreeToSpendFigure } from '@apps/runway/engine/balances';
import { getDueCards } from '@apps/runway/engine/cards';
import { isTrackingLevel } from '@apps/runway/engine/level';
import { getListedCards } from '@apps/runway/engine/moveTick';
import { getWalletCardName } from '@apps/runway/engine/needsYou';
import { effectiveStance, pick } from '@apps/runway/engine/stance';
import {
  countNewPurchases,
  describeWalletCard,
  MAX_PINNED,
  WALLET_SUBHEADER,
  type WalletCardNeed,
} from '@apps/runway/engine/walletCardText';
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
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import { selectBankBacking } from '@apps/runway/store/selectors/balanceSelectors';
import { selectAllPurchases } from '@apps/runway/store/selectors/emailSelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import {
  selectAccounts,
  selectAllCards,
  selectComingDays,
  selectEnvelopes,
  selectIsLedgerReady,
  selectStance,
} from '@apps/runway/store/selectors/runwaySelectors';

const CARD_WAIT_MS = 10_000;

const asLines = (lines: readonly ReactNode[]) =>
  lines.map((line, index) => (
    <span key={index} className='block'>
      {line}
    </span>
  ));

interface WalletCardScreenProps {
  onClose: () => void;
}

/** What the Google Wallet card shows and its switch: adding it opens Google's save page, turning it off blanks it. */
function WalletCardScreen({ onClose }: WalletCardScreenProps) {
  const { confirm } = useActionModal();
  const now = useNow(60_000);
  const today = todayAsUtcDate(now);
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
  const isBacked = useAppSelector(selectBankBacking).isBacked;
  const stance = useAppSelector(selectStance);
  const comingDays = useAppSelector((state) => selectComingDays(state, today));
  const purchases = useAppSelector(selectAllPurchases);
  const spendSeenAt = useAppSelector(
    (state) => state.runway.plan?.spendSeenAt ?? null,
  );
  const getEmoji = useLiveEmojiResolver();

  const toEntry = ({ item, version }: (typeof envelopes)[number]) => ({
    id: item.id,
    name: version.payload.name,
    emoji: getEmoji(version.payload.emoji, version.payload.groupId) ?? null,
    cents: balances.assignedByItem[item.id] ?? 0,
  });
  const shownPins = Array.from(new Set(pins)).slice(0, MAX_PINNED);
  const pinned = shownPins.flatMap((id) => {
    const entry = envelopes.find(({ item }) => item.id === id);
    return entry ? [toEntry(entry)] : [];
  });
  const others = envelopes
    .filter(({ item }) => !shownPins.includes(item.id))
    .map(toEntry);

  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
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
          zone,
        )
      : [];
  const needs = [
    ...dueBills.map((due): WalletCardNeed => ({
      kind: 'bill',
      id: due.billId,
      name: due.name,
      when: describeNeedWhen(due.dueOn, today, due.isOverdue),
    })),
    ...dueCards.map((due): WalletCardNeed => ({
      kind: 'card',
      id: due.card.id,
      name: getWalletCardName(due.card, allCards),
      when: describeNeedWhen(due.dueOn, today, due.isPastDue),
    })),
  ];
  const [next] = comingDays.filter(({ on }) => on >= today);

  const { isHidden } = useValuesHidden();
  const freeToSpend = getFreeToSpendFigure(balances);
  const isFreeKnown = freeToSpend.kind !== 'unknown';
  const card = describeWalletCard({
    currency: 'USD',
    zone,
    now,
    isTracking,
    freeToSpend,
    moneyOnHandCents: balances.moneyOnHandCents,
    isBacked,
    pinned,
    others,
    newPurchases: countNewPurchases(purchases, spendSeenAt),
    needs,
    cards: isTracking
      ? getWalletCardLines({
          cards: allCards,
          reserveByCard: balances.reserveByCard,
          runway: { cardStatements, links },
          today,
          dueOnByCard: Object.fromEntries(
            dueCards.map((due) => [due.card.id, due.dueOn]),
          ),
        })
      : [],
    accounts: getWalletAccountLines(accounts),
    nextIncome: next
      ? {
          on: next.on,
          lowCents: next.amount.lowCents,
          highCents: next.amount.highCents,
          pickedCents: pick(
            effectiveStance(stance, next.stanceOverride),
            next.amount,
            'income',
          ),
        }
      : null,
    formatAmount: formatCents,
  });
  const backSections = card.sections.map(({ header, body }) => ({
    header,
    body: asLines(
      body.split('\n').map((line) => <MaskedText>{line}</MaskedText>),
    ),
  }));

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
                {
                  value: 'front',
                  label: WALLET_CARD_WORDS.front,
                  ariaLabel: WALLET_CARD_WORDS.frontLabel,
                },
                {
                  value: 'back',
                  label: WALLET_CARD_WORDS.back,
                  ariaLabel: WALLET_CARD_WORDS.backLabel,
                },
              ]}
              value={side}
              onChange={setSide}
            />
          </div>
          {side === 'front' ? (
            <WalletPassFront
              color={WALLET_CARD_WORDS.color}
              logo={<AppLogo appId='runway' className='size-8' />}
              title={card.title}
              subheader={isHidden ? WALLET_SUBHEADER : card.subheader}
              header={
                isFreeKnown ? (
                  <SensitiveValue>{card.header}</SensitiveValue>
                ) : (
                  card.header
                )
              }
              rows={card.rows.map(({ label, value }) => ({
                label,
                value: <SensitiveValue>{value}</SensitiveValue>,
              }))}
              detail={
                card.detail
                  ? { label: card.detail.label, value: card.detail.value }
                  : null
              }
              footer={card.footer}
            />
          ) : (
            <WalletPassBack
              sections={backSections}
              links={card.links.map(({ label }) => label)}
            />
          )}
        </div>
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
