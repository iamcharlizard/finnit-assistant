import type { Meta, StoryObj } from '@storybook/react-vite';

import { Pager } from './pager';

const meta = {
  title: 'UI/Pager',
  component: Pager,
  decorators: [
    (Story) => (
      <div className="max-w-md">
        <Story />
      </div>
    ),
  ],
  args: {
    label: '1–6 de 18',
    previousLabel: 'Anteriores',
    nextLabel: 'Siguientes',
    canPrevious: false,
    canNext: true,
    onPrevious: () => {},
    onNext: () => {},
  },
} satisfies Meta<typeof Pager>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FirstPage: Story = {};

export const MiddlePage: Story = {
  args: { label: '7–12 de 18', canPrevious: true },
};
