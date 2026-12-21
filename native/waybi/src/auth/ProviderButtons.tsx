import {
  ActivityIndicator,
  Platform,
  Pressable,
  Text,
  useColorScheme,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';

// Sign-in buttons drawn to each provider's own rules, so people know at a glance whose account they're using.
// Google (developers.google.com/identity/branding-guidelines): the four-colour "G" at 20pt on white with a
// #747775 border in light mode, on #131314 with a #8E918F border in dark mode, label in Roboto Medium, and a
// pill shape is allowed. Apple's own button covers iOS (expo-apple-authentication); AppleLink below is the small
// way in on Android for people whose account was made with Apple on an iPhone.

const GOOGLE = {
  light: { box: '#FFFFFF', border: '#747775', text: '#1F1F1F' },
  dark: { box: '#131314', border: '#8E918F', text: '#E3E3E3' },
} as const;

// Roboto Medium: Android's own sans at weight 500; iOS has no Roboto, so its system font at the same weight.
const ROBOTO_MEDIUM = Platform.select({
  android: 'sans-serif-medium',
  default: undefined,
});

export function GoogleLogo({ size = 20 }: { size?: number }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox='0 0 48 48'
      accessibilityElementsHidden
      importantForAccessibility='no'
    >
      <Path
        fill='#EA4335'
        d='M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z'
      />
      <Path
        fill='#4285F4'
        d='M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z'
      />
      <Path
        fill='#FBBC05'
        d='M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z'
      />
      <Path
        fill='#34A853'
        d='M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z'
      />
    </Svg>
  );
}

export function AppleLogo({
  size = 16,
  color,
}: {
  size?: number;
  color: string;
}) {
  return (
    <Svg
      width={size * 0.85}
      height={size}
      viewBox='0 0 17 20'
      accessibilityElementsHidden
      importantForAccessibility='no'
    >
      <Path
        fill={color}
        d='M14.1 10.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9-1.7 0-3.3 1-4.2 2.6-1.8 3.1-.5 7.7 1.3 10.2.9 1.2 1.9 2.6 3.2 2.6 1.3-.1 1.8-.8 3.3-.8 1.6 0 2 .8 3.4.8 1.4 0 2.3-1.3 3.1-2.5 1-1.4 1.4-2.8 1.4-2.9-.1 0-2.7-1-2.7-4.1zM11.5 3c.7-.9 1.2-2 1-3.2-1 0-2.3.7-3 1.6-.7.8-1.2 2-1.1 3.1 1.2.1 2.3-.6 3.1-1.5z'
      />
    </Svg>
  );
}

type ProviderButtonProps = {
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
};

/** Google's "Continue with Google" pill: their logo, colours and label, at the screen's 52pt button height. */
export function GoogleButton({
  onPress,
  loading = false,
  disabled = false,
}: ProviderButtonProps) {
  const look = useColorScheme() === 'dark' ? GOOGLE.dark : GOOGLE.light;
  const inactive = disabled || loading;
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel='Continue with Google'
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      className='active:opacity-80'
      style={{
        minHeight: 52,
        borderRadius: 26,
        borderWidth: 1,
        borderColor: look.border,
        backgroundColor: look.box,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 12,
        paddingHorizontal: 24,
        opacity: disabled && !loading ? 0.5 : 1,
      }}
    >
      {loading ? (
        <ActivityIndicator color={look.text} />
      ) : (
        <>
          <GoogleLogo />
          <Text
            style={{
              color: look.text,
              fontFamily: ROBOTO_MEDIUM,
              fontWeight: '500',
              fontSize: 16,
            }}
          >
            Continue with Google
          </Text>
        </>
      )}
    </Pressable>
  );
}

/** Android only: a quiet way in for an account made with Apple on an iPhone, with Apple's logo beside the words. */
export function AppleLink({
  onPress,
  loading = false,
  disabled = false,
  color,
}: ProviderButtonProps & { color: string }) {
  const inactive = disabled || loading;
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel='Signed up on an iPhone? Continue with Apple'
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      hitSlop={8}
      className='active:opacity-70'
      style={{
        minHeight: 44,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled && !loading ? 0.5 : 1,
      }}
    >
      {loading ? (
        <ActivityIndicator color={color} />
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text className='text-muted-foreground font-sans text-sm'>
            Signed up on an iPhone?
          </Text>
          <AppleLogo size={14} color={color} />
          <Text className='font-sans-bold text-sm' style={{ color }}>
            Continue with Apple
          </Text>
        </View>
      )}
    </Pressable>
  );
}
