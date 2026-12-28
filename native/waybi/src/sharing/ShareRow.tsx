import { Button } from '@moondreams/native-ui';

import { PersonPicture } from '@/components/PersonPicture';
import { useCirclePhotos } from '@/data/photos';

import { shortClock } from './clock';
import { Row, RowLine } from './parts';

/** Someone you share with one to one: until when, your note to them, and **Stop**. */
export function ShareRow({
  uid,
  name,
  cid,
  until,
  note,
  nowMs,
  onStop,
}: {
  uid: string;
  name: string;
  /** A circle you're both in, where their photo is; null when there is none any more. */
  cid: string | null;
  until: number;
  note: string | null;
  nowMs: number;
  onStop: () => void;
}) {
  const photo = useCirclePhotos(cid)[uid] ?? null;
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
      <RowLine>{`Until ${shortClock(until, nowMs)}`}</RowLine>
      {note ? <RowLine lines={1}>{note}</RowLine> : null}
    </Row>
  );
}
