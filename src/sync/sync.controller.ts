import { Body, Controller, Headers, Post, Req } from '@nestjs/common';
import { Request } from 'express';
import { ProcessBatchDto } from './dto/process-batch.dto';
import { ProcessRealtimeSyncDto } from './dto/process-realtime-sync.dto';
import { ProcessWebhookDto } from './dto/process-webhook.dto';
import { SyncService } from './sync.service';

@Controller('time-off/sync')
export class SyncController {
  constructor(private readonly syncService: SyncService) {}

  @Post('batch')
  processBatch(@Body() dto: ProcessBatchDto) {
    return this.syncService.processBatch(dto);
  }

  @Post('webhook')
  processWebhook(
    @Body() dto: ProcessWebhookDto,
    @Headers('x-hcm-signature') signature: string,
    @Req() request: Request & { rawBody?: Buffer },
  ) {
    const rawBody = request.rawBody?.toString('utf8') ?? JSON.stringify(dto);
    return this.syncService.processWebhook(dto, signature, rawBody);
  }

  @Post('real-time')
  processRealtimeSync(@Body() dto: ProcessRealtimeSyncDto) {
    return this.syncService.processRealtimeSync(
      dto.employeeId,
      dto.locationId,
      dto.leaveType,
    );
  }
}
