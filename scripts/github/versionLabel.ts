// Which site version label a PR needs: exactly one of patch or minor, unless it only changes mobile files.

const MOBILE_ONLY = [
  /^native\//,
  /^packages\/native-ui\//,
  /^\.github\/workflows\/mobile-[^/]*\.yml$/,
];

/** Old and new names both count, so moving a site file into native/ still needs a label. */
export const isMobileOnly = (files: string[]): boolean =>
  files.length > 0 &&
  files.every((file) => MOBILE_ONLY.some((pattern) => pattern.test(file)));

export const pickedVersionLabels = (labels: string[]): number =>
  labels.filter((label) => label === 'patch' || label === 'minor').length;

/** The check's verdict; files is null when they couldn't be read, so only a label can pass it. */
export const versionLabelVerdict = (
  files: string[] | null,
  labels: string[],
): { pass: boolean; message: string } => {
  if (files && isMobileOnly(files)) {
    return {
      pass: true,
      message:
        'Only mobile files changed, so this PR needs no site version label.',
    };
  }
  if (pickedVersionLabels(labels) === 1) {
    return { pass: true, message: 'Version label set.' };
  }
  return {
    pass: false,
    message:
      "Add exactly one label: 'patch' (fix or small tweak) or 'minor' (feature). The merge workflow bumps the site version from it.",
  };
};
