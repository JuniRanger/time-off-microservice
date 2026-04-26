import { IsEnum, IsNotEmpty, IsString } from 'class-validator';
import { LeaveType } from '../../common/enums/leave-type.enum';

export class ProcessRealtimeSyncDto {
  @IsString()
  @IsNotEmpty()
  employeeId!: string;

  @IsString()
  @IsNotEmpty()
  locationId!: string;

  @IsEnum(LeaveType)
  leaveType!: LeaveType;
}
