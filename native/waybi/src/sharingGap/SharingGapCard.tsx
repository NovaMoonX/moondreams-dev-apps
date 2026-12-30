import { Button } from '@moondreams/native-ui';
import { X } from 'lucide-react-native';
import { ActivityIndicator, type LayoutChangeEvent, Pressable, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { formatClock } from '@/data/clock';

import { type GapPhase, gapWords } from './gapModel';

/**
 * Sharing that stopped, on the map just above the people list, in the What's new card's place and shape (Nova, Dec 29,
 * drawings power-saving-1): it's starting again, it's back and what was missed, or it isn't back and the button tries
 * again. Only the last has a strong button, since opening Waybi already does the rest.
 */
export function SharingGapCard({
  phase,
  nowMs,
  onClose,
  onLearnMore,
  onStartAgain,
  onLayout,
}: {
  phase: GapPhase;
  nowMs: number;
  onClose: () => void;
  onLearnMore: () => void;
  onStartAgain: () => void;
  onLayout?: (event: LayoutChangeEvent) => void;
}) {
  const plum = String(useCSSVariable('--color-primary') ?? '');
  const { title, body } = gapWords(phase, (ms) => formatClock(ms, nowMs));
  return (
    <View
      testID={`sharing-gap-${phase.kind}`}
      accessibilityLiveRegion='polite'
      onLayout={(event: LayoutChangeEvent) => {
        // Test builds log when each card is on screen, to tell a late card from a phone check's slow look.
        if (__DEV__) console.log(`[Sharing card] ${phase.kind}`);
        onLayout?.(event);
      }}
      className='bg-popover border-border w-full max-w-[560px] flex-row items-start gap-3 rounded-[20px] border py-3 pl-4 pr-1'
    >
      {phase.kind === 'starting' ? (
        <View className='self-center'>
          <ActivityIndicator size='small' color={plum} />
        </View>
      ) : null}
      <View className='min-w-0 flex-1 gap-0.5 pr-3'>
        <Text className='font-sans-extrabold text-foreground text-[15px]'>{title}</Text>
        <Text className='text-muted-foreground font-sans text-[13px]'>{body}</Text>
        {phase.kind === 'back' && phase.gap.saver ? (
          <Button
            testID='sharing-gap-learn'
            size='sm'
            variant='outline'
            className='mt-2 self-start'
            onPress={onLearnMore}
          >
            Learn more
          </Button>
        ) : null}
        {phase.kind === 'failed' ? (
          <Button testID='sharing-gap-start' size='sm' className='mt-2 self-start' onPress={onStartAgain}>
            Start sharing again
          </Button>
        ) : null}
      </View>
      {phase.kind === 'back' ? <CloseCard label="Close You're sharing again" onPress={onClose} /> : null}
    </View>
  );
}

/** The × at a card's top right, 48pt to touch. */
export function CloseCard({ label, onPress }: { label: string; onPress: () => void }) {
  const muted = String(useCSSVariable('--color-muted-foreground') ?? '');
  return (
    <Pressable
      testID='sharing-card-close'
      accessibilityRole='button'
      accessibilityLabel={label}
      onPress={onPress}
      className='-mt-2 size-12 shrink-0 items-center justify-center active:opacity-80'
    >
      <X size={18} color={muted} strokeWidth={2.5} />
    </Pressable>
  );
}
