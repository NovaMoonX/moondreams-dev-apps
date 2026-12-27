import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  ImageOff,
  Loader,
  ReceiptText,
  SkipForward,
} from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import BackHeading from '@/components/BackHeading';
import CantFindItButton from '@/components/CantFindItButton';
import DebugDetails from '@/components/DebugDetails';
import EmptyCard from '@/components/EmptyCard';
import SearchInput from '@/components/SearchInput';
import SectionDivider from '@/components/SectionDivider';
import Subview from '@/components/Subview';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { useAuth } from '@/hooks/useAuth';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { getAiReadFailureMessage } from '@/lib/firebase/aiFailure';
import { extractReceiptFromFile } from '@/lib/receipts/extractReceiptFromFile';
import type { ReceiptReading } from '@/lib/receipts/receiptTypes';
import { readSharedFiles, removeSharedFiles } from '@/lib/sharedFiles';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { store, useAppSelector } from '@/store';
import { fromDateInputValue } from '@/utils/dateInputUtils';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import { MaskedText } from '@apps/runway/components/MaskedText';
import PurchaseRow from '@apps/runway/components/PurchaseRow';
import {
  MADE_UP_WORDS,
  MAX_RECEIPT_TEXT_LENGTH,
  MAX_RECEIPTS_PER_PURCHASE,
  RUNWAY_SEARCH_THRESHOLD,
  SHARED_RECEIPT_WORDS,
  SPEND_WORDS,
} from '@apps/runway/constants';
import { DAY_MS, todayAsUtcDate } from '@apps/runway/engine/dates';
import { isTrackingLevel } from '@apps/runway/engine/level';
import {
  canTakeReceipt,
  findReceiptMatches,
  isClearMatch,
  type ReceiptFacts,
} from '@apps/runway/engine/receiptMatch';
import PurchaseForm from '@apps/runway/forms/PurchaseForm';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import ChoiceCards from '@apps/runway/components/ChoiceCards';
import { setPurchaseReceiptText } from '@apps/runway/store/actions/purchaseActions';
import { forgetReceiptImage } from '@apps/runway/hooks/useReceiptImageUrl';
import {
  addReceiptImage,
  countReceiptImages,
  removeReceiptImage,
} from '@apps/runway/store/actions/receiptActions';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import { selectItemLooks } from '@apps/runway/store/selectors/runwaySelectors';
import type { OpenPurchase } from '@apps/runway/types';
import { getPurchaseTitle } from '@apps/runway/utils/purchaseText';
import { pickReceiptFiles } from '@apps/runway/utils/receiptFiles';
import {
  formatReceiptItems,
  getForeignCurrency,
} from '@apps/runway/utils/receiptText';

const RECENT_DAYS = 60;
const RECENT_SHOWN = 10;

type Loaded =
  | { kind: 'loading' }
  | { kind: 'gone' }
  | { kind: 'notPicture' }
  | {
      kind: 'ready';
      pictures: { file: File; preview: string }[];
      leftOut: number;
    };

type Choice = 'one' | 'each';

type Read =
  | { kind: 'reading' }
  | { kind: 'read'; reading: ReceiptReading }
  | { kind: 'failed'; message: string; detail: string };

const readPreview = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

const readFile = async (file: File): Promise<Read> => {
  try {
    return { kind: 'read', reading: await extractReceiptFromFile(file) };
  } catch (error) {
    console.error('Reading a shared receipt failed', error);
    return {
      kind: 'failed',
      message: getAiReadFailureMessage(error, {
        subject: 'receipt',
        fallback: SHARED_RECEIPT_WORDS.readFallback,
      }),
      detail: getErrorMessage(error, String(error)),
    };
  }
};

const hasTotal = (each: Read) =>
  each.kind === 'read' && toFacts(each.reading).totalCents !== null;

const getMainAt = (reads: Read[]) => {
  const withTotal = reads.findIndex(hasTotal);
  if (withTotal >= 0) return withTotal;
  return Math.max(
    0,
    reads.findIndex(({ kind }) => kind === 'read'),
  );
};

