import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';

import { FilterChip } from './filter-chip';

const meta = {
  title: 'UI/FilterChip',
  component: FilterChip,
  args: {
    label: 'Cuentas: BBVA, Nu',
    removeLabel: 'Quitar Cuentas: BBVA, Nu',
    onRemove: () => {},
  },
} satisfies Meta<typeof FilterChip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const LongLabel: Story = {
  args: {
    label:
      'Categorías: Supermercado, Restaurantes, Transporte, Entretenimiento, Salud',
  },
  render: (args) => (
    <div className="max-w-xs">
      <FilterChip {...args} />
    </div>
  ),
};

export const Row: Story = {
  render: function Render() {
    const [chips, setChips] = React.useState([
      'Tipo: Gastos',
      'Cuentas: BBVA',
      '1 nov – 15 nov',
    ]);
    return (
      <div className="flex flex-wrap items-center gap-2">
        {chips.map((chip) => (
          <FilterChip
            key={chip}
            label={chip}
            removeLabel={`Quitar ${chip}`}
            onRemove={() => setChips((all) => all.filter((c) => c !== chip))}
          />
        ))}
      </div>
    );
  },
};
