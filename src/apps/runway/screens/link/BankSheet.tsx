import { useState } from 'react';
import { Landmark, Link2, Merge, Unlink } from 'lucide-react';
import { Button } from '@moondreamsdev/dreamer-ui/components';

import { useActionModal, useToast } from '@moondreamsdev/dreamer-ui/hooks';

import ActionRow from '@/components/ActionRow';
import DetailSheet from '@/components/DetailSheet';
import { useAuth } from '@/hooks/useAuth';
import { useNow } from '@/hooks/useNow';
import { store, useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatTimeAgo } from '@/utils/formatUtils';
import AccountSheets, {
  type OpenedAccount,
} from '@apps/runway/components/AccountSheets';
import BankBadge from '@apps/runway/components/BankBadge';
import CardSheets, {
  type OpenedCard,
} from '@apps/runway/components/CardSheets';
import ItemRow from '@apps/runway/components/ItemRow';
import SheetHead from '@apps/runway/components/SheetHead';
import { LINK_WORDS } from '@apps/runway/constants';
import { useReconnectLink } from '@apps/runway/hooks/useReconnectLink';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { canCombine, findTwinOf } from '@apps/runway/engine/twinLinks';
import {
  combineLinks,
  unlinkLink,
} from '@apps/runway/store/actions/linkActions';
import {
  selectAllAccounts,
  selectAllCards,
} from '@apps/runway/store/selectors/runwaySelectors';
import { recordUnlink } from '@apps/runway/store/actions/planActions';
import { selectNotSharedSides } from '@apps/runway/store/selectors/bankSharingSelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import type { OpenLink } from '@apps/runway/types';
import { isLiveLink, isUnlinkedLink } from '@apps/runway/utils/linkText';
import { cleanBankName } from '@apps/runway/utils/accountText';
import { getCardName } from '@apps/runway/utils/cardText';

interface BankSheetProps {
  linkId: string;
  onClose: () => void;
  onLinkAgain: () => void;
  onAddMore: (link: OpenLink) => void;
  onPickNew: (link: OpenLink) => void;
}

const toRowLabel = (row: { name: string; mask: string | null }) =>
  `${cleanBankName(row.name)}${row.mask ? ` ••${row.mask}` : ''}`;

