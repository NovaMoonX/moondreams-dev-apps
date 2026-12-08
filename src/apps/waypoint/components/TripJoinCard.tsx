import type { ReactNode } from 'react';

import { Map as MapIcon } from 'lucide-react';

interface TripJoinCardProps {
  /** Null while the name is still being read. */
  title: string | null;
  /** One quiet line under the name, such as who sent the invitation. */
  meta?: ReactNode;
}

/** The trip someone is about to join, drawn as one card: a cover band and its name. */
function TripJoinCard({ title, meta }: TripJoinCardProps) {
  return (
    <div className='border-border bg-card overflow-hidden rounded-2xl border'>
      <div
        className='bg-primary/10 text-primary flex h-28 items-center justify-center'
        aria-hidden='true'
      >
        <MapIcon className='size-8' />
      </div>
      <div className='space-y-0.5 px-4 py-3'>
        <p className='text-lg font-semibold text-pretty break-words'>
          {title ?? 'A trip'}
        </p>
        {meta && <p className='text-muted-foreground text-sm'>{meta}</p>}
      </div>
    </div>
  );
}

export default TripJoinCard;
