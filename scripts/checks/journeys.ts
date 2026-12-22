import { existsSync, readdirSync, readFileSync } from 'node:fs';

const APPS_DIR = 'src/apps';

interface Step {
  say?: unknown;
  tap?: unknown;
  screen?: string;
  planned?: string;
  issue?: unknown;
}

interface Journey {
  id: string;
  name?: string;
  person?: string;
  levels?: string[];
  issue?: number | null;
  steps?: Step[];
}

interface JourneysFile {
  app?: string;
  levels?: string[];
  journeys?: Journey[];
}

const peopleIn = (path: string) => {
  if (!existsSync(path)) return [];
  const body = readFileSync(path, 'utf8')
    .split(/^## Who It Is For\s*$/m)[1]
    ?.split(/^## /m)[0];
  return (body?.match(/^### .+$/gm) ?? []).map((line) => line.slice(4).trim());
};

const screenNamesIn = (dir: string) =>
  new Set(
    readdirSync(dir, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.tsx'))
      .map((file) =>
        file
          .split('/')
          .pop()!
          .replace(/\.tsx$/, ''),
      ),
  );

const stepFailures = (step: Step, screens: Set<string>) => {
  const words = [
    typeof step.say === 'string' && step.say !== '' ? null : 'has no "say"',
    step.tap === null || typeof step.tap === 'string'
      ? null
      : 'needs "tap" (a string or null)',
  ].filter((failure) => failure !== null);
  if ((step.screen === undefined) === (step.planned === undefined)) {
    return [...words, 'needs exactly one of "screen" or "planned"'];
  }
  if (step.planned !== undefined) {
    return typeof step.issue === 'number'
      ? words
      : [...words, `planned "${step.planned}" has no "issue"`];
  }
  return screens.has(step.screen!)
    ? words
    : [...words, `screen "${step.screen}" is not a component in the app`];
};

const sectionsIn = (md: string) =>
  new Map(
    md
      .split(/^##+ (?=`)/m)
      .slice(1)
      .map((section) => [section.match(/^`([^`]+)`/)?.[1] ?? '', section]),
  );

const describeStep = ({ say, planned, issue }: Step) =>
  planned === undefined
    ? String(say)
    : `${say} (coming: ${planned}, #${issue})`;

/** Where a journey's written steps differ from its data; the words, the "coming" mark and the issue all count. */
const writtenStepFailures = (journey: Journey, section: string) => {
  const written = [...section.matchAll(/^\d+\. (.+)$/gm)].map(([, text]) =>
    text.trim(),
  );
  const steps = (journey.steps ?? []).map(describeStep);
  if (written.length !== steps.length) {
    return [
      `has ${steps.length} steps but JOURNEYS.md lists ${written.length}`,
    ];
  }
  return steps.flatMap((step, index) =>
    step === written[index]
      ? []
      : [`step ${index + 1} differs from JOURNEYS.md`],
  );
};

const checkApp = (app: string) => {
  const dir = `${APPS_DIR}/${app}`;
  const file = `${dir}/journeys.json`;
  const doc = JSON.parse(readFileSync(file, 'utf8')) as JourneysFile;
  const journeys = doc.journeys ?? [];
  const people = peopleIn(`${dir}/PRODUCT.md`);
  const screens = screenNamesIn(dir);
  const md = existsSync(`${dir}/JOURNEYS.md`)
    ? readFileSync(`${dir}/JOURNEYS.md`, 'utf8')
    : null;
  const sections = sectionsIn(md ?? '');
  const mdIds = [...sections.keys()];
  const ids = journeys.map((journey) => journey.id);

  const fileFailures = [
    doc.app === app ? null : `${file}: "app" should be "${app}"`,
    journeys.length > 0 ? null : `${file}: no journeys`,
    md === null ? `${dir}/JOURNEYS.md: missing` : null,
    ...ids
      .filter((id, index) => ids.indexOf(id) !== index)
      .map((id) => `${file}: journey "${id}" is listed twice`),
    ...ids
      .filter((id) => md !== null && !mdIds.includes(id))
      .map((id) => `${file}: journey "${id}" is not in JOURNEYS.md`),
    ...mdIds
      .filter((id) => !ids.includes(id))
      .map((id) => `${dir}/JOURNEYS.md: "${id}" is not in journeys.json`),
  ].filter((failure) => failure !== null);

  const journeyFailures = journeys.flatMap((journey) => {
    const levels = journey.levels ?? [];
    const failures = [
      journey.name ? null : 'has no "name"',
      people.includes(journey.person ?? '')
        ? null
        : `person "${journey.person}" is not under "Who It Is For" in PRODUCT.md`,
      doc.levels !== undefined && levels.length === 0
        ? 'lists no levels'
        : null,
      ...levels
        .filter((level) => !doc.levels?.includes(level))
        .map((level) => `level "${level}" is not one of the app's levels`),
      journey.issue === null || typeof journey.issue === 'number'
        ? null
        : 'needs "issue" (a number or null)',
      (journey.steps ?? []).length > 0 ? null : 'has no steps',
      ...(journey.steps ?? []).flatMap((step, index) =>
        stepFailures(step, screens).map(
          (failure) => `step ${index + 1} ${failure}`,
        ),
      ),
      ...(sections.has(journey.id)
        ? writtenStepFailures(journey, sections.get(journey.id)!)
        : []),
    ].filter((failure) => failure !== null);
    return failures.map(
      (failure) => `${file}: journey "${journey.id}" ${failure}`,
    );
  });

  return [...fileFailures, ...journeyFailures];
};

const apps = readdirSync(APPS_DIR, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);
const tracked = apps.filter((app) =>
  existsSync(`${APPS_DIR}/${app}/journeys.json`),
);
const untracked = apps.filter((app) => !tracked.includes(app));
const failures = tracked.flatMap(checkApp);

if (untracked.length > 0) {
  console.log(`no journeys file yet: ${untracked.join(', ')}`);
}
if (failures.length > 0) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log(`journeys: ${tracked.join(', ')} ok`);
