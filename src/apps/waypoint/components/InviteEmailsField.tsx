import { Button, Input } from '@moondreamsdev/dreamer-ui/components';
import { X } from 'lucide-react';

import type { InviteEmails } from '@apps/waypoint/hooks/useInviteEmails';

const toBreakable = (address: string) =>
  address
    .split(/(?<=[@.])/)
    .flatMap((piece, index) => [index > 0 && <wbr key={index} />, piece]);

interface InviteEmailsFieldProps {
  invites: InviteEmails;
}

function InviteEmailsField({ invites }: InviteEmailsFieldProps) {
  const { emails, text, error, setText, add, setEmails } = invites;

  return (
    <div className='space-y-4'>
      <div className='space-y-2'>
        <div className='flex items-start gap-2'>
          <div className='min-w-0 flex-1'>
            <Input
              type='email'
              variant='outline'
              aria-label='Add by email'
              placeholder='name@example.com'
              value={text}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return;
                event.preventDefault();
                event.stopPropagation();
                if (text.trim() !== '') add();
              }}
            />
          </div>
          <Button
            type='button'
            variant='secondary'
            disabled={text.trim() === ''}
            onClick={add}
          >
            Add
          </Button>
        </div>
        {error && (
          <p className='text-destructive text-sm' role='alert'>
            {error}
          </p>
        )}
      </div>
      {emails.length > 0 && (
        <ul className='space-y-2'>
          {emails.map((address) => (
            <li
              key={address}
              className='border-border flex min-h-12 items-center gap-2 rounded-2xl border py-1 pr-1 pl-3'
            >
              <span className='min-w-0 flex-1 [overflow-wrap:anywhere]'>
                {toBreakable(address)}
              </span>
              <Button
                type='button'
                variant='tertiary'
                size='icon'
                className='size-10 shrink-0'
                aria-label={`Remove ${address}`}
                onClick={() =>
                  setEmails((current) =>
                    current.filter((entry) => entry !== address),
                  )
                }
              >
                <X className='size-4' aria-hidden='true' />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <p className='text-muted-foreground text-xs'>
        They&apos;ll see an invitation next time they open Waypoint, and join as
        Editors. Nothing is emailed.
      </p>
    </div>
  );
}

export default InviteEmailsField;
