import { useEffect, useRef } from 'react';

import { watchLeaveQuestion } from '@lib/app/unsavedWork';

/** Says this screen asks before it closes while `read` says so, so a tapped notification asks once instead of pressing Back into it. */
export function useLeaveQuestion(read: () => boolean) {
  const latest = useRef(read);

  useEffect(() => {
    latest.current = read;
  }, [read]);

  useEffect(() => watchLeaveQuestion(() => latest.current()), []);
}
