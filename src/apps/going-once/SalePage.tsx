import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';

import { Button, Skeleton } from '@moondreamsdev/dreamer-ui/components';
import { CalendarDays, Home, Wallet } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';

import ClampedText from '@/components/ClampedText';
import CopyTextButton from '@/components/CopyTextButton';
import EmptyCard from '@/components/EmptyCard';
import InlineNotice from '@/components/InlineNotice';
import LazyMount from '@/components/LazyMount';
import SearchInput from '@/components/SearchInput';
import SectionDivider from '@/components/SectionDivider';
import { useAuth } from '@/hooks/useAuth';
import { useNoIndex } from '@/hooks/useNoIndex';
import { useOnTabReturn } from '@/hooks/useOnTabReturn';
import BuyerBundleCard from '@apps/going-once/components/public/BuyerBundleCard';
import BuyerBundleDrawer from '@apps/going-once/components/public/BuyerBundleDrawer';
import { formatDayRuns } from '@/utils/dayRunUtils';
import BuyerCard from '@apps/going-once/components/public/BuyerCard';
import BuyerThingDrawer from '@apps/going-once/components/public/BuyerThingDrawer';

import {
  GOING_ONCE_TABS,
  SALE_PAGE_PATH,
  SEARCH_FROM_ITEMS,
} from '@apps/going-once/constants';
import { useGoingOnceTheme } from '@apps/going-once/hooks/useGoingOnceTheme';
import { salePageQueryOptions } from '@apps/going-once/queries/salePageQueries';
import type {
  PublicBundle,
  PublicThing,
  SalePageResult,
} from '@apps/going-once/types';
import { getThingPagePath } from '@apps/going-once/utils/listing';
import { formatHousehold } from '@apps/going-once/utils/household';
import { formatPaymentMethods } from '@apps/going-once/utils/paymentMethods';
import {
  EMPTY_DAYS_ANSWER,
  type DaysAnswer,
} from '@apps/going-once/utils/pickupDays';

const CARD_HEIGHT = 220;
const EAGER_CARDS = 8;
const SALE_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

type OkPage = Extract<SalePageResult, { status: 'ok' }>;

const matchesSearch = (thing: PublicThing, query: string) => {
  const needle = query.trim().toLowerCase();
  return (
    needle === '' ||
    [thing.title, thing.description, thing.brandModel].some((text) =>
      text?.toLowerCase().includes(needle),
    )
  );
};

const getBundleThings = (bundle: PublicBundle, things: PublicThing[]) =>
  bundle.thingIds.flatMap((id) => {
    const thing = things.find((candidate) => candidate.id === id);
    return thing === undefined ? [] : [thing];
  });

const matchesBundleSearch = (
  bundle: PublicBundle,
  things: PublicThing[],
  query: string,
) => {
  const needle = query.trim().toLowerCase();
  return (
    needle === '' ||
    bundle.name.toLowerCase().includes(needle) ||
    getBundleThings(bundle, things).some((thing) =>
      thing.title.toLowerCase().includes(needle),
    )
  );
};

function Cards({
  things,
  bundles = [],
  allThings = things,
  onOpen,
  onOpenBundle,
}: {
  things: PublicThing[];
  bundles?: PublicBundle[];
  allThings?: PublicThing[];
  onOpen: (id: string) => void;
  onOpenBundle?: (id: string) => void;
}) {
  return (
    <ul className='grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4'>
      {bundles.map((bundle, index) => (
        <li key={`bundle-${bundle.id}`} className='min-w-0'>
          <LazyMount estimatedHeight={CARD_HEIGHT} eager={index < EAGER_CARDS}>
            <BuyerBundleCard
              bundle={bundle}
              things={getBundleThings(bundle, allThings)}
              onOpen={() => onOpenBundle?.(bundle.id)}
            />
          </LazyMount>
        </li>
      ))}
      {things.map((thing, index) => (
        <li key={thing.id} className='min-w-0'>
          <LazyMount estimatedHeight={CARD_HEIGHT} eager={index < EAGER_CARDS}>
            <BuyerCard thing={thing} onOpen={() => onOpen(thing.id)} />
          </LazyMount>
        </li>
      ))}
    </ul>
  );
}

function NotHere() {
  return (
    <div className='flex min-h-[60dvh] flex-col items-center justify-center gap-2 text-center'>
      <h1 className='text-xl font-semibold text-balance'>
        This sale isn&apos;t here anymore.
      </h1>
      <p className='text-muted-foreground text-sm'>
        Ask whoever sent it for a new link.
      </p>
    </div>
  );
}

function PageSkeleton() {
  return (
    <div
      className='mx-auto max-w-3xl space-y-4'
      aria-busy='true'
      aria-label='Opening the sale'
    >
      <Skeleton className='h-8 w-2/3' />
      <Skeleton className='h-4 w-1/2' />
      <div className='grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4'>
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className='h-52 w-full' />
        ))}
      </div>
    </div>
  );
}

function PageFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <div className='mx-auto max-w-md space-y-3 py-10 text-center'>
      <h1 className='text-xl font-semibold'>We couldn&apos;t open this sale</h1>
      <p className='text-muted-foreground text-sm'>
        Check your connection and give it another try.
      </p>
      <Button type='button' className='h-11' onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}

function OwnPageBand() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const saleId = params.get('sale');
  const tab = GOING_ONCE_TABS.find((choice) => choice === params.get('tab'));
  const backPath =
    saleId !== null && SALE_ID_PATTERN.test(saleId)
      ? `/going-once?sale=${saleId}${tab === undefined ? '' : `&tab=${tab}`}`
      : '/going-once';
  return (
    <div className='bg-accent text-accent-foreground flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-3'>
      <p className='text-sm font-medium'>
        This is your sale&apos;s public page
      </p>
      <Button
        type='button'
        size='sm'
        variant='secondary'
        rounded='full'
        onClick={() => navigate(backPath)}
      >
        Back to Going Once
      </Button>
    </div>
  );
}

// The address follows the open thing so it can be copied from the bar; the drawer's own back entry sits on top of it.
const showAddress = (path: string, bundleId: string | null = null) => {
  const params = new URLSearchParams(window.location.search);
  if (bundleId === null) params.delete('bundle');
  else params.set('bundle', bundleId);
  const search = params.toString();
  const kept = `${path}${search === '' ? '' : `?${search}`}`;
  if (`${window.location.pathname}${window.location.search}` === kept) return;
  window.history.replaceState(window.history.state, '', kept);
};

interface SaleViewProps {
  page: OkPage;
  linkId: string;
  /** The thing a direct link named, opened on arrival. */
  linkedThingId: string | null;
}

