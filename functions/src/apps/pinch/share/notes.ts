// Generated from src/apps/pinch/utils/notes.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import {
  MAX_RECIPE_NOTE_LENGTH,
  MAX_SPOKEN_NOTE_CHARS,
  NOTE_COOK_CHOICES,
  NOTE_STEP_ANCHOR_LENGTH,
  SOFT_MAX_RECIPE_NOTES,
} from './pinchConstants.js';
import type {
  Cook,
  NoteKind,
  RecipeNote,
  RecipeNoteBy,
  RecipeSnapshot,
} from './pinchTypes.js';
import {
  getRecipeSnapshot,
  isContentTweak,
  type RecipeContent,
} from './recipeChanges.js';

export interface NoteSummary {
  count: number;
  lastTweakAt: number | null;
}

export type TweakTracking = 'on' | 'full' | 'off';

const byNewest = (a: RecipeNote, b: RecipeNote) =>
  b.createdAt - a.createdAt || a.id.localeCompare(b.id);

export const groupNotesByRecipe = (notes: RecipeNote[]) => {
  const result = [...notes].sort(byNewest).reduce((byRecipe, note) => {
    const list = byRecipe.get(note.recipeId);
    if (list) {
      list.push(note);
    } else {
      byRecipe.set(note.recipeId, [note]);
    }
    return byRecipe;
  }, new Map<string, RecipeNote[]>());

  return result;
};

export const getNoteSummaries = (notes: RecipeNote[]) => {
  const result = notes.reduce((summaries, note) => {
    const known = summaries.get(note.recipeId);
    summaries.set(note.recipeId, {
      count: (known?.count ?? 0) + 1,
      lastTweakAt: isContentTweak(note)
        ? Math.max(known?.lastTweakAt ?? -Infinity, note.createdAt)
        : (known?.lastTweakAt ?? null),
    });
    return summaries;
  }, new Map<string, NoteSummary>());

  return result;
};

export const isNoteHistoryFull = (count: number) =>
  count >= SOFT_MAX_RECIPE_NOTES;

export const isValidNoteText = (text: string) => {
  const trimmed = text.trim();
  return trimmed !== '' && trimmed.length <= MAX_RECIPE_NOTE_LENGTH;
};

/** One journal entry in a line: a note says its day and words, a tweak what changed and why, a change what is planned and why. */
export const getNoteSummary = (
  note: RecipeNote,
  formatDay: (at: number) => string,
) => {
  const day = formatDay(note.createdAt);
  const squash = (text: string) => text.replace(/\s+/g, ' ').trim();
  const body = getSummaryBody(note, squash);
  const title = getSummaryTitle(note, day);

  return { label: body === '' ? title : `${title}:`, body };
};

const getSummaryBody = (note: RecipeNote, squash: (text: string) => string) => {
  if (note.kind === 'TWEAK') {
    return [
      (note.changes ?? []).map(squash).join('; '),
      squash(note.text ?? ''),
    ]
      .filter(Boolean)
      .join('. ');
  }
  if (note.kind === 'CHANGE') {
    return [squash(note.text ?? ''), squash(note.reason ?? '')]
      .filter(Boolean)
      .join('. ');
  }
  return squash(note.text ?? '');
};

const getSummaryTitle = (note: RecipeNote, day: string) => {
  if (note.kind === 'TWEAK') return `Changed on ${day}`;
  if (note.kind === 'CHANGE') return `A change you planned (${day})`;
  if (note.kind === 'TIP') return `A tip (${day})`;
  return `Your latest note (${day})`;
};

/** The record of a change made outside the recipe's form (a deleted source, a collection filed in bulk): dated now, with nothing to undo, since the recipe itself isn't saved. */
export const getOutsideTweak = (input: {
  id: string;
  recipeId: string;
  changes: string[];
  now: number;
}): RecipeNote => ({
  id: input.id,
  recipeId: input.recipeId,
  kind: 'TWEAK',
  text: null,
  changes: input.changes,
  cookId: null,
  stepIndex: null,
  stepText: null,
  reason: null,
  previous: null,
  resolvedAt: null,
  resolvedBy: null,
  by: { kind: 'you', name: null },
  createdAt: input.now,
  updatedAt: input.now,
});

export const getTweakReason = (text: string) => text.trim() || null;

/** A note written before the recipe's latest tweak was about the earlier version of the recipe, so it says so. */
export const getWrittenBefore = (
  note: RecipeNote,
  lastTweakAt: number | null,
) =>
  note.kind === 'NOTE' && lastTweakAt !== null && note.createdAt < lastTweakAt
    ? lastTweakAt
    : null;

