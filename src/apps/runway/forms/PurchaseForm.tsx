import { useEffect, useMemo, useRef, useState } from 'react';
import { Banknote, Camera, ImagePlus, Images, Search } from 'lucide-react';

import { Button, Input, Textarea } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import AmountHero from '@/components/AmountHero';
import CameraTile from '@/components/forms/CameraTile';
import FallbackImage from '@/components/FallbackImage';
import BackLink from '@/components/BackLink';
import ChoiceTilesSheet from '@/components/ChoiceTilesSheet';
import DraftRestoredNotice from '@/components/DraftRestoredNotice';
import FormSheet from '@/components/FormSheet';
import LockedButton from '@/components/LockedButton';
import ModalFooterActions from '@/components/ModalFooterActions';
import AddHereDoor from '@apps/runway/components/AddHereDoor';
import { PillGroup } from '@/components/PillGroup';
import { BankChoiceList } from '@apps/runway/components/AccountPicker';
import { toCardChoice } from '@apps/runway/utils/accountText';
import QuestionFlow from '@/components/QuestionFlow';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useFormDraft, useKeepFormDraft } from '@/hooks/useFormDraft';
import LinkPreviewCard from '@/components/LinkPreviewCard';
import RevealChip from '@/components/RevealChip';
import { NEW_CHOICE } from '@/components/forms/PickOrCreate';
import PurchaseGroupSheet from '@apps/runway/components/PurchaseGroupSheet';
import { resolvePurchaseGroup } from '@apps/runway/utils/groupChoice';
import OptionalDetailRows, {
  type OptionalDetail,
} from '@/components/forms/OptionalDetailRows';
import SearchInput from '@/components/SearchInput';
import SummaryRow from '@/components/SummaryRow';
import InlineNotice from '@/components/InlineNotice';
import { useAuth } from '@/hooks/useAuth';
import { useCanTakePhoto } from '@/hooks/useCanTakePhoto';
import { clearFormDraft } from '@lib/app/formDrafts';
import { useLinkPreview } from '@/hooks/useLinkPreview';
import {
  useQuestionFlow,
  type QuestionControls,
  type QuestionStep,
} from '@/hooks/useQuestionFlow';
import { fromDateInputValue, toDateInputValue } from '@/utils/dateInputUtils';
import { getAiReadFailureMessage } from '@/lib/firebase/aiFailure';
import { extractReceiptFromFile } from '@/lib/receipts/extractReceiptFromFile';
import type { ReceiptReading } from '@/lib/receipts/receiptTypes';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents, parseMoneyToCents } from '@/utils/moneyUtils';
import { getWebLinkHost, toWebLink } from '@/utils/urlUtils';
import { store, useAppSelector } from '@/store';
import ReceiptFileInput, {
  type ReceiptChooser,
} from '@apps/runway/components/ReceiptFileInput';
import { ActionTitle } from '@apps/runway/components/ActionSection';
import { ReceiptTile } from '@apps/runway/components/ReceiptsBlock';
import { pickReceiptFiles } from '@apps/runway/utils/receiptFiles';
import {
  countReceiptItems,
  describeReceiptRead,
  formatReceiptItems,
  getForeignCurrency,
} from '@apps/runway/utils/receiptText';
import { addReceiptImages } from '@apps/runway/store/actions/receiptActions';
import ItemBadge from '@apps/runway/components/ItemBadge';
import { useLiveEmojiResolver } from '@apps/runway/hooks/useItemEmoji';
import SplitEditor from '@apps/runway/components/SplitEditor';
import { isTooLong } from '@apps/runway/utils/rangeInput';
import {
  CARD_WORDS,
  FORM_FLOW_WORDS,
  MAX_LINK_LENGTH,
  FORM_DRAFT_PREFIX,
  MAX_RECEIPTS_PER_PURCHASE,
  MAX_RECEIPT_TEXT_LENGTH,
  MAX_NOTE_LENGTH,
  HORIZON_WORDS,
  MAX_PURCHASE_CENTS,
  PURCHASE_COST_WORDS,
  RUNWAY_SEARCH_THRESHOLD,
  MAX_NAME_LENGTH,
  MOVE_WORDS,
  SPEND_WORDS,
  VARIES_HINT,
  COVER_WORDS,
  ACCOUNT_WORDS,
  BILL_PAY_WORDS,
} from '@apps/runway/constants';
import CoverShortfallSheet, {
  type CoverChoice,
} from '@apps/runway/components/CoverShortfallSheet';
import { splitAtShortfall } from '@apps/runway/engine/spill';
import { useShortfallMove } from '@apps/runway/hooks/useShortfallMove';
import { getUsualCardId } from '@apps/runway/engine/cards';
import { isRefundCandidate } from '@apps/runway/engine/matching';
import { isSameStore } from '@apps/runway/engine/storeNames';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { needsCostAmount } from '@apps/runway/engine/horizon';
import { countCostMarks } from '@apps/runway/engine/progress';
import {
  getCountedFrom,
  getPurchaseEffect,
  getRefundableCents,
  getRefundLines,
  isInTrackingPeriods,
  splitEvenly,
  toChosenLines,
} from '@apps/runway/engine/purchases';
import {
  isFlag,
  isNullableText,
  isText,
  isTextList,
  readDraftFields,
} from '@apps/runway/forms/draftParse';
import {
  withStartOver,
  type StartOverProps,
} from '@apps/runway/forms/withStartOver';
import { linkPageQueryOptions } from '@apps/runway/queries/linkPageQueries';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import {
  addPurchase,
  deletePurchase,
  editPurchase,
} from '@apps/runway/store/actions/purchaseActions';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import {
  selectBalances,
  selectSpokenFree,
} from '@apps/runway/store/selectors/billCoverSelectors';
import { getSpilledLines } from '@apps/runway/store/selectors/spillSelectors';
import { unspill } from '@apps/runway/engine/spill';
import {
  selectAllCards,
  selectCards,
  selectCostPayments,
  selectEnvelopes,
  selectExpenses,
  selectHorizonItems,
  selectItemLooks,
  selectSpendPurchases,
} from '@apps/runway/store/selectors/runwaySelectors';
import type {
  CostRef,
  DateOnly,
  OpenPurchase,
  PurchaseLine,
} from '@apps/runway/types';
import { formatRange } from '@apps/runway/utils/rangeText';
import {
  describeEnvelopes,
  describePurchaseEdit,
  describeSpillPreview,
  describePurchaseRemoval,
  getPurchaseTitle,
} from '@apps/runway/utils/purchaseText';
import { getCardName } from '@apps/runway/utils/cardText';
import { maskSummaries } from '@apps/runway/utils/maskSummaries';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { getFinishedHorizon } from '@apps/runway/hooks/useCostPaid';
import { MaskedText } from '@apps/runway/components/MaskedText';
import SensitiveValue from '@/components/SensitiveValue';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import PurchaseEffectNotice, {
  CardChargeNotice,
  SpillNotice,
  type EnvelopeChange,
} from '@apps/runway/components/PurchaseEffectNotice';
import PurchaseSavedView from '@apps/runway/components/PurchaseSavedView';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import DateInput from '@/components/DateInput';
import { UNDO_WINDOW_MS } from '@/lib/undo';

const ORIGIN_PAGE = 20;
const MOST_USED_SHOWN = 5;
const RECENT_PURCHASES = 60;
const FREE_VALUE = 'free';
const CASH_VALUE = 'cash';
const NO_COST_VALUE = 'none';

const toPayKey = (costId: string, dueOn: DateOnly) => `${costId}|${dueOn}`;

const USUAL_NOTE_KEY = 'runway.usualCardNotes';
const USUAL_NOTE_TIMES = 3;

const readUsualNotesSeen = () => {
  try {
    return Number(localStorage.getItem(USUAL_NOTE_KEY)) || 0;
  } catch {
    return 0;
  }
};

const countUsualNote = (seen: number) => {
  try {
    localStorage.setItem(USUAL_NOTE_KEY, String(seen + 1));
  } catch {
    // A private window keeps no count; the note simply shows again.
  }
};

type TextExtraKey = 'label' | 'merchant' | 'note' | 'link' | 'group';
type ExtraKey = TextExtraKey | 'receipt' | 'items';

interface PickedReceipt {
  file: File;
  url: string;
}

const EXTRAS: {
  key: TextExtraKey;
  words: { name: string; placeholder: string; add: string };
  maxLength: number;
}[] = [
  {
    key: 'label',
    words: {
      name: SPEND_WORDS.label,
      placeholder: SPEND_WORDS.labelPlaceholder,
      add: SPEND_WORDS.addLabel,
    },
    maxLength: MAX_NAME_LENGTH,
  },
  {
    key: 'merchant',
    words: {
      name: SPEND_WORDS.merchant,
      placeholder: SPEND_WORDS.merchantPlaceholder,
      add: SPEND_WORDS.addMerchant,
    },
    maxLength: MAX_NAME_LENGTH,
  },
  {
    key: 'note',
    words: {
      name: SPEND_WORDS.note,
      placeholder: SPEND_WORDS.notePlaceholder,
      add: SPEND_WORDS.addNote,
    },
    maxLength: MAX_NOTE_LENGTH,
  },
  {
    key: 'link',
    words: {
      name: SPEND_WORDS.link,
      placeholder: SPEND_WORDS.linkPlaceholder,
      add: SPEND_WORDS.addLink,
    },
    maxLength: MAX_LINK_LENGTH,
  },
  {
    key: 'group',
    words: {
      name: SPEND_WORDS.group,
      placeholder: SPEND_WORDS.groupPlaceholder,
      add: SPEND_WORDS.addGroup,
    },
    maxLength: MAX_NAME_LENGTH,
  },
];

interface PurchaseFormData {
  amount: string;
  date: string;
  /** The items read from a receipt; kept as they were on an edit. */
  receiptText: string | null;
  extras: {
    merchant: string | null;
    label: string | null;
    note: string | null;
    link: string | null;
    /** An existing group's id, `NEW_CHOICE` while naming a new one, or '' before one is picked; null while no group is added. */
    group: string | null;
    groupName: string;
  };
}

interface PurchaseDraft {
  formData: PurchaseFormData;
  isRefund: boolean;
  isSplit: boolean;
  envelopeId: string | null;
  splitIds: string[];
  shares: Record<string, string>;
  originalId: string | null;
  returnTo: string;
  /** Whether a card was picked, and which (null is cash or debit); not picked leaves the usual card to suggest. */
  paidBy: { isPicked: boolean; cardId: string | null };
}

const isTextRecord = (value: unknown) =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  Object.values(value).every((entry) => typeof entry === 'string');

const parsePurchaseDraft = (stored: unknown): PurchaseDraft | null => {
  const draft = readDraftFields<PurchaseDraft>(stored, {
    formData: () => true,
    isRefund: isFlag,
    isSplit: isFlag,
    envelopeId: isNullableText,
    splitIds: isTextList,
    shares: isTextRecord,
    originalId: isNullableText,
    returnTo: isText,
    paidBy: (value) =>
      readDraftFields<PurchaseDraft['paidBy']>(value, {
        isPicked: isFlag,
        cardId: isNullableText,
      }) !== null,
  });
  const formData = draft
    ? readDraftFields<PurchaseFormData>(draft.formData, {
        amount: isText,
        date: isText,
        receiptText: isNullableText,
        extras: () => true,
      })
    : null;
  const extras = formData
    ? readDraftFields<PurchaseFormData['extras']>(formData.extras, {
        merchant: isNullableText,
        label: isNullableText,
        note: isNullableText,
        link: isNullableText,
        group: isNullableText,
        groupName: isText,
      })
    : null;
  return draft && formData && extras
    ? { ...draft, formData: { ...formData, extras } }
    : null;
};

