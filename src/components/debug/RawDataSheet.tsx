import { useMemo, useState } from 'react';

import CopyTextButton from '@/components/CopyTextButton';
import DetailSheet from '@/components/DetailSheet';
import HideDetailsToggle from '@/components/debug/HideDetailsToggle';
import { hideAmountsAndNames } from '@/utils/hideDetailsUtils';

interface RawDataSheetProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  value: unknown;
  subtitle?: string;
  /** The hosting sheet's own switch, so one choice covers this and its copied report; the sheet keeps its own when not given. */
  isHiding?: boolean;
  onHidingChange?: (isHiding: boolean) => void;
}

const readJson = (value: unknown, isHiding: boolean) => {
  try {
    const shown = isHiding ? hideAmountsAndNames(value) : value;
    return { text: JSON.stringify(shown, null, 2) ?? 'undefined', error: null };
  } catch (error) {
    return {
      text: null,
      error: error instanceof Error ? error.message : String(error),
    };
  }
};

/** The raw JSON of a record in a sheet, with a switch to blank amounts and names and Copy JSON. Place it inside a debug-only surface. */
function RawDataSheet({
  isOpen,
  onClose,
  title,
  value,
  subtitle,
  isHiding: hostHiding,
  onHidingChange,
}: RawDataSheetProps) {
  const [ownHiding, setOwnHiding] = useState(false);
  const isHiding = hostHiding ?? ownHiding;
  const setIsHiding = onHidingChange ?? setOwnHiding;
  const { text, error } = useMemo(
    () => readJson(value, isHiding),
    [value, isHiding],
  );

  return (
    <DetailSheet isOpen={isOpen} onClose={onClose} title={title}>
      <div className='space-y-3'>
        {subtitle && (
          <p className='text-muted-foreground text-sm'>{subtitle}</p>
        )}
        <div className='flex items-center justify-between gap-3'>
          <HideDetailsToggle isHiding={isHiding} onHidingChange={setIsHiding} />
          {text !== null && (
            <CopyTextButton
              isCompact
              variant='secondary'
              label='Copy JSON'
              className='shrink-0 whitespace-nowrap'
              text={text}
            />
          )}
        </div>
        {text !== null ? (
          <pre className='bg-muted/60 text-foreground max-h-[60dvh] overflow-auto rounded-xl p-3 font-mono text-xs leading-relaxed'>
            {text}
          </pre>
        ) : (
          <div className='bg-muted/60 rounded-xl p-3 text-sm'>
            <p className='font-medium'>Couldn’t show this value</p>
            <p className='text-muted-foreground font-mono text-xs wrap-break-word'>
              {error}
            </p>
          </div>
        )}
      </div>
    </DetailSheet>
  );
}

export default RawDataSheet;
