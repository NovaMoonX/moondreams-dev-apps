import { settleQueuedWrite } from '@/lib/firebase/queuedWrite';
import { toAddedChange } from '@apps/runway/store/selectors/previewSelectors';
import { generateUuid } from '@/utils/idUtils';
import EffectPreview from '@apps/runway/components/EffectPreview';
import { useMemo, useState } from 'react';

import EmojiField from '@/components/EmojiField';
import SuggestionChips from '@/components/SuggestionChips';
import AmountField from '@/components/AmountField';
import RevealChip from '@/components/RevealChip';
import { Button, Input } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import DraftRestoredNotice from '@/components/DraftRestoredNotice';
import FormSheet from '@/components/FormSheet';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import ModalFooterActions from '@/components/ModalFooterActions';
import HelpTip from '@/components/HelpTip';
import PickOrCreate, { NEW_CHOICE } from '@/components/forms/PickOrCreate';
import { PillGroup } from '@/components/PillGroup';
import QuestionFlow from '@/components/QuestionFlow';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useFormDraft, useKeepFormDraft } from '@/hooks/useFormDraft';
import {
  useQuestionFlow,
  type QuestionControls,
  type QuestionStep,
} from '@/hooks/useQuestionFlow';
import { useAuth } from '@/hooks/useAuth';
import { clearFormDraft } from '@lib/app/formDrafts';
import { store, useAppSelector } from '@/store';
import { useLiveEmojiResolver } from '@apps/runway/hooks/useItemEmoji';
import { getEventLink } from '@apps/runway/utils/eventLink';
import { getOpenQuickPicks } from '@apps/runway/utils/quickPicks';
import AddHereDoor from '@apps/runway/components/AddHereDoor';
import AccountPicker from '@apps/runway/components/AccountPicker';
import { setAccountHolds } from '@apps/runway/store/actions/accountActions';
import {
  selectAccounts,
  selectAllHorizonItems,
  selectResolvedPlan,
} from '@apps/runway/store/selectors/runwaySelectors';
import { getErrorMessage } from '@/utils/errorUtils';
import {
  centsToInputValue,
  formatCents,
  parseMoneyToCents,
  formatCentsShort,
} from '@/utils/moneyUtils';
import PriorityMark from '@apps/runway/components/PriorityMark';
import {
  ACCOUNT_WORDS,
  CHANGE_WORDS,
  ENVELOPE_QUICK_PICKS,
  QUICK_PICK_COUNT,
  QUICK_PICK_FILLER_WORDS,
  FORM_DRAFT_PREFIX,
  EDIT_PAGE_WORDS,
  FORM_FLOW_WORDS,
  HOLDS_PROMPT_WORDS,
  MAX_EMOJI_LENGTH,
  MAX_NAME_LENGTH,
  PRIORITIES,
  PRIORITY_LABELS,
  PRIORITY_MEANINGS,
  PART_OF_WORDS,
} from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { getNextTierRank } from '@apps/runway/engine/priorities';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { createEnvelope } from '@apps/runway/store/actions/itemActions';
import {
  fundingFieldChecks,
  isNullableOneOf,
  isNullableText,
  isOneOf,
  isPickOrCreate,
  isText,
  readDraftFields,
  readKeptWithChange,
  withDraftDefaults,
} from '@apps/runway/forms/draftParse';
import type { DraftSink } from '@apps/runway/forms/draftSink';
import {
  buildExtras,
  buildExtrasSteps,
  getExtrasBlocker,
  INITIAL_EXTRAS_FORM,
  isExtrasAnswer,
  toExtrasForm,
  withExtrasDefault,
  type ExtrasFormData,
} from '@apps/runway/forms/extrasFlow';
import {
  withStartOver,
  type StartOverProps,
} from '@apps/runway/forms/withStartOver';
import ChangeSteps from '@apps/runway/components/ChangeSteps';
import ChangeReason from '@apps/runway/components/ChangeReason';
import BackLink from '@/components/BackLink';
import QuickChange from '@apps/runway/components/QuickChange';
import type {
  FormSubpage,
  RenderFormPage,
} from '@apps/runway/forms/edit/EditPageParts';
import { EditShell } from '@apps/runway/forms/edit/EditPageParts';
import { useKeptInDraft } from '@apps/runway/forms/edit/useKeptInDraft';
import ChangeSection from '@apps/runway/components/ChangeSection';
import { ChangeFlowContext } from '@apps/runway/forms/changeFlowContext';
import {
  useChangeStart,
  useDayEditing,
  useFollowingData,
  usePayloadOn,
} from '@apps/runway/forms/useStartFields';
import {
  DATA_GROUPS,
  getPayloadKeys,
  holdUntouched,
  withFields,
} from '@apps/runway/utils/startFields';
import { getStartOn } from '@apps/runway/utils/fromWhen';
import { useChangeFlow } from '@apps/runway/forms/useChangeFlow';
import {
  NEW_GROUP_ID,
  getGroupChoices,
  resolveGroupChoice,
  toGroupAnswer,
} from '@apps/runway/utils/groupChoice';
import {
  buildFundingRule,
  buildFundingSteps,
  getFundingBlocker,
  INITIAL_FUNDING_FORM,
  toFundingForm,
  type FundingFormData,
} from '@apps/runway/forms/fundingFlow';
import {
  selectComingDays,
  selectGoals,
  selectBills,
  selectEnvelopes,
  selectGroups,
} from '@apps/runway/store/selectors/runwaySelectors';
import type {
  DateOnly,
  EnvelopeSealed,
  FundingRule,
  Priority,
  RefillBelow,
} from '@apps/runway/types';
import {
  getRefillBelowCents,
  isRefillPercent,
} from '@apps/runway/engine/refill';
import { maskSummaries } from '@apps/runway/utils/maskSummaries';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { useValuesHidden } from '@/hooks/useValuesHidden';

