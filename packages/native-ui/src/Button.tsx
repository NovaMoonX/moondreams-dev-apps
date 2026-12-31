import { type ReactNode, useContext } from 'react';
import { ActivityIndicator, Pressable, type PressableProps, Text } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { cn } from './cn';
import { FormContext } from './formContext';

// The names and choices of Dreamer UI's Button; `onPress` instead of `onClick`, as React Native names it.
// The looks follow the Waybi canvas through the tokens: filled for the one main action, a quiet text button in
// the ink colour for "Not now", an outline in the line colour for a chip-like choice.
const VARIANTS = {
  primary: { box: 'bg-primary', text: 'font-sans-extrabold text-primary-foreground', spinner: '--color-primary-foreground' },
  secondary: { box: 'bg-secondary', text: 'font-sans-extrabold text-secondary-foreground', spinner: '--color-secondary-foreground' },
  tertiary: { box: '', text: 'font-sans-bold text-foreground', spinner: '--color-foreground' },
  outline: { box: 'border-[1.5px] border-border', text: 'font-sans-extrabold text-foreground', spinner: '--color-foreground' },
  link: { box: '', text: 'font-sans-bold text-primary underline', spinner: '--color-primary' },
  destructive: { box: 'bg-destructive', text: 'font-sans-extrabold text-destructive-foreground', spinner: '--color-destructive-foreground' },
} as const;
// Every size keeps the 44pt touch target; a screen's main button is 52pt tall, as on the canvas.
const SIZES = {
  sm: { box: 'min-h-11 px-4', text: 'text-sm' },
  md: { box: 'min-h-12 px-5', text: 'text-[15px]' },
  lg: { box: 'min-h-13 px-6', text: 'text-base' },
  full: { box: 'min-h-13 w-full px-6', text: 'text-base' },
  // Two share a row: about half of it each, or a row of its own once larger text needs more. The row wraps (flex-wrap).
  half: { box: 'min-h-13 min-w-[47%] shrink-0 grow px-2.5', text: 'text-[15px]' },
} as const;
const ROUNDED = { none: 'rounded-none', sm: 'rounded-sm', md: 'rounded-md', lg: 'rounded-lg', full: 'rounded-full' } as const;

export type ButtonVariant = keyof typeof VARIANTS;
export type ButtonSize = keyof typeof SIZES;
export type ButtonRounded = keyof typeof ROUNDED;

export type ButtonProps = Omit<PressableProps, 'children' | 'style'> & {
  children: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Pills by default: every mobile app so far uses pill buttons. */
  rounded?: ButtonRounded;
  /** Shows a spinner in place of the label and ignores presses; the label stays for the screen reader. */
  loading?: boolean;
  /** Inside a Form, `submit` checks and sends it instead of calling onPress. */
  type?: 'button' | 'submit';
  /** A mark before the label (a provider's logo, a phone icon): what the button is about, seen before it's read. */
  icon?: ReactNode;
  className?: string;
};

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  rounded = 'full',
  loading = false,
  type = 'button',
  icon,
  disabled,
  onPress,
  className,
  accessibilityLabel,
  ...rest
}: ButtonProps) {
  const form = useContext(FormContext);
  const look = VARIANTS[variant];
  const spinner = String(useCSSVariable(look.spinner) ?? '');
  const inactive = Boolean(disabled) || loading;
  const label = typeof children === 'string' ? children : undefined;

  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      // 44pt boxes reach Android's 48dp target through the slop; the bigger sizes are already past it.
      hitSlop={{ top: 2, bottom: 2 }}
      onPress={
        type === 'submit' && form
          ? (event) => {
              onPress?.(event);
              form.submit();
            }
          : onPress
      }
      className={cn(
        'flex-row items-center justify-center gap-2 active:opacity-80',
        look.box,
        SIZES[size].box,
        ROUNDED[rounded],
        inactive && 'opacity-50',
        className,
      )}
      {...rest}
    >
      {loading ? (
        <ActivityIndicator color={spinner} />
      ) : (
        <>
          {icon}
          {typeof children === 'string' ? (
            <Text className={cn('text-center', look.text, SIZES[size].text)}>{children}</Text>
          ) : (
            children
          )}
        </>
      )}
    </Pressable>
  );
}
