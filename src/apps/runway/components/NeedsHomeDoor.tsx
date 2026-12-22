import { useState } from 'react';

import { useAppSelector } from '@/store';
import ItemBadge from '@apps/runway/components/ItemBadge';
import ItemRow from '@apps/runway/components/ItemRow';
import PlaceSheet from '@apps/runway/components/PlaceSheet';
import { NEEDS_HOME_WORDS } from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { selectNeedsHomeSections } from '@apps/runway/store/selectors/runwaySelectors';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';

/** Home's way into Needs a home, counting the rows it lists (a move is one row for both sides); drawn only while something waits, so a plan with no bank link never sees it. */
function NeedsHomeDoor() {
  const today = todayAsUtcDate();
  const sections = useAppSelector((state) =>
    selectNeedsHomeSections(state, today),
  );
  const { moves, moneyIn, maybeTwice, charges } = sections;
  const count =
    moves.length + moneyIn.length + maybeTwice.length + charges.length;
  const { openView } = useRunwayUrlState();
  const [isPlacing, setIsPlacing] = useState(false);
  const open = () => {
    if (charges.length + maybeTwice.length > 0) return setIsPlacing(true);
    return openView('needsHome');
  };

  return (
    <>
      {count > 0 && (
        <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
          <ItemRow
            name={NEEDS_HOME_WORDS.title}
            leading={<ItemBadge name={NEEDS_HOME_WORDS.title} emoji='🏠' />}
            detail={NEEDS_HOME_WORDS.homeSub}
            figure={String(count)}
            isPrivate={false}
            ariaLabel={`${NEEDS_HOME_WORDS.title}, ${NEEDS_HOME_WORDS.homeSub}. Open`}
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

export default NeedsHomeDoor;
