import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';
import { Maximize2 } from 'lucide-react-native';

import type { AdvisorBlock } from '@finnit/core/advisor/blocks';
import type { AdvisorFormatContext } from '@finnit/core/advisor/format';
import { blockView, type BlockVariant } from '@finnit/core/advisor/view';
import { cn } from '@finnit/ui-native/lib/utils';
import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Text } from '@finnit/ui-native/components/ui/text';

import { putAdvisorBlock } from '@/lib/advisor/block-store';

import { ActionBlockView } from './action-block';
import { BarsBlockView, DonutBlockView, LineBlockView } from './chart-block';
import { ComparisonBlockView } from './comparison-block';
import { HealthBlockView } from './health-block';
import { QuestionBlockView } from './question-block';
import { KpisBlockView, TableBlockView } from './table-block';

/**
 * One advisor block (core's `blockView` → the shared components) in its
 * card: title, the content, a note, and the expand button that opens it
 * full screen (`/advisor-block`, the block passed in memory).
 */
export function AdvisorBlockView({
  block,
  format,
  variant = 'inline',
}: {
  block: AdvisorBlock;
  format: AdvisorFormatContext;
  variant?: BlockVariant;
}) {
  const t = useTranslations('advisor.blocks');
  const router = useRouter();
  const view = blockView(block, { ...format, variant });
  const inline = variant === 'inline';
  const expand = () => router.push(`/advisor-block?key=${encodeURIComponent(putAdvisorBlock(block))}`);

  const content = (() => {
    switch (view.kind) {
      case 'kpis':
        return <KpisBlockView view={view} />;
      case 'table':
        return <TableBlockView view={view} onSeeAll={inline ? expand : undefined} />;
      case 'bars':
        return <BarsBlockView view={view} full={!inline} />;
      case 'line':
        return <LineBlockView view={view} full={!inline} />;
      case 'donut':
        return <DonutBlockView view={view} />;
      case 'health':
        return <HealthBlockView view={view} />;
      case 'comparison':
        return <ComparisonBlockView view={view} />;
      case 'question':
        return <QuestionBlockView view={view} />;
      case 'action':
        return <ActionBlockView view={view} />;
    }
  })();

  return (
    <TwView className={cn('gap-3', inline && 'rounded-input border border-outline p-3')}>
      {view.title || (inline && view.expandable) ? (
        <TwView className="flex-row items-center gap-2">
          <Text accessibilityRole="header" weight="bold" className="flex-1 text-sm">
            {view.title ?? ''}
          </Text>
          {inline && view.expandable ? (
            <TwPressable
              accessibilityRole="button"
              accessibilityLabel={t('expand')}
              hitSlop={8}
              onPress={expand}
              className="size-8 items-center justify-center rounded-full active:bg-track"
            >
              <Icon icon={Maximize2} size={16} color="--on-surface-variant" />
            </TwPressable>
          ) : null}
        </TwView>
      ) : null}
      {view.simulated ? (
        <TwView className="self-start rounded-full bg-brand-10 px-2 py-0.5">
          <Text weight="medium" className="text-xs text-brand-ink">
            {view.simulated}
          </Text>
        </TwView>
      ) : null}
      {content}
      {view.note ? <Text className="text-xs text-on-surface-variant">{view.note}</Text> : null}
    </TwView>
  );
}
