import {
  ArrowLeftRight,
  CalendarDays,
  Calculator,
  ChartLine,
  ClipboardList,
  CreditCard,
  FileText,
  History,
  House,
  Landmark,
  LifeBuoy,
  Mail,
  RefreshCw,
  PiggyBank,
  SlidersHorizontal,
  Sparkles,
  ToggleRight,
  Target,
  UserCheck,
  Users,
  type LucideIcon,
} from 'lucide-react';

import {
  NAV_SECTIONS as SECTION_DATA,
  visibleSections as visibleSectionsOf,
  type NavEntry as NavEntryData,
  type NavItemKey,
  type NavSection as NavSectionData,
  type NavSectionKey,
} from '@finnit/core/nav/sections';

export {
  ADMIN_HOME,
  BOTTOM_NAV_KEYS,
  adminCanVisit,
  SETTINGS_HREF,
  activeGroupKey,
  activeNavHref,
  isBottomNavKey,
  isNavGroup,
  type BottomNavKey,
  type NavItemKey,
  type NavSectionKey,
} from '@finnit/core/nav/sections';

/** The web's icons for the shared navigation (@finnit/core/nav/sections). */
const ITEM_ICONS: Record<NavItemKey, LucideIcon> = {
  dashboard: House,
  history: History,
  payments: CalendarDays,
  statements: FileText,
  cards: CreditCard,
  budgets: PiggyBank,
  debts: Landmark,
  goals: Target,
  simulator: Calculator,
  analytics: ChartLine,
  advisor: Sparkles,
  adminUsers: UserCheck,
  waitlist: Mail,
  adminAi: Sparkles,
  adminBanks: RefreshCw,
  adminSupport: LifeBuoy,
  adminFeatures: ToggleRight,
};

/** Groups' own icons (their submenu button). */
const GROUP_ICONS: Partial<Record<NavSectionKey, LucideIcon>> = {
  transactions: ArrowLeftRight,
  planning: ClipboardList,
  users: Users,
  system: SlidersHorizontal,
};

export interface NavEntry extends NavEntryData {
  icon: LucideIcon;
}

export interface NavSection extends NavSectionData<NavEntry> {
  /** A group's icon (its submenu button); single-screen sections use the screen's. */
  icon?: LucideIcon;
}

export const NAV_SECTIONS: ReadonlyArray<NavSection> = SECTION_DATA.map(
  (section) => ({
    ...section,
    icon: GROUP_ICONS[section.key],
    items: section.items.map((item) => ({
      ...item,
      icon: ITEM_ICONS[item.key],
    })),
  }),
);

/**
 * The sections this user sees: admins only the panel, others only their
 * finances; entries behind a feature flag only when `features` (myFeatures)
 * has it.
 */
export function visibleSections(
  isAdmin: boolean,
  features: readonly string[],
  sections: ReadonlyArray<NavSection> = NAV_SECTIONS,
): NavSection[] {
  return visibleSectionsOf(isAdmin, sections, features);
}
