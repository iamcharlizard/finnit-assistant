import { useTranslations } from 'use-intl';

import type { StatementDetailView } from '@finnit/core/statements/view';
import { cn } from '@finnit/ui-native/lib/utils';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Card } from '@finnit/ui-native/components/ui/card';
import { Text } from '@finnit/ui-native/components/ui/text';

/** "Cuadre" (whether the lines add up to the balance) and "Resumen del estado". */
export function StatementSummary({ view }: { view: StatementDetailView }) {
  const t = useTranslations('statements');
  return (
    <>
      {view.check.statement ? (
        <Card className="gap-2">
          <Text weight="bold" className="text-sm">
            {t('check.title')}
          </Text>
          <Text className={cn('text-sm', view.check.mismatch ? 'text-expense' : 'text-on-surface-variant')}>
            {view.check.mismatch ? t('check.mismatch') : t('check.ok')}
          </Text>
          {view.check.mismatch && view.check.difference ? (
            <Text weight="medium" className="text-sm text-expense">
              {t('differenceShort', { amount: view.check.difference })}
            </Text>
          ) : null}
        </Card>
      ) : null}
      {view.facts.length > 0 ? (
        <Card className="gap-1">
          <Text weight="bold" className="mb-1 text-sm">
            {t('factsTitle')}
          </Text>
          {view.facts.map((fact, i) => (
            <TwView key={fact.key} className={cn('flex-row justify-between gap-3 py-1.5', i > 0 && 'border-t border-glass-border')}>
              <Text className="text-sm text-on-surface-variant">{fact.label}</Text>
              <Text weight="medium" className="text-sm">
                {fact.value}
              </Text>
            </TwView>
          ))}
        </Card>
      ) : null}
    </>
  );
}
