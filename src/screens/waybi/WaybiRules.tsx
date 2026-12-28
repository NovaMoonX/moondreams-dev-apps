import {
  WAYBI_RULES,
  WAYBI_RULES_DATE,
  WAYBI_RULES_INTRO,
} from '@shared/waybi/copy';

import Rich from './Rich';
import { WaybiDoc } from './WaybiDoc';
import { WAYBI_SUPPORT_EMAIL } from './waybiContent';

// Waybi's rules in full: what everyone agrees to before using the app (its rules screen links here, and so do both
// store pages). The words live in packages/shared/src/waybi/copy/rules.ts.

export default function WaybiRules() {
  return (
    <WaybiDoc
      title="Waybi's rules"
      intro={
        <>
          <p className='waybi-muted text-[15px]'>
            Effective {WAYBI_RULES_DATE}
          </p>
          <p>{WAYBI_RULES_INTRO}</p>
        </>
      }
    >
      <ol className='flex list-decimal flex-col gap-4 pl-6'>
        {WAYBI_RULES.map(({ title, body }) => (
          <li key={title}>
            <strong>{title}</strong> <Rich text={body} />
          </li>
        ))}
      </ol>
      <p>
        Questions? Write to{' '}
        <a href={`mailto:${WAYBI_SUPPORT_EMAIL}`}>{WAYBI_SUPPORT_EMAIL}</a>.
      </p>
    </WaybiDoc>
  );
}
