import { useState, type ReactNode } from 'react';

import { Button, Input } from '@moondreamsdev/dreamer-ui/components';
import { ChevronRight, Eye, Trash2 } from 'lucide-react';

import AppToggle from '@/components/AppToggle';
import EmojiPicker from '@/components/EmojiPicker';
import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import { PillGroup } from '@/components/PillGroup';
import Subview from '@/components/Subview';
import type { QuestionStep } from '@/hooks/useQuestionFlow';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import AccountPicker from '@apps/runway/components/AccountPicker';
import PriorityMark from '@apps/runway/components/PriorityMark';
import type { KeptInDraft } from '@apps/runway/forms/edit/useKeptInDraft';
import type { Priority } from '@apps/runway/types';
import {
  ACCOUNT_WORDS,
  EDIT_PAGE_WORDS,
  HOLDS_PROMPT_WORDS,
  ITEM_SHEET_R2_WORDS,
  MAX_NAME_LENGTH,
  PRIORITIES,
  PRIORITY_LABELS,
} from '@apps/runway/constants';

const toTop = (node: HTMLElement | null) =>
  node?.closest('[data-subview-scroller]')?.scrollTo({ top: 0 });

const MONEY_STEPS = ['amount', 'target', 'max', 'refill', 'extras'];
const NO_ACCOUNT = 'none';
/** Questions whose few pills are quicker to tap on the page than behind a row. */
const INLINE_STEPS = ['repeats'];

export interface FormPageParts {
  steps: QuestionStep[];
  name: string;
  emoji: string | null;
  fallbackEmoji: string | null;
  onEmoji: (emoji: string) => void;
  isDirty: boolean;
  /** What an unsaved edit does, drawn under the fields so deleting stays last. */
  changes: ReactNode;
  onName: (name: string) => void;
  priority: { value: Priority | null; onChange: (value: Priority) => void };
  keptIn: KeptInDraft;
  underAmount?: ReactNode;
  limit?: { isSet: boolean; onClear: () => void };
}

export type RenderFormPage = (parts: FormPageParts) => ReactNode;

export interface FormSubpage {
  title: string;
  onBack: () => void;
}

export function EditShell({
  isOpen,
  onClose,
  title,
  actions,
  children,
}: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  if (!isOpen) return null;
  return (
    <Subview
      overlay
      isTitleWrapped
      title={title}
      onClose={onClose}
      headerAction={actions}
    >
      {/* The views of this page share one scroller, so each new one starts it over. */}
      <span key={title} ref={toTop} className='hidden' />
      {children}
    </Subview>
  );
}

function EditSection({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div role='group' aria-label={label} className='space-y-1.5'>
      <h3 className='text-muted-foreground text-sm font-medium'>{label}</h3>
      {children}
    </div>
  );
}

const BOX_CLASS = 'border-border bg-card rounded-2xl border px-3 py-2';

function EditRow({
  label,
  value,
  detail,
  onClick,
}: {
  label: string;
  value: ReactNode;
  detail?: ReactNode;
  onClick: () => void;
}) {
  return (
    <Button
      type='button'
      variant='tertiary'
      className={`${BOX_CLASS} text-foreground! h-auto min-h-14 w-full justify-between gap-2 px-3! py-2! text-left font-normal whitespace-normal`}
      onClick={onClick}
    >
      <span className='min-w-0 flex-1'>
        <span className='text-muted-foreground block text-xs'>{label}</span>
        <span className='block font-semibold break-words'>{value}</span>
        {detail && (
          <span className='text-muted-foreground block text-sm'>{detail}</span>
        )}
      </span>
      <ChevronRight
        className='text-muted-foreground h-5 w-5 shrink-0'
        aria-hidden='true'
      />
    </Button>
  );
}

interface EditPageProps extends FormPageParts {
  /** Step ids in the order the page draws them; a step it does not name is drawn last, so none is lost. */
  order: readonly string[];
  labels: Record<string, string>;
  isPicking: boolean;
  onPicking: (isPicking: boolean) => void;
  onDelete: (() => void) | null;
}

