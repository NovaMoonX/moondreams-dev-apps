import { useState } from 'react';
import {
  CircleCheck,
  Clock,
  Landmark,
  ListChecks,
  SlidersHorizontal,
  Sun,
  XCircle,
} from 'lucide-react';

import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import FormSheet from '@/components/FormSheet';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { afterBackLayersClose } from '@/hooks/useBackHistory';
import { useNow } from '@/hooks/useNow';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCentsShort } from '@/utils/moneyUtils';
import BankBackedSheet from '@apps/runway/components/BankBackedSheet';
import BillsDueSheet from '@apps/runway/components/BillsDueSheet';
import CardMoveListSheet from '@apps/runway/components/CardMoveListSheet';
import CardSheets, {
  type OpenedCard,
} from '@apps/runway/components/CardSheets';
import HorizonPlanView from '@apps/runway/components/HorizonPlanView';
import MainAccountSheet from '@apps/runway/components/MainAccountSheet';
import TrackInviteSheet from '@apps/runway/components/TrackInviteSheet';
import {
  HOME_CARD_WORDS,
  HORIZON_WORDS,
  SET_AMOUNTS_WORDS,
} from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { findDepositDays } from '@apps/runway/engine/matching';
import { getOfferedDayKeys } from '@apps/runway/utils/missedPay';
import BillForm from '@apps/runway/forms/BillForm';
import EnvelopeForm from '@apps/runway/forms/EnvelopeForm';
import GoalForm from '@apps/runway/forms/GoalForm';
import HorizonForm, { type HorizonSeed } from '@apps/runway/forms/HorizonForm';
import PurchaseForm from '@apps/runway/forms/PurchaseForm';
import { useShortfallMove } from '@apps/runway/hooks/useShortfallMove';
import EmailOverdueScreen from '@apps/runway/screens/home/EmailOverdueScreen';
import HeldInPromptScreen from '@apps/runway/screens/link/HeldInPromptScreen';
import EmailPurchasesScreen from '@apps/runway/screens/plan/EmailPurchasesScreen';
import CoverFromSheet from '@apps/runway/components/CoverFromSheet';
import MoneyInSheet from '@apps/runway/components/MoneyInSheet';
import NotArrivedView from '@apps/runway/screens/days/NotArrivedView';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import {
  selectAccounts,
  selectAllCards,
  selectGoals,
  selectDepositDays,
  selectLinkWaiting,
  selectListedDays,
  selectMainAccountId,
  selectResolvedPlan,
} from '@apps/runway/store/selectors/runwaySelectors';
import { HOME_CARD_ICONS } from '@apps/runway/screens/home/homeCardIcons';
import type { HomeCard, HomeCardAction } from '@apps/runway/utils/homeCards';
import PlaceSheet from '@apps/runway/components/PlaceSheet';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';

interface SheetProps {
  onClose: () => void;
}

