import { join } from '@moondreamsdev/dreamer-ui/utils';

import type { Cat } from '../types';
import CatPicture from './CatPicture';

interface CatAvatarItemProps {
  cat: Cat;
  selected?: boolean;
  onClick?: (cat: Cat) => void;
}

function CatAvatarItem({ cat, selected = false, onClick }: CatAvatarItemProps) {
  return (
    <button
      type='button'
      onClick={() => onClick?.(cat)}
      className={join(
        'flex flex-col items-center gap-2 rounded-lg p-2 text-center transition hover:bg-muted/40',
        selected && 'bg-muted/60 ring-2 ring-primary',
      )}
    >
      <CatPicture name={cat.name} photoURL={cat.photoURL} size='2xl' />
      <div>
        <p className='font-medium leading-tight'>{cat.name}</p>
        <p className='text-sm text-muted-foreground leading-tight'>{cat.breed}</p>
      </div>
    </button>
  );
}

export default CatAvatarItem;
