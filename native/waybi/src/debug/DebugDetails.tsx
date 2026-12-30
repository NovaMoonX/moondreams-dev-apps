import { Code } from 'lucide-react-native';
import { Button, Disclosure, Sheet, type ToastAction, useToast } from '@moondreams/native-ui';
import * as Application from 'expo-application';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Share, Text, View } from 'react-native';

import { APP_VERSION } from '@/constants/version';
import { noteErrorCode } from '@/reports/lastError';
import { useCanReport, useOpenReport } from '@/reports/useOpenReport';

import { useCanSeeDebugDetails } from './debugAccess';
import { DebugIcon } from './DebugIcon';

// Every failure Waybi shows goes through showError: everyone gets the plain line, and debug viewers (useCanSeeDebugDetails)
// also get a Details button that opens the reason, with the error's code, its message, the trace folded, and Share to
// send it on. Share stands in for Copy: it reaches the clipboard and any app without another native module. Anyone
// signed in can report it from there, with the failure's code (never its message) in the report.

type Failure = { title: string; error: unknown; at: number };
/** What the person can do about it themselves: a second line and a button, which then takes the place of the usual one. */
export type WayOn = { description: string; action: ToastAction };
export type ShowError = (title: string, error?: unknown, wayOn?: WayOn) => void;

const ShowErrorContext = createContext<ShowError | null>(null);

/** Shows a failure as a toast; debug viewers can open what went wrong. */
export function useShowError(): ShowError {
  const showError = useContext(ShowErrorContext);
  if (!showError) throw new Error('useShowError needs DebugDetailsProvider around the app');
  return showError;
}

function describe(error: unknown): { code?: string; message: string; stack?: string } {
  if (error instanceof Error) {
    return { code: (error as { code?: string }).code, message: error.message, stack: error.stack };
  }
  if (error && typeof error === 'object') {
    const value = error as { code?: unknown; message?: unknown };
    return {
      code: typeof value.code === 'string' ? value.code : undefined,
      message: typeof value.message === 'string' ? value.message : JSON.stringify(error),
    };
  }
  return { message: error === undefined ? 'No error was passed on.' : String(error) };
}

function report(failure: Failure): string {
  const { code, message, stack } = describe(failure.error);
  return [
    `What people saw: ${failure.title}`,
    code ? `Code: ${code}` : null,
    `Message: ${message}`,
    `When: ${new Date(failure.at).toISOString()}`,
    `Waybi ${APP_VERSION} (build ${Application.nativeBuildVersion ?? '?'}) on ${Platform.OS} ${String(Platform.Version)}`,
    stack ? `\nTrace:\n${stack}` : null,
  ]
    .filter(Boolean)
    .join('\n');
}

export function DebugDetailsProvider({ children }: { children: ReactNode }) {
  const { addToast } = useToast();
  const canSee = useCanSeeDebugDetails();
  const [open, setOpen] = useState<Failure | null>(null);
  const canReport = useCanReport();
  // Read through a ref: the screen changes often, and showError must stay the same function for the effects that use it.
  const openReport = useOpenReport();
  const reporting = useRef({ canReport, openReport });
  useEffect(() => {
    reporting.current = { canReport, openReport };
  }, [canReport, openReport]);

  // Asked again on the tap: the toast can outlive the screen it came up on.
  const reportNow = useCallback(() => {
    if (reporting.current.canReport) void reporting.current.openReport();
  }, []);

  const showError = useCallback<ShowError>(
    (title, error, wayOn) => {
      if (error !== undefined) console.error(title, error);
      const failure = { title, error, at: Date.now() };
      noteErrorCode(describe(error).code);
      if (wayOn) {
        addToast({ title, type: 'error', duration: 12000, ...wayOn });
        return;
      }
      const action = canSee
        ? { label: 'Details', onClick: () => setOpen(failure) }
        : reporting.current.canReport
          ? { label: 'Report a problem', onClick: reportNow }
          : null;
      addToast({ title, type: 'error', ...(action ? { duration: 8000, action } : {}) });
    },
    [addToast, canSee, reportNow],
  );

  const details = open ? describe(open.error) : null;
  const value = useMemo(() => showError, [showError]);
  return (
    <ShowErrorContext.Provider value={value}>
      {children}
      <Sheet
        isOpen={open !== null}
        onClose={() => setOpen(null)}
        title='What went wrong'
        description={
          __DEV__
            ? 'You see this because this is a development build.'
            : 'You see this because your email is on the "Debug details" list.'
        }
        scroll
        footer={
          open ? (
            <View className='gap-2'>
              {canReport ? (
                <Button
                  size='full'
                  // Pictured with the details still up, then closed.
                  onPress={() => void openReport().then(() => setOpen(null))}
                >
                  Report a problem
                </Button>
              ) : null}
              <Button size='full' variant='secondary' onPress={() => Share.share({ message: report(open) })}>
                Share the details
              </Button>
            </View>
          ) : null
        }
      >
        {open && details ? (
          <View className='gap-3 pb-4'>
            <Text className='font-sans-bold text-foreground text-base'>{open.title}</Text>
            {details.code ? (
              <Text selectable className='font-sans text-foreground text-sm'>
                Code: {details.code}
              </Text>
            ) : null}
            <Text selectable className='font-sans text-foreground text-sm'>
              {details.message}
            </Text>
            <Text className='font-sans text-muted-foreground text-xs'>
              Waybi {APP_VERSION} (build {Application.nativeBuildVersion ?? '?'}) on {Platform.OS} {String(Platform.Version)}
            </Text>
            {details.stack ? (
              <Disclosure label='Trace' icon={<DebugIcon icon={Code} />} hint='Shows where in the code it failed'>
                <Text selectable className='font-sans text-muted-foreground text-xs'>
                  {details.stack}
                </Text>
              </Disclosure>
            ) : null}
          </View>
        ) : null}
      </Sheet>
    </ShowErrorContext.Provider>
  );
}
