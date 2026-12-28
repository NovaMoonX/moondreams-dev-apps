import { Avatar } from '@moondreamsdev/dreamer-ui/components';

import { getInitials } from '@/utils/accountUtils';

interface CatPictureProps {
  name: string;
  photoURL?: string | null;
  size?: 'xs' | 'sm' | 'lg' | '2xl';
  className?: string;
}

/**
 * The one picture of a cat in 9 Lives: their photo, or their initials when they have none. Their name always sits beside
 * it, so a screen reader skips the picture instead of saying the name twice; `alt` is what shows if the photo can't load.
 */
function CatPicture({ name, photoURL, size = 'sm', className }: CatPictureProps) {
  return (
    <Avatar
      src={photoURL ?? undefined}
      alt={name}
      initials={photoURL ? undefined : getInitials(name)}
      size={size}
      shape='circle'
      className={className}
      aria-hidden
    />
  );
}

export default CatPicture;
