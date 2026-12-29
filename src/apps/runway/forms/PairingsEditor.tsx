import { isSavingFor } from '@apps/runway/engine/pace';
import { useEffect, useRef, useState } from 'react';
import { ChevronRight } from 'lucide-react';

import {
  Button,
  Form,
  FormFactories,
} from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import RevealChip from '@/components/RevealChip';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useAppSelector } from '@/store';
import EffectPreview from '@apps/runway/components/EffectPreview';
import ItemBadge from '@apps/runway/components/ItemBadge';
import { useLiveEmojiResolver } from '@apps/runway/hooks/useItemEmoji';
import { getErrorMessage } from '@/utils/errorUtils';
import {
  formatCents,
  parseMoneyToCents,
  parsePercentToBps,
} from '@/utils/moneyUtils';
import {
  CHANGE_WORDS,
  ITEM_SHEET_WORDS,
  MAX_PAIRINGS,
  PAIRING_STOP_WORDS,
  PAY_SHARE_WORDS,
} from '@apps/runway/constants';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import InlineNotice from '@/components/InlineNotice';
import PairingRowSheet, {
  type PairingRow,
} from '@apps/runway/forms/PairingRowSheet';
import ChangeSteps from '@apps/runway/components/ChangeSteps';
import ChangeReason from '@apps/runway/components/ChangeReason';
import { changeField } from '@apps/runway/forms/changeField';
import { ChangeFlowContext } from '@apps/runway/forms/changeFlowContext';
import { useChangeFlow } from '@apps/runway/forms/useChangeFlow';
import { takesWholePay } from '@apps/runway/engine/comingDays';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { useEnvelopesByUse } from '@apps/runway/hooks/useEnvelopesByUse';
import {
  selectBillPayments,
  selectBills,
  selectGoals,
  selectItemNames,
} from '@apps/runway/store/selectors/runwaySelectors';
import type {
  MoneyRange,
  Pairing,
  PairingAmount,
  PayLineSealed,
  SourceSealed,
} from '@apps/runway/types';
import {
  describeAmount,
  getShareBps,
  SHARE_BPS,
} from '@apps/runway/utils/fundingText';

interface PairingsFormData {
  rows: PairingRow[];
}

interface PairingsEditorProps {
  isOpen: boolean;
  onClose: () => void;
  /** Where cancelling goes, when that is not where saving goes (back to the sheet it opened from). */
  onCancel?: () => void;
  title: string;
  /** Who the money comes from, in the person's words: "Main job", "this pay". */
  fromLabel: string;
  /** Pairings that are shown but not changed here. */
  locked: readonly Pairing[];
  /** The pairings to change; they start as rows. */
  initial: readonly Pairing[];
  /** Saves a day's own set. */
  onSave?: (pairings: Pairing[]) => Promise<void>;
  /** A source or pay line whose set this changes: a version from a date, with the effect shown first. */
  change?: {
    itemId: string;
    kind: 'source' | 'payLine';
    current: SourceSealed | PayLineSealed;
  };
  /** A one-time pay that is planned with: its rows that take less than all of it say the rest goes to the plan, and offer to keep it free. */
  oncePay?: { amount: MoneyRange; onKeepFree: () => void };
  /** What the pay brings, shown as All of it's figure; null when the set covers several pays. */
  payAmount?: MoneyRange | null;
  /** Shown when a set of pairings can be cleared back to the plan. */
  note?: string;
  /** The income day whose own set this changes: its effect is shown before saving, and an amount for a bill is held to what the bill still needs. */
  day?: {
    dayKey: string;
    payLineId: string;
    sourceId: string | null;
    on: number;
  };
}

const { custom } = FormFactories;

const EMPTY_SOURCE: SourceSealed = { name: '', pairings: [] };

const isAllOfIt = (amount: PairingAmount) =>
  amount.kind === 'percent' &&
  amount.of === 'dayMoney' &&
  amount.bps === 10_000;

const blankRow = (key: number): PairingRow => ({
  key,
  targetItemId: null,
  mode: 'exact',
  of: 'dayMoney',
  amount: '',
  share: 'full',
  topUp: false,
});

const toAmount = (row: PairingRow): PairingAmount | null => {
  if (row.mode === 'rest') return { kind: 'rest' };
  if (row.mode === 'bill') {
    const bps = getShareBps(row);
    return bps === null ? null : { kind: 'billShare', bps };
  }
  if (row.mode === 'percent') {
    const bps = parsePercentToBps(row.amount);
    return bps === null ? null : { kind: 'percent', bps, of: row.of };
  }
  const cents = parseMoneyToCents(row.amount);
  return cents === null || cents <= 0 ? null : { kind: 'exact', cents };
};

