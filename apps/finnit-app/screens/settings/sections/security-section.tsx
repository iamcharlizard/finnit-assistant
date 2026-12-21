import * as React from 'react';
import { useTranslations } from 'use-intl';
import { LockKeyhole, LockKeyholeOpen, ShieldCheck } from 'lucide-react-native';

import { TwView } from '@finnit/ui-native/lib/tw';
import { SettingRow } from '@finnit/ui-native/components/settings/setting-row';
import { SettingsSection } from '@finnit/ui-native/components/settings/settings-section';
import { Button } from '@finnit/ui-native/components/ui/button';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { ForgotPinButton } from '@/components/privacy/forgot-pin-button';
import { PrivacyPinSheet } from '@/components/settings/privacy-pin-sheet';
import { useAuth, type AuthUser } from '@/contexts/AuthContext';
import { toastError } from '@/lib/feedback/toasts';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { savePrivacyUnlock } from '@/lib/session/storage';
import { emitTransactionsChanged } from '@/lib/transactions/events';

/** Seguridad: create or change the privacy PIN, and lock it again now. */
export function SecuritySection({ user }: { user: AuthUser }) {
  const t = useTranslations('settings');
  const tp = useTranslations('privacy.settings');
  const l = useLocalizer();
  const { refreshUser } = useAuth();
  const [pinOpen, setPinOpen] = React.useState(false);
  const hasPin = user.privacy.hasPin;

  return (
    <>
      <SettingsSection
        title={t('security')}
        icon={ShieldCheck}
        iconColor="var(--tertiary)"
      >
        <SettingRow
          label={tp(hasPin ? 'change' : 'create')}
          description={tp('hint')}
          icon={LockKeyhole}
          onPress={() => setPinOpen(true)}
        />
        {hasPin ? <ForgotPinButton /> : null}
        {hasPin && user.privacy.unlocked ? (
          <TwView className="flex-row justify-end px-1">
            <Button
              variant="outline"
              size="sm"
              icon={LockKeyholeOpen}
              label={tp('lockNow')}
              onPress={async () => {
                try {
                  await savePrivacyUnlock(null);
                } catch (error) {
                  toastError(l.t('privacy.toasts.lockFailed'), error, l.t);
                  return;
                }
                toast.success(l.t('privacy.toasts.locked'));
                emitTransactionsChanged();
                await refreshUser();
              }}
            />
          </TwView>
        ) : null}
      </SettingsSection>
      {pinOpen ? (
        <PrivacyPinSheet
          hasPin={hasPin}
          onClose={() => setPinOpen(false)}
          onSaved={() => {
            setPinOpen(false);
            void refreshUser();
          }}
        />
      ) : null}
    </>
  );
}
