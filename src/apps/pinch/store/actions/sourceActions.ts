import { createAsyncThunk } from '@reduxjs/toolkit';
import { doc, updateDoc, writeBatch } from 'firebase/firestore';

import { db } from '@/lib/firebase/config';
import { deleteFile, uploadFile } from '@/lib/firebase/storage';
import type { RootState } from '@/store';
import { generateUuid } from '@/utils';
import { getErrorMessage } from '@/utils/errorUtils';
import { compressImageForUse } from '@/utils/imageCompression';
import {
  MAX_SOURCE_LABEL_LENGTH,
  SOURCE_BATCH_SIZE,
} from '@apps/pinch/constants';
import { savePinchSettings } from '@apps/pinch/store/actions/pinchSettingsActions';
import {
  selectOutsideChanges,
  selectSourcesById,
  selectTweakTracking,
} from '@apps/pinch/store/selectors';
import type { Source } from '@apps/pinch/types';
import { getOutsideTweak } from '@apps/pinch/utils/notes';
import {
  getSourceRemovedLine,
  getSourceSetLine,
} from '@apps/pinch/utils/recipeChanges';
import {
  findSourceByLabel,
  getAssistantRecipes,
} from '@apps/pinch/utils/sources';

const sourceDoc = (uid: string, id: string) =>
  doc(db, 'apps', 'pinch', 'kitchens', uid, 'sources', id);

export const getSourcePicturePath = (uid: string, sourceId: string) =>
  `apps/pinch/kitchens/${uid}/sources/${sourceId}/picture.webp`;

const UNREADABLE_IMAGE =
  "That picture's format can't be opened here. Try a JPG or PNG.";

const recipeDoc = (uid: string, id: string) =>
  doc(db, 'apps', 'pinch', 'kitchens', uid, 'recipes', id);

const noteDoc = (uid: string, id: string) =>
  doc(db, 'apps', 'pinch', 'kitchens', uid, 'notes', id);

const isValidLabel = (label: string) =>
  label !== '' && label.length <= MAX_SOURCE_LABEL_LENGTH;

const BAD_LABEL = `A source's name needs 1 to ${MAX_SOURCE_LABEL_LENGTH} characters.`;

interface RenameSourceInput {
  uid: string;
  id: string;
  label: string;
}

export const renameSource = createAsyncThunk<
  string,
  RenameSourceInput,
  { state: RootState; rejectValue: string }
>(
  'pinch/sources/rename',
  async ({ uid, id, label }, { getState, rejectWithValue }) => {
    const trimmed = label.trim();
    if (!isValidLabel(trimmed)) {
      return rejectWithValue(BAD_LABEL);
    }

    const { items } = getState().pinch.sources;
    const existing = items.find((source) => source.id === id);
    if (!existing) {
      return rejectWithValue(
        'This source is gone, so there is nothing to save.',
      );
    }
    const duplicate = findSourceByLabel(items, trimmed, id);
    if (duplicate) {
      return rejectWithValue(
        `You already have a source called “${duplicate.label}”.`,
      );
    }
    if (existing.label === trimmed) {
      return id;
    }

    try {
      await updateDoc(sourceDoc(uid, id), {
        label: trimmed,
        updatedAt: Date.now(),
      });
    } catch (error) {
      return rejectWithValue(
        getErrorMessage(error, 'Unable to save this source.'),
      );
    }

    return id;
  },
);

interface SetSourcePictureInput {
  uid: string;
  id: string;
  /** A new picture to upload; null takes the person's own picture off, so the automatic one returns. */
  imageFile: File | null;
}

export const setSourcePicture = createAsyncThunk<
  string,
  SetSourcePictureInput,
  { state: RootState; rejectValue: string }
>(
  'pinch/sources/setPicture',
  async ({ uid, id, imageFile }, { getState, rejectWithValue }) => {
    const existing = selectSourcesById(getState()).get(id);
    if (!existing) {
      return rejectWithValue(
        'This source is gone, so there is nothing to save.',
      );
    }
    const path = getSourcePicturePath(uid, id);

    try {
      if (imageFile) {
        const image = await compressImageForUse(imageFile, 'thumbnail');
        if (image === null) {
          throw new Error(UNREADABLE_IMAGE);
        }
        await uploadFile(path, image);
      }
      await updateDoc(sourceDoc(uid, id), {
        imagePath: imageFile ? path : null,
        updatedAt: Date.now(),
      });
    } catch (error) {
      if (imageFile && existing.imagePath !== path) {
        await deleteFile(path).catch((deleteError) =>
          console.warn('Pinch source picture cleanup failed', deleteError),
        );
      }
      return rejectWithValue(
        getErrorMessage(error, 'Unable to save this picture.'),
      );
    }

    if (!imageFile && existing.imagePath) {
      await deleteFile(existing.imagePath).catch((deleteError) =>
        console.warn('Pinch old source picture cleanup failed', deleteError),
      );
    }

    return id;
  },
);

interface RemoveSourceInput {
  uid: string;
  id: string;
}

/** Deletes the source and clears it from every loaded recipe that names it, in batches under the write limit. A recipe's `updatedAt` is left alone because it versions the cover image; a recipe with cooks gets the change in its history, in the same batch. */
export const removeSource = createAsyncThunk<
  string,
  RemoveSourceInput,
  { state: RootState; rejectValue: string }