const toRow = (pairing: Pairing, key: number): PairingRow => {
  const { amount } = pairing;
  return {
    key,
    targetItemId: pairing.targetItemId,
    mode: amount.kind === 'billShare' ? 'bill' : amount.kind,
    of: amount.kind === 'percent' ? amount.of : 'dayMoney',
    amount:
      amount.kind === 'exact'
        ? (amount.cents / 100).toFixed(2)
        : amount.kind === 'percent' ||
            (amount.kind === 'billShare' &&
              amount.bps !== SHARE_BPS.full &&
              amount.bps !== SHARE_BPS.half)
          ? String(amount.bps / 100)
          : '',
    share:
      amount.kind !== 'billShare' || amount.bps === SHARE_BPS.full
        ? 'full'
        : amount.bps === SHARE_BPS.half
          ? 'half'
          : 'other',
    topUp: pairing.topUpFromAnySource,
  };
};

const capitalize = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

const getBlocker = (rows: PairingRow[], canBeEmpty: boolean) => {
  if (rows.length === 0)
    return canBeEmpty ? null : 'Add something to pay first from this money.';
  if (rows.some((row) => row.targetItemId === null))
    return 'Pick what each one pays first.';
  const ids = rows.map((row) => row.targetItemId);
  if (new Set(ids).size !== ids.length)
    return 'Each bill, envelope or goal can be listed once.';
  if (rows.some((row) => toAmount(row) === null))
    return 'Enter an amount for each one.';
  if (rows.filter((row) => row.mode === 'rest').length > 1)
    return 'Only one can take the rest.';
  return null;
};

/** Hands the form field's own change callback to the sheet, so a row edited in place of the list still writes into the field. */
function ValueChangeHandle({
  onChange,
  targetRef,
}: {
  onChange: (rows: PairingRow[]) => void;
  targetRef: { current: ((rows: PairingRow[]) => void) | null };
}) {
  useEffect(() => {
    targetRef.current = onChange;
  });
  return null;
}

