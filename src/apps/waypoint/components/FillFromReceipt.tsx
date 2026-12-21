import { useEffect, useRef, useState, type ReactNode } from 'react';

import { Input } from '@moondreamsdev/dreamer-ui/components';

import ActionGroup from '@/components/ActionGroup';
import PhotoActionRow from '@/components/PhotoActionRow';
import { useCanTakePhoto } from '@/hooks/useCanTakePhoto';
import DebugDetails from '@/components/DebugDetails';
import { getAiReadFailureMessage } from '@/lib/firebase/aiFailure';
import { extractReceiptFromFile } from '@/lib/receipts/extractReceiptFromFile';
import type { ReceiptReading } from '@/lib/receipts/receiptTypes';
import { openFileChooser } from '@/utils/fileUtils';
import { fitsReadLimit } from '@/utils/imageCompression';
import {
  isReadableReceiptFile,
  MAX_RECEIPT_FILE_BYTES,
} from '@apps/waypoint/utils/receiptReading';

type State =
  | { status: 'idle' }
  | { status: 'reading' }
  | { status: 'failed'; message: string; detail: string | null };

interface FillFromReceiptProps {
  /** The rows that sit beside this one in the step. */
  children: ReactNode;
  onRead: (reading: ReceiptReading) => void;
  /** Tells the step to hold its other answers still while a photo is being read. */
  onBusyChange: (isBusy: boolean) => void;
}

/** The "Fill from a receipt" row: one photo, screenshot or PDF is read by the shared receipt reader and handed back; the file is not kept and nothing is saved here. */
function FillFromReceipt({
  children,
  onRead,
  onBusyChange,
}: FillFromReceiptProps) {
  const canTakePhoto = useCanTakePhoto();
  const readToken = useRef(0);
  useEffect(
    () => () => {
      readToken.current += 1;
    },
    [],
  );
  const [state, setState] = useState<State>({ status: 'idle' });
  const [pickerKey, setPickerKey] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const fail = (message: string, detail: string | null = null) => {
    setState({ status: 'failed', message, detail });
    setPickerKey((current) => current + 1);
  };

  const handleFile = async (file: File) => {
    if (!isReadableReceiptFile(file)) {
      fail('That file type can’t be read. Try a photo, a screenshot or a PDF.');
      return;
    }
    if (!(await fitsReadLimit(file, MAX_RECEIPT_FILE_BYTES))) {
      fail('That file is too big to read. Try a photo, or a PDF under 10 MB.');
      return;
    }
    const token = ++readToken.current;
    setState({ status: 'reading' });
    onBusyChange(true);
    try {
      const reading = await extractReceiptFromFile(file);
      if (token !== readToken.current) return;
      setState({ status: 'idle' });
      onBusyChange(false);
      onRead(reading);
    } catch (error) {
      if (token !== readToken.current) return;
      onBusyChange(false);
      console.error('Reading the receipt failed', error);
      fail(
        getAiReadFailureMessage(error, {
          subject: 'receipt',
          fallback: 'type it yourself',
        }),
        error instanceof Error ? error.message : String(error),
      );
    }
  };

  return (
    <>
      <ActionGroup isRoomy>
        {children}
        <PhotoActionRow
          isRoomy
          isGrouped
          label='Fill from a receipt'
          subtitle='An AI reads the total and the date. The photo isn’t kept.'
          canTakePhoto={canTakePhoto}
          isDisabled={state.status === 'reading'}
          onPick={(isCamera) => openFileChooser(inputRef.current, { isCamera })}
        />
      </ActionGroup>
      <Input
        key={pickerKey}
        ref={inputRef}
        type='file'
        accept='application/pdf,image/*'
        aria-label='Upload a photo of the receipt'
        className='hidden'
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void handleFile(file);
        }}
      />
      {state.status === 'reading' && (
        <p className='text-muted-foreground text-sm' role='status'>
          Reading the receipt…
        </p>
      )}
      {state.status === 'failed' && (
        <div className='space-y-2'>
          <p className='text-destructive text-sm break-words' role='alert'>
            {state.message}
          </p>
          {state.detail && <DebugDetails message={state.detail} />}
        </div>
      )}
    </>
  );
}

export default FillFromReceipt;
