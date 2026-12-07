import type { Meta, StoryObj } from '@storybook/react-vite';

import { ChatBubble } from './chat-bubble';

const meta = {
  title: 'Advisor/ChatBubble',
  component: ChatBubble,
  decorators: [
    (Story) => (
      <div className="flex max-w-xl flex-col gap-3">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ChatBubble>;

export default meta;
type Story = StoryObj<typeof meta>;

export const User: Story = {
  args: { role: 'user', children: '¿Cómo va mi salud financiera?' },
};

export const Assistant: Story = {
  args: {
    role: 'assistant',
    children: (
      <p>
        Tu salud financiera es <strong>Estable</strong>: ahorras{' '}
        <strong className="tabular-nums">12%</strong> de tus ingresos.
      </p>
    ),
  },
};

export const Pending: Story = {
  args: { role: 'assistant', pending: true, children: 'Revisando tus deudas…' },
};
