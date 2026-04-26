import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { CreateTimeOffRequestDto } from './dto/create-time-off-request.dto';
import { UpdateRequestStatusDto } from './dto/update-request-status.dto';
import { RequestsService } from './requests.service';

@Controller('time-off/requests')
export class RequestsController {
  constructor(private readonly requestsService: RequestsService) {}

  @Post()
  create(@Body() dto: CreateTimeOffRequestDto) {
    return this.requestsService.create(dto);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.requestsService.findOne(id);
  }

  @Patch(':id/status')
  updateStatus(@Param('id') id: string, @Body() dto: UpdateRequestStatusDto) {
    return this.requestsService.updateStatus(id, dto);
  }

  @Delete(':id')
  cancel(@Param('id') id: string) {
    return this.requestsService.cancel(id);
  }
}
