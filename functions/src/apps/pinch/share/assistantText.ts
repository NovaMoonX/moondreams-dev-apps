/** Assistants sometimes send a backslash and an n for a line break; turns those typed sequences into the real thing, and a typed tab into a space. */
export const withRealLineBreaks = (text: string) =>
  text.replace(/\\r\\n|\\n|\\r/g, '\n').replace(/\\t/g, ' ');
