import { Circle, Ellipse, Rect, Text } from 'react-native-svg';

import { SKIN } from '@/theme/colors';

import { PipShapes } from '@/onboarding/Pip';
import { useSceneColors } from '@/onboarding/sceneColors';
import { Person, SCENE_FONT, SceneCard } from './parts';

// Page 1, circles (unDraw "Friends"): two people in Us two, three in Family, Pip looking on from between them.
export function CirclesScene() {
  const c = useSceneColors();
  return (
    <SceneCard>
      <Ellipse cx={171} cy={226} rx={150} ry={12} fill={c.bg} opacity={0.7} />
      <Circle cx={92} cy={146} r={72} fill={c.bg} />
      <Circle cx={250} cy={146} r={72} fill={c.bg} />
      <Person x={73} y={214} body={c.primary} skin={SKIN.light} fig={c.fig} />
      <Person x={111} y={214} body={c.icon} skin={SKIN.deep} fig={c.fig} />
      <Person x={219} y={214} scale={0.82} body={c.figSoft} skin={SKIN.medium} fig={c.fig} />
      <Person x={250} y={214} scale={0.9} body={c.primary} skin={SKIN.light} fig={c.fig} />
      <Person x={281} y={214} scale={0.78} body={c.icon} skin={SKIN.deep} fig={c.fig} />
      <Rect x={56} y={54} width={72} height={26} rx={13} fill={c.primary} />
      <Text x={92} y={72} textAnchor='middle' fontFamily={SCENE_FONT} fontSize={13} fill={c.onPrimary}>
        Us two
      </Text>
      <Rect x={214} y={54} width={72} height={26} rx={13} fill={c.primary} />
      <Text x={250} y={72} textAnchor='middle' fontFamily={SCENE_FONT} fontSize={13} fill={c.onPrimary}>
        Family
      </Text>
      <PipShapes transform='translate(146 18) scale(0.25)' />
    </SceneCard>
  );
}