/** Says which bills, envelopes and goals a source, pay line or day sends its money to, and whether a short one is topped up from the rest of the pool. */
function PairingsEditor({
  isOpen,
  onClose,
  onCancel,
  title,
  fromLabel,
  locked,
  initial,
  onSave,
  change,
  oncePay,
  payAmount = null,
  note,
  day,
}: PairingsEditorProps) {
  const today = todayAsUtcDate();
  const { isHidden } = useValuesHidden();
  const billPayments = useAppSelector((state) =>
    selectBillPayments(state, today),
  );
  const { envelopes } = useEnvelopesByUse(today);
  const bills = useAppSelector((state) => selectBills(state, today));
  const goals = useAppSelector((state) => selectGoals(state, today));
  const items = useAppSelector((state) => state.runway.items);
  const itemNames = useAppSelector(selectItemNames);
  const emojiOf = useLiveEmojiResolver();
  const [initialData] = useState<PairingsFormData>(() => ({
    rows: initial.length > 0 || change ? initial.map(toRow) : [blankRow(0)],
  }));
  const [formData, setFormData] = useState<PairingsFormData>(initialData);
  const [nextKey, setNextKey] = useState(initialData.rows.length);
  const changeRows = useRef<((rows: PairingRow[]) => void) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [editingKey, setEditingKey] = useState<number | null>(
    initialData.rows.length === 1 && initial.length === 0 && !change ? 0 : null,
  );
  const [newKeys, setNewKeys] = useState<number[]>(
    initial.length === 0 && !change ? [0] : [],
  );

  const targets = [...envelopes, ...bills, ...goals].map(
    ({ item, version }) => ({
      value: item.id,
      label: version.payload.name,
      emoji: emojiOf(
        version.payload.emoji,
        'groupId' in version.payload ? version.payload.groupId : null,
      ),
      kind: version.kind,
    }),
  );
  const nameOf = (id: string) =>
    targets.find((target) => target.value === id)?.label ??
    itemNames.find((entry) => entry.id === id)?.name ??
    'Something removed';
  const getStopText = (id: string | null) => {
    if (id === null) return null;
    const header = items.find((item) => item.id === id);
    if (header?.archivedAt != null && header.archivedAt <= today)
      return PAIRING_STOP_WORDS.archived;
    if (header?.endedAt != null && header.endedAt < today)
      return PAIRING_STOP_WORDS.ended(formatDateOrdinalUTC(header.endedAt));
    const goal = goals.find((entry) => entry.item.id === id);
    if (goal && !isSavingFor(goal.version.payload))
      return PAIRING_STOP_WORDS.notSaving;
    const envelope = envelopes.find((entry) => entry.item.id === id);
    if (envelope?.version.payload.funding.cadence.kind === 'none')
      return PAIRING_STOP_WORDS.paused;
    return null;
  };
  const lockedIds = new Set(locked.map((pairing) => pairing.targetItemId));
  const choices = targets
    .filter((target) => !lockedIds.has(target.value))
    .map(({ value, label, emoji, kind }) => ({
      value,
      text: label,
      emoji,
      kind,
      description:
        kind === 'bill' ? 'Bill' : kind === 'goal' ? 'Goal' : 'Envelope',
    }));
  const blocker = getBlocker(formData.rows, change !== undefined);

  /** What a bill's payment still needs, so an exact amount on its day never asks for more. */
  const getNeed = (id: string | null) => {
    if (!day || id === null) return null;
    const payments = billPayments[id];
    const payment = payments?.find(
      (entry, index) =>
        entry.paid === null &&
        entry.dueOn >= day.on &&
        (index === 0 || payments[index - 1].dueOn < day.on),
    );
    return payment
      ? {
          totalCents: payment.totalCents,
          setAsideCents: payment.fundedCents,
          maxCents: Math.max(0, payment.totalCents - payment.fundedCents),
        }
      : null;
  };
  const getBillBase = (id: string | null) => {
    const payload = bills.find((entry) => entry.item.id === id)?.version
      .payload;
    return payload
      ? {
          cents: payload.amount.highCents,
          lowCents: payload.amount.lowCents,
          isRanged: payload.amount.lowCents !== payload.amount.highCents,
          isUndated: payload.timing.schedule.anchor === null,
          hasPaymentAhead: (billPayments[id ?? ''] ?? []).some(
            (entry) => entry.dueOn >= (day?.on ?? today),
          ),
        }
      : null;
  };
  const buildPairings = (rows: PairingRow[]) =>
    rows.flatMap((row): Pairing[] => {
      const amount = toAmount(row);
      if (row.targetItemId === null || amount === null) return [];
      const need = getNeed(row.targetItemId);
      return [
        {
          targetItemId: row.targetItemId,
          amount:
            amount.kind === 'exact' && need !== null
              ? { kind: 'exact', cents: Math.min(amount.cents, need.maxCents) }
              : amount,
          topUpFromAnySource: row.topUp,
        },
      ];
    });

  const candidate =
    change && blocker === null
      ? {
          ...change.current,
          pairings: [...locked, ...buildPairings(formData.rows)],
        }
      : null;
  const dayPairings = buildPairings(formData.rows);
  const isDayChanged =
    day !== undefined &&
    change === undefined &&
    blocker === null &&
    JSON.stringify(dayPairings) !== JSON.stringify(initial);
  const dayChangeJson =
    isDayChanged && day
      ? JSON.stringify({
          kind: 'dayPairings',
          day,
          pairings: [...locked, ...dayPairings],
        })
      : null;
  const flow = useChangeFlow({
    itemId: change?.itemId ?? '',
    kind: change?.kind ?? 'payLine',
    current: change?.current ?? EMPTY_SOURCE,
    candidate,
    onDone: onClose,
  });
  const editBlocker = flow.getBlocker(blocker);
  const isDirty =
    JSON.stringify(formData) !== JSON.stringify(initialData) ||
    (change !== undefined &&
      (flow.note.trim() !== '' ||
        JSON.stringify(flow.from) !== JSON.stringify(flow.initialFrom)));
  const requestClose = useDiscardGuard({
    isDirty,
    isBusy: isSaving || flow.isSaving,
    onClose: onCancel ?? onClose,
  });

  const handleSave = async () => {
    const pairings = buildPairings(formData.rows);
    setError(null);
    setIsSaving(true);
    try {
      await onSave?.(pairings);
      onClose();
    } catch (saveError) {
      setError(
        getErrorMessage(saveError, 'This did not save. Nothing was changed.'),
      );
    } finally {
      setIsSaving(false);
    }
  };

  const addRow = (
    rows: PairingRow[],
    onChange: (rows: PairingRow[]) => void,
  ) => {
    setNextKey(nextKey + 1);
    setNewKeys((keys) => [...keys, nextKey]);
    setEditingKey(nextKey);
    onChange([...rows, blankRow(nextKey)]);
  };
  const getRowAmountText = (row: PairingRow) => {
    const amount = toAmount(row);
    return amount === null
      ? row.mode === 'percent' || row.mode === 'bill'
        ? 'Percent not set'
        : 'Amount not set'
      : amount.kind === 'billShare'
        ? `${capitalize(describeAmount(amount))} ${day ? 'from this pay' : 'each pay'}`
        : amount.kind === 'exact'
          ? day
            ? `Asks ${describeAmount(amount)} of this pay`
            : `${describeAmount(amount)} each pay`
          : day && isAllOfIt(amount)
            ? ITEM_SHEET_WORDS.allOfThisPay
            : describeAmount(amount, fromLabel);
  };

  const getCapNote = (row: PairingRow) => {
    const need = getNeed(row.targetItemId);
    const typed = row.mode === 'exact' ? parseMoneyToCents(row.amount) : null;
    if (need === null || typed === null || typed <= need.maxCents) return null;
    if (isHidden)
      return PAY_SHARE_WORDS.overCapHidden(nameOf(row.targetItemId ?? ''));
    return PAY_SHARE_WORDS.capped(
      nameOf(row.targetItemId ?? ''),
      formatCents(need.totalCents),
      need.setAsideCents > 0 ? formatCents(need.setAsideCents) : '',
      formatCents(need.maxCents),
    );
  };
  const editingRow =
    formData.rows.find((row) => row.key === editingKey) ?? null;
  const patchRows = (rows: PairingRow[]) => {
    changeRows.current?.(rows);
    setFormData({ rows });
  };
  const fields = [
    custom({
      name: 'rows',
      label: '',
      renderComponent: (props) => {
        const rows = props.value as PairingRow[];
        const isRowsChanged =
          JSON.stringify(buildPairings(rows)) !==
          JSON.stringify(buildPairings(initialData.rows));
        const rowTargetIds = new Set(
          [...initialData.rows, ...rows].flatMap((row) =>
            row.targetItemId === null ? [] : [row.targetItemId],
          ),
        );
        return (
          <>
            <ValueChangeHandle
              onChange={props.onValueChange}
              targetRef={changeRows}
            />
            <div className='space-y-3'>
              <InlineNotice tone='info'>
                {ITEM_SHEET_WORDS.fundsNotice}
                {rows.some(
                  (row) =>
                    targets.find((target) => target.value === row.targetItemId)
                      ?.kind === 'bill',
                ) && ` ${ITEM_SHEET_WORDS.fundsBillNote}`}
              </InlineNotice>
              {locked.length > 0 && (
                <ul className='border-border divide-border divide-y rounded-2xl border'>
                  {locked.map((pairing) => (
                    <li
                      key={pairing.targetItemId}
                      className='flex items-start justify-between gap-3 p-3 text-sm'
                    >
                      <span className='min-w-0 break-words'>
                        {nameOf(pairing.targetItemId)}
                      </span>
                      <span className='text-muted-foreground shrink-0 text-right'>
                        {getStopText(pairing.targetItemId) ??
                          describeAmount(pairing.amount, fromLabel)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {rows.length > 0 && (
                <ul className='border-border divide-border divide-y rounded-2xl border'>
                  {rows.map((row) => (
                    <li key={row.key}>
                      <Button
                        type='button'
                        variant='tertiary'
                        className='text-foreground! h-auto min-h-14 w-full items-start justify-start gap-3 rounded-none p-3! text-left font-normal whitespace-normal'
                        onClick={() => setEditingKey(row.key)}
                      >
                        <ItemBadge
                          itemId={row.targetItemId}
                          name={
                            row.targetItemId === null
                              ? '?'
                              : nameOf(row.targetItemId)
                          }
                          emoji={
                            targets.find(
                              (target) => target.value === row.targetItemId,
                            )?.emoji ?? null
                          }
                        />
                        <span className='min-w-0 flex-1 text-left break-words'>
                          <span className='block'>
                            {row.targetItemId === null
                              ? 'Pick what comes out first'
                              : nameOf(row.targetItemId)}
                          </span>
                          <span
                            className={join(
                              'block text-sm',
                              getStopText(row.targetItemId) === null
                                ? 'text-muted-foreground'
                                : 'text-(--runway-warning-ink)',
                            )}
                          >
                            {getStopText(row.targetItemId) ??
                              getRowAmountText(row)}
                          </span>
                        </span>
                        <ChevronRight
                          className='text-muted-foreground mt-0.5 h-5 w-5 shrink-0'
                          aria-hidden='true'
                        />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              {rows.length + locked.length < MAX_PAIRINGS &&
                choices.length > rows.length && (
                  <div>
                    <RevealChip
                      onClick={() => addRow(rows, props.onValueChange)}
                    >
                      Add something to pay first
                    </RevealChip>
                  </div>
                )}
              {oncePay &&
                rows.length > 0 &&
                rows.every((row) => row.mode !== 'rest') &&
                !takesWholePay(buildPairings(rows), oncePay.amount) && (
                  <div className='space-y-2'>
                    <p className='text-muted-foreground text-sm'>
                      {ITEM_SHEET_WORDS.restGoesToPlan}
                      {isRowsChanged &&
                        ` ${ITEM_SHEET_WORDS.keepFreeAfterSave}`}
                    </p>
                    {!isRowsChanged && (
                      <Button
                        type='button'
                        variant='secondary'
                        size='sm'
                        className="relative after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-['']"
                        onClick={oncePay.onKeepFree}
                      >
                        {ITEM_SHEET_WORDS.keepFreeInstead}
                        <ChevronRight className='size-4' aria-hidden='true' />
                      </Button>
                    )}
                  </div>
                )}
              {note && <p className='text-muted-foreground text-xs'>{note}</p>}
              {day && !change && (
                <EffectPreview
                  changeJson={dayChangeJson}
                  focusItemIds={rowTargetIds}
                />
              )}
            </div>
          </>
        );
      },
    }),
  ];

  const flowValue = {
    flow,
    itemId: change?.itemId ?? '',
    kind: change?.kind ?? 'payLine',
    candidate,
  };
  const formFields = change ? [...fields, changeField] : fields;

  return (
    <FormSheet isOpen={isOpen} onClose={requestClose} title={title}>
      {editingRow && (
        <PairingRowSheet
          key={editingRow.key}
          row={editingRow}
          isNew={newKeys.includes(editingRow.key)}
          choices={choices.filter(
            (choice) =>
              choice.value === editingRow.targetItemId ||
              !formData.rows.some((row) => row.targetItemId === choice.value),
          )}
          fromLabel={fromLabel}
          maxCents={
            editingRow.mode === 'exact'
              ? (getNeed(editingRow.targetItemId)?.maxCents ?? null)
              : null
          }
          capNote={getCapNote(editingRow)}
          bill={
            editingRow.mode === 'bill'
              ? getBillBase(editingRow.targetItemId)
              : null
          }
          isOneDay={day !== undefined}
          payAmount={
            formData.rows[0]?.key === editingRow.key ? payAmount : null
          }
          hasRowsAbove={formData.rows[0]?.key !== editingRow.key}
          amountText={getRowAmountText(editingRow)}
          problem={getBlocker([editingRow], true)}
          onChange={(patch) =>
            patchRows(
              formData.rows.map((row) =>
                row.key === editingRow.key ? { ...row, ...patch } : row,
              ),
            )
          }
          onRemove={() => {
            patchRows(
              formData.rows.filter((entry) => entry.key !== editingRow.key),
            );
            setEditingKey(null);
          }}
          onClose={() => {
            if (editingRow.targetItemId === null)
              patchRows(
                formData.rows.filter((entry) => entry.key !== editingRow.key),
              );
            setNewKeys((keys) => keys.filter((key) => key !== editingRow.key));
            setEditingKey(null);
          }}
        />
      )}
      <div hidden={editingRow !== null}>
        <ChangeSteps
          isReason={flow.step !== 'form'}
          reason={<ChangeReason flow={flow} onClose={requestClose} />}
        >
          <ChangeFlowContext value={flowValue}>
            <Form
              id='runway-pairings'
              form={formFields}
              initialData={initialData}
              columns={1}
              onDataChange={(data) => setFormData(data as PairingsFormData)}
              onSubmit={() => {
                if (change) {
                  flow.setStep('reason');
                  return;
                }
                void handleSave();
              }}
              submitButton={
                <ModalFooterActions
                  note={error ?? (change ? editBlocker : blocker)}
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
                      type='submit'
                      loading={isSaving}
                      disabled={
                        isSaving || (change ? editBlocker : blocker) !== null
                      }
                    >
                      {change ? CHANGE_WORDS.review : 'Save'}
                    </Button>
                  }
                />
              }
            />
          </ChangeFlowContext>
        </ChangeSteps>
      </div>
    </FormSheet>
  );
}

export default PairingsEditor;
