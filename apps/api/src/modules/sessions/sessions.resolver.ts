import { UseGuards } from '@nestjs/common';
import { Args, ID, Mutation, Query, Resolver } from '@nestjs/graphql';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { User as UserRow } from '@finnit/database';
import type { UserRecord } from '../../common/types/models/user.model';
import { CurrentSessionId } from './current-session.decorator';
import { SessionInfo, toSessionInfo } from './dto/session.model';
import { SessionsService } from './sessions.service';

@Resolver()
@UseGuards(JwtAuthGuard)
export class SessionsResolver {
  constructor(private readonly sessions: SessionsService) {}

  @Query(() => [SessionInfo], {
    description:
      "The signed-in user's open sessions (browsers and phones), with the phones each one registered for push",
  })
  async mySessions(
    // The JWT strategy puts the whole row on the request.
    @CurrentUser() user: UserRow,
    @CurrentSessionId() sessionId: string | undefined,
  ): Promise<SessionInfo[]> {
    const rows = await this.sessions.active(user);
    return rows.map((row) => toSessionInfo(row, sessionId));
  }

  @Mutation(() => Boolean, {
    description:
      "Ends one of the user's sessions: its tokens stop working and its phones stop receiving push",
  })
  revokeSession(
    @CurrentUser() user: UserRecord,
    @Args('id', { type: () => ID }) id: string,
  ): Promise<boolean> {
    return this.sessions.revoke(user.id, id);
  }

  @Mutation(() => Boolean, {
    description:
      'Signs out the session making the request (tokens issued before sessions: nothing to end)',
  })
  async signOut(
    @CurrentUser() user: UserRecord,
    @CurrentSessionId() sessionId: string | undefined,
  ): Promise<boolean> {
    if (sessionId) await this.sessions.revoke(user.id, sessionId);
    return true;
  }
}
