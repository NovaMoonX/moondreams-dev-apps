// The parts of publish.sh that are easier in Node: reading Hugging Face's listing, splitting and hashing, and the manifest.
import { createHash } from 'node:crypto';
import {
  closeSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';

const PART_BYTES = 64 * 1024 * 1024;

const [command, ...args] = process.argv.slice(2);

const readManifest = (file) => JSON.parse(readFileSync(file, 'utf8'));
const findVersion = (manifest, id) => {
  const version = manifest.versions.find((entry) => entry.id === id);
  if (!version) throw new Error(`No version "${id}" in the manifest`);
  return version;
};

const hashFile = (file) => {
  const hash = createHash('sha256');
  const handle = openSync(file, 'r');
  const buffer = Buffer.alloc(8 * 1024 * 1024);
  const readNext = () => {
    const count = readSync(handle, buffer, 0, buffer.length, null);
    if (count === 0) return false;
    hash.update(buffer.subarray(0, count));
    return true;
  };
  // Depth stays small: one call per 8 MB of one file.
  const drain = () => (readNext() ? drain() : undefined);
  drain();
  closeSync(handle);
  return hash.digest('hex');
};

const commands = {
  field: ([manifest, id, key]) =>
    console.log(findVersion(readManifest(manifest), id)[key]),

  // Prints "path<TAB>size" for what is hosted: the settings and tokenizer files, the licence and the one ONNX build.
  list: ([tree, dtype]) => {
    const model = new RegExp(`^onnx/model_${dtype}\\.onnx(_data(_\\d+)?)?$`);
    const wanted = readManifest(tree).filter(
      (entry) =>
        entry.type === 'file' &&
        (model.test(entry.path) ||
          /^[^/]+\.(json|jinja|txt)$/.test(entry.path) ||
          entry.path === 'LICENSE'),
    );
    if (!wanted.some((entry) => entry.path === `onnx/model_${dtype}.onnx`)) {
      throw new Error(`The repository has no onnx/model_${dtype}.onnx`);
    }
    // The licence has to travel with the files it covers.
    if (!wanted.some((entry) => entry.path === 'LICENSE')) {
      throw new Error('The repository has no LICENSE');
    }
    wanted.forEach((entry) => console.log(`${entry.path}\t${entry.size}`));
  },

  // Fails unless a download is whole: its size, and its hash where Hugging Face lists one.
  verify: ([tree, repoPath, file]) => {
    const entry = readManifest(tree).find((item) => item.path === repoPath);
    if (statSync(file).size !== entry.size) process.exit(1);
    if (entry.lfs?.oid && hashFile(file) !== entry.lfs.oid) process.exit(1);
  },

  // Splits each listed file into parts and writes parts.json: what to upload and what the manifest will say.
  split: ([listing, sourceDir, outDir, urlBase]) => {
    const paths = readFileSync(listing, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => line.split('\t')[0]);
    const parts = paths.flatMap((name) => {
      const source = path.join(sourceDir, name);
      const size = statSync(source).size;
      const handle = openSync(source, 'r');
      const count = Math.max(1, Math.ceil(size / PART_BYTES));
      const written = Array.from({ length: count }, (_, index) => {
        const bytes = Math.min(PART_BYTES, size - index * PART_BYTES);
        const data = Buffer.alloc(bytes);
        readSync(handle, data, 0, bytes, index * PART_BYTES);
        const partName = `${name}.part${String(index).padStart(3, '0')}`;
        const file = path.join(outDir, partName);
        mkdirSync(path.dirname(file), { recursive: true });
        writeFileSync(file, data);
        return {
          name,
          url: `${urlBase}${partName}`,
          bytes,
          sha256: createHash('sha256').update(data).digest('hex'),
          file,
        };
      });
      closeSync(handle);
      return written;
    });
    writeFileSync(
      path.join(outDir, 'parts.json'),
      JSON.stringify(parts, null, 2),
    );
  },

  keys: ([parts]) =>
    readManifest(parts).forEach((part) =>
      console.log(`${part.url.slice(1)}\t${part.file}`),
    ),

  write: ([manifestFile, id, revision, partsFile]) => {
    const manifest = readManifest(manifestFile);
    const files = readManifest(partsFile).map(
      ({ name, url, bytes, sha256 }) => ({ name, url, bytes, sha256 }),
    );
    Object.assign(findVersion(manifest, id), {
      revision,
      isAvailable: true,
      sizeBytes: files.reduce((sum, file) => sum + file.bytes, 0),
      files,
    });
    writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);
  },

  sha: ([file]) => console.log(readManifest(file).sha),
};

if (!commands[command]) throw new Error(`Unknown command "${command}"`);
commands[command](args);
