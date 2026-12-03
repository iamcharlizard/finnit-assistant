/**
 * The public support form (/support): its fields, limits and checks, shared
 * by the form and its server action. The API checks the same again.
 */

export const SUPPORT_TOPICS = [
  'account_access',
  'banks',
  'app_bug',
  'privacy',
  'other',
] as const;
export type SupportTopic = (typeof SUPPORT_TOPICS)[number];

/** Must match the API's SUPPORT_NAME_MAX / SUPPORT_MESSAGE_MAX. */
export const SUPPORT_NAME_MAX = 120;
export const SUPPORT_MESSAGE_MAX = 4000;

/** The hidden field bots fill in and people never see. */
export const SUPPORT_HONEYPOT_FIELD = 'company';

export type SupportField = 'name' | 'email' | 'topic' | 'message';
export type SupportFieldError = 'required' | 'invalid' | 'tooLong';

export interface SupportValues {
  name: string;
  email: string;
  topic: string;
  message: string;
}

export type SupportState =
  | { status: 'idle' }
  | { status: 'success' }
  | {
      status: 'error';
      /** Set when the request itself failed (not a field). */
      error?: 'tooMany' | 'failed';
      fields: Partial<Record<SupportField, SupportFieldError>>;
      values: SupportValues;
    };

export const SUPPORT_IDLE: SupportState = { status: 'idle' };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isSupportTopic(value: unknown): value is SupportTopic {
  return (
    typeof value === 'string' &&
    (SUPPORT_TOPICS as readonly string[]).includes(value)
  );
}

/** What the visitor typed, as text (missing fields are empty). */
export function supportValues(form: {
  get(name: string): unknown;
}): SupportValues {
  const text = (name: SupportField) => {
    const value = form.get(name);
    return typeof value === 'string' ? value : '';
  };
  return {
    name: text('name'),
    email: text('email'),
    topic: text('topic'),
    message: text('message'),
  };
}

export interface SupportInput {
  name: string;
  email: string;
  topic: SupportTopic;
  message: string;
}

/** The API's input, or what's wrong with each field. */
export function checkSupportForm(
  values: SupportValues,
):
  | { ok: true; input: SupportInput }
  | { ok: false; fields: Partial<Record<SupportField, SupportFieldError>> } {
  const name = values.name.replace(/\s+/g, ' ').trim();
  const email = values.email.trim().toLowerCase();
  const message = values.message.trim();
  const fields: Partial<Record<SupportField, SupportFieldError>> = {};

  if (!name) fields.name = 'required';
  else if (name.length > SUPPORT_NAME_MAX) fields.name = 'tooLong';

  if (!email) fields.email = 'required';
  else if (email.length > 254 || !EMAIL.test(email)) fields.email = 'invalid';

  if (!isSupportTopic(values.topic)) fields.topic = 'required';

  if (!message) fields.message = 'required';
  else if (message.length > SUPPORT_MESSAGE_MAX) fields.message = 'tooLong';

  if (Object.keys(fields).length > 0 || !isSupportTopic(values.topic)) {
    return { ok: false, fields };
  }
  return { ok: true, input: { name, email, topic: values.topic, message } };
}