/** The rules want every key on the merged document, so an edit writes back the ones an older note lacks. */
export const getMissingNoteFields = (existing: object) => ({
  ...('text' in existing ? {} : { text: null }),
  ...('changes' in existing ? {} : { changes: [] }),
  ...('cookId' in existing ? {} : { cookId: null }),
  ...('stepIndex' in existing ? {} : { stepIndex: null }),
  ...('stepText' in existing ? {} : { stepText: null }),
  ...('reason' in existing ? {} : { reason: null }),
  ...('previous' in existing ? {} : { previous: null }),
  ...('by' in existing ? {} : { by: null }),
  ...('resolvedAt' in existing ? {} : { resolvedAt: null }),
  ...('resolvedBy' in existing ? {} : { resolvedBy: null }),
});

const getLatestTweaks = (notes: RecipeNote[]) => {
  const tweaks = notes.filter(isContentTweak);
  const latestAt = Math.max(...tweaks.map((note) => note.createdAt));
  const result = tweaks.filter((note) => note.createdAt === latestAt);

  return result;
};

/** The ids of the tweaks the recipe's last save wrote (a record that only moved the photo or collections, or took a deleted source off, is not a save of the recipe and is skipped), when each can be put back: it kept what the recipe was, and the recipe has not been saved since (a later save moves its `updatedAt` past the tweak's date). Empty otherwise. */
export const getUndoableTweakIds = (
  notes: RecipeNote[],
  recipeUpdatedAt: number | null,
) => {
  const latest = getLatestTweaks(notes);
  const isUndoable =
    latest.length > 0 &&
    latest.every(
      (note) => note.previous != null && note.createdAt === recipeUpdatedAt,
    );
  const result = isUndoable ? latest.map((note) => note.id) : [];

  return result;
};

export type TweakUndoPlan =
  | { kind: 'REVERT'; fields: RecipeSnapshot }
  | { kind: 'REFUSE'; message: string };

const refuse = (message: string): TweakUndoPlan => ({
  kind: 'REFUSE',
  message,
});

/** What undoing tweaks does to the recipe as the server has it now: the recipe goes back to how the first tweak saw it, or nothing is written and the sentence says why. */
export const planTweakUndo = (
  recipe: { updatedAt: number } | null,
  tweaks: (RecipeNote | null)[],
): TweakUndoPlan => {
  if (recipe === null)
    return refuse('This recipe is gone, so there is nothing to put back.');
  const found = tweaks.filter((note) => note !== null);
  if (found.length === 0 || found.length !== tweaks.length) {
    return refuse(
      'That change was already undone or removed. Close this and look again.',
    );
  }
  const previous = found[0].previous ?? null;
  if (found.some((note) => note.kind !== 'TWEAK' || note.previous == null)) {
    return refuse(
      "This change was saved before undo existed, so it can't be put back automatically.",
    );
  }
  if (found.some((note) => note.createdAt !== recipe.updatedAt)) {
    return refuse(
      'The recipe was saved again after this change, so undoing it would lose that. Edit the recipe to change it back.',
    );
  }
  const result: TweakUndoPlan =
    previous === null
      ? refuse('There is nothing to put back.')
      : { kind: 'REVERT', fields: getRestoreFields(previous) };

  return result;
};

const getRestoreFields = (previous: RecipeSnapshot): RecipeSnapshot => ({
  ...previous,
  stepSections: previous.stepSections ?? [],
  ingredients: previous.ingredients.map((line) => ({
    ...line,
    freeText: line.freeText ?? null,
    amountText: line.amountText ?? null,
  })),
});

export type GoBackPlan =
  | { kind: 'RESTORE'; fields: RecipeSnapshot; entry: RecipeNote }
  | { kind: 'REFUSE'; message: string };