const NO_ACCOUNT_VALUE = 'none';

interface EnvelopeFormData extends FundingFormData, ExtrasFormData {
  name: string;
  priority: Priority | null;
  /** Null until the person adds one. */
  emoji: string | null;
  /** An existing group's id, `NEW_CHOICE` while naming one, or '' for none. */
  group: { choice: string; newText: string };
  /** Dollars as typed; empty for no limit. */
  max: string;
  /** Where filling starts again once it is full, in dollars or whole percents of the limit as typed; empty starts again right away. */
  refill: string;
  refillMode: (typeof REFILL_MODES)[number]['value'];
  /** The open account whose money waits here, asked only when an envelope is added; null is not chosen. */
  keptInAccountId: string | null;
}

const parseEnvelopeDraftFields = (stored: unknown) =>
  readDraftFields<EnvelopeFormData>(
    withDraftDefaults(withExtrasDefault(stored), {
      pay: null,
      keptInAccountId: null,
      refill: '',
      refillMode: 'exact',
    }),
    {
      ...fundingFieldChecks,
      name: isText,
      priority: isNullableOneOf(PRIORITIES),
      emoji: isNullableText,
      group: isPickOrCreate,
      max: isText,
      refill: isText,
      refillMode: isOneOf(['exact', 'percent'] as const),
      keptInAccountId: isNullableText,
      extras: isExtrasAnswer,
    },
  );

const REFILL_MODES = [
  { value: 'exact', label: 'An amount', linkLabel: FORM_FLOW_WORDS.exactLink },
  {
    value: 'percent',
    label: 'A % of the limit',
    linkLabel: FORM_FLOW_WORDS.refillPercentLink,
  },
] as const;

/** The start-again level the form describes; null for none, undefined while it can't be read. */
const getRefillBelow = (
  data: Pick<EnvelopeFormData, 'refill' | 'refillMode'>,
): RefillBelow | null | undefined => {
  const text = data.refill.trim();
  if (text === '') return null;
  if (data.refillMode === 'percent') {
    const percent = Number(text);
    return isRefillPercent(percent) ? { kind: 'percent', percent } : undefined;
  }
  const cents = parseMoneyToCents(text);
  return cents !== null && cents > 0 ? { kind: 'cents', cents } : undefined;
};

const describeRefillAnswer = (
  refillBelow: RefillBelow | null,
  maxCents: number | null,
) => {
  if (refillBelow === null) return FORM_FLOW_WORDS.refillRightAway;
  if (refillBelow.kind === 'cents') return formatCentsShort(refillBelow.cents);
  const cents = getRefillBelowCents(maxCents, refillBelow);
  return cents === null
    ? FORM_FLOW_WORDS.refillPercentSummary(refillBelow.percent)
    : FORM_FLOW_WORDS.refillPercentAmount(
        refillBelow.percent,
        formatCentsShort(cents),
      );
};

const toRefillForm = (refillBelow: RefillBelow | null) =>
  refillBelow === null
    ? { refill: '', refillMode: 'exact' as const }
    : refillBelow.kind === 'percent'
      ? { refill: String(refillBelow.percent), refillMode: 'percent' as const }
      : {
          refill: centsToInputValue(refillBelow.cents),
          refillMode: 'exact' as const,
        };

const parseEnvelopeDraft = (stored: unknown) =>
  readKeptWithChange(stored, parseEnvelopeDraftFields);

