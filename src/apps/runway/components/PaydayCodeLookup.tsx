import { ArrowLeftRight } from 'lucide-react';

import { useAppSelector } from '@/store';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import ItemRow from '@apps/runway/components/ItemRow';
import { ACCOUNT_MOVE_WORDS } from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { findCodesIn } from '@apps/runway/engine/transferCodes';
import {
  selectCodeHits,
  type CodeHit,
} from '@apps/runway/store/selectors/moveSelectors';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';

const weekdayFormatter = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  timeZone: 'UTC',
});

const isSameHits = (a: CodeHit[], b: CodeHit[]) =>
  JSON.stringify(a) === JSON.stringify(b);

interface PaydayCodeLookupProps {
  query: string;
}

/** What a transfer code typed into a search stands for: the payday and hop that used it, opening that day, or one quiet line when no loaded payday did. Nothing when the text holds no code. */
function PaydayCodeLookup({ query }: PaydayCodeLookupProps) {
  const { openDay } = useRunwayUrlState();
  const codes = findCodesIn(query);
  const today = todayAsUtcDate();
  const hits = useAppSelector(
    (state) => selectCodeHits(state, today, codes),
    isSameHits,
  );
  if (codes.length === 0) return null;
  if (hits.length === 0) {
    return (
      <p className='text-muted-foreground text-sm'>
        {ACCOUNT_MOVE_WORDS.lookupNone(codes[0])}
      </p>
    );
  }
  return (
    <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
      {hits.map((hit) => {
        const title = ACCOUNT_MOVE_WORDS.lookupTitle(
          hit.code,
          `${weekdayFormatter.format(hit.dayOn)}, ${formatDateOrdinalUTC(hit.dayOn)}`,
        );
        return (
          <ItemRow
            key={`${hit.dayKey}:${hit.code}`}
            name={title}
            leading={
              <span
                className='border-border bg-accent text-foreground grid size-10 shrink-0 place-items-center rounded-xl border'
                aria-hidden='true'
              >
                <ArrowLeftRight className='h-5 w-5' />
              </span>
            }
            detail={ACCOUNT_MOVE_WORDS.lookupDetail(
              formatCents(hit.cents),
              hit.fromName,
              hit.toName,
            )}
            ariaLabel={hit.code}
            onOpen={() => openDay(hit.dayKey)}
          />
        );
      })}
    </ul>
  );
}

export default PaydayCodeLookup;
