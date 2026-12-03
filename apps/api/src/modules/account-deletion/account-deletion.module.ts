import { Module } from '@nestjs/common';
import { StorageModule } from '../storage/storage.module';
import { SyncfyClient } from '../bank-connections/syncfy/syncfy.client';
import { AccountDeletionService } from './account-deletion.service';
import { AccountDeletionResolver } from './account-deletion.resolver';

@Module({
  imports: [StorageModule],
  providers: [
    { provide: SyncfyClient, useFactory: () => new SyncfyClient() },
    AccountDeletionService,
    AccountDeletionResolver,
  ],
})
export class AccountDeletionModule {}