interface EnvelopeFormProps {
  page?: RenderFormPage;
  subpage?: FormSubpage;
  isOpen: boolean;
  onClose: () => void;
  /** Where Cancel and Discard go, when that is not where a save goes (back to the sheet the form came from). */
  onCancel?: () => void;
  title: string;
  /** The envelope to change; its saved values start the form and a save adds a version from a date. */
  editing?: { itemId: string; payload: EnvelopeSealed };
  /** What the funding questions start from instead of the saved funding: an envelope nothing goes into starts again from what it last had. */
  startFunding?: FundingRule;
  /** The income day whose screen opened the edit; "this income day" then means it. */
  presetDayKey?: string;
  /** The open event a change from here is part of when the form opens. */
  presetEventId?: string;
  /** The change is for a later day: its "When it starts" opens on that question. */
  planAhead?: 'date' | 'stretch';
  /** A later day a new envelope starts taking money; it is listed from today and gets its amount from this day. */
  startsOn?: DateOnly;
  /** The open event a new envelope (or its later start) is part of. */
  eventId?: string;
  /** A question to open first when changing an envelope ("amount"); every answer starts folded otherwise. */
  openStep?: EnvelopeStepId | null;
  /** Hands the built envelope over instead of writing it, for a person who has no plan yet. */
  draft?: DraftSink<EnvelopeSealed>;
  /** A group the new envelope starts in, already answered (the add action on a group's sheet). */
  presetGroupId?: string;
  preset?: { name: string; priority: Priority; emoji: string | null };
}

export type EnvelopeStepId =
  | 'name'
  | 'often'
  | 'amount'
  | 'cadence'
  | 'group'
  | 'priority'
  | 'extras'
  | 'keptIn'
  | 'emoji'
  | 'max'
  | 'refill';

const priorityOptions = PRIORITIES.map((value) => ({
  value,
  label: PRIORITY_LABELS[value],
  detail: PRIORITY_MEANINGS[value],
  icon: <PriorityMark kind={value} size='small' />,
}));

const EMPTY_ENVELOPE: EnvelopeSealed = {
  name: '',
  emoji: null,
  priority: 'should',
  orderIndex: 0,
  groupId: null,
  maxCents: null,
  refillBelow: null,
  spillTo: [],
  funding: {
    amount: { kind: 'exact', cents: 0 },
    cadence: { kind: 'everyIncomeDay' },
  },
};

const getEditingData = (payload: EnvelopeSealed): EnvelopeFormData => ({
  ...toFundingForm(payload.funding),
  name: payload.name,
  priority: payload.priority,
  emoji: payload.emoji,
  group: { choice: payload.groupId ?? '', newText: '' },
  max: centsToInputValue(payload.maxCents),
  ...toRefillForm(payload.refillBelow),
  keptInAccountId: null,
  ...toExtrasForm(payload),
});

const INITIAL_DATA: EnvelopeFormData = {
  ...INITIAL_FUNDING_FORM,
  name: '',
  priority: 'should',
  emoji: null,
  group: { choice: '', newText: '' },
  max: '',
  refill: '',
  refillMode: 'exact',
  keptInAccountId: null,
  ...INITIAL_EXTRAS_FORM,
};

/** A start-again level means something only under a limit, for an envelope that gets a set amount. */
const hasRefillStep = (data: EnvelopeFormData) =>
  (parseMoneyToCents(data.max) ?? 0) > 0 &&
  data.often !== 'none' &&
  !(data.often === 'paycheck' && data.mode === 'rest');

const getBlocker = (data: EnvelopeFormData, hasDays: boolean) => {
  if (data.group.choice === NEW_CHOICE && data.group.newText.trim() === '')
    return FORM_FLOW_WORDS.nameGroup;
  if (data.name.trim() === '') return 'Name the envelope.';
  if (data.priority === null) return 'Pick how much it matters.';
  if (data.max.trim() !== '' && !(parseMoneyToCents(data.max) ?? 0))
    return FORM_FLOW_WORDS.badAmount;
  if (hasRefillStep(data)) {
    const refillBelow = getRefillBelow(data);
    if (refillBelow === undefined)
      return data.refillMode === 'percent'
        ? FORM_FLOW_WORDS.badRefillPercent
        : FORM_FLOW_WORDS.badAmount;
    if (
      refillBelow?.kind === 'cents' &&
      refillBelow.cents >= (parseMoneyToCents(data.max) ?? 0)
    )
      return FORM_FLOW_WORDS.refillTooHigh;
  }
  return getFundingBlocker(data, hasDays);
};

