import { lazyPart } from '@/lib/app/lazyPart';

// Nothing on a first view. A static import of one of these anywhere in the main file pulls it back in.
export const SetupFlow = lazyPart(
  () => import('@apps/runway/screens/start/SetupFlow'),
);
export const AskIntro = lazyPart(
  () => import('@apps/runway/components/ask/AskIntro'),
);
export const AskConversation = lazyPart(
  () => import('@apps/runway/components/ask/AskConversation'),
);
export const RecapSheet = lazyPart(
  () => import('@apps/runway/components/recap/RecapSheet'),
);
export const SettingsScreen = lazyPart(
  () => import('@apps/runway/screens/plan/SettingsScreen'),
);
export const PrioritiesScreen = lazyPart(
  () => import('@apps/runway/screens/plan/PrioritiesScreen'),
);
export const MoneyRoutesScreen = lazyPart(
  () => import('@apps/runway/screens/plan/MoneyRoutesScreen'),
);
export const IncomeDayScreen = lazyPart(
  () => import('@apps/runway/screens/days/IncomeDayScreen'),
);
export const FreeToSpendScreen = lazyPart(
  () => import('@apps/runway/screens/home/FreeToSpendScreen'),
);
export const FindRoomScreen = lazyPart(
  () => import('@apps/runway/screens/home/FindRoomScreen'),
);
export const RulesScreen = lazyPart(
  () => import('@apps/runway/screens/spend/RulesScreen'),
);
export const NeedsHomeScreen = lazyPart(
  () => import('@apps/runway/screens/spend/NeedsHomeScreen'),
);
export const SharedReceiptScreen = lazyPart(
  () => import('@apps/runway/screens/spend/SharedReceiptScreen'),
);

/** Fetched once Runway's first view has settled, so a later tap finds them here. */
export const LATER_PARTS = [
  SetupFlow,
  AskIntro,
  AskConversation,
  SettingsScreen,
  PrioritiesScreen,
  MoneyRoutesScreen,
  IncomeDayScreen,
  FreeToSpendScreen,
  FindRoomScreen,
  RulesScreen,
  NeedsHomeScreen,
  SharedReceiptScreen,
];
