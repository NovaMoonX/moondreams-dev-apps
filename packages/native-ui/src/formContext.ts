import { createContext } from 'react';

/** What a Form offers the pieces inside it: a Button with type 'submit' calls `submit`. */
export const FormContext = createContext<{ submit: () => void } | null>(null);
