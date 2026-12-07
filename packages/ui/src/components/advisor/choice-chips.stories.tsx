import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';

import { ChoiceChips, type ChoiceChipsProps } from './choice-chips';

const meta = {
  title: 'Advisor/ChoiceChips',
  component: ChoiceChips,
  args: { onChange: () => {}, options: [], selected: [] },
} satisfies Meta<typeof ChoiceChips>;

export default meta;
type Story = StoryObj<typeof meta>;

const options = [
  { id: 'yes', label: 'Sí' },
  { id: 'no', label: 'No' },
  { id: 'unsure', label: 'No sé' },
];

function Stateful(props: ChoiceChipsProps) {
  const [selected, setSelected] = React.useState<string[]>(props.selected);
  return <ChoiceChips {...props} selected={selected} onChange={setSelected} />;
}

export const Single: Story = {
  args: { options, selected: [] },
  render: (args) => <Stateful {...args} />,
};

export const Multi: Story = {
  args: {
    options,
    selected: ['yes'],
    multi: true,
    submitLabel: 'Enviar',
    onSubmit: () => {},
  },
  render: (args) => <Stateful {...args} />,
};

export const Answered: Story = {
  args: { options, selected: ['no'], disabled: true },
};
