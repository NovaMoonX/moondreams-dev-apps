import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { Resvg } from '@resvg/resvg-js';

import { STORE_PICTURES } from './storePictures/pictures.ts';

// Makes the store pictures as PNGs: npm run make:waybi-store-pictures -- <folder> [part of a name]
// It needs the app's own fonts, so run `npm ci` in native/waybi once first, or name a folder of .ttf files in FONTS.

const [folder, only = ''] = process.argv.slice(2);
if (!folder) {
  console.error('Usage: npm run make:waybi-store-pictures -- <folder> [part of a name]');
  process.exit(1);
}
const packages = 'native/waybi/node_modules/@expo-google-fonts';
const fontFiles = process.env.FONTS
  ? ['Nunito-400', 'Nunito-700', 'Nunito-800', 'Fredoka-600'].map((name) =>
      join(process.env.FONTS ?? '', `${name}.ttf`),
    )
  : [
      `${packages}/nunito/400Regular/Nunito_400Regular.ttf`,
      `${packages}/nunito/700Bold/Nunito_700Bold.ttf`,
      `${packages}/nunito/800ExtraBold/Nunito_800ExtraBold.ttf`,
      `${packages}/fredoka/600SemiBold/Fredoka_600SemiBold.ttf`,
    ];
const missing = fontFiles.filter((path) => !existsSync(path));
if (missing.length > 0) {
  console.error(
    `Missing fonts: ${missing.join(', ')}. Run npm ci in native/waybi, or set FONTS to a folder with them.`,
  );
  process.exit(1);
}
for (const { file, width, svg } of STORE_PICTURES.filter((picture) => picture.file.includes(only))) {
  const path = join(folder, file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(
    path,
    new Resvg(svg, { fitTo: { mode: 'width', value: width }, font: { fontFiles, loadSystemFonts: false } })
      .render()
      .asPng(),
  );
  console.log(`Wrote ${path}`);
}
