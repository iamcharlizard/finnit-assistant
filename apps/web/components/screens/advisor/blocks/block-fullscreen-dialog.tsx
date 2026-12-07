'use client';

import { useTranslations } from 'next-intl';

import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@finnit/ui/components/ui/dialog';
import { useDialogExit } from '@finnit/ui/lib/use-dialog-exit';

import type { AdvisorBlock } from '@finnit/core/advisor/blocks';
import type { AdvisorFormatContext } from '@finnit/core/advisor/format';
import { labelText } from '@finnit/core/advisor/format';

import { BlockView } from './block-view';

/**
 * A block near full screen: tables with every row (DataTable), charts
 * larger. The parent mounts it only while open.
 */
export function BlockFullscreenDialog({
  block,
  format,
  onClose,
}: {
  block: AdvisorBlock;
  format: AdvisorFormatContext;
  onClose: () => void;
}) {
  const exit = useDialogExit();
  const t = useTranslations('advisor');
  const title =
    labelText(block.title, format.localizer) ||
    (block.kind === 'health' ? t('blocks.titles.health') : t('title'));
  const note = labelText(block.note, format.localizer);

  return (
    <Dialog open={exit.open} onOpenChange={(o) => !o && exit.close(onClose)}>
      <DialogContent
        onExitComplete={exit.onExitComplete}
        closeLabel={t('blocks.close')}
        className="h-[min(92dvh,calc(100dvh-2rem))] max-w-[min(72rem,calc(100%-2rem))] sm:p-8"
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {note ? <DialogDescription>{note}</DialogDescription> : null}
        </DialogHeader>
        <DialogBody>
          <BlockView block={block} format={format} variant="full" />
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
