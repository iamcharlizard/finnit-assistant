import { NotificationType } from '@finnit/database';

import type { PrismaService } from '../../services/prisma.service';

export type ImportKind = 'receipt' | 'screenshot' | 'statement';

const TEXTS: Record<
  'es' | 'en',
  Record<ImportKind, { ready: [string, string]; failed: [string, string] }>
> = {
  es: {
    receipt: {
      ready: ['Tu ticket está listo', 'Lo leímos: revisa el gasto y guárdalo.'],
      failed: [
        'No pudimos leer tu ticket',
        'Intenta con otra foto o captura el gasto a mano.',
      ],
    },
    screenshot: {
      ready: [
        'Tu captura está lista',
        'Leímos sus movimientos: revísalos y guárdalos.',
      ],
      failed: [
        'No pudimos leer tu captura',
        'Intenta con otra captura de la app de tu banco.',
      ],
    },
    statement: {
      ready: [
        'Tu estado de cuenta está listo',
        'Revisa sus movimientos y confírmalo.',
      ],
      failed: [
        'No pudimos leer tu estado de cuenta',
        'Ábrelo para ver por qué o súbelo de nuevo.',
      ],
    },
  },
  en: {
    receipt: {
      ready: [
        'Your receipt is ready',
        'We read it: review the expense and save it.',
      ],
      failed: [
        "We couldn't read your receipt",
        'Try another photo or enter the expense by hand.',
      ],
    },
    screenshot: {
      ready: [
        'Your screenshot is ready',
        'We read its movements: review and save them.',
      ],
      failed: [
        "We couldn't read your screenshot",
        "Try another screenshot of your bank's app.",
      ],
    },
    statement: {
      ready: [
        'Your statement is ready',
        'Review its movements and confirm it.',
      ],
      failed: [
        "We couldn't read your statement",
        'Open it to see why, or upload it again.',
      ],
    },
  },
};

export function importNoticeTexts(
  locale: string,
  kind: ImportKind,
  ok: boolean,
): { title: string; message: string } {
  const [title, message] =
    TEXTS[locale === 'en' ? 'en' : 'es'][kind][ok ? 'ready' : 'failed'];
  return { title, message };
}

/**
 * A file the app uploaded from its offline queue was read: the user wasn't
 * watching, so a notification says it's ready to review (or why not).
 * `status` is the import's after reading; nothing is sent while it's still
 * being read or once confirmed.
 */
export async function notifyImportRead(
  prisma: PrismaService,
  userId: string,
  kind: ImportKind,
  id: string,
  status: string,
): Promise<void> {
  if (status !== 'needs_review' && status !== 'failed') return;
  // One notice per import and outcome (a file read again says nothing new).
  const already = await prisma.notification.findFirst({
    where: {
      userId,
      type: NotificationType.import_ready,
      relatedEntityId: id,
      relatedEntityType: kind,
      title: {
        in: [
          importNoticeTexts('es', kind, status === 'needs_review').title,
          importNoticeTexts('en', kind, status === 'needs_review').title,
        ],
      },
    },
    select: { id: true },
  });
  if (already) return;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { locale: true },
  });
  const { title, message } = importNoticeTexts(
    user?.locale ?? 'es',
    kind,
    status === 'needs_review',
  );
  await prisma.notification.create({
    data: {
      userId,
      type: NotificationType.import_ready,
      title,
      message,
      status: 'sent',
      sentAt: new Date(),
      relatedEntityId: id,
      relatedEntityType: kind,
    },
  });
}
