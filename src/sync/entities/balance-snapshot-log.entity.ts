import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { LeaveType } from '../../common/enums/leave-type.enum';

@Entity('balance_snapshot_log')
export class BalanceSnapshotLogEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'employee_id', type: 'varchar' })
  employeeId!: string;

  @Column({ name: 'location_id', type: 'varchar' })
  locationId!: string;

  @Column({ name: 'leave_type', type: 'varchar' })
  leaveType!: LeaveType;

  @Column({ name: 'hcm_value', type: 'decimal', precision: 6, scale: 2 })
  hcmValue!: string;

  @Column({ name: 'local_value', type: 'decimal', precision: 6, scale: 2 })
  localValue!: string;

  @Column({ type: 'decimal', precision: 6, scale: 2 })
  delta!: string;

  @Column({ type: 'varchar' })
  source!: string;

  @Column({ type: 'varchar' })
  reason!: string;

  @CreateDateColumn({ name: 'created_at', type: 'datetime' })
  createdAt!: Date;
}
