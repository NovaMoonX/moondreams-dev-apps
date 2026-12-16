import { useState, type ReactNode } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { ChevronDown, CircleOff, ListChecks } from 'lucide-react';

import AppCheckbox from '@/components/AppCheckbox';
import FormSheet from '@/components/FormSheet';

import HelpTip from '@/components/HelpTip';
import ModalFooterActions from '@/components/ModalFooterActions';
import Pill from '@/components/Pill';
import SectionDivider from '@/components/SectionDivider';
import SectionHeader from '@/components/SectionHeader';
import Subview from '@/components/Subview';
import { useAuth } from '@/hooks/useAuth';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useLongPress } from '@/hooks/useLongPress';
import { useSelection } from '@/hooks/useSelection';
import { getErrorMessage } from '@/utils/errorUtils';
import AddHereDoor from '@apps/runway/components/AddHereDoor';
import AccountPicker from '@apps/runway/components/AccountPicker';
import BankBadge from '@apps/runway/components/BankBadge';
import ItemBadge from '@apps/runway/components/ItemBadge';
import { ACCOUNT_WORDS, HOLDS_PROMPT_WORDS } from '@apps/runway/constants';
import {
  HELD_KINDS,
  useHoldsPrompt,
  type UnheldItem,
} from '@apps/runway/hooks/useHoldsPrompt';
import { useLiveEmojiResolver } from '@apps/runway/hooks/useItemEmoji';
import { useHoldsUndo } from '@apps/runway/hooks/useHoldsUndo';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import {
  setAccountHolds,
  type WrittenHolds,
} from '@apps/runway/store/actions/accountActions';
import { setHoldsPrompt } from '@apps/runway/store/actions/planActions';
import type { OpenAccount } from '@apps/runway/types';
import { describeAccountLine } from '@apps/runway/utils/accountText';

const NO_ACCOUNT = 'none';

interface AccountFieldProps {
  itemName: string;
  account: OpenAccount | null;
  isDisabled: boolean;
  onOpen: () => void;
}

/** A row's chosen account as a field led by its bank's logo, opening the list of accounts. */
function AccountField({
  itemName,
  account,
  isDisabled,
  onOpen,
}: AccountFieldProps) {
  return (
    <Button
      type='button'
      variant='tertiary'
      disabled={isDisabled}
      aria-label={`${HOLDS_PROMPT_WORDS.accountLabel(itemName)}: ${account?.name ?? HOLDS_PROMPT_WORDS.notSure}`}
      className='text-foreground! border-border h-auto min-h-12 w-full items-center justify-start gap-2.5 rounded-xl border px-2! py-1.5! text-left font-normal whitespace-normal sm:w-56 sm:shrink-0'
      onClick={onOpen}
    >
      {account === null ? (
        <span
          className='bg-muted text-muted-foreground grid size-10 shrink-0 place-items-center rounded-xl [&_svg]:size-4'
          aria-hidden='true'
        >
          <CircleOff />
        </span>
      ) : (
        <BankBadge name={account.institution} linkId={account.linkId} />
      )}
      <span className='min-w-0 flex-1'>
        <span
          className={
            account === null
              ? 'text-muted-foreground block truncate text-sm'
              : 'block truncate text-sm font-medium'
          }
        >
          {account?.name ?? HOLDS_PROMPT_WORDS.notSure}
        </span>
        {account !== null && (
          <span className='text-muted-foreground block truncate text-xs'>
            {describeAccountLine(account)}
          </span>
        )}
      </span>
      <ChevronDown
        className='text-muted-foreground size-4 shrink-0'
        aria-hidden='true'
      />
    </Button>
  );
}

interface GroupTickProps {
  label: string;
  total: number;
  ticked: number;
  onToggle: () => void;
}

