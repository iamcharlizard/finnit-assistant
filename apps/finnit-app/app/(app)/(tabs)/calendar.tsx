import { Redirect, useLocalSearchParams } from 'expo-router';

/** The old "Calendario" is the first tab of "Pagos" (its summary, the last). */
export default function CalendarRedirect() {
  const { tab, ...rest } = useLocalSearchParams<Record<string, string>>();
  return <Redirect href={{ pathname: '/payments', params: { ...rest, ...(tab === 'summary' ? { tab: 'summary' } : {}) } }} />;
}
