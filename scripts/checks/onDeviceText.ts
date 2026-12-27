import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
  pickVersion,
  type TextModelDevice,
} from '../../src/lib/onDeviceText/capability.ts';
import {
  TEXT_MODEL_PART_LIMIT,
  TEXT_MODEL_URL_BASE,
  TEXT_MODEL_VERSIONS,
  type TextModelVersion,
} from '../../src/lib/onDeviceText/config.ts';
import {
  assertSameOrigin,
  checkPart,
} from '../../src/lib/onDeviceText/modelStore.ts';
import { hasOnlyKnownNumbers } from '../../src/lib/onDeviceText/numbers.ts';

const known = (text: string, ...facts: string[]) =>
  assert.equal(hasOnlyKnownNumbers(text, facts), true, text);
const madeUp = (text: string, ...facts: string[]) =>
  assert.equal(hasOnlyKnownNumbers(text, facts), false, text);

known('Nothing to add.');
known('You have $1,200 left.', '$1,200.00');
known('About 1,200 is left.', '$1,200');
known('It is $1.2k.', '$1,200');
known('Due Jan 2nd.', 'Jan 2');
known('Due January the second.', 'Jan 2');
known('Due 2 January.', '2026-01-02, $40');
known('Due on the 2nd, in January.', 'Jan 2, 2026');
known('Three bills, twelve dollars each.', '3 bills', '$12');
known('Twenty-five days.', '25 days');
known('A hundred and five dollars.', '$105');
known('Between five and ten days.', '5 days', '10 days');
known('One of them is late, and no one paid.', 'Rent is late');
known('At 3 pm.', '3:00 PM');
known('Up 12 percent.', '12%');
madeUp('You have $1,300 left.', '$1,200');
madeUp('You have $12 left.', '12 days');
madeUp('Due Feb 2.', 'Jan 2', 'Feb 9');
madeUp('Due Jan 3.', 'Jan 2', '3 bills');
madeUp('Due in March, April.', 'March 2');
madeUp('Due Jan 2, 2027.', 'Jan 2, 2026');
madeUp('Up 12%.', '12 days');
madeUp('Seven bills.', '3 bills');
madeUp('One bill.', '3 bills');
madeUp('At 3:45.', '3:15');

const offered = TEXT_MODEL_VERSIONS.map((version): TextModelVersion => ({
  ...version,
  isAvailable: true,
  files: [{ name: 'a', url: '/a', bytes: 1, sha256: '' }],
}));
const device: TextModelDevice = {
  isSupportedBrowser: true,
  gpu: { hasShaderF16: true, maxBufferBytes: 2 ** 30 },
  memoryGb: 8,
  freeBytes: 10_000_000_000,
  isSavingData: false,
  storedId: null,
  verdicts: {},
};
const pick = (patch: Partial<TextModelDevice>) =>
  pickVersion({ ...device, ...patch }, offered);

assert.equal(pick({}).best?.id, 'standard');
assert.deepEqual(
  pick({}).others.map((version) => version.id),
  ['light'],
);
// A browser that doesn't say its memory (every iPhone) gets the light one only.
assert.equal(pick({ memoryGb: null }).best?.id, 'light');
assert.deepEqual(pick({ memoryGb: null }).others, []);
assert.equal(pick({ memoryGb: 4 }).best?.id, 'light');
assert.equal(pick({ memoryGb: 2 }).block, 'memory');
assert.equal(pick({ gpu: null }).block, 'graphics');
assert.equal(
  pick({ gpu: { hasShaderF16: false, maxBufferBytes: 2 ** 30 } }).block,
  'graphics',
);
assert.equal(
  pick({ gpu: { hasShaderF16: true, maxBufferBytes: 2 ** 28 } }).best?.id,
  'light',
);
assert.equal(pick({ freeBytes: 600_000_000 }).best?.id, 'light');
assert.equal(pick({ freeBytes: 1000 }).block, 'space');
assert.equal(pick({ freeBytes: 1000, storedId: 'light' }).best?.id, 'light');
assert.equal(pick({ verdicts: { standard: 'slow' } }).best?.id, 'light');
assert.equal(pick({ verdicts: { standard: 'slow' } }).blocks.standard, 'slow');
assert.equal(
  pick({ verdicts: { standard: 'crashed', light: 'crashed' } }).block,
  'crashed',
);
assert.equal(pick({ isSupportedBrowser: false }).block, 'browser');
assert.equal(
  pickVersion(
    device,
    offered.map((version) => ({ ...version, isAvailable: false })),
  ).block,
  'unoffered',
);

