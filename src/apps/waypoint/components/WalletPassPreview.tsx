import type { WalletCard } from '@/lib/wallet/walletCard';

const DETAILS_SHOWN = 4;

// A pass has no dark mode: these are the colours Apple Wallet draws it in, in light and dark alike.
const PASS_COLORS = {
  background: '#2E3236',
  value: '#FFFFFF',
  label: '#F2A900',
};

function PassField({
  label,
  value,
  isLarge = false,
}: {
  label: string;
  value: string;
  isLarge?: boolean;
}) {
  return (
    <div className='min-w-0'>
      <p
        className='truncate text-[10px] leading-4 font-medium tracking-wide uppercase'
        style={{ color: PASS_COLORS.label }}
      >
        {label}
      </p>
      <p
        className={
          isLarge
            ? 'line-clamp-2 text-xl leading-7 font-semibold break-words'
            : 'line-clamp-2 text-sm leading-5 break-words'
        }
        style={{ color: PASS_COLORS.value }}
      >
        {value}
      </p>
    </div>
  );
}

interface WalletPassPreviewProps {
  card: WalletCard;
}

/** The card drawn as Apple Wallet shows it, in the pass's own colours; no barcode. */
function WalletPassPreview({ card }: WalletPassPreviewProps) {
  const [lineTwo, lineThree] = card.lines;
  const shownDetails = card.details.slice(0, DETAILS_SHOWN);
  const hiddenCount = card.details.length - shownDetails.length;

  return (
    <div className='space-y-3'>
      <div
        className='space-y-4 rounded-2xl p-4 shadow-md'
        style={{ backgroundColor: PASS_COLORS.background }}
      >
        <div style={{ color: PASS_COLORS.value }}>
          <div className='flex items-center gap-2'>
            <img
              src='/logos/by-app/waypoint/mark-dark.svg'
              alt=''
              className='h-5 w-5 shrink-0'
            />
            <p className='line-clamp-2 min-w-0 flex-1 text-sm font-semibold break-words'>
              {card.header.title}
            </p>
          </div>
          {card.header.subtitle !== null && (
            <p className='mt-0.5 truncate pl-7 text-sm'>
              {card.header.subtitle}
            </p>
          )}
        </div>
        <PassField label={card.main.label} value={card.main.value} isLarge />
        {lineTwo !== null && (
          <PassField label={lineTwo.label} value={lineTwo.value} />
        )}
        {lineThree !== null && (
          <PassField label={lineThree.label} value={lineThree.value} />
        )}
      </div>
      <p className='text-muted-foreground text-xs'>
        <span className='font-medium'>What’s never on it:</span> no money, codes
        or emails.
      </p>
      {shownDetails.length > 0 && (
        <div className='space-y-1.5'>
          <p className='text-muted-foreground text-xs font-medium'>
            On the back
          </p>
          <dl className='divide-border divide-y text-sm'>
            {shownDetails.map((detail) => (
              <div key={`${detail.label}-${detail.value}`} className='py-1.5'>
                <dt className='text-muted-foreground text-xs'>
                  {detail.label}
                </dt>
                <dd className='break-words'>{detail.value}</dd>
              </div>
            ))}
          </dl>
          {hiddenCount > 0 && (
            <p className='text-muted-foreground text-xs'>
              and {hiddenCount} more
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export default WalletPassPreview;
