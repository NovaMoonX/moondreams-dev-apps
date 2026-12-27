import type { ReactNode } from 'react';

import AmountField, { type AmountMode } from '@/components/AmountField';
import HelpTip from '@/components/HelpTip';
import { MultiPillGroup, PillGroup } from '@/components/PillGroup';
import SkipQuestionButton from '@/components/SkipQuestionButton';
import type { QuestionStep } from '@/hooks/useQuestionFlow';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import {
  parseMoneyToCents,
  parsePercentToBps,
  formatCentsShort,
} from '@/utils/moneyUtils';
import {
  CALENDAR_PERIODS,
  CALENDAR_PERIOD_LABELS,
  CALENDAR_PERIOD_UNITS,
  FORM_FLOW_WORDS,
  FUNDING_CADENCE_LABELS,
  FUNDING_PAY_WORDS,
  HOW_OFTEN_WORDS,
  MAX_CHOSEN_DAYS,
  PAID_FROM_WORDS,
} from '@apps/runway/constants';
import type { ComingDay } from '@apps/runway/engine/comingDays';
import { scopeToSource } from '@apps/runway/engine/calendar';
import type { ResolvedSource } from '@apps/runway/store/selectors/runwaySelectors';
import type {
  FundingAmount,
  FundingPay,
  FundingRule,
} from '@apps/runway/types';
import { toFundingInput, type HowOften } from '@apps/runway/utils/fundingInput';
import { describeAmount } from '@apps/runway/utils/fundingText';
import { describePayChoice, listPayOptions } from '@apps/runway/utils/payFrom';

type PaycheckCadence = ReturnType<typeof toFundingInput>['cadence'];

/** What an envelope's or goal's funding questions hold while they are answered. */
export interface FundingFormData {
  often: HowOften;
  /** Dollars for one period, for one pay, or the percentage, as typed. */
  amount: string;
  mode: AmountMode;
  cadence: PaycheckCadence;
  dayKeys: string[];
  /** The income source a paycheck rule counts; null counts every source. */
  sourceId: string | null;
  /** The one pay it comes out of; null takes from every pay. */
  pay: FundingPay | null;
}

export const INITIAL_FUNDING_FORM: FundingFormData = {
  often: 'monthly',
  amount: '',
  mode: 'exact',
  cadence: 'everyIncomeDay',
  dayKeys: [],
  sourceId: null,
  pay: null,
};

export const toFundingForm = (funding: FundingRule): FundingFormData => {
  const { amount, mode, often, cadence, dayKeys, sourceId } =
    toFundingInput(funding);
  return {
    often,
    amount,
    mode,
    cadence,
    dayKeys,
    sourceId,
    pay: funding.pay ?? null,
  };
};

const PAYCHECK_MODES = [
  {
    value: 'exact',
    label: 'Exact amount',
    linkLabel: FORM_FLOW_WORDS.exactLink,
  },
  {
    value: 'percent',
    label: '% of each pay',
    linkLabel: FORM_FLOW_WORDS.percentLink,
  },
  { value: 'rest', label: 'The rest', linkLabel: FORM_FLOW_WORDS.restLink },
] as const;

const isCalendar = (
  often: HowOften,
): often is (typeof CALENDAR_PERIODS)[number] =>
  often !== 'paycheck' && often !== 'none';

/** The amount the person typed as a funding amount; null while it is not usable. */
export const getFundingAmount = (
  data: FundingFormData,
): FundingAmount | null => {
  if (data.often === 'none') return { kind: 'exact', cents: 0 };
  const mode = isCalendar(data.often) ? 'exact' : data.mode;
  if (mode === 'rest') return { kind: 'rest' };
  if (mode === 'percent') {
    const bps = parsePercentToBps(data.amount);
    return bps === null ? null : { kind: 'percent', bps, of: 'dayMoney' };
  }
  const cents = parseMoneyToCents(data.amount);
  return cents === null || cents <= 0 ? null : { kind: 'exact', cents };
};

/** The rule the answers make. A calendar rule keeps the day it started on while its period and amount are unchanged. */
const GONE_PAY = 'gone';

