import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SyncLogEntity } from './entities/sync-log.entity';
import { BalanceSnapshotLogEntity } from './entities/balance-snapshot-log.entity';
import { EmployeeBalanceEntity } from '../balance/entities/employee-balance.entity';
import { SyncController } from './sync.controller';
import { SyncService } from './sync.service';
import { CronService } from './cron.service';
import { HcmClientModule } from '../hcm-client/hcm-client.module';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      SyncLogEntity,
      BalanceSnapshotLogEntity,
      EmployeeBalanceEntity,
    ]),
    HcmClientModule,
    AuditModule,
  ],
  controllers: [SyncController],
  providers: [SyncService, CronService],
  exports: [TypeOrmModule, SyncService],
})
export class SyncModule {}
