import type { ReactNode } from 'react';

import WaybiLayout from './WaybiLayout';

/** A reading page (the privacy policy, account deletion): one column, a title, an intro and sections. */
export function WaybiDoc({
  title,
  intro,
  children,
}: {
  title: string;
  intro: ReactNode;
  children: ReactNode;
}) {
  return (
    <WaybiLayout>
      <article className='mx-auto flex max-w-[46rem] flex-col gap-8 px-5 pt-6 pb-10 text-[17px] leading-relaxed'>
        <div className='flex flex-col gap-3'>
          <h1 className='text-[40px] sm:text-[44px]'>{title}</h1>
          {intro}
        </div>
        {children}
      </article>
    </WaybiLayout>
  );
}

export function DocSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className='flex flex-col gap-2.5'>
      <h2 className='text-2xl'>{title}</h2>
      {children}
    </section>
  );
}

export function DocList({ children }: { children: ReactNode }) {
  return <ul className='flex list-disc flex-col gap-1.5 pl-6'>{children}</ul>;
}
