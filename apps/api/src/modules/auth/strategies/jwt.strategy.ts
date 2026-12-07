import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../../../services/prisma.service';
import { getJwtSecret } from '../../../common/utils/jwt-secret.util';
import { isSessionValid } from '../auth.service';
import { isSessionActive } from '../../sessions/sessions.service';
import {
  SESSION_ID_FIELD,
  type WithSessionId,
} from '../../sessions/current-session.decorator';

export interface JwtPayload {
  sub: string;
  email: string;
  /** User.tokenVersion when the token was issued. */
  ver?: number;
  /** Token kind; tokens issued before it existed have none. */
  typ?: string;
  /** UserSession id; tokens issued before sessions existed have none. */
  sid?: string;
  iat?: number;
  exp?: number;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: getJwtSecret(),
      passReqToCallback: true,
    });
  }

  /** Disabled users and ended sessions are rejected on every request. */
  async validate(req: WithSessionId | undefined, payload: JwtPayload) {
    // Refresh and reset tokens can't be used as access tokens.
    if (!payload.sub || (payload.typ && payload.typ !== 'access')) {
      throw new UnauthorizedException('Invalid token');
    }
    if (payload.sid) {
      const session = await this.prisma.userSession.findUnique({
        where: { id: payload.sid },
        include: { user: true },
      });
      if (
        !session ||
        !isSessionValid(session.user, payload.ver) ||
        !isSessionActive(session, session.user)
      ) {
        throw new UnauthorizedException('Session ended');
      }
      if (req) req[SESSION_ID_FIELD] = session.id;
      return session.user;
    }
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
    });

    if (!user || !isSessionValid(user, payload.ver)) {
      throw new UnauthorizedException('Session ended');
    }

    return user;
  }
}
