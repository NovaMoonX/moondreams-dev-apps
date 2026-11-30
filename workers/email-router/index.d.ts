export function withInlineImages(
  html: string,
  attachments: { contentId?: string; mimeType?: string; content: string }[],
): string;

declare const worker: {
  email: (message: unknown, env: Record<string, string>) => Promise<void>;
};
export default worker;
