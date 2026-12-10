import {
  ArrowLeftRight,
  HandCoins,
  Repeat,
  Settings,
  Sparkles,
  Tags,
  Wallet,
  type LucideIcon,
} from 'lucide-react-native';

import type { Href } from 'expo-router';

import type { GuideIcon } from '@finnit/core/onboarding/guides';

/** A guide's icon (core names it by its lucide id), its color token and its tinted circle. */
export const GUIDE_ICONS: Record<GuideIcon, { icon: LucideIcon; tone: `--${string}`; circle: string }> = {
  wallet: { icon: Wallet, tone: '--brand-ink', circle: 'bg-brand-ink-10' },
  'arrow-left-right': { icon: ArrowLeftRight, tone: '--income', circle: 'bg-income-10' },
  repeat: { icon: Repeat, tone: '--violet-ink', circle: 'bg-violet-ink-10' },
  'hand-coins': { icon: HandCoins, tone: '--expense', circle: 'bg-expense-10' },
  tags: { icon: Tags, tone: '--highlight', circle: 'bg-highlight-10' },
  settings: { icon: Settings, tone: '--on-surface-variant', circle: 'bg-on-surface-variant-10' },
  sparkles: { icon: Sparkles, tone: '--brand-ink', circle: 'bg-brand-ink-10' },
};

/**
 * A guide's sheet (`app/(app)/guide/[key].tsx`). Cast: Expo Router's typed
 * routes list it only after Metro regenerates `.expo/types`.
 */
export function guideHref(key: string): Href {
  return { pathname: '/guide/[key]', params: { key } } as unknown as Href;
}
