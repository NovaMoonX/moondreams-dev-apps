import { useState, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';

import { Modal } from '@moondreamsdev/dreamer-ui/components';
import { useActionModal } from '@moondreamsdev/dreamer-ui/hooks';

import FormScreen from '@/components/FormScreen';
import QuestionFlow from '@/components/QuestionFlow';
import { ActionModalProvider } from '@/contexts/ActionModalContext';
import { afterBackLayersClose, useSheetHistory } from '@/hooks/useBackHistory';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useQuestionFlow, type QuestionStep } from '@/hooks/useQuestionFlow';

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

function SheetThatSwaps({
  onClose,
  onSwap,
}: {
  onClose: () => void;
  onSwap: () => void;
}) {
  const { dialogId, onDialogClose } = useSheetHistory(true, onClose);
  return (
    <Modal id={dialogId} isOpen onClose={onDialogClose} title='First sheet'>
      <button
        type='button'
        onClick={() => {
          onClose();
          onSwap();
        }}
      >
        Swap sheets
      </button>
    </Modal>
  );
}

function SecondSheet({ onClose }: { onClose: () => void }) {
  const { dialogId, onDialogClose } = useSheetHistory(true, onClose);
  return (
    <Modal id={dialogId} isOpen onClose={onDialogClose} title='Second sheet'>
      <p>Second body</p>
    </Modal>
  );
}

function QuestionsSheet({ onClose }: { onClose: () => void }) {
  const { dialogId, onDialogClose } = useSheetHistory(true, onClose);
  const [picked, setPicked] = useState<string[]>([]);
  const steps: QuestionStep[] = ['a', 'b', 'c'].map((id) => ({
    id,
    title: `Question ${id}?`,
    summaryLabel: `Row ${id}`,
    summaryValue: picked.includes(id) ? `picked ${id}` : '',
    isAnswered: picked.includes(id),
    render: ({ moveOn }) => (
      <button
        type='button'
        onClick={() => {
          setPicked((list) => [...list.filter((other) => other !== id), id]);
          moveOn();
        }}
      >
        Pick {id}
      </button>
    ),
  }));
  const flow = useQuestionFlow({ steps });
  return (
    <Modal id={dialogId} isOpen onClose={onDialogClose} title='Questions sheet'>
      <QuestionFlow flow={flow} shouldFocus={false} />
      {flow.hasReviewed && <p>All answered</p>}
    </Modal>
  );
}

function Page() {
  const { confirm } = useActionModal();
  const [answer, setAnswer] = useState('none');
  const [overlay, setOverlay] = useState<
    'guarded' | 'form' | 'door' | 'swaps' | 'second' | 'questions' | null
  >(null);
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
      <button type='button' onClick={() => setOverlay('questions')}>
        Open questions
      </button>
      <button type='button' onClick={() => setOverlay('swaps')}>
        Open sheet that swaps
      </button>
      <button
        type='button'
        onClick={() =>
          void confirm({ message: 'First ask?', confirmText: 'Next' }).then(
            (isYes) => {
              if (!isYes) return;
              void confirm({ message: 'Second ask?', confirmText: 'Yes' }).then(
                (isSure) => setAnswer(isSure ? 'chained yes' : 'chained no'),
              );
            },
          )
        }
      >
        Ask twice
      </button>
      {overlay === 'guarded' && <GuardedSheet onClose={close} />}
      {overlay === 'swaps' && (
        <SheetThatSwaps onClose={close} onSwap={() => setOverlay('second')} />
      )}
      {overlay === 'second' && <SecondSheet onClose={close} />}
      {overlay === 'questions' && <QuestionsSheet onClose={close} />}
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