/** A section's heading while selecting: one tick for every row shown in it. */
function GroupTick({ label, total, ticked, onToggle }: GroupTickProps) {
  const isAll = total > 0 && ticked === total;
  const tickLabel = isAll
    ? HOLDS_PROMPT_WORDS.groupUntick(label)
    : HOLDS_PROMPT_WORDS.groupTick(label);
  return (
    <SectionDivider
      label={
        <span className='flex items-center gap-2'>
          <AppCheckbox
            checked={isAll}
            indeterminate={ticked > 0 && !isAll}
            onCheckedChange={onToggle}
            aria-label={tickLabel}
          />
          <Button
            type='button'
            variant='tertiary'
            size='stripped'
            className="text-muted-foreground! relative text-sm font-medium whitespace-normal before:absolute before:inset-x-0 before:-inset-y-[10px] before:content-['']"
            aria-label={tickLabel}
            onClick={onToggle}
          >
            {label}
          </Button>
        </span>
      }
    />
  );
}

interface HoldToSelectProps {
  onHold: () => void;
  children: ReactNode;
}

/** The row's name and badge, where press and hold starts selecting; the account field keeps its own tap. */
function HoldToSelect({ onHold, children }: HoldToSelectProps) {
  const longPress = useLongPress(onHold);
  return (
    <span
      className='flex min-w-0 flex-1 items-center gap-3 select-none [-webkit-touch-callout:none]'
      {...longPress}
    >
      {children}
    </span>
  );
}

interface SaveOutcome {
  written: WrittenHolds[];
  savedCount: number;
  error: unknown;
}

/** Undo checks each account once, so two writes to one account fold into its first before and last after. */
function mergeWrittenByAccount(written: WrittenHolds[]): WrittenHolds[] {
  const byAccount = written.reduce<Record<string, WrittenHolds>>(
    (merged, entry) => {
      const earlier = merged[entry.accountId];
      return {
        ...merged,
        [entry.accountId]: earlier ? { ...earlier, after: entry.after } : entry,
      };
    },
    {},
  );
  return Object.values(byAccount);
}

interface HeldInPromptScreenProps {
  onClose: () => void;
}

