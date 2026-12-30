import {
  Button,
  cn,
  Input,
  Screen,
  Sheet,
  useActionModal,
  useBringToTop,
  useToast,
} from '@moondreams/native-ui';
import { getApp } from '@react-native-firebase/app';
import { getAuth, reload } from '@react-native-firebase/auth';
import { router, useFocusEffect } from 'expo-router';
import { WAYBI_URLS } from '@shared/waybi/copy';
import {
  ChevronRight,
  ExternalLink,
  Mail,
  Phone,
  ScrollText,
  ShieldBan,
  Sparkles,
  Trash2,
} from 'lucide-react-native';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { isAccountGoneCode } from '@/account/accountGone';
import { StoppedAlertsRows } from '@/account/StoppedAlertsRows';
import { PlaceIdeasRow } from '@/places/PlaceIdeasRow';
import {
  PendingDeletionCard,
  usePendingDeletion,
} from '@/account/PendingDeletion';
import { signOutDeletedAccount } from '@/account/useAccountGone';
import {
  addApple,
  addGoogle,
  addRealEmail,
  isHiddenAppleEmail,
  showUsPhone,
  waysIn,
} from '@/auth/accountLinks';
import { useAuth } from '@/auth/AuthProvider';
import { AppleLogo, GoogleLogo } from '@/auth/ProviderButtons';
import { configureGoogle, signOut } from '@/auth/signIn';
import { BottomBarsRows } from '@/debug/BottomBarsRows';
import { DebugBlock } from '@/debug/DebugBlock';
import { PlaceIdeasDebug } from '@/places/PlaceIdeasDebug';
import { useShowError } from '@/debug/DebugDetails';
import { formatDistance } from '@/lib/units';
import { setUnits, useUnits } from '@/lib/useUnits';
import { YourPhotoRow } from '@/photos/YourPhoto';
import { ProblemsGroup } from '@/reports/ProblemsGroup';

// "Your account": the ways this person can sign in (Google, Apple, a phone number), a reminder to add a phone number
// until there is one, and, for Apple's hidden email, a way to add a real one. Opened by your own picture in the corner
// of every tab (AccountButton). Adding a way never asks twice: it opens
// that provider's own screen, and the new way joins this same account. At the end, Delete account; once asked, the
// day it runs with Cancel deletion takes the top of the screen instead.

