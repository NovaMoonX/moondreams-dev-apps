import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { type ComponentRef, type ReactNode, type Ref, useState } from 'react';
import { type StyleProp, Text, TextInput, type TextInputProps, type TextStyle, View } from 'react-native';
import { useCSSVariable, withUniwind } from 'uniwind';

import { cn } from './cn';
import { Label } from './Label';
import { useIsInSheet } from './Sheet';

// A sheet lifts above the keyboard only for its own input, so a field inside a Sheet switches to it.
const SheetTextInput = withUniwind(BottomSheetTextInput);

/** What a field's ref points at: React Native's text input, with focus() and blur(). */
export type TextInputHandle = ComponentRef<typeof TextInput>;

// The focused border is set from state, not a `focus:` class: the sheet's input passes no focus state to classes.
const VARIANTS = {
  outline: 'border border-border',
  solid: 'bg-muted border border-transparent',
  underline: 'border-b border-border',
  transparent: 'border border-transparent',
} as const;
const ROUNDED = { none: 'rounded-none', sm: 'rounded-sm', md: 'rounded-md', lg: 'rounded-lg', full: 'rounded-full' } as const;

export type FieldVariant = keyof typeof VARIANTS;
export type FieldRounded = keyof typeof ROUNDED;

/** What Input and Textarea share, with Dreamer UI's names. */
export type FieldProps = Omit<TextInputProps, 'style' | 'editable'> & {
  ref?: Ref<TextInputHandle>;
  /** Shown above the field and read with it. */
  label?: string;
  required?: boolean;
  description?: string;
  variant?: FieldVariant;
  rounded?: FieldRounded;
  /** Shown under the field in red, and announced. */
  errorMessage?: string;
  successMessage?: string;
  /** Read-only, drawn as plain text. */
  displayOnlyMode?: boolean;
  disabled?: boolean;
  className?: string;
};

type FieldShellProps = FieldProps & {
  labelSuffix?: ReactNode;
  inputClassName?: string;
  /** For what a class can't say, like a height worked out from a row count. */
  inputStyle?: StyleProp<TextStyle>;
  accessory?: ReactNode;
};

/** The label, the input and its message, for Input and Textarea. */
export function FieldShell({
  label,
  required,
  description,
  variant = 'outline',
  rounded = 'lg',
  errorMessage,
  successMessage,
  displayOnlyMode,
  disabled,
  className,
  labelSuffix,
  inputClassName,
  inputStyle,
  accessory,
  accessibilityLabel,
  onFocus,
  onBlur,
  ref,
  ...input
}: FieldShellProps) {
  const [focused, setFocused] = useState(false);
  const inSheet = useIsInSheet();
  const placeholderColor = String(useCSSVariable('--color-muted-foreground') ?? '');
  const Input = inSheet ? SheetTextInput : TextInput;
  const message = errorMessage ?? successMessage;

  return (
    <View className={cn('gap-1.5', className)}>
      {label ? (
        <Label required={required} description={description} suffix={labelSuffix}>
          {label}
        </Label>
      ) : null}
      <View className='flex-row items-center'>
        <Input
          {...input}
          // React Native's input or the sheet's, which wraps the same native input with a looser ref type.
          ref={ref as Ref<never>}
          editable={!disabled && !displayOnlyMode}
          // The field carries its own name on both platforms (accessibilityLabelledBy is Android only), and its
          // problem, so the screen reader says what is wrong when it lands on the field.
          accessibilityLabel={[accessibilityLabel ?? label ?? input.placeholder, required && 'required', errorMessage]
            .filter(Boolean)
            .join(', ')}
          accessibilityState={{ disabled: Boolean(disabled) }}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          placeholderTextColor={placeholderColor}
          style={inputStyle}
          className={cn(
            'font-sans text-foreground min-h-12 flex-1 px-4 py-3 text-base',
            displayOnlyMode ? 'px-0' : [VARIANTS[variant], ROUNDED[rounded]].join(' '),
            !displayOnlyMode && errorMessage && 'border-destructive',
            !displayOnlyMode && !errorMessage && focused && 'border-primary',
            !displayOnlyMode && !errorMessage && !focused && successMessage && 'border-success',
            disabled && 'opacity-50',
            inputClassName,
          )}
        />
        {accessory}
      </View>
      {message ? (
        <Text
          accessibilityLiveRegion='polite'
          className={cn('font-sans text-sm', errorMessage ? 'text-destructive' : 'text-success')}
        >
          {message}
        </Text>
      ) : null}
    </View>
  );
}
