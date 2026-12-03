import type { Meta, StoryObj } from '@storybook/react-vite';

import { InfoHint } from '../ui/info-hint';
import { LegendRow } from './legend-row';

const meta = {
  title: 'Finance/LegendRow',
  component: LegendRow,
  decorators: [
    (Story) => (
      <dl className="flex max-w-xs flex-col gap-2 text-sm">
        <Story />
      </dl>
    ),
  ],
  args: { color: 'var(--income)', label: 'Pagado', value: '$12,400.00' },
} satisfies Meta<typeof LegendRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Plain: Story = {};

export const WithHint: Story = {
  args: {
    hint: (
      <InfoHint label="Más sobre lo pagado">
        Incluye $3,000.00 pagados antes de registrarlo.
      </InfoHint>
    ),
  },
};
