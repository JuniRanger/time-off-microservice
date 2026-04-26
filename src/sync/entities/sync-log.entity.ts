import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { SyncType } from '../enums/sync-type.enum';
import { SyncStatus } from '../enums/sync-status.enum';

@Entity('sync_log')
@Index('idx_sync_log_status_started_at', ['status', 'startedAt'])
@Unique('uq_sync_log_batch_id', ['batchId'])
export class SyncLogEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'batch_id', type: 'varchar' })
  batchId!: string;

  @Column({ name: 'sync_type', type: 'varchar' })
  syncType!: SyncType;

  @Column({ name: 'triggered_by', type: 'varchar' })
  triggeredBy!: string;

  @Column({ name: 'employee_id', type: 'varchar', nullable: true })
  employeeId!: string | null;

  @Column({ name: 'location_id', type: 'varchar', nullable: true })
  locationId!: string | null;

  @Column({ name: 'generated_at', type: 'datetime' })
  generatedAt!: Date;

  @Column({ name: 'records_received', type: 'integer', default: 0 })
  recordsReceived!: number;

  @Column({ name: 'records_updated', type: 'integer', default: 0 })
  recordsUpdated!: number;

  @Column({ name: 'records_skipped', type: 'integer', default: 0 })
  recordsSkipped!: number;

  @Column({ name: 'records_failed', type: 'integer', default: 0 })
  recordsFailed!: number;

  @Column({ type: 'varchar' })
  status!: SyncStatus;

  @Column({ name: 'error_details', type: 'text', nullable: true })
  errorDetails!: string | null;

  @CreateDateColumn({ name: 'started_at', type: 'datetime' })
  startedAt!: Date;

  @Column({ name: 'completed_at', type: 'datetime', nullable: true })
  completedAt!: Date | null;

  @Column({ name: 'duration_ms', type: 'integer', nullable: true })
  durationMs!: number | null;
}
