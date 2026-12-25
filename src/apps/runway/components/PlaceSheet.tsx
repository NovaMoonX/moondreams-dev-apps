import { useEffect, useState } from 'react';
import { Check, Ellipsis, List, ReceiptText, Split } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import BackHeading from '@/components/BackHeading';
import BehindTheScenesRow from '@/components/debug/BehindTheScenesRow';
import WhyList from '@/components/debug/WhyList';
import FormSheet from '@/components/FormSheet';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { store, useAppSelector } from '@/store';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import BillPickView from '@apps/runway/components/BillPickView';
import { EMAIL_WORDS } from '@apps/runway/components/emailWords';
import LeaveOutRow from '@apps/runway/components/LeaveOutRow';
import NeedsHomeAssign from '@apps/runway/components/NeedsHomeAssign';
import PairOffer from '@apps/runway/components/PairOffer';
import SameAsOffer from '@apps/runway/components/SameAsOffer';
import SheetHead from '@apps/runway/components/SheetHead';
import {
  AUTO_PAY_WORDS,
  NEEDS_HOME_WORDS,
  PLACE_WORDS,
} from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { wouldRulePlace } from '@apps/runway/engine/rules';
import { useBillChoices } from '@apps/runway/hooks/useAutoPay';
import { useSameAsOffered } from '@apps/runway/hooks/useSameAsOffered';
import PurchaseForm from '@apps/runway/forms/PurchaseForm';
import { useReceiptImages } from '@apps/runway/hooks/useReceiptImages';
import {
  selectEnvelopes,
  selectItemLooks,
  selectNeedsHomeSections,
  selectRules,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { OpenPurchase } from '@apps/runway/types';
import { rankLikelyEnvelopes } from '@apps/runway/utils/likelyEnvelopes';
import {
  getPaidWithName,
  getPurchaseTitle,
} from '@apps/runway/utils/purchaseText';

const getPlaceable = (sections: ReturnType<typeof selectNeedsHomeSections>) => [
  ...sections.charges,
  ...sections.maybeTwice,
];

interface PlaceSheetProps {
  onClose: () => void;
  onSeeAll: () => void;
}

// Walks the list as it stood when opened, so a charge arriving meanwhile never shifts the step.
function PlaceSheet({ onClose, onSeeAll }: PlaceSheetProps) {
  const today = todayAsUtcDate();
  const sections = useAppSelector((state) =>
    selectNeedsHomeSections(state, today),
  );
  const [queue] = useState(() => getPlaceable(sections));
  const [at, setAt] = useState(0);
  // Undo of any kind brings a purchase back to the list: the walk returns to its step.
  useEffect(() => {
    const gone = new Set<string>();
    return store.subscribe(() => {
      const waiting = new Set(
        getPlaceable(selectNeedsHomeSections(store.getState(), today)).map(
          (entry) => entry.id,
        ),
      );
      queue.forEach(({ id }, index) => {
        if (!waiting.has(id)) gone.add(id);
        else if (gone.delete(id)) setAt((shown) => Math.min(shown, index));
      });
    });
  }, [queue, today]);
  const live = getPlaceable(sections);
  const current = queue[at];
  const purchase = current
    ? (live.find((entry) => entry.id === current.id) ?? current)
    : null;

  const findNext = (entries: readonly OpenPurchase[]) => {
    const waiting = new Set(entries.map((entry) => entry.id));
    const next = queue.findIndex(
      (entry, index) => index > at && waiting.has(entry.id),
    );
    return next === -1 ? queue.length : next;
  };
  // Read at the moment of moving on, so one just placed or placed elsewhere is never offered.
  const advance = () =>
    setAt(
      findNext(getPlaceable(selectNeedsHomeSections(store.getState(), today))),
    );

  if (purchase === null) {
    const otherCount = sections.moves.length + sections.moneyIn.length;
    const hasDouble = live.some((entry) => !entry.needsHome);
    return (
      <FormSheet
        isOpen
        isDrawerWhenShort
        onClose={onClose}
        title={PLACE_WORDS.doneTitle}
      >
        <div className='space-y-4 pb-4 text-center'>
          <span
            className='bg-success/15 text-success mx-auto grid size-14 place-items-center rounded-full'
            aria-hidden='true'
          >
            <Check className='h-7 w-7' />
          </span>
          <div className='space-y-1' role='status'>
            <p className='text-2xl font-semibold'>
              {live.length === 0
                ? PLACE_WORDS.allPlaced
                : PLACE_WORDS.stillWaiting(live.length)}
            </p>
            <p className='text-muted-foreground text-sm'>
              {live.length === 0
                ? PLACE_WORDS.allPlacedSub(queue.length)
                : hasDouble
                  ? PLACE_WORDS.stillWaitingAnySub
                  : PLACE_WORDS.stillWaitingSub}
            </p>
            {otherCount > 0 && (
              <p className='text-muted-foreground text-sm'>
                {PLACE_WORDS.otherLeft(otherCount)}
              </p>
            )}
          </div>
          <Button
            type='button'
            className='w-full'
            onClick={otherCount > 0 ? onSeeAll : onClose}
          >
            {otherCount > 0 ? PLACE_WORDS.seeRest : PLACE_WORDS.done}
          </Button>
        </div>
      </FormSheet>
    );
  }

  return (
    <PlaceStep
      key={purchase.id}
      purchase={purchase}
      title={PLACE_WORDS.title(at + 1, queue.length)}
      isWaiting={live.some((entry) => entry.id === purchase.id)}
      hasNext={findNext(live) < queue.length}
      onDone={advance}
      onClose={onClose}
      onSeeAll={onSeeAll}
    />
  );
}

interface PlaceStepProps {
  purchase: OpenPurchase;
  title: string;
  isWaiting: boolean;
  hasNext: boolean;
  onDone: () => void;
  onClose: () => void;
  onSeeAll: () => void;
}

function PlaceStep({
  purchase,
  title,
  isWaiting,
  hasNext,
  onDone,
  onClose,
  onSeeAll,
}: PlaceStepProps) {
  const looks = useAppSelector(selectItemLooks);
  const accounts = useAppSelector((state) => state.runway.accounts);
  const cards = useAppSelector((state) => state.runway.cards);
  const offered = useSameAsOffered(purchase, true);
  const billChoices = useBillChoices(purchase);
  const { isHidden } = useValuesHidden();
  const [view, setView] = useState<'place' | 'more' | 'bill' | 'why'>('place');
  const [isOpened, setIsOpened] = useState(false);
  // A write made here takes the purchase off the list before it moves on, which is not "placed elsewhere".
  const [hasStarted, setHasStarted] = useState(false);
  const start = () => setHasStarted(true);
  const receipts = useReceiptImages(purchase.id);
  const nameOf = (envelopeId: string) =>
    looks.get(envelopeId)?.name ?? 'An envelope';
  const name = getPurchaseTitle(purchase, nameOf, isHidden);
  const source =
    getPaidWithName(purchase, cards, accounts) ??
    (purchase.source === 'email'
      ? EMAIL_WORDS.fromEmail
      : PLACE_WORDS.fromBank);
  const day = formatDateOrdinalUTC(purchase.date);
  const canBeBill = purchase.needsHome && billChoices.length > 0;

  // Placed from its form: move on once it is no longer waiting.
  const closePurchase = () => {
    setIsOpened(false);
    const state = store.getState();
    const isStillWaiting = getPlaceable(
      selectNeedsHomeSections(state, todayAsUtcDate()),
    ).some((entry) => entry.id === purchase.id);
    if (!isStillWaiting) onDone();
  };

  const more = (
    <ActionRow
      hasChevron
      icon={<Ellipsis />}
      label={PLACE_WORDS.more}
      subtitle={canBeBill ? PLACE_WORDS.moreBillSub : PLACE_WORDS.moreSub}
      onClick={() => setView('more')}
    />
  );

  const skipAndMore = (
    <>
      <Button
        type='button'
        variant='tertiary'
        className='w-full'
        onClick={onDone}
      >
        {PLACE_WORDS.skip}
      </Button>
      {more}
    </>
  );

  const getQuestion = () => {
    if (!purchase.needsHome) {
      return (
        <>
          <SameAsOffer
            isLikelyOnly
            purchase={purchase}
            onStart={start}
            onDone={onDone}
            onDeclined={onDone}
          />
          {skipAndMore}
        </>
      );
    }
    if (offered.length > 0) {
      return (
        <>
          <SameAsOffer
            isLikelyOnly
            purchase={purchase}
            onStart={start}
            onDone={onDone}
          />
          {skipAndMore}
        </>
      );
    }
    return (
      <PairOffer
        purchase={purchase}
        onStart={start}
        onDone={onDone}
        after={skipAndMore}
      >
        {(moveDoor) => (
          <NeedsHomeAssign
            purchase={purchase}
            onStart={start}
            onDone={onDone}
            step={{ onSkip: onDone, more }}
            moveDoor={moveDoor}
          />
        )}
      </PairOffer>
    );
  };

  return (
    <>
      <FormSheet
        isOpen
        isDrawerWhenShort
        onClose={onClose}
        title={title}
        actions={<ValuesEyeButton />}
      >
        <div className='space-y-4 pb-4'>
          {/* Kept mounted while another view shows, so the picked envelope and switch stay. */}
          <div className='space-y-4' hidden={view !== 'place'}>
            <SheetHead
              label={name}
              figure={formatCents(purchase.amountCents)}
              fact={PLACE_WORDS.fact(source, day)}
            />
            {isWaiting || hasStarted || isOpened ? (
              getQuestion()
            ) : (
              <>
                <p className='text-center text-sm font-medium' role='status'>
                  {PLACE_WORDS.gone}
                </p>
                <Button type='button' className='w-full' onClick={onDone}>
                  {hasNext ? PLACE_WORDS.nextOne : PLACE_WORDS.done}
                </Button>
              </>
            )}
          </div>
          {view === 'more' && (
            <>
              <BackHeading
                title={PLACE_WORDS.more}
                onBack={() => setView('place')}
              />
              <ActionGroup isRoomy>
                {canBeBill && (
                  <ActionRow
                    isGrouped
                    isRoomy
                    hasChevron
                    icon={<ReceiptText />}
                    label={AUTO_PAY_WORDS.itsABill}
                    subtitle={AUTO_PAY_WORDS.itsABillSub}
                    onClick={() => setView('bill')}
                  />
                )}
                {purchase.needsHome && purchase.amountCents > 0 && (
                  <LeaveOutRow
                    isKeepFree
                    purchase={purchase}
                    onStart={start}
                    onDone={onDone}
                  />
                )}
                <ActionRow
                  isGrouped
                  isRoomy
                  hasChevron
                  icon={<Split />}
                  label={NEEDS_HOME_WORDS.moreOptions}
                  subtitle={PLACE_WORDS.splitSub}
                  onClick={() => setIsOpened(true)}
                />
                <ActionRow
                  isGrouped
                  isRoomy
                  hasChevron
                  icon={<List />}
                  label={PLACE_WORDS.seeAll}
                  subtitle={PLACE_WORDS.seeAllSub}
                  onClick={onSeeAll}
                />
              </ActionGroup>
              <BehindTheScenesRow onClick={() => setView('why')} />
            </>
          )}
          {view === 'bill' && (
            <BillPickView
              purchase={purchase}
              onBack={() => setView('more')}
              onStart={start}
              onDone={onDone}
            />
          )}
          {view === 'why' && (
            <>
              <BackHeading
                title={PLACE_WORDS.whyTitle}
                onBack={() => setView('more')}
              />
              <PlaceWhy purchase={purchase} />
            </>
          )}
        </div>
      </FormSheet>
      {isOpened && (
        <PurchaseForm
          isOpen
          editing={purchase}
          isCountedAlready={purchase.needsHome}
          heldReceiptCount={
            receipts.status === 'loaded' ? receipts.images.length : 0
          }
          onClose={closePurchase}
          onCancel={closePurchase}
        />
      )}
    </>
  );
}

function PlaceWhy({ purchase }: { purchase: OpenPurchase }) {
  const today = todayAsUtcDate();
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const history = useAppSelector((state) => state.runway.purchases);
  const rules = useAppSelector(selectRules);
  const looks = useAppSelector(selectItemLooks);
  const ids = envelopes.map(({ item }) => item.id);
  const used = rankLikelyEnvelopes(purchase.merchant, history, ids, ids.length);
  const held = wouldRulePlace(purchase, rules, new Set(ids), new Set());
  const first = held?.target ?? used[0] ?? null;
  const items = [...used, ...ids.filter((id) => !used.includes(id))].map(
    (id) => ({
      id,
      label: looks.get(id)?.name ?? 'An envelope',
      detail:
        id === held?.target
          ? PLACE_WORDS.whyHeld
          : used.includes(id)
            ? PLACE_WORDS.whyUsed(used.indexOf(id) + 1)
            : PLACE_WORDS.whyNoUse,
      isChosen: id === first,
    }),
  );
  return <WhyList rule={PLACE_WORDS.whyRule} items={items} />;
}

export default PlaceSheet;
