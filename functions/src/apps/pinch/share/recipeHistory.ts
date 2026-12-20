import type { Firestore } from 'firebase-admin/firestore';

import { getMadeByName, isOpenChange, resolveNoteStep } from './notes.js';
import type { RecipeNote } from './pinchTypes.js';

const SHOWN_PER_LIST = 20;
const SUMMARY_LIMIT = 240;

const clipAt = (text: string, limit: number) =>
  text.length <= limit ? text : `${text.slice(0, limit - 1).trimEnd()}…`;

const newestFirst = (a: RecipeNote, b: RecipeNote) => b.createdAt - a.createdAt;

const toWhen = (at: number) => new Date(at).toISOString();

const readWords = (value: unknown) =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : null;

const readNotes = async (firestore: Firestore, uid: string, id: string) => {
  const snapshot = await firestore
    .collection(`apps/pinch/kitchens/${uid}/notes`)
    .where('recipeId', '==', id)
    .get();
  return snapshot.docs
    .map((doc) => ({ ...(doc.data() as RecipeNote), id: doc.id }))
    .filter((note) => typeof note.createdAt === 'number');
};

const toStep = (note: RecipeNote, steps: string[], canQuoteSteps: boolean) => {
  const at = resolveNoteStep(note, steps);
  return {
    step: at === null ? null : at + 1,
    ...(canQuoteSteps && note.stepText != null && { stepWords: note.stepText }),
  };
};

type ChangeContent =
  'steps' | 'description' | 'ingredients' | 'quoted' | 'nutrition' | 'other';

const STEP_LINE =
  /^(Step \d+ now reads|Added step \d|Removed step \d|(Removed|Renamed) the section “|Took step \d+ out of its section$|Took \d+ steps out of their sections$|Moved step \d+ to “|Moved \d+ steps to “)/;

const OTHER_LINE =
  /^(Renamed to “|Serves \S+ → |Categories: |Source (removed$|“.*” removed$|set to “|changed to )|Went back to before the |(Added to|Taken out of) (the “.*” collection|a collection|\d+ )|(Prep|Cook) time |Steps (reordered|sorted into sections|taken out of their sections|split into sections)$|Photo (added|changed|removed)$|(Added|Removed|Changed) (a link|the how-to link)$|Links reordered$|Keeping it: |and \d+ more$|The recipe changed$)/;

const kindOfChange = (line: string): ChangeContent => {
  if (/^(Calories|Protein|Carbs|Fat) /.test(line)) return 'nutrition';
  if (STEP_LINE.test(line)) return 'steps';
  if (
    /^(Description:|Description changed$|(Added a|Removed the) description$)/.test(
      line,
    )
  ) {
    return 'description';
  }
  if (OTHER_LINE.test(line)) return 'other';
  return line.includes('“') ? 'quoted' : 'ingredients';
};

const GENERIC_LINE: Record<Exclude<ChangeContent, 'other'>, string> = {
  steps: 'Changed the steps',
  description: 'Changed the description',
  ingredients: 'Changed the ingredients',
  quoted: 'Changed the recipe',
  nutrition: 'Changed the nutrition',
};

/** An edit's lines with what a switched-off category covers (step words, the description, ingredient lines) said only as the kind of change; nutrition values never show, since nutrition is never shared. */
const toSummaryLines = (lines: string[], granted: ReadonlySet<string>) => {
  const isShown = (kind: ChangeContent) =>
    kind === 'other' ||
    (kind !== 'nutrition' &&
      (kind === 'quoted'
        ? granted.has('recipeIngredients') && granted.has('fullRecipes')
        : kind === 'ingredients'
          ? granted.has('recipeIngredients')
          : granted.has('fullRecipes')));
  const shown = lines.map((line) => {
    const kind = kindOfChange(line);
    return kind === 'other' || isShown(kind) ? line : GENERIC_LINE[kind];
  });
  return Array.from(new Set(shown));
};

const toWho = (note: RecipeNote) => getMadeByName(note.by) ?? 'you';

const more = (all: unknown[]) =>
  all.length > SHOWN_PER_LIST ? all.length - SHOWN_PER_LIST : 0;

/** Whether an edit can be taken back: it kept the recipe as it was before. */
export const canTakeBack = (note: RecipeNote) =>
  note.kind === 'TWEAK' && note.previous != null;

/**
 * What a recipe's journal says, for the assistant: the person's notes, tips, planned changes and the history of edits, each newest first and capped. Edits carry one line of what changed and never the recipe as it was before them. The caller has already checked the notes category is on; `granted` is every category the person shares, and an edit's lines that quote steps, the description or ingredients are said generically when theirs is off.
 */
export const readRecipeNotes = async (
  firestore: Firestore,
  uid: string,
  recipeId: string,
  steps: string[],
  granted: ReadonlySet<string>,
) => {
  const canQuoteSteps = granted.has('fullRecipes');
  const all = await readNotes(firestore, uid, recipeId);
  const ofKind = (kind: RecipeNote['kind']) =>
    all.filter((note) => note.kind === kind).sort(newestFirst);
  const notes = ofKind('NOTE').filter((note) => readWords(note.text) !== null);
  const tips = ofKind('TIP').filter((note) => readWords(note.text) !== null);
  const planned = ofKind('CHANGE').filter(
    (note) => isOpenChange(note) && readWords(note.text) !== null,
  );
  const edits = ofKind('TWEAK');
  const counts = {
    notes: more(notes),
    tips: more(tips),
    plannedChanges: more(planned),
    changes: more(edits),
  };
  const left = Object.entries(counts).filter(([, count]) => count > 0);
  return {
    notes: notes.slice(0, SHOWN_PER_LIST).map((note) => ({
      when: toWhen(note.createdAt),
      by: toWho(note),
      text: readWords(note.text),
      ...toStep(note, steps, canQuoteSteps),
    })),
    tips: tips.slice(0, SHOWN_PER_LIST).map((note) => ({
      when: toWhen(note.createdAt),
      by: toWho(note),
      text: readWords(note.text),
      ...toStep(note, steps, canQuoteSteps),
    })),
    plannedChanges: planned.slice(0, SHOWN_PER_LIST).map((note) => ({
      when: toWhen(note.createdAt),
      text: readWords(note.text),
      reason: readWords(note.reason),
      ...toStep(note, steps, canQuoteSteps),
    })),
    changes: edits.slice(0, SHOWN_PER_LIST).map((note) => ({
      id: note.id,
      when: toWhen(note.createdAt),
      by: toWho(note),
      summary: clipAt(
        toSummaryLines(
          (Array.isArray(note.changes) ? note.changes : []).filter(
            (line): line is string => typeof line === 'string',
          ),
          granted,
        ).join('; '),
        SUMMARY_LIMIT,
      ),
      reason: readWords(note.text),
      canTakeBack: canTakeBack(note),
    })),
    ...(left.length > 0 && {
      notShown: left.map(
        ([list, count]) => `and ${count} more in ${list} (older)`,
      ),
    }),
  };
};

/** How many of each kind of entry a recipe's journal holds, for a one-line read. */
export const countRecipeNotes = (all: RecipeNote[]) => ({
  notes: all.filter((note) => note.kind === 'NOTE').length,
  tips: all.filter((note) => note.kind === 'TIP').length,
  edits: all.filter((note) => note.kind === 'TWEAK').length,
  planned: all.filter(isOpenChange).length,
  latestAt: all.reduce((latest, note) => Math.max(latest, note.createdAt), 0),
});
