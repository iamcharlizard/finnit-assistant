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
  Target,
  ToggleRight,
  UserCheck,
  Users,
  type LucideIcon,
} from 'lucide-react-native';

import type { NavItemKey, NavSectionKey } from '@finnit/core/nav/sections';

/** The same icons as the web's navigation (lucide). */
export const NAV_ITEM_ICONS: Record<NavItemKey, LucideIcon> = {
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

export const NAV_GROUP_ICONS: Partial<Record<NavSectionKey, LucideIcon>> = {
  transactions: ArrowLeftRight,
  planning: ClipboardList,
  users: Users,
  system: SlidersHorizontal,
};
