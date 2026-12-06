import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';

/** Request field the JWT strategy sets with the token's session id (`sid`). */
export const SESSION_ID_FIELD = 'authSessionId';

export interface WithSessionId {
  [SESSION_ID_FIELD]?: string;
}

/** The session id of the access token (undefined for tokens issued before sessions). */
export const CurrentSessionId = createParamDecorator(
  (_data: unknown, context: ExecutionContext): string | undefined => {
    const req: WithSessionId | undefined =
      context.getType<string>() === 'graphql'
        ? GqlExecutionContext.create(context).getContext().req
        : context.switchToHttp().getRequest();
    return req?.[SESSION_ID_FIELD];
  },
);
