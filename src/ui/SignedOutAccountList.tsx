import { Google } from '@moondreamsdev/dreamer-ui/symbols';
import { useState } from 'react';

import SettingsGroup from '@/components/SettingsGroup';
import SettingsRow from '@/components/SettingsRow';
import { useAccountSwitch } from '@/hooks/useAccountSwitch';
import { useAuth } from '@/hooks/useAuth';
import { getRememberedPhoto, type RememberedAccount } from '@/lib/auth/rememberedAccounts';
import UserAvatar from '@/ui/UserAvatar';

const getName = (account: RememberedAccount) =>
  account.displayName?.trim() || account.email || 'Unnamed account';

/** While signed out, the accounts this device still holds, one tap each, then a way in with another; nothing when it holds none. */
function SignedOutAccountList({ className }: { className?: string }) {
  const { user, loading, rememberedAccounts } = useAuth();
  const switchToAccount = useAccountSwitch();
  // The switch ignores a second tap while it works, so the tapped row says so until it settles.
  const [pendingUid, setPendingUid] = useState<string | null>(null);
  const pick = (account: RememberedAccount | null) => {
    if (pendingUid !== null) return;
    setPendingUid(account?.uid ?? '');
    void switchToAccount(account).finally(() => setPendingUid(null));
  };

  if (loading || user || rememberedAccounts.length === 0) return null;

  return (
    <div className={className}>
      <SettingsGroup isCard title='Continue as'>
        {rememberedAccounts.map((account) => (
          <SettingsRow
            key={account.uid}
            icon={
              <UserAvatar
                user={{ ...account, photoURL: getRememberedPhoto(account) }}
                size='sm'
                className='size-10!'
              />
            }
            title={getName(account)}
            description={
              pendingUid === account.uid
                ? 'Signing in…'
                : account.displayName?.trim()
                  ? account.email
                  : null
            }
            onClick={() => pick(account)}
            hasChevron
          />
        ))}
        <SettingsRow
          icon={<Google className='size-4' />}
          title='Use another account'
          description={pendingUid === '' ? 'Waiting for Google…' : null}
          onClick={() => pick(null)}
          hasChevron
        />
      </SettingsGroup>
    </div>
  );
}

export default SignedOutAccountList;