/** One linked bank: what it brought in and, while it is linked, Unlink. Unlinking the last bank moves the plan from Link to Track. */
function BankSheet({
  linkId,
  onClose,
  onLinkAgain,
  onAddMore,
  onPickNew,
}: BankSheetProps) {
  const { user } = useAuth();
  const { confirm } = useActionModal();
  const { addToast } = useToast();
  const link = useAppSelector(
    (state) => state.runway.links.find((entry) => entry.id === linkId) ?? null,
  );
  const level = useAppSelector(selectLevel);
  const notShared = useAppSelector(selectNotSharedSides);
  const cards = useAppSelector(selectAllCards);
  const accounts = useAppSelector(selectAllAccounts);
  const now = useNow(60_000);
  const [openedCard, setOpenedCard] = useState<OpenedCard | null>(null);
  const [openedAccount, setOpenedAccount] = useState<OpenedAccount | null>(
    null,
  );
  const hasOtherLiveLink = useAppSelector((state) =>
    state.runway.links.some(
      (entry) => entry.id !== linkId && isLiveLink(entry),
    ),
  );
  const twin = useAppSelector((state) => {
    const self = state.runway.links.find((entry) => entry.id === linkId);
    return self ? findTwinOf(self, state.runway.links) : null;
  });
  const { reconnect, busyId } = useReconnectLink();
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isBankPending, setIsBankPending] = useState(false);
  if (!link) return null;

  const isUnlinked = isUnlinkedLink(link);
  const isLevelStuck = isUnlinked && level === 'link' && !hasOtherLiveLink;
  const isLastBank = level === 'link' && !hasOtherLiveLink;
  const broughtIn = link.providerAccounts.filter((row) => !row.isSkipped);
  const unplaced = link.providerAccounts.filter(
    (row) => row.accountId === null && row.cardId === null && !row.isSkipped,
  );
  const leftOut = link.providerAccounts.filter((row) => row.isSkipped);

  const isCombinable = twin !== null && canCombine(link, twin);

  const bankName = link.institutionName || LINK_WORDS.yourBank;
  const isStopped = link.status === 'needsAttention';

  const toRow = (row: (typeof broughtIn)[number]) => {
    const card = cards.find((entry) => entry.id === row.cardId);
    const account = accounts.find((entry) => entry.id === row.accountId);
    const name = toRowLabel(row);
    const detail = card
      ? [LINK_WORDS.sheetCard, getCardName(card, cards)].join(' · ')
      : (account?.name ?? null);
    const isOut =
      notShared.has(`card:${row.cardId}`) ||
      notShared.has(`account:${row.accountId}`);
    const open = card
      ? () => setOpenedCard({ cardId: card.id, view: 'menu' })
      : account
        ? () => setOpenedAccount({ accountId: account.id, view: 'menu' })
        : undefined;
    return (
      <ItemRow
        key={row.providerAccountId}
        name={name}
        leading={<BankBadge name={bankName} linkId={link.id} />}
        detail={detail}
        detailNote={isOut ? LINK_WORDS.notSharedShort : null}
        isPrivate={false}
        ariaLabel={open && `${name}. Open`}
        onOpen={open}
      />
    );
  };

  const combine = async () => {
    if (!twin || !isCombinable || isBusy) return;
    const bank = link.institutionName || LINK_WORDS.yourBank;
    const isConfirmed = await confirm({
      title: LINK_WORDS.combineTitle(bank),
      message: LINK_WORDS.combineMessage(bank),
      confirmText: LINK_WORDS.combineConfirm,
    });
    if (!isConfirmed) return;
    setIsBusy(true);
    setError(null);
    try {
      const { keptLinkId, needsSignIn } = await combineLinks(link.id, twin.id);
      onClose();
      if (needsSignIn) {
        addToast({ title: LINK_WORDS.combinedSignInToast(bank), type: 'info' });
        void reconnect(keptLinkId, bank);
      } else {
        addToast({ title: LINK_WORDS.combinedToast(bank), type: 'success' });
      }
    } catch (combineError) {
      setError(toCombineError(combineError, bank));
      setIsBusy(false);
    }
  };

  const unlink = async () => {
    if (!user || isBusy) return;
    const isConfirmed = isLevelStuck
      ? true
      : await confirm({
          title: LINK_WORDS.unlinkTitle(link.institutionName),
          message: (
            <div className='space-y-3 text-left'>
              <p>{LINK_WORDS.unlinkMessage(link.institutionName)}</p>
              {isLastBank && <p>{LINK_WORDS.unlinkLevelMessage}</p>}
            </div>
          ),
          confirmText: LINK_WORDS.unlinkConfirm,
          destructive: true,
        });
    if (!isConfirmed) return;
    setIsBusy(true);
    setError(null);
    try {
      setIsBankPending(!(await unlinkLink(link.id)));
    } catch (unlinkError) {
      setError(getErrorMessage(unlinkError, LINK_WORDS.unlinkFailed));
      setIsBusy(false);
      return;
    }
    try {
      const stillLinked = store
        .getState()
        .runway.links.some(
          (entry) => entry.id !== link.id && isLiveLink(entry),
        );
      const isMovingDown =
        !stillLinked && selectLevel(store.getState()) === 'link';
      if (!isUnlinked || isMovingDown) {
        const encryption = await getRunwayEncryption(user.uid);
        await recordUnlink(
          user.uid,
          encryption,
          link.institutionName,
          isMovingDown,
        );
      }
    } catch {
      setError(
        isLastBank ? LINK_WORDS.unlinkLevelFailed : LINK_WORDS.unlinkLogFailed,
      );
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <>
      <DetailSheet isOpen onClose={onClose} title={link.institutionName}>
        <div className='space-y-4'>
          <SheetHead
            label={LINK_WORDS.sheetBroughtIn}
            figure={LINK_WORDS.sheetCount(broughtIn.length)}
            fact={
              isUnlinked
                ? LINK_WORDS.unlinkedNote
                : link.lastSyncAt === null
                  ? null
                  : LINK_WORDS.sheetUpdated(
                      formatTimeAgo(link.lastSyncAt, now, true),
                    )
            }
            warning={isStopped ? LINK_WORDS.sheetNeedsSignIn(bankName) : null}
          />
          {isStopped && (
            <Button
              type='button'
              className='h-12 w-full rounded-xl'
              loading={busyId === link.id}
              disabled={busyId !== null}
              onClick={() => void reconnect(link.id, bankName)}
            >
              {LINK_WORDS.reconnectTitle(bankName)}
            </Button>
          )}
          <section className='space-y-2'>
            <h3 className='text-muted-foreground px-1 text-xs font-semibold'>
              {LINK_WORDS.sheetAccounts}
            </h3>
            <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
              {broughtIn.map(toRow)}
            </ul>
            {leftOut.length > 0 && (
              <p className='text-muted-foreground px-1 text-sm break-words'>
                {LINK_WORDS.sheetLeftOut}: {leftOut.map(toRowLabel).join(', ')}
              </p>
            )}
          </section>
          {twin && !isCombinable && (
            <p className='text-muted-foreground text-sm'>
              {LINK_WORDS.twinNote(link.institutionName || LINK_WORDS.yourBank)}
            </p>
          )}
          {isCombinable && (
            <ActionRow
              isRoomy
              icon={<Merge />}
              label={LINK_WORDS.combineRow(
                link.institutionName || LINK_WORDS.yourBank,
              )}
              subtitle={LINK_WORDS.combineHelp}
              isDisabled={isBusy}
              onClick={() => void combine()}
            />
          )}
          {link.status === 'active' && (
            <ActionRow
              isRoomy
              hasChevron
              icon={<Landmark />}
              label={LINK_WORDS.addMoreRow(link.institutionName)}
              subtitle={LINK_WORDS.addMoreHelp}
              onClick={() => onAddMore(link)}
            />
          )}
          {!isUnlinked && unplaced.length > 0 && (
            <ActionRow
              isRoomy
              hasChevron
              icon={<Link2 />}
              label={LINK_WORDS.pickNewRow(unplaced.length)}
              onClick={() => onPickNew(link)}
            />
          )}
          {(!isUnlinked || isLevelStuck) && (
            <div className='space-y-2'>
              <ActionRow
                isRoomy
                isDestructive
                icon={<Unlink />}
                label={LINK_WORDS.unlink}
                isDisabled={isBusy}
                onClick={() => void unlink()}
              />
            </div>
          )}
          {isUnlinked && !isLevelStuck && (
            <ActionRow
              isRoomy
              icon={<Landmark />}
              label={LINK_WORDS.relink}
              subtitle={LINK_WORDS.relinkHelp}
              onClick={onLinkAgain}
            />
          )}
          {isBankPending && (
            <p className='text-muted-foreground text-sm'>
              {LINK_WORDS.unlinkBankPending}
            </p>
          )}
          {error && (
            <p className='text-destructive text-sm' role='alert'>
              {error}
            </p>
          )}
        </div>
      </DetailSheet>
      <CardSheets cards={cards} open={openedCard} onChange={setOpenedCard} />
      <AccountSheets
        accounts={accounts}
        open={openedAccount}
        onChange={setOpenedAccount}
      />
    </>
  );
}

function toCombineError(error: unknown, bank: string) {
  const { code, details } = (error ?? {}) as {
    code?: unknown;
    details?: { reason?: unknown };
  };
  if (code === 'functions/unavailable') return LINK_WORDS.combineBankDown(bank);
  if (code === 'functions/aborted') return LINK_WORDS.combineBusy(bank);
  if (details?.reason === 'needsSignIn') {
    return LINK_WORDS.combineNeedsSignIn(bank);
  }
  if (details?.reason === 'notCombinable') return LINK_WORDS.combineNoLonger;
  return LINK_WORDS.combineFailed;
}

export default BankSheet;
