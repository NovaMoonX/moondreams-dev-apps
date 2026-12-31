import assert from 'node:assert/strict';
import { getCardMoveCode } from '../../src/apps/runway/engine/cardMoveCodes.ts';

import {
  collectTransferEntries,
  sumTransfers,
} from '../../src/apps/runway/engine/progress.ts';
import type { ListedDays } from '../../src/apps/runway/engine/depositDays.ts';
import {
  getAccountMoveRoute,
  getHolderMoveCode,
  getHolderMoveTodos,
  isAwaitedByTodo,
  type HolderBankMove,
} from '../../src/apps/runway/engine/holderMoves.ts';
import {
  getTransferTick,
  type DayMovesInput,
  type TransferPlan,
} from '../../src/apps/runway/engine/moveTick.ts';
import type {
  MoveRoute,
  OpenAccount,
  OpenMove,
  OpenVersion,
} from '../../src/apps/runway/types.ts';
import {
  getLandedMoveIds,
  getLandedRecordIds,
} from '../../src/apps/runway/engine/ownAccountMoves.ts';

const DAY = 86_400_000;
const day = (n: number) => Date.UTC(2026, 10, n);
const today = day(10);
const route: MoveRoute = { fromAccountId: 'a', toAccountId: 'b' };

const transfer = (
  id: string,
  on: number,
  moveRoute: MoveRoute | null,
  extra: Partial<OpenMove> = {},
): OpenMove =>
  ({
    id,
    kind: 'transfer',
    date: on,
    refId: null,
    reversesMoveId: null,
    createdAt: on,
    payload: {
      fromId: null,
      toId: null,
      cents: 5_000,
      note: null,
      isOutside: false,
      route: moveRoute,
    },
    ...extra,
  }) as unknown as OpenMove;

const bank = (
  id: string,
  on: number,
  moveRoute: MoveRoute = route,
  text = '',
  cents = 5_000,
): HolderBankMove => ({
  id,
  purchaseIds: [id, `${id}_in`],
  fromAccountId: moveRoute.fromAccountId,
  toAccountId: moveRoute.toAccountId,
  cents,
  on,
  text,
});

const sameBank = [
  { id: 'a', institution: 'Capital One' },
  { id: 'b', institution: 'capital one ' },
  { id: 'c', institution: 'Capital One' },
  { id: 'w', institution: 'Wealthfront' },
];

const run = (
  moves: OpenMove[],
  bankMoves: HolderBankMove[] = [],
  extra: Partial<Parameters<typeof getHolderMoveTodos>[0]> = {},
) =>
  getHolderMoveTodos({
    moves,
    level: 'link',
    today,
    bankMoves,
    usedBankMoveIds: new Set(),
    accounts: sameBank.map((entry) => ({ ...entry, balanceOn: null })),
    zone: 'UTC',
    ...extra,
  });

const move = transfer('t1', day(5), route);
const code = getHolderMoveCode('t1', route, sameBank) as string;
assert.match(
  code,
  /^RW-[2-9A-HJKMNP-Z]{4}$/,
  'a code looks like a payday code',
);
assert.equal(
  getHolderMoveCode('t1', route, sameBank),
  code,
  'the code is stable',
);
assert.notEqual(
  getHolderMoveCode('t1', { fromAccountId: 'b', toAccountId: 'a' }, sameBank),
  code,
  'the route is part of the code',
);

assert.deepEqual(
  run([move]).map((todo) => [todo.moveId, todo.reached, todo.code]),
  [['t1', null, code]],
  'a move with a route is a to-do until the bank shows it',
);
assert.deepEqual(
  run([transfer('t0', day(5), null)]),
  [],
  'a move inside one account has no to-do',
);

assert.deepEqual(
  run(
    [move],
    [
      bank(
        'x',
        day(6),
        { fromAccountId: 'c', toAccountId: 'b' },
        `memo ${code.toLowerCase()}`,
      ),
    ],
  ).map((todo) => todo.reached),
  [{ purchaseIds: ['x', 'x_in'], date: day(6) }],
  'the code in the bank text reaches it, whatever the route',
);
assert.deepEqual(
  run([move], [bank('x', day(7))]).map((todo) => todo.reached?.date),
  [day(7)],
  'the same route and exact cents reaches it',
);
assert.equal(
  run([move], [bank('x', day(7), route, '', 4_999)])[0].reached,
  null,
  'another amount does not',
);
assert.equal(
  run([move], [bank('x', day(4))])[0].reached,
  null,
  'a bank transfer dated before the move is not it',
);
assert.equal(
  run([move], [bank('x', day(5) + 8 * DAY)], { today: day(5) + 9 * DAY })[0]
    .reached,
  null,
  'a week after the move is too late for a match by amount',
);

