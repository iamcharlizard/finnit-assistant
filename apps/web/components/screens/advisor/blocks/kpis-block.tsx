import { KpiRow } from '@finnit/ui/components/advisor/kpi-row';

import type { KpisView } from '@finnit/core/advisor/view';

export function KpisBlock({ view }: { view: KpisView }) {
  return <KpiRow items={view.items} />;
}
