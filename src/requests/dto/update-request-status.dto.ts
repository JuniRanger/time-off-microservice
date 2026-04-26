import { IsEnum, IsOptional, IsString } from 'class-validator';
import { RequestStatus } from '../../common/enums/request-status.enum';

export class UpdateRequestStatusDto {
  @IsEnum(RequestStatus)
  status!: RequestStatus;

  @IsString()
  @IsOptional()
  managerId?: string;

  @IsString()
  @IsOptional()
  managerNotes?: string;
}
