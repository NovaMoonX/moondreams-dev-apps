import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import SummaryRow from '@/components/SummaryRow';
import { canFocusFieldOnOpen, runWhenDrawerSettled } from '@/utils/focusUtils';
import { useBackStep } from '@/hooks/useBackHistory';
import type { QuestionFlowState, QuestionStep } from '@/hooks/useQuestionFlow';

const FIRST_FOCUS_DELAY_MS = 500;
const STEP_FOCUS_DELAY_MS = 60;
const SCROLL_MARGIN_PX = 8;
/** A sticky bar above the flow (a progress bar) that the open question must clear. */
const STICKY_COVER = '[data-sticky-cover]';
const TYPED_FIELD =
  'input:not([type="date"]):not([type="number"]):not([type="checkbox"]), textarea';

interface QuestionFlowProps {
  flow: QuestionFlowState;
  /** Puts the cursor in a question's typed field (or on its heading) as it opens. */
  shouldFocus?: boolean;
  /** Draws the steps before the open one (all of them once reviewed) in place of the folded rows. */
  renderAnswered?: (
    answered: QuestionStep[],
    reopen: (id: string) => void,
  ) => ReactNode;
}

const getScroller = (element: HTMLElement) => {
  const parents = (node: HTMLElement | null): HTMLElement[] =>
    node === null ? [] : [node, ...parents(node.parentElement)];
  const result =
    parents(element.parentElement).find((node) => {
      const { overflowY } = getComputedStyle(node);
      return (
        (overflowY === 'auto' || overflowY === 'scroll') &&
        node.scrollHeight > node.clientHeight
      );
    }) ?? null;
  return result;
};

const getRowName = (step: QuestionStep) => {
  const value =
    step.summaryText ??
    (typeof step.summaryValue === 'string' ? step.summaryValue : '');
  const result = `${step.summaryLabel}, ${value || 'not answered yet'}, change`;
  return result;
};

function QuestionBackStep({ onBack }: { onBack: () => void }) {
  useBackStep(true, onBack);
  return null;
}

interface QuestionSheetProps {
  step: QuestionStep;
  onDone: () => void;
  shouldFocus: boolean;
}

/** A reviewed form's reopened question: its controls in a sheet over the form, ending in Done, so the rows underneath never move. */
function QuestionSheet({ step, onDone, shouldFocus }: QuestionSheetProps) {
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!shouldFocus || !canFocusFieldOnOpen()) return;
    return runWhenDrawerSettled(
      bodyRef.current,
      () => {
        const field = bodyRef.current?.querySelector<
          HTMLInputElement | HTMLTextAreaElement
        >(TYPED_FIELD);
        field?.focus({ preventScroll: true });
        if (field instanceof HTMLInputElement && field.type === 'text')
          field.select();
      },
      FIRST_FOCUS_DELAY_MS,
    );
  }, [shouldFocus]);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Enter' || !(event.target instanceof HTMLInputElement))
      return;
    event.preventDefault();
    if (step.isAnswered) onDone();
  };

  return (
    <FormSheet
      isOpen
      onClose={onDone}
      title={step.title}
      actions={step.titleHelp}
    >
      <div ref={bodyRef} className='space-y-4 pb-4' onKeyDown={handleKeyDown}>
        {step.render({ moveOn: onDone })}
      </div>
      <ModalFooterActions
        note={step.isAnswered ? null : (step.blocker ?? null)}
        rightActions={
          <Button type='button' disabled={!step.isAnswered} onClick={onDone}>
            Done
          </Button>
        }
      />
    </FormSheet>
  );
}