function LatePaySheet({
  dayKey,
  onClose,
  onRunningLate,
}: SheetProps & { dayKey: string; onRunningLate: () => void }) {
  const { openDay } = useRunwayUrlState();
  const today = todayAsUtcDate(useNow(60_000));
  const day = useAppSelector((state) =>
    selectListedDays(state, today).open.find(
      (entry) => entry.dayKey === dayKey,
    ),
  );
  const isLink = useAppSelector((state) => selectLevel(state) === 'link');
  const [isNever, setIsNever] = useState(false);
  const mainAccountId = useAppSelector(selectMainAccountId);
  const purchases = useAppSelector((state) => state.runway.purchases);
  const waiting = useAppSelector(selectLinkWaiting);
  const depositDays = useAppSelector((state) =>
    selectDepositDays(state, today),
  );
  const matches = findDepositDays(waiting, depositDays, purchases);
  const elsewhere = waiting.find(
    (deposit) =>
      deposit.accountId !== null &&
      deposit.accountId !== mainAccountId &&
      getOfferedDayKeys(matches, deposit.id).includes(dayKey),
  );
  const [shownDepositId, setShownDepositId] = useState<string | null>(null);
  const shownDeposit = purchases.find(
    (purchase) => purchase.id === shownDepositId,
  );
  if (shownDeposit) {
    return <MoneyInSheet purchase={shownDeposit} onClose={onClose} />;
  }
  if (!day) return null;
  if (isNever) {
    return (
      <NotArrivedView
        day={day}
        isOverlay
        onClose={onClose}
        onBack={() => setIsNever(false)}
      />
    );
  }

  const openPay = () => {
    onClose();
    void openDay(dayKey);
  };
  return (
    <FormSheet
      isOpen
      isDrawerWhenShort
      title={HOME_CARD_WORDS.lateSheetTitle(formatDateOrdinalUTC(day.on))}
      onClose={onClose}
    >
      <div className='space-y-3 pb-2'>
        <p className='text-muted-foreground text-sm'>
          {HOME_CARD_WORDS.lateSheetLine}
        </p>
        <ActionGroup isRoomy>
          <ActionRow
            isGrouped
            isRoomy
            hasChevron
            icon={<CircleCheck />}
            label={HOME_CARD_WORDS.lateCame}
            subtitle={HOME_CARD_WORDS.lateCameSub}
            onClick={openPay}
          />
          {isLink && elsewhere && (
            <ActionRow
              isGrouped
              isRoomy
              hasChevron
              icon={<Landmark />}
              label={HOME_CARD_WORDS.lateOtherAccount}
              subtitle={HOME_CARD_WORDS.lateOtherAccountSub}
              onClick={() => setShownDepositId(elsewhere.id)}
            />
          )}
          <ActionRow
            isGrouped
            isRoomy
            icon={<Clock />}
            label={HOME_CARD_WORDS.lateRunning}
            subtitle={HOME_CARD_WORDS.lateRunningSub}
            onClick={onRunningLate}
          />
          <ActionRow
            isGrouped
            isRoomy
            icon={<XCircle />}
            label={HOME_CARD_WORDS.lateNever}
            subtitle={HOME_CARD_WORDS.lateNeverSub}
            hasChevron
            onClick={() => setIsNever(true)}
          />
        </ActionGroup>
      </div>
    </FormSheet>
  );
}

function CoverSheet({
  action,
  onClose,
}: SheetProps & {
  action: Extract<HomeCardAction, { door: 'cover' }>;
}) {
  const { addToast } = useToast();
  const { openFixes } = useRunwayUrlState();
  const { isHidden } = useValuesHidden();
  const coverShortfall = useShortfallMove();
  const [isBusy, setIsBusy] = useState(false);
  const [isSetting, setIsSetting] = useState(false);

  const cover = async () => {
    if (isBusy) return;
    setIsBusy(true);
    try {
      const undo = await coverShortfall(
        action.itemId,
        action.cents,
        action.name,
      );
      addToast({
        title: HOME_CARD_WORDS.covered(action.name),
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: { label: HOME_CARD_WORDS.undo, onClick: () => void undo() },
      });
      onClose();
    } catch (error) {
      console.error('Covering a shortfall failed', error);
      addToast({
        title: getErrorMessage(error, HOME_CARD_WORDS.failed),
        type: 'error',
      });
      setIsBusy(false);
    }
  };

  if (isSetting) {
    return (
      <CoverFromSheet
        isSettingFirst
        target={{
          id: action.itemId,
          name: action.name,
          cents: action.cents,
        }}
        onBack={() => setIsSetting(false)}
        onClose={onClose}
      />
    );
  }

  return (
    <FormSheet
      isOpen
      isDrawerWhenShort
      title={HOME_CARD_WORDS.coverTitle(action.name)}
      onClose={onClose}
      actions={<ValuesEyeButton />}
    >
      <div className='pb-2'>
        <ActionGroup isRoomy>
          <ActionRow
            isGrouped
            isRoomy
            icon={<Sun />}
            label={HOME_CARD_WORDS.coverAction(
              isHidden ? null : formatCentsShort(action.cents),
            )}
            isDisabled={isBusy}
            onClick={() => void cover()}
          />
          <ActionRow
            isGrouped
            isRoomy
            hasChevron
            icon={<SlidersHorizontal />}
            label={SET_AMOUNTS_WORDS.door}
            isDisabled={isBusy}
            onClick={() => setIsSetting(true)}
          />
          <ActionRow
            isGrouped
            isRoomy
            hasChevron
            icon={<ListChecks />}
            label={HOME_CARD_WORDS.coverOther}
            onClick={() => {
              onClose();
              void openFixes();
            }}
          />
        </ActionGroup>
      </div>
    </FormSheet>
  );
}

