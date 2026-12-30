import { Button, Screen } from '@moondreams/native-ui';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { ChevronDown } from 'lucide-react-native';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { NewHereCard, PlaceNowCard } from '@/alerts/PlaceNowCard';
import { ALERT_COLUMN, AlertBell, AlertPerson, Card, CircleHeading, Note, RowLine } from '@/alerts/AlertParts';
import { useAuth } from '@/auth/AuthProvider';
import { asSeen } from '@/blocks/blockModel';
import { Copy, goBack, GroupHeading, PageHeader, useAndroidBack } from '@/circles/parts';
import { setAlertChoice, useAlertChoices, useMyCircles, useMinuteClock, useNotificationsAllowed } from '@/data/alerts';
import {
  type AlertKind,
  addedByLine,
  type AlertPlace,
  alertsFor,
  chipLabel,
  isIn,
  newHere,
  ownerLine,
  placeGroups,
  placeNow,
  placesHeading,
  quietLine,
  quietSaidAtTop,
  saysWhyQuiet,
  toggled,
  withoutPlace,
  withPlaceNow,
} from '@/data/alertsModel';
import { useGrants } from '@/data/grants';
import { watchMyPlaces } from '@/data/places';
import { useShowError } from '@/debug/DebugDetails';
import { readSomewhereNew } from '@/person/bellModel';
import type { OwnPlace } from '@/places/placeModel';

/** Places shown before "Show N more places", as the board draws three. */
const FIRST_PLACES = 3;

