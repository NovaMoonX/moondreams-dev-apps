export type AssistantKey = 'claude' | 'chatgpt' | 'gemini';

const ASSISTANT_KEYS: readonly AssistantKey[] = ['claude', 'chatgpt', 'gemini'];

/** Which outside assistant a name is (Claude, ChatGPT, Gemini; any case, trimmed), or null for any other name. */
export const getAssistantKey = (name: string | null | undefined) =>
  ASSISTANT_KEYS.find((key) => key === (name ?? '').trim().toLowerCase()) ??
  null;
