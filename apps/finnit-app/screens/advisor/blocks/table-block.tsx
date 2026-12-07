import type { KpisView, TableView } from '@finnit/core/advisor/view';
import { KpiRow } from '@finnit/ui-native/components/advisor/kpi-row';
import { SimpleTable } from '@finnit/ui-native/components/advisor/simple-table';
import { Button } from '@finnit/ui-native/components/ui/button';
import { TwView } from '@finnit/ui-native/lib/tw';

export function KpisBlockView({ view }: { view: KpisView }) {
  return <KpiRow items={view.items} />;
}

/** The first rows inside the chat; "Ver todo (12)" opens the whole table. */
export function TableBlockView({ view, onSeeAll }: { view: TableView; onSeeAll?: () => void }) {
  return (
    <TwView className="gap-2">
      <SimpleTable columns={view.columns} rows={view.rows} totals={view.totals} maxRows={view.maxRows} />
      {view.seeAllLabel && onSeeAll ? (
        <Button variant="ghost" size="sm" label={view.seeAllLabel} className="self-start" onPress={onSeeAll} />
      ) : null}
    </TwView>
  );
}
