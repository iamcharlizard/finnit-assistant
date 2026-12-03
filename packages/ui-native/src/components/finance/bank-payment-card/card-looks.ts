import {
  Cpu,
  CreditCard,
  EyeOff,
  Nfc,
  Wallet,
  type LucideIcon,
} from 'lucide-react-native';

import type { CardVariant } from '@finnit/core/ui/bank-card';

/** Colors of one preset look, per scheme: [light, dark]. */
export interface Look {
  /** Gradient stops (135°), or one color. */
  surface: [string, string][];
  border: [string, string];
  shadow: string;
  tier: [string, string];
  name: [string, string];
  number: [string, string];
  label: [string, string];
  value: [string, string];
  circles: [string, string];
  icon: LucideIcon;
  iconColor: [string, string];
}

/* The web's CARD_STYLES (packages/ui bank-payment-card), as plain colors. */
export const LOOKS: Record<CardVariant, Look> = {
  platinum: {
    surface: [
      ['rgba(255,255,255,0.45)', 'rgba(255,255,255,0.18)'],
      ['rgba(255,255,255,0.12)', 'rgba(255,255,255,0.04)'],
    ],
    border: ['rgba(255,255,255,0.55)', 'rgba(255,255,255,0.2)'],
    shadow: '0 10px 32px rgba(0,0,0,0.10)',
    tier: ['rgba(0,105,110,0.85)', 'rgba(0,245,255,0.8)'],
    name: ['#004f53', '#ffffff'],
    number: ['#191c1d', '#ffffff'],
    label: ['rgba(58,73,74,0.7)', 'rgba(255,255,255,0.5)'],
    value: ['#191c1d', '#ffffff'],
    circles: ['rgba(0,245,255,0.5)', 'rgba(108,114,203,0.45)'],
    icon: CreditCard,
    iconColor: ['rgba(0,105,110,0.5)', 'rgba(255,255,255,0.4)'],
  },
  virtual: {
    surface: [
      ['rgba(149,0,202,0.22)', 'rgba(149,0,202,0.22)'],
      ['rgba(149,0,202,0.08)', 'rgba(149,0,202,0.08)'],
    ],
    border: ['rgba(149,0,202,0.4)', 'rgba(149,0,202,0.4)'],
    shadow: '0 10px 32px rgba(149,0,202,0.18)',
    tier: ['rgba(50,0,71,0.85)', '#e9b3ff'],
    name: ['#9500ca', '#e9b3ff'],
    number: ['#320047', '#ffffff'],
    label: ['rgba(50,0,71,0.6)', 'rgba(255,255,255,0.5)'],
    value: ['#320047', '#ffffff'],
    circles: ['rgba(149,0,202,0.5)', 'rgba(173,0,155,0.35)'],
    icon: EyeOff,
    iconColor: ['rgba(149,0,202,0.5)', 'rgba(233,179,255,0.5)'],
  },
  premium: {
    surface: [
      ['rgba(108,114,203,0.38)', 'rgba(108,114,203,0.38)'],
      ['rgba(255,171,242,0.14)', 'rgba(255,171,242,0.14)'],
    ],
    border: ['rgba(191,194,255,0.22)', 'rgba(191,194,255,0.22)'],
    shadow: '0 8px 28px rgba(108,114,203,0.28)',
    tier: ['--violet-ink', '--violet-ink'],
    name: ['--on-background', '--on-background'],
    number: ['--on-background', '--on-background'],
    label: ['--on-surface-variant', '--on-surface-variant'],
    value: ['--on-background', '--on-background'],
    circles: ['rgba(108,114,203,0.6)', 'rgba(255,171,242,0.5)'],
    icon: Nfc,
    iconColor: ['--highlight', '--highlight'],
  },
  stealth: {
    surface: [
      ['#252730', '#252730'],
      ['#252730', '#252730'],
    ],
    border: ['rgba(255,255,255,0.05)', 'rgba(255,255,255,0.05)'],
    shadow: '0 4px 18px rgba(0,0,0,0.45)',
    tier: ['rgba(199,197,211,0.75)', 'rgba(199,197,211,0.75)'],
    name: ['rgba(227,225,235,0.8)', 'rgba(227,225,235,0.8)'],
    number: ['rgba(227,225,235,0.65)', 'rgba(227,225,235,0.65)'],
    label: ['rgba(199,197,211,0.75)', 'rgba(199,197,211,0.75)'],
    value: ['rgba(199,197,211,0.9)', 'rgba(199,197,211,0.9)'],
    circles: ['rgba(199,197,211,0.35)', 'rgba(199,197,211,0.2)'],
    icon: Cpu,
    iconColor: ['rgba(199,197,211,0.55)', 'rgba(199,197,211,0.55)'],
  },
  // The theme's own surface, in every palette and scheme ("Efectivo").
  neutral: {
    surface: [
      ['--surface', '--surface'],
      ['--muted', '--muted'],
    ],
    border: ['--outline', '--outline'],
    shadow: '0 8px 24px rgba(0,0,0,0.10)',
    tier: ['--on-surface-variant', '--on-surface-variant'],
    name: ['--on-background', '--on-background'],
    number: ['--on-background', '--on-background'],
    label: ['--on-surface-variant', '--on-surface-variant'],
    value: ['--on-background', '--on-background'],
    circles: ['rgba(128,128,128,0.16)', 'rgba(128,128,128,0.12)'],
    icon: Wallet,
    iconColor: ['--on-surface-variant', '--on-surface-variant'],
  },
};

/** Text, border and circles of a custom-colored card. */
export function customLook(lightText: boolean) {
  return {
    circles: (lightText
      ? ['rgba(255,255,255,0.45)', 'rgba(255,255,255,0.25)']
      : ['rgba(11,12,26,0.35)', 'rgba(11,12,26,0.2)']) as [string, string],
    border: lightText ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.1)',
    shadow: lightText
      ? '0 10px 32px rgba(0,0,0,0.25)'
      : '0 10px 32px rgba(0,0,0,0.12)',
  };
}
