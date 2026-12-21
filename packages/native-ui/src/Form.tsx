import { type ReactNode, useRef, useState } from 'react';
import { AccessibilityInfo, View } from 'react-native';

import { Button } from './Button';
import type { TextInputHandle } from './Field';
import { cn } from './cn';
import { FormContext } from './formContext';
import { Input, type InputType } from './Input';
import { Textarea } from './Textarea';

// Dreamer UI's Form, for the field kinds a phone form has so far. Select, checkbox and radio fields arrive with the
// pieces they need (a picker sheet, a toggle); `columns` has no phone meaning, so fields always stack.

type ValidationResult = { valid: boolean; message?: string };
type BaseField = { name: string; label: string; description?: string; required?: boolean; disabled?: boolean; className?: string };

export type FormInputField = BaseField & {
  __type: 'input';
  type?: InputType;
  placeholder?: string;
  isValid?: (value: string) => ValidationResult;
};
export type FormTextareaField = BaseField & {
  __type: 'textarea';
  placeholder?: string;
  rows?: number;
  characterLimit?: number;
  isValid?: (value: string) => ValidationResult;
};
export type FormCustomFieldProps<T = unknown> = {
  value: T;
  onValueChange: (value: T) => void;
  disabled?: boolean;
  error?: string;
  name: string;
};
export type FormCustomField<T = unknown> = BaseField & {
  __type: 'custom';
  renderComponent: (props: FormCustomFieldProps<T>) => ReactNode;
  isValid?: (value: T) => ValidationResult;
};
export type FormField = FormInputField | FormTextareaField | FormCustomField;
export type FormData = Record<string, unknown>;
export type FormErrors = Record<string, string>;

export const FormFactories = {
  input: (field: Omit<FormInputField, '__type'>): FormInputField => ({ ...field, __type: 'input' }),
  textarea: (field: Omit<FormTextareaField, '__type'>): FormTextareaField => ({ ...field, __type: 'textarea' }),
  custom: <T,>(field: Omit<FormCustomField<T>, '__type'>): FormCustomField<T> => ({ ...field, __type: 'custom' }),
};

export type FormProps<T extends FormData = FormData> = {
  form: FormField[];
  initialData?: T;
  onDataChange?: (data: T) => void;
  onSubmit?: (data: T) => void;
  /** A label for the submit button Form draws, or your own node (a Button with type 'submit' sends the form). */
  submitButton?: ReactNode;
  className?: string;
};

const REQUIRED = 'Fill this in to go on.';

function errorFor(field: FormField, value: unknown): string | undefined {
  const empty = value === undefined || value === null || (typeof value === 'string' && value.trim() === '');
  if (empty) return field.required ? REQUIRED : undefined;
  const result = (field.isValid as ((v: unknown) => ValidationResult) | undefined)?.(value);
  return result && !result.valid ? (result.message ?? 'Check this one.') : undefined;
}

/** A list of fields with checks, sent by its submit button or by Done on the last field's keyboard. */
export function Form<T extends FormData = FormData>({ form, initialData, onDataChange, onSubmit, submitButton, className }: FormProps<T>) {
  const [data, setData] = useState<T>(() => ({ ...(initialData ?? {}) }) as T);
  // A field shows its problem once the person has tried to send, or has left it.
  const [checked, setChecked] = useState<Record<string, boolean>>({});

  const inputs = useRef<(TextInputHandle | null)[]>([]);

  const change = (name: string, value: unknown) => {
    setData((was) => {
      const next = { ...was, [name]: value } as T;
      onDataChange?.(next);
      return next;
    });
  };
  const submit = () => {
    setChecked(Object.fromEntries(form.map((field) => [field.name, true])));
    const problem = form.map((field) => [field, errorFor(field, data[field.name])] as const).find(([, error]) => error);
    if (problem) {
      // The screen reader hears what stopped the send; the field's own label carries it when focus moves there.
      AccessibilityInfo.announceForAccessibility(`${problem[0].label}: ${problem[1]}`);
      return;
    }
    onSubmit?.(data);
  };
  // Next on a field's keyboard moves to the next text field, keeping the keyboard up; Done on the last sends.
  const textIndexes = form.flatMap((field, index) => (field.__type === 'custom' ? [] : [index]));
  const nextAfter = (index: number) => textIndexes.find((other) => other > index);
  const errorShown = (field: FormField) => (checked[field.name] ? errorFor(field, data[field.name]) : undefined);

  return (
    <FormContext.Provider value={{ submit }}>
      <View className={cn('gap-4', className)}>
        {form.map((field, index) => {
          const shared = {
            label: field.label,
            description: field.description,
            required: field.required,
            disabled: field.disabled,
            className: field.className,
            errorMessage: errorShown(field),
            onBlur: () => setChecked((was) => ({ ...was, [field.name]: true })),
          };
          if (field.__type === 'custom') {
            return (
              <View key={field.name}>
                {field.renderComponent({
                  value: data[field.name],
                  onValueChange: (value) => change(field.name, value),
                  disabled: field.disabled,
                  error: shared.errorMessage,
                  name: field.name,
                })}
              </View>
            );
          }
          const next = nextAfter(index);
          const text = {
            ...shared,
            ref: (input: TextInputHandle | null) => {
              inputs.current[index] = input;
            },
            value: typeof data[field.name] === 'string' ? (data[field.name] as string) : '',
            onChangeText: (value: string) => change(field.name, value),
            placeholder: field.placeholder,
          };
          return field.__type === 'textarea' ? (
            <Textarea key={field.name} {...text} rows={field.rows} characterLimit={field.characterLimit} />
          ) : (
            <Input
              key={field.name}
              {...text}
              type={field.type}
              returnKeyType={next === undefined ? 'done' : 'next'}
              submitBehavior={next === undefined ? 'blurAndSubmit' : 'submit'}
              onSubmitEditing={next === undefined ? submit : () => inputs.current[next]?.focus()}
            />
          );
        })}
        {typeof submitButton === 'string' ? (
          <Button type='submit' size='full'>
            {submitButton}
          </Button>
        ) : (
          submitButton
        )}
      </View>
    </FormContext.Provider>
  );
}
