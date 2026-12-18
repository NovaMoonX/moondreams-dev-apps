import type { ReactNode } from 'react';

import { Sheet } from './Sheet';

export type FormSheetProps = {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  /** The fields. */
  children: ReactNode;
  /** The button that saves or sends the form, kept above the keyboard while any field is focused. */
  submit: ReactNode;
};

/**
 * A Sheet for a short form: it scrolls when the fields outgrow the screen and keeps the submit button on the
 * keyboard so it can be pressed without closing it. Keep it to a few fields: a field low in a form taller than the
 * space above the keyboard is reached by scrolling, not brought into view on its own; a long form is a Screen.
 */
export function FormSheet({ submit, ...sheet }: FormSheetProps) {
  return <Sheet {...sheet} footer={submit} scroll />;
}
