import { useAppSelector } from '@/store';
import { PAIR_WORDS } from '@apps/runway/constants';
import { getCardNamer, getPairSideName } from '@apps/runway/engine/pairing';
import {
  selectAllCards,
  type AccountPairEntry,
} from '@apps/runway/store/selectors/runwaySelectors';

/** The two sides of a matched move between accounts and its row title. */
export const usePairNames = () => {
  const accounts = useAppSelector((state) => state.runway.accounts);
  const cardNameOf = getCardNamer(useAppSelector(selectAllCards));
  return ({ out, into, kind }: AccountPairEntry) => {
    const from = getPairSideName(out, accounts, cardNameOf);
    const to = getPairSideName(into, accounts, cardNameOf);
    return {
      from,
      to,
      title:
        kind === 'cardPayment'
          ? PAIR_WORDS.cardPaymentRow(to)
          : PAIR_WORDS.rowName(from, to),
    };
  };
};
