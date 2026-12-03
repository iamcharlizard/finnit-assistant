import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';

import { CheckboxRow } from './checkbox-row';

const meta = {
  title: 'UI/CheckboxRow',
  component: CheckboxRow,
  args: {
    label: 'BBVA Nómina',
    checked: true,
    onChange: () => {},
  },
} satisfies Meta<typeof CheckboxRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Checked: Story = {};

export const Unchecked: Story = { args: { checked: false } };

export const Indeterminate: Story = {
  args: { label: 'Comida y bebida', checked: 'indeterminate' },
};

const ACCOUNTS = ['BBVA Nómina', 'Nu', 'Efectivo', 'Amex Platinum'];

export const List: Story = {
  render: function Render() {
    const [on, setOn] = React.useState<string[]>(['Nu']);
    return (
      <div className="flex max-w-xs flex-col gap-0.5">
        {ACCOUNTS.map((name) => (
          <CheckboxRow
            key={name}
            label={name}
            checked={on.includes(name)}
            onChange={(checked) =>
              setOn((all) =>
                checked ? [...all, name] : all.filter((n) => n !== name),
              )
            }
          />
        ))}
      </div>
    );
  },
};
