import type { ReactNode } from 'react';

import { useAppSelector } from '@/store';
import BankLogo from '@apps/runway/components/BankLogo';

interface BankDotProps {
  name: string;
  linkId: string | null;
  /** Drawn in place of the bank's first letter when there is no logo. */
  fallback?: ReactNode;
}

/** A bank's logo as a 20px disc for a pill or a small line, its first letter when there is none. */
function BankDot({ name, linkId, fallback }: BankDotProps) {
  const link = useAppSelector((state) =>
    linkId === null
      ? null
      : (state.runway.links.find((entry) => entry.id === linkId) ?? null),
  );
  return (
    // Bank logos are drawn for a white ground, so the disc stays white in dark mode.
    <BankLogo
      link={link}
      name={name}
      className='border-border size-5 shrink-0 rounded-full border p-px'
      fallback={
        fallback ?? (
          <span
            className='bg-muted text-muted-foreground grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-semibold'
            aria-hidden='true'
          >
            {name.charAt(0).toUpperCase()}
          </span>
        )
      }
    />
  );
}

export default BankDot;
