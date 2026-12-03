import { Module } from '@nestjs/common';
import { SupportService } from './support.service';
import { SupportResolver } from './support.resolver';

/** Public support form + its admin panel (`/admin/support` on the web). */
@Module({
  providers: [SupportService, SupportResolver],
})
export class SupportModule {}
