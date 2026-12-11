const HIDDEN = '•••';
const MAX_DEPTH = 20;
const AMOUNT_KEY = /amount|balance|cents|limit|price|total|cost|fee/i;
const NAME_KEY =
  /name|merchant|description|memo|address|street|city|postal|zip|email|phone|note|title|website|url|logo|payee|payer|owner|holder|account_owner|by_order_of|reference|ppd|processor|check_number|region|country|store/i;
const LOCATION_KEY = /^(lat|lon|lng|latitude|longitude)$/i;
const JSON_PAIR =
  /"([^"\\]*)"\s*:\s*("(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g;

const isTruncatedJson = (value: object): value is { json: string } =>
  'truncated' in value &&
  value.truncated === true &&
  'json' in value &&
  typeof value.json === 'string';

const UNTERMINATED_PAIR = /"([^"\\]*)"\s*:\s*"(?:[^"\\]|\\.)*\\?$/;

/** Blanks the amounts and names in text that holds JSON pairs, including a last value cut off before its closing quote. */
export const hideInJsonText = (text: string) =>
  text
    .replace(JSON_PAIR, (pair, key: string, raw: string) => {
      const isString = raw.startsWith('"');
      const isHidden = isString
        ? NAME_KEY.test(key)
        : AMOUNT_KEY.test(key) || LOCATION_KEY.test(key);
      return isHidden ? `"${key}": "${HIDDEN}"` : pair;
    })
    .replace(UNTERMINATED_PAIR, (pair, key: string) =>
      NAME_KEY.test(key) ? `"${key}": "${HIDDEN}` : pair,
    );

const hideScalar = (value: unknown, key: string) => {
  if (typeof value === 'number' && LOCATION_KEY.test(key)) return HIDDEN;
  if (typeof value === 'number' && AMOUNT_KEY.test(key)) return HIDDEN;
  if (typeof value === 'string' && NAME_KEY.test(key)) return HIDDEN;
  return value;
};

const walk = (
  value: unknown,
  key: string,
  depth: number,
  ancestors: Set<object>,
): unknown => {
  if (typeof value !== 'object' || value === null) {
    return hideScalar(value, key);
  }
  if (value instanceof Date) return new Date(value.getTime());
  if (depth >= MAX_DEPTH) return '[too deep]';
  if (ancestors.has(value)) return '[circular]';
  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      return value.map((item) => walk(item, key, depth + 1, ancestors));
    }
    const entries = Object.entries(value).map(([entryKey, entryValue]) => {
      if (
        entryKey === 'json' &&
        typeof entryValue === 'string' &&
        isTruncatedJson(value)
      ) {
        return [entryKey, hideInJsonText(entryValue)];
      }
      return [entryKey, walk(entryValue, entryKey, depth + 1, ancestors)];
    });
    return Object.fromEntries(entries);
  } catch {
    return '[unreadable]';
  } finally {
    ancestors.delete(value);
  }
};

/** A deep copy with money figures and names, addresses and contact text blanked to "•••", for sharing a screenshot or report. Ids, dates, booleans and enums stay. */
export function hideAmountsAndNames(value: unknown): unknown {
  return walk(value, '', 0, new Set());
}
