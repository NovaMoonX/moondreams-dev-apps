import { Button, Sheet } from '@moondreams/native-ui';
import { View } from 'react-native';

import { TOLD_LINE, TOLD_TITLE } from './lookedModel';

/** Shown once, the first time a look at someone would count (owner, Dec 29): people can see that you looked. */
export function LookedTold({ isOpen, onTold }: { isOpen: boolean; onTold: () => void }) {
  return (
    <Sheet
      isOpen={isOpen}
      onClose={onTold}
      title={TOLD_TITLE}
      description={TOLD_LINE}
      footer={
        <Button testID='looked-told-ok' size='full' onPress={onTold}>
          Got it
        </Button>
      }
    >
      <View />
    </Sheet>
  );
}
