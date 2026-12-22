import { type ReactNode, useEffect, useRef } from 'react';

interface SetupPageProps {
  title: string;
  count?: string;
  children?: ReactNode;
  footer?: ReactNode;
}

function SetupPage({ title, count, children, footer }: SetupPageProps) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  // The control that led here is gone, so a screen reader hears the new page.
  useEffect(() => {
    if (document.activeElement === document.body)
      titleRef.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div className='flex flex-1 flex-col sm:flex-none'>
      <div className='flex items-start justify-between gap-3 pt-3 pb-4'>
        <h1
          ref={titleRef}
          tabIndex={-1}
          className='min-w-0 text-2xl font-semibold text-balance wrap-anywhere outline-none'
        >
          {title}
        </h1>
        {count && (
          <span className='text-muted-foreground shrink-0 pt-1.5 text-sm tabular-nums'>
            {count}
          </span>
        )}
      </div>
      <div className='flex flex-1 flex-col gap-4 sm:flex-none'>{children}</div>
      {footer && (
        <div className="bg-background before:from-background sticky bottom-0 z-10 mt-auto flex flex-col gap-2 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-6 before:bg-linear-to-t before:to-transparent before:content-[''] sm:mt-3">
          {footer}
        </div>
      )}
    </div>
  );
}

export default SetupPage;
