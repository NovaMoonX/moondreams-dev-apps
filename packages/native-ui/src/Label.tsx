import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

import { cn } from './cn';

export type LabelProps = {
  children: ReactNode;
  /** Adds a marker the screen reader reads as "required". */
  required?: boolean;
  /** A line under the label, before the field. */
  description?: string;
  /** Something at the label's right end, like a count. */
  suffix?: ReactNode;
  /** The id a field names in accessibilityLabelledBy (Dreamer UI's htmlFor, turned around). */
  nativeID?: string;
  className?: string;
};

/**
 * A field's name, as Dreamer UI's Label. The field points at it with `accessibilityLabelledBy={nativeID}`; Input
 * and Textarea do that for you through their `label` prop.
 */
export function Label({ children, required, description, suffix, nativeID, className }: LabelProps) {
  return (
    <View className={cn('gap-0.5', className)}>
      <View className='flex-row items-center justify-between gap-2'>
        <Text
          nativeID={nativeID}
          // A nested Text's label is not read, so the whole label says "required" rather than "star".
          accessibilityLabel={required && typeof children === 'string' ? `${children}, required` : undefined}
          className='font-sans-semibold text-foreground shrink text-base'
        >
          {children}
          {required ? <Text className='text-destructive'> *</Text> : null}
        </Text>
        {suffix}
      </View>
      {description ? <Text className='font-sans text-muted-foreground text-sm'>{description}</Text> : null}
    </View>
  );
}
