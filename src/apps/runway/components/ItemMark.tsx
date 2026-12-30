import BrandLogoTile from '@/components/BrandLogoTile';
import { useAppSelector } from '@/store';
import { useItemLogo } from '@apps/runway/hooks/useItemLogo';
import { selectItemLooks } from '@apps/runway/store/selectors/runwaySelectors';

interface ItemMarkProps {
  itemId: string;
  name: string;
}

/** An item's logo, else its emoji, at an action row's icon size, or the first letter of its name when it has neither. */
function ItemMark({ itemId, name }: ItemMarkProps) {
  const logo = useItemLogo(itemId);
  const emoji = useAppSelector(
    (state) => selectItemLooks(state).get(itemId)?.emoji ?? null,
  );

  return (
    <BrandLogoTile
      src={logo}
      className='border-border size-5 shrink-0 rounded border p-px'
      fallback={
        <span
          className='inline-grid size-5 shrink-0 place-items-center text-sm leading-none font-semibold'
          aria-hidden='true'
        >
          {emoji ?? Array.from(name.trim())[0]?.toUpperCase() ?? ''}
        </span>
      }
    />
  );
}

export default ItemMark;
