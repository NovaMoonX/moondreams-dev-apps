import { useState } from 'react';

import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import { Check, Flag } from 'lucide-react';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import FormSheet from '@/components/FormSheet';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { afterBackLayersClose } from '@/hooks/useBackHistory';
import { NOTICE_WORDS } from '@apps/runway/components/emailWords';
import ItemRow from '@apps/runway/components/ItemRow';
import type { SubscriptionTask } from '@apps/runway/engine/bankNotices';
import { useEmailActions } from '@apps/runway/hooks/useEmailPurchases';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';

interface SubscriptionTaskRowProps {
  task: SubscriptionTask;
  emoji: string | null;
}

/** A subscription the bank's email says is cancelled while its bill is still running: the row asks whether to end the bill or keep it. */
function SubscriptionTaskRow({ task, emoji }: SubscriptionTaskRowProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isAnswering, setIsAnswering] = useState(false);
  const actions = useEmailActions();
  const { showOnPlan } = useRunwayUrlState();
  const { addToast } = useToast();
  const title = NOTICE_WORDS.subscriptionTitle(task.payee);

  const keep = () => {
    if (isAnswering) return;
    setIsAnswering(true);
    actions
      .answerNotice(task.eventId)
      .then(() => setIsOpen(false))
      .catch((error: unknown) => {
        console.error('A bank notice was not answered', error);
        addToast({ title: NOTICE_WORDS.gotItFailed, type: 'error' });
      })
      .finally(() => setIsAnswering(false));
  };

  return (
    <>
      <ItemRow
        logoItemId={task.billId}
        name={title}
        emoji={emoji}
        detail={NOTICE_WORDS.subscriptionSub}
        ariaLabel={`${title}. ${NOTICE_WORDS.subscriptionSub}`}
        onOpen={() => setIsOpen(true)}
      />
      {isOpen && (
        <FormSheet
          isOpen
          isDrawerWhenShort
          onClose={() => setIsOpen(false)}
          title={title}
          actions={<ValuesEyeButton />}
        >
          <div className='pb-4'>
            <ActionGroup isRoomy>
              <ActionRow
                isGrouped
                isRoomy
                hasChevron
                icon={<Flag />}
                label={NOTICE_WORDS.subscriptionEnd}
                subtitle={NOTICE_WORDS.subscriptionEndSub}
                onClick={() => {
                  setIsOpen(false);
                  afterBackLayersClose(
                    () =>
                      void showOnPlan('bills', {
                        itemId: task.billId,
                        step: 'end',
                      }),
                  );
                }}
              />
              <ActionRow
                isGrouped
                isRoomy
                icon={<Check />}
                label={NOTICE_WORDS.subscriptionKeep}
                subtitle={NOTICE_WORDS.subscriptionKeepSub}
                isDisabled={isAnswering}
                onClick={keep}
              />
            </ActionGroup>
          </div>
        </FormSheet>
      )}
    </>
  );
}

export default SubscriptionTaskRow;
