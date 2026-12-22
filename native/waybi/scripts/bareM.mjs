// Finds a bare "m" after a number ("20 m", `${n}m`, or JSX text such as {radius} m</Text>) in TypeScript source.
// Shared by checkBareM.mjs (the scan of src/) and checkUnits.mjs (its own test cases).

const STRING = /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g;
const BARE_M = /(?:\d|\})\s?m(?![\w-])/;
// JSX text is not in quotes: a number or {expression}, a bare "m", then the next tag or expression.
const JSX_BARE_M = /(?:\d|\})[ \t]?m(?=\s*[<{])/g;

/** Each hit as { index, text }, in source order. */
export function bareMHits(source) {
  const hits = [...source.matchAll(STRING)]
    .filter((match) => BARE_M.test(match[0]))
    .map((match) => ({ index: match.index, text: match[0] }));
  const inString = (index) => hits.some((hit) => index >= hit.index && index < hit.index + hit.text.length);
  const jsx = [...source.matchAll(JSX_BARE_M)]
    .filter((match) => !inString(match.index))
    .map((match) => ({ index: match.index, text: source.slice(match.index, match.index + 40).split('\n')[0] }));
  return [...hits, ...jsx].sort((a, b) => a.index - b.index);
}
