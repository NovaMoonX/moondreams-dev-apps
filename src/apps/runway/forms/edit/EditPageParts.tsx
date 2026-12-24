import { useState, type ReactNode } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { Eye, Trash2 } from 'lucide-react';

import AppToggle from '@/components/AppToggle';
import EmojiPicker from '@/components/EmojiPicker';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { useAuth } from '@/hooks/useAuth';
import type { QuestionStep } from '@/hooks/useQuestionFlow';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import AccountPicker from '@apps/runway/components/AccountPicker';
import {
  ACCOUNT_WORDS,
  EDIT_PAGE_WORDS,
  HOLDS_PROMPT_WORDS,
  ITEM_SHEET_R2_WORDS,
} from '@apps/runway/constants';
import { getHolderById } from '@apps/runway/engine/accounts';
import { useHoldsUndo } from '@apps/runway/hooks/useHoldsUndo';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { setAccountHolds } from '@apps/runway/store/actions/accountActions';
import { selectAccounts } from '@apps/runway/store/selectors/runwaySelectors';

const MONEY_STEPS = ['amount', 'target', 'max', 'refill', 'extras'];
const NO_ACCOUNT = 'none';

export interface FormPageParts {
  steps: QuestionStep[];
  name: string;
  emoji: string | null;
  fallbackEmoji: string | null;
  onEmoji: (emoji: string) => void;
  isDirty: boolean;
  /** What an unsaved edit does, drawn under the fields so deleting stays last. */
  changes: ReactNode;
  limit?: { isSet: boolean; onClear: () => void };
}

export type RenderFormPage = (parts: FormPageParts) => ReactNode;

export interface FormSubpage {
  title: string;
  onBack: () => void;
}

function EditSection({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div role='group' aria-label={label} className='space-y-2'>
      <h3 className='text-muted-foreground text-sm font-medium'>{label}</h3>
      {children}
    </div>
  );
}

