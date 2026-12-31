import { Bug } from 'lucide-react-native';
import { Button, Disclosure, Form, FormFactories, Input, Label, PictureViewer, Screen, Textarea, useActionModal, useToast } from '@moondreams/native-ui';
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Image, Text, View } from 'react-native';
import { DebugIcon } from '@/debug/DebugIcon';
import type { PermissionState } from '@/lib/permissions';
import { PermissionNudges } from '@/permissions/PermissionNudges';
import { RequiredBanner } from '@/permissions/RequiredBanner';

import { PersonAvatar, PersonRow } from '@/components/PersonRow';
import { SAMPLE_PHOTO } from '@/dev/samplePhoto';
import { MyPin } from '@/map/MyPin';
import { type MapsPerson, OpenInMapsSheet } from '@/map/OpenInMapsSheet';
import { news } from '@/news/news';

// A development screen (waybi://dev/components) showing every shared piece in Waybi's look, for the PR's light and
// dark screenshots and for trying them with a screen reader. Release builds send it home.

const PLACE_FORM = [
  FormFactories.input({ name: 'name', label: 'Place name', placeholder: 'Grandma\'s house', required: true }),
  FormFactories.textarea({ name: 'note', label: 'Note for your circle', placeholder: 'Ring the side door', characterLimit: 120 }),
];

/** Two pictures, so the full view's slide between them can be tried. */
const TWO_PICTURES = [
  { uri: `data:image/jpeg;base64,${SAMPLE_PHOTO.jpeg}`, label: 'A sample photo' },
  { uri: Image.resolveAssetSource(require('../../../assets/splash-icon.png'))?.uri ?? '', label: 'Pip' },
];

const MINUTE = 60 * 1000;

/** Two people as the map's list shows them, one recent and one last seen days ago, each with Open in maps. */
function PeopleSample() {
  const [nowMs] = useState(() => Date.now());
  const [shown, setShown] = useState<{ person: MapsPerson; isOpen: boolean } | null>(null);
  const people: (MapsPerson & { uid: string; name: string; where: string })[] = [
    { uid: 'sample-kai', name: 'Kai', spot: { lat: 40.758, lon: -73.9855 }, freshness: 'recent', spotMs: nowMs - 4 * MINUTE, where: 'Near 7th Avenue · 3.2 mi away' },
    { uid: 'sample-robin', name: 'Robin', spot: { lat: 40.6782, lon: -73.9442 }, freshness: 'lastKnown', spotMs: nowMs - 2 * 24 * 60 * MINUTE, where: 'Last seen near Eastern Parkway, Brooklyn' },
  ];
  return (
    <View>
      {people.map((person) => (
        <PersonRow
          key={person.uid}
          uid={person.uid}
          name={person.name}
          photo={null}
          level='live'
          freshness={person.freshness}
          spotMs={person.spotMs}
          breakUntil={null}
          loading={false}
          failed={false}
          nowMs={nowMs}
          onPress={() => {}}
          onOpenInMaps={() => setShown({ person, isOpen: true })}
          whereLine={person.where}
        />
      ))}
      <OpenInMapsSheet
        person={shown?.person ?? null}
        isOpen={shown?.isOpen ?? false}
        onDone={() => setShown((open) => (open === null ? null : { ...open, isOpen: false }))}
        onClose={() => setShown(null)}
        nowMs={nowMs}
      />
    </View>
  );
}

// Every permission line Waybi shows, for the pictures: the CI phone starts with everything granted (screens flow
// permission-lines.yaml).
const GRANTED: PermissionState = {
  location: 'always',
  phoneLocationOn: true,
  canAskLocation: true,
  precise: true,
  notifications: 'on',
  motion: 'on',
  backgroundRestricted: false,
};

function PermissionLines() {
  return (
    <View testID='permission-lines' className='gap-3'>
      <Label>Permission lines</Label>
      <RequiredBanner preview={{ ...GRANTED, backgroundRestricted: true }} />
      <RequiredBanner preview={{ ...GRANTED, location: 'while-using' }} />
      <PermissionNudges preview={{ ...GRANTED, motion: 'off', notifications: 'off' }} />
    </View>
  );
}

