import { Button } from '@moondreams/native-ui';

import { useMyShareBadge } from '@/circles/MyLevelBadge';
import { PersonPicture } from '@/components/PersonPicture';
import { shortClock } from '@/data/clock';
import { useCirclePhotos } from '@/data/photos';
import type { LivePause } from '@/live/liveDot';

import { Row, RowLine } from './parts';
import { LIVE_UNREAD, SeesLine } from './SeesLine';
import { shareSeesNow } from './seesNow';

/** Someone you share with one to one: what they see of you now, until when, your note to them, and **Stop**. */
export function ShareRow({
  uid,
  name,
  cid,
  until,
  note,
  nowMs,
  pause,
  noSignal,
  onStop,
}: {
  uid: string;
  name: string;
  /** A circle you're both in, where their photo is; null when there is none any more. */
  cid: string | null;
  until: number;
  note: string | null;
  nowMs: number;
  /** Why this phone's Live isn't at full pace, as for a circle's row. */
  pause: LivePause | null | undefined;
  noSignal: boolean;
  onStop: () => void;
}) {
  const photo = useCirclePhotos(cid)[uid] ?? null;
  const badge = useMyShareBadge({ pause, noSignal }) ?? LIVE_UNREAD;
  return (
    <Row
      testID={`sharing-share-${uid}`}
      mark={<PersonPicture uid={uid} name={name} photo={photo} />}
      title={name}
      isName
      action={
        <Button
          testID={`stop-share-${uid}`}
          size='sm'
          variant='secondary'
          accessibilityLabel={`Stop sharing with ${name}`}
          onPress={onStop}
        >
          Stop
        </Button>
      }
    >
      <SeesLine tone={badge.tone} {...shareSeesNow(badge, shortClock(until, nowMs))} />
      {note ? <RowLine lines={3}>{note}</RowLine> : null}
    </Row>
  );
}
