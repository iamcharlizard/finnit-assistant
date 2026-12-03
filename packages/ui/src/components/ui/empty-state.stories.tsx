import type { Meta, StoryObj } from '@storybook/react-vite';
import { HandCoins, Plus } from 'lucide-react';

import { EmptyState } from './empty-state';

const meta = {
  title: 'UI/Empty state',
  component: EmptyState,
  args: {
    icon: HandCoins,
    title: 'Aún no registras deudas',
    description:
      'Agrega tus tarjetas, préstamos y compras a meses para ver cuánto debes y cómo liquidarlo.',
  },
} satisfies Meta<typeof EmptyState>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithAction: Story = {
  args: {
    action: { label: 'Nueva deuda', icon: Plus, onClick: () => {} },
  },
};

export const TextOnly: Story = {};
