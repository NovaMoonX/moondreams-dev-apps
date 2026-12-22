import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';

import {
  decide,
  nextMonthStart,
  readBudget,
  type Reading,
} from '../native/expoBuildBudget.ts';

const budget = readBudget();
const account = (used: number | null, limit: number | null = 15): Reading => ({
  source: 'account',
  used,
  limit,
  why: used === null ? 'unreadable' : '',
});
const projects = (used: number | null): Reading => ({
  source: 'projects',
  used,
  limit: null,
  why: used === null ? 'unreadable' : '',
});

assert.equal(
  decide('android', [account(3), projects(3)], budget, 'x').allowed,
  true,
);
assert.equal(
  decide('android', [account(3), projects(3)], budget, 'x').warn,
  false,
);

const atWarn = decide('ios', [account(10), projects(9)], budget, 'x');
assert.equal(atWarn.allowed, true, '10 used still builds');
assert.equal(atWarn.warn, true, '10 used warns');

assert.equal(
  decide('android', [account(11), projects(0)], budget, 'x').allowed,
  true,
  '4 left still builds',
);
const fewLeft = decide('android', [account(12), projects(12)], budget, 'x');
assert.equal(fewLeft.allowed, false, 'fewer than 4 left refuses');
assert.equal(fewLeft.left, 3);

assert.equal(
  decide('android', [account(2), projects(13)], budget, 'x').allowed,
  false,
  'the higher count wins',
);
assert.equal(
  decide('android', [account(null), projects(13)], budget, 'x').allowed,
  false,
  'one readable count is enough to refuse',
);
assert.equal(
  decide('android', [account(null), projects(2)], budget, 'x').allowed,
  true,
  'one readable count is enough to allow',
);

const unread = decide('ios', [account(null), projects(null)], budget, 'x');
assert.equal(unread.allowed, false, "a count that can't be read refuses");
assert.equal(unread.used, null);
assert.match(unread.note, /GitHub's machines aren't affected/);

assert.equal(
  decide('ios', [account(8, 10), projects(8)], budget, 'x').allowed,
  false,
  "a lower limit from Expo wins over the config's",
);
assert.equal(
  decide('ios', [account(5, 0), projects(5)], budget, 'x').limit,
  15,
  'a zero limit from Expo is ignored',
);

assert.equal(nextMonthStart(new Date('2026-12-21T23:00:00Z')), '2027-01-01');
assert.equal(nextMonthStart(new Date('2027-01-31T12:00:00Z')), '2027-02-01');

// Every Expo project in this repo is counted, so a new mobile app can't spend the account's builds unseen.
const ids = new Set(budget.projects.map((p) => p.projectId));
readdirSync('native', { withFileTypes: true })
  .filter(
    (d) => d.isDirectory() && existsSync(`native/${d.name}/eas-project.json`),
  )
  .forEach((d) => {
    const { projectId } = JSON.parse(
      readFileSync(`native/${d.name}/eas-project.json`, 'utf8'),
    ) as { projectId: string };
    assert.ok(
      ids.has(projectId),
      `native/${d.name}'s Expo project ${projectId} is missing from scripts/native/expoProjects.json`,
    );
  });
assert.ok(budget.refuseWhenFewerLeftThan > 0 && budget.warnAtUsed > 0);

console.log('✓ expo build budget');
