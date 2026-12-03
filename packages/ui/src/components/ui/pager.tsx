import type * as React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

import { cn } from '../../lib/utils';
import { Button } from './button';

interface PagerProps {
  /** Where the user is, e.g. "1–6 de 18". */
  label: string;
  previousLabel?: string;
  nextLabel?: string;
  canPrevious: boolean;
  canNext: boolean;
  onPrevious: () => void;
  onNext: () => void;
  className?: string;
}

/** Previous / where you are / next, for a list shown a page at a time. */
function Pager({
  label,
  previousLabel = 'Previous',
  nextLabel = 'Next',
  canPrevious,
  canNext,
  onPrevious,
  onNext,
  className,
}: PagerProps): React.ReactElement {
  return (
    <div className={cn('flex items-center justify-between gap-2', className)}>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={!canPrevious}
        onClick={onPrevious}
      >
        <ChevronLeft aria-hidden /> {previousLabel}
      </Button>
      <span className="text-xs text-on-surface-variant tabular-nums">
        {label}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={!canNext}
        onClick={onNext}
      >
        {nextLabel} <ChevronRight aria-hidden />
      </Button>
    </div>
  );
}

export { Pager, type PagerProps };
