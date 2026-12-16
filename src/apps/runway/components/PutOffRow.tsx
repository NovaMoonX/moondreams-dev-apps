import { useState } from 'react';

import { AlarmClock, BellRing, CalendarCheck, Check } from 'lucide-react';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import ActionRow from '@/components/ActionRow';
import FormSheet from '@/components/FormSheet';
import { useAuth } from '@/hooks/useAuth';
import { store, useAppSelector } from '@/store';
import {
  formatDateOrdinalUTC,
  formatNearDayUTC,
  formatRelativeDayUTC,
} from '@/utils/formatUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import ItemRow from '@apps/runway/components/ItemRow';
import { PUT_OFF_WORDS } from '@apps/runway/constants';
import {
  putOffBillPayment,
  restoreBillReminder,
  toBillReminderId,
} from '@apps/runway/store/actions/billReminderActions';
import { getPutOffDays, getPutOffUntil } from '@apps/runway/utils/putOff';
import type { DateOnly } from '@apps/runway/types';

interface PutOffRowProps {
  billId: string;
  name: string;
  dueOn: DateOnly;
  today: DateOnly;
}

const tile = (icon: React.ReactNode) => (
  <span
    className='border-border bg-accent text-muted-foreground grid size-10 shrink-0 place-items-center rounded-xl border'
    aria-hidden='true'
  >
    {icon}
  </span>
);

/** A bill's payment past its Pay on day: "Remind me later" takes it off the to-pay list for a few days or until it is due, with an Undo. */
function PutOffRow({ billId, name, dueOn, today }: PutOffRowProps) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const [isOpen, setIsOpen] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const putOffUntil = useAppSelector((state) =>
    getPutOffUntil(state.runway.billReminders, billId, dueOn, today),
  );
  const describe = (on: DateOnly) =>
    formatRelativeDayUTC(on, today, formatDateOrdinalUTC);
  const describeNear = (on: DateOnly) =>
    formatNearDayUTC(on, today, formatDateOrdinalUTC);
  const dueText = describeNear(dueOn);
  const id = toBillReminderId(billId, dueOn);

  const write = async (remindOn: DateOnly | null) => {
    if (!user || isBusy) return;
    const reminders = store.getState().runway.billReminders;
    const previous = reminders.find((entry) => entry.id === id) ?? null;
    setIsBusy(true);
    try {
      if (remindOn === null) await restoreBillReminder(user.uid, id, null);
      else
        await putOffBillPayment(
          user.uid,
          { billId, dueOn, remindOn },
          reminders,
          today,
        );
      setIsOpen(false);
      addToast({
        title:
          remindOn === null
            ? PUT_OFF_WORDS.back(name)
            : PUT_OFF_WORDS.putOff(name, describe(remindOn)),
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: PUT_OFF_WORDS.undo,
          onClick: () =>
            void restoreBillReminder(user.uid, id, previous).catch((error) =>
              addToast({
                title: PUT_OFF_WORDS.failed(name),
                description: getErrorMessage(error, ''),
                type: 'error',
              }),
            ),
        },
      });
    } catch (error) {
      addToast({
        title: PUT_OFF_WORDS.failed(name),
        description: getErrorMessage(error, ''),
        type: 'error',
      });
    } finally {
      setIsBusy(false);
    }
  };

  const choices = getPutOffDays(today, dueOn).map(({ days, on }) => ({
    on,
    label:
      days === null
        ? PUT_OFF_WORDS.untilDue
        : days === 1
          ? PUT_OFF_WORDS.tomorrow
          : PUT_OFF_WORDS.inDays(days),
    detail:
      days === null
        ? PUT_OFF_WORDS.untilDueSub(formatDateOrdinalUTC(dueOn))
        : formatDateOrdinalUTC(on),
  }));
  const getRowLabel = () => {
    if (putOffUntil === null) return PUT_OFF_WORDS.row;
    return putOffUntil >= dueOn
      ? PUT_OFF_WORDS.rowWaiting
      : PUT_OFF_WORDS.rowPutOff(describeNear(putOffUntil));
  };

  return (
    <>
      <ActionRow
        isGrouped
        hasChevron
        icon={<AlarmClock />}
        label={getRowLabel()}
        subtitle={
          putOffUntil === null
            ? PUT_OFF_WORDS.rowSub
            : PUT_OFF_WORDS.rowPutOffSub
        }
        onClick={() => setIsOpen(true)}
      />
      {isOpen && (
        <FormSheet
          isOpen
          isDrawerWhenShort
          onClose={() => setIsOpen(false)}
          title={PUT_OFF_WORDS.title}
        >
          <div className='space-y-3 pb-4'>
            <p className='text-muted-foreground text-sm'>
              {PUT_OFF_WORDS.intro(name, dueText)}
            </p>
            <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
              {putOffUntil !== null && (
                <ItemRow
                  leading={tile(<BellRing className='h-5 w-5' />)}
                  name={PUT_OFF_WORDS.now}
                  detail={PUT_OFF_WORDS.nowSub}
                  isPrivate={false}
                  isAction
                  onOpen={() => void write(null)}
                  ariaLabel={`${PUT_OFF_WORDS.now}, ${PUT_OFF_WORDS.nowSub}`}
                />
              )}
              {choices.map((choice) => {
                const isChosen = choice.on === putOffUntil;
                const icon =
                  choice.on === dueOn ? (
                    <CalendarCheck className='h-5 w-5' />
                  ) : (
                    <AlarmClock className='h-5 w-5' />
                  );
                return (
                  <ItemRow
                    key={choice.on}
                    leading={tile(
                      isChosen ? <Check className='h-5 w-5' /> : icon,
                    )}
                    name={choice.label}
                    detail={
                      isChosen
                        ? `${PUT_OFF_WORDS.chosen} · ${choice.detail}`
                        : choice.detail
                    }
                    isPrivate={false}
                    isAction
                    onOpen={
                      isChosen
                        ? () => setIsOpen(false)
                        : () => void write(choice.on)
                    }
                    ariaLabel={`${choice.label}, ${choice.detail}`}
                  />
                );
              })}
            </ul>
          </div>
        </FormSheet>
      )}
    </>
  );
}

export default PutOffRow;
