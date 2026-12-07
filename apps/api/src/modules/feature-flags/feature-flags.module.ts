import { Module } from '@nestjs/common';
import { FeatureFlagsResolver } from './feature-flags.resolver';
import { FeatureFlagsService } from './feature-flags.service';
import { FeatureGuard } from './feature.guard';

/**
 * Feature flags. A module guarding its operations with
 * `@UseGuards(JwtAuthGuard, FeatureGuard)` + `@RequireFeature(key)` imports
 * this module.
 */
@Module({
  providers: [FeatureFlagsService, FeatureFlagsResolver, FeatureGuard],
  exports: [FeatureFlagsService, FeatureGuard],
})
export class FeatureFlagsModule {}
