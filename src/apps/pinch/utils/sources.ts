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

/** The website a source stands for, or a video of it when its name may be a channel's. */
export interface SourceSite {
  host: string | null;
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

const toNameKey = (name: string) =>
  name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** Whether a video channel's name is the source's own name, so its picture stands for the source and not for one video on one of its recipes. */
export const isSameChannelName = (channel: string, label: string) => {
  const a = toNameKey(channel);
  const b = toNameKey(label);
  return (
    a.length >= 3 &&
    b.length >= 3 &&
    (a === b || a.includes(b) || b.includes(a))
  );
};

const isNamedForHost = (host: string, label: string) => {
  const parts = host.split('.').slice(0, -1);
  return [parts.join(''), parts.at(-1) ?? ''].some((part) =>
    isSameChannelName(part, label),
  );
};

/**
 * For each source the website its name is, else the site its recipes' original-recipe links point at most when that site has the source's name; a source with neither
 * gets the first video of its recipes, whose channel stands for it only when the channel has the source's name. An article or
 * other side link never decides, since it is reading beside the recipe rather than where it came from.
 */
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
      const label = stripWww(source.label.trim());
      const host = LOOKS_LIKE_HOST.test(label)
        ? getSiteHost(`https://${label}`)
        : mostCommon(
            links
              .filter((link) => link.kind === 'ORIGINAL')
              .map((link) => getSiteHost(link.url))
              .filter(
                (linkHost) =>
                  linkHost !== 'youtube.com' && isNamedForHost(linkHost, label),
              ),
          );
      const videoId =
        host === null
          ? (links
              .filter(
                (link) => link.kind === 'HOW_TO' || link.kind === 'ORIGINAL',
              )
              .map((link) => getYouTubeId(link.url))
              .find((id) => id !== null) ?? null)
          : null;
      return (host === null || host === '') && videoId === null
        ? []
        : [[source.id, { host: host || null, videoId }] as const];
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
