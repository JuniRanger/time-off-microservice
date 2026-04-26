import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EmployeeBalanceEntity } from './entities/employee-balance.entity';
import { BalanceService } from './balance.service';
import { BalanceController } from './balance.controller';
import { HcmClientModule } from '../hcm-client/hcm-client.module';

@Module({
  imports: [TypeOrmModule.forFeature([EmployeeBalanceEntity]), HcmClientModule],
  controllers: [BalanceController],
  providers: [BalanceService],
  exports: [TypeOrmModule, BalanceService],
})
export class BalanceModule {}
