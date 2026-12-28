import {
  Button,
  Screen,
  useActionModal,
  useToast,
} from '@moondreams/native-ui';
import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import {
  isTrackingAvailable,
  stopTracking,
} from '../../modules/waybi-tracking';
import {
  PendingDeletionCard,
  usePendingDeletion,
} from '@/account/PendingDeletion';
import { useAuth } from '@/auth/AuthProvider';
import { clearWaitingChoices } from '@/data/pendingChoices';
import { deletionDay, requestAccountDeletion } from '@/data/accountDeletion';
import { useShowError } from '@/debug/DebugDetails';
import { PlacesChoiceOptions, type PlacesChoice } from '@/places/LeaveChoice';
import { listNames } from '@/places/placeModel';
import { usePlaces } from '@/places/usePlaces';
import { clearReports } from '@/reports/outbox';
import { useHasAgreed } from '@/rules/rulesOk';

/** Two hours short of 14 days, as the server dates it, so the day shown before asking is the day it gives. */
const DELETION_DELAY_MS = 14 * 24 * 60 * 60 * 1000 - 2 * 60 * 60 * 1000;

/** What deleting removes, in plain words. Keep in step with the server's deletion sweep. */
const WHAT_GOES = [
  'Your name and every way you sign in, your phone number too',
  'Your spot on the map and your day history',
  'Your places, apart from any you choose below to keep in your circles',
  'You, from every circle. A circle where nobody else is left goes too.',
  'Every share you made, and every share made to you',
  'Reports you made, with their pictures',
];

// Deleting an account (Google Play asks for it in the app): what goes and when, then a red confirm. The request is the
// server's (dated 14 days out); from then on nobody sees the person and their phone stops saving where they go, and
// Your account shows the day with **Cancel deletion**. The rules screen opens this too.
export default function DeleteAccount() {
  const { user } = useAuth();
  const { confirm } = useActionModal();
  const { addToast } = useToast();
  const showError = useShowError();
  const { pending, loaded } = usePendingDeletion(user?.uid ?? null);
  // Someone still at the rules (src/app/rules.tsx) can't open Your account, but this screen has Cancel deletion too.
  const hasAgreed = useHasAgreed(user?.uid ?? null);
  const whereToCancel = hasAgreed ? 'Your account' : 'this screen';
  // The rules under this screen can go while it is open (agreed to on another phone), leaving nothing to go back to.
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const [asking, setAsking] = useState(false);
  // Places they added to a circle: the others have them too, so deleting asks what happens to them, as leaving does.
  const placesView = usePlaces(user?.uid ?? '');
  const shared = placesView.own.filter((place) => place.circleIds.length > 0);
  const [placesChoice, setPlacesChoice] = useState<PlacesChoice | null>(null);
  const needsChoice = shared.length > 0 && placesChoice === null;

  const ask = async () => {
    const day = deletionDay(Date.now() + DELETION_DELAY_MS);
    const confirmed = await confirm({
      title: 'Delete your account?',
      message: (
        <Text className='text-popover-foreground font-sans text-base'>
          {placesChoice === 'leave'
            ? `Waybi deletes your account on ${day}, with your day history and the places only you have. The places you added to your circles stay there. Until then you can cancel from `
            : `Waybi deletes your account on ${day}, with your circles, places and day history. Until then you can cancel from `}
          <Text className={hasAgreed ? 'font-sans-bold' : ''}>
            {whereToCancel}
          </Text>
          .
        </Text>
      ),
      confirmText: 'Delete my account',
      cancelText: 'Keep my account',
      destructive: true,
    });
    if (!confirmed) return;
    setAsking(true);
    try {
      const { deleteAt } = await requestAccountDeletion(placesChoice ?? 'take');
      // Nothing still waiting from this account goes up after it asked to be deleted.
      if (user) {
        await clearWaitingChoices(user.uid).catch(() => undefined);
        await clearReports(user.uid).catch(() => undefined);
      }
      if (isTrackingAvailable)
        await stopTracking().catch((error: unknown) =>
          showError(
            "Couldn't stop this phone saving where you go, but nobody can see it.",
            error,
          ),
        );
      addToast({
        title: `Waybi deletes your account on ${deletionDay(deleteAt)}`,
        description: 'You can cancel until then.',
        type: 'success',
      });
      leave();
    } catch (error) {
      showError(
        "Couldn't ask for your account to be deleted. Check your connection and try again.",
        error,
      );
    } finally {
      setAsking(false);
    }
  };

  return (
    <Screen
      className='gap-5 pt-6'
      footer={
        <View className='gap-2'>
          {pending ? null : (
            <Button
              size='full'
              variant='destructive'
              loading={asking || !loaded || !placesView.loaded}
              disabled={needsChoice}
              onPress={ask}
            >
              Delete my account
            </Button>
          )}
          <Button size='full' variant='tertiary' onPress={leave}>
            {pending ? 'Done' : 'Keep my account'}
          </Button>
        </View>
      }
    >
      <View className='gap-1'>
        <Text
          accessibilityRole='header'
          className='font-title text-foreground text-3xl'
        >
          Delete your account
        </Text>
        <Text className='text-muted-foreground font-sans text-base'>
          Waybi deletes your account 14 days after you ask. You can change your
          mind until then.
        </Text>
      </View>

      {pending ? <PendingDeletionCard pending={pending} /> : null}

      <View className='gap-2'>
        <Text className='font-sans-extrabold text-muted-foreground text-xs tracking-wide'>
          WHAT GOES
        </Text>
        {WHAT_GOES.map((line) => (
          <View key={line} className='flex-row gap-2'>
            <Text className='text-muted-foreground font-sans text-base'>•</Text>
            <Text className='text-foreground flex-1 font-sans text-base'>
              {line}
            </Text>
          </View>
        ))}
      </View>

      {pending || shared.length === 0 ? null : (
        <View className='gap-2'>
          <Text className='font-sans-extrabold text-muted-foreground text-xs tracking-wide'>
            YOUR PLACES IN YOUR CIRCLES
          </Text>
          <Text className='text-foreground font-sans text-base'>
            {shared.length === 1
              ? `You added ${listNames(shared.map((place) => place.name))} to your circles. What happens to it?`
              : `You added ${listNames(shared.map((place) => place.name))} to your circles. What happens to them?`}
          </Text>
          <PlacesChoiceOptions
            circle='your circles'
            count={shared.length}
            value={placesChoice}
            onChange={setPlacesChoice}
            deleting
          />
        </View>
      )}

      <View className='gap-2'>
        <Text className='font-sans-extrabold text-muted-foreground text-xs tracking-wide'>
          WHILE YOU WAIT
        </Text>
        <Text className='text-foreground font-sans text-base'>
          From the moment you ask, nobody sees you on the map, and your phone
          stops saving where you go. To keep your account, tap{' '}
          <Text className='font-sans-bold'>Cancel deletion</Text> on{' '}
          <Text className={hasAgreed ? 'font-sans-bold' : ''}>
            {whereToCancel}
          </Text>{' '}
          before the day.
        </Text>
        <Text className='text-muted-foreground font-sans text-sm'>
          If you use other Moondreams Dev apps with this sign-in, you can still
          sign in to them.
        </Text>
      </View>
    </Screen>
  );
}