/** What going back to before a recorded change does to the recipe as the server has it now: the recipe takes that entry's snapshot and a new, undoable entry records it, or nothing is written and the sentence says why. `seenUpdatedAt` is the recipe's date as the person's screen showed it, so a save made elsewhere since refuses. */
export const planGoBack = (input: {
  recipe: (RecipeContent & { id: string; updatedAt: number }) | null;
  target: RecipeNote | null;
  seenUpdatedAt: number;
  newId: string;
  dayLabel: string;
  now: number;
}): GoBackPlan => {
  const { recipe, target } = input;
  if (recipe === null)
    return {
      kind: 'REFUSE',
      message: 'This recipe is gone, so there is nothing to go back to.',
    };
  if (target === null || target.kind !== 'TWEAK') {
    return {
      kind: 'REFUSE',
      message: 'That change was removed. Close this and look again.',
    };
  }
  if (target.previous == null) {
    return {
      kind: 'REFUSE',
      message:
        "This change was saved before going back existed, so it can't be put back.",
    };
  }
  if (recipe.updatedAt !== input.seenUpdatedAt) {
    return {
      kind: 'REFUSE',
      message:
        'The recipe was saved again while this was open, so going back would lose that. Close this and look again.',
    };
  }

  return {
    kind: 'RESTORE',
    fields: getRestoreFields(target.previous),
    entry: {
      id: input.newId,
      recipeId: recipe.id,
      kind: 'TWEAK',
      text: null,
      changes: [`Went back to before the ${input.dayLabel} change`],
      cookId: null,
      stepIndex: null,
      stepText: null,
      reason: null,
      previous: getRecipeSnapshot(recipe),
      resolvedAt: null,
      resolvedBy: null,
      by: { kind: 'you', name: null },
      createdAt: input.now,
      updatedAt: input.now,
    },
  };
};

