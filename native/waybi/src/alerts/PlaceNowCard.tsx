import { Button } from '@moondreams/native-ui';
import { Text, View } from 'react-native';

import { AlertBell, Card, RowLine } from '@/alerts/AlertParts';
import { Copy } from '@/circles/parts';
import { type AlertChoice, type AlertKind, chipLabel } from '@/data/alertsModel';
import { PlaceIcon } from '@/places/parts';
import type { PlaceKind } from '@/places/placeModel';

/** The place they're at, with its two alerts as rows: leaving first, since they're already there. */
export function PlaceNowCard({
  place,
  name,
  addedBy = null,
  onFlip,
}: {
  place: { pid: string; name: string; kind: string; choice: AlertChoice };
  name: string;
  addedBy?: string | null;
  onFlip: (kind: AlertKind) => void;
}) {
  const rows = [
    { kind: 'leave', words: 'When they leave' },
    { kind: 'arrive', words: 'When they arrive' },
  ] as const;
  return (
    <View testID='alerts-place-now'>
      <Card>
        <View className='flex-row items-center gap-3 pt-4 pb-1'>
          <PlaceIcon kind={place.kind as PlaceKind} />
          <View className='min-w-0 flex-1'>
            <Text className='font-sans-extrabold text-foreground text-lg'>{place.name}</Text>
            {addedBy ? <Text className='text-muted-foreground font-sans text-[13px]'>{addedBy}</Text> : null}
          </View>
        </View>
        {rows.map(({ kind, words }) => (
          <View key={kind} className='min-h-[60px] flex-row items-center gap-3 py-1.5'>
            <Text className='font-sans-bold text-foreground min-w-0 flex-1 text-base'>{words}</Text>
            <AlertBell
              isOn={place.choice[kind]}
              onPress={() => onFlip(kind)}
              accessibilityLabel={chipLabel(name, kind, place.name)}
              testID={`alert-${kind}-${place.pid}`}
            />
          </View>
        ))}
        <RowLine />
      </Card>
    </View>
  );
}

/** Where they are when it isn't one of the circle's places yet, with the one step that makes it one. */
export function NewHereCard({
  kind,
  title,
  line,
  button,
  onAdd,
}: {
  kind: PlaceKind;
  title: string;
  line: string;
  button: string;
  onAdd: () => void;
}) {
  return (
    <View testID='alerts-new-here'>
      <Card>
        <View className='flex-row items-start gap-3 py-4'>
          <PlaceIcon kind={kind} />
          <View className='min-w-0 flex-1 gap-3'>
            <View>
              <Text className='font-sans-extrabold text-foreground text-lg'>{title}</Text>
              <Text className='text-muted-foreground font-sans text-[15px]'>
                <Copy text={line} />
              </Text>
            </View>
            <Button testID='add-this-place' className='self-start' onPress={onAdd}>
              {button}
            </Button>
          </View>
        </View>
      </Card>
    </View>
  );
}
