import { useEffect, useRef, useState } from 'react';

import { useAppSelector } from '@/store';
import { SPEND_WORDS } from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { isTrackingLevel } from '@apps/runway/engine/level';
import {
  describeStoreCancel,
  describeStorePlace,
  describeStoreRefund,
  findStoreOrder,
  findStoreWork,
  getStoreName,
  planStoreAction,
  toStoreCancelSealed,
  toStoreRefundSealed,
} from '@apps/runway/engine/storeOrders';
import {
  recordDone,
  type DoneForYouInput,
} from '@apps/runway/hooks/useDoneForYou';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import {
  applyStoreRefund,
  takeOffOrder,
} from '@apps/runway/store/actions/storeOrderActions';
import {
  selectEmailEvents,
  selectIsEmailEventsLoaded,
} from '@apps/runway/store/selectors/emailSelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import {
  selectEnvelopes,
  selectIsNeedsHomeLoaded,
  selectIsPlanItemsLoaded,
  selectItemLooks,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { OpenPurchase } from '@apps/runway/types';

const MAX_ATTEMPTS = 3;

/** At Track and Link, ties each refund or cancellation from a store's email to its order on its own, each with a Done for you entry and Undo. */
export function useApplyStoreOrders(uid: string | null) {
  const level = useAppSelector(selectLevel);
  const needsHome = useAppSelector((state) => state.runway.needsHome);
  const purchases = useAppSelector((state) => state.runway.purchases);
  const events = useAppSelector(selectEmailEvents);
  const looks = useAppSelector(selectItemLooks);
  const today = todayAsUtcDate();
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const isReady = useAppSelector(
    (state) =>
      selectIsNeedsHomeLoaded(state) &&
      state.runway.purchasesFrom !== null &&
      selectIsPlanItemsLoaded(state) &&
      selectIsEmailEventsLoaded(state),
  );
  const tried = useRef(new Set<string>());
  const attempts = useRef(new Map<string, number>());
  const isRunning = useRef(false);
  const isWaitingToRun = useRef(false);
  const [runs, setRuns] = useState(0);
  const latest = useRef({ looks, envelopes });

  useEffect(() => {
    latest.current = { looks, envelopes };
  });

  useEffect(() => {
    if (uid === null || !isReady || !isTrackingLevel(level)) return;
    if (isRunning.current) {
      isWaitingToRun.current = true;
      return;
    }
    const all = [
      ...new Map(
        [...needsHome, ...purchases].map((purchase) => [purchase.id, purchase]),
      ).values(),
    ];
    const liveNow = new Set(
      latest.current.envelopes.map(({ item }) => item.id),
    );
    const works = findStoreWork(all, events, today).filter(
      ({ key, action }) => {
        if (tried.current.has(key)) return false;
        const order = findStoreOrder(action, all);
        return (
          order !== null &&
          planStoreAction(action, order, all, (id) => liveNow.has(id)) !== null
        );
      },
    );
    if (works.length === 0) return;
    works.forEach(({ key }) => tried.current.add(key));
    isRunning.current = true;

    const run = async () => {
      const { looks: names, envelopes: live } = latest.current;
      const liveIds = new Set(live.map(({ item }) => item.id));
      const nameOf = (id: string) => names.get(id)?.name ?? 'An envelope';
      try {
        const encryption = await getRunwayEncryption(uid);
        const { entries: done } = await works.reduce<
          Promise<{ entries: DoneForYouInput[]; all: OpenPurchase[] }>
        >(
          async (previous, work) => {
            const state = await previous;
            const { entries, all } = state;
            const replace = (...written: (OpenPurchase | null)[]) =>
              all.map(
                (purchase) =>
                  written.find((entry) => entry?.id === purchase.id) ??
                  purchase,
              );
            const order = findStoreOrder(work.action, all);
            if (order === null) return state;
            const plan = planStoreAction(work.action, order, all, (id) =>
              liveIds.has(id),
            );
            if (plan === null) return state;
            const store = getStoreName(order, work.action);
            try {
              if (plan.kind === 'takeOff') {
                const written = await takeOffOrder(
                  uid,
                  encryption,
                  order,
                  work.purchase,
                  {
                    amountCents: plan.amountCents,
                    lines: plan.lines,
                    entry: {
                      kind: 'cancel',
                      cents: plan.cents,
                      on: work.purchase?.date ?? todayAsUtcDate(),
                      emailEventId:
                        work.purchase?.emailEventId ??
                        (work.purchase === null ? work.action.id : null),
                      purchaseId: work.purchase?.id ?? null,
                      undoneAt: null,
                    },
                  },
                  describeStoreCancel(store),
                );
                return {
                  all: replace(written.order, written.cancel),
                  entries: [
                    ...entries,
                    {
                      kind: 'storeCancel',
                      ...toStoreCancelSealed(
                        store,
                        plan,
                        order,
                        written.order,
                        written.cancel,
                        work.action.storeEmail.fromBank === true,
                      ),
                    } satisfies DoneForYouInput,
                  ],
                };
              }
              const lines = plan.kind === 'refund' ? plan.lines : null;
              const place =
                lines === null ? null : describeStorePlace(lines, nameOf);
              const email = work.purchase as OpenPurchase;
              const bank =
                plan.bankId === null
                  ? null
                  : (all.find((entry) => entry.id === plan.bankId) ?? null);
              const applied = await applyStoreRefund(
                uid,
                encryption,
                bank ?? email,
                order.id,
                lines,
                describeStoreRefund(store, place),
                bank === null ? null : email,
              );
              return {
                all: replace(
                  applied,
                  bank === null
                    ? null
                    : { ...email, lines: [], needsHome: false },
                ),
                entries: [
                  ...entries,
                  {
                    kind: 'storeRefund',
                    ...toStoreRefundSealed(store, work.action, applied, place),
                  } satisfies DoneForYouInput,
                ],
              };
            } catch (error) {
              const message = error instanceof Error ? error.message : '';
              if (message !== SPEND_WORDS.changedElsewhere) {
                const count = (attempts.current.get(work.key) ?? 0) + 1;
                attempts.current.set(work.key, count);
                if (count < MAX_ATTEMPTS) tried.current.delete(work.key);
                console.error('A store email was not applied', error);
              }
              return state;
            }
          },
          Promise.resolve({ entries: [], all }),
        );
        recordDone(uid, done);
      } catch (error) {
        // The vault failed before anything was tried, so all of it may be tried again.
        works.forEach(({ key }) => tried.current.delete(key));
        console.error('Store emails were not applied', error);
      } finally {
        isRunning.current = false;
        if (isWaitingToRun.current) {
          isWaitingToRun.current = false;
          setRuns((count) => count + 1);
        }
      }
    };
    void run();
  }, [uid, level, needsHome, purchases, events, isReady, runs, today]);
}
