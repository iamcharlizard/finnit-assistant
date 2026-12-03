import type * as React from 'react';
import type { LucideIcon } from 'lucide-react';

import { cn } from '../../lib/utils';
import { Button } from './button';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description?: string;
  /** The next step, e.g. "Nueva deuda" (a secondary button). */
  action?: { label: string; onClick: () => void; icon?: LucideIcon };
  className?: string;
}

/** Honest "nothing here yet" block, with an optional next step. */
function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: EmptyStateProps): React.ReactElement {
  const ActionIcon = action?.icon;
  return (
    <section
      className={cn(
        'flex flex-col items-center gap-3 rounded-card border border-dashed border-on-background/12 px-6 py-10 text-center',
        className,
      )}
    >
      <Icon aria-hidden className="size-10 text-on-surface-variant/50" />
      <h2 className="text-base font-medium text-on-background">{title}</h2>
      {description ? (
        <p className="max-w-md text-sm text-on-surface-variant">
          {description}
        </p>
      ) : null}
      {action ? (
        <div className="mt-2">
          <Button type="button" variant="secondary" onClick={action.onClick}>
            {ActionIcon ? <ActionIcon aria-hidden /> : null} {action.label}
          </Button>
        </div>
      ) : null}
    </section>
  );
}

export { EmptyState, type EmptyStateProps };
