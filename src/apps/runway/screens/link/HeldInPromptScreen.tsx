import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { ChevronDown, CircleOff } from 'lucide-react';

import FormSheet from '@/components/FormSheet';

import HelpTip from '@/components/HelpTip';
import ModalFooterActions from '@/components/ModalFooterActions';
import SectionDivider from '@/components/SectionDivider';
import Subview from '@/components/Subview';
import { useAuth } from '@/hooks/useAuth';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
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
  const { unheld, accounts, mainName } = useHoldsPrompt();
  const resolveEmoji = useLiveEmojiResolver();
  const [picks, setPicks] = useState<Readonly<Record<string, string>>>({});
  const [pickingForId, setPickingForId] = useState<string | null>(null);
  const pickingFor = unheld.find((item) => item.id === pickingForId) ?? null;
  const findPicked = (itemId: string) =>
    accounts.find((entry) => entry.id === picks[itemId]) ?? null;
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

  const renderRow = (item: UnheldItem) => (
    <li key={item.id} className='flex flex-wrap items-center gap-3 p-3'>
      <ItemBadge
        name={item.name}
        emoji={resolveEmoji(item.emoji, item.groupId)}
        itemId={item.id}
      />
      <span className='min-w-0 flex-1'>
        <span className='block text-sm font-medium break-words'>
          {item.name}
        </span>
        <span className='text-muted-foreground block text-[13px]'>
          {item.howItBuilds}
        </span>
      </span>
      <AccountField
        itemName={item.name}
        account={findPicked(item.id)}
        isDisabled={isSaving}
        onOpen={() => setPickingForId(item.id)}
      />
    </li>
  );

  return (
    <Subview
      overlay
      title={HOLDS_PROMPT_WORDS.screenTitle}
      onClose={requestClose}
    >
      <div className='flex flex-1 flex-col gap-4 [&_.form-footer]:mt-auto'>
        <div className='space-y-1'>
          <div className='text-foreground text-sm'>
            {HOLDS_PROMPT_WORDS.intro}{' '}
            <HelpTip
              title={HOLDS_PROMPT_WORDS.whyTitle}
              linkLabel={HOLDS_PROMPT_WORDS.whyLabel}
              className='text-sm'
            >
              {HOLDS_PROMPT_WORDS.why}
            </HelpTip>
          </div>
          <p className='text-muted-foreground text-xs'>
            {HOLDS_PROMPT_WORDS.subtitle(mainName)}
          </p>
        </div>
        {HELD_KINDS.map((kind) => {
          const rows = unheld.filter((item) => item.kind === kind);
          if (rows.length === 0) return null;
          const section = HOLDS_PROMPT_WORDS.sections[kind];
          return (
            <section key={kind} className='space-y-2'>
              <SectionDivider label={section.title} />
              <p className='text-muted-foreground text-center text-xs'>
                {section.note}
              </p>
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
        <ModalFooterActions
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
      </div>
      {pickingFor && (
        <FormSheet
          isOpen
          isDrawerWhenShort
          title={HOLDS_PROMPT_WORDS.pickerTitle}
          onClose={() => setPickingForId(null)}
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
            onChange={(value) => {
              setPicks((current) => ({
                ...current,
                [pickingFor.id]: value === NO_ACCOUNT ? '' : value,
              }));
              setPickingForId(null);
            }}
          />
          <div className='mt-3'>
            <AddHereDoor
              canLink={false}
              kinds={['account']}
              onAdded={({ id }) => {
                setPicks((current) => ({ ...current, [pickingFor.id]: id }));
                setPickingForId(null);
              }}
            />
          </div>
        </FormSheet>
      )}
    </Subview>
  );
}

export default HeldInPromptScreen;
