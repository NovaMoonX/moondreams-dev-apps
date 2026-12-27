import { useState, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';

import { Modal } from '@moondreamsdev/dreamer-ui/components';
import { useActionModal } from '@moondreamsdev/dreamer-ui/hooks';

import DropdownMenu from '@/components/DropdownMenu';
import FormScreen from '@/components/FormScreen';
import { KeptView } from '@/components/KeptViews';
import Popover from '@/components/Popover';
import QuestionFlow from '@/components/QuestionFlow';
import { ActionModalProvider } from '@/contexts/ActionModalContext';
import {
  afterBackLayersClose,
  closeLayerByAddress,
  isHistoryStep,
  markReturn,
  pushAddressStep,
  stepBackFromLayer,
  useBackStep,
  usePageHistory,
  useReturnedSheet,
  useSheetHistory,
} from '@/hooks/useBackHistory';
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
  const { confirm } = useActionModal();
  const requestClose = useDiscardGuard({ isDirty: true, onClose });
  const { dialogId, onDialogClose } = useSheetHistory(true, requestClose);
  // A question from outside the sheet (a tapped notification), landing while its own is up.
  const askFromOutside = () =>
    window.setTimeout(
      () => void confirm({ message: 'Open the news?', cancelText: 'Stay' }),
      1_500,
    );
  return (
    <Modal id={dialogId} isOpen onClose={onDialogClose} title='Guarded sheet'>
      <p>Typed work</p>
      <button type='button' onClick={askFromOutside}>
        Notification soon
      </button>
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

function MenuSheet({ onClose }: { onClose: () => void }) {
  const { dialogId, onDialogClose } = useSheetHistory(true, onClose);
  const [picked, setPicked] = useState('nothing');
  return (
    <Modal id={dialogId} isOpen onClose={onDialogClose} title='Menu sheet'>
      <p>Sheet picked {picked}</p>
      <DropdownMenu
        trigger={<button type='button'>Open sheet menu</button>}
        items={[{ __type: 'option', label: 'Sheet menu pick', value: 'x' }]}
        onItemSelect={() => setPicked('x')}
      />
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

// Helm's Browse on a phone: a pushed `?browse` entry, the sheet's layer above it, and a pick that replaces the address in place as the sheet closes.
function BrowseSheet({ onPick }: { onPick: () => void }) {
  const { dialogId, onDialogClose } = useSheetHistory(true, () =>
    window.history.back(),
  );
  return (
    <Modal id={dialogId} isOpen onClose={onDialogClose} title='Browse sheet'>
      <button type='button' onClick={onPick}>
        Pick a place
      </button>
    </Modal>
  );
}

function Page() {
  const { confirm } = useActionModal();
  const [answer, setAnswer] = useState('none');
  const [overlay, setOverlay] = useState<
    | 'guarded'
    | 'form'
    | 'door'
    | 'swaps'
    | 'second'
    | 'questions'
    | 'browse'
    | 'menuSheet'
    | null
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
      <DropdownMenu
        trigger={<button type='button'>Open menu</button>}
        items={[
          { __type: 'option', label: 'Menu go elsewhere', value: 'go' },
          { __type: 'option', label: 'Menu open sheet', value: 'sheet' },
          { __type: 'option', label: 'Menu check tap', value: 'tap' },
        ]}
        onItemSelect={(value) => {
          if (value === 'go') go('/o/elsewhere');
          else if (value === 'tap')
            setAnswer(
              navigator.userActivation?.isActive ? 'tap kept' : 'tap lost',
            );
          else setOverlay('second');
        }}
      />
      <Popover trigger={<button type='button'>Open popover</button>}>
        <p>Popover body</p>
      </Popover>
      <button
        type='button'
        onClick={() => {
          window.history.pushState(window.history.state, '', '?browse=true');
          setOverlay('browse');
        }}
      >
        Open browse
      </button>
      <button type='button' onClick={() => setOverlay('menuSheet')}>
        Open the menu sheet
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
      <button type='button' onClick={() => go('/o/kept')}>
        Open the kept page
      </button>
      {overlay === 'guarded' && <GuardedSheet onClose={close} />}
      {overlay === 'swaps' && (
        <SheetThatSwaps onClose={close} onSwap={() => setOverlay('second')} />
      )}
      {overlay === 'second' && <SecondSheet onClose={close} />}
      {overlay === 'questions' && <QuestionsSheet onClose={close} />}
      {overlay === 'menuSheet' && <MenuSheet onClose={close} />}
      {overlay === 'browse' && (
        <BrowseSheet
          onPick={() => {
            window.history.replaceState(window.history.state, '', '/o/place');
            listeners.forEach((l) => l());
            close();
          }}
        />
      )}
      {overlay === 'door' && <SheetWithDoor onClose={close} />}
      <FormScreen isOpen={overlay === 'form'} onClose={close} title='Thing'>
        <p>Form body</p>
      </FormScreen>
    </main>
  );
}

const KEPT_KEY = 'kept-page';
const KEPT_DOOR = 'keptDoor';
const useIsDayOpen = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => new URLSearchParams(window.location.search).has('day'),
  );

// The page-sized screen a door opens over the kept page: Back closes it as a layer, like Runway's day.
function CoveringDay() {
  usePageHistory(() => {
    if (isHistoryStep(KEPT_DOOR)) stepBackFromLayer();
    else closeLayerByAddress();
  });
  return <p>Covering day</p>;
}

function KeptSheet({ onClose }: { onClose: () => void }) {
  const { dialogId, onDialogClose } = useSheetHistory(true, onClose);
  return (
    <Modal id={dialogId} isOpen onClose={onDialogClose} title='Kept sheet'>
      <button
        type='button'
        onClick={() =>
          afterBackLayersClose(() => {
            markReturn(KEPT_KEY, 'sheet');
            pushAddressStep({ day: '1' }, KEPT_DOOR);
            listeners.forEach((l) => l());
          })
        }
      >
        Leave the kept page
      </button>
    </Modal>
  );
}

// A page kept built while another covers it, like an app's tabs: it is shown again without being rebuilt.
function KeptPage() {
  const [open, setOpen] = useReturnedSheet<string>(KEPT_KEY);
  return (
    <>
      <button type='button' onClick={() => setOpen('sheet')}>
        Open kept sheet
      </button>
      {open !== null && <KeptSheet onClose={() => setOpen(null)} />}
    </>
  );
}

let savedStep = 1;

// A flow that saves the step it is on, like an app's setup, with a menu sheet that leaves it.
function SavedSteps() {
  const [step, setStep] = useState(savedStep);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const moveTo = (next: number) => {
    savedStep = next;
    setStep(next);
  };
  useBackStep(step > 1, () => moveTo(step - 1), { keepsPlace: true });
  const { dialogId, onDialogClose } = useSheetHistory(isMenuOpen, () =>
    setIsMenuOpen(false),
  );
  return (
    <>
      <p>Saved step {step}</p>
      <button type='button' onClick={() => moveTo(step + 1)}>
        Next step
      </button>
      <button type='button' onClick={() => setIsMenuOpen(true)}>
        Open the menu
      </button>
      {isMenuOpen && (
        <Modal id={dialogId} isOpen onClose={onDialogClose} title='Menu'>
          <button
            type='button'
            onClick={() => afterBackLayersClose(() => go('/o/away'))}
          >
            Leave the steps
          </button>
        </Modal>
      )}
    </>
  );
}

function Overlays() {
  const path = usePath();
  const isDayOpen = useIsDayOpen();
  return (
    <>
      <KeptView isShown={path === '/o/kept' && !isDayOpen}>
        <KeptPage />
      </KeptView>
      {isDayOpen && <CoveringDay />}
      {path !== '/o/kept' && <Screen path={path} />}
    </>
  );
}

function Screen({ path }: { path: string }) {
  if (path === '/o/home') {
    return (
      <>
        <button type='button' onClick={() => go('/o/overlays')}>
          Enter overlays
        </button>
        <button type='button' onClick={() => go('/o/steps')}>
          Start the steps
        </button>
      </>
    );
  }
  if (path === '/o/steps') return <SavedSteps />;
  if (path === '/o/away') {
    return (
      <button type='button' onClick={() => go('/o/steps')}>
        Return to the steps
      </button>
    );
  }
  if (path === '/o/elsewhere') return <p>Elsewhere page</p>;
  if (path === '/o/place') return <p>Place page</p>;
  return <Page />;
}

createRoot(document.getElementById('root') as HTMLElement).render(
  <ActionModalProvider>
    <Overlays />
  </ActionModalProvider>,
);
