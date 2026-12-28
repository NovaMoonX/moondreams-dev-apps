import { Text, View } from 'react-native';

import { type ArrivalsAnswer, sharesArrivals } from '@/arrivals/arrivalsModel';
import { Copy } from '@/circles/parts';

import { Group, SwitchRow } from './parts';
import { MAX_PLACES_PER_CIRCLE } from './placeModel';
import type { PlaceCircle } from './usePlaces';

// One switch per circle for which circles get a place (walkthrough step 6, canvas "Your places" sheet "Who hears when
// you get here or leave"). Each line says what the switch means for the people there, by name where it can.

const others = (circle: PlaceCircle, uid: string) =>
  circle.members.filter((member) => member.uid !== uid);

/** What turning a circle's switch on or off means, said for the people in it. */
export function circleSwitchLine({
  circle,
  uid,
  placeName,
  arrivals,
  isOn,
  isFull,
}: {
  circle: PlaceCircle;
  uid: string;
  placeName: string;
  arrivals: ArrivalsAnswer;
  isOn: boolean;
  isFull: boolean;
}): string {
  const people = others(circle, uid);
  const level = circle.members.find((member) => member.uid === uid)?.level;
  const who =
    people.length === 0
      ? null
      : people.length === 1
        ? (people[0].name ?? 'The other person here')
        : `${people.length} people`;
  if (isFull && !isOn)
    return `**${circle.name}** has ${MAX_PLACES_PER_CIRCLE} places, the most a circle can hold.`;
  if (level === 'nothing')
    return isOn
      ? `They see **${placeName}**, but not when you're there, since they don't see you right now. You still see where they are.`
      : `They'd see **${placeName}**, but not when you're there, since they don't see you right now. You still see where they are.`;
  if (who === null)
    return isOn
      ? `Anyone who joins **${circle.name}** will see **${placeName}**.`
      : `Nobody else is in **${circle.name}** yet.`;
  if (isOn && !sharesArrivals(level ?? 'nothing', arrivals))
    return `${who} ${people.length === 1 ? 'sees' : 'see'} **${placeName}**. Nobody there is notified when you arrive, since arrivals are off on **Sharing**.`;
  if (isOn)
    return `${who} ${people.length === 1 ? 'sees' : 'see'} **${placeName}** and can choose to hear when you get there or leave.`;
  return `${who} won't see **${placeName}**.`;
}

export function CircleSwitches({
  circles,
  uid,
  placeName,
  arrivals,
  chosen,
  onChange,
  countIn,
  disabled = false,
  emptyLine,
}: {
  circles: PlaceCircle[];
  uid: string;
  placeName: string;
  /** The person's answer to being asked about arrivals. */
  arrivals: ArrivalsAnswer;
  chosen: string[];
  onChange: (cid: string, isOn: boolean) => Promise<unknown> | void;
  /** How many places a circle already has, to keep it under the cap. */
  countIn: (cid: string) => number;
  disabled?: boolean;
  /** What to say when the person isn't in a circle yet. */
  emptyLine: string;
}) {
  if (circles.length === 0)
    return (
      <Text className='text-muted-foreground font-sans text-base'>
        <Copy text={emptyLine} />
      </Text>
    );
  return (
    <Group>
      {circles.map((circle) => {
        const isOn = chosen.includes(circle.cid);
        const isFull = countIn(circle.cid) >= MAX_PLACES_PER_CIRCLE;
        return (
          <View key={circle.cid}>
            <SwitchRow
              testID={`circle-switch-${circle.name}`}
              title={`**${circle.name}**`}
              line={circleSwitchLine({ circle, uid, placeName, arrivals, isOn, isFull })}
              value={isOn}
              disabled={disabled || (isFull && !isOn)}
              onChange={(value) => onChange(circle.cid, value)}
            />
          </View>
        );
      })}
    </Group>
  );
}
