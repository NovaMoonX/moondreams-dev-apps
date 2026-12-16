import { useState } from 'react';
import { createRoot } from 'react-dom/client';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import ImageViewer from '@/components/ImageViewer';
import PhotoStrip from '@/components/PhotoStrip';
import SnapCarousel from '@/components/SnapCarousel';

import './harness.css';

const picture = (width: number, height: number, fill: string) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='${width}' height='${height}'><rect width='100%' height='100%' fill='${fill}'/><text x='20' y='60' font-size='40'>${width}x${height}</text></svg>`,
  )}`;
const ids = ['one', 'two', 'three'];
const fills = ['#f4c7a1', '#a1c7f4', '#c7f4a1'];

function Row({ name, isTall }: { name: string; isTall: boolean }) {
  const [currentId, setCurrentId] = useState(ids[0]);
  const [openId, setOpenId] = useState<string | null>(null);
  const urlOf = (id: string) =>
    isTall
      ? picture(400, 2400, fills[ids.indexOf(id)])
      : picture(390, 320, fills[ids.indexOf(id)]);
  return (
    <section data-row={name}>
      <SnapCarousel
        ids={ids}
        currentId={currentId}
        onMove={setCurrentId}
        slideClassName='h-80'
        previousLabel={`${name} previous`}
        nextLabel={`${name} next`}
        positionLabel={(at, total) => `${at} of ${total}`}
        renderSlide={(id) => (
          <div
            data-scroller=''
            className={
              isTall
                ? 'size-full overflow-x-hidden overflow-y-auto overscroll-y-contain'
                : 'size-full'
            }
          >
            <Button
              type='button'
              variant='tertiary'
              aria-label={`${name} open ${id}`}
              className={
                isTall
                  ? 'block h-auto w-full rounded-none p-0!'
                  : 'block h-full w-full rounded-none p-0!'
              }
              onClick={() => setOpenId(id)}
            >
              <img
                src={urlOf(id)}
                alt=''
                draggable={false}
                className={
                  isTall ? 'block h-auto w-full' : 'size-full object-cover'
                }
              />
            </Button>
          </div>
        )}
      />
      {openId !== null && (
        <ImageViewer
          startIndex={ids.indexOf(openId)}
          slides={ids.map((id) => ({
            caption: null,
            pictures: [{ src: urlOf(id), label: null }],
          }))}
          onClose={(index) => {
            setOpenId(null);
            setCurrentId(ids[index] ?? currentId);
          }}
        />
      )}
    </section>
  );
}

function Harness() {
  return (
    <main className='space-y-6 p-4'>
      <Row name='filled' isTall={false} />
      <Row name='tall' isTall />
      <section data-row='strip'>
        <PhotoStrip
          label='Desk'
          photos={ids.map((id, index) => ({
            id,
            url: picture(400, 300, fills[index]),
          }))}
        />
      </section>
    </main>
  );
}

createRoot(document.getElementById('root') as HTMLElement).render(<Harness />);
