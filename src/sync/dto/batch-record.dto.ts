import { IsEnum, IsNotEmpty, IsNumber, IsString } from 'class-validator';
import { LeaveType } from '../../common/enums/leave-type.enum';

export class BatchRecordDto {
  @IsString()
  @IsNotEmpty()
  employeeId!: string;

  @IsString()
  @IsNotEmpty()
  locationId!: string;

  @IsEnum(LeaveType)
  leaveType!: LeaveType;

  @IsNumber()
  availableDays!: number;

  @IsNumber()
  totalAssigned!: number;

  @IsNumber()
  usedDays!: number;
}