function SaleView({ page, linkId, linkedThingId }: SaleViewProps) {
  const [query, setQuery] = useState('');
  const [daysAnswer, setDaysAnswer] = useState<DaysAnswer>(EMPTY_DAYS_ANSWER);
  const { sale, things, bundles } = page;
  const openDays = sale.pickupDays ?? [];
  const [openBundleId, setOpenBundleId] = useState<string | null>(() => {
    const wanted = new URLSearchParams(window.location.search).get('bundle');
    return linkedThingId === null &&
      bundles.some((bundle) => bundle.id === wanted)
      ? wanted
      : null;
  });
  const [openId, setOpenId] = useState<string | null>(() =>
    things.some((thing) => thing.id === linkedThingId) ? linkedThingId : null,
  );
  const [isLinkedGone] = useState(
    () =>
      linkedThingId !== null &&
      !things.some((thing) => thing.id === linkedThingId),
  );
  const openThingById = (id: string) => {
    showAddress(getThingPagePath(linkId, id));
    setOpenBundleId(null);
    setOpenId(id);
  };
  const closeThing = () => {
    showAddress(`${SALE_PAGE_PATH}${linkId}`);
    setOpenId(null);
  };
  const openBundleById = (id: string) => {
    showAddress(`${SALE_PAGE_PATH}${linkId}`, id);
    setOpenId(null);
    setOpenBundleId(id);
  };
  const closeBundle = () => {
    showAddress(`${SALE_PAGE_PATH}${linkId}`);
    setOpenBundleId(null);
  };
  const hasSearch = things.length >= SEARCH_FROM_ITEMS;
  const shown = things.filter(
    (thing) => !hasSearch || matchesSearch(thing, query),
  );
  const shownBundles = bundles.filter(
    (bundle) => !hasSearch || matchesBundleSearch(bundle, things, query),
  );
  const availableBundles = shownBundles.filter(
    (bundle) => bundle.status === 'AVAILABLE',
  );
  const pendingBundles = shownBundles.filter(
    (bundle) => bundle.status === 'PENDING',
  );
  const available = shown.filter((thing) => thing.status === 'AVAILABLE');
  const pending = shown.filter((thing) => thing.status === 'PENDING');
  const openThing = things.find((thing) => thing.id === openId) ?? null;
  const openBundle =
    bundles.find((bundle) => bundle.id === openBundleId) ?? null;
  const bundleOfOpenThing =
    bundles.find((bundle) => bundle.id === openThing?.bundleId) ?? null;
  const allAvailable = things.filter((thing) => thing.status === 'AVAILABLE');
  const allPending = things.filter((thing) => thing.status === 'PENDING');
  const householdLine = formatHousehold(sale.household ?? null);
  const summary = [
    allAvailable.length === 0 ? null : `${allAvailable.length} for sale`,
    allPending.length === 0 ? null : `${allPending.length} pending`,
    sale.pickupArea,
  ]
    .filter((part) => part !== null)
    .join(' · ');

  return (
    <div className='mx-auto max-w-3xl space-y-5 lg:max-w-5xl'>
      {page.isMember && <OwnPageBand />}
      <header className='space-y-1'>
        <div className='flex items-start gap-3'>
          <h1 className='min-w-0 flex-1 text-[26px] leading-tight font-semibold text-balance break-words'>
            {sale.name}
          </h1>
          <CopyTextButton
            text={`${window.location.origin}${SALE_PAGE_PATH}${linkId}`}
            label='Copy link'
            variant='secondary'
            className="relative h-9 shrink-0 rounded-full! px-3! whitespace-nowrap after:absolute after:-inset-0.5 after:content-[''] max-[359px]:w-9 max-[359px]:px-0! max-[359px]:[&_[data-copy-label]]:sr-only"
          />
        </div>
        {summary !== '' && (
          <p className='text-muted-foreground text-sm'>{summary}</p>
        )}
        {(sale.paymentMethods ?? []).length > 0 && (
          <p className='text-muted-foreground flex items-start gap-1.5 text-sm'>
            <Wallet className='mt-0.5 h-4 w-4 shrink-0' aria-hidden='true' />
            <span className='min-w-0 text-pretty break-words'>
              Pay with {formatPaymentMethods(sale.paymentMethods)}
            </span>
          </p>
        )}
        {householdLine !== null && (
          <p className='text-muted-foreground flex items-start gap-1.5 text-sm'>
            <Home className='mt-0.5 h-4 w-4 shrink-0' aria-hidden='true' />
            <span className='min-w-0 text-pretty break-words'>
              {householdLine}
            </span>
          </p>
        )}
        {openDays.length > 0 && (
          <p className='text-muted-foreground flex items-start gap-1.5 text-sm'>
            <CalendarDays
              className='mt-0.5 h-4 w-4 shrink-0'
              aria-hidden='true'
            />
            <span className='min-w-0 text-pretty'>
              Pickups {formatDayRuns(openDays)}
            </span>
          </p>
        )}
      </header>
      {isLinkedGone && (
        <InlineNotice tone='info'>
          The thing in your link isn&apos;t for sale anymore. Here&apos;s
          everything that still is.
        </InlineNotice>
      )}
      {sale.buyerNote !== null && (
        <ClampedText text={sale.buyerNote} maxLines={2} />
      )}
      {things.length === 0 && (
        <EmptyCard icon='🏷️'>
          Everything&apos;s found a home. Thanks for looking!
        </EmptyCard>
      )}
      {hasSearch && (
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder={`Search ${things.length} things`}
        />
      )}
      {things.length > 0 && shown.length === 0 && shownBundles.length === 0 && (
        <p className='text-muted-foreground text-center text-sm'>
          Nothing matches that. Try another word.
        </p>
      )}
      {(available.length > 0 || availableBundles.length > 0) && (
        <Cards
          things={available}
          bundles={availableBundles}
          allThings={things}
          onOpen={openThingById}
          onOpenBundle={openBundleById}
        />
      )}
      {(pending.length > 0 || pendingBundles.length > 0) && (
        <>
          <SectionDivider label='Pending' />
          <Cards
            things={pending}
            bundles={pendingBundles}
            allThings={things}
            onOpen={openThingById}
            onOpenBundle={openBundleById}
          />
        </>
      )}
      {openThing && (
        <BuyerThingDrawer
          thing={openThing}
          bundle={bundleOfOpenThing}
          onOpenBundle={openBundleById}
          linkId={linkId}
          paymentMethods={sale.paymentMethods ?? []}
          openDays={openDays}
          daysAnswer={daysAnswer}
          onDaysAnswered={setDaysAnswer}
          onClose={closeThing}
        />
      )}
      {openBundle && (
        <BuyerBundleDrawer
          bundle={openBundle}
          things={getBundleThings(openBundle, things)}
          linkId={linkId}
          paymentMethods={sale.paymentMethods ?? []}
          openDays={openDays}
          daysAnswer={daysAnswer}
          onDaysAnswered={setDaysAnswer}
          onOpenThing={openThingById}
          onClose={closeBundle}
        />
      )}
    </div>
  );
}

/** The public page behind a sale's link: no sign-in to look, and nothing that says who is selling. */
function SalePage() {
  const { linkId = '', thingId = null } = useParams();
  const { user, loading } = useAuth();
  const query = useQuery({
    ...salePageQueryOptions(linkId, user?.uid ?? null),
    enabled: !loading,
  });

  useGoingOnceTheme();
  useNoIndex();
  useOnTabReturn(() => {
    if (query.data !== undefined) void query.refetch();
  });

  const getContent = () => {
    if (query.isError)
      return <PageFailed onRetry={() => void query.refetch()} />;
    if (query.data === undefined) return <PageSkeleton />;
    if (query.data.status === 'not_found') return <NotHere />;
    return (
      <SaleView
        key={linkId}
        page={query.data}
        linkId={linkId}
        linkedThingId={thingId}
      />
    );
  };

  return (
    <div className='page pt-4! pb-16'>
      <div className='mx-auto max-w-5xl py-6'>{getContent()}</div>
    </div>
  );
}

export default SalePage;
