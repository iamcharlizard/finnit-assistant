import {
  Cpu,
  CreditCard,
  EyeOff,
  Nfc,
  type LucideIcon,
  Wallet,
} from 'lucide-react';

import type { CardVariant } from '@finnit/core/ui/bank-card';

export interface CardStyle {
  surface: string;
  tier: string;
  name: string;
  number: string;
  label: string;
  value: string;
  circles: [string, string];
  icon: LucideIcon;
  iconColor: string;
}

/*
 * platinum/virtual come from the mobile BankPaymentCard; premium/stealth from
 * the PaymentCard defined inline in the mobile Cards screen.
 */
export const CARD_STYLES: Record<CardVariant, CardStyle> = {
  platinum: {
    surface:
      'border-white/55 bg-[linear-gradient(135deg,rgba(255,255,255,0.45)_0%,rgba(255,255,255,0.12)_100%)] shadow-[0_10px_32px_rgba(0,0,0,0.10)] dark:bg-[linear-gradient(135deg,rgba(255,255,255,0.18)_0%,rgba(255,255,255,0.04)_100%)] dark:border-white/20',
    tier: 'text-[#00696e]/85 dark:text-[#00f5ff]/80',
    name: 'text-[#004f53] dark:text-white',
    number: 'text-[#191c1d] dark:text-white',
    label: 'text-[#3a494a]/70 dark:text-white/50',
    value: 'text-[#191c1d] dark:text-white',
    circles: ['rgba(0,245,255,0.5)', 'rgba(108,114,203,0.45)'],
    icon: CreditCard,
    iconColor: 'text-[#00696e]/50 dark:text-white/40',
  },
  virtual: {
    surface:
      'border-[#9500ca]/40 bg-[linear-gradient(135deg,rgba(149,0,202,0.22)_0%,rgba(149,0,202,0.08)_100%)] shadow-[0_10px_32px_rgba(149,0,202,0.18)]',
    tier: 'text-[#320047]/85 dark:text-[#e9b3ff]',
    name: 'text-[#9500ca] dark:text-[#e9b3ff]',
    number: 'text-[#320047] dark:text-white',
    label: 'text-[#320047]/60 dark:text-white/50',
    value: 'text-[#320047] dark:text-white',
    circles: ['rgba(149,0,202,0.5)', 'rgba(173,0,155,0.35)'],
    icon: EyeOff,
    iconColor: 'text-[#9500ca]/50 dark:text-[#e9b3ff]/50',
  },
  premium: {
    surface:
      'border-[#bfc2ff]/22 bg-[linear-gradient(135deg,rgba(108,114,203,0.38)_0%,rgba(255,171,242,0.14)_100%)] shadow-[0_8px_28px_rgba(108,114,203,0.28)]',
    tier: 'text-violet-ink',
    name: 'text-on-background',
    number: 'text-on-background',
    label: 'text-on-surface-variant',
    value: 'text-on-background',
    circles: ['rgba(108,114,203,0.6)', 'rgba(255,171,242,0.5)'],
    icon: Nfc,
    iconColor: 'text-highlight',
  },
  stealth: {
    surface: 'border-white/5 bg-[#252730] shadow-[0_4px_18px_rgba(0,0,0,0.45)]',
    tier: 'text-[#c7c5d3]/75',
    name: 'text-[#e3e1eb]/80',
    number: 'text-[#e3e1eb]/65',
    label: 'text-[#c7c5d3]/75',
    value: 'text-[#c7c5d3]/90',
    circles: ['rgba(199,197,211,0.35)', 'rgba(199,197,211,0.2)'],
    icon: Cpu,
    iconColor: 'text-[#c7c5d3]/55',
  },
  // The theme's own surface, in every palette and scheme ("Efectivo").
  neutral: {
    surface:
      'border-outline bg-[linear-gradient(135deg,var(--surface)_0%,var(--muted)_100%)] shadow-[0_8px_24px_rgba(0,0,0,0.10)]',
    tier: 'text-on-surface-variant',
    name: 'text-on-background',
    number: 'text-on-background',
    label: 'text-on-surface-variant',
    value: 'text-on-background',
    circles: ['rgba(128,128,128,0.16)', 'rgba(128,128,128,0.12)'],
    icon: Wallet,
    iconColor: 'text-on-surface-variant',
  },
};

/** Styles for a custom-colored card: text inherits the computed color. */
export function customCardStyle(
  lightText: boolean,
  icon: LucideIcon,
): CardStyle {
  return {
    surface: lightText
      ? 'border-white/20 shadow-[0_10px_32px_rgba(0,0,0,0.25)]'
      : 'border-black/10 shadow-[0_10px_32px_rgba(0,0,0,0.12)]',
    tier: '',
    name: '',
    number: '',
    label: '',
    value: '',
    circles: lightText
      ? ['rgba(255,255,255,0.45)', 'rgba(255,255,255,0.25)']
      : ['rgba(11,12,26,0.35)', 'rgba(11,12,26,0.2)'],
    icon,
    iconColor: 'opacity-70',
  };
}
