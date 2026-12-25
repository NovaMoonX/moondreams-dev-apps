// Off because the owner answers in chat. What else to turn back on with it:
// docs/decisions/2026-12-25-answers-in-chat.md
export const IS_PIPELINE_ON = false as boolean;

export const MEMBER_SEARCH_THRESHOLD = 8;

export const APP_SEARCH_THRESHOLD = 8;

export const AVAILABLE_USERS_PREVIEW = 5;

export const USAGE_SEARCH_THRESHOLD = 8;

export const USAGE_PREVIEW_ROWS = 8;

export { CANVAS_CLASS, CARD_CLASS, LIST_CARD_CLASS, SURFACE_CLASS } from '@/ui/siteSurface';

/** A disabled button that keeps a hairline and text readable at about 3:1. */
export const DISABLED_CLASS =
  'disabled:border disabled:border-border disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100';

/** What waits on the owner: one accent for the figure, dot and card edge. */
export const WAITING_TEXT_CLASS = 'text-indigo-600 dark:text-indigo-400';

export const WAITING_DOT_CLASS =
  'bg-indigo-500 ring-4 ring-indigo-500/15 dark:bg-indigo-400 dark:ring-indigo-400/20';

export const WAITING_EDGE_CLASS =
  'border-l-2 border-l-indigo-500 dark:border-l-indigo-400';
