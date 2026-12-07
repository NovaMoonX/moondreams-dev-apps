import { TriangleAlert } from 'lucide-react';

/** The one mark a list row carries when a shown figure leaves an ingredient out. */
function NutritionGapIcon() {
  return (
    <TriangleAlert
      role='img'
      aria-label='Some ingredients have no nutrition yet'
      className='text-warning size-3.5 shrink-0'
    />
  );
}

export default NutritionGapIcon;
