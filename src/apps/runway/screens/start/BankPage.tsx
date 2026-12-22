import { useEffect, useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { Google } from '@moondreamsdev/dreamer-ui/symbols';
import { LoaderCircle } from 'lucide-react';

import AppCheckbox from '@/components/AppCheckbox';
import InlineNotice from '@/components/InlineNotice';
import { useAuth } from '@/hooks/useAuth';
import { useAppSelector } from '@/store';
import { MaskedText } from '@apps/runway/components/MaskedText';
import { SETUP_FLOW_WORDS } from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { SCHEDULE_LABELS } from '@apps/runway/engine/engineConstants';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import LinkBankScreen from '@apps/runway/screens/link/LinkBankScreen';
import { noteSetupSignIn } from '@apps/runway/utils/setupStore';
import SetupPage from '@apps/runway/screens/start/SetupPage';
import { ensurePlan } from '@apps/runway/store/actions/planActions';
import {
  applyFoundMoney,
  findRegularMoney,
} from '@apps/runway/utils/findRegularMoney';
import type { SetupAnswers } from '@apps/runway/utils/setupAnswers';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';

const SLOW_AFTER_MS = 20_000;

interface BankPageProps {
  answers: SetupAnswers;
  isPreview: boolean;
  onNext: (next?: SetupAnswers) => void;
}

function BankPage({ answers, isPreview, onNext }: BankPageProps) {
  const { user, signInWithGoogle } = useAuth();
  const uid = user?.uid ?? null;
  const mask = useMaskedText();
  const links = useAppSelector((state) => state.runway.links);
  const purchases = useAppSelector((state) => state.runway.purchases);
  const [isLinking, setIsLinking] = useState(false);
  const [isOpening, setIsOpening] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const [isSlow, setIsSlow] = useState(false);
  const [unticked, setUnticked] = useState<ReadonlySet<string>>(new Set());

  const live = links.filter((link) => link.status !== 'revoked');
  const accountId =
    live
      .flatMap((link) => link.providerAccounts)
      .find((entry) => entry.accountId !== null)?.accountId ?? null;
  const isLinked = live.length > 0;
  const found = findRegularMoney(purchases, todayAsUtcDate());
  const hasFound = found.pay !== null || found.bills.length > 0;
  const isLooking = isLinked && !hasFound && !isSlow;

  useEffect(() => {
    if (!isLooking) return;
    const timer = setTimeout(() => setIsSlow(true), SLOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, [isLooking]);

  const openBank = async () => {
    if (!uid || isPreview) return;
    setHasFailed(false);
    setIsOpening(true);
    try {
      await ensurePlan(uid, await getRunwayEncryption(uid));
      setIsLinking(true);
    } catch (error) {
      console.error('Linking did not open', error);
      setHasFailed(true);
    } finally {
      setIsOpening(false);
    }
  };

  const confirm = () => {
    const next = applyFoundMoney(
      answers,
      {
        pay: unticked.has('pay') ? null : found.pay,
        bills: found.bills.filter((_, index) => !unticked.has(`bill-${index}`)),
      },
      found.pay?.accountId ?? accountId ?? '',
      todayAsUtcDate(),
    );
    onNext({
      ...next,
      payAccountId: next.payAccountId === '' ? null : next.payAccountId,
    });
  };

  const rows = [
    ...(found.pay
      ? [
          {
            id: 'pay',
            text: SETUP_FLOW_WORDS.bankFoundPay(
              formatCents(found.pay.amount.lowCents),
              SCHEDULE_LABELS[found.pay.schedule.kind].toLowerCase(),
            ),
          },
        ]
      : []),
    ...found.bills.map((bill, index) => ({
      id: `bill-${index}`,
      text: SETUP_FLOW_WORDS.bankFoundBill(
        bill.name,
        formatCents(bill.cents),
        formatDateOrdinalUTC(bill.dueOn),
      ),
    })),
  ];

  // A linked bank is used for the balance even when no pay or bill was spotted in it.
  const goOn = (
    <Button
      type='button'
      size='lg'
      variant={isLooking ? 'secondary' : 'primary'}
      onClick={confirm}
    >
      {SETUP_FLOW_WORDS.bankGoOn}
    </Button>
  );

  const instead = (
    <Button
      type='button'
      variant='tertiary'
      className='text-primary! min-h-10 font-medium'
      onClick={() => onNext()}
    >
      {SETUP_FLOW_WORDS.bankSkip}
    </Button>
  );

  if (!uid) {
    return (
      <SetupPage
        title={SETUP_FLOW_WORDS.bankTitle}
        footer={
          <>
            <Button
              type='button'
              size='lg'
              className='gap-2'
              onClick={() => {
                noteSetupSignIn(false);
                void signInWithGoogle();
              }}
            >
              <Google className='size-4' />
              {SETUP_FLOW_WORDS.signIn}
            </Button>
            {instead}
          </>
        }
      >
        <p className='text-muted-foreground'>
          {SETUP_FLOW_WORDS.bankSignInBody}
        </p>
      </SetupPage>
    );
  }

  if (!isLinked) {
    return (
      <SetupPage
        title={SETUP_FLOW_WORDS.bankTitle}
        footer={
          <>
            <Button
              type='button'
              size='lg'
              className='gap-2'
              disabled={isOpening || isPreview}
              onClick={() => void openBank()}
            >
              {isOpening && (
                <LoaderCircle
                  className='size-4 animate-spin'
                  aria-hidden='true'
                />
              )}
              {isOpening
                ? SETUP_FLOW_WORDS.bankOpening
                : SETUP_FLOW_WORDS.bankLink}
            </Button>
            {instead}
          </>
        }
      >
        <p className='text-muted-foreground'>{SETUP_FLOW_WORDS.bankBody}</p>
        {!navigator.onLine && (
          <InlineNotice tone='warning'>
            {SETUP_FLOW_WORDS.bankOffline}
          </InlineNotice>
        )}
        {hasFailed && (
          <InlineNotice tone='warning'>
            {SETUP_FLOW_WORDS.bankFailed}
          </InlineNotice>
        )}
        {isLinking && <LinkBankScreen onClose={() => setIsLinking(false)} />}
      </SetupPage>
    );
  }

  const getTitle = () => {
    if (isLooking) return SETUP_FLOW_WORDS.bankLooking;
    return hasFound
      ? SETUP_FLOW_WORDS.bankFoundTitle
      : SETUP_FLOW_WORDS.bankNothingTitle;
  };

  return (
    <SetupPage
      title={getTitle()}
      footer={
        <>
          {hasFound ? (
            <Button type='button' size='lg' onClick={confirm}>
              {SETUP_FLOW_WORDS.bankRight}
            </Button>
          ) : (
            goOn
          )}
        </>
      }
    >
      {isLooking && (
        <div className='flex flex-1 items-center justify-center' role='status'>
          <LoaderCircle className='text-primary size-10 animate-spin' />
        </div>
      )}
      {!isLooking && !hasFound && (
        <p className='text-muted-foreground'>
          {SETUP_FLOW_WORDS.bankNothingBody}
        </p>
      )}
      {hasFound && (
        <ul className='border-border bg-card divide-border divide-y overflow-hidden rounded-2xl border'>
          {rows.map((row) => (
            <li key={row.id} className='flex items-center gap-3 p-4'>
              <AppCheckbox
                checked={!unticked.has(row.id)}
                aria-label={mask(row.text)}
                onCheckedChange={(checked) =>
                  setUnticked((current) =>
                    checked
                      ? new Set([...current].filter((id) => id !== row.id))
                      : new Set([...current, row.id]),
                  )
                }
              />
              <span className='min-w-0 wrap-anywhere'>
                <MaskedText>{row.text}</MaskedText>
              </span>
            </li>
          ))}
        </ul>
      )}
      {isLinking && <LinkBankScreen onClose={() => setIsLinking(false)} />}
    </SetupPage>
  );
}

export default BankPage;
