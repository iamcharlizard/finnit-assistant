import { SupportTopic } from '@finnit/database';

/** What admins' notifications point at (`relatedEntityType`). */
export const SUPPORT_ENTITY = 'support_request';

const TOPICS: Record<'es' | 'en', Record<SupportTopic, string>> = {
  es: {
    account_access: 'acceso a la cuenta',
    banks: 'bancos',
    app_bug: 'falla en la app',
    privacy: 'privacidad',
    other: 'otro tema',
  },
  en: {
    account_access: 'account access',
    banks: 'banks',
    app_bug: 'app bug',
    privacy: 'privacy',
    other: 'something else',
  },
};

/** The admins' notification for a new support request, in their language. */
export function supportNoticeTexts(
  locale: string,
  request: { name: string; topic: SupportTopic },
): { title: string; message: string } {
  const lang = locale === 'en' ? 'en' : 'es';
  const topic = TOPICS[lang][request.topic];
  return lang === 'en'
    ? {
        title: 'New support request',
        message: `${request.name} wrote about ${topic}.`,
      }
    : {
        title: 'Nueva solicitud de soporte',
        message: `${request.name} escribió sobre ${topic}.`,
      };
}
