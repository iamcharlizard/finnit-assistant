'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { Unlink } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';

/**
 * A credit already linked as a purchase's move to installments: what it is
 * linked to and "Desligar paso a meses", which asks first (the credit will
 * count as a card payment again).
 */
export function InstallmentsReversalLinked({
  text,
  saving,
  onUnlink,
}: {
  /** "Es el paso a meses de {name}: …". */
  text: string;
  saving: boolean;
  onUnlink: () => void;
}) {
  const t = useTranslations('transaction.installmentsReversal');
  const tc = useTranslations('common');
  const [confirming, setConfirming] = React.useState(false);
  return (
    <div className="flex flex-col gap-3 rounded-xl bg-track/60 p-3 text-sm text-on-background">
      <span>{text}</span>
      {confirming ? (
        <p role="alert" className="text-on-surface-variant">
          {t('unlinkConfirm')}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {confirming ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={saving}
            onClick={() => setConfirming(false)}
          >
            {tc('cancel')}
          </Button>
        ) : null}
        <Button
          type="button"
          size="sm"
          variant={confirming ? 'destructive' : 'outline'}
          disabled={saving}
          onClick={() => (confirming ? onUnlink() : setConfirming(true))}
        >
          <Unlink aria-hidden /> {t('unlink')}
        </Button>
      </div>
    </div>
  );
}
