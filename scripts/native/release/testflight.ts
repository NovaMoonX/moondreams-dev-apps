import { asc, type Resource } from './asc.ts';
import { readApp, readWhatsNew } from './app.ts';

// TestFlight steps of a release, for APP's version APP_VERSION in the App Store Connect app ASC_APP_ID:
//   wait        until the build BUILD_NUMBER has finished processing (TIMEOUT_MINUTES, default 90)
//   distribute  give the newest build of the version to the external group, with What to Test, and submit it for Beta App Review
//   status      exit 0 once the group can install the version, 3 while it can't yet (mobile-version-gate.yml)
const mode = process.argv[2] ?? '';
const NOT_YET = 3;
const INSTALLABLE = new Set(['IN_BETA_TESTING', 'BETA_APPROVED']);
const WHAT_TO_TEST_MAX = 4000;
const GROUP =
  process.env.TESTFLIGHT_EXTERNAL_GROUP?.trim() || 'Family & Friends';
const app = readApp();
const {
  ASC_APP_ID = '',
  APP_VERSION = app.version,
  BUILD_NUMBER = '',
} = process.env;

/** App Store Connect refuses emoji in What to Test, so they go, with the words they leave dangling. */
function withoutEmoji(text: string): string {
  return text
    .replace(
      /\p{Extended_Pictographic}|\p{Emoji_Modifier}|\p{Regional_Indicator}|\u200D|\uFE0E|\uFE0F|\u20E3/gu,
      '',
    )
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+(?:like|such as)(?:\s+(?:and|or|,))*\s*(?=[.,;:!?)]|$)/gim, '')
    .replace(/[ \t]+([.,;:!?)])/g, '$1')
    .trim();
}

async function whatToTest(): Promise<string> {
  const release = (await readWhatsNew(app)).find(
    (entry) => entry.version === APP_VERSION,
  );
  const lines = (release?.entries ?? []).map(
    (entry) =>
      `- ${withoutEmoji(entry.title)}: ${withoutEmoji(entry.description)}`,
  );
  return [
    ...(lines.length > 0 ? lines : [`${app.name} ${APP_VERSION}.`]),
    '',
    'Tell us what you think with Share Beta Feedback in TestFlight.',
  ]
    .join('\n')
    .slice(0, WHAT_TO_TEST_MAX);
}

async function builds(
  extra: Record<string, string>,
): Promise<{ data: Resource[]; included?: Resource[] }> {
  const params = new URLSearchParams({
    'filter[app]': ASC_APP_ID,
    'filter[preReleaseVersion.version]': APP_VERSION,
    sort: '-uploadedDate',
    ...extra,
  });
  return (await asc('GET', `/builds?${params.toString()}`)).json as {
    data: Resource[];
    included?: Resource[];
  };
}

async function findGroup(): Promise<Resource | null> {
  const params = new URLSearchParams({
    'filter[app]': ASC_APP_ID,
    'filter[name]': GROUP,
    limit: '5',
  });
  return (
    (
      (await asc('GET', `/betaGroups?${params.toString()}`)).json as {
        data: Resource[];
      }
    ).data.find((g) => g.attributes?.name === GROUP) ?? null
  );
}

async function group(): Promise<Resource> {
  const found = await findGroup();
  if (!found)
    throw new Error(
      `No TestFlight group named "${GROUP}" (App Store Connect → ${app.name} → TestFlight → External Testing)`,
    );
  if (found.attributes?.isInternalGroup)
    throw new Error(
      `"${GROUP}" is an internal group; this step is for an external one`,
    );
  return found;
}

async function wait(): Promise<number> {
  if (!BUILD_NUMBER)
    throw new Error('Set BUILD_NUMBER (the EAS build’s appBuildVersion).');
  const deadline =
    Date.now() + Number(process.env.TIMEOUT_MINUTES ?? '90') * 60_000;
  const poll = async (): Promise<number> => {
    const state = String(
      (await builds({ 'filter[version]': BUILD_NUMBER, limit: '1' })).data[0]
        ?.attributes?.processingState ?? 'not visible yet',
    );
    console.log(
      `${new Date().toISOString()} build ${APP_VERSION} (${BUILD_NUMBER}): ${state}`,
    );
    if (state === 'VALID') return 0;
    if (state === 'FAILED' || state === 'INVALID')
      throw new Error(`TestFlight processing ended in ${state}`);
    if (Date.now() > deadline)
      throw new Error('Timed out waiting for TestFlight processing');
    await new Promise((done) => setTimeout(done, 60_000));
    return poll();
  };
  return poll();
}

