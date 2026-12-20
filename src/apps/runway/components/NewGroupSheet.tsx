import { useState } from 'react';

import { Input } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import FormSheet from '@/components/FormSheet';
import { useAppSelector } from '@/store';
import GroupMembersPick from '@apps/runway/components/GroupMembersPick';
import {
  GROUP_MEMBERS_WORDS,
  GROUP_WORDS,
  MAX_NAME_LENGTH,
  PLAN_SELECT_WORDS,
} from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { useMoveIntoGroup } from '@apps/runway/hooks/useMoveIntoGroup';
import type { SelectView } from '@apps/runway/hooks/usePlanSelection';
import { selectGroups } from '@apps/runway/store/selectors/runwaySelectors';
import { resolveGroupRename } from '@apps/runway/utils/groupChoice';

const FIRST_KIND = {
  bills: 'bill',
  envelopes: 'envelope',
  goals: 'goal',
} as const;

/** Starts a group without pressing and holding: its name, then the bills, envelopes and goals that go in it. */
function NewGroupSheet({
  view,
  onClose,
}: {
  view: SelectView;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const groups = useAppSelector((state) =>
    selectGroups(state, todayAsUtcDate()),
  );
  const { addToast } = useToast();
  const { move, isBusy } = useMoveIntoGroup('mixed');
  const typed = name.trim();
  const resolved = resolveGroupRename(
    typed,
    '',
    groups.map(({ item, version }) => ({
      id: item.id,
      name: version.payload.name,
    })),
  );
  const blocker =
    typed === ''
      ? GROUP_MEMBERS_WORDS.nameNeeded
      : resolved.kind === 'taken'
        ? GROUP_WORDS.nameTaken(resolved.name)
        : null;

  return (
    <FormSheet isOpen onClose={onClose} title={GROUP_MEMBERS_WORDS.startTitle}>
      <GroupMembersPick
        firstKind={FIRST_KIND[view]}
        isSaving={isBusy}
        blocker={blocker}
        error={error}
        getActionLabel={() => GROUP_MEMBERS_WORDS.make(resolved.name)}
        header={
          <div className='space-y-1.5'>
            <p className='text-muted-foreground text-xs'>
              {GROUP_MEMBERS_WORDS.nameLabel}
            </p>
            <Input
              variant='outline'
              aria-label={GROUP_MEMBERS_WORDS.nameLabel}
              placeholder={GROUP_MEMBERS_WORDS.namePlaceholder}
              maxLength={MAX_NAME_LENGTH}
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setError(null);
              }}
            />
          </div>
        }
        onCancel={onClose}
        onSave={(items) => {
          setError(null);
          void move(items, { newName: resolved.name }, (count) =>
            GROUP_MEMBERS_WORDS.added(count, resolved.name),
          ).then((result) => {
            if (result === null) return;
            if (result.isNothing) {
              addToast({
                title: PLAN_SELECT_WORDS.nothingChanges,
                type: 'info',
              });
              onClose();
              return;
            }
            if (result.failed.length === items.length) {
              setError(GROUP_MEMBERS_WORDS.failed);
              return;
            }
            onClose();
          });
        }}
      />
    </FormSheet>
  );
}

export default NewGroupSheet;
