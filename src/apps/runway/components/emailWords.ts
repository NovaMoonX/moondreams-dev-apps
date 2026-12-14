import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import type { NoticeWarning } from '@apps/runway/engine/bankNotices';
import type {
  BankNotice,
  BankNoticeKind,
  EmailFilterSealed,
  EmailOutcome,
  EmailSenderKind,
} from '@apps/runway/types';

const SENDER_KIND_WORDS = {
  bank: 'Bank',
  store: 'Store',
  other: 'Not money',
} satisfies Record<EmailSenderKind, string>;

export const EMAIL_WORDS = {
  notSharedReason: (bank: string, side: string) =>
    `${bank} isn\u2019t sharing ${side} right now, so this charge can\u2019t arrive.`,
  onlyHistoryReason: (bank: string) =>
    `Its charge is dated before you linked ${bank}, so Runway won\u2019t match it on its own.`,
  closeReason: (charge: string, amount: string, date: string) =>
    `${charge} ${amount} on ${date} is close, but the amount differs.`,
  closeAction: 'This is it',
  noChargeReason: (
    amount: string,
    side: string | null,
    from: string,
    to: string,
  ) =>
    `No ${amount} charge${side === null ? '' : ` on ${side}`} between ${from} and ${to} yet.`,
  notSharedWait: 'Bank stopped sharing',
  rowCaption: 'Email',
  rowSub: 'Forward bank alerts and store receipts',
  title: 'Email purchases',
  newAddress: 'Get a new address',
  newAddressSub: 'Your old address stops working',
  newAddressTitle: 'Get a new address?',
  newAddressMessage:
    'Your old address stops working. Anything still forwarding to it will be lost.',
  addressFailed: 'The address did not change. Try again in a moment.',
  filtersCaption: 'Filtered out',
  filterTitle: 'Filter',
  removeFilter: 'Remove this filter',
  removeFilterSub: 'Emails like this will be read again.',
  eventsCaption: 'What we’ve received',
  noEvents: 'Nothing yet. Forward a receipt.',
  sendersCaption: 'Who sends',
  senderDetail: (
    kind: EmailSenderKind,
    company: string | null,
    count: number,
    lastAt: string,
  ) =>
    `${company ?? SENDER_KIND_WORDS[kind]} · ${count === 1 ? '1 email' : `${count} emails`} · ${lastAt}`,
  showMore: (count: number) => `Show ${count} more`,
  showFewer: 'Show fewer',
  senderFilterOut: 'Filter out emails from this sender',
  senderFilterOutTitle: (address: string) =>
    `Filter out emails from ${address}?`,
  senderFilterOutMessage: 'Purchases from it won’t come in anymore.',
  senderFilterOutConfirm: 'Filter out',
  filteredOut: (address: string) => `Filtered out ${address}`,
  filterUndoFailed: 'That filter is still on. Remove it under Filtered out.',
  senderFilterSub: 'Future ones are skipped before anything is read.',
  senderCovered: 'A filter already covers this sender.',
  senderHadPurchases: 'Some of these became purchases. This stops that.',
  workingSince: (when: string) => `Working · last email ${when}`,
  lastEmail: (when: string) => `Last email ${when}`,
  addAnother: (hasEmails: boolean) =>
    hasEmails ? 'Add another bank or store' : 'Forward a bank or store',
  setupLine:
    'Forward your bank alerts and store receipts here, by hand or with your email’s own rules.',
  copyAddress: 'Copy address',
  emailTitle: 'Email',
  filterOut: 'Filter out emails like this',
  filterOutSub: 'Future ones are skipped before anything is read.',
  filterOutRowSub: 'Emails like this won’t become purchases',
  unreadLine: 'No amount or place found.',
  addAsPurchase: 'Add it as a purchase',
  addAsPurchaseSub: 'Runway finds the amount and the shop in the email',
  addedAsPurchase: 'Added to your purchases',
  addingAsPurchase: 'Reading it again…',
  addAsPurchaseFailed: 'That didn’t go through. Try again in a moment.',
  notPurchaseLine: 'No purchase found.',
  purchaseRemoved: 'Its purchase was removed',
  purchaseRemovedLine: 'Add it again anytime.',
  noSubject: 'No subject',
  from: 'From',
  subject: 'Subject',
  received: 'Received',
  readIn: 'Saved in',
  readTook: (seconds: number) =>
    seconds < 90
      ? `${seconds} ${seconds === 1 ? 'second' : 'seconds'}`
      : `${Math.round(seconds / 60)} min`,
  showWholeEmail: 'Read the whole email',
  seeAll: 'See all',
  searchEmails: 'Search emails',
  searchFilters: 'Search filters',
  openPurchase: 'Open the purchase',
  readOnPattern: 'Read from a known layout',
  fromEmail: 'From email',
  fromSender: 'From this sender',
  withSubject: 'With this subject',
  suggestionsCaption: 'Suggestions',
  suggestedByAi: 'Suggested by AI',
  saveFilter: 'Filter out',
  pickOne: 'Pick at least one',
  saveFailed: 'The filter did not save. Try again.',
  removeFailed: 'That did not go through. Try again.',
  progressFailed: "Couldn't save your place. Forwarding still works.",
  waitingShort: 'Waiting for your bank',
  waitingOn: (bank: string) => `Waiting on ${bank}`,
  sameTitle: 'Is this from one of these emails?',
  sameRow: (date: string) => `Email from ${date} · Counted once`,
  drawerWaiting:
    'Read from your bank’s alert email. It merges on its own when your bank sends the same charge.',
  drawerWaitingNamed: (bank: string) =>
    `Read from your bank’s alert email. It merges on its own when ${bank} sends the same charge.`,
  drawerStoreWaitingNamed: (bank: string) =>
    `Read from the store’s email. It merges on its own when ${bank} sends the same charge.`,
  drawerPostedOnly: (bank: string, isStore: boolean) =>
    `Read from ${isStore ? 'the store’s' : 'your bank’s alert'} email. It merges once ${bank} posts the charge, often days later.`,
  emailActionsCaption: 'The email',
  drawerFromEmail: 'Read from your bank’s alert email.',
  drawerFromStore: 'Read from the store’s email.',
  drawerAddedByYou: 'You added this one from the email yourself.',
  drawerStoreWaiting:
    'Read from the store’s email. It merges on its own when your bank sends the same charge.',
  stopWaiting: 'Stop waiting for your bank',
  overdueNotice: (days: number) => `No bank charge after ${days} days.`,
  overdueOrderNotice: (days: number) =>
    `No bank charge after ${days} days. Stores often charge when an order ships.`,
  stoppedWaiting: 'No longer waiting for your bank',
  undo: 'Undo',
  stopWaitingSub: 'Keeps it as it is',
  keepWaiting: 'Keep waiting',
  keepWaitingTitle: 'Keep waiting for your bank',
  keepWaitingFor: (days: number) =>
    days === 7 ? '1 more week' : days === 14 ? '2 more weeks' : '1 more month',
  keepWaitingUntil: (day: string) => `Until ${day}`,
  chosenWait: 'Your current choice',
  waitingUntil: (day: string) => `Waiting for your bank until ${day}`,
  drawerWaitingUntil: (day: string, isStore: boolean) =>
    `Read from ${isStore ? 'the store’s' : 'your bank’s alert'} email. You gave your bank until ${day} to send the charge; it merges on its own when it does.`,
  keepWaitingSetSub: (day: string) => `Until ${day} · Change how long`,
  usualWait: 'Back to the usual wait',
  usualWaitSub: 'Stop giving it extra time.',
  usualWaitDone: 'Back to the usual wait',
  keepWaitingFailed: 'Couldn’t change how long it waits. Try again.',
  homeCount: (count: number) =>
    count === 1 ? '1 purchase from email' : `${count} purchases from email`,
  homeSub: 'Not from your bank yet',
  homeSentence: (count: number) =>
    count === 1
      ? '1 purchase from email hasn’t shown up from your bank'
      : `${count} purchases from email haven’t shown up from your bank`,
  overdueTitle: 'Not from your bank yet',
  overdueSub: 'Open one to remove it or stop waiting for it.',
} as const;

