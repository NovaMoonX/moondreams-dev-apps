import { Button, Screen, useToast } from '@moondreams/native-ui';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Text } from 'react-native';

import { PhoneCodeSteps } from '@/account/PhoneCodeSteps';
import {
  addPhone,
  type CodeSent,
  phoneFailure,
  sendPhoneCode,
} from '@/auth/accountLinks';
import { useAuth } from '@/auth/AuthProvider';
import { useShowError } from '@/debug/DebugDetails';

// Adds a phone number to the account, so the person can get back in if they lose their Google or Apple account
// (owner, Dec 21). Skippable: onboarding opens it after the first circle with `from=onboarding`, and "Your account"
// keeps a reminder until a number is added. Once added, the number is also a way to sign in.
export default function AddPhone() {
  const { user, refresh } = useAuth();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const { addToast } = useToast();
  const showError = useShowError();
  const [busy, setBusy] = useState(false);
  const sent = useRef<CodeSent | null>(null);

  const adding = useRef(false);
  const confirm = async (code?: string, using: CodeSent | null = sent.current) => {
    // Android can read the text while the person types it: add the number once.
    if (!user || !using || adding.current) return;
    adding.current = true;
    setBusy(true);
    const result = await addPhone(user, using, code);
    setBusy(false);
    adding.current = false;
    if (result.ok) {
      refresh();
      addToast({ title: 'Phone number added', type: 'success' });
      router.back();
    } else if (!result.cancelled) showError(result.message, result.error);
  };

  return (
    <Screen
      className='gap-4 pt-6'
      footer={
        <Button size='full' variant='tertiary' onPress={() => router.back()}>
          {from === 'onboarding' ? 'Not now' : 'Cancel'}
        </Button>
      }
    >
      <Text
        accessibilityRole='header'
        className='font-title text-foreground text-3xl'
      >
        Add your phone number
      </Text>
      <Text className='text-muted-foreground font-sans text-base'>
        If you ever lose your Google or Apple account, you can still get back in
        with a text, and your circles stay as they are. Only you see your
        number.
      </Text>
      <PhoneCodeSteps
        busy={busy}
        onSend={async (phone) => {
          setBusy(true);
          try {
            // Android sometimes reads the text, or checks the number, by itself: then there's nothing to type.
            sent.current = await sendPhoneCode(phone, (late) => {
              sent.current = late;
              void confirm(late.autoCode, late);
            });
            if (sent.current.verified) {
              setBusy(false);
              await confirm(sent.current.autoCode);
            }
            return true;
          } catch (error) {
            showError(
              phoneFailure(error, "Couldn't send a code. Try again."),
              error,
            );
            return false;
          } finally {
            setBusy(false);
          }
        }}
        onConfirm={(code) => confirm(code)}
      />
    </Screen>
  );
}
