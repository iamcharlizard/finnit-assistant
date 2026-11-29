import { TwView } from '@finnit/ui-native/lib/tw';
import { Skeleton } from '@finnit/ui-native/components/ui/skeleton';

/** The movement's card while it loads: type pill and the X, name, amount, date. */
export function SummarySkeleton() {
  return (
    <TwView className="items-center gap-3 rounded-[24px] border border-outline bg-surface px-5 pb-6 pt-4">
      <TwView className="w-full flex-row items-center justify-between">
        <Skeleton width={80} height={22} />
        <Skeleton width={36} height={36} />
      </TwView>
      <Skeleton width="45%" height={20} />
      <Skeleton width="65%" height={36} radius={12} />
      <Skeleton width="55%" height={14} />
    </TwView>
  );
}

/** "Detalles" (two columns) and the actions while the movement loads. */
export function BodySkeleton() {
  return (
    <TwView className="gap-5">
      <TwView className="gap-4 rounded-[20px] border border-outline bg-surface p-5">
        <Skeleton width={72} height={10} />
        {[0, 1].map((row) => (
          <TwView key={row} className="flex-row gap-4">
            {[0, 1].map((column) => (
              <TwView key={column} className="flex-1 gap-2">
                <Skeleton width="50%" height={12} />
                <Skeleton width="80%" height={14} />
              </TwView>
            ))}
          </TwView>
        ))}
      </TwView>
      <TwView className="gap-2">
        <Skeleton width={96} height={10} />
        <TwView className="gap-4 rounded-[20px] border border-outline bg-surface p-4">
          {[0, 1, 2].map((row) => (
            <TwView key={row} className="flex-row items-center gap-3">
              <Skeleton width={18} height={18} radius={6} />
              <Skeleton width={row === 1 ? '55%' : '40%'} height={14} />
            </TwView>
          ))}
        </TwView>
      </TwView>
    </TwView>
  );
}
