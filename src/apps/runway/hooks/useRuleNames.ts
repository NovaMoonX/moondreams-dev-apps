import { useAppSelector } from '@/store';
import type { OpenRule } from '@apps/runway/types';
import { joinNames, RULE_WORDS } from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import {
  findNextHomes,
  needsNewHome,
  RULE_VARIES,
  type NextPlace,
} from '@apps/runway/engine/rules';
import {
  selectAllCards,
  selectBecameKinds,
  selectEnvelopes,
  selectItemLooks,
} from '@apps/runway/store/selectors/runwaySelectors';
import { getCardName } from '@apps/runway/utils/cardText';
import { toDisplayCase } from '@/utils/optionMatchUtils';
import type { RuleSealed } from '@apps/runway/types';
import {
  describeRule,
  describeRuleParts,
  getCategoryLabel,
} from '@apps/runway/utils/ruleText';

const ASKS = '~asks';
const kindLabel = (category: string) => {
  const label = getCategoryLabel(category);
  return /^[A-Z][a-z]/.test(label)
    ? `${label.charAt(0).toLowerCase()}${label.slice(1)}`
    : label;
};
const WAITS = '~waits';

/** A rule as a sentence, and whether its envelope has ended (then it is not applied). */
export function useRuleNames() {
  const looks = useAppSelector(selectItemLooks);
  const cards = useAppSelector(selectAllCards);
  const envelopes = useAppSelector((state) =>
    selectEnvelopes(state, todayAsUtcDate()),
  );
  const becameKinds = useAppSelector(selectBecameKinds);
  const liveIds = new Set(envelopes.map(({ item }) => item.id));

  const getCardLabel = (cardId: string | null) => {
    const card = cards.find((entry) => entry.id === cardId);
    return card ? getCardName(card, cards) : null;
  };
  const getEnvelopeName = (target: string) =>
    looks.get(target)?.name ?? RULE_WORDS.noEnvelope;

  const toNames = (rule: RuleSealed, isCardLeftOut: boolean) => ({
    isCardLeftOut,
    envelope: rule.target === RULE_VARIES ? '' : getEnvelopeName(rule.target),
    card: getCardLabel(rule.cardId),
  });

  const isEnded = (rule: RuleSealed) => needsNewHome(rule, liveIds);

  return {
    describe: (rule: RuleSealed, isCardLeftOut = false) =>
      describeRule(rule, toNames(rule, isCardLeftOut)),
    describeParts: (rule: RuleSealed, isCardLeftOut = false) =>
      describeRuleParts(rule, toNames(rule, isCardLeftOut)),
    isEnded,
    liveIds,
    describeHome: (rule: RuleSealed) => {
      if (!isEnded(rule)) return undefined;
      const name = looks.get(rule.target)?.name ?? null;
      const became = becameKinds.get(rule.target);
      if (name !== null && became === 'goal') return RULE_WORDS.goalNow(name);
      if (name !== null && became === 'bill') return RULE_WORDS.billNow(name);
      if (name !== null && became === 'horizon') {
        return RULE_WORDS.eventNow(name);
      }
      return RULE_WORDS.endedEnvelope(name);
    },
    describeRemoval: (
      targets: readonly OpenRule[],
      rules: readonly OpenRule[],
    ) => {
      const onYourCard = (cardId: string | null) =>
        getCardLabel(cardId) ?? RULE_WORDS.aCard;
      const nextHomes = findNextHomes(targets, rules, liveIds);
      const goingIds = new Set(targets.map((rule) => rule.id));
      const isAsk = (rule: OpenRule) => rule.target === RULE_VARIES;
      const toKey = (place: NextPlace) =>
        place.by?.target ?? (place.isAsk ? ASKS : WAITS);
      const nameOf = (rule: OpenRule) => {
        const store =
          rule.merchantName ??
          (rule.merchantKey === null ? null : toDisplayCase(rule.merchantKey));
        const kind = rule.category === null ? null : kindLabel(rule.category);
        return store !== null && kind !== null
          ? `${store} ${kind}`
          : (store ?? kind);
      };
      const placesOf = (removed: OpenRule) => {
        const mine = nextHomes.filter((home) => home.removed.id === removed.id);
        const restOfCard = mine
          .filter((home) => home.isRestOfCard)
          .map((home) => ({
            key: toKey(home),
            subject: RULE_WORDS.everythingElseOn(onYourCard(home.cardId)),
            scope: '',
          }));
        const own = mine.filter((home) => !home.isRestOfCard);
        if (removed.merchantKey === null && removed.category === null)
          return own.map((home) => ({
            key: toKey(home),
            subject: rules.some(
              (rule) =>
                !goingIds.has(rule.id) &&
                (rule.merchantKey !== null || rule.category !== null) &&
                (rule.cardId === null || rule.cardId === removed.cardId),
            )
              ? RULE_WORDS.everythingElseOn(onYourCard(removed.cardId))
              : `everything on ${onYourCard(removed.cardId)}`,
            scope: '',
          }));
        const subject = nameOf(removed) ?? '';
        const rest = own.find(({ cardId }) => cardId === null);
        const named = own.filter(
          (home) =>
            home.cardId !== null &&
            (rest === undefined || toKey(home) !== toKey(rest)),
        );
        return [
          ...restOfCard,
          ...named.map((home) => ({
            key: toKey(home),
            subject,
            scope: `on ${onYourCard(home.cardId)}`,
          })),
          ...(rest === undefined
            ? []
            : [
                {
                  key: toKey(rest),
                  subject,
                  scope: named.length > 0 ? RULE_WORDS.onOtherCards : '',
                },
              ]),
        ];
      };
      const homes = targets.flatMap((removed) =>
        placesOf(removed).filter(
          ({ key }) => key !== WAITS || (!isEnded(removed) && !isAsk(removed)),
        ),
      );
      const order = (key: string) => (key === WAITS ? 0 : key === ASKS ? 1 : 2);
      const listAll = (names: readonly string[]) =>
        names.length > 1 && names.length <= 6
          ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
          : joinNames(names);
      const capitalise = (line: string) =>
        `${line.charAt(0).toUpperCase()}${line.slice(1)}`;
      const storeNames = [
        ...new Set(targets.flatMap((rule) => nameOf(rule) ?? [])),
      ];
      const isStoreLed = targets.every((rule) => nameOf(rule) !== null);
      const parts = homes.map(({ key, subject, scope }) =>
        isStoreLed && storeNames.includes(subject)
          ? {
              key,
              condition:
                scope === '' ? RULE_WORDS.onAnyCard : capitalise(scope),
              stores: [subject],
            }
          : {
              key,
              condition: capitalise(
                scope === '' ? subject : `${subject} ${scope}`,
              ),
              stores: [],
            },
      );
      const kindParts = [
        ...[
          ...targets
            .flatMap((removed) => {
              const own = nextHomes.filter(
                (home) => home.removed.id === removed.id,
              );
              return own.flatMap((home) =>
                home.byKind
                  .filter((kind) => !(kind.isAsk && isAsk(removed)))
                  .map((kind) => ({
                    id: `${removed.id}|${kind.category}|${toKey(kind)}`,
                    removed,
                    kind,
                    cardId: home.cardId,
                    count: own.length,
                  })),
              );
            })
            .reduce<
              Map<
                string,
                {
                  removed: OpenRule;
                  kind: NextPlace & { category: string };
                  cards: (string | null)[];
                  count: number;
                }
              >
            >(
              (groups, { id, removed, kind, cardId, count }) =>
                groups.set(id, {
                  removed,
                  kind,
                  count,
                  cards: [...(groups.get(id)?.cards ?? []), cardId],
                }),
              new Map(),
            )
            .values(),
        ]
          .map(({ removed, kind, cards, count }) => ({
            kind,
            store: nameOf(removed) ?? '',
            scope:
              (removed.cardId === null && cards.length === count) ||
              (cards.includes(null) &&
                nextHomes.every(
                  (home) =>
                    home.removed.id !== removed.id ||
                    cards.includes(home.cardId) ||
                    toKey(home) === toKey(kind),
                ))
                ? null
                : joinNames([
                    ...cards.flatMap((cardId) =>
                      cardId === null ? [] : [onYourCard(cardId)],
                    ),
                    ...(cards.includes(null) ? [RULE_WORDS.otherCards] : []),
                  ]),
          }))
          .reduce<
            Map<
              string,
              {
                kind: NextPlace & { category: string };
                scope: string | null;
                stores: string[];
              }
            >
          >((groups, { kind, store, scope }) => {
            const id = `${kind.category}|${toKey(kind)}|${scope ?? ''}`;
            return groups.set(id, {
              kind,
              scope,
              stores: [...(groups.get(id)?.stores ?? []), store],
            });
          }, new Map())
          .values(),
      ].map(({ kind, scope, stores }) => ({
        key: toKey(kind),
        condition: RULE_WORDS.kindOf(kindLabel(kind.category), scope),
        stores: isStoreLed ? stores : [],
      }));
      const toLine = ({
        condition,
        stores,
      }: {
        condition: string;
        stores: readonly string[];
      }) => {
        const named = [...new Set(stores)];
        return named.length > 0 && named.length < storeNames.length
          ? `${condition} · ${listAll(named)}`
          : condition;
      };
      const destinations = [
        ...[...parts, ...kindParts]
          .reduce<Map<string, Map<string, string[]>>>(
            (groups, { key, condition, stores }) => {
              const conditions = groups.get(key) ?? new Map<string, string[]>();
              conditions.set(condition, [
                ...(conditions.get(condition) ?? []),
                ...stores,
              ]);
              return groups.set(key, conditions);
            },
            new Map(),
          )
          .entries(),
      ]
        .sort(([a], [b]) => order(a) - order(b))
        .map(([key, conditions]) => ({
          key,
          kind:
            key === WAITS
              ? ('waits' as const)
              : key === ASKS
                ? ('asks' as const)
                : ('envelope' as const),
          emoji:
            key === WAITS || key === ASKS
              ? null
              : (looks.get(key)?.emoji ?? null),
          title:
            key === WAITS
              ? RULE_WORDS.needsHomeTitle
              : key === ASKS
                ? RULE_WORDS.asksEachTime
                : getEnvelopeName(key),
          details: [...conditions].map(([condition, stores]) =>
            toLine({ condition, stores }),
          ),
        }));
      const room = destinations.length === 4 ? 4 : 3;
      return {
        lead:
          isStoreLed && storeNames.length > 0
            ? RULE_WORDS.removeLeadFrom(listAll(storeNames))
            : RULE_WORDS.removeLead,
        destinations: destinations.slice(0, room),
        more: Math.max(0, destinations.length - room),
      };
    },
    getEnvelopeName,
    getCardLabel,
  };
}