const isSamePay = (a: FundingPay | null, b: FundingPay | null) =>
  a?.payLineId === b?.payLineId && a?.monthDay === b?.monthDay;

export function buildFundingRule(
  data: FundingFormData,
  context: {
    comingDays: readonly ComingDay[];
    saved?: FundingRule;
    today: number;
  },
): FundingRule | null {
  const amount = getFundingAmount(data);
  if (amount === null) return null;
  const { comingDays, saved, today } = context;
  if (data.often === 'none') {
    return { amount, cadence: { kind: 'none' } };
  }
  const picked = data.pay === null ? {} : { pay: data.pay };
  if (isCalendar(data.often)) {
    const isSame =
      saved?.cadence.kind === 'calendar' &&
      saved.cadence.period === data.often &&
      saved.amount.kind === 'exact' &&
      amount.kind === 'exact' &&
      saved.amount.cents === amount.cents;
    return {
      amount,
      cadence: {
        kind: 'calendar',
        period: data.often,
        startsOn:
          isSame && saved.cadence.kind === 'calendar'
            ? saved.cadence.startsOn
            : today,
      },
      ...picked,
    };
  }
  const source = data.sourceId === null ? {} : { sourceId: data.sourceId };
  const savedCadence = saved?.cadence;
  if (data.cadence === 'every2' || data.cadence === 'every3') {
    const n = data.cadence === 'every2' ? 2 : 3;
    return {
      amount,
      cadence: {
        kind: 'everyNth',
        n,
        anchorDayKey:
          savedCadence?.kind === 'everyNth' &&
          savedCadence.n === n &&
          (saved?.sourceId ?? null) === data.sourceId &&
          isSamePay(saved?.pay ?? null, data.pay)
            ? savedCadence.anchorDayKey
            : (scopeToSource(
                { sourceId: data.sourceId, pay: data.pay },
                comingDays,
              )[0]?.dayKey ?? ''),
      },
      ...source,
      ...picked,
    };
  }
  if (data.cadence === 'chosen') {
    const chosen = new Set(data.dayKeys);
    const savedKeys =
      saved?.cadence.kind === 'chosen' ? saved.cadence.dayKeys : null;
    const isUntouched =
      savedKeys !== null &&
      savedKeys.length === chosen.size &&
      savedKeys.every((key) => chosen.has(key));
    return {
      amount,
      cadence: {
        kind: 'chosen',
        dayKeys: isUntouched
          ? savedKeys
          : comingDays
              .filter((day) => chosen.has(day.dayKey))
              .map((day) => day.dayKey),
      },
      ...source,
      ...picked,
    };
  }
  return { amount, cadence: { kind: 'everyIncomeDay' }, ...source, ...picked };
}

/** What stops the answers from being saved, in the footer's words; null when they can be. */
export function getFundingBlocker(
  data: FundingFormData,
  hasDays: boolean,
): string | null {
  if (data.often === 'none') return null;
  if (data.often === 'paycheck' && !hasDays) return HOW_OFTEN_WORDS.needsIncome;
  if (data.often === 'paycheck' && data.cadence === 'chosen') {
    if (data.dayKeys.length === 0) return FORM_FLOW_WORDS.pickDays;
  }
  if (getFundingAmount(data) === null) {
    if (data.often !== 'paycheck') return HOW_OFTEN_WORDS.badAmount;
    return data.mode === 'percent'
      ? FORM_FLOW_WORDS.badPercent
      : 'Enter how much it gets from each pay.';
  }
  return null;
}

/** The id a drafted income source goes by until it is written to a plan. */
export const toDraftSourceId = (name: string) =>
  `draft:${name.trim().toLowerCase()}`;

const getSources = (
  comingDays: readonly ComingDay[],
  savedId: string | null,
  draftSources?: readonly { id: string; name: string }[],
) => {
  if (draftSources !== undefined) return [...draftSources];
  const found = new Map(
    comingDays.flatMap((day): [string, string][] =>
      day.sourceId !== null && day.sourceName !== null
        ? [[day.sourceId, day.sourceName]]
        : [],
    ),
  );
  if (savedId !== null && !found.has(savedId)) {
    found.set(savedId, HOW_OFTEN_WORDS.unnamedSource);
  }
  return [...found.entries()].map(([id, name]) => ({ id, name }));
};