function MainAccountDoor({ onClose }: SheetProps) {
  const today = todayAsUtcDate(useNow(60_000));
  const namedIds = useAppSelector((state) => {
    const open = new Set(selectAccounts(state).map((account) => account.id));
    return selectResolvedPlan(state, today)
      .flatMap((source) =>
        source.payLines.map((line) => line.version.payload.accountId ?? null),
      )
      .filter((id): id is string => id !== null && open.has(id))
      .join(',');
  });
  const named = namedIds === '' ? [] : namedIds.split(',');
  const likelyId =
    Array.from(new Set(named)).sort(
      (a, b) =>
        named.filter((id) => id === b).length -
        named.filter((id) => id === a).length,
    )[0] ?? null;
  return (
    <MainAccountSheet firstId={likelyId} isAskedFromNudge onClose={onClose} />
  );
}

function HorizonNudgeSheet({
  goalId,
  onClose,
}: SheetProps & { goalId: string }) {
  const today = todayAsUtcDate(useNow(60_000));
  const [seed, setSeed] = useState<HorizonSeed | null>(null);
  const goal = useAppSelector((state) =>
    selectGoals(state, today).find(({ item }) => item.id === goalId),
  )?.version.payload;
  if (!goal) return null;
  return (
    <>
      <FormSheet
        isOpen
        isDrawerWhenShort
        onClose={onClose}
        title={goal.name}
        actions={<ValuesEyeButton />}
      >
        <HorizonPlanView
          source={{
            kind: 'goal',
            goalId,
            name: goal.name,
            emoji: goal.emoji,
            targetCents: goal.targetCents,
            targetDate: goal.targetDate,
          }}
          today={today}
          onBack={onClose}
          onNewEvent={setSeed}
          onClose={onClose}
        />
      </FormSheet>
      {seed !== null && (
        <HorizonForm
          isOpen
          title={HORIZON_WORDS.formTitle}
          seed={seed}
          onClose={() => setSeed(null)}
          onSaved={onClose}
        />
      )}
    </>
  );
}

function AddPickForm({
  action,
  onClose,
}: SheetProps & {
  action: Extract<HomeCardAction, { door: 'addPick' }>;
}) {
  const { name, priority, emoji, kind } = action;
  if (kind === 'bill') {
    return (
      <BillForm
        isOpen
        title={HOME_CARD_WORDS.addPick(name)}
        preset={{ name, priority, emoji, amountCents: null, dueOn: null }}
        onClose={onClose}
      />
    );
  }
  const Form = kind === 'envelope' ? EnvelopeForm : GoalForm;
  return (
    <Form
      isOpen
      title={HOME_CARD_WORDS.addPick(name)}
      preset={{ name, priority, emoji }}
      onClose={onClose}
    />
  );
}

interface HomeCardSheetsProps {
  /** The door waiting on a sheet; doors that only move the person elsewhere never reach here. */
  open: HomeCardAction | null;
  more: HomeCard[];
  onRun: (action: HomeCardAction) => void;
  onChange: (open: HomeCardAction | null) => void;
  onDismiss: (cardId: string) => void;
  /** Puts a card away for today, with an Undo. */
  onAskLater: (cardId: string) => void;
}

