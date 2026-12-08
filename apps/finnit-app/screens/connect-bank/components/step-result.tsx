import type * as React from 'react';
import type { LucideIcon } from 'lucide-react-native';

import { TwView } from '@finnit/ui-native/lib/tw';
import { BodyMd, TitleLg } from '@finnit/ui-native/components/ui/typography';

import { StepIcon, type StepTone } from './step-heading';

/** A centered outcome (done, error, web only, unavailable) with its buttons. */
export function StepResult({
  icon,
  tone,
  title,
  body,
  alert,
  children,
}: {
  icon: LucideIcon;
  tone: StepTone;
  title: string;
  body?: string;
  /** Announced by screen readers (errors). */
  alert?: boolean;
  /** The buttons, stacked full width. */
  children?: React.ReactNode;
}) {
  return (
    <TwView className="items-center gap-4 py-4" accessibilityRole={alert ? 'alert' : undefined}>
      <StepIcon icon={icon} tone={tone} large />
      <TitleLg className="text-center">{title}</TitleLg>
      {body ? <BodyMd className="text-center text-on-surface-variant">{body}</BodyMd> : null}
      {children ? <TwView className="mt-2 w-full gap-3">{children}</TwView> : null}
    </TwView>
  );
}
