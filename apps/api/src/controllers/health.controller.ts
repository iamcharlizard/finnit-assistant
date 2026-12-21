import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../services/prisma.service';

/**
 * The commit the running image was built from: `GIT_SHA`, a build argument
 * the deploy workflow sets to the pushed commit (`apps/api/Dockerfile`).
 * The app's TestFlight workflow (.github/workflows/ios-testers.yml) waits
 * until production reports the commit it needs.
 */
export function deployedCommit(env: NodeJS.ProcessEnv = process.env): string {
  return env.GIT_SHA?.trim() || 'unknown';
}

/** Liveness/readiness probe used by the Docker HEALTHCHECK and Dokploy. */
@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async check(): Promise<{ status: 'ok'; commit: string }> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException('Database unreachable');
    }
    return { status: 'ok', commit: deployedCommit() };
  }
}
