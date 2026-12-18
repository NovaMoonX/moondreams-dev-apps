import { Text } from 'react-native';

import { FieldShell, type FieldProps } from './Field';

export type TextareaProps = FieldProps & {
  /** How many lines tall it starts. Default 3. */
  rows?: number;
  /** Grows with its text (default); false keeps it at `rows` and scrolls inside. */
  autoExpand?: boolean;
  /** Stops at this many characters and shows the count by the label. */
  characterLimit?: number;
};

const LINE = 24;

/** Several lines of text, as Dreamer UI's Textarea. */
export function Textarea({ rows = 3, autoExpand = true, characterLimit, value, ...props }: TextareaProps) {
  const used = value?.length ?? 0;
  return (
    <FieldShell
      {...props}
      value={value}
      multiline
      textAlignVertical='top'
      maxLength={characterLimit}
      labelSuffix={
        characterLimit !== undefined ? (
          <Text
            accessibilityLabel={`${used} of ${characterLimit} characters`}
            className={used >= characterLimit ? 'font-sans text-destructive text-sm' : 'font-sans text-muted-foreground text-sm'}
          >
            {`${used}/${characterLimit}`}
          </Text>
        ) : undefined
      }
      // The starting height from `rows` (24pt lines and the 12pt padding above and below); fixed when it doesn't grow.
      inputStyle={autoExpand ? { minHeight: rows * LINE + 24 } : { height: rows * LINE + 24 }}
    />
  );
}
