import { useRef, useState } from 'react';

import {
  Button,
  Input,
  Label,
  Textarea,
} from '@moondreamsdev/dreamer-ui/components';
import { BellRing, CalendarX2 } from 'lucide-react';

import AppToggle from '@/components/AppToggle';
import DateInput from '@/components/DateInput';
import FormSheet from '@/components/FormSheet';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import ModalFooterActions from '@/components/ModalFooterActions';
import { PillGroup } from '@/components/PillGroup';
import AddFieldChips, {
  RemovableField,
} from '@/components/forms/AddFieldChips';
import { useGrowingTextarea } from '@/hooks/useGrowingTextarea';
import {
  fromLocalDateAndTimeInputValues,
  toLocalDateInputValue,
  toLocalTimeInputValue,
} from '@/utils/dateInputUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import { ANNOUNCEMENT_SEVERITY_LABELS } from '@apps/waypoint/constants';
import { useWaypointOwnEmoji } from '@apps/waypoint/hooks/useWaypointOwnEmoji';
import { getPillMark, toMark } from '@apps/waypoint/marks';
import type { AnnouncementSeverity } from '@apps/waypoint/types';

interface AnnouncementExpiry {
  date: string;
  time: string;
}

interface AnnouncementFormModalProps {
  isOpen: boolean;
  isSubmitting?: boolean;
  onSubmit: (fields: {
    severity: AnnouncementSeverity;
    title: string;
    body: string;
    expiresAt: number | null;
    sendPush: boolean;
  }) => Promise<void> | void;
  onClose: () => void;
}

const BODY_MAX_LINES = 6;
const DAY_MS = 24 * 60 * 60 * 1000;

const getSeverityOptions = (hasEmoji: boolean) =>
  (Object.keys(ANNOUNCEMENT_SEVERITY_LABELS) as AnnouncementSeverity[]).map(
    (value) => ({
      value,
      label: ANNOUNCEMENT_SEVERITY_LABELS[value],
      ...getPillMark(toMark('severity', value), hasEmoji),
    }),
  );

function getDefaultEnd(now: number) {
  const end = new Date(now + DAY_MS);
  end.setMinutes(60, 0, 0);
  return end.getTime();
}

function getExpiresAt(expiry: AnnouncementExpiry | null) {
  return expiry
    ? fromLocalDateAndTimeInputValues(expiry.date, expiry.time)
    : null;
}

function AnnouncementFormModal({
  isOpen,
  isSubmitting = false,
  onSubmit,
  onClose,
}: AnnouncementFormModalProps) {
  const hasEmoji = useWaypointOwnEmoji();
  const [severity, setSeverity] = useState<AnnouncementSeverity>('INFO');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [expiry, setExpiry] = useState<AnnouncementExpiry | null>(null);
  const [sendPush, setSendPush] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestClose = useDiscardGuard({
    isDirty:
      severity !== 'INFO' ||
      title.trim() !== '' ||
      body.trim() !== '' ||
      expiry !== null ||
      !sendPush,
    onClose,
    isBusy: isSubmitting,
  });
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  useGrowingTextarea(bodyRef, body, BODY_MAX_LINES);

  const expiresAt = getExpiresAt(expiry);
  const isFormComplete = title.trim() !== '' && expiresAt !== undefined;

  const handleSubmit = async () => {
    if (expiresAt === undefined) {
      setError('Choose a valid end date, or remove it.');
      return;
    }

    setError(null);
    try {
      await onSubmit({ severity, title, body, expiresAt, sendPush });
    } catch (submitError) {
      setError(
        getErrorMessage(submitError, 'Unable to post this announcement.'),
      );
    }
  };

  return (
    <FormSheet isOpen={isOpen} onClose={requestClose} title='Tell everyone'>
      <div className='space-y-5'>
        <div className='space-y-2'>
          <Label>How loud?</Label>
          <PillGroup
            label='Announcement type'
            options={getSeverityOptions(hasEmoji)}
            value={severity}
            onChange={setSeverity}
          />
        </div>
        <div className='space-y-2'>
          <Label htmlFor='waypoint-announcement-title'>
            What&apos;s it about?
          </Label>
          <Input
            id='waypoint-announcement-title'
            variant='outline'
            placeholder='Dinner moved to 8'
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </div>
        <div className='space-y-2'>
          <Label htmlFor='waypoint-announcement-body'>Anything else?</Label>
          <Textarea
            id='waypoint-announcement-body'
            ref={bodyRef}
            rows={2}
            variant='outline'
            placeholder='Details, a link, where to meet'
            value={body}
            onChange={(event) => setBody(event.target.value)}
          />
        </div>
        {expiry ? (
          <RemovableField
            label='Take it down on'
            removeLabel='Remove the end date'
            onRemove={() => setExpiry(null)}
          >
            <div className='flex flex-wrap gap-2'>
              <div className='min-w-40 flex-[3]'>
                <DateInput
                  variant='outline'
                  value={expiry.date}
                  onChange={(event) =>
                    setExpiry({ ...expiry, date: event.target.value })
                  }
                />
              </div>
              <div className='min-w-36 flex-[2]'>
                <Input
                  type='time'
                  variant='outline'
                  aria-label='Time'
                  value={expiry.time}
                  onChange={(event) =>
                    setExpiry({ ...expiry, time: event.target.value })
                  }
                />
              </div>
            </div>
          </RemovableField>
        ) : (
          <AddFieldChips
            chips={[
              {
                key: 'expiry',
                label: 'An end date',
                icon: <CalendarX2 className='size-4' aria-hidden='true' />,
              },
            ]}
            onAdd={() => {
              const end = getDefaultEnd(Date.now());
              setExpiry({
                date: toLocalDateInputValue(end),
                time: toLocalTimeInputValue(end),
              });
            }}
          />
        )}
        <p className='text-muted-foreground text-sm'>
          It stays at the top of everyone&apos;s Overview until they dismiss it
          {expiry ? ' or it comes down' : ''}.
        </p>
        <label className='border-border flex min-h-16 cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3'>
          <BellRing
            className='text-muted-foreground size-5 shrink-0'
            aria-hidden='true'
          />
          <span className='min-w-0 flex-1'>
            <span className='block font-medium'>Send a push too</span>
            <span className='text-muted-foreground block text-sm'>
              Everyone else on the trip gets a notification
            </span>
          </span>
          <AppToggle checked={sendPush} onCheckedChange={setSendPush} />
        </label>
        {error && <p className='text-destructive text-sm'>{error}</p>}
        <ModalFooterActions
          cancelAction={
            <Button
              type='button'
              variant='secondary'
              onClick={requestClose}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
          }
          rightActions={
            <Button
              type='button'
              loading={isSubmitting}
              disabled={isSubmitting || !isFormComplete}
              onClick={() => void handleSubmit()}
            >
              Post
            </Button>
          }
        />
      </div>
    </FormSheet>
  );
}

export default AnnouncementFormModal;
