import { join } from '@moondreamsdev/dreamer-ui/utils';

import UserAvatar from '@/ui/UserAvatar';

export interface AvatarStackPerson {
  id: string;
  name: string;
  photoURL?: string | null;
}

type AvatarStackSize = 'xs' | 'sm' | 'md' | 'lg';

const OVERFLOW_BADGE_SIZE_CLASSES: Record<'xs' | 'sm', string> = {
  xs: 'h-8 w-8 text-xs',
  sm: 'h-10 w-10 text-sm',
};

interface AvatarStackProps {
  people: AvatarStackPerson[];
  size?: AvatarStackSize;
  /** Max avatars shown before the rest collapse into a "+N" badge. */
  max?: number;
  /** Which way multiple avatars overlap. Defaults to vertical. */
  direction?: 'vertical' | 'horizontal';
  className?: string;
}

/**
 * A single avatar for one person, or a small overlapping stack (capped at `max`, with a "+N"
 * overflow badge beyond that) for several. Each one is the shared `UserAvatar`, so a person
 * looks the same here as everywhere else. Not tied to any one app's data model — pass whatever
 * people/avatars are relevant (cat photos, user profiles, etc).
 */
function AvatarStack({
  people,
  size = 'sm',
  max = 3,
  direction = 'vertical',
  className,
}: AvatarStackProps) {
  if (people.length === 0) {
    return null;
  }

  if (people.length === 1) {
    const person = people[0];

    return (
      <UserAvatar
        user={{ displayName: person.name, photoURL: person.photoURL }}
        size={size}
        className={join('shrink-0', className)}
      />
    );
  }

  const stackedSize: 'xs' | 'sm' =
    size === 'lg' ? 'sm' : 'xs';
  const visiblePeople = people.slice(0, max);
  const overflowCount = people.length - visiblePeople.length;
  const overlapClassName = direction === 'vertical' ? '-mt-2' : '-ml-2';

  return (
    <div
      className={join(
        'flex shrink-0',
        direction === 'vertical' ? 'flex-col items-center' : 'items-center',
        className,
      )}
    >
      {visiblePeople.map((person, index) => (
        <UserAvatar
          key={person.id}
          user={{ displayName: person.name, photoURL: person.photoURL }}
          size={stackedSize}
          className={join('ring-card ring-1', index > 0 && overlapClassName)}
        />
      ))}
      {overflowCount > 0 && (
        <span
          className={join(
            'text-muted-foreground bg-muted border-border ring-card flex items-center justify-center rounded-full border ring-1',
            overlapClassName,
            OVERFLOW_BADGE_SIZE_CLASSES[stackedSize],
          )}
        >
          +{overflowCount}
        </span>
      )}
    </div>
  );
}

export default AvatarStack;
