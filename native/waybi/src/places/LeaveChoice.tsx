import { Button, cn, Sheet } from '@moondreams/native-ui';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Copy } from '@/circles/parts';

import { listNames } from './placeModel';

export type PlacesChoice = 'leave' | 'take';

/**
 * The two answers, as the person reads them. `circle` is the circle's name, or "your circles" for every circle at
 * once; `count` is how many places it covers, for "it" or "them".
 */
export function placesChoices(
  circle: string,
  count: number,
  /** Deleting the account rather than leaving one circle: taking them deletes them, and keeping them drops the name. */
  deleting = false,
) {
  const one = count === 1;
  const them = one ? 'it' : 'them';
  return [
    {
      value: 'leave' as const,
      title: one ? `Keep it in ${circle}` : `Keep them in ${circle}`,
      body: deleting
        ? `Everyone still there keeps ${them}, shown as added by someone who left, and anyone there can rename, move or remove ${them}.`
        : `Everyone still there keeps ${them}, and anyone there can rename, move or remove ${them}.`,
    },
    {
      value: 'take' as const,
      title: deleting
        ? one
          ? 'Delete it with my account'
          : 'Delete them with my account'
        : one
          ? 'Take it with me'
          : 'Take them with me',
      body: deleting
        ? `${one ? 'It comes' : 'They come'} off ${circle} and ${one ? 'is' : 'are'} deleted with the rest of your account.`
        : `${one ? 'It comes' : 'They come'} off ${circle}. You keep ${them} in **Places**.`,
    },
  ];
}

/** The leave-or-take pick, as two radio cards. Nothing is picked until the person picks. */
export function PlacesChoiceOptions({
  circle,
  count,
  value,
  onChange,
  deleting = false,
}: {
  circle: string;
  count: number;
  value: PlacesChoice | null;
  onChange: (value: PlacesChoice) => void;
  deleting?: boolean;
}) {
  return (
    <View accessibilityRole='radiogroup' className='gap-2'>
      {placesChoices(circle, count, deleting).map((choice) => {
        const picked = choice.value === value;
        return (
          <Pressable
            key={choice.value}
            testID={`places-choice-${choice.value}`}
            accessibilityRole='radio'
            accessibilityState={{ checked: picked }}
            accessibilityLabel={`${choice.title}. ${choice.body.replace(/\*\*/g, '')}`}
            onPress={() => onChange(choice.value)}
            className={
              picked
                ? 'bg-secondary border-primary flex-row gap-[14px] rounded-[18px] border-2 px-[14px] py-2.5'
                : 'bg-muted flex-row gap-[14px] rounded-[18px] px-4 py-3'
            }
          >
            <View
              className={
                picked
                  ? 'border-primary mt-px size-[22px] rounded-full border-[7px]'
                  : 'border-muted-foreground mt-px size-[22px] rounded-full border-2'
              }
            />
            <View className='flex-1'>
              <Text className='font-sans-extrabold text-foreground text-base'>
                {choice.title}
              </Text>
              <Text
                className={cn(
                  'font-sans text-sm',
                  picked
                    ? 'text-secondary-foreground'
                    : 'text-muted-foreground',
                )}
              >
                <Copy
                  text={choice.body}
                  bold={
                    picked ? 'text-secondary-foreground' : 'text-foreground'
                  }
                />
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * Leaving a circle where the person has added places: what leaving does, then which way their places go. Leave stays
 * off until they pick, since either answer changes what the others in the circle have.
 */
export function LeaveWithPlacesSheet({
  isOpen,
  circle,
  placeNames,
  onLeave,
  onClose,
}: {
  isOpen: boolean;
  circle: string;
  placeNames: string[];
  onLeave: (choice: PlacesChoice) => void;
  onClose: () => void;
}) {
  const [choice, setChoice] = useState<PlacesChoice | null>(null);
  // Every way out clears the pick, so the next time the sheet opens nothing is picked.
  const close = () => {
    setChoice(null);
    onClose();
  };
  const count = placeNames.length;
  return (
    <Sheet
      isOpen={isOpen}
      onClose={close}
      title={`Leave ${circle}?`}
      footer={
        <View className='gap-2'>
          <Button
            testID='leave-with-places'
            size='full'
            variant='destructive'
            disabled={choice === null}
            onPress={() => {
              if (!choice) return;
              setChoice(null);
              onLeave(choice);
            }}
          >
            {`Leave ${circle}`}
          </Button>
          <Button variant='tertiary' className='w-full' onPress={close}>
            Cancel
          </Button>
        </View>
      }
    >
      <View className='gap-4'>
        <Text className='text-popover-foreground font-sans text-base'>
          {`Nobody in ${circle} will see where you are, and you won't see them. You'll need a new invite to come back.`}
        </Text>
        <Text className='font-sans-extrabold text-popover-foreground text-base'>
          {count === 1
            ? `You added ${listNames(placeNames)} to ${circle}. What happens to it?`
            : `You added ${listNames(placeNames)} to ${circle}. What happens to them?`}
        </Text>
        <PlacesChoiceOptions
          circle={circle}
          count={count}
          value={choice}
          onChange={setChoice}
        />
      </View>
    </Sheet>
  );
}
