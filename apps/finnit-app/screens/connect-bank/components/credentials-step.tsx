import * as React from 'react';
import { ArrowLeft, Lock } from 'lucide-react-native';
import { useTranslations } from 'use-intl';
import type { FieldError, FieldValues, Site } from '@finnit/bank-connect';

import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { BodyMd, TitleLg } from '@finnit/ui-native/components/ui/typography';

import { AlertMessage } from './alert-message';
import { SiteField } from './site-field';

/**
 * The bank's login form. Credentials live only in this component's state
 * (dropped when it unmounts) and go from the device straight to Syncfy.
 */
export function CredentialsStep({
  site,
  errors,
  message,
  initialValues,
  onSubmit,
  onChangeBank,
}: {
  site: Site;
  errors: FieldError[];
  message?: string;
  /** Non-secret values of a failed attempt (e.g. the username). */
  initialValues?: Record<string, string>;
  onSubmit: (values: FieldValues) => void;
  onChangeBank: () => void;
}) {
  const t = useTranslations('bankConnect.credentials');
  const [values, setValues] = React.useState<Record<string, string>>(() => initialValues ?? {});

  return (
    <TwView className="gap-5">
      <TwView className="gap-1">
        <TitleLg>{site.name}</TitleLg>
        <TwView className="flex-row items-center gap-1.5">
          <Icon icon={Lock} size={14} color="--on-surface-variant" />
          <BodyMd className="flex-1 text-sm text-on-surface-variant">{t('hint')}</BodyMd>
        </TwView>
      </TwView>

      {message ? <AlertMessage message={message} /> : null}

      {site.credentials.map((field) => (
        <SiteField
          key={field.name}
          field={field}
          value={values[field.name] ?? ''}
          error={errors.find((e) => e.name === field.name)?.message}
          onChange={(value) => setValues((v) => ({ ...v, [field.name]: value }))}
        />
      ))}

      <TwView className="gap-3">
        <Button variant="secondary" label={t('connect')} onPress={() => onSubmit(values)} />
        <Button variant="ghost" icon={ArrowLeft} label={t('changeBank')} onPress={onChangeBank} />
      </TwView>
    </TwView>
  );
}
