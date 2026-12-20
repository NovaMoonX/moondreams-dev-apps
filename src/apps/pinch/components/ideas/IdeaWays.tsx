import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';

import {
  Button,
  Form,
  FormFactories,
  Input,
} from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import FallbackImage from '@/components/FallbackImage';
import Field, { COMPACT_INPUT_CLASS } from '@/components/forms/Field';
import IntroCard from '@/components/IntroCard';
import ModalFooterActions from '@/components/ModalFooterActions';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useLinkLookup } from '@/hooks/useLinkPreview';
import { useAppDispatch, useAppSelector } from '@/store';
import { generateUuid } from '@/utils';
import { getErrorMessage } from '@/utils/errorUtils';
import { blockEnterSubmit } from '@/utils/formKeyUtils';
import {
  getWebLinkHost,
  hasSeveralWebLinks,
  toWebLink,
} from '@/utils/urlUtils';
import IdeaNoteField from '@apps/pinch/components/ideas/IdeaNoteField';
import IdeaPhotosField from '@apps/pinch/components/ideas/IdeaPhotosField';
import { IDEA_KIND_EMOJIS, MAX_IDEA_TITLE_LENGTH } from '@apps/pinch/constants';
import { useIdeaPhotos } from '@apps/pinch/hooks/useIdeaPhotos';
import { ideaPageQueryOptions } from '@apps/pinch/queries/ideaPageQueries';
import { trackIdeaSave } from '@apps/pinch/hooks/useIdeaSaving';
import {
  createIdea,
  getNewIdeaProblem,
  type IdeaDraft,
} from '@apps/pinch/store/actions/ideaActions';
import { selectIdeas } from '@apps/pinch/store/selectors';
import { canFocusFieldOnOpen } from '@/utils/focusUtils';
import {
  clipIdeaTitle,
  findIdeaByUrl,
  toIdeaUrl,
} from '@apps/pinch/utils/ideas';

const { custom } = FormFactories;

interface WayProps {
  uid: string;
  onClose: () => void;
  /** Called with the saved idea's title. */
  onSaved: (title: string) => void;
  /** Filled with the way's guarded close, for the host sheet's own close. */
  closeRef?: RefObject<(() => void) | null>;
  onBack?: () => void;
  /** Filled with the way's guarded Back, for the host's Back link. */
  backRef?: RefObject<(() => void) | null>;
}

function useWayGuard(
  isDirty: boolean,
  { onClose, closeRef, onBack, backRef }: WayProps,
) {
  useDiscardGuard({ isDirty, onClose: onBack ?? onClose, closeRef: backRef });
  return useDiscardGuard({ isDirty, onClose, closeRef });
}

const getShownTitle = (draft: IdeaDraft) =>
  clipIdeaTitle(draft.title) ||
  clipIdeaTitle(getWebLinkHost(toIdeaUrl(draft.url ?? '') ?? '') ?? '');

