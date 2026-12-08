import * as React from 'react';
import { useTranslations } from 'use-intl';
import { CircleCheck, Download, RefreshCw, Trash2 } from 'lucide-react-native';

import { REPROCESS_PARSERS, type ReprocessParser } from '@finnit/core/statements/api';
import type { StatementDetailView } from '@finnit/core/statements/view';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Card } from '@finnit/ui-native/components/ui/card';
import { Select } from '@finnit/ui-native/components/ui/select';

/**
 * The statement's actions (the web's header and ReprocessControl):
 * "Confirmar", "Descargar PDF", "Eliminar", and "Reprocesar" with the
 * parser to read with ("Leer con").
 */
export function StatementActions({
  view,
  busy,
  onConfirm,
  onDownload,
  onDelete,
  onReprocess,
}: {
  view: StatementDetailView;
  /** What is running: a line id, 'statement' or 'pdf'. */
  busy: string | null;
  onConfirm: () => void;
  onDownload: () => void;
  onDelete: () => void;
  onReprocess: (parser: ReprocessParser) => void;
}) {
  const t = useTranslations('statements');
  const tc = useTranslations('common');
  const [parser, setParser] = React.useState<ReprocessParser>('auto');
  const locked = busy !== null && busy !== 'pdf';
  const buttons = view.canConfirm || view.fileHref || view.canDelete;

  return (
    <TwView className="gap-3">
      {buttons ? (
        <TwView className="flex-row flex-wrap gap-2">
          {view.canConfirm ? <Button icon={CircleCheck} label={t('confirm')} disabled={locked} onPress={onConfirm} /> : null}
          {view.fileHref ? (
            <Button variant="outline" icon={Download} label={busy === 'pdf' ? tc('loading') : t('download')} disabled={busy === 'pdf'} onPress={onDownload} />
          ) : null}
          {view.canDelete ? <Button variant="destructive" icon={Trash2} label={t('delete')} disabled={locked} onPress={onDelete} /> : null}
        </TwView>
      ) : null}
      {view.canReprocess ? (
        <Card className="gap-3">
          <Select
            label={t('reprocessWith')}
            value={parser}
            options={REPROCESS_PARSERS.map((value) => ({ value, label: t(`parsers.${value}`) }))}
            onValueChange={setParser}
            disabled={locked}
            closeLabel={tc('close')}
          />
          <Button variant="outline" icon={RefreshCw} label={t('reprocess')} disabled={locked} onPress={() => onReprocess(parser)} />
        </Card>
      ) : null}
    </TwView>
  );
}