function HomeCardSheets({
  open,
  more,
  onRun,
  onChange,
  onDismiss,
  onAskLater,
}: HomeCardSheetsProps) {
  const cards = useAppSelector(selectAllCards);
  const [moved, setMoved] = useState<OpenedCard | null>(null);
  const close = () => onChange(null);
  const card: OpenedCard | null =
    open?.door === 'cardPay'
      ? { cardId: open.cardId, view: 'pay' }
      : open?.door === 'card'
        ? { cardId: open.cardId, view: 'menu' }
        : open?.door === 'cardMoves'
          ? { cardId: open.cardId, view: 'moves' }
          : moved;
  const changeCard = (next: OpenedCard | null) => {
    setMoved(next);
    if (
      open?.door === 'cardPay' ||
      open?.door === 'card' ||
      open?.door === 'cardMoves'
    ) {
      onChange(null);
    }
  };

  const getSheet = () => {
    if (open === null) return null;
    if (open.door === 'latePay') {
      return (
        <LatePaySheet
          dayKey={open.dayKey}
          onClose={close}
          onRunningLate={() => {
            onAskLater(open.cardId);
            close();
          }}
        />
      );
    }
    if (open.door === 'billsDue') return <BillsDueSheet onClose={close} />;
    if (open.door === 'coverFrom') {
      return (
        <CoverFromSheet
          target={{ id: open.itemId, name: open.name, cents: open.cents }}
          onClose={close}
        />
      );
    }
    if (open.door === 'cover') {
      return <CoverSheet action={open} onClose={close} />;
    }
    if (open.door === 'cardMoveList') {
      if (moved !== null) return null;
      return (
        <CardMoveListSheet
          onClose={close}
          onPick={(cardId) => {
            setMoved({ cardId, view: 'moves' });
          }}
        />
      );
    }
    if (open.door === 'emailSetup') {
      return <EmailPurchasesScreen onClose={close} />;
    }
    if (open.door === 'emailOverdue') {
      return <EmailOverdueScreen onClose={close} />;
    }
    if (open.door === 'mainAccount') {
      return <MainAccountDoor onClose={close} />;
    }
    if (open.door === 'holds') return <HeldInPromptScreen onClose={close} />;
    if (open.door === 'horizonNudge') {
      return <HorizonNudgeSheet goalId={open.goalId} onClose={close} />;
    }
    if (open.door === 'trackInvite') {
      return (
        <TrackInviteSheet
          onClose={close}
          onDismiss={() => onDismiss('trackInvite')}
        />
      );
    }
    if (open.door === 'place') {
      return (
        <PlaceSheet
          onClose={close}
          onSeeAll={() => {
            close();
            afterBackLayersClose(() => onRun({ door: 'needsHome' }));
          }}
        />
      );
    }
    if (open.door === 'bankBacked') return <BankBackedSheet onClose={close} />;
    if (open.door === 'addPick') {
      return <AddPickForm action={open} onClose={close} />;
    }
    if (open.door === 'draft' && open.kind === 'purchase') {
      return <PurchaseForm isOpen onClose={close} />;
    }
    if (open.door === 'more') {
      return (
        <FormSheet
          isOpen
          title={HOME_CARD_WORDS.moreEyebrow}
          onClose={close}
          actions={<ValuesEyeButton />}
        >
          <div className='pb-2' data-sensitive=''>
            <ActionGroup isRoomy>
              {more.map((entry) => {
                const Icon = HOME_CARD_ICONS[entry.icon];
                return (
                  <ActionRow
                    key={entry.id}
                    isGrouped
                    isRoomy
                    hasChevron
                    icon={<Icon />}
                    label={entry.title}
                    subtitle={entry.line === '' ? undefined : entry.line}
                    onClick={() => {
                      close();
                      onRun(entry.action);
                    }}
                  />
                );
              })}
            </ActionGroup>
          </div>
        </FormSheet>
      );
    }
    return null;
  };

  return (
    <>
      {getSheet()}
      <CardSheets cards={cards} open={card} onChange={changeCard} />
    </>
  );
}

export default HomeCardSheets;