>(
  'pinch/sources/remove',
  async ({ uid, id }, { getState, rejectWithValue }) => {
    const now = Date.now();
    const source = selectSourcesById(getState()).get(id) ?? null;
    const label = source?.label ?? null;
    const targets = [
      { ref: sourceDoc(uid, id), isSource: true, note: null },
      ...getState()
        .pinch.recipes.items.filter((recipe) => recipe.sourceId === id)
        .map((recipe) => ({
          ref: recipeDoc(uid, recipe.id),
          isSource: false,
          note:
            selectTweakTracking(getState(), recipe.id) === 'on'
              ? getOutsideTweak({
                  id: generateUuid(),
                  recipeId: recipe.id,
                  changes: [getSourceRemovedLine(label)],
                  now,
                })
              : null,
        })),
    ];
    const groups = Array.from(
      { length: Math.ceil(targets.length / (SOURCE_BATCH_SIZE / 2)) },
      (_, index) =>
        targets.slice(
          index * (SOURCE_BATCH_SIZE / 2),
          (index + 1) * (SOURCE_BATCH_SIZE / 2),
        ),
    );

    try {
      await Promise.all(
        groups.map((group) => {
          const batch = writeBatch(db);
          group.forEach(({ ref, isSource, note }) => {
            if (isSource) {
              batch.delete(ref);
              return;
            }
            batch.update(ref, { sourceId: null });
            if (note) batch.set(noteDoc(uid, note.id), note);
          });
          return batch.commit();
        }),
      );
    } catch (error) {
      return rejectWithValue(
        getErrorMessage(error, 'Unable to delete this source.'),
      );
    }

    if (source?.imagePath) {
      await deleteFile(source.imagePath).catch((deleteError) =>
        console.warn('Pinch source picture cleanup failed', deleteError),
      );
    }

    return id;
  },
);

interface SaveSourceChannelInput {
  uid: string;
  id: string;
  /** The channel's https picture, or null when none was found. */
  imageUrl: string | null;
}

/** Keeps a video channel's picture (or that there is none) once looked up. `updatedAt` is left alone: it versions the person's own picture. */
export const saveSourceChannel = createAsyncThunk<
  void,
  SaveSourceChannelInput,
  { rejectValue: string }
>(
  'pinch/sources/saveChannel',
  async ({ uid, id, imageUrl }, { rejectWithValue }) => {
    try {
      await updateDoc(sourceDoc(uid, id), {
        channelImageUrl: imageUrl,
        channelCheckedAt: Date.now(),
      });
    } catch (error) {
      return rejectWithValue(
        getErrorMessage(error, 'Unable to save this channel.'),
      );
    }
  },
);

const toShortHash = (text: string) =>
  Array.from(text)
    .reduce(
      (hash, char) => Math.imul(hash ^ char.codePointAt(0)!, 16777619) >>> 0,
      2166136261,
    )
    .toString(36);

const getAssistantSourceId = (name: string) => {
  const key = name.trim().toLowerCase();
  const slug = key
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  return `assistant-${slug === '' ? '' : `${slug}-`}${toShortHash(key)}`;
};

/** Gives each recipe an outside assistant added (within the changes kept) that has no source that assistant as its source, one batch, then records in the person's settings that this ran, so a source they delete later is not made again. Ids are fixed by name and recipe, so two devices running it at once write the same documents. */
export const fillAssistantSources = createAsyncThunk<
  void,
  string,
  { state: RootState; rejectValue: string }
>(
  'pinch/sources/fillAssistant',
  async (uid, { getState, dispatch, rejectWithValue }) => {
    const state = getState();
    const now = Date.now();
    const entries = getAssistantRecipes(
      selectOutsideChanges(state),
      state.pinch.recipes.items,
    );
    const sources = entries.reduce<Source[]>((acc, { name }) => {
      if (findSourceByLabel([...state.pinch.sources.items, ...acc], name)) {
        return acc;
      }
      return [
        ...acc,
        {
          id: getAssistantSourceId(name),
          label: name,
          imagePath: null,
          channelImageUrl: null,
          channelCheckedAt: null,
          createdAt: now,
          updatedAt: now,
        },
      ];
    }, []);
    const allSources = [...state.pinch.sources.items, ...sources];

    try {
      if (entries.length > 0) {
        const batch = writeBatch(db);
        sources.forEach((source) =>
          batch.set(sourceDoc(uid, source.id), source),
        );
        entries.forEach(({ recipeId, name }) => {
          const source = findSourceByLabel(allSources, name);
          if (!source) return;
          batch.update(recipeDoc(uid, recipeId), { sourceId: source.id });
          if (selectTweakTracking(state, recipeId) === 'on') {
            const note = getOutsideTweak({
              id: `source-fill-${recipeId}`,
              recipeId,
              changes: [getSourceSetLine(source.label)],
              now,
            });
            batch.set(noteDoc(uid, note.id), {
              ...note,
              by: { kind: 'assistant', name },
            });
          }
        });
        await batch.commit();
      }
    } catch (error) {
      return rejectWithValue(
        getErrorMessage(error, 'Unable to fill in where recipes came from.'),
      );
    }

    await dispatch(
      savePinchSettings({ uid, patch: { assistantSourcesFilledAt: now } }),
    );
  },
);
