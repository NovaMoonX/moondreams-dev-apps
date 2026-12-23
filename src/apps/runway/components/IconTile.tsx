import type { ReactNode } from 'react';

/** A bordered tile holding one icon, for a row that has no badge or logo of its own. */
function IconTile({ children }: { children: ReactNode }) {
  return (
    <span
      className='border-border bg-accent text-foreground grid size-10 shrink-0 place-items-center rounded-xl border [&_svg]:size-5'
      aria-hidden='true'
    >
      {children}
    </span>
  );
}

export default IconTile;
