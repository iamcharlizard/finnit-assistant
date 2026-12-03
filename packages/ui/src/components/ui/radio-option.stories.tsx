import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';

import { RadioOption } from './radio-option';

const meta = {
  title: 'UI/RadioOption',
  component: RadioOption,
  args: {
    selected: true,
    title: 'Transferencia a Ahorro',
    meta: '12 nov · $1,500.00',
    onSelect: () => {},
  },
} satisfies Meta<typeof RadioOption>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Selected: Story = {};

export const NotSelected: Story = { args: { selected: false } };

const CHOICES = [
  { id: 'a', title: 'Transferencia a Ahorro', meta: '12 nov · $1,500.00' },
  { id: 'b', title: 'SPEI recibido', meta: '13 nov · $1,500.00' },
  { id: 'new', title: 'Crear el movimiento', meta: '' },
];

export const Group: Story = {
  render: function Render() {
    const [picked, setPicked] = React.useState('a');
    return (
      <div role="radiogroup" className="flex max-w-md flex-col gap-2">
        {CHOICES.map((choice) => (
          <RadioOption
            key={choice.id}
            selected={picked === choice.id}
            title={choice.title}
            meta={choice.meta}
            onSelect={() => setPicked(choice.id)}
          />
        ))}
      </div>
    );
  },
};
