import { Redirect, useLocalSearchParams } from 'expo-router';

import { paymentsTabOf } from '@finnit/core/recurring/tabs';

/** The old "Pagos recurrentes" is part of "Pagos" (its analytics moved to Análisis). */
export default function RecurringRedirect() {
  const { tab, ...rest } = useLocalSearchParams<Record<string, string>>();
  const next = paymentsTabOf(tab);
  if (next === null) return <Redirect href="/analytics" />;
  return <Redirect href={{ pathname: '/payments', params: { ...rest, ...(next === 'payments' ? {} : { tab: next }) } }} />;
}
