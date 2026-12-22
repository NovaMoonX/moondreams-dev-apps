import { ArrowDown, Briefcase } from 'lucide-react';

import { join } from '@moondreamsdev/dreamer-ui/utils';

import SensitiveValue from '@/components/SensitiveValue';
import { useNow } from '@/hooks/useNow';
import { useAppSelector } from '@/store';
import { formatCents } from '@/utils/moneyUtils';
import BankBadge from '@apps/runway/components/BankBadge';
import { ROUTE_WORDS } from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { NO_TRANSFERS } from '@apps/runway/engine/payTransfers';
import { selectPayTransfers } from '@apps/runway/store/selectors/moveSelectors';
import { selectListedDays } from '@apps/runway/store/selectors/runwaySelectors';
import type { OpenAccount } from '@apps/runway/types';
import { describeAccountLine } from '@apps/runway/utils/accountText';

interface PaydayRoutePictureProps {
  /** The accounts the pay travels through, in order. */
  stops: readonly OpenAccount[];
}

function Arrow({ cents, isRow }: { cents: number | null; isRow: boolean }) {
  return (
    <li
      className={join(
        'text-muted-foreground flex items-center gap-2 pl-4 text-sm',
        isRow &&
          'lg:flex-col lg:justify-center lg:gap-1 lg:pl-0 lg:text-[13px]',
      )}
    >
      <ArrowDown
        className={join('size-4 shrink-0', isRow && 'lg:-rotate-90')}
        aria-hidden='true'
      />
      {cents !== null && (
        <span className='text-foreground font-semibold whitespace-nowrap tabular-nums'>
          <SensitiveValue>{formatCents(cents)}</SensitiveValue>
        </span>
      )}
    </li>
  );
}

/** How a pay travels between the accounts, with the amounts of the last confirmed pay on the way. */
function PaydayRoutePicture({ stops }: PaydayRoutePictureProps) {
  const today = todayAsUtcDate(useNow(60_000));
  const day = useAppSelector(
    (state) => selectListedDays(state, today).confirmed[0] ?? null,
  );
  const plan = useAppSelector((state) =>
    day === null ? NO_TRANSFERS : selectPayTransfers(state, today, day.dayKey),
  );
  const sum = (list: readonly { cents: number }[]) =>
    list.reduce((total, entry) => total + entry.cents, 0);
  const into = (id: string) =>
    sum(plan.transfers.filter((transfer) => transfer.toAccountId === id));
  const outOf = (id: string) =>
    sum(plan.transfers.filter((transfer) => transfer.fromAccountId === id));
  const landing = plan.stays?.accountId ?? null;
  const keptAt = (id: string) =>
    id === landing ? (plan.stays?.totalCents ?? 0) : into(id) - outOf(id);
  const arrivingAt = (id: string) => {
    if (day === null) return null;
    const cents = id === landing ? keptAt(id) + outOf(id) : into(id);
    return cents > 0 ? cents : null;
  };

  // More than three accounts don't fit side by side in the screen's width.
  const isRow = stops.length <= 3;
  const stopClass = join(
    'border-border bg-card flex min-w-0 items-center gap-3 rounded-2xl border p-3',
    isRow &&
      'lg:flex-1 lg:basis-0 lg:flex-col lg:gap-2 lg:px-1.5 lg:text-center lg:text-sm',
  );

  return (
    <ol
      className={join(
        'flex flex-col gap-2',
        isRow && 'lg:flex-row lg:items-stretch lg:gap-1',
      )}
    >
      {day !== null && (
        <li className={stopClass}>
          <span
            className='bg-accent border-border grid size-10 shrink-0 place-items-center rounded-xl border'
            aria-hidden='true'
          >
            <Briefcase className='size-4' />
          </span>
          <span className='max-w-full min-w-0'>
            <span className='block font-medium break-words'>
              {day.sourceName ?? day.payLineName}
            </span>
            <span className='text-muted-foreground block text-sm'>
              {ROUTE_WORDS.yourPay}
            </span>
          </span>
        </li>
      )}
      {stops.map((account, index) => (
        <li key={account.id} className='contents'>
          <ul className='contents'>
            {(index > 0 || day !== null) && (
              <Arrow cents={arrivingAt(account.id)} isRow={isRow} />
            )}
            <li className={stopClass}>
              <BankBadge name={account.institution} linkId={account.linkId} />
              <span className='max-w-full min-w-0'>
                <span className='block font-medium break-words'>
                  {account.name}
                </span>
                <span className='text-muted-foreground block text-sm break-words'>
                  {day !== null && keptAt(account.id) > 0 ? (
                    <>
                      {ROUTE_WORDS.keeps}{' '}
                      <SensitiveValue>
                        {formatCents(keptAt(account.id))}
                      </SensitiveValue>
                    </>
                  ) : (
                    describeAccountLine(account)
                  )}
                </span>
              </span>
            </li>
          </ul>
        </li>
      ))}
    </ol>
  );
}

export default PaydayRoutePicture;
