/**
 * WEB_APP_URL without its trailing slash: the base of links in emails. The
 * paths it serves (/reset-password, /settings/privacy/reset) open the app
 * instead when it is installed (universal links / Android App Links).
 */
export function webAppUrl(env: NodeJS.ProcessEnv = process.env): string {
  return (env.WEB_APP_URL ?? 'http://localhost:3001').replace(/\/+$/, '');
}

/** A plain email with one button: the same content as text and as HTML. */
export interface SimpleEmail {
  subject: string;
  greeting: string;
  /** Paragraphs before the button. */
  intro: string[];
  action: { label: string; url: string };
  /** Paragraphs after the button. */
  outro: string[];
}

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/** Renders a SimpleEmail as `{ subject, text, html }` for MailService.send. */
export function renderSimpleEmail(email: SimpleEmail): {
  subject: string;
  text: string;
  html: string;
} {
  const text = [
    email.greeting,
    ...email.intro,
    `${email.action.label}: ${email.action.url}`,
    ...email.outro,
  ].join('\n\n');

  const paragraph = (value: string) =>
    `<p style="margin:0 0 16px;font-size:15px;line-height:1.5;color:#1f2937">${escapeHtml(value)}</p>`;
  const url = escapeHtml(email.action.url);
  const html = [
    '<!doctype html><html><body style="margin:0;padding:24px;background:#f5f5f4;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">',
    '<div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:12px;padding:28px">',
    '<p style="margin:0 0 20px;font-size:20px;font-weight:700;color:#111827">Finnit</p>',
    paragraph(email.greeting),
    ...email.intro.map(paragraph),
    `<p style="margin:24px 0"><a href="${url}" style="display:inline-block;background:#111827;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:8px">${escapeHtml(email.action.label)}</a></p>`,
    `<p style="margin:0 0 16px;font-size:12px;line-height:1.5;color:#6b7280;word-break:break-all">${url}</p>`,
    ...email.outro.map(paragraph),
    '</div></body></html>',
  ].join('');

  return { subject: email.subject, text, html };
}
