export interface SplitLine {
  /** Whole cents still to place; negative when the boxes add up to more than the total. */
  remainingCents: number;
  status: 'placed' | 'short' | 'over';
}

const toCents = (text: string | undefined) => {
  const value = Number(text);
  return text === undefined || text.trim() === '' || !Number.isFinite(value)
    ? 0
    : Math.round(value * 100);
};

/** What the running line under a set-amounts split says: how much of the total the boxes place. */
export function getSplitLine(
  totalAmount: number,
  amounts: Record<string, string>,
  memberIds: string[],
): SplitLine {
  const placed = memberIds.reduce((sum, uid) => sum + toCents(amounts[uid]), 0);
  const remainingCents = Math.round(totalAmount * 100) - placed;
  return {
    remainingCents,
    status:
      remainingCents === 0 ? 'placed' : remainingCents > 0 ? 'short' : 'over',
  };
}

/** Fills the empty boxes with an even share of what is still to place, or adds that share to every box when none is empty. Whole cents, and the boxes then add up to the total. */
export function fillRestEvenly(
  totalAmount: number,
  amounts: Record<string, string>,
  memberIds: string[],
): Record<string, string> {
  const { remainingCents } = getSplitLine(totalAmount, amounts, memberIds);
  if (remainingCents <= 0 || memberIds.length === 0) {
    return amounts;
  }
  const empty = memberIds.filter((uid) => toCents(amounts[uid]) === 0);
  const targets = empty.length > 0 ? empty : memberIds;
  const base = Math.floor(remainingCents / targets.length);
  const extra = remainingCents - base * targets.length;
  return {
    ...amounts,
    ...Object.fromEntries(
      targets.map((uid, index) => [
        uid,
        (
          (toCents(amounts[uid]) + base + (index < extra ? 1 : 0)) /
          100
        ).toFixed(2),
      ]),
    ),
  };
}
