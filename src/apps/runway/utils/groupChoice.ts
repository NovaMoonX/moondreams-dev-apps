import { NEW_CHOICE } from '@/components/forms/PickOrCreate';
import { generateUuid } from '@/utils';
import { createOptionMatcher } from '@/utils/optionMatchUtils';
import { isCardFeeGroup } from '@apps/runway/engine/cardFees';
import type { GroupSealed } from '@apps/runway/types';

/** Stands in for a group that is written with the bill, so a change to "a new group" reads as a change. */
export const NEW_GROUP_ID = '__new_group__';

const groupMatcher = createOptionMatcher<{ id: string; name: string }>({
  names: (option) => [option.name],
  typos: false,
  casing: { style: 'sentence', keepAcronyms: true, keepMixedCase: true },
});

/** What a group question's answer means: the group it joins, or the new one it makes, and the name either way ('' for none). */
export function resolveGroupChoice(
  choice: string,
  newText: string,
  groups: readonly { id: string; name: string }[],
): { groupId: string | null; newGroup: GroupSealed | null; name: string } {
  if (choice === '') return { groupId: null, newGroup: null, name: '' };
  if (choice !== NEW_CHOICE) {
    const found = groups.find(({ id }) => id === choice);
    return { groupId: choice, newGroup: null, name: found?.name ?? '' };
  }
  if (newText.trim() === '') return { groupId: null, newGroup: null, name: '' };
  const resolved = groupMatcher.resolve(newText, [...groups]);
  if (resolved.kind === 'match') {
    return {
      groupId: resolved.option.id,
      newGroup: null,
      name: resolved.option.name,
    };
  }
  return {
    groupId: null,
    newGroup: {
      name: resolved.label,
      startingPriority: null,
      envelopePriority: null,
      goalPriority: null,
      emoji: null,
    },
    name: resolved.label,
  };
}

export function resolvePurchaseGroup(
  choice: string,
  newText: string,
  groups: readonly { id: string; name: string }[],
): { expenseId: string | null; newExpenseName: string | null } {
  if (choice !== NEW_CHOICE) {
    return { expenseId: choice || null, newExpenseName: null };
  }
  const name = newText.trim();
  if (name === '') return { expenseId: null, newExpenseName: null };
  const same = groups.find(
    (group) => group.name.toLowerCase() === name.toLowerCase(),
  );
  return same
    ? { expenseId: same.id, newExpenseName: null }
    : { expenseId: generateUuid(), newExpenseName: name };
}

/** A group's new name: refused when it matches another group, otherwise written the way a new group's is. */
export function resolveGroupRename(
  text: string,
  groupId: string,
  groups: readonly { id: string; name: string }[],
): { kind: 'taken' | 'name'; name: string } {
  const resolved = groupMatcher.resolve(
    text,
    groups.filter(({ id }) => id !== groupId),
  );
  return resolved.kind === 'match'
    ? { kind: 'taken', name: resolved.option.name }
    : { kind: 'name', name: resolved.label };
}

const toKey = (name: string) => name.trim().toLowerCase();

/** The plan's groups a person can put things in, then the names a review uses that no group has yet, as the choices a drafted bill or envelope picks from. */
export const getGroupChoices = (
  allGroups: readonly { id: string; name: string }[],
  forName?: { names: string[] },
): { id: string; name: string }[] => {
  const groups = allGroups.filter(({ id }) => !isCardFeeGroup(id));
  return forName === undefined
    ? groups
    : forName.names.reduce<{ id: string; name: string }[]>(
        (acc, name) =>
          acc.some((choice) => toKey(choice.name) === toKey(name))
            ? acc
            : [...acc, { id: `review:${toKey(name)}`, name }],
        groups,
      );
};

/** A question's answer for a name already chosen: the matching choice, else the name typed in. */
export const toGroupAnswer = (
  name: string | null,
  choices: readonly { id: string; name: string }[],
) => {
  if (name === null) return { choice: '', newText: '' };
  const found = choices.find((choice) => toKey(choice.name) === toKey(name));
  return found
    ? { choice: found.id, newText: '' }
    : { choice: NEW_CHOICE, newText: name };
};
