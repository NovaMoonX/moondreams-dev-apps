/** What Spend's card counts: the purchases the walk goes through, and of those the rows under "Might be in twice". */
export const getSpendCardCounts = (sections: {
  charges: readonly unknown[];
  maybeTwice: readonly unknown[];
}) => ({
  toPlaceCount: sections.charges.length + sections.maybeTwice.length,
  twiceCount: sections.maybeTwice.length,
});
