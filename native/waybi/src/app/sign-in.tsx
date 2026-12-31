import { Button, Screen, useToast } from '@moondreams/native-ui';
import * as AppleAuthentication from 'expo-apple-authentication';
import { router } from 'expo-router';
import { useState } from 'react';
import { Image, Platform, Text, useColorScheme, View } from 'react-native';
import { Phone } from 'lucide-react-native';
import { useCSSVariable } from 'uniwind';

import { WAYBI_PRIVACY_PROMISE } from '@shared/waybi/copy';

import { ACCOUNT_DELETED_LINE } from '@/account/accountGone';
import { useAccountDeletedNotice } from '@/account/useAccountGone';
import { useAuth } from '@/auth/AuthProvider';
import { AppleLink, GoogleButton } from '@/auth/ProviderButtons';
import {
  signInAsTestPerson,
  signInWithApple,
  signInWithGoogle,
  type SignInResult,
} from '@/auth/signIn';
import { useShowError } from '@/debug/DebugDetails';
import { USE_FIREBASE_EMULATORS } from '@/lib/firebase/emulators';

// The way in: Pip, the wordmark, one line on what Waybi is, then each provider's own button with its logo.
// iOS: Apple's button and Google's side by side (Apple's rule 4.8 asks for Apple beside Google). Android: Google
// first, and Apple only as a small link for people whose account was made with Apple on an iPhone, since that
// account (often behind Apple's hidden email) can't be reached through Google.

type Busy = 'apple' | 'google' | null;

export default function SignIn() {
  const showError = useShowError();
  const { addToast } = useToast();
  const scheme = useColorScheme();
  const [busy, setBusy] = useState<Busy>(null);
  // Signed in, with the next screen a moment away (the rules are being checked): a second tap has nothing to do.
  const isIn = useAuth().user !== null;
  const isBusy = busy !== null || isIn;
  const foreground = String(useCSSVariable('--color-foreground') ?? '');
  const deleted = useAccountDeletedNotice();

  const run = async (
    which: Exclude<Busy, null>,
    signIn: () => Promise<SignInResult>,
  ) => {
    setBusy(which);
    const result = await signIn();
    setBusy(null);
    if (!result.ok && !result.cancelled) showError(result.message, result.error);
    if (result.ok && result.link && 'added' in result.link) {
      addToast({ title: `Added ${result.link.added} to your account`, type: 'success' });
    }
    // They were told Waybi would add it, so a failure says so (review of #1642).
    if (result.ok && result.link && 'notAdded' in result.link) showError(result.link.message, result.link.error);
  };

  return (
    <Screen
      scroll={false}
      className='items-center justify-center gap-3'
      footer={
        <View className='gap-3'>
          {Platform.OS === 'ios' ? (
            <AppleAuthentication.AppleAuthenticationButton
              buttonType={
                AppleAuthentication.AppleAuthenticationButtonType.CONTINUE
              }
              buttonStyle={
                scheme === 'dark'
                  ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
                  : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
              }
              cornerRadius={26}
              style={{ height: 52, opacity: isBusy ? 0.5 : 1 }}
              onPress={() => (isBusy ? undefined : run('apple', signInWithApple))}
            />
          ) : null}
          <GoogleButton
            loading={busy === 'google'}
            disabled={isBusy}
            onPress={() => run('google', signInWithGoogle)}
          />
          {Platform.OS === 'ios' ? null : (
            <AppleLink
              color={foreground}
              loading={busy === 'apple'}
              disabled={isBusy}
              onPress={() => run('apple', signInWithApple)}
            />
          )}
          {USE_FIREBASE_EMULATORS ? (
            // Development builds on the local emulators only (never a release build): the Maestro flows sign in here.
            <Button size='sm' variant='outline' testID='emulator-sign-in' disabled={isBusy} onPress={() => run('google', signInAsTestPerson)}>
              Sign in as a test person
            </Button>
          ) : null}
          <Button
            size='sm'
            variant='tertiary'
            icon={<Phone size={18} color={foreground} strokeWidth={2} />}
            disabled={isBusy}
            onPress={() => router.push('/sign-in-phone')}
          >
            Use my phone number
          </Button>
          <Text className='text-muted-foreground px-4 text-center font-sans text-sm'>
            {WAYBI_PRIVACY_PROMISE}
          </Text>
        </View>
      }
    >
      <Image
        source={require('../../assets/splash-icon.png')}
        className='size-36'
        accessibilityIgnoresInvertColors
      />
      <Text
        accessibilityRole='header'
        className='font-title text-primary mt-2 text-5xl'
      >
        waybi
      </Text>
      <Text className='text-muted-foreground text-center font-sans text-base'>
        Keep an eye out for your people, privately.
      </Text>
      {deleted ? (
        <Text accessibilityRole='alert' className='text-foreground mt-4 text-center font-sans-semibold text-base'>
          {ACCOUNT_DELETED_LINE}
        </Text>
      ) : null}
    </Screen>
  );
}
