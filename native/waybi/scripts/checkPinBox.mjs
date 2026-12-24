// A person's pin never outgrows the fixed square it is drawn in (#1785 follow-up, Dec 23: in CI's map pictures Kai's
// Live pin was cut off at a square edge, while an ordinary pin drew whole). Android draws each pin into the map as a
// picture of its box, so anything outside the box is lost. This reads the avatar's size and every ring's padding from
// PersonRow.tsx, works out the largest pin, and fails when LiveDotPin's box is smaller or isn't a fixed size.
// Run: npm run -s pin-box:check
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const row = read('src/components/PersonRow.tsx');
const pin = read('src/map/LiveDotPin.tsx');
let failed = 0;
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failed += 1;
};

// The avatar is h-11 w-11 (44pt); Tailwind's spacing unit is 4pt.
const avatar = row.match(/'h-(\d+) w-\1 items-center justify-center rounded-full'/);
check(Boolean(avatar), 'PersonAvatar has a square size class');
const avatarPt = avatar ? Number(avatar[1]) * 4 : 0;

// Each ring adds its padding on both sides; the Live ring nests a halo and a ring.
const ring = row.slice(row.indexOf('function mapRing'));
const live = ring.slice(0, ring.indexOf("if (freshness === 'recent')"));
const pads = [...live.matchAll(/p-\[(\d+)px\]/g)].map((m) => Number(m[1]));
check(pads.length >= 2, `Live ring has its halo and ring paddings (${pads.join(', ')}pt)`);
const livePt = avatarPt + 2 * pads.reduce((a, b) => a + b, 0);

const box = pin.match(/export const PIN_BOX_PT = (\d+);/);
check(Boolean(box), 'LiveDotPin sets a fixed PIN_BOX_PT');
const boxPt = box ? Number(box[1]) : 0;
check(boxPt >= livePt, `the box (${boxPt}pt) holds the largest pin, Live at ${livePt}pt`);
check(/style=\{PIN_BOX\}/.test(pin) && /collapsable=\{false\}/.test(pin), 'every pin is wrapped in the fixed box');
check(!/className=/.test(pin), "the box's size isn't set by a class, which can apply after the first layout");

// The low-battery badge must stay inside the pin, not hang outside it.
const badge = row.match(/testID='pin-slowed-badge'\s+className='([^']+)'/);
check(Boolean(badge) && /\bright-0\b/.test(badge[1]) && /\bbottom-0\b/.test(badge[1]), 'the slowed badge sits inside the pin');

if (failed) process.exit(1);
