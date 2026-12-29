import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, Text } from 'react-native';

import { tilesAround } from '@/map/useWhereNames';
import {
  gapsLine,
  GRID_REACH_M,
  LABEL_SAMPLES,
  labelGaps,
  namesCountry,
} from '@/places/labelGaps';

// A development screen (waybi://dev/label-gaps) that reads the map data at three sample areas, a downtown, a suburb
// and a mall, with the place offer's own skip rule, and says how often a spot has no kind (#2012's "Map labels have
// gaps"). It also says whether the map data names Canada at the zooms the far map uses (#2000's flag). The data comes
// the same way the names under people do; the samples are public spots, nobody's places. The screens flow
// .maestro/screens/label-gaps.yaml takes its picture, and each line also goes to the phone's log. Release builds send
// it home.

/** Where Canada's name sits in the map data, and the zooms the far map's data comes from. */
const CANADA = { lat: 60, lon: -100 };
const COUNTRY_ZOOMS = [2, 3];

export default function DevLabelGapsScreen() {
  const [lines, setLines] = useState<string[]>([]);
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!__DEV__) return;
    let gone = false;
    void (async () => {
      const out: string[] = [];
      for (const sample of LABEL_SAMPLES) {
        const tiles = await tilesAround(
          { lat: sample.lat, lon: sample.lng },
          undefined,
          GRID_REACH_M,
        );
        out.push(gapsLine(sample, tiles ? labelGaps(sample, tiles) : null));
        if (!gone) setLines([...out]);
      }
      for (const z of COUNTRY_ZOOMS) {
        const tiles = await tilesAround(CANADA, z, 0);
        out.push(
          `Canada in the map data at zoom ${z}: ${tiles === null ? 'no map data' : namesCountry(tiles, 'Canada') ? 'named' : 'not named'}`,
        );
        if (!gone) setLines([...out]);
      }
      for (const line of out) console.log(`WAYBI_LABEL_GAPS ${line}`);
      if (!gone) setDone(true);
    })();
    return () => {
      gone = true;
    };
  }, []);
  if (!__DEV__) return <Redirect href='/' />;
  return (
    <ScrollView testID='label-gaps' contentContainerClassName='gap-3 p-6'>
      {lines.map((line) => (
        <Text key={line} className='text-foreground font-sans text-base'>
          {line}
        </Text>
      ))}
      <Text className='text-muted-foreground font-sans text-sm'>
        {done ? 'Label gaps done' : 'Reading the map…'}
      </Text>
    </ScrollView>
  );
}
