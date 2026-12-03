import type { Meta, StoryObj } from '@storybook/react-vite';

import { InfoHint } from '../ui/info-hint';
import { StatFigure } from './stat-figure';

const meta = {
  title: 'Finance/StatFigure',
  component: StatFigure,
  args: { label: 'Para liquidarlo hoy', value: '$48,250.00' },
} satisfies Meta<typeof StatFigure>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Plain: Story = {};

export const WithHint: Story = {
  args: {
    hint: (
      <InfoHint label="Más sobre liquidarlo hoy">
        Capital pendiente, sin intereses, IVA ni comisiones futuras.
      </InfoHint>
    ),
  },
};
