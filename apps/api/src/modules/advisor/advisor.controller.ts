import {
  Body,
  Controller,
  HttpCode,
  HttpException,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiExcludeController } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import type { User } from '@finnit/database';
import { sseFrame, type AdvisorEvent } from '@finnit/rules/advisor-events';
import { JwtHttpAuthGuard } from '../../common/guards/jwt-http-auth.guard';
import { FeatureGuard, RequireFeature } from '../feature-flags/feature.guard';
import { PrivacyService } from '../privacy/privacy.service';
import { resolveLocale } from '../translation/locale';
import {
  AdvisorTurnsService,
  TurnError,
  type PreparedTurn,
} from './advisor-turns.service';

type AuthedRequest = Request & { user: User };

/** SSE keep-alive comment interval (proxies close idle streams). */
export const KEEPALIVE_MS = 15_000;

/** Whether the client asked for the whole turn as one JSON array. */
export function wantsJson(accept: string | undefined): boolean {
  const value = (accept ?? '').toLowerCase();
  return (
    value.includes('application/json') && !value.includes('text/event-stream')
  );
}

/**
 * The advisor chat (REST, Server-Sent Events):
 *
 *   POST /advisor/conversations/:id/messages   (:id = a conversation or `new`)
 *     body { text } or { answer: { questionId, optionIds } }
 *     → text/event-stream of `data: <AdvisorEvent JSON>\n\n` frames, or with
 *       `Accept: application/json` the events as one JSON array.
 *     Errors before streaming (JSON): 400 invalid_request, 403
 *     feature_disabled / consent_required, 404 not_found, 409 busy, 429
 *     quota_exceeded { period, resetAt }, 503 ai_unavailable.
 *   POST /advisor/conversations/:id/cancel → 204
 *
 * The turn keeps running (and is saved) if the client disconnects.
 */
@ApiExcludeController()
@ApiBearerAuth('jwt')
@Controller('advisor')
@UseGuards(JwtHttpAuthGuard, FeatureGuard)
@RequireFeature('advisor')
export class AdvisorController {
  constructor(
    private readonly turns: AdvisorTurnsService,
    private readonly privacy: PrivacyService,
  ) {}

  @Post('conversations/:id/messages')
  async send(
    @Req() req: AuthedRequest,
    @Res() res: Response,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<void> {
    let turn: PreparedTurn;
    try {
      turn = await this.turns.prepare({
        user: req.user,
        conversationId: id,
        body,
        locale: resolveLocale(req as never),
        privacyUnlocked: await this.privacy.isUnlocked(req, req.user.id),
      });
    } catch (error) {
      if (error instanceof TurnError) {
        res
          .status(error.status)
          .setHeader('Cache-Control', 'no-store')
          .json(error.body);
        return;
      }
      throw error;
    }

    if (wantsJson(req.headers.accept)) {
      const events: AdvisorEvent[] = [];
      await this.turns.run(turn, (event) => events.push(event));
      res.status(200).setHeader('Cache-Control', 'no-store').json(events);
      return;
    }

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();
    const open = () => !res.writableEnded && !res.destroyed;
    const write = (chunk: string) => {
      if (!open()) return;
      res.write(chunk);
      (res as Response & { flush?: () => void }).flush?.();
    };
    const keepalive = setInterval(() => write(': keepalive\n\n'), KEEPALIVE_MS);
    try {
      await this.turns.run(turn, (event) => write(sseFrame(event)));
    } finally {
      clearInterval(keepalive);
      if (open()) res.end();
    }
  }

  @Post('conversations/:id/cancel')
  @HttpCode(204)
  async cancel(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
  ): Promise<void> {
    try {
      await this.turns.cancel(req.user.id, id);
    } catch (error) {
      if (error instanceof TurnError) {
        throw new HttpException(error.body, error.status);
      }
      throw error;
    }
  }
}
