import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { Check, ChevronDown, Search, Users } from 'lucide-react';

import BackLink from '@/components/BackLink';
import Drawer from '@/components/Drawer';
import { PillGroup, type PillOption } from '@/components/PillGroup';
import SearchInput from '@/components/SearchInput';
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

const SHORT_LIST_MEMBERS = 6;
const OTHERS_SHOWN = 3;
const SOMEONE_ELSE = 'someone-else';

const memberLabel = (member: PayerMember) =>
  member.isYou ? `${member.name} (you)` : member.name;

const renderAvatar = (member: PayerMember, className: string) => (
  <UserAvatar user={member.user} size='xs' className={className} />
);

function MemberPicker({
  members,
  value,
  onPick,
  onBack,
}: {
  members: PayerMember[];
  value: PayerChoice | null;
  onPick: (uid: string) => void;
  onBack: () => void;
}) {
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const shown =
    needle === ''
      ? members
      : members.filter((member) => member.name.toLowerCase().includes(needle));
  return (
    <div className='flex h-[calc(80dvh-5rem)] flex-col gap-3 pb-4'>
      <div>
        <BackLink onBack={onBack} />
      </div>
      <SearchInput
        value={query}
        onChange={setQuery}
        placeholder='Search people'
      />
      {shown.length === 0 && (
        <p className='text-muted-foreground text-sm'>Nobody matches that.</p>
      )}
      <ul className='divide-border min-h-0 flex-1 divide-y overflow-y-auto'>
        {shown.map((member) => (
          <li key={member.uid}>
            <Button
              type='button'
              variant='tertiary'
              className='h-12 w-full justify-start gap-3 px-1!'
              aria-pressed={value === member.uid}
              onClick={() => onPick(member.uid)}
            >
              {renderAvatar(member, 'h-8! w-8! border-0!')}
              <span className='min-w-0 flex-1 truncate text-left'>
                {memberLabel(member)}
              </span>
              {value === member.uid && (
                <Check className='text-primary h-4 w-4' aria-hidden='true' />
              )}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Members (in the order to show them) and "Each paid their own"; a long list shows a few and opens the rest in a searchable drawer. */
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
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const { dialogId, onDialogClose } = useSheetHistory(isPickerOpen, () =>
    setIsPickerOpen(false),
  );
  const isLong = members.length > SHORT_LIST_MEMBERS;
  const you = members.find((member) => member.isYou);
  const others = members.filter((member) => member !== you);
  const shownOthers = others.slice(0, OTHERS_SHOWN);
  const pickedElsewhere = others
    .slice(OTHERS_SHOWN)
    .find((member) => member.uid === value);
  const toOption = (member: PayerMember): PillOption<string> => ({
    value: member.uid,
    label: memberLabel(member),
    icon: renderAvatar(member, 'h-5! w-5! border-0! [&>span]:text-[9px]!'),
  });
  const eachOwn: PillOption<string> = {
    value: EACH_OWN,
    label: 'Each paid their own',
    icon: <Users className='h-4 w-4' aria-hidden='true' />,
  };
  const options: PillOption<string>[] = isLong
    ? [
        ...(you ? [toOption(you)] : []),
        eachOwn,
        ...shownOthers.map(toOption),
        ...(pickedElsewhere ? [toOption(pickedElsewhere)] : []),
        {
          value: SOMEONE_ELSE,
          label: 'Someone else',
          icon: <Search className='h-4 w-4' aria-hidden='true' />,
        },
      ]
    : [...members.map(toOption), eachOwn];

  return (
    <>
      <PillGroup
        label={label}
        options={options}
        value={value}
        onChange={(choice) =>
          choice === SOMEONE_ELSE ? setIsPickerOpen(true) : onPick(choice)
        }
      />
      {isLong && (
        <Drawer
          id={dialogId}
          isOpen={isPickerOpen}
          onClose={onDialogClose}
          title='Who paid?'
          className='max-h-[80dvh] [&>div]:max-h-[80dvh]'
        >
          <MemberPicker
            members={members}
            value={value}
            onBack={onDialogClose}
            onPick={(uid) => {
              onPick(uid);
              onDialogClose();
            }}
          />
        </Drawer>
      )}
    </>
  );
}

/** A row's payer at its end; a tap opens the pills for that row only. */
function PayerChip({
  payer,
  isOwnPick,
  needsPayer = false,
  title,
  members,
  onPick,
}: {
  payer: PayerChoice | null;
  /** Chosen by hand on this row, so it keeps its pick when the batch's changes. */
  isOwnPick: boolean;
  /** A row the person has filled in that still has no payer; the chip asks. */
  needsPayer?: boolean;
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
        className={join(
          "relative h-8 shrink-0 gap-1.5 px-2.5 after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']",
          needsPayer && 'text-warning!',
        )}
        aria-label={`Who paid ${title}: ${payer === null ? 'not picked yet' : payer === EACH_OWN ? 'each paid their own' : (member?.name ?? 'Trip member')}`}
        onClick={() => setIsOpen(true)}
      >
        {payer === null && <span>{needsPayer ? 'Who paid?' : 'Pick'}</span>}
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
