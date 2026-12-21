import { Button, Input } from '@moondreams/native-ui';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { showUsPhone, toUsPhone } from '@/auth/accountLinks';

// The two steps every phone number goes through, to add one or to sign in with one: type the number, then the
// texted code. Texts go to US numbers only for now (owner, Dec 21), which also keeps text fraud off the sign-in page.

type Props = {
  /** Sends the code; returns true once it's on its way (and may confirm by itself on Android). */
  onSend: (phone: string) => Promise<boolean>;
  onConfirm: (code: string) => Promise<void>;
  busy: boolean;
  sendLabel?: string;
};

export function PhoneCodeSteps({
  onSend,
  onConfirm,
  busy,
  sendLabel = 'Text me a code',
}: Props) {
  const [typed, setTyped] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const phone = toUsPhone(typed);

  if (sentTo === null) {
    return (
      <View className='gap-4'>
        <Input
          type='tel'
          label='Your phone number'
          description='A US number. Waybi texts it a code once to check it.'
          placeholder='(555) 123-4567'
          value={typed}
          onChangeText={setTyped}
          errorMessage={
            typed.replace(/\D/g, '').length >= 10 && !phone
              ? 'Use a 10-digit US number.'
              : undefined
          }
        />
        <Button
          size='full'
          loading={busy}
          disabled={!phone}
          onPress={async () => {
            if (phone && (await onSend(phone))) setSentTo(phone);
          }}
        >
          {sendLabel}
        </Button>
      </View>
    );
  }

  return (
    <View className='gap-4'>
      <Text className='text-muted-foreground font-sans text-base'>
        We texted a 6-digit code to{' '}
        <Text className='font-sans-bold text-foreground'>
          {showUsPhone(sentTo)}
        </Text>
        .
      </Text>
      <Input
        label='Code'
        keyboardType='number-pad'
        autoComplete='sms-otp'
        textContentType='oneTimeCode'
        maxLength={6}
        value={code}
        onChangeText={(value) => setCode(value.replace(/\D/g, ''))}
      />
      <Button
        size='full'
        loading={busy}
        disabled={code.length !== 6}
        onPress={() => onConfirm(code)}
      >
        Confirm
      </Button>
      <Button
        size='sm'
        variant='tertiary'
        disabled={busy}
        onPress={() => {
          setCode('');
          setSentTo(null);
        }}
      >
        Use another number or send a new code
      </Button>
    </View>
  );
}
