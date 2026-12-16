import { createElement, type ReactNode } from 'react';

import {
  Anchor,
  ArrowRight,
  Backpack,
  Bed,
  Bike,
  Bookmark,
  Camera,
  Car,
  CarFront,
  CircleCheck,
  CloudLightning,
  CloudRain,
  CloudSun,
  Compass,
  Croissant,
  Crown,
  Eye,
  Footprints,
  Hotel,
  Hourglass,
  House,
  IdCard,
  Info,
  Landmark,
  ListTodo,
  Luggage,
  Map,
  MapPin,
  MessageCircle,
  Moon,
  Pencil,
  Pin,
  Plane,
  PlaneLanding,
  Popcorn,
  Receipt,
  Route,
  Scooter,
  Shirt,
  Ship,
  ShoppingBag,
  Siren,
  Snowflake,
  Sofa,
  Sun,
  Sunrise,
  Sandwich,
  Thermometer,
  ThermometerSnowflake,
  ThermometerSun,
  Ticket,
  TrainFront,
  TreePine,
  Train,
  UserCheck,
  UserRound,
  Users,
  Utensils,
  UtensilsCrossed,
  type LucideIcon,
} from 'lucide-react';

import {
  EVENT_TYPE_EMOJIS,
  MEAL_TYPE_EMOJIS,
  MEMBER_ROLE_EMOJIS,
  MISC_MARK_EMOJIS,
  PACKING_REASON_EMOJIS,
  SEVERITY_EMOJIS,
  CHECKLIST_CATEGORY_EMOJIS,
  EXPENSE_CATEGORY_EMOJIS,
  IDEA_TYPE_EMOJIS,
  STAY_TYPE_EMOJIS,
  TIME_BLOCK_EMOJIS,
  TRANSIT_ARRIVAL,
  TRANSIT_TYPE_EMOJIS,
  type MiscMark,
} from '@apps/waypoint/constants';
import type {
  AnnouncementSeverity,
  ChecklistCategory,
  EventType,
  ExpenseCategory,
  IdeaType,
  MealType,
  StayType,
  TimeBlock,
  TransitType,
  UserRole,
} from '@apps/waypoint/types';

export type PackingReasonId = keyof typeof PACKING_REASON_EMOJIS;

export const EVENT_TYPE_ICONS: Record<EventType, LucideIcon> = {
  TRAVEL: Plane,
  DINING: Utensils,
  ACTIVITY: Backpack,
  FREE_TIME: Sun,
  ERRAND: ShoppingBag,
  OTHER: Pin,
  OUTING: Route,
};

export const TRANSIT_TYPE_ICONS: Record<TransitType, LucideIcon> = {
  FLIGHT: Plane,
  DRIVE: Car,
  FERRY: Ship,
  TRAIN: TrainFront,
  WALK: Footprints,
  BIKE: Bike,
  SCOOTER: Scooter,
  OTHER: Compass,
};

export const TRANSIT_ARRIVAL_ICONS: Partial<Record<TransitType, LucideIcon>> = {
  FLIGHT: PlaneLanding,
  TRAIN: Train,
  FERRY: Anchor,
};

export const MEAL_TYPE_ICONS: Record<MealType, LucideIcon> = {
  BREAKFAST: Croissant,
  LUNCH: Sandwich,
  DINNER: UtensilsCrossed,
  SNACK: Popcorn,
};

export const IDEA_TYPE_ICONS: Record<IdeaType, LucideIcon> = {
  RESTAURANT: Utensils,
  ACTIVITY: Backpack,
  STAY: Bed,
};

export const TIME_BLOCK_ICONS: Record<TimeBlock, LucideIcon> = {
  MORNING: Sunrise,
  AFTERNOON: Sun,
  EVENING: Moon,
};

export const CHECKLIST_CATEGORY_ICONS: Record<ChecklistCategory, LucideIcon> = {
  DOCUMENTS: IdCard,
  PACKING: Luggage,
  BOOKINGS: Ticket,
  LOGISTICS: Map,
  OTHER: Pin,
};

export const EXPENSE_CATEGORY_ICONS: Record<ExpenseCategory, LucideIcon> = {
  FOOD: Utensils,
  TRANSPORT: Car,
  LODGING: Hotel,
  ACTIVITIES: Ticket,
  SHOPPING: ShoppingBag,
  OTHER: Receipt,
};

export const STAY_TYPE_ICONS: Record<StayType, LucideIcon> = {
  HOTEL: Hotel,
  RENTAL: House,
  FRIEND_FAMILY: Sofa,
  OTHER: Bed,
};

export const ROLE_ICONS: Record<UserRole, LucideIcon> = {
  ADMIN: Crown,
  EDITOR: Pencil,
  COMMENTER: MessageCircle,
  VIEWER: Eye,
};

