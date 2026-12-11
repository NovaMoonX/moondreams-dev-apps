import { useState } from 'react';
import { Braces } from 'lucide-react';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import DetailSheet from '@/components/DetailSheet';
import DebugDetails from '@/components/DebugDetails';
import BehindTheScenesRow from '@/components/debug/BehindTheScenesRow';
import CopyReportButton from '@/components/debug/CopyReportButton';
import HideDetailsToggle from '@/components/debug/HideDetailsToggle';
import EventTrail, { type EventTrailItem } from '@/components/debug/EventTrail';
import RawDataSheet from '@/components/debug/RawDataSheet';
import WhyList, { type WhyListItem } from '@/components/debug/WhyList';
import { useAppSelector } from '@/store';
import { useCanSeeDebugDetails } from '@lib/debugProfiles/useCanSeeDebugDetails';
import { formatDateOrdinal, formatDateShortUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import { ActionSection } from '@apps/runway/components/ActionSection';
import {
  BANK_DEBUG_WORDS as WORDS,
  BANK_LOG_STARTED_AT,
  LINK_WORDS,
} from '@apps/runway/constants';
import type { CandidateVerdict } from '@apps/runway/engine/emailTwins';
import { useBankSharing } from '@apps/runway/hooks/useBankSharing';
import { useBankDebug } from '@apps/runway/hooks/useBankDebug';
import { useEmailMatch } from '@apps/runway/hooks/useEmailMatch';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { selectAllCards } from '@apps/runway/store/selectors/runwaySelectors';
import { getCardOwnName } from '@apps/runway/utils/bankSharing';
import { selectAllPurchases } from '@apps/runway/store/selectors/emailSelectors';
import type { OpenPurchase, SyncRunDoc } from '@apps/runway/types';
import {
  describeBankCharge,
  describeBankEvent,
  describeSyncRun,
  toEventRecord,
} from '@apps/runway/utils/bankDebugText';
import { getPurchaseTitle } from '@apps/runway/utils/purchaseText';

const useLinkOf = (linkId: string | null) =>
  useAppSelector((state) =>
    linkId === null
      ? null
      : (state.runway.links.find((link) => link.id === linkId) ?? null),
  );

const toRunItems = (runs: SyncRunDoc[]): EventTrailItem[] =>
  runs.map((run) => ({
    id: run.id,
    at: run.at,
    title: describeSyncRun(run),
    tone: run.state === 'ok' ? 'default' : 'warning',
  }));

interface BankDebugStatusProps {
  isLoading: boolean;
  error: Error | null;
}

function BankDebugStatus({ isLoading, error }: BankDebugStatusProps) {
  if (error !== null) {
    return (
      <div className='space-y-2'>
        <p className='text-sm'>{WORDS.failed}</p>
        <DebugDetails message={error.message} isOpen />
      </div>
    );
  }
  return isLoading ? (
    <p className='text-muted-foreground text-sm'>{WORDS.loading}</p>
  ) : null;
}

/** A bank charge's debug sheet: the bank's raw answer, what each sync did with it and a report to copy. */
function BankChargeDebugBody({ purchase }: { purchase: OpenPurchase }) {
  const [isOpen, setIsOpen] = useState(false);
  const [isHiding, setIsHiding] = useState(false);
  const [rawOpen, setRawOpen] = useState<'latest' | string | null>(null);
  const cards = useAppSelector(selectAllCards);
  const card = cards.find((entry) => entry.id === purchase.paidByCardId);
  const account = useAppSelector((state) =>
    card
      ? null
      : (state.runway.accounts.find(
          (entry) => entry.id === purchase.accountId,
        ) ?? null),
  );
  const linkId = card?.linkId ?? account?.linkId ?? null;
  const sharing = useBankSharing(card?.id ?? account?.id ?? '', linkId);
  const link = sharing.link;
  const sideName = card
    ? getCardOwnName(card, cards)
    : (account?.name ?? WORDS.sideUnknown);
  const { events, isLoading, error } = useBankDebug({
    purchaseId: purchase.id,
    isEnabled: isOpen,
  });
  const bank = link?.institutionName || LINK_WORDS.yourBank;
  const latest = events.find((event) => event.raw !== null) ?? null;
  const opened = events.find((event) => event.id === rawOpen) ?? null;

  return (
    <>
      <BehindTheScenesRow
        label={WORDS.rowLabel}
        subtitle={WORDS.bankDataSub}
        onClick={() => setIsOpen(true)}
      />
      <DetailSheet
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        title={WORDS.sheetTitle}
      >
        <div className='space-y-4'>
          {link !== null && (
            <div className='space-y-1'>
              <p className='text-sm font-medium'>
                {(sharing.isNotShared
                  ? WORDS.notSharedHeadline
                  : WORDS.sharedHeadline)(bank, sideName)}
              </p>
              <p className='text-muted-foreground text-sm'>
                {WORDS.linkLine(bank, formatDateOrdinal(link.createdAt))}
              </p>
            </div>
          )}
          <BankDebugStatus isLoading={isLoading} error={error} />
          <ActionGroup isRoomy>
            <ActionRow
              isGrouped
              isRoomy
              hasChevron
              icon={<Braces />}
              label={WORDS.latestRaw}
              subtitle={latest === null ? WORDS.noRaw : WORDS.latestRawSub}
              isDisabled={latest === null}
              onClick={() => setRawOpen('latest')}
            />
          </ActionGroup>
          <ActionSection caption={WORDS.trailCaption}>
            <EventTrail
              emptyText={WORDS.trailEmpty(
                formatDateOrdinal(
                  Math.max(BANK_LOG_STARTED_AT, link?.createdAt ?? 0),
                ),
              )}
              items={events.map((event) => ({
                id: event.id,
                at: event.at,
                title: describeBankEvent(event),
                detail: bank,
                tone: event.kind === 'removed' ? 'warning' : 'default',
                onOpen: () => setRawOpen(event.id),
              }))}
            />
          </ActionSection>
          <HideDetailsToggle isHiding={isHiding} onHidingChange={setIsHiding} />
          <CopyReportButton
            title='Runway bank charge'
            isHidingDetails={isHiding}
            sections={[
              {
                heading: 'Purchase',
                value: {
                  id: purchase.id,
                  status: purchase.status,
                  wasPending: purchase.wasPending,
                  linkId,
                },
              },
              { heading: 'Events', value: events.map(toEventRecord) },
              { heading: 'Latest raw', value: latest?.raw ?? null },
            ]}
          />
        </div>
      </DetailSheet>
      <RawDataSheet
        isOpen={rawOpen !== null}
        onClose={() => setRawOpen(null)}
        title={WORDS.rawTitle}
        isHiding={isHiding}
        onHidingChange={setIsHiding}
        value={
          rawOpen === 'latest'
            ? (latest?.raw ?? null)
            : opened === null
              ? null
              : toEventRecord(opened)
        }
      />
    </>
  );
}

const toVerdictText = (
  verdict: CandidateVerdict,
  candidate: { amountDiffCents: number; dayGap: number },
  isAccount: boolean,
  mask: (text: string) => string,
) => {
  switch (verdict) {
    case 'amount':
      return mask(
        WORDS.amountOff(formatCents(Math.abs(candidate.amountDiffCents))),
      );
    case 'window':
      return WORDS.daysOutside(Math.abs(candidate.dayGap));
    case 'side':
      return isAccount ? WORDS.anotherAccount : WORDS.anotherCard;
    case 'notSameAs':
      return WORDS.notThisOne;
    case 'paired':
      return WORDS.pairedMove;
    case 'history':
      return WORDS.beforeLink;
    case 'pending':
      return WORDS.stillPending;
    case 'cantTakeMark':
      return WORDS.cantTakeMark;
  }
};

/** An emailed purchase's debug sheet: every nearby bank charge it was weighed against and the first rule that ruled each out. */
function EmailMatchDebugBody({ purchase }: { purchase: OpenPurchase }) {
  const [isOpen, setIsOpen] = useState(false);
  const match = useEmailMatch(purchase);
  const purchases = useAppSelector(selectAllPurchases);
  const mask = useMaskedText();
  const [isHiding, setIsHiding] = useState(false);
  if (match === null) return null;

  const byId = new Map(purchases.map((entry) => [entry.id, entry]));
  const isAccount = match.side?.startsWith('account:') ?? false;
  const items: WhyListItem[] = match.candidates.map((candidate) => {
    const bank = byId.get(candidate.purchaseId);
    const fits = candidate.verdicts.length === 0;
    return {
      id: candidate.purchaseId,
      label: mask(
        [
          bank === undefined
            ? candidate.purchaseId
            : getPurchaseTitle(bank, () => ''),
          bank === undefined ? null : formatCents(bank.amountCents),
          bank === undefined ? null : formatDateShortUTC(bank.date),
        ]
          .filter((part) => part !== null)
          .join(' · '),
      ),
      detail: fits
        ? null
        : candidate.verdicts
            .map((verdict) =>
              toVerdictText(verdict, candidate, isAccount, mask),
            )
            .join(' \u00b7 '),
      verdict: fits ? WORDS.fits : null,
      isChosen: fits && match.reason === 'matched',
    };
  });
  const sideKind =
    match.side === null ? 'store' : isAccount ? 'account' : 'card';

  return (
    <>
      <BehindTheScenesRow
        label={WORDS.rowLabel}
        subtitle={WORDS.matchSub}
        onClick={() => setIsOpen(true)}
      />
      <DetailSheet
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        title={WORDS.sheetTitle}
      >
        <div className='space-y-4'>
          <p className='text-sm font-medium'>
            {match.reason === 'notShared'
              ? WORDS.notSharedHeadline(
                  match.bankName || LINK_WORDS.yourBank,
                  match.sideName ?? WORDS.sideUnknown,
                )
              : WORDS.reasons[match.reason]}
          </p>
          <WhyList
            items={items}
            emptyText={WORDS.whyEmpty}
            rule={WORDS.rule(
              sideKind,
              formatDateShortUTC(match.window.from),
              formatDateShortUTC(match.window.to),
            )}
          />
          <HideDetailsToggle isHiding={isHiding} onHidingChange={setIsHiding} />
          <CopyReportButton
            title='Runway emailed purchase'
            isHidingDetails={isHiding}
            sections={[
              {
                heading: 'Purchase',
                value: {
                  id: purchase.id,
                  amountCents: purchase.amountCents,
                  date: purchase.date,
                  side: match.side,
                },
              },
              {
                heading: 'Match',
                value: {
                  reason: match.reason,
                  window: match.window,
                  candidates: match.candidates,
                },
              },
            ]}
          />
        </div>
      </DetailSheet>
    </>
  );
}

interface BankDataDebugProps {
  targetId: string;
  name: string;
  linkId: string | null;
}

const showTime = (at: number | null) =>
  at === null
    ? WORDS.never
    : new Date(at).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      });

