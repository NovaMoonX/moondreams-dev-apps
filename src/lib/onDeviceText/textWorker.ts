/// <reference lib="webworker" />
import {
  AutoModelForCausalLM,
  AutoTokenizer,
  env,
  InterruptableStoppingCriteria,
  TextStreamer,
  type PreTrainedModel,
  type PreTrainedTokenizer,
} from '@huggingface/transformers';

import type {
  FromTextWorker,
  ToTextWorker,
} from '@/lib/onDeviceText/workerMessages';

// The library would otherwise take the engine from a CDN. The path names its own nested copy of the runtime.
import engineUrl from '../../../node_modules/@huggingface/transformers/node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.wasm?url';

type LoadMessage = Extract<ToTextWorker, { type: 'load' }>;
type GenerateMessage = Extract<ToTextWorker, { type: 'generate' }>;

const loaded = {
  model: null as PreTrainedModel | null,
  tokenizer: null as PreTrainedTokenizer | null,
  stoppers: new Map<number, InterruptableStoppingCriteria>(),
};

const send = (message: FromTextWorker) => self.postMessage(message);

const describe = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** Answers the library's file lookups from the parts kept on this device; it never writes. */
const createKeptReader = ({
  modelId,
  localPath,
  cacheName,
  files,
}: LoadMessage) => {
  const prefix = `${localPath}${modelId}/`;
  return {
    match: async (key: string) => {
      const parts = key.startsWith(prefix)
        ? files.filter((file) => file.name === key.slice(prefix.length))
        : [];
      if (parts.length === 0) return undefined;
      const cache = await caches.open(cacheName);
      const blobs = await Promise.all(
        parts.map(async (part) => {
          const response = await cache.match(part.url);
          if (response === undefined) {
            throw new Error('The model is not downloaded');
          }
          return response.blob();
        }),
      );
      const whole = new Blob(blobs);
      return new Response(whole, {
        headers: { 'Content-Length': String(whole.size) },
      });
    },
    put: async () => undefined,
  };
};

const load = async (message: LoadMessage) => {
  env.allowRemoteModels = false;
  env.allowLocalModels = true;
  env.localModelPath = message.localPath;
  env.useBrowserCache = false;
  env.useFSCache = false;
  env.useWasmCache = false;
  env.useCustomCache = true;
  env.customCache = createKeptReader(message);
  // Every file comes from the reader above, so whatever it lacks does not exist.
  env.fetch = async () => new Response(null, { status: 404 });
  const engine = env.backends.onnx.wasm!;
  engine.wasmPaths = { wasm: new URL(engineUrl, self.location.origin).href };
  engine.numThreads = 1;
  const [tokenizer, model] = await Promise.all([
    AutoTokenizer.from_pretrained(message.modelId),
    AutoModelForCausalLM.from_pretrained(message.modelId, {
      device: message.device,
      dtype: message.dtype as 'q4',
    }),
  ]);
  loaded.tokenizer = tokenizer;
  loaded.model = model;
  send({ type: 'ready' });
};

const generate = async ({ id, system, prompt, maxTokens }: GenerateMessage) => {
  const { model, tokenizer } = loaded;
  if (model === null || tokenizer === null) throw new Error('Not loaded');
  const stopper = new InterruptableStoppingCriteria();
  loaded.stoppers.set(id, stopper);
  const written: string[] = [];
  const inputs = tokenizer.apply_chat_template(
    [
      { role: 'system', content: system },
      { role: 'user', content: prompt },
    ],
    { add_generation_prompt: true, return_dict: true },
  ) as Record<string, unknown>;
  const streamer = new TextStreamer(tokenizer, {
    skip_prompt: true,
    skip_special_tokens: true,
    callback_function: (piece) => {
      written.push(piece);
      send({ type: 'text', id, text: written.join('') });
    },
  });
  await model.generate({
    ...inputs,
    max_new_tokens: maxTokens,
    do_sample: false,
    streamer,
    stopping_criteria: stopper,
  });
  loaded.stoppers.delete(id);
  send({ type: 'done', id, text: written.join('').trim() });
};

self.onmessage = (event: MessageEvent<ToTextWorker>) => {
  const message = event.data;
  if (message.type === 'stop') {
    loaded.stoppers.get(message.id)?.interrupt();
    return;
  }
  const id = message.type === 'generate' ? message.id : null;
  const run = message.type === 'load' ? load(message) : generate(message);
  run.catch((error: unknown) =>
    send({ type: 'failed', id, message: describe(error) }),
  );
};
