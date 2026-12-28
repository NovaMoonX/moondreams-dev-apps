import { fail, ok, readApp, readWhatsNew } from './app.ts';

// A new version must say what changed before it is built: the release run stops here (docs/conventions/mobile-release.md
// "Telling people what changed"). APP picks the app; APP_VERSION defaults to its app.config.js version.
const app = readApp();
const version = process.env.APP_VERSION || app.version;
const MAX_ENTRIES = 5;
const DAY_MS = 24 * 60 * 60 * 1000;
const file = `native/${app.id}/src/constants/whatsNew.ts`;

const releases = await readWhatsNew(app);
const release = releases.find((entry) => entry.version === version);
if (!release) {
  fail(
    `WHATS_NEW in ${file} has no release for ${version}. Add one in the PR that bumps the version (showModal: false for a quiet one).`,
  );
}
if (
  !/^\d{4}-\d{2}-\d{2}$/.test(release.date) ||
  Number.isNaN(Date.parse(release.date))
) {
  fail(
    `WHATS_NEW ${version}: date "${release.date}" must be a real YYYY-MM-DD date.`,
  );
}
const ageDays = (Date.now() - Date.parse(release.date)) / DAY_MS;
if (ageDays > 60)
  fail(
    `WHATS_NEW ${version} is dated ${release.date}, ${Math.floor(ageDays)} days ago. Use the day you bump the version.`,
  );
if (ageDays < -2)
  fail(
    `WHATS_NEW ${version} is dated ${release.date}, in the future. Use the day you bump the version.`,
  );
// An app whose people see each other says, in every version, what changed in what others see of you. Once one version
// has the line, every later one needs it (docs/conventions/telling-people.md "Who sees you comes first").
if (releases.some((entry) => entry.whoSeesYou) && !release.whoSeesYou?.trim())
  fail(
    `WHATS_NEW ${version} has no whoSeesYou line. Say in one true line what changed in what others see of the person, or "Nothing new is shared about you in this update."`,
  );
if (release.entries.length === 0)
  fail(
    `WHATS_NEW ${version} has no entries. Boil BETA_UPDATE_NOTES.txt down into at least one.`,
  );
if (release.entries.length > MAX_ENTRIES) {
  fail(
    `WHATS_NEW ${version} has ${release.entries.length} entries; keep it to ${MAX_ENTRIES} (fixes share one last entry).`,
  );
}
if (
  release.entries.some((entry) => !entry.emoji.trim() || !entry.title.trim())
) {
  fail(`WHATS_NEW ${version} has an entry without an emoji or title.`);
}
ok(
  `WHATS_NEW has ${release.entries.length} entries for ${app.name} ${version} (dated ${release.date}, modal ${release.showModal ? 'on' : 'off'})`,
);
