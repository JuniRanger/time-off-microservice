import { Controller, Get, Param, Query } from '@nestjs/common';
import { BalanceService } from './balance.service';
import { GetBalanceQueryDto } from './dto/get-balance-query.dto';

@Controller('time-off/balances')
export class BalanceController {
  constructor(private readonly balanceService: BalanceService) {}

  @Get(':employeeId')
  getBalance(
    @Param('employeeId') employeeId: string,
    @Query() query: GetBalanceQueryDto,
  ) {
    return this.balanceService.getBalance(
      employeeId,
      query.locationId,
      query.leaveType,
    );
  }
}
