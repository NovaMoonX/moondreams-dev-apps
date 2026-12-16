export const UNNAMED_MEMBER = 'Trip member';

/** A member's name for copy: a blank name, or one that is really an email, reads as `fallback`. */
export function getMemberName(
  displayName: string | null | undefined,
  fallback = UNNAMED_MEMBER,
) {
  const name = displayName?.trim() ?? '';
  return name === '' || name.includes('@') ? fallback : name;
}

/** The first word of a member's name, or the whole fallback when there is no name. */
export function getMemberFirstName(
  displayName: string | null | undefined,
  fallback = UNNAMED_MEMBER,
) {
  const name = getMemberName(displayName, '');
  return name === '' ? fallback : name.split(/\s+/)[0];
}
