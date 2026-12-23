import {
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { ListOrdered, Loader, Lock, TriangleAlert } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import ActionRow from '@/components/ActionRow';
import BackLink from '@/components/BackLink';
import DetailSheet from '@/components/DetailSheet';
import EmptyCard from '@/components/EmptyCard';
import HelpTip from '@/components/HelpTip';
import InlineNotice from '@/components/InlineNotice';
import ModalFooterActions from '@/components/ModalFooterActions';
import MoveChoices from '@/components/MoveChoices';
import ReorderList, {
  type ReorderGroup,
  type ReorderMove,
} from '@/components/ReorderList';
import SearchInput from '@/components/SearchInput';
import SensitiveValue from '@/components/SensitiveValue';
import Subview from '@/components/Subview';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { useAuth } from '@/hooks/useAuth';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useNow } from '@/hooks/useNow';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { store, useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import { ActionTitle } from '@apps/runway/components/ActionSection';
import EffectPreview from '@apps/runway/components/EffectPreview';
import NeedsALookRow from '@apps/runway/components/NeedsALookRow';
import PriorityMark from '@apps/runway/components/PriorityMark';
import {
  PRIORITIES,
  PRIORITIES_WORDS,
  PRIORITY_LABELS,
  PRIORITY_MEANINGS,
  RUNWAY_SEARCH_THRESHOLD,
} from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import {
  applyMove,
  buildMoves,
  canPlacePart,
  isMovable,
  planReorder,
  reconcileWorking,
  type PriorityAssignment,
} from '@apps/runway/engine/priorities';
import { usePriorityOrder } from '@apps/runway/hooks/usePriorityOrder';
import { useShortItems } from '@apps/runway/hooks/useShortItems';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { reorderItems } from '@apps/runway/store/actions/itemActions';
import {
  type PreviewChange,
  type PreviewDay,
  type PreviewVersion,
} from '@apps/runway/store/selectors/previewSelectors';
import { selectHorizonVersionId } from '@apps/runway/store/selectors/runwaySelectors';
import type { OpenVersion, Priority } from '@apps/runway/types';
import {
  describeReorder,
  describeSaved,
  readMove,
} from '@apps/runway/utils/priorityText';

const PINNED_FOOTER_CLASS =
  'bg-background border-border sticky bottom-0 z-10 -mx-(--subview-pad) border-t px-(--subview-pad) pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]';
const CONFIRM_TAP_DELAY_MS = 500;

type Tiers = Record<Priority, string[]>;

interface EditState {
  working: Tiers;
  moved: string[];
  /** The footer line after a placement. */
  note: string | null;
  step: 'edit' | 'confirm';
}

/** The last saved order, kept so one Undo can write the previous ranks back. */
interface SavedOrder {
  restore: PriorityAssignment[];
  /** What the save wrote, so Undo leaves alone an item changed again since. */
  written: PriorityAssignment[];
  summary: string;
  detail: string;
  movedIds: string[];
  status: 'saved' | 'undoing' | 'restored';
  error: string | null;
}

type RankedVersion = Extract<
  OpenVersion,
  { kind: 'bill' | 'envelope' | 'goal' | 'horizon' }
>;

const getBaseVersionIds = (
  moves: readonly { itemId: string; kind: string }[],
  today: number,
) =>
  Object.fromEntries(
    moves.flatMap(({ itemId, kind }) => {
      const id =
        kind === 'horizon'
          ? selectHorizonVersionId(store.getState(), itemId, today)
          : undefined;
      return id === undefined ? [] : [[itemId, id]];
    }),
  );

const TakeNotice = ({ children }: { children: ReactNode }) => (
  <InlineNotice tone='warning'>{children}</InlineNotice>
);

interface PrioritiesScreenProps {
  onClose: () => void;
}

function PrioritiesScreen({ onClose }: PrioritiesScreenProps) {
  const { user } = useAuth();
  const { isHidden } = useValuesHidden();
  const today = todayAsUtcDate(useNow(60_000));
  const { isLoaded, comingDays, lookahead, rows, priorityItems, order } =
    usePriorityOrder(today);
  const isAnythingShort = useShortItems(today).length > 0;
  const versions = useAppSelector((state) => state.runway.versions);
  const [query, setQuery] = useState('');
  const [edit, setEdit] = useState<EditState | null>(null);
  const [movingId, setMovingId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [flashedIds, setFlashedIds] = useState<string[]>([]);
  const [saved, setSaved] = useState<SavedOrder | null>(null);
  const isSavingRef = useRef(false);
  const confirmShownAtRef = useRef(0);
  const cutRef = useRef<HTMLParagraphElement | null>(null);
  const hasScrolledRef = useRef(false);

  const shortDay = lookahead?.firstShortDay ?? null;
  const shortOn = shortDay?.on ?? null;
  const shortCents = (shortDay?.draft.lines ?? [])
    .filter((line) => line.pairing === null && line.shortBy > 0)
    .reduce((sum, line) => sum + line.shortBy, 0);
  const total = priorityItems.length;
  const itemById = new Map(priorityItems.map((item) => [item.itemId, item]));
  const nameOf = (itemId: string) => rows.get(itemId)?.name ?? '';
  const cutItemId =
    order.cutIndex === null
      ? null
      : (order.sections.flatMap((section) => section.items)[order.cutIndex]
          ?.itemId ?? null);
  const base = Object.fromEntries(
    order.sections.map((section) => [
      section.tier,
      section.items.filter(isMovable).map((item) => item.itemId),
    ]),
  ) as Tiers;

  const hasSearch = total >= RUNWAY_SEARCH_THRESHOLD;
  const needle = hasSearch ? query.trim().toLowerCase() : '';
  const isSearching = needle !== '';
  const isShown = (itemId: string) =>
    !isSearching || nameOf(itemId).toLowerCase().includes(needle);

  const live = reconcileWorking(
    edit?.working ?? base,
    order.sections,
    new Set(edit?.moved ?? []),
  );
  const liveIds = new Set(Object.values(live).flat());
  const movedIds = new Set(
    (edit?.moved ?? []).filter((itemId) => liveIds.has(itemId)),
  );
  const assignments = planReorder(order.sections, live, movedIds);
  const isDirty = assignments.length > 0;
  const originalTiers = new Map(
    priorityItems.map((item) => [item.itemId, item.tier]),
  );
  const summary = !isDirty
    ? ''
    : describeReorder(
        assignments,
        movedIds,
        live,
        originalTiers,
        nameOf,
        Object.fromEntries(
          order.sections.map((section) => [
            section.tier,
            section.items.filter(isMovable).map((item) => item.itemId),
          ]),
        ) as Tiers,
      );
  const savedText = describeSaved(movedIds, live, originalTiers, nameOf);
  const changeJson = isDirty
    ? JSON.stringify({
        kind: 'versions',
        versions: buildMoves(
          assignments,
          versions as RankedVersion[],
          today,
        ).flatMap((move) =>
          move.segments.map(
            (segment) =>
              ({
                itemId: move.itemId,
                kind: move.kind,
                effectiveFrom: segment.effectiveFrom,
                effectiveUntil: segment.effectiveUntil,
                changeId: 'what-if',
                payload: applyMove(segment.payload, move),
              }) as PreviewVersion,
          ),
        ),
      } satisfies PreviewChange)
    : null;

  const requestExitEdit = useDiscardGuard({
    isDirty,
    onClose: () => setEdit(null),
    isBusy: isSaving,
    title: PRIORITIES_WORDS.discardTitle,
  });

  useEffect(() => {
    if (hasScrolledRef.current || lookahead === null) return;
    if (order.cutIndex === null || window.scrollY > 8 || query.trim() !== '') {
      hasScrolledRef.current = true;
      return;
    }
    const frame = requestAnimationFrame(() => {
      hasScrolledRef.current = true;
      cutRef.current?.scrollIntoView({ block: 'center' });
    });
    return () => cancelAnimationFrame(frame);
  }, [lookahead, order.cutIndex, query]);

  const step = edit?.step;
  useEffect(() => {
    if (step !== 'confirm') return;
    confirmShownAtRef.current = performance.now();
    window.scrollTo({ top: 0 });
  }, [step]);

  useEffect(() => {
    if (flashedIds.length === 0) return;
    const timer = window.setTimeout(() => setFlashedIds([]), 1600);
    return () => window.clearTimeout(timer);
  }, [flashedIds]);

  const patchEdit = (change: (current: EditState) => EditState) =>
    setEdit((current) =>
      change(current ?? { working: base, moved: [], note: null, step: 'edit' }),
    );

  const canPlace = (rowId: string, tier: Priority) =>
    canPlacePart(
      rowId,
      tier,
      (other) =>
        PRIORITIES.find((key) => live[key].includes(other)) ??
        itemById.get(other)?.tier,
    );

  const setWorking = (itemId: string, working: Tiers) => {
    setSaved(null);
    setFlashedIds([itemId]);
    patchEdit((current) => ({
      ...current,
      working,
      note: PRIORITIES_WORDS.placed(nameOf(itemId)),
      moved: current.moved.includes(itemId)
        ? current.moved
        : [...current.moved, itemId],
    }));
  };

  const placeAt = (itemId: string, tier: Priority, index: number) => {
    const without = Object.fromEntries(
      PRIORITIES.map((key) => [key, live[key].filter((id) => id !== itemId)]),
    ) as Tiers;
    setWorking(itemId, {
      ...without,
      [tier]: [
        ...without[tier].slice(0, index),
        itemId,
        ...without[tier].slice(index),
      ],
    });
  };

  const drop = ({ itemId, toGroupId, toIndex }: ReorderMove) => {
    const tier = PRIORITIES.find((key) => toGroupId === `${key}:move`);
    if (tier === undefined) return;
    if (!canPlace(itemId, tier)) {
      patchEdit((current) => ({
        ...current,
        note: PRIORITIES_WORDS.extrasKeepOrder,
      }));
      return;
    }
    placeAt(itemId, tier, toIndex);
  };

  const getMoves = (itemId: string) => {
    const tier = PRIORITIES.find((key) => live[key].includes(itemId));
    if (tier === undefined) return null;
    const rank = PRIORITIES.indexOf(tier);
    const index = live[tier].indexOf(itemId);
    const list = live[tier];
    const toTier = (target: Priority) =>
      placeAt(
        itemId,
        target,
        PRIORITIES.indexOf(target) < rank ? live[target].length : 0,
      );
    const swap = (other: number) =>
      setWorking(itemId, {
        ...live,
        [tier]: list.map((id, at) =>
          at === index ? list[other] : at === other ? itemId : id,
        ),
      });
    const step = (direction: -1 | 1) => {
      const other = index + direction;
      if (other >= 0 && other < list.length) return () => swap(other);
      const next = PRIORITIES[rank + direction] as Priority | undefined;
      return next !== undefined && canPlace(itemId, next)
        ? () => toTier(next)
        : undefined;
    };
    return {
      up: step(-1),
      down: step(1),
      lanes: PRIORITIES.filter(
        (other) => other !== tier && canPlace(itemId, other),
      ).map((other) => ({ tier: other, move: () => toTier(other) })),
    };
  };

  const save = async () => {
    if (isSavingRef.current || !user || live === null || !isDirty) return;
    isSavingRef.current = true;
    setIsSaving(true);
    setError(null);
    try {
      const encryption = await getRunwayEncryption(user.uid);
      const moves = buildMoves(
        assignments,
        store.getState().runway.versions as RankedVersion[],
        today,
      );
      await reorderItems(user.uid, encryption, {
        moves,
        summary,
        effectiveFrom: today,
        baseVersionIds: getBaseVersionIds(moves, today),
      });
      setSaved({
        restore: assignments.flatMap((assignment) => {
          const before = itemById.get(assignment.itemId);
          return before === undefined
            ? []
            : [
                {
                  itemId: before.itemId,
                  tier: before.tier,
                  orderIndex: before.orderIndex,
                },
              ];
        }),
        written: assignments,
        summary,
        detail: savedText,
        movedIds: [...movedIds],
        status: 'saved',
        error: null,
      });
      setFlashedIds([...movedIds]);
      setEdit(null);
    } catch (saveError) {
      setError(getErrorMessage(saveError, PRIORITIES_WORDS.saveFailed));
    } finally {
      isSavingRef.current = false;
      setIsSaving(false);
    }
  };

  const saveFromConfirm = (event: MouseEvent<HTMLButtonElement>) => {
    if (event.timeStamp - confirmShownAtRef.current < CONFIRM_TAP_DELAY_MS)
      return;
    void save();
  };

  const undo = async () => {
    if (isSavingRef.current || !user || saved === null) return;
    if (saved.status !== 'saved') return;
    const restore = saved.restore.filter(({ itemId }) => {
      const now = itemById.get(itemId);
      const written = saved.written.find((entry) => entry.itemId === itemId);
      return (
        now !== undefined &&
        written !== undefined &&
        now.tier === written.tier &&
        now.orderIndex === written.orderIndex
      );
    });
    if (restore.length === 0) {
      setSaved({ ...saved, error: PRIORITIES_WORDS.undoStale });
      return;
    }
    isSavingRef.current = true;
    setSaved({ ...saved, status: 'undoing', error: null });
    try {
      const encryption = await getRunwayEncryption(user.uid);
      const moves = buildMoves(
        restore,
        store.getState().runway.versions as RankedVersion[],
        today,
      );
      await reorderItems(user.uid, encryption, {
        moves,
        summary: PRIORITIES_WORDS.undid(saved.summary),
        effectiveFrom: today,
        baseVersionIds: getBaseVersionIds(moves, today),
      });
      setSaved({ ...saved, status: 'restored', error: null });
      setFlashedIds(saved.movedIds);
    } catch (undoError) {
      setSaved({
        ...saved,
        status: 'saved',
        error: getErrorMessage(undoError, PRIORITIES_WORDS.undoFailed),
      });
    } finally {
      isSavingRef.current = false;
    }
  };

  const getStatus = () => {
    if (lookahead === null) {
      return (
        <Loader
          className='text-muted-foreground h-5 w-5 animate-spin'
          role='status'
          aria-label='Loading'
        />
      );
    }
    if (comingDays.length === 0) {
      return (
        <p className='text-muted-foreground text-sm'>
          {PRIORITIES_WORDS.noIncome}
        </p>
      );
    }
    if (lookahead.firstShortDay === null) {
      if (isAnythingShort) return null;
      return (
        <p className='text-muted-foreground text-sm'>
          {PRIORITIES_WORDS.allCovered}
        </p>
      );
    }
    if (isHidden) return isDirty ? null : <NeedsALookRow />;
    return (
      <p className='text-muted-foreground text-sm'>
        {PRIORITIES_WORDS.shortOn(
          formatDateOrdinalUTC(lookahead.firstShortDay.on),
        )}{' '}
        <HelpTip title={PRIORITIES_WORDS.shortWordTitle}>
          {PRIORITIES_WORDS.shortTip}
        </HelpTip>
      </p>
    );
  };

  const groups = order.sections.flatMap(
    (section): ReorderGroup<{ id: string }>[] => {
      const { tier } = section;
      const toRows = (ids: readonly string[]) =>
        ids.filter(isShown).map((id) => ({ id }));
      const first = toRows(
        section.items
          .filter((item) => item.isDueFirst)
          .map((item) => item.itemId),
      );
      const middle = toRows(live[tier]);
      const last = toRows(
        section.items
          .filter((item) => item.isRest && !item.isDueFirst)
          .map((item) => item.itemId),
      );
      const count = first.length + middle.length + last.length;
      if (isSearching && count === 0) return [];
      const heading = {
        label: PRIORITY_LABELS[tier],
        heading: (
          <span className='text-foreground inline-flex items-center gap-1.5'>
            <PriorityMark kind={tier} />
            <span className='font-semibold'>{PRIORITY_LABELS[tier]}</span>
            <span className='text-muted-foreground font-normal'>
              {PRIORITY_MEANINGS[tier]}
            </span>
          </span>
        ),
        trailing: (
          <span className='text-muted-foreground text-xs'>{count}</span>
        ),
      };
      const fixed = { isOrdered: false, isDropTarget: false, label: null };
      const movable = {
        id: `${tier}:move`,
        items: middle,
        isOrdered: !isSearching,
        empty:
          first.length + last.length === 0
            ? PRIORITIES_WORDS.emptyLane
            : undefined,
      };
      return [
        ...(first.length === 0
          ? []
          : [{ ...fixed, ...heading, id: `${tier}:first`, items: first }]),
        first.length === 0
          ? { ...movable, ...heading }
          : { ...movable, label: null },
        ...(last.length === 0
          ? []
          : [{ ...fixed, id: `${tier}:last`, items: last }]),
      ];
    },
  );

  const renderRow = ({ id }: { id: string }) => {
    const item = itemById.get(id);
    const isCut =
      id === cutItemId && !isSearching && !isHidden && !isDirty && shortOn;
    const fixedLabel = item?.isRest
      ? PRIORITIES_WORDS.restLastLabel
      : PRIORITIES_WORDS.dueFirstLabel;
    return (
      <div
        className={join(
          'w-full py-0.5',
          item && !isMovable(item) && !isSearching && 'pl-9',
        )}
      >
        {isCut ? (
          <p
            ref={cutRef}
            className='flex scroll-mt-24 flex-wrap items-center gap-x-1.5 py-1 text-[13px] text-(--runway-warning-ink)'
          >
            <TriangleAlert
              className='h-3.5 w-3.5 shrink-0'
              aria-hidden='true'
            />
            {PRIORITIES_WORDS.cutLine(formatDateOrdinalUTC(shortOn))}
            <SensitiveValue>
              {PRIORITIES_WORDS.shortWord(formatCents(shortCents))}
            </SensitiveValue>
          </p>
        ) : null}
        <div
          className={join(
            'border-border flex min-h-11 items-center gap-2 rounded-xl border px-3 py-2',
            flashedIds.includes(id) ? 'bg-accent' : 'bg-card',
          )}
        >
          <span className='min-w-0 flex-1 text-sm font-medium break-words'>
            {nameOf(id)}
          </span>
          {item && !isMovable(item) && (
            <span className='text-muted-foreground flex shrink-0 items-center gap-1 text-xs'>
              {fixedLabel}
              <Lock className='h-3.5 w-3.5' aria-hidden='true' />
            </span>
          )}
        </div>
      </div>
    );
  };

  const getBody = () => {
    if (!isLoaded) {
      return (
        <Loader
          className='text-muted-foreground h-5 w-5 animate-spin'
          role='status'
          aria-label='Loading'
        />
      );
    }
    if (total === 0) {
      return (
        <EmptyCard icon={<ListOrdered className='h-5 w-5' />}>
          {PRIORITIES_WORDS.empty}
        </EmptyCard>
      );
    }
    return (
      <div className='space-y-3'>
        <p className='text-muted-foreground text-sm'>
          {PRIORITIES_WORDS.intro}
        </p>
        <div className='[@media(max-height:500px)]:hidden'>{getStatus()}</div>
        {hasSearch && (
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder={PRIORITIES_WORDS.searchPlaceholder}
            isCompact
          />
        )}
        <ReorderList
          groups={groups}
          renderRow={renderRow}
          onMove={drop}
          onOpen={({ id }) => setMovingId(id)}
          getItemLabel={({ id }) => nameOf(id)}
          handleLabel={PRIORITIES_WORDS.handle}
          handleSide='start'
          isPlain
        />
        {isSearching && groups.length === 0 && (
          <p className='text-muted-foreground text-sm'>
            {PRIORITIES_WORDS.noMatch}
          </p>
        )}
      </div>
    );
  };

  const describeLead = (
    days: readonly PreviewDay[],
    isHiddenNow: boolean,
    shortfalls: readonly ReactNode[],
  ) => {
    const reading = readMove(
      days,
      movedIds,
      comingDays.map((day) => day.on),
      isHiddenNow,
    );
    const Take = isHiddenNow ? 'p' : TakeNotice;
    const getTakesText = (r: typeof reading) =>
      r.moreTaken > 0
        ? `${r.takes}. ${PRIORITIES_WORDS.othersGetLess(r.moreTaken)}`
        : r.takes;
    return (
      <div className='space-y-2 text-sm'>
        {shortfalls.length > 0 ? (
          <TakeNotice>
            {shortfalls.map((shortfall, at) => (
              <span key={at} className='block'>
                {shortfall}
              </span>
            ))}
            {reading.takes !== null && (
              <span className='mt-1 block'>{getTakesText(reading)}</span>
            )}
          </TakeNotice>
        ) : (
          reading.takes !== null && <Take>{getTakesText(reading)}</Take>
        )}
        {reading.gain !== null && <p className='font-medium'>{reading.gain}</p>}
        {reading.soonestSame !== null && (
          <p className='text-muted-foreground'>{reading.soonestSame}</p>
        )}
      </div>
    );
  };

  if (edit?.step === 'confirm') {
    return (
      <Subview
        title={PRIORITIES_WORDS.title}
        onClose={onClose}
        onBack={() => patchEdit((current) => ({ ...current, step: 'edit' }))}
        headerAction={<ValuesEyeButton />}
      >
        <div className='flex min-h-[calc(100dvh-5rem-var(--site-banner-inset,0px))] flex-col gap-4 [@media(max-height:499px)]:min-h-[calc(100dvh-3rem-var(--site-banner-inset,0px))]'>
          <BackLink
            onBack={() =>
              patchEdit((current) => ({ ...current, step: 'edit' }))
            }
          />
          <div className='space-y-1'>
            <ActionTitle>{PRIORITIES_WORDS.confirmTitle}</ActionTitle>
            <p className='text-muted-foreground text-sm break-words'>
              {summary}
            </p>
          </div>
          <EffectPreview
            changeJson={changeJson}
            emptyText={`${PRIORITIES_WORDS.nothingChanges} ${PRIORITIES_WORDS.nothingChangesNote}`}
            describeLead={describeLead}
            pinnedItemIds={movedIds}
          />
          <div className={join(PINNED_FOOTER_CLASS, 'mt-auto')}>
            <ModalFooterActions
              note={error}
              rightActions={
                <Button
                  type='button'
                  className='whitespace-nowrap max-sm:px-3'
                  loading={isSaving}
                  disabled={isSaving}
                  onClick={saveFromConfirm}
                >
                  {PRIORITIES_WORDS.confirmSave}
                </Button>
              }
            />
          </div>
        </div>
      </Subview>
    );
  }

  const movingItem = movingId === null ? undefined : itemById.get(movingId);
  const moving = movingId === null ? null : getMoves(movingId);
  const thenClose = (move: (() => void) | undefined) =>
    move === undefined
      ? undefined
      : () => {
          move();
          setMovingId(null);
        };

  return (
    <Subview
      title={PRIORITIES_WORDS.title}
      onClose={onClose}
      onBack={isDirty ? requestExitEdit : onClose}
      headerAction={<ValuesEyeButton />}
    >
      <div className='space-y-4'>
        {getBody()}
        {isDirty && (
          <div className={PINNED_FOOTER_CLASS}>
            <ModalFooterActions
              note={
                edit?.note == null ? undefined : (
                  <span className='[@media(max-height:500px)]:hidden'>
                    {edit.note}
                  </span>
                )
              }
              cancelAction={
                <Button
                  type='button'
                  variant='secondary'
                  onClick={requestExitEdit}
                >
                  {PRIORITIES_WORDS.cancel}
                </Button>
              }
              rightActions={
                <Button
                  type='button'
                  className='whitespace-nowrap max-sm:px-3'
                  onClick={() =>
                    patchEdit((current) => ({ ...current, step: 'confirm' }))
                  }
                >
                  {PRIORITIES_WORDS.save}
                </Button>
              }
            />
          </div>
        )}
        {!isDirty && saved !== null && (
          <div className={PINNED_FOOTER_CLASS}>
            <ModalFooterActions
              note={
                saved.error ?? (
                  <span className='[@media(max-height:500px)]:hidden'>
                    {saved.status === 'restored' ? null : saved.detail}
                  </span>
                )
              }
              leftActions={
                <span
                  className='flex min-h-10 items-center text-sm font-medium'
                  role='status'
                >
                  {saved.status === 'restored'
                    ? PRIORITIES_WORDS.restored
                    : PRIORITIES_WORDS.savedBar}
                </span>
              }
              rightActions={
                saved.status === 'restored' ? null : (
                  <span className='flex justify-end'>
                    <Button
                      type='button'
                      variant='secondary'
                      className='px-5 whitespace-nowrap'
                      loading={saved.status === 'undoing'}
                      disabled={saved.status === 'undoing'}
                      onClick={() => void undo()}
                    >
                      {PRIORITIES_WORDS.undo}
                    </Button>
                  </span>
                )
              }
            />
          </div>
        )}
      </div>
      {movingId !== null && movingItem && !isMovable(movingItem) && (
        <DetailSheet
          isOpen
          title={nameOf(movingId)}
          onClose={() => setMovingId(null)}
        >
          <p className='text-muted-foreground text-sm'>
            {movingItem.isRest
              ? PRIORITIES_WORDS.restLastWhy
              : PRIORITIES_WORDS.dueFirstWhy}
          </p>
        </DetailSheet>
      )}
      {movingId !== null && moving && (
        <DetailSheet
          isOpen
          title={nameOf(movingId)}
          onClose={() => setMovingId(null)}
        >
          <div className='space-y-2'>
            <MoveChoices
              itemNoun={nameOf(movingId)}
              onMoveUp={thenClose(moving.up)}
              onMoveDown={thenClose(moving.down)}
            />
            {moving.lanes.map(({ tier, move }) => (
              <ActionRow
                key={tier}
                icon={<PriorityMark kind={tier} />}
                label={PRIORITIES_WORDS.moveTo(PRIORITY_LABELS[tier])}
                onClick={() => thenClose(move)?.()}
              />
            ))}
          </div>
        </DetailSheet>
      )}
    </Subview>
  );
}

export default PrioritiesScreen;