const ALL_SOURCES = 'all';

/** "Each Northwind Studio pay" for a source, "Each pay, all sources" for none. */
export const describeSource = (
  comingDays: readonly ComingDay[],
  sourceId: string | null,
) => {
  const source = getSources(comingDays, sourceId).find(
    (entry) => entry.id === sourceId,
  );
  return source === undefined
    ? HOW_OFTEN_WORDS.allSources
    : HOW_OFTEN_WORDS.eachSource(source.name);
};

/** The amount as the folded row says it: "$600.00 a month", "10% of each pay". */
export function describeFormAmount(
  data: FundingFormData,
  amount: FundingAmount | null,
) {
  if (amount === null) return '';
  if (data.often === 'none') return '';
  const words =
    amount.kind === 'exact'
      ? formatCentsShort(amount.cents)
      : describeAmount(amount);
  if (isCalendar(data.often)) {
    return `${words} ${CALENDAR_PERIOD_UNITS[data.often]}`;
  }
  if (amount.kind === 'rest') return HOW_OFTEN_WORDS.restTitle;
  if (amount.kind === 'exact') return `${words} each pay`;
  return words;
}

interface FundingStepsArgs {
  data: FundingFormData;
  set: (patch: Partial<FundingFormData>) => void;
  comingDays: readonly ComingDay[];
  /** Whose words the way to leave "How often" for later uses; null when it must be answered. */
  skippable: 'envelope' | 'goal' | null;
  /** The question over a calendar amount, in the form's own words, given "a month", "every 2 weeks" and the like. */
  getAmountTitle: (unit: string) => string;
  /** One quiet line under the amount, when the form has something to suggest. */
  getAmountHint?: (data: FundingFormData) => ReactNode;
  /** Nothing is saved yet, so income days are assumed and the ones to pick from are not offered. */
  isDraft?: boolean;
  /** The drafted income sources, when nothing is saved yet. */
  draftSources?: readonly { id: string; name: string }[];
  /** The resolved plan, whose pays the "Comes out of" question offers. */
  plan?: readonly ResolvedSource[];
}

