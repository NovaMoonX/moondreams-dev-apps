// Waybi's place size slider: no two size names touch, at the largest text Android offers (200%), on all five phone
// sizes the phone checks use (native/waybi/src/places/sizeLabels.ts). "Neighborhood" and "Big area" touched at
// larger text on the OnePlus 12 from 0.1.4 to 0.1.7 (#1887); Nova saw it twice. Run: npx tsx scripts/checks/waybiSizeLabels.ts
import assert from 'node:assert/strict';

import { PLACE_SIZE_STOPS } from '../../native/waybi/src/places/placeModel';
import {
  LABEL_GAP_PT,
  sizeLabelBoxes,
} from '../../native/waybi/src/places/sizeLabels';

/** Screen widths in points (pixels over density) and their text sizes, as in native/waybi/scripts/ciFlows.sh. */
const PHONES = {
  'Pixel 7': 1080 / 2.625,
  'three buttons': 1080 / 2.625,
  'Fold 8 folded': 1248 / 2.625,
  'Fold 8 unfolded': 1828 / 2.5,
  'OnePlus 12': 1080 / 3,
};
/** The screen's sides (16 each). */
const PAGE_SIDES = 32;
const LARGEST_TEXT = 2;
/** text-xs (12) in Nunito ExtraBold: about 0.62 of the size per letter, measured wide (spaces count too). */
const LETTER = 12 * 0.62;
/** The names may shrink to 70% to fit (adjustsFontSizeToFit with minimumFontScale 0.7). */
const SMALLEST = 0.7;

let passed = 0;
function check(name: string, run: () => void) {
  run();
  passed += 1;
  console.log(`ok - ${name}`);
}

check(
  'only the two ends are named, each in its own half with room between',
  () => {
    for (const width of Object.values(PHONES).map((w) => w - PAGE_SIDES)) {
      const [left, right] = sizeLabelBoxes(width, 4);
      assert.equal(left.index, 0);
      assert.equal(right.index, 3);
      assert.ok(right.left - left.right >= LABEL_GAP_PT, `gap at ${width}`);
    }
  },
);

check(
  'at the largest text, each named end fits its half on every phone, so no two names touch',
  () => {
    for (const [phone, screen] of Object.entries(PHONES)) {
      const width = screen - PAGE_SIDES;
      for (const unit of ['imperial', 'metric'] as const) {
        for (const box of sizeLabelBoxes(
          width,
          PLACE_SIZE_STOPS[unit].length,
        )) {
          const label = PLACE_SIZE_STOPS[unit][box.index].label;
          const needs = label.length * LETTER * LARGEST_TEXT * SMALLEST;
          assert.ok(
            needs <= box.right - box.left,
            `${phone}, ${label}: needs ${Math.round(needs)}, has ${Math.round(box.right - box.left)}`,
          );
          const full = label.length * LETTER * LARGEST_TEXT;
          if (full > box.right - box.left)
            console.log(
              `  ${phone}: ${label} shrinks to ${Math.round(((box.right - box.left) / full) * 100)}%`,
            );
        }
      }
    }
  },
);

console.log(`${passed} checks passed`);