const OUTCOME_ROW_WORDS: Record<EmailOutcome, string> = {
  purchase: 'Purchase',
  notPurchase: 'No purchase',
  filtered: 'Filtered out',
  confirm: 'Confirmation',
  unread: 'Couldn’t read it',
  notTracking: 'Not tracking that day',
  refund: 'Refund',
  cancel: 'Cancellation',
  notice: 'Bank notice',
};

const NOTICE_ROW_WORDS: Record<BankNoticeKind, string> = {
  declined: 'A declined charge · nothing counted',
  paymentScheduled: 'Payment scheduled',
  paymentSent: 'Payment sent',
  paymentFailed: 'Payment failed',
  paymentCancelled: 'Payment cancelled',
  paymentDue: 'Payment due',
  subscriptionCancelled: 'Subscription cancelled',
  deposit: 'A deposit',
  transfer: 'Money between your accounts',
  balance: 'A balance alert',
  statement: 'A statement',
  security: 'A security code',
};

/** A bank notice's own label, from what the email said; any other outcome's label. */
export const describeEmailRowOutcome = (
  outcome: EmailOutcome,
  notice: BankNotice | null = null,
) =>
  outcome === 'notice' && notice
    ? NOTICE_ROW_WORDS[notice.kind]
    : OUTCOME_ROW_WORDS[outcome];

