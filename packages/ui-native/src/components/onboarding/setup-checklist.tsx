import { Check, ChevronDown, ChevronRight, ChevronUp, PartyPopper } from 'lucide-react-native';

import { cn } from '../../lib/utils';
import { TwPressable, TwView } from '../../lib/tw';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Icon } from '../ui/icon';
import { Progress } from '../ui/progress';
import { Text } from '../ui/text';

interface SetupChecklistStep {
  key: string;
  title: string;
  hint: string;
  done: boolean;
  /** Done because the user skipped it ("No tengo deudas"). */
  skipped: boolean;
  /** Shows the skip button (`skipLabel`). */
  skippable: boolean;
  skipLabel: string | null;
}

interface SetupChecklistLabels {
  /** "Ocultar pasos" / "Ver pasos" (the collapse toggle's accessibility label). */
  collapse: string;
  expand: string;
  /** "Ocultar": hides the whole card. */
  hide: string;
  /** "Omitido" next to a skipped step, and its "Deshacer". */
  skipped: string;
  undoSkip: string;
}

interface SetupChecklistProps {
  title: string;
  subtitle?: string;
  /** "3 de 7". */
  progressLabel: string;
  done: number;
  total: number;
  steps: readonly SetupChecklistStep[];
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onStepPress: (key: string) => void;
  onSkip: (key: string) => void;
  onUndoSkip: (key: string) => void;
  onHide: () => void;
  labels: SetupChecklistLabels;
  /** Every step done: a short "all set" with a close button instead of the steps. */
  completed?: { title: string; body: string; closeLabel: string; onClose: () => void } | null;
  className?: string;
}

function StepRow({
  step,
  onPress,
  onSkip,
  onUndoSkip,
  labels,
}: {
  step: SetupChecklistStep;
  onPress: () => void;
  onSkip: () => void;
  onUndoSkip: () => void;
  labels: SetupChecklistLabels;
}) {
  return (
    <TwView className="gap-1">
      <TwPressable
        accessibilityRole="button"
        accessibilityLabel={step.title}
        accessibilityState={{ checked: step.done }}
        onPress={onPress}
        className="flex-row items-center gap-3 rounded-xl px-1 py-2 active:bg-accent"
      >
        {step.done ? (
          <TwView className="size-6 items-center justify-center rounded-full bg-income">
            <Icon icon={Check} size={14} color="--background" strokeWidth={3} />
          </TwView>
        ) : (
          <TwView className="size-6 rounded-full border-2 border-outline" />
        )}
        <TwView className="min-w-0 flex-1">
          <Text
            weight="medium"
            className={cn('text-[15px]', step.done ? 'text-on-surface-variant' : 'text-on-background')}
          >
            {step.title}
          </Text>
          {step.done ? null : <Text className="text-xs text-on-surface-variant">{step.hint}</Text>}
        </TwView>
        <Icon icon={ChevronRight} size={16} color="--on-surface-variant" />
      </TwPressable>
      {step.skippable && step.skipLabel ? (
        <TwView className="flex-row pl-10">
          <Button variant="link" size="sm" label={step.skipLabel} className="px-0" onPress={onSkip} />
        </TwView>
      ) : null}
      {step.skipped ? (
        <TwView className="flex-row items-center gap-2 pl-10">
          <Text className="text-xs text-on-surface-variant">{labels.skipped}</Text>
          <Button variant="link" size="sm" label={labels.undoSkip} className="px-0" onPress={onUndoSkip} />
        </TwView>
      ) : null}
    </TwView>
  );
}

/**
 * "Configura tu cuenta": a card with the setup steps, how many are done, a
 * toggle that folds the steps and "Ocultar". Every text comes as a prop.
 */
function SetupChecklist({
  title,
  subtitle,
  progressLabel,
  done,
  total,
  steps,
  collapsed,
  onToggleCollapsed,
  onStepPress,
  onSkip,
  onUndoSkip,
  onHide,
  labels,
  completed,
  className,
}: SetupChecklistProps) {
  if (completed) {
    return (
      <Card className={cn('gap-3 p-5', className)}>
        <TwView className="flex-row items-center gap-3">
          <TwView className="size-10 items-center justify-center rounded-full bg-income-10">
            <Icon icon={PartyPopper} size={20} color="--income" />
          </TwView>
          <Text accessibilityRole="header" weight="bold" className="flex-1 text-base">
            {completed.title}
          </Text>
        </TwView>
        <Text className="text-sm text-on-surface-variant">{completed.body}</Text>
        <TwView className="flex-row justify-end">
          <Button variant="outline" size="sm" label={completed.closeLabel} onPress={completed.onClose} />
        </TwView>
      </Card>
    );
  }

  return (
    <Card className={cn('gap-4 p-5', className)}>
      <TwPressable
        accessibilityRole="button"
        accessibilityLabel={collapsed ? labels.expand : labels.collapse}
        accessibilityState={{ expanded: !collapsed }}
        onPress={onToggleCollapsed}
        className="flex-row items-start gap-3"
      >
        <TwView className="min-w-0 flex-1 gap-1">
          <Text accessibilityRole="header" weight="bold" className="text-lg">
            {title}
          </Text>
          {subtitle && !collapsed ? <Text className="text-sm text-on-surface-variant">{subtitle}</Text> : null}
        </TwView>
        <Icon icon={collapsed ? ChevronDown : ChevronUp} size={20} color="--on-surface-variant" />
      </TwPressable>

      <TwView className="flex-row items-center gap-3">
        <TwView className="flex-1">
          <Progress value={total > 0 ? (done / total) * 100 : 0} accessibilityLabel={progressLabel} />
        </TwView>
        <Text weight="medium" className="text-xs text-on-surface-variant">
          {progressLabel}
        </Text>
      </TwView>

      {collapsed ? null : (
        <TwView className="gap-1">
          {steps.map((step) => (
            <StepRow
              key={step.key}
              step={step}
              labels={labels}
              onPress={() => onStepPress(step.key)}
              onSkip={() => onSkip(step.key)}
              onUndoSkip={() => onUndoSkip(step.key)}
            />
          ))}
        </TwView>
      )}

      <TwView className="flex-row justify-end">
        <Button variant="ghost" size="sm" label={labels.hide} onPress={onHide} />
      </TwView>
    </Card>
  );
}

export { SetupChecklist, type SetupChecklistProps, type SetupChecklistStep, type SetupChecklistLabels };
