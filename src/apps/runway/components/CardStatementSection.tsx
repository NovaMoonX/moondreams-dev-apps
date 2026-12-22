import { useState, type ReactNode } from 'react';
import { useStore } from 'react-redux';
import { CalendarClock, CalendarDays, Landmark, Receipt } from 'lucide-react';

import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import DebugDetails from '@/components/DebugDetails';
import FeatureOffer from '@/components/FeatureOffer';
import { useLocalStorageState } from '@/hooks/useLocalStorageState';
import { useAppSelector, type RootState } from '@/store';
import {
  formatDateOrdinalUTC,
  formatList,
  formatNearDayUTC,
} from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import { waitUntil } from '@/utils/waitUntil';
import { ActionSection } from '@apps/runway/components/ActionSection';
import ItemRow from '@apps/runway/components/ItemRow';
import { CARD_WORDS, LINK_WORDS } from '@apps/runway/constants';
import { getNextDueOn, getStatementMinimum } from '@apps/runway/engine/cards';
import { useCanLinkBank } from '@apps/runway/hooks/useCanLinkBank';
import { readLinkFailureFacts } from '@apps/runway/lib/linkFailure';
import { agreeToCardDetails } from '@apps/runway/store/actions/linkActions';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import { selectAllCards } from '@apps/runway/store/selectors/runwaySelectors';
import type {
  DateOnly,
  OpenCard,
  OpenCardStatement,
  OpenLink,
} from '@apps/runway/types';
import {
  dayOf,
  describeStatementIssued,
  getCardName,
} from '@apps/runway/utils/cardText';

interface CardStatementSectionProps {
  card: OpenCard;
  link: OpenLink | null;
  statement: OpenCardStatement | null;
  today: DateOnly;
}

interface OfferFailure {
  message: string;
  facts: string[];
  stack: string | null;
}

const OFFER_HIDDEN_PREFIX = 'runway-card-details-offer-hidden';
const parseHidden = (stored: unknown) =>
  typeof stored === 'boolean' ? stored : null;

function StatementIcon({ icon }: { icon: ReactNode }) {
  return (
    <span
      className='bg-accent text-muted-foreground grid size-9 shrink-0 place-items-center rounded-full [&>svg]:size-4'
      aria-hidden='true'
    >
      {icon}
    </span>
  );
}

/** The bank's minimum row in every state it can be in, so a card whose bank answered never shows nothing. */
function MinimumRow({
  statement,
  today,
}: {
  statement: OpenCardStatement;
  today: DateOnly;
}) {
  const minimum = getStatementMinimum(statement);
  const icon = <StatementIcon icon={<CalendarClock />} />;
  if (minimum.kind === 'paid') {
    return (
      <ItemRow
        name={CARD_WORDS.minimumDue}
        leading={icon}
        detail={CARD_WORDS.minimumPaidDetail(
          formatCents(minimum.paidCents),
          dayOf(minimum.paidOn),
        )}
        figure={CARD_WORDS.minimumPaid}
        isFigureMuted
      />
    );
  }
  if (minimum.kind === 'none') {
    return (
      <ItemRow
        name={CARD_WORDS.minimumDue}
        leading={icon}
        detail={CARD_WORDS.minimumNone}
        figure={formatCents(0)}
      />
    );
  }
  if (minimum.kind === 'notShared') return null;
  const { dueOn } = minimum;
  return (
    <ItemRow
      name={CARD_WORDS.minimumDue}
      leading={icon}
      detail={
        dueOn === null
          ? null
          : dueOn < today
            ? CARD_WORDS.minimumWasDue(formatNearDayUTC(dueOn, today, dayOf))
            : CARD_WORDS.minimumDueOn(formatNearDayUTC(dueOn, today, dayOf))
      }
      figure={formatCents(minimum.cents)}
    />
  );
}

