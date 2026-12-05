import { Avatar } from '@moondreamsdev/dreamer-ui/components';

import { getInitials } from '@/utils/accountUtils';

export type UserAvatarData = {
  uid?: string;
  displayName?: string | null;
  email?: string | null;
  photoURL?: string | null;
};

type UserAvatarProps = {
  user?: UserAvatarData | null;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
};

function UserAvatar({ user, size = 'sm', className }: UserAvatarProps) {
  const knownName = user?.displayName?.trim() || user?.email;
  const displayName = knownName || 'Member';
  const initials = user?.photoURL ? undefined : getInitials(knownName || '?');

  return (
    <Avatar
      src={user?.photoURL ?? undefined}
      alt={displayName}
      title={displayName}
      initials={initials}
      size={size}
      shape='circle'
      className={className}
    />
  );
}

export default UserAvatar;
