import type { ReactNode } from 'react';
import { Mail } from 'lucide-react';

import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { useAppSelector } from '@/store';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { formatCents } from '@/utils/moneyUtils';
import { EMAIL_WORDS } from '@apps/runway/components/emailWords';
import {
  ITEM_VIEW_WORDS,
  NEEDS_HOME_WORDS,
  PURCHASE_COST_WORDS,
  SPEND_FILTER_WORDS,
} from '@apps/runway/constants';
import PurchaseMark from '@apps/runway/components/PurchaseMark';
import ItemRow from '@apps/runway/components/ItemRow';
import { useNotSharedWait } from '@apps/runway/hooks/useNotSharedWait';
import { useWaitingBank } from '@apps/runway/hooks/useEmailPurchases';
import { borrowPurchaseBrand } from '@apps/runway/engine/purchaseBrands';
import { selectSyncedBrandsByKey } from '@apps/runway/store/selectors/runwaySelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import type { OpenPurchase } from '@apps/runway/types';
import {
  describeEnvelopes,
  getPurchaseFacts,
  getPurchaseTitle,
  isRefund,
} from '@apps/runway/utils/purchaseText';

interface PurchaseRowProps {
  purchase: OpenPurchase;
  looks: ReadonlyMap<string, { name: string; emoji: string | null }>;
  /** The card or account it was paid with, shown after the day. */
  paidWith?: string | null;
  /** What a row with no envelopes says instead of "Not counted". */
  emptyWhere?: string;
  /** No home yet, so the row says so in place of the Free to Spend it counts in meanwhile. */
  isUnsorted?: boolean;
  isGlance?: boolean;
  /** Only the day and the card or account: the screen's own title says the rest. */
  isBrief?: boolean;
  /** What it did to one envelope (minus out, plus back), shown in place of the whole purchase. */
  shareCents?: number | null;
  /** The running total under the figure ("$412.50 left"). */
  figureWord?: string | null;
  isFigureWordOver?: boolean;
  /** The envelope the screen is about: a purchase only it pays leaves its name out of the detail. */
  subjectId?: string | null;
  /** Facts added after the day ("By your rule"). */
  extraFacts?: readonly string[];
  /** Replaces the merchant's mark (a transfer's icon). */
  leading?: ReactNode;
  /** Opens the purchase; a row without it draws no chevron. */
  onOpen?: () => void;
}

/** One purchase in a list: its label, merchant or envelopes as the name, the day, the card or account and whichever of those the name left out, and the amount. A refund reads as money coming back. */
function PurchaseRow({
  purchase,
  looks,
  paidWith = null,
  emptyWhere,
  isUnsorted = false,
  isBrief = false,
  isGlance = false,
  shareCents = null,
  figureWord = null,
  isFigureWordOver = false,
  extraFacts = [],
  subjectId = null,
  leading,
  onOpen,
}: PurchaseRowProps) {
  const { isHidden } = useValuesHidden();
  const bank = useWaitingBank(purchase);
  const brand = borrowPurchaseBrand(
    purchase,
    useAppSelector(selectSyncedBrandsByKey),
  );
  const notSharedName = useNotSharedWait(purchase);
  const level = useAppSelector(selectLevel);
  const nameOf = (envelopeId: string) =>
    looks.get(envelopeId)?.name ?? 'An envelope';
  const refund = isRefund(purchase);
  const envelopes = describeEnvelopes(purchase.lines, nameOf);
  const firstName = purchase.lines[0]
    ? purchase.lines[0].envelopeId === null
      ? 'Free to Spend'
      : nameOf(purchase.lines[0].envelopeId)
    : '';
  const chosenCount = purchase.lines.filter(
    (line) => line.via !== 'spill',
  ).length;
  const shortEnvelopes =
    chosenCount > 1 ? `${firstName} and ${chosenCount - 1} more` : envelopes;
  const first = purchase.lines[0]?.envelopeId ?? null;
  const lead = first === null ? null : (looks.get(first) ?? null);
  const date = formatDateOrdinalUTC(purchase.date);
  const isOnlySubject =
    subjectId !== null &&
    purchase.lines.length > 0 &&
    purchase.lines.every((line) => line.envelopeId === subjectId);
  const title = getPurchaseTitle(purchase, nameOf, isHidden);
  const facts = isBrief
    ? []
    : purchase.emailWaiting === true
      ? notSharedName !== null
        ? []
        : [
            bank.name === null
              ? EMAIL_WORDS.waitingShort
              : EMAIL_WORDS.waitingOn(bank.name),
          ]
      : isOnlySubject
        ? [
            purchase.label?.trim() ? (purchase.merchant?.trim() ?? null) : null,
            refund && !isHidden ? ITEM_VIEW_WORDS.purchaseRefund : null,
          ].filter((fact): fact is string => Boolean(fact))
        : getPurchaseFacts(
            isUnsorted ? { ...purchase, lines: [] } : purchase,
            shortEnvelopes,
            isHidden,
            isUnsorted ? SPEND_FILTER_WORDS.needsHome : emptyWhere,
          );
  const detail = [
    ...(isGlance ? [] : [date, ...(paidWith ? [paidWith] : [])]),
    ...facts,
    ...(level === 'link' &&
    purchase.source === 'manual' &&
    (purchase.costRef ?? null) !== null
      ? [PURCHASE_COST_WORDS.waitingMark]
      : []),
    ...(isGlance && purchase.status === 'pending'
      ? [NEEDS_HOME_WORDS.pending]
      : []),
    ...extraFacts,
  ].join(' · ');
  const amount =
    shareCents !== null
      ? shareCents > 0
        ? `+${formatCents(shareCents)}`
        : formatCents(-shareCents)
      : refund
        ? `+${formatCents(-purchase.amountCents)}`
        : formatCents(purchase.amountCents);

  return (
    <ItemRow
      name={title}
      nameMark={
        purchase.source === 'email' && (
          <>
            <Mail
              className='text-muted-foreground ml-1.5 inline h-3.5 w-3.5 align-[-2px]'
              aria-hidden='true'
            />
            <span className='sr-only'>{EMAIL_WORDS.fromEmail}</span>
          </>
        )
      }
      leading={
        leading ?? (
          <PurchaseMark
            logo={brand?.logo ?? null}
            domain={brand?.domain ?? null}
            name={lead?.name ?? title}
            emoji={lead?.emoji ?? null}
          />
        )
      }
      detail={detail}
      detailNote={
        notSharedName === null || isBrief ? null : EMAIL_WORDS.notSharedWait
      }
      figure={amount}
      figureWord={figureWord}
      isFigureWordOver={isFigureWordOver}
      isFigureNarrow={figureWord !== null}
      ariaLabel={`${title}, ${amount}, ${detail}${notSharedName !== null && !isBrief ? `, ${EMAIL_WORDS.notSharedWait}` : ''}${figureWord ? `, ${figureWord}` : ''}${onOpen ? '. Open' : ''}`}
      onOpen={onOpen}
    />
  );
}

export default PurchaseRow;
