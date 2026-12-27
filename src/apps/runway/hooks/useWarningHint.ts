import { useEffect, useMemo, useState } from 'react';
import { useStore } from 'react-redux';

import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useAppSelector, type RootState } from '@/store';
import {
  runSliced,
  useSettledReading,
  useSettledValue,
} from '@apps/runway/hooks/useSettledReading';
import { NEEDS_LOOK_WORDS } from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import {
  previewLookahead,
  walkLayeredSteps,
  type PreviewChange,
} from '@apps/runway/store/selectors/previewSelectors';
import {
  selectComingDays,
  selectIsMovesLoaded,
  selectIsRecordsReady,
  selectResolvedPlan,
  selectStance,
} from '@apps/runway/store/selectors/runwaySelectors';
import {
  describeHoldsBlocks,
  isSameLookahead,
} from '@apps/runway/utils/lookaheadText';
import { getOneTimeNotes } from '@apps/runway/utils/payFrom';

/** The pinned footer and the sheet's own padding, so a warning behind them counts as out of view. */
const FOOTER_ALLOWANCE_PX = 100;
const WARNING_SELECTOR = '[data-change-warning]';

const getScroller = (element: HTMLElement | null): HTMLElement | null => {
  if (!element) return null;
  const { overflowY } = getComputedStyle(element);
  return (overflowY === 'auto' || overflowY === 'scroll') &&
    element.scrollHeight > element.clientHeight
    ? element
    : getScroller(element.parentElement);
};

// A footer in a box no taller than itself scrolls with the page, so it only shows where the warning above it does.
const isFooterLoose = (scope: ParentNode): boolean => {
  const footer = scope.querySelector<HTMLElement>('.form-footer');
  const box = footer?.parentElement;
  if (!footer || !box) return false;
  const { display, position } = getComputedStyle(box);
  return (
    display !== 'contents' &&
    position !== 'sticky' &&
    box.offsetHeight <= footer.offsetHeight
  );
};

/** What a change does to how far the plan holds (shared with the effects preview so it is worked out once), the one line its warning comes to, and that line again whenever the warning drawn in the form is not fully in view, for the footer note beside Next. */
export function useWarningHint(
  changeJson: string | null,
  container: HTMLElement | null,
) {
  const { isHidden } = useValuesHidden();
  const store = useStore<RootState>();
  const today = todayAsUtcDate();
  const isLedgerReady = useAppSelector(
    (state) => selectIsMovesLoaded(state) && selectIsRecordsReady(state),
  );
  const stance = useAppSelector(selectStance);
  const comingDays = useAppSelector((state) => selectComingDays(state, today));
  const plan = useAppSelector((state) => selectResolvedPlan(state, today));
  const oneTimeNotes = useMemo(
    () => getOneTimeNotes(comingDays, plan, stance),
    [comingDays, plan, stance],
  );
  const settledJson = useSettledValue(changeJson);
  const [isOutOfView, setIsOutOfView] = useState(false);

  const ledger = useAppSelector((state) => state.runway);
  const readHolds = useMemo(() => {
    if (settledJson === null || !isLedgerReady) return null;
    return async (pause: () => Promise<void>) => {
      const state = { ...store.getState(), runway: ledger };
      const change = JSON.parse(settledJson) as PreviewChange;
      await runSliced(walkLayeredSteps(state, today, change), pause);
      await pause();
      const { before, after } = previewLookahead(state, today, change);
      return {
        blocks: describeHoldsBlocks(before, after, isHidden, oneTimeNotes),
        isSame: isSameLookahead(before, after),
      };
    };
  }, [
    settledJson,
    isLedgerReady,
    store,
    ledger,
    today,
    isHidden,
    oneTimeNotes,
  ]);
  const holdsReading = useSettledReading(readHolds);
  const holds = holdsReading.last;

  const warning = holds?.blocks.find(
    (block) => block.tone === 'warning' && !(isHidden && block.isStanding),
  );
  const text = warning
    ? isHidden
      ? NEEDS_LOOK_WORDS.title
      : warning.text
    : null;

  useEffect(() => {
    if (text === null) return;
    const state: {
      observer: IntersectionObserver | null;
      watched: Element | null;
    } = { observer: null, watched: null };
    const watch = () => {
      const element = container?.querySelector(WARNING_SELECTOR) ?? null;
      if (element === state.watched) return;
      state.observer?.disconnect();
      state.observer = null;
      state.watched = element;
      if (!element) {
        setIsOutOfView(true);
        return;
      }
      const scroller = getScroller(element.parentElement);
      if (
        isFooterLoose(scroller ?? element.closest('[role=dialog]') ?? document)
      )
        return;
      state.observer = new IntersectionObserver(
        // Any part showing above the footer counts as seen: a long warning is rarely whole on a phone, and repeating it read as twice.
        ([entry]) => setIsOutOfView(!entry.isIntersecting),
        {
          root: scroller,
          rootMargin: `0px 0px -${FOOTER_ALLOWANCE_PX}px 0px`,
          threshold: [0],
        },
      );
      state.observer.observe(element);
    };
    const frame = requestAnimationFrame(watch);
    const mutations = container ? new MutationObserver(watch) : null;
    if (container)
      mutations?.observe(container, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(frame);
      mutations?.disconnect();
      state.observer?.disconnect();
      setIsOutOfView(false);
    };
  }, [text, container]);

  return {
    isStale:
      changeJson !== null &&
      (settledJson !== changeJson || holdsReading.isPending),
    error: holdsReading.error,
    retry: holdsReading.retry,
    text,
    holds,
    hint: text !== null && isOutOfView ? text : null,
  };
}
