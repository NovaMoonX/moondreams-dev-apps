export const normalizeEmail = (email: string) => email.trim().toLowerCase();

const EMAIL_PATTERN = /^[^@\s/]+@[^@\s/]+\.[^@\s/]+$/;

export const isValidEmail = (email: string) =>
  EMAIL_PATTERN.test(normalizeEmail(email));

const CSS_AT_BLOCK =
  /@(?:media|supports|font-face|page|(?:-[a-z]+-)?keyframes)[^{};]{0,200}\{(?:[^{}]{0,2000}\{[^{}]{0,2000}\}){0,100}[^{}]{0,2000}\}|@(?:import|charset)[^;\n]{0,200};/gi;
const CSS_RULE =
  /[\w\s.#,:>*+~[\]="'()%-]{0,400}\{[^{}]{0,2000}:[^{}]{0,2000}\}/g;
const CSS_COMMENT = /\/\*[\s\S]*?\*\/|<!--|-->/g;
// A style sheet cut off by an excerpt leaves a rule with no closing brace.
const CUT_RULE = /[\w\s.#,:>*+~[\]="'()%-]{0,400}\{[^{}]{0,2000}$/;

/** An email's kept text without the style sheet some senders write into their plain-text copy ("body, p{margin:0}"), a rule cut off at the end included. Same patterns as the server's copy, each scan capped so unclosed text stays quick; `check:a-list-email` runs both. */
export const withoutStyleRules = (text: string) =>
  text
    .replace(CSS_COMMENT, ' ')
    .replace(CSS_AT_BLOCK, ' ')
    .replace(CSS_RULE, ' ')
    .replace(CUT_RULE, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/^ +| +$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
