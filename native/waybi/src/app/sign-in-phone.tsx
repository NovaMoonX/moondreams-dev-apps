import { Button, Screen } from '@moondreams/native-ui';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Text } from 'react-native';

import { PhoneCodeSteps } from '@/account/PhoneCodeSteps';
import { type SignInResult, startPhoneSignIn } from '@/auth/signIn';
import { useShowError } from '@/debug/DebugDetails';

// Signing in with a phone number someone added to their account, for when Google or Apple isn't an option.
export default function SignInPhone() {
  const showError = useShowError();
  const [busy, setBusy] = useState(false);
  const confirmRef = useRef<((code: string) => Promise<SignInResult>) | null>(
    null,
  );

  return (
    <Screen
      className='gap-4 pt-6'
      footer={
        <Button size='full' variant='tertiary' onPress={() => router.back()}>
          Back to sign in
        </Button>
      }
    >
      <Text
        accessibilityRole='header'
        className='font-title text-foreground text-3xl'
      >
        Sign in with your phone
      </Text>
      <Text className='text-muted-foreground font-sans text-base'>
        This works once you&apos;ve added your number from{' '}
        <Text className='font-sans-bold text-foreground'>Your account</Text>.
      </Text>
      <PhoneCodeSteps
        busy={busy}
        onSend={async (phone) => {
          setBusy(true);
          const started = await startPhoneSignIn(phone, (late) => {
            // Android read the text by itself: signed in, or the reason why not.
            if (!late.ok && !late.cancelled) showError(late.message, late.error);
          });
          setBusy(false);
          if ('confirm' in started) {
            confirmRef.current = started.confirm;
            return true;
          }
          if (!started.ok && !started.cancelled)
            showError(started.message, started.error);
          // Android checked the number by itself and signed in: the layout swaps this screen for the app.
          return started.ok;
        }}
        onConfirm={async (code) => {
          if (!confirmRef.current) return;
          setBusy(true);
          const result = await confirmRef.current(code);
          setBusy(false);
          // Signed in: the layout swaps this screen for the app by itself.
          if (!result.ok && !result.cancelled)
            showError(result.message, result.error);
        }}
      />
    </Screen>
  );
}
