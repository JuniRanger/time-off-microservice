import { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import { TypeOrmModule, getRepositoryToken } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { AuditModule } from '../../src/audit/audit.module';
import { AuditEventEntity } from '../../src/audit/entities/audit-event.entity';
import { BalanceModule } from '../../src/balance/balance.module';
import { EmployeeBalanceEntity } from '../../src/balance/entities/employee-balance.entity';
import { HcmClientModule } from '../../src/hcm-client/hcm-client.module';
import { RequestsModule } from '../../src/requests/requests.module';
import { TimeOffRequestEntity } from '../../src/requests/entities/time-off-request.entity';
import { SyncModule } from '../../src/sync/sync.module';
import { BalanceSnapshotLogEntity } from '../../src/sync/entities/balance-snapshot-log.entity';
import { SyncLogEntity } from '../../src/sync/entities/sync-log.entity';

export type RealHcmTestContext = {
  app: INestApplication;
  repositories: {
    balance: Repository<EmployeeBalanceEntity>;
    requests: Repository<TimeOffRequestEntity>;
    syncLog: Repository<SyncLogEntity>;
    snapshots: Repository<BalanceSnapshotLogEntity>;
    audit: Repository<AuditEventEntity>;
  };
  dataSource: DataSource;
};

export async function createRealHcmTestApp(): Promise<RealHcmTestContext> {
  const moduleRef = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({
        isGlobal: true,
        load: [
          () => ({
            sync: {
              staleThresholdMinutes: 60,
            },
            hcm: {
              timeoutMs: 3000,
              maxRetries: 3,
              baseUrl: 'http://localhost:3001',
              authToken: 'token',
              webhookSecret: 'secret',
            },
          }),
        ],
      }),
      ScheduleModule.forRoot(),
      TypeOrmModule.forRoot({
        type: 'better-sqlite3',
        database: ':memory:',
        entities: [
          EmployeeBalanceEntity,
          TimeOffRequestEntity,
          SyncLogEntity,
          BalanceSnapshotLogEntity,
          AuditEventEntity,
        ],
        synchronize: true,
      }),
      HcmClientModule,
      BalanceModule,
      RequestsModule,
      SyncModule,
      AuditModule,
    ],
  }).compile();

  const app = moduleRef.createNestApplication({ rawBody: true });
  await app.init();

  return {
    app,
    dataSource: moduleRef.get(DataSource),
    repositories: {
      balance: moduleRef.get(getRepositoryToken(EmployeeBalanceEntity)),
      requests: moduleRef.get(getRepositoryToken(TimeOffRequestEntity)),
      syncLog: moduleRef.get(getRepositoryToken(SyncLogEntity)),
      snapshots: moduleRef.get(getRepositoryToken(BalanceSnapshotLogEntity)),
      audit: moduleRef.get(getRepositoryToken(AuditEventEntity)),
    },
  };
}

export async function clearRealHcmDatabase(context: RealHcmTestContext): Promise<void> {
  await context.repositories.audit.clear();
  await context.repositories.snapshots.clear();
  await context.repositories.syncLog.clear();
  await context.repositories.requests.clear();
  await context.repositories.balance.clear();
}

export async function closeRealHcmTestApp(
  context: RealHcmTestContext,
): Promise<void> {
  if (context.dataSource.isInitialized) {
    await context.dataSource.destroy();
  }
  await context.app.close();
}
