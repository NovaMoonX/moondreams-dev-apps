import { useState, type ReactNode } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import ModalFooterActions from '@/components/ModalFooterActions';
import SearchInput from '@/components/SearchInput';
import SectionDivider from '@/components/SectionDivider';
import { useAppSelector } from '@/store';
import ItemRow from '@apps/runway/components/ItemRow';
import {
  GROUP_MEMBERS_WORDS,
  RUNWAY_SEARCH_THRESHOLD,
} from '@apps/runway/constants';
import { isCardFeeBill, isCardFeeGroup } from '@apps/runway/engine/cardFees';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import type { MoveItem } from '@apps/runway/hooks/useMoveIntoGroup';
import {
  selectAllPurposeEmojis,
  selectBills,
  selectEnvelopes,
  selectGoals,
  selectGroups,
} from '@apps/runway/store/selectors/runwaySelectors';
import { resolveItemEmoji } from '@apps/runway/utils/purposeEmoji';

type Kind = 'bill' | 'envelope' | 'goal';

const KINDS: readonly Kind[] = ['bill', 'envelope', 'goal'];

interface GroupMembersPickProps {
  /** Items already in this group are left out. */
  excludeGroupId?: string;
  /** The kind listed first, for a Plan view that began the pick. */
  firstKind?: Kind;
  /** Pinned above the search, such as the new group's name field. */
  header?: ReactNode;
  getActionLabel: (count: number) => string;
  /** Turns the primary off, with this as the footer note, while something other than the pick is missing. */
  blocker?: string | null;
  /** Shown in the footer after a failed save; the primary stays on so the person can try again. */
  error?: string | null;
  isSaving: boolean;
  onCancel: () => void;
  onSave: (items: MoveItem[]) => void;
}

/** Bills, envelopes and goals to tick into a group: one list under a divider per kind, searched from five rows, with its own pinned footer. */
function GroupMembersPick({
  excludeGroupId,
  firstKind,
  header,
  getActionLabel,
  blocker = null,
  error = null,
  isSaving,
  onCancel,
  onSave,
}: GroupMembersPickProps) {
  const today = todayAsUtcDate();
  const bills = useAppSelector((state) => selectBills(state, today));
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const goals = useAppSelector((state) => selectGoals(state, today));
  const groups = useAppSelector((state) => selectGroups(state, today));
  const emojis = useAppSelector(selectAllPurposeEmojis);
  const [query, setQuery] = useState('');
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());

  const groupNames = new Map(
    groups
      .filter(({ item }) => !isCardFeeGroup(item.id))
      .map(({ item, version }) => [item.id, version.payload.name]),
  );
  const candidates = [
    ...bills
      .filter(({ version }) => !isCardFeeBill(version.payload))
      .map((row) => ({
        kind: 'bill' as const,
        logoItemId: row.item.id,
        ...row,
      })),
    ...envelopes.map((row) => ({
      kind: 'envelope' as const,
      logoItemId: null,
      ...row,
    })),
    ...goals.map((row) => ({
      kind: 'goal' as const,
      logoItemId: null,
      ...row,
    })),
  ].filter(({ version }) => version.payload.groupId !== excludeGroupId);

  const hasSearch = candidates.length >= RUNWAY_SEARCH_THRESHOLD;
  const needle = hasSearch ? query.trim().toLowerCase() : '';
  const shown = candidates.filter(({ version }) =>
    version.payload.name.toLowerCase().includes(needle),
  );
  const order = firstKind
    ? [firstKind, ...KINDS.filter((kind) => kind !== firstKind)]
    : KINDS;
  const sections = order
    .map((kind) => ({
      kind,
      rows: shown.filter((row) => row.kind === kind),
    }))
    .filter(({ rows }) => rows.length > 0);

  const toggle = (itemId: string) =>
    setTicked((current) =>
      current.has(itemId)
        ? new Set([...current].filter((id) => id !== itemId))
        : new Set([...current, itemId]),
    );
  const count = ticked.size;
  const note =
    blocker ??
    (count > 0 ? error : null) ??
    (count === 0 ? GROUP_MEMBERS_WORDS.pickToContinue : null);

  return (
    <div className='flex flex-1 flex-col gap-3'>
      {header}
      {candidates.length === 0 ? (
        <p className='text-muted-foreground text-sm'>
          {GROUP_MEMBERS_WORDS.nothingToAdd}
        </p>
      ) : (
        <>
          {hasSearch && (
            <SearchInput
              value={query}
              onChange={setQuery}
              placeholder={GROUP_MEMBERS_WORDS.search}
            />
          )}
          <div
            className={
              header
                ? 'max-h-[max(9rem,calc(92dvh-27rem))] space-y-3 overflow-y-auto'
                : 'max-h-[max(14rem,calc(92dvh-19rem))] space-y-3 overflow-y-auto'
            }
          >
            {sections.length === 0 && (
              <p className='text-muted-foreground text-sm'>
                {GROUP_MEMBERS_WORDS.noMatch}
              </p>
            )}
            {sections.map(({ kind, rows }) => (
              <div key={kind} className='space-y-2'>
                <SectionDivider label={GROUP_MEMBERS_WORDS.headings[kind]} />
                <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
                  {rows.map(({ item, version, logoItemId }) => {
                    const { groupId } = version.payload;
                    const current =
                      groupId === null ? undefined : groupNames.get(groupId);
                    return (
                      <ItemRow
                        key={item.id}
                        logoItemId={logoItemId}
                        name={version.payload.name}
                        emoji={resolveItemEmoji(
                          version.payload.emoji,
                          groupId,
                          emojis,
                        )}
                        detail={
                          current === undefined
                            ? null
                            : GROUP_MEMBERS_WORDS.inGroup(current)
                        }
                        tick={{
                          checked: ticked.has(item.id),
                          onChange: () => toggle(item.id),
                          label: version.payload.name,
                        }}
                      />
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </>
      )}
      <ModalFooterActions
        note={note}
        cancelAction={
          <Button
            type='button'
            variant='secondary'
            onClick={onCancel}
            disabled={isSaving}
          >
            Cancel
          </Button>
        }
        rightActions={
          <Button
            type='button'
            loading={isSaving}
            disabled={isSaving || count === 0 || blocker !== null}
            onClick={() =>
              onSave(
                candidates
                  .filter(({ item }) => ticked.has(item.id))
                  .map(({ item, kind, version }) => ({
                    itemId: item.id,
                    name: version.payload.name,
                    kind,
                  })),
              )
            }
          >
            {getActionLabel(count)}
          </Button>
        }
      />
    </div>
  );
}

export default GroupMembersPick;
