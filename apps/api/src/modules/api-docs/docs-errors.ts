import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { escapeHtml } from './docs-html';

export const DOCS_REALM = 'Finnit API docs';

/** A docs page refused: rendered as a small HTML page by DocsErrorFilter. */
export class DocsHttpError extends Error {
  constructor(
    readonly status: 401 | 403 | 429,
    message: string,
    readonly headers: Record<string, string> = {},
  ) {
    super(message);
  }
}

export const docsUnauthorized = () =>
  new DocsHttpError(
    401,
    'Sign in with the email and password you use in Finnit.',
    { 'WWW-Authenticate': `Basic realm="${DOCS_REALM}", charset="UTF-8"` },
  );

export const docsForbidden = () =>
  new DocsHttpError(403, 'The internal documentation is for admins only.');

export const docsTooManyAttempts = (retryAfterSeconds: number) =>
  new DocsHttpError(429, 'Too many failed sign-ins. Try again later.', {
    'Retry-After': String(retryAfterSeconds),
  });

const TITLES: Record<DocsHttpError['status'], string> = {
  401: 'Sign in required',
  403: 'Admins only',
  429: 'Too many attempts',
};

@Catch(DocsHttpError)
export class DocsErrorFilter implements ExceptionFilter {
  catch(error: DocsHttpError, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    res
      .status(error.status)
      .set({
        ...error.headers,
        'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex',
      })
      .type('text/html')
      .send(
        `<!doctype html><html><head><meta charset="utf-8"><title>${TITLES[error.status]}</title>` +
          '<meta name="viewport" content="width=device-width, initial-scale=1">' +
          '<style>body{font-family:system-ui,sans-serif;max-width:36rem;margin:4rem auto;padding:0 1rem;color:#1b1b1b}a{color:#0b6bcb}</style>' +
          `</head><body><h1>${TITLES[error.status]}</h1><p>${escapeHtml(error.message)}</p>` +
          (error.status === 403
            ? '<p><a href="/docs">Back to the docs</a></p>'
            : '') +
          '</body></html>',
      );
  }
}
