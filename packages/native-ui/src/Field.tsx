import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { type ReactNode, useId } from 'react';
import { type StyleProp, Text, TextInput, type TextInputProps, type TextStyle, View } from 'react-native';
import { useCSSVariable, withUniwind } from 'uniwind';

import { cn } from './cn';
import { Label } from './Label';
import { useIsInSheet } from './Sheet';

// A sheet lifts above the keyboard only for its own input, so a field inside a Sheet switches to it.
const SheetTextInput = withUniwind(BottomSheetTextInput);

const VARIANTS = {
  outline: 'border border-border focus:border-primary',
  solid: 'bg-muted border border-transparent focus:border-primary',
  underline: 'border-b border-border focus:border-primary',
  transparent: 'border border-transparent focus:border-primary',
} as const;
const ROUNDED = { none: 'rounded-none', sm: 'rounded-sm', md: 'rounded-md', lg: 'rounded-lg', full: 'rounded-full' } as const;

export type FieldVariant = keyof typeof VARIANTS;
export type FieldRounded = keyof typeof ROUNDED;

/** What Input and Textarea share, with Dreamer UI's names. */
export type FieldProps = Omit<TextInputProps, 'style' | 'editable'> & {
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
  ...input
}: FieldShellProps) {
  const id = useId();
  const labelId = `${id}-label`;
  const inSheet = useIsInSheet();
  const placeholderColor = String(useCSSVariable('--color-muted-foreground') ?? '');
  const Input = inSheet ? SheetTextInput : TextInput;
  const message = errorMessage ?? successMessage;

  return (
    <View className={cn('gap-1.5', className)}>
      {label ? (
        <Label nativeID={labelId} required={required} description={description} suffix={labelSuffix}>
          {label}
        </Label>
      ) : null}
      <View className='flex-row items-center'>
        <Input
          {...input}
          editable={!disabled && !displayOnlyMode}
          accessibilityLabel={accessibilityLabel ?? (label ? undefined : input.placeholder)}
          accessibilityLabelledBy={label ? labelId : undefined}
          accessibilityState={{ disabled: Boolean(disabled) }}
          placeholderTextColor={placeholderColor}
          style={inputStyle}
          className={cn(
            'font-sans text-foreground min-h-12 flex-1 px-4 py-3 text-base',
            displayOnlyMode ? 'px-0' : [VARIANTS[variant], ROUNDED[rounded]].join(' '),
            errorMessage && !displayOnlyMode && 'border-destructive',
            !errorMessage && successMessage && !displayOnlyMode && 'border-success',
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
