import {
  Button,
  cn,
  Input,
  Screen,
  Sheet,
  useActionModal,
  useToast,
} from '@moondreams/native-ui';
import { getApp } from '@react-native-firebase/app';
import { getAuth, reload } from '@react-native-firebase/auth';
import { router, useFocusEffect } from 'expo-router';
import { type ReactNode, useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import {
  addApple,
  addGoogle,
  addRealEmail,
  isHiddenAppleEmail,
  showUsPhone,
  waysIn,
} from '@/auth/accountLinks';
import { useAuth } from '@/auth/AuthProvider';
import { configureGoogle, signOut } from '@/auth/signIn';
import { useShowError } from '@/debug/DebugDetails';
import { formatDistance } from '@/lib/units';
import { setUnits, useUnits } from '@/lib/useUnits';

// "Your account": the ways this person can sign in (Google, Apple, a phone number), a reminder to add a phone number
// until there is one, and, for Apple's hidden email, a way to add a real one. Adding a way never asks twice: it opens
// that provider's own screen, and the new way joins this same account.

function Row({
  title,
  value,
  action,
}: {
  title: string;
  value?: string;
  action?: ReactNode;
}) {
  return (
    <View className='bg-muted min-h-14 flex-row items-center gap-3 rounded-2xl px-4 py-3'>
      <View className='flex-1'>
        <Text className='font-sans-bold text-foreground text-base'>
          {title}
        </Text>
        {value ? (
          <Text className='text-muted-foreground font-sans text-sm'>
            {value}
          </Text>
        ) : null}
      </View>
      {action}
    </View>
  );
}

export default function Account() {
  const { user, refresh } = useAuth();
  const { addToast } = useToast();
  const { confirm } = useActionModal();
  const showError = useShowError();
  const [busy, setBusy] = useState<'google' | 'apple' | 'email' | null>(null);
  const [emailOpen, setEmailOpen] = useState(false);
  const [email, setEmail] = useState('');
  const units = useUnits();

  // Back from adding a phone number or opening an email link: read the account again.
  useFocusEffect(
    useCallback(() => {
      const current = getAuth(getApp()).currentUser;
      if (current)
        reload(current).then(refresh, (error) => {
          // Opening the email link changes the account's email, and Firebase then ends this sign-in: the layout
          // takes them to sign-in, and this says why.
          const code = (error as { code?: string }).code;
          if (code === 'auth/user-token-expired' || code === 'auth/user-disabled' || code === 'auth/user-not-found') {
            showError('Your account changed, so sign in again to carry on.', error);
          }
        });
    }, [refresh, showError]),
  );

  if (!user) return null;
  const ways = waysIn(user);
  const hiddenEmail = isHiddenAppleEmail(user.email);

  const add = async (which: 'google' | 'apple') => {
    setBusy(which);
    const result =
      which === 'google'
        ? await addGoogle(user, configureGoogle())
        : await addApple(user);
    setBusy(null);
    if (result.ok) {
      addToast({
        title: `Added ${which === 'google' ? 'Google' : 'Apple'} to your account`,
        type: 'success',
      });
      refresh();
    } else if (!result.cancelled) showError(result.message, result.error);
  };

  const addLink = (label: string, onPress: () => void, loading = false) => (
    <Button
      size='sm'
      variant='outline'
      loading={loading}
      disabled={busy !== null}
      onPress={onPress}
    >
      {label}
    </Button>
  );

  return (
    <Screen
      className='gap-5 pt-6'
      footer={
        <View className='gap-2'>
          <Button
            size='full'
            variant='outline'
            onPress={async () => {
              if (
                !(await confirm({
                  title: 'Sign out?',
                  message: 'You can sign in again any way you set up here.',
                  confirmText: 'Sign out',
                }))
              )
                return;
              await signOut().catch((error) =>
                showError("Couldn't sign out. Try again.", error),
              );
            }}
          >
            Sign out
          </Button>
          <Button size='full' variant='tertiary' onPress={() => router.back()}>
            Done
          </Button>
        </View>
      }
    >
      <View className='gap-1'>
        <Text
          accessibilityRole='header'
          className='font-title text-foreground text-3xl'
        >
          Your account
        </Text>
        <Text className='text-muted-foreground font-sans text-base'>
          {user.displayName ?? user.email ?? 'Signed in'}
        </Text>
      </View>

      {ways.phone ? null : (
        <Pressable
          accessibilityRole='button'
          onPress={() => router.push('/add-phone')}
          className='bg-secondary gap-1 rounded-2xl p-4 active:opacity-80'
        >
          <Text className='font-sans-extrabold text-secondary-foreground text-base'>
            Add your phone number
          </Text>
          <Text className='text-secondary-foreground font-sans text-sm'>
            So you can still get back in with a text if you lose your Google or
            Apple account.
          </Text>
        </Pressable>
      )}

      <View className='gap-2'>
        <Text className='font-sans-extrabold text-muted-foreground text-xs tracking-wide'>
          WAYS TO SIGN IN
        </Text>
        <Row
          title='Google'
          value={ways.google}
          action={
            ways.google
              ? null
              : addLink('Add', () => add('google'), busy === 'google')
          }
        />
        <Row
          title='Apple'
          value={ways.apple}
          action={
            ways.apple
              ? null
              : addLink('Add', () => add('apple'), busy === 'apple')
          }
        />
        <Row
          title='Phone number'
          value={ways.phone ? showUsPhone(ways.phone) : undefined}
          action={
            ways.phone ? null : addLink('Add', () => router.push('/add-phone'))
          }
        />
      </View>

      <View accessibilityRole='radiogroup' className='gap-2'>
        <Text className='font-sans-extrabold text-muted-foreground text-xs tracking-wide'>DISTANCES</Text>
        {(
          [
            ['imperial', 'Miles and feet'],
            ['metric', 'Kilometres and metres'],
          ] as const
        ).map(([choice, title]) => {
          const picked = units === choice;
          return (
            <Pressable
              key={choice}
              accessibilityRole='radio'
              accessibilityState={{ checked: picked }}
              onPress={() =>
                setUnits(choice).catch((error) =>
                  showError("Couldn't save your choice, so Waybi may show miles again next time.", error),
                )
              }
              className={cn(
                'min-h-14 flex-row items-center gap-3 rounded-2xl px-4 py-3 active:opacity-80',
                picked ? 'bg-secondary' : 'bg-muted',
              )}
            >
              <View className='flex-1'>
                <Text
                  className={cn('font-sans-bold text-base', picked ? 'text-secondary-foreground' : 'text-foreground')}
                >
                  {title}
                </Text>
                <Text
                  className={cn('font-sans text-sm', picked ? 'text-secondary-foreground' : 'text-muted-foreground')}
                >
                  {`Up close ${formatDistance(90, choice)}, farther off ${formatDistance(3900, choice)}`}
                </Text>
              </View>
              <View className='border-primary size-5 items-center justify-center rounded-full border-2'>
                {picked ? <View className='bg-primary size-2.5 rounded-full' /> : null}
              </View>
            </Pressable>
          );
        })}
      </View>

      {hiddenEmail ? (
        <View className='gap-2'>
          <Text className='font-sans-extrabold text-muted-foreground text-xs tracking-wide'>
            EMAIL
          </Text>
          <Row
            title='Hidden by Apple'
            value='Add an email you check, so you can always hear from Waybi about your account.'
            action={addLink('Add', () => setEmailOpen(true))}
          />
        </View>
      ) : null}

      <View accessibilityRole='radiogroup' className='gap-2'>
        <Text className='font-sans-extrabold text-muted-foreground text-xs tracking-wide'>
          DISTANCES
        </Text>
        {(
          [
            ['imperial', 'Miles and feet'],
            ['metric', 'Kilometers and meters'],
          ] as const
        ).map(([choice, title]) => {
          const picked = units === choice;
          return (
            <Pressable
              key={choice}
              accessibilityRole='radio'
              accessibilityState={{ checked: picked }}
              onPress={() =>
                setUnits(choice).catch((error) =>
                  showError(
                    "Couldn't save your choice, so it may not stay after Waybi restarts.",
                    error,
                  ),
                )
              }
              className={cn(
                'min-h-14 flex-row items-center gap-3 rounded-2xl px-4 py-3 active:opacity-80',
                picked ? 'bg-secondary' : 'bg-muted',
              )}
            >
              <View className='flex-1'>
                <Text
                  className={cn(
                    'font-sans-bold text-base',
                    picked ? 'text-secondary-foreground' : 'text-foreground',
                  )}
                >
                  {title}
                </Text>
                <Text
                  className={cn(
                    'font-sans text-sm',
                    picked
                      ? 'text-secondary-foreground'
                      : 'text-muted-foreground',
                  )}
                >
                  {`Up close ${formatDistance(90, choice)}, farther off ${formatDistance(3900, choice)}`}
                </Text>
              </View>
              <View className='border-primary size-5 items-center justify-center rounded-full border-2'>
                {picked ? (
                  <View className='bg-primary size-2.5 rounded-full' />
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </View>

      <Sheet
        isOpen={emailOpen}
        onClose={() => setEmailOpen(false)}
        title='Add your email'
        description="We'll send a link there. Your account switches to it once you open the link."
        footer={
          <Button
            size='full'
            loading={busy === 'email'}
            disabled={!email.includes('@')}
            onPress={async () => {
              setBusy('email');
              const result = await addRealEmail(user, email);
              setBusy(null);
              if (result.ok) {
                setEmailOpen(false);
                addToast({
                  title: `Link sent to ${email.trim()}`,
                  description: 'Open it to finish.',
                  type: 'success',
                });
              } else if (!result.cancelled)
                showError(result.message, result.error);
            }}
          >
            Send the link
          </Button>
        }
      >
        <Input
          type='email'
          label='Email'
          value={email}
          onChangeText={setEmail}
        />
      </Sheet>
    </Screen>
  );
}
