import { MAX_SOURCE_LABEL_LENGTH } from '@apps/pinch/constants';
import type { PinchOutsideChange, Recipe, Source } from '@apps/pinch/types';
import { getLinkHost, getYouTubeId } from '@apps/pinch/utils/recipeLinks';

const stripWww = (host: string) => host.replace(/^www\./i, '');

const normalizeSourceLabel = (label: string) => label.trim().toLowerCase();

export const findSourceByLabel = (
  sources: Source[],
  label: string,
  exceptId: string | null = null,
) => {
  const wanted = normalizeSourceLabel(label);
  const result =
    sources.find(
      (source) =>
        source.id !== exceptId && normalizeSourceLabel(source.label) === wanted,
    ) ?? null;

  return result;
};

export const getRecipeSource = (
  recipe: Pick<Recipe, 'sourceId'>,
  sourcesById: Map<string, Source>,
) => sourcesById.get(recipe.sourceId ?? '') ?? null;

/** A site's short link host is the same place as its usual one, so a video shared either way lands in one source. */
export const HOST_ALIASES: Record<string, string> = {
  'youtu.be': 'youtube.com',
};

export const getHostSource = (host: string, sources: Source[]) => {
  const stripped = stripWww(host);
  const label = (HOST_ALIASES[stripped.toLowerCase()] ?? stripped).slice(
    0,
    MAX_SOURCE_LABEL_LENGTH,
  );
  const wanted = normalizeSourceLabel(label);
  const existing =
    sources.find(
      (source) => normalizeSourceLabel(stripWww(source.label)) === wanted,
    ) ?? null;

  return { existing, label };
};

/** The website a source stands for, and the first video of it when it is a video channel. */
export interface SourceSite {
  host: string;
  videoId: string | null;
}

const getSiteHost = (url: string) => {
  const host = getLinkHost(url).toLowerCase();
  const result = getYouTubeId(url) === null ? host : 'youtube.com';
  return HOST_ALIASES[result] ?? result;
};

const mostCommon = (hosts: string[]) =>
  [
    ...hosts.reduce(
      (acc, host) => acc.set(host, (acc.get(host) ?? 0) + 1),
      new Map<string, number>(),
    ),
  ].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

const LOOKS_LIKE_HOST = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i;

/** For each source the site its recipes' links point at most (a how-to video counts only when nothing else does), else the site its label names. */
export const getSourceSites = (recipes: Recipe[], sources: Source[]) => {
  const linksBySource = recipes.reduce((acc, recipe) => {
    const sourceId = recipe.sourceId ?? '';
    return sourceId === ''
      ? acc
      : acc.set(sourceId, [
          ...(acc.get(sourceId) ?? []),
          ...(recipe.links ?? []),
        ]);
  }, new Map<string, NonNullable<Recipe['links']>>());

  return new Map(
    sources.flatMap((source) => {
      const links = linksBySource.get(source.id) ?? [];
      const others = links.filter((link) => link.kind !== 'HOW_TO');
      const host =
        mostCommon(
          (others.length > 0 ? others : links).map((link) =>
            getSiteHost(link.url),
          ),
        ) ??
        (LOOKS_LIKE_HOST.test(stripWww(source.label.trim()))
          ? getSiteHost(`https://${source.label.trim()}`)
          : null);
      const videoId =
        host === 'youtube.com'
          ? (links
              .map((link) => getYouTubeId(link.url))
              .find((id) => id !== null) ?? null)
          : null;
      return host === null || host === ''
        ? []
        : [[source.id, { host, videoId }] as const];
    }),
  );
};

const UNNAMED_ASSISTANTS = new Set(['unnamed assistant', 'helm']);

/** The recipes an outside assistant added that still have no source, each with the assistant's name, newest change first so a recipe added twice is given its latest assistant. */
export const getAssistantRecipes = (
  changes: PinchOutsideChange[],
  recipes: Recipe[],
) => {
  const recipesById = new Map(recipes.map((recipe) => [recipe.id, recipe]));
  return changes
    .filter(
      (change) =>
        change.kind === 'recipeAdded' &&
        change.by.kind === 'assistant' &&
        change.undoneAt === null &&
        change.recipeId !== null,
    )
    .sort((a, b) => b.createdAt - a.createdAt)
    .flatMap((change) => {
      const name = (change.by.name ?? '')
        .trim()
        .slice(0, MAX_SOURCE_LABEL_LENGTH);
      const recipe = recipesById.get(change.recipeId ?? '');
      return name === '' ||
        UNNAMED_ASSISTANTS.has(name.toLowerCase()) ||
        !recipe ||
        recipe.sourceId != null
        ? []
        : [{ recipeId: recipe.id, name }];
    })
    .filter(
      (entry, index, all) =>
        all.findIndex((other) => other.recipeId === entry.recipeId) === index,
    );
};
