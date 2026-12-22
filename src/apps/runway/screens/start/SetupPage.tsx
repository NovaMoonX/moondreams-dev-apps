import { type ReactNode } from 'react';

interface SetupPageProps {
  title: string;
  count?: string;
  children?: ReactNode;
  footer?: ReactNode;
}

function SetupPage({ title, count, children, footer }: SetupPageProps) {
  return (
    <div className='flex flex-1 flex-col'>
      <div className='flex items-start justify-between gap-3 pt-3 pb-4'>
        <h1 className='min-w-0 text-2xl font-semibold text-balance wrap-anywhere'>
          {title}
        </h1>
        {count && (
          <span className='text-muted-foreground shrink-0 pt-1.5 text-sm tabular-nums'>
            {count}
          </span>
        )}
      </div>
      <div className='flex flex-1 flex-col gap-4'>{children}</div>
      {footer && (
        <div className='bg-background sticky bottom-0 z-10 mt-auto flex flex-col gap-2 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]'>
          {footer}
        </div>
      )}
    </div>
  );
}

export default SetupPage;
