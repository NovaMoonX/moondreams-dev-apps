export type ModelRole =
  | 'interpret'
  | 'quick'
  | 'style'
  | 'topicWrite'
  | 'topicOverview'
  | 'daySummary'
  | 'reflect'
  | 'research'
  | 'converse'
  | 'revise'
  | 'readEmail'
  | 'recipeCare';

export interface ModelUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  /** Every token written to the prompt cache, at either lifetime. */
  cacheWriteTokens: number;
  /** The part of `cacheWriteTokens` written to the one-hour cache, which costs more than the five-minute one. */
  cacheWrite1hTokens: number;
}

interface TokenPrice {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  cacheWrite1h: number;
}

interface ModelSpec {
  id: string;
  effort: 'low' | 'medium' | 'high';
  /** Whether the model accepts the API's server-side fallback list; a Haiku-class model refuses it with a 400. */
  hasServerFallback: boolean;
  /** The web search tool version the model takes; the newest when omitted. A Haiku-class model takes the 2025-03-05 one. */
  webSearchTool?: 'web_search_20250305' | 'web_search_20260209';
  /** US dollars per million tokens. */
  price: TokenPrice;
}

const SONNET_PRICE: TokenPrice = {
  input: 2,
  output: 10,
  cacheRead: 0.1,
  cacheWrite: 2.5,
  cacheWrite1h: 4,
};

const HAIKU_PRICE: TokenPrice = {
  input: 0.1,
  output: 0.5,
  cacheRead: 0.01,
  cacheWrite: 0.125,
  cacheWrite1h: 0.2,
};

/** Prices follow Anthropic's pricing page (platform.claude.com/docs/en/about-claude/pricing) as read on 2026-12-21. Haiku's dearer prices for a prompt over 100,000 tokens are not counted: usage here is often summed across a loop's requests, and that price is set per request. */
export const MODELS: Record<ModelRole, ModelSpec> = {
  interpret: {
    id: 'claude-sonnet-5-5',
    effort: 'low',
    hasServerFallback: true,
    price: SONNET_PRICE,
  },
  quick: {
    id: 'claude-haiku-5-5',
    effort: 'low',
    hasServerFallback: false,
    price: HAIKU_PRICE,
  },
  style: {
    id: 'claude-haiku-5-5',
    effort: 'low',
    hasServerFallback: false,
    price: HAIKU_PRICE,
  },
  topicWrite: {
    id: 'claude-sonnet-5-5',
    effort: 'low',
    hasServerFallback: true,
    price: SONNET_PRICE,
  },
  topicOverview: {
    id: 'claude-haiku-5-5',
    effort: 'low',
    hasServerFallback: false,
    price: HAIKU_PRICE,
  },
  daySummary: {
    id: 'claude-haiku-5-5',
    effort: 'low',
    hasServerFallback: false,
    price: HAIKU_PRICE,
  },
  reflect: {
    id: 'claude-haiku-5-5',
    effort: 'low',
    hasServerFallback: false,
    price: HAIKU_PRICE,
  },
  research: {
    id: 'claude-sonnet-5-5',
    effort: 'low',
    hasServerFallback: false,
    price: SONNET_PRICE,
  },
  converse: {
    id: 'claude-haiku-5-5',
    effort: 'low',
    hasServerFallback: false,
    price: HAIKU_PRICE,
  },
  revise: {
    id: 'claude-haiku-5-5',
    effort: 'low',
    hasServerFallback: false,
    webSearchTool: 'web_search_20250305',
    price: HAIKU_PRICE,
  },
  readEmail: {
    id: 'claude-haiku-5-5',
    effort: 'low',
    hasServerFallback: false,
    price: HAIKU_PRICE,
  },
  recipeCare: {
    id: 'claude-haiku-5-5',
    effort: 'low',
    hasServerFallback: false,
    price: HAIKU_PRICE,
  },
};

export const getModelSpec = (role: ModelRole) => MODELS[role];

export const EMPTY_USAGE: ModelUsage = {
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  cacheWrite1hTokens: 0,
};

export const addUsage = (a: ModelUsage, b: ModelUsage): ModelUsage => ({
  inputTokens: a.inputTokens + b.inputTokens,
  outputTokens: a.outputTokens + b.outputTokens,
  cacheReadTokens: a.cacheReadTokens + b.cacheReadTokens,
  cacheWriteTokens: a.cacheWriteTokens + b.cacheWriteTokens,
  cacheWrite1hTokens: a.cacheWrite1hTokens + b.cacheWrite1hTokens,
});

/** Reads the API's usage block, splitting the one-hour cache writes from the five-minute ones. */
export const readApiUsage = (usage: {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  cache_creation?: { ephemeral_1h_input_tokens: number } | null;
}): ModelUsage => ({
  inputTokens: usage.input_tokens,
  outputTokens: usage.output_tokens,
  cacheReadTokens: usage.cache_read_input_tokens ?? 0,
  cacheWriteTokens: usage.cache_creation_input_tokens ?? 0,
  cacheWrite1hTokens: usage.cache_creation?.ephemeral_1h_input_tokens ?? 0,
});

const HUNDREDTHS_OF_A_CENT_PER_DOLLAR = 10_000;

/** The Message Batches API bills every token at 50% of the standard price; cache prices stack with it. */
export const BATCH_PRICE_RATIO = 0.5;

/** What a call cost, rounded up, in hundredths of a cent; a batched call costs `BATCH_PRICE_RATIO` of it. */
export function getUsageCost(
  role: ModelRole,
  usage: ModelUsage,
  { isBatch = false }: { isBatch?: boolean } = {},
): number {
  const { price } = MODELS[role];
  const cacheWrite5mTokens = usage.cacheWriteTokens - usage.cacheWrite1hTokens;
  const dollars =
    (usage.inputTokens * price.input +
      usage.outputTokens * price.output +
      usage.cacheReadTokens * price.cacheRead +
      cacheWrite5mTokens * price.cacheWrite +
      usage.cacheWrite1hTokens * price.cacheWrite1h) /
    1_000_000;
  const ratio = isBatch ? BATCH_PRICE_RATIO : 1;
  return Math.ceil(dollars * ratio * HUNDREDTHS_OF_A_CENT_PER_DOLLAR);
}