/** A form asked one question at a time: the open one is large with only its control, the answered ones fold into rows above it and nothing follows it. Once every answer has been seen the form is only rows, and a tapped row opens its question in a sheet over the form, so no row moves. The way forward is the form's pinned footer (`flow.advance` while asking). */
function QuestionFlow({
  flow,
  shouldFocus = true,
  renderAnswered,
}: QuestionFlowProps) {
  const {
    steps,
    open: asked,
    reopen,
    advance,
    moveOnFrom,
    hasReviewed,
    reopenedId,
    close,
    movedOn,
    stepBackTo,
    isReopenedWhileAsking,
  } = flow;
  const open = hasReviewed ? null : asked;
  const reopened = hasReviewed
    ? (steps.find((step) => step.id === reopenedId) ?? null)
    : null;
  const rootRef = useRef<HTMLDivElement>(null);
  const openRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const lastKey = useRef<string | null | undefined>(undefined);
  const openKey = open?.id ?? null;

  useEffect(() => {
    const isFirst = lastKey.current === undefined;
    const wasOpen = !isFirst && lastKey.current !== null;
    lastKey.current = openKey;
    if (!shouldFocus) return;
    if (openKey === null) {
      if (!wasOpen) return;
      const timer = window.setTimeout(() => {
        rootRef.current?.querySelector<HTMLElement>('button')?.focus();
      }, STEP_FOCUS_DELAY_MS);
      return () => window.clearTimeout(timer);
    }
    const focusOpenQuestion = () => {
      const block = openRef.current;
      if (block === null) return;
      const scroller = isFirst ? null : getScroller(block);
      if (scroller !== null) {
        const top =
          block.getBoundingClientRect().top -
          scroller.getBoundingClientRect().top +
          scroller.scrollTop -
          SCROLL_MARGIN_PX;
        scroller.scrollTo({ top });
        const cover = scroller.querySelector<HTMLElement>(STICKY_COVER);
        const hidden = cover
          ? cover.getBoundingClientRect().bottom +
            SCROLL_MARGIN_PX -
            block.getBoundingClientRect().top
          : 0;
        if (hidden > 0) scroller.scrollTo({ top: top - hidden });
      }
      const typed = canFocusFieldOnOpen()
        ? block.querySelector<HTMLInputElement | HTMLTextAreaElement>(
            TYPED_FIELD,
          )
        : null;
      const field = typed ?? headingRef.current;
      field?.focus({ preventScroll: true });
      // A filled answer reopened to change is replaced by typing, as a tap or Tab would.
      if (field instanceof HTMLInputElement && field.type === 'text')
        field.select();
    };
    if (isFirst) {
      return runWhenDrawerSettled(
        openRef.current,
        focusOpenQuestion,
        FIRST_FOCUS_DELAY_MS,
      );
    }
    const timer = window.setTimeout(focusOpenQuestion, STEP_FOCUS_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [openKey, shouldFocus]);

  const openIndex =
    open === null ? steps.length : steps.findIndex((s) => s.id === open.id);
  const before = steps.slice(0, openIndex);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Enter' || !(event.target instanceof HTMLInputElement))
      return;
    event.preventDefault();
    advance();
  };

  const rows = (list: QuestionStep[]) =>
    list.length > 0 && (
      <div className='space-y-2'>
        {list.map((step) => (
          <SummaryRow
            key={step.id}
            label={step.summaryLabel}
            ariaLabel={getRowName(step)}
            detail={step.summaryDetail}
            onClick={() => reopen(step.id)}
          >
            {step.summaryValue || (
              <span className='text-muted-foreground'>Not answered yet</span>
            )}
          </SummaryRow>
        ))}
      </div>
    );

  return (
    <div ref={rootRef} className='space-y-5'>
      {movedOn.map((id) => (
        <QuestionBackStep key={id} onBack={() => stepBackTo(id)} />
      ))}
      {isReopenedWhileAsking && (
        <QuestionBackStep key={`reopened-${reopenedId}`} onBack={close} />
      )}
      {renderAnswered ? renderAnswered(before, reopen) : rows(before)}
      {open && (
        <div
          ref={openRef}
          className='space-y-4'
          onKeyDown={handleKeyDown}
          role='group'
          aria-labelledby={`question-${open.id}`}
        >
          <div className='flex items-start gap-1'>
            <h3
              ref={headingRef}
              id={`question-${open.id}`}
              tabIndex={-1}
              className='min-w-0 text-2xl leading-tight font-semibold break-words outline-none'
            >
              {open.title}
            </h3>
            {open.titleHelp}
          </div>
          {open.render({ moveOn: () => moveOnFrom(open.id) })}
        </div>
      )}
      {reopened && (
        <QuestionSheet
          key={reopened.id}
          step={reopened}
          shouldFocus={shouldFocus}
          onDone={close}
        />
      )}
    </div>
  );
}

export default QuestionFlow;
