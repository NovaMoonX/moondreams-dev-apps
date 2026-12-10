import { useState } from 'react';
import {
  Archive,
  ArrowLeftRight,
  Landmark,
  ListChecks,
  Pencil,
  Route,
  TriangleAlert,
  Wallet,
} from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import AppCheckbox from '@/components/AppCheckbox';
import { useActionModal, useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import AmountHero from '@/components/AmountHero';
import BackHeading from '@/components/BackHeading';
import FormSheet from '@/components/FormSheet';
import HelpTip from '@/components/HelpTip';
import InlineNotice from '@/components/InlineNotice';
import ModalFooterActions from '@/components/ModalFooterActions';
import SearchInput from '@/components/SearchInput';
import ShowMoreButton from '@/components/ShowMoreButton';
import SectionDivider from '@/components/SectionDivider';
import SensitiveValue from '@/components/SensitiveValue';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { useAuth } from '@/hooks/useAuth';
import { useNow } from '@/hooks/useNow';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatDateOrdinal, formatDateOrdinalUTC } from '@/utils/formatUtils';
import {
  centsToInputValue,
  formatCents,
  parseMoneyToCents,
} from '@/utils/moneyUtils';
import ItemBadge from '@apps/runway/components/ItemBadge';
import MemoriesSheet from '@apps/runway/components/MemoriesSheet';
import NeedsALookRow from '@apps/runway/components/NeedsALookRow';
import { ActionSection } from '@apps/runway/components/ActionSection';
import { useHoldsUndo } from '@apps/runway/hooks/useHoldsUndo';
import LinkToBankRow from '@apps/runway/components/LinkToBankRow';
import { useLinkedFact } from '@apps/runway/hooks/useLinkedFact';
import { useBankSharing } from '@apps/runway/hooks/useBankSharing';
import { BankDataDebug } from '@apps/runway/components/BankDebugSheets';
import NotSharedNotice from '@apps/runway/components/NotSharedNotice';
import SheetHead from '@apps/runway/components/SheetHead';
import LinkBankScreen from '@apps/runway/screens/link/LinkBankScreen';
import {
  ACCOUNT_WORDS,
  LINK_WORDS,
  MAX_PURCHASE_CENTS,
  MEMORY_WORDS,
  ROUTE_WORDS,
  RUNWAY_SEARCH_THRESHOLD,
} from '@apps/runway/constants';
import {
  getAccountBreakdown,
  getHolderById,
  getPendingCents,
  hasBankBalance,
} from '@apps/runway/engine/accounts';
import { describeBankUpdated } from '@apps/runway/utils/bankFreshness';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { MaskedText } from '@apps/runway/components/MaskedText';
import { useAccountInterest } from '@apps/runway/hooks/useAccountInterest';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import {
  archiveAccount,
  setAccountBalance,
  setAccountHolds,
  setMainAccount,
} from '@apps/runway/store/actions/accountActions';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import {
  selectAccountHoldings,
  selectAccounts,
  selectAllCards,
  selectBills,
  selectEnvelopes,
  selectGoals,
  selectItemLooks,
  selectItemNames,
  selectOpenRoutes,
  selectMainAccountId,
  selectRouteMemories,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { OpenAccount } from '@apps/runway/types';
import { formatApy } from '@apps/runway/utils/accountText';
import { getCardNamer } from '@apps/runway/engine/pairing';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';

const MAX_HOLD_LINES = 4;

const formatSigned = (cents: number) =>
  cents < 0 ? `−${formatCents(-cents)}` : formatCents(cents);

interface AccountSheetProps {
  account: OpenAccount;
  /** Opens on the balance question instead of the menu. */
  startView?: 'menu' | 'balance';
  onClose: () => void;
  onChange: () => void;
}

/** What an account row opens: what it holds as the figure, then updating the balance, choosing what it holds, changing it and archiving it. */
function AccountSheet({
  account,
  startView = 'menu',
  onClose,
  onChange,
}: AccountSheetProps) {
  const { user } = useAuth();
  const { confirm } = useActionModal();
  const { addToast } = useToast();
  const { isHidden } = useValuesHidden();
  const toastHoldsSaved = useHoldsUndo();
  const today = todayAsUtcDate(useNow(60_000));
  const openAccounts = useAppSelector(selectAccounts);
  const holdings = useAppSelector((state) =>
    selectAccountHoldings(state, today),
  )[account.id];
  const itemNames = useAppSelector(selectItemNames);
  const goals = useAppSelector((state) => selectGoals(state, today));
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const bills = useAppSelector((state) => selectBills(state, today));
  const balances = useAppSelector(selectBalances);
  const assignedByItem = balances.assignedByItem;
  const mainAccountId = useAppSelector(selectMainAccountId);
  const isMain = mainAccountId === account.id;
  const looks = useAppSelector(selectItemLooks);
  const [search, setSearch] = useState('');
  const isBankBalance = useAppSelector((state) =>
    hasBankBalance(account, state.runway.accountBalances),
  );
  const [view, setView] = useState<'menu' | 'balance' | 'holds'>(startView);
  // An old figure saved untouched would read as checked today and shrink a move to nothing.
  const [balanceText, setBalanceText] = useState(() =>
    startView === 'balance' && account.balanceOn !== today
      ? ''
      : centsToInputValue(account.balanceCents),
  );
  const [picked, setPicked] = useState<ReadonlySet<string>>(
    () => new Set(account.holds),
  );
  const [isUnfolded, setIsUnfolded] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [isLinking, setIsLinking] = useState(false);
  const [isShowingMoves, setIsShowingMoves] = useState(false);
  const routes = useAppSelector(selectRouteMemories);
  const moneyRoutes = useAppSelector(selectOpenRoutes);
  const { openRoutes } = useRunwayUrlState();
  const cardNameOf = getCardNamer(useAppSelector(selectAllCards));
  const [error, setError] = useState<string | null>(null);

  const nameOf = (id: string) =>
    itemNames.find((item) => item.id === id)?.name ?? '';
  const accountNameOf = (id: string) =>
    openAccounts.find((entry) => entry.id === id)?.name ?? '';
  const comesInFrom = moneyRoutes.find(
    (route) => route.toAccountId === account.id,
  );
  const goesOnTo = moneyRoutes.find(
    (route) => route.fromAccountId === account.id,
  );
  const routeDoor = comesInFrom
    ? ROUTE_WORDS.doorComesIn(accountNameOf(comesInFrom.fromAccountId))
    : goesOnTo
      ? ROUTE_WORDS.doorGoesOn(accountNameOf(goesOnTo.toAccountId))
      : ROUTE_WORDS.doorRow;
  const balanceCents = parseMoneyToCents(balanceText);
  const isBalanceValid =
    balanceCents !== null &&
    balanceCents >= 0 &&
    balanceCents <= MAX_PURCHASE_CENTS;
  const isBalanceSame =
    balanceCents === account.balanceCents && account.balanceOn === today;
  const linkedFact = useLinkedFact(account.linkId);
  const { interest, uncounted } = useAccountInterest(account, today);
  const mask = useMaskedText();
  const interestLine =
    interest === null
      ? null
      : uncounted !== null
        ? (isBankBalance
            ? ACCOUNT_WORDS.interestUncountedBank
            : ACCOUNT_WORDS.interestUncounted)(
            formatCents(uncounted.cents),
            formatDateOrdinalUTC(uncounted.on),
          )
        : interest.isActual
          ? ACCOUNT_WORDS.interestActual(
              formatCents(interest.cents),
              formatDateOrdinalUTC(interest.on),
            )
          : ACCOUNT_WORDS.interestEstimate(
              formatCents(interest.cents),
              formatDateOrdinalUTC(interest.on),
            );
  const now = useNow(60_000);
  const bank = useAppSelector((state) =>
    account.linkId === null
      ? null
      : (state.runway.accountBalances.find(
          (entry) => entry.id === account.id,
        ) ?? null),
  );
  const bankName = useAppSelector((state) =>
    account.linkId === null
      ? null
      : (state.runway.links.find((link) => link.id === account.linkId)
          ?.institutionName ?? null),
  );
  const sharing = useBankSharing(account.id, account.linkId);
  const bankUpdated =
    bank === null || sharing.isNotShared
      ? null
      : describeBankUpdated(bank.asOf, now);
  const fromAt = bank?.asOf ?? sharing.sharing?.seenAt ?? null;
  const notSharedFact =
    sharing.isNotShared && fromAt !== null
      ? LINK_WORDS.lastUpdated(formatDateOrdinal(fromAt))
      : null;
  const pendingCents = getPendingCents(bank ?? undefined) ?? 0;
  const facts = [
    account.balanceOn === null
      ? null
      : isBankBalance
        ? (notSharedFact ??
          bankUpdated?.text ??
          ACCOUNT_WORDS.bankBalanceOn(formatDateOrdinalUTC(account.balanceOn)))
        : ACCOUNT_WORDS.balanceOn(formatDateOrdinalUTC(account.balanceOn)),
    isBankBalance && pendingCents > 0
      ? ACCOUNT_WORDS.pendingAmount(formatCents(pendingCents))
      : null,
    account.apyBps === null
      ? null
      : ACCOUNT_WORDS.apyFact(formatApy(account.apyBps)),
    account.isPullAccount ? ACCOUNT_WORDS.pullsFrom : null,
    isBankBalance && (bankUpdated !== null || notSharedFact !== null)
      ? null
      : linkedFact,
  ].filter((fact): fact is string => fact !== null);

  const moveRows = routes
    .filter((route) => route.fromAccountId === account.id)
    .map((route) => ({
      id: route.id,
      name:
        route.toCardId !== null
          ? MEMORY_WORDS.paymentTo(cardNameOf(route.toCardId))
          : MEMORY_WORDS.moveTo(
              openAccounts.find((other) => other.id === route.toAccountId)
                ?.name ?? 'another account',
            ),
    }));

  const goTo = (next: typeof view) => {
    setError(null);
    setView(next);
  };

  const run = async (
    work: (uid: string) => Promise<void>,
    failure: string,
    success: string | null,
  ) => {
    if (!user || isBusy) return;
    setError(null);
    setIsBusy(true);
    try {
      await work(user.uid);
      if (success) addToast({ title: success, type: 'success' });
      setIsBusy(false);
      setView('menu');
    } catch (saveError) {
      setError(
        `${failure}. ${getErrorMessage(saveError, ACCOUNT_WORDS.failed)}`,
      );
      setIsBusy(false);
    }
  };

  const handleArchive = async () => {
    if (!user || isBusy) return;
    const isConfirmed = await confirm({
      title: ACCOUNT_WORDS.archiveConfirmTitle(account.name),
      message: ACCOUNT_WORDS.archiveSub,
      confirmText: ACCOUNT_WORDS.archiveConfirmText,
    });
    if (!isConfirmed) return;
    setError(null);
    setIsBusy(true);
    try {
      await archiveAccount(
        user.uid,
        await getRunwayEncryption(user.uid),
        account.id,
        ACCOUNT_WORDS.changeArchived(account.name),
      );
      addToast({
        title: ACCOUNT_WORDS.archived(account.name),
        type: 'success',
      });
      onClose();
    } catch (archiveError) {
      setError(
        `${ACCOUNT_WORDS.archiveFailed}. ${getErrorMessage(archiveError, ACCOUNT_WORDS.failed)}`,
      );
      setIsBusy(false);
    }
  };

  const saveBalance = () => {
    if (balanceCents === null || !isBalanceValid || isBalanceSame) return;
    void run(
      async (uid) =>
        setAccountBalance(
          uid,
          await getRunwayEncryption(uid),
          account.id,
          balanceCents,
          today,
        ),
      ACCOUNT_WORDS.balanceFailed,
      ACCOUNT_WORDS.balanceSaved(account.name),
    );
  };

  const toHoldRow = ({
    item,
    version,
  }: {
    item: { id: string };
    version: { payload: { name: string } };
  }) => ({
    id: item.id,
    name: version.payload.name,
    emoji: looks.get(item.id)?.emoji ?? null,
    cents: assignedByItem[item.id] ?? 0,
  });
  const allHoldGroups = [
    { heading: ACCOUNT_WORDS.goalsHeading, rows: goals.map(toHoldRow) },
    { heading: ACCOUNT_WORDS.envelopesHeading, rows: envelopes.map(toHoldRow) },
    { heading: ACCOUNT_WORDS.billsHeading, rows: bills.map(toHoldRow) },
  ];
  const holdRowCount = allHoldGroups.reduce(
    (count, group) => count + group.rows.length,
    0,
  );
  const searchKey = search.trim().toLocaleLowerCase();
  const holdItems = allHoldGroups
    .map((group) => ({
      ...group,
      rows: group.rows.filter((row) =>
        row.name.toLocaleLowerCase().includes(searchKey),
      ),
    }))
    .filter((group) => group.rows.length > 0);
  const listedIds = new Set(
    allHoldGroups.flatMap((group) => group.rows.map((row) => row.id)),
  );
  const pickedCents = allHoldGroups
    .flatMap((group) => group.rows)
    .filter((row) => picked.has(row.id))
    .reduce((sum, row) => sum + row.cents, 0);
  const pickedShortCents =
    account.balanceCents === null ? 0 : pickedCents - account.balanceCents;
  const heldElsewhere = Object.fromEntries(
    openAccounts
      .filter((other) => other.id !== account.id)
      .flatMap((other) => other.holds.map((id) => [id, other.name] as const)),
  );

  const saveHolds = () =>
    void run(
      async (uid) => {
        const written = await setAccountHolds(
          uid,
          await getRunwayEncryption(uid),
          account.id,
          [...picked].filter((id) => listedIds.has(id)),
          openAccounts,
          nameOf,
        );
        toastHoldsSaved(ACCOUNT_WORDS.holdsSaved(account.name), written);
      },
      ACCOUNT_WORDS.holdsFailed,
      null,
    );

  const makeMain = () =>
    void run(
      async (uid) =>
        setMainAccount(
          uid,
          await getRunwayEncryption(uid),
          account.id,
          ACCOUNT_WORDS.changeMainSet(account.name),
        ),
      ACCOUNT_WORDS.mainFailed,
      ACCOUNT_WORDS.mainSaved(account.name),
    );

  const toggle = (id: string, isOn: boolean) =>
    setPicked((current) => {
      const next = new Set(current);
      if (isOn) next.add(id);
      else next.delete(id);
      return next;
    });

  const viewTitle = (title: string) => (
    <BackHeading onBack={() => goTo('menu')} title={title} />
  );

  const errorNotice = error && (
    <InlineNotice tone='warning'>{error}</InlineNotice>
  );

  const holdLines = (holdings?.items ?? []).filter(
    (line) => nameOf(line.id) !== '',
  );
  const breakdown = getAccountBreakdown({
    account,
    held: holdLines,
    isMain,
    openItems: allHoldGroups.flatMap((group) => group.rows),
    holderById: getHolderById(openAccounts),
    freeToSpendCents: balances.freeToSpendCents,
  });
  const listLines = [
    ...holdLines.map((line) => ({ ...line, isCounted: false })),
    ...breakdown.counted
      .filter((line) => nameOf(line.id) !== '')
      .map((line) => ({ ...line, isCounted: true })),
  ];
  const notExplained = breakdown.notExplainedCents;
  const shownLines = isUnfolded
    ? listLines
    : listLines.slice(0, MAX_HOLD_LINES);
  const hasListedMoney =
    listLines.length > 0 || breakdown.freeToSpendCents !== null;

  const getBody = () => {
    if (view === 'balance' && !isBankBalance) {
      return (
        <div className='space-y-4'>
          {viewTitle(ACCOUNT_WORDS.balanceTitle)}
          <AmountHero
            label={ACCOUNT_WORDS.balanceLabel}
            value={balanceText}
            onChange={setBalanceText}
            disabled={isBusy}
          />
          {errorNotice}
          <ModalFooterActions
            note={
              !isBalanceValid
                ? ACCOUNT_WORDS.balanceNeeded
                : isBalanceSame
                  ? ACCOUNT_WORDS.balanceSame
                  : null
            }
            cancelAction={
              <Button
                type='button'
                variant='secondary'
                onClick={() => goTo('menu')}
                disabled={isBusy}
              >
                Cancel
              </Button>
            }
            rightActions={
              <Button
                type='button'
                loading={isBusy}
                disabled={isBusy || !isBalanceValid || isBalanceSame}
                onClick={saveBalance}
              >
                {ACCOUNT_WORDS.balanceSave}
              </Button>
            }
          />
        </div>
      );
    }
    if (view === 'holds') {
      return (
        <div className='space-y-4'>
          {viewTitle(ACCOUNT_WORDS.chooseHoldsTitle)}
          {holdRowCount > 0 && (
            <p className='flex items-center gap-1.5 text-sm' aria-live='polite'>
              {!isHidden && pickedShortCents > 0 ? (
                <span className='flex items-center gap-1.5 text-(--runway-warning-ink)'>
                  <TriangleAlert
                    className='h-3.5 w-3.5 shrink-0'
                    aria-hidden='true'
                  />
                  {ACCOUNT_WORDS.shortOfWhatItHolds(
                    formatCents(pickedShortCents),
                  )}
                </span>
              ) : (
                <span className='text-muted-foreground'>
                  {ACCOUNT_WORDS.chooseHoldsTotal}{' '}
                  <SensitiveValue>{formatCents(pickedCents)}</SensitiveValue>
                  {account.balanceCents !== null && (
                    <>
                      {' '}
                      {ACCOUNT_WORDS.chooseHoldsOfBalance}{' '}
                      <SensitiveValue>
                        {formatCents(account.balanceCents)}
                      </SensitiveValue>
                    </>
                  )}
                </span>
              )}
            </p>
          )}
          {holdRowCount >= RUNWAY_SEARCH_THRESHOLD && (
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder={ACCOUNT_WORDS.chooseHoldsSearch}
            />
          )}
          {holdRowCount === 0 ? (
            <p className='text-muted-foreground text-sm'>
              {ACCOUNT_WORDS.holdsNothingToPick}
            </p>
          ) : holdItems.length === 0 ? (
            <p className='text-muted-foreground text-sm'>
              {ACCOUNT_WORDS.chooseHoldsNoMatch}
            </p>
          ) : (
            <div className='max-h-[max(14rem,calc(92dvh-20rem))] space-y-3 overflow-y-auto [@media(max-height:499px)]:max-h-none'>
              {holdItems.map((group) => (
                <div key={group.heading} className='space-y-2'>
                  <SectionDivider label={group.heading} />
                  <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
                    {group.rows.map((row) => (
                      <li key={row.id}>
                        <label className='flex min-h-14 items-center gap-3 px-3 py-2'>
                          <AppCheckbox
                            checked={picked.has(row.id)}
                            onCheckedChange={(next) =>
                              toggle(row.id, Boolean(next))
                            }
                          />
                          <ItemBadge name={row.name} emoji={row.emoji} />
                          <span className='block min-w-0 flex-1 text-sm'>
                            <span className='line-clamp-2 font-medium break-words'>
                              {row.name}
                            </span>
                            {heldElsewhere[row.id] && !picked.has(row.id) && (
                              <span className='text-muted-foreground line-clamp-2 break-words'>
                                {ACCOUNT_WORDS.chooseHoldsHeldElsewhere(
                                  heldElsewhere[row.id],
                                )}
                              </span>
                            )}
                          </span>
                          <span className='shrink-0 text-sm whitespace-nowrap tabular-nums'>
                            <SensitiveValue>
                              {formatCents(row.cents)}
                            </SensitiveValue>
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
          {errorNotice}
          <ModalFooterActions
            cancelAction={
              <Button
                type='button'
                variant='secondary'
                onClick={() => goTo('menu')}
                disabled={isBusy}
              >
                Cancel
              </Button>
            }
            rightActions={
              <Button
                type='button'
                loading={isBusy}
                disabled={isBusy}
                onClick={saveHolds}
              >
                {ACCOUNT_WORDS.holdsSave}
              </Button>
            }
          />
        </div>
      );
    }
    return (
      <div className='space-y-4 [@media(max-height:599px)]:space-y-2.5'>
        <SheetHead
          label={ACCOUNT_WORDS.balanceLabel}
          figure={
            account.balanceCents === null
              ? ACCOUNT_WORDS.noBalance
              : formatCents(account.balanceCents)
          }
          fact={facts.length === 0 ? null : facts.join(' · ')}
          isFactFresh={isBankBalance && (bankUpdated?.isFresh ?? false)}
        />
        {account.linkId !== null && sharing.isNotShared && (
          <NotSharedNotice
            kind='account'
            name={account.name}
            linkId={account.linkId}
            bank={bankName ?? ''}
            stoppedAt={sharing.sharing?.stoppedAt ?? null}
            isBusy={isBusy}
            onClosed={() => void handleArchive()}
          />
        )}
        {isBankBalance &&
          !sharing.isNotShared &&
          bank?.hasInstantBalance === true && (
            <HelpTip
              title={ACCOUNT_WORDS.autoCheckTitle}
              badgeLabel={ACCOUNT_WORDS.autoCheckChip}
            >
              <p>
                {ACCOUNT_WORDS.autoCheck(bankName ?? LINK_WORDS.fallbackBank)}
              </p>
            </HelpTip>
          )}
        {interest !== null && interestLine !== null && (
          <HelpTip
            title={ACCOUNT_WORDS.interestTitle(account.name)}
            badgeLabel={mask(
              uncounted === null
                ? ACCOUNT_WORDS.interestChip(
                    formatCents(interest.cents),
                    formatDateOrdinalUTC(interest.on),
                    interest.isActual,
                  )
                : (isBankBalance
                    ? ACCOUNT_WORDS.interestUncountedBankChip
                    : ACCOUNT_WORDS.interestUncountedChip)(
                    formatCents(uncounted.cents),
                  ),
            )}
          >
            <p>
              <MaskedText>{interestLine}</MaskedText>
            </p>
          </HelpTip>
        )}
        <ActionSection caption={ACCOUNT_WORDS.holdsTitle}>
          {!hasListedMoney && (
            <p className='text-muted-foreground text-sm'>
              {ACCOUNT_WORDS.holdsEmpty}
            </p>
          )}
          <ul className='space-y-1 text-sm'>
            {shownLines.map((line) => (
              <li key={line.id} className='flex justify-between gap-3'>
                <span className='min-w-0 break-words'>
                  {nameOf(line.id)}
                  {line.isCounted && (
                    <span className='text-muted-foreground'>
                      {' · '}
                      {ACCOUNT_WORDS.countedHere}
                    </span>
                  )}
                </span>
                <span className='shrink-0 tabular-nums'>
                  <SensitiveValue>{formatSigned(line.cents)}</SensitiveValue>
                </span>
              </li>
            ))}
            {listLines.length > MAX_HOLD_LINES && (
              <li>
                <ShowMoreButton
                  isOpen={isUnfolded}
                  onClick={() => setIsUnfolded((current) => !current)}
                >
                  {isUnfolded
                    ? ACCOUNT_WORDS.showFewer
                    : ACCOUNT_WORDS.showMore(listLines.length - MAX_HOLD_LINES)}
                </ShowMoreButton>
              </li>
            )}
            {breakdown.freeToSpendCents !== null && (
              <li className='flex justify-between gap-3'>
                <span>{ACCOUNT_WORDS.freeToSpendLine}</span>
                <span
                  className={join(
                    'shrink-0 tabular-nums',
                    !isHidden &&
                      breakdown.freeToSpendCents < 0 &&
                      'text-destructive',
                  )}
                >
                  <SensitiveValue>
                    {formatSigned(breakdown.freeToSpendCents)}
                  </SensitiveValue>
                </span>
              </li>
            )}
            {notExplained !== null &&
              notExplained !== 0 &&
              (notExplained < 0 ? (
                <li>
                  {isHidden ? (
                    <NeedsALookRow />
                  ) : (
                    <span className='flex items-center gap-1.5 text-(--runway-warning-ink)'>
                      <TriangleAlert
                        className='h-3.5 w-3.5 shrink-0'
                        aria-hidden='true'
                      />
                      <span>
                        {ACCOUNT_WORDS.morePlannedThanBalance(
                          formatCents(-notExplained),
                        )}
                      </span>
                    </span>
                  )}
                </li>
              ) : (
                <li className='text-muted-foreground flex justify-between gap-3'>
                  <span>{ACCOUNT_WORDS.notExplained}</span>
                  <span className='shrink-0 tabular-nums'>
                    <SensitiveValue>{formatCents(notExplained)}</SensitiveValue>
                  </span>
                </li>
              ))}
          </ul>
        </ActionSection>
        {errorNotice}
        <ActionGroup>
          {!isBankBalance && (
            <ActionRow
              isGrouped
              hasChevron
              icon={<Wallet />}
              label={ACCOUNT_WORDS.updateBalance}
              subtitle={ACCOUNT_WORDS.updateBalanceSub}
              onClick={() => goTo('balance')}
            />
          )}
          <ActionRow
            isGrouped
            hasChevron
            icon={<ListChecks />}
            label={ACCOUNT_WORDS.chooseHolds}
            subtitle={ACCOUNT_WORDS.chooseHoldsSub}
            onClick={() => {
              setPicked(new Set(account.holds));
              setSearch('');
              goTo('holds');
            }}
          />
          {!isMain && (
            <ActionRow
              isGrouped
              icon={<Landmark />}
              label={ACCOUNT_WORDS.makeMain}
              subtitle={ACCOUNT_WORDS.makeMainSub}
              isDisabled={isBusy}
              onClick={makeMain}
            />
          )}
          <LinkToBankRow
            linkId={account.linkId}
            isNotShared={sharing.isNotShared}
            onOpen={() => setIsLinking(true)}
          />
          <ActionRow
            isGrouped
            hasChevron
            icon={<Pencil />}
            label={ACCOUNT_WORDS.change}
            subtitle={ACCOUNT_WORDS.changeSub}
            onClick={onChange}
          />
          {openAccounts.length >= 2 && (
            <ActionRow
              isGrouped
              hasChevron
              icon={<ArrowLeftRight />}
              label={routeDoor}
              subtitle={ROUTE_WORDS.doorSheetSub}
              onClick={openRoutes}
            />
          )}
          {moveRows.length > 0 && (
            <ActionRow
              isGrouped
              hasChevron
              icon={<Route />}
              label={MEMORY_WORDS.movesRow}
              subtitle={MEMORY_WORDS.movesRowSub}
              onClick={() => setIsShowingMoves(true)}
            />
          )}
          <ActionRow
            isGrouped
            icon={<Archive />}
            label={ACCOUNT_WORDS.archive}
            isDisabled={isBusy}
            onClick={() => void handleArchive()}
          />
        </ActionGroup>
        <BankDataDebug
          targetId={account.id}
          name={account.name}
          linkId={account.linkId}
        />
      </div>
    );
  };

  if (isLinking) {
    return (
      <LinkBankScreen
        startedFrom={{ target: 'account', id: account.id }}
        onClose={() => setIsLinking(false)}
      />
    );
  }

  return (
    <FormSheet
      isOpen
      isDrawerWhenShort
      onClose={onClose}
      title={account.name}
      actions={<ValuesEyeButton />}
    >
      {getBody()}
      {isShowingMoves && moveRows.length > 0 && (
        <MemoriesSheet
          title={MEMORY_WORDS.movesTitle}
          rows={moveRows}
          onClose={() => setIsShowingMoves(false)}
        />
      )}
    </FormSheet>
  );
}

export default AccountSheet;
