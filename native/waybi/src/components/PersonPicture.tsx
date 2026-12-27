import { cn } from '@moondreams/native-ui';
import { useState } from 'react';
import { Image, Text, View } from 'react-native';

import { usePinRefresh } from '@/map/pinRefresh';
import { photoUri, type StoredPhoto } from '@/photos/photoModel';

const TONES = ['bg-avatar-1', 'bg-avatar-2', 'bg-avatar-3', 'bg-avatar-4'] as const;

/** The same soft tone for a person everywhere, picked from their account id. */
function toneFor(uid: string): (typeof TONES)[number] {
  const sum = [...uid].reduce((total, char) => total + char.charCodeAt(0), 0);
  return TONES[sum % TONES.length];
}

type Props = {
  uid: string;
  /** Their name as the circle sees it; null when their account has none. */
  name: string | null;
  /** Always given, so nobody shows up as an initial because a screen forgot to ask for their photo. */
  photo: StoredPhoto | null;
  /** How far across, in points. A list row and a map pin use the usual 44. */
  size?: number;
  /** On a break: gray behind an initial, or a faded photo, so "Taking a break" reads at a glance. */
  onBreak?: boolean;
};

/**
 * The one picture of a person in Waybi: their photo, or their initial on their own color when they have none. Every
 * place that shows someone draws this, you included, so a person looks the same wherever they appear (owner, Dec 25:
 * "the indicator for a user should always be the same regardless of where they are in the app"). Rings, badges and a
 * "You" tag go around it (`PersonAvatar`, `MyPin`), never in place of it, and Pip never stands for a person.
 * `npm run check:person-pictures` fails a person drawn any other way.
 *
 * The initial sits under the photo until the photo has loaded, and stays if it fails. Inside a map pin, Android has
 * pictured the pin by then, so the photo asks for it to be pictured again (src/map/pinRefresh.tsx).
 */
export function PersonPicture({ uid, name, photo, size = 44, onBreak = false }: Props) {
  const refresh = usePinRefresh();
  const [read, setRead] = useState<{ uri: string; ok: boolean } | null>(null);
  const uri = photo ? photoUri(photo) : null;
  const loaded = uri !== null && read?.uri === uri ? read.ok : null;
  const settle = (ok: boolean) => {
    if (uri) setRead({ uri, ok });
    refresh();
  };
  const initial = (name?.trim()[0] ?? '?').toUpperCase();
  return (
    <View
      testID={uri && loaded !== false ? 'person-photo' : 'person-initial'}
      className={cn('items-center justify-center overflow-hidden rounded-full', onBreak ? 'bg-paused' : toneFor(uid))}
      style={{ width: size, height: size }}
    >
      {/* Gone once the photo is in, so it never shows through a faded one. */}
      {loaded ? null : (
        <Text
          maxFontSizeMultiplier={1.3}
          className={cn('font-sans-extrabold', onBreak ? 'text-muted-foreground' : 'text-avatar-foreground')}
          style={{ fontSize: Math.round(size * 0.37) }}
        >
          {initial}
        </Text>
      )}
      {uri && loaded !== false ? (
        <Image
          source={{ uri }}
          accessibilityIgnoresInvertColors
          onLoad={() => settle(true)}
          onError={() => settle(false)}
          className={cn('absolute inset-0 h-full w-full rounded-full', onBreak && 'opacity-50')}
        />
      ) : null}
    </View>
  );
}
