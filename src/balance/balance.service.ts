import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EmployeeBalanceEntity } from './entities/employee-balance.entity';
import { LeaveType } from '../common/enums/leave-type.enum';
import { BalanceResponse } from '../common/types/balance-response.type';
import {
  HcmClientService,
} from '../hcm-client/hcm-client.service';
import { HcmTimeoutException } from '../hcm-client/exceptions/hcm-timeout.exception';
import { HcmUnavailableException } from '../hcm-client/exceptions/hcm-unavailable.exception';

@Injectable()
export class BalanceService {
  private readonly staleThresholdMinutes: number;

  constructor(
    @InjectRepository(EmployeeBalanceEntity)
    private readonly balanceRepository: Repository<EmployeeBalanceEntity>,
    private readonly hcmClientService: HcmClientService,
    private readonly configService: ConfigService,
  ) {
    this.staleThresholdMinutes = this.configService.get<number>(
      'sync.staleThresholdMinutes',
      60,
    );
  }

  async getBalance(
    employeeId: string,
    locationId: string,
    leaveType: LeaveType,
  ): Promise<BalanceResponse> {
    const balance = await this.balanceRepository.findOne({
      where: { employeeId, locationId, leaveType },
    });

    if (!balance) {
      throw new NotFoundException({
        error: 'BALANCE_NOT_FOUND',
        message: 'Balance not found for employee/location/leave type',
        details: { employeeId, locationId, leaveType },
      });
    }

    if (!this.isStale(balance)) {
      return this.toResponse(balance, false);
    }

    try {
      const hcmBalance = await this.hcmClientService.getBalance(
        employeeId,
        locationId,
        leaveType,
      );
      const hcmAvailableDays = hcmBalance.availableDays.toFixed(2);
      await this.balanceRepository.update(
        { id: balance.id, version: balance.version },
        {
          hcmAvailableDays,
          hcmLastSyncedAt: new Date(hcmBalance.asOf),
          version: balance.version + 1,
        },
      );

      const updated = await this.balanceRepository.findOneByOrFail({
        id: balance.id,
      });
      return this.toResponse(updated, false);
    } catch (error) {
      if (
        error instanceof HcmTimeoutException ||
        error instanceof HcmUnavailableException
      ) {
        return this.toResponse(balance, true);
      }
      throw error;
    }
  }

  calculateAvailable(balance: EmployeeBalanceEntity): number {
    const hcm = Number(balance.hcmAvailableDays);
    const pending = Number(balance.pendingDays);
    return Math.max(0, hcm - pending);
  }

  isStale(balance: EmployeeBalanceEntity): boolean {
    const thresholdMs = this.staleThresholdMinutes * 60 * 1000;
    return Date.now() - balance.hcmLastSyncedAt.getTime() > thresholdMs;
  }

  private toResponse(
    balance: EmployeeBalanceEntity,
    stale: boolean,
  ): BalanceResponse {
    return {
      employeeId: balance.employeeId,
      locationId: balance.locationId,
      leaveType: balance.leaveType,
      availableDays: this.calculateAvailable(balance),
      pendingDays: Number(balance.pendingDays),
      hcmAvailableDays: Number(balance.hcmAvailableDays),
      lastSyncedAt: balance.hcmLastSyncedAt.toISOString(),
      stale,
    };
  }
}
