import { TriangleAlert } from 'lucide-react';

import { join } from '@moondreamsdev/dreamer-ui/utils';

/** The one mark a list row carries when a shown figure leaves an ingredient out. */
function NutritionGapIcon() {
  return (
    <TriangleAlert
      role='img'
      aria-label='Some ingredients have no nutrition yet'
      className='text-warning mb-0.5 size-3.5 shrink-0'
    />
  );
}

/** The caption over a sheet's macro tiles, saying "so far" with the mark while an ingredient is left out. */
export function NutritionCaption({
  label,
  isPartial,
  className,
}: {
  label: string;
  isPartial: boolean;
  className?: string;
}) {
  return (
    <p
      className={join(
        'text-muted-foreground flex items-center gap-1.5 text-xs',
        className,
      )}
    >
      {isPartial ? `${label}, so far` : label}
      {isPartial && <NutritionGapIcon />}
    </p>
  );
}

export default NutritionGapIcon;
