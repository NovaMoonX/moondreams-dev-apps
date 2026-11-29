import { useEffect, useRef, useState } from 'react';

import { Check, Copy } from 'lucide-react';

import ActionRow from '@/components/ActionRow';
import { useAppSelector } from '@/store';
import { copyToClipboard } from '@/utils/clipboardUtils';
import { SALE_PAGE_PATH } from '@apps/going-once/constants';
import { selectSaleById } from '@apps/going-once/store';
import { markListingCopied } from '@apps/going-once/store/actions/itemActions';
import type { Item } from '@apps/going-once/types';
import { listingCopyText } from '@apps/going-once/utils/marketplaceCsv';

const COPIED_MS = 2000;

interface CopyListingTextRowProps {
  item: Item;
  uid: string;
}

/** Copies what buyers already see (never the private part), the sale's details and link included, and remembers who did, so Mark sold can say to take that listing down. */
function CopyListingTextRow({ item, uid }: CopyListingTextRowProps) {
  const sale = useAppSelector((state) => selectSaleById(state, item.saleId));
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  const copy = async () => {
    const didCopy = await copyToClipboard(
      sale === null
        ? listingCopyText(item, null)
        : listingCopyText(item, {
            sale,
            salePageUrl:
              sale.publicLinkId === null
                ? null
                : `${window.location.origin}${SALE_PAGE_PATH}${sale.publicLinkId}`,
            now: Date.now(),
          }),
    );
    if (timer.current !== null) window.clearTimeout(timer.current);
    if (!didCopy) {
      setState('failed');
      return;
    }
    setState('copied');
    timer.current = window.setTimeout(() => setState('idle'), COPIED_MS);
    markListingCopied(item.saleId, item.id, uid).catch(() => undefined);
  };

  return (
    <ActionRow
      isGrouped
      isRoomy
      icon={state === 'copied' ? <Check /> : <Copy />}
      label={state === 'copied' ? 'Copied' : 'Copy listing text'}
      subtitle={
        state === 'failed'
          ? "Your browser wouldn't copy it."
          : 'Name, price, description and the sale’s details'
      }
      onClick={() => void copy()}
    />
  );
}

export default CopyListingTextRow;
