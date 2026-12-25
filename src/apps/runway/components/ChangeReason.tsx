import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { NotebookPen } from 'lucide-react';

import DebugDetails from '@/components/DebugDetails';
import InlineNotice from '@/components/InlineNotice';
import BackLink from '@/components/BackLink';
import RevealChip from '@/components/RevealChip';
import ModalFooterActions from '@/components/ModalFooterActions';
import NoteTextField from '@/components/NoteTextField';
import SuggestionChips from '@/components/SuggestionChips';
import {
  CHANGE_REASON_CHIPS,
  CHANGE_WORDS,
  MAX_NOTE_LENGTH,
} from '@apps/runway/constants';
import ChangeChoicesView from '@apps/runway/components/ChangeChoicesView';
import ChangeWhen from '@apps/runway/components/ChangeWhen';
import EffectPreview from '@apps/runway/components/EffectPreview';
import { ActionTitle } from '@apps/runway/components/ActionSection';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { useAppSelector } from '@/store';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import {
  selectAllCards,
  selectStance,
} from '@apps/runway/store/selectors/runwaySelectors';
import {
  describeChangeTitle,
  describeReplaced,
} from '@apps/runway/utils/changeText';
import type { ChangeFlow } from '@apps/runway/forms/useChangeFlow';
import { getCardNamer } from '@apps/runway/engine/pairing';

interface ChangeReasonProps {
  flow: ChangeFlow;
  onClose: () => void;
  /** Starter chips for this change; the item kind's own when missing. */
  chips?: readonly string[];
  /** The save button's words once a reason is typed; "Save" when missing. */
  saveLabel?: string;
  hasPreview?: boolean;
  /** The host's title bar already says what changes. */
  isTitled?: boolean;
}

/** The page before an edit saves, in place of the form (after when it starts, for an edit opened from an income day). A note is optional. */
function ChangeReason({
  flow,
  onClose,
  chips = CHANGE_REASON_CHIPS[flow.kind],
  saveLabel = CHANGE_WORDS.saveWithNote,
  hasPreview = true,
  isTitled = false,
}: ChangeReasonProps) {
  const { note, setNote, isSaving, error, summaryText, replaced, warningText } =
    flow;
  const allCards = useAppSelector(selectAllCards);
  const stance = useAppSelector(selectStance);
  const mask = useMaskedText();
  const replacedText = describeReplaced(replaced, getCardNamer(allCards));
  const trimmed = note.trim();
  const [isNoting, setIsNoting] = useState(note !== '');
  const [read, setRead] = useState<{ key: string; isFailed: boolean } | null>(
    null,
  );
  const retryOthers = () => {
    flow.choices.retry();
    flow.retryHolds();
  };
  // The preview says its own failure; this is for the readings beside it.
  const otherError =
    hasPreview && !(read?.isFailed && read.key === flow.changeJson)
      ? (flow.choices.error ?? flow.holdsError)
      : null;
  // The figures on screen must be the ones for what Save would write.
  const hasFailed =
    hasPreview &&
    (Boolean(flow.choices.error) ||
      Boolean(flow.holdsError) ||
      (read?.isFailed === true && read.key === flow.changeJson));
  const isFiguring =
    hasPreview &&
    !hasFailed &&
    (flow.choices.isWorking ||
      flow.isHoldsStale ||
      (flow.changeJson !== null && read?.key !== flow.changeJson));
  if (flow.step === 'when') return <ChangeWhen flow={flow} onClose={onClose} />;

  return (
    <div className='flex flex-1 flex-col gap-4 [&_.form-footer]:mt-auto [@media(max-height:419px)]:gap-2.5'>
      <BackLink
        onBack={() => {
          setRead(null);
          flow.setStep(flow.asksWhen ? 'when' : 'form');
        }}
      />
      <div className='space-y-1'>
        {!isTitled && (
          <ActionTitle>
            {!hasPreview || flow.candidate === null
              ? CHANGE_WORDS.whyHeading
              : mask(
                  describeChangeTitle(
                    flow.kind,
                    flow.current,
                    flow.candidate,
                    stance,
                  ),
                )}
          </ActionTitle>
        )}
        {!hasPreview && (
          <p className='text-muted-foreground text-sm break-words'>
            {mask(summaryText)}
          </p>
        )}
        {replacedText && (
          <p className='text-muted-foreground text-sm break-words'>
            {mask(replacedText)}
          </p>
        )}
      </div>
      {hasPreview && (
        <EffectPreview
          isPage
          changeJson={flow.changeJson}
          emptyText={summaryText}
          holds={flow.holds}
          onStartFrom={flow.startOn}
          onRead={setRead}
          onRetry={retryOthers}
          choices={<ChangeChoicesView choices={flow.choices} />}
        />
      )}
      {otherError ? (
        <div className='space-y-2'>
          <InlineNotice tone='warning'>
            {CHANGE_WORDS.previewFailed}
          </InlineNotice>
          <DebugDetails message={String(otherError)} />
          <Button type='button' variant='secondary' onClick={retryOthers}>
            {CHANGE_WORDS.previewRetry}
          </Button>
        </div>
      ) : null}
      {!hasPreview && warningText && (
        <InlineNotice tone='warning'>{warningText}</InlineNotice>
      )}
      {!isNoting && (
        <div>
          <RevealChip
            icon={<NotebookPen className='size-4' aria-hidden='true' />}
            onClick={() => setIsNoting(true)}
          >
            {CHANGE_WORDS.addNote}
          </RevealChip>
        </div>
      )}
      {isNoting && (
        <SuggestionChips
          label={CHANGE_WORDS.reasonPicks}
          suggestions={chips}
          isDisabled={isSaving}
          onPick={setNote}
        />
      )}
      {flow.staleFacts && (
        <DebugDetails
          message='The plan to save changed between review and save'
          facts={flow.staleFacts}
        />
      )}
      {isNoting && (
        <NoteTextField
          label='Note'
          value={note}
          onChange={setNote}
          placeholder={CHANGE_WORDS.whyPlaceholder}
          maxLength={MAX_NOTE_LENGTH}
          rows={2}
        />
      )}
      <ModalFooterActions
        note={
          error ??
          (hasPreview ? mask(flow.choices.blocker ?? '') || null : null)
        }
        rightActions={
          <div className='flex w-full flex-col gap-2 sm:flex-row-reverse'>
            <Button
              type='button'
              className='min-h-11 w-full sm:w-auto'
              loading={isSaving || isFiguring}
              disabled={
                isSaving ||
                flow.choices.blocker !== null ||
                isFiguring ||
                hasFailed
              }
              onClick={() => void flow.save(trimmed === '' ? null : trimmed)}
            >
              {hasPreview && !isFiguring && flow.choices.cantGetOn !== null
                ? CHANGE_WORDS.saveShort(
                    formatDateOrdinalUTC(flow.choices.cantGetOn),
                  )
                : saveLabel}
            </Button>
            <Button
              type='button'
              variant='tertiary'
              className='min-h-11 w-full sm:w-auto'
              onClick={onClose}
              disabled={isSaving}
            >
              Cancel
            </Button>
          </div>
        }
      />
    </div>
  );
}

export default ChangeReason;
