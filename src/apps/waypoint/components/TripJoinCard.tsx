import type { ReactNode } from 'react';

import { Map as MapIcon } from 'lucide-react';

interface TripJoinCardProps {
  /** Null while the name is still being read. */
  title: string | null;
  /** One quiet line under the name, such as who sent the invitation. */
  meta?: ReactNode;
}

/** The trip someone is about to join, drawn as one card: a mark and its name. */
function TripJoinCard({ title, meta }: TripJoinCardProps) {
  return (
    <div className='border-border bg-card flex items-center gap-3 rounded-2xl border p-4'>
      <span
        className='bg-primary/10 text-primary flex size-12 shrink-0 items-center justify-center rounded-xl'
        aria-hidden='true'
      >
        <MapIcon className='size-6' />
      </span>
      <div className='min-w-0 flex-1 space-y-0.5'>
        <p className='text-lg font-semibold text-pretty break-words'>
          {title ?? 'A trip'}
        </p>
        {meta && <p className='text-muted-foreground text-sm'>{meta}</p>}
      </div>
    </div>
  );
}

export default TripJoinCard;
