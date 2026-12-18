import { useState, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';

import { Modal } from '@moondreamsdev/dreamer-ui/components';
import { useActionModal } from '@moondreamsdev/dreamer-ui/hooks';

import FormScreen from '@/components/FormScreen';
import { ActionModalProvider } from '@/contexts/ActionModalContext';
import { afterBackLayersClose, useSheetHistory } from '@/hooks/useBackHistory';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';

// The shared overlays as the apps use them: a confirm over a page, a guarded sheet, the wide-screen form, and a door after a confirm.
const listeners = new Set<() => void>();
window.addEventListener('popstate', () => listeners.forEach((l) => l()));
const usePath = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => window.location.pathname,
  );
const go = (path: string) => {
  window.history.pushState(window.history.state, '', path);
  listeners.forEach((l) => l());
};

function GuardedSheet({ onClose }: { onClose: () => void }) {
  const requestClose = useDiscardGuard({ isDirty: true, onClose });
  const { dialogId, onDialogClose } = useSheetHistory(true, requestClose);
  return (
    <Modal id={dialogId} isOpen onClose={onDialogClose} title='Guarded sheet'>
      <p>Typed work</p>
    </Modal>
  );
}

function SheetWithDoor({ onClose }: { onClose: () => void }) {
  const { dialogId, onDialogClose } = useSheetHistory(true, onClose);
  return (
    <Modal id={dialogId} isOpen onClose={onDialogClose} title='Sheet with door'>
      <button
        type='button'
        onClick={() =>
          afterBackLayersClose(() => {
            onClose();
            go('/o/elsewhere');
          })
        }
      >
        Go elsewhere
      </button>
    </Modal>
  );
}

function Page() {
  const { confirm } = useActionModal();
  const [answer, setAnswer] = useState('none');
  const [overlay, setOverlay] = useState<'guarded' | 'form' | 'door' | null>(
    null,
  );
  const close = () => setOverlay(null);
  return (
    <main>
      <p>Overlay page</p>
      <p>Answer {answer}</p>
      <button
        type='button'
        onClick={() =>
          void confirm({ message: 'Sure?', confirmText: 'Yes' }).then((isYes) =>
            setAnswer(isYes ? 'yes' : 'cancelled'),
          )
        }
      >
        Ask confirm
      </button>
      <button
        type='button'
        onClick={() =>
          void confirm({ message: 'Head out?', confirmText: 'Go now' }).then(
            (isYes) => {
              if (isYes) go('/o/elsewhere');
            },
          )
        }
      >
        Confirm then leave
      </button>
      <button type='button' onClick={() => setOverlay('guarded')}>
        Open guarded sheet
      </button>
      <button type='button' onClick={() => setOverlay('form')}>
        Open form screen
      </button>
      <button type='button' onClick={() => setOverlay('door')}>
        Open sheet with door
      </button>
      {overlay === 'guarded' && <GuardedSheet onClose={close} />}
      {overlay === 'door' && <SheetWithDoor onClose={close} />}
      <FormScreen isOpen={overlay === 'form'} onClose={close} title='Thing'>
        <p>Form body</p>
      </FormScreen>
    </main>
  );
}

function Overlays() {
  const path = usePath();
  if (path === '/o/home') {
    return (
      <button type='button' onClick={() => go('/o/overlays')}>
        Enter overlays
      </button>
    );
  }
  if (path === '/o/elsewhere') return <p>Elsewhere page</p>;
  return <Page />;
}

createRoot(document.getElementById('root') as HTMLElement).render(
  <ActionModalProvider>
    <Overlays />
  </ActionModalProvider>,
);
