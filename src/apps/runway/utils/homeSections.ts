import {
  HOME_SECTION_IDS,
  type HomeSectionId,
  type HomeSectionSetting,
} from '@apps/runway/types';
import { moveToIndex } from '@apps/runway/utils/homePins';

export const NEW_PLAN_HOME_SECTIONS: HomeSectionSetting[] = [
  { id: 'envelopes', isShown: true },
  { id: 'nextIncome', isShown: false },
  { id: 'accounts', isShown: false },
  { id: 'cards', isShown: false },
];

/** Home's sections as saved: the saved order without unknown or repeated ids, then any section the save lacks, shown, in its default place at the end. */
export function readHomeSections(saved: HomeSectionSetting[] | null) {
  const known = new Set<string>(HOME_SECTION_IDS);
  const kept = (saved ?? []).filter(
    (entry, index, all) =>
      known.has(entry.id) &&
      all.findIndex((other) => other.id === entry.id) === index,
  );
  const have = new Set(kept.map((entry) => entry.id));
  const missing = HOME_SECTION_IDS.filter((id) => !have.has(id)).map(
    (id): HomeSectionSetting => ({ id, isShown: true }),
  );
  return [...kept, ...missing];
}

/** The sections with one shown or hidden. */
export function toggleHomeSection(
  sections: HomeSectionSetting[],
  id: HomeSectionId,
  isShown: boolean,
) {
  return sections.map((entry) =>
    entry.id === id ? { ...entry, isShown } : entry,
  );
}

/** The sections with one moved to a new place among the ones listed in `rows`; any section not in `rows` (Cards below Track) keeps its own place. */
export function moveHomeSection(
  sections: HomeSectionSetting[],
  rows: HomeSectionId[],
  id: HomeSectionId,
  toIndex: number,
) {
  const inRows = new Set<HomeSectionId>(rows);
  const byId = new Map<string, HomeSectionSetting>(
    sections.map((entry) => [entry.id, entry]),
  );
  const order = moveToIndex(
    sections.filter((entry) => inRows.has(entry.id)).map((entry) => entry.id),
    id,
    toIndex,
  );
  const queue = [...order];
  return sections.map((entry) =>
    inRows.has(entry.id)
      ? (byId.get(queue.shift() ?? entry.id) ?? entry)
      : entry,
  );
}

export function isSameHomeSections(
  a: HomeSectionSetting[],
  b: HomeSectionSetting[],
) {
  return (
    a.length === b.length &&
    a.every(
      (entry, index) =>
        entry.id === b[index].id && entry.isShown === b[index].isShown,
    )
  );
}
