import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import { useAppSelector } from '@/store';
import BankLogo from '@apps/runway/components/BankLogo';
import type { OpenAccount } from '@apps/runway/types';
import { describeAccountLine } from '@apps/runway/utils/accountText';

interface AccountPillProps {
  account: Pick<OpenAccount, 'name' | 'institution' | 'lastFour' | 'linkId'>;
  isPicked?: boolean;
  onClick?: () => void;
  /** The name to show when it must tell two accounts of one bank apart. */
  label?: string;
  className?: string;
}

/** An account as a round pill: its bank's logo, its name on one line and the bank with the last four digits under it. */
function AccountPill({
  account,
  isPicked = false,
  onClick,
  label,
  className,
}: AccountPillProps) {
  const link = useAppSelector((state) =>
    account.linkId === null
      ? null
      : (state.runway.links.find((entry) => entry.id === account.linkId) ??
        null),
  );
  const name = label ?? account.name;
  const line = describeAccountLine(account);
  const classes = join(
    'bg-card flex h-12 min-w-0 items-center gap-2 rounded-full! border py-1 pr-3.5 pl-1 text-left',
    isPicked ? 'border-primary ring-primary ring-2' : 'border-border',
    className,
  );
  const logo = (
    <BankLogo
      link={link}
      name={account.institution}
      className='border-border size-9 shrink-0 rounded-full border bg-white object-contain p-1'
      fallback={
        <span
          className='border-border bg-accent text-foreground grid size-9 shrink-0 place-items-center rounded-full border text-sm leading-none font-semibold'
          aria-hidden='true'
        >
          {Array.from(account.institution.trim())[0]?.toUpperCase() ?? ''}
        </span>
      }
    />
  );
  const text = (
    <span className='block min-w-0 flex-1'>
      <span className='block truncate text-sm leading-tight font-medium'>
        {name}
      </span>
      <span className='text-muted-foreground block truncate text-xs leading-tight'>
        {line}
      </span>
    </span>
  );

  if (!onClick) {
    return (
      <span className={classes}>
        {logo}
        {text}
      </span>
    );
  }
  return (
    <Button
      variant='base'
      className={join(classes, 'font-normal')}
      aria-label={`${name}, ${line}`}
      aria-pressed={isPicked}
      onClick={onClick}
    >
      {logo}
      {text}
    </Button>
  );
}

export default AccountPill;
