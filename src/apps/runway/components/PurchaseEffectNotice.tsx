import SensitiveValue from '@/components/SensitiveValue';
import InlineNotice from '@/components/InlineNotice';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useAppSelector } from '@/store';
import { formatCents } from '@/utils/moneyUtils';
import { PURCHASE_COST_WORDS } from '@apps/runway/constants';
import { MaskedText } from '@apps/runway/components/MaskedText';
import NeedsALookRow from '@apps/runway/components/NeedsALookRow';
import { selectItemLooks } from '@apps/runway/store/selectors/runwaySelectors';
import { describeEnvelopeFigure } from '@apps/runway/utils/purchaseText';

const SHOWN = 3;

export interface EnvelopeChange {
  id: string;
  name: string;
  beforeCents: number;
  afterCents: number;
  /** An event on the horizon, whose shortfall is said in a sentence of its own. */
  isHorizon?: boolean;
}

interface PurchaseEffectNoticeProps {
  changes: readonly EnvelopeChange[];
  /** How far Free to Spend falls; negative when it rises. */
  freeDropCents: number;
}

const figure = (cents: number) => {
  const { value, word } = describeEnvelopeFigure('track', cents);
  return `${value} ${word}`;
};

/** Before a purchase is saved, what each envelope it touches has now and will have after, and what Free to Spend does when it moves. */
function PurchaseEffectNotice({
  changes,
  freeDropCents,
}: PurchaseEffectNoticeProps) {
  const { isHidden } = useValuesHidden();
  const looks = useAppSelector(selectItemLooks);
  const isWorseOver = (change: EnvelopeChange) =>
    change.afterCents < 0 && change.afterCents < change.beforeCents;
  const isOver = changes.some(isWorseOver);
  if (changes.length === 0 && (freeDropCents === 0 || isHidden)) return null;
  if (isHidden && isOver) return <NeedsALookRow />;

  const isHorizonOver = (change: EnvelopeChange) =>
    change.isHorizon === true && isWorseOver(change);
  const horizonShort = changes.filter(isHorizonOver);
  const shown = [
    ...changes.filter(
      (change) => isWorseOver(change) && !isHorizonOver(change),
    ),
    ...changes.filter((change) => !isWorseOver(change)),
  ].slice(0, SHOWN);
  const rest = changes.length - shown.length - horizonShort.length;
  const freeLine =
    freeDropCents > 0
      ? `Free to Spend drops by ${formatCents(freeDropCents)}.`
      : `Free to Spend goes up by ${formatCents(-freeDropCents)}.`;

  return (
    <div role='status'>
      <InlineNotice tone={isOver ? 'warning' : 'info'}>
        {shown.length > 0 && (
          <ul className='space-y-2'>
            {shown.map((change) => (
              <li key={change.id}>
                <span className='block font-medium break-words'>
                  {[looks.get(change.id)?.emoji, change.name]
                    .filter(Boolean)
                    .join(' ')}
                </span>
                <span className='block tabular-nums'>
                  <SensitiveValue className='text-muted-foreground'>
                    {formatCents(change.beforeCents)}
                  </SensitiveValue>
                  {' → '}
                  <SensitiveValue className='font-semibold'>
                    {figure(change.afterCents)}
                  </SensitiveValue>
                </span>
              </li>
            ))}
          </ul>
        )}
        {horizonShort.map((change) => (
          <p key={change.id} className='mt-1 first:mt-0'>
            {PURCHASE_COST_WORDS.freeShort(
              change.name,
              formatCents(Math.max(0, change.beforeCents)),
              formatCents(-change.afterCents),
            )}
          </p>
        ))}
        {rest > 0 && (
          <p className='text-muted-foreground mt-1'>and {rest} more</p>
        )}
        {freeDropCents !== 0 &&
          !isHidden &&
          !(horizonShort.length > 0 && changes.length === 1) && (
            <p className='mt-1'>{freeLine}</p>
          )}
      </InlineNotice>
    </div>
  );
}

/** Which envelope ran out and where the rest of the purchase would come from. */
export function SpillNotice({ lines }: { lines: readonly string[] }) {
  return (
    <div role='status'>
      <InlineNotice tone='info'>
        {lines.map((line) => (
          <p key={line} className='mt-1 first:mt-0'>
            <MaskedText>{line}</MaskedText>
          </p>
        ))}
      </InlineNotice>
    </div>
  );
}

/** What a purchase does to a card's balance, in a box of its own beside the envelope notice so each says one thing. */
export function CardChargeNotice({ line }: { line: string }) {
  return (
    <div role='status'>
      <InlineNotice tone='info'>
        <MaskedText>{line}</MaskedText>
      </InlineNotice>
    </div>
  );
}

export default PurchaseEffectNotice;