/** What a linked card's bank says on its statement: the minimum (owed, paid, nothing or not shared) and the statement balance; or, while the bank waits for the person's agreement, a new-feature offer that names the sign-in it covers. Nothing for a card typed by hand or a link not asked yet. */
function CardStatementSection({
  card,
  link,
  statement,
  today,
}: CardStatementSectionProps) {
  const { addToast } = useToast();
  const canLink = useCanLinkBank();
  const store = useStore<RootState>();
  const cards = useAppSelector(selectAllCards);
  const links = useAppSelector((state) => state.runway.links);
  // At Link a card warns about its due date only from the bank's minimum, so the offer to share it is never put off.
  const isLink = useAppSelector(selectLevel) === 'link';
  const [isBusy, setIsBusy] = useState(false);
  const [failure, setFailure] = useState<OfferFailure | null>(null);
  const [isOfferHidden, setIsOfferHidden] = useLocalStorageState(
    `${OFFER_HIDDEN_PREFIX}:${link?.id ?? 'none'}`,
    false,
    parseHidden,
  );
  if (link === null || link.status !== 'active') return null;
  const bank = link.institutionName || LINK_WORDS.fallbackBank;

  if (link.cardDetails === 'needsConsent') {
    if (!canLink) return null;
    const agree = async () => {
      if (isBusy) return;
      setIsBusy(true);
      setFailure(null);
      try {
        const syncedBefore = link.lastSyncAt;
        const result = await agreeToCardDetails(link.id);
        if (result === null) return;
        if (result === 'unsupported') {
          addToast({ title: CARD_WORDS.offerUnsupported(bank), type: 'info' });
          return;
        }
        if (result.state === 'ok') {
          await waitUntil(() => {
            const shown = store
              .getState()
              .runway.links.find((entry) => entry.id === link.id);
            return (
              shown === undefined ||
              shown.cardDetails !== 'needsConsent' ||
              shown.lastSyncAt !== syncedBefore
            );
          });
        }
        addToast({
          title:
            result.state === 'ok'
              ? CARD_WORDS.offerDone(bank)
              : LINK_WORDS.reconnectStillStuck(bank),
          type: result.state === 'ok' ? 'success' : 'info',
        });
      } catch (error) {
        const cause = error instanceof Error ? (error.cause ?? error) : error;
        const message = getErrorMessage(error, CARD_WORDS.offerFailed(bank));
        addToast({ title: message, type: 'error' });
        setFailure({
          message:
            cause instanceof Error && cause.message ? cause.message : message,
          facts: readLinkFailureFacts(error),
          stack: cause instanceof Error ? (cause.stack ?? null) : null,
        });
      } finally {
        setIsBusy(false);
      }
    };
    const others = cards.filter(
      (other) =>
        other.id !== card.id &&
        other.archivedAt === null &&
        other.linkId === link.id,
    );
    const isSeparateSignIn = links.some(
      (other) =>
        other.id !== link.id &&
        other.status === 'active' &&
        link.institutionName !== '' &&
        other.institutionName === link.institutionName,
    );
    const scope =
      others.length > 0
        ? CARD_WORDS.offerCovers(
            formatList(
              others.map(
                (other) => other.name?.trim() || getCardName(other, cards),
              ),
            ),
          )
        : isSeparateSignIn
          ? CARD_WORDS.offerSeparate(bank)
          : null;
    const offer = (
      <FeatureOffer
        title={CARD_WORDS.offerTitle}
        body={
          isLink ? CARD_WORDS.offerBodyLink(bank) : CARD_WORDS.offerBody(bank)
        }
        scope={scope}
        badge={CARD_WORDS.offerBadge}
        actionLabel={
          isBusy ? LINK_WORDS.refreshing : CARD_WORDS.offerAction(bank)
        }
        laterLabel={isLink ? undefined : CARD_WORDS.offerLater}
        isBusy={isBusy}
        onAction={() => void agree()}
        onLater={isLink ? undefined : () => setIsOfferHidden(true)}
        folded={{
          isFolded: isOfferHidden,
          icon: <Landmark />,
          label: isBusy ? LINK_WORDS.refreshing : CARD_WORDS.offerRow(bank),
          subtitle: CARD_WORDS.offerRowHelp,
        }}
      />
    );
    if (failure === null) return offer;
    return (
      <div className='space-y-2'>
        {offer}
        <DebugDetails
          message={failure.message}
          facts={failure.facts}
          trace={
            failure.stack === null
              ? null
              : { label: 'Stack trace', text: failure.stack }
          }
        />
      </div>
    );
  }

  const isAnswered =
    link.cardDetails === 'shared' || link.cardDetails === 'unsupported';
  if (!isAnswered && statement === null) return null;
  const minimum = statement === null ? null : getStatementMinimum(statement);
  const nextDueOn =
    statement?.dueOn != null && statement.dueOn >= today
      ? statement.dueOn
      : getNextDueOn(card.dueDay, today);
  return (
    <ActionSection caption={CARD_WORDS.statementCaption(bank)}>
      <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
        {statement !== null && (
          <MinimumRow statement={statement} today={today} />
        )}
        {statement !== null && statement.statementCents !== null && (
          <ItemRow
            name={CARD_WORDS.statementBalance}
            leading={<StatementIcon icon={<Receipt />} />}
            detail={describeStatementIssued(statement.statementOn)}
            figure={formatCents(statement.statementCents)}
          />
        )}
        {nextDueOn !== null && minimum?.kind !== 'due' && (
          <ItemRow
            name={CARD_WORDS.nextDue}
            leading={<StatementIcon icon={<CalendarDays />} />}
            figure={formatDateOrdinalUTC(nextDueOn)}
            isPrivate={false}
          />
        )}
        {(minimum === null || minimum.kind === 'notShared') && (
          <li className='text-muted-foreground px-4 py-3 text-sm'>
            {isLink
              ? CARD_WORDS.minimumNotSharedLink(
                  bank,
                  statement !== null && statement.statementCents !== null,
                )
              : CARD_WORDS.minimumNotShared(bank)}
          </li>
        )}
      </ul>
    </ActionSection>
  );
}

export default CardStatementSection;
