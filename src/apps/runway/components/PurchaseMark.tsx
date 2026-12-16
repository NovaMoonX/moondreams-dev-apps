import BrandLogoTile from '@/components/BrandLogoTile';
import { brandLogoUrl } from '@/utils/brandLogoUtils';
import ItemBadge from '@apps/runway/components/ItemBadge';

interface PurchaseMarkProps {
  logo: string | null;
  /** The merchant's website, which finds a logo when the bank sent none. */
  domain: string | null;
  name: string;
  emoji: string | null;
}

/** A merchant's logo at 40px, else the one its website has, falling back to the badge of the envelope it went to when there is none or it fails to load. */
function PurchaseMark({ logo, domain, name, emoji }: PurchaseMarkProps) {
  return (
    <BrandLogoTile
      src={
        logo?.startsWith('https://')
          ? logo
          : domain === null
            ? null
            : brandLogoUrl(domain)
      }
      className='border-border size-10 shrink-0 rounded-xl border p-1'
      fallback={<ItemBadge name={name} emoji={emoji} />}
    />
  );
}

export default PurchaseMark;