assert.deepEqual(
  TEXT_MODEL_VERSIONS.map((version) => version.id),
  ['light', 'standard'],
);
TEXT_MODEL_VERSIONS.forEach((version) => {
  assert.ok(version.name && version.repo && version.revision && version.dtype);
  assert.ok(version.licence && version.licenceUrl.startsWith('https://'));
  assert.ok(version.sizeBytes > 0 && version.needs.minBufferBytes > 0);
  assert.equal(version.isAvailable, version.files.length > 0, version.id);
  version.files.forEach((file) => {
    assert.ok(file.url.startsWith(`${TEXT_MODEL_URL_BASE}${version.id}/`));
    assert.ok(file.bytes > 0 && file.bytes <= TEXT_MODEL_PART_LIMIT, file.url);
    assert.match(file.sha256, /^[0-9a-f]{64}$/);
  });
  if (version.isAvailable) {
    assert.equal(
      version.sizeBytes,
      version.files.reduce((sum, file) => sum + file.bytes, 0),
    );
  }
});

const ORIGIN = 'https://apps.example';
assertSameOrigin('/models/v1/a', ORIGIN);
assertSameOrigin(`${ORIGIN}/models/v1/a`, ORIGIN);
[
  'https://huggingface.co/a',
  '//cdn.example/a',
  'http://apps.example/a',
  'data:text/plain,a',
].forEach((url) => assert.throws(() => assertSameOrigin(url, ORIGIN), url));

const main = async () => {
  // The publishing script's parts must pass the browser's own check and join back into the file.
  const work = mkdtempSync(path.join(tmpdir(), 'on-device-text-'));
  try {
    const source = path.join(work, 'source');
    const parts = path.join(work, 'parts');
    mkdirSync(path.join(source, 'onnx'), { recursive: true });
    mkdirSync(parts);
    const whole = randomBytes(TEXT_MODEL_PART_LIMIT + 1234);
    writeFileSync(path.join(source, 'onnx/model_q4.onnx_data'), whole);
    writeFileSync(path.join(work, 'files.tsv'), 'onnx/model_q4.onnx_data\t0\n');
    execFileSync('node', [
      'scripts/onDeviceText/files.mjs',
      'split',
      path.join(work, 'files.tsv'),
      source,
      parts,
      '/models/v1/light/abc/',
    ]);
    const listed = JSON.parse(
      readFileSync(path.join(parts, 'parts.json'), 'utf8'),
    ) as {
      name: string;
      url: string;
      bytes: number;
      sha256: string;
      file: string;
    }[];
    assert.equal(listed.length, 2);
    const pieces = listed.map((part) => readFileSync(part.file));
    assert.ok(Buffer.concat(pieces).equals(whole));
    await Promise.all(
      listed.map((part, index) => {
        const sha256 = createHash('sha256').update(pieces[index]).digest('hex');
        assert.equal(part.sha256, sha256);
        return checkPart(new Blob([pieces[index]]), part);
      }),
    );
    await assert.rejects(checkPart(new Blob([pieces[1]]), listed[0]));
    await assert.rejects(
      checkPart(new Blob([pieces[1]]), { ...listed[1], sha256: '0' }),
    );
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  console.log('On-device text checks passed.');
};

void main();
