/**
 * "Configura tu cuenta": the short guides that explain one area of the app
 * (2–4 pages each) and end in a "Hacerlo ahora" that opens the flow. Pure
 * data: the app renders the pages with its pager and maps the icon id to
 * its icon set.
 *
 * Texts are message keys: `onboarding.guides.<key>.{title,summary,cta,secondaryCta}`
 * and `onboarding.guides.<key>.pages.<page>.{title,body}` (see `guideText`
 * / `pageText`).
 *
 * CTA hrefs are app routes written like the web's (path + query). They go
 * through the app's `appHref()`, which passes them through unchanged: every
 * one of them is a route of the mobile app (see guides.test.ts).
 */
import type { Translate } from '../i18n/translator';

/** The guides, in the order the checklist and Configuración → Ayuda list them. */
export const GUIDE_KEYS = [
  'accounts',
  'movements',
  'recurring',
  'debts',
  'categories',
  'settings',
  'advisor',
] as const;
export type GuideKey = (typeof GUIDE_KEYS)[number];

export function isGuideKey(value: unknown): value is GuideKey {
  return (GUIDE_KEYS as readonly unknown[]).includes(value);
}

/**
 * Whether the platform's bank sync is on (Configuración global): 'unknown'
 * while it hasn't loaded (offline, first launch). Bank pages only show
 * when it is 'on', so nobody is told to connect a bank they can't.
 */
export type BankSyncState = 'on' | 'off' | 'unknown';

export interface GuideContext {
  bankSync: BankSyncState;
  /** The advisor's feature flag is on for this user. */
  advisor: boolean;
  /** The user has an open credit card. */
  hasCreditCard: boolean;
}

/** A key of messages/es.json (what `t` takes). */
export type MessageKey = Parameters<Translate>[0];

/** Icon ids the app maps to its icon set (lucide names). */
export type GuideIcon =
  | 'wallet'
  | 'arrow-left-right'
  | 'repeat'
  | 'hand-coins'
  | 'tags'
  | 'settings'
  | 'sparkles';

export interface GuidePage {
  id: string;
  /** Shown only when it says so (absent: always). */
  when?: (ctx: GuideContext) => boolean;
}

export interface GuideCta {
  /** App route (path + query), e.g. `/accounts?add=1`. Map it with `appHref()`. */
  href: string;
  labelKey: MessageKey;
}

interface GuideCtaDef extends GuideCta {
  when?: (ctx: GuideContext) => boolean;
}

export interface Guide {
  key: GuideKey;
  icon: GuideIcon;
  pages: ReadonlyArray<GuidePage>;
  cta: GuideCta;
  secondaryCta?: GuideCtaDef;
  /** Whether the guide (and its checklist step) exists for this user. */
  available: (ctx: GuideContext) => boolean;
}

const bankOn = (ctx: GuideContext) => ctx.bankSync === 'on';
const always = () => true;

const key = (text: string) => text as MessageKey;

