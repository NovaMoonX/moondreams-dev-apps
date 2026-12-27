import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

type Fields = Record<string, unknown>;
type ListOp = { isAdd: boolean; ids: string[] };

const TICK_KEYS = [
  'doneLineIds',
  'handDoneLineIds',
  'handUndoneLineIds',
] as const;

const world = {
  shown: {} as Record<string, Fields>,
  stored: {} as Record<string, Fields>,
  sent: [] as string[],
  key: Promise.resolve(),
  answer: Promise.resolve(),
};

const applyOp = (ids: string[], { isAdd, ids: changed }: ListOp) =>
  isAdd
    ? [...new Set([...ids, ...changed])]
    : ids.filter((id) => !changed.includes(id));

Object.assign(globalThis, {
  tickWorld: {
    getDay: (dayId: string) => world.shown[dayId],
    show: ({ id, fields }: { id: string; fields: Fields }) => {
      world.shown[id] = { ...world.shown[id], ...fields };
    },
    getKey: () => world.key,
    write: (dayId: string, fields: Fields) => {
      world.sent.push(dayId);
      const day = world.stored[dayId];
      world.stored[dayId] = Object.fromEntries(
        Object.entries({ ...day, ...fields }).map(([name, value]) => [
          name,
          TICK_KEYS.some((key) => key === name)
            ? applyOp(day[name] as string[], value as ListOp)
            : value,
        ]),
      );
      return world.answer;
    },
  },
});

const stub = (names: string[], body: string) =>
  `data:text/javascript,${encodeURIComponent(
    `const w = () => globalThis.tickWorld; const none = () => {}; ${body}; export { ${names.join(', ')} };`,
  )}`;
const unused = (...names: string[]) =>
  stub(names, names.map((name) => `const ${name} = none`).join('; '));

const STUBS: Record<string, string> = {
  'firebase/firestore': stub(
    ['arrayRemove', 'arrayUnion', 'doc', 'updateDoc'],
    `const arrayUnion = (...ids) => ({ isAdd: true, ids });
     const arrayRemove = (...ids) => ({ isAdd: false, ids });
     const doc = (...path) => path.at(-1);
     const updateDoc = (id, fields) => w().write(id, fields)`,
  ),
  '@lib/firebase/config': stub(['db'], 'const db = null'),
  '@/store': stub(
    ['store'],
    'const store = { getState: () => null, dispatch: (action) => w().show(action) }',
  ),
  '@apps/runway/store/runwaySlice': stub(
    ['patchHeld'],
    'const patchHeld = (payload) => payload',
  ),
  '@apps/runway/store/selectors/runwaySelectors': stub(
    ['selectOpenDay'],
    'const selectOpenDay = (state, dayId) => w().getDay(dayId)',
  ),
  '@apps/runway/queries/runwayKeyQueries': stub(
    ['getRunwayEncryption'],
    'const getRunwayEncryption = () => w().getKey()',
  ),
  '@apps/runway/security': stub(
    ['sealJson'],
    'const sealJson = async (v) => v',
  ),
  '@apps/runway/store/actions/heldTransaction': unused('runHeldTransaction'),
  '@apps/runway/store/actions/closingActions': unused(
    'getLedgerMark',
    'markLedgerWrite',
  ),
};

registerHooks({
  resolve: (specifier, context, next) =>
    STUBS[specifier]
      ? { url: STUBS[specifier], shortCircuit: true }
      : next(specifier, context),
});

const { restoreLineTick, setLinesDone } =
  await import('../../src/apps/runway/store/actions/moveActions.ts');

const blank = () => ({
  doneLineIds: [] as string[],
  handDoneLineIds: [] as string[],
  handUndoneLineIds: [] as string[],
  moveNotes: {},
});
const reset = () => {
  world.shown = { d1: blank(), d2: blank() };
  world.stored = { d1: blank(), d2: blank() };
  world.sent = [];
  world.key = Promise.resolve();
  world.answer = Promise.resolve();
};
const holdKey = () => {
  let release = () => {};
  world.key = new Promise<void>((resolve) => {
    release = resolve;
  });
  return () => release();
};
const settle = () => new Promise((resolve) => setImmediate(resolve));
const note = { line: { label: 'Rent' } } as never;
const tick = (dayId: string) =>
  setLinesDone('u', dayId, ['line'], true, blank(), note);
const untick = (dayId: string) => restoreLineTick('u', dayId, 'line', blank());

reset();
const release = holdKey();
const done = [tick('d1'), untick('d1')];
await settle();
assert.deepEqual(world.sent, [], 'nothing overtakes a tick waiting on its key');
const other = restoreLineTick('u', 'd2', 'line', blank());
await settle();
assert.deepEqual(world.sent, ['d2'], 'another day is not held up');
release();
await Promise.all([...done, other]);
const asBefore = { ...blank(), moveNotes: { notes: {} } };
assert.deepEqual(world.stored.d1, asBefore, 'Done then Undo leaves the day');
assert.deepEqual(world.shown.d1, blank());

reset();
await tick('d1');
const releaseAgain = holdKey();
const redone = [untick('d1'), tick('d1')];
releaseAgain();
await Promise.all(redone);
assert.deepEqual(world.stored.d1.doneLineIds, ['line'], 'Undo then Done ticks');
assert.deepEqual(world.shown.d1.doneLineIds, ['line']);

reset();
world.answer = new Promise(() => {});
void tick('d1');
void untick('d1');
await settle();
assert.deepEqual(
  world.sent,
  ['d1', 'd1'],
  'offline, the server is not waited on',
);
assert.deepEqual(world.stored.d1, asBefore);

reset();
world.key = Promise.reject(new Error('no key'));
world.key.catch(() => {});
await assert.rejects(tick('d1'), /no key/);
world.key = Promise.resolve();
await tick('d1');
assert.deepEqual(world.sent, ['d1'], 'a failed step does not block the next');

console.log('runwayTickOrder: all checks passed');
