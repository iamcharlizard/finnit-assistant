import { Module } from '@nestjs/common';
import { ConsoleMailService, MailService } from './mail.service';
import { mailTransportFromEnv } from './resend-mail.service';

/** MAIL_TRANSPORT: `console` (default, logs instead of sending) or `resend`. */
@Module({
  providers: [
    {
      provide: MailService,
      useFactory: () =>
        mailTransportFromEnv(process.env, () => new ConsoleMailService()),
    },
  ],
  exports: [MailService],
})
export class MailModule {}
