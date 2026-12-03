'use server';

import { getLocale } from 'next-intl/server';

import {
  ApiUnavailableError,
  apiGraphql,
  isRateLimited,
} from '@/lib/api/finnit-api';
import {
  SUPPORT_HONEYPOT_FIELD,
  checkSupportForm,
  supportValues,
  type SupportState,
} from '@/lib/support/form';

const CREATE_SUPPORT_REQUEST = `mutation CreateSupportRequest($input: CreateSupportRequestInput!) {
  createSupportRequest(input: $input) { ok }
}`;

/**
 * The support page's form (/support): sends the message to the API (a
 * public, rate-limited mutation per IP and per email; no session needed).
 */
export async function sendSupportRequest(
  _previous: SupportState,
  formData: FormData,
): Promise<SupportState> {
  // Bots get the same answer as people, and nothing is stored.
  if (String(formData.get(SUPPORT_HONEYPOT_FIELD) ?? '') !== '') {
    return { status: 'success' };
  }
  const values = supportValues(formData);
  const checked = checkSupportForm(values);
  if (!checked.ok) return { status: 'error', fields: checked.fields, values };

  const locale = await getLocale();
  try {
    const result = await apiGraphql<{ createSupportRequest: { ok: boolean } }>(
      CREATE_SUPPORT_REQUEST,
      { input: { ...checked.input, locale } },
    );
    if (result.data?.createSupportRequest.ok) return { status: 'success' };
    if (isRateLimited(result.errors)) {
      return { status: 'error', error: 'tooMany', fields: {}, values };
    }
    return { status: 'error', error: 'failed', fields: {}, values };
  } catch (error) {
    if (!(error instanceof ApiUnavailableError)) throw error;
    return { status: 'error', error: 'failed', fields: {}, values };
  }
}