/** The "How often?", "Which pays?" and amount questions an envelope's and a goal's forms share. */
export function buildFundingSteps({
  data,
  set,
  comingDays,
  skippable,
  getAmountTitle,
  getAmountHint,
  isDraft = false,
  draftSources,
  plan = [],
}: FundingStepsArgs): QuestionStep[] {
  const hasDays = comingDays.length > 0 || isDraft;
  const amount = getFundingAmount(data);
  const sources = getSources(comingDays, data.sourceId, draftSources);
  const selectedSource = sources.find((source) => source.id === data.sourceId);
  const oftenOptions = [
    ...CALENDAR_PERIODS.map((value) => ({
      value: value as HowOften,
      label: CALENDAR_PERIOD_LABELS[value],
    })),
    { value: 'paycheck' as HowOften, label: HOW_OFTEN_WORDS.paycheck },
  ];
  const sourceOptions = [
    { value: ALL_SOURCES, label: HOW_OFTEN_WORDS.allSources },
    ...sources.map((source) => ({
      value: source.id,
      label: HOW_OFTEN_WORDS.eachSource(source.name),
    })),
  ];
  const oftenText =
    data.often === 'paycheck' && selectedSource !== undefined
      ? HOW_OFTEN_WORDS.eachSource(selectedSource.name)
      : data.often === 'paycheck'
        ? HOW_OFTEN_WORDS.paycheck
        : data.often === 'none'
          ? HOW_OFTEN_WORDS.skippedSummary[skippable ?? 'goal']
          : CALENDAR_PERIOD_LABELS[data.often];
  const isPaycheck = data.often === 'paycheck';
  const periodAnswered = !isPaycheck || hasDays;

  const often: QuestionStep = {
    id: 'often',
    title:
      skippable === 'goal' ? HOW_OFTEN_WORDS.goalTitle : HOW_OFTEN_WORDS.title,
    summaryLabel: HOW_OFTEN_WORDS.caption,
    summaryValue: oftenText,
    isAnswered: periodAnswered,
    blocker: HOW_OFTEN_WORDS.needsIncome,
    render: ({ moveOn }) => (
      <div className='space-y-3'>
        <PillGroup
          label={HOW_OFTEN_WORDS.caption}
          options={oftenOptions}
          value={data.often}
          onChange={(value) => {
            set({
              often: value,
              amount: value === data.often ? data.amount : '',
            });
            if (value === 'paycheck') return;
            moveOn();
          }}
        />
        {skippable !== null && (
          <SkipQuestionButton
            note={HOW_OFTEN_WORDS.skipNote[skippable]}
            skippedNote={HOW_OFTEN_WORDS.skippedNote}
            isSkipped={data.often === 'none'}
            onSkip={() => {
              set({ often: 'none', amount: '' });
              moveOn();
            }}
          />
        )}
        {isPaycheck && sources.length > 0 && (
          <div className='space-y-2'>
            <p className='text-muted-foreground text-xs'>
              {HOW_OFTEN_WORDS.fromWhich}
            </p>
            <PillGroup
              label={HOW_OFTEN_WORDS.fromWhich}
              options={sourceOptions}
              value={data.sourceId ?? ALL_SOURCES}
              onChange={(value) =>
                set({
                  sourceId: value === ALL_SOURCES ? null : value,
                  pay: null,
                })
              }
            />
          </div>
        )}
      </div>
    ),
  };

  const pays: QuestionStep = {
    id: 'cadence',
    title: FORM_FLOW_WORDS.cadenceTitle,
    summaryLabel: FORM_FLOW_WORDS.cadence,
    summaryValue:
      data.cadence === 'chosen'
        ? `${FUNDING_CADENCE_LABELS.chosen} · ${data.dayKeys.length}`
        : FUNDING_CADENCE_LABELS[data.cadence],
    isAnswered:
      hasDays && (data.cadence !== 'chosen' || data.dayKeys.length > 0),
    blocker: !hasDays ? HOW_OFTEN_WORDS.needsIncome : FORM_FLOW_WORDS.pickDays,
    isPreAnswered: true,
    render: ({ moveOn }) => (
      <div className='space-y-3'>
        <PillGroup
          label={FORM_FLOW_WORDS.cadence}
          options={(isDraft
            ? (['everyIncomeDay', 'every2', 'every3'] as const)
            : (['everyIncomeDay', 'every2', 'every3', 'chosen'] as const)
          ).map((value) => ({
            value,
            label: FUNDING_CADENCE_LABELS[value],
          }))}
          value={data.cadence}
          onChange={(cadence) => {
            set({ cadence });
            if (cadence !== 'chosen' && hasDays) moveOn();
          }}
        />
        {data.cadence === 'chosen' && hasDays && (
          <div className='space-y-2'>
            <p className='text-muted-foreground text-xs'>Which pays</p>
            <MultiPillGroup
              label='Which pays'
              options={comingDays.map((day) => ({
                value: day.dayKey,
                label: `${formatDateOrdinalUTC(day.on)} · ${day.sourceName ?? day.payLineName}`,
              }))}
              values={data.dayKeys}
              onChange={(values) =>
                set({ dayKeys: values.slice(0, MAX_CHOSEN_DAYS) })
              }
            />
          </div>
        )}
      </div>
    ),
  };

  const payOptions = listPayOptions(plan);
  const pickedPayValue =
    data.pay === null
      ? ALL_SOURCES
      : (payOptions.find(
          (option) =>
            option.fundedBy.payLineId === data.pay?.payLineId &&
            option.fundedBy.monthDay === data.pay.monthDay,
        )?.value ?? GONE_PAY);
  const isPayGone = pickedPayValue === GONE_PAY;
  const selectedPay =
    data.pay === null
      ? undefined
      : describePayChoice({ kind: 'pay', ...data.pay }, plan, true);
  const payStep: QuestionStep = {
    id: 'pay',
    title: FUNDING_PAY_WORDS.title,
    summaryLabel: FUNDING_PAY_WORDS.label,
    summaryValue:
      data.pay === null
        ? FUNDING_PAY_WORDS.everyPay
        : isPayGone
          ? PAID_FROM_WORDS.gone
          : describePayChoice({ kind: 'pay', ...data.pay }, plan),
    isAnswered: true,
    isPreAnswered: true,
    render: ({ moveOn }) => (
      <PillGroup
        label={FUNDING_PAY_WORDS.label}
        options={[
          { value: ALL_SOURCES, label: FUNDING_PAY_WORDS.everyPay },
          ...payOptions.map((option) => ({
            value: option.value,
            label: option.label,
          })),
          ...(isPayGone
            ? [{ value: GONE_PAY, label: PAID_FROM_WORDS.gone }]
            : []),
        ]}
        value={pickedPayValue}
        onChange={(value) => {
          if (value === GONE_PAY) return moveOn();
          const found = payOptions.find((option) => option.value === value);
          set({
            pay:
              found === undefined
                ? null
                : {
                    payLineId: found.fundedBy.payLineId,
                    monthDay: found.fundedBy.monthDay,
                  },
            sourceId: found === undefined ? data.sourceId : null,
          });
          moveOn();
        }}
      />
    ),
  };

  const sourcePay =
    selectedPay !== undefined
      ? FUNDING_PAY_WORDS.percentOfPay(selectedPay)
      : selectedSource === undefined
        ? HOW_OFTEN_WORDS.percentOf
        : HOW_OFTEN_WORDS.percentOfSource(selectedSource.name);
  const amountStep: QuestionStep = {
    id: 'amount',
    title: isCalendar(data.often)
      ? getAmountTitle(CALENDAR_PERIOD_UNITS[data.often])
      : HOW_OFTEN_WORDS.paycheckAmountTitle,
    summaryLabel: FORM_FLOW_WORDS.amount,
    summaryValue: describeFormAmount(data, amount),
    isAnswered: amount !== null,
    blocker:
      data.amount.trim() === '' && data.mode !== 'rest'
        ? FORM_FLOW_WORDS.needsAmount
        : data.mode === 'percent' && isPaycheck
          ? FORM_FLOW_WORDS.badPercent
          : FORM_FLOW_WORDS.badAmount,
    render: () => (
      <AmountField
        isHero
        label={HOW_OFTEN_WORDS.perPeriodLabel}
        mode={isPaycheck ? data.mode : 'exact'}
        modes={isPaycheck ? PAYCHECK_MODES : undefined}
        onModeChange={(mode) => set({ mode, amount: '' })}
        percentOfLabel={sourcePay}
        restHint=''
        value={data.amount}
        onChange={(value) => set({ amount: value })}
        hint={getAmountHint?.(data)}
        suffix={
          isCalendar(data.often) ? (
            CALENDAR_PERIOD_UNITS[data.often]
          ) : isPaycheck && data.mode === 'rest' ? (
            <span className='inline-flex items-center gap-1'>
              {HOW_OFTEN_WORDS.restTitle}
              <HelpTip title={HOW_OFTEN_WORDS.restTitle}>
                {HOW_OFTEN_WORDS.restHelp}
              </HelpTip>
            </span>
          ) : isPaycheck && selectedPay !== undefined ? (
            FUNDING_PAY_WORDS.suffix(selectedPay)
          ) : isPaycheck ? (
            describeSource(comingDays, data.sourceId)
          ) : undefined
        }
      />
    ),
  };

  const result = [
    often,
    ...(isPaycheck ? [pays] : []),
    ...((payOptions.length > 0 || isPayGone) &&
    !isDraft &&
    data.often !== 'none'
      ? [payStep]
      : []),
    ...(data.often === 'none' ? [] : [amountStep]),
  ];
  return result;
}