// Every row leads with the mark of what it is (owner, Dec 21: "Google and Apple should have their appropriate logos,
// and the phone number can use a phone icon"; app-look.md "An outside product is shown by its own mark"), so `mark` is
// required: a row with a name and no mark doesn't type-check.
function Row({
  mark,
  title,
  value,
  action,
}: {
  mark: ReactNode;
  title: string;
  value?: string;
  action?: ReactNode;
}) {
  return (
    <View className='bg-muted min-h-16 flex-row items-center gap-3 rounded-2xl px-4 py-3'>
      <View className='bg-background size-10 items-center justify-center rounded-full' accessibilityElementsHidden importantForAccessibility='no'>
        {mark}
      </View>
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
  const foreground = String(useCSSVariable('--color-foreground') ?? '');
  const { addToast } = useToast();
  const { confirm } = useActionModal();
  const showError = useShowError();
  const [busy, setBusy] = useState<'google' | 'apple' | 'email' | null>(null);
  const [emailOpen, setEmailOpen] = useState(false);
  const [email, setEmail] = useState('');
  const deletion = usePendingDeletion(user?.uid ?? null);
  // Once deletion is asked for, the card with its day and Cancel deletion takes the top of the screen, but the person
  // comes back here still scrolled down to where Delete account was, with only a toast to say it worked. So the screen
  // goes back to its top once, as the card appears; not when the screen opens on a deletion already asked for.
  const { backToTop, link: screenLink } = useBringToTop();
  const seenWithout = useRef(false);
  useEffect(() => {
    if (!deletion.loaded) return;
    if (!deletion.pending) {
      seenWithout.current = true;
      return;
    }
    if (!seenWithout.current) return;
    seenWithout.current = false;
    backToTop();
  }, [deletion.loaded, deletion.pending, backToTop]);
  const destructive = String(useCSSVariable('--color-destructive') ?? '');
  const muted = String(useCSSVariable('--color-muted-foreground') ?? '');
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
          if (isAccountGoneCode(code)) signOutDeletedAccount(current.uid, showError);
          else if (code === 'auth/user-token-expired') {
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
      link={screenLink}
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

      {deletion.pending ? (
        <PendingDeletionCard pending={deletion.pending} />
      ) : null}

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
          YOUR PHOTO
        </Text>
        <YourPhotoRow />
        <Text className='text-muted-foreground font-sans text-sm'>
          Your circles see it everywhere you show up. Without one, they see your initial.
        </Text>
      </View>

      <View className='gap-2'>
        <Text className='font-sans-extrabold text-muted-foreground text-xs tracking-wide'>
          WAYS TO SIGN IN
        </Text>
        <Row
          mark={<GoogleLogo size={20} />}
          title='Google'
          value={ways.google}
          action={
            ways.google
              ? null
              : addLink('Add', () => add('google'), busy === 'google')
          }
        />
        <Row
          mark={<AppleLogo size={20} color={foreground} />}
          title='Apple'
          value={ways.apple}
          action={
            ways.apple
              ? null
              : addLink('Add', () => add('apple'), busy === 'apple')
          }
        />
        <Row
          mark={<Phone size={20} color={foreground} strokeWidth={2} />}
          title='Phone number'
          value={ways.phone ? showUsPhone(ways.phone) : undefined}
          action={
            ways.phone ? null : addLink('Add', () => router.push('/add-phone'))
          }
        />
      </View>

      {hiddenEmail ? (
        <View className='gap-2'>
          <Text className='font-sans-extrabold text-muted-foreground text-xs tracking-wide'>
            EMAIL
          </Text>
          <Row
            mark={<Mail size={20} color={foreground} strokeWidth={2} />}
            title='Hidden by Apple'
            value='Add an email you check, so you can always hear from Waybi about your account.'
            action={addLink('Add', () => setEmailOpen(true))}
          />
        </View>
      ) : null}

      <View className='gap-2'>
        <Text className='font-sans-extrabold text-muted-foreground text-xs tracking-wide'>
          IF YOUR LOCATION STOPS BEING SHARED
        </Text>
        <StoppedAlertsRows uid={user.uid} />
      </View>

      <View className='gap-2'>
        <Text className='font-sans-extrabold text-muted-foreground text-xs tracking-wide'>
          PLACES
        </Text>
        <PlaceIdeasRow uid={user.uid} />
      </View>

      <View className='gap-2'>
        <Text className='font-sans-extrabold text-muted-foreground text-xs tracking-wide'>
          PLACES
        </Text>
        <PlaceIdeasRow uid={user.uid} />
      </View>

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

      <ProblemsGroup />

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

      <Pressable
        testID='account-blocked'
        accessibilityRole='button'
        onPress={() => router.push('/blocked')}
        className='bg-muted min-h-14 flex-row items-center gap-3 rounded-2xl px-4 py-3 active:opacity-80'
      >
        <ShieldBan size={20} color={foreground} strokeWidth={2} />
        <Text className='font-sans-bold text-foreground min-w-0 flex-1 text-base'>People you blocked</Text>
        <ChevronRight size={16} color={muted} strokeWidth={2.5} />
      </Pressable>

      <Pressable
        testID='account-whats-new'
        accessibilityRole='button'
        onPress={() => router.push('/whats-new')}
        className='bg-muted min-h-14 flex-row items-center gap-3 rounded-2xl px-4 py-3 active:opacity-80'
      >
        <Sparkles size={20} color={foreground} />
        <Text className='font-sans-bold text-foreground flex-1 text-base'>
          What&apos;s new
        </Text>
        <ChevronRight size={16} color={muted} strokeWidth={2.5} />
      </Pressable>

      <Pressable
        testID='account-rules'
        accessibilityRole='link'
        onPress={() =>
          void Linking.openURL(WAYBI_URLS.rules).catch((error: unknown) =>
            showError(
              'Couldn’t open the rules. Check your connection and try again.',
              error,
            ),
          )
        }
        className='bg-muted min-h-14 flex-row items-center gap-3 rounded-2xl px-4 py-3 active:opacity-80'
      >
        <ScrollText size={20} color={foreground} strokeWidth={2} />
        <Text className='font-sans-bold text-foreground min-w-0 flex-1 text-base'>Waybi’s rules</Text>
        <ExternalLink size={16} color={muted} strokeWidth={2.5} />
      </Pressable>

      {deletion.loaded && !deletion.pending ? (
        <Pressable
          accessibilityRole='button'
          onPress={() => router.push('/delete-account')}
          className='bg-muted min-h-14 flex-row items-center gap-3 rounded-2xl px-4 py-3 active:opacity-80'
        >
          <Trash2 size={20} color={destructive} />
          <Text className='font-sans-bold text-destructive text-base'>
            Delete account
          </Text>
        </Pressable>
      ) : null}

      <DebugBlock title='What the phone reports at the bottom of the screen'>
        <BottomBarsRows />
      </DebugBlock>
      <PlaceIdeasDebug />
    </Screen>
  );
}
