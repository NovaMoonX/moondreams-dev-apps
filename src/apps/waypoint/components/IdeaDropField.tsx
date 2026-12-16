import { useMemo, useRef, useState } from 'react';

import { Button, Input } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { useQueries } from '@tanstack/react-query';
import { Lightbulb, Plus, X } from 'lucide-react';

import AppCheckbox from '@/components/AppCheckbox';
import DebugDetails from '@/components/DebugDetails';
import DictationField from '@/components/DictationField';
import FormSheet from '@/components/FormSheet';
import LinkPreviewCard from '@/components/LinkPreviewCard';
import MicrophoneAccess from '@/components/MicrophoneAccess';
import ModalFooterActions from '@/components/ModalFooterActions';
import { appendDictated, useDictation } from '@/hooks/useDictation';
import { DEBOUNCE_MS, useDebouncedValue } from '@/hooks/useDebounce';
import { useGrowingTextarea } from '@/hooks/useGrowingTextarea';
import { useIsShortScreen } from '@/hooks/useIsShortScreen';
import { useLinkPreview } from '@/hooks/useLinkPreview';
import { buildNameHints } from '@/lib/speech/nameHints';
import type { VoiceIdentity } from '@/lib/speech/voice/types';
import { pageContentQueryOptions } from '@/lib/pageContent/pageContentQueries';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { useAppDispatch, useAppSelector } from '@/store';
import { getDayCount } from '@/utils/dateRangeUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import { toWebLink } from '@/utils/urlUtils';
import {
  createIdea,
  deleteIdea,
} from '@apps/waypoint/store/actions/ideaActions';
import { selectSortedIdeas } from '@apps/waypoint/store/selectors';
import { emptyStay, getListingSite } from '@apps/waypoint/utils/stayCandidate';
import { TIME_BLOCK_LABELS } from '@apps/waypoint/constants';
import type { IdeaType, TripIdea, TripSpace } from '@apps/waypoint/types';
import {
  IDEA_DROP_LIMIT,
  isTitleTaken,
  readIdeaDrop,
  readsAsFood,
  splitIdeaLines,
  type IdeaDraft,
} from '@apps/waypoint/utils/quickAddReader';

const FIELD_MAX_LINES = 8;
const SHORT_FIELD_MAX_LINES = 4;
const SHORT_SCREEN_MAX_HEIGHT = 640;
const MAX_TEXT_LENGTH = 2000;
const PAGE_TIMEOUT_MS = 6000;
const PREVIEW_LIMIT = 10;
const GROUP_LABELS: Record<IdeaType, string> = {
  RESTAURANT: 'Food & drink',
  ACTIVITY: 'Activity',
  STAY: 'Stay idea',
};
const GROUP_TOAST_LABELS: Record<IdeaType, string> = {
  RESTAURANT: 'Food & drink',
  ACTIVITY: 'Activities',
  STAY: 'Stays',
};
const VOICE_IDENTITY: VoiceIdentity = {
  id: 'waypoint-idea-drop',
  label: 'Drop ideas',
  device: { naturalVoice: false, systemVoiceHints: [], rate: 1, pitch: 1 },
};
const DICTATION_COPY = {
  micLabel: 'Say an idea',
  stopLabel: 'Stop listening',
  listening: 'Listening',
  formatting: 'Writing it down…',
  nothingHeard: "Didn't catch that. Tap the mic to try again, or type it.",
  listenFailed: "Couldn't listen just now. Type it instead.",
  didNotFit: "Some of what you said didn't fit.",
};
const FIELD_CLASS =
  'border-border bg-background h-12 w-full min-w-0 justify-start gap-2 border px-4 text-left text-sm font-normal';
const PILL_CLASS =
  "text-muted-foreground bg-background border-border relative inline-flex h-5 min-h-0 items-center rounded-full border px-2 py-0 text-xs font-normal before:absolute before:-inset-y-2.5 before:-inset-x-1 before:content-['']";

const ideaPageQuery = (url: string) =>
  pageContentQueryOptions(
    { url, include: ['meta'] },
    { timeoutMs: PAGE_TIMEOUT_MS },
  );

