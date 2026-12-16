import { brandLogoUrl } from '@/utils/brandLogoUtils';
import type { OpenLink } from '@apps/runway/types';

type LogoSource = Pick<OpenLink, 'institutionLogo' | 'institutionDomain'>;

// Only these names ever reach the logo service, so a name typed by hand never leaves the device.
const KNOWN_BANK_SITES: Record<string, string> = {
  ally: 'ally.com',
  americanexpress: 'americanexpress.com',
  amex: 'americanexpress.com',
  applecard: 'apple.com',
  axos: 'axosbank.com',
  bankofamerica: 'bankofamerica.com',
  barclays: 'barclaysus.com',
  betterment: 'betterment.com',
  bilt: 'biltrewards.com',
  capitalone: 'capitalone.com',
  cashapp: 'cash.app',
  charlesschwab: 'schwab.com',
  chase: 'chase.com',
  chime: 'chime.com',
  citi: 'citi.com',
  citibank: 'citi.com',
  citizens: 'citizensbank.com',
  discover: 'discover.com',
  fidelity: 'fidelity.com',
  fifththird: '53.com',
  goldmansachs: 'marcus.com',
  huntington: 'huntington.com',
  jpmorganchase: 'chase.com',
  marcus: 'marcus.com',
  mercury: 'mercury.com',
  navyfederal: 'navyfederal.org',
  onepay: 'onepay.com',
  paypal: 'paypal.com',
  penfed: 'penfed.org',
  pnc: 'pnc.com',
  regions: 'regions.com',
  robinhood: 'robinhood.com',
  schwab: 'schwab.com',
  sofi: 'sofi.com',
  synchrony: 'synchrony.com',
  td: 'td.com',
  truist: 'truist.com',
  usaa: 'usaa.com',
  usbank: 'usbank.com',
  vanguard: 'vanguard.com',
  venmo: 'venmo.com',
  wealthfront: 'wealthfront.com',
  wellsfargo: 'wellsfargo.com',
};

const TRAILING_WORDS = new Set([
  'a',
  'n',
  'na',
  'bank',
  'card',
  'cards',
  'co',
  'corp',
  'fsb',
  'inc',
]);

const dropTrailing = (words: readonly string[]): readonly string[] =>
  words.length > 1 && TRAILING_WORDS.has(words[words.length - 1])
    ? dropTrailing(words.slice(0, -1))
    : words;

// A bank's or card's name often runs on past the bank ("Capital One Quicksilver", "Citibank Online"), so the longest known run of leading words wins.
const findByLeadingWords = (words: readonly string[]): string | null =>
  words.length === 0
    ? null
    : (KNOWN_BANK_SITES[words.join('')] ??
      KNOWN_BANK_SITES[dropTrailing(words).join('')] ??
      findByLeadingWords(words.slice(0, -1)));

/** A well-known bank's website from the name the person or the bank gave ("Chase", "Capital One, N.A.", "Citi Double Cash"); null for any other name. */
export const findKnownBankSite = (name: string): string | null => {
  const words = name
    .toLowerCase()
    .replace(/[.']/g, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  return findByLeadingWords(words[0] === 'the' ? words.slice(1) : words);
};

/** The bank's own logo, else one found by the bank's website or, for a well-known bank, by its name; null when none of them is there. */
export const getBankLogoSrc = (link: LogoSource | null, name: string) => {
  if (link?.institutionLogo) return link.institutionLogo;
  const site = link?.institutionDomain ?? findKnownBankSite(name);
  return site === null ? null : brandLogoUrl(site);
};

/** Whether this bank's logo is a stand-in from the logo service, which needs the service's credit. */
export const isStandInLogo = (link: LogoSource | null, name: string) =>
  !link?.institutionLogo && getBankLogoSrc(link, name) !== null;
