// Generated from packages/shared/src/waybi/words/marks.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
/** A 53-bit mark of a word (cyrb53): enough to tell a word again, and not the word itself. */
export function markOf(word: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (const letter of word) {
    const code = letter.codePointAt(0) ?? 0;
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
