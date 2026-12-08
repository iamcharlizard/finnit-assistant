import * as React from 'react';
import { ShieldEllipsis } from 'lucide-react-native';
import { useTranslations } from 'use-intl';
import type { FieldError, FieldValues, Site, TwofaField as TwofaFieldDefinition } from '@finnit/bank-connect';

import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';

import { StepHeading } from './step-heading';
import { TwofaField } from './twofa-field';

/** The bank's second factor: codes, image or label choices, or "do it in your bank's app". */
export function TwofaStep({
  site,
  fields,
  errors,
  onSubmit,
}: {
  site: Site;
  fields: TwofaFieldDefinition[];
  errors: FieldError[];
  onSubmit: (values: FieldValues) => void;
}) {
  const t = useTranslations('bankConnect.twofa');
  const [values, setValues] = React.useState<FieldValues>({});
  const onlyExternal = fields.every((f) => f.type === 'externalAction');

  return (
    <TwView className="gap-5">
      <StepHeading icon={ShieldEllipsis} title={t('title', { bank: site.name })} hint={t('hint')} />
      {fields.map((field) => (
        <TwofaField
          key={field.name}
          field={field}
          value={values[field.name]}
          error={errors.find((e) => e.name === field.name)?.message}
          onChange={(value) => setValues((v) => ({ ...v, [field.name]: value }))}
        />
      ))}
      <Button
        variant="secondary"
        label={onlyExternal ? t('alreadyDone') : t('continue')}
        onPress={() => onSubmit(values)}
      />
    </TwView>
  );
}
