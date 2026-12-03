'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';

import { toast } from '@finnit/ui/components/ui/toaster';

import {
  ACCOUNT_RESTORED_COOKIE,
  hasAccountRestoredMark,
} from '@/lib/auth/account-deletion';

/**
 * After a sign-in that cancelled a pending account deletion (the sign-in
 * left a short-lived cookie): one toast, then the cookie goes.
 */
export function AccountRestoredNotice() {
  const t = useTranslations('login.deletionCancelled');
  React.useEffect(() => {
    if (!hasAccountRestoredMark(document.cookie)) return;
    document.cookie = `${ACCOUNT_RESTORED_COOKIE}=; path=/; max-age=0; samesite=lax`;
    toast.success(t('title'), { description: t('message'), duration: 8000 });
  }, [t]);
  return null;
}
