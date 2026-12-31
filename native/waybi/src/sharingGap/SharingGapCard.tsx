import { Button } from '@moondreams/native-ui';
import { ActivityIndicator, type LayoutChangeEvent, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { TellCard } from '@/components/TellCard';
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
  const laidOut = (event: LayoutChangeEvent) => {
    // Test builds log when each card is on screen, to tell a late card from a phone check's slow look.
    if (__DEV__) console.log(`[Sharing card] ${phase.kind}`);
    onLayout?.(event);
  };
  // It only tells, so it has no button; a tap says more when power saving was the likely reason.
  if (phase.kind === 'back') {
    return (
      <TellCard
        testID='sharing-gap-back'
        surface='map'
        title={title}
        body={body}
        more='Tap to learn more.'
        onOpen={phase.gap.saver ? onLearnMore : undefined}
        onClose={onClose}
        onLayout={laidOut}
      />
    );
  }
  return (
    <View
      testID={`sharing-gap-${phase.kind}`}
      accessibilityLiveRegion='polite'
      onLayout={laidOut}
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
        {phase.kind === 'failed' ? (
          <Button testID='sharing-gap-start' size='sm' className='mt-2 self-start' onPress={onStartAgain}>
            Start sharing again
          </Button>
        ) : null}
      </View>
    </View>
  );
}
