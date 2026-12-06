import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AuthService } from './auth.service';
import { AuthResolver } from './auth.resolver';
import { JwtStrategy } from './strategies/jwt.strategy';
import { GoogleIdTokenVerifier } from './google-id-token.verifier';
import { AppleIdTokenVerifier } from './apple-id-token.verifier';
import { SessionsModule } from '../sessions/sessions.module';
import { getJwtSecret } from '../../common/utils/jwt-secret.util';

@Module({
  imports: [
    PassportModule,
    SessionsModule,
    JwtModule.register({
      secret: getJwtSecret(),
      signOptions: { expiresIn: '15m' },
    }),
  ],
  providers: [
    AuthService,
    AuthResolver,
    JwtStrategy,
    GoogleIdTokenVerifier,
    {
      provide: AppleIdTokenVerifier,
      useFactory: () => new AppleIdTokenVerifier(),
    },
  ],
  exports: [AuthService],
})
export class AuthModule {}
