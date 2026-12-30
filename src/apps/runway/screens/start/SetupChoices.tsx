import { Check } from 'lucide-react';
import { type ReactNode } from 'react';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import { SETUP_FLOW_WORDS } from '@apps/runway/constants';

interface SetupChoicesProps<T extends string> {
  options: { value: T; label: string; subtitle: string; icon: ReactNode }[];
  value: T | null;
  onPick: (value: T) => void;
}

function SetupChoices<T extends string>({
  options,
  value,
  onPick,
}: SetupChoicesProps<T>) {
  return (
    <div className='flex flex-col gap-2'>
      {options.map((option) => (
        <ActionGroup key={option.value} isRoomy>
          <ActionRow
            isGrouped
            isRoomy
            icon={option.icon}
            label={option.label}
            subtitle={option.subtitle}
            endNote={
              value === option.value ? (
                <Check
                  className='size-5'
                  aria-label={SETUP_FLOW_WORDS.chosen}
                />
              ) : undefined
            }
            onClick={() => onPick(option.value)}
          />
        </ActionGroup>
      ))}
    </div>
  );
}

export default SetupChoices;