const combineReads = (reads: Read[]): Read => {
  if (reads.length === 0 || reads.some(({ kind }) => kind === 'reading')) {
    return { kind: 'reading' };
  }
  return reads[getMainAt(reads)];
};

// Screenshots of one order overlap at their edges, so a line is dropped only
// when an earlier picture already had it; repeats inside one picture stay.
const combineItems = (reads: Read[], main: Read) => {
  const texts = reads
    .map((each) =>
      each.kind === 'read' ? formatReceiptItems(each.reading) : null,
    )
    .filter((text): text is string => text !== null);
  const mainItems =
    main.kind === 'read' ? formatReceiptItems(main.reading) : null;
  if (texts.length < 2) return mainItems;
  const joined = texts
    .reduce<{ lines: string[]; seen: Set<string> }>(
      ({ lines, seen }, text) => {
        const own = text.split('\n');
        return {
          lines: [...lines, ...own.filter((line) => !seen.has(line))],
          seen: new Set([...seen, ...own]),
        };
      },
      { lines: [], seen: new Set() },
    )
    .lines.join('\n');
  return joined.length <= MAX_RECEIPT_TEXT_LENGTH ? joined : mainItems;
};

const describeRead = (reading: ReceiptReading) => {
  const facts = toFacts(reading);
  const parts = [
    reading.merchant?.trim() || null,
    facts.totalCents === null ? null : formatCents(facts.totalCents),
    facts.day === null ? null : formatDateOrdinalUTC(facts.day),
  ].filter((part): part is string => part !== null);
  const foreign = getForeignCurrency(reading);
  if (foreign !== null) return SHARED_RECEIPT_WORDS.readForeign(foreign);
  return facts.totalCents === null
    ? SHARED_RECEIPT_WORDS.readNothing
    : SHARED_RECEIPT_WORDS.readAs(parts.join(' · '));
};

const toFacts = (reading: ReceiptReading): ReceiptFacts => ({
  totalCents: getForeignCurrency(reading) === null ? reading.totalCents : null,
  merchant: reading.merchant,
  day:
    reading.date === null ? null : (fromDateInputValue(reading.date) ?? null),
});

interface SharedReceiptScreenProps {
  sharedId: string;
  onClose: () => void;
  onAttached: (purchaseId: string) => void;
}

