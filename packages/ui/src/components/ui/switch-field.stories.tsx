import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';

import { SwitchField } from './switch-field';

const meta = {
  title: 'UI/SwitchField',
  component: SwitchField,
  args: {
    id: 'in-total',
    label: 'Sumar al saldo total',
    hint: 'Su saldo cuenta en el total de Inicio y Cuentas y tarjetas.',
    checked: true,
    onCheckedChange: () => {},
  },
} satisfies Meta<typeof SwitchField>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Interactive: Story = {
  render: function Render(args) {
    const [checked, setChecked] = React.useState(args.checked);
    return (
      <div className="max-w-md">
        <SwitchField {...args} checked={checked} onCheckedChange={setChecked} />
      </div>
    );
  },
};

export const WithoutHint: Story = {
  args: { id: 'terms', hint: undefined, label: 'Tiene fechas de corte' },
};

export const Disabled: Story = {
  args: { id: 'disabled', disabled: true },
};
