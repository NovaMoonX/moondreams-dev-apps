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
 * A Sheet for a short form: it scrolls when the fields outgrow the screen, scrolls the focused field into view, and
 * keeps the submit button on the keyboard so it can be pressed without closing it.
 */
export function FormSheet({ submit, ...sheet }: FormSheetProps) {
  return <Sheet {...sheet} footer={submit} scroll />;
}
