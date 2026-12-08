import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  ArrowLeftRight,
  CalendarClock,
  Coffee,
  HandCoins,
  Repeat,
  ShoppingCart,
  Tag,
  Utensils,
  Wallet,
} from 'lucide-react';
import * as React from 'react';

import { SuggestionChip } from './suggestion-chip';
import { TransactionCard } from './transaction-card';

const meta = {
  title: 'Finance/TransactionCard',
  component: TransactionCard,
  decorators: [
    (Story) => (
      <div className="max-w-2xl">
        <Story />
      </div>
    ),
  ],
  args: {
    onOpen: () => undefined,
    openLabel: 'Ver detalle',
  },
} satisfies Meta<typeof TransactionCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    merchant: 'Walmart Tonalá',
    category: 'Supermercado',
    time: 'Explora',
    amount: '-$325.00',
    icon: ShoppingCart,
    variant: 'expense',
    status: { label: 'Completado', variant: 'completado' },
  },
};

/** Uncategorized, with a pending suggestion inside the card. */
export const WithSuggestion: Story = {
  args: {
    merchant: 'WAL MART TONALANWM 9709244W4',
    category: 'Sin categoría',
    time: 'Explora',
    amount: '-$325.00',
    icon: Tag,
    variant: 'expense',
    selectable: true,
    footer: (
      <SuggestionChip
        text="Sugerencia: Supermercado"
        acceptLabel="Aceptar Supermercado"
        rejectLabel="Rechazar Supermercado"
        onAccept={() => undefined}
        onReject={() => undefined}
      />
    ),
  },
  render: (args) => <SelectableCard {...args} />,
};

/** Hover the name: the pencil edits it right in the card (Enter saves, Esc cancels). */
export const EditableName: Story = {
  args: {
    merchant: 'WAL MART TONALANWM 9709244W4',
    category: 'Supermercado',
    time: '14:32',
    amount: '-$325.00',
    icon: ShoppingCart,
    variant: 'expense',
  },
  render: (args) => <RenamableCard {...args} />,
};

export const PrivatePending: Story = {
  args: {
    merchant: 'Suscripción digital',
    category: 'Suscripciones',
    time: 'En proceso',
    amount: '-$150.00',
    icon: Utensils,
    variant: 'pending',
    isPrivate: true,
    privateLabel: 'Privado',
    status: { label: 'En proceso', variant: 'info' },
  },
};

/** Soft backgrounds by kind of movement: money in, money out, between own accounts. */
export const Tones: Story = {
  args: {
    merchant: 'Nómina',
    category: 'Salario · BBVA Débito',
    time: '09:00',
    amount: '+$18,500.00',
    icon: Wallet,
    variant: 'income',
    status: { label: 'Completado', variant: 'completado' },
  },
  render: (args) => (
    <div className="flex flex-col gap-3">
      <TransactionCard {...args} tone="income" />
      <TransactionCard
        {...args}
        merchant="Starbucks"
        category="Café y antojos · Revolut"
        amount="-$250.00"
        icon={Coffee}
        variant="expense"
        tone="expense"
      />
      <TransactionCard
        {...args}
        merchant="Transferencia a Nu"
        category="Transferencia · Revolut"
        amount="-$2,500.00"
        icon={ArrowLeftRight}
        variant="expense"
        tone="transfer"
      />
    </div>
  ),
};

/**
 * What a movement pays, as a chip on the second line: a recurring payment,
 * a loan's payment, a card purchase in installments. The card keeps the
 * height of one without it (the last card).
 */
export const PaymentLinks: Story = {
  args: {
    merchant: 'Spotify',
    category: 'Suscripciones',
    time: 'Explora · 09:00',
    amount: '-$129.00',
    icon: Repeat,
    variant: 'expense',
    tone: 'expense',
    link: { kind: 'recurring', label: 'Recurrente' },
  },
  render: (args) => (
    <div className="flex flex-col gap-3">
      <TransactionCard {...args} />
      <TransactionCard
        {...args}
        merchant="Pago Préstamo Auto"
        category="Pagos de préstamos"
        amount="-$4,850.00"
        icon={HandCoins}
        link={{ kind: 'loan', label: 'Préstamo' }}
      />
      <TransactionCard
        {...args}
        merchant="Liverpool Pantalla 55 pulgadas con un nombre largo"
        category="Electrónica"
        amount="-$12,999.00"
        icon={CalendarClock}
        link={{ kind: 'installments', label: 'Meses' }}
      />
      <TransactionCard {...args} merchant="Sin liga" link={undefined} />
    </div>
  ),
};

type CardProps = React.ComponentProps<typeof TransactionCard>;

function SelectableCard(args: CardProps) {
  const [selected, setSelected] = React.useState(false);
  return (
    <TransactionCard
      {...args}
      selected={selected}
      onSelectedChange={setSelected}
    />
  );
}

function RenamableCard(args: CardProps) {
  const [name, setName] = React.useState(args.merchant);
  return (
    <TransactionCard
      {...args}
      merchant={name}
      rename={{
        editLabel: 'Editar nombre',
        inputLabel: 'Nombre del movimiento',
        maxLength: 80,
        onSave: async (next) => {
          await new Promise((resolve) => setTimeout(resolve, 400));
          setName(next || args.merchant);
        },
      }}
    />
  );
}