export const NOTICE_WORDS = {
  aboutPayment: (billName: string, dueOn: string) =>
    `About ${billName}’s ${dueOn} payment`,
  toPayee: (payee: string) => `To ${payee}`,
  failedUnpaid:
    'This payment is not marked paid, so it is still on your to-pay list.',
  gotIt: 'Got it',
  gotItSub: 'Nothing was counted. Clear it from Things to fix.',
  openBill: (billName: string) => `Open ${billName}`,
  gotItFailed: 'That didn’t go through. Try again in a moment.',
  addAsBill: 'Add it as a bill',
  addAsBillSub: 'Start a bill with what the email says',
  markedPaid: 'Your bank sent it, so Runway marked it paid.',
  warningFailed: (payee: string, dueOn: string | null) =>
    `Your bank says ${payee}’s ${dueOn ? `${dueOn} ` : ''}payment didn’t go through`,
  warningCancelled: (payee: string, dueOn: string | null) =>
    `Your bank says ${payee}’s ${dueOn ? `${dueOn} ` : ''}payment was cancelled`,
  warningUnmatchedFailed: (payee: string | null, amount: string | null) =>
    `Your bank says a payment${payee ? ` to ${payee}` : ''}${amount ? ` of ${amount}` : ''} didn’t go through`,
  warningUnmatchedCancelled: (payee: string | null, amount: string | null) =>
    `Your bank says a payment${payee ? ` to ${payee}` : ''}${amount ? ` of ${amount}` : ''} was cancelled`,
  warningSubMatched: 'It is marked paid here',
  warningSubUnmatched: 'No bill matches it',
  billFailedTitle: (dueOn: string) =>
    `Your bank says the ${dueOn} payment didn’t go through`,
  billCancelledTitle: (dueOn: string) =>
    `Your bank says the ${dueOn} payment was cancelled`,
  markNotPaid: 'Mark not paid',
  wentThrough: 'It went through',
  billNoteFailed: (dueOn: string) =>
    `Your bank says the ${dueOn} payment didn’t go through.`,
  billNoteCancelled: (dueOn: string) =>
    `Your bank says the ${dueOn} payment was cancelled.`,
  bankLine: (kind: BankNoticeKind, amount: string | null, on: string | null) =>
    `${kind === 'paymentDue' ? 'Your bank says it’s due' : 'Your bank has it scheduled'}${amount ? `: ${amount}` : ''}${on ? ` on ${on}` : ''}`,
  subscriptionTitle: (name: string) => `${name} looks cancelled`,
  subscriptionSub: 'End the bill, or keep it going',
  subscriptionEnd: 'End the bill',
  subscriptionEndSub: 'Choose its last day',
  subscriptionKeep: 'Keep it',
  subscriptionKeepSub: 'Leave the bill as it is and clear this',
} as const;

/** The sentence a failed or cancelled payment's row in Things to fix says. */
export function describeNoticeWarning(warning: NoticeWarning) {
  const isFailed = warning.noticeKind === 'paymentFailed';
  if (warning.kind === 'matched') {
    const dueOn = formatDateOrdinalUTC(warning.dueOn);
    return isFailed
      ? NOTICE_WORDS.warningFailed(warning.billName, dueOn)
      : NOTICE_WORDS.warningCancelled(warning.billName, dueOn);
  }
  const amount =
    warning.amountCents === null ? null : formatCents(warning.amountCents);
  return isFailed
    ? NOTICE_WORDS.warningUnmatchedFailed(warning.payee, amount)
    : NOTICE_WORDS.warningUnmatchedCancelled(warning.payee, amount);
}

const OUTCOME_WORDS: Record<EmailOutcome, string> = {
  purchase: 'Added as a purchase',
  notPurchase: 'Not a purchase',
  filtered: 'Filtered out',
  confirm: 'Forwarding confirmation',
  unread: 'Couldn’t read it',
  notTracking: 'Not tracking that day',
  refund: 'A refund from the store',
  cancel: 'A cancelled order',
  notice: 'A notice from your bank',
};

export const describeEmailOutcome = (
  outcome: EmailOutcome,
  notice: BankNotice | null = null,
) =>
  outcome === 'notice' && notice
    ? NOTICE_ROW_WORDS[notice.kind]
    : OUTCOME_WORDS[outcome];

const FORWARD_PREFIX = /^\s*(?:(?:fwd?|tr|wg)\s*:\s*)+/i;

/** A subject without the "Fwd:" (or "FW:", "TR:", "WG:") a forward adds, however many times it was added. */
export const stripForwardPrefix = (subject: string) =>
  subject.replace(FORWARD_PREFIX, '').trim();

/** A subject's shape as the person reads it: its placeholders said in words. */
export const readSubjectTemplate = (template: string) =>
  stripForwardPrefix(template)
    .replaceAll('{amount}', 'any amount')
    .replaceAll('{date}', 'any date')
    .replaceAll('{n}', 'any number');

export const FILTER_FROM_WORDS = 'From ';

/** A filter as a name and one more line, in the person's words. */
export function describeEmailFilter(filter: EmailFilterSealed): {
  name: string;
  detail: string | null;
} {
  const parts = [
    ...(filter.fromAddress
      ? [`${FILTER_FROM_WORDS}${filter.fromAddress}`]
      : []),
    ...(filter.subjectTemplate
      ? [`Subject like “${readSubjectTemplate(filter.subjectTemplate)}”`]
      : []),
    ...filter.subjectContains.map((text) => `Subject has “${text}”`),
    ...filter.bodyContains.map((text) => `Email says “${text}”`),
  ];
  return {
    name: parts[0] ?? 'Empty filter',
    detail: parts.length > 1 ? parts.slice(1).join(' · ') : null,
  };
}