/** One list of the goals, envelopes and bills no account holds, each with the account it sits in; a row left unset stays unset. Saves through the same holds write as an item's own sheet. */
function HeldInPromptScreen({ onClose }: HeldInPromptScreenProps) {
  const { user } = useAuth();
  const toastHoldsSaved = useHoldsUndo();
  const { unheld, accounts, mainName, mainId } = useHoldsPrompt();
  const resolveEmoji = useLiveEmojiResolver();
  const [picks, setPicks] = useState<Readonly<Record<string, string>>>({});
  const [picking, setPicking] = useState<{
    ids: readonly string[];
    isBulk: boolean;
  } | null>(null);
  const [onlyIds, setOnlyIds] = useState<ReadonlySet<string> | null>(null);
  const selection = useSelection();
  const findPicked = (itemId: string) =>
    accounts.find((entry) => entry.id === picks[itemId]) ?? null;
  const pickingItems = unheld.filter((item) => picking?.ids.includes(item.id));
  const pickingFor =
    picking !== null && !picking.isBulk ? (pickingItems[0] ?? null) : null;
  const unchosenCount = unheld.filter(
    (item) => findPicked(item.id) === null,
  ).length;
  const isOnlyUnchosen = onlyIds !== null && unchosenCount > 0;
  const canFilterUnchosen =
    unchosenCount > 0 && (isOnlyUnchosen || unchosenCount < unheld.length);
  const shown =
    onlyIds !== null && unchosenCount > 0
      ? unheld.filter((item) => onlyIds.has(item.id))
      : unheld;
  const shownIds = shown.map((item) => item.id);
  const ticked = shown.filter((item) => selection.ids.has(item.id));
  const isAllShownTicked =
    shownIds.length > 0 && shownIds.every((id) => selection.ids.has(id));
  const beginWith = (id: string) => {
    selection.start();
    selection.toggle([id]);
  };
  const [lastBulk, setLastBulk] = useState<{
    before: Record<string, string>;
    accountName: string | null;
  } | null>(null);
  const pickedIdOf = (ids: readonly string[]) => {
    const firstId = picks[ids[0] ?? ''] ?? '';
    const isShared = ids.every((id) => (picks[id] ?? '') === firstId);
    return isShared ? firstId : '';
  };
  const stagePick = (
    ids: readonly string[],
    accountId: string,
    isBulk: boolean,
  ) => {
    const value = accountId === NO_ACCOUNT ? '' : accountId;
    const isNowAllChosen =
      value !== '' &&
      unheld.every((item) => ids.includes(item.id) || findPicked(item.id));
    if (isNowAllChosen) setOnlyIds(null);
    setPicks((current) => ({
      ...current,
      ...Object.fromEntries(ids.map((id) => [id, value])),
    }));
    setLastBulk(
      isBulk
        ? {
            before: Object.fromEntries(ids.map((id) => [id, picks[id] ?? ''])),
            accountName:
              accounts.find((entry) => entry.id === value)?.name ?? null,
          }
        : null,
    );
  };
  const applyPick = (accountId: string) => {
    if (picking === null) return;
    stagePick(picking.ids, accountId, picking.isBulk);
    if (picking.isBulk) selection.exit();
    setPicking(null);
  };
  const mainAccount = accounts.find((entry) => entry.id === mainId) ?? null;
  const unchosenIds = unheld
    .filter((item) => findPicked(item.id) === null)
    .map((item) => item.id);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const chosen = unheld.flatMap((item) => {
    const account = findPicked(item.id);
    return account ? [{ item, accountId: account.id }] : [];
  });
  const requestClose = useDiscardGuard({
    isDirty: chosen.length > 0,
    isBusy: isSaving,
    onClose,
    title: HOLDS_PROMPT_WORDS.discardTitle,
    message: HOLDS_PROMPT_WORDS.discardMessage,
  });

  const save = async () => {
    if (!user || isSaving || chosen.length === 0) return;
    setIsSaving(true);
    setError(null);
    const accountIds = Array.from(
      new Set(chosen.map((entry) => entry.accountId)),
    );
    const outcome = await accountIds.reduce<Promise<SaveOutcome>>(
      async (prior, accountId) => {
        const done = await prior;
        if (done.error !== null) return done;
        const ids = chosen
          .filter((entry) => entry.accountId === accountId)
          .map((entry) => entry.item.id);
        try {
          const result = await setAccountHolds(
            user.uid,
            await getRunwayEncryption(user.uid),
            accountId,
            (current) => Array.from(new Set([...current, ...ids])),
            accounts,
            (id) => unheld.find((item) => item.id === id)?.name ?? '',
          );
          return {
            written: [...done.written, ...result],
            savedCount: done.savedCount + ids.length,
            error: null,
          };
        } catch (saveError) {
          return { ...done, error: saveError };
        }
      },
      Promise.resolve({ written: [], savedCount: 0, error: null }),
    );
    const written = mergeWrittenByAccount(outcome.written);
    if (outcome.savedCount > 0) {
      toastHoldsSaved(HOLDS_PROMPT_WORDS.saved(outcome.savedCount), written);
    }
    if (outcome.error === null) {
      onClose();
      return;
    }
    setError(
      `${HOLDS_PROMPT_WORDS.failed}. ${getErrorMessage(outcome.error, ACCOUNT_WORDS.failed)}`,
    );
    setIsSaving(false);
  };

  const skip = async (isForGood: boolean) => {
    if (!user || isSaving) return;
    setIsSaving(true);
    setError(null);
    try {
      await setHoldsPrompt(
        user.uid,
        await getRunwayEncryption(user.uid),
        isForGood ? 'never' : 'later',
        unheld.map((item) => item.id),
      );
      onClose();
    } catch (skipError) {
      setError(getErrorMessage(skipError, HOLDS_PROMPT_WORDS.skipFailed));
      setIsSaving(false);
    }
  };

  const skipButton = (label: string, note: string, isForGood: boolean) => (
    <div className='flex flex-col items-center text-center'>
      <Button
        type='button'
        variant='tertiary'
        className='text-muted-foreground! whitespace-nowrap'
        disabled={isSaving}
        onClick={() => void skip(isForGood)}
      >
        {label}
      </Button>
      <p className='text-muted-foreground text-xs'>{note}</p>
    </div>
  );

  const renderRowText = (item: UnheldItem, line: string) => (
    <>
      <ItemBadge
        name={item.name}
        emoji={resolveEmoji(item.emoji, item.groupId)}
        itemId={item.id}
      />
      <span className='min-w-0 flex-1'>
        <span className='block text-sm font-medium break-words'>
          {item.name}
        </span>
        <span className='text-muted-foreground block text-[13px]'>{line}</span>
      </span>
    </>
  );

  const renderTickRow = (item: UnheldItem) => {
    const isTicked = selection.ids.has(item.id);
    const account = findPicked(item.id);
    return (
      <li key={item.id} className='flex items-center'>
        <span className='flex shrink-0 items-center pl-3'>
          <AppCheckbox
            checked={isTicked}
            onCheckedChange={() => selection.toggle([item.id])}
            aria-label={HOLDS_PROMPT_WORDS.selectRow(item.name)}
          />
        </span>
        <Button
          type='button'
          variant='tertiary'
          className='text-foreground! h-auto min-h-16 min-w-0 flex-1 items-center justify-start gap-3 rounded-none p-3 text-left font-normal whitespace-normal'
          aria-label={`${item.name}, ${account?.name ?? HOLDS_PROMPT_WORDS.notSure}. Tick it`}
          onClick={() => selection.toggle([item.id])}
        >
          {renderRowText(item, account?.name ?? item.howItBuilds)}
        </Button>
      </li>
    );
  };

  const renderRow = (item: UnheldItem) =>
    selection.isActive ? (
      renderTickRow(item)
    ) : (
      <li key={item.id} className='flex flex-wrap items-center gap-3 p-3'>
        <HoldToSelect onHold={() => beginWith(item.id)}>
          {renderRowText(item, item.howItBuilds)}
        </HoldToSelect>
        <AccountField
          itemName={item.name}
          account={findPicked(item.id)}
          isDisabled={isSaving}
          onOpen={() => setPicking({ ids: [item.id], isBulk: false })}
        />
      </li>
    );

  return (
    <Subview
      overlay
      title={HOLDS_PROMPT_WORDS.screenTitle}
      onClose={requestClose}
      onBack={selection.isActive ? selection.exit : undefined}
    >
      <div className='flex flex-1 flex-col gap-4 [&_.form-footer]:mt-auto'>
        {selection.isActive && (
          <SectionHeader
            title={HOLDS_PROMPT_WORDS.selectedCount(ticked.length)}
            action={
              <Button
                type='button'
                variant='secondary'
                size='sm'
                rounded='full'
                className="relative h-7 px-3 after:absolute after:-inset-1.5 after:content-['']"
                onClick={selection.exit}
              >
                {HOLDS_PROMPT_WORDS.done}
              </Button>
            }
          />
        )}
        <div
          className={selection.isActive ? 'hidden' : 'text-foreground text-sm'}
        >
          {HOLDS_PROMPT_WORDS.intro}{' '}
          <HelpTip
            title={HOLDS_PROMPT_WORDS.whyTitle}
            linkLabel={HOLDS_PROMPT_WORDS.whyLabel}
            className='text-sm'
          >
            <span className='block space-y-2'>
              <span className='block'>{HOLDS_PROMPT_WORDS.why}</span>
              <span className='block'>
                {HOLDS_PROMPT_WORDS.subtitle(mainName)}
              </span>
            </span>
          </HelpTip>
        </div>
        {mainAccount !== null &&
          unheld.length > 1 &&
          unchosenIds.length > 0 &&
          !selection.isActive && (
            <Button
              type='button'
              variant='secondary'
              className='h-auto min-h-12 w-full justify-start gap-2.5 rounded-xl px-2! py-1.5! text-left font-normal whitespace-normal'
              disabled={isSaving}
              onClick={() => stagePick(unchosenIds, mainAccount.id, true)}
            >
              <BankBadge
                name={mainAccount.institution}
                linkId={mainAccount.linkId}
              />
              <span className='min-w-0 flex-1 text-sm font-medium'>
                {HOLDS_PROMPT_WORDS.allInMain(
                  mainAccount.name,
                  unchosenIds.length,
                  unchosenIds.length < unheld.length,
                )}
              </span>
            </Button>
          )}
        {unheld.length > 1 && (
          <div className='flex flex-wrap items-center gap-2'>
            {canFilterUnchosen && (
              <Pill
                isThin
                isSelected={isOnlyUnchosen}
                onClick={() =>
                  setOnlyIds(() =>
                    isOnlyUnchosen
                      ? null
                      : new Set(
                          unheld
                            .filter((item) => findPicked(item.id) === null)
                            .map((item) => item.id),
                        ),
                  )
                }
              >
                {HOLDS_PROMPT_WORDS.onlyNotChosen(unchosenCount)}
              </Pill>
            )}
            {!selection.isActive && (
              <Pill
                isThin
                isSelected={false}
                isDisabled={isSaving}
                className='ml-auto'
                onClick={selection.start}
              >
                <span className='inline-flex items-center gap-1'>
                  <ListChecks className='h-3.5 w-3.5' aria-hidden='true' />
                  {HOLDS_PROMPT_WORDS.select}
                </span>
              </Pill>
            )}
            {selection.isActive && shownIds.length > 0 && (
              <Pill
                isThin
                isSelected={false}
                className='ml-auto'
                onClick={() => selection.toggle(shownIds)}
              >
                {isAllShownTicked
                  ? HOLDS_PROMPT_WORDS.clearAll
                  : HOLDS_PROMPT_WORDS.selectAll}
              </Pill>
            )}
          </div>
        )}
        {shown.length === 0 && (
          <p className='text-muted-foreground text-sm'>
            {selection.isActive
              ? HOLDS_PROMPT_WORDS.allChosenSelecting
              : HOLDS_PROMPT_WORDS.allChosen}
          </p>
        )}
        {HELD_KINDS.map((kind) => {
          const rows = shown.filter((item) => item.kind === kind);
          if (rows.length === 0) return null;
          const section = HOLDS_PROMPT_WORDS.sections[kind];
          const rowIds = rows.map((item) => item.id);
          return (
            <section key={kind} className='space-y-2'>
              {selection.isActive ? (
                <GroupTick
                  label={section.title}
                  total={rows.length}
                  ticked={rowIds.filter((id) => selection.ids.has(id)).length}
                  onToggle={() => selection.toggle(rowIds)}
                />
              ) : (
                <>
                  <SectionDivider label={section.title} />
                  <p className='text-muted-foreground text-center text-xs'>
                    {section.note}
                  </p>
                </>
              )}
              <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
                {rows.map(renderRow)}
              </ul>
            </section>
          );
        })}
        {error && (
          <p className='text-destructive text-sm' role='alert'>
            {error}
          </p>
        )}
        {!selection.isActive && (
          <div className='grid grid-cols-2 gap-4'>
            {skipButton(
              HOLDS_PROMPT_WORDS.askLater,
              HOLDS_PROMPT_WORDS.askLaterNote,
              false,
            )}
            {skipButton(
              HOLDS_PROMPT_WORDS.dontAsk,
              HOLDS_PROMPT_WORDS.dontAskNote,
              true,
            )}
          </div>
        )}
        {selection.isActive ? (
          <ModalFooterActions
            note={ticked.length === 0 ? HOLDS_PROMPT_WORDS.nothingTicked : null}
            rightActions={
              <Button
                type='button'
                disabled={ticked.length === 0}
                onClick={() =>
                  setPicking({
                    ids: ticked.map((item) => item.id),
                    isBulk: true,
                  })
                }
              >
                {HOLDS_PROMPT_WORDS.bulkChoose}
              </Button>
            }
          />
        ) : (
          <ModalFooterActions
            note={
              lastBulk !== null && (
                <span role='status' className='flex items-center gap-2'>
                  <span className='min-w-0 truncate'>
                    {HOLDS_PROMPT_WORDS.bulkResult(
                      Object.keys(lastBulk.before).length,
                      lastBulk.accountName,
                    )}
                  </span>
                  <Button
                    type='button'
                    variant='link'
                    size='stripped'
                    className="relative shrink-0 before:absolute before:-inset-x-2 before:-inset-y-[12px] before:content-['']"
                    onClick={() => {
                      setPicks((current) => ({
                        ...current,
                        ...lastBulk.before,
                      }));
                      setLastBulk(null);
                    }}
                  >
                    {HOLDS_PROMPT_WORDS.bulkUndo}
                  </Button>
                </span>
              )
            }
            cancelAction={
              <Button
                type='button'
                variant='secondary'
                onClick={requestClose}
                disabled={isSaving}
              >
                Cancel
              </Button>
            }
            rightActions={
              <Button
                type='button'
                loading={isSaving}
                disabled={isSaving || chosen.length === 0}
                onClick={() => void save()}
              >
                {HOLDS_PROMPT_WORDS.save}
              </Button>
            }
          />
        )}
      </div>
      {picking !== null && picking.isBulk && pickingItems.length > 0 && (
        <FormSheet
          isOpen
          isDrawerWhenShort
          title={HOLDS_PROMPT_WORDS.bulkPickTitle}
          onClose={() => setPicking(null)}
        >
          <div className='mb-4 space-y-0.5'>
            <p className='text-sm font-medium break-words'>
              {HOLDS_PROMPT_WORDS.bulkPickFor(
                pickingItems.map((item) => item.name),
              )}
            </p>
            <p className='text-muted-foreground text-[13px]'>
              {HOLDS_PROMPT_WORDS.bulkPickNote}
            </p>
          </div>
          <AccountPicker
            label={HOLDS_PROMPT_WORDS.bulkPickTitle}
            accounts={accounts}
            none={{ value: NO_ACCOUNT, label: HOLDS_PROMPT_WORDS.notSure }}
            value={pickedIdOf(picking.ids)}
            onChange={applyPick}
          />
          <div className='mt-3'>
            <AddHereDoor
              canLink={false}
              kinds={['account']}
              onAdded={({ id }) => applyPick(id)}
            />
          </div>
        </FormSheet>
      )}
      {pickingFor && (
        <FormSheet
          isOpen
          isDrawerWhenShort
          title={HOLDS_PROMPT_WORDS.pickerTitle}
          onClose={() => setPicking(null)}
        >
          <div className='mb-4 flex items-center gap-3'>
            <ItemBadge
              name={pickingFor.name}
              emoji={resolveEmoji(pickingFor.emoji, pickingFor.groupId)}
            />
            <div className='min-w-0'>
              <p className='text-sm font-medium break-words'>
                {pickingFor.name}
              </p>
              <p className='text-muted-foreground text-[13px]'>
                {HOLDS_PROMPT_WORDS.pickerNote[pickingFor.kind]}
              </p>
            </div>
          </div>
          <AccountPicker
            label={HOLDS_PROMPT_WORDS.accountLabel(pickingFor.name)}
            accounts={accounts}
            none={{ value: NO_ACCOUNT, label: HOLDS_PROMPT_WORDS.notSure }}
            value={findPicked(pickingFor.id)?.id ?? NO_ACCOUNT}
            onChange={applyPick}
          />
          <div className='mt-3'>
            <AddHereDoor
              canLink={false}
              kinds={['account']}
              onAdded={({ id }) => applyPick(id)}
            />
          </div>
        </FormSheet>
      )}
    </Subview>
  );
}

export default HeldInPromptScreen;
