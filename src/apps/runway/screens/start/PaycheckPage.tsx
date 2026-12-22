import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { ChevronDown, ChevronRight } from 'lucide-react';

import InlineNotice from '@/components/InlineNotice';
import SensitiveValue from '@/components/SensitiveValue';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { MaskedText } from '@apps/runway/components/MaskedText';
import NeedsALookRow from '@apps/runway/components/NeedsALookRow';
import PriorityMark from '@apps/runway/components/PriorityMark';
import {
  PRIORITY_LABELS,
  PRIORITY_MEANINGS,
  SETUP_FLOW_WORDS,
} from '@apps/runway/constants';
import SetupPage from '@apps/runway/screens/start/SetupPage';
import type { SetupAnswers, SetupPick } from '@apps/runway/utils/setupAnswers';
import { getLeftOut, previewFirstPaycheck } from '@apps/runway/utils/setupPlan';
import type { DateOnly } from '@apps/runway/types';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents, formatCentsShort } from '@/utils/moneyUtils';

const PARTS = ['must', 'should', 'want', 'free'] as const;
type Part = (typeof PARTS)[number];

const PART_FILL: Record<Part, string> = {
  must: 'bg-(--runway-must-ink)',
  should: 'bg-(--runway-should-ink)',
  want: 'bg-(--runway-want-ink)',
  free: 'bg-(--runway-free-ink)',
};

const getPartWords = (part: Part) =>
  part === 'free'
    ? { name: SETUP_FLOW_WORDS.freeName, sub: SETUP_FLOW_WORDS.freeSub }
    : { name: PRIORITY_LABELS[part], sub: PRIORITY_MEANINGS[part] };

interface PaycheckPageProps {
  answers: SetupAnswers;
  today: DateOnly;
  primary: { label: string; isBusy: boolean; onClick: () => void };
  notice: string | null;
  onOpenPick: (pick: SetupPick) => void;
  onAddPay: () => void;
}

