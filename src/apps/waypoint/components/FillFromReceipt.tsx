import { useRef, useState, type ReactNode } from 'react';

import { Input } from '@moondreamsdev/dreamer-ui/components';
import { ScanLine } from 'lucide-react';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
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
}

/** The "Fill from a receipt" row: one photo, screenshot or PDF is read by the shared receipt reader and handed back; the file is not kept and nothing is saved here. */
function FillFromReceipt({ children, onRead }: FillFromReceiptProps) {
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
    setState({ status: 'reading' });
    try {
      const reading = await extractReceiptFromFile(file);
      setState({ status: 'idle' });
      onRead(reading);
    } catch (error) {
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
        <ActionRow
          isRoomy
          isGrouped
          icon={<ScanLine />}
          label='Fill from a receipt'
          subtitle='An AI reads the total and the date. The photo isn’t kept.'
          isDisabled={state.status === 'reading'}
          onClick={() => openFileChooser(inputRef.current)}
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
