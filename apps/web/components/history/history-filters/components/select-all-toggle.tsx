'use client';

import { useTranslations } from 'next-intl';

/** "Seleccionar todas" when some box is unchecked, else "Deseleccionar todas". */
export function SelectAllToggle({
  list,
  onAll,
  onNone,
}: {
  /** The group's selection (undefined: every box checked). */
  list: ReadonlyArray<string> | undefined;
  onAll: () => void;
  onNone: () => void;
}) {
  const tf = useTranslations('history.filters');
  return (
    <button
      type="button"
      onClick={list ? onAll : onNone}
      className="self-start rounded-md px-1 py-1 text-xs font-medium text-brand-ink outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      {list ? tf('selectAll') : tf('clearSelection')}
    </button>
  );
}
