import type { Meta, StoryObj } from '@storybook/react-vite';

import { TransferGroupCard } from './transfer-group-card';

const meta = {
  title: 'Finance/TransferGroupCard',
  component: TransferGroupCard,
  decorators: [
    (Story) => (
      <div className="max-w-2xl">
        <Story />
      </div>
    ),
  ],
  args: {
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
    in: {
      id: 'in',
      label: 'Entra a Nu',
      amount: '+$2,500.00',
      income: true,
    },
    onOpenSide: () => undefined,
    onDelete: () => undefined,
    deleteLabel: 'Eliminar transferencia',
    sidesLabel: 'Lados de la transferencia',
    openSideLabel: (name: string) => `Ver detalle de ${name}`,
  },
} satisfies Meta<typeof TransferGroupCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Each side below the transfer, opening its own detail. */
export const Default: Story = {};

/** "Modo compacto en transferencias": only the route; the card opens the side the money left. */
export const Compact: Story = {
  args: { compact: true },
};

/** A credit card payment, still pending. */
export const CardPayment: Story = {
  args: {
    title: 'Pago de tarjeta',
    route: 'BBVA Débito → Nu Crédito',
    cardPayment: true,
    status: 'pending',
    statusLabel: 'Pendiente',
  },
};

export const CardPaymentCompact: Story = {
  args: { ...CardPayment.args, compact: true },
};
