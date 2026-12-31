import { useEffect, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StatusBar, Text, View } from 'react-native';
import { KeyboardController } from 'react-native-keyboard-controller';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export type ViewerPicture = {
  uri: string;
  /** What the picture is, for a screen reader; its place in the set is added when there are several. */
  label: string;
};

export type PictureViewerProps = {
  /** Every picture of the set, in order, not only the tapped one: with several, a swipe slides between them. */
  pictures: readonly ViewerPicture[];
  isOpen: boolean;
  onClose: () => void;
  /** The one that was tapped. */
  startIndex?: number;
};

/** One picture, whole, never cropped. It says so when it can't be shown rather than leaving a black screen. */
function Page({ picture, label }: { picture: ViewerPicture; label: string }) {
  const [isBroken, setIsBroken] = useState(false);
  if (isBroken)
    return (
      <View className='flex-1 items-center justify-center'>
        <Text className='font-sans text-center text-base text-white'>Couldn’t open this picture.</Text>
      </View>
    );
  return (
    <Image
      source={{ uri: picture.uri }}
      accessible
      accessibilityRole='image'
      accessibilityLabel={label}
      accessibilityIgnoresInvertColors
      resizeMode='contain'
      onError={() => setIsBroken(true)}
      className='flex-1'
    />
  );
}

/** What the open viewer draws. Its own component, so each opening starts at the picture that was tapped. */
function Viewer({ pictures, onClose, startIndex }: Required<Omit<PictureViewerProps, 'isOpen'>>) {
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(startIndex);
  const [width, setWidth] = useState(0);
  const isMany = pictures.length > 1;
  const labelOf = (at: number) => (isMany ? `${pictures[at].label}, ${at + 1} of ${pictures.length}` : pictures[at].label);

  // A keyboard left open on the screen underneath would cover the picture.
  useEffect(() => {
    void KeyboardController.dismiss();
  }, []);

  const renderPictures = () => {
    if (pictures.length === 0) return null;
    if (!isMany)
      return (
        <View className='flex-1 px-4'>
          <Page picture={pictures[0]} label={labelOf(0)} />
        </View>
      );
    if (width === 0) return null;
    return (
      // Made again when the width changes (a foldable opening), so it lands on the same picture, not between two.
      <ScrollView
        key={width}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        contentOffset={{ x: index * width, y: 0 }}
        scrollEventThrottle={32}
        onScroll={(event) => setIndex(Math.min(pictures.length - 1, Math.max(0, Math.round(event.nativeEvent.contentOffset.x / width))))}
      >
        {pictures.map((picture, at) => (
          <View key={at} className='px-4' style={{ width }}>
            <Page picture={picture} label={labelOf(at)} />
          </View>
        ))}
      </ScrollView>
    );
  };

  return (
    <View
      className='flex-1 bg-black'
      accessibilityViewIsModal
      onAccessibilityEscape={onClose}
      style={{ paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, 16), paddingLeft: insets.left, paddingRight: insets.right }}
    >
      {/* Black in both themes, so a picture of a light screen never reads as the screen itself; the clock turns white. */}
      <StatusBar barStyle='light-content' />
      {/* A row of its own, so Close never covers the picture. */}
      <View className='min-h-16 flex-row items-center justify-between px-4 py-2'>
        <Text className='font-sans-bold min-w-0 flex-1 text-base text-white' style={{ fontVariant: ['tabular-nums'] }}>
          {isMany ? `${index + 1} of ${pictures.length}` : ''}
        </Text>
        <Pressable
          testID='close-picture'
          accessibilityRole='button'
          accessibilityLabel='Close'
          onPress={onClose}
          className='size-12 items-center justify-center rounded-full bg-white/20 active:opacity-70'
        >
          <View className='absolute h-[2.5px] w-5 rounded-full bg-white' style={{ transform: [{ rotate: '45deg' }] }} />
          <View className='absolute h-[2.5px] w-5 rounded-full bg-white' style={{ transform: [{ rotate: '-45deg' }] }} />
        </Pressable>
      </View>
      <View className='flex-1' onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
        {renderPictures()}
      </View>
    </View>
  );
}

/**
 * A picture in full view over the screen it's on: what a tap on any small picture opens (`mobile-design.md` "A small
 * picture opens in full view"). It sits on top of the screen, so closing it returns there with nothing typed lost. The
 * Close button, Android's Back and a screen reader's escape all close it. The site's counterpart is `ImageViewer`.
 */
export function PictureViewer({ pictures, isOpen, onClose, startIndex = 0 }: PictureViewerProps) {
  const isStill = useReducedMotion();
  return (
    <Modal visible={isOpen} onRequestClose={onClose} animationType={isStill ? 'none' : 'fade'} statusBarTranslucent navigationBarTranslucent>
      <Viewer pictures={pictures} onClose={onClose} startIndex={startIndex} />
    </Modal>
  );
}
