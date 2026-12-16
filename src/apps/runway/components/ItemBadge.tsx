import { join } from '@moondreamsdev/dreamer-ui/utils';

import BrandLogoTile from '@/components/BrandLogoTile';
import { useItemLogo } from '@apps/runway/hooks/useItemLogo';

interface ItemBadgeProps {
  name: string;
  emoji: string | null;
  /** A bill or cost: its logo is drawn when it has one and no emoji of its own. */
  itemId?: string | null;
}

/** The small square an item wears in a list: its logo when it has one, else its emoji, else the first letter of its name. */
function ItemBadge({ name, emoji, itemId = null }: ItemBadgeProps) {
  const logo = useItemLogo(itemId);
  const label = emoji ?? Array.from(name.trim())[0]?.toUpperCase() ?? '';

  const badge = (
    <span
      className={join(
        'border-border bg-accent text-foreground grid size-10 shrink-0 place-items-center rounded-xl border text-lg leading-none font-semibold',
        emoji !== null && '[text-shadow:0_0_1.5px_rgb(0_0_0/0.55)]',
      )}
      aria-hidden='true'
    >
      {label}
    </span>
  );
  return (
    <BrandLogoTile
      src={logo}
      className='border-border size-10 shrink-0 rounded-xl border p-1'
      fallback={badge}
    />
  );
}

export default ItemBadge;
