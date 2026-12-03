import { ActivityIndicator } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useQuery } from 'urql';

import { NEW_DEBT_FORM_QUERY, type NewDebtFormResult } from '@finnit/core/debts/request';

import { NewDebtForm, type NewDebtParams } from './components/new-debt-form';

/**
 * "Nueva deuda" (the web's NewDebtDialog): a loan by type, a purchase on a
 * credit card in monthly installments, or any other debt. Opened from an
 * expense ("Crear compra a meses con este gasto") it comes filled with
 * it: `?kind=card_installments&account=&amount=&date=&name=&tx=`.
 */
export function NewDebtScreen() {
  const params = useLocalSearchParams<NewDebtParams>();
  const [{ data }] = useQuery<NewDebtFormResult>({
    query: NEW_DEBT_FORM_QUERY,
    requestPolicy: 'cache-and-network',
  });
  // The form starts once the accounts are here: the card's cut-offs give
  // the installments already billed.
  return data ? <NewDebtForm data={data} params={params} /> : <ActivityIndicator style={{ marginTop: 48 }} />;
}
