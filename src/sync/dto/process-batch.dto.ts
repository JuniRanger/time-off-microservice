import {
  IsArray,
  IsDateString,
  IsNotEmpty,
  IsString,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { BatchRecordDto } from './batch-record.dto';

export class ProcessBatchDto {
  @IsString()
  @IsNotEmpty()
  batchId!: string;

  @IsDateString()
  generatedAt!: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BatchRecordDto)
  records!: BatchRecordDto[];
}