function KeptInSection({ itemId, name }: { itemId: string; name: string }) {
  const { user } = useAuth();
  const accounts = useAppSelector(selectAccounts);
  const { addToast } = useToast();
  const toastHoldsSaved = useHoldsUndo();
  const [isSaving, setIsSaving] = useState(false);
  if (accounts.length === 0) return null;
  const holder =
    accounts.find(
      (account) => account.id === getHolderById(accounts)[itemId],
    ) ?? null;

  const save = async (value: string) => {
    const chosen = accounts.find((account) => account.id === value) ?? null;
    const target = chosen ?? holder;
    if (!user || !target || isSaving || chosen?.id === holder?.id) return;
    setIsSaving(true);
    try {
      const written = await setAccountHolds(
        user.uid,
        await getRunwayEncryption(user.uid),
        target.id,
        (current) =>
          chosen
            ? Array.from(new Set([...current, itemId]))
            : current.filter((id) => id !== itemId),
        accounts,
        (id) => (id === itemId ? name : ''),
      );
      toastHoldsSaved(ACCOUNT_WORDS.holdsSaved(target.name), written);
    } catch (saveError) {
      addToast({
        title: getErrorMessage(saveError, ACCOUNT_WORDS.failed),
        type: 'error',
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <EditSection label={ACCOUNT_WORDS.keptInLabel}>
      <AccountPicker
        label={ACCOUNT_WORDS.keptInLabel}
        accounts={accounts}
        none={{ value: NO_ACCOUNT, label: HOLDS_PROMPT_WORDS.notSure }}
        value={holder?.id ?? NO_ACCOUNT}
        onChange={(value) => void save(value)}
      />
      <p className='text-muted-foreground text-xs'>
        {EDIT_PAGE_WORDS.savedAtOnce}
      </p>
    </EditSection>
  );
}

interface EditPageProps extends FormPageParts {
  itemId: string;
  /** Step ids in the order the page draws them; a step it does not name is drawn last, so none is lost. */
  order: readonly string[];
  labels: Record<string, string>;
  keptInAfter: string;
  isPicking: boolean;
  onPicking: (isPicking: boolean) => void;
  onDelete: (() => void) | null;
}

export function EditPage({
  steps,
  name,
  emoji,
  fallbackEmoji,
  onEmoji,
  isDirty,
  changes,
  limit,
  itemId,
  order,
  labels,
  keptInAfter,
  isPicking,
  onPicking,
  onDelete,
}: EditPageProps) {
  const { isHidden, toggle } = useValuesHidden();
  // Only the switch closes it: emptying the box to retype the figure must not take the box away.
  const [isLimitOpen, setIsLimitOpen] = useState(() => !!limit?.isSet);
  const isLimited = !!limit && (limit.isSet || isLimitOpen);
  const getRank = (id: string) => {
    const rank = order.indexOf(id);
    return rank === -1 ? order.length : rank;
  };
  const shown = steps
    .filter((step) => step.id !== 'emoji' && step.id !== 'refill')
    .sort((a, b) => getRank(a.id) - getRank(b.id));
  const refill = steps.find((step) => step.id === 'refill');

  const renderControl = (step: QuestionStep) =>
    isHidden && MONEY_STEPS.includes(step.id) ? (
      <Button
        type='button'
        variant='secondary'
        className='text-foreground! h-auto min-h-11 w-full justify-between gap-2 rounded-2xl px-3! py-2 text-left font-normal'
        data-sensitive=''
        onClick={toggle}
      >
        <span>
          {step.summaryValue || EDIT_PAGE_WORDS.hidden} ·{' '}
          {ITEM_SHEET_R2_WORDS.showToChange}
        </span>
        <Eye className='text-muted-foreground h-5 w-5' aria-hidden='true' />
      </Button>
    ) : (
      <div className='space-y-3'>
        {step.render({ moveOn: () => undefined })}
      </div>
    );

  const renderStep = (step: QuestionStep) => {
    if (step.id === 'max' && limit) {
      return (
        <div className='space-y-3'>
          <label className='flex min-h-11 items-center justify-between gap-3'>
            <span className='font-medium'>{EDIT_PAGE_WORDS.stopLimit}</span>
            <AppToggle
              aria-label={EDIT_PAGE_WORDS.stopLimit}
              checked={isLimited}
              onCheckedChange={(checked) => {
                setIsLimitOpen(checked);
                if (!checked) limit.onClear();
              }}
            />
          </label>
          {isLimited && renderControl(step)}
          <p className='text-muted-foreground text-sm'>
            {isLimited
              ? EDIT_PAGE_WORDS.limitOn(name)
              : EDIT_PAGE_WORDS.limitOff}
          </p>
          {isLimited && refill && (
            <EditSection label={refill.summaryLabel}>
              {renderControl(refill)}
            </EditSection>
          )}
        </div>
      );
    }
    return (
      <EditSection label={labels[step.id] ?? step.summaryLabel}>
        {renderControl(step)}
      </EditSection>
    );
  };

  if (isPicking) {
    return (
      <EmojiPicker
        value={emoji ?? ''}
        onPick={(picked) => {
          onEmoji(picked);
          onPicking(false);
        }}
        onRemove={() => {
          onEmoji('');
          onPicking(false);
        }}
      />
    );
  }

  return (
    <div className='space-y-6'>
      <div className='flex items-center justify-between gap-3'>
        <Button
          type='button'
          variant='tertiary'
          className='h-auto gap-3 p-0!'
          aria-label={EDIT_PAGE_WORDS.changeEmoji}
          onClick={() => onPicking(true)}
        >
          <span
            aria-hidden='true'
            className='bg-accent flex h-16 w-16 items-center justify-center rounded-2xl text-4xl'
          >
            {emoji || fallbackEmoji || (
              <span className='text-3xl font-semibold'>
                {Array.from(name.trim())[0]?.toUpperCase()}
              </span>
            )}
          </span>
          <span className='bg-accent text-accent-foreground rounded-full px-3 py-1 text-sm font-medium'>
            {EDIT_PAGE_WORDS.change}
          </span>
        </Button>
        <ValuesEyeButton />
      </div>
      {shown.map((step) => (
        <div key={step.id} className='space-y-6'>
          {renderStep(step)}
          {step.id === keptInAfter && (
            <KeptInSection itemId={itemId} name={name} />
          )}
        </div>
      ))}
      {!shown.some((step) => step.id === keptInAfter) && (
        <KeptInSection itemId={itemId} name={name} />
      )}
      {changes}
      {onDelete && (
        <div className='space-y-1 text-center'>
          <Button
            type='button'
            variant='tertiary'
            className='text-destructive! min-h-11 gap-2'
            disabled={isDirty}
            onClick={onDelete}
          >
            <Trash2 className='h-4 w-4 shrink-0' aria-hidden='true' />
            {EDIT_PAGE_WORDS.deleteNamed(name)}
          </Button>
          {isDirty && (
            <p className='text-muted-foreground text-xs'>
              {EDIT_PAGE_WORDS.saveFirst}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
