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
  /** The route is what the view is about: body-size text in the normal colour, still wrapping after the arrow only when both names don't fit on one line. */
  isStrong?: boolean;
  /** Keep both names on one line, each cut with an ellipsis, so an arrow never hangs at the end of a line. */
  isOneLine?: boolean;
}

function HopEnd({
  account,
  name,
}: {
  account: OpenAccount | undefined;
  name: string;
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
      <span className='min-w-0 truncate'>{name}</span>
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
  isStrong = false,
  isOneLine = false,
}: HopRouteProps) {
  const find = (id: string | null) =>
    accounts.find((account) => account.id === id);
  return (
    <span
      className={join(
        'flex min-w-0 items-center gap-x-1.5 gap-y-0.5',
        !isOneLine && 'flex-wrap',
        isStrong
          ? 'text-foreground text-[15px] font-medium'
          : 'text-muted-foreground text-sm',
      )}
      aria-hidden='true'
    >
      <span
        className={join(
          'flex max-w-full min-w-0 items-center gap-1.5',
          isOneLine && 'shrink',
        )}
      >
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
