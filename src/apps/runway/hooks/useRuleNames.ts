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
      return becameKinds.get(rule.target) === 'goal' && name !== null
        ? RULE_WORDS.goalNow(name)
        : RULE_WORDS.endedEnvelope(name);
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
      const order = (key: string) => (key === WAITS ? 2 : key === ASKS ? 1 : 0);
      const byKey = [
        ...homes.reduce<Map<string, typeof homes>>(
          (groups, home) =>
            groups.set(home.key, [...(groups.get(home.key) ?? []), home]),
          new Map(),
        ),
      ].sort(([a], [b]) => order(a) - order(b));
      const listAll = (names: readonly string[]) =>
        names.length > 1 && names.length <= 6
          ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
          : joinNames(names);
      const describeWhat = (entries: typeof homes) => {
        const scopes = entries.reduce<Map<string, string[]>>(
          (groups, { scope, subject }) =>
            groups.set(scope, [...(groups.get(scope) ?? []), subject]),
          new Map(),
        );
        const scoped = [...scopes]
          .filter(([scope]) => scope !== '')
          .map(([scope, subjects]) => `${listAll(subjects)} ${scope}`);
        return listAll([...scoped, ...(scopes.get('') ?? [])]);
      };
      const parts = byKey.map(([key, entries]) => ({
        key,
        what: describeWhat(entries),
      }));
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
              removed.cardId === null && cards.length === count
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
        what: RULE_WORDS.kindOf(
          listAll([...new Set(stores)]),
          kindLabel(kind.category),
          scope,
        ),
      }));
      const capitalise = (line: string) =>
        `${line.charAt(0).toUpperCase()}${line.slice(1)}`;
      const destinations = [
        ...[...parts, ...kindParts]
          .reduce<Map<string, string[]>>(
            (groups, { key, what }) =>
              groups.set(key, [...(groups.get(key) ?? []), what]),
            new Map(),
          )
          .entries(),
      ]
        .sort(([a], [b]) => order(a) - order(b))
        .map(([key, whats]) => ({
          key,
          kind:
            key === WAITS
              ? ('waits' as const)
              : key === ASKS
                ? ('asks' as const)
                : ('envelope' as const),
          mark:
            key === WAITS || key === ASKS
              ? null
              : (looks.get(key)?.emoji ??
                Array.from(getEnvelopeName(key).trim())[0]?.toUpperCase() ??
                null),
          title:
            key === WAITS
              ? RULE_WORDS.needsHomeTitle
              : key === ASKS
                ? RULE_WORDS.asksEachTime
                : getEnvelopeName(key),
          details: whats.map(capitalise),
        }));
      const room = destinations.length === 4 ? 4 : 3;
      const names = [
        ...new Set(
          targets.map((rule) => {
            const name = nameOf(rule);
            if (name === null)
              return `everything on ${onYourCard(rule.cardId)}`;
            return rule.cardId === null
              ? name
              : `${name} on ${onYourCard(rule.cardId)}`;
          }),
        ),
      ];
      return {
        names: capitalise(listAll(names)),
        destinations: destinations.slice(0, room),
        more: Math.max(0, destinations.length - room),
      };
    },
    getEnvelopeName,
    getCardLabel,
  };
}
