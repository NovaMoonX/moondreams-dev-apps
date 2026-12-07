import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { ChevronDown, Users } from 'lucide-react';

import Drawer from '@/components/Drawer';
import { PillGroup, type PillOption } from '@/components/PillGroup';
import { useSheetHistory } from '@/hooks/useBackHistory';
import UserAvatar, { type UserAvatarData } from '@/ui/UserAvatar';
import {
  EACH_OWN,
  type PayerChoice,
} from '@apps/waypoint/utils/closeOutBatches';

export interface PayerMember {
  uid: string;
  name: string;
  user: UserAvatarData;
  isYou: boolean;
}

const getFirstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/** Each member with their avatar, then "Each paid their own"; nothing is chosen until `value` is set. */
export function PayerPills({
  label,
  members,
  value,
  onPick,
}: {
  label: string;
  members: PayerMember[];
  value: PayerChoice | null;
  onPick: (choice: PayerChoice) => void;
}) {
  const options: PillOption<string>[] = [
    ...members.map((member) => ({
      value: member.uid,
      label: member.isYou ? `${member.name} (you)` : member.name,
      icon: (
        <UserAvatar
          user={member.user}
          size='xs'
          className='h-5! w-5! border-0! [&>span]:text-[9px]!'
        />
      ),
    })),
    {
      value: EACH_OWN,
      label: 'Each paid their own',
      icon: <Users className='h-4 w-4' aria-hidden='true' />,
    },
  ];
  return (
    <PillGroup
      label={label}
      options={options}
      value={value}
      onChange={onPick}
    />
  );
}

/** A row's payer at its end; a tap opens the pills for that row only. */
function PayerChip({
  payer,
  isOwnPick,
  title,
  members,
  onPick,
}: {
  payer: PayerChoice | null;
  /** Chosen by hand on this row, so it keeps its pick when the batch's changes. */
  isOwnPick: boolean;
  title: string;
  members: PayerMember[];
  onPick: (choice: PayerChoice) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const { dialogId, onDialogClose } = useSheetHistory(isOpen, () =>
    setIsOpen(false),
  );
  const member =
    payer === null || payer === EACH_OWN
      ? null
      : (members.find((item) => item.uid === payer) ?? null);

  return (
    <>
      <Button
        type='button'
        variant={isOwnPick ? 'secondary' : 'tertiary'}
        size='sm'
        className="relative h-8 shrink-0 gap-1.5 px-2.5 after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']"
        aria-label={`Who paid ${title}: ${payer === null ? 'not picked yet' : payer === EACH_OWN ? 'each paid their own' : (member?.name ?? 'Trip member')}`}
        onClick={() => setIsOpen(true)}
      >
        {payer === null && <span>Pick</span>}
        {payer === null && (
          <ChevronDown className='h-3.5 w-3.5' aria-hidden='true' />
        )}
        {payer === EACH_OWN && <Users className='h-4 w-4' aria-hidden='true' />}
        {payer === EACH_OWN && <span>Each</span>}
        {member && (
          <UserAvatar
            user={member.user}
            size='xs'
            className='h-4! w-4! border-0! [&>span]:text-[7px]!'
          />
        )}
        {member && (
          <span className='max-w-20 truncate'>{getFirstName(member.name)}</span>
        )}
      </Button>
      <Drawer
        id={dialogId}
        isOpen={isOpen}
        onClose={onDialogClose}
        title={`Who paid ${title}?`}
      >
        <div className='pb-4'>
          <PayerPills
            label='Who paid'
            members={members}
            value={payer}
            onPick={(choice) => {
              onPick(choice);
              onDialogClose();
            }}
          />
        </div>
      </Drawer>
    </>
  );
}

export default PayerChip;
