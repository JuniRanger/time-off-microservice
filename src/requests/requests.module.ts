import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TimeOffRequestEntity } from './entities/time-off-request.entity';
import { RequestsService } from './requests.service';
import { RequestsController } from './requests.controller';
import { HcmClientModule } from '../hcm-client/hcm-client.module';
import { AuditModule } from '../audit/audit.module';
import { EmployeeBalanceEntity } from '../balance/entities/employee-balance.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([TimeOffRequestEntity, EmployeeBalanceEntity]),
    HcmClientModule,
    AuditModule,
  ],
  controllers: [RequestsController],
  providers: [RequestsService],
  exports: [TypeOrmModule, RequestsService],
})
export class RequestsModule {}