export const SEVERITY_ICONS: Record<AnnouncementSeverity, LucideIcon> = {
  INFO: Info,
  HEADS_UP: Eye,
  URGENT: Siren,
};

export const PACKING_REASON_ICONS: Record<PackingReasonId, LucideIcon> = {
  rain: CloudRain,
  storm: CloudLightning,
  shower: CloudSun,
  snow: Snowflake,
  cold: Shirt,
  chilly: ThermometerSnowflake,
  sun: Sun,
  hot: ThermometerSun,
  swing: Thermometer,
};

export const MISC_ICONS: Record<MiscMark, LucideIcon> = {
  AUDIENCE_EVERYONE: Users,
  AUDIENCE_ME: UserRound,
  AUDIENCE_PICK: UserCheck,
  AUDIENCE_HERE: MapPin,
  INDOOR: Landmark,
  OUTDOOR: TreePine,
  EXPENSE: Receipt,
  TODO: ListTodo,
  DONE: CircleCheck,
  BOOKED: Bookmark,
  RENTAL: CarFront,
  CAR: Car,
  PLANE: Plane,
  ARRIVAL: PlaneLanding,
  HOME: House,
  MOVE: ArrowRight,
  PIN: Pin,
  LUGGAGE: Luggage,
  ALBUM: Camera,
  PENDING: Hourglass,
  RECEIPT: Receipt,
  TICKET: Ticket,
};

const ARRIVAL_EMOJIS = Object.fromEntries(
  Object.entries(TRANSIT_ARRIVAL).map(([transit, arrival]) => [
    transit,
    arrival.emoji,
  ]),
) as Partial<Record<TransitType, string>>;

export const MARK_SETS = {
  eventType: { icons: EVENT_TYPE_ICONS, emojis: EVENT_TYPE_EMOJIS },
  transit: { icons: TRANSIT_TYPE_ICONS, emojis: TRANSIT_TYPE_EMOJIS },
  arrival: { icons: TRANSIT_ARRIVAL_ICONS, emojis: ARRIVAL_EMOJIS },
  meal: { icons: MEAL_TYPE_ICONS, emojis: MEAL_TYPE_EMOJIS },
  idea: { icons: IDEA_TYPE_ICONS, emojis: IDEA_TYPE_EMOJIS },
  timeBlock: { icons: TIME_BLOCK_ICONS, emojis: TIME_BLOCK_EMOJIS },
  checklist: {
    icons: CHECKLIST_CATEGORY_ICONS,
    emojis: CHECKLIST_CATEGORY_EMOJIS,
  },
  expense: { icons: EXPENSE_CATEGORY_ICONS, emojis: EXPENSE_CATEGORY_EMOJIS },
  stay: { icons: STAY_TYPE_ICONS, emojis: STAY_TYPE_EMOJIS },
  role: { icons: ROLE_ICONS, emojis: MEMBER_ROLE_EMOJIS },
  severity: { icons: SEVERITY_ICONS, emojis: SEVERITY_EMOJIS },
  packing: { icons: PACKING_REASON_ICONS, emojis: PACKING_REASON_EMOJIS },
  misc: { icons: MISC_ICONS, emojis: MISC_MARK_EMOJIS },
} as const;

export type MarkKind = keyof typeof MARK_SETS;
type MarkValue<K extends MarkKind> = keyof (typeof MARK_SETS)[K]['icons'] &
  string;

/** Which of Waypoint's own marks something wears; the screen draws it as an icon or, with the switch closed, today's emoji. */
export interface MarkRef {
  kind: MarkKind;
  value: string;
}

export const toMark = <K extends MarkKind>(
  kind: K,
  value: MarkValue<K>,
): MarkRef => ({ kind, value });

export function getMarkParts({ kind, value }: MarkRef) {
  const set = MARK_SETS[kind] as {
    icons: Record<string, LucideIcon>;
    emojis: Record<string, string>;
  };
  // A stored value from an older or newer build may fall outside its enum: it wears the kind's own "other".
  return {
    Icon: set.icons[value] ?? set.icons.OTHER ?? Pin,
    emoji: set.emojis[value] ?? set.emojis.OTHER ?? MISC_MARK_EMOJIS.PIN,
  };
}

/** The `emoji` or `icon` a `Pill` option takes for a mark. */
export function getPillMark(
  mark: MarkRef,
  hasEmoji: boolean,
): { emoji: string } | { icon: ReactNode } {
  const { Icon, emoji } = getMarkParts(mark);
  return hasEmoji
    ? { emoji }
    : {
        icon: createElement(Icon, {
          className: 'h-4 w-4 shrink-0',
          'aria-hidden': true,
        }),
      };
}
