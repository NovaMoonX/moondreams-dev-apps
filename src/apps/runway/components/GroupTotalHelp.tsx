import SensitiveValue from '@/components/SensitiveValue';
import { GROUP_WORDS, RANGE_END_WORDS } from '@apps/runway/constants';
import type { GroupTotal } from '@apps/runway/engine/groups';
import { getRangeEnd } from '@apps/runway/engine/stance';
import type { Stance } from '@apps/runway/types';

interface GroupTotalHelpProps {
  total: GroupTotal;
  /** Something in the total varies and amounts are showing. */
  hasRange: boolean;
  /** The figure beside the icon is the range itself, not the one figure the stance plans. */
  isRangeShown?: boolean;
  stance: Stance;
  /** A varying item in the total plans at its own stance, not the plan's. */
  hasOwnStance?: boolean;
  /** Whose range it is; a group's is expenses. */
  side?: 'income' | 'expense';
  /** What a heading counts when the group has the other kind too; the sheet counts both. */
  only?: {
    kind: 'bills' | 'envelopes' | 'goals';
    name: string;
    part: string | null;
    whole: string | null;
  };
}

/** What a group's total counts and leaves out, in a few short lines: the same on its heading, its sheet and a view's total. */
function GroupTotalHelp({
  total,
  hasRange,
  isRangeShown = false,
  stance,
  hasOwnStance = false,
  side = 'expense',
  only,
}: GroupTotalHelpProps) {
  const isPay = side === 'income';
  const end = RANGE_END_WORDS[getRangeEnd(stance, side)];
  return (
    <div className='space-y-3'>
      {only &&
        (only.part !== null && only.whole !== null ? (
          <dl className='space-y-1'>
            <div className='flex justify-between gap-4'>
              <dt>{GROUP_WORDS.shareKind[only.kind]}</dt>
              <dd className='font-medium tabular-nums'>
                <SensitiveValue>{only.part}</SensitiveValue>
              </dd>
            </div>
            <div className='flex justify-between gap-4'>
              <dt className='min-w-0 break-words'>
                {GROUP_WORDS.shareWhole(only.name)}
              </dt>
              <dd className='font-medium tabular-nums'>
                <SensitiveValue>{only.whole}</SensitiveValue>
              </dd>
            </div>
          </dl>
        ) : (
          <p>{GROUP_WORDS.onlyKind(only.kind, only.name)}</p>
        ))}
      <p>{GROUP_WORDS.basis}</p>
      {hasRange && (
        <p>
          {isRangeShown
            ? GROUP_WORDS.rangeShown(isPay, end, hasOwnStance)
            : GROUP_WORDS.rangePicked(isPay, end, hasOwnStance)}
        </p>
      )}
      {total.uncounted > 0 && <p>{GROUP_WORDS.uncounted(total.uncounted)}</p>}
    </div>
  );
}

export default GroupTotalHelp;
