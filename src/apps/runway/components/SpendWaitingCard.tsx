import { useState } from 'react';

import { useAppSelector } from '@/store';
import ItemBadge from '@apps/runway/components/ItemBadge';
import ItemRow from '@apps/runway/components/ItemRow';
import PlaceSheet from '@apps/runway/components/PlaceSheet';
import { PLACE_WORDS, RULE_WORDS } from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { selectNeedsHomeSections } from '@apps/runway/store/selectors/runwaySelectors';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';

function SpendWaitingCard({ homelessCount }: { homelessCount: number }) {
  const today = todayAsUtcDate();
  const sections = useAppSelector((state) =>
    selectNeedsHomeSections(state, today),
  );
  const { openView } = useRunwayUrlState();
  const [isPlacing, setIsPlacing] = useState(false);
  const placeCount = sections.charges.length;
  const twiceCount = sections.maybeTwice.length;
  const otherCount = sections.moves.length + sections.moneyIn.length;
  const waiting = [
    ...(placeCount > 0 ? [PLACE_WORDS.cardPlace(placeCount + twiceCount)] : []),
    ...(twiceCount > 0 ? [PLACE_WORDS.cardTwice(twiceCount)] : []),
    ...(otherCount > 0 ? [PLACE_WORDS.cardOther(otherCount)] : []),
  ];
  const lines =
    waiting.length === 0 && homelessCount > 0
      ? [RULE_WORDS.doorNeedsHome(homelessCount)]
      : waiting;
  const [title, ...rest] = lines;
  const open = () => {
    if (placeCount + twiceCount > 0) return setIsPlacing(true);
    return openView(otherCount > 0 ? 'needsHome' : 'rules');
  };

  return (
    <>
      {title !== undefined && (
        <ul className='border-primary/40 bg-accent rounded-2xl border'>
          <ItemRow
            name={title}
            nameLines={3}
            leading={<ItemBadge name={title} emoji='🏠' />}
            detail={rest.length > 0 ? PLACE_WORDS.cardAlso(rest) : null}
            isPrivate={false}
            ariaLabel={`${lines.join(', ')}. Open`}
            onOpen={open}
          />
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
