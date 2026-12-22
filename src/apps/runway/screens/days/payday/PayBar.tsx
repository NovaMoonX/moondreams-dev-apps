import { useValuesHidden } from '@/hooks/useValuesHidden';
import type { getPaySplit } from '@apps/runway/utils/homeCards';

function PayBar({ split }: { split: ReturnType<typeof getPaySplit> }) {
  const { isHidden } = useValuesHidden();
  return (
    <div
      className='bg-muted flex h-3 gap-0.5 overflow-hidden rounded-full'
      aria-hidden='true'
    >
      {!isHidden &&
        split.parts
          .filter((part) => part.cents > 0)
          .map(({ part, cents }) => (
            <span
              key={part}
              style={{
                width: `${(cents / split.drawnCents) * 100}%`,
                background: `var(--runway-${part}-ink)`,
              }}
            />
          ))}
    </div>
  );
}

export default PayBar;