/** A picture shared to Runway from another app: it is read, the purchase it is for is found or picked, and it is added to that purchase as a receipt. */
function SharedReceiptScreen({
  sharedId,
  onClose,
  onAttached,
}: SharedReceiptScreenProps) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const { isHidden, isScrambled, toggle } = useValuesHidden();
  const level = useAppSelector(selectLevel);
  const purchases = useAppSelector((state) => state.runway.purchases);
  const looks = useAppSelector(selectItemLooks);
  const [loaded, setLoaded] = useState<Loaded>({ kind: 'loading' });
  const [reads, setReads] = useState<Read[]>([]);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [index, setIndex] = useState(0);
  const [lastAttachedId, setLastAttachedId] = useState<string | null>(null);
  const [picked, setPicked] = useState<OpenPurchase | null>(null);
  const [isPicking, setIsPicking] = useState(false);
  const [query, setQuery] = useState('');
  const [isAttaching, setIsAttaching] = useState(false);
  const [attachProblem, setAttachProblem] = useState<{
    message: string;
    detail: string | null;
  } | null>(null);
  const [isAddingNew, setIsAddingNew] = useState(false);
  const [isAllRecent, setIsAllRecent] = useState(false);
  const readToken = useRef(0);
  const today = todayAsUtcDate();
  const nameOf = (id: string) => looks.get(id)?.name ?? '';

  useEffect(() => {
    let isCurrent = true;
    const load = async () => {
      const shared = await readSharedFiles(sharedId);
      if (!isCurrent) return;
      if (!shared) {
        setLoaded({ kind: 'gone' });
        return;
      }
      const files = shared.files.filter((each) =>
        each.type.startsWith('image/'),
      );
      if (files.length === 0 || files.length < shared.files.length) {
        setLoaded({ kind: 'notPicture' });
        return;
      }
      const kept = files.slice(0, MAX_RECEIPTS_PER_PURCHASE);
      const previews = await Promise.all(kept.map(readPreview));
      if (!isCurrent) return;
      setLoaded({
        kind: 'ready',
        pictures: kept.map((file, at) => ({ file, preview: previews[at] })),
        leftOut: files.length - kept.length,
      });
      setReads(kept.map(() => ({ kind: 'reading' })));
      await Promise.all(
        kept.map(async (file, at) => {
          const result = await readFile(file);
          if (isCurrent) {
            setReads((current) =>
              current.map((each, place) => (place === at ? result : each)),
            );
          }
        }),
      );
    };
    load().catch((error: unknown) => {
      console.error('Opening a shared picture failed', error);
      if (isCurrent) setLoaded({ kind: 'gone' });
    });
    return () => {
      isCurrent = false;
    };
  }, [sharedId]);
  useEffect(() => {
    readToken.current += 1;
    return () => {
      readToken.current += 1;
    };
  }, [sharedId]);

  const pictures = loaded.kind === 'ready' ? loaded.pictures : [];
  const isMany = pictures.length > 1;
  const isEach = choice === 'each';
  const isLast = !isEach || index >= pictures.length - 1;
  const shown = isEach ? pictures.slice(index, index + 1) : pictures;
  const read = useMemo<Read>(
    () =>
      isEach ? (reads[index] ?? { kind: 'reading' }) : combineReads(reads),
    [isEach, reads, index],
  );

  const readAgain = async () => {
    const token = readToken.current;
    const places = isEach
      ? [index]
      : reads.flatMap((each, at) => (each.kind === 'failed' ? [at] : []));
    setReads((current) =>
      current.map((each, at) =>
        places.includes(at) ? { kind: 'reading' } : each,
      ),
    );
    await Promise.all(
      places.map(async (at) => {
        const result = await readFile(pictures[at].file);
        if (token === readToken.current) {
          setReads((current) =>
            current.map((each, place) => (place === at ? result : each)),
          );
        }
      }),
    );
  };

  const facts = read.kind === 'read' ? toFacts(read.reading) : null;
  const matches = useMemo(
    () =>
      read.kind === 'read'
        ? findReceiptMatches(purchases, toFacts(read.reading), today)
        : [],
    [purchases, read, today],
  );
  const matchIds = new Set(matches.map(({ id }) => id));
  const recent = purchases
    .filter(
      (purchase) =>
        canTakeReceipt(purchase) &&
        purchase.date >= today - RECENT_DAYS * DAY_MS &&
        !matchIds.has(purchase.id),
    )
    .sort((a, b) => b.date - a.date || b.createdAt - a.createdAt);
  const clear =
    facts !== null && isClearMatch(matches, facts) ? matches[0] : null;
  const chosen = picked ?? (isPicking ? null : clear);

  const leave = () => {
    void removeSharedFiles(sharedId);
    onClose();
  };

  const nextPicture = (attachedId: string | null) => {
    const finalId = attachedId ?? lastAttachedId;
    if (isLast) {
      if (finalId === null) {
        if (isMany) {
          addToast({ title: SHARED_RECEIPT_WORDS.noneAdded, type: 'info' });
        }
        leave();
        return;
      }
      void removeSharedFiles(sharedId);
      onAttached(finalId);
      return;
    }
    setLastAttachedId(finalId);
    setIndex(index + 1);
    setPicked(null);
    setIsPicking(false);
    setQuery('');
    setIsAllRecent(false);
    setAttachProblem(null);
    setIsAttaching(false);
    setIsAddingNew(false);
  };

  const attach = async (purchase: OpenPurchase) => {
    if (!user || shown.length === 0 || isAttaching) return;
    const uid = user.uid;
    setIsAttaching(true);
    setAttachProblem(null);
    const added = { ids: [] as string[] };
    try {
      const encryption = await getRunwayEncryption(uid);
      const held = await countReceiptImages(uid, purchase.id);
      const fitting = pickReceiptFiles(
        shown.map(({ file }) => file),
        held,
      );
      if (fitting.files.length === 0) {
        setAttachProblem({ message: SHARED_RECEIPT_WORDS.full, detail: null });
        setIsAttaching(false);
        return;
      }
      await fitting.files.reduce(async (before, file) => {
        await before;
        const imageId = await addReceiptImage(
          uid,
          encryption,
          purchase.id,
          file,
        );
        added.ids = [...added.ids, imageId];
      }, Promise.resolve());
      const imageIds = added.ids;
      const items = isEach
        ? read.kind === 'read'
          ? formatReceiptItems(read.reading)
          : null
        : combineItems(reads, read);
      const fresh =
        store
          .getState()
          .runway.purchases.find(({ id }) => id === purchase.id) ?? purchase;
      const fillItems = async () => {
        if (items === null) return { filled: null, note: undefined };
        if (fresh.receiptText !== null) {
          return { filled: null, note: SHARED_RECEIPT_WORDS.itemsKept };
        }
        try {
          await setPurchaseReceiptText(uid, encryption, fresh, items);
          return { filled: items, note: SHARED_RECEIPT_WORDS.itemsAdded };
        } catch (error) {
          console.error('Filling in the receipt items failed', error);
          return { filled: null, note: SHARED_RECEIPT_WORDS.itemsFailed };
        }
      };
      const { filled, note } = await fillItems();
      const undo = async () => {
        try {
          const results = await Promise.allSettled(
            imageIds.map((id) =>
              removeReceiptImage(uid, {
                id,
                purchaseId: purchase.id,
                ownerId: purchase.id,
              }),
            ),
          );
          imageIds
            .filter((_, at) => results[at].status === 'fulfilled')
            .forEach(forgetReceiptImage);
          const failed = results.filter(({ status }) => status === 'rejected');
          if (failed.length > 0) throw failed[0];
        } catch (error) {
          console.error('Taking a shared receipt off failed', error);
          addToast({ title: SHARED_RECEIPT_WORDS.undoFailed, type: 'error' });
          return;
        }
        const now = store
          .getState()
          .runway.purchases.find(({ id }) => id === purchase.id);
        const isOurs = filled !== null && now?.receiptText === filled;
        const emptied =
          isOurs && now
            ? await setPurchaseReceiptText(uid, encryption, now, null).then(
                () => true,
                (error: unknown) => {
                  console.error('Emptying the receipt items failed', error);
                  return false;
                },
              )
            : true;
        addToast({
          title:
            filled === null || (isOurs && emptied)
              ? SHARED_RECEIPT_WORDS.undone(imageIds.length)
              : SHARED_RECEIPT_WORDS.undoneItemsKept,
          type: 'success',
        });
      };
      addToast({
        title: SHARED_RECEIPT_WORDS.attached(
          getPurchaseTitle(purchase, nameOf),
          imageIds.length,
        ),
        description:
          [fitting.note, note].filter((part) => part).join(' ') || undefined,
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: { label: 'Undo', onClick: () => void undo() },
      });
      nextPicture(purchase.id);
    } catch (error) {
      console.error('Adding a shared receipt failed', error);
      await Promise.all(
        added.ids.map((id) =>
          removeReceiptImage(uid, {
            id,
            purchaseId: purchase.id,
            ownerId: purchase.id,
          }).catch((cleanupError: unknown) => {
            console.error(
              'Taking back a partly added receipt failed',
              cleanupError,
            );
          }),
        ),
      );
      setAttachProblem({
        message: SHARED_RECEIPT_WORDS.attachFailed,
        detail: getErrorMessage(error, String(error)),
      });
      setIsAttaching(false);
    }
  };

  const toTile = (preview: string, label: string, key: string) =>
    isScrambled ? (
      <div
        key={key}
        className='bg-muted text-muted-foreground flex size-14 shrink-0 items-center justify-center rounded-xl'
      >
        <ReceiptText
          className='size-6'
          aria-label={MADE_UP_WORDS.receiptHidden}
        />
      </div>
    ) : isHidden ? (
      <Button
        key={key}
        type='button'
        variant='tertiary'
        className='bg-muted text-muted-foreground size-14 shrink-0 rounded-xl p-0'
        aria-label={SPEND_WORDS.receiptHidden}
        onClick={toggle}
      >
        <ReceiptText className='size-6' aria-hidden='true' />
      </Button>
    ) : (
      <img
        key={key}
        src={preview}
        alt={label}
        className='border-border bg-muted size-14 shrink-0 rounded-xl border object-cover object-top'
      />
    );
  const tiles = shown.map(({ preview }, at) =>
    toTile(
      preview,
      isMany
        ? SHARED_RECEIPT_WORDS.pictureNumber((isEach ? index : at) + 1)
        : SHARED_RECEIPT_WORDS.pictureLabel,
      String(at),
    ),
  );
  const getReadLine = () => {
    if (read.kind === 'reading') {
      return (
        <p className='text-muted-foreground flex items-center gap-2 text-sm'>
          <Loader className='size-4 animate-spin' aria-hidden='true' />
          {SHARED_RECEIPT_WORDS.reading}
        </p>
      );
    }
    if (read.kind === 'failed') {
      return (
        <div className='space-y-1'>
          <p className='text-sm'>{read.message}</p>
          <div className='flex flex-wrap items-center gap-2'>
            <Button
              type='button'
              variant='secondary'
              size='sm'
              onClick={() => void readAgain()}
            >
              {SHARED_RECEIPT_WORDS.tryAgain}
            </Button>
            <DebugDetails message={read.detail} />
          </div>
        </div>
      );
    }
    const failedCount = isEach
      ? 0
      : reads.filter(({ kind }) => kind === 'failed').length;
    return (
      <div className='space-y-1'>
        <p className='text-muted-foreground text-sm'>
          <MaskedText>{describeRead(read.reading)}</MaskedText>
        </p>
        {failedCount > 0 && (
          <div className='flex flex-wrap items-center gap-2'>
            <p className='text-sm'>
              {SHARED_RECEIPT_WORDS.someUnread(failedCount)}
            </p>
            <Button
              type='button'
              variant='secondary'
              size='sm'
              onClick={() => void readAgain()}
            >
              {SHARED_RECEIPT_WORDS.tryAgain}
            </Button>
          </div>
        )}
      </div>
    );
  };
  const tooManyLine =
    loaded.kind === 'ready' && loaded.leftOut > 0 ? (
      <p className='text-muted-foreground text-sm'>
        {SHARED_RECEIPT_WORDS.tooMany(MAX_RECEIPTS_PER_PURCHASE)}
      </p>
    ) : null;
  const stepLine = isEach ? (
    <div className='flex items-center justify-between gap-2'>
      <p className='text-muted-foreground text-sm font-medium'>
        {SHARED_RECEIPT_WORDS.step(index + 1, pictures.length)}
      </p>
      <Button
        type='button'
        variant='tertiary'
        size='sm'
        className='border-border min-h-10 gap-1.5 rounded-full border'
        disabled={isAttaching}
        onClick={() => nextPicture(null)}
      >
        <SkipForward className='size-4' aria-hidden='true' />
        {SHARED_RECEIPT_WORDS.skip}
      </Button>
    </div>
  ) : null;
  const picture =
    loaded.kind !== 'ready' ? null : shown.length > 1 ? (
      <div className='space-y-2'>
        {stepLine}
        <div className='flex gap-2 overflow-x-auto pb-1' data-sensitive=''>
          {tiles}
        </div>
        {getReadLine()}
      </div>
    ) : (
      <div className='space-y-2'>
        {stepLine}
        <div className='flex items-start gap-3'>
          <div className='contents' data-sensitive=''>
            {tiles}
          </div>
          <div className='min-w-0 flex-1 pt-1'>{getReadLine()}</div>
        </div>
      </div>
    );

  const getBody = () => {
    if (!isTrackingLevel(level)) {
      return (
        <EmptyCard icon={<ReceiptText className='h-5 w-5' />}>
          {SHARED_RECEIPT_WORDS.notTracking}
        </EmptyCard>
      );
    }
    if (loaded.kind === 'loading') {
      return (
        <EmptyCard icon={<Loader className='h-5 w-5 animate-spin' />}>
          {SHARED_RECEIPT_WORDS.reading}
        </EmptyCard>
      );
    }
    if (loaded.kind === 'gone') {
      return (
        <EmptyCard icon={<ImageOff className='h-5 w-5' />}>
          {SHARED_RECEIPT_WORDS.gone}
        </EmptyCard>
      );
    }
    if (loaded.kind === 'notPicture') {
      return (
        <EmptyCard icon={<ImageOff className='h-5 w-5' />}>
          {SHARED_RECEIPT_WORDS.notPicture}
        </EmptyCard>
      );
    }
    if (isMany && choice === null) {
      return (
        <div className='space-y-4'>
          <div className='space-y-2'>
            <p className='text-muted-foreground text-sm'>
              {SHARED_RECEIPT_WORDS.pictureCount(pictures.length)}
            </p>
            <div className='flex gap-2 overflow-x-auto pb-1' data-sensitive=''>
              {tiles}
            </div>
            {tooManyLine}
          </div>
          <h2 className='text-2xl font-semibold'>
            {SHARED_RECEIPT_WORDS.askTitle}
          </h2>
          <ChoiceCards
            options={[
              {
                value: 'one',
                title: SHARED_RECEIPT_WORDS.askOneTitle,
                body: SHARED_RECEIPT_WORDS.askOneBody,
              },
              {
                value: 'each',
                title: SHARED_RECEIPT_WORDS.askEachTitle,
                body: SHARED_RECEIPT_WORDS.askEachBody,
              },
            ]}
            value={choice}
            onChange={setChoice}
            isStacked
          />
        </div>
      );
    }
    if (read.kind === 'reading') return picture;
    if (chosen !== null) {
      return (
        <div className='space-y-4'>
          {picture}
          {picked !== null || isPicking ? (
            <BackHeading
              onBack={() => setPicked(null)}
              title={
                picked !== null
                  ? SHARED_RECEIPT_WORDS.pickedTitle
                  : SHARED_RECEIPT_WORDS.clearTitle
              }
            />
          ) : (
            <h2 className='text-2xl font-semibold'>
              {SHARED_RECEIPT_WORDS.clearTitle}
            </h2>
          )}
          <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
            <PurchaseRow purchase={chosen} looks={looks} />
          </ul>
          {attachProblem !== null && (
            <div className='space-y-1'>
              <p className='text-destructive text-sm'>
                {attachProblem.message}
              </p>
              {attachProblem.detail !== null && (
                <DebugDetails message={attachProblem.detail} />
              )}
            </div>
          )}
          <div className='flex flex-col gap-2'>
            <Button
              type='button'
              className='w-full'
              disabled={isAttaching}
              onClick={() => void attach(chosen)}
            >
              {isAttaching
                ? SHARED_RECEIPT_WORDS.attaching
                : shown.length > 1
                  ? SHARED_RECEIPT_WORDS.attachAll(shown.length)
                  : SHARED_RECEIPT_WORDS.attach}
            </Button>
            {picked === null && (
              <Button
                type='button'
                variant='tertiary'
                className='w-full'
                disabled={isAttaching}
                onClick={() => setIsPicking(true)}
              >
                {SHARED_RECEIPT_WORDS.pickAnother}
              </Button>
            )}
          </div>
        </div>
      );
    }

    const needle = query.trim().toLowerCase();
    const isFound = (purchase: OpenPurchase) =>
      needle === '' ||
      getPurchaseTitle(purchase, nameOf).toLowerCase().includes(needle);
    const likelyRows = matches.filter(isFound);
    const foundRecent = recent.filter(isFound);
    const recentRows =
      isAllRecent || needle !== ''
        ? foundRecent
        : foundRecent.slice(0, RECENT_SHOWN);
    const hiddenRecent = foundRecent.length - recentRows.length;
    const total = matches.length + recent.length;
    const toRow = (purchase: OpenPurchase) => (
      <PurchaseRow
        key={purchase.id}
        purchase={purchase}
        looks={looks}
        onOpen={() => setPicked(purchase)}
      />
    );
    return (
      <div className='space-y-4'>
        {picture}
        {isPicking && clear !== null ? (
          <BackHeading
            onBack={() => setIsPicking(false)}
            title={SHARED_RECEIPT_WORDS.pickTitle}
          />
        ) : (
          <h2 className='text-2xl font-semibold'>
            {SHARED_RECEIPT_WORDS.pickTitle}
          </h2>
        )}
        {total >= RUNWAY_SEARCH_THRESHOLD && (
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder={SHARED_RECEIPT_WORDS.search}
          />
        )}
        {likelyRows.length > 0 && (
          <div className='space-y-2'>
            <SectionDivider label={SHARED_RECEIPT_WORDS.likely} />
            <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
              {likelyRows.map(toRow)}
            </ul>
          </div>
        )}
        {recentRows.length > 0 && (
          <div className='space-y-2'>
            {likelyRows.length > 0 && (
              <SectionDivider label={SHARED_RECEIPT_WORDS.recent} />
            )}
            <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
              {recentRows.map(toRow)}
            </ul>
            {(hiddenRecent > 0 || (isAllRecent && needle === '')) && (
              <Button
                type='button'
                variant='tertiary'
                className='text-muted-foreground min-h-10 w-full gap-1 text-sm'
                onClick={() => setIsAllRecent(!isAllRecent)}
              >
                {isAllRecent
                  ? SHARED_RECEIPT_WORDS.showFewer
                  : SHARED_RECEIPT_WORDS.showMore(hiddenRecent)}
                {isAllRecent ? (
                  <ChevronUp className='size-4' aria-hidden='true' />
                ) : (
                  <ChevronDown className='size-4' aria-hidden='true' />
                )}
              </Button>
            )}
          </div>
        )}
        {likelyRows.length + recentRows.length === 0 && (
          <p className='text-muted-foreground text-sm'>
            {total === 0
              ? SHARED_RECEIPT_WORDS.empty
              : SHARED_RECEIPT_WORDS.noMatch}
          </p>
        )}
        <CantFindItButton onClick={() => setIsAddingNew(true)}>
          {SHARED_RECEIPT_WORDS.addNew}
        </CantFindItButton>
      </div>
    );
  };

  const getPreset = () => {
    const mainAt = isEach ? 0 : getMainAt(reads);
    return {
      file: shown[mainAt].file,
      reading: read.kind === 'read' ? read.reading : null,
      moreFiles: shown.filter((_, at) => at !== mainAt).map(({ file }) => file),
    };
  };

  return (
    <>
      <Subview
        title={SHARED_RECEIPT_WORDS.title}
        onClose={leave}
        headerAction={<ValuesEyeButton />}
      >
        {getBody()}
      </Subview>
      {isAddingNew && shown.length > 0 && (
        <PurchaseForm
          key={index}
          isOpen
          presetReceipt={getPreset()}
          hasSavedView={false}
          onCancel={() => setIsAddingNew(false)}
          onClose={(savedId) => nextPicture(savedId ?? null)}
        />
      )}
    </>
  );
}

export default SharedReceiptScreen;
