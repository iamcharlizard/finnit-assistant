'use client';

import { useTranslations } from 'next-intl';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@finnit/ui/components/ui/select';

import {
  SUPPORT_STATUSES,
  SUPPORT_TOPICS,
  type SupportFilters,
  type SupportStatus,
  type SupportTopic,
} from '@/lib/admin/support';

const ALL = 'all';

/** Filters by status and topic (kept in the URL by the screen). */
export function SupportFiltersBar({
  filters,
  onChange,
}: {
  filters: SupportFilters;
  onChange: (filters: SupportFilters) => void;
}) {
  const t = useTranslations();
  return (
    <div className="grid grid-cols-2 gap-3 @2xl:flex">
      <Select
        value={filters.status ?? ALL}
        onValueChange={(v) =>
          onChange({
            ...filters,
            status: v === ALL ? undefined : (v as SupportStatus),
          })
        }
      >
        <SelectTrigger
          aria-label={t('admin.support.filters.status')}
          className="min-h-12 @2xl:w-48"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>
            {t('admin.support.filters.allStatuses')}
          </SelectItem>
          {SUPPORT_STATUSES.map((status) => (
            <SelectItem key={status} value={status}>
              {t(`admin.support.statuses.${status}`)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select
        value={filters.topic ?? ALL}
        onValueChange={(v) =>
          onChange({
            ...filters,
            topic: v === ALL ? undefined : (v as SupportTopic),
          })
        }
      >
        <SelectTrigger
          aria-label={t('admin.support.filters.topic')}
          className="min-h-12 @2xl:w-56"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>
            {t('admin.support.filters.allTopics')}
          </SelectItem>
          {SUPPORT_TOPICS.map((topic) => (
            <SelectItem key={topic} value={topic}>
              {t(`support.topics.${topic}`)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