interface PurchaseFormProps {
  isOpen: boolean;
  onClose: (savedId?: string) => void;
  /** Where Cancel and Discard go, when that is not where a save goes (back to the sheet the form came from). */
  onCancel?: () => void;
  /** The envelope the form opened from; it starts chosen. */
  presetEnvelopeId?: string | null;
  /** The cost payment the form opened from (Add what you paid): its item starts chosen as the envelope, an exact amount is filled in, and saving marks the payment paid. */
  presetCost?: CostRef | null;
  /** A new purchase starts paid from Free to Spend, which the form otherwise offers only to cover an envelope. */
  startsFromFree?: boolean;
  /** The purchase being changed; the form then saves over it instead of adding. */
  editing?: OpenPurchase;
  /** How many receipts the purchase already holds, so the cap counts them. */
  heldReceiptCount?: number;
  /** Money in the bank balance already counts (a waiting bank refund), so Free to Spend is no place for it to go back to. */
  isCountedAlready?: boolean;
  startAt?: 'split';
  /** Off where the caller shows what follows a save itself. */
  hasSavedView?: boolean;
  /** On a refund being placed: the purchase it starts as a refund of, which the person can still change. */
  presetOriginalId?: string | null;
  /** A picture shared to the app, with what was already read from it: applied on open as if the person had picked it under Read a receipt, read again only when no reading came with it. */
  presetReceipt?: {
    file: File;
    reading: ReceiptReading | null;
    moreFiles?: File[];
  } | null;
}

