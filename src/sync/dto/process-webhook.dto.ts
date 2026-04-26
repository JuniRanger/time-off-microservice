import { IsDateString, IsEnum, IsNotEmpty, IsNumber, IsString } from 'class-validator';
import { LeaveType } from '../../common/enums/leave-type.enum';
import { WebhookEventType } from '../enums/webhook-event-type.enum';

export class ProcessWebhookDto {
  @IsString()
  @IsNotEmpty()
  eventId!: string;

  @IsEnum(WebhookEventType)
  eventType!: WebhookEventType;

  @IsDateString()
  occurredAt!: string;

  @IsString()
  @IsNotEmpty()
  employeeId!: string;

  @IsString()
  @IsNotEmpty()
  locationId!: string;

  @IsEnum(LeaveType)
  leaveType!: LeaveType;

  @IsNumber()
  newAvailableDays!: number;

  @IsString()
  @IsNotEmpty()
  reason!: string;
}
