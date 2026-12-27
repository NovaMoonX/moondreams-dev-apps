import { useState } from 'react';

import SectionDivider from '@/components/SectionDivider';
import { useAppSelector } from '@/store';
import { formatCents, formatCentsShort } from '@/utils/moneyUtils';
import ItemRow from '@apps/runway/components/ItemRow';
import ItemSheet from '@apps/runway/components/ItemSheet';
import { HELD_WORDS } from '@apps/runway/constants';
import { selectStoppedHolding } from '@apps/runway/store/selectors/stoppedSelectors';
import type { HoldingKind } from '@apps/runway/store/selectors/stoppedSelectors';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';

interface StoppedHoldingListProps {
  kind: HoldingKind;
  today: number;
}

/** Stopped items that still hold money, under their own divider at the end of a Plan view; each opens its sheet, which can release it. Draws nothing when there are none. */
function StoppedHoldingList({ kind, today }: StoppedHoldingListProps) {
  const rows = useAppSelector((state) =>
    selectStoppedHolding(state, today, kind),
  );
  const [openId, setOpenId] = useState<string | null>(null);
  const { openItem, closeOpenItem } = useRunwayUrlState();
  const shownId = openId ?? openItem?.itemId;
  const open = rows.find((row) => row.itemId === shownId) ?? null;

  if (rows.length === 0) return null;
  return (
    <div className='space-y-2'>
      <SectionDivider label={HELD_WORDS.stoppedDivider} />
      <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
        {rows.map((row) => (
          <ItemRow
            key={row.itemId}
            logoItemId={row.itemId}
            name={row.name}
            emoji={row.emoji}
            detail={row.fact}
            figure={formatCentsShort(row.cents)}
            ariaLabel={`${row.name}, ${row.fact}, holds ${formatCentsShort(row.cents)}. Open`}
            onOpen={() => setOpenId(row.itemId)}
          />
        ))}
      </ul>
      {open && (
        <ItemSheet
          itemId={open.itemId}
          kind={kind}
          today={today}
          figureLabel={HELD_WORDS.holds}
          figure={formatCents(open.cents)}
          fact={open.fact}
          canChange={false}
          onClose={() => {
            setOpenId(null);
            if (openItem?.itemId === open.itemId) closeOpenItem();
          }}
        />
      )}
    </div>
  );
}

export default StoppedHoldingList;
