import {
  getDatabase,
  onValue,
  push,
  ref,
  serverTimestamp,
  update,
} from '@react-native-firebase/database';

import {
  type CirclePlace,
  editLeftPlaceWrites,
  type OwnPlace,
  type PlaceFields,
  readCirclePlaces,
  readOwnPlaces,
  readQuiet,
  removePlaceWrites,
  savePlaceWrites,
} from '@/places/placeModel';

// Places: each person's own at `waybi/userPlaces/{uid}`, one copy per circle they add it to at
// `waybi/circlePlaces/{cid}`, and each member's "People can hear when I'm here" switches at `waybi/placeQuiet/{uid}`.
// Every change goes in one multi-path update, so the copies never disagree; the database rules decide every read.

type Unsubscribe = () => void;

function watch<T>(
  path: string,
  read: (value: unknown) => T,
  onChange: (value: T) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onValue(
    ref(getDatabase(), path),
    (snapshot) => onChange(read(snapshot.val())),
    onError,
  );
}

/** The signed-in person's own places, each with the circles it is in. */
export const watchMyPlaces = (
  uid: string,
  onChange: (places: OwnPlace[]) => void,
  onError: (error: Error) => void,
) => watch(`waybi/userPlaces/${uid}`, readOwnPlaces, onChange, onError);

/** A circle's places; readable by its members only. */
export const watchCirclePlaces = (
  cid: string,
  onChange: (places: CirclePlace[]) => void,
  onError: (error: Error) => void,
) =>
  watch(
    `waybi/circlePlaces/${cid}`,
    (value) => readCirclePlaces(cid, value),
    onChange,
    onError,
  );

/** The circle places the signed-in person turned "People can hear when I'm here" off for, by circle. */
export const watchMyQuietPlaces = (
  uid: string,
  onChange: (quiet: Record<string, string[]>) => void,
  onError: (error: Error) => void,
) => watch(`waybi/placeQuiet/${uid}`, readQuiet, onChange, onError);

const send = (writes: Record<string, unknown>) =>
  update(ref(getDatabase(), 'waybi'), writes);

/** A new id for a place. */
export function newPlaceId(): string {
  const pid = push(ref(getDatabase(), 'waybi/userPlaces')).key;
  if (!pid) throw new Error('The database gave no id for a new place');
  return pid;
}

/** Saves one of the signed-in person's places and puts it in exactly `circlesAfter`. */
export const savePlace = (input: {
  uid: string;
  pid: string;
  fields: PlaceFields;
  circlesBefore: string[];
  circlesAfter: string[];
  myCircleIds: string[];
  circlesWithCopy: string[];
  addedByName: string;
  isNew: boolean;
}) => send(savePlaceWrites({ ...input, stamp: serverTimestamp() }));

/** Deletes one of the signed-in person's places from everywhere it is. */
export const removePlace = (
  uid: string,
  pid: string,
  circleIds: string[],
  myCircleIds: string[],
) => send(removePlaceWrites(uid, pid, circleIds, myCircleIds));

/** Changes a place its maker left with a circle (the rules allow it once the maker is no longer a member). */
export const changeLeftPlace = (
  uid: string,
  cid: string,
  pid: string,
  fields: PlaceFields,
) => send(editLeftPlaceWrites(uid, cid, pid, fields, serverTimestamp()));

/** Removes a place its maker left with a circle, for everyone there. */
export const removeLeftPlace = (cid: string, pid: string) =>
  send({ [`circlePlaces/${cid}/${pid}`]: null });

/** The person's own "People can hear when I'm here" switch for one circle place; on unless they turn it off. */
export const setHeardHere = (
  uid: string,
  cid: string,
  pid: string,
  isHeard: boolean,
) => send({ [`placeQuiet/${uid}/${cid}/${pid}`]: isHeard ? null : true });
