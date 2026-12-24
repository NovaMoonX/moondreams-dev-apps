import { useRef, useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { FirebaseError } from 'firebase/app';
import { LoaderCircle } from 'lucide-react';

import AiChangeNotice from '@/components/AiChangeNotice';
import { ClaudeMark } from '@/components/BrandMarks';
import DebugDetails from '@/components/DebugDetails';
import FormSection from '@/components/FormSection';
import { useWaitUntilShown } from '@/hooks/useWaitUntilShown';
import { watchWriteLanded } from '@/lib/firebase/syncWatchdog';
import { store, useAppDispatch } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import RecipeCareSection from '@apps/pinch/components/recipes/RecipeCareSection';
import { fillRecipeCare } from '@apps/pinch/lib/fillRecipeCare';
import { undoRecipeChange } from '@apps/pinch/store/actions/recipeActions';
import type { Recipe } from '@apps/pinch/types';
import {
  getRecipeCare,
  isCareComplete,
  toCare,
} from '@apps/pinch/utils/recipeCare';

interface FillFailure {
  text: string;
  detail: string;
}

const FAILURE_TEXTS: Record<string, string> = {
  'functions/resource-exhausted':
    'Claude has helped a lot today. Try again tomorrow.',
  'functions/unavailable':
    "Claude couldn't answer just now. Try again in a bit.",
  'functions/not-found': 'This recipe was deleted or put in the archive.',
};

const CONNECTION_TEXT =
  "We couldn't fill this in. Check your connection and try again.";

const toFailure = (error: unknown): FillFailure => {
  const code = error instanceof FirebaseError ? error.code : null;
  const message = error instanceof Error ? error.message : String(error);

  return {
    text: (navigator.onLine && FAILURE_TEXTS[code ?? '']) || CONNECTION_TEXT,
    detail: code === null ? message : `${code}: ${message}`,
  };
};

interface RecipeCareFillProps {
  uid: string;
  recipe: Recipe;
}

/** The "Keeping it" section of a saved recipe: what it says, the offer to have Claude fill in what it lacks, and Undo right after. */
function RecipeCareFill({ uid, recipe }: RecipeCareFillProps) {
  const [isWorking, setIsWorking] = useState(false);
  const [failure, setFailure] = useState<FillFailure | null>(null);
  const [filled, setFilled] = useState<{
    care: string;
    hasChanged: boolean;
    noteId: string | null;
  } | null>(null);
  const dispatch = useAppDispatch();
  const isRunning = useRef(false);
  const waitUntilShown = useWaitUntilShown(recipe);
  const care = getRecipeCare(recipe);
  const isComplete = isCareComplete(care);
  const isJustFilled = filled !== null && JSON.stringify(care) === filled.care;

  const handleFill = async () => {
    if (isRunning.current) return;
    isRunning.current = true;
    setIsWorking(true);
    setFailure(null);
    setFilled(null);
    try {
      const before = JSON.stringify(care);
      const answer = await fillRecipeCare(recipe.id);
      const shown = JSON.stringify(toCare(answer.care));
      if (shown !== before) {
        const isShown = (current: Recipe | undefined) =>
          current !== undefined &&
          JSON.stringify(getRecipeCare(current)) === shown;
        void watchWriteLanded({
          feature: 'Pinch',
          what: 'how a recipe keeps',
          hasLanded: () =>
            isShown(
              store
                .getState()
                .pinch.recipes.items.find(({ id }) => id === recipe.id),
            ),
        });
        await waitUntilShown(isShown);
      }
      setFilled({
        care: shown,
        hasChanged: shown !== before,
        noteId: answer.noteId,
      });
    } catch (error) {
      console.error('Failed to fill in how a recipe keeps', error);
      setFailure(toFailure(error));
    }
    isRunning.current = false;
    setIsWorking(false);
  };

  const handleUndo = async (noteId: string) => {
    if (isRunning.current) return;
    isRunning.current = true;
    setFailure(null);
    try {
      await dispatch(
        undoRecipeChange({ uid, recipeId: recipe.id, noteIds: [noteId] }),
      ).unwrap();
      setFilled(null);
    } catch (error) {
      setFailure({
        text: getErrorMessage(error, "Couldn't undo that just now."),
        detail: error instanceof Error ? error.message : String(error),
      });
    }
    isRunning.current = false;
  };

  const idleLabel = care
    ? 'Fill in the rest with Claude'
    : 'Fill in with Claude';

  const statusLines = (
    <>
      <p className='sr-only' role='status'>
        {isWorking && 'Claude is filling it in'}
      </p>
      {failure && (
        <>
          <p className='text-destructive text-xs' role='alert'>
            {failure.text}
          </p>
          <DebugDetails
            message={failure.detail}
            facts={[`Recipe: ${recipe.id}`]}
          />
        </>
      )}
    </>
  );

  const button = (
    <Button
      type='button'
      variant='secondary'
      size='sm'
      className="relative min-w-48 after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-['']"
      onClick={() => void handleFill()}
    >
      {isWorking ? (
        <LoaderCircle
          className='mr-2 size-4 motion-safe:animate-spin'
          aria-hidden='true'
        />
      ) : (
        <ClaudeMark className='mr-2 size-4' />
      )}
      {isWorking ? 'Filling it in…' : idleLabel}
    </Button>
  );

  const { noteId = null } = filled ?? {};
  const justFilled = isJustFilled && (
    <AiChangeNotice
      who='Claude'
      summary={
        filled.hasChanged
          ? 'filled in what was missing'
          : care
            ? "couldn't work out the rest"
            : "couldn't work this out"
      }
      reply={isComplete ? null : 'Edit the recipe to add what it left out.'}
      removed={[]}
      onUndo={noteId === null ? undefined : () => void handleUndo(noteId)}
    />
  );

  if (care) {
    return (
      <RecipeCareSection care={care}>
        {(justFilled || failure || !isComplete) && (
          <div className='space-y-2 pt-2'>
            {justFilled}
            {!isComplete && !justFilled && button}
            {statusLines}
          </div>
        )}
      </RecipeCareSection>
    );
  }

  return (
    <FormSection title='Keeping it'>
      <div className='space-y-2'>
        <p className='text-muted-foreground text-sm text-pretty'>
          Not filled in yet. Claude can work it out from the ingredients and
          steps.
        </p>
        {button}
        {justFilled}
        {statusLines}
      </div>
    </FormSection>
  );
}

export default RecipeCareFill;
