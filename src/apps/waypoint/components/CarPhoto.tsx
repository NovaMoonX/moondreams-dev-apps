import { join } from '@moondreamsdev/dreamer-ui/utils';
import { Car } from 'lucide-react';

import FallbackImage from '@/components/FallbackImage';
import type { CarSize } from '@apps/waypoint/types';
import { CAR_PHOTOS, CAR_SIZE_LABELS } from '@apps/waypoint/utils/rentalCar';

interface CarPhotoProps {
  size: CarSize;
  /** `md` is the 96 × 72 photo of a rental's details; `sm` fits beside a row's lines. */
  scale?: 'sm' | 'md';
  className?: string;
}

/** What that size of car looks like, small and quiet: an example, never the actual car. */
function CarPhoto({ size, scale = 'md', className }: CarPhotoProps) {
  const box =
    scale === 'md' ? 'h-[72px] w-24 rounded-xl' : 'h-12 w-16 rounded-lg';
  return (
    <FallbackImage
      src={CAR_PHOTOS[size]}
      alt={`A ${CAR_SIZE_LABELS[size].toLowerCase()} like this one`}
      loading='lazy'
      className={join(box, 'bg-muted shrink-0 object-cover', className)}
      fallback={
        <span
          className={join(
            box,
            'bg-muted text-muted-foreground flex shrink-0 items-center justify-center',
            className,
          )}
          aria-hidden='true'
        >
          <Car className='size-5' />
        </span>
      }
    />
  );
}

export default CarPhoto;
