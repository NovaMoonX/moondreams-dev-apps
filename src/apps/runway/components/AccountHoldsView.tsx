import { useState } from 'react';
import { TriangleAlert } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import AppCheckbox from '@/components/AppCheckbox';
import BackHeading from '@/components/BackHeading';
import ModalFooterActions from '@/components/ModalFooterActions';
import SearchInput from '@/components/SearchInput';
import SectionDivider from '@/components/SectionDivider';
import SensitiveValue from '@/components/SensitiveValue';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { formatCents } from '@/utils/moneyUtils';
import ItemBadge from '@apps/runway/components/ItemBadge';
import { ACCOUNT_WORDS, RUNWAY_SEARCH_THRESHOLD } from '@apps/runway/constants';
import type { OpenAccount } from '@apps/runway/types';

interface HoldRow {
  id: string;
  name: string;
  emoji: string | null;
  cents: number;
}

interface AccountHoldsViewProps {
  account: OpenAccount;
  groups: readonly { heading: string; rows: HoldRow[] }[];
  openAccounts: readonly OpenAccount[];
  isBusy: boolean;
  error: React.ReactNode;
  onBack: () => void;
  onSave: (ids: string[]) => void;
}

/** The pick of which goals, events, envelopes and bills an account holds. */
function AccountHoldsView({
  account,
  groups: allHoldGroups,
  openAccounts,
  isBusy,
  error,
  onBack,
  onSave,
}: AccountHoldsViewProps) {
  const { isHidden } = useValuesHidden();
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState<ReadonlySet<string>>(
    () => new Set(account.holds),
  );
  const holdRowCount = allHoldGroups.reduce(
    (count, group) => count + group.rows.length,
    0,
  );
  const searchKey = search.trim().toLocaleLowerCase();
  const holdItems = allHoldGroups
    .map((group) => ({
      ...group,
      rows: group.rows.filter((row) =>
        row.name.toLocaleLowerCase().includes(searchKey),
      ),
    }))
    .filter((group) => group.rows.length > 0);
  const listedIds = new Set(
    allHoldGroups.flatMap((group) => group.rows.map((row) => row.id)),
  );
  const pickedCents = allHoldGroups
    .flatMap((group) => group.rows)
    .filter((row) => picked.has(row.id))
    .reduce((sum, row) => sum + row.cents, 0);
  const pickedShortCents =
    account.balanceCents === null ? 0 : pickedCents - account.balanceCents;
  const heldElsewhere = Object.fromEntries(
    openAccounts
      .filter((other) => other.id !== account.id)
      .flatMap((other) => other.holds.map((id) => [id, other.name] as const)),
  );

  const toggle = (id: string, isOn: boolean) =>
    setPicked((current) => {
      const next = new Set(current);
      if (isOn) next.add(id);
      else next.delete(id);
      return next;
    });

  return (
    <div className='space-y-4'>
      <BackHeading onBack={onBack} title={ACCOUNT_WORDS.chooseHoldsTitle} />
      {holdRowCount > 0 && (
        <p className='flex items-center gap-1.5 text-sm' aria-live='polite'>
          {!isHidden && pickedShortCents > 0 ? (
            <span className='flex items-center gap-1.5 text-(--runway-warning-ink)'>
              <TriangleAlert
                className='h-3.5 w-3.5 shrink-0'
                aria-hidden='true'
              />
              {ACCOUNT_WORDS.shortOfWhatItHolds(formatCents(pickedShortCents))}
            </span>
          ) : (
            <span className='text-muted-foreground'>
              {ACCOUNT_WORDS.chooseHoldsTotal}{' '}
              <SensitiveValue>{formatCents(pickedCents)}</SensitiveValue>
              {account.balanceCents !== null && (
                <>
                  {' '}
                  {ACCOUNT_WORDS.chooseHoldsOfBalance}{' '}
                  <SensitiveValue>
                    {formatCents(account.balanceCents)}
                  </SensitiveValue>
                </>
              )}
            </span>
          )}
        </p>
      )}
      {holdRowCount >= RUNWAY_SEARCH_THRESHOLD && (
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder={ACCOUNT_WORDS.chooseHoldsSearch}
        />
      )}
      {holdRowCount === 0 ? (
        <p className='text-muted-foreground text-sm'>
          {ACCOUNT_WORDS.holdsNothingToPick}
        </p>
      ) : holdItems.length === 0 ? (
        <p className='text-muted-foreground text-sm'>
          {ACCOUNT_WORDS.chooseHoldsNoMatch}
        </p>
      ) : (
        <div className='max-h-[max(14rem,calc(92dvh-20rem))] space-y-3 overflow-y-auto [@media(max-height:499px)]:max-h-none'>
          {holdItems.map((group) => (
            <div key={group.heading} className='space-y-2'>
              <SectionDivider label={group.heading} />
              <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
                {group.rows.map((row) => (
                  <li key={row.id}>
                    <label className='flex min-h-14 items-center gap-3 px-3 py-2'>
                      <AppCheckbox
                        checked={picked.has(row.id)}
                        onCheckedChange={(next) =>
                          toggle(row.id, Boolean(next))
                        }
                      />
                      <ItemBadge
                        name={row.name}
                        emoji={row.emoji}
                        itemId={row.id}
                      />
                      <span className='block min-w-0 flex-1 text-sm'>
                        <span className='line-clamp-2 font-medium break-words'>
                          {row.name}
                        </span>
                        {heldElsewhere[row.id] && !picked.has(row.id) && (
                          <span className='text-muted-foreground line-clamp-2 break-words'>
                            {ACCOUNT_WORDS.chooseHoldsHeldElsewhere(
                              heldElsewhere[row.id],
                            )}
                          </span>
                        )}
                      </span>
                      <span className='shrink-0 text-sm whitespace-nowrap tabular-nums'>
                        <SensitiveValue>
                          {formatCents(row.cents)}
                        </SensitiveValue>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
      {error}
      <ModalFooterActions
        cancelAction={
          <Button
            type='button'
            variant='secondary'
            onClick={onBack}
            disabled={isBusy}
          >
            Cancel
          </Button>
        }
        rightActions={
          <Button
            type='button'
            loading={isBusy}
            disabled={isBusy}
            onClick={() =>
              onSave([...picked].filter((id) => listedIds.has(id)))
            }
          >
            {ACCOUNT_WORDS.holdsSave}
          </Button>
        }
      />
    </div>
  );
}

export default AccountHoldsView;
