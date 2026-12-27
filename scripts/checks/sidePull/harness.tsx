import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  createBrowserRouter,
  RouterProvider,
  useNavigate,
} from 'react-router-dom';

import { Button, Input } from '@moondreamsdev/dreamer-ui/components';

import NotchedSlider from '@/components/NotchedSlider';
import SideSheet from '@/components/SideSheet';
import Subview from '@/components/Subview';
import SwipeViews from '@/components/SwipeViews';
import { afterBackLayersClose } from '@/hooks/useBackHistory';
import { useLongPress } from '@/hooks/useLongPress';

import './harness.css';

const VIEWS = ['first', 'second'] as const;
type View = (typeof VIEWS)[number];
const LEVELS = [
  { value: 'low', label: 'Low', ariaLabel: 'Low' },
  { value: 'mid', label: 'Mid', ariaLabel: 'Mid' },
  { value: 'high', label: 'High', ariaLabel: 'High' },
] as const;

const counts = { taps: 0, holds: 0, renders: 0 };
Object.assign(window, { counts });

function HoldRow() {
  const hold = useLongPress(() => {
    counts.holds += 1;
  });
  return (
    <div data-row='hold' className='bg-muted h-16 w-full select-none' {...hold}>
      Hold
    </div>
  );
}

/** Leaves the page while a finger is on it, as a loading row does when its list lands. */
function FleetingRow() {
  const [isShown, setIsShown] = useState(true);
  useEffect(() => {
    const leave = () => setIsShown(false);
    window.addEventListener('drop-row', leave);
    return () => window.removeEventListener('drop-row', leave);
  }, []);
  return isShown ? (
    <div key='old' data-row='fleeting' className='bg-muted h-16 w-full'>
      Loading
    </div>
  ) : (
    <p key='new' className='h-16'>
      Landed
    </p>
  );
}

function App() {
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);
  const [view, setView] = useState<View>('second');
  const [level, setLevel] = useState<'low' | 'mid' | 'high'>('low');
  const [isSubviewOpen, setIsSubviewOpen] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  useEffect(() => {
    counts.renders += 1;
  });

  return (
    <main className='space-y-4 pb-[120vh]' data-open={isOpen} data-view={view}>
      <div inert={!isMenuOpen}>
        <div role='menu' aria-label='Account' className='h-0' />
      </div>
      <Button data-menu='' onClick={() => setIsOpen(true)}>
        Menu
      </Button>
      <Button
        data-row='button'
        className='h-16 w-full'
        onClick={() => {
          counts.taps += 1;
        }}
      >
        Tap
      </Button>
      <div data-row='views'>
        <SwipeViews
          views={VIEWS}
          current={view}
          onShow={setView}
          renderPeek={(name) => <div className='bg-muted h-24'>{name}</div>}
        >
          <div className='bg-muted h-24'>{view}</div>
        </SwipeViews>
      </div>
      <div data-row='strip' className='flex h-16 overflow-x-auto'>
        <div className='bg-muted h-16 w-[1200px] shrink-0'>Strip</div>
      </div>
      <div data-row='slider' className='px-2'>
        <NotchedSlider
          label='Level'
          options={LEVELS}
          value={level}
          onChange={setLevel}
        />
      </div>
      <div data-row='field'>
        <Input aria-label='Name' className='h-16 w-full' />
      </div>
      <div data-row='own' data-no-swipe='' className='bg-muted h-16'>
        Own drag
      </div>
      <HoldRow />
      <FleetingRow />
      <Button data-account='' onClick={() => setIsMenuOpen((isOn) => !isOn)}>
        Account
      </Button>
      <Button data-subview='' onClick={() => setIsSubviewOpen(true)}>
        Open page
      </Button>
      {isSubviewOpen && (
        <Subview overlay title='Page' onClose={() => setIsSubviewOpen(false)}>
          <p className='h-64'>A page over the app</p>
        </Subview>
      )}
      <SideSheet
        isOpen={isOpen}
        onOpen={() => setIsOpen(true)}
        onClose={() => setIsOpen(false)}
        title='Apps'
        footer='Footer'
      >
        <Button
          data-inside=''
          onClick={() => afterBackLayersClose(() => navigate('/slow'))}
        >
          Inside
        </Button>
      </SideSheet>
    </main>
  );
}

const SLOW_PAGE_MS = 700;

// An app's code can still be on its way when it is picked, long after the sheet has closed.
const router = createBrowserRouter([
  { path: '/', element: <App /> },
  {
    path: '/slow',
    lazy: async () => {
      await new Promise((resolve) => setTimeout(resolve, SLOW_PAGE_MS));
      return { Component: () => <main>Slow page</main> };
    },
  },
]);

const root = document.getElementById('root');
if (root) createRoot(root).render(<RouterProvider router={router} />);
