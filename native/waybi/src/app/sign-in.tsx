import { Button, Screen, useToast } from '@moondreams/native-ui';
import * as AppleAuthentication from 'expo-apple-authentication';
import { useState } from 'react';
import { Image, Platform, Text, useColorScheme, View } from 'react-native';

import { signInWithApple, signInWithGoogle, type SignInResult } from '@/auth/signIn';

// The way in: Pip, the wordmark, one line on what Waybi is, and Apple and Google side by side. Apple's own button
// on iOS (its rules ask for it); our pill with Apple's name on Android, where Apple's page opens in a browser tab.

type Busy = 'apple' | 'google' | null;

export default function SignIn() {
  const { addToast } = useToast();
  const scheme = useColorScheme();
  const [busy, setBusy] = useState<Busy>(null);

  const run = async (which: Exclude<Busy, null>, signIn: () => Promise<SignInResult>) => {
    setBusy(which);
    const result = await signIn();
    setBusy(null);
    if (!result.ok && !result.cancelled) addToast({ title: result.message, type: 'error' });
  };

  return (
    <Screen
      scroll={false}
      className='items-center justify-center gap-3'
      footer={
        <View className='gap-3'>
          {Platform.OS === 'ios' ? (
            <AppleAuthentication.AppleAuthenticationButton
              buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
              buttonStyle={
                scheme === 'dark' ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
              }
              cornerRadius={26}
              style={{ height: 52, opacity: busy ? 0.5 : 1 }}
              onPress={() => (busy ? undefined : run('apple', signInWithApple))}
            />
          ) : (
            <Button size='full' variant='outline' loading={busy === 'apple'} disabled={busy !== null} onPress={() => run('apple', signInWithApple)}>
              Continue with Apple
            </Button>
          )}
          <Button size='full' variant='outline' loading={busy === 'google'} disabled={busy !== null} onPress={() => run('google', signInWithGoogle)}>
            Continue with Google
          </Button>
          <Text className='font-sans text-muted-foreground px-4 text-center text-sm'>
            Only the people you add to a circle can see where you are.
          </Text>
        </View>
      }
    >
      <Image source={require('../../assets/splash-icon.png')} className='size-36' accessibilityIgnoresInvertColors />
      <Text accessibilityRole='header' className='font-title text-primary mt-2 text-5xl'>
        waybi
      </Text>
      <Text className='font-sans text-muted-foreground text-center text-base'>Keep an eye out for your people, privately.</Text>
    </Screen>
  );
}
