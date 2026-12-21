import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { PipShapes } from '@/onboarding/Pip';
import { useSceneColors } from '@/onboarding/sceneColors';
import { Pin } from './parts';

// The welcome board: Pip on the dusk disc, with map pins and dots scattered around like confetti.
export function WelcomeScene() {
  const c = useSceneColors();
  return (
    <View
      className='aspect-square w-full max-w-[300px] self-center'
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
    >
      <Svg width='100%' height='100%' viewBox='0 0 300 300'>
        <Circle cx={150} cy={150} r={110} fill={c.icon} />
        {/* Pip at 172 of the disc's 220. */}
        <PipShapes transform='translate(64 64) scale(0.86)' />
        <Pin x={46} y={92} scale={0.9} fill={c.primary} hole={c.sheet} />
        <Pin x={278} y={198} scale={0.8} fill={c.icon} hole={c.sheet} />
        <Pin x={120} y={296} scale={0.6} fill={c.live} hole={c.sheet} />
        <Circle cx={262} cy={70} r={6} fill={c.icon} />
        <Circle cx={30} cy={190} r={5} fill={c.icon} />
        <Circle cx={236} cy={262} r={4} fill={c.primary} />
      </Svg>
    </View>
  );
}