/** An instant as "Nov 24, 6:28 PM" in the viewer's time zone, with the year only when it isn't this one. */
export const formatChangeWhen = (at: number) =>
  new Date(at).toLocaleString(undefined, {
    ...(new Date(at).getFullYear() === new Date().getFullYear()
      ? {}
      : { year: 'numeric' }),
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

/** "You", "Claude, when you asked", "Gemini, through Helm", or the assistant's own name for Nomos. An entry with no `by` is the person's. */
export const getChangeWho = (note: Pick<RecipeNote, 'by'>) => {
  const by = note.by ?? null;
  if (by === null) return 'You';
  if (by.kind === 'you') return by.name ? `${by.name}, when you asked` : 'You';
  if (by.kind === 'assistant')
    return `${by.name ?? 'An assistant'}, through Helm`;
  return by.name ?? "Helm's assistant";
};

/** The assistant's own name for a row that says "From Gemini"; null when the person made it. */
export const getMadeByName = (by: RecipeNoteBy | null | undefined) =>
  by == null || by.kind === 'you'
    ? null
    : (by.name ??
      (by.kind === 'assistant' ? 'An assistant' : "Helm's assistant"));

/** "You · Nov 24, 6:28 PM", "Gemini, through Helm · …", or the assistant's own name for Nomos. */
export const getChangeByLine = (
  note: RecipeNote,
  formatWhen: (at: number) => string,
) => `${getChangeWho(note)} · ${formatWhen(note.createdAt)}`;

/** Whether edits to a recipe are recorded as a tweak: the notes have loaded without error and the journal has room. */
export const getTweakTracking = (state: {
  isNotesReady: boolean;
  noteCount: number;
}): TweakTracking => {
  if (!state.isNotesReady) return 'off';
  return isNoteHistoryFull(state.noteCount) ? 'full' : 'on';
};

/** The latest few cooks (newest first), plus the one a note already follows when it is older than those. */
export const getNoteCookChoices = (
  cooksNewestFirst: Cook[],
  selectedCookId: string | null,
) =>
  cooksNewestFirst.filter(
    (cook, index) => index < NOTE_COOK_CHOICES || cook.id === selectedCookId,
  );

/** A day each, and the time too for a day that appears twice, so two answers never read the same. */
export const getCookChoiceLabels = (
  cooks: Cook[],
  formatDay: (at: number) => string,
  formatDayAndTime: (at: number) => string,
) => {
  const perDay = cooks.reduce(
    (counts, cook) =>
      counts.set(
        formatDay(cook.cookedAt),
        (counts.get(formatDay(cook.cookedAt)) ?? 0) + 1,
      ),
    new Map<string, number>(),
  );

  return cooks.map((cook) =>
    (perDay.get(formatDay(cook.cookedAt)) ?? 0) > 1
      ? formatDayAndTime(cook.cookedAt)
      : formatDay(cook.cookedAt),
  );
};

const NEXT_TIME = /[.!?]\s+(?=next time\b)/i;

/** A note's words from its "Next time…" sentence on, when it has one, so the advice leads and what happened before it is only a "…" away. */
export const leadWithAdvice = (text: string) => {
  const match = NEXT_TIME.exec(text);
  return match ? `…${text.slice(match.index + match[0].length)}` : text;
};

const squashText = (text: string) => text.replace(/\s+/g, ' ').trim();

/** At most `max` characters, the ellipsis included. */
const clipAtWord = (text: string, max: number) => {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > max / 2 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
};

/** The words an entry keeps to find its step again: the step with its spaces squashed, cut at a word. */
export const getStepAnchorText = (step: string) =>
  clipAtWord(squashText(step), NOTE_STEP_ANCHOR_LENGTH);

/** Whether a step still reads as the words an entry kept: whole when it kept the whole step, else the same beginning, so changing the clip length never strands stored entries. */
const readsAs = (step: string, kept: string) => {
  const squashed = squashText(step);
  if (!kept.endsWith('…')) return squashed === kept;
  const beginning = kept.slice(0, -1);
  return beginning !== '' && squashed.startsWith(beginning);
};

/** Where an entry about a step is written: the step's number (0-based) and its first words, or both null for the whole recipe or a step that does not exist. */
export const getStepAnchor = (steps: string[], index: number | null) => {
  const step = index === null ? undefined : steps[index];
  return step === undefined || index === null
    ? { stepIndex: null, stepText: null }
    : { stepIndex: index, stepText: getStepAnchorText(step) };
};

/**
 * The step an entry is about in the recipe as it is now: its number while that step still reads as it did, the step its words moved to, or null when the entry is for the whole recipe or its step was rewritten or removed (it then reads as a recipe-wide entry that says so).
 * An entry written without the step's words trusts its number.
 */
export const resolveNoteStep = (
  note: Pick<RecipeNote, 'stepIndex' | 'stepText'>,
  steps: string[],
) => {
  const index = note.stepIndex ?? null;
  if (index === null) return null;
  const text = note.stepText ?? null;
  if (text === null) return index < steps.length ? index : null;
  if (steps[index] !== undefined && readsAs(steps[index], text)) {
    return index;
  }
  const moved = steps.flatMap((step, at) => (readsAs(step, text) ? [at] : []));
  if (moved.length === 0) return null;
  // Two steps can read the same ("Stir."): the one nearest where the entry was written, the later one when both are, since a step is added more often than taken out.
  return moved.reduce((nearest, at) =>
    Math.abs(at - index) <= Math.abs(nearest - index) ? at : nearest,
  );
};

/** Whether an entry was written about a step that has since been rewritten or removed. */
export const isStepLost = (
  note: Pick<RecipeNote, 'stepIndex' | 'stepText'>,
  steps: string[],
) => (note.stepIndex ?? null) !== null && resolveNoteStep(note, steps) === null;

const KIND_RANK: Record<NoteKind, number> = {
  TIP: 0,
  CHANGE: 1,
  NOTE: 2,
  TWEAK: 3,
};

/** The entries a person writes to be read while cooking (never a tweak), in the order they show: tips, planned changes, then notes, each newest first. */
export const isStepEntry = (note: RecipeNote) =>
  note.kind !== 'TWEAK' && !isDoneChange(note);

/** A CHANGE the person still means to make. */
export const isOpenChange = (note: RecipeNote) =>
  note.kind === 'CHANGE' && (note.resolvedAt ?? null) === null;

/** A CHANGE the person marked done, by an edit or on its own. */
export const isDoneChange = (note: RecipeNote) =>
  note.kind === 'CHANGE' && (note.resolvedAt ?? null) !== null;

/** The planned changes an edit took care of, oldest first. */
export const getChangesDoneBy = (notes: RecipeNote[], tweakId: string) =>
  notes
    .filter((note) => isDoneChange(note) && note.resolvedBy === tweakId)
    .sort((a, b) => a.createdAt - b.createdAt);

/** The edits that could have taken care of a change: the recipe's recorded edits since it was written, newest first, at most `limit`. */
export const getResolveCandidates = (
  notes: RecipeNote[],
  change: RecipeNote,
  limit: number,
) =>
  notes
    .filter(
      (note) =>
        note.kind === 'TWEAK' &&
        note.recipeId === change.recipeId &&
        note.createdAt >= change.createdAt,
    )
    .sort(byNewest)
    .slice(0, limit);

/** Entries with no cook (or a cook that is gone) written in the day after this cook and before the recipe's next one: most likely written about it, so its page offers to link them. */
export const getUnlinkedNearCook = (
  notes: RecipeNote[],
  cook: Pick<Cook, 'id' | 'recipeId' | 'cookedAt'>,
  cooks: Pick<Cook, 'id' | 'recipeId' | 'cookedAt'>[],
  windowMs: number,
) => {
  const cookIds = new Set(cooks.map((entry) => entry.id));
  const nextAt = cooks
    .filter(
      (entry) =>
        entry.recipeId === cook.recipeId && entry.cookedAt > cook.cookedAt,
    )
    .reduce((soonest, entry) => Math.min(soonest, entry.cookedAt), Infinity);
  const endAt = Math.min(cook.cookedAt + windowMs, nextAt);

  return notes.filter(
    (note) =>
      note.recipeId === cook.recipeId &&
      note.kind !== 'TWEAK' &&
      (note.cookId == null || !cookIds.has(note.cookId)) &&
      note.createdAt >= cook.cookedAt &&
      note.createdAt < endAt,
  );
};

export const sortStepEntries = (notes: RecipeNote[]) =>
  [...notes]
    .filter(isStepEntry)
    .sort(
      (a, b) =>
        KIND_RANK[a.kind] - KIND_RANK[b.kind] ||
        b.createdAt - a.createdAt ||
        a.id.localeCompare(b.id),
    );

const groupedByNotes = new WeakMap<
  RecipeNote[],
  WeakMap<string[], ReturnType<typeof buildEntryGroups>>
>();

const buildEntryGroups = (notes: RecipeNote[], steps: string[]) => {
  const entries = sortStepEntries(notes);
  const byStep = entries.reduce((groups, entry) => {
    const at = resolveNoteStep(entry, steps);
    if (at !== null) groups.set(at, [...(groups.get(at) ?? []), entry]);
    return groups;
  }, new Map<number, RecipeNote[]>());
  const wholeRecipe = entries.filter(
    (entry) => resolveNoteStep(entry, steps) === null,
  );

  return { byStep, wholeRecipe };
};

/** A recipe's tips, changes and notes split by the step they are about, and the ones for the whole recipe. An entry whose step was rewritten lands in the whole recipe. The answer is kept per list of notes and list of steps, which the store replaces only when they change, so a screen that re-renders with a timer never groups again. */
export const groupEntriesByStep = (notes: RecipeNote[], steps: string[]) => {
  const bySteps = groupedByNotes.get(notes) ?? new WeakMap();
  groupedByNotes.set(notes, bySteps);
  const known = bySteps.get(steps);
  if (known) return known;
  const result = buildEntryGroups(notes, steps);
  bySteps.set(steps, result);
  return result;
};

/** The note the cooking screen leads with before the first step: the latest NOTE that is not about one step (a step's own notes show with it). */
export const getLastTimeNote = (notes: RecipeNote[], steps: string[]) =>
  [...notes]
    .filter(
      (note) => note.kind === 'NOTE' && resolveNoteStep(note, steps) === null,
    )
    .sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id))[0] ??
  null;

