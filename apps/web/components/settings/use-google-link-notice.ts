'use client';

import * as React from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';

import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from '@finnit/core/account/sign-in-methods';
import { toast } from '@finnit/ui/components/ui/toaster';

import { googleLinkErrorCode } from '@/lib/auth/google';

/**
 * After linking Google (app/api/auth/google/callback in link mode) Ajustes
 * opens with `?google=linked` or `?google_error=<code>`: one toast, then the
 * parameter goes away so a refresh doesn't show it again. Unknown codes are
 * never shown as text.
 */
export function useGoogleLinkNotice() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const t = useTranslations('settings.account');
  const shown = React.useRef(false);

  const linked = params.get('google') === 'linked';
  const rawError = params.get('google_error');

  React.useEffect(() => {
    if (!linked && rawError === null) return;
    // Strict mode runs effects twice in development: one toast.
    if (!shown.current) {
      shown.current = true;
      const error = googleLinkErrorCode(rawError);
      if (linked) toast.success(t('google.linked_toast'));
      else if (error === 'unavailable') toast.error(t('google.unavailable'));
      else {
        toast.error(
          t(`signIn.errors.${error ?? 'failed'}`, {
            min: PASSWORD_MIN_LENGTH,
            max: PASSWORD_MAX_LENGTH,
          }),
        );
      }
    }
    const rest = new URLSearchParams(params.toString());
    rest.delete('google');
    rest.delete('google_error');
    const query = rest.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, {
      scroll: false,
    });
  }, [linked, rawError, params, pathname, router, t]);
}
