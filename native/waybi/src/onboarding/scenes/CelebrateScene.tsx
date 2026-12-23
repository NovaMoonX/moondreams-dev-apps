import { Circle, Ellipse, Rect } from 'react-native-svg';

import { PipShapes } from '@/onboarding/Pip';
import { useSceneColors } from '@/onboarding/sceneColors';
import { SKIN } from '@/theme/colors';

import { Person, SceneCard } from './parts';

// You're in (unDraw "Celebration"): four people, Pip in the middle and confetti.
export function CelebrateScene() {
  const c = useSceneColors();
  return (
    <SceneCard height={210}>
      <Ellipse cx={171} cy={196} rx={150} ry={10} fill={c.bg} opacity={0.7} />
      <Person
        x={74}
        y={196}
        scale={0.85}
        body={c.icon}
        skin={SKIN.light}
        fig={c.fig}
      />
      <Person
        x={268}
        y={196}
        scale={0.85}
        body={c.figSoft}
        skin={SKIN.deep}
        fig={c.fig}
      />
      <Person
        x={118}
        y={196}
        scale={0.95}
        body={c.primary}
        skin={SKIN.medium}
        fig={c.fig}
      />
      <Person
        x={224}
        y={196}
        scale={0.95}
        body={c.primary}
        skin={SKIN.light}
        fig={c.fig}
      />
      <PipShapes transform='translate(136 66) scale(0.35)' />
      <Rect
        x={40}
        y={40}
        width={10}
        height={5}
        rx={2}
        fill={c.primary}
        transform='rotate(-25 45 42)'
      />
      <Rect
        x={290}
        y={34}
        width={10}
        height={5}
        rx={2}
        fill={c.live}
        transform='rotate(30 295 36)'
      />
      <Circle cx={110} cy={40} r={4} fill={c.icon} />
      <Circle cx={246} cy={58} r={5} fill={c.live} />
      <Rect
        x={200}
        y={24}
        width={9}
        height={5}
        rx={2}
        fill={c.primary}
        transform='rotate(15 204 26)'
      />
      <Circle cx={30} cy={110} r={3} fill={c.primary} />
      <Circle cx={314} cy={120} r={3.5} fill={c.icon} />
    </SceneCard>
  );
}
