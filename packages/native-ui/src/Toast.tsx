import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { cn } from './cn';

// Dreamer UI's useToast, with its names: addToast returns the id, removeToast takes it away, toasts lists them.
export type ToastType = 'info' | 'success' | 'warning' | 'error';
export type ToastAction = { label: string; onClick: () => void };
export type AddToastOptions = { id?: string; title: string; description?: string; type?: ToastType; action?: ToastAction; duration?: number };
export type ToastData = AddToastOptions & { id: string };
export type ToastContextValue = { addToast: (options: AddToastOptions) => string; removeToast: (id: string) => void; toasts: ToastData[] };

const ToastContext = createContext<ToastContextValue | null>(null);
const LOOK: Record<ToastType, { box: string; text: string }> = {
  info: { box: 'bg-foreground', text: 'text-background' },
  success: { box: 'bg-success', text: 'text-success-foreground' },
  warning: { box: 'bg-warning', text: 'text-warning-foreground' },
  error: { box: 'bg-destructive', text: 'text-destructive-foreground' },
};
const MAX_TOASTS = 3;
const DEFAULT_DURATION = 4000;

export function useToast(): ToastContextValue {
  const value = useContext(ToastContext);
  if (!value) throw new Error('useToast needs NativeUIProvider around the app');
  return value;
}

/**
 * Holds the toasts and draws them at the top of the screen, under the status bar: the keyboard and a sheet's footer
 * never cover them. Part of NativeUIProvider.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastData[]>([]);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const counter = useRef(0);

  const removeToast = useCallback((id: string) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setToasts((shown) => shown.filter((toast) => toast.id !== id));
  }, []);

  const addToast = useCallback(
    (options: AddToastOptions) => {
      counter.current += 1;
      const id = options.id ?? `toast-${counter.current}`;
      const toast = { ...options, id };
      setToasts((shown) => [...shown.filter((other) => other.id !== id), toast].slice(-MAX_TOASTS));
      clearTimeout(timers.current.get(id));
      // As on the site, a duration of 0 keeps the toast until it is tapped or removed.
      const duration = options.duration ?? DEFAULT_DURATION;
      if (duration > 0) timers.current.set(id, setTimeout(() => removeToast(id), duration));
      // Android reads a live region by itself; iOS needs the words handed to VoiceOver.
      if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility([options.title, options.description].filter(Boolean).join('. '));
      return id;
    },
    [removeToast],
  );

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  const value = useMemo(() => ({ addToast, removeToast, toasts }), [addToast, removeToast, toasts]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <ToastStack toasts={toasts} onDismiss={removeToast} />
    </ToastContext.Provider>
  );
}

function ToastStack({ toasts, onDismiss }: { toasts: ToastData[]; onDismiss: (id: string) => void }) {
  const { top } = useSafeAreaInsets();
  return (
    // The live region is on the stack, which is always there, so Android reads each toast as it arrives.
    <View pointerEvents='box-none' accessibilityLiveRegion='polite' style={[styles.stack, { top: top + 8 }]}>
      {toasts.map((toast) => {
        const look = LOOK[toast.type ?? 'info'];
        return (
          <Animated.View key={toast.id} entering={FadeInUp} exiting={FadeOutUp}>
            <Pressable
              accessibilityRole='alert'
              accessibilityHint='Tap to close'
              // The toast is one element to a screen reader, so its button is offered as an action on it.
              accessibilityActions={[
                { name: 'activate', label: 'Close' },
                ...(toast.action ? [{ name: 'toastAction', label: toast.action.label }] : []),
              ]}
              onAccessibilityAction={(event) => {
                if (event.nativeEvent.actionName === 'toastAction') toast.action?.onClick();
                onDismiss(toast.id);
              }}
              onPress={() => onDismiss(toast.id)}
              className={cn('min-h-12 flex-row items-center gap-3 rounded-2xl px-4 py-3', look.box)}
            >
              <View className='flex-1 gap-0.5'>
                <Text className={cn('font-sans-bold text-base', look.text)}>{toast.title}</Text>
                {toast.description ? <Text className={cn('font-sans text-sm', look.text)}>{toast.description}</Text> : null}
              </View>
              {toast.action ? (
                <Pressable
                  accessibilityRole='button'
                  onPress={() => {
                    toast.action?.onClick();
                    onDismiss(toast.id);
                  }}
                  hitSlop={{ top: 2, bottom: 2 }}
                  className='min-h-11 justify-center px-2'
                >
                  <Text className={cn('font-sans-bold text-base underline', look.text)}>{toast.action.label}</Text>
                </Pressable>
              ) : null}
            </Pressable>
          </Animated.View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({ stack: { position: 'absolute', left: 16, right: 16, gap: 8 } });
