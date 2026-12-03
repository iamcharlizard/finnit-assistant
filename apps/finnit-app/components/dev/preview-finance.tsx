import { TwView } from '@finnit/ui-native/lib/tw';
import { Text } from '@finnit/ui-native/components/ui/text';
import { SyncPill } from '@finnit/ui-native/components/finance/sync-pill';
import {
  TransferGroupCard,
  type TransferGroupCardProps,
} from '@finnit/ui-native/components/finance/transfer-group-card';
import { LabelSm } from '@finnit/ui-native/components/ui/typography';

const TRANSFER: TransferGroupCardProps = {
  title: 'Transferencia',
  route: 'BBVA Débito → Nu',
  amount: '$2,500.00',
  status: 'completed',
  statusLabel: 'Completado',
  out: {
    id: 'out',
    label: 'Sale de BBVA Débito',
    title: 'SPEI enviado a Nu',
    amount: '-$2,500.00',
  },
  in: { id: 'in', label: 'Entra a Nu', amount: '+$2,500.00', income: true },
  onOpenSide: () => {},
  onDelete: () => {},
};

/** Development only: the theme preview's Finanzas section (transfer card normal/compact, sync pills). */
export function PreviewFinance() {
  return (
    <>
      <LabelSm>Finanzas</LabelSm>
      <TransferGroupCard {...TRANSFER} />
      <TransferGroupCard {...TRANSFER} compact />
      <TwView className="flex-row flex-wrap gap-2">
        <SyncPill sync={{ kind: 'manual', label: 'Manual' }} />
        <SyncPill sync={{ kind: 'auto', label: 'Automática · hace 2 h' }} />
        <SyncPill sync={{ kind: 'failed', label: 'No se actualizó' }} />
      </TwView>
      {[true, false].map((shown) => (
        <TwView
          key={String(shown)}
          className="flex-row items-center justify-between rounded-2xl bg-surface p-4"
        >
          <TwView>
            <Text weight="medium" className="text-sm">
              BBVA Débito
            </Text>
            <Text className="text-xs text-on-surface-variant">
              {shown ? 'Sincronización visible' : 'Sincronización oculta'}
            </Text>
            {shown ? (
              <SyncPill
                sync={{
                  kind: 'auto',
                  label: 'Automática · hace 2 h',
                }}
                className="mt-1"
              />
            ) : null}
          </TwView>
          <Text weight="bold" className="text-sm">
            $12,480.00
          </Text>
        </TwView>
      ))}
    </>
  );
}