function PaycheckPage({
  answers,
  today,
  primary,
  notice,
  onOpenPick,
  onAddPay,
}: PaycheckPageProps) {
  const { isHidden } = useValuesHidden();
  const preview = previewFirstPaycheck(answers, today);
  const leftOut = getLeftOut(answers, today);
  const [openPart, setOpenPart] = useState<Part | null>(
    () => PARTS.find((part) => (preview?.parts[part] ?? 0) > 0) ?? null,
  );
  const openPick = (id: string) => {
    const pick = answers.picks.find((entry) => entry.id === id);
    if (pick) onOpenPick(pick);
  };

  if (!preview) {
    return (
      <SetupPage
        title={SETUP_FLOW_WORDS.paycheckWaiting}
        footer={
          <Button type='button' size='lg' onClick={onAddPay}>
            {SETUP_FLOW_WORDS.addPay}
          </Button>
        }
      >
        <p className='text-muted-foreground'>{SETUP_FLOW_WORDS.noPay}</p>
      </SetupPage>
    );
  }

  const total = PARTS.reduce((sum, part) => sum + preview.parts[part], 0);

  return (
    <SetupPage
      title={SETUP_FLOW_WORDS.paycheckTitle(
        formatDateOrdinalUTC(preview.payOn),
      )}
      footer={
        <>
          {notice && (
            <div role='alert'>
              <InlineNotice tone='warning'>{notice}</InlineNotice>
            </div>
          )}
          <Button
            type='button'
            size='lg'
            loading={primary.isBusy}
            disabled={primary.isBusy}
            onClick={primary.onClick}
          >
            {primary.label}
          </Button>
        </>
      }
    >
      <div className='space-y-2'>
        <p className='text-5xl font-semibold tracking-tight tabular-nums'>
          <SensitiveValue>{formatCents(preview.payCents)}</SensitiveValue>
        </p>
        <div
          className='bg-muted flex h-3 gap-0.5 overflow-hidden rounded-full'
          role='img'
          aria-label={SETUP_FLOW_WORDS.barLabel}
        >
          {/* Left empty while amounts are hidden, so it gives no share away. */}
          {PARTS.filter((part) => !isHidden && preview.parts[part] > 0).map(
            (part) => (
              <span
                key={part}
                className={PART_FILL[part]}
                style={{
                  flexGrow: preview.parts[part] / total,
                  flexBasis: 0,
                }}
              />
            ),
          )}
        </div>
        {preview.isRange && (
          <p className='text-muted-foreground text-sm'>
            {SETUP_FLOW_WORDS.rangeNote}
          </p>
        )}
      </div>

      {preview.shortfalls.length > 0 && isHidden && <NeedsALookRow />}
      {preview.shortfalls.length > 0 && !isHidden && (
        <div className='divide-y divide-(--runway-warning-edge) overflow-hidden rounded-2xl border border-(--runway-warning-edge) bg-(--runway-warning-soft)'>
          {preview.shortfalls.map((entry) => (
            <Button
              key={entry.pickId}
              type='button'
              variant='tertiary'
              className='text-foreground! h-auto min-h-11 w-full justify-between gap-3 rounded-none px-4 py-2 text-left whitespace-normal'
              onClick={() => openPick(entry.pickId)}
            >
              <span className='min-w-0 flex-1 wrap-anywhere'>
                {SETUP_FLOW_WORDS.short(
                  formatCentsShort(entry.shortCents),
                  entry.name,
                )}
              </span>
              <ChevronRight className='size-4 shrink-0' aria-hidden='true' />
            </Button>
          ))}
        </div>
      )}

      <div className='border-border divide-border bg-card divide-y overflow-hidden rounded-2xl border'>
        {PARTS.map((part) => {
          const words = getPartWords(part);
          const rows = preview.rows.filter((row) => row.priority === part);
          const isOpen = openPart === part && rows.length > 0;
          return (
            <div key={part}>
              <Button
                type='button'
                variant='tertiary'
                className='text-foreground! h-auto min-h-16 w-full justify-start gap-3 rounded-none px-3 py-2 text-left font-normal'
                aria-expanded={rows.length > 0 ? isOpen : undefined}
                onClick={() => setOpenPart(isOpen ? null : part)}
              >
                <PriorityMark kind={part} className='size-9 rounded-full' />
                <span className='min-w-0 flex-1'>
                  <span className='block font-medium'>{words.name}</span>
                  <span className='text-muted-foreground block text-sm'>
                    {words.sub}
                  </span>
                </span>
                <SensitiveValue className='shrink-0 font-semibold tabular-nums'>
                  {formatCentsShort(preview.parts[part])}
                </SensitiveValue>
                <ChevronDown
                  className={join(
                    'text-muted-foreground size-4 shrink-0',
                    isOpen && 'rotate-180',
                    rows.length === 0 && 'invisible',
                  )}
                  aria-hidden='true'
                />
              </Button>
              {isOpen && (
                <ul className='pb-2'>
                  {rows.map((row) => (
                    <li key={row.pickId}>
                      <Button
                        type='button'
                        variant='tertiary'
                        className='text-foreground! h-auto min-h-10 w-full justify-between gap-3 rounded-none py-1.5 pr-10 pl-15 text-left font-normal whitespace-normal'
                        onClick={() => openPick(row.pickId)}
                      >
                        <span className='min-w-0 flex-1 wrap-anywhere'>
                          {row.name}
                        </span>
                        <SensitiveValue className='text-muted-foreground shrink-0 tabular-nums'>
                          {formatCentsShort(row.cents)}
                        </SensitiveValue>
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>

      {preview.dueBeforePayday.map((entry) => (
        <p key={entry.pickId} className='text-muted-foreground text-sm'>
          {SETUP_FLOW_WORDS.dueBefore(
            entry.name,
            formatDateOrdinalUTC(entry.dueOn),
          )}
        </p>
      ))}

      {preview.weeks && (
        <ul className='grid grid-cols-2 gap-2'>
          {preview.weeks.map((cents, index) => (
            <li
              key={index}
              className='border-border bg-card rounded-xl border p-3'
            >
              <p className='text-muted-foreground text-sm'>
                {SETUP_FLOW_WORDS.week(index + 1)}
              </p>
              <p className='font-semibold'>
                <MaskedText>
                  {SETUP_FLOW_WORDS.toSpend(formatCentsShort(cents))}
                </MaskedText>
              </p>
            </li>
          ))}
        </ul>
      )}

      {leftOut.length > 0 && (
        <Button
          type='button'
          variant='tertiary'
          className='text-muted-foreground! h-auto min-h-10 w-full justify-start px-1 text-left font-normal whitespace-normal'
          onClick={() => onOpenPick(leftOut[0]!)}
        >
          <span className='min-w-0 wrap-anywhere'>
            {SETUP_FLOW_WORDS.notIn(
              leftOut.map((pick) => pick.name).join(', '),
            )}
          </span>
        </Button>
      )}
    </SetupPage>
  );
}

export default PaycheckPage;
