import { useState } from 'react';
import { Plus } from 'lucide-react';

import FormSheet from '@/components/FormSheet';
import SummaryRow from '@/components/SummaryRow';
import { useAppSelector } from '@/store';
import { formatCents } from '@/utils/moneyUtils';
import { LINK_WORDS } from '@apps/runway/constants';
import {
  getTargetKind,
  isLinkable,
  type LinkChoice,
  type MatchTargetKind,
} from '@apps/runway/engine/linkMatch';
import {
  selectAllAccounts,
  selectAllCards,
} from '@apps/runway/store/selectors/runwaySelectors';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import type { NormalizedAccount } from '@apps/runway/types';
import { getCardName } from '@apps/runway/utils/cardText';
import { BankChoiceList } from '@apps/runway/components/AccountPicker';
import {
  cleanBankName,
  toAccountChoice,
  toCardChoice,
  type BankChoice,
} from '@apps/runway/utils/accountText';

const NEW_VALUE = 'new';
const SKIP_VALUE = 'skip';

const toChoiceValue = (choice: LinkChoice) =>
  choice.kind === 'existing' ? `${choice.target}:${choice.id}` : choice.kind;

const fromChoiceValue = (value: string): LinkChoice => {
  if (value === NEW_VALUE) return { kind: 'new' };
  if (value === SKIP_VALUE) return { kind: 'skip' };
  const [target, id] = value.split(':');
  return {
    kind: 'existing',
    target: target === 'card' ? 'card' : 'account',
    id,
  };
};

const toBankAndDigits = (
  label: string,
  bank: string,
  lastFour: string | null | undefined,
) =>
  [
    label.toLowerCase().startsWith(bank.toLowerCase()) ? null : bank,
    lastFour ? `••${lastFour}` : null,
  ]
    .filter(Boolean)
    .join(' ') || null;

interface LinkMatchViewProps {
  rows: readonly NormalizedAccount[];
  choices: readonly LinkChoice[];
  /** The card or account the person started from; offered first. */
  startedFrom: { target: MatchTargetKind; id: string } | null;
  onChange: (index: number, choice: LinkChoice) => void;
}

/** One summary row per account the bank sent, with the one of the person's it is as its line; a row opens a small sheet to change it. */
function LinkMatchView({
  rows,
  choices,
  startedFrom,
  onChange,
}: LinkMatchViewProps) {
  const cards = useAppSelector(selectAllCards);
  const accounts = useAppSelector(selectAllAccounts);
  const mask = useMaskedText();
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  const getPickWords = (choice: LinkChoice) => {
    if (choice.kind === 'new') return LINK_WORDS.pickedNew;
    if (choice.kind === 'skip') return LINK_WORDS.pickedSkip;
    const name =
      choice.target === 'card'
        ? cards.find((card) => card.id === choice.id)
        : accounts.find((account) => account.id === choice.id);
    if (!name) return LINK_WORDS.pickedSkip;
    return LINK_WORDS.pickedExisting(
      'issuer' in name ? getCardName(name, cards) : name.name,
    );
  };

  const getOptions = (row: NormalizedAccount, index: number) => {
    const takenElsewhere = new Set(
      choices.flatMap((other, otherIndex) =>
        other.kind === 'existing' && otherIndex !== index
          ? [`${other.target}:${other.id}`]
          : [],
      ),
    );
    const kind = getTargetKind(row.kind);
    const existing = [
      ...(kind === 'card' ? [] : accounts)
        .filter(
          (account) =>
            isLinkable({ ...account, bank: account.institution }) &&
            !takenElsewhere.has(`account:${account.id}`),
        )
        .map((account): BankChoice => ({
          ...toAccountChoice(account),
          id: `account:${account.id}`,
          line: toBankAndDigits(
            account.name,
            account.institution,
            account.lastFour,
          ),
        })),
      ...(kind === 'account' || kind === null ? [] : cards)
        .filter(
          (card) =>
            isLinkable({ ...card, bank: card.issuer }) &&
            !takenElsewhere.has(`card:${card.id}`),
        )
        .map((card): BankChoice => ({
          ...toCardChoice(
            card,
            getCardName(card, cards),
            toBankAndDigits(
              getCardName(card, cards),
              card.issuer,
              card.lastFour,
            ),
          ),
          id: `card:${card.id}`,
        })),
    ];
    const first = startedFrom
      ? existing.filter(
          (option) => option.id === `${startedFrom.target}:${startedFrom.id}`,
        )
      : [];
    return [
      ...first,
      ...existing.filter((option) => !first.includes(option)),
      {
        id: NEW_VALUE,
        name: LINK_WORDS.addAsNew,
        line: null,
        bank: null,
        icon: <Plus />,
      },
      { id: SKIP_VALUE, name: LINK_WORDS.skip, line: null, bank: null },
    ];
  };

  const openRow = openIndex === null ? null : (rows[openIndex] ?? null);

  return (
    <>
      <ul className='space-y-2'>
        {rows.map((row, index) => {
          const owed = row.kind === 'credit' ? (row.balanceCents ?? 0) : 0;
          return (
            <li key={row.providerAccountId}>
              <SummaryRow
                label={`${cleanBankName(row.name)}${row.mask ? ` ••${row.mask}` : ''}`}
                ariaLabel={`${cleanBankName(row.name)}: ${LINK_WORDS.matchTitle}`}
                onClick={() => setOpenIndex(index)}
              >
                {getPickWords(choices[index] ?? { kind: 'skip' })}
              </SummaryRow>
              {choices[index]?.kind === 'new' && owed > 0 && (
                <p className='text-muted-foreground px-1 pt-1 text-[13px]'>
                  {mask(LINK_WORDS.cardStartsOwing(formatCents(owed)))}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      {openRow !== null && openIndex !== null && (
        <FormSheet
          isOpen
          onClose={() => setOpenIndex(null)}
          title={LINK_WORDS.pickTitle(openRow.name)}
          actions={<></>}
        >
          <BankChoiceList
            label={LINK_WORDS.pickTitle(openRow.name)}
            choices={getOptions(openRow, openIndex)}
            value={toChoiceValue(choices[openIndex] ?? { kind: 'skip' })}
            onChange={(value) => {
              onChange(openIndex, fromChoiceValue(value));
              setOpenIndex(null);
            }}
          />
        </FormSheet>
      )}
    </>
  );
}

export default LinkMatchView;