export default function Components() {
  const { addToast } = useToast();
  const { confirm } = useActionModal();
  const [about, setAbout] = useState('');
  const [lastAnswer, setLastAnswer] = useState('');
  const [isViewerOpen, setIsViewerOpen] = useState(false);
  if (!__DEV__) return <Redirect href='/' />;

  const askToRemove = async () => {
    const removed = await confirm({
      title: 'Remove Work?',
      message: 'Your circles stop hearing when you arrive or leave.',
      confirmText: 'Remove',
      destructive: true,
    });
    addToast(removed ? { title: 'Work removed', type: 'success' } : { title: 'Kept Work', type: 'info' });
  };

  // Two questions at once: the second waits, then opens however the first was closed (a button, a drag, Back, a tap
  // outside). The shared sheet missed this once (review of #1645); a Maestro flow taps it (#1533).
  const askTwice = async () => {
    const answers = await Promise.all([
      confirm({ title: 'First question', message: 'Close this one any way you like.', confirmText: 'Yes' }),
      confirm({ title: 'Second question', message: 'This one opens once the first has gone.', confirmText: 'Yes' }),
    ]);
    const said = `Answered ${answers.map((yes) => (yes ? 'yes' : 'no')).join(' and ')}`;
    addToast({ title: said, type: 'info' });
    // Also kept on the screen: a toast is gone in four seconds, sooner than a slow emulator's check reads it (#1652).
    setLastAnswer(said);
  };

  return (
    <Screen className='gap-6 pt-6'>
      <Text className='font-title text-foreground text-3xl'>Components</Text>
      <PermissionLines />

      <View className='gap-3'>
        <Label>Buttons</Label>
        <Button size='full'>Primary</Button>
        <Button size='full' variant='secondary'>Secondary</Button>
        <Button size='full' variant='outline'>Outline</Button>
        <Button size='full' variant='tertiary'>Tertiary</Button>
        <Button size='full' variant='destructive' onPress={askToRemove}>
          Remove a place
        </Button>
        <Button size='full' variant='outline' onPress={askTwice}>
          Ask two questions
        </Button>
        {lastAnswer ? (
          <Text testID='last-answer' className='font-sans text-muted-foreground text-base'>
            {lastAnswer}
          </Text>
        ) : null}
        <Button
          size='full'
          variant='outline'
          onPress={() => {
            // As on a phone that just updated: the What's new card is back on the map.
            news.replay();
            router.back();
          }}
        >
          Bring back the news card
        </Button>
        <Button size='full' loading>
          Saving
        </Button>
        <Button size='full' disabled>
          Disabled
        </Button>
      </View>

      <View className='gap-1'>
        <Label description='As the map lists them, with Open in maps beside each spot on show.'>People</Label>
        <PeopleSample />
      </View>

      <View className='gap-1'>
        <Label description='Your own spot on the map, as the map draws it.'>Your pin</Label>
        <View className='bg-muted items-center rounded-2xl py-6'>
          <View testID='my-pin-samples' className='flex-row items-center gap-6'>
            <MyPin uid='sample-you' name='Nova' photo={null} />
            {/* With a photo, beside someone else's with one: all pins one size, the photo shown once loaded. */}
            <MyPin uid='sample-you' name='Nova' photo={SAMPLE_PHOTO} />
            <PersonAvatar uid='sample-kai' name='Kai' freshness='recent' photo={SAMPLE_PHOTO} onMap />
          </View>
        </View>
      </View>

      <View className='gap-1'>
        <Label description="Pins as the map draws them (CI's emulator draws no map pins): recent, quiet past its mark (45 min for a still phone), last seen hours ago.">
          Pins
        </Label>
        <View testID='pin-samples' collapsable={false} className='flex-row items-center gap-6 py-2'>
          <PersonAvatar uid='sample-kai' name='Kai' freshness='recent' photo={null} onMap />
          <PersonAvatar uid='sample-sam' name='Sam' freshness='gettingOld' photo={null} onMap />
          <PersonAvatar uid='sample-robin' name='Robin' freshness='lastKnown' photo={null} onMap />
        </View>
        {/* Power saving on: an old spot, a fresh one, and Live slowed for a low battery beside them, to tell apart. */}
        <View testID='pin-saving-samples' collapsable={false} className='flex-row items-center gap-6 py-2'>
          <PersonAvatar uid='sample-robin' name='Robin' freshness='lastKnown' saving photo={null} onMap />
          <PersonAvatar uid='sample-kai' name='Kai' freshness='recent' saving photo={SAMPLE_PHOTO} onMap />
          <PersonAvatar uid='sample-sam' name='Sam' freshness='recent' slowed photo={null} onMap />
        </View>
      </View>

      <View className='gap-4'>
        <Input label='Email' type='email' placeholder='you@example.com' description='Where your circle invites go.' />
        <Input label='Password' type='password' placeholder='At least 12 characters' required />
        <Input label='Phone' type='tel' variant='solid' placeholder='Optional' errorMessage='That number is too short.' />
        <Textarea label='About you' value={about} onChangeText={setAbout} characterLimit={80} placeholder='A line your circle sees' />
      </View>

      <View className='gap-3'>
        <Label description='Required fields show what is missing when you send.'>A form</Label>
        <Form
          form={PLACE_FORM}
          submitButton='Save place'
          onSubmit={(data) => addToast({ title: `Saved ${String(data.name)}`, type: 'success', action: { label: 'Undo', onClick: () => {} } })}
        />
      </View>

      <Disclosure label='Details' icon={<DebugIcon icon={Bug} />} hint='Shows the rows it holds'>
        <Text className='text-muted-foreground font-sans text-sm'>Opened in place; closed again every time the screen opens.</Text>
      </Disclosure>

      <Button size='full' variant='secondary' onPress={() => addToast({ title: 'Heads up', description: 'Toasts sit under the status bar.' })}>
        Show a toast
      </Button>

      <Button testID='open-pictures' size='full' variant='secondary' onPress={() => setIsViewerOpen(true)}>
        Open two pictures
      </Button>
      <PictureViewer pictures={TWO_PICTURES} isOpen={isViewerOpen} onClose={() => setIsViewerOpen(false)} />
    </Screen>
  );
}