// Alerts for you about one person (MVP 16, boards AlertsFor and DarkAlertsFor): for each place of the circles you
// share with them, whether you get a message when they get there and when they leave. Only the places of shared
// circles are listed: the rules keep a person's own places to themselves. Opened from the bell on their page, it starts
// with the place they're at now (`at` and `seen`, src/person/bellModel.ts; Nova, Dec 29: "we should consider their
// intent"), or with where they are and **Add this place** when it isn't one yet; opened any other way, or once that isn't theirs to see, it's the plain list.
export default function AlertsForScreen() {
  const {
    uid: ownerUid = '',
    at,
    seen,
    cid,
    lat,
    lng,
    words,
  } = useLocalSearchParams<{
    uid: string;
    at?: string;
    seen?: string;
    cid?: string;
    lat?: string;
    lng?: string;
    words?: string;
  }>();
  const { user } = useAuth();
  const myUid = user?.uid ?? '';
  // Nobody hears about themselves (the rules refuse a viewer's record about their own uid), so a link to your own
  // page opens Alerts about you instead.
  const isMe = myUid !== '' && ownerUid === myUid;
  const showError = useShowError();
  const { circles, error: circlesError } = useMyCircles(myUid);
  const { choices, error: choicesError } = useAlertChoices(myUid, isMe ? '' : ownerUid);
  const { notifications, turnOn } = useNotificationsAllowed();
  const [showAll, setShowAll] = useState(false);
  const muted = String(useCSSVariable('--color-muted-foreground') ?? '');
  const nowMs = useMinuteClock();
  const [openedMs] = useState(() => Date.now());
  useAndroidBack(goBack);

  const error = circlesError ?? choicesError;
  useEffect(() => {
    if (error) showError("Couldn't load these alerts. Try again.", error);
  }, [error, showError]);

  // They read here as they do on the map: with no grant, as Hidden (`asSeen`), whatever their level or break says. So
  // someone who blocked this person looks the same on both, and this page never gives the block away.
  const granted = useGrants(myUid || null, isMe ? [] : [ownerUid], true)[ownerUid];
  const seenCircles = useMemo(() => {
    if (!circles || granted === undefined) return null;
    return circles.map((circle) => ({
      ...circle,
      members: circle.members.map((member) => (member.uid === ownerUid ? asSeen(member, granted) : member)),
    }));
  }, [circles, granted, ownerUid]);
  const view = useMemo(
    () => (seenCircles && choices ? alertsFor(ownerUid, seenCircles, choices, nowMs) : null),
    [seenCircles, choices, ownerUid, nowMs],
  );
  const openForMs = nowMs - openedMs;
  const from = at ? null : readSomewhereNew({ cid, lat, lng, words });
  const here = view && seenCircles ? newHere(ownerUid, seenCircles, from, openForMs, nowMs) : null;
  const openedAt = at ? { pid: at, isOld: seen === 'last' } : here && 'place' in here ? here.place : null;
  const now = view && seenCircles ? placeNow(view, ownerUid, seenCircles, openedAt, openForMs, nowMs) : null;
  const add = here && 'add' in here ? here.add : null;
  // If it's one of your own places already, that one goes into the circle instead of a second.
  const mine = useOwnPlaces(from ? myUid : '');
  const known = add && mine ? (mine.find((place) => isIn(add, place)) ?? null) : null;
  const rest = view ? withoutPlace(view, now?.place.pid ?? null) : null;
  const name = useMemo(
    () => circles?.flatMap((circle) => circle.members).find((member) => member.uid === ownerUid)?.name ?? 'this person',
    [circles, ownerUid],
  );

  const flip = (place: AlertPlace, kind: AlertKind) =>
    setAlertChoice(myUid, ownerUid, place.pid, toggled(place.choice, kind)).catch((failure: unknown) =>
      showError(`Couldn't change the alert for ${place.name}. Try again.`, failure),
    );

  const places = rest?.places ?? [];
  // More than one shared circle: each circle's places under its own name and picture, so two places called Home can be
  // told apart (build lane, #2020's review). One circle: one list, no heading, as before.
  const groups = rest ? placeGroups(rest) : [];
  const grouped = groups.length > 0 && groups[0].heading !== null;
  const shown = showAll || grouped ? places : places.slice(0, FIRST_PLACES);
  const hidden = places.length - shown.length;
  const saidAtTop = view !== null && quietSaidAtTop(view);
  const circleNames = view?.circles.map((circle) => `**${circle.name}**`) ?? [];

  if (isMe) return <Redirect href='/alerts' />;

  return (
    <Screen className='gap-[14px] pt-3'>
      <View testID='alerts-for-screen' className='gap-[14px]'>
        {/* The same page top as every other page (#1959). */}
        <PageHeader title={view ? `Alerts about ${name}` : ' '} />
        {/* Only when nothing reaches you: the list itself says the rest (Nova, Dec 29's drawing). */}
        {view && saysWhyQuiet(view) ? (
          <View className='flex-row items-center gap-[14px]' testID='alerts-why-quiet'>
            <AlertPerson uid={ownerUid} name={name} cid={view.circles[0]?.cid ?? null} />
            <Text className='text-muted-foreground min-w-0 flex-1 font-sans text-sm'>
              <Copy text={ownerLine(name, view.circles)} />
            </Text>
          </View>
        ) : null}

        {notifications === 'not-asked' || notifications === 'off' ? (
          <View className='bg-secondary gap-3 rounded-[20px] p-4' testID='alerts-notifications-off'>
            <Text className='text-secondary-foreground font-sans text-[15px] leading-5'>
              {notifications === 'not-asked'
                ? 'Turn on notifications so these alerts can reach you.'
                : "Notifications are off on this phone, so these alerts can't reach you."}
            </Text>
            <Button
              size='full'
              onPress={() =>
                turnOn().catch((failure: unknown) => showError("Couldn't turn on notifications. Try again.", failure))
              }
            >
              Turn on notifications
            </Button>
          </View>
        ) : null}

        {view && view.circles.length > 0 ? (
          <>
            {now ? (
              <>
                <GroupHeading>{now.heading}</GroupHeading>
                <PlaceNowCard
                  place={now.place}
                  name={name}
                  addedBy={addedByLine(now.place, view.places, myUid)}
                  onFlip={(kind) => flip(now.place, kind)}
                />
              </>
            ) : null}
            {add && mine ? (
              <>
                <GroupHeading>There now</GroupHeading>
                <NewHereCard
                  kind={known?.kind ?? 'pin'}
                  title={known?.name ?? add.words}
                  line={known ? `One of your places, not in **${add.circleName}** yet` : 'Not a place yet'}
                  button={known ? `Add to ${add.circleName}` : 'Add this place'}
                  onAdd={() =>
                    known
                      ? router.push({
                          pathname: '/places/from-spot',
                          params: {
                            uid: ownerUid,
                            cid: add.cid,
                            pid: known.pid,
                            name: known.name,
                            kind: known.kind,
                            lat: String(known.lat),
                            lng: String(known.lng),
                            radiusM: String(known.radiusM),
                            address: known.address,
                          },
                        })
                      : router.push({
                          pathname: '/places/edit',
                          params: {
                            mode: 'new',
                            forUid: ownerUid,
                            forCid: add.cid,
                            lat: String(add.lat),
                            lng: String(add.lng),
                          },
                        })
                  }
                />
              </>
            ) : null}
            {grouped || (now && places.length === 0) ? null : (
              <GroupHeading>{placesHeading(view.circles, now !== null)}</GroupHeading>
            )}
            {places.length === 0 && now ? null : places.length === 0 ? (
              <Text className='text-muted-foreground font-sans text-[15px] leading-5'>
                <Copy
                  text={`No places in ${circleNames.join(' or ')} yet. Once someone adds one on **Places**, you can choose to hear about it here.`}
                />
              </Text>
            ) : grouped ? (
              groups.map((group) => (
                <View key={group.key} className='gap-2' testID={`alerts-group-${group.cid ?? 'all'}`}>
                  <CircleHeading cid={group.cid} name={group.heading ?? ''} />
                  <PlaceCard
                    places={group.places}
                    among={withPlaceNow(group.places, now?.place ?? null)}
                    name={name}
                    myUid={myUid}
                    saysWhy={!saidAtTop}
                    onFlip={flip}
                  />
                </View>
              ))
            ) : (
              <PlaceCard
                places={shown}
                among={view.places}
                name={name}
                myUid={myUid}
                saysWhy={!saidAtTop}
                onFlip={flip}
                more={
                  hidden > 0 ? (
                    <Pressable
                      accessibilityRole='button'
                      onPress={() => setShowAll(true)}
                      className='h-11 flex-row items-center gap-[6px]'
                    >
                      <Text className='font-sans-bold text-muted-foreground text-sm'>
                        {`Show ${hidden} more ${hidden === 1 ? 'place' : 'places'}`}
                      </Text>
                      <ChevronDown size={14} color={muted} strokeWidth={2.5} />
                    </Pressable>
                  ) : null
                }
              />
            )}
            <Note
              icon='eye'
              // Nova, Dec 27: the quiet switch stays private, with this line under the setting ("Yes to both").
              text={`${name} can turn off any of these, and you won't be told.`}
            />
          </>
        ) : null}
      </View>
    </Screen>
  );
}