function EnvelopeFormBody({
  onStartOver,
  isOpen,
  onClose,
  onCancel,
  title,
  editing: saved,
  startFunding,
  presetDayKey,
  presetEventId,
  planAhead,
  startsOn,
  eventId,
  openStep = null,
  page,
  subpage,
  draft,
  presetGroupId,
  preset,
}: EnvelopeFormProps & StartOverProps) {
  const { editing, own: dayOwn } = useDayEditing(saved, presetDayKey);
  const { user } = useAuth();
  const today = todayAsUtcDate();
  const comingDays = useAppSelector((state) => selectComingDays(state, today));
  const resolvedPlan = useAppSelector((state) =>
    selectResolvedPlan(state, today),
  );
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const bills = useAppSelector((state) => selectBills(state, today));
  const goals = useAppSelector((state) => selectGoals(state, today));
  const groups = useAppSelector((state) => selectGroups(state, today));
  const takenNames = draft?.takenNames?.join('\n') ?? '';
  const quickPicks = useMemo(
    () =>
      getOpenQuickPicks(
        ENVELOPE_QUICK_PICKS,
        [
          ...envelopes.map(({ version }) => version.payload.name),
          ...(takenNames ? takenNames.split('\n') : []),
        ],
        QUICK_PICK_FILLER_WORDS.envelope,
        QUICK_PICK_COUNT.envelope,
      ),
    [envelopes, takenNames],
  );
  const groupChoices = getGroupChoices(
    groups.map(({ item, version }) => ({
      id: item.id,
      name: version.payload.name,
    })),
    draft?.forName,
  );
  const groupOptions = groupChoices.map(({ id, name }) => ({
    value: id,
    label: name,
  }));
  const openAccounts = useAppSelector(selectAccounts);
  const [startData] = useState<EnvelopeFormData>(() =>
    editing
      ? {
          ...getEditingData(editing.payload),
          ...(startFunding ? toFundingForm(startFunding) : {}),
        }
      : draft?.initial
        ? {
            ...getEditingData(draft.initial),
            ...(draft.forName
              ? { group: toGroupAnswer(draft.forName.current, groupChoices) }
              : {}),
          }
        : {
            ...INITIAL_DATA,
            ...preset,
            group: { choice: presetGroupId ?? '', newText: '' },
          },
  );
  const [isPriorityChosen, setIsPriorityChosen] = useState(
    editing !== undefined || draft !== undefined || preset !== undefined,
  );
  const draftKey =
    draft || preset
      ? null
      : `${FORM_DRAFT_PREFIX}envelope:${editing?.itemId ?? 'new'}`;
  // A new form's draft doesn't depend on the day or the door it was opened from; an edit's is tied to the record.
  const draftBase = editing ? startData : null;
  const kept = useFormDraft({
    key: draftKey,
    base: draftBase,
    parse: parseEnvelopeDraft,
  });
  const start = useChangeStart(kept.restored?.from, planAhead);
  const inForce = usePayloadOn(
    editing?.itemId,
    editing?.payload ?? EMPTY_ENVELOPE,
    getStartOn(start.from, {
      today,
      days: comingDays,
      presetDayKey: presetDayKey ?? null,
      hasPickedWhen: start.hasPickedWhen,
    }),
    dayOwn,
  );
  const inForceData = editing ? getEditingData(inForce) : startData;
  const [formData, setFormData, typedData, typed] =
    useFollowingData<EnvelopeFormData>({
      restored: kept.restored?.formData,
      startData,
      inForce: inForceData,
      groups: DATA_GROUPS.envelope,
      typedFromStart: [!!startFunding],
    });
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const { addToast } = useToast();
  const getLiveEmoji = useLiveEmojiResolver();
  const Shell = page ? EditShell : FormSheet;
  const set = (patch: Partial<EnvelopeFormData>) =>
    setFormData((current) => ({ ...current, ...patch }));

  const resolveGroup = (data: EnvelopeFormData) =>
    resolveGroupChoice(data.group.choice, data.group.newText, groupChoices);
  /** The priority the person chose, else the starting priority of the group the envelope joins. */
  const getPriority = (data: EnvelopeFormData): Priority | null => {
    if (isPriorityChosen) return data.priority;
    const { groupId } = resolveGroup(data);
    const startsWith = groups.find(({ item }) => item.id === groupId)?.version
      .payload.envelopePriority;
    return startsWith ?? data.priority;
  };

  const isKeptInAsked =
    editing === undefined && !draft && openAccounts.length >= 2;
  const keptInAccount =
    openAccounts.find((account) => account.id === formData.keptInAccountId) ??
    null;

  const hasDays = comingDays.length > 0 || !!draft;
  const blocker =
    getBlocker(formData, hasDays) ??
    getExtrasBlocker(formData, getPriority(formData));

  const fundingSteps = buildFundingSteps({
    data: formData,
    set,
    comingDays,
    skippable: !editing || startData.often === 'none' ? 'envelope' : null,
    isDraft: !!draft,
    draftSources: draft?.sources,
    plan: resolvedPlan,
    getAmountTitle: (unit) => `How much does it get ${unit}?`,
  });
  const maxCents = parseMoneyToCents(formData.max);
  const refillBelow = getRefillBelow(formData) ?? null;
  const { isHidden } = useValuesHidden();
  const mask = useMaskedText();
  const steps: QuestionStep[] = [
    {
      id: 'name',
      title: FORM_FLOW_WORDS.nameTitle,
      summaryLabel: FORM_FLOW_WORDS.name,
      summaryValue: formData.name.trim(),
      isAnswered: formData.name.trim() !== '',
      blocker: formData.name.trim() === '' ? FORM_FLOW_WORDS.needsName : null,
      render: () => (
        <div className='space-y-4'>
          <Input
            variant='outline'
            aria-label={FORM_FLOW_WORDS.name}
            placeholder={quickPicks[0]?.name ?? 'Groceries'}
            maxLength={MAX_NAME_LENGTH}
            value={formData.name}
            onChange={(event) => set({ name: event.target.value })}
          />
          {!editing && (
            <SuggestionChips
              label={FORM_FLOW_WORDS.commonEnvelopes}
              help={FORM_FLOW_WORDS.quickPicksHelp}
              emptyNote={FORM_FLOW_WORDS.quickPicksEmpty}
              suggestions={quickPicks.map(
                (pick) => `${pick.emoji} ${pick.name}`,
              )}
              onPick={(label) => {
                const found = quickPicks.find(
                  (pick) => `${pick.emoji} ${pick.name}` === label,
                );
                if (found) set({ name: found.name, emoji: found.emoji });
              }}
            />
          )}
        </div>
      ),
    },
    ...fundingSteps,
    ...(draft && !draft.forName
      ? []
      : [
          {
            id: 'group',
            title: FORM_FLOW_WORDS.groupTitle,
            summaryLabel: FORM_FLOW_WORDS.group,
            summaryValue:
              resolveGroup(formData).name || FORM_FLOW_WORDS.noGroup,
            isAnswered:
              formData.group.choice !== NEW_CHOICE ||
              formData.group.newText.trim() !== '',
            blocker: FORM_FLOW_WORDS.nameGroup,
            isPreAnswered: true,
            titleHelp: (
              <HelpTip title={FORM_FLOW_WORDS.groupTitle}>
                <p>{FORM_FLOW_WORDS.groupHelp}</p>
              </HelpTip>
            ),
            render: ({ moveOn }: QuestionControls) => (
              <PickOrCreate
                label={FORM_FLOW_WORDS.group}
                options={groupOptions}
                choice={formData.group.choice}
                newText={formData.group.newText}
                newPillLabel={FORM_FLOW_WORDS.newGroup}
                newPlaceholder={FORM_FLOW_WORDS.newGroupPlaceholder}
                hasPlus={false}
                maxLength={MAX_NAME_LENGTH}
                clearLabel={FORM_FLOW_WORDS.clearGroup}
                onChange={(choice, newText) => {
                  set({ group: { choice, newText } });
                  if (choice !== '' && choice !== NEW_CHOICE) moveOn();
                }}
              />
            ),
          },
        ]),
    {
      id: 'priority',
      title: FORM_FLOW_WORDS.priorityTitle,
      summaryLabel: FORM_FLOW_WORDS.priority,
      summaryValue:
        getPriority(formData) === null ? (
          ''
        ) : (
          <span className='inline-flex items-center gap-1.5'>
            <PriorityMark
              kind={getPriority(formData) as Priority}
              size='small'
            />
            {PRIORITY_LABELS[getPriority(formData) as Priority]}
          </span>
        ),
      summaryText:
        getPriority(formData) === null
          ? ''
          : PRIORITY_LABELS[getPriority(formData) as Priority],
      isAnswered: formData.priority !== null,
      isPreAnswered: true,
      render: ({ moveOn }) => (
        <PillGroup
          label={FORM_FLOW_WORDS.priority}
          options={priorityOptions}
          value={getPriority(formData)}
          onChange={(priority) => {
            setIsPriorityChosen(true);
            set({ priority });
            moveOn();
          }}
        />
      ),
    },
    ...buildExtrasSteps({
      data: formData,
      priority: getPriority(formData),
      set,
    }),
    ...(isKeptInAsked
      ? [
          {
            id: 'keptIn',
            title: HOLDS_PROMPT_WORDS.formTitle,
            summaryLabel: ACCOUNT_WORDS.keptInLabel,
            summaryValue: keptInAccount?.name ?? HOLDS_PROMPT_WORDS.notSure,
            isAnswered: true,
            render: ({ moveOn }: QuestionControls) => (
              <div className='space-y-3'>
                <p className='text-muted-foreground text-sm'>
                  {HOLDS_PROMPT_WORDS.pickerNote.envelope}
                </p>
                <AccountPicker
                  label={ACCOUNT_WORDS.keptInLabel}
                  accounts={openAccounts}
                  none={{
                    value: NO_ACCOUNT_VALUE,
                    label: HOLDS_PROMPT_WORDS.notSure,
                  }}
                  value={keptInAccount?.id ?? NO_ACCOUNT_VALUE}
                  onChange={(value) => {
                    set({
                      keptInAccountId: openAccounts.some(
                        (account) => account.id === value,
                      )
                        ? value
                        : null,
                    });
                    moveOn();
                  }}
                />
                <AddHereDoor
                  kinds={['account']}
                  onAdded={({ id }) => {
                    set({ keptInAccountId: id });
                    moveOn();
                  }}
                />
              </div>
            ),
          } satisfies QuestionStep,
        ]
      : []),
    {
      id: 'emoji',
      title: FORM_FLOW_WORDS.emojiTitle,
      summaryLabel: FORM_FLOW_WORDS.emoji,
      summaryValue: formData.emoji?.trim() || FORM_FLOW_WORDS.noEmoji,
      isAnswered: true,
      isPreAnswered: true,
      render: () => (
        <EmojiField
          value={formData.emoji ?? ''}
          onChange={(emoji) => set({ emoji })}
          ariaLabel={FORM_FLOW_WORDS.emoji}
          placeholder='🛒'
          maxLength={MAX_EMOJI_LENGTH}
        />
      ),
    },
    {
      id: 'max',
      title: FORM_FLOW_WORDS.maxTitle,
      summaryLabel: FORM_FLOW_WORDS.max,
      summaryValue:
        maxCents === null ? FORM_FLOW_WORDS.noMax : formatCentsShort(maxCents),
      isAnswered: true,
      isPreAnswered: true,
      render: () => (
        <div className='space-y-3'>
          <AmountField
            isHero
            emptyText={FORM_FLOW_WORDS.noMax}
            label={FORM_FLOW_WORDS.max}
            value={formData.max}
            onChange={(max) => set({ max })}
          />
          {formData.max !== '' && (
            <RevealChip onClick={() => set({ max: '', refill: '' })}>
              {FORM_FLOW_WORDS.clearMax}
            </RevealChip>
          )}
        </div>
      ),
    },
    ...(hasRefillStep(formData)
      ? [
          {
            id: 'refill',
            title: FORM_FLOW_WORDS.refillTitle,
            summaryLabel: FORM_FLOW_WORDS.refill,
            summaryValue: describeRefillAnswer(refillBelow, maxCents),
            isAnswered: true,
            isPreAnswered: true,
            render: () => (
              <div className='space-y-3'>
                <AmountField
                  isHero
                  emptyText={FORM_FLOW_WORDS.refillRightAway}
                  label={FORM_FLOW_WORDS.refill}
                  mode={formData.refillMode}
                  modes={REFILL_MODES}
                  onModeChange={(mode) =>
                    set({
                      refillMode: mode === 'percent' ? 'percent' : 'exact',
                      refill: '',
                    })
                  }
                  percentOfLabel={FORM_FLOW_WORDS.refillPercentOf}
                  value={formData.refill}
                  onChange={(refill) => set({ refill })}
                  hint={
                    refillBelow?.kind === 'percent' &&
                    getRefillBelowCents(maxCents, refillBelow) !== null
                      ? mask(
                          FORM_FLOW_WORDS.refillHintAmount(
                            formatCents(
                              getRefillBelowCents(maxCents, refillBelow) ?? 0,
                            ),
                          ),
                        )
                      : FORM_FLOW_WORDS.refillHint
                  }
                />
                {formData.refill !== '' && (
                  <div className='flex justify-center'>
                    <RevealChip onClick={() => set({ refill: '' })}>
                      {FORM_FLOW_WORDS.clearRefill}
                    </RevealChip>
                  </div>
                )}
              </div>
            ),
          } satisfies QuestionStep,
        ]
      : []),
  ];
  const [isAll, setIsAll] = useState(false);
  const maskNote = (note: string | null | undefined) =>
    note ? mask(note) : null;
  const questions = useQuestionFlow({
    steps: maskSummaries(steps, isHidden),
    startFolded: editing !== undefined || !!draft?.initial,
    foldAnswered: kept.restored !== null || preset !== undefined,
    initialOpenId: draft?.openStep ?? null,
  });

  const buildEnvelope = (data: EnvelopeFormData): EnvelopeSealed | null => {
    const funding = buildFundingRule(data, {
      comingDays,
      saved: editing ? inForce.funding : undefined,
      today,
    });
    const priority = getPriority(data);
    if (priority === null || funding === null) return null;

    const orderIndex =
      editing && editing.payload.priority === priority
        ? editing.payload.orderIndex
        : getNextTierRank([...bills, ...envelopes, ...goals], priority);
    const { groupId, newGroup } = resolveGroup(data);
    const extras = buildExtras({
      data,
      priority,
      funding,
      saved: editing?.payload.extras,
      getNextRank: (tier) =>
        getNextTierRank([...bills, ...envelopes, ...goals], tier),
    });
    const result: EnvelopeSealed = {
      name: data.name.trim(),
      emoji: data.emoji?.trim() || null,
      priority,
      orderIndex,
      groupId: draft ? null : (groupId ?? (newGroup ? NEW_GROUP_ID : null)),
      maxCents: parseMoneyToCents(data.max) || null,
      refillBelow: hasRefillStep(data) ? (getRefillBelow(data) ?? null) : null,
      spillTo: editing?.payload.spillTo ?? [],
      funding,
      ...(extras === null && editing?.payload.extras === undefined
        ? {}
        : { extras }),
    };
    return result;
  };

  const current = editing
    ? withFields(editing.payload, inForce, getPayloadKeys('envelope'))
    : EMPTY_ENVELOPE;
  const built = blocker === null ? buildEnvelope(formData) : null;
  const candidate =
    built && editing ? holdUntouched('envelope', built, current, typed) : built;
  const [addedId] = useState(() => generateUuid());
  const addedJson =
    !editing && !draft && candidate
      ? toAddedChange(
          addedId,
          'envelope',
          candidate,
          startsOn ?? today,
          today,
          0,
        )
      : null;
  const keptIn = useKeptInDraft(
    editing?.itemId ?? '',
    formData.name.trim(),
    kept.restored?.keptInPick,
  );
  const flow = useChangeFlow({
    itemId: editing?.itemId ?? '',
    kind: 'envelope',
    current,
    candidate,
    presetDayKey,
    presetEventId,
    planAhead,
    hasKeptInChange: keptIn.isDirty,
    newGroup: resolveGroup(formData).newGroup,
    onDone: () => {
      void keptIn.save();
      onClose();
    },
    initialNote: kept.restored?.note,
    initialFrom: kept.restored?.from,
    start,
  });
  const editBlocker = flow.getBlocker(blocker);
  const isChangeDirty =
    flow.note.trim() !== '' ||
    JSON.stringify(flow.from) !== JSON.stringify(flow.initialFrom);
  const isFormDirty =
    JSON.stringify(typedData) !== JSON.stringify(startData) || isChangeDirty;
  const isDirty = isFormDirty || (!!page && keptIn.isDirty);
  const keptValue = useMemo(
    () => ({
      formData: typedData,
      note: flow.note,
      from: flow.from,
      keptInPick: keptIn.picked,
    }),
    [typedData, flow.note, flow.from, keptIn.picked],
  );
  useKeepFormDraft({
    isRestored: kept.restored !== null,
    key: draftKey,
    base: draftBase,
    value: keptValue,
    isDirty:
      JSON.stringify(typedData) !== JSON.stringify(startData) ||
      isChangeDirty ||
      keptIn.isDirty,
  });
  const startOver = () => {
    if (user && draftKey) clearFormDraft(user.uid, draftKey);
    onStartOver();
  };
  const requestClose = useDiscardGuard({
    isDirty,
    onClose: onCancel ?? onClose,
    isBusy: isSaving || flow.isSaving,
    title: editing
      ? FORM_FLOW_WORDS.discardChange
      : FORM_FLOW_WORDS.discardNew('envelope'),
  });
  const quickStep = steps.find((step) => step.id === openStep) ?? null;
  const isQuick = !!editing && openStep !== null;
  const isAsking = !page && !questions.hasReviewed;
  const changeSection =
    editing && questions.hasReviewed ? <ChangeSection isIdleShown /> : null;
  const isKeptInOnly = !!page && !isFormDirty && keptIn.isDirty;
  const shownBlocker = isKeptInOnly ? null : editing ? editBlocker : blocker;

  const handleSubmit = async () => {
    const envelope = buildEnvelope(formData);
    if (!envelope) return;
    if (draft) {
      draft.onSave(envelope, resolveGroup(formData).name || null);
      onClose();
      return;
    }
    if (!user) return;
    // A link and Kept in are transactions, which can't queue.
    const needsServer = !!eventId || (isKeptInAsked && keptInAccount !== null);
    if (!navigator.onLine && needsServer) {
      setError(CHANGE_WORDS.addOffline);
      return;
    }

    setError(null);
    setIsSaving(true);
    try {
      const encryption = await getRunwayEncryption(user.uid);
      const { envelopeId } = await createEnvelope(user.uid, encryption, {
        startDate: today,
        startsOn: startsOn ?? null,
        envelope,
        newGroup: resolveGroup(formData).newGroup,
        link: getEventLink(
          selectAllHorizonItems(store.getState(), today),
          eventId ?? null,
          {
            today,
            itemName: envelope.name,
            what: PART_OF_WORDS.starts,
            from: startsOn ?? today,
          },
        ),
      });
      if (isKeptInAsked && keptInAccount !== null) {
        await settleQueuedWrite(
          setAccountHolds(
            user.uid,
            encryption,
            keptInAccount.id,
            (current) => [...current, envelopeId],
            openAccounts,
            (id) => (id === envelopeId ? envelope.name : ''),
          ).catch((keptError) => {
            console.error(keptError);
            addToast({
              title: HOLDS_PROMPT_WORDS.formNotSaved(envelope.name),
              type: 'warning',
            });
          }),
          { isQueued: false },
        );
      }
      onClose();
    } catch (saveError) {
      setError(
        getErrorMessage(
          saveError,
          'This envelope did not save. Nothing was changed.',
        ),
      );
    } finally {
      setIsSaving(false);
    }
  };

  const flowValue = {
    flow,
    itemId: editing?.itemId ?? '',
    kind: 'envelope' as const,
    candidate,
  };

  return (
    <Shell
      isOpen={isOpen}
      onClose={subpage?.onBack ?? requestClose}
      title={
        subpage?.title ??
        (page
          ? EDIT_PAGE_WORDS.title(formData.name.trim() || title)
          : editing
            ? formData.name.trim() || title
            : title)
      }
      actions={<ValuesEyeButton />}
    >
      <ChangeSteps
        isReason={flow.step !== 'form'}
        reason={<ChangeReason flow={flow} onClose={requestClose} />}
      >
        <ChangeFlowContext value={flowValue}>
          <div className='space-y-5'>
            {kept.isNoticeShown && (
              <DraftRestoredNotice
                onStartOver={startOver}
                onDismiss={kept.hideNotice}
              />
            )}
            {page ? (
              page({
                changes: isFormDirty && !subpage ? changeSection : null,
                steps: questions.steps,
                name: formData.name.trim() || title,
                emoji: formData.emoji,
                fallbackEmoji: getLiveEmoji(
                  null,
                  formData.group.choice || null,
                ),
                onEmoji: (emoji) => set({ emoji }),
                isDirty: isFormDirty,
                onName: (name) => set({ name }),
                priority: {
                  value: getPriority(formData),
                  onChange: (priority) => {
                    setIsPriorityChosen(true);
                    set({ priority });
                  },
                },
                keptIn,
                limit: {
                  isSet: formData.max.trim() !== '',
                  onClear: () => set({ max: '' }),
                },
              })
            ) : isQuick && quickStep ? (
              <QuickChange
                step={quickStep}
                flow={questions}
                rowIds={['name', 'often', 'max']}
                after={changeSection}
                isAfterFirst={flow.isPlanning}
                isAll={isAll}
                onAll={() => setIsAll(true)}
                onBack={() => setIsAll(false)}
              />
            ) : (
              <>
                {openStep !== null && editing && (
                  <BackLink onBack={() => setIsAll(false)} />
                )}
                <QuestionFlow flow={questions} />
              </>
            )}
            {addedJson !== null && !isAsking && (
              <EffectPreview changeJson={addedJson} emptyText='' />
            )}
            {!(isQuick && quickStep) && !page && changeSection}
            {subpage === undefined && (
              <div className='contents'>
                <ModalFooterActions
                  note={
                    page && !isFormDirty
                      ? undefined
                      : (error ??
                        flow.error ??
                        maskNote(isAsking ? questions.blocker : shownBlocker) ??
                        flow.warningHint)
                  }
                  cancelAction={
                    !page && (
                      <Button
                        type='button'
                        variant='secondary'
                        onClick={requestClose}
                        disabled={isSaving}
                      >
                        Cancel
                      </Button>
                    )
                  }
                  rightActions={
                    isAsking ? (
                      <Button
                        type='button'
                        disabled={!questions.open?.isAnswered}
                        onClick={questions.advance}
                      >
                        {FORM_FLOW_WORDS.next}
                      </Button>
                    ) : (
                      <Button
                        type='button'
                        loading={isSaving}
                        disabled={isSaving || shownBlocker !== null}
                        onClick={() => {
                          if (editing) {
                            if (page && !isFormDirty) {
                              if (flow.refuseOffline()) return;
                              void keptIn.save();
                              onClose();
                              return;
                            }
                            if (flow.isMoneyless) void flow.save(null);
                            else flow.setStep('reason');
                            return;
                          }
                          void handleSubmit();
                        }}
                      >
                        {editing
                          ? flow.isMoneyless || (page && !isFormDirty)
                            ? page
                              ? EDIT_PAGE_WORDS.save
                              : 'Save'
                            : CHANGE_WORDS.review
                          : draft?.initial
                            ? 'Save'
                            : 'Add'}
                      </Button>
                    )
                  }
                />
              </div>
            )}
          </div>
        </ChangeFlowContext>
      </ChangeSteps>
    </Shell>
  );
}

const EnvelopeForm = withStartOver(EnvelopeFormBody);

export default EnvelopeForm;
