import { useState } from 'react';

import { useAppSelector } from '@/store';
import ItemBadge from '@apps/runway/components/ItemBadge';
import ItemRow from '@apps/runway/components/ItemRow';
import PlaceSheet from '@apps/runway/components/PlaceSheet';
import { PLACE_WORDS, RULE_WORDS } from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { selectNeedsHomeSections } from '@apps/runway/store/selectors/runwaySelectors';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';
import { getSpendCardCounts } from '@apps/runway/utils/spendCardCounts';

function SpendWaitingCard({ homelessCount }: { homelessCount: number }) {
  const today = todayAsUtcDate();
  const sections = useAppSelector((state) =>
    selectNeedsHomeSections(state, today),
  );
  const { openView } = useRunwayUrlState();
  const [isPlacing, setIsPlacing] = useState(false);
  const placeCount = sections.charges.length;
  const otherCount = sections.moves.length + sections.moneyIn.length;
  const { toPlaceCount, twiceCount } = getSpendCardCounts(sections);
  const placeTitle =
    placeCount > 0
      ? PLACE_WORDS.cardPlace(toPlaceCount)
      : PLACE_WORDS.cardTwice(twiceCount);
  const rows = [
    toPlaceCount > 0 && {
      key: 'place',
      title: placeTitle,
      detail:
        placeCount > 0 && twiceCount > 0
          ? PLACE_WORDS.cardTwice(twiceCount)
          : null,
      emoji: '🏠',
      open: () => setIsPlacing(true),
    },
    otherCount > 0 && {
      key: 'other',
      title: PLACE_WORDS.cardOther(otherCount),
      detail: null,
      emoji: '🔁',
      open: () => openView('needsHome'),
    },
    toPlaceCount + otherCount === 0 &&
      homelessCount > 0 && {
        key: 'rules',
        title: RULE_WORDS.doorNeedsHome(homelessCount),
        detail: null,
        emoji: '🏠',
        open: () => openView('rules'),
      },
  ].filter((row) => row !== false);

  return (
    <>
      {rows.length > 0 && (
        <ul className='border-primary/40 bg-accent divide-primary/20 divide-y rounded-2xl border'>
          {rows.map((row) => (
            <ItemRow
              key={row.key}
              name={row.title}
              nameLines={3}
              leading={<ItemBadge name={row.title} emoji={row.emoji} />}
              detail={row.detail}
              isPrivate={false}
              ariaLabel={`${[row.title, row.detail].filter(Boolean).join(', ')}. Open`}
              onOpen={row.open}
            />
          ))}
        </ul>
      )}
      {isPlacing && (
        <PlaceSheet
          onClose={() => setIsPlacing(false)}
          onSeeAll={() => {
            setIsPlacing(false);
            openView('needsHome');
          }}
        />
      )}
    </>
  );
}

export default SpendWaitingCard;
