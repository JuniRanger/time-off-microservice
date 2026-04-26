import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { LeaveType } from '../../common/enums/leave-type.enum';

@Entity('employee_balance')
@Unique('uq_employee_balance_employee_location_leave', [
  'employeeId',
  'locationId',
  'leaveType',
])
@Index('idx_employee_balance_employee_id', ['employeeId'])
@Index('idx_employee_balance_location_id', ['locationId'])
export class EmployeeBalanceEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'employee_id', type: 'varchar' })
  employeeId!: string;

  @Column({ name: 'location_id', type: 'varchar' })
  locationId!: string;

  @Column({ name: 'leave_type', type: 'varchar' })
  leaveType!: LeaveType;

  @Column({ name: 'hcm_available_days', type: 'decimal', precision: 6, scale: 2 })
  hcmAvailableDays!: string;

  @Column({ name: 'pending_days', type: 'decimal', precision: 6, scale: 2 })
  pendingDays!: string;

  @Column({ name: 'hcm_last_synced_at', type: 'datetime' })
  hcmLastSyncedAt!: Date;

  @Column({ type: 'integer', default: 1 })
  version!: number;

  @CreateDateColumn({ name: 'created_at', type: 'datetime' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime' })
  updatedAt!: Date;
}