/** One card of places with the Arrives and Leaves columns, and an optional last row (Show N more). */
function PlaceCard({
  places,
  among,
  name,
  myUid,
  saysWhy,
  onFlip,
  more = null,
}: {
  places: AlertPlace[];
  /** Every place these could be mixed up with, the one on top and any not shown yet included (addedByLine). */
  among: AlertPlace[];
  name: string;
  myUid: string;
  saysWhy: boolean;
  onFlip: (place: AlertPlace, kind: AlertKind) => void;
  more?: ReactNode;
}) {
  return (
    <Card>
      {/* The column titles, said once, so each row is the place's name and two buttons. */}
      <View
        className='flex-row items-center justify-end gap-1 pt-4 pb-1'
        accessibilityElementsHidden
        importantForAccessibility='no-hide-descendants'
      >
        {['Arrives', 'Leaves'].map((title) => (
          <View key={title} className={ALERT_COLUMN}>
            <Text className='font-sans-bold text-muted-foreground text-[13px]'>{title}</Text>
          </View>
        ))}
      </View>
      {places.map((place, index) => (
        <View key={place.pid}>
          {index > 0 ? <RowLine /> : null}
          <PlaceRow
            place={place}
            name={name}
            addedBy={addedByLine(place, among, myUid)}
            saysWhy={saysWhy}
            onFlip={(kind) => onFlip(place, kind)}
          />
        </View>
      ))}
      {more ? (
        <>
          <RowLine />
          {more}
        </>
      ) : null}
    </Card>
  );
}

function PlaceRow({
  place,
  name,
  addedBy,
  saysWhy,
  onFlip,
}: {
  place: AlertPlace;
  name: string;
  /** Who added it, when another place in the list has the same name (addedByLine). */
  addedBy: string | null;
  /** Says why it sends nothing now, unless the top of the page has said it for every place. */
  saysWhy: boolean;
  onFlip: (kind: AlertKind) => void;
}) {
  const isQuiet = place.quietBecause !== null;
  return (
    <View className='min-h-[60px] flex-row items-center gap-1 py-1.5'>
      <View className='min-w-0 flex-1'>
        <Text numberOfLines={2} className='font-sans-extrabold text-foreground text-base'>
          {place.name}
        </Text>
        {addedBy ? <Text className='text-muted-foreground font-sans text-[13px]'>{addedBy}</Text> : null}
        {place.quietBecause && saysWhy ? (
          <Text className='text-muted-foreground font-sans text-[13px]'>{quietLine(name, place.quietBecause)}</Text>
        ) : null}
      </View>
      <View className={ALERT_COLUMN}>
        <AlertBell
          isOn={place.choice.arrive}
          isQuiet={isQuiet}
          onPress={() => onFlip('arrive')}
          accessibilityLabel={chipLabel(name, 'arrive', place.name)}
          testID={`alert-arrive-${place.pid}`}
        />
      </View>
      <View className={ALERT_COLUMN}>
        <AlertBell
          isOn={place.choice.leave}
          isQuiet={isQuiet}
          onPress={() => onFlip('leave')}
          accessibilityLabel={chipLabel(name, 'leave', place.name)}
          testID={`alert-leave-${place.pid}`}
        />
      </View>
    </View>
  );
}

/** Your own places, read only while there's a spot to look for among them; null until read. */
function useOwnPlaces(uid: string): OwnPlace[] | null {
  const showError = useShowError();
  const [read, setRead] = useState<{ uid: string; list: OwnPlace[] } | null>(null);
  useEffect(() => {
    if (!uid) return undefined;
    return watchMyPlaces(
      uid,
      (list) => setRead({ uid, list }),
      (error) => showError("Couldn't load your places. Try again.", error),
    );
  }, [uid, showError]);
  return read !== null && read.uid === uid ? read.list : null;
}
