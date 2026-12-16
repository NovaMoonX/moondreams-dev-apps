import type { ReactNode } from 'react';

import BrandLogoTile from '@/components/BrandLogoTile';
import type { OpenLink } from '@apps/runway/types';
import { getBankLogoSrc } from '@apps/runway/utils/bankLogo';

interface BankLogoProps {
  link: Pick<OpenLink, 'institutionLogo' | 'institutionDomain'> | null;
  /** The bank's name, which finds a well-known bank's logo when the link has none or there is no link. */
  name: string;
  /** The tile's size, radius and border. */
  className: string;
  fallback: ReactNode;
}

/** A bank's logo on a logo tile, or `fallback` when there is none or it fails to load. */
function BankLogo({ link, name, className, fallback }: BankLogoProps) {
  return (
    <BrandLogoTile
      src={getBankLogoSrc(link, name)}
      className={className}
      fallback={fallback}
    />
  );
}

export default BankLogo;
