import type { OpenPurchase } from '@apps/runway/types';

export type PlacementBefore = Pick<
  OpenPurchase,
  'needsHome' | 'lines' | 'ruleId' | 'assignedBy'
>;

/** What taking a placement back writes. `waitingAs` is who a waiting purchase is left to; unsaid, the person, whose answer then outranks rules and the bank. */
export const getUndoWrite = (
  placed: Pick<OpenPurchase, 'amountCents'>,
  before: PlacementBefore,
  waitingAs: Pick<OpenPurchase, 'ruleId' | 'assignedBy'> = {
    ruleId: null,
    assignedBy: 'person',
  },
) => {
  const waitingLines: OpenPurchase['lines'] =
    placed.amountCents > 0
      ? [{ envelopeId: null, cents: placed.amountCents, via: 'free' }]
      : [];
  return before.needsHome
    ? {
        needsHome: true,
        lines: waitingLines,
        placement: {
          ruleId: waitingAs.ruleId,
          assignedBy: waitingAs.assignedBy,
        },
      }
    : {
        needsHome: false,
        lines: before.lines,
        placement: { ruleId: before.ruleId, assignedBy: before.assignedBy },
      };
};

/** A side as an Undo of a pairing leaves it: where it stood, and after a match Runway made, never paired again unasked. */
export const toTakenBack = (
  side: OpenPurchase,
  matchedBy: OpenPurchase['assignedBy'],
): PlacementBefore => ({
  needsHome: side.needsHome,
  lines: side.lines,
  ruleId: side.ruleId,
  assignedBy:
    matchedBy === 'auto' ? (side.assignedBy ?? 'auto') : side.assignedBy,
});
