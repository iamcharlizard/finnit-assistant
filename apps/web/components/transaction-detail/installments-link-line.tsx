'use client';

import Link from 'next/link';
import { CalendarRange } from 'lucide-react';

/**
 * Paso a meses: a credit linked as the purchase's move to installments, or
 * the purchase that moved ("Pasó a meses en …"); opens the purchase in
 * installments.
 */
export function InstallmentsLinkLine({
  link,
}: {
  link: { label: string; href: string };
}) {
  return (
    <Link
      href={link.href}
      className="-mt-2 flex items-start gap-2 rounded-card bg-track/60 p-3 text-sm text-brand-ink underline-offset-4 hover:underline"
    >
      <CalendarRange aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span>{link.label}</span>
    </Link>
  );
}