/** The reasons of the changes being applied, as the one reason the tweak keeps: each different one once, in the order the changes were written. */
export const getJoinedChangeReason = (changes: RecipeNote[]) => {
  const reasons = changes
    .map((change) => squashText(change.reason ?? '').replace(/[.!?]+$/, ''))
    .filter(
      (reason, index, all) => reason !== '' && all.indexOf(reason) === index,
    );
  const joined = reasons.join('. ');
  const result =
    joined === '' ? null : clipAtWord(joined, MAX_RECIPE_NOTE_LENGTH);

  return result;
};

const SPOKEN_KINDS = { TIPS: 'TIP', NOTES: 'NOTE', CHANGES: 'CHANGE' } as const;

/** What a person hears for the tips, the notes or the planned changes of the step on screen, each kind on its own. The tips are advice for any cook; the notes are their own, so each says when it was written. Null when there is nothing to say. */
export const getSpokenEntries = (
  entries: RecipeNote[],
  which: keyof typeof SPOKEN_KINDS,
  formatDay: (at: number) => string,
) => {
  const wanted = entries.filter(
    (entry) =>
      entry.kind === SPOKEN_KINDS[which] &&
      (which === 'TIPS' || isStepEntry(entry)),
  );
  if (wanted.length === 0) return null;

  const sentences = wanted.map((entry) => {
    const text = clipAtWord(
      squashText(entry.text ?? ''),
      MAX_SPOKEN_NOTE_CHARS,
    );
    const end = (value: string) => (/[.!?]$/.test(value) ? value : `${value}.`);
    if (entry.kind === 'TIP') return `Tip: ${end(text)}`;
    if (entry.kind === 'CHANGE') {
      const reason = squashText(entry.reason ?? '');
      return `A change you planned: ${end(text)}${reason === '' ? '' : ` Because ${end(reason.charAt(0).toLowerCase() + reason.slice(1))}`}`;
    }
    return `Your note from ${formatDay(entry.createdAt)}: ${end(text)}`;
  });

  return sentences.join(' ');
};
