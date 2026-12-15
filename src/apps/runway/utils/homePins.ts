/** The saved pins that still name a listed envelope, in the saved order, without repeats. */
export function readHomePins(saved: string[] | null, liveIds: string[]) {
  const live = new Set(liveIds);
  const result = Array.from(new Set(saved ?? [])).filter((id) => live.has(id));
  return result;
}

/** The new live pins followed by the saved ones this device doesn't list (archived, ended or not synced yet), so a restored envelope keeps its pin. */
export function withHiddenPins(
  pins: string[],
  saved: string[] | null,
  liveIds: string[],
) {
  const live = new Set(liveIds);
  const hidden = (saved ?? []).filter((id) => !live.has(id));
  const result = Array.from(new Set([...pins, ...hidden]));
  return result;
}

/** The pins in the wanted order, with any pin the order doesn't name kept after them and any it names that isn't pinned left out. */
export function orderPins(pins: string[], order: string[]) {
  const pinned = new Set(pins);
  const named = new Set(order);
  const result = [
    ...order.filter((id) => pinned.has(id)),
    ...pins.filter((id) => !named.has(id)),
  ];
  return result;
}

/** The ids with one moved to a new index, the others keeping their order. */
export function moveToIndex(ids: string[], id: string, toIndex: number) {
  const rest = ids.filter((current) => current !== id);
  if (rest.length === ids.length) return ids;
  const result = [...rest.slice(0, toIndex), id, ...rest.slice(toIndex)];
  return result;
}

/** Home's tiles: the pinned ones in the person's order, then the rest with money before empty, each group kept in plan order. */
export function orderHomeTiles<T extends { item: { id: string } }>(
  entries: T[],
  pins: string[],
  hasMoney: (entry: T) => boolean,
  count: number,
) {
  const byId = new Map(entries.map((entry) => [entry.item.id, entry]));
  const pinned = pins.flatMap((id) => {
    const entry = byId.get(id);
    return entry ? [entry] : [];
  });
  const pinnedIds = new Set(pins);
  const rest = entries.filter((entry) => !pinnedIds.has(entry.item.id));
  const result = [
    ...pinned,
    ...rest.filter(hasMoney),
    ...rest.filter((entry) => !hasMoney(entry)),
  ].slice(0, count);
  return result;
}
