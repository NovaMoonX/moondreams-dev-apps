const EMOJI_PATTERN =
  /\p{Extended_Pictographic}|\p{Regional_Indicator}|[#*0-9]\u20e3/u;

/** The last whole emoji in typed text (a flag or a joined family counts as one), or null when it holds none. */
export function getLastEmoji(text: string): string | null {
  const graphemes = [...new Intl.Segmenter().segment(text)];
  const result =
    graphemes.reverse().find(({ segment }) => EMOJI_PATTERN.test(segment))
      ?.segment ?? null;
  return result;
}
