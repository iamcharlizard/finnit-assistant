import { useTranslations } from 'next-intl';

/** "Información educativa, no asesoría financiera." under the composer. */
export function Disclaimer() {
  const t = useTranslations('advisor');
  return (
    <p className="px-4 text-center text-[11px] text-on-surface-variant">
      {t('disclaimer')}
    </p>
  );
}
