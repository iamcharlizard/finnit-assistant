import { Module } from '@nestjs/common';
import { AdvisorQuotaService } from './advisor-quota.service';

/** The advisor's message quota (to be folded into the advisor module). */
@Module({
  providers: [AdvisorQuotaService],
  exports: [AdvisorQuotaService],
})
export class AdvisorQuotaModule {}