const cardCode = getCardMoveCode('venture', day(20), route, sameBank) as string;
assert.equal(
  run([move], [bank('x', day(7), route, `Transfer ${cardCode}`)])[0].reached,
  null,
  "a transfer carrying a card payment's code is that card's, never this move's by route",
);

const second = transfer('t2', day(6), route);
const one = run([move, second], [bank('x', day(8))]);
assert.deepEqual(
  one.map((todo) => [todo.moveId, todo.reached !== null]),
  [
    ['t2', false],
    ['t1', true],
  ],
  'one bank transfer reaches one to-do, the oldest first, newest listed first',
);
assert.deepEqual(
  run([move], [bank('x', day(8))], { usedBankMoveIds: new Set(['x']) })[0]
    .reached,
  null,
  'a transfer a payday tick or a card move holds is skipped',
);

// As undoTransfer writes it: dated on the original's day, made on the day of the Undo.
const reversal = transfer(
  'u1',
  day(5),
  { fromAccountId: 'b', toAccountId: 'a' },
  {
    reversesMoveId: 't1',
    createdAt: day(7) + 3_600_000,
  },
);
assert.deepEqual(
  run([move, reversal], []),
  [],
  'taken back before it reached, both drop',
);
assert.deepEqual(
  run([move, reversal], [bank('x', day(9))]),
  [],
  'a transfer after the take back is not the move, and both stay dropped',
);
const afterReach = run([move, reversal], [bank('x', day(6))]);
assert.deepEqual(
  afterReach.map((todo) => [
    todo.moveId,
    todo.route.fromAccountId,
    todo.reached !== null,
  ]),
  [
    ['u1', 'b', false],
    ['t1', 'a', true],
  ],
  'taken back after it reached, the reversal is its own to-do with the route swapped',
);

assert.deepEqual(
  run([move], [], { today: day(5) + 31 * DAY, level: 'track' }),
  [],
  'below Link, an unreached move drops after 30 days',
);
assert.equal(
  run([move], [], { today: day(5) + 90 * DAY }).length,
  1,
  'at Link, an unreached move stays until the bank shows it',
);
assert.equal(
  run([move], [bank('x', day(6))], { today: day(6) + 7 * DAY }).length,
  1,
  'a reached move is listed for 7 days',
);
assert.equal(
  run([move], [bank('x', day(6))], { today: day(6) + 8 * DAY }).length,
  0,
  'then drops',
);
const account = (id: string, balanceOn: number | null) => ({
  id,
  balanceOn,
  institution: 'Capital One',
});
assert.equal(
  run([move], [], {
    level: 'track',
    accounts: [account('a', day(5)), account('b', day(6))],
  }).length,
  0,
  'below Link it drops once both typed balances are dated on or after it',
);
assert.equal(
  run([move], [bank('x', day(6))], {
    level: 'track',
    accounts: [account('a', day(4)), account('b', day(6))],
  })[0].reached,
  null,
  'below Link nothing reaches, and one stale balance keeps it',
);

const entries = collectTransferEntries([move], day(1));
assert.deepEqual(
  entries,
  [],
  'a move of Free to Spend between accounts has no entry',
);
assert.deepEqual(sumTransfers(entries), {}, 'so no balance changes');

assert.deepEqual(
  [
    ...getLandedMoveIds(
      [
        {
          id: 'r1',
          cardId: 'card',
          dueOn: day(20),
          fromAccountId: 'a',
          toAccountId: 'b',
          cents: 5_000,
          movedOn: day(5),
          createdAt: 1,
        } as never,
      ],
      [{ ...bank('x', day(6)) }],
      [],
    ),
  ],
  ['x'],
  'a card move lands on a bank transfer by id',
);
assert.deepEqual(
  run([move], [bank('x', day(6))], {
    usedBankMoveIds: getLandedMoveIds(
      [
        {
          id: 'r1',
          cardId: 'card',
          dueOn: day(20),
          fromAccountId: 'a',
          toAccountId: 'b',
          cents: 5_000,
          movedOn: day(5),
          createdAt: 1,
        } as never,
      ],
      [bank('x', day(6))],
      [],
    ),
  })[0].reached,
  null,
  'a transfer a card move landed on is not the holder move',
);
assert.deepEqual(
  [...getLandedRecordIds([], [bank('x', day(6))], [])],
  [],
  'no records land nothing',
);

const account2 = (id: string, isPullAccount: boolean) =>
  ({
    id,
    createdAt: 1,
    updatedAt: 1,
    archivedAt: null,
    linkId: null,
    name: id,
    institution: 'Bank',
    kind: 'checking',
    countedTowardTotal: true,
    isPullAccount,
    lastFour: null,
    balanceCents: null,
    balanceOn: null,
    holds: [],
    apyBps: null,
    interestDay: null,
  }) as unknown as OpenAccount;
