import { useEffect, useRef, useState } from 'react';
import { CreditCard, Landmark } from 'lucide-react';

import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import CantFindItButton from '@/components/CantFindItButton';
import ChoiceTilesSheet from '@/components/ChoiceTilesSheet';
import { store } from '@/store';
import { waitUntil } from '@/utils/waitUntil';
import { ADD_HERE_WORDS } from '@apps/runway/constants';
import AddMethodSheet from '@apps/runway/components/AddMethodSheet';
import AccountForm from '@apps/runway/forms/AccountForm';
import CardForm from '@apps/runway/forms/CardForm';
import { useCanLinkBank } from '@apps/runway/hooks/useCanLinkBank';
import LinkBankScreen from '@apps/runway/screens/link/LinkBankScreen';

export type AddedKind = 'account' | 'card';

export interface AddedRecord {
  kind: AddedKind;
  id: string;
}

interface AddHereDoorProps {
  /** What the pick above holds, so the door adds only what it could choose. */
  kinds: readonly AddedKind[];
  /** The new account or card, to be chosen in the pick that opened the door. */
  onAdded: (added: AddedRecord) => void;
  /** Whether a new one counts for the pick (a pull account, a live card). */
  fits?: (added: AddedRecord) => boolean;
  /** Off where the door already sits inside a bank link, so a link never opens inside itself. */
  canLink?: boolean;
}

type Step = 'method' | 'kind' | 'link' | AddedKind | null;

const SHOWN_WAIT_MS = 8000;

const isInStore = ({ kind, id }: AddedRecord) => {
  const { accounts, cards } = store.getState().runway;
  return (kind === 'card' ? cards : accounts).some((entry) => entry.id === id);
};

const readIds = () => {
  const { accounts, cards } = store.getState().runway;
  return new Set([
    ...accounts.map(({ id }) => `account:${id}`),
    ...cards.map(({ id }) => `card:${id}`),
  ]);
};

const readNewSince = (before: ReadonlySet<string>) => {
  const { accounts, cards } = store.getState().runway;
  return [
    ...accounts
      .filter(
        ({ id, archivedAt }) =>
          archivedAt === null && !before.has(`account:${id}`),
      )
      .map(({ id }): AddedRecord => ({ kind: 'account', id })),
    ...cards
      .filter(
        ({ id, archivedAt }) =>
          archivedAt === null && !before.has(`card:${id}`),
      )
      .map(({ id }): AddedRecord => ({ kind: 'card', id })),
  ];
};

/** Under a pick of the person's own accounts or cards: adds one the way Accounts and Cards do (from the bank or by hand) and hands it back to the pick. */
function AddHereDoor({
  kinds,
  onAdded,
  fits = () => true,
  canLink: isLinkOffered = true,
}: AddHereDoorProps) {
  const canLinkBank = useCanLinkBank();
  const canLink = isLinkOffered && canLinkBank;
  const { addToast } = useToast();
  const [step, setStep] = useState<Step>(null);
  const beforeLink = useRef<ReadonlySet<string>>(new Set());
  const isMounted = useRef(true);

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  const takeAdded = async (added: AddedRecord) => {
    const isShown = await waitUntil(() => isInStore(added), {
      timeoutMs: SHOWN_WAIT_MS,
    });
    if (!isMounted.current) return;
    if (!isShown) {
      addToast({ title: ADD_HERE_WORDS.notShown, type: 'info' });
      return;
    }
    if (!fits(added)) {
      addToast({ title: ADD_HERE_WORDS.notFit, type: 'info' });
      return;
    }
    onAdded(added);
  };

  const toHand = () => setStep(kinds.length > 1 ? 'kind' : kinds[0]);

  const open = () => (canLink ? setStep('method') : toHand());

  const endLink = async () => {
    setStep(null);
    const before = beforeLink.current;
    await waitUntil(() => readNewSince(before).length > 0, {
      timeoutMs: SHOWN_WAIT_MS,
    });
    if (!isMounted.current) return;
    const linked = readNewSince(before);
    const added = linked.filter(
      (record) => kinds.includes(record.kind) && fits(record),
    );
    if (added.length === 1) {
      onAdded(added[0]);
      return;
    }
    if (linked.length === 0) return;
    addToast({
      title:
        added.length === 0
          ? ADD_HERE_WORDS.linkedNone
          : ADD_HERE_WORDS.linkedMany,
      type: 'info',
    });
  };

  const getSheet = () => {
    if (step === 'method') {
      return (
        <AddMethodSheet
          kind={kinds.length === 1 ? kinds[0] : null}
          onClose={() => setStep(null)}
          onLink={() => {
            beforeLink.current = readIds();
            setStep('link');
          }}
          onManual={toHand}
        />
      );
    }
    if (step === 'kind') {
      return (
        <ChoiceTilesSheet
          title={ADD_HERE_WORDS.kindTitle}
          onClose={() => setStep(null)}
          choices={[
            {
              key: 'account',
              icon: <Landmark />,
              label: ADD_HERE_WORDS.kindAccount,
              subtitle: ADD_HERE_WORDS.kindAccountHelp,
              onPick: () => setStep('account'),
            },
            {
              key: 'card',
              icon: <CreditCard />,
              label: ADD_HERE_WORDS.kindCard,
              subtitle: ADD_HERE_WORDS.kindCardHelp,
              onPick: () => setStep('card'),
            },
          ]}
        />
      );
    }
    if (step === 'link')
      return <LinkBankScreen onClose={() => void endLink()} />;
    if (step === 'account') {
      return (
        <AccountForm
          isOpen
          onClose={() => setStep(null)}
          onAdded={(id) => void takeAdded({ kind: 'account', id })}
        />
      );
    }
    if (step === 'card') {
      return (
        <CardForm
          isOpen
          onClose={() => setStep(null)}
          onAdded={(id) => void takeAdded({ kind: 'card', id })}
        />
      );
    }
    return null;
  };

  return (
    <>
      <div className='pt-1'>
        <CantFindItButton onClick={open} isCompact>
          {ADD_HERE_WORDS.door(kinds)}
        </CantFindItButton>
      </div>
      {getSheet()}
    </>
  );
}

export default AddHereDoor;
