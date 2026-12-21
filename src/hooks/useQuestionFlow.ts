import { useState, type ReactNode } from 'react';

export interface QuestionControls {
  moveOn: () => void;
}

export interface QuestionStep {
  id: string;
  /** The question while it is open, in large type. */
  title: string;
  /** An info icon on the title's line, for a question whose why isn't plain. */
  titleHelp?: ReactNode;
  /** The caption of its folded row. */
  summaryLabel: string;
  /** What its folded row says; empty reads "Not answered yet". */
  summaryValue: ReactNode;
  /** The folded row's value as words, for its accessible name when `summaryValue` is not plain text. */
  summaryText?: string;
  /** A muted line under its folded row's value. */
  summaryDetail?: ReactNode;
  isAnswered: boolean;
  /** Why it is not answered yet, when the question alone doesn't say (a day that has passed, an amount over a limit). */
  blocker?: string | null;
  /** Nearly always right as it starts: shown folded and never asked. */
  isPreAnswered?: boolean;
  /** Its control, drawn only while it is the open question. `moveOn` closes it without a Next: call it from a pick that answers the whole question (one pill, nothing else left to fill). */
  render: (controls: QuestionControls) => ReactNode;
}

interface UseQuestionFlowOptions {
  steps: QuestionStep[];
  /** Opens on every answer folded, for a form that changes something already saved. */
  startFolded?: boolean;
  /** Opens on the first unanswered question with every answered one folded above it, for a form given back its unsaved answers. */
  foldAnswered?: boolean;
  /** A question to open first even though it is answered. */
  initialOpenId?: string | null;
  /** Runs as the person moves on from a question, before the next one opens (to prefill it). */
  onAdvance?: (fromId: string) => void;
}

/** Which question is open in a one-question-at-a-time form, the moves between them, and whether every answer has been seen once. After that the form is only rows, and a reopened question is `reopenedId`. */
export function useQuestionFlow({
  steps,
  startFolded = false,
  foldAnswered = false,
  initialOpenId = null,
  onAdvance,
}: UseQuestionFlowOptions) {
  const [passed, setPassed] = useState<ReadonlySet<string>>(() => {
    if (startFolded) return new Set(steps.map((step) => step.id));
    if (foldAnswered) {
      return new Set(
        steps.filter((step) => step.isAnswered).map((step) => step.id),
      );
    }
    return new Set<string>();
  });
  const [openId, setOpenId] = useState<string | null>(initialOpenId);
  const [hasReviewed, setHasReviewed] = useState(startFolded);
  const [movedOn, setMovedOn] = useState<readonly string[]>([]);
  const [isReopenedWhileAsking, setIsReopenedWhileAsking] = useState(false);

  const isFoldedIn = (step: QuestionStep, done: ReadonlySet<string>) =>
    step.isAnswered && (step.isPreAnswered === true || done.has(step.id));
  const chosen =
    openId === null ? null : (steps.find((step) => step.id === openId) ?? null);
  const open =
    chosen ?? steps.find((step) => !isFoldedIn(step, passed)) ?? null;

  const moveOnFrom = (id: string) => {
    onAdvance?.(id);
    const done = new Set([...passed, id]);
    setPassed(done);
    setMovedOn((list) => [...list.filter((other) => other !== id), id]);
    setIsReopenedWhileAsking(false);
    // Review is not latched here: a pick can add questions that reach the steps only on the next render.
    setOpenId(null);
  };

  const asked = steps.filter(
    (step) => !(step.isPreAnswered === true && step.isAnswered),
  );
  const previousId =
    open === null || hasReviewed
      ? null
      : (asked[asked.findIndex((step) => step.id === open.id) - 1]?.id ?? null);

  const lastAskedId = asked[asked.length - 1]?.id ?? null;
  const unpass = (id: string) =>
    setPassed(new Set([...passed].filter((passedId) => passedId !== id)));
  const backFromReview = () => {
    if (lastAskedId === null) return;
    unpass(lastAskedId);
    setMovedOn((list) => list.filter((other) => other !== lastAskedId));
    setHasReviewed(false);
    setOpenId(null);
  };

  const advance = () => {
    if (open === null || !open.isAnswered) return;
    moveOnFrom(open.id);
  };

  const result = {
    steps,
    open,
    isReview: open === null,
    // An answer that pre-answers a later question reaches the steps after `moveOnFrom` ran, so nothing open also means reviewed.
    /** Every answer has been seen once: from here the form's own primary (Add, Save) is offered and reopened answers keep the rest folded around them. */
    hasReviewed: hasReviewed || open === null,
    blocker: open !== null && !open.isAnswered ? (open.blocker ?? null) : null,
    reopen: (id: string) => {
      if (open === null) setHasReviewed(true);
      else if (!hasReviewed) setIsReopenedWhileAsking(true);
      setOpenId(id);
    },
    /** The question the person reopened, which a reviewed form shows in its own sheet; null while none is. */
    reopenedId: openId,
    /** Closes a reopened question's sheet without moving on from it. */
    close: () => {
      setIsReopenedWhileAsking(false);
      setOpenId(null);
    },
    /** While asking, a question reopened from its row or Previous is one step of the back gesture, which returns to where the person was. */
    isReopenedWhileAsking:
      isReopenedWhileAsking && !hasReviewed && open !== null,
    advance,
    /** Steps back to the question before the open one and asks it again, so moving on walks through the ones after it once more; from the review it asks the last question again; `null` on the first question or while a reopened question's sheet is open. */
    back:
      open === null
        ? lastAskedId === null
          ? null
          : backFromReview
        : previousId === null
          ? null
          : () => {
              unpass(previousId);
              setMovedOn((list) =>
                list.filter((other) => other !== previousId),
              );
              setOpenId(null);
            },
    /** The questions moved on from since the form opened, oldest first: while asking, each is one step of the back gesture. */
    movedOn: hasReviewed || open === null ? [] : movedOn,
    /** Reopens a question moved on from, as the back gesture does. */
    stepBackTo: (id: string) => {
      setPassed((done) => new Set([...done].filter((other) => other !== id)));
      setMovedOn((list) => list.filter((other) => other !== id));
      setIsReopenedWhileAsking(false);
      setOpenId(null);
    },
    /** Moves on from a question its pick has just answered, before that answer has reached the steps. */
    moveOnFrom,
  };
  return result;
}

export type QuestionFlowState = ReturnType<typeof useQuestionFlow>;
