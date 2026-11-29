import type { Meta, StoryObj } from '@storybook/react-vite';

import { SyncPill } from './sync-pill';

const meta = {
  title: 'Finance/SyncPill',
  component: SyncPill,
  args: { sync: { kind: 'manual', label: 'Manual' } },
} satisfies Meta<typeof SyncPill>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Manual: Story = {};

export const Auto: Story = {
  args: { sync: { kind: 'auto', label: 'Automática · hace 2 h' } },
};

export const Failed: Story = {
  args: { sync: { kind: 'failed', label: 'No se actualizó' } },
};

/**
 * An account row as the dashboard and "Cuentas y tarjetas" show it, with
 * "Mostrar modo de sincronización" on and off.
 */
export const InAccountRow: Story = {
  render: (args) => (
    <div className="flex max-w-sm flex-col gap-2">
      {[true, false].map((shown) => (
        <div
          key={String(shown)}
          className="flex items-center justify-between rounded-2xl bg-surface p-4"
        >
          <div className="flex flex-col">
            <span className="text-sm font-medium text-on-background">
              BBVA Débito
            </span>
            <span className="text-xs text-on-surface-variant">
              {shown
                ? 'Modo de sincronización visible'
                : 'Modo de sincronización oculto'}
            </span>
            {shown ? <SyncPill {...args} className="mt-1" /> : null}
          </div>
          <span className="text-sm font-bold text-on-background">
            $12,480.00
          </span>
        </div>
      ))}
    </div>
  ),
  args: { sync: { kind: 'auto', label: 'Automática · hace 2 h' } },
};
