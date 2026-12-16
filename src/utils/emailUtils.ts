export const normalizeEmail = (email: string) => email.trim().toLowerCase();

const EMAIL_PATTERN = /^[^@\s/]+@[^@\s/]+\.[^@\s/]+$/;

export const isValidEmail = (email: string) =>
  EMAIL_PATTERN.test(normalizeEmail(email));

const CSS_AT_BLOCK =
  /@(?:media|supports|font-face|page|(?:-[a-z]+-)?keyframes)[^{};]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}|@(?:import|charset)[^;\n]*;/gi;
const CSS_RULE = /[\w\s.#,:>*+~[\]="'()%-]{0,400}\{[^{}]*:[^{}]*\}/g;
const CSS_COMMENT = /\/\*[\s\S]*?\*\/|<!--|-->/g;
// A style sheet cut off by an excerpt leaves a rule with no closing brace.
const CUT_RULE = /[\w\s.#,:>*+~[\]="'()%-]{0,400}\{[^{}]*$/;

/** An email's kept text without the style sheet some senders write into their plain-text copy ("body, p{margin:0}"), a rule cut off at the end included. Keep in step with the server's copy in `functions/src/email/emailUtils.ts`. */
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
