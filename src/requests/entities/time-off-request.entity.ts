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
import { RequestStatus } from '../../common/enums/request-status.enum';

@Entity('time_off_request')
@Index('idx_time_off_request_employee_status', ['employeeId', 'status'])
@Index('idx_time_off_request_manager_status', ['managerId', 'status'])
@Unique('uq_time_off_request_idempotency_key', ['idempotencyKey'])
export class TimeOffRequestEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'employee_id', type: 'varchar' })
  employeeId!: string;

  @Column({ name: 'location_id', type: 'varchar' })
  locationId!: string;

  @Column({ name: 'leave_type', type: 'varchar' })
  leaveType!: LeaveType;

  @Column({ name: 'requested_days', type: 'decimal', precision: 6, scale: 2 })
  requestedDays!: string;

  @Column({ name: 'start_date', type: 'date' })
  startDate!: string;

  @Column({ name: 'end_date', type: 'date' })
  endDate!: string;

  @Column({ type: 'varchar' })
  status!: RequestStatus;

  @Column({ name: 'manager_id', type: 'varchar', nullable: true })
  managerId!: string | null;

  @Column({ name: 'manager_notes', type: 'text', nullable: true })
  managerNotes!: string | null;

  @Column({ name: 'idempotency_key', type: 'varchar' })
  idempotencyKey!: string;

  @Column({ name: 'hcm_request_id', type: 'varchar', nullable: true })
  hcmRequestId!: string | null;

  @Column({ name: 'hcm_response_code', type: 'varchar', nullable: true })
  hcmResponseCode!: string | null;

  @Column({ name: 'hcm_error_message', type: 'text', nullable: true })
  hcmErrorMessage!: string | null;

  @Column({ name: 'retry_count', type: 'integer', default: 0 })
  retryCount!: number;

  @CreateDateColumn({ name: 'created_at', type: 'datetime' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime' })
  updatedAt!: Date;
}
