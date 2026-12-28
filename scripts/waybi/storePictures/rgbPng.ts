import { crc32, deflateSync } from 'node:zlib';

// A PNG with no see-through layer, which Google Play asks for ("24-bit PNG, no alpha") and App Store Connect refuses a
// picture for having, even a fully solid one. Resvg always writes that layer, so its pixels are written again here.

const chunk = (type: string, data: Uint8Array): Buffer => {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const [length, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
  length.writeUInt32BE(data.length);
  sum.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, sum]);
};

/** Throws on a pixel that isn't solid: what's behind it would be anyone's guess. */
export function rgbPng({
  width,
  height,
  pixels,
}: {
  width: number;
  height: number;
  pixels: Uint8Array | Buffer;
}): Buffer {
  // Each row starts with 1, "each byte is stored less the pixel to its left", which keeps flat colours small.
  const stride = 1 + width * 3;
  const rows = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y += 1) {
    rows[y * stride] = 1;
    for (let x = 0; x < width; x += 1) {
      const from = (y * width + x) * 4;
      if (pixels[from + 3] !== 255) throw new Error(`The picture is see-through at ${x}, ${y}`);
      for (let part = 0; part < 3; part += 1) {
        const left = x === 0 ? 0 : pixels[from - 4 + part];
        rows[y * stride + 1 + x * 3 + part] = (pixels[from + part] - left) & 255;
      }
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  // 8 bits a colour, red, green and blue only.
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', new Uint8Array()),
  ]);
}
