'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Settings } from 'lucide-react';

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from '@finnit/ui/components/ui/sheet';
import { cn } from '@finnit/ui/lib/utils';

import {
  SETTINGS_HREF,
  type NavEntry,
  type NavSection,
} from '@/lib/nav/sections';

/** The bottom bar's "Más": every section that has no tab, plus Settings. */
export function MoreSheet({
  open,
  onOpenChange,
  entries,
  activeHref,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entries: ReadonlyArray<{ entry: NavEntry; section: NavSection }>;
  activeHref: string | null;
}) {
  const t = useTranslations('nav');
  const tc = useTranslations('common');
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        closeLabel={tc('close')}
        className="px-4 pt-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
      >
        <div className="pr-12">
          <SheetTitle>{t('moreTitle')}</SheetTitle>
          <SheetDescription>{t('moreDescription')}</SheetDescription>
        </div>
        <ul className="flex flex-col gap-1">
          {entries.map(({ entry, section }) => {
            const isActive = entry.href === activeHref;
            const Icon = entry.icon;
            const label =
              section.items.length === 1
                ? t(`sections.${section.key}`)
                : t(`items.${entry.key}`);
            return (
              <li key={entry.href}>
                <Link
                  href={entry.href}
                  onClick={() => onOpenChange(false)}
                  aria-current={isActive ? 'page' : undefined}
                  className={cn(
                    'flex min-h-12 items-center gap-3 rounded-chip px-3 text-base font-medium outline-none transition-[background-color,color,transform] duration-200 active:scale-[0.98] focus-visible:ring-[3px] focus-visible:ring-ring/50',
                    isActive
                      ? 'bg-primary/15 text-on-background'
                      : 'text-on-surface-variant hover:bg-accent hover:text-on-background',
                  )}
                >
                  <Icon
                    aria-hidden
                    className={cn('size-5', isActive && 'text-brand-ink')}
                  />
                  {label}
                </Link>
              </li>
            );
          })}
          {/* Settings also opens from the header's profile menu. */}
          <li className="mt-1 border-t border-outline/60 pt-2">
            <Link
              href={SETTINGS_HREF}
              onClick={() => onOpenChange(false)}
              className="flex min-h-12 items-center gap-3 rounded-chip px-3 text-base font-medium text-on-surface-variant outline-none transition-[background-color,color,transform] duration-200 hover:bg-accent hover:text-on-background focus-visible:ring-[3px] focus-visible:ring-ring/50 active:scale-[0.98]"
            >
              <Settings aria-hidden className="size-5" />
              {t('settings')}
            </Link>
          </li>
        </ul>
      </SheetContent>
    </Sheet>
  );
}
