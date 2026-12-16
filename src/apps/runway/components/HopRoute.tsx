import { ArrowRight } from 'lucide-react';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import { useAppSelector } from '@/store';
import BankLogo from '@apps/runway/components/BankLogo';
import type { OpenAccount } from '@apps/runway/types';

interface HopRouteProps {
  fromAccountId: string | null;
  fromName: string | null;
  toAccountId: string;
  toName: string;
  accounts: readonly OpenAccount[];
  /** From on one line, then the arrow and To on the next, at every width; a long name wraps to two lines. */
  isStacked?: boolean;
  /** With `isStacked`, the muted colour of a route that is only context. */
  isQuiet?: boolean;
}

function HopEnd({
  account,
  name,
  isClamped = false,
}: {
  account: OpenAccount | undefined;
  name: string;
  isClamped?: boolean;
}) {
  const link = useAppSelector((state) =>
    account?.linkId == null
      ? null
      : (state.runway.links.find((entry) => entry.id === account.linkId) ??
        null),
  );
  const letter = (
    <span className='bg-muted text-muted-foreground grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-semibold'>
      {name.charAt(0).toUpperCase()}
    </span>
  );
  return (
    <span className='flex max-w-full min-w-0 items-center gap-1.5'>
      {/* Bank logos are drawn for a white ground, so the disc stays white in dark mode. */}
      <BankLogo
        link={link}
        name={account?.institution ?? name}
        className='border-border size-5 shrink-0 rounded-full border p-px'
        fallback={letter}
      />
      <span className={isClamped ? 'line-clamp-2 min-w-0' : 'min-w-0 truncate'}>
        {name}
      </span>
    </span>
  );
}

/** A move between two of the person's accounts as a picture: each account's bank logo and name, an arrow between them; it wraps after the arrow rather than cutting a name. */
function HopRoute({
  fromAccountId,
  fromName,
  toAccountId,
  toName,
  accounts,
  isStacked = false,
  isQuiet = false,
}: HopRouteProps) {
  const find = (id: string | null) =>
    accounts.find((account) => account.id === id);
  if (isStacked) {
    return (
      <span
        className={join(
          'flex min-w-0 flex-col gap-1 text-[15px]',
          isQuiet ? 'text-muted-foreground' : 'text-foreground',
        )}
        aria-hidden='true'
      >
        {fromName !== null && (
          <HopEnd account={find(fromAccountId)} name={fromName} isClamped />
        )}
        <span className='flex min-w-0 items-center gap-1.5'>
          <ArrowRight className='h-3.5 w-3.5 shrink-0' />
          <HopEnd account={find(toAccountId)} name={toName} isClamped />
        </span>
      </span>
    );
  }
  return (
    <span
      className='text-muted-foreground flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm'
      aria-hidden='true'
    >
      <span className='flex max-w-full min-w-0 items-center gap-1.5'>
        {fromName !== null && (
          <HopEnd account={find(fromAccountId)} name={fromName} />
        )}
        <ArrowRight className='h-3.5 w-3.5 shrink-0' />
      </span>
      <HopEnd account={find(toAccountId)} name={toName} />
    </span>
  );
}

export default HopRoute;
