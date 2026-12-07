import { dayKeyOf, longDate, todayKey, type DayKey } from '../finance/dates';
import type { Localizer } from '../i18n/translator';
import type { AdvisorQuota } from './events';
import type { AdvisorThreadError } from './turn-state';

/** Messages left at which the composer starts showing "Te quedan…". */
export const QUOTA_HINT_DAILY = 5;
export const QUOTA_HINT_MONTHLY = 10;

/** The error's text in the user's language (quota: when it resets). */
export function advisorErrorText(
  error: AdvisorThreadError,
  localizer: Localizer,
  today: DayKey = todayKey(),
): string {
  const { t, locale } = localizer;
  switch (error.code) {
    case 'quota_exceeded': {
      if (error.period === 'month') {
        const date = error.resetAt
          ? longDate(dayKeyOf(error.resetAt), today, locale)
          : null;
        return date
          ? t('advisor.errors.quotaMonth', { date })
          : t('advisor.errors.quotaMonthNoDate');
      }
      return t('advisor.errors.quotaDay');
    }
    case 'feature_disabled':
      return t('advisor.errors.feature_disabled');
    case 'consent_required':
      return t('advisor.errors.consent_required');
    case 'ai_unavailable':
      return t('advisor.errors.ai_unavailable');
    case 'busy':
      return t('advisor.errors.busy');
    case 'timeout':
      return t('advisor.errors.timeout');
    case 'cancelled':
      return t('advisor.errors.cancelled');
    case 'invalid_request':
      return t('advisor.errors.invalid_request');
    case 'not_found':
      return t('advisor.errors.not_found');
    case 'offline':
      return t('advisor.errors.offline');
    case 'unauthenticated':
      return t('errors.sessionEnded');
    default:
      return t('advisor.errors.internal');
  }
}

/** The error can be retried by sending again (not a setting the user can't change). */
export function canRetry(error: AdvisorThreadError): boolean {
  return (
    error.code === 'timeout' ||
    error.code === 'internal' ||
    error.code === 'offline' ||
    error.code === 'busy' ||
    error.code === 'ai_unavailable'
  );
}

/** "Te quedan 3 mensajes hoy" when few are left; null otherwise. */
export function quotaHint(
  quota: Pick<AdvisorQuota, 'dailyLeft' | 'monthlyLeft'> | null | undefined,
  localizer: Localizer,
): string | null {
  if (!quota) return null;
  const { t } = localizer;
  // The tighter limit speaks first.
  if (
    quota.monthlyLeft <= QUOTA_HINT_MONTHLY &&
    quota.monthlyLeft < quota.dailyLeft
  ) {
    return t('advisor.quota.monthLeft', {
      count: Math.max(0, quota.monthlyLeft),
    });
  }
  if (quota.dailyLeft <= QUOTA_HINT_DAILY) {
    return t('advisor.quota.dayLeft', { count: Math.max(0, quota.dailyLeft) });
  }
  return null;
}

/** No messages left: the composer is disabled with the quota error's text. */
export function quotaExhausted(
  quota:
    | Pick<
        AdvisorQuota,
        'dailyLeft' | 'monthlyLeft' | 'dailyResetAt' | 'monthlyResetAt'
      >
    | null
    | undefined,
): AdvisorThreadError | null {
  if (!quota) return null;
  if (quota.monthlyLeft <= 0) {
    return {
      code: 'quota_exceeded',
      period: 'month',
      resetAt: quota.monthlyResetAt,
    };
  }
  if (quota.dailyLeft <= 0) {
    return {
      code: 'quota_exceeded',
      period: 'day',
      resetAt: quota.dailyResetAt,
    };
  }
  return null;
}
