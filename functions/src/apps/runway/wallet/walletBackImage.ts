import { createHash } from 'node:crypto';

/** The width of the back's picture in CSS pixels; Google draws an image module at the width of the pass. */
export const BACK_IMAGE_WIDTH = 360;
export const BACK_IMAGE_PIXEL_RATIO = 3;

/** The card's own blue, so the back reads as part of the front. */
const BACK_COLOR = '#25406f';
// A soft coral; 6.05:1 on the blue, above the 4.5:1 small text needs.
const OVER_COLOR = '#ffb59e';
// A warm amber for a due day close by or missed; 7.6:1 on the blue.
const SOON_COLOR = '#ffd98a';

export interface BackRow {
  label: string;
  amount: string | null;
  note: string | null;
  isOver: boolean;
  /** Missing on a request written before the field. */
  isSoon: boolean | null;
}

export interface BackSection {
  title: string;
  total: string | null;
  rows: BackRow[];
}

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const STYLE = `
*{box-sizing:border-box;margin:0;padding:0}
html{background:${BACK_COLOR}}
body{width:${BACK_IMAGE_WIDTH}px;padding:20px;background:${BACK_COLOR};color:#fff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;font-size:15px;line-height:1.35}
section{padding:16px 0;border-top:1px solid rgba(255,255,255,.15)}
section:first-child{padding-top:0;border-top:0}
section:last-child{padding-bottom:0}
.head,.row{display:flex;justify-content:space-between;align-items:baseline;gap:12px}
.head{margin-bottom:8px;font-size:12px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:rgba(255,255,255,.7)}
.row+.row{margin-top:8px}
.text{min-width:0;flex:1 1 auto}
.label{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.note{display:block;margin-top:1px;font-size:12px;color:rgba(255,255,255,.7);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.amount,.total{flex:none;white-space:nowrap;font-variant-numeric:tabular-nums;text-align:right}
.amount{font-weight:600}
.over{color:${OVER_COLOR}}
.soon{color:${SOON_COLOR};font-weight:600}
`;

const rowHtml = ({ label, amount, note, isOver, isSoon }: BackRow) =>
  `<div class="row"><div class="text"><span class="label">${escapeHtml(label)}</span>${
    note === null
      ? ''
      : `<span class="note${isSoon ? ' soon' : ''}">${escapeHtml(note)}</span>`
  }</div>${
    amount === null
      ? ''
      : `<span class="amount${isOver ? ' over' : ''}">${escapeHtml(amount)}</span>`
  }</div>`;

const sectionHtml = ({ title, total, rows }: BackSection) =>
  `<section><div class="head"><span>${escapeHtml(title)}</span>${
    total === null ? '' : `<span class="total">${escapeHtml(total)}</span>`
  }</div>${rows.map(rowHtml).join('')}</section>`;

/** The back of the pass as one self-contained page: names on the left, amounts right-aligned in a column, nothing loaded from elsewhere. */
export const walletBackHtml = (sections: readonly BackSection[]) =>
  `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><style>${STYLE}</style></head><body>${sections.map(sectionHtml).join('')}</body></html>`;

/** Runs in the page: answers the height of the content in CSS pixels. */
export const BACK_MEASURE_SCRIPT =
  'Math.ceil(document.body.getBoundingClientRect().height)';

/** What a screen reader says for the picture: each section's heading and text, in reading order. */
export const walletBackText = (
  sections: readonly { header: string; body: string }[],
) => sections.map(({ header, body }) => `${header}\n${body}`).join('\n\n');

/** Names the rows the picture shows, so an unchanged back is never drawn twice. */
export const walletBackHash = (sections: readonly BackSection[]) =>
  createHash('sha256')
    .update(
      JSON.stringify(
        // A row that isn't due soon hashes as it did before the flag, so adding it redraws no back.
        sections.map(({ title, total, rows }) => ({
          title,
          total,
          rows: rows.map(({ isSoon, ...row }) =>
            isSoon ? { ...row, isSoon } : row,
          ),
        })),
      ),
    )
    .digest('hex')
    .slice(0, 32);
