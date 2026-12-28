import { createHash } from 'node:crypto';

import { STORE_PICTURES } from './pictures.ts';

// docs/waybi/store-pictures.md: every store picture with a fingerprint of what it draws. It changes when the app's
// words, colours or drawings do, so a PR that changes one says which store pictures need making again.

export const STORE_RECORD_PATH = 'docs/waybi/store-pictures.md';

const fingerprint = (svg: string) => createHash('sha256').update(svg).digest('hex').slice(0, 10);

export const storeRecord = (): string =>
  [
    '# Waybi store pictures',
    '',
    'Written by `npm run make:waybi-store-record`; edit `scripts/waybi/storePictures/`, never this file. The pictures are',
    "drawn from the app's own words and colours and Waybi's shared drawings, so `npm run check:waybi-store-pictures` fails",
    'when one of those changes and this list has not. A line that changes here means that picture has to be made again',
    '(`npm run make:waybi-store-pictures -- <folder>`), shown to the owner, and put in the stores and the Drive folder',
    'with the release that carries the change.',
    '',
    '| Picture | Size | Draws |',
    '| --- | --- | --- |',
    ...STORE_PICTURES.map(
      ({ file, width, height, svg }) => `| \`${file}\` | ${width} × ${height} | \`${fingerprint(svg)}\` |`,
    ),
    '',
  ].join('\n');
