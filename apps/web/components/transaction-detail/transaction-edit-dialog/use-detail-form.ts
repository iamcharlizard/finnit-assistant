'use client';

import * as React from 'react';

import type {
  DetailForm,
  DetailFormErrors,
} from '@finnit/core/transaction-detail/form';

/** The movement's fields being edited; changing one clears its error. */
export function useDetailForm(initial: DetailForm) {
  const [form, setForm] = React.useState(initial);
  const [errors, setErrors] = React.useState<DetailFormErrors>({});

  const update = (patch: Partial<DetailForm>) => {
    setForm((f) => ({ ...f, ...patch }));
    setErrors((e) => {
      const next = { ...e };
      if ('amount' in patch) delete next.amount;
      if ('date' in patch) delete next.date;
      return next;
    });
  };

  return { form, update, errors, setErrors };
}