const toHttpsLink = (text: string) => {
  const link = text.trim() === '' ? null : toWebLink(text);
  return link?.replace(/^http:\/\//i, 'https://') ?? null;
};

const isOfflineFailure = (error: unknown) =>
  !navigator.onLine ||
  /offline|unavailable/i.test(error instanceof Error ? error.message : '');

/** Adds what was spent, or changes a purchase already added: an amount, the envelope it came out of (or several), the day, and a refund when money came back. Needs a connection, since the plan is read fresh as it saves. */
function PurchaseFormBody({
  onStartOver,
  isOpen,
  onClose,
  onCancel,
  presetEnvelopeId: presetEnvelopeProp = null,
  presetCost = null,
  startsFromFree = false,
  editing,
  heldReceiptCount = 0,
  isCountedAlready: isCountedProp = false,
  presetOriginalId = null,
  presetReceipt = null,
  startAt,
  hasSavedView = true,
}: PurchaseFormProps & StartOverProps) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const isMounted = useRef(true);
  const today = todayAsUtcDate();
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const horizons = useAppSelector((state) => selectHorizonItems(state, today));
  const level = useAppSelector(selectLevel);
  const costPayments = useAppSelector((state) =>
    selectCostPayments(state, today),
  );
  const moves = useAppSelector((state) => state.runway.moves);
  const planItems = useAppSelector((state) => state.runway.items);
  const balances = useAppSelector(selectBalances);
  const purchases = useAppSelector(selectSpendPurchases);
  const looks = useAppSelector(selectItemLooks);
  const emojiOf = useLiveEmojiResolver();
  const cards = useAppSelector(selectCards);
  const allCards = useAppSelector(selectAllCards);
  const expenses = useAppSelector(selectExpenses);
  const periods = useAppSelector(
    (state) => state.runway.plan?.trackingPeriods ?? [],
  );

  const getPreset = () => {
    const horizon = horizons.find(({ item }) => item.id === presetCost?.itemId);
    const cost = horizon?.version.payload.costs.find(
      ({ id }) => id === presetCost?.costId,
    );
    const payment = (costPayments[presetCost?.itemId ?? ''] ?? []).find(
      ({ costId, dueOn, paid }) =>
        costId === presetCost?.costId &&
        dueOn === presetCost.dueOn &&
        paid === null,
    );
    return presetCost && horizon && cost && payment && !cost.isOutside
      ? {
          itemId: presetCost.itemId,
          itemName: horizon.version.payload.name,
          cost,
          key: toPayKey(cost.id, payment.dueOn),
          isExact: !needsCostAmount(cost),
        }
      : null;
  };
  const preset = getPreset();
  const presetEnvelopeId =
    preset?.itemId ?? (startsFromFree ? FREE_VALUE : presetEnvelopeProp);
  const horizonIds = new Set(
    planItems.filter((item) => item.kind === 'horizon').map(({ id }) => id),
  );

  const [initialData] = useState<PurchaseFormData>(() => ({
    amount: editing
      ? (Math.abs(editing.amountCents) / 100).toFixed(2)
      : preset?.isExact
        ? (preset.cost.amount.lowCents / 100).toFixed(2)
        : '',
    date: toDateInputValue(editing ? editing.date : todayAsUtcDate()),
    receiptText: editing?.receiptText ?? null,
    extras: {
      merchant: editing?.merchant ?? null,
      label: editing?.label ?? null,
      note: editing?.note ?? null,
      link: editing?.link ?? null,
      group: editing?.expenseId ?? null,
      groupName: '',
    },
  }));
  const editingLines = editing?.lines ?? [];
  const isCountedAlready =
    editing !== undefined && editing.amountCents < 0 && isCountedProp;
  const editingChosen =
    editing !== undefined && editing.amountCents > 0
      ? unspill(editingLines)
      : editingLines;
  const startsSplit =
    editing !== undefined &&
    editing.amountCents > 0 &&
    editingChosen.length > 1;
  const isSplitOpened =
    startAt === 'split' && !startsSplit && editingChosen.length === 1;
  const openedSplitId = isSplitOpened ? editingChosen[0].envelopeId : null;
  const getStartReturnTo = () => {
    if (isCountedAlready) return '';
    if (!editing || editing.amountCents >= 0) return FREE_VALUE;
    return editingLines[0]?.envelopeId ?? FREE_VALUE;
  };
  const [start] = useState(() => ({
    envelopeId:
      editing && !startsSplit && editing.amountCents > 0
        ? (editingChosen[0]?.envelopeId ?? null)
        : presetEnvelopeId,
    isRefund: editing !== undefined && editing.amountCents < 0,
    isSplit: startsSplit || startAt === 'split',
    splitIds: startsSplit
      ? editingChosen.flatMap((line) =>
          line.envelopeId === null ? [] : [line.envelopeId],
        )
      : openedSplitId !== null
        ? [openedSplitId]
        : [],
    shares: startsSplit
      ? Object.fromEntries(
          editingChosen.flatMap((line) =>
            line.envelopeId === null
              ? []
              : [[line.envelopeId, (line.cents / 100).toFixed(2)]],
          ),
        )
      : openedSplitId !== null
        ? { [openedSplitId]: (editingChosen[0].cents / 100).toFixed(2) }
        : ({} as Record<string, string>),
    originalId: editing?.refundOfId ?? presetOriginalId,
    returnTo: getStartReturnTo(),
    paidByChoice: editing ? (editing.paidByCardId ?? null) : undefined,
  }));
  const draftKey = `${FORM_DRAFT_PREFIX}purchase:${editing?.id ?? (preset ? `cost:${preset.itemId}:${preset.cost.id}` : 'new')}`;
  // A new form's draft doesn't depend on the day or the door it was opened from; an edit's is tied to the record.
  const draftBase = editing ? { initialData, start } : null;
  const kept = useFormDraft({
    key: draftKey,
    base: draftBase,
    parse: (stored) => {
      const draft = parsePurchaseDraft(stored);
      if (draft === null) return null;
      const known = new Set([
        ...envelopes.map(({ item }) => item.id),
        ...horizons.map(({ item }) => item.id),
        ...editingLines.flatMap((line) =>
          line.envelopeId === null ? [] : [line.envelopeId],
        ),
      ]);
      const splitIds = draft.splitIds.filter((id) => known.has(id));
      const { group } = draft.formData.extras;
      const isGroupKnown =
        group === null ||
        group === '' ||
        group === NEW_CHOICE ||
        expenses.some((expense) => expense.id === group);
      const { cardId } = draft.paidBy;
      const isCardKnown =
        cardId === null || allCards.some((card) => card.id === cardId);
      return {
        ...draft,
        formData: {
          ...draft.formData,
          extras: {
            ...draft.formData.extras,
            group: isGroupKnown ? group : '',
          },
        },
        envelopeId:
          draft.envelopeId !== null &&
          (known.has(draft.envelopeId) ||
            (startsFromFree && draft.envelopeId === FREE_VALUE))
            ? draft.envelopeId
            : null,
        splitIds,
        shares: Object.fromEntries(
          splitIds.map((id) => [id, draft.shares[id] ?? '']),
        ),
        returnTo:
          (draft.returnTo === FREE_VALUE && !isCountedAlready) ||
          known.has(draft.returnTo)
            ? draft.returnTo
            : start.returnTo,
        paidBy: isCardKnown ? draft.paidBy : { isPicked: false, cardId: null },
      };
    },
  });
  const restored = kept.restored;
  const [formData, setFormData] = useState<PurchaseFormData>(
    restored?.formData ?? initialData,
  );
  const [view, setView] = useState<
    'form' | 'split' | 'original' | 'envelopes' | 'read'
  >(startAt === 'split' ? 'split' : 'form');
  const [reopenAfter, setReopenAfter] = useState<string | null>(null);
  const [envelopeSearch, setEnvelopeSearch] = useState('');
  const [isRefund, setIsRefund] = useState(
    restored?.isRefund ?? start.isRefund,
  );
  const [isSplit, setIsSplit] = useState(restored?.isSplit ?? start.isSplit);
  const [isCoverAsked, setIsCoverAsked] = useState(false);
  const moveShortfall = useShortfallMove();
  const [envelopeId, setEnvelopeId] = useState<string | null>(
    restored ? restored.envelopeId : start.envelopeId,
  );
  const [splitIds, setSplitIds] = useState<string[]>(
    restored?.splitIds ?? start.splitIds,
  );
  const [shares, setShares] = useState<Record<string, string>>(
    restored?.shares ?? start.shares,
  );
  const [originalId, setOriginalId] = useState<string | null>(
    restored ? restored.originalId : start.originalId,
  );
  const [returnTo, setReturnTo] = useState<string>(
    restored?.returnTo ?? start.returnTo,
  );
  const [paidByChoice, setPaidByChoice] = useState<string | null | undefined>(
    restored
      ? restored.paidBy.isPicked
        ? restored.paidBy.cardId
        : undefined
      : start.paidByChoice,
  );
  const [payPick, setPayPick] = useState<{
    itemId: string;
    key: string;
  } | null>(() =>
    preset === null ? null : { itemId: preset.itemId, key: preset.key },
  );
  const [partPick, setPartPick] = useState<{
    key: string;
    isPart: boolean;
  } | null>(null);
  const [usualNotesSeen] = useState(readUsualNotesSeen);
  const [originQuery, setOriginQuery] = useState('');
  const [openExtra, setOpenExtra] = useState<ExtraKey | null>(null);
  const [pickedReceipts, setPickedReceipts] = useState<PickedReceipt[] | null>(
    null,
  );
  const [receiptNote, setReceiptNote] = useState<string | null>(null);
  const receiptChooser = useRef<ReceiptChooser>(null);
  const readChooser = useRef<ReceiptChooser>(null);
  const canTakePhoto = useCanTakePhoto();
  const isReceiptsFull =
    heldReceiptCount + (pickedReceipts?.length ?? 0) >=
    MAX_RECEIPTS_PER_PURCHASE;
  const [isAskingReceiptSource, setIsAskingReceiptSource] = useState(false);
  const chooseReceiptsButton = (
    <Button
      type='button'
      variant={canTakePhoto ? 'tertiary' : 'secondary'}
      className={join(
        'h-11 w-full gap-2 whitespace-nowrap',
        canTakePhoto && 'border-border border',
      )}
      disabled={isReceiptsFull}
      onClick={() => receiptChooser.current?.open()}
    >
      <ImagePlus className='h-4 w-4 shrink-0' aria-hidden='true' />
      {SPEND_WORDS.chooseReceipts}
    </Button>
  );
  const addAnotherReceiptButton = (
    <Button
      type='button'
      variant='tertiary'
      className='border-border h-11 w-full gap-2 border whitespace-nowrap'
      disabled={isReceiptsFull}
      onClick={() =>
        canTakePhoto
          ? setIsAskingReceiptSource(true)
          : receiptChooser.current?.open()
      }
    >
      <ImagePlus className='h-4 w-4 shrink-0' aria-hidden='true' />
      {SPEND_WORDS.addAnotherReceipt}
    </Button>
  );
  const receiptSourceSheet = isAskingReceiptSource && (
    <ChoiceTilesSheet
      title={SPEND_WORDS.addReceiptPhoto}
      choices={[
        {
          key: 'take',
          icon: <Camera />,
          label: SPEND_WORDS.takePhoto,
          onPick: () => {
            setIsAskingReceiptSource(false);
            receiptChooser.current?.open({ isCamera: true });
          },
        },
        {
          key: 'choose',
          icon: <Images />,
          label: SPEND_WORDS.chooseFromGallery,
          onPick: () => {
            setIsAskingReceiptSource(false);
            receiptChooser.current?.open();
          },
        },
      ]}
      onClose={() => setIsAskingReceiptSource(false)}
    />
  );
  const [reading, setReading] = useState<{
    isBusy: boolean;
    message: string | null;
  }>({ isBusy: presetReceipt !== null, message: null });
  const presetReadStarted = useRef(false);
  const [readNotice, setReadNotice] = useState<string | null>(null);
  const [readFile, setReadFile] = useState<File | null>(null);
  const readApplied = useRef<{
    amount: string | null;
    merchant: string | null;
  }>({ amount: null, merchant: null });
  const receiptUrls = useRef(new Set<string>());
  const [isSaving, setIsSaving] = useState(false);
  // The write lands in the store before the form closes, so the box keeps what it showed.
  const [savingEffect, setSavingEffect] = useState<{
    changes: EnvelopeChange[];
    freeDropCents: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{
    id: string;
    date: DateOnly;
    lines: PurchaseLine[];
    isCounted: boolean;
    /** Shown before the server took the write. */
    isPending: boolean;
  } | null>(null);
  // Done before the save is confirmed: the sheet stays until it is, so a second form never opens over this one.
  const isLeavingRef = useRef(false);
  const [isLeaving, setIsLeaving] = useState(false);

  useEffect(() => {
    isMounted.current = true;
    const urls = receiptUrls.current;
    return () => {
      isMounted.current = false;
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  const dropReceipts = (dropped: PickedReceipt[]) => {
    dropped.forEach(({ url }) => {
      URL.revokeObjectURL(url);
      receiptUrls.current.delete(url);
    });
  };

  const toPicked = (files: File[]) =>
    files.map((file) => {
      const url = URL.createObjectURL(file);
      receiptUrls.current.add(url);
      return { file, url };
    });

  const addReceiptFiles = (files: File[]) => {
    const picked = pickReceiptFiles(
      files,
      heldReceiptCount + (pickedReceipts?.length ?? 0),
    );
    const added = toPicked(picked.files);
    setReceiptNote(picked.note);
    setPickedReceipts((current) => [...(current ?? []), ...added]);
  };

  const replaceReadPhoto = (file: File) => {
    const stale = (pickedReceipts ?? []).filter(
      (entry) => entry.file === readFile,
    );
    dropReceipts(stale);
    const picked = pickReceiptFiles(
      [file],
      heldReceiptCount + (pickedReceipts?.length ?? 0) - stale.length,
    );
    const added = toPicked(picked.files);
    setReceiptNote(picked.note);
    setReadFile(picked.files[0] ?? null);
    setPickedReceipts((current) => [
      ...(current ?? []).filter((entry) => entry.file !== readFile),
      ...added,
    ]);
  };

  const dropReadPhoto = () => {
    const rest = (pickedReceipts ?? []).filter(
      (entry) => entry.file !== readFile,
    );
    dropReceipts(
      (pickedReceipts ?? []).filter((entry) => entry.file === readFile),
    );
    setPickedReceipts(rest.length === 0 ? null : rest);
    setReadFile(null);
  };

  const countedFrom = getCountedFrom(periods);
  const isEditingCounted =
    editing !== undefined &&
    countedFrom !== null &&
    editing.date >= countedFrom;
  const ownCents = (id: string) =>
    !isEditingCounted
      ? 0
      : editingLines.reduce(
          (sum, line) => (line.envelopeId === id ? sum + line.cents : sum),
          0,
        );
  const liveOptions = [
    ...envelopes.map(({ item, version }) => ({
      id: item.id,
      name: version.payload.name,
      emoji: emojiOf(version.payload.emoji, version.payload.groupId),
      leftCents: (balances.assignedByItem[item.id] ?? 0) + ownCents(item.id),
    })),
    ...horizons.map(({ item, version }) => ({
      id: item.id,
      name: version.payload.name,
      emoji: emojiOf(version.payload.emoji, null),
      leftCents: (balances.assignedByItem[item.id] ?? 0) + ownCents(item.id),
    })),
  ];
  const keptOptions = [
    ...new Set(
      editingLines.flatMap((line) =>
        line.envelopeId === null ? [] : [line.envelopeId],
      ),
    ),
  ]
    .filter((id) => !liveOptions.some((option) => option.id === id))
    .map((id) => ({
      id,
      name: looks.get(id)?.name ?? 'An envelope',
      emoji: looks.get(id)?.emoji ?? null,
      leftCents: ownCents(id),
    }));
  const options = [...liveOptions, ...keptOptions];
  const others = purchases.filter((purchase) => purchase.id !== editing?.id);
  const refundedCents = editing
    ? others
        .filter((purchase) => purchase.refundOfId === editing.id)
        .reduce((sum, purchase) => sum - purchase.amountCents, 0)
    : 0;
  const liveIds = new Set(options.map((option) => option.id));
  const leftById = Object.fromEntries(
    options.map((option) => [option.id, option.leftCents]),
  );
  const nameOf = (id: string) => looks.get(id)?.name ?? 'An envelope';
  const heldRef = editing?.costRef ?? null;
  const heldCostName =
    heldRef === null
      ? ''
      : (horizons
          .find(({ item }) => item.id === heldRef.itemId)
          ?.version.payload.costs.find(({ id }) => id === heldRef.costId)
          ?.name ?? '');

  const parsed = parseMoneyToCents(formData.amount);
  const amount =
    parsed !== null && parsed > 0 && parsed <= MAX_PURCHASE_CENTS
      ? parsed
      : null;
  const date = fromDateInputValue(formData.date) ?? null;
  const original =
    originalId === null
      ? null
      : (others.find((purchase) => purchase.id === originalId) ?? null);
  const refundable =
    original === null ? null : getRefundableCents(original, others);
  const getUsual = (
    forEnvelopeId: string | null,
    asRefund: boolean,
    asSplit: boolean,
  ) =>
    editing ||
    asRefund ||
    forEnvelopeId === null ||
    asSplit ||
    (payPick !== null &&
      payPick.itemId === forEnvelopeId &&
      payPick.key !== NO_COST_VALUE)
      ? undefined
      : getUsualCardId(
          forEnvelopeId,
          purchases,
          cards.map((card) => card.id),
        );
  const usualCardId = getUsual(envelopeId, isRefund, isSplit);
  const isUsualCard = paidByChoice === undefined && usualCardId !== undefined;
  const paidByCardId =
    paidByChoice !== undefined ? paidByChoice : (usualCardId ?? null);
  const cardId =
    isRefund && original !== null
      ? (original.paidByCardId ?? null)
      : paidByCardId;
  const nameOfCard = (id: string | null) => {
    const found = allCards.find((card) => card.id === id);
    return found ? getCardName(found, allCards) : CARD_WORDS.cashOrDebit;
  };
  const nameOfGroup = (id: string) =>
    expenses.find((expense) => expense.id === id)?.name ??
    (formData.extras.group === NEW_CHOICE
      ? formData.extras.groupName.trim()
      : SPEND_WORDS.goneGroup);
  const cardOptions = allCards.filter(
    (card) => card.archivedAt === null || card.id === paidByCardId,
  );
  const refundedBy = others
    .filter((purchase) => editing && purchase.refundOfId === editing.id)
    .flatMap((purchase) => purchase.lines)
    .reduce<Record<string, number>>((acc, line) => {
      const key = line.envelopeId ?? FREE_VALUE;
      return { ...acc, [key]: (acc[key] ?? 0) - line.cents };
    }, {});
  const centsAt = (set: readonly PurchaseLine[], key: string) =>
    set
      .filter((line) => (line.envelopeId ?? FREE_VALUE) === key)
      .reduce((sum, line) => sum + line.cents, 0);
  const returnsToOriginal =
    isRefund &&
    original !== null &&
    getRefundLines(original.amountCents, original, (id) => liveIds.has(id))
      .kind === 'lines';

  const getLines = (): PurchaseLine[] | null => {
    if (amount === null) return null;
    if (isRefund) {
      const keepsStored =
        editing !== undefined &&
        editingLines.length > 0 &&
        amount === -editing.amountCents &&
        originalId === editing.refundOfId &&
        (returnsToOriginal ||
          returnTo === (editingLines[0]?.envelopeId ?? FREE_VALUE));
      if (keepsStored) return editingLines;
      if (original !== null && returnsToOriginal) {
        const result = getRefundLines(
          amount,
          original,
          (id) => liveIds.has(id),
          others,
        );
        return result.kind === 'lines' ? result.lines : null;
      }
      const target = returnTo === FREE_VALUE ? null : returnTo;
      if (target !== null && !liveIds.has(target)) return null;
      return toChosenLines([{ envelopeId: target, cents: -amount }]);
    }
    const resolve = (chosen: PurchaseLine[]) =>
      editing !== undefined &&
      amount === editing.amountCents &&
      JSON.stringify(chosen) === JSON.stringify(editingChosen)
        ? editingLines
        : date === null
          ? chosen
          : getSpilledLines(
              store.getState(),
              chosen,
              isEditingCounted ? editingLines : null,
              date,
            );
    if (isSplit) {
      const parts = splitIds.map((id) => ({
        envelopeId: id,
        cents: parseMoneyToCents(shares[id] ?? ''),
      }));
      const isValid =
        parts.length >= 2 &&
        parts.every((part) => part.cents !== null && part.cents > 0);
      const total = parts.reduce((sum, part) => sum + (part.cents ?? 0), 0);
      if (!isValid || total !== amount) return null;
      return resolve(
        toChosenLines(
          parts.map((part) => ({
            envelopeId: part.envelopeId,
            cents: part.cents ?? 0,
          })),
        ),
      );
    }
    if (startsFromFree && envelopeId === FREE_VALUE) {
      return resolve(toChosenLines([{ envelopeId: null, cents: amount }]));
    }
    if (envelopeId === null || !liveIds.has(envelopeId)) return null;
    return resolve(toChosenLines([{ envelopeId, cents: amount }]));
  };
  const getChosenLines = () => {
    const chosen = getLines();
    return chosen !== null && chosen.length > 0 ? chosen : null;
  };
  const lines = getChosenLines();

  const getPayChoices = () => {
    const horizon = horizons.find(({ item }) => item.id === envelopeId);
    if (!horizon || editing || isRefund || isSplit) return [];
    const payments = costPayments[horizon.item.id] ?? [];
    return horizon.version.payload.costs
      .flatMap((cost) => {
        const wanted =
          preset?.itemId === horizon.item.id && preset.cost.id === cost.id
            ? preset.key
            : null;
        const isOnce = cost.schedule.kind === 'once';
        const next = payments.find(
          (payment) =>
            payment.costId === cost.id &&
            (payment.paid === null || (isOnce && !payment.paid.isPart)) &&
            (wanted === null || toPayKey(cost.id, payment.dueOn) === wanted),
        );
        return cost.isOutside || !next
          ? []
          : [
              {
                key: toPayKey(cost.id, next.dueOn),
                costId: cost.id,
                dueOn: next.dueOn,
                name: cost.name,
                isOnce,
                isSettled: next.paid !== null,
                leftCents: next.totalCents,
                isUpTo:
                  cost.amount.lowCents !== cost.amount.highCents &&
                  next.totalCents +
                    payments
                      .filter(
                        (payment) =>
                          payment.costId === cost.id &&
                          payment.dueOn === next.dueOn &&
                          payment.paid?.isPart,
                      )
                      .reduce((sum, payment) => sum + payment.totalCents, 0) ===
                    cost.amount.highCents,
              },
            ];
      })
      .sort((a, b) => a.dueOn - b.dueOn);
  };
  const payChoices = getPayChoices();
  const payKey =
    payPick !== null && payPick.itemId === envelopeId ? payPick.key : undefined;
  const chosenPay =
    payKey === undefined
      ? null
      : (payChoices.find(({ key }) => key === payKey) ?? null);
  const costRef: CostRef | null =
    chosenPay === null || envelopeId === null
      ? null
      : {
          itemId: envelopeId,
          costId: chosenPay.costId,
          dueOn: chosenPay.dueOn,
        };
  const isPresetPay = preset !== null && payKey === preset.key;
  const asksPart =
    chosenPay !== null &&
    chosenPay.isOnce &&
    !chosenPay.isSettled &&
    amount !== null &&
    amount > 0 &&
    amount !== chosenPay.leftCents;
  const partChoice =
    chosenPay !== null && partPick?.key === chosenPay.key
      ? partPick.isPart
      : null;
  const isPart =
    chosenPay?.isSettled === true || (asksPart && partChoice === true);

  const linkText = formData.extras.link?.trim() ?? '';
  const linkPreview = useLinkPreview(linkText, {
    getQueryOptions: linkPageQueryOptions,
    isEnabled: openExtra === 'link' && linkText !== (editing?.link ?? ''),
  });

  const getBlocker = () => {
    if (amount === null) return SPEND_WORDS.needsAmount;
    if (isRefund && refundable !== null && amount > refundable) {
      return refundable === 0
        ? 'That purchase has been refunded in full.'
        : `Only ${formatCents(refundable)} of that purchase can still be refunded.`;
    }
    if (!isRefund && refundedCents > amount) return SPEND_WORDS.belowRefunds;
    if (lines === null) {
      if (isSplit && !isRefund) return SPEND_WORDS.needsShares;
      return isRefund ? SPEND_WORDS.needsReturnTo : SPEND_WORDS.needsEnvelope;
    }
    if (
      heldRef !== null &&
      lines.some((line) => line.envelopeId !== heldRef.itemId)
    ) {
      return PURCHASE_COST_WORDS.staysOnItem(nameOf(heldRef.itemId));
    }
    const shortKey = isRefund
      ? undefined
      : Object.keys(refundedBy).find(
          (key) =>
            centsAt(lines, key) <
            Math.min(refundedBy[key], centsAt(editingLines, key)),
        );
    if (shortKey !== undefined) {
      return `${shortKey === FREE_VALUE ? SPEND_WORDS.freeToSpend : nameOf(shortKey)} already got back more than that from refunds.`;
    }
    if (asksPart && partChoice === null) return PURCHASE_COST_WORDS.needsPart;
    if (date === null || date > today) return SPEND_WORDS.needsDay;
    if (!isInTrackingPeriods(periods, date)) {
      return `Tracking was not on for ${formatDateOrdinalUTC(date)}.`;
    }
    if (countedFrom !== null && date < countedFrom && date !== editing?.date) {
      return `Tracking started again on ${formatDateOrdinalUTC(countedFrom)}. Pick that day or later.`;
    }
    if (linkText !== '' && toHttpsLink(linkText) === null) {
      return SPEND_WORDS.needsWebLink;
    }
    return null;
  };
  const blocker = getBlocker();

  const snapshot = JSON.stringify({
    formData,
    envelopeId,
    isRefund,
    splitIds,
    shares,
    originalId,
    returnTo,
    paidByCardId,
    payKey: payKey ?? null,
  });
  const [startSnapshot] = useState(() =>
    JSON.stringify({
      formData: initialData,
      envelopeId: start.envelopeId,
      isRefund: start.isRefund,
      splitIds: start.splitIds,
      shares: start.shares,
      originalId: start.originalId,
      returnTo: start.returnTo,
      paidByCardId:
        start.paidByChoice !== undefined
          ? start.paidByChoice
          : (getUsual(start.envelopeId, start.isRefund, start.isSplit) ?? null),
      payKey: preset?.key ?? null,
    }),
  );
  const isCounted =
    date !== null && countedFrom !== null && date >= countedFrom;
  const effect =
    lines === null || !isCounted ? null : getPurchaseEffect(lines, leftById);
  const { isHidden } = useValuesHidden();
  const getEffect = () => {
    if (effect === null || lines === null) return null;
    if (editing !== undefined && snapshot === startSnapshot) return null;
    const own = isEditingCounted ? editingLines : [];
    const ids = [
      ...new Set(
        [...lines, ...own].flatMap((line) =>
          line.envelopeId === null ? [] : [line.envelopeId],
        ),
      ),
    ];
    const changes = ids
      .map((id) => ({
        id,
        name: nameOf(id),
        beforeCents: (leftById[id] ?? 0) - centsAt(own, id),
        afterCents: (leftById[id] ?? 0) - centsAt(lines, id),
        isHorizon: horizonIds.has(id),
      }))
      .filter((change) => change.beforeCents !== change.afterCents);
    const freeDropCents =
      effect.freeDropCents - getPurchaseEffect(own, leftById).freeDropCents;
    return { changes, freeDropCents };
  };
  const preview = isSaving ? savingEffect : getEffect();

  const startSplit = () => {
    const first =
      envelopeId !== null && envelopeId !== FREE_VALUE ? [envelopeId] : [];
    setSplitIds(first);
    setShares(
      first.length === 1 && amount !== null
        ? { [first[0]]: formData.amount }
        : {},
    );
    setIsSplit(true);
    openView('split');
  };

  const stopSplit = () => {
    setEnvelopeId(splitIds[0] ?? envelopeId);
    setIsSplit(false);
  };

  const leaveSplit = () => {
    if (startAt === 'split' && splitIds.length < 2) return requestClose();
    if (splitIds.length < 2) stopSplit();
    backToForm();
  };

  const toggleRefund = () => {
    if (!isRefund)
      setReturnTo((isSplit ? splitIds[0] : envelopeId) ?? FREE_VALUE);
    else if (returnTo !== FREE_VALUE) setEnvelopeId(returnTo);
    if (!isRefund && readNotice !== null) {
      setFormData((current) => ({ ...current, receiptText: null }));
      dropReadPhoto();
      setReadNotice(null);
    }
    setIsRefund((current) => !current);
    setIsSplit(false);
    setOriginalId(null);
  };

  const evenShares = () => {
    if (amount === null) return;
    const ids = [...splitIds].sort();
    const even = splitEvenly(amount, ids);
    setShares(
      Object.fromEntries(
        ids.map((id, index) => [id, (even[index] / 100).toFixed(2)]),
      ),
    );
  };

  const getShortfall = () => {
    if (isRefund || isSplit || heldRef !== null || envelopeId === null)
      return null;
    const change = preview?.changes.find(
      (entry) => entry.id === envelopeId && !entry.isHorizon,
    );
    if (!change || change.afterCents >= 0) return null;
    const shortCents = Math.min(
      change.beforeCents - change.afterCents,
      -change.afterCents,
    );
    return shortCents > 0
      ? { envelopeId, leftCents: change.beforeCents, shortCents }
      : null;
  };
  const shortfall = getShortfall();

  const cover = async (choice: CoverChoice) => {
    if (shortfall === null || amount === null) return;
    const { envelopeId: id, shortCents } = shortfall;
    if (choice === 'goOver') return handleSave(null, true);
    if (choice === 'useRest') {
      return handleSave(splitAtShortfall(id, amount, shortCents), true);
    }
    setError(null);
    setSavingEffect(preview);
    setIsSaving(true);
    const takeBack = await moveShortfall(id, shortCents, nameOf(id)).catch(
      (moveError: unknown) => {
        setError(getErrorMessage(moveError, COVER_WORDS.moveFailed));
        setIsSaving(false);
        return null;
      },
    );
    if (takeBack === null) return;
    return handleSave(
      [{ envelopeId: id, cents: amount, via: 'chosen' }],
      true,
      {
        takeBack,
        text: COVER_WORDS.movedIn(formatCents(shortCents), nameOf(id)),
      },
    );
  };

  const handleSave = async (
    coverLines: PurchaseLine[] | null = null,
    isCovered = false,
    moved: { takeBack: () => Promise<unknown>; text: string } | null = null,
  ) => {
    if (!user || blocker !== null || lines === null || amount === null) return;
    if (date === null) return;
    if (shortfall !== null && !isCovered) {
      setError(null);
      setIsCoverAsked(true);
      return;
    }
    setIsCoverAsked(false);
    const savedLines = coverLines ?? lines;
    const announceMove = () => {
      if (!moved) return;
      addToast({
        title: mask(moved.text),
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: MOVE_WORDS.undo,
          onClick: () => void moved.takeBack(),
        },
      });
    };
    setError(null);
    setSavingEffect(preview);
    setIsSaving(true);
    try {
      const encryption = await getRunwayEncryption(user.uid);
      const merchant = formData.extras.merchant?.trim() || null;
      const label = formData.extras.label?.trim() || null;
      const note = formData.extras.note?.trim() || null;
      const receiptFiles = pickedReceipts?.map(({ file }) => file) ?? [];
      const finishReceipts = (
        purchaseId: string,
        savedTitle: string | null,
      ) => {
        if (savedTitle !== null) {
          addToast({ title: savedTitle, type: 'success' });
        }
        if (receiptFiles.length === 0) return;
        if (!navigator.onLine) {
          addToast({
            title:
              savedTitle === null
                ? SPEND_WORDS.receiptOffline
                : SPEND_WORDS.receiptOfflineAfterSave,
            type: 'warning',
          });
          return;
        }
        void addReceiptImages(
          user.uid,
          encryption,
          purchaseId,
          receiptFiles,
        ).then((failed) =>
          addToast(
            failed === 0
              ? {
                  title: SPEND_WORDS.receiptAdded(receiptFiles.length),
                  type: 'success',
                }
              : {
                  title: SPEND_WORDS.receiptsLeftBehind(
                    failed,
                    receiptFiles.length,
                  ),
                  type: 'warning',
                },
          ),
        );
      };
      const input = {
        link: toHttpsLink(linkText),
        ...resolvePurchaseGroup(
          formData.extras.group ?? '',
          formData.extras.groupName,
          expenses,
        ),
        date,
        amountCents: isRefund ? -amount : amount,
        merchant,
        label,
        note,
        lines: savedLines,
        refundOfId: isRefund ? originalId : null,
        paidByCardId: cardId,
        receiptText: formData.receiptText?.trim() || null,
        cost:
          costRef === null || chosenPay === null
            ? null
            : {
                ref: costRef,
                itemName: nameOf(costRef.itemId),
                costName: chosenPay.name,
                fromFreeCents: Math.max(
                  0,
                  amount - Math.max(0, leftById[costRef.itemId] ?? 0),
                ),
                marks: countCostMarks(
                  moves,
                  costRef.itemId,
                  costRef.costId,
                  costRef.dueOn,
                ),
                isPart,
              },
      };
      if (editing) {
        const isUnchanged =
          input.date === editing.date &&
          input.amountCents === editing.amountCents &&
          input.merchant === (editing.merchant?.trim() || null) &&
          input.label === (editing.label?.trim() || null) &&
          input.note === (editing.note?.trim() || null) &&
          input.refundOfId === editing.refundOfId &&
          input.paidByCardId === (editing.paidByCardId ?? null) &&
          input.link === (editing.link ?? null) &&
          input.receiptText === (editing.receiptText ?? null) &&
          input.expenseId === (editing.expenseId ?? null) &&
          JSON.stringify(input.lines) === JSON.stringify(editing.lines);
        if (!isUnchanged) {
          await editPurchase(
            user.uid,
            encryption,
            editing,
            input,
            describePurchaseEdit(
              editing,
              input,
              nameOf,
              nameOfCard,
              nameOfGroup,
            ),
          );
        }
        finishReceipts(
          editing.id,
          !isUnchanged ? (isRefund ? 'Refund saved' : 'Purchase saved') : null,
        );
        announceMove();
        onClose();
        return;
      }
      const isSavedViewDue =
        hasSavedView && !isRefund && preset === null && input.cost === null;
      const showSaved = (id: string, isPending: boolean) => {
        if (!isMounted.current) return;
        setSaved({
          id,
          date: input.date,
          lines: savedLines,
          isCounted,
          isPending,
        });
      };
      const added = await addPurchase(
        user.uid,
        encryption,
        input,
        isSavedViewDue ? (id) => showSaved(id, true) : undefined,
      );
      if (isUsualCard) countUsualNote(usualNotesSeen);
      if (added.paid !== null && input.cost !== null) {
        const { paid } = added;
        const { itemName, costName, fromFreeCents } = input.cost;
        addToast({
          title: mask(
            (level === 'link'
              ? PURCHASE_COST_WORDS.addedWaiting
              : PURCHASE_COST_WORDS.added)(
              costName,
              formatCents(amount),
              itemName,
            ),
          ),
          description:
            fromFreeCents > 0 && selectSpokenFree(store.getState()) !== null
              ? mask(PURCHASE_COST_WORDS.addedFree(formatCents(fromFreeCents)))
              : undefined,
          type: 'success',
          duration: UNDO_WINDOW_MS,
          action: {
            label: MOVE_WORDS.undo,
            onClick: () =>
              void deletePurchase(
                user.uid,
                encryption,
                added.purchase,
                describePurchaseRemoval(added.purchase, () => itemName),
                {
                  paid,
                  names: { item: itemName, cost: costName },
                  finished: getFinishedHorizon(paid.itemId),
                },
              ).catch((undoError: unknown) =>
                addToast({
                  title: PURCHASE_COST_WORDS.undoFailed(costName),
                  description: getErrorMessage(undoError, MOVE_WORDS.failed),
                  type: 'error',
                }),
              ),
          },
        });
      }
      finishReceipts(
        added.purchase.id,
        added.paid !== null || isSavedViewDue
          ? null
          : isRefund
            ? 'Refund added'
            : 'Purchase added',
      );
      announceMove();
      if (!isSavedViewDue) return onClose(added.purchase.id);
      if (!isMounted.current) return;
      if (isLeavingRef.current) return onClose(added.purchase.id);
      showSaved(added.purchase.id, false);
    } catch (saveError) {
      if (moved) void moved.takeBack();
      const message = isOfflineFailure(saveError)
        ? SPEND_WORDS.offline
        : getErrorMessage(saveError, 'This did not save. Nothing was changed.');
      if (!isMounted.current) {
        addToast({
          title: mask(SPEND_WORDS.notSaved(formatCents(Math.abs(amount)))),
          description: message,
          type: 'error',
        });
        return;
      }
      isLeavingRef.current = false;
      setIsLeaving(false);
      setSaved(null);
      setError(message);
      setIsSaving(false);
    }
  };

  const refundStore = formData.extras.merchant?.trim() || null;
  const matching = others.filter(
    (purchase) =>
      isRefundCandidate(purchase) &&
      getRefundableCents(purchase, others) > 0 &&
      getPurchaseTitle(purchase, nameOf)
        .toLowerCase()
        .includes(originQuery.trim().toLowerCase()),
  );
  const candidates = [
    ...matching.filter((purchase) =>
      isSameStore(purchase.merchant || purchase.label, refundStore),
    ),
    ...matching.filter(
      (purchase) =>
        !isSameStore(purchase.merchant || purchase.label, refundStore),
    ),
  ];

  const usage = purchases
    .slice(0, RECENT_PURCHASES)
    .flatMap((purchase) => purchase.lines)
    .reduce<Record<string, number>>(
      (acc, line) =>
        line.envelopeId === null
          ? acc
          : { ...acc, [line.envelopeId]: (acc[line.envelopeId] ?? 0) + 1 },
      {},
    );
  const ranked = liveOptions
    .map((option, index) => ({ option, index }))
    .sort(
      (a, b) =>
        (usage[b.option.id] ?? 0) - (usage[a.option.id] ?? 0) ||
        a.index - b.index,
    )
    .map(({ option }) => option);
  const hasMore = options.length > MOST_USED_SHOWN + 1;
  const shownOptions = hasMore
    ? [
        ...ranked.slice(0, MOST_USED_SHOWN),
        ...options.filter(
          (option) =>
            option.id === envelopeId &&
            !ranked.slice(0, MOST_USED_SHOWN).includes(option),
        ),
      ]
    : options;
  const envelopePills = [
    ...(startsFromFree
      ? [{ value: FREE_VALUE, label: SPEND_WORDS.freeToSpend }]
      : []),
    ...shownOptions.map((option) => ({
      value: option.id,
      label: option.name,
      emoji: option.emoji ?? undefined,
    })),
  ];
  const allPills = options.map((option) => ({
    value: option.id,
    label: option.name,
    emoji: option.emoji ?? undefined,
  }));
  const envelopeQuery = envelopeSearch.trim().toLowerCase();
  const foundOptions = options.filter((option) =>
    option.name.toLowerCase().includes(envelopeQuery),
  );

  const setExtras = (patch: Partial<PurchaseFormData['extras']>) =>
    setFormData((current) => ({
      ...current,
      extras: { ...current.extras, ...patch },
    }));
  const { extras } = formData;

  const getCardLine = () => {
    if (cardId === null || isRefund || amount === null || !isCounted) {
      return null;
    }
    const savedCents =
      isEditingCounted && editing?.paidByCardId === cardId
        ? editing.amountCents
        : 0;
    const name = nameOfCard(cardId);
    if (savedCents === 0) return CARD_WORDS.addsOwed(name, formatCents(amount));
    if (amount > savedCents) {
      return CARD_WORDS.addsOwedMore(name, formatCents(amount - savedCents));
    }
    if (amount < savedCents) {
      return CARD_WORDS.addsOwedLess(name, formatCents(savedCents - amount));
    }
    return null;
  };
  const cardLine = getCardLine();
  const isSavedAsIs =
    editing !== undefined &&
    lines !== null &&
    JSON.stringify(lines) === JSON.stringify(editingLines);
  const spillLines =
    preview === null || lines === null || isHidden || isSavedAsIs
      ? []
      : describeSpillPreview(
          lines,
          nameOf,
          (id) =>
            envelopes.find(({ item }) => item.id === id)?.version.payload
              .spillTo ?? [],
          (id) => envelopes.some(({ item }) => item.id === id),
        );
  const spilledIds = new Set(
    spillLines.length === 0 || lines === null
      ? []
      : lines.reduce<{ from: string | null; ids: string[] }>(
          (acc, line) =>
            line.via === 'spill'
              ? {
                  from: acc.from,
                  ids: [
                    ...acc.ids,
                    ...(acc.from === null ? [] : [acc.from]),
                    ...(line.envelopeId === null ? [] : [line.envelopeId]),
                  ],
                }
              : { ...acc, from: line.envelopeId },
          { from: null, ids: [] },
        ).ids,
  );
  const freeSpillCents = (spillLines.length === 0 ? [] : (lines ?? [])).reduce(
    (sum, line) =>
      line.via === 'spill' && line.envelopeId === null ? sum + line.cents : sum,
    0,
  );
  const remaining =
    preview === null
      ? null
      : {
          changes: preview.changes.filter(
            (change) => !spilledIds.has(change.id) || change.afterCents < 0,
          ),
          freeDropCents: preview.freeDropCents - freeSpillCents,
        };
  const effectNote = (preview || cardLine || spillLines.length > 0) && (
    <div className='space-y-2'>
      {spillLines.length > 0 && <SpillNotice lines={spillLines} />}
      {remaining && (
        <PurchaseEffectNotice
          changes={remaining.changes}
          freeDropCents={remaining.freeDropCents}
        />
      )}
      {cardLine && <CardChargeNotice line={cardLine} />}
    </div>
  );
  const getEnvelopeSummary = () => {
    if (lines === null) return '';
    if (isPresetPay && preset !== null) {
      return HORIZON_WORDS.costLineName(preset.cost.name, preset.itemName);
    }
    if (isRefund && original !== null) {
      return SPEND_WORDS.refundGoesTo(
        describeEnvelopes(lines, nameOf),
        getPurchaseTitle(original, nameOf),
      );
    }
    return describeEnvelopes(lines, nameOf);
  };
  const todayValue = toDateInputValue(today);

  const steps: QuestionStep[] = [
    {
      id: 'amount',
      title: isRefund
        ? FORM_FLOW_WORDS.refundAmountTitle
        : FORM_FLOW_WORDS.purchaseAmountTitle,
      summaryLabel: isRefund ? SPEND_WORDS.refundAmount : SPEND_WORDS.amount,
      summaryValue: amount === null ? '' : formatCents(amount),
      isAnswered: amount !== null,
      isPreAnswered: preset?.isExact === true && isPresetPay,
      blocker:
        formData.amount.trim() === ''
          ? null
          : (parsed !== null && parsed > 0) || isTooLong(formData.amount)
            ? FORM_FLOW_WORDS.overLimit
            : FORM_FLOW_WORDS.badAmount,
      render: () => (
        <AmountHero
          label={isRefund ? SPEND_WORDS.refundAmount : SPEND_WORDS.amount}
          value={formData.amount}
          onChange={(next) =>
            setFormData((current) => ({ ...current, amount: next }))
          }
          disabled={isSaving}
          hint={
            preset !== null && !preset.isExact && isPresetPay ? (
              <MaskedText>
                {VARIES_HINT(formatRange(preset.cost.amount))}
              </MaskedText>
            ) : undefined
          }
          ways={
            editing
              ? []
              : [
                  {
                    label: isRefund
                      ? FORM_FLOW_WORDS.notRefundLink
                      : FORM_FLOW_WORDS.refundLink,
                    onClick: toggleRefund,
                  },
                  ...(isRefund
                    ? []
                    : [
                        {
                          label: SPEND_WORDS.readReceipt,
                          onClick: () => {
                            setReading({ isBusy: false, message: null });
                            openView('read');
                          },
                        },
                      ]),
                ]
          }
        />
      ),
    },
    {
      id: 'envelope',
      title: isRefund
        ? FORM_FLOW_WORDS.refundForTitle
        : FORM_FLOW_WORDS.purchaseForTitle,
      summaryLabel: isRefund
        ? SPEND_WORDS.returnsTo
        : isPresetPay
          ? PURCHASE_COST_WORDS.fromLabel
          : SPEND_WORDS.envelope,
      summaryValue: getEnvelopeSummary(),
      summaryDetail:
        isPresetPay && preset !== null
          ? isPart
            ? PURCHASE_COST_WORDS.partHint(preset.cost.name)
            : PURCHASE_COST_WORDS.pickHint(preset.cost.name)
          : undefined,
      isAnswered: lines !== null,
      blocker: isRefund
        ? SPEND_WORDS.needsReturnTo
        : isSplit
          ? SPEND_WORDS.needsShares
          : null,
      isPreAnswered:
        !isRefund &&
        presetEnvelopeId !== null &&
        envelopeId === presetEnvelopeId,
      render: ({ moveOn }) => (
        <div className='space-y-4'>
          {isRefund && (
            <SummaryRow
              label={SPEND_WORDS.refundOf}
              onClick={() => openView('original')}
              detail={
                original !== null && returnsToOriginal && lines
                  ? `${SPEND_WORDS.returnsTo} ${describeEnvelopes(lines, nameOf)}.`
                  : undefined
              }
            >
              {original === null
                ? SPEND_WORDS.noOriginal
                : getPurchaseTitle(original, nameOf)}
            </SummaryRow>
          )}
          {isRefund && !returnsToOriginal && (
            <div className='space-y-2'>
              <p className='text-muted-foreground text-xs'>
                {SPEND_WORDS.returnsTo}
              </p>
              <PillGroup
                label={SPEND_WORDS.returnsTo}
                options={
                  isCountedAlready
                    ? allPills
                    : [
                        { value: FREE_VALUE, label: SPEND_WORDS.freeToSpend },
                        ...allPills,
                      ]
                }
                value={returnTo}
                onChange={(id) => {
                  setReturnTo(id);
                  if (amount !== null) moveOn();
                }}
              />
            </div>
          )}
          {heldRef !== null && (
            <LockedButton
              label={nameOf(heldRef.itemId)}
              title={PURCHASE_COST_WORDS.stays(nameOf(heldRef.itemId))}
            >
              <p>
                {PURCHASE_COST_WORDS.lockedEnvelope(
                  heldCostName,
                  nameOf(heldRef.itemId),
                )}
              </p>
            </LockedButton>
          )}
          {!isRefund && !isSplit && heldRef === null && (
            <div className='space-y-2'>
              <PillGroup
                label={SPEND_WORDS.envelope}
                options={envelopePills}
                value={envelopeId}
                onChange={(id) => {
                  setEnvelopeId(id);
                  if (amount !== null) moveOn();
                }}
              />
              {(hasMore || (amount !== null && options.length >= 2)) && (
                <div className='flex flex-wrap gap-2'>
                  {hasMore && (
                    <RevealChip
                      icon={<Search className='h-4 w-4' />}
                      onClick={() => {
                        setEnvelopeSearch('');
                        openView('envelopes');
                      }}
                    >
                      {FORM_FLOW_WORDS.more}
                    </RevealChip>
                  )}
                  {amount !== null && options.length >= 2 && (
                    <RevealChip onClick={startSplit}>
                      {SPEND_WORDS.split}
                    </RevealChip>
                  )}
                </div>
              )}
            </div>
          )}
          {!isRefund && isSplit && (
            <div className='space-y-2'>
              <SummaryRow
                label={SPEND_WORDS.splitLabel}
                onClick={() => openView('split')}
              >
                {splitIds.length === 0 ? (
                  'Pick the envelopes'
                ) : (
                  <MaskedText>
                    {splitIds
                      .map(
                        (id) =>
                          `${nameOf(id)} ${formatCents(parseMoneyToCents(shares[id] ?? '') ?? 0)}`,
                      )
                      .join(', ')}
                  </MaskedText>
                )}
              </SummaryRow>
              <div>
                <RevealChip onClick={stopSplit}>
                  {SPEND_WORDS.unsplit}
                </RevealChip>
              </div>
            </div>
          )}
          {effectNote}
        </div>
      ),
    },
    ...(heldRef !== null
      ? [
          {
            id: 'cost',
            title: PURCHASE_COST_WORDS.whichTitle,
            summaryLabel: PURCHASE_COST_WORDS.whichLabel,
            summaryValue: PURCHASE_COST_WORDS.paysRow(
              heldCostName,
              nameOf(heldRef.itemId),
            ),
            isAnswered: true,
            render: () => (
              <p className='text-muted-foreground text-sm'>
                {PURCHASE_COST_WORDS.lockedEnvelope(
                  heldCostName,
                  nameOf(heldRef.itemId),
                )}
              </p>
            ),
          },
        ]
      : []),
    ...(!editing && payChoices.length > 0 && !isPresetPay
      ? [
          {
            id: 'cost',
            title: PURCHASE_COST_WORDS.whichTitle,
            summaryLabel: PURCHASE_COST_WORDS.whichLabel,
            summaryValue:
              payKey === undefined
                ? ''
                : (chosenPay?.name ?? PURCHASE_COST_WORDS.none),
            summaryDetail:
              payKey === undefined || envelopeId === null
                ? undefined
                : chosenPay === null
                  ? PURCHASE_COST_WORDS.noneHint(nameOf(envelopeId))
                  : isPart
                    ? PURCHASE_COST_WORDS.partHint(chosenPay.name)
                    : PURCHASE_COST_WORDS.pickHint(chosenPay.name),
            isAnswered: payKey !== undefined,
            render: ({ moveOn }: QuestionControls) => (
              <PillGroup
                label={PURCHASE_COST_WORDS.whichLabel}
                options={[
                  ...payChoices.map((choice) => ({
                    value: choice.key,
                    label: choice.isSettled
                      ? PURCHASE_COST_WORDS.addToItPick(choice.name)
                      : PURCHASE_COST_WORDS.pick(
                          choice.name,
                          formatDateOrdinalUTC(choice.dueOn),
                        ),
                  })),
                  { value: NO_COST_VALUE, label: PURCHASE_COST_WORDS.none },
                ]}
                value={payKey ?? null}
                onChange={(value) => {
                  if (envelopeId !== null) {
                    setPayPick({ itemId: envelopeId, key: value });
                  }
                  moveOn();
                }}
              />
            ),
          },
        ]
      : []),
    ...(asksPart && chosenPay !== null && amount !== null
      ? [
          {
            id: 'part',
            title: PURCHASE_COST_WORDS.partTitle,
            summaryLabel: PURCHASE_COST_WORDS.partLabel,
            summaryValue:
              partChoice === null
                ? ''
                : partChoice
                  ? PURCHASE_COST_WORDS.partSummaryMore
                  : PURCHASE_COST_WORDS.partSummaryAll,
            isAnswered: partChoice !== null,
            render: ({ moveOn }: QuestionControls) => (
              <div className='space-y-2'>
                <p className='text-muted-foreground text-sm'>
                  {mask(
                    PURCHASE_COST_WORDS.partText(
                      formatCents(amount),
                      chosenPay.name,
                      formatCents(chosenPay.leftCents),
                      chosenPay.isUpTo,
                    ),
                  )}
                </p>
                <PillGroup
                  label={PURCHASE_COST_WORDS.partLabel}
                  options={[
                    { value: 'all', label: PURCHASE_COST_WORDS.partAll },
                    { value: 'more', label: PURCHASE_COST_WORDS.partMore },
                  ]}
                  value={
                    partChoice === null ? null : partChoice ? 'more' : 'all'
                  }
                  onChange={(value) => {
                    setPartPick({
                      key: chosenPay.key,
                      isPart: value === 'more',
                    });
                    moveOn();
                  }}
                />
              </div>
            ),
          },
        ]
      : []),
    ...(cardOptions.length > 0 && !(isRefund && original !== null)
      ? [
          {
            id: 'paidBy',
            title: CARD_WORDS.paidByTitle,
            summaryLabel: CARD_WORDS.paidBy,
            summaryValue:
              paidByChoice === undefined && !isUsualCard
                ? ''
                : nameOfCard(cardId),
            summaryDetail:
              isUsualCard &&
              envelopeId !== null &&
              usualNotesSeen < USUAL_NOTE_TIMES
                ? CARD_WORDS.usualCard(nameOf(envelopeId))
                : undefined,
            isAnswered: paidByChoice !== undefined || isUsualCard,
            blocker: PURCHASE_COST_WORDS.needsPaidBy,
            isPreAnswered: isUsualCard,
            render: ({ moveOn }: QuestionControls) => (
              <div className='space-y-3'>
                <BankChoiceList
                  label={CARD_WORDS.paidBy}
                  choices={[
                    {
                      id: CASH_VALUE,
                      name: CARD_WORDS.cashOrDebit,
                      line: null,
                      bank: null,
                      icon: <Banknote />,
                    },
                    ...cardOptions.map((card) =>
                      toCardChoice(
                        card,
                        getCardName(card, allCards),
                        card.lastFour
                          ? ACCOUNT_WORDS.withLastFour(
                              BILL_PAY_WORDS.cardDetail,
                              card.lastFour,
                            )
                          : BILL_PAY_WORDS.cardDetail,
                      ),
                    ),
                  ]}
                  value={
                    paidByChoice === undefined && !isUsualCard
                      ? ''
                      : (paidByCardId ?? CASH_VALUE)
                  }
                  onChange={(value) => {
                    setPaidByChoice(value === CASH_VALUE ? null : value);
                    moveOn();
                  }}
                />
                <AddHereDoor
                  kinds={['card']}
                  onAdded={({ id }) => {
                    setPaidByChoice(id);
                    moveOn();
                  }}
                />
              </div>
            ),
          },
        ]
      : []),
    {
      id: 'day',
      title: FORM_FLOW_WORDS.dayTitle,
      summaryLabel: SPEND_WORDS.day,
      summaryValue:
        formData.date === todayValue
          ? 'Today'
          : date === null
            ? ''
            : formatDateOrdinalUTC(date),
      isAnswered: date !== null && date <= today,
      isPreAnswered: true,
      render: () => (
        <DateInput
          variant='outline'
          aria-label={SPEND_WORDS.day}
          max={todayValue}
          value={formData.date}
          disabled={isSaving}
          onChange={(event) =>
            setFormData((current) => ({
              ...current,
              date: event.target.value,
            }))
          }
        />
      ),
    },
  ];
  const mask = useMaskedText();
  const maskNote = (note: string | null | undefined) =>
    note ? mask(note) : null;
  const questions = useQuestionFlow({
    steps: maskSummaries(steps, isHidden),
    startFolded: editing !== undefined,
    foldAnswered: restored !== null,
  });
  const isAsking = !questions.hasReviewed;
  // A view opened from a reopened question's sheet would sit under that sheet, so the sheet closes and comes back on return.
  const openView = (next: Exclude<typeof view, 'form'>) => {
    const sheetId = questions.hasReviewed ? questions.reopenedId : null;
    setReopenAfter(sheetId);
    if (sheetId !== null) questions.close();
    setView(next);
  };
  const backToForm = () => {
    setView('form');
    if (reopenAfter !== null) questions.reopen(reopenAfter);
    setReopenAfter(null);
  };

  const readReceiptFiles = async (
    files: File[],
    known: ReceiptReading | null = null,
    isBusyAlready = false,
  ): Promise<boolean> => {
    const file = files.find((chosen) => chosen.type.startsWith('image/'));
    if (file === undefined) {
      setReading({ isBusy: false, message: SPEND_WORDS.receiptNotImage });
      return false;
    }
    if (!isBusyAlready) setReading({ isBusy: true, message: null });
    try {
      const result = await (known ?? extractReceiptFromFile(file));
      const receiptText = formatReceiptItems(result);
      if (result.totalCents === null && receiptText === null) {
        if (isMounted.current) {
          setReading({ isBusy: false, message: SPEND_WORDS.readReceiptEmpty });
        }
        return false;
      }
      if (!isMounted.current) return false;
      const total = result.totalCents;
      const foreignCurrency = getForeignCurrency(result);
      const hasTotal =
        foreignCurrency === null &&
        total !== null &&
        total > 0 &&
        total <= MAX_PURCHASE_CENTS;
      const readDay =
        result.date === null ? null : (fromDateInputValue(result.date) ?? null);
      const usableDay =
        readDay !== null &&
        readDay <= today &&
        countedFrom !== null &&
        readDay >= countedFrom &&
        isInTrackingPeriods(periods, readDay)
          ? readDay
          : null;
      const merchant =
        result.merchant?.trim().slice(0, MAX_NAME_LENGTH) || null;
      const typedAmount =
        formData.amount !== '' &&
        formData.amount !== readApplied.current.amount;
      const typedStore =
        (formData.extras.merchant ?? '') !== '' &&
        formData.extras.merchant !== readApplied.current.merchant;
      const fillsAmount = hasTotal && !typedAmount;
      const fillsStore = merchant !== null && !typedStore;
      const nextAmount = fillsAmount
        ? (total / 100).toFixed(2)
        : formData.amount;
      readApplied.current = {
        amount: fillsAmount ? nextAmount : readApplied.current.amount,
        merchant: fillsStore ? merchant : readApplied.current.merchant,
      };
      setFormData((current) => ({
        ...current,
        amount: fillsAmount ? nextAmount : current.amount,
        date: usableDay === null ? current.date : toDateInputValue(usableDay),
        receiptText,
        extras: {
          ...current.extras,
          merchant: fillsStore ? merchant : current.extras.merchant,
        },
      }));
      replaceReadPhoto(file);
      setReadNotice(
        describeReceiptRead({
          hasTotal: fillsAmount,
          hasStore: fillsStore,
          hasDay: usableDay !== null,
          itemCount: receiptText === null ? 0 : countReceiptItems(receiptText),
          foreignCurrency,
          isTotalMissing:
            foreignCurrency === null && !hasTotal && formData.amount === '',
          isDayRefused: result.date !== null && usableDay === null,
          keptAmount: hasTotal && typedAmount,
          keptStore: merchant !== null && typedStore,
        }),
      );
      setReading({ isBusy: false, message: null });
      backToForm();
      if (fillsAmount && questions.open?.id === 'amount') {
        questions.moveOnFrom('amount');
      }
      return true;
    } catch (readError) {
      console.error('Reading the receipt failed', readError);
      if (isMounted.current) {
        setReading({
          isBusy: false,
          message: getAiReadFailureMessage(readError, {
            subject: 'receipt',
            fallback: 'type it in',
          }),
        });
      }
      return false;
    }
  };
  useEffect(() => {
    if (presetReceipt === null || presetReadStarted.current) return;
    presetReadStarted.current = true;
    const moreFiles = presetReceipt.moreFiles ?? [];
    void readReceiptFiles(
      [presetReceipt.file],
      presetReceipt.reading,
      true,
    ).then((isPhotoAdded) => {
      const rest = isPhotoAdded
        ? moreFiles
        : [presetReceipt.file, ...moreFiles];
      if (rest.length > 0 && isMounted.current) addReceiptFiles(rest);
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const keptValue = useMemo(
    () => ({
      formData,
      isRefund,
      isSplit,
      envelopeId,
      splitIds,
      shares,
      originalId,
      returnTo,
      paidBy: {
        isPicked: paidByChoice !== undefined,
        cardId: paidByChoice ?? null,
      },
    }),
    [
      formData,
      isRefund,
      isSplit,
      envelopeId,
      splitIds,
      shares,
      originalId,
      returnTo,
      paidByChoice,
    ],
  );
  useKeepFormDraft({
    isRestored: restored !== null,
    key: draftKey,
    base: draftBase,
    value: keptValue,
    isDirty: (saved === null || saved.isPending) && snapshot !== startSnapshot,
  });
  const startOver = () => {
    if (user) clearFormDraft(user.uid, draftKey);
    onStartOver();
  };
  const requestClose = useDiscardGuard({
    isDirty:
      (saved === null || saved.isPending) &&
      (snapshot !== startSnapshot || (pickedReceipts?.length ?? 0) > 0),
    onClose: onCancel ?? onClose,
    isBusy: isSaving,
    title: editing
      ? FORM_FLOW_WORDS.discardChange
      : FORM_FLOW_WORDS.discardNew('purchase'),
  });

  const formBody = (
    <div className='space-y-5'>
      {kept.isNoticeShown && (
        <DraftRestoredNotice
          onStartOver={startOver}
          onDismiss={kept.hideNotice}
        />
      )}
      {readNotice !== null && !isRefund && (
        <InlineNotice tone='info'>{readNotice}</InlineNotice>
      )}
      <QuestionFlow flow={questions} />
      {questions.hasReviewed && (
        <div className='space-y-3'>
          <OptionalDetailRows
            heading={SPEND_WORDS.moreDetails}
            removeLabel={
              openExtra === 'receipt'
                ? SPEND_WORDS.removeAllReceiptFiles
                : SPEND_WORDS.removeDetail
            }
            openKey={openExtra === 'group' ? null : openExtra}
            onOpen={(key) => setOpenExtra(key as ExtraKey)}
            onClose={() => setOpenExtra(null)}
            onRemove={(key) => {
              if (key === 'items') {
                setFormData((current) => ({ ...current, receiptText: null }));
                return;
              }
              if (key === 'receipt') {
                dropReceipts(pickedReceipts ?? []);
                setPickedReceipts(null);
                setReceiptNote(null);
                return;
              }
              setExtras(
                key === 'group'
                  ? { group: null, groupName: '' }
                  : { [key]: null },
              );
            }}
            details={[
              ...EXTRAS.flatMap<OptionalDetail>(({ key, words, maxLength }) => {
                // A door can open a detail the purchase doesn't have yet; it is only written once one is picked.
                const text = extras[key] ?? (key === openExtra ? '' : null);
                if (text === null) return [];
                if (key === 'group') {
                  const name =
                    text === NEW_CHOICE
                      ? extras.groupName.trim()
                      : (expenses.find((expense) => expense.id === text)
                          ?.name ?? '');
                  return [
                    {
                      key,
                      label: words.name,
                      value: mask(name),
                      isEmpty: name === '',
                      render: () => null,
                    },
                  ];
                }
                return [
                  {
                    key,
                    label: words.name,
                    value: mask(
                      key === 'link'
                        ? (getWebLinkHost(text) ?? text.trim())
                        : text.trim(),
                    ),
                    isEmpty: text.trim() === '',
                    render: () => (
                      <div className='space-y-3'>
                        <Input
                          variant='outline'
                          aria-label={words.name}
                          maxLength={maxLength}
                          placeholder={words.placeholder}
                          value={text}
                          {...(key === 'link'
                            ? { type: 'url', inputMode: 'url' as const }
                            : {})}
                          onChange={(event) =>
                            setExtras({ [key]: event.target.value })
                          }
                        />
                        {key === 'link' && linkPreview && (
                          <LinkPreviewCard preview={linkPreview} />
                        )}
                      </div>
                    ),
                  },
                ];
              }),
              ...(formData.receiptText === null
                ? []
                : [
                    {
                      key: 'items',
                      label: SPEND_WORDS.items,
                      value: SPEND_WORDS.itemCount(
                        countReceiptItems(formData.receiptText),
                      ),
                      isEmpty: formData.receiptText.trim() === '',
                      render: () => (
                        <div className='space-y-3'>
                          <p className='text-muted-foreground text-xs'>
                            {SPEND_WORDS.itemsHint}
                          </p>
                          <Textarea
                            variant='outline'
                            rows={8}
                            aria-label={SPEND_WORDS.items}
                            maxLength={MAX_RECEIPT_TEXT_LENGTH}
                            value={formData.receiptText ?? ''}
                            onChange={(event) =>
                              setFormData((current) => ({
                                ...current,
                                receiptText: event.target.value,
                              }))
                            }
                          />
                        </div>
                      ),
                    },
                  ]),
              ...(pickedReceipts === null
                ? []
                : [
                    {
                      key: 'receipt',
                      label: SPEND_WORDS.receipt,
                      value: SPEND_WORDS.receiptPhotos(pickedReceipts.length),
                      isEmpty: pickedReceipts.length === 0,
                      render: () => (
                        <div className='space-y-3'>
                          {canTakePhoto && pickedReceipts.length === 0 && (
                            <CameraTile
                              title={SPEND_WORDS.takeReceiptPhoto}
                              isDisabled={isReceiptsFull}
                              onClick={() =>
                                receiptChooser.current?.open({
                                  isCamera: true,
                                })
                              }
                            />
                          )}
                          {pickedReceipts.length === 0 && chooseReceiptsButton}
                          <ReceiptFileInput
                            chooser={receiptChooser}
                            onFiles={addReceiptFiles}
                          />
                          {heldReceiptCount > 0 && (
                            <p className='text-muted-foreground text-xs'>
                              {SPEND_WORDS.receiptsHeld(heldReceiptCount)}
                            </p>
                          )}
                          {receiptNote && (
                            <p
                              className='text-muted-foreground text-xs'
                              role='status'
                            >
                              {receiptNote}
                            </p>
                          )}
                          {isHidden && pickedReceipts.length > 0 && (
                            <p className='text-muted-foreground text-xs'>
                              {SPEND_WORDS.receiptPhotos(pickedReceipts.length)}
                            </p>
                          )}
                          {pickedReceipts.length > 0 && (
                            <ul className='grid grid-cols-3 gap-3'>
                              {pickedReceipts.map((picked) => (
                                <li key={picked.url} className='space-y-1.5'>
                                  <div className='border-border aspect-square w-full overflow-hidden rounded-xl border'>
                                    {isHidden ? (
                                      <ReceiptTile />
                                    ) : (
                                      <FallbackImage
                                        src={picked.url}
                                        alt=''
                                        className='size-full object-cover'
                                      />
                                    )}
                                  </div>
                                  <Button
                                    type='button'
                                    variant='tertiary'
                                    size='sm'
                                    className="text-muted-foreground relative w-full before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-['']"
                                    onClick={() => {
                                      dropReceipts([picked]);
                                      setPickedReceipts(
                                        pickedReceipts.filter(
                                          (entry) => entry !== picked,
                                        ),
                                      );
                                    }}
                                  >
                                    {SPEND_WORDS.removeReceiptFile}
                                  </Button>
                                </li>
                              ))}
                            </ul>
                          )}
                          {pickedReceipts.length > 0 && addAnotherReceiptButton}
                          {receiptSourceSheet}
                        </div>
                      ),
                    },
                  ]),
            ]}
          />
          {openExtra === 'group' && (
            <PurchaseGroupSheet
              expenses={expenses}
              choice={extras.group ?? ''}
              newText={extras.groupName}
              onDone={(group, groupName) => {
                const isEmpty =
                  group === '' ||
                  (group === NEW_CHOICE && groupName.trim() === '');
                setExtras(
                  isEmpty
                    ? { group: null, groupName: '' }
                    : { group, groupName },
                );
                setOpenExtra(null);
              }}
              onRemove={
                extras.group
                  ? () => {
                      setExtras({ group: null, groupName: '' });
                      setOpenExtra(null);
                    }
                  : undefined
              }
            />
          )}
          {effectNote}
          {(EXTRAS.some(({ key }) => extras[key] === null) ||
            pickedReceipts === null) && (
            <div className='flex flex-wrap gap-2'>
              {EXTRAS.filter(({ key }) => extras[key] === null).map(
                ({ key, words }) => (
                  <RevealChip
                    key={key}
                    onClick={() => {
                      setExtras({ [key]: '' });
                      setOpenExtra(key);
                    }}
                  >
                    {words.add}
                  </RevealChip>
                ),
              )}
              {pickedReceipts === null && (
                <RevealChip
                  onClick={() => {
                    setPickedReceipts([]);
                    setOpenExtra('receipt');
                  }}
                >
                  {SPEND_WORDS.addReceipt}
                </RevealChip>
              )}
            </div>
          )}
        </div>
      )}
      <ModalFooterActions
        note={error ?? maskNote(isAsking ? questions.blocker : blocker)}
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
              disabled={isSaving || blocker !== null}
              onClick={() => void handleSave()}
            >
              {editing ? SPEND_WORDS.save : SPEND_WORDS.add}
            </Button>
          )
        }
      />
    </div>
  );

  const getSplitBlocker = () => {
    if (splitIds.length < 2) return SPEND_WORDS.needsTwo;
    const placed = splitIds.reduce(
      (sum, id) => sum + (parseMoneyToCents(shares[id] ?? '') ?? 0),
      0,
    );
    return amount !== null && placed !== amount
      ? SPEND_WORDS.needsShares
      : null;
  };
  const splitBlocker = getSplitBlocker();

  if (saved !== null) {
    const leave = () => {
      if (!saved.isPending) return onClose(saved.id);
      isLeavingRef.current = true;
      setIsLeaving(true);
    };
    return (
      <FormSheet
        isOpen={isOpen}
        onClose={leave}
        title={saved.isPending ? SPEND_WORDS.saving : SPEND_WORDS.savedTitle}
        actions={<ValuesEyeButton />}
      >
        <PurchaseSavedView
          purchaseId={saved.id}
          date={saved.date}
          lines={saved.isCounted ? saved.lines : []}
          isPending={saved.isPending}
          isLeaving={isLeaving}
          onAnother={onStartOver}
          onDone={leave}
        />
      </FormSheet>
    );
  }

  return (
    <FormSheet
      isOpen={isOpen}
      onClose={requestClose}
      title={
        startAt !== undefined && editing
          ? getPurchaseTitle(editing, nameOf, isHidden)
          : preset !== null
            ? PURCHASE_COST_WORDS.addRow
            : isRefund
              ? SPEND_WORDS.refundSheetTitle
              : SPEND_WORDS.sheetTitle
      }
      actions={<ValuesEyeButton />}
    >
      {isCoverAsked && shortfall !== null && (
        <CoverShortfallSheet
          name={nameOf(shortfall.envelopeId)}
          leftCents={shortfall.leftCents}
          shortCents={shortfall.shortCents}
          isBusy={isSaving}
          error={error}
          onChoose={(choice) => void cover(choice)}
          onClose={() => setIsCoverAsked(false)}
        />
      )}
      {view === 'split' && amount !== null && (
        <div className='space-y-3'>
          <SplitEditor
            totalCents={amount}
            envelopes={options}
            ids={splitIds}
            shares={shares}
            onIdsChange={(ids) => {
              setSplitIds(ids);
              setShares((current) =>
                Object.fromEntries(ids.map((id) => [id, current[id] ?? ''])),
              );
            }}
            onShareChange={(id, text) =>
              setShares((current) => ({ ...current, [id]: text }))
            }
            onEvenly={evenShares}
            onBack={leaveSplit}
            isSaving={isSaving}
          />
          <ModalFooterActions
            note={splitBlocker}
            rightActions={
              <Button
                type='button'
                disabled={splitBlocker !== null}
                onClick={() => backToForm()}
              >
                {SPEND_WORDS.splitDone}
              </Button>
            }
          />
        </div>
      )}
      {view === 'original' && (
        <div className='space-y-3'>
          <BackLink onBack={() => backToForm()} />
          <ActionTitle>{SPEND_WORDS.pickOriginal}</ActionTitle>
          <Button
            type='button'
            variant='secondary'
            className='h-10 w-full justify-start'
            onClick={() => {
              setOriginalId(null);
              backToForm();
            }}
          >
            {SPEND_WORDS.noOriginal}
          </Button>
          {others.length >= RUNWAY_SEARCH_THRESHOLD && (
            <SearchInput
              value={originQuery}
              onChange={setOriginQuery}
              placeholder={SPEND_WORDS.search}
            />
          )}
          {candidates.length === 0 && (
            <p className='text-muted-foreground text-sm'>
              {SPEND_WORDS.noMatch}
            </p>
          )}
          <ul className='border-border divide-border divide-y rounded-2xl border'>
            {candidates.slice(0, ORIGIN_PAGE).map((purchase) => (
              <li key={purchase.id}>
                <Button
                  type='button'
                  variant='tertiary'
                  className='text-foreground! h-auto w-full px-3! py-3 text-left font-normal whitespace-normal'
                  onClick={() => {
                    setOriginalId(purchase.id);
                    backToForm();
                  }}
                >
                  <span className='flex w-full min-w-0 items-start gap-3'>
                    <span className='min-w-0 flex-1 text-left'>
                      <span className='line-clamp-2 font-medium break-words'>
                        {getPurchaseTitle(purchase, nameOf)}
                      </span>
                      <span className='text-muted-foreground mt-0.5 block text-sm'>
                        {formatDateOrdinalUTC(purchase.date)}
                      </span>
                    </span>
                    <span className='shrink-0 font-semibold whitespace-nowrap tabular-nums'>
                      <SensitiveValue>
                        {formatCents(purchase.amountCents)}
                      </SensitiveValue>
                    </span>
                  </span>
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {view === 'read' && (
        <div className='space-y-3'>
          <BackLink onBack={() => backToForm()} />
          <p className='text-lg font-semibold'>{SPEND_WORDS.readReceipt}</p>
          <p className='text-muted-foreground text-sm'>
            {SPEND_WORDS.readReceiptSends}
          </p>
          {canTakePhoto && (
            <div className='space-y-2'>
              <CameraTile
                title={SPEND_WORDS.takeReceiptPhoto}
                isDisabled={reading.isBusy}
                onClick={() => readChooser.current?.open({ isCamera: true })}
              />
              <Button
                type='button'
                variant='tertiary'
                className='border-border h-11 w-full gap-2 border whitespace-nowrap'
                disabled={reading.isBusy}
                onClick={() => readChooser.current?.open()}
              >
                <ImagePlus className='h-4 w-4 shrink-0' aria-hidden='true' />
                {reading.message === null
                  ? SPEND_WORDS.readReceiptChoose
                  : SPEND_WORDS.readReceiptChooseAnother}
              </Button>
            </div>
          )}
          <ReceiptFileInput
            chooser={readChooser}
            isMultiple={false}
            onFiles={(files) => void readReceiptFiles(files)}
          />
          {reading.isBusy && (
            <p className='text-muted-foreground text-sm' role='status'>
              {SPEND_WORDS.readReceiptReading}
            </p>
          )}
          {reading.message !== null && (
            <InlineNotice tone='warning'>{reading.message}</InlineNotice>
          )}
          <ModalFooterActions
            cancelAction={
              <Button
                type='button'
                variant='secondary'
                onClick={() => backToForm()}
                disabled={reading.isBusy}
              >
                Cancel
              </Button>
            }
            rightActions={
              canTakePhoto ? null : (
                <Button
                  type='button'
                  loading={reading.isBusy}
                  disabled={reading.isBusy}
                  onClick={() => readChooser.current?.open()}
                >
                  {reading.message === null
                    ? SPEND_WORDS.readReceiptChoose
                    : SPEND_WORDS.readReceiptChooseAnother}
                </Button>
              )
            }
          />
        </div>
      )}
      {view === 'envelopes' && (
        <div className='space-y-3'>
          <BackLink onBack={() => backToForm()} />
          <p className='text-lg font-semibold'>{FORM_FLOW_WORDS.moreTitle}</p>
          {options.length >= RUNWAY_SEARCH_THRESHOLD && (
            <SearchInput
              value={envelopeSearch}
              onChange={setEnvelopeSearch}
              placeholder={FORM_FLOW_WORDS.findEnvelope}
            />
          )}
          {foundOptions.length === 0 && (
            <p className='text-muted-foreground text-sm'>
              {FORM_FLOW_WORDS.noEnvelopeMatch}
            </p>
          )}
          <ul className='border-border divide-border max-h-[max(14rem,calc(92dvh-19rem))] divide-y overflow-y-auto rounded-2xl border [@media(max-height:499px)]:max-h-none'>
            {foundOptions.map((option) => (
              <li key={option.id}>
                <Button
                  type='button'
                  variant='tertiary'
                  aria-pressed={option.id === envelopeId}
                  className='text-foreground! h-auto min-h-12 w-full items-center justify-between gap-3 px-3! py-2 text-left font-normal whitespace-normal'
                  onClick={() => {
                    setEnvelopeId(option.id);
                    setView('form');
                    setReopenAfter(null);
                    if (amount !== null && questions.open?.id === 'envelope')
                      questions.moveOnFrom('envelope');
                  }}
                >
                  <span className='flex w-full min-w-0 items-center gap-3'>
                    <ItemBadge name={option.name} emoji={option.emoji} />
                    <span className='line-clamp-2 min-w-0 flex-1 text-left font-medium break-words'>
                      {option.name}
                    </span>
                    <span className='text-muted-foreground shrink-0 text-sm whitespace-nowrap tabular-nums'>
                      <SensitiveValue>
                        {formatCents(option.leftCents)}
                      </SensitiveValue>
                    </span>
                  </span>
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className={join(view !== 'form' && 'hidden')}>{formBody}</div>
    </FormSheet>
  );
}

const PurchaseForm = withStartOver(PurchaseFormBody);

export default PurchaseForm;
