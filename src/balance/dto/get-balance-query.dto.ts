import { IsEnum, IsNotEmpty, IsString } from 'class-validator';
import { LeaveType } from '../../common/enums/leave-type.enum';

export class GetBalanceQueryDto {
  @IsString()
  @IsNotEmpty()
  locationId!: string;

  @IsEnum(LeaveType)
  leaveType!: LeaveType;
}
