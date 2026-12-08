import { useAppSelector } from '@/store';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import { MaskedText } from '@apps/runway/components/MaskedText';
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
        const text = ACCOUNT_MOVE_WORDS.lookupRow(
          hit.code,
          `${weekdayFormatter.format(hit.dayOn)}, ${formatDateOrdinalUTC(hit.dayOn)}`,
          formatCents(hit.cents),
          hit.fromName,
          hit.toName,
        );
        return (
          <ItemRow
            key={`${hit.dayKey}:${hit.code}`}
            name={text}
            nameNode={<MaskedText>{text}</MaskedText>}
            ariaLabel={hit.code}
            onOpen={() => openDay(hit.dayKey)}
          />
        );
      })}
    </ul>
  );
}

export default PaydayCodeLookup;
