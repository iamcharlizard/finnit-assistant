import type { LucideIcon } from 'lucide-react-native';

import { TwView } from '@finnit/ui-native/lib/tw';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { BodyMd, TitleLg } from '@finnit/ui-native/components/ui/typography';
import { cn } from '@finnit/ui-native/lib/utils';

export type StepTone = 'accent' | 'income' | 'expense' | 'muted';

const TONES: Record<StepTone, { box: string; color: `--${string}` }> = {
  accent: { box: 'bg-accent-neon-15', color: '--accent-neon' },
  income: { box: 'bg-income-15', color: '--income' },
  expense: { box: 'bg-expense-10', color: '--expense' },
  muted: { box: 'bg-track', color: '--on-surface-variant' },
};

/** Icon badge in a step's tone. */
export function StepIcon({ icon, tone = 'accent', large }: { icon: LucideIcon; tone?: StepTone; large?: boolean }) {
  return (
    <TwView className={cn('items-center justify-center rounded-xl', large ? 'size-14' : 'size-11', TONES[tone].box)}>
      <Icon icon={icon} size={large ? 28 : 24} color={TONES[tone].color} />
    </TwView>
  );
}

/** A step's title with its icon and an optional line under it. */
export function StepHeading({
  icon,
  tone,
  title,
  hint,
}: {
  icon?: LucideIcon;
  tone?: StepTone;
  title: string;
  hint?: string;
}) {
  return (
    <TwView className="flex-row items-center gap-3">
      {icon ? <StepIcon icon={icon} tone={tone} /> : null}
      <TwView className="flex-1 gap-1">
        <TitleLg>{title}</TitleLg>
        {hint ? <BodyMd className="text-sm text-on-surface-variant">{hint}</BodyMd> : null}
      </TwView>
    </TwView>
  );
}
