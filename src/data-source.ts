import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { EmployeeBalanceEntity } from './balance/entities/employee-balance.entity';
import { TimeOffRequestEntity } from './requests/entities/time-off-request.entity';
import {
  SyncLogEntity,
} from './sync/entities/sync-log.entity';
import { BalanceSnapshotLogEntity } from './sync/entities/balance-snapshot-log.entity';
import { AuditEventEntity } from './audit/entities/audit-event.entity';

export default new DataSource({
  type: 'sqlite',
  database: process.env.DB_PATH ?? 'time-off.sqlite',
  entities: [
    EmployeeBalanceEntity,
    TimeOffRequestEntity,
    SyncLogEntity,
    BalanceSnapshotLogEntity,
    AuditEventEntity,
  ],
  migrations: ['src/migrations/*{.ts,.js}'],
  synchronize: false,
});
