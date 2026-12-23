import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import InlineNotice from '@/components/InlineNotice';
import {
  Activity,
  Bell,
  CheckCheck,
  ChevronRight,
  EyeOff,
  Gauge,
  History,
  Landmark,
  Link2,
  ListOrdered,
  Mail,
  Shuffle,
  Trash2,
  Vault,
  Wallet,
} from 'lucide-react';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import AppToggle from '@/components/AppToggle';
import GatesClosedNote from '@/components/GatesClosedNote';
import LogoCredit from '@/components/LogoCredit';
import { PillGroup } from '@/components/PillGroup';
import Subview from '@/components/Subview';
import SettingsRowWithSwitch from '@/components/SettingsRow';
import FormSheet from '@/components/FormSheet';
import TrustBrowserRow from '@/components/TrustBrowserRow';
import { useIsGateOpen } from '@/hooks/useFeatureGates';
import { useAuth } from '@/hooks/useAuth';
import { devicePushQueryOptions } from '@/lib/notifications/notificationsQueries';
import { canKeepDeviceSecrets } from '@/lib/security';
import { useNow } from '@/hooks/useNow';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useAppSelector } from '@/store';
import { hasBrandLogos } from '@/utils/brandLogoUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatDateOrdinalUTC, formatTimeAgo } from '@/utils/formatUtils';
import {
  ALERT_WORDS,
  DELETE_PLAN_WORDS,
  EMAIL_PURCHASES_GATE_ID,
  LINK_WORDS,
  MADE_UP_WORDS,
  NOTIFY_WORDS,
  DEFAULT_NOTIFY_HOUR,
  SETTINGS_GROUP_WORDS,
  SETTINGS_WORDS,
  SORTING_WORDS,
  STANCE_HELP,
  STANCE_LABELS,
  STANCES,
  TRACKING_WORDS,
  TRUSTED_BROWSER_WORDS,
  WALLET_CARD_WORDS,
} from '@apps/runway/constants';
import { ActionSection } from '@apps/runway/components/ActionSection';
import BankLogo from '@apps/runway/components/BankLogo';
import { EMAIL_WORDS } from '@apps/runway/components/emailWords';
import AskSettings from '@apps/runway/components/ask/AskSettings';
import RecapDebug from '@apps/runway/components/recap/RecapDebug';
import RecapSettingsRow from '@apps/runway/components/recap/RecapSettingsRow';
import SortingPausedRow from '@apps/runway/components/SortingPausedRow';
import { getOpenPeriod, isTrackingLevel } from '@apps/runway/engine/level';
import { useCanLinkBank } from '@apps/runway/hooks/useCanLinkBank';
import SetupDebugRows from '@apps/runway/screens/start/SetupDebugRows';
import EmailPurchasesScreen from '@apps/runway/screens/plan/EmailPurchasesScreen';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import { runwayKeyStore } from '@apps/runway/queries/runwayKeyQueries';
import BankSheet from '@apps/runway/screens/link/BankSheet';
import LinkBankScreen from '@apps/runway/screens/link/LinkBankScreen';
import { isStandInLogo } from '@apps/runway/utils/bankLogo';
import { findTwinOf } from '@apps/runway/engine/twinLinks';
import { formatNotifyHour } from '@apps/runway/utils/notifyTime';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';
import { setStance } from '@apps/runway/store/actions/planActions';
import {
  selectAccounts,
  selectStance,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { OpenLink, Stance } from '@apps/runway/types';
import {
  countBroughtIn,
  describeUnfinishedLink,
  isUnfinishedLink,
} from '@apps/runway/utils/linkText';
import {
  readHidesOnOpen,
  saveHidesOnOpen,
} from '@apps/runway/utils/hideOnOpen';

const stanceOptions = STANCES.map((value) => ({
  value,
  label: STANCE_LABELS[value],
}));

interface SettingsRowProps {
  icon: ReactNode;
  label: string;
  value: string;
  isDestructive?: boolean;
  /** The last row of a frame that holds several: the frame draws the border. */
  isGrouped?: boolean;
  /** A row inside a frame with more rows under it. */
  isMiddle?: boolean;
  onOpen: () => void;
}

/** A row that opens a settings view, drawn like the stance's summary row so the screen has one anatomy. */
function SettingsRow({
  icon,
  label,
  value,
  isDestructive = false,
  isGrouped = false,
  isMiddle = false,
  onOpen,
}: SettingsRowProps) {
  return (
    <Button
      type='button'
      variant='tertiary'
      className={join(
        'hover:bg-muted text-foreground! h-auto min-h-16 w-full items-start justify-start gap-3 px-3! py-2 text-left font-normal whitespace-normal',
        isMiddle
          ? 'rounded-none'
          : isGrouped
            ? 'rounded-none rounded-b-2xl'
            : 'border-border rounded-2xl border',
      )}
      onClick={onOpen}
    >
      <span
        className={join(
          'mt-0.5 grid size-10 shrink-0 place-items-center rounded-full [&_svg]:size-5',
          isDestructive
            ? 'bg-destructive/10 text-destructive'
            : 'bg-accent text-accent-foreground',
        )}
        aria-hidden='true'
      >
        {icon}
      </span>
      <span className='flex min-h-11 min-w-0 flex-1 flex-col justify-center'>
        <span
          className={join(
            'block text-base',
            isDestructive && 'text-destructive',
          )}
        >
          {label}
        </span>
        <span className='text-muted-foreground block text-sm'>{value}</span>
      </span>
      <ChevronRight
        className='text-muted-foreground mt-3 -ml-1 size-5 shrink-0'
        aria-hidden='true'
      />
    </Button>
  );
}

interface SettingsScreenProps {
  onClose: () => void;
  onOpenDoneForYou?: () => void;
}

/** How the whole plan reads a range of pay or a bill; one pay line or bill can plan at its own end instead. */
function SettingsScreen({ onClose, onOpenDoneForYou }: SettingsScreenProps) {
  const { user } = useAuth();
  const stance = useAppSelector(selectStance);
  const periods = useAppSelector(
    (state) => state.runway.plan?.trackingPeriods ?? [],
  );
  const { openSettingsView, openFromSettings } = useRunwayUrlState();
  const accountCount = useAppSelector((state) => selectAccounts(state).length);
  const uid = user?.uid ?? '';
  const [hidesOnOpen, setHidesOnOpen] = useState(() => readHidesOnOpen(uid));
  const open = getOpenPeriod(periods);
  const [error, setError] = useState<string | null>(null);
  const canLink = useCanLinkBank();
  const freeAlertCount = useAppSelector(
    (state) =>
      state.runway.alerts.filter((alert) => alert.target.kind === 'freeToSpend')
        .length,
  );
  const level = useAppSelector(selectLevel);
  const canEmail =
    useIsGateOpen('runway', EMAIL_PURCHASES_GATE_ID) && level !== 'plan';
  const [isEmailOpen, setIsEmailOpen] = useState(false);
  const deviceState = useQuery({
    ...devicePushQueryOptions(user?.uid ?? ''),
    enabled: canLink && user !== null,
  }).data;
  const isDeviceOn = deviceState === undefined || deviceState === 'on';
  const plan = useAppSelector((state) => state.runway.plan);
  const links = useAppSelector((state) => state.runway.links);
  const unfinished = links.filter(isUnfinishedLink);
  const finished = links.filter((link) => !isUnfinishedLink(link));
  const hasLogoByName = useAppSelector((state) => {
    const hasNoLink = (linkId: string | null) =>
      linkId === null || !state.runway.links.some((link) => link.id === linkId);
    return (
      state.runway.accounts.some(
        (account) =>
          account.archivedAt === null &&
          hasNoLink(account.linkId) &&
          isStandInLogo(null, account.institution),
      ) ||
      state.runway.cards.some(
        (card) =>
          card.archivedAt === null &&
          hasNoLink(card.linkId) &&
          isStandInLogo(null, card.issuer),
      )
    );
  });
  const describeBankRow = (link: OpenLink) => {
    const since = formatTimeAgo(link.lastSyncAt ?? link.createdAt, now, true);
    if (link.status === 'revoked') {
      return LINK_WORDS.unlinkedFact;
    }
    if (findTwinOf(link, links) !== null) return LINK_WORDS.twinRowValue;
    if (link.status === 'needsAttention') {
      return LINK_WORDS.needsSignInRowValue(since);
    }
    return LINK_WORDS.linkedRowValue(countBroughtIn(link), since);
  };
  const now = useNow(60_000);
  const { isScrambled, setScrambled } = useValuesHidden();
  const [openBankId, setOpenBankId] = useState<string | null>(null);
  const [linking, setLinking] = useState<{
    resume: OpenLink | null;
    addTo: OpenLink | null;
  } | null>(null);

  const [isStanceOpen, setIsStanceOpen] = useState(false);
  const choose = async (next: Stance) => {
    if (!user) return;
    setError(null);
    try {
      await setStance(user.uid, next);
    } catch (saveError) {
      setError(getErrorMessage(saveError, 'The stance did not save.'));
    }
  };

  return (
    <Subview title='Settings' onClose={onClose}>
      <div className='space-y-6'>
        <p className='text-muted-foreground text-sm'>
          {SETTINGS_WORDS.subtitle}
        </p>
        <div className='border-border divide-border divide-y rounded-2xl border'>
          <SettingsRow
            isMiddle
            icon={<Vault />}
            label={SETTINGS_WORDS.accounts}
            value={SETTINGS_WORDS.accountCount(accountCount)}
            onOpen={() => openFromSettings('accounts')}
          />
          <SettingsRow
            isMiddle
            icon={<ListOrdered />}
            label={SETTINGS_WORDS.priorities}
            value={SETTINGS_WORDS.prioritiesSub}
            onOpen={() => openFromSettings('priorities')}
          />
          <SettingsRow
            isMiddle
            icon={<History />}
            label={SETTINGS_WORDS.history}
            value={SETTINGS_WORDS.historySub}
            onOpen={() => openFromSettings('changeLog')}
          />
          {onOpenDoneForYou && (
            <SettingsRow
              isMiddle
              icon={<CheckCheck />}
              label={SETTINGS_WORDS.doneForYou}
              value={SETTINGS_WORDS.doneForYouSub}
              onOpen={onOpenDoneForYou}
            />
          )}
        </div>
        <ul className='border-border divide-border divide-y rounded-2xl border px-3'>
          <SettingsRowWithSwitch
            icon={<EyeOff className='size-5' />}
            title={SETTINGS_WORDS.hideOnOpen}
            description={SETTINGS_WORDS.hideOnOpenSub}
            control={
              <AppToggle
                aria-label={SETTINGS_WORDS.hideOnOpen}
                checked={hidesOnOpen}
                onCheckedChange={(isOn) => {
                  setHidesOnOpen(isOn);
                  saveHidesOnOpen(uid, isOn);
                }}
              />
            }
          />
          <RecapSettingsRow />
        </ul>
        <RecapDebug />
        <AskSettings />
        <ActionSection caption={SETTINGS_GROUP_WORDS.planning}>
          <div className='border-border divide-border divide-y rounded-2xl border'>
            <SettingsRow
              isMiddle
              icon={<Gauge />}
              label='Planning stance'
              value={STANCE_LABELS[stance]}
              onOpen={() => setIsStanceOpen(true)}
            />
            <SettingsRow
              isGrouped
              icon={<Activity />}
              label={TRACKING_WORDS.rowLabel}
              value={
                open === null
                  ? 'Plan only'
                  : `${open.linkedFrom ? 'Link' : 'Track'}, since ${formatDateOrdinalUTC(open.from)}`
              }
              onOpen={() => openSettingsView('tracking')}
            />
          </div>
        </ActionSection>
        {canLink && (
          <ActionSection caption={LINK_WORDS.yourBank}>
            <div className='border-border divide-border divide-y overflow-hidden rounded-2xl border'>
              {unfinished.map((link) => (
                <SettingsRow
                  key={link.id}
                  isMiddle
                  icon={<Link2 />}
                  label={LINK_WORDS.unfinishedRow(link.institutionName)}
                  value={describeUnfinishedLink(link)}
                  onOpen={() => setLinking({ resume: link, addTo: null })}
                />
              ))}
              {finished.map((link) => (
                <SettingsRow
                  key={link.id}
                  isMiddle
                  icon={
                    <BankLogo
                      link={link}
                      name={link.institutionName}
                      className='border-border size-10 rounded-full border p-1.5'
                      fallback={<Landmark />}
                    />
                  }
                  label={link.institutionName}
                  value={describeBankRow(link)}
                  onOpen={() => setOpenBankId(link.id)}
                />
              ))}
              <SettingsRow
                isMiddle
                icon={<Landmark />}
                label={LINK_WORDS.settingsRow}
                value={LINK_WORDS.settingsRowHelp}
                onOpen={() => setLinking({ resume: null, addTo: null })}
              />
            </div>
            {hasBrandLogos() &&
              (hasLogoByName ||
                finished.some((link) =>
                  isStandInLogo(link, link.institutionName),
                )) && <LogoCredit subject='Some bank logos' className='px-1' />}
          </ActionSection>
        )}
        {canEmail && (
          <ActionSection caption={EMAIL_WORDS.rowCaption}>
            <SettingsRow
              icon={<Mail />}
              label={EMAIL_WORDS.title}
              value={EMAIL_WORDS.rowSub}
              onOpen={() => setIsEmailOpen(true)}
            />
          </ActionSection>
        )}
        {canLink && (
          <ActionSection caption={SORTING_WORDS.caption}>
            <SortingPausedRow />
          </ActionSection>
        )}
        {isTrackingLevel(level) && (
          <ActionSection caption={NOTIFY_WORDS.sectionCaption}>
            <SettingsRow
              icon={<Bell />}
              label={NOTIFY_WORDS.rowLabel}
              value={
                canLink && plan?.notify?.needsHome
                  ? (isDeviceOn
                      ? NOTIFY_WORDS.rowOn
                      : NOTIFY_WORDS.rowOnDeviceOff)(
                      formatNotifyHour(plan.notifyHour ?? DEFAULT_NOTIFY_HOUR),
                    )
                  : canLink
                    ? NOTIFY_WORDS.rowOff
                    : freeAlertCount === 0
                      ? ALERT_WORDS.rowEmpty
                      : ALERT_WORDS.rowCount(freeAlertCount)
              }
              onOpen={() => openSettingsView('notifications')}
            />
          </ActionSection>
        )}
        <ActionSection caption={WALLET_CARD_WORDS.sectionCaption}>
          <SettingsRow
            icon={<Wallet />}
            label={WALLET_CARD_WORDS.rowLabel}
            value={
              plan?.walletCardAt != null
                ? WALLET_CARD_WORDS.rowOn
                : WALLET_CARD_WORDS.rowOff
            }
            onOpen={() => openSettingsView('wallet')}
          />
        </ActionSection>
        {user && canKeepDeviceSecrets() && (
          <ActionSection caption={TRUSTED_BROWSER_WORDS.caption}>
            <TrustBrowserRow
              store={runwayKeyStore}
              uid={user.uid}
              appName='Runway'
            />
          </ActionSection>
        )}
        <ActionSection caption={MADE_UP_WORDS.caption}>
          <ul className='border-border rounded-2xl border px-3'>
            <SettingsRowWithSwitch
              icon={<Shuffle className='size-5' />}
              title={MADE_UP_WORDS.label}
              description={MADE_UP_WORDS.help}
              control={
                <AppToggle
                  aria-label={MADE_UP_WORDS.label}
                  checked={isScrambled}
                  onCheckedChange={setScrambled}
                />
              }
            />
          </ul>
        </ActionSection>
        <SetupDebugRows />
        <ActionSection caption={SETTINGS_GROUP_WORDS.plan}>
          <SettingsRow
            icon={<Trash2 />}
            label={DELETE_PLAN_WORDS.rowLabel}
            value={DELETE_PLAN_WORDS.rowHelp}
            isDestructive
            onOpen={() => openSettingsView('delete')}
          />
        </ActionSection>
        {!canLink && hasBrandLogos() && hasLogoByName && (
          <LogoCredit subject='Some bank logos' className='px-1' />
        )}
        <GatesClosedNote appId='runway' />
      </div>
      {openBankId && (
        <BankSheet
          linkId={openBankId}
          onClose={() => setOpenBankId(null)}
          onLinkAgain={() => {
            setOpenBankId(null);
            setLinking({ resume: null, addTo: null });
          }}
          onAddMore={(link) => {
            setOpenBankId(null);
            setLinking({ resume: null, addTo: link });
          }}
          onPickNew={(link) => {
            setOpenBankId(null);
            setLinking({ resume: link, addTo: null });
          }}
        />
      )}
      {isEmailOpen && (
        <EmailPurchasesScreen onClose={() => setIsEmailOpen(false)} />
      )}
      {linking && (
        <LinkBankScreen
          resume={linking.resume}
          addTo={linking.addTo}
          onClose={() => setLinking(null)}
        />
      )}
      {isStanceOpen && (
        <FormSheet
          isOpen
          title='Planning stance'
          onClose={() => setIsStanceOpen(false)}
        >
          <div className='space-y-4 pb-2'>
            <PillGroup
              label='Planning stance'
              options={stanceOptions}
              value={stance}
              onChange={(next) => void choose(next)}
            />
            <InlineNotice tone='info'>{STANCE_HELP[stance]}</InlineNotice>
            <p className='text-muted-foreground text-sm'>
              {SETTINGS_GROUP_WORDS.rangeNote}
            </p>
            {error && (
              <p className='text-destructive text-sm' role='alert'>
                {error}
              </p>
            )}
          </div>
        </FormSheet>
      )}
    </Subview>
  );
}

export default SettingsScreen;
