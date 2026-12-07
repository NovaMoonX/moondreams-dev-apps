import { join } from '@moondreamsdev/dreamer-ui/utils';
import { Check } from 'lucide-react';

export interface WhyListItem {
  id: string;
  label: string;
  detail?: string | null;
  /** Left out where the detail already says it (every ruled-out row), so the detail takes the row. */
  verdict?: string | null;
  isChosen?: boolean;
}

interface WhyListProps {
  items: WhyListItem[];
  /** The window or threshold the verdicts were judged by. */
  rule?: string | null;
  emptyText?: string;
}

/** Each candidate with its verdict and the chosen one marked, under the rule it was judged by. Place it inside a debug-only surface. */
function WhyList({
  items,
  rule = null,
  emptyText = 'Nothing was considered.',
}: WhyListProps) {
  const hasChosen = items.some((item) => item.isChosen);
  return (
    <div className='space-y-2'>
      {rule && <p className='text-muted-foreground text-[13px]'>{rule}</p>}
      {items.length === 0 ? (
        <p className='text-muted-foreground text-sm'>{emptyText}</p>
      ) : (
        <ul className='border-border divide-border divide-y overflow-hidden rounded-2xl border'>
          {items.map((item) => (
            <li
              key={item.id}
              className='flex min-h-11 items-start gap-3 px-4 py-2'
            >
              {hasChosen && (
                <span className='mt-0.5 grid size-5 shrink-0 place-items-center'>
                  {item.isChosen && (
                    <Check
                      className='dark:text-success size-4 text-emerald-700'
                      aria-label='Chosen'
                    />
                  )}
                </span>
              )}
              <span className='min-w-0 flex-1'>
                <span className='block text-[15px] leading-5 font-medium wrap-break-word'>
                  {item.label}
                </span>
                {item.detail && (
                  <span className='text-muted-foreground block text-[13px] leading-4 wrap-break-word'>
                    {item.detail}
                  </span>
                )}
              </span>
              {item.verdict && (
                <span
                  className={join(
                    'max-w-[45%] shrink-0 text-right text-[13px] leading-5 wrap-break-word',
                    item.isChosen
                      ? 'dark:text-success font-medium text-emerald-700'
                      : 'text-muted-foreground',
                  )}
                >
                  {item.verdict}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default WhyList;