export function EditPage({
  steps,
  name,
  onName,
  emoji,
  fallbackEmoji,
  onEmoji,
  isDirty,
  changes,
  priority,
  keptIn,
  underAmount,
  limit,
  order,
  labels,
  isPicking,
  onPicking,
  onDelete,
}: EditPageProps) {
  const { isHidden, toggle } = useValuesHidden();
  // Only the switch closes it: emptying the box to retype the figure must not take the box away.
  const [isLimitOpen, setIsLimitOpen] = useState(() => !!limit?.isSet);
  const [openId, setOpenId] = useState<string | null>(null);
  const isLimited = !!limit && (limit.isSet || isLimitOpen);
  const getRank = (id: string) => {
    const rank = order.indexOf(id);
    return rank === -1 ? order.length : rank;
  };
  const shown = [
    ...steps.filter((step) => !['emoji', 'refill'].includes(step.id)),
    ...(keptIn.accounts.length > 0 ? [{ id: 'keptIn' }] : []),
  ].sort((a, b) => getRank(a.id) - getRank(b.id));
  const refill = steps.find((step) => step.id === 'refill');
  const openStep = steps.find((step) => step.id === openId) ?? null;
  const close = () => setOpenId(null);
  const labelOf = (step: QuestionStep) => labels[step.id] ?? step.summaryLabel;

  const row = (step: QuestionStep) => (
    <EditRow
      label={labelOf(step)}
      value={
        step.summaryValue ||
        (isHidden ? EDIT_PAGE_WORDS.hidden : EDIT_PAGE_WORDS.notSet)
      }
      detail={step.summaryDetail}
      onClick={() => setOpenId(step.id)}
    />
  );

  const renderControl = (step: QuestionStep, moveOn: () => void) =>
    isHidden && MONEY_STEPS.includes(step.id) ? (
      <Button
        type='button'
        variant='secondary'
        className='text-foreground! h-auto min-h-11 w-full justify-between gap-2 rounded-2xl px-3! py-2 text-left font-normal'
        data-sensitive=''
        onClick={toggle}
      >
        <span>{ITEM_SHEET_R2_WORDS.showToChange}</span>
        <Eye className='text-muted-foreground h-5 w-5' aria-hidden='true' />
      </Button>
    ) : (
      <div className='space-y-3'>{step.render({ moveOn })}</div>
    );

  const renderItem = (id: string) => {
    if (id === 'keptIn') {
      return (
        <EditRow
          label={ACCOUNT_WORDS.keptInLabel}
          value={
            keptIn.accounts.find((account) => account.id === keptIn.holderId)
              ?.name ?? HOLDS_PROMPT_WORDS.notSure
          }
          onClick={() => setOpenId('keptIn')}
        />
      );
    }
    const step = steps.find((entry) => entry.id === id);
    if (!step) return null;
    if (id === 'name') {
      return (
        <label className={`${BOX_CLASS} block`}>
          <span className='text-muted-foreground block text-xs'>
            {labelOf(step)}
          </span>
          <Input
            variant='base'
            className='h-auto w-full bg-transparent p-0! text-base font-semibold'
            maxLength={MAX_NAME_LENGTH}
            value={name}
            onChange={(event) => onName(event.target.value)}
          />
        </label>
      );
    }
    if (id === 'priority') {
      return (
        <EditSection label={labelOf(step)}>
          <PillGroup
            label={labelOf(step)}
            options={PRIORITIES.map((value) => ({
              value,
              label: PRIORITY_LABELS[value],
              icon: <PriorityMark kind={value} size='small' />,
            }))}
            value={priority.value}
            onChange={priority.onChange}
          />
        </EditSection>
      );
    }
    if (id === 'max' && limit) {
      return (
        <div className='space-y-2'>
          <label
            className={`${BOX_CLASS} flex min-h-14 items-center justify-between gap-3`}
          >
            <span>
              <span className='block font-semibold'>
                {EDIT_PAGE_WORDS.stopLimit}
              </span>
              {!isLimited && (
                <span className='text-muted-foreground block text-sm'>
                  {EDIT_PAGE_WORDS.limitOff}
                </span>
              )}
            </span>
            <AppToggle
              aria-label={EDIT_PAGE_WORDS.stopLimit}
              checked={isLimited}
              onCheckedChange={(checked) => {
                setIsLimitOpen(checked);
                if (checked) setOpenId('max');
                else limit.onClear();
              }}
            />
          </label>
          {isLimited && (
            <>
              {row(step)}
              {refill && row(refill)}
              <p className='text-muted-foreground text-sm'>
                {EDIT_PAGE_WORDS.limitOn(name)}
              </p>
            </>
          )}
        </div>
      );
    }
    if (INLINE_STEPS.includes(id)) {
      return (
        <EditSection label={labelOf(step)}>
          {renderControl(step, () => undefined)}
        </EditSection>
      );
    }
    if (id === 'amount' && underAmount && !isHidden) {
      return (
        <div className='space-y-2'>
          {row(step)}
          {underAmount}
        </div>
      );
    }
    return row(step);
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
    <div className='space-y-3'>
      <div className='flex justify-center'>
        <Button
          type='button'
          variant='tertiary'
          className='h-auto flex-col gap-1 p-0!'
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
          <span className='bg-accent text-accent-foreground rounded-full px-3 py-0.5 text-sm font-medium'>
            {EDIT_PAGE_WORDS.change}
          </span>
        </Button>
      </div>
      {shown.map(({ id }) => (
        <div key={id}>{renderItem(id)}</div>
      ))}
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
      {(openStep !== null || openId === 'keptIn') && (
        <FormSheet
          isOpen
          title={openStep ? openStep.title : ACCOUNT_WORDS.keptInLabel}
          onClose={close}
        >
          <div className='space-y-4'>
            {openStep ? (
              renderControl(openStep, close)
            ) : (
              <AccountPicker
                label={ACCOUNT_WORDS.keptInLabel}
                accounts={keptIn.accounts}
                none={{ value: NO_ACCOUNT, label: HOLDS_PROMPT_WORDS.notSure }}
                value={keptIn.holderId ?? NO_ACCOUNT}
                onChange={(value) => {
                  keptIn.pick(value === NO_ACCOUNT ? null : value);
                  close();
                }}
              />
            )}
            <ModalFooterActions
              rightActions={
                <Button type='button' onClick={close}>
                  {EDIT_PAGE_WORDS.done}
                </Button>
              }
            />
          </div>
        </FormSheet>
      )}
    </div>
  );
}
