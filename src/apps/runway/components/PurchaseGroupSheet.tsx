import { useState, type KeyboardEvent } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import PickOrCreate from '@/components/forms/PickOrCreate';
import { MAX_NAME_LENGTH, SPEND_WORDS } from '@apps/runway/constants';
import type { OpenExpense } from '@apps/runway/types';

interface PurchaseGroupSheetProps {
  expenses: readonly OpenExpense[];
  choice: string;
  newText: string;
  onDone: (choice: string, newText: string) => void;
  /** Given only when the purchase has a group to take off. */
  onRemove?: () => void;
  /** A close other than Done; left out, it counts as Done. */
  onClose?: () => void;
}

function PurchaseGroupSheet({
  expenses,
  choice,
  newText,
  onDone,
  onRemove,
  onClose,
}: PurchaseGroupSheetProps) {
  const [picked, setPicked] = useState({ choice, newText });
  const done = () => onDone(picked.choice, picked.newText);
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Enter' || !(event.target instanceof HTMLInputElement))
      return;
    event.preventDefault();
    done();
  };

  return (
    <FormSheet isOpen onClose={onClose ?? done} title={SPEND_WORDS.group}>
      <div className='space-y-4 pb-4' onKeyDown={handleKeyDown}>
        <p className='text-muted-foreground text-sm'>{SPEND_WORDS.groupHint}</p>
        <PickOrCreate
          label={SPEND_WORDS.groupLabel}
          options={expenses.map((expense) => ({
            value: expense.id,
            label: expense.name,
          }))}
          choice={picked.choice}
          newText={picked.newText}
          onChange={(nextChoice, nextText) =>
            setPicked({ choice: nextChoice, newText: nextText })
          }
          newPillLabel={SPEND_WORDS.newGroup}
          newPlaceholder={SPEND_WORDS.groupPlaceholder}
          maxLength={MAX_NAME_LENGTH}
          hasPlus={false}
        />
      </div>
      <ModalFooterActions
        cancelAction={
          onRemove && (
            <Button
              type='button'
              variant='secondary'
              size='sm'
              className="relative before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-['']"
              onClick={onRemove}
            >
              {SPEND_WORDS.removeDetail}
            </Button>
          )
        }
        rightActions={
          <Button type='button' onClick={done}>
            Done
          </Button>
        }
      />
    </FormSheet>
  );
}

export default PurchaseGroupSheet;
