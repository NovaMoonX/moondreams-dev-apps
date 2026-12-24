import { useState } from 'react';

import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import { useAppSelector } from '@/store';
import ItemRow from '@apps/runway/components/ItemRow';
import ItemSheet from '@apps/runway/components/ItemSheet';
import { AUTO_PAY_WORDS, PAYDAY_WORDS } from '@apps/runway/constants';
import type { useDueNow } from '@apps/runway/hooks/useDueNow';
import HorizonSheet from '@apps/runway/screens/plan/HorizonSheet';
import { isTrackingLevel } from '@apps/runway/engine/level';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import {
  selectBills,
  selectHorizonItems,
  selectStance,
} from '@apps/runway/store/selectors/runwaySelectors';

interface DuePaidProps {
  paid: ReturnType<typeof useDueNow>['paidToday'];
  today: number;
}

function DuePaid({ paid, today }: DuePaidProps) {
  const bills = useAppSelector((state) => selectBills(state, today));
  const horizons = useAppSelector((state) => selectHorizonItems(state, today));
  const stance = useAppSelector(selectStance);
  const isTrack = useAppSelector((state) =>
    isTrackingLevel(selectLevel(state)),
  );
  const [openKey, setOpenKey] = useState<string | null>(null);
  const getDetail = (dueOn: number) => {
    const date = formatDateOrdinalUTC(dueOn);
    return dueOn < today
      ? PAYDAY_WORDS.paidLate(date)
      : PAYDAY_WORDS.paidToday(date);
  };
  const rows = [
    ...paid.bills.map(({ billId, payment }) => ({
      key: `${billId}:${payment.dueOn}`,
      itemId: billId,
      name:
        bills.find(({ item }) => item.id === billId)?.version.payload.name ??
        AUTO_PAY_WORDS.fallbackBillName,
      payment,
      sheet: (
        <ItemSheet
          itemId={billId}
          kind='bill'
          today={today}
          payment={payment}
          canChange={false}
          onClose={() => setOpenKey(null)}
        />
      ),
    })),
    ...paid.costs.map(({ itemId, payment }) => {
      const horizon =
        horizons.find(({ item }) => item.id === itemId)?.version.payload ??
        null;
      const cost = horizon?.costs.find(({ id }) => id === payment.costId);
      return {
        key: `${payment.costId}:${payment.dueOn}:${payment.paid?.moveId}`,
        itemId,
        name: cost?.name ?? horizon?.name ?? '',
        payment,
        sheet: horizon && (
          <HorizonSheet
            itemId={itemId}
            horizon={horizon}
            today={today}
            stance={stance}
            openCostId={isTrack ? payment.costId : null}
            onClose={() => setOpenKey(null)}
          />
        ),
      };
    }),
  ];
  if (rows.length === 0) return null;

  return (
    <>
      <ul className='border-border divide-border divide-y rounded-2xl border bg-(--color-card)'>
        {rows.map((row) => (
          <ItemRow
            key={row.key}
            logoItemId={row.itemId}
            name={row.name}
            detail={getDetail(row.payment.dueOn)}
            figure={formatCents(row.payment.paid?.amountCents ?? 0)}
            onOpen={() => setOpenKey(row.key)}
          />
        ))}
      </ul>
      {rows.find((row) => row.key === openKey)?.sheet}
    </>
  );
}

export default DuePaid;