const getHost = (link: string) =>
  toWebLink(link) === null
    ? link
    : new URL(toWebLink(link) as string).hostname.replace(/^www\./i, '');

const getPlaceholder = (ideaType: IdeaType | null) => {
  if (ideaType === 'RESTAURANT') return 'Drop a place to eat: a name or a link';
  if (ideaType === 'ACTIVITY') return 'Drop something to do';
  if (ideaType === 'STAY') return 'Drop a listing link';
  return 'Drop an idea: a name, a link, or a few lines';
};

const getTriggerText = (ideaType: IdeaType | null) => {
  if (ideaType === 'RESTAURANT') return 'Drop a place to eat';
  if (ideaType === 'ACTIVITY') return 'Drop something to do';
  if (ideaType === 'STAY') return 'Drop a listing link';
  return 'Drop an idea or a link';
};

const getWhen = (draft: IdeaDraft, dayCount: number) => {
  const days = draft.suggestedDays.filter((day) => day >= 0 && day < dayCount);
  return [
    days.length === 0 ? null : `Day ${days.map((day) => day + 1).join(', ')}`,
    draft.suggestedTimeBlocks.length === 0
      ? null
      : draft.suggestedTimeBlocks
          .map((block) => TIME_BLOCK_LABELS[block])
          .join(' / '),
  ]
    .filter(Boolean)
    .join(' · ');
};

interface IdeaDropFieldProps {
  trip: TripSpace;
  currentUserId: string;
  canAdd: boolean;
  /** The group the Ideas section has open, or null for All. */
  ideaType: IdeaType | null;
  onAddByHand: () => void;
}

interface Override {
  isChecked?: boolean;
  title?: string;
  ideaType?: IdeaType;
}

interface IdeaView {
  draft: IdeaDraft;
  title: string;
  ideaType: IdeaType;
  isDuplicate: boolean;
  isChecked: boolean;
}

function LinkRow({ link, isEnabled }: { link: string; isEnabled: boolean }) {
  const preview = useLinkPreview(link, {
    getQueryOptions: ideaPageQuery,
    isEnabled,
  });
  return preview ? <LinkPreviewCard preview={preview} /> : null;
}

