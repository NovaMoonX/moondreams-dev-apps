import { Button } from '@moondreamsdev/dreamer-ui/components';
import { ArrowLeftRight } from 'lucide-react';

import { MaskedText } from '@apps/runway/components/MaskedText';

interface AccountActCardProps {
  title: string;
  detail: string | null;
  action: string;
  onAct: () => void;
}

/** The one thing waiting on the person for an account, with its next step. */
function AccountActCard({ title, detail, action, onAct }: AccountActCardProps) {
  return (
    <div className='border-primary/30 bg-accent flex items-center gap-3 rounded-2xl border p-3 max-[359px]:flex-col max-[359px]:items-stretch'>
      <span
        className='grid size-9 shrink-0 place-items-center rounded-xl bg-(--color-card) max-[359px]:hidden'
        aria-hidden='true'
      >
        <ArrowLeftRight className='h-4 w-4' />
      </span>
      <div className='min-w-0 flex-1'>
        <p className='text-sm font-semibold break-words'>
          <MaskedText>{title}</MaskedText>
        </p>
        {detail !== null && (
          <p className='text-muted-foreground line-clamp-3 text-[13px] break-words'>
            {detail}
          </p>
        )}
      </div>
      <Button type='button' className='shrink-0' onClick={onAct}>
        {action}
      </Button>
    </div>
  );
}

export default AccountActCard;
