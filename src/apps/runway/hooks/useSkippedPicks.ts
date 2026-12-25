import { useAppSelector } from '@/store';
import {
  selectBills,
  selectEnvelopes,
  selectGoals,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { DateOnly } from '@apps/runway/types';
import { parseSetupAnswers, toNameKey } from '@apps/runway/utils/setupAnswers';
import { getLeftOut } from '@apps/runway/utils/setupPlan';

/** What the person picked in setup but gave no amount, and hasn't planned since. */
export function useSkippedPicks(today: DateOnly) {
  const setup = useAppSelector((state) => state.runway.plan?.setup ?? null);
  const bills = useAppSelector((state) => selectBills(state, today));
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const goals = useAppSelector((state) => selectGoals(state, today));
  const answers = parseSetupAnswers(setup, null);
  if (answers === null || answers.committedAt === null) return [];
  const plannedNames = new Set(
    [...bills, ...envelopes, ...goals].map(({ version }) =>
      toNameKey(version.payload.name),
    ),
  );
  return getLeftOut(answers, today).filter(
    (pick) => pick.isSkipped && !plannedNames.has(toNameKey(pick.name)),
  );
}
