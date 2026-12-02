import { CircleHelp, Inbox } from 'lucide-react';
import { RULE_WORDS } from '@apps/runway/constants';
import type { useRuleNames } from '@apps/runway/hooks/useRuleNames';

type Removal = ReturnType<ReturnType<typeof useRuleNames>['describeRemoval']>;

interface RuleRemovalSummaryProps {
  removal: Removal;
}

/** Where new purchases go once rules are removed, one row per destination. */
function RuleRemovalSummary({ removal }: RuleRemovalSummaryProps) {
  const { names, destinations, more } = removal;

  return (
    <div className='scroll-cue max-h-[45dvh] space-y-3 overflow-y-auto text-left'>
      {names !== '' && <p className='text-muted-foreground text-sm'>{names}</p>}
      {destinations.length === 0 ? (
        <p className='text-sm'>{RULE_WORDS.removeNoChange}</p>
      ) : (
        <div className='space-y-1.5'>
          <p className='text-muted-foreground text-xs'>
            {RULE_WORDS.removeGoesTo}
          </p>
          <ul className='border-border divide-border divide-y rounded-xl border'>
            {destinations.map(({ key, kind, mark, title, details }) => (
              <li key={key} className='flex items-start gap-3 px-3 py-2.5'>
                <span
                  className='bg-muted text-foreground flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm leading-none font-semibold'
                  aria-hidden='true'
                >
                  {kind === 'waits' ? (
                    <Inbox className='h-4 w-4' />
                  ) : kind === 'asks' ? (
                    <CircleHelp className='h-4 w-4' />
                  ) : (
                    mark
                  )}
                </span>
                <div className='min-w-0 space-y-0.5'>
                  <p className='text-foreground text-[15px] font-medium'>
                    {title}
                  </p>
                  {details.map((detail) => (
                    <p
                      key={detail}
                      className='text-muted-foreground text-[13px]'
                    >
                      {detail}
                    </p>
                  ))}
                </div>
              </li>
            ))}
            {more > 0 && (
              <li className='text-muted-foreground px-3 py-2 text-[13px]'>
                {RULE_WORDS.removeMore(more)}
              </li>
            )}
          </ul>
        </div>
      )}
      <p className='text-muted-foreground text-xs'>
        {RULE_WORDS.removePastStay}
      </p>
    </div>
  );
}

export default RuleRemovalSummary;