function IdeaDropField({
  trip,
  currentUserId,
  canAdd,
  ideaType,
  onAddByHand,
}: IdeaDropFieldProps) {
  const dispatch = useAppDispatch();
  const { addToast } = useToast();
  const ideas = useAppSelector((state) => selectSortedIdeas(state, trip.id));
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [text, setText] = useState('');
  const [isSeparate, setIsSeparate] = useState(false);
  const [overrides, setOverrides] = useState<Record<string, Override>>({});
  const [isSaving, setIsSaving] = useState(false);
  const isSavingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [rawError, setRawError] = useState<string | null>(null);
  const isShort = useIsShortScreen(SHORT_SCREEN_MAX_HEIGHT);
  useGrowingTextarea(
    fieldRef,
    text,
    isShort ? SHORT_FIELD_MAX_LINES : FIELD_MAX_LINES,
  );
  const settledText = useDebouncedValue(text, DEBOUNCE_MS.linkDetection);
  const lang = useMemo(() => navigator.language || 'en-US', []);
  const dictation = useDictation({
    lang,
    identity: VOICE_IDENTITY,
    cloudListening: null,
    getNameHints: () =>
      buildNameHints(
        ideas.map((idea) => ({ text: idea.title, rank: 0, weight: 1 })),
        { exclude: (name) => name.includes('@') },
      ),
    onWords: (spoken) => {
      const next = appendDictated(text, spoken, MAX_TEXT_LENGTH);
      setText(next.text);
      return next.isCut;
    },
  });

  const context = useMemo(
    () => ({
      startDate: trip.startDate,
      dayCount: getDayCount(trip.startDate, trip.endDate),
      todayIndex: null,
      defaultDayIndex: 0,
      existingTitles: ideas.map((idea) => idea.title),
      isSeparate,
    }),
    [trip.startDate, trip.endDate, ideas, isSeparate],
  );
  const drafts = useMemo(() => readIdeaDrop(text, context), [text, context]);
  const settledLinks = useMemo(
    () =>
      Array.from(
        new Set(
          readIdeaDrop(settledText, context).flatMap((draft) =>
            draft.link !== null && toWebLink(draft.link) !== null
              ? [toWebLink(draft.link) as string]
              : [],
          ),
        ),
      ).slice(0, PREVIEW_LIMIT),
    [settledText, context],
  );
  const pages = useQueries({
    queries: settledLinks.map((url) => ({
      ...ideaPageQuery(url),
      enabled: isOpen,
    })),
  });
  const pageTitles = new Map(
    settledLinks.map((url, index) => [
      url,
      pages[index]?.data?.title?.trim().slice(0, 120) || null,
    ]),
  );

  const views: IdeaView[] = drafts.map((draft) => {
    const webLink = draft.link === null ? null : toWebLink(draft.link);
    const previewTitle =
      webLink === null ? null : (pageTitles.get(webLink) ?? null);
    const override = overrides[draft.key];
    const title = (
      override?.title ??
      (draft.title || previewTitle || '')
    ).trim();
    const isDuplicate = isTitleTaken(
      title,
      ideas.map((idea) => idea.title),
    );
    return {
      draft,
      title,
      ideaType: draft.isStay
        ? 'STAY'
        : (override?.ideaType ??
          (draft.ideaType === 'RESTAURANT' ||
          (draft.title === '' &&
            previewTitle !== null &&
            readsAsFood(previewTitle))
            ? 'RESTAURANT'
            : 'ACTIVITY')),
      isDuplicate,
      isChecked: override?.isChecked ?? !isDuplicate,
    };
  });
  const picked = views.filter((view) => view.isChecked);
  const isCut = splitIdeaLines(text).length > IDEA_DROP_LIMIT;
  const linkOrdinals = new Map(
    drafts
      .filter((draft) => draft.link !== null)
      .map((draft, index) => [draft.key, index]),
  );
  const canAddPicked =
    picked.length > 0 && picked.every((view) => view.title !== '');

  const setOverride = (key: string, patch: Override) =>
    setOverrides((current) => ({
      ...current,
      [key]: { ...current[key], ...patch },
    }));

  const clear = () => {
    setText('');
    setOverrides({});
    setIsSeparate(false);
    setError(null);
    setRawError(null);
  };

  const close = () => {
    dictation.cancel();
    setIsOpen(false);
  };

  const undo = async (created: TripIdea[]) => {
    const results = await Promise.allSettled(
      created.map((idea) =>
        dispatch(deleteIdea({ uid: currentUserId, trip, idea })).unwrap(),
      ),
    );
    const failed = results.filter((result) => result.status === 'rejected');
    if (failed.length > 0) {
      addToast({
        title:
          failed.length === created.length
            ? 'Unable to undo that'
            : `Undid ${created.length - failed.length} of ${created.length}`,
        description: getErrorMessage(
          (failed[0] as PromiseRejectedResult).reason,
          'Someone may have changed it already.',
        ),
        type: 'error',
      });
    }
  };

  const getAddedTitle = (created: TripIdea[]) => {
    const types = new Set(created.map((idea) => idea.ideaType));
    const [only] = created;
    if (types.size === 1 && ideaType !== null && only.ideaType !== ideaType)
      return `Added to ${GROUP_TOAST_LABELS[only.ideaType]}`;
    return created.length === 1
      ? `Added ${only.title}`
      : `Added ${created.length} ideas`;
  };

  const handleAdd = async () => {
    if (!canAddPicked || isSavingRef.current) return;
    isSavingRef.current = true;
    setIsSaving(true);
    setError(null);
    setRawError(null);
    const results = await Promise.allSettled(
      picked.map((view) => {
        const shared = {
          suggestedDays: view.draft.suggestedDays,
          suggestedTimeBlocks: view.draft.suggestedTimeBlocks,
        };
        const isStay = view.ideaType === 'STAY';
        return dispatch(
          createIdea({
            uid: currentUserId,
            trip,
            ideaType: view.ideaType,
            title: view.title,
            linkUrl: view.draft.link,
            notes: view.draft.notes,
            ideaDetails: isStay
              ? null
              : view.ideaType === 'RESTAURANT'
                ? { ...shared, cuisines: [] }
                : { ...shared, settings: [] },
            stay: isStay ? emptyStay(view.draft.link) : null,
          }),
        ).unwrap();
      }),
    );
    isSavingRef.current = false;
    setIsSaving(false);
    const created = results.flatMap((result) =>
      result.status === 'fulfilled' ? [result.value] : [],
    );
    const failure = results.find(
      (result): result is PromiseRejectedResult => result.status === 'rejected',
    );
    if (created.length > 0) {
      addToast({
        title: getAddedTitle(created),
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: { label: 'Undo', onClick: () => void undo(created) },
      });
    }
    if (failure) {
      const reason = getErrorMessage(failure.reason, 'Please try again.');
      setRawError(
        failure.reason instanceof Error
          ? `${failure.reason.name}: ${failure.reason.message}`
          : String(failure.reason),
      );
      setError(
        created.length === 0
          ? `Couldn't add that. ${reason}`
          : `Added ${created.length} of ${picked.length}. ${reason}`,
      );
      if (created.length > 0)
        setOverrides((current) => ({
          ...current,
          ...Object.fromEntries(
            picked
              .filter((_, index) => results[index].status === 'fulfilled')
              .map((view) => [
                view.draft.key,
                { ...current[view.draft.key], isChecked: false },
              ]),
          ),
        }));
      return;
    }
    clear();
    close();
  };

  if (!canAdd) return null;

  const hasNote = views.length === 1 && views[0].draft.hasNote;
  const dayCount = getDayCount(trip.startDate, trip.endDate);
  const footer = (
    <ModalFooterActions
      rightActions={
        <Button
          type='button'
          disabled={!canAddPicked}
          loading={isSaving}
          onClick={() => void handleAdd()}
        >
          {picked.length === 1 ? 'Add 1 idea' : `Add ${picked.length} ideas`}
        </Button>
      }
    />
  );

  return (
    <>
      <div className='flex items-center gap-2'>
        <Button
          type='button'
          variant='base'
          rounded='full'
          className={join(
            FIELD_CLASS,
            text.trim() === '' && 'text-muted-foreground',
          )}
          aria-label='Drop an idea'
          onClick={() => setIsOpen(true)}
        >
          <Lightbulb className='h-4 w-4 shrink-0' aria-hidden='true' />
          <span className='truncate'>
            {text.trim() === '' ? getTriggerText(ideaType) : text}
          </span>
        </Button>
        <Button
          type='button'
          variant='base'
          rounded='full'
          className='border-border bg-background h-12 w-12 shrink-0 border p-0'
          aria-label='Add by hand'
          onClick={onAddByHand}
        >
          <Plus className='h-5 w-5' aria-hidden='true' />
        </Button>
      </div>
      <FormSheet isOpen={isOpen} onClose={close} title='Drop ideas'>
        <div
          className={join(
            'space-y-3',
            isShort
              ? '[&_textarea]:min-h-[3.75rem]'
              : '[&_textarea]:min-h-[5.5rem]',
          )}
        >
          <DictationField
            dictation={dictation}
            value={text}
            onChange={(value) => {
              setError(null);
              setRawError(null);
              setText(value);
            }}
            onSend={() => void handleAdd()}
            fieldRef={fieldRef}
            placeholder={getPlaceholder(ideaType)}
            ariaLabel='Drop an idea'
            maxLength={MAX_TEXT_LENGTH}
            isBusy={isSaving}
            canSend={canAddPicked}
            copy={{
              ...DICTATION_COPY,
              sendLabel:
                picked.length === 1
                  ? 'Add 1 idea'
                  : `Add ${picked.length} ideas`,
            }}
          />
          {dictation.needsMicrophone && (
            <MicrophoneAccess onAllowed={dictation.clearNeedsMicrophone} />
          )}
          <div className='flex items-start justify-between gap-2'>
            <p className='text-muted-foreground text-xs text-balance'>
              Read on your device, no AI: names, links, or a few lines
            </p>
            {text !== '' && (
              <Button
                type='button'
                variant='tertiary'
                size='sm'
                className="relative h-7 shrink-0 gap-1 px-2 text-xs before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-['']"
                aria-label='Clear'
                onClick={clear}
              >
                <X className='h-3.5 w-3.5' aria-hidden='true' />
                Clear
              </Button>
            )}
          </div>
          {error !== null && (
            <div className='space-y-1'>
              <p role='alert' className='text-destructive text-sm'>
                {error}
              </p>
              {rawError !== null && <DebugDetails message={rawError} />}
            </div>
          )}
          {hasNote && (
            <div className='flex flex-wrap items-center gap-2'>
              <p className='text-sm'>1 idea with a note</p>
              <Button
                type='button'
                variant='outline'
                size='sm'
                className='h-7 rounded-full px-2.5 text-xs'
                onClick={() => setIsSeparate(true)}
              >
                Make these separate ideas
              </Button>
            </div>
          )}
          {isCut && (
            <p className='text-muted-foreground text-xs' role='status'>
              Only the first {IDEA_DROP_LIMIT} lines are read. Add these, then
              drop the rest.
            </p>
          )}
          {views.length > 0 && (
            <ul className='space-y-2' aria-label='What will be added'>
              {views.map((view, index) => {
                const { draft } = view;
                const host = draft.link ? getHost(draft.link) : null;
                const isStay = view.ideaType === 'STAY';
                const meta = [
                  isStay ? null : getWhen(draft, dayCount),
                  isStay
                    ? getListingSite(draft.link)
                    : view.title === ''
                      ? null
                      : host,
                  view.isDuplicate ? 'Already in Ideas' : null,
                ]
                  .filter(Boolean)
                  .join(' · ');
                return (
                  <li
                    key={index}
                    className='bg-muted/40 cursor-pointer space-y-2 rounded-lg px-3 py-2'
                    onClick={() =>
                      setOverride(draft.key, { isChecked: !view.isChecked })
                    }
                  >
                    <div className='flex items-start gap-3'>
                      <span onClick={(event) => event.stopPropagation()}>
                        <AppCheckbox
                          className="relative mt-0.5 before:absolute before:-inset-2.5 before:content-['']"
                          checked={view.isChecked}
                          aria-label={`Add ${view.title || 'this idea'}`}
                          onCheckedChange={(checked) =>
                            setOverride(draft.key, { isChecked: checked })
                          }
                        />
                      </span>
                      <div className='min-w-0 flex-1 space-y-0.5'>
                        <p className='text-sm font-medium break-words'>
                          {view.title || host || ''}
                        </p>
                        <div className='text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-xs break-words'>
                          {isStay ? (
                            <span>
                              {meta
                                ? `${GROUP_LABELS.STAY} ·`
                                : GROUP_LABELS.STAY}
                            </span>
                          ) : (
                            <Button
                              type='button'
                              variant='base'
                              size='sm'
                              className={PILL_CLASS}
                              aria-label={`Change group, now ${GROUP_LABELS[view.ideaType]}`}
                              onClick={(event) => {
                                event.stopPropagation();
                                setOverride(draft.key, {
                                  ideaType:
                                    view.ideaType === 'RESTAURANT'
                                      ? 'ACTIVITY'
                                      : 'RESTAURANT',
                                });
                              }}
                            >
                              {GROUP_LABELS[view.ideaType]}
                            </Button>
                          )}
                          {meta !== '' && <span>{meta}</span>}
                        </div>
                        {draft.notes !== null && (
                          <p className='text-muted-foreground line-clamp-2 text-xs break-words'>
                            {draft.notes}
                          </p>
                        )}
                      </div>
                    </div>
                    {draft.link !== null && (
                      <LinkRow
                        link={draft.link}
                        isEnabled={
                          (linkOrdinals.get(draft.key) ?? PREVIEW_LIMIT) <
                          PREVIEW_LIMIT
                        }
                      />
                    )}
                    {view.title === '' && (
                      <div onClick={(event) => event.stopPropagation()}>
                        <Input
                          aria-label="What's it called?"
                          placeholder="What's it called?"
                          value={overrides[draft.key]?.title ?? ''}
                          onChange={(event) =>
                            setOverride(draft.key, {
                              title: event.target.value,
                              isChecked: true,
                            })
                          }
                        />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {footer}
        </div>
      </FormSheet>
    </>
  );
}

export default IdeaDropField;