function useCreateIdea(uid: string, onDone: (title: string) => void) {
  const dispatch = useAppDispatch();
  const { addToast } = useToast();
  const ideas = useAppSelector((state) => state.pinch.ideas);
  const isMountedRef = useRef(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const showSaveFailed = (saveError: unknown) =>
    addToast({
      title: "That idea didn't save",
      description: getErrorMessage(saveError, 'Unable to save this idea.'),
      type: 'error',
    });

  const submit = async (draft: IdeaDraft) => {
    setError(null);
    const problem = getNewIdeaProblem(draft, ideas);
    if (problem !== null) {
      setError(problem);
      return;
    }
    const title = getShownTitle(draft);

    if (draft.kind !== 'PHOTO') {
      const id = generateUuid();
      const saved = dispatch(createIdea({ uid, draft, id })).unwrap();
      trackIdeaSave(id, saved);
      saved.catch(showSaveFailed);
      onDone(title);
      return;
    }

    setIsSubmitting(true);
    try {
      await dispatch(createIdea({ uid, draft })).unwrap();
      onDone(title);
    } catch (submitError) {
      if (!isMountedRef.current) {
        showSaveFailed(submitError);
        return;
      }
      setError(getErrorMessage(submitError, 'Unable to save this idea.'));
      setIsSubmitting(false);
    }
  };

  return { submit, isSubmitting, error, clearError: () => setError(null) };
}

interface WayFooterProps {
  canSave: boolean;
  isSubmitting: boolean;
  note?: ReactNode;
  error: string | null;
  onCancel: () => void;
}

function WayFooter({
  canSave,
  isSubmitting,
  note,
  error,
  onCancel,
}: WayFooterProps) {
  return (
    <ModalFooterActions
      note={
        note ?? (error && <span className='text-destructive'>{error}</span>)
      }
      cancelAction={
        <Button type='button' variant='secondary' onClick={onCancel}>
          {isSubmitting ? 'Close' : 'Cancel'}
        </Button>
      }
      rightActions={
        <Button
          type='submit'
          formNoValidate
          loading={isSubmitting}
          disabled={isSubmitting || !canSave}
        >
          Save idea
        </Button>
      }
    />
  );
}

interface TitleFieldProps {
  label: string;
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
  isCompact?: boolean;
}

function TitleField({
  label,
  value,
  placeholder,
  onChange,
  isCompact = false,
}: TitleFieldProps) {
  return (
    <div onKeyDown={blockEnterSubmit}>
      <Field label={label} isCompact={isCompact}>
        {(id) => (
          <Input
            id={id}
            variant='outline'
            className={isCompact ? COMPACT_INPUT_CLASS : undefined}
            maxLength={MAX_IDEA_TITLE_LENGTH}
            placeholder={placeholder}
            value={value}
            onChange={(event) => onChange(event.target.value)}
          />
        )}
      </Field>
    </div>
  );
}

interface LinkWayProps extends WayProps {
  onOpenExisting?: (id: string) => void;
  initialUrl?: string;
}

export function IdeaLinkWay(props: LinkWayProps) {
  const { uid, onSaved, onOpenExisting, initialUrl = '' } = props;
  const ideas = useAppSelector(selectIdeas);
  const { submit, isSubmitting, error, clearError } = useCreateIdea(
    uid,
    onSaved,
  );
  const bodyRef = useRef<HTMLDivElement>(null);
  const [data, setData] = useState({ url: initialUrl, note: '' });
  const [typed, setTyped] = useState<{ link: string; title: string } | null>(
    null,
  );

  useEffect(() => {
    if (!canFocusFieldOnOpen()) return;
    const timer = window.setTimeout(
      () => bodyRef.current?.querySelector('input')?.focus(),
      50,
    );
    return () => window.clearTimeout(timer);
  }, []);

  const link = toIdeaUrl(data.url);
  const duplicate = link === null ? null : findIdeaByUrl(ideas, link);
  const { preview, isLooking, hasFailed, settledText } = useLinkLookup(
    data.url,
    {
      getQueryOptions: ideaPageQueryOptions,
      isEnabled: link !== null && duplicate === null,
    },
  );
  const host = link === null ? null : getWebLinkHost(link);
  const pageTitle = preview?.title ?? '';
  const siteName = preview?.siteName ?? host;
  const imageUrl = preview?.imageUrl ?? null;
  const title = typed && typed.link === link ? typed.title : pageTitle;
  const needsTitle = hasFailed || (preview !== null && pageTitle === '');
  const isInvalid =
    data.url.trim() !== '' && link === null && settledText === data.url;
  const requestClose = useWayGuard(
    data.url.trim() !== initialUrl.trim() ||
      data.note.trim() !== '' ||
      typed !== null,
    props,
  );
  const openingIdRef = useRef<string | null>(null);
  const requestOpenExisting = useDiscardGuard({
    isDirty: data.note.trim() !== '',
    onClose: () => {
      if (openingIdRef.current !== null) onOpenExisting?.(openingIdRef.current);
    },
  });

  const fields = [
    custom({
      name: 'url',
      label: '',
      renderComponent: (props) => (
        <div className='space-y-2' onKeyDown={blockEnterSubmit}>
          <Field label='Link'>
            {(id) => (
              <Input
                id={id}
                type='url'
                inputMode='url'
                variant='outline'
                autoCapitalize='none'
                autoCorrect='off'
                spellCheck={false}
                placeholder='Paste a link'
                value={String(props.value)}
                onChange={(event) => props.onValueChange(event.target.value)}
                onPaste={(event) => {
                  const pasted = event.clipboardData.getData('text');
                  if (!/\s/.test(pasted.trim())) return;
                  event.preventDefault();
                  props.onValueChange(
                    toWebLink(pasted) ?? pasted.trim().replace(/\s+/g, ' '),
                  );
                }}
              />
            )}
          </Field>
          {isInvalid && (
            <p className='text-destructive text-sm' role='status'>
              {hasSeveralWebLinks(data.url)
                ? 'That looks like more than one link. Paste one at a time.'
                : "That doesn't look like a web link. Paste the address from your browser."}
            </p>
          )}
        </div>
      ),
    }),
    custom({
      name: 'preview',
      label: '',
      renderComponent: () => {
        if (duplicate) {
          return (
            <div
              className='bg-accent border-border flex items-center justify-between gap-3 rounded-2xl border p-3'
              role='status'
            >
              <p className='min-w-0 text-sm'>
                That one's already in your ideas
              </p>
              {onOpenExisting && (
                <Button
                  type='button'
                  variant='secondary'
                  size='sm'
                  className='h-10 shrink-0'
                  onClick={() => {
                    openingIdRef.current = duplicate.id;
                    requestOpenExisting();
                  }}
                >
                  Open it
                </Button>
              )}
            </div>
          );
        }
        if (isLooking) {
          return (
            <p className='text-muted-foreground text-sm' role='status'>
              Looking up the page…
            </p>
          );
        }
        if (preview === null && !hasFailed) {
          return null;
        }
        return (
          <div className='space-y-2'>
            <div className='flex items-start gap-3'>
              <span
                className='bg-accent grid size-14 shrink-0 place-items-center overflow-hidden rounded-xl text-2xl'
                aria-hidden='true'
              >
                {imageUrl ? (
                  <FallbackImage
                    src={imageUrl}
                    alt=''
                    fallback={IDEA_KIND_EMOJIS.LINK}
                    className='size-full object-cover'
                  />
                ) : (
                  IDEA_KIND_EMOJIS.LINK
                )}
              </span>
              <div className='min-w-0 flex-1 space-y-1'>
                <TitleField
                  label={needsTitle ? 'Title' : 'Looks like'}
                  isCompact
                  value={title}
                  placeholder={host ?? ''}
                  onChange={(value) =>
                    setTyped({ link: link ?? '', title: value })
                  }
                />
                {preview && siteName && (
                  <p className='text-muted-foreground text-xs wrap-break-word'>
                    {siteName}
                  </p>
                )}
              </div>
            </div>
            {needsTitle && (
              <p className='text-muted-foreground text-sm' role='status'>
                {hasFailed
                  ? "Couldn't read that page. You can type your own title."
                  : "That page didn't give a title. You can type your own."}
              </p>
            )}
          </div>
        );
      },
    }),
    custom({
      name: 'note',
      label: '',
      renderComponent: (props) => (
        <IdeaNoteField
          value={String(props.value)}
          onChange={props.onValueChange}
        />
      ),
    }),
  ];

  const canSave = link !== null && duplicate === null && !isLooking;

  return (
    <div ref={bodyRef} className='space-y-4'>
      <p className='text-muted-foreground text-sm'>
        We fetch the page to find its title and picture. Nothing is saved from
        it except those.
      </p>
      <Form
        id='pinch-idea-link'
        form={fields}
        initialData={{ url: initialUrl, note: '' }}
        columns={1}
        onDataChange={(next) => {
          setData(next as typeof data);
          clearError();
        }}
        onSubmit={() => {
          if (!canSave) return;
          void submit({
            kind: 'LINK',
            title,
            note: data.note,
            url: data.url,
            siteName: preview ? siteName : null,
            imageUrl,
            photoFiles: [],
          });
        }}
        submitButton={
          <WayFooter
            canSave={canSave}
            isSubmitting={isSubmitting}
            note={
              isLooking
                ? 'Looking up the page. You can save in a moment.'
                : link === null
                  ? 'Paste a link to save.'
                  : undefined
            }
            error={error}
            onCancel={requestClose}
          />
        }
      />
    </div>
  );
}

export function IdeaPhotoWay(props: WayProps) {
  const { uid, onSaved } = props;
  const { submit, isSubmitting, error, clearError } = useCreateIdea(
    uid,
    onSaved,
  );
  const upload = useIdeaPhotos();
  const [data, setData] = useState({ title: '', note: '' });

  const title = data.title.trim();
  const canSave =
    upload.photos.length > 0 && !upload.isPreparing && title !== '';
  const requestClose = useWayGuard(
    !isSubmitting &&
      (upload.photos.length > 0 || title !== '' || data.note.trim() !== ''),
    props,
  );

  const fields = [
    custom({
      name: 'photo',
      label: '',
      renderComponent: () => (
        <IdeaPhotosField
          photos={upload.photos}
          error={upload.error}
          isPreparing={upload.isPreparing}
          onAdd={(files) => {
            clearError();
            upload.add(files);
          }}
          onClear={upload.clear}
        />
      ),
    }),
    custom({
      name: 'title',
      label: '',
      renderComponent: (props) => (
        <TitleField
          label='Title'
          placeholder='What is it?'
          value={String(props.value)}
          onChange={props.onValueChange}
        />
      ),
    }),
    custom({
      name: 'note',
      label: '',
      renderComponent: (props) => (
        <IdeaNoteField
          value={String(props.value)}
          onChange={props.onValueChange}
        />
      ),
    }),
  ];

  return (
    <div className='space-y-4'>
      <Form
        id='pinch-idea-photo'
        form={fields}
        initialData={{ title: '', note: '' }}
        columns={1}
        onDataChange={(next) => {
          setData(next as typeof data);
          clearError();
        }}
        onSubmit={async () => {
          if (!canSave) return;
          const photoFiles = await upload.readyFiles();
          if (photoFiles.length === 0) return;
          void submit({
            kind: 'PHOTO',
            title,
            note: data.note,
            url: null,
            siteName: null,
            imageUrl: null,
            photoFiles,
          });
        }}
        submitButton={
          <WayFooter
            canSave={canSave}
            isSubmitting={isSubmitting}
            error={error}
            note={
              isSubmitting
                ? 'Uploading the pictures. You can close this; it finishes on its own.'
                : upload.photos.length > 0 && title === ''
                  ? 'Give it a title to save.'
                  : null
            }
            onCancel={requestClose}
          />
        }
      />
    </div>
  );
}

interface TextWayProps extends WayProps {
  initialTitle?: string;
  initialNote?: string;
}

export function IdeaTextWay(props: TextWayProps) {
  const { uid, onSaved, initialTitle = '', initialNote = '' } = props;
  const { submit, isSubmitting, error, clearError } = useCreateIdea(
    uid,
    onSaved,
  );
  const bodyRef = useRef<HTMLDivElement>(null);
  const [data, setData] = useState({
    title: initialTitle,
    note: initialNote,
  });

  useEffect(() => {
    if (!canFocusFieldOnOpen()) return;
    const timer = window.setTimeout(
      () => bodyRef.current?.querySelector('input')?.focus(),
      50,
    );
    return () => window.clearTimeout(timer);
  }, []);

  const title = data.title.trim();
  const canSave = title !== '';
  const requestClose = useWayGuard(
    title !== initialTitle.trim() || data.note.trim() !== initialNote.trim(),
    props,
  );

  const fields = [
    custom({
      name: 'title',
      label: '',
      renderComponent: (props) => (
        <TitleField
          label='Title'
          placeholder="Something like Mom's lemon bars"
          value={String(props.value)}
          onChange={props.onValueChange}
        />
      ),
    }),
    custom({
      name: 'note',
      label: '',
      renderComponent: (props) => (
        <IdeaNoteField
          isOpen
          value={String(props.value)}
          onChange={props.onValueChange}
        />
      ),
    }),
  ];

  return (
    <div ref={bodyRef} className='space-y-4'>
      <IntroCard
        icon={IDEA_KIND_EMOJIS.TEXT}
        lead='Jot it down now, cook it later.'
      />
      <Form
        id='pinch-idea-text'
        form={fields}
        initialData={{ title: initialTitle, note: initialNote }}
        columns={1}
        onDataChange={(next) => {
          setData(next as typeof data);
          clearError();
        }}
        onSubmit={() => {
          if (!canSave) return;
          void submit({
            kind: 'TEXT',
            title,
            note: data.note,
            url: null,
            siteName: null,
            imageUrl: null,
            photoFiles: [],
          });
        }}
        submitButton={
          <WayFooter
            canSave={canSave}
            isSubmitting={isSubmitting}
            error={error}
            note={title === '' ? 'Write a few words to save.' : null}
            onCancel={requestClose}
          />
        }
      />
    </div>
  );
}