export const GUIDES: Readonly<Record<GuideKey, Guide>> = {
  accounts: {
    key: 'accounts',
    icon: 'wallet',
    pages: [
      { id: 'types' },
      { id: 'cards' },
      { id: 'msi' },
      { id: 'bank', when: bankOn },
    ],
    cta: {
      href: '/accounts?add=1',
      labelKey: key('onboarding.guides.accounts.cta'),
    },
    available: always,
  },
  movements: {
    key: 'movements',
    icon: 'arrow-left-right',
    pages: [
      { id: 'entries' },
      { id: 'transfers' },
      { id: 'imports' },
      { id: 'bank', when: bankOn },
    ],
    cta: {
      href: '/new-entry?action=expense',
      labelKey: key('onboarding.guides.movements.cta'),
    },
    available: always,
  },
  recurring: {
    key: 'recurring',
    icon: 'repeat',
    pages: [{ id: 'what' }, { id: 'tracking' }, { id: 'suggestions' }],
    cta: {
      href: '/payments?tab=recurring&new=1',
      labelKey: key('onboarding.guides.recurring.cta'),
    },
    available: always,
  },
  debts: {
    key: 'debts',
    icon: 'hand-coins',
    pages: [
      { id: 'loans' },
      { id: 'msi' },
      { id: 'inProgress' },
      { id: 'paying' },
    ],
    cta: { href: '/new-debt', labelKey: key('onboarding.guides.debts.cta') },
    // MSI needs a card to live on.
    secondaryCta: {
      href: '/new-debt?kind=card_installments',
      labelKey: key('onboarding.guides.debts.secondaryCta'),
      when: (ctx) => ctx.hasCreditCard,
    },
    available: always,
  },
  categories: {
    key: 'categories',
    icon: 'tags',
    pages: [{ id: 'own' }, { id: 'hide' }, { id: 'aliases' }],
    cta: {
      href: '/settings/categories',
      labelKey: key('onboarding.guides.categories.cta'),
    },
    secondaryCta: {
      href: '/settings/aliases',
      labelKey: key('onboarding.guides.categories.secondaryCta'),
    },
    available: always,
  },
  settings: {
    key: 'settings',
    icon: 'settings',
    pages: [
      { id: 'banks', when: bankOn },
      { id: 'movements' },
      { id: 'privacy' },
      { id: 'account' },
    ],
    cta: { href: '/settings', labelKey: key('onboarding.guides.settings.cta') },
    available: always,
  },
  advisor: {
    key: 'advisor',
    icon: 'sparkles',
    pages: [{ id: 'what' }, { id: 'numbers' }, { id: 'limit' }],
    cta: { href: '/advisor', labelKey: key('onboarding.guides.advisor.cta') },
    available: (ctx) => ctx.advisor,
  },
};

export function guideOf(guide: GuideKey): Guide {
  return GUIDES[guide];
}

/** The guides this user has, in order (the advisor's only with its flag). */
export function availableGuides(ctx: GuideContext): Guide[] {
  return GUIDE_KEYS.map((k) => GUIDES[k]).filter((g) => g.available(ctx));
}

/** The pages of a guide for this user (bank pages only with bank sync on). */
export function guidePages(guide: GuideKey, ctx: GuideContext): GuidePage[] {
  return GUIDES[guide].pages.filter((p) => !p.when || p.when(ctx));
}

/** "Hacerlo ahora" and, when it applies, the second way in. */
export function guideCtas(
  guide: GuideKey,
  ctx: GuideContext,
): { primary: GuideCta; secondary: GuideCta | null } {
  const { cta, secondaryCta } = GUIDES[guide];
  const secondary =
    secondaryCta && (!secondaryCta.when || secondaryCta.when(ctx))
      ? { href: secondaryCta.href, labelKey: secondaryCta.labelKey }
      : null;
  return { primary: cta, secondary };
}

/** Message keys of a guide's title and one-line summary. */
export function guideText(guide: GuideKey): {
  title: MessageKey;
  summary: MessageKey;
} {
  return {
    title: key(`onboarding.guides.${guide}.title`),
    summary: key(`onboarding.guides.${guide}.summary`),
  };
}

/** Message keys of one page's title and body. */
export function pageText(
  guide: GuideKey,
  page: string,
): { title: MessageKey; body: MessageKey } {
  return {
    title: key(`onboarding.guides.${guide}.pages.${page}.title`),
    body: key(`onboarding.guides.${guide}.pages.${page}.body`),
  };
}

/** A guide's texts translated, ready for the pager. */
export interface GuideView {
  key: GuideKey;
  icon: GuideIcon;
  title: string;
  summary: string;
  pages: { id: string; title: string; body: string }[];
  primary: { href: string; label: string };
  secondary: { href: string; label: string } | null;
}

export function buildGuideView(
  guide: GuideKey,
  ctx: GuideContext,
  t: Translate,
): GuideView {
  const text = guideText(guide);
  const { primary, secondary } = guideCtas(guide, ctx);
  return {
    key: guide,
    icon: GUIDES[guide].icon,
    title: t(text.title),
    summary: t(text.summary),
    pages: guidePages(guide, ctx).map((p) => {
      const keys = pageText(guide, p.id);
      return { id: p.id, title: t(keys.title), body: t(keys.body) };
    }),
    primary: { href: primary.href, label: t(primary.labelKey) },
    secondary: secondary
      ? { href: secondary.href, label: t(secondary.labelKey) }
      : null,
  };
}
