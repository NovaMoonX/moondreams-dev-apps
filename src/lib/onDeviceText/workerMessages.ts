export type ToTextWorker =
  | {
      type: 'load';
      modelId: string;
      localPath: string;
      cacheName: string;
      files: { name: string; url: string }[];
      dtype: string;
      device: 'webgpu' | 'wasm';
    }
  | {
      type: 'generate';
      id: number;
      system: string;
      prompt: string;
      maxTokens: number;
    }
  | { type: 'stop'; id: number };

export type FromTextWorker =
  | { type: 'ready' }
  | { type: 'text'; id: number; text: string }
  | { type: 'done'; id: number; text: string }
  | { type: 'failed'; id: number | null; message: string };