const payVersion = {
  id: 'v_pay',
  itemId: 'pay',
  createdAt: 1,
  effectiveFrom: 0,
  effectiveUntil: null,
  changeId: 'c_pay',
  kind: 'payLine',
  payload: { name: 'Pay', accountId: 'a' },
} as unknown as OpenVersion;
const dayInput = (moves: OpenMove[]): DayMovesInput => ({
  listed: {
    open: [],
    confirmed: [
      {
        dayKey: 'd1',
        payLineId: 'pay',
        sourceId: null,
        on: day(1),
        sourceName: null,
        payLineName: 'Pay',
        amount: { minCents: 200_000, maxCents: 200_000 },
        stanceOverride: null,
        status: 'confirmed',
        isOverdue: false,
        arrivedOn: null,
      },
    ],
  } as unknown as ListedDays,
  billPayments: {
    rent: [
      { dueOn: day(6), payOn: day(6), totalCents: 50_000, paid: null } as never,
    ],
  },
  accounts: [account2('a', false), account2('b', true)],
  allCards: [],
  reserveByCard: {},
  level: 'plan',
  versions: [
    payVersion,
    {
      id: 'v_rent',
      itemId: 'rent',
      createdAt: 1,
      effectiveFrom: 0,
      effectiveUntil: null,
      changeId: 'c_rent',
      kind: 'bill',
      payload: { name: 'Rent', paidByCardId: null, accountId: 'b' },
    } as unknown as OpenVersion,
  ],
  moves,
  startDate: day(1) - 30 * DAY,
  bankDue: { owed: {}, runway: [] as never, started: [], purchases: [] },
  today: day(1),
});
const plan: TransferPlan = {
  routes: [{ fromAccountId: 'a', toAccountId: 'b' }],
  mainAccountId: 'a',
  records: [],
};
const tick = (moves: OpenMove[], codes: string[]) =>
  getTransferTick(dayInput(moves), plan, [{ id: 'd1', doneLineIds: [] }], {
    codes,
    toAccountId: 'b',
    fromAccountId: 'a',
    on: day(2),
  });
assert.equal(
  tick([], [])?.dayKey,
  'd1',
  'with no code a move into the account by route ticks the payday hop',
);
assert.equal(
  tick([move], [code]),
  null,
  'a holder move code never ticks a payday hop by route',
);
assert.deepEqual(getAccountMoveRoute('track', 'a', 'b'), route, 'two accounts');
assert.equal(getAccountMoveRoute('track', 'a', 'a'), null, 'one account');
assert.equal(getAccountMoveRoute('plan', 'a', 'b'), null, 'no route at Plan');
assert.equal(getAccountMoveRoute('link', null, 'b'), null, 'no account known');
const crossRoute: MoveRoute = { fromAccountId: 'a', toAccountId: 'w' };
assert.equal(
  getHolderMoveCode('t9', crossRoute, sameBank),
  null,
  'a move between two banks carries no code',
);
assert.equal(
  getHolderMoveCode('t9', { fromAccountId: 'a', toAccountId: 'z' }, sameBank),
  null,
  'an unknown account is not the same bank',
);
const crossMove = transfer('t9', day(5), crossRoute);
assert.deepEqual(
  run([crossMove]).map((todo) => [todo.moveId, todo.code, todo.reached]),
  [['t9', null, null]],
  'a cross-bank move is still a to-do, with no code',
);
assert.deepEqual(
  run([crossMove], [bank('y', day(6), crossRoute, 'RW-AAAA')]).map(
    (todo) => todo.reached,
  ),
  [null],
  'a transfer carrying some other code is never matched by route',
);
assert.deepEqual(
  run([crossMove], [bank('y', day(6), crossRoute)]).map((todo) => todo.reached),
  [{ purchaseIds: ['y', 'y_in'], date: day(6) }],
  'with no code it is matched by route and exact amount',
);
assert.equal(
  run([crossMove], [bank('y', day(6), crossRoute, '', 4_000)])[0].reached,
  null,
  'a different amount is not it',
);
assert.equal(
  run([crossMove], [bank('y', day(14), crossRoute)])[0].reached,
  null,
  'nor a transfer more than 7 days later',
);

{
  const [todo] = run([crossMove], []);
  const awaited = (cents: number, on: number) =>
    isAwaitedByTodo([todo], {
      fromAccountId: crossRoute.fromAccountId,
      toAccountId: crossRoute.toAccountId,
      cents,
      on,
    });
  assert.equal(
    awaited(todo.cents, todo.date + DAY),
    true,
    'an uncoded transfer a move waits for is kept from a payday hop',
  );
  assert.equal(
    awaited(todo.cents + 1, todo.date + DAY),
    false,
    'not another amount',
  );
  assert.equal(
    awaited(todo.cents, todo.date + 8 * DAY),
    false,
    'nor after a week',
  );
}

console.log('runway holder moves: ok');
