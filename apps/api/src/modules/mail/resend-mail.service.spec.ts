import { Logger } from '@nestjs/common';
import { ConsoleMailService } from './mail.service';
import { renderSimpleEmail } from './mail-layout';
import {
  RESEND_ENDPOINT,
  ResendMailService,
  mailTransportFromEnv,
} from './resend-mail.service';

const message = {
  to: 'ana@example.com',
  subject: 'Hola',
  text: 'link https://finnit.app/reset-password?token=secret-token',
  html: '<p>secret-token</p>',
};

describe('ResendMailService', () => {
  let errorLog: jest.SpyInstance;

  beforeEach(() => {
    errorLog = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it('posts the email to Resend with the key and sender', async () => {
    const fetchFn = jest
      .fn()
      .mockResolvedValue(new Response('{"id":"e1"}', { status: 200 }));
    const mail = new ResendMailService(
      { apiKey: 're_123', from: 'Finnit <no-reply@finnit.app>' },
      fetchFn,
    );

    await mail.send(message);

    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(RESEND_ENDPOINT);
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({
      Authorization: 'Bearer re_123',
      'Content-Type': 'application/json',
    });
    expect(JSON.parse(init.body as string)).toEqual({
      from: 'Finnit <no-reply@finnit.app>',
      to: ['ana@example.com'],
      subject: 'Hola',
      text: message.text,
      html: message.html,
    });
  });

  it('throws on a refusal and never logs the body', async () => {
    const fetchFn = jest
      .fn()
      .mockResolvedValue(
        new Response('{"message":"domain not verified"}', { status: 403 }),
      );
    const mail = new ResendMailService({ apiKey: 'k', from: 'f' }, fetchFn);

    await expect(mail.send(message)).rejects.toThrow('HTTP 403');
    const logged = errorLog.mock.calls.flat().join(' ');
    expect(logged).toContain('domain not verified');
    expect(logged).not.toContain('secret-token');
  });
});

describe('mailTransportFromEnv', () => {
  const makeConsole = () => new ConsoleMailService();

  it('defaults to the console transport', () => {
    expect(mailTransportFromEnv({}, makeConsole)).toBeInstanceOf(
      ConsoleMailService,
    );
  });

  it('builds Resend with its key and sender', () => {
    expect(
      mailTransportFromEnv(
        {
          MAIL_TRANSPORT: 'resend',
          RESEND_API_KEY: 're_1',
          MAIL_FROM: 'Finnit <no-reply@finnit.app>',
        },
        makeConsole,
      ),
    ).toBeInstanceOf(ResendMailService);
  });

  it.each([
    [{ MAIL_TRANSPORT: 'resend' }],
    [{ MAIL_TRANSPORT: 'resend', RESEND_API_KEY: 're_1' }],
    [{ MAIL_TRANSPORT: 'resend', MAIL_FROM: 'x@y.z' }],
    [{ MAIL_TRANSPORT: 'smtp' }],
  ])('refuses to start with %j', (env) => {
    expect(() => mailTransportFromEnv(env, makeConsole)).toThrow();
  });
});

describe('renderSimpleEmail', () => {
  it('escapes HTML and keeps the link in both parts', () => {
    const email = renderSimpleEmail({
      subject: 's',
      greeting: 'Hola <b>Ana</b>:',
      intro: ['a & b'],
      action: { label: 'Ir', url: 'https://x.test/r?token=a&b=1' },
      outro: [],
    });
    expect(email.html).toContain('Hola &lt;b&gt;Ana&lt;/b&gt;:');
    expect(email.html).toContain('href="https://x.test/r?token=a&amp;b=1"');
    expect(email.text).toContain('Ir: https://x.test/r?token=a&b=1');
  });
});
