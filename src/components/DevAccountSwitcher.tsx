import {
  Button,
  DropdownMenuFactories,
} from '@moondreamsdev/dreamer-ui/components';
import DropdownMenu from '@/components/DropdownMenu';
import { Check, ChevronDown } from '@moondreamsdev/dreamer-ui/symbols';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { useEffect, useState } from 'react';

import { useAuth } from '@/hooks/useAuth';
import { signInInPlace, signOutInPlace } from '@/lib/dev/devSignOut';
import {
  DEV_SIGN_IN_PARAM,
  FIXTURE_PASSWORD,
  FIXTURE_USERS,
  FixtureAccount,
} from '@lib/dev/fixtureAccounts';
import { isUsingFirebaseEmulators } from '@lib/firebase/config';

const adminAccount = FIXTURE_USERS.admin;
const appAccounts = Object.values(FIXTURE_USERS).filter(
  (account) => account !== adminAccount,
);

export function DevAccountSwitcher() {
  const { user } = useAuth();
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [error, setError] = useState<string>();
  const { option, group, separator } = DropdownMenuFactories;

  useEffect(() => {
    if (!isUsingFirebaseEmulators || !import.meta.env.DEV) return;
    const url = new URL(window.location.href);
    const email = url.searchParams.get(DEV_SIGN_IN_PARAM);
    if (!email) return;
    url.searchParams.delete(DEV_SIGN_IN_PARAM);
    window.history.replaceState(window.history.state, '', url);
    const isFixture = Object.values(FIXTURE_USERS).some(
      (account) => account.email === email,
    );
    if (!isFixture) return;
    signInInPlace(email, FIXTURE_PASSWORD).catch(() =>
      setError(`Could not sign in as ${email}. Pick an account below.`),
    );
  }, []);

  if (!isUsingFirebaseEmulators || !import.meta.env.DEV) {
    return null;
  }

  const signInAsFixture = async (email: string) => {
    setIsSigningIn(true);
    setError(undefined);

    try {
      await signInInPlace(email, FIXTURE_PASSWORD);
    } catch (signInError) {
      const message =
        signInError instanceof Error
          ? signInError.message
          : 'Could not sign in to the emulator fixture.';
      setError(message);
    } finally {
      setIsSigningIn(false);
    }
  };

  const toAccountOption = (account: FixtureAccount) =>
    option({
      label: account.displayName,
      description: account.apps.join(' • '),
      value: account.email,
      icon: user?.email === account.email ? <Check /> : undefined,
    });

  const menuItems = [
    group([toAccountOption(adminAccount)], 'Admin'),
    separator(),
    group(appAccounts.map(toAccountOption), 'App Accounts'),
    ...(user
      ? [separator(), option({ label: 'Sign out', value: 'signout' })]
      : []),
  ];

  const handleItemSelect = (value: string) => {
    if (value === 'signout') {
      void signOutInPlace();
      return;
    }

    void signInAsFixture(value);
  };

  const currentAccount = Object.values(FIXTURE_USERS).find(
    (account) => account.email === user?.email,
  );

  const mobileLabel = currentAccount?.displayName.split(' ')[0] ?? 'Dev';

  return (
    <div className='pointer-events-auto'>
      <DropdownMenu
        items={menuItems}
        onItemSelect={handleItemSelect}
        placement='bottom'
        alignment='center'
        offset={12}
        trigger={
          <Button
            type='button'
            variant='base'
            size='sm'
            className={join(
              'gap-2',
              isSigningIn && 'pointer-events-none opacity-70',
            )}
            disabled={isSigningIn}
          >
            <span className='hidden sm:inline'>
              {currentAccount ? currentAccount.label : 'Dev sign-in'}
            </span>
            <span className='sm:hidden'>{mobileLabel}</span>
            <ChevronDown className='h-4 w-4' />
          </Button>
        }
        className='w-64'
      />

      {error ? <span className='sr-only'>{error}</span> : null}
    </div>
  );
}
