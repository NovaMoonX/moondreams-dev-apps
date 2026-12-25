# On-device text

A small text model a person can download, which then writes with no connection and sends nothing anywhere. It lives in
`src/lib/onDeviceText/` and names no app; an app reads it through `useOnDeviceText` and offers it with
`OnDeviceModelRow` inside a `SettingsGroup`.

## How an app uses it

`generate({ system, prompt, maxTokens, signal, onText })` returns the answer, or `null` when there is no usable model
(none downloaded or offered, ruled out on this device, failed, aborted). The app always has an answer of its own for
`null`. A small model makes figures up, so pass what it wrote and the facts it was given to
`hasOnlyKnownNumbers(text, facts)` and drop the sentence when it says no. That checks each figure exists in the facts,
not that it is said about the right thing, and it does not check weekday names or words like "half" and "twice".

## How it works

- **Which version:** `pickVersion` needs a WebGPU adapter with `shader-f16`, a large enough GPU buffer, enough memory
  and free room for twice the download. A browser that doesn't say its memory (every iPhone) is offered the light one
  only.
- **Download:** from this site only (`/models/v1/`, refused otherwise), in parts of at most 64 MB, each checked against
  its SHA-256 before it is kept in Cache Storage. A failure or a closed tab keeps the checked parts and the next try
  carries on; Cancel keeps nothing. Cache Storage takes one part at a time, so the model is never held in memory twice
  while downloading.
- **Running:** Transformers.js in a module worker with remote loading off, reading only the kept parts. It loads on the
  first ask and unloads after two idle minutes.
- **Offline:** the worker and the engine's wasm (about 27 MB) are not precached for every visitor; the service worker
  keeps them the first time they are used (`on-device-text-runtime`). After a new site version they are fetched again,
  so the first ask after an update needs a connection, and answers without the model until then.
- **Ruled out:** first words over 10 seconds marks a version slow; a page that died while loading it marks it crashed.
  Removing the download forgets both.

## Versions and licences

| Version | Model | Rough size | Licence |
| --- | --- | --- | --- |
| Light | LFM2.5-350M (q4) | 255 MB | LFM Open License v1.0 |
| Standard | LFM2.5-1.2B-Instruct (q4) | 760 MB | LFM Open License v1.0 |

Packages and their licences are in `src/lib/onDeviceText/NOTICE`.

**Not confirmed** (huggingface.co and the licence page were unreachable where this was built): the file lists, sizes and
hashes; the licence's terms; the largest GPU buffer each model needs; and that either model loads and answers on a real
phone. The manifest ships with both versions unavailable, so nothing is offered until they are published.

## Publishing or swapping a model

`npm run models:publish` downloads, splits, hashes, uploads to the R2 bucket `moondreams-models`, rewrites
`manifest.json` and turns on the Worker's binding in `wrangler.toml`. Commit both files. To swap a model, edit its
`name`, `repo`, `dtype`, `needs` and licence in the manifest, set `revision` to `"main"`, `isAvailable` to `false` and
`files` to `[]`, and run it again. The Worker route does nothing while the binding is off. Old objects stay in the
bucket until deleted by hand, so installed pages keep downloading until they update.