/** A linked card's or account's debug sheet: whether the bank shares it, every charge it sent with its raw answer, and each sync run. */
function BankDataDebugBody({ targetId, name, linkId }: BankDataDebugProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isHiding, setIsHiding] = useState(false);
  const mask = useMaskedText();
  const [isAllOpen, setIsAllOpen] = useState(false);
  const [rawId, setRawId] = useState<string | null>(null);
  const link = useLinkOf(linkId);
  const sharing = useAppSelector(
    (state) => state.runway.bankSharing[targetId] ?? null,
  );
  const { events, runs, isLoading, error } = useBankDebug({
    targetId,
    linkId,
    isEnabled: isOpen,
  });
  const opened = events.find((event) => event.id === rawId) ?? null;
  const bank = link?.institutionName || LINK_WORDS.yourBank;
  const isStopped = sharing?.stoppedAt != null;
  const latestRun = runs[0] ?? null;
  const wasInLatest =
    latestRun !== null &&
    (sharing?.stoppedAt == null || latestRun.at < sharing.stoppedAt);
  const facts = [
    [WORDS.seenAt, showTime(sharing?.seenAt ?? null)],
    [
      WORDS.stoppedAt,
      sharing?.stoppedAt == null
        ? WORDS.stillShared
        : showTime(sharing.stoppedAt),
    ],
    [WORDS.linkId, linkId ?? WORDS.never],
    [WORDS.targetId, targetId],
    [WORDS.linked, link === null ? WORDS.never : showTime(link.createdAt)],
    [WORDS.signedInAgain, showTime(link?.reconnectedAt ?? null)],
  ];
  const records = events.map(toEventRecord);

  return (
    <>
      <BehindTheScenesRow
        label={WORDS.bankDataLabel}
        subtitle={WORDS.bankDataSub}
        onClick={() => setIsOpen(true)}
      />
      <DetailSheet
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        title={WORDS.bankDataTitle}
      >
        <div className='space-y-4'>
          <div className='space-y-1'>
            <p className='text-sm font-medium'>
              {(isStopped ? WORDS.notSharedHeadline : WORDS.sharedHeadline)(
                bank,
                name,
              )}
            </p>
            <p className='text-muted-foreground text-sm'>
              {isStopped && sharing?.stoppedAt != null
                ? WORDS.sharingSince(formatDateOrdinal(sharing.stoppedAt))
                : WORDS.sharingSeen(
                    sharing?.seenAt == null
                      ? null
                      : formatDateOrdinal(sharing.seenAt),
                  )}
            </p>
            <p className='text-muted-foreground text-sm'>
              {latestRun === null
                ? isLoading
                  ? WORDS.loading
                  : WORDS.noSyncYet
                : `${WORDS.lastSyncLine(showTime(latestRun.at), describeSyncRun(latestRun))}. ${WORDS.inLastSync(name, wasInLatest)}`}
            </p>
          </div>
          <ActionSection caption={WORDS.sharingCaption}>
            <dl className='border-border bg-card divide-border divide-y rounded-2xl border text-sm'>
              {facts.map(([label, value]) => (
                <div key={label} className='flex justify-between gap-3 p-3'>
                  <dt className='text-muted-foreground'>{label}</dt>
                  <dd className='min-w-0 text-right break-all'>{value}</dd>
                </div>
              ))}
            </dl>
          </ActionSection>
          <BankDebugStatus isLoading={isLoading} error={error} />
          <ActionSection caption={WORDS.historyCaption}>
            <EventTrail
              emptyText={WORDS.historyEmpty(
                formatDateOrdinal(
                  Math.max(BANK_LOG_STARTED_AT, link?.createdAt ?? 0),
                ),
              )}
              items={events.map((event) => ({
                id: event.id,
                at: event.at,
                title: mask(describeBankCharge(event)),
                tone: event.kind === 'removed' ? 'warning' : 'default',
                onOpen: () => setRawId(event.id),
              }))}
            />
          </ActionSection>
          {events.length > 0 && (
            <ActionGroup isRoomy>
              <ActionRow
                isGrouped
                isRoomy
                hasChevron
                icon={<Braces />}
                label={WORDS.viewAllJson}
                subtitle={WORDS.viewAllJsonSub}
                onClick={() => setIsAllOpen(true)}
              />
            </ActionGroup>
          )}
          <ActionSection caption={WORDS.runsCaption}>
            <EventTrail emptyText={WORDS.runsEmpty} items={toRunItems(runs)} />
          </ActionSection>
          <HideDetailsToggle isHiding={isHiding} onHidingChange={setIsHiding} />
          <CopyReportButton
            title='Runway bank data'
            isHidingDetails={isHiding}
            sections={[
              { heading: 'Sharing', value: sharing },
              { heading: 'Link', value: { id: linkId } },
              { heading: 'Bank history', value: records },
              { heading: 'Sync runs', value: runs },
            ]}
          />
        </div>
      </DetailSheet>
      <RawDataSheet
        isOpen={isAllOpen}
        onClose={() => setIsAllOpen(false)}
        title={WORDS.allJsonTitle}
        isHiding={isHiding}
        onHidingChange={setIsHiding}
        value={records}
      />
      <RawDataSheet
        isOpen={opened !== null}
        onClose={() => setRawId(null)}
        title={WORDS.rawTitle}
        isHiding={isHiding}
        onHidingChange={setIsHiding}
        value={opened === null ? null : toEventRecord(opened)}
      />
    </>
  );
}

/** A bank charge's debug row and sheet, drawn only for debug viewers. */
export function BankChargeDebug({ purchase }: { purchase: OpenPurchase }) {
  const canSee = useCanSeeDebugDetails();
  return canSee ? <BankChargeDebugBody purchase={purchase} /> : null;
}

/** A card's or account's debug row and sheet, drawn only for debug viewers. */
export function BankDataDebug(props: BankDataDebugProps) {
  const canSee = useCanSeeDebugDetails();
  return canSee ? <BankDataDebugBody {...props} /> : null;
}

export function EmailMatchDebug({ purchase }: { purchase: OpenPurchase }) {
  const canSee = useCanSeeDebugDetails();
  return canSee ? <EmailMatchDebugBody purchase={purchase} /> : null;
}
