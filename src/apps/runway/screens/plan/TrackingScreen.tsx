import { useState } from 'react';

import {
  CalendarRange,
  Check,
  Clock,
  Landmark,
  ReceiptText,
  type LucideIcon,
} from 'lucide-react';
import { useActionModal } from '@moondreamsdev/dreamer-ui/hooks';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import ShowMoreButton from '@/components/ShowMoreButton';
import Subview from '@/components/Subview';
import { useAuth } from '@/hooks/useAuth';
import { useNow } from '@/hooks/useNow';
import { useAppSelector } from '@/store';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import LevelGate from '@apps/runway/components/LevelGate';
import { LEVELS, LEVEL_LABELS, TRACKING_WORDS } from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { getOpenPeriod } from '@apps/runway/engine/level';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { unlinkLink } from '@apps/runway/store/actions/linkActions';
import {
  moveToPlan,
  recordUnlink,
} from '@apps/runway/store/actions/planActions';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import { useCanLinkBank } from '@apps/runway/hooks/useCanLinkBank';
import LinkBankScreen from '@apps/runway/screens/link/LinkBankScreen';
import LineUpScreen from '@apps/runway/screens/plan/LineUpScreen';
import type { Level } from '@apps/runway/types';
import { isLiveLink } from '@apps/runway/utils/linkText';

const PERIODS_PREVIEW = 3;

const LEVEL_ICONS: Record<Level, LucideIcon> = {
  plan: CalendarRange,
  track: ReceiptText,
  link: Landmark,
};

function LevelIcon({ level, isCurrent }: { level: Level; isCurrent: boolean }) {
  const Icon = isCurrent ? Check : LEVEL_ICONS[level];
  return <Icon />;
}

interface TrackingScreenProps {
  onClose: () => void;
}

/** Plan or Track for the whole plan, and the stretches tracking has been on. Moving up lines the money up first; moving down keeps everything. */
function TrackingScreen({ onClose }: TrackingScreenProps) {
  const { user } = useAuth();
  const { confirm } = useActionModal();
  const today = todayAsUtcDate(useNow(60_000));
  const level = useAppSelector(selectLevel);
  const periods = useAppSelector(
    (state) => state.runway.plan?.trackingPeriods ?? [],
  );
  const liveLinks = useAppSelector((state) =>
    state.runway.links.filter(isLiveLink),
  );
  const isLinksLoaded = useAppSelector((state) => state.runway.isLinksLoaded);
  const [isLineUp, setIsLineUp] = useState(false);
  const [isLinking, setIsLinking] = useState(false);
  const canLink = useCanLinkBank();
  const [isAll, setIsAll] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const newestFirst = [...periods].reverse();
  const shown = isAll ? newestFirst : newestFirst.slice(0, PERIODS_PREVIEW);
  const open = getOpenPeriod(periods);

  const stop = async () => {
    if (!user || isBusy) return;
    if (level === 'link' && !isLinksLoaded) {
      setError(TRACKING_WORDS.stopLinksLoading);
      return;
    }
    const banks = liveLinks.map((link) => link.institutionName);
    const isConfirmed = await confirm({
      title: TRACKING_WORDS.stopTitle,
      message:
        banks.length > 0 ? (
          <div className='space-y-3 text-left'>
            <p>{TRACKING_WORDS.stopFromLinkMessage(banks.join(', '))}</p>
            <p>{TRACKING_WORDS.stopFromLinkKept}</p>
          </div>
        ) : (
          TRACKING_WORDS.stopMessage
        ),
      confirmText:
        banks.length > 0
          ? TRACKING_WORDS.stopFromLinkConfirm
          : TRACKING_WORDS.stopConfirm,
      destructive: banks.length > 0,
    });
    if (!isConfirmed) return;
    setIsBusy(true);
    setError(null);
    try {
      await Promise.all(liveLinks.map((link) => unlinkLink(link.id)));
      const encryption = await getRunwayEncryption(user.uid);
      if (banks.length > 0) {
        await recordUnlink(user.uid, encryption, banks.join(', '), false);
      }
      await moveToPlan(user.uid, encryption, today);
    } catch (stopError) {
      setError(getErrorMessage(stopError, 'That did not save.'));
    } finally {
      setIsBusy(false);
    }
  };

  const offered = LEVELS.filter((value) =>
    value === 'link'
      ? canLink || level === 'link'
      : !(value === 'track' && level === 'link'),
  );

  const choose = (next: Level) => {
    if (next === level) return;
    setError(null);
    if (next === 'link') setIsLinking(true);
    else if (next === 'track') setIsLineUp(true);
    else void stop();
  };

  return (
    <>
      <Subview overlay title={TRACKING_WORDS.title} onClose={onClose}>
        <div className='space-y-4'>
          <ActionGroup isRoomy>
            {offered.map((value) => (
              <ActionRow
                key={value}
                isGrouped
                isRoomy
                hasChevron={value !== level}
                icon={<LevelIcon level={value} isCurrent={value === level} />}
                label={LEVEL_LABELS[value]}
                endNote={value === level ? TRACKING_WORDS.current : null}
                subtitle={TRACKING_WORDS.levelHelp[value]}
                onClick={() => choose(value)}
              />
            ))}
          </ActionGroup>
          <LevelGate level='track'>
            {open && (
              <p className='text-muted-foreground px-1 text-sm'>
                Tracking since {formatDateOrdinalUTC(open.from)}.
              </p>
            )}
          </LevelGate>
          {error && (
            <p className='text-destructive text-sm' role='alert'>
              {error}
            </p>
          )}
          {periods.length > 0 && (
            <div className='space-y-2'>
              <h2 className='text-muted-foreground px-1 text-xs font-semibold tracking-wide uppercase'>
                {TRACKING_WORDS.history}
              </h2>
              <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
                {shown.map((period) => (
                  <li
                    key={period.from}
                    className='flex items-center gap-3 p-3 text-sm'
                  >
                    <Clock
                      className='text-muted-foreground size-4 shrink-0'
                      aria-hidden='true'
                    />
                    <span className='min-w-0'>
                      {formatDateOrdinalUTC(period.from)}
                      {period.to === null
                        ? ' to now'
                        : ` to ${formatDateOrdinalUTC(period.to)}`}
                    </span>
                  </li>
                ))}
              </ul>
              {periods.length > PERIODS_PREVIEW && (
                <ShowMoreButton
                  isOpen={isAll}
                  onClick={() => setIsAll((current) => !current)}
                >
                  {isAll ? 'Show fewer' : `Show all ${periods.length}`}
                </ShowMoreButton>
              )}
            </div>
          )}
        </div>
      </Subview>
      {isLinking && <LinkBankScreen onClose={() => setIsLinking(false)} />}
      {isLineUp && level === 'plan' && (
        <LineUpScreen onClose={() => setIsLineUp(false)} />
      )}
    </>
  );
}

export default TrackingScreen;