async function distribute(): Promise<number> {
  const build = (
    await builds({
      limit: '1',
      ...(BUILD_NUMBER ? { 'filter[version]': BUILD_NUMBER } : {}),
    })
  ).data[0];
  if (!build)
    throw new Error(`Build ${APP_VERSION} isn't in App Store Connect yet`);
  const testers = await group();
  const whatsNew = await whatToTest();
  const localizations = (
    await asc('GET', `/builds/${build.id}/betaBuildLocalizations`)
  ).json as { data: Resource[] };
  const english = localizations.data.find(
    (entry) => entry.attributes?.locale === 'en-US',
  );
  await (english
    ? asc('PATCH', `/betaBuildLocalizations/${english.id}`, {
        data: {
          type: 'betaBuildLocalizations',
          id: english.id,
          attributes: { whatsNew },
        },
      })
    : asc('POST', '/betaBuildLocalizations', {
        data: {
          type: 'betaBuildLocalizations',
          attributes: { locale: 'en-US', whatsNew },
          relationships: { build: { data: { type: 'builds', id: build.id } } },
        },
      }));
  console.log(`What to Test set (${whatsNew.length} characters)`);
  await asc('POST', `/betaGroups/${testers.id}/relationships/builds`, {
    data: [{ type: 'builds', id: build.id }],
  });
  console.log(`Added to "${GROUP}"`);
  const submission = (
    (await asc('GET', `/builds/${build.id}/betaAppReviewSubmission`)).json as {
      data: Resource | null;
    }
  ).data;
  if (submission) {
    console.log(
      `Already submitted for Beta App Review (${String(submission.attributes?.betaReviewState ?? 'state unknown')})`,
    );
    return 0;
  }
  await asc('POST', '/betaAppReviewSubmissions', {
    data: {
      type: 'betaAppReviewSubmissions',
      relationships: { build: { data: { type: 'builds', id: build.id } } },
    },
  });
  console.log(
    'Submitted for Beta App Review: the group gets it once Apple approves (usually within a day)',
  );
  return 0;
}

async function status(): Promise<number> {
  const testers = await findGroup();
  if (!testers) {
    // With no external group only the team's internal testers install, and they can once the build is processed.
    const processed = (await builds({ limit: '20' })).data.some(
      (build) => build.attributes?.processingState === 'VALID',
    );
    console.log(
      `No group named "${GROUP}": the team's own testers ${processed ? 'can' : "can't yet"} install ${APP_VERSION}`,
    );
    return processed ? 0 : NOT_YET;
  }
  const body = await builds({
    'filter[betaGroups]': testers.id,
    include: 'buildBetaDetail',
    limit: '20',
  });
  const details = new Map(
    (body.included ?? [])
      .filter((r) => r.type === 'buildBetaDetails')
      .map((r) => [r.id, r]),
  );
  const states = body.data.map((build) => {
    const detail = details.get(
      build.relationships?.buildBetaDetail?.data?.id ?? '',
    );
    const state = String(detail?.attributes?.externalBuildState ?? 'UNKNOWN');
    console.log(
      `Build ${String(build.attributes?.version)} of ${APP_VERSION} in "${GROUP}": ${state}`,
    );
    return state;
  });
  if (states.length === 0)
    console.log(`No build of ${APP_VERSION} is in "${GROUP}" yet`);
  return states.some((state) => INSTALLABLE.has(state)) ? 0 : NOT_YET;
}

const modes: Record<string, () => Promise<number>> = {
  wait,
  distribute,
  status,
};
const missing = [
  'ASC_APP_ID',
  'ASC_API_KEY_ID',
  'ASC_API_ISSUER_ID',
  'ASC_API_KEY_P8',
].filter((name) => !process.env[name]);
if (!modes[mode]) {
  console.error(
    'Use: tsx scripts/native/release/testflight.ts wait | distribute | status',
  );
  process.exit(2);
}
if (missing.length > 0) {
  console.error(`Missing env: ${missing.join(', ')}`);
  process.exit(1);
}
modes[mode]()
  .then((code) => process.exit(code))
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
