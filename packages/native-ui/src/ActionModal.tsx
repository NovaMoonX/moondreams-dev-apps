import { createContext, type ReactNode, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { Button } from './Button';
import { Sheet } from './Sheet';

// Dreamer UI's useActionModal: `confirm` resolves true or false, `alert` resolves when it is closed. On a phone the
// question is a sheet from below; closing it any other way (a drag, a tap outside, back) counts as Cancel.
export type ConfirmOptions = { title?: string; message: ReactNode; confirmText?: string; cancelText?: string; destructive?: boolean };
export type AlertOptions = { title?: string; message: ReactNode; confirmText?: string; destructive?: boolean };
export type ActionModalContextValue = { confirm: (options: ConfirmOptions) => Promise<boolean>; alert: (options: AlertOptions) => Promise<void> };

type Ask = { kind: 'confirm'; options: ConfirmOptions } | { kind: 'alert'; options: AlertOptions };

const ActionModalContext = createContext<ActionModalContextValue | null>(null);

export function useActionModal(): ActionModalContextValue {
  const value = useContext(ActionModalContext);
  if (!value) throw new Error('useActionModal needs NativeUIProvider around the app');
  return value;
}

/** Holds the one open question and draws it as a sheet. Part of NativeUIProvider. */
export function ActionModalProvider({ children }: { children: ReactNode }) {
  const [ask, setAsk] = useState<Ask | null>(null);
  const answer = useRef<((confirmed: boolean) => void) | null>(null);

  const close = useCallback((confirmed: boolean) => {
    answer.current?.(confirmed);
    answer.current = null;
    setAsk(null);
  }, []);

  const open = useCallback(
    (next: Ask) =>
      new Promise<boolean>((resolve) => {
        // A new question while one is open answers the old one with Cancel.
        answer.current?.(false);
        answer.current = resolve;
        setAsk(next);
      }),
    [],
  );

  const value = useMemo<ActionModalContextValue>(
    () => ({
      confirm: (options) => open({ kind: 'confirm', options }),
      alert: async (options) => {
        await open({ kind: 'alert', options });
      },
    }),
    [open],
  );

  const options = ask?.options;
  return (
    <ActionModalContext.Provider value={value}>
      {children}
      <Sheet isOpen={ask !== null} onClose={() => close(false)} title={options?.title}>
        {options ? (
          <View className='gap-5'>
            {typeof options.message === 'string' ? (
              <Text className='font-sans text-popover-foreground text-base'>{options.message}</Text>
            ) : (
              options.message
            )}
            <View className='gap-2'>
              <Button size='full' variant={options.destructive ? 'destructive' : 'primary'} onPress={() => close(true)}>
                {options.confirmText ?? (ask?.kind === 'alert' ? 'OK' : 'Confirm')}
              </Button>
              {ask?.kind === 'confirm' ? (
                <Button size='full' variant='tertiary' onPress={() => close(false)}>
                  {ask.options.cancelText ?? 'Cancel'}
                </Button>
              ) : null}
            </View>
          </View>
        ) : null}
      </Sheet>
    </ActionModalContext.Provider>
  );
}
