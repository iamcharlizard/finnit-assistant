import type { Meta, StoryObj } from '@storybook/react-vite';

import { SimpleTable } from './simple-table';

const meta = {
  title: 'Advisor/SimpleTable',
  component: SimpleTable,
  decorators: [
    (Story) => (
      <div className="max-w-xl">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SimpleTable>;

export default meta;
type Story = StoryObj<typeof meta>;

const columns = [
  { key: 'name', label: 'Nombre' },
  { key: 'balance', label: 'Saldo', align: 'right' as const },
  { key: 'rate', label: 'Tasa', align: 'right' as const },
];

const rows = [
  {
    id: '1',
    cells: { name: 'Tarjeta Oro', balance: '$18,200.00', rate: '42%' },
    tone: 'negative' as const,
  },
  {
    id: '2',
    cells: { name: 'Préstamo auto', balance: '$96,000.00', rate: '14%' },
  },
  {
    id: '3',
    cells: { name: 'Préstamo de Ana', balance: '$4,200.00', rate: '0%' },
    tone: 'positive' as const,
  },
  {
    id: '4',
    cells: { name: 'Celular a meses', balance: '$6,000.00', rate: '0%' },
  },
];

export const Debts: Story = {
  args: {
    columns,
    rows,
    totals: { name: 'Total', balance: '$124,400.00', rate: '' },
  },
};

export const Cut: Story = {
  args: { columns, rows, maxRows: 2 },
};
