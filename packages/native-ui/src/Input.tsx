import { useState } from 'react';
import { Pressable, Text, type TextInputProps } from 'react-native';

import { FieldShell, type FieldProps } from './Field';

// Dreamer UI's `type` values, turned into the keyboard and autofill each one needs on a phone.
const TYPES: Record<InputType, Partial<TextInputProps>> = {
  text: {},
  email: { keyboardType: 'email-address', autoCapitalize: 'none', autoCorrect: false, autoComplete: 'email', textContentType: 'emailAddress' },
  password: { secureTextEntry: true, autoCapitalize: 'none', autoCorrect: false, autoComplete: 'password', textContentType: 'password' },
  number: { keyboardType: 'decimal-pad' },
  tel: { keyboardType: 'phone-pad', autoComplete: 'tel', textContentType: 'telephoneNumber' },
  url: { keyboardType: 'url', autoCapitalize: 'none', autoCorrect: false, textContentType: 'URL' },
};

export type InputType = 'text' | 'email' | 'password' | 'number' | 'tel' | 'url';
export type InputProps = FieldProps & { type?: InputType };

/** One line of text, as Dreamer UI's Input; a password gets a Show and Hide button. */
export function Input({ type = 'text', ...props }: InputProps) {
  const [revealed, setRevealed] = useState(false);
  const isPassword = type === 'password';
  return (
    <FieldShell
      {...TYPES[type]}
      {...props}
      secureTextEntry={isPassword ? !revealed : props.secureTextEntry}
      accessory={
        isPassword ? (
          <Pressable
            accessibilityRole='button'
            accessibilityLabel={revealed ? 'Hide password' : 'Show password'}
            onPress={() => setRevealed((shown) => !shown)}
            hitSlop={{ top: 2, bottom: 2 }}
            className='-ml-16 min-h-11 w-16 items-center justify-center'
          >
            <Text className='font-sans-semibold text-primary text-sm'>{revealed ? 'Hide' : 'Show'}</Text>
          </Pressable>
        ) : undefined
      }
      inputClassName={isPassword ? 'pr-16' : undefined}
    />
  );
}
