import { HOLDS_PROMPT_WORDS } from '@apps/runway/constants';

/** The small dot after an item's name while the account its money waits in is still to be chosen. */
function KeptInMark() {
  return (
    <span
      className='bg-primary ml-1.5 inline-block shrink-0 size-2 rounded-full align-middle'
      title={HOLDS_PROMPT_WORDS.unchosenMark}
      aria-hidden='true'
    />
  );
}

export default KeptInMark;
