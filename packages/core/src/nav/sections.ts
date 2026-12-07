/**
 * The app's navigation by sections (web and mobile; each app adds its
 * icons). Labels are message keys
 * (`nav.sections.<key>`, `nav.items.<key>`); components translate them.
 *
 * A section with one screen shows as that screen's link; one with several
 * is a group (a submenu with its own icon) that opens to show them; empty
 * sections (screens still to come) don't show at all. Settings is not in
 * the menu: it lives in the profile menu (sidebar footer, or the header's
 * avatar on small screens). An entry with a `feature` shows only when that
 * feature flag is on for the user (`myFeatures`).
 */
import type { FeatureKey } from '../features/keys';

export type NavSectionKey =
  | 'home'
  | 'transactions'
  | 'accounts'
  | 'planning'
  | 'advisor'
  | 'analytics'
  | 'users'
  | 'support'
  | 'system';

export type NavItemKey =
  | 'dashboard'
  | 'history'
  | 'payments'
  | 'statements'
  | 'cards'
  | 'budgets'
  | 'debts'
  | 'goals'
  | 'simulator'
  | 'analytics'
  | 'advisor'
  | 'adminUsers'
  | 'waitlist'
  | 'adminAi'
  | 'adminBanks'
  | 'adminSupport'
  | 'adminFeatures';

export interface NavEntry {
  key: NavItemKey;
  href: string;
  /** Shown only while this feature flag is on for the user. */
  feature?: FeatureKey;
}

export interface NavSection<E extends NavEntry = NavEntry> {
  key: NavSectionKey;
  items: E[];
  /** Part of the admin panel: only admins see it, and admins see only these. */
  adminOnly?: boolean;
}

export const SETTINGS_HREF = '/settings';

export const NAV_SECTIONS: ReadonlyArray<NavSection> = [
  {
    key: 'home',
    items: [{ key: 'dashboard', href: '/dashboard' }],
  },
  {
    key: 'transactions',
    items: [
      { key: 'history', href: '/history' },
      { key: 'payments', href: '/payments' },
      { key: 'statements', href: '/statements' },
    ],
  },
  {
    key: 'accounts',
    items: [{ key: 'cards', href: '/accounts' }],
  },
  {
    key: 'planning',
    items: [
      { key: 'budgets', href: '/planning/budgets' },
      { key: 'debts', href: '/planning/debts' },
      { key: 'goals', href: '/planning/goals' },
      { key: 'simulator', href: '/planning/simulator' },
    ],
  },
  {
    key: 'advisor',
    items: [{ key: 'advisor', href: '/advisor', feature: 'advisor' }],
  },
  {
    key: 'analytics',
    items: [{ key: 'analytics', href: '/analytics' }],
  },
  // The admin panel: people, their support requests, then platform-wide settings.
  {
    key: 'users',
    adminOnly: true,
    items: [
      { key: 'adminUsers', href: '/admin/users' },
      { key: 'waitlist', href: '/admin/waitlist' },
    ],
  },
  {
    key: 'support',
    adminOnly: true,
    items: [{ key: 'adminSupport', href: '/admin/support' }],
  },
  {
    key: 'system',
    adminOnly: true,
    items: [
      { key: 'adminAi', href: '/admin/settings/ai' },
      { key: 'adminBanks', href: '/admin/settings/banks' },
      { key: 'adminFeatures', href: '/admin/settings/features' },
    ],
  },
];

/** Screens of the admin panel (web only). */
export function isAdminHref(href: string): boolean {
  return href === '/admin' || href.startsWith('/admin/');
}

/** Where an admin lands: their account only runs the panel. */
export const ADMIN_HOME = '/admin/users';

/** Ajustes → Desarrolladores (API keys, sessions, test pushes). */
export const DEVELOPERS_HREF = '/settings/developers';

/**
 * Pages an admin account may open: the panel, its own settings (profile and
 * appearance), Desarrolladores (an admin has sessions, devices and keys
 * too) and notifications. Everything else is a normal user's finances, and
 * sends them to ADMIN_HOME.
 */
export function adminCanVisit(pathname: string): boolean {
  const path = pathname.replace(/\/+$/, '') || '/';
  return (
    isAdminHref(path) ||
    path === SETTINGS_HREF ||
    path === DEVELOPERS_HREF ||
    path === '/notifications'
  );
}

/** Whether a section shows as a group (a submenu) rather than one link. */
export function isNavGroup(section: Pick<NavSection, 'items'>): boolean {
  return section.items.length > 1;
}

/** The group that holds the current page, if any. */
export function activeGroupKey(
  sections: ReadonlyArray<Pick<NavSection, 'key' | 'items'>>,
  activeHref: string | null,
): NavSectionKey | null {
  if (!activeHref) return null;
  return (
    sections.find(
      (s) => isNavGroup(s) && s.items.some((i) => i.href === activeHref),
    )?.key ?? null
  );
}

/**
 * The sections this user sees, without empty ones: an admin sees only the
 * admin panel, everyone else only their finances. Entries behind a feature
 * flag show only when `features` (the keys `myFeatures` returned) has it.
 */
export function visibleSections<S extends NavSection<NavEntry>>(
  isAdmin: boolean,
  sections: ReadonlyArray<S>,
  features: readonly string[],
): S[] {
  return sections
    .filter((s) => Boolean(s.adminOnly) === isAdmin)
    .map((s) => {
      const items = s.items.filter(
        (item) => !item.feature || features.includes(item.feature),
      );
      return items.length === s.items.length ? s : { ...s, items };
    })
    .filter((s) => s.items.length > 0);
}

/**
 * Mobile bottom bar: these screens (two before the "+" button, one after),
 * then "Más", a sheet with every other section. Short labels are
 * `nav.short.<key>`.
 */
export const BOTTOM_NAV_KEYS = [
  'dashboard',
  'history',
  'cards',
] as const satisfies ReadonlyArray<NavItemKey>;
export type BottomNavKey = (typeof BOTTOM_NAV_KEYS)[number];

export function isBottomNavKey(key: NavItemKey): key is BottomNavKey {
  return (BOTTOM_NAV_KEYS as ReadonlyArray<NavItemKey>).includes(key);
}

/** The entry the current path belongs to, also for sub-pages (/settings/banks → /settings). */
export function activeNavHref(
  hrefs: ReadonlyArray<string>,
  pathname: string,
): string | null {
  // Longest match first, so /settings/banks would beat /settings if both existed.
  return (
    [...hrefs]
      .sort((a, b) => b.length - a.length)
      .find((href) => pathname === href || pathname.startsWith(`${href}/`)) ??
    null
  );
}
