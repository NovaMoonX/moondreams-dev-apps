import {
  useContext,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { useActionModal, useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { DropdownMenuFactories } from '@moondreamsdev/dreamer-ui/components';
import { X } from 'lucide-react';

import EllipsisDropdown from '@/components/EllipsisDropdown';
import HeaderIconButton from '@/components/HeaderIconButton';
import InlineNotice from '@/components/InlineNotice';
import { SubviewBackButton } from '@/components/Subview';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import ValuesHiddenProvider from '@/components/ValuesHiddenProvider';
import { useAuth } from '@/hooks/useAuth';
import { useBackStep } from '@/hooks/useBackHistory';
import { useIsGateOpen } from '@/hooks/useFeatureGates';
import {
  getValuesHiddenKey,
  hasValuesChoice,
  ValuesHiddenKeyContext,
} from '@/hooks/useValuesHidden';
import { useAppSelector } from '@/store';
import Loading from '@/ui/Loading';
import { LINK_BANKS_GATE_ID, SETUP_FLOW_WORDS } from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import AmountPage from '@apps/runway/screens/start/AmountPage';
import BankPage from '@apps/runway/screens/start/BankPage';
import type { BudgetGuards } from '@apps/runway/screens/start/BudgetStart';
import BudgetPage from '@apps/runway/screens/start/BudgetPage';
import FirstPage from '@apps/runway/screens/start/FirstPage';
import HavePage from '@apps/runway/screens/start/HavePage';
import PaycheckPage from '@apps/runway/screens/start/PaycheckPage';
import PaydayPage from '@apps/runway/screens/start/PaydayPage';
import PayKindPage from '@apps/runway/screens/start/PayKindPage';
import PayPage from '@apps/runway/screens/start/PayPage';
import TrackPage from '@apps/runway/screens/start/TrackPage';
import UsePage from '@apps/runway/screens/start/UsePage';
import WaitingAnswersPage from '@apps/runway/screens/start/WaitingAnswersPage';
import WelcomePage from '@apps/runway/screens/start/WelcomePage';
import { DraftPlanNotReady } from '@apps/runway/store/actions/draftActions';
import {
  SetupPartialWrite,
  commitSetup,
} from '@apps/runway/store/actions/setupActions';
import {
  EMPTY_SETUP_ANSWERS,
  SETUP_SECTION_COUNT,
  dropUnusedWay,
  getNextStep,
  getPreviousStep,
  getResumeStep,
  getAskedPicks,
  getSection,
  getSetupSteps,
  isPickReady,
  setLevel,
  setPayKind,
  setStep,
  setWay,
  withCarried,
  type SetupAnswers,
  type SetupPick,
  type SetupStep,
} from '@apps/runway/utils/setupAnswers';
import {
  noteSetupSignIn,
  takeSetupSignIn,
  useSetupAnswers,
} from '@apps/runway/utils/setupStore';

const { option } = DropdownMenuFactories;

const hasCarried = ({ carried }: SetupAnswers) =>
  Object.values(carried).some((list) => list.length > 0);

interface SetupViewProps {
  answers: SetupAnswers;
  save: (next: SetupAnswers) => void;
  clear: () => void;
  isLoading: boolean;
  onClosePreview: (() => void) | null;
  onHold: () => void;
  onDone: () => void;
}

function SetupView({
  answers,
  save,
  clear,
  isLoading,
  onClosePreview,
  onHold,
  onDone,
}: SetupViewProps) {
  const { user, signInWithGoogle } = useAuth();
  const uid = user?.uid ?? null;
  const canLink = useIsGateOpen('runway', LINK_BANKS_GATE_ID);
  // A closed switch only means something once it has been read for this account.
  const isGatesRead = useAppSelector(
    (state) =>
      state.user.currentUser?.uid === uid &&
      state.featureGates.byApp.runway !== undefined &&
      !state.featureGates.hasFailedByApp.runway,
  );
  const [isLinkLost, setIsLinkLost] = useState(false);
  const { confirm } = useActionModal();
  const { addToast } = useToast();
  const [isFromPaycheck, setIsFromPaycheck] = useState(false);
  const [isAtWelcome, setIsAtWelcome] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const guardsRef = useRef<BudgetGuards | null>(null);
  const isPreview = onClosePreview !== null;
  // Once any of it is in the plan, an edit made here would never reach the plan.
  const isLocked =
    !isPreview &&
    (isSaving ||
      answers.committedAt !== null ||
      answers.commitStartedAt !== null);
  const today = todayAsUtcDate();

  const context = { canLink, isSignedIn: uid !== null };
  const steps = getSetupSteps(answers, context);
  const asked = getAskedPicks(answers);
  const pick =
    answers.picks.find((entry) => entry.id === answers.openPickId) ??
    asked.find((entry) => !entry.isSkipped && !isPickReady(entry)) ??
    asked[0];
  const getStep = (): SetupStep => {
    if (answers.step === 'welcome') {
      return isAtWelcome || answers.way === null
        ? 'welcome'
        : getResumeStep(answers, context);
    }
    if (answers.step === 'amounts' && pick) return 'amounts';
    return steps.includes(answers.step)
      ? answers.step
      : getResumeStep(setStep(answers, 'welcome'), context);
  };
  const step = getStep();

  const moveTo = (to: SetupStep, next = answers) => {
    setNotice(null);
    setIsLinkLost(false);
    setIsAtWelcome(to === 'welcome');
    save(setStep(next, to));
    window.scrollTo({ top: 0 });
  };
  const forward = (next = answers, from: SetupStep = step) => {
    const to = getNextStep(next, context, from);
    if (to === null) return;
    if (to === 'amounts') {
      if (getAskedPicks(next).length === 0) return forward(next, 'amounts');
      return moveTo(to, { ...next, openPickId: null });
    }
    moveTo(to, next);
  };
  const returnToPaycheck = (next = answers) => {
    setIsFromPaycheck(false);
    moveTo('paycheck', next);
  };
  const nextAmount = (next = answers) => {
    if (isFromPaycheck) return returnToPaycheck(next);
    const list = getAskedPicks(next);
    const after = list[list.findIndex(({ id }) => id === pick?.id) + 1];
    if (!after) return forward(next, 'amounts');
    moveTo('amounts', { ...next, openPickId: after.id });
  };
  const back = (from: SetupStep = step) => {
    if (isLocked) return;
    if (from === 'amounts') {
      if (isFromPaycheck) return returnToPaycheck();
      const before = asked[asked.findIndex(({ id }) => id === pick?.id) - 1];
      if (before)
        return moveTo('amounts', { ...answers, openPickId: before.id });
    }
    const to = getPreviousStep(answers, context, from);
    if (to === null) return;
    // The reading itself is gone by now, so its page would open empty.
    if (to === 'budget' && hasCarried(answers)) return moveTo('welcome');
    if (to === 'amounts') {
      const last = asked.at(-1);
      if (!last) return back('amounts');
      return moveTo(to, { ...answers, openPickId: last.id });
    }
    moveTo(to, to === 'welcome' ? dropUnusedWay(answers) : answers);
  };
  const openPick = (target: SetupPick) => {
    if (isLocked) return;
    setIsFromPaycheck(true);
    moveTo('amounts', { ...answers, openPickId: target.id });
  };

  const startOver = async () => {
    const isConfirmed = await confirm({
      title: SETUP_FLOW_WORDS.startOverTitle,
      message: SETUP_FLOW_WORDS.startOverMessage,
      confirmText: SETUP_FLOW_WORDS.startOver,
      destructive: true,
    });
    if (!isConfirmed) return;
    setIsFromPaycheck(false);
    setIsAtWelcome(true);
    clear();
  };

  const commit = async () => {
    if (isPreview) {
      addToast({ title: SETUP_FLOW_WORDS.previewDone, type: 'info' });
      if (answers.level === 'track') moveTo('track');
      return;
    }
    if (!uid) {
      noteSetupSignIn(true);
      void signInWithGoogle();
      return;
    }
    if (answers.committedAt !== null) return onDone();
    if (!navigator.onLine) {
      setNotice(SETUP_FLOW_WORDS.saveOffline);
      return;
    }
    setNotice(null);
    setIsSaving(true);
    onHold();
    try {
      const encryption = await getRunwayEncryption(uid);
      const result = await commitSetup(uid, encryption, answers, today);
      if (answers.level === 'link' && result.level === 'track') {
        addToast({ title: SETUP_FLOW_WORDS.trackInstead, type: 'info' });
      }
      if (result.unrecordedHoldings.length > 0) {
        addToast({
          title: SETUP_FLOW_WORDS.unrecorded(
            result.unrecordedHoldings.join(', '),
          ),
          type: 'warning',
        });
      }
      if (answers.level !== 'track') onDone();
    } catch (error) {
      console.error('The setup did not save', error);
      const getMessage = () => {
        if (error instanceof SetupPartialWrite)
          return SETUP_FLOW_WORDS.partlySaved;
        return error instanceof DraftPlanNotReady
          ? SETUP_FLOW_WORDS.notReady
          : SETUP_FLOW_WORDS.saveFailed;
      };
      setNotice(getMessage());
    } finally {
      setIsSaving(false);
    }
  };

  const keepAfterSignIn = useEffectEvent(() => {
    const isKeeping = takeSetupSignIn();
    if (isKeeping && step === 'paycheck') void commit();
  });
  const canKeep = !isPreview && !isLoading && uid !== null;
  useEffect(() => {
    if (!canKeep) return;
    const timer = setTimeout(keepAfterSignIn, 0);
    return () => clearTimeout(timer);
  }, [canKeep]);

  const isLinkClosed =
    !isPreview &&
    !isLoading &&
    !isLocked &&
    isGatesRead &&
    !canLink &&
    answers.level === 'link' &&
    answers.payAccountId === null;
  const switchToTrack = useEffectEvent(() => {
    setIsLinkLost(true);
    save(setLevel(answers, 'track'));
  });
  useEffect(() => {
    if (!isLinkClosed) return;
    const timer = setTimeout(switchToTrack, 0);
    return () => clearTimeout(timer);
  }, [isLinkClosed]);

  // Signed in, the budget reading keeps its own back steps.
  useBackStep(
    !isLocked && step !== 'welcome' && (step !== 'budget' || uid === null),
    back,
    { keepsPlace: true },
  );

  if (isLoading) return <Loading />;

  const getPaycheckLabel = () => {
    if (!isPreview && uid === null) return SETUP_FLOW_WORDS.signInKeep;
    return answers.committedAt !== null
      ? SETUP_FLOW_WORDS.goHome
      : SETUP_FLOW_WORDS.looksGood;
  };

  const renderPage = () => {
    switch (step) {
      case 'welcome':
        return (
          <WelcomePage
            resumeAt={
              answers.way === null ? null : getResumeStep(answers, context)
            }
            onResume={() => moveTo(getResumeStep(answers, context))}
            onStartOver={() => void startOver()}
            onPick={(way) => forward(setWay(answers, way))}
            onSignIn={
              uid === null && !isPreview ? () => void signInWithGoogle() : null
            }
          />
        );
      case 'budget':
        return (
          <BudgetPage
            isSignedIn={uid !== null}
            guardsRef={guardsRef}
            onAdd={(carried) => forward(withCarried(answers, carried))}
            onBack={(hasInput) => (hasInput ? moveTo('welcome') : back())}
            onExit={() => moveTo('welcome', dropUnusedWay(answers))}
            onQuestions={() => forward(setWay(answers, 'questions'))}
          />
        );
      case 'use':
        return (
          <UsePage
            value={answers.level}
            isLinkOffered={canLink || uid === null}
            onPick={(level) => forward(setLevel(answers, level))}
          />
        );
      case 'bank':
        return (
          <BankPage
            answers={answers}
            isPreview={isPreview}
            onNext={(next) => forward(next)}
          />
        );
      case 'payKind':
        return (
          <PayKindPage
            value={answers.payKind}
            onPick={(kind) => forward(setPayKind(answers, kind))}
          />
        );
      case 'pay':
        return (
          <PayPage
            key={answers.payKind}
            answers={answers}
            onChange={save}
            onNext={() => forward()}
          />
        );
      case 'payday':
        return (
          <PaydayPage
            answers={answers}
            onChange={save}
            onNext={() => forward()}
          />
        );
      case 'first':
        return (
          <FirstPage
            answers={answers}
            onChange={save}
            onNext={() => forward()}
          />
        );
      case 'amounts':
        return pick ? (
          <AmountPage
            key={pick.id}
            answers={answers}
            pick={pick}
            at={asked.findIndex(({ id }) => id === pick.id) + 1}
            total={asked.length}
            isCounted={!isFromPaycheck}
            // Pins the page to this pick: once ready it is no longer the first one still to answer.
            onChange={(next) => save({ ...next, openPickId: pick.id })}
            onNext={nextAmount}
          />
        ) : null;
      case 'have':
        return (
          <HavePage
            answers={answers}
            onChange={save}
            onNext={(next) => forward(next)}
          />
        );
      case 'paycheck':
        return (
          <PaycheckPage
            answers={answers}
            today={today}
            notice={notice}
            primary={{
              label: getPaycheckLabel(),
              isBusy: isSaving,
              onClick: () => void commit(),
            }}
            onOpenPick={isLocked ? null : openPick}
            onAddPay={() =>
              moveTo(answers.payKind === null ? 'payKind' : 'pay')
            }
          />
        );
      case 'track':
        return (
          <TrackPage
            onPreview={
              isPreview
                ? () =>
                    addToast({
                      title: SETUP_FLOW_WORDS.previewDone,
                      type: 'info',
                    })
                : null
            }
            onHome={onDone}
          />
        );
    }
  };

  const section = getSection(step) + 1;

  return (
    <div
      className={join(
        'flex flex-col',
        isPreview ? 'flex-1 px-4 pt-3' : 'page pb-0!',
      )}
    >
      <div className='mx-auto flex w-full max-w-xl flex-1 flex-col'>
        <div className='flex min-h-10 items-center gap-2'>
          {/* Both ends keep their width, so the bar is the same length on every step. */}
          <div className='w-8 shrink-0'>
            {step !== 'welcome' && !isLocked && (
              <SubviewBackButton
                label={SETUP_FLOW_WORDS.back}
                onClick={() => {
                  if (step === 'budget' && guardsRef.current)
                    return guardsRef.current.back();
                  back();
                }}
              />
            )}
          </div>
          {step === 'welcome' ? (
            <div className='flex-1' />
          ) : (
            <div
              className='flex min-w-0 flex-1 gap-1.5'
              role='progressbar'
              aria-label={SETUP_FLOW_WORDS.progress(
                section,
                SETUP_SECTION_COUNT,
              )}
              aria-valuemin={1}
              aria-valuemax={SETUP_SECTION_COUNT}
              aria-valuenow={section}
            >
              {Array.from({ length: SETUP_SECTION_COUNT }, (_, index) => (
                <span
                  key={index}
                  className={join(
                    'h-1 flex-1 rounded-full',
                    index < section ? 'bg-primary' : 'bg-border',
                  )}
                />
              ))}
            </div>
          )}
          <div
            className={join(
              'flex shrink-0 items-center gap-3',
              isLocked && step !== 'track' ? 'justify-start' : 'justify-end',
              onClosePreview ? 'w-28' : 'w-18',
            )}
          >
            <ValuesEyeButton />
            {step !== 'welcome' &&
              step !== 'track' &&
              !isLocked &&
              answers.way !== null && (
                <EllipsisDropdown
                  ariaLabel={SETUP_FLOW_WORDS.more}
                  className="relative before:absolute before:-inset-1 before:content-['']"
                  items={[
                    option({
                      label: SETUP_FLOW_WORDS.startOver,
                      value: 'startOver',
                    }),
                  ]}
                  onItemSelect={() => void startOver()}
                />
              )}
            {onClosePreview && (
              <HeaderIconButton
                label='Close'
                icon={<X />}
                onClick={onClosePreview}
              />
            )}
          </div>
        </div>
        {isLinkLost && (
          <div role='status' className='pt-3'>
            <InlineNotice tone='info'>
              {SETUP_FLOW_WORDS.linkNotOpen}
            </InlineNotice>
          </div>
        )}
        {renderPage()}
      </div>
    </div>
  );
}

const isHiddenSignedOut = () =>
  ['runway-setup', 'runway'].some((scopeId) => {
    try {
      const key = getValuesHiddenKey(scopeId, null);
      const stored = window.localStorage.getItem(key);
      return stored !== null && stored !== 'shown';
    } catch {
      return false;
    }
  });

/** The person is typing these amounts, so they show unless the eye was already used here; the setup's own choice never opens the rest of the app. */
function SetupAmounts({ children }: { children: ReactNode }) {
  const appKey = useContext(ValuesHiddenKeyContext);
  if (hasValuesChoice(appKey)) return children;
  return (
    <ValuesHiddenProvider
      scopeId='runway-setup'
      // Amounts hidden before signing in stay hidden under the account's own key.
      isShownAtFirst={!isHiddenSignedOut()}
    >
      {children}
    </ValuesHiddenProvider>
  );
}

interface SetupFlowProps {
  /** Keeps the setup on screen while it saves, though the plan is no longer new. */
  onHold: () => void;
  onDone: () => void;
}

function SetupFlow({ onHold, onDone }: SetupFlowProps) {
  const { answers, save, clear, status, waiting } = useSetupAnswers();
  if (waiting !== null) return <WaitingAnswersPage waiting={waiting} />;
  return (
    <SetupAmounts>
      <SetupView
        answers={answers}
        save={save}
        clear={clear}
        isLoading={status === 'loading'}
        onClosePreview={null}
        onHold={onHold}
        onDone={onDone}
      />
    </SetupAmounts>
  );
}

export function SetupPreview({ onClose }: { onClose: () => void }) {
  const [answers, setAnswers] = useState(EMPTY_SETUP_ANSWERS);
  return (
    <SetupAmounts>
      <SetupView
        answers={answers}
        save={setAnswers}
        clear={() => setAnswers(EMPTY_SETUP_ANSWERS)}
        isLoading={false}
        onClosePreview={onClose}
        onHold={() => {}}
        onDone={onClose}
      />
    </SetupAmounts>
  );
}

export default SetupFlow;
