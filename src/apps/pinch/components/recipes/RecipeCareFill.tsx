import { useRef, useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { FirebaseError } from 'firebase/app';
import { LoaderCircle } from 'lucide-react';

import DebugDetails from '@/components/DebugDetails';
import FormSection from '@/components/FormSection';
import { useWaitUntilShown } from '@/hooks/useWaitUntilShown';
import RecipeCareSection from '@apps/pinch/components/recipes/RecipeCareSection';
import { fillRecipeCare } from '@apps/pinch/lib/fillRecipeCare';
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

const toFailure = (error: unknown): FillFailure => {
  const code = error instanceof FirebaseError ? error.code : null;
  const message = error instanceof Error ? error.message : String(error);

  return {
    text:
      code === 'functions/resource-exhausted'
        ? 'Claude has helped a lot today. Try again tomorrow.'
        : "We couldn't fill this in. Check your connection and try again.",
    detail: code === null ? message : `${code}: ${message}`,
  };
};

interface RecipeCareFillProps {
  recipe: Recipe;
}

/** The "Keeping it" section of a recipe that lacks some keeping details, with the offer to have Claude fill them in. */
function RecipeCareFill({ recipe }: RecipeCareFillProps) {
  const [isWorking, setIsWorking] = useState(false);
  const [failure, setFailure] = useState<FillFailure | null>(null);
  const [isPartlyFilled, setIsPartlyFilled] = useState(false);
  const isRunning = useRef(false);
  const waitUntilShown = useWaitUntilShown(recipe);
  const care = getRecipeCare(recipe);

  const handleFill = async () => {
    if (isRunning.current) return;
    isRunning.current = true;
    setIsWorking(true);
    setFailure(null);
    setIsPartlyFilled(false);
    try {
      const answer = toCare(await fillRecipeCare(recipe.id));
      const filled = JSON.stringify(answer);
      await waitUntilShown(
        (current) => JSON.stringify(getRecipeCare(current)) === filled,
      );
      setIsPartlyFilled(!isCareComplete(answer));
    } catch (error) {
      console.error('Failed to fill in how a recipe keeps', error);
      setFailure(toFailure(error));
    }
    isRunning.current = false;
    setIsWorking(false);
  };

  const idleLabel = care
    ? 'Fill in the rest with Claude'
    : 'Fill in with Claude';

  const offer = (
    <div className='space-y-2'>
      <p className='text-muted-foreground text-xs text-pretty'>
        Claude works it out from the ingredients and steps. You can change it
        after.
      </p>
      <Button
        type='button'
        variant='secondary'
        size={care ? 'sm' : undefined}
        className={join(
          care
            ? "relative min-w-44 after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-['']"
            : 'min-w-40',
        )}
        aria-disabled={isWorking}
        onClick={() => void handleFill()}
      >
        {isWorking && (
          <LoaderCircle
            className='mr-2 size-4 motion-safe:animate-spin'
            aria-hidden='true'
          />
        )}
        {isWorking ? 'Filling it in…' : idleLabel}
      </Button>
      {isPartlyFilled && (
        <p className='text-muted-foreground text-xs text-pretty' role='status'>
          Claude couldn&apos;t work out everything. Edit the recipe to add the
          rest.
        </p>
      )}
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
    </div>
  );

  if (care) {
    return (
      <RecipeCareSection care={care}>
        <div className='pt-2'>{offer}</div>
      </RecipeCareSection>
    );
  }

  return (
    <FormSection title='Keeping it'>
      <div className='space-y-2'>
        <p className='text-sm'>We don&apos;t know how this one keeps yet.</p>
        {offer}
      </div>
    </FormSection>
  );
}

export default RecipeCareFill;
