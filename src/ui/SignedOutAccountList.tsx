import { Google } from '@moondreamsdev/dreamer-ui/symbols';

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
            description={account.displayName?.trim() ? account.email : null}
            onClick={() => switchToAccount(account)}
            hasChevron
          />
        ))}
        <SettingsRow
          icon={<Google className='size-4' />}
          title='Use another account'
          onClick={() => switchToAccount(null)}
          hasChevron
        />
      </SettingsGroup>
    </div>
  );
}

export default SignedOutAccountList;
